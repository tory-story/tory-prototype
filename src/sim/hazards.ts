import RAPIER from '@dimforge/rapier2d-compat';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { surfacesAt } from '../rooms/mapSheet';
import { appears } from '../rooms/rooms';
import type { BoulderData, Point, TerrainData, TrapData } from '../rooms/rooms';
import type { Tori } from '../tori/body';
import type { InputState } from './inputState';
import { StruggleGauge } from './struggle';

/**
 * 길의 위험(PLAN 2.3, 10절 묶음 타): 덩굴 덫과 구르는 바위, 그리고 #2의 첫 절단.
 * 길에는 체력이 없다. 덫은 토리를 묶고, 바위는 토리를 밀어내 장면 입구로 돌려보낸다. 회귀 0번에 #2에 들어서면 덫에 묶이고 바위에 깔려,
 * 결투의 버둥거림과 같은 게이지로 꼬리를 자른다(PLAN 2.2). 심판 카운트는 없고, 자를 때까지 깔린 채 기다린다.
 * 덫과 바위는 물리 바디가 아니다. 판정은 이 파일이 하고, 바위는 땅의 윗면(방 데이터의 지형)을 따라 코드가 옮긴다(CLAUDE.md 반드시 지킬 것 4번).
 * 방을 다시 만들면 처음 배치로 돌아간다. 그래서 회귀하거나 입구로 돌아가면 덫과 바위가 처음 자리에 있다.
 */

/** 그리기 쪽이 연출을 붙일 일 */
export type HazardEvent = 'trap-caught' | 'trap-free' | 'boulder-roll' | 'boulder-hit' | 'pinned' | 'struggle';

/** 덫의 단계. 걸리기를 기다림(armed) → 묶음(holding) → 풀림(spent). 풀린 덫은 토리가 덫 밖으로 나가면 다시 걸리기를 기다린다. */
export type TrapPhase = 'armed' | 'holding' | 'spent';

/** 바위의 단계. 멈춰 있음(waiting) → 굴러감(rolling) → 토리를 깔고 멈춤(resting) 또는 사라짐(gone) */
export type BoulderPhase = 'waiting' | 'rolling' | 'resting' | 'gone';

/** 덫이 덮은 땅을 재는 점의 수 */
const TRAP_SAMPLES = 9;

export class Trap {
  readonly data: TrapData;
  phase: TrapPhase = 'armed';
  /** 묶인 동안 남은 시간 */
  remaining = 0;
  /** 화면에 보이는지. 숨은 덫은 걸리면 보인다. */
  revealed: boolean;

  /** 덫이 덮은 땅의 윗면. 왼쪽 끝부터 오른쪽 끝까지 고르게 잰 점이고, 그리는 쪽이 덩굴을 이 선을 따라 깐다. */
  readonly ground: readonly Point[];

  constructor(data: TrapData, rewinds: number, terrain: readonly TerrainData[]) {
    this.ground = Array.from({ length: TRAP_SAMPLES }, (_, i) => {
      const x = data.x - data.width / 2 + (data.width * i) / (TRAP_SAMPLES - 1);
      return { x, y: nearestTop(terrain, x, data.y) ?? data.y };
    });
    this.data = data;
    this.revealed = rewinds >= (data.visibleFrom ?? 0);
  }

  /** 덫 위(가로 폭 안)에 있는지 */
  covers(x: number): boolean {
    return Math.abs(x - this.data.x) <= this.data.width / 2;
  }
}

export class Boulder {
  readonly data: BoulderData;
  phase: BoulderPhase = 'waiting';
  /** 가운데 */
  x: number;
  y: number;
  /** 구른 각(라디안). 그리는 쪽이 금을 돌린다. */
  angle = 0;
  /** 첫 절단의 바위인지. 끝까지 멈추지 않고, 맞으면 반드시 깐다. */
  readonly first: boolean;
  /** 토리가 계기 선(trigger.pastX)의 왼쪽에 있은 적이 있는지 */
  seenLeft = false;

  private readonly terrain: readonly TerrainData[];
  /** 지금 굴러가는 땅 윗면의 y */
  private groundY: number;

  constructor(data: BoulderData, terrain: readonly TerrainData[], first: boolean) {
    this.data = data;
    this.terrain = terrain;
    this.first = first;
    this.x = data.x;
    this.groundY = nearestTop(terrain, data.x, data.y) ?? data.y;
    this.y = this.groundY - this.radius;
  }

  get radius(): number {
    return this.data.diameter / 2;
  }

  /** 땅의 윗면을 따라 한 스텝 굴러간다. 땅이 없거나 끝에 닿으면 사라진다. */
  roll(): void {
    const { direction, speed, endX } = this.data;
    const dx = direction * speed * FIXED_DT;
    const x = this.x + dx;
    const top = nearestTop(this.terrain, x, this.groundY);
    const ended = !this.first && (x - endX) * direction >= 0;
    if (top === null || ended) {
      this.phase = 'gone';
      return;
    }
    this.x = x;
    this.groundY = top;
    this.y = top - this.radius;
    this.angle += dx / Math.max(this.radius, 1e-3);
  }

  /** 깐 토리 위에 얹힌다. 가운데는 토리보다 ahead만큼 앞이고, 아랫면은 땅에서 lift만큼 떠 있다. */
  restOn(x: number, lift: number): void {
    this.phase = 'resting';
    const top = nearestTop(this.terrain, x, this.groundY) ?? this.groundY;
    this.x = x;
    this.groundY = top;
    this.y = top - lift - this.radius;
  }
}

/**
 * 한 방의 덫과 바위. Simulation이 스텝마다 앞뒤로 부른다. 방을 다시 만들면 새로 만든다.
 * 묶인 동안(bound)은 꼬리 공격만 받고, 깔린 동안(pinned)과 입구로 돌아가는 동안(returning)은 입력을 모두 막는다.
 */
export class Hazards {
  readonly traps: readonly Trap[];
  readonly boulders: readonly Boulder[];
  readonly gauge = new StruggleGauge();
  /** 토리를 깐 바위. 깔린 동안 버둥거림 게이지가 찬다. */
  pinnedBy: Boulder | null = null;
  /** 게이지가 다 차서 꼬리를 잘랐는지. 회귀할 때까지 게이지를 가득 찬 채로 보여 준다. */
  cut = false;
  /** 깔린 뒤 심판이 센 시간(hazard.firstCutCounted를 켰을 때만) */
  private countElapsed = 0;
  /** 심판이 다 세도록 자르지 않아 탈락했는지 */
  lost = false;
  /** 바위에 맞아 돌아갈 장면. 돌아가기 전까지 화면이 어두워진다. */
  returnScene: number | null = null;
  /** 바위에 맞은 뒤 지난 시간 */
  returnElapsed = 0;

  private readonly config: GameConfig;
  private readonly emit: (event: HazardEvent) => void;
  /** 회귀 0번이고 hazard.firstCutForced가 켜져 있으면 참이다. 덫이 풀리지 않고, 바위에 맞으면 반드시 깔린다. */
  private readonly first: boolean;

  /** rewinds는 방을 만들 때의 회귀 횟수다. 회귀 횟수 범위(minRewinds, maxRewinds) 밖의 덫과 바위는 놓지 않는다. */
  constructor(
    traps: readonly TrapData[],
    boulders: readonly BoulderData[],
    terrain: readonly TerrainData[],
    config: GameConfig,
    rewinds: number,
    emit: (event: HazardEvent) => void,
  ) {
    this.config = config;
    this.emit = emit;
    this.first = rewinds === 0 && config.hazard.firstCutForced;
    this.traps = traps.filter((trap) => appears(trap, rewinds)).map((trap) => new Trap(trap, rewinds, terrain));
    this.boulders = boulders.filter((boulder) => appears(boulder, rewinds)).map((boulder) => new Boulder(boulder, terrain, this.first));
    for (const boulder of this.boulders) {
      const { trap } = boulder.data.trigger;
      if (trap && !traps.some(({ id }) => id === trap)) throw new Error(`바위 ${boulder.data.id}의 계기 덫 ${trap}가 방에 없다`);
    }
  }

  /** 덫에 묶여 있는지. 이동, 점프, 대시를 막고 꼬리 공격만 받는다. */
  get bound(): boolean {
    return this.traps.some((trap) => trap.phase === 'holding');
  }

  /** 입력을 모두 막아야 하는지(깔렸거나, 바위에 맞아 입구로 돌아가는 중) */
  get holdsTori(): boolean {
    return this.pinnedBy !== null || this.returnScene !== null;
  }

  /** 입구로 돌아갈 때가 됐는지. Simulation이 스텝 끝에서 보고 방을 다시 만든다. */
  get returnDue(): boolean {
    return this.returnScene !== null && this.returnElapsed + 1e-9 >= this.config.hazard.returnSeconds;
  }

  /**
   * 물리 스텝 직전. input은 막기 전의 입력이다(깔려 있어도 버둥거림은 읽는다). canCut은 자를 구간이 남았는지다.
   * 버둥거림 게이지가 다 찬 스텝에 true를 준다. 그때 자르는 것은 Simulation이 한다.
   */
  beforeStep(tori: Tori, input: InputState, canCut: boolean): boolean {
    if (this.returnScene !== null) this.returnElapsed += FIXED_DT;
    let full = false;
    if (this.pinnedBy && !this.cut) full = this.struggle(tori, input, canCut);
    this.stepTraps(tori, input);
    for (const boulder of this.boulders) {
      if (boulder.phase === 'waiting' && this.triggered(boulder, tori)) {
        boulder.phase = 'rolling';
        this.emit('boulder-roll');
      }
      if (boulder.phase === 'rolling') boulder.roll();
    }
    return full;
  }

  /** 물리 스텝 직후. 굴러가는 바위가 토리의 몸통이나 머리에 닿았는지 본다. */
  afterStep(tori: Tori): void {
    if (this.pinnedBy || this.returnScene !== null) return;
    for (const boulder of this.boulders) {
      if (boulder.phase !== 'rolling') continue;
      const ball = new RAPIER.Ball(boulder.radius);
      if (!tori.colliders.some((collider) => collider.intersectsShape(ball, { x: boulder.x, y: boulder.y }, 0))) continue;
      this.hit(tori, boulder);
      return;
    }
  }

  /** 꼬리를 자른 스텝에 Simulation이 부른다. 회귀할 때까지 게이지를 가득 찬 채로 둔다. */
  markCut(): void {
    if (this.pinnedBy) this.cut = true;
  }

  // ---- 덫 ----

  private stepTraps(tori: Tori, input: InputState): void {
    const { hazard } = this.config;
    const { x, y } = tori.position;
    const foot = y + tori.standDistance;
    for (const trap of this.traps) {
      switch (trap.phase) {
        case 'armed':
          // 땅에 디딘 채 덫 위에 오면 걸린다. 깔려 있거나 쓰러져 있으면 걸리지 않는다.
          if (!tori.grounded || tori.downed || !trap.covers(x) || Math.abs(foot - trap.data.y) > hazard.trapReach) break;
          trap.phase = 'holding';
          trap.remaining = hazard.trapSeconds;
          trap.revealed = true;
          tori.motion.stopDash();
          this.emit('trap-caught');
          break;
        case 'holding':
          // 첫 절단에서는 바위가 깔 때까지 풀리지 않는다
          if (this.first) break;
          trap.remaining -= FIXED_DT;
          // 덩굴을 끊는 무기를 달았으면 꼬리 공격 한 번에 풀린다(PLAN 2.4, 10절 묶음 거)
          if (input.pressed.attack) trap.remaining -= tori.weapon.cutsVines ? trap.remaining : hazard.trapAttackCut;
          if (trap.remaining <= 1e-9) this.release(trap);
          break;
        case 'spent':
          if (!trap.covers(x)) trap.phase = 'armed';
          break;
      }
    }
  }

  private release(trap: Trap): void {
    if (trap.phase !== 'holding') return;
    trap.phase = 'spent';
    trap.remaining = 0;
    this.emit('trap-free');
  }

  // ---- 바위 ----

  /** 계기 가운데 하나라도 맞는지. 덫은 지금 묶고 있으면 맞는다. */
  private triggered(boulder: Boulder, tori: Tori): boolean {
    const { trigger } = boulder.data;
    if (trigger.trap && this.traps.some(({ data, phase }) => data.id === trigger.trap && phase === 'holding')) return true;
    if (trigger.pastX === undefined) return false;
    const { x } = tori.position;
    // 왼쪽에서 넘어올 때만이다. 다음 장면에서 거꾸로 걸어 들어오면 처음부터 선의 오른쪽이라 굴러오지 않는다.
    if (x <= trigger.pastX) boulder.seenLeft = true;
    // 뛰어서 선을 넘는 동안에는 기다리고, 땅에 내려선 뒤에 굴러온다. 덫을 넘어 내려서기도 전에 바위가 굴러와
    // 내려서자마자 다시 뛰어야 했다(2026-12-06 사용자 지적, known-issues 75번)
    return boulder.seenLeft && x > trigger.pastX && tori.grounded;
  }

  /**
   * 바위가 토리에 닿았다. 첫 절단이거나 다시 깔리게 둔 설정(hazard.repinCuts)이면 토리를 깔고 멈춘다.
   * 아니면 토리를 바위가 가는 쪽으로 밀어내고, 화면이 어두워진 뒤 그 장면의 입구로 돌려보낸다. 꼬리는 그대로다(PLAN 2.2).
   */
  private hit(tori: Tori, boulder: Boulder): void {
    const { hazard } = this.config;
    for (const trap of this.traps) this.release(trap);
    if (this.first || hazard.repinCuts) {
      const { x } = tori.position;
      tori.motion.stopDash();
      tori.pinDown(x);
      boulder.restOn(x + tori.facing * hazard.pinAhead, hazard.pinLift);
      this.pinnedBy = boulder;
      this.gauge.reset();
      this.countElapsed = 0;
      this.emit('pinned');
      return;
    }
    tori.motion.stopDash();
    tori.knockback(boulder.data.direction, hazard.hitPush, hazard.hitLift);
    this.returnScene = boulder.data.scene;
    this.returnElapsed = 0;
    this.emit('boulder-hit');
  }

  /**
   * 깔려 있을 때. 버둥거리면 게이지가 차고, 다 차면 true를 준다. 심판 카운트는 없다(PLAN 2.2).
   * 자를 구간이 없으면 게이지가 차지 않으므로, 잠시 뒤 장면 입구로 돌려보내 갇히지 않게 한다.
   */
  /** 심판 카운트(1부터). 세지 않으면 null이다. 결투의 카운트와 같은 값으로 센다. */
  get count(): number | null {
    if (!this.config.hazard.firstCutCounted || !this.pinnedBy || this.cut || this.lost) return null;
    const { countSeconds, countTo } = this.config.duel;
    return Math.min(countTo, Math.floor(this.countElapsed / Math.max(countSeconds, FIXED_DT)) + 1);
  }

  private struggle(tori: Tori, input: InputState, canCut: boolean): boolean {
    if (this.lost) return false;
    if (this.config.hazard.firstCutCounted) {
      this.countElapsed += FIXED_DT;
      const { countSeconds, countTo } = this.config.duel;
      if (this.countElapsed + 1e-9 >= countTo * countSeconds) {
        this.lost = true;
        return false;
      }
    }
    const full = this.gauge.step(input, this.config, canCut);
    if (this.gauge.pulses > 0) {
      tori.struggle(this.gauge.count % 2 === 0 ? 1 : -1);
      this.emit('struggle');
    }
    if (!canCut && this.returnScene === null && this.pinnedBy) {
      this.returnScene = this.pinnedBy.data.scene;
      this.returnElapsed = 0;
    }
    return full;
  }
}

/** x에서 near에 가장 가까운 땅 윗면의 y. 그 x에 땅이 없으면 null이다. */
function nearestTop(terrain: readonly TerrainData[], x: number, near: number): number | null {
  const tops = surfacesAt(terrain, x);
  if (tops.length === 0) return null;
  return tops.reduce((best, top) => (Math.abs(top - near) < Math.abs(best - near) ? top : best));
}
