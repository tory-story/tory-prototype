import type { GameConfig } from '../config/defaults';
import type { Point } from '../rooms/rooms';

/** 영혼 빛을 낸 것의 갈래(config의 tailGauge). 갈래마다 차는 양이 다르다. */
export type SoulSource = 'crate' | 'smallGuard' | 'bigGuard' | 'firstFight' | 'boss' | 'scarecrow';

/**
 * 영혼 빛 한 줄기(PLAN 6.2). 길이는 미터, y는 아래가 +다.
 * absorbing이면 토리에게 날아가 닿을 때 value만큼 꼬리 게이지를 채운다. 아니면(게이지가 가득 찼거나 켜진 불빛이 없으면)
 * 그 자리에서 옅게 떠올라 사라진다.
 */
export interface SoulMote {
  readonly id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 나온 뒤 지난 시간(초) */
  age: number;
  readonly value: number;
  readonly absorbing: boolean;
}

/** 줄기마다 조금씩 다르게 튀어 나가게 하는 결정적인 흩어짐(0~1). 같은 입력이면 늘 같은 길로 날아가 테스트가 흔들리지 않는다. */
function scatter(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * 영혼 빛들(PLAN 6.2). 공격이 맞은 자리에서 몇 줄기가 튀어 나와 잠깐 떠 있다가 토리의 몸통으로 빨려 들어간다.
 * 할로우 나이트의 소울처럼 칠 때마다 그릇이 차고, 오리의 영혼 빛 구슬처럼 빛이 토리에게 끌려와 흡수되며, 닿는 순간에 찬다.
 * 물리가 아니라 정해 둔 계산으로 옮긴다(CLAUDE.md 반드시 지킬 것 4번). Phaser 없이 테스트한다.
 */
export class Souls {
  motes: SoulMote[] = [];
  private count = 0;

  /**
   * at에서 amount(게이지 전체가 1)만큼의 빛을 낸다. 줄기 수는 amount를 soul.perMote로 나눈 수를 minMotes~maxMotes로 묶은 것이다.
   * absorbing이 거짓이면 값 없이 떠올라 사라지는 빛이다. side는 토리가 있는 쪽(1이면 오른쪽)이고, 빛은 그 반대쪽 위로 튀어 나온다.
   */
  release(at: Point, amount: number, absorbing: boolean, side: 1 | -1, soul: GameConfig['soul']): void {
    if (amount <= 0) return;
    const low = Math.max(1, Math.round(soul.minMotes));
    const high = Math.max(low, Math.round(soul.maxMotes));
    const n = Math.max(low, Math.min(high, Math.round(amount / Math.max(soul.perMote, 1e-3))));
    for (let k = 0; k < n; k += 1) {
      this.count += 1;
      const r = scatter(this.count);
      // 위쪽 부채꼴(약 140도)에 고르게 펼치고, 토리 반대쪽으로 조금 기울인다. 맞은 것에서 새어 나오는 것처럼 보이게 한다
      const spread = n > 1 ? k / (n - 1) - 0.5 : 0;
      const angle = -Math.PI / 2 + spread * 2.4 + (r - 0.5) * 0.5 - side * 0.35;
      const speed = soul.burstSpeed * (0.7 + 0.6 * scatter(this.count + 0.5));
      this.motes.push({
        id: this.count,
        x: at.x + (r - 0.5) * 0.2,
        y: at.y + (scatter(this.count + 0.25) - 0.5) * 0.2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        value: absorbing ? amount / n : 0,
        absorbing,
      });
    }
  }

  /** 날아가는 빛의 값을 모두 더한 것. 이만큼은 곧 찰 것이라, 게이지에 자리가 남았는지 볼 때 함께 센다. */
  get pending(): number {
    let sum = 0;
    for (const mote of this.motes) sum += mote.value;
    return sum;
  }

  /**
   * dt만큼 옮긴다. target(토리의 몸통 중심)에 닿은 빛은 사라지고 그 값을 더해 준다. 사라지는 빛은 다 흐려지면 지운다.
   * 토리를 놓치지 않게, 떠 있는 시간이 지나면 거리에 상관없이 빨라지며 꺾여 들어온다. 그래도 2초가 넘으면 닿은 것으로 친다.
   */
  step(target: Point, dt: number, soul: GameConfig['soul']): number {
    let gained = 0;
    const kept: SoulMote[] = [];
    for (const mote of this.motes) {
      mote.age += dt;
      if (!mote.absorbing) {
        // 공기에 밀려 느려지며 위로 떠오른다
        const drag = Math.exp(-4 * dt);
        mote.vx *= drag;
        mote.vy = mote.vy * drag - 0.9 * (1 - drag);
        mote.x += mote.vx * dt;
        mote.y += mote.vy * dt;
        if (mote.age < soul.fadeSeconds) kept.push(mote);
        continue;
      }
      if (mote.age <= soul.lingerSeconds) {
        const drag = Math.exp(-6 * dt);
        mote.vx *= drag;
        mote.vy *= drag;
      } else {
        const dx = target.x - mote.x;
        const dy = target.y - mote.y;
        const distance = Math.hypot(dx, dy) || 1e-6;
        const speed = Math.min(soul.maxSpeed, soul.burstSpeed + soul.accel * (mote.age - soul.lingerSeconds));
        const blend = 1 - Math.exp(-soul.steer * dt);
        mote.vx += ((dx / distance) * speed - mote.vx) * blend;
        mote.vy += ((dy / distance) * speed - mote.vy) * blend;
        // 이번 스텝에 지나칠 만큼 가까우면 닿은 것이다
        if (distance <= soul.catchRadius || distance <= Math.hypot(mote.vx, mote.vy) * dt || mote.age > 2) {
          gained += mote.value;
          continue;
        }
      }
      mote.x += mote.vx * dt;
      mote.y += mote.vy * dt;
      kept.push(mote);
    }
    this.motes = kept;
    return gained;
  }

  /** 날아가던 빛을 모두 바로 흡수한 것으로 치고 그 값을 준다. 다른 방으로 옮길 때 쓴다. */
  absorbAll(): number {
    const gained = this.pending;
    this.motes = [];
    return gained;
  }

  /** 모두 지운다. 자르거나 처음부터 할 때 쓴다. */
  clear(): void {
    this.motes = [];
  }
}
