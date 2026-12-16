import RAPIER from '@dimforge/rapier2d-compat';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { collisionGroups } from '../physics/groups';
import { markOneWay } from '../physics/world';
import type { PhysicsWorld } from '../physics/world';
import type { LiftData } from '../rooms/rooms';
import type { Tori } from '../tori/body';

/** 리프트를 붙드는 결투(sim/duel.ts의 Duel). 결투 중인지와 이겼는지만 본다. */
export interface LiftHolder {
  readonly data: { readonly id: string };
  readonly active: boolean;
  readonly phase: string;
}

/** 발이 판 윗면에서 이만큼(m) 안에 있으면 판 위에 선 것으로 본다. 내려앉는 스텝의 셈 오차를 받는다. */
const STAND_SLACK = 0.06;
/** 내려가는 판에서 발이 판 윗면보다 이만큼(m) 아래까지는 판 위에 선 것으로 본다. 판에 실려 내려가는 몸은 윗면에 붙어 있다. */
const SINK_SLACK = 0.005;
/** 몸통 중심이 판 끝에서 이만큼(m) 바깥까지는 판 위로 본다. 몸의 판정 상자는 몸통 중심보다 넓다. */
const EDGE_SLACK = 0.1;
/** 오르는 판이 토리를 구멍(LiftData.mouth) 안쪽으로 옮기는 가장 빠른 빠르기(m/s). 걷는 빠르기보다 느려 발이 끌려 보이지 않는다. */
const MOUTH_SPEED = 0.6;
/** 판 위에 선 몸(0.38m)이 구멍에 들기 시작하는 높이. 판 윗면이 구멍의 밑면보다 이만큼(m) 아래에 올 때까지 다 옮긴다. */
const MOUTH_HEAD = 0.5;
/** 구멍에 들기 직전에는 깔때기처럼 좁아지는 벽이 막는다. 1m 아래에서 벽이 구멍보다 벌어진 폭(m)이다. 바깥으로 걷던 토리가 한 번에 밀리지 않는다. */
const MOUTH_FUNNEL = 0.8;
/** 위 끝이 이만큼(m) 안이면 구멍 밖으로 걸어 나갈 수 있어 더 막지 않는다. STAND_SLACK보다 커야, 먼저 위층에 발을 올린 토리를 판이 도로 끌어오지 않는다. */
const MOUTH_OUT = 0.1;

/**
 * 리프트 하나(새 계획 7.4). 판은 지형과 같은 충돌 그룹의 한쪽 발판이고, 코드가 정한 빠르기 곡선으로 옮긴다(CLAUDE.md 반드시 지킬 것 4번).
 * 판이 움직이는 스텝마다 위에 선 토리를 같은 만큼 옮긴다(Tori.carry). 토리의 질의와 판의 자리가 어긋나지 않게, 판과 몸은 같은 물리 스텝에 옮겨진다.
 *
 * 움직임: 멈춘 끝에서 토리가 새로 올라서면 lift.departSeconds 뒤에 반대쪽 끝으로 간다. 리프트가 없는 쪽 끝의 승강장(판과 같은 높이,
 * 판의 양 끝에서 lift.callReach 안)에 토리가 서면 그쪽으로 온다. 끝에 닿은 채 토리가 위에 남아 있으면 다시 떠나지 않고, 내렸다가 다시 올라서야 떠난다.
 * 부른 리프트가 승강장에 선 토리 밑으로 와서 멈추면 그때 올라선 것으로 쳐서 곧 떠난다. 오는 동안 빈 통로로 떨어진 토리를 받아 태운 때도 같다. 가는 동안 토리가 뛰어내려도 끝까지 간다.
 *
 * 위로만 나르는 리프트(LiftData.upOnly, 위층 바닥의 뚜껑을 밀고 올라오는 승강기)는 위 끝에 서면 그대로 있다. 태워 내려가지도, 위에서 불려 오지도 않는다.
 *
 * 결투에 묶인 리프트(LiftData.duel, #8)는 결투가 시작되면 위로(LiftData.heldAt, 없으면 위 끝) 올라가 싸우는 동안 그 자리에 붙들린다. 올라가는 동안은 판이 단단하지 않아
 * 토리가 올라타 싸움을 빠져나가지 못한다. 이기면 아래 끝으로 내려오고, 그 밑에 서 있던 토리는 lift.wonDepartSeconds를 기다렸다가 태워 간다.
 * 이겨서 나온 열쇠를 아직 줍지 않았으면 태우지 않는다. 이긴 자리가 리프트 밑이면 열쇠를 두고 실려 올라가기 때문이다. 열쇠를 줍고 다시 올라서면 떠난다.
 * 2026-12-15까지는 내렸다가 다시 올라서야 태워 가서, 먼저 리프트 자리에 가서 기다린 토리는 리프트가 떠나지 않는 줄 알았다(known-issues 145번).
 */
export class Lift {
  readonly data: LiftData;
  readonly body: RAPIER.RigidBody;
  private readonly world: RAPIER.World;
  private readonly collider: RAPIER.Collider;
  /** 판 윗면의 y. 물리 스텝을 마친 뒤의 자리다. */
  private y: number;
  /** 지금 가는 끝. 멈춰 있으면 null이다. */
  private target: 'low' | 'high' | null = null;
  /** 멈춰 있는 끝 */
  private at: 'low' | 'high';
  /** 아래가 +인 빠르기(m/s) */
  private velocity = 0;
  /** 지난 스텝에 토리가 판 위에 서 있었는지 */
  private wasRiding = false;
  /** 토리가 올라선 뒤 떠날 때까지 남은 시간. 기다리는 중이 아니면 null이다. */
  private wait: number | null = null;
  /** 리프트를 붙드는 결투. 없거나 이미 이겼으면 null이다. */
  private readonly holder: LiftHolder | null;
  /** 결투가 리프트를 붙들고 있는지 */
  private held = false;
  /** 이겨서 내려가는 중인지. 닿았을 때 밑에 선 토리는 막 올라선 토리보다 오래 기다렸다가 태운다. */
  private released = false;
  /** 승강장에 선 토리가 불러서 가는 중인지. 가는 동안 빈 통로로 떨어진 토리를 받아 태웠으면, 닿은 뒤에 올라선 것으로 쳐서 떠난다. */
  private called = false;

  constructor(physics: PhysicsWorld, data: LiftData, holders: readonly LiftHolder[] = []) {
    this.data = data;
    this.holder = (data.duel && holders.find((each) => each.data.id === data.duel)) || null;
    this.world = physics.raw;
    this.at = data.start;
    this.y = data[data.start];
    const { left, right, thickness } = data;
    // 키네마틱 바디로 만들면 캐릭터 컨트롤러가 판을 디디지 못하고 판 앞에서 멈췄다(Rapier 0.21, 걸어 올라서는 스텝에 가로 이동이 0이 되고 부딪힘도 알리지 않는다).
    // 그래서 지형과 같은 고정 바디로 만들고, 스텝마다 자리를 옮긴다(setTranslation). 옮긴 자리는 물리 스텝에서 콜라이더에 반영된다.
    this.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation((left + right) / 2, this.y + thickness / 2));
    const desc = RAPIER.ColliderDesc.cuboid((right - left) / 2, thickness / 2).setCollisionGroups(collisionGroups('Terrain'));
    this.collider = this.world.createCollider(desc, this.body);
    markOneWay(this.world, this.collider, this.y);
    physics.track(this.body);
  }

  /** 판 윗면의 y */
  get top(): number {
    return this.y;
  }

  /** 움직이는 중인지 */
  get moving(): boolean {
    return this.target !== null;
  }

  /**
   * 토리가 판 위에 서 있는지. 발이 판 윗면에 닿아 있고 몸통 중심이 판 위다. 내려가는 판이 발보다 위에 있으면 서 있지 않다.
   * 그렇게 보지 않으면 승강장(같은 높이의 다른 발판)에 선 토리에게 부른 판이 위에서 내려와 멈추기 직전에 토리를 끌어내려,
   * 발이 승강장 발판 윗면 밑으로 들어가 그 발판을 뚫고 떨어진다.
   */
  riding(tori: Tori): boolean {
    if (!tori.grounded || !this.over(tori.position.x, EDGE_SLACK)) return false;
    const sunk = feet(tori) - this.y;
    const down = this.target !== null && this.data[this.target] > this.y;
    return sunk >= -STAND_SLACK && sunk <= (down ? SINK_SLACK : STAND_SLACK);
  }

  /** 토리가 stop 쪽 끝의 승강장에 서 있는지 */
  private waitingAt(tori: Tori, stop: 'low' | 'high', reach: number): boolean {
    return tori.grounded && this.over(tori.position.x, reach) && Math.abs(feet(tori) - this.data[stop]) <= STAND_SLACK;
  }

  private over(x: number, margin: number): boolean {
    return x >= this.data.left - margin && x <= this.data.right + margin;
  }

  /**
   * 토리의 스텝 뒤, 물리 스텝 전에 부른다. 갈지 정하고 판을 옮기며, 위에 선 토리를 같은 만큼 옮긴다.
   * 토리가 움직일 수 없을 때(대사, 연출 중)는 still을 참으로 준다. 그때는 새로 떠나지 않고 가던 길만 간다.
   * keyLeft는 이 결투(DuelData.id)를 이겨 나온 열쇠가 아직 땅에 있는지다.
   */
  step(tori: Tori, { lift, torso }: GameConfig, still: boolean, keyLeft: (duel: string) => boolean): void {
    const riding = this.riding(tori);
    const boarded = riding && !this.wasRiding;
    this.wasRiding = riding;
    const held = this.hold();
    if (held) {
      this.wait = null;
      if (this.target !== null || this.at !== 'high' || this.y !== this.parkedAt) this.target = 'high';
    } else if (this.target === null && !still) {
      const other = this.at === 'low' ? 'high' : 'low';
      const { upOnly } = this.data;
      if (boarded && !(upOnly && other === 'low')) this.wait = lift.departSeconds;
      if (!riding) this.wait = null;
      if (this.wait !== null) {
        this.wait -= FIXED_DT;
        if (this.wait <= 1e-9) {
          this.wait = null;
          this.target = other;
        }
      } else if (!riding && !(upOnly && other === 'high') && this.waitingAt(tori, other, lift.callReach)) {
        this.target = other;
        this.called = true;
      }
    }
    if (this.target === null) return;

    const goal = held ? this.parkedAt : this.data[this.target];
    const before = this.y;
    const left = goal - this.y;
    const side = Math.sign(left);
    const speed = Math.max(lift.speed, 0.01);
    // 빠르기 곡선: easeSeconds 동안 붙고, 끝까지 남은 거리로 멈출 수 있는 빠르기를 넘지 않는다(사다리꼴). 끊기지 않고 이어진다.
    const accel = lift.easeSeconds > 0 ? speed / lift.easeSeconds : Infinity;
    const brake = Number.isFinite(accel) ? Math.sqrt(2 * accel * Math.abs(left)) : Infinity;
    const want = Math.min(speed, brake, Math.abs(this.velocity) + accel * FIXED_DT);
    const step = Math.min(Math.abs(left), Math.max(want, 0.2 * accel * FIXED_DT) * FIXED_DT);
    this.y += side * step;
    this.velocity = (side * step) / FIXED_DT;
    if (Math.abs(goal - this.y) < 1e-6) {
      this.y = goal;
      this.at = this.target;
      this.target = null;
      this.velocity = 0;
      if (this.released) {
        this.released = false;
        this.wasRiding = true;
        if (!this.data.duel || !keyLeft(this.data.duel)) this.wait = lift.wonDepartSeconds;
      } else if (this.called && riding) this.wait = lift.departSeconds;
      this.called = false;
    }
    const dy = this.y - before;
    this.body.setTranslation({ x: (this.data.left + this.data.right) / 2, y: this.y + this.data.thickness / 2 }, false);
    markOneWay(this.world, this.collider, this.y);
    // 결투가 붙들어 올리는 동안은 단단하지 않다. 위 끝에 닿으면 다시 단단해진다(바닥에서 닿지 않는 높이다).
    this.collider.setEnabled(!(held && this.target !== null));
    // 오르는 판은 발이 판 윗면에 닿을 만큼만 올린다. 위 끝의 바닥에 먼저 올라선 토리를 판이 한 번 더 들어 올리지 않는다
    if (riding && !held) tori.carry(dy < 0 ? Math.min(0, Math.max(dy, this.y - feet(tori))) : dy, dy < 0 ? this.towardMouth(tori.position.x, torso.footprint / 2, step) : 0);
    else if (!held && dy < 0) this.catchRising(tori, before);
  }

  /**
   * 오르는 판 위의 토리를 구멍(LiftData.mouth) 안쪽으로 이번 스텝에 옮길 거리. half는 몸의 판정 상자의 반폭이고, step은 이번 스텝에 오른 높이다.
   * 구멍에 들 때까지 남은 높이에 고르게 나눠 옮긴다. 구멍 안에서는 벽이 막는 것과 같다. carry는 부딪힘을 보지 않아, 막지 않으면 판 끝으로
   * 걸어 나간 토리의 몸이 구멍 둘레의 땅에 박힌다.
   */
  private towardMouth(x: number, half: number, step: number): number {
    const { mouth, high } = this.data;
    if (!mouth || this.y - high < MOUTH_OUT) return 0;
    const off = (slack: number): number => Math.min(Math.max(x, mouth.left + half - slack), mouth.right - half + slack) - x;
    const before = this.y - (mouth.y + MOUTH_HEAD);
    const walled = off(Math.max(0, before) * MOUTH_FUNNEL);
    if (walled !== 0 || before <= 0) return walled;
    const most = MOUTH_SPEED * FIXED_DT;
    return Math.min(most, Math.max(-most, (off(0) * step) / (before + step)));
  }

  /**
   * 오르는 판이 이번 스텝에 공중에 뜬 토리의 발밑을 지나 올라왔으면, 토리를 판 윗면까지 올려 태운다(10절 8단계).
   * 토리는 판보다 먼저 움직이고 판은 그 뒤에 오른다. 그래서 오르는 판 위에서 뛰었다가 내려오는 토리의 발이 다음 스텝에 판 윗면 밑에 있게 되고,
   * 한쪽 발판 판정이 판을 걸러 토리가 판을 뚫고 떨어졌다(세로 통로에서 14m). before는 이번 스텝에 오르기 전의 판 윗면이다.
   */
  private catchRising(tori: Tori, before: number): void {
    if (!this.over(tori.position.x, EDGE_SLACK)) return;
    const at = feet(tori);
    if (at > before + STAND_SLACK || at < this.y - STAND_SLACK) return;
    tori.carry(Math.min(0, this.y - at));
  }

  /** 결투가 붙드는 동안 판 윗면이 서는 y */
  private get parkedAt(): number {
    return this.data.heldAt ?? this.data.high;
  }

  /** 결투가 리프트를 붙들고 있는지 정한다. 결투가 시작되면 붙들고, 이기면 놓아 아래 끝으로 보낸다. */
  private hold(): boolean {
    const fight = this.holder;
    if (!fight) return false;
    if (fight.active) this.held = true;
    else if (this.held && fight.phase === 'won') {
      this.held = false;
      this.released = true;
      this.target = 'low';
    }
    return this.held;
  }
}

/** 토리의 발 높이(y). 몸통 중심에서 선 높이만큼 아래다. */
function feet(tori: Tori): number {
  return tori.position.y + tori.standDistance;
}

/** 방의 리프트들 */
export class Lifts {
  readonly items: readonly Lift[];

  /** holders는 방의 결투들이다. 결투에 묶인 리프트(LiftData.duel)가 제 결투를 찾는다. */
  constructor(physics: PhysicsWorld, data: readonly LiftData[], holders: readonly LiftHolder[] = []) {
    this.items = data.map((each) => new Lift(physics, each, holders));
  }

  /** 토리의 스텝 뒤, 물리 스텝 전에 부른다 */
  step(tori: Tori, config: GameConfig, still: boolean, keyLeft: (duel: string) => boolean = () => false): void {
    for (const lift of this.items) lift.step(tori, config, still, keyLeft);
  }
}
