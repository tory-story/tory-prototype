import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { surfacesAt } from '../rooms/mapSheet';
import { appears } from '../rooms/rooms';
import type { LauncherData, Point, RoomData, TerrainData, TrapData } from '../rooms/rooms';
import { sceneAt } from '../rooms/scenes';
import type { Tori } from '../tori/body';
import type { InputState } from './inputState';
import type { Box } from './opponent';
import { boxOverlaps } from './opponent';
import { StruggleGauge } from './struggle';
import { Vine } from './vines';

/**
 * 길의 위험: 덩굴 덫과 덩굴을 쏘는 장치, 그리고 길의 체력이 다 깎여 쓰러졌을 때의 꼬리 자르기(PLAN 6.1).
 * 덫은 한 자리에서 위로 말려 자란 식물 한 줄기이고, 그 줄기에 들어서면 토리를 묶는다. 묶기만 하고 체력은 깎지 않는다.
 * 덫은 물리 바디가 아니다. 판정은 이 파일이 한다(CLAUDE.md 반드시 지킬 것 4번). 방을 다시 만들면 처음 배치로 돌아간다.
 * 2026-12-15까지 #2에는 구르는 바위도 있었다. 반드시 죽게 하던 첫 절단을 위한 것이라 개발 담당이 함께 뺐다.
 */

/** 그리기 쪽이 연출을 붙일 일 */
export type HazardEvent =
  | 'trap-caught'
  | 'trap-free'
  | 'trap-stir'
  | 'struggle'
  | 'down'
  | 'launcher-shot'
  | 'vine-cut'
  | 'vine-bind';

/** 덫의 단계. 걸리기를 기다림(armed) → 묶음(holding) → 풀림(spent). 풀린 덫은 토리가 덫 밖으로 나가면 다시 걸리기를 기다린다. */
export type TrapPhase = 'armed' | 'holding' | 'spent';

/** 숨은 덫이 들썩이는 것을 보는 높이(m). 토리의 발이 뿌리의 땅에서 위아래로 이 안이어야 한다. 다른 층을 지날 때는 들썩이지 않는다. */
const STIR_HEIGHT = 1.5;

/** 덫이 덮은 땅을 재는 점의 수 */
const TRAP_SAMPLES = 9;
/** 풀린 식물은 토리가 걸리는 범위에서 이만큼(m) 더 떨어져야 다시 걸리기를 기다린다. 풀리자마자 한 걸음에 다시 묶이지 않게 한다. */
const PLANT_REARM = 0.25;

export class Trap {
  readonly data: TrapData;
  phase: TrapPhase = 'armed';
  /** 묶인 동안 남은 시간 */
  remaining = 0;
  /** 화면에 보이는지. 숨은 덫은 걸리면 보인다. */
  revealed: boolean;
  /**
   * 숨은 덫에 토리가 다가와 땅이 들썩이는 중인지와 들썩인 시간(초). 토리가 hazard.trapStirAhead 안에 오면 묶기 전에 들썩여,
   * 덫이 갑자기 솟지 않게 한다(2026-12-14 팀 회의). 그리는 쪽은 덤불 끝을 내밀어 떨고 흙을 튀기며, 화면이 조금 흔들린다.
   */
  stirring = false;
  stirTime = 0;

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

  /** 한 자리에 서 있는 식물인지(TrapData.height). 아니면 땅에 깔린 띠다. */
  get standing(): boolean {
    return this.data.height !== undefined;
  }

  /** 뿌리의 자리. 가운데의 땅 윗면이다. */
  get root(): Point {
    return this.ground[(TRAP_SAMPLES - 1) / 2];
  }

  /**
   * 서 있는 식물에 걸리는 자리인지. 몸통 가운데가 줄기의 폭 안으로 들어오고(지난 스텝의 자리 fromX에서 지금의 자리 x까지 지나온 것도 본다),
   * 발(foot)이 줄기의 위 끝보다 낮으면 걸린다. 그래서 뛰어넘으려면 발이 줄기의 위 끝보다 높이 지나가야 한다.
   * 머리가 줄기에 먼저 닿는 것으로 재면 21도 오르막의 0.9m 줄기를 대시 점프로 넘는 뜀 자리가 줄기 2.2m 앞부터였다. 눈에 보이는 식물보다
   * 판정을 좁게 잡아 1.6m 앞에서 뛰어도 넘게 한다(2026-12-07 측정). margin만큼 폭을 양쪽으로 넓혀 잴 수 있다.
   */
  reaches(fromX: number, x: number, foot: number, reach: number, margin = 0): boolean {
    const { width, height = 0 } = this.data;
    const { y } = this.root;
    if (foot <= y - height || foot > y + reach) return false;
    const half = width / 2 + margin;
    return Math.max(fromX, x) >= this.data.x - half && Math.min(fromX, x) <= this.data.x + half;
  }
}

/** 장치의 단계. 토리가 그 장면 밖에 있으면 쉰다(idle). 안에 들어서면 기다림(rest)과 예고(windup)를 되풀이하고, 예고가 끝날 때 쏜다. */
export type LauncherPhase = 'idle' | 'rest' | 'windup';

/** 저절로 덩굴을 쏘는 장치 하나(PLAN 2.3, 10절 묶음 너). 물리 바디가 아니고 길을 막지 않는다. */
export class Launcher {
  readonly data: LauncherData;
  phase: LauncherPhase = 'idle';
  /** 지금 단계에 들어선 뒤 지난 시간(초) */
  elapsed = 0;

  constructor(data: LauncherData) {
    this.data = data;
  }

  /** 예고가 얼마나 지났는지(0~1). 예고 중이 아니면 null이다. 그리는 쪽이 깜빡임과 점선을 띄운다. */
  warning({ launcher }: GameConfig): number | null {
    if (this.phase !== 'windup') return null;
    return Math.min(1, this.elapsed / Math.max(launcher.windupSeconds, 1e-3));
  }

  /** 덩굴이 나가는 자리. 장치의 가운데에서 바닥 위 launcher.height다. 덩굴의 끝이 여기서 나간다. */
  muzzle({ launcher }: GameConfig): Point {
    return { x: this.data.x, y: this.data.y - launcher.height };
  }

  /**
   * 한 스텝 진행한다. active는 토리가 장면 안에 있는지다. 들어서면 intervalSeconds - windupSeconds를 쉬고 windupSeconds 예고한 뒤 쏘므로,
   * 쏘는 간격은 intervalSeconds다. 이번 스텝에 쐈으면 true다.
   */
  step(active: boolean, { launcher }: GameConfig): boolean {
    if (!active) {
      this.phase = 'idle';
      this.elapsed = 0;
      return false;
    }
    if (this.phase === 'idle') this.phase = 'rest';
    this.elapsed += FIXED_DT;
    const rest = Math.max(0, launcher.intervalSeconds - launcher.windupSeconds);
    if (this.phase === 'rest' && this.elapsed + 1e-9 >= rest) {
      this.phase = 'windup';
      this.elapsed = 0;
    }
    if (this.phase !== 'windup' || this.elapsed + 1e-9 < launcher.windupSeconds) return false;
    this.phase = 'rest';
    this.elapsed = 0;
    return true;
  }
}

/**
 * 한 방의 덫과 덩굴을 쏘는 장치. Simulation이 스텝마다 앞뒤로 부른다. 방을 다시 만들면 새로 만든다.
 * 묶인 동안(bound)은 꼬리 공격만 받고, 쓰러진 동안(collapsed)과 입구로 돌아가는 동안(returnScene)은 입력을 모두 막는다.
 * 쓰러진 동안(mashing)에는 E를 읽어 게이지를 채운다.
 */
export class Hazards {
  readonly traps: readonly Trap[];
  readonly launchers: readonly Launcher[];
  /** 장치가 쏘아 날아가는 덩굴 */
  vines: Vine[] = [];
  /** 날아온 덩굴에 묶여 남은 시간(초). 0보다 크면 덫처럼 꼬리 공격만 된다. */
  vineBind = 0;
  readonly gauge = new StruggleGauge();
  /** 게이지가 다 차서 꼬리를 잘랐는지. 회귀할 때까지 게이지를 가득 찬 채로 보여 준다. */
  cut = false;
  /** 쓰러진 뒤 심판이 센 시간 */
  private countElapsed = 0;
  /**
   * 세상이 흐르는 빠르기(1이면 그대로). 위기에 세상이 느려지면 Simulation이 스텝마다 넣는다(cut.crisisSlow).
   * 심판 카운트와 연타 게이지는 이것으로 나눠 실제 시간으로 센다.
   */
  pace = 1;
  /** 처음 쓰러졌는지. 그러면 심판이 다 세어도 탈락하지 않는다(PLAN 6.4, cut.spareFirstDown). Simulation이 스텝마다 넣는다. */
  spare = false;
  /** 심판이 다 세도록 자르지 않아 탈락했는지 */
  lost = false;
  /** 길의 체력이 다 깎여 쓰러져 있는지(road.health, PLAN 2.3). 심판이 세는 동안 연타하면 게이지가 차서 꼬리를 자른다. */
  collapsed = false;
  /** 밀치기에 맞아 돌아갈 장면. 돌아가기 전까지 입력을 막는다. 화면은 어둡게 하지 않는다(PLAN 6.1). */
  returnScene: number | null = null;
  /** 돌아가기 시작한 뒤 지난 시간 */
  returnElapsed = 0;
  /** 지난 스텝에 본 토리의 가로 자리. 서 있는 식물이 지나온 자리를 볼 때 쓴다. */
  private lastX: number | null = null;

  private readonly config: GameConfig;
  private readonly emit: (event: HazardEvent) => void;
  /** 방 좌표의 한 점이 든 장면의 번호. 장치가 토리가 그 장면에 있는지 본다(known-issues 80번). */
  private readonly sceneOf: (point: Point) => number | null;

  /** rewinds는 방을 만들 때의 회귀 횟수다. 회귀 횟수 범위(minRewinds, maxRewinds) 밖의 덫은 놓지 않는다. */
  constructor(room: RoomData, config: GameConfig, rewinds: number, emit: (event: HazardEvent) => void) {
    this.config = config;
    this.emit = emit;
    this.sceneOf = (point) => sceneAt(room, point)?.number ?? null;
    this.traps = (room.traps ?? []).filter((trap) => appears(trap, rewinds)).map((trap) => new Trap(trap, rewinds, room.terrain));
    this.launchers = (room.launchers ?? []).map((launcher) => new Launcher(launcher));
  }

  /** 덫이나 날아온 덩굴에 묶여 있는지. 이동, 점프, 대시를 막고 꼬리 공격만 받는다. */
  get bound(): boolean {
    return this.vineBind > 0 || this.traps.some((trap) => trap.phase === 'holding');
  }

  /** 꼬리 위에 연타 표시를 띄우고 게이지를 채울 때인지. 길에서 쓰러져 있을 때다. */
  get mashing(): boolean {
    return !this.lost && this.collapsed;
  }

  /** 입력을 모두 막아야 하는지(길에서 쓰러졌거나, 밀치기에 맞아 다시 서기 전) */
  get holdsTori(): boolean {
    return this.collapsed || this.returnScene !== null;
  }

  /** 돌아갈 때가 됐는지. Simulation이 스텝 끝에서 보고 방을 다시 만들어 장면 입구에 세운다. */
  get returnDue(): boolean {
    return this.returnScene !== null && this.returnElapsed + 1e-9 >= this.config.hazard.returnSeconds;
  }

  /**
   * 길의 다른 것(경비 몬스터의 밀치기)에 맞아 장면 입구로 돌아간다(config의 guard.sendBack, 기본은 끔). 그동안 입력을 막고,
   * returnSeconds 뒤에 Simulation이 방을 다시 만든다. 이미 돌아가는 중이면 그대로 두고, 길에서 쓰러졌으면 돌아가지 않는다.
   */
  sendBack(scene: number): void {
    if (this.returnScene !== null || this.collapsed) return;
    this.returnScene = scene;
    this.returnElapsed = 0;
  }

  /**
   * 길의 체력이 다 깎여 쓰러진다(road.health, PLAN 2.3). 첫 전투에서 쓰러졌을 때처럼 배를 위로 하고 눕고, 심판이 세는 동안 E를 연타하면
   * 게이지가 차서 꼬리를 자른다(자르는 것은 Simulation이 한다). 다 세도록 자르지 않으면 탈락이고 빠른 엔딩으로 간다.
   * road.cutWhenDown을 끄면 쓰러지자마자 탈락이다. 입구로 돌아가던 중이면 돌아가지 않는다. side는 밀려난 쪽이다.
   */
  collapse(tori: Tori, side: number): void {
    if (this.collapsed) return;
    for (const trap of this.traps) this.release(trap);
    this.vineBind = 0;
    this.returnScene = null;
    this.collapsed = true;
    this.countElapsed = 0;
    this.gauge.reset();
    tori.motion.stopDash();
    tori.knockDown(side);
    if (!this.config.road.cutWhenDown) this.lost = true;
    this.emit('down');
  }

  /**
   * 물리 스텝 직전. input은 막기 전의 입력이다(묶였거나 쓰러져 있어도 연타는 읽는다). canCut은 자를 구간이 남았는지다.
   * 버둥거림 게이지가 다 찬 스텝에 true를 준다. 그때 자르는 것은 Simulation이 한다.
   */
  beforeStep(tori: Tori, input: InputState, canCut: boolean): boolean {
    if (this.returnScene !== null) this.returnElapsed += FIXED_DT;
    let full = false;
    if (this.mashing && !this.cut) full = this.struggle(tori, input, canCut);
    this.stepTraps(tori, input);
    this.stepLaunchers(tori, input);
    return full;
  }

  /** 물리 스텝 직후. 날아가는 덩굴이 토리의 몸통이나 머리에 닿았는지 본다. */
  afterStep(tori: Tori): void {
    if (this.collapsed || this.returnScene !== null) return;
    this.hitVines(tori);
  }

  /** 꼬리를 자른 스텝에 Simulation이 부른다. 쓰러져서 자른 것이면 회귀할 때까지 게이지를 가득 찬 채로 둔다. */
  markCut(): void {
    if (this.mashing) this.cut = true;
  }

  /**
   * 꼬리가 장치의 덩굴을 끊는다. touches는 꼬리를 휘둘러 그 사각형에 닿았는지를 본다(sim/strike.ts의 Strikes.touches).
   * Simulation이 꼬리 타격을 본 뒤 부른다. 보스의 덩굴(Duel.cutVines)과 같다.
   */
  cutVines(touches: (box: Box) => boolean): void {
    for (const vine of this.vines) {
      if (vine.gone || !touches(vine.box(this.config.launcher))) continue;
      vine.gone = true;
      this.emit('vine-cut');
    }
    this.vines = this.vines.filter(({ gone }) => !gone);
  }

  // ---- 덩굴을 쏘는 장치 ----

  /**
   * 장치를 진행하고 덩굴을 날린다. 장치는 토리가 그 장면에 있을 때만 쏜다. 날아온 덩굴에 묶인 시간은 덫처럼 꼬리 공격을 누를 때마다
   * hazard.trapAttackCut만큼 줄고, 덩굴을 끊는 무기로는 한 번에 풀린다(PLAN 2.4).
   */
  private stepLaunchers(tori: Tori, input: InputState): void {
    const { config } = this;
    const scene = this.launchers.length > 0 ? this.sceneOf(tori.position) : null;
    for (const launcher of this.launchers) {
      if (!launcher.step(scene === launcher.data.scene, config)) continue;
      const { x, y } = launcher.muzzle(config);
      this.vines.push(new Vine(x, y, launcher.data.direction, launcher.data.range));
      this.emit('launcher-shot');
    }
    for (const vine of this.vines) vine.fly(config.launcher);
    this.vines = this.vines.filter(({ gone }) => !gone);
    if (this.vineBind <= 0) return;
    this.vineBind = Math.max(0, this.vineBind - FIXED_DT);
    if (input.pressed.attack) this.vineBind = tori.weapon.cutsVines ? 0 : Math.max(0, this.vineBind - config.hazard.trapAttackCut);
  }

  /** 날아가는 덩굴이 토리의 몸통이나 머리에 닿으면 묶인다. 대시하는 동안에는 지나간다(PLAN 2.7). 길에는 체력이 없다(PLAN 2.3). */
  private hitVines(tori: Tori): void {
    if (tori.dashing || tori.downed) return;
    for (const vine of this.vines) {
      if (vine.gone) continue;
      const box = vine.box(this.config.launcher);
      if (!tori.colliders.some((collider) => boxOverlaps(collider, box))) continue;
      vine.gone = true;
      this.vineBind = Math.max(this.vineBind, this.config.launcher.bindSeconds);
      tori.motion.stopDash();
      this.emit('vine-bind');
    }
    this.vines = this.vines.filter(({ gone }) => !gone);
  }

  // ---- 덫 ----

  private stepTraps(tori: Tori, input: InputState): void {
    const { hazard } = this.config;
    const { x, y } = tori.position;
    const foot = y + tori.standDistance;
    // 지난 스텝의 자리. 대시는 한 스텝에 0.3m까지 가므로, 좁은 줄기를 건너뛰지 않게 지나온 자리도 본다
    const from = this.lastX ?? x;
    this.lastX = x;
    for (const trap of this.traps) {
      switch (trap.phase) {
        case 'armed':
          if (!trap.revealed) this.stir(trap, x, foot);
          // 서 있는 식물은 몸이 닿으면, 깔린 띠는 땅에 디딘 채 그 위에 오면 걸린다. 쓰러져 있으면 걸리지 않는다.
          if (tori.downed) break;
          if (trap.standing ? !trap.reaches(from, x, foot, hazard.trapReach) : !tori.grounded || !trap.covers(x) || Math.abs(foot - trap.data.y) > hazard.trapReach) break;
          trap.phase = 'holding';
          trap.remaining = hazard.trapSeconds;
          trap.revealed = true;
          trap.stirring = false;
          tori.motion.stopDash();
          this.emit('trap-caught');
          break;
        case 'holding':
          trap.remaining -= FIXED_DT;
          // 덩굴을 끊는 무기를 달았으면 꼬리 공격 한 번에 풀린다(PLAN 2.4, 10절 묶음 거)
          if (input.pressed.attack) trap.remaining -= tori.weapon.cutsVines ? trap.remaining : hazard.trapAttackCut;
          if (trap.remaining <= 1e-9) this.release(trap);
          break;
        case 'spent':
          if (trap.standing ? !trap.reaches(x, x, foot, hazard.trapReach, PLANT_REARM) : !trap.covers(x)) trap.phase = 'armed';
          break;
      }
    }
  }

  /**
   * 숨은 덫 둘레의 땅이 들썩인다(hazard.trapStirAhead). 토리의 몸통 가운데가 줄기에서 그 거리 안이고 같은 층에 있으면 들썩이고,
   * 멀어지면 가라앉는다. 처음 들썩일 때 한 번 알린다(덤불이 바스락거리는 소리).
   */
  private stir(trap: Trap, x: number, foot: number): void {
    const ahead = this.config.hazard.trapStirAhead;
    const near = ahead > 0 && Math.abs(x - trap.data.x) <= ahead && Math.abs(foot - trap.root.y) <= STIR_HEIGHT;
    if (near && !trap.stirring) this.emit('trap-stir');
    trap.stirring = near;
    trap.stirTime = near ? trap.stirTime + FIXED_DT : 0;
  }

  private release(trap: Trap): void {
    if (trap.phase !== 'holding') return;
    trap.phase = 'spent';
    trap.remaining = 0;
    this.emit('trap-free');
  }

  // ---- 쓰러짐 ----

  /**
   * 길에서 쓰러져 있을 때. 연타하면 게이지가 차고, 다 차면 true를 준다. 결투처럼 심판이 세고, 다 세면 탈락이다.
   * 자를 구간이 없으면 게이지가 차지 않아 카운트가 끝나 탈락한다.
   */
  private struggle(tori: Tori, input: InputState, canCut: boolean): boolean {
    const { duel } = this.config;
    this.countElapsed += FIXED_DT / this.pace;
    // 처음 쓰러졌을 때는 다 세어도 탈락하지 않고 자르기를 기다린다(spare, PLAN 6.4)
    if (!this.spare && this.countElapsed + 1e-9 >= duel.countTo * duel.countSeconds) {
      this.lost = true;
      return false;
    }
    const full = this.gauge.step(input, this.config, canCut, duel.strugglePerInput, FIXED_DT / this.pace);
    if (this.gauge.pulses > 0) {
      tori.struggle(this.gauge.count % 2 === 0 ? 1 : -1);
      this.emit('struggle');
    }
    return full;
  }

  /** 심판 카운트(1부터). 길에서 쓰러져 있지 않으면 null이다. 결투의 카운트와 같은 값으로 센다. */
  get count(): number | null {
    if (!this.collapsed || this.cut || this.lost) return null;
    const { countSeconds, countTo } = this.config.duel;
    return Math.min(countTo, Math.floor(this.countElapsed / Math.max(countSeconds, FIXED_DT)) + 1);
  }
}

/** x에서 near에 가장 가까운 땅 윗면의 y. 그 x에 땅이 없으면 null이다. */
function nearestTop(terrain: readonly TerrainData[], x: number, near: number): number | null {
  const tops = surfacesAt(terrain, x);
  if (tops.length === 0) return null;
  return tops.reduce((best, top) => (Math.abs(top - near) < Math.abs(best - near) ? top : best));
}
