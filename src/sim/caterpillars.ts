import type { GameConfig } from '../config/defaults';
import type { Point } from '../rooms/rooms';
import type { Trap } from './hazards';
import { seededRandom } from './random';

/** 애벌레가 붙는 토리의 부위. 눈은 시야를 좁히고, 다리는 느리게 하고, 꼬리는 공격을 막는다 */
export type CaterpillarPart = 'eye' | 'leg' | 'tail';

/**
 * 애벌레 한 마리. hang은 늘어진 덩굴 끝에 매달려 고개를 내미는 때, fall은 떨어지는 때, land는 바닥에 부딪혀 일어나는 때,
 * crawl은 바닥을 기는 때, off는 토리에게서 떨어져 나가 사라지는 때다. y는 몸의 아래 끝(발밑)이다.
 */
export interface Caterpillar {
  x: number;
  y: number;
  vy: number;
  /** 기어가는 쪽(-1 왼쪽, 1 오른쪽) */
  dir: 1 | -1;
  phase: 'hang' | 'fall' | 'land' | 'crawl' | 'off';
  /** 지금 단계에 들어선 뒤 지난 시간(초)과 태어난 뒤 지난 시간(초) */
  elapsed: number;
  age: number;
  /** 떨어질 바닥의 높이(m) */
  floor: number;
}

/** 애벌레가 지금 붙은 부위와 붙은 시간(초) */
export interface Attached {
  part: CaterpillarPart;
  seconds: number;
}

/** 시뮬레이션이 넘겨주는 토리의 모습 */
export interface CaterpillarTori {
  /** 토리의 몸을 감싸는 네모(m) */
  box: { left: number; right: number; top: number; bottom: number };
  /** 대시 중인지. 대시하면 붙은 애벌레가 떨어진다 */
  dashing: boolean;
  x: number;
  y: number;
}

/**
 * 덩굴에서 나오는 애벌레(2026-12-16 연출 담당, #8 중간보스 방의 덩굴). caterpillar.every초마다 보이는 덩굴 그림(TrapData.art) 가운데
 * 무작위로 2~3마리가 나온다. 늘어진 덩굴에서는 끝에 매달렸다가 바닥으로 툭 떨어지고, 바닥의 덩굴에서는 기어 나온다. 바닥에서는 무작위 쪽으로
 * 토리보다 느리게 긴다. 토리에게 닿으면 눈, 다리, 꼬리 가운데 한 곳에 붙는다(한 번에 한 마리). 대시하면 떨어지고, 그 뒤 caterpillar.guardSeconds초
 * 동안은 다시 붙지 않는다. 체력은 깎지 않는다. 물리로 굴리지 않고 코드가 옮긴다(CLAUDE.md 반드시 지킬 것 4번). 숫자는 모두 설정의 자리값이다.
 */
export class Caterpillars {
  crawlers: Caterpillar[] = [];
  attached: Attached | null = null;
  /** 떨어진 뒤 다시 붙지 않는 남은 시간(초) */
  guard = 0;
  /** 이번 스텝에 처음 붙었는지. 시뮬레이션이 첫 안내를 띄우는 데 쓴다 */
  justAttached = false;
  private timer = 0;
  private readonly random = seededRandom(816);

  constructor(private readonly traps: readonly Trap[]) {}

  /** 애벌레가 나오는 덩굴이 이 방에 있는지 */
  get present(): boolean {
    return this.traps.some(({ data }) => data.art !== undefined);
  }

  /**
   * 한 스텝 진행한다. visible은 덩굴이 지금 보이는지(결투 때만 나오는 덩굴), groundBelow는 그 자리 아래의 땅 높이,
   * bounds는 애벌레가 기어 다닐 수 있는 가로 범위(결투장의 벽)다.
   */
  step(
    dt: number,
    tori: CaterpillarTori,
    config: GameConfig,
    visible: (trap: Trap) => boolean,
    groundBelow: (x: number, y: number) => number | null,
    bounds: { left: number; right: number } | null,
  ): void {
    const c = config.caterpillar;
    this.justAttached = false;
    this.guard = Math.max(0, this.guard - dt);
    if (this.attached) {
      this.attached.seconds += dt;
      if (tori.dashing) this.knockOff(tori, config);
    }
    if (!c.enabled || !this.present) {
      this.crawlers = [];
      return;
    }
    const sources = this.traps.filter((trap) => trap.data.art !== undefined && visible(trap) && Math.abs(trap.data.x - tori.x) <= c.nearDistance);
    this.timer += dt;
    if (sources.length > 0 && this.timer >= c.every) {
      this.timer = 0;
      const count = c.countMin + Math.floor(this.random() * (c.countMax - c.countMin + 1));
      for (let i = 0; i < count && this.crawlers.length < c.maxAlive; i += 1) this.spawn(sources[Math.floor(this.random() * sources.length)], groundBelow);
    }
    const speed = config.move.maxSpeed * c.speedShare;
    for (const one of this.crawlers) {
      one.elapsed += dt;
      one.age += dt;
      if (one.phase === 'hang' && one.elapsed >= c.hangSeconds) this.enter(one, 'fall');
      else if (one.phase === 'fall' || one.phase === 'off') {
        one.vy += c.gravity * dt;
        one.y += one.vy * dt;
        if (one.phase === 'fall' && one.y >= one.floor) {
          one.y = one.floor;
          one.vy = 0;
          this.enter(one, 'land');
        }
      } else if (one.phase === 'land' && one.elapsed >= c.landSeconds) this.enter(one, 'crawl');
      else if (one.phase === 'crawl') {
        const next = one.x + one.dir * speed * dt;
        // 땅이 끊기거나 결투장의 벽에 닿으면 돌아선다
        const ground = groundBelow(next + one.dir * c.length * 0.5, one.y - 0.3);
        const blocked = ground === null || Math.abs(ground - one.y) > 0.3 || (bounds !== null && (next < bounds.left + c.length || next > bounds.right - c.length));
        if (blocked) one.dir = one.dir === 1 ? -1 : 1;
        else one.x = next;
      }
      if (one.phase !== 'off' && this.touches(one, tori, config)) {
        this.attach(config);
        one.phase = 'off';
        one.age = Infinity;
      }
    }
    this.crawlers = this.crawlers.filter((one) => one.age < c.lifeSeconds && !(one.phase === 'off' && one.elapsed > 1.2));
  }

  /** 사라지기 전 흐려지는 정도(0~1, 1이면 또렷하다) */
  fade(one: Caterpillar, { caterpillar: c }: GameConfig): number {
    if (one.phase === 'off') return Math.max(0, 1 - one.elapsed / 1.2);
    return Math.max(0, Math.min(1, (c.lifeSeconds - one.age) / 1));
  }

  /** 다리에 붙었으면 걷는 빠르기를, 꼬리에 붙었으면 공격을 막는다 */
  get slowsLegs(): boolean {
    return this.attached?.part === 'leg';
  }

  get blocksTail(): boolean {
    return this.attached?.part === 'tail';
  }

  private spawn(trap: Trap, groundBelow: (x: number, y: number) => number | null): void {
    const { data } = trap;
    const half = ((data.artWidth ?? data.width) / 2) * 0.8;
    const x = data.x + (this.random() * 2 - 1) * half;
    const dir: 1 | -1 = this.random() < 0.5 ? -1 : 1;
    if (data.hangTop !== undefined) {
      const floor = groundBelow(x, data.y) ?? data.y + 2;
      this.crawlers.push({ x, y: data.y, vy: 0, dir, phase: 'hang', elapsed: 0, age: 0, floor });
    } else {
      // 바닥의 덩굴에서는 덩굴 속에서 기어 나온다
      const floor = groundBelow(x, data.y - 0.5) ?? data.y;
      this.crawlers.push({ x, y: floor, vy: 0, dir, phase: 'crawl', elapsed: 0, age: 0, floor });
    }
  }

  private enter(one: Caterpillar, phase: Caterpillar['phase']): void {
    one.phase = phase;
    one.elapsed = 0;
  }

  private touches(one: Caterpillar, tori: CaterpillarTori, { caterpillar: c }: GameConfig): boolean {
    if (this.attached || this.guard > 0 || tori.dashing || one.phase === 'hang') return false;
    const { box } = tori;
    return one.x + c.length / 2 >= box.left && one.x - c.length / 2 <= box.right && one.y >= box.top && one.y - c.height <= box.bottom;
  }

  private attach(config: GameConfig): void {
    const parts: CaterpillarPart[] = ['eye', 'leg', 'tail'];
    this.attached = { part: parts[Math.floor(this.random() * parts.length)], seconds: 0 };
    this.justAttached = true;
    void config;
  }

  /** 대시로 떨쳐 낸다. 애벌레는 토리 자리에서 튕겨 떨어지며 사라지고, 잠깐 다시 붙지 않는다 */
  private knockOff(tori: CaterpillarTori, config: GameConfig): void {
    this.attached = null;
    this.guard = config.caterpillar.guardSeconds;
    const dir: 1 | -1 = this.random() < 0.5 ? -1 : 1;
    this.crawlers.push({ x: tori.x, y: tori.y, vy: -3, dir, phase: 'off', elapsed: 0, age: 0, floor: tori.y + 1 });
  }

  /** 떨쳐 낸 애벌레가 옆으로 튕겨 가는 자리. 그리는 쪽이 쓴다 */
  offset(one: Caterpillar): Point {
    return { x: one.x + one.dir * one.elapsed * 1.5, y: one.y };
  }
}
