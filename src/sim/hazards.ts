import RAPIER from '@dimforge/rapier2d-compat';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { surfacesAt } from '../rooms/mapSheet';
import { appears } from '../rooms/rooms';
import type { BoulderData, LauncherData, Point, RockDropData, RoomData, TerrainData, TrapData } from '../rooms/rooms';
import { sceneAt } from '../rooms/scenes';
import type { GameState } from '../state/gameState';
import type { Tori } from '../tori/body';
import { SwingGate } from './breakables';
import { pressedStrike } from './inputState';
import type { InputState } from './inputState';
import type { Box } from './opponent';
import { boxOverlaps } from './opponent';
import { StruggleGauge } from './struggle';
import { boxesOverlap } from './strike';
import { Rock, Vine } from './vines';

/**
 * 길의 위험(PLAN 2.3): 덩굴 덫, 구르는 바위, 덩굴을 쏘는 장치, 그리고 길의 체력이 다 깎여 쓰러졌을 때의 꼬리 자르기(PLAN 6.1).
 * 덫은 서 있는 식물 한 줄기이거나 땅에 눕은 덩굴(#2)이고, 들어서면 토리를 묶는다. 묶기만 하고 체력은 깎지 않는다.
 * 장치가 쏜 덩굴은 보스의 덩굴처럼 길의 체력을 깎고 짧게 묶는다.
 * 바위는 토리를 밀어내 길의 체력을 깎고, 그 위험 앞의 안전한 자리(BoulderData.safe, 없으면 장면 입구)에 다시 세운다.
 * 덫과 바위는 물리 바디가 아니다. 판정은 이 파일이 하고, 바위는 땅의 윗면(방 데이터의 지형)을 따라 코드가 옮긴다(CLAUDE.md 반드시 지킬 것 4번).
 * 방을 다시 만들면 처음 배치로 돌아간다. 그래서 회귀하거나 돌려보내면 덫과 바위가 처음 자리에 있다.
 */

/** 그리기 쪽이 연출을 붙일 일 */
export type HazardEvent =
  | 'trap-caught'
  | 'trap-free'
  | 'trap-stir'
  | 'boulder-warn'
  | 'boulder-roll'
  | 'boulder-hit'
  | 'struggle'
  | 'down'
  | 'rock-fall'
  | 'rock-break'
  | 'rock-hit'
  | 'launcher-shot'
  | 'launcher-hit'
  | 'launcher-down'
  | 'vine-cut'
  | 'vine-bind';

/** 덫의 단계. 걸리기를 기다림(armed) → 묶음(holding) → 풀림(spent). 풀린 덫은 토리가 덫 밖으로 나가면 다시 걸리기를 기다린다. */
export type TrapPhase = 'armed' | 'holding' | 'spent';

/**
 * 바위의 단계. 멈춰 있음(waiting) → 구르기 전에 제자리에서 흔들림(warning) → 굴러감(rolling) → 사라짐(gone).
 * 흔들리는 동안(hazard.boulderWarnSeconds) 땅이 울리고 화면이 흔들린다(2026-12-14 팀 회의, 조짐).
 */
export type BoulderPhase = 'waiting' | 'warning' | 'rolling' | 'gone';

/** 숨은 덫이 들썩이는 것을 보는 높이(m). 토리의 발이 뿌리의 땅에서 위아래로 이 안이어야 한다. 다른 층을 지날 때는 들썩이지 않는다. */
const STIR_HEIGHT = 1.5;

/** 덫이 덮은 땅을 재는 점의 수 */
const TRAP_SAMPLES = 9;
/** 풀린 식물은 토리가 걸리는 범위에서 이만큼(m) 더 떨어져야 다시 걸리기를 기다린다. 풀리자마자 한 걸음에 다시 묶이지 않게 한다. */
const PLANT_REARM = 0.25;

/** 늘어진 덩굴에 닿았다고 보는 토리 몸의 높이(m, 발에서 위로). 자리값이다(2026-12-16) */
const HANG_BODY = 0.45;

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

  /** 한 자리에 서 있는 식물인지(TrapData.height). 위에서 늘어진 덩굴(hangTop)도 몸이 닿으면 걸리므로 여기에 든다. 아니면 땅에 깔린 띠다. */
  get standing(): boolean {
    return this.data.height !== undefined || this.data.hangTop !== undefined;
  }

  /** x에서의 땅 윗면. 덮은 땅의 점(ground) 사이를 곧게 잇는다. 폭 밖이면 가까운 끝이다. */
  groundAt(x: number): number {
    const { ground } = this;
    const i = ground.findIndex((point) => point.x >= x);
    if (i <= 0) return ground[i === 0 ? 0 : ground.length - 1].y;
    const [a, b] = [ground[i - 1], ground[i]];
    return a.y + ((b.y - a.y) * (x - a.x)) / Math.max(b.x - a.x, 1e-6);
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
    const { width, height = 0, hangTop } = this.data;
    if (hangTop !== undefined) {
      // 늘어진 덩굴은 몸(발에서 HANG_BODY 위까지)이 덩굴의 위 끝과 아래 끝 사이에 겹치면 걸린다
      if (foot - HANG_BODY > this.data.y || foot < hangTop) return false;
      const half = width / 2 + margin;
      return Math.max(fromX, x) >= this.data.x - half && Math.min(fromX, x) <= this.data.x + half;
    }
    const { y } = this.root;
    if (foot <= y - height || foot > y + reach) return false;
    const half = width / 2 + margin;
    return Math.max(fromX, x) >= this.data.x - half && Math.min(fromX, x) <= this.data.x + half;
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
  /** 토리가 계기 선(trigger.pastX)의 왼쪽에 있은 적이 있는지 */
  seenLeft = false;
  /** 구르기 전에 제자리에서 흔들린 시간(초). 흔들리는 동안(warning)에만 는다. */
  warned = 0;

  private readonly terrain: readonly TerrainData[];
  /** 지금 굴러가는 땅 윗면의 y */
  private groundY: number;

  constructor(data: BoulderData, terrain: readonly TerrainData[]) {
    this.data = data;
    this.terrain = terrain;
    this.x = data.x;
    this.groundY = nearestTop(terrain, data.x, data.y) ?? data.y;
    this.y = this.groundY - this.radius;
  }

  get radius(): number {
    return this.data.diameter / 2;
  }

  /** 땅의 윗면을 따라 한 스텝 굴러간다. 땅이 없거나 끝(endX)에 닿으면 사라진다. */
  roll(): void {
    const { direction, speed, endX } = this.data;
    const dx = direction * speed * FIXED_DT;
    const x = this.x + dx;
    const top = nearestTop(this.terrain, x, this.groundY);
    if (top === null || (x - endX) * direction >= 0) {
      this.phase = 'gone';
      return;
    }
    this.x = x;
    this.groundY = top;
    this.y = top - this.radius;
    this.angle += dx / Math.max(this.radius, 1e-3);
  }
}

/**
 * 떨어지는 바위 조각의 단계. 토리를 기다림(waiting) → 떨어질 자리에 표시가 깜빡임(warning) → 떨어짐(falling) → 부서짐(spent).
 * 부서진 뒤에는 토리가 hazard.rockAhead보다 멀어지면 다시 기다린다.
 */
export type RockDropPhase = 'waiting' | 'warning' | 'falling' | 'spent';

/** 부서진 조각은 토리가 hazard.rockAhead보다 이만큼(m) 더 멀어져야 다시 떨어진다. 경계에서 오가도 되풀이해 떨어지지 않게 한다. */
const ROCK_REARM = 0.5;
/** 조각을 부르는 높이(m). 토리의 몸통이 닿을 땅에서 이만큼 위까지 있어야 한다. */
const ROCK_LAYER = 4;

/** 길에 떨어지는 바위 조각 하나(새 계획 8.2의 #9). 보스 2페이즈의 조각(sim/vines.ts의 Rock)과 값(config의 bossRock)을 그대로 쓴다. */
export class RockDrop {
  readonly data: RockDropData;
  phase: RockDropPhase = 'waiting';
  /** 떨어지는 조각. 부서진 먼지가 다 가라앉으면 없다 */
  rock: Rock | null = null;
  /** 표시가 뜬 뒤 지난 시간(초) */
  private warned = 0;
  private readonly seed: number;

  constructor(data: RockDropData, seed: number) {
    this.data = data;
    this.seed = seed;
  }

  /** 떨어질 자리의 표시. 보스의 것(Duel.rockWarning)과 같은 꼴이다. 예고하는 동안이 아니면 없다. */
  warning({ bossRock }: GameConfig): { x: number; y: number; width: number; progress: number } | null {
    if (this.phase !== 'warning') return null;
    const { x, y } = this.data;
    return { x, y, width: bossRock.size, progress: this.warned / Math.max(bossRock.warnSeconds, 1e-3) };
  }

  /** 토리가 조각을 부르는 거리 안에 있는지. margin만큼 넓혀 잴 수 있다. */
  near({ x, y }: Point, { hazard }: GameConfig, margin = 0): boolean {
    return Math.abs(x - this.data.x) <= hazard.rockAhead + margin && y <= this.data.y && y >= this.data.y - ROCK_LAYER;
  }

  /** 한 스텝 진행한다. here는 토리가 이 장면에 있는지다. 이번 스텝에 떨어지기 시작했거나 땅에 닿아 부서졌으면 그것을 준다. */
  step(tori: Point, here: boolean, config: GameConfig): 'fall' | 'break' | null {
    const { bossRock } = config;
    if (this.phase === 'waiting' && here && this.near(tori, config)) {
      this.phase = 'warning';
      this.warned = 0;
    } else if (this.phase === 'spent' && !this.rock && !(here && this.near(tori, config, ROCK_REARM))) this.phase = 'waiting';
    if (this.phase === 'warning') {
      this.warned += FIXED_DT;
      if (this.warned + 1e-9 < bossRock.warnSeconds) return null;
      this.phase = 'falling';
      this.rock = new Rock(this.data.x, this.data.y - bossRock.dropHeight, this.data.y, this.seed);
      return 'fall';
    }
    if (!this.rock) return null;
    const broke = this.rock.fall(bossRock);
    if (this.rock.broken !== null) this.phase = 'spent';
    if (this.rock.gone) this.rock = null;
    return broke ? 'break' : null;
  }
}

/** 장치의 단계. 시든 장치는 dead에 머문다. 토리가 그 장면 밖에 있으면 쉰다(idle). 안에 들어서면 기다림(rest)과 예고(windup)를 되풀이하고, 예고가 끝날 때 쏜다. */
export type LauncherPhase = 'idle' | 'rest' | 'windup' | 'dead';

/**
 * 저절로 덩굴을 쏘는 장치 하나(PLAN 2.3, 10절 묶음 너). 물리 바디가 아니라서 길을 막지는 않지만, 몸에 닿으면 덫처럼 묶는다.
 * 꼬리로 launcher.health번 치면 시들어 더 쏘지도 묶지도 않는다(2026-12-16 사용자 결정). 예전에는 쳐도 지나가도 아무 일이 없어
 * 무엇을 하라는 것인지 알 수 없었다(known-issues 174번).
 */
export class Launcher {
  readonly data: LauncherData;
  phase: LauncherPhase = 'idle';
  /** 지금 단계에 들어선 뒤 지난 시간(초) */
  elapsed = 0;
  /** 남은 체력. 맨꼬리의 한 번이 1이다. 그리는 쪽이 이만큼 감긴 덩굴을 남긴다. */
  health: number;
  /** 맞아서 흔들리는 남은 시간(초) */
  flash = 0;
  /** 몸에 닿아 묶은 토리가 아직 벗어나지 않았는지. 풀리자마자 다시 묶지 않는다. */
  clung = false;
  private readonly gate = new SwingGate();

  constructor(data: LauncherData, { launcher }: GameConfig, dead: boolean) {
    this.data = data;
    this.health = dead ? 0 : launcher.health;
    if (dead) this.phase = 'dead';
  }

  get dead(): boolean {
    return this.phase === 'dead';
  }

  /** 치면 맞는 몸 */
  box({ launcher }: GameConfig): Box {
    const { x, y } = this.data;
    return { left: x - launcher.bodyWidth / 2, right: x + launcher.bodyWidth / 2, top: y - launcher.bodyHeight, bottom: y };
  }

  /**
   * 토리의 몸통 가운데가 이번 스텝에 몸을 지나갔는지(fromX에서 x까지). 발이 몸의 위 끝보다 높으면 뛰어넘은 것이다. 덫(Trap.reaches)과 같은 규칙이다.
   * margin만큼 폭을 양쪽으로 넓혀 잴 수 있다.
   */
  reaches(fromX: number, x: number, foot: number, config: GameConfig, margin = 0): boolean {
    const { top, bottom } = this.box(config);
    const half = config.launcher.bindWidth / 2 + margin;
    return foot > top && foot <= bottom + config.hazard.trapReach && Math.max(fromX, x) >= this.data.x - half && Math.min(fromX, x) <= this.data.x + half;
  }

  /** 꼬리 타격을 본다. 한 번 휘두를 때 한 번 맞는다. 맞았으면 true다. */
  strike(touching: boolean, swinging: boolean, damage: number, config: GameConfig): boolean {
    if (this.dead || !this.gate.take(touching, swinging, config.duel.strikeCooldownSeconds)) return false;
    this.hurt(damage, config);
    return true;
  }

  /** 맞았다. 쏘려던 것이 끊기고 쉼부터 다시 센다. 붙어서 치는 동안에는 쏘지 못하므로, 다가가서 치는 것이 물러나는 것보다 낫다. */
  hurt(damage: number, config: GameConfig): void {
    this.health = Math.max(0, this.health - damage);
    this.flash = config.breakable.flashSeconds;
    this.phase = this.health <= 1e-6 ? 'dead' : 'rest';
    this.elapsed = 0;
  }

  /** 예고가 얼마나 지났는지(0~1). 예고 중이 아니면 null이다. 그리는 쪽이 깜빡임과 점선을 띄운다. */
  warning({ launcher }: GameConfig): number | null {
    if (this.phase !== 'windup') return null;
    return Math.min(1, this.elapsed / Math.max(launcher.windupSeconds, 1e-3));
  }

  /** 덩굴이 나가는 자리. 장치의 가운데에서 보스의 덩굴과 같은 높이(bossVine.height)다. 덩굴의 끝이 여기서 나간다. */
  muzzle({ bossVine }: GameConfig): Point {
    return { x: this.data.x, y: this.data.y - bossVine.height };
  }

  /**
   * 한 스텝 진행한다. active는 토리가 장면 안에 있는지다. 들어서면 intervalSeconds - windupSeconds를 쉬고 windupSeconds 예고한 뒤 쏘므로,
   * 쏘는 간격은 intervalSeconds다. 이번 스텝에 쐈으면 true다.
   */
  step(active: boolean, { launcher }: GameConfig): boolean {
    this.gate.tick();
    this.flash = Math.max(0, this.flash - FIXED_DT);
    if (this.dead) return false;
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
 * 한 방의 덫과 바위, 덩굴을 쏘는 장치. Simulation이 스텝마다 앞뒤로 부른다. 방을 다시 만들면 새로 만든다.
 * 묶인 동안(bound)은 꼬리 공격만 받고, 쓰러진 동안(collapsed)과 입구로 돌아가는 동안(returnScene)은 입력을 모두 막는다.
 * 쓰러진 동안(mashing)에는 E를 읽어 게이지를 채운다.
 */
export class Hazards {
  readonly traps: readonly Trap[];
  readonly boulders: readonly Boulder[];
  readonly launchers: readonly Launcher[];
  /** 길에 떨어지는 바위 조각 */
  readonly rockDrops: readonly RockDrop[];
  /** 장치가 쏘아 날아가는 덩굴 */
  vines: Vine[] = [];
  /** 날아온 덩굴에 묶여 남은 시간(초). 0보다 크면 덫처럼 꼬리 공격만 된다. */
  vineBind = 0;
  readonly gauge = new StruggleGauge();
  /** 게이지가 다 차서 꼬리를 잘랐는지. 회귀할 때까지 게이지를 가득 찬 채로 보여 준다. */
  cut = false;
  /** 쓰러진 뒤 실제로 지난 시간(초) */
  private downElapsed = 0;
  /**
   * 세상이 흐르는 빠르기(1이면 그대로). 위기에 세상이 느려지면 Simulation이 스텝마다 넣는다(cut.crisisSlow).
   * 탈락까지의 시간과 연타 게이지는 이것으로 나눠 실제 시간으로 센다.
   */
  pace = 1;
  /** 처음 쓰러졌는지. 그러면 시간이 다 되어도 탈락하지 않는다(PLAN 6.4, cut.spareFirstDown). Simulation이 스텝마다 넣는다. */
  spare = false;
  /** 시간이 다 되도록 자르지 않아 탈락했는지 */
  lost = false;
  /** 길의 체력이 다 깎여 쓰러져 있는지(road.health, PLAN 2.3). 시야가 좁아지는 동안 연타하면 게이지가 차서 꼬리를 자른다. */
  collapsed = false;
  /** 이번 스텝에 바위, 바위 조각, 날아온 덩굴이 토리를 때린 쪽과 깎을 체력. Simulation이 꺼내 간다(takeStruck). */
  private struck: { side: number; damage: number } | null = null;
  /** 바위나 밀치기에 맞아 돌아갈 장면. 돌아가기 전까지 입력을 막는다. 화면은 어둡게 하지 않는다(PLAN 6.1). */
  returnScene: number | null = null;
  /** 돌아가서 설 안전한 자리(발밑)와 보는 쪽. null이면 returnScene의 입구로 간다. */
  returnTo: { at: Point; facing: 1 | -1 } | null = null;
  /** 구덩이에 떨어졌을 때처럼 마지막으로 디딘 안전한 자리로 돌아가는지(떨어지는 바위 조각, 새 계획 6.1). 그 자리는 Simulation이 적어 둔다. */
  returnToFooting = false;
  /** 돌아가기 시작한 뒤 지난 시간 */
  returnElapsed = 0;
  /** 지난 스텝에 본 토리의 가로 자리. 서 있는 식물이 지나온 자리를 볼 때 쓴다. */
  private lastX: number | null = null;

  private readonly config: GameConfig;
  private readonly emit: (event: HazardEvent) => void;
  /** 방 좌표의 한 점이 든 장면의 번호. 장치와 바위의 계기가 토리가 그 장면에 있는지 본다(known-issues 80번). */
  private readonly sceneOf: (point: Point) => number | null;

  /** launchersDown은 이미 시든 장치의 id다(상태의 launchersDown). rewinds는 방을 만들 때의 회귀 횟수다. 회귀 횟수 범위(minRewinds, maxRewinds) 밖의 덫과 바위는 놓지 않는다. */
  constructor(room: RoomData, config: GameConfig, rewinds: number, launchersDown: readonly string[], emit: (event: HazardEvent) => void) {
    this.config = config;
    this.emit = emit;
    this.sceneOf = (point) => sceneAt(room, point)?.number ?? null;
    this.traps = (room.traps ?? []).filter((trap) => appears(trap, rewinds)).map((trap) => new Trap(trap, rewinds, room.terrain));
    const boulders = config.hazard.boulders ? (room.boulders ?? []) : [];
    this.boulders = boulders.filter((boulder) => appears(boulder, rewinds)).map((boulder) => new Boulder(boulder, room.terrain));
    for (const boulder of this.boulders) {
      const { trap } = boulder.data.trigger;
      if (trap && !(room.traps ?? []).some(({ id }) => id === trap)) throw new Error(`바위 ${boulder.data.id}의 계기 덫 ${trap}가 방에 없다`);
    }
    this.launchers = (room.launchers ?? []).map((launcher) => new Launcher(launcher, config, launchersDown.includes(launcher.id)));
    this.rockDrops = (room.rockDrops ?? []).map((drop, i) => new RockDrop(drop, i + 1));
  }

  /** 덫이나 날아온 덩굴, 장치의 몸에 묶여 있는지. 이동, 점프, 대시를 막고 꼬리 공격만 받는다. */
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

  /** 돌아갈 때가 됐는지. Simulation이 스텝 끝에서 보고 방을 다시 만든다(안전한 자리가 있으면 거기, 없으면 장면 입구). */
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
    this.returnTo = null;
    this.returnToFooting = false;
    this.returnElapsed = 0;
  }

  /** 이번 스텝에 구르는 바위, 바위 조각, 날아온 덩굴에 맞았으면 맞은 쪽과 깎을 길의 체력을 주고 지운다. 아니면 null이다. */
  takeStruck(): { side: number; damage: number } | null {
    const { struck } = this;
    this.struck = null;
    return struck;
  }

  /**
   * 길의 체력이 다 깎여 쓰러진다(road.health, PLAN 2.3). 첫 전투에서 쓰러졌을 때처럼 배를 위로 하고 눕고, 시야가 좁아지는 동안 E를 연타하면
   * 게이지가 차서 꼬리를 자른다(자르는 것은 Simulation이 한다). 시간이 다 되도록 자르지 않으면 탈락이고 빠른 엔딩으로 간다.
   * road.cutWhenDown을 끄면 쓰러지자마자 탈락이다. 입구로 돌아가던 중이면 돌아가지 않는다. side는 밀려난 쪽이다.
   */
  collapse(tori: Tori, side: number): void {
    if (this.collapsed) return;
    for (const trap of this.traps) this.release(trap);
    this.vineBind = 0;
    this.returnScene = null;
    this.returnTo = null;
    this.returnToFooting = false;
    this.collapsed = true;
    this.downElapsed = 0;
    this.gauge.reset();
    tori.motion.stopDash();
    tori.knockDown(side);
    if (!this.config.road.cutWhenDown) this.lost = true;
    this.emit('down');
  }

  /** 지금 벌어지는 결투의 이름(DuelData.id). 결투 동안에만 나타나는 덩굴(TrapData.duel)이 본다. Simulation이 스텝마다 채운다 */
  activeDuels: ReadonlySet<string> = new Set();

  /**
   * 물리 스텝 직전. input은 막기 전의 입력이다(묶였거나 쓰러져 있어도 연타는 읽는다). canCut은 자를 구간이 남았는지다.
   * 버둥거림 게이지가 다 찬 스텝에 true를 준다. 그때 자르는 것은 Simulation이 한다.
   */
  beforeStep(tori: Tori, input: InputState, canCut: boolean): boolean {
    if (this.returnScene !== null) this.returnElapsed += FIXED_DT;
    let full = false;
    if (this.mashing && !this.cut) full = this.struggle(tori, input, canCut);
    // 지난 스텝의 자리. 대시는 한 스텝에 0.3m까지 가므로, 좁은 줄기를 건너뛰지 않게 지나온 자리도 본다
    const { x } = tori.position;
    const from = this.lastX ?? x;
    this.lastX = x;
    this.stepTraps(tori, input, from);
    this.stepLaunchers(tori, input, from);
    this.stepBoulders(tori);
    this.stepRockDrops(tori);
    return full;
  }

  /** 물리 스텝 직후. 날아가는 덩굴과 굴러가는 바위가 토리의 몸통이나 머리에 닿았는지 본다. */
  afterStep(tori: Tori): void {
    if (this.collapsed || this.returnScene !== null) return;
    this.hitVines(tori);
    for (const boulder of this.boulders) {
      if (boulder.phase !== 'rolling' || !touches(tori, boulder, this.config.hazard.boulderHitShare)) continue;
      this.hit(tori, boulder);
      return;
    }
    this.hitRocks(tori);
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
      if (vine.gone || !touches(vine.box(this.config.bossVine))) continue;
      vine.gone = true;
      this.emit('vine-cut');
    }
    this.vines = this.vines.filter(({ gone }) => !gone);
  }

  // ---- 덩굴을 쏘는 장치 ----

  /**
   * 꼬리(불과 독니도 같다)가 장치를 친다. 한 번 휘두를 때 한 번 맞고, damage만큼 체력이 준다. 다하면 시들고 상태의 launchersDown에 적는다.
   * hit은 맞은 자리를 알린다(맞은 표시와 히트스톱).
   */
  strikeLaunchers(touches: (box: Box) => boolean, swinging: boolean, damage: number, state: GameState, hit: (at: Point) => void): void {
    for (const launcher of this.launchers) {
      if (launcher.strike(swinging && touches(launcher.box(this.config)), swinging, damage, this.config)) this.landOn(launcher, state, hit);
    }
  }

  /** 날아가는 표창이 이번 스텝에 지나가는 네모(sweep)가 장치에 닿으면 맞힌다. 맞혔으면 true다. */
  shootLaunchers(sweep: Box, damage: number, state: GameState, hit: (at: Point) => void): boolean {
    const met = this.launchers.find((launcher) => !launcher.dead && boxesOverlap(sweep, launcher.box(this.config)));
    if (!met) return false;
    met.hurt(damage, this.config);
    this.landOn(met, state, hit);
    return true;
  }

  private landOn(launcher: Launcher, state: GameState, hit: (at: Point) => void): void {
    const { id, x, y } = launcher.data;
    hit({ x, y: y - this.config.launcher.bodyHeight / 2 });
    this.emit('launcher-hit');
    if (!launcher.dead) return;
    // 몸에 묶여 있던 토리도 풀린다
    if (launcher.clung) this.vineBind = 0;
    if (!state.launchersDown.includes(id)) state.launchersDown.push(id);
    this.emit('launcher-down');
  }

  /**
   * 장치를 진행하고 덩굴을 날린다. 장치는 토리가 그 장면에 있을 때만 쏜다. 날아온 덩굴에 묶인 시간은 덫처럼 꼬리 공격을 누를 때마다
   * hazard.trapAttackCut만큼 줄고, 덩굴을 끊는 무기로는 한 번에 풀린다(PLAN 2.4).
   */
  private stepLaunchers(tori: Tori, input: InputState, from: number): void {
    const { config } = this;
    const scene = this.launchers.length > 0 ? this.sceneOf(tori.position) : null;
    const foot = tori.position.y + tori.standDistance;
    for (const launcher of this.launchers) {
      this.cling(launcher, tori, from, foot);
      if (!launcher.step(scene === launcher.data.scene, config)) continue;
      const { x, y } = launcher.muzzle(config);
      this.vines.push(new Vine(x, y, launcher.data.direction, launcher.data.range));
      this.emit('launcher-shot');
    }
    for (const vine of this.vines) vine.fly(config.bossVine);
    this.vines = this.vines.filter(({ gone }) => !gone);
    if (this.vineBind <= 0) return;
    this.vineBind = Math.max(0, this.vineBind - FIXED_DT);
    if (input.pressed.attack && tori.weapon.cutsVines) this.vineBind = 0;
    else if (pressedStrike(input)) this.vineBind = Math.max(0, this.vineBind - config.hazard.trapAttackCut);
  }

  /** 장치의 몸에 닿으면 덫처럼 묶는다. 대시로도 지나가지 못한다. 벗어났다가 다시 닿아야 또 묶는다. */
  private cling(launcher: Launcher, tori: Tori, from: number, foot: number): void {
    const { x } = tori.position;
    if (launcher.clung) {
      if (!launcher.reaches(x, x, foot, this.config, PLANT_REARM)) launcher.clung = false;
      return;
    }
    if (launcher.dead || tori.downed || this.returnScene !== null || !launcher.reaches(from, x, foot, this.config)) return;
    launcher.clung = true;
    this.vineBind = Math.max(this.vineBind, this.config.launcher.bindSeconds);
    tori.motion.stopDash();
    this.emit('vine-bind');
  }

  /**
   * 날아가는 덩굴이 토리의 몸통이나 머리에 닿으면 길의 체력이 road.vineDamage만큼 깎이고, 보스의 덩굴과 같은 시간(bossVine.bindSeconds)만
   * 묶인다. 대시하는 동안에는 지나간다(PLAN 2.7). 2026-12-16까지는 1.5초 묶기만 해서, 보스의 덩굴은 아프지 않다고 거꾸로 가르쳤다(known-issues 210번).
   */
  private hitVines(tori: Tori): void {
    if (tori.dashing || tori.downed) return;
    for (const vine of this.vines) {
      if (vine.gone) continue;
      const box = vine.box(this.config.bossVine);
      if (!tori.colliders.some((collider) => boxOverlaps(collider, box))) continue;
      vine.gone = true;
      this.vineBind = Math.max(this.vineBind, this.config.bossVine.bindSeconds);
      tori.motion.stopDash();
      this.struck = { side: vine.direction, damage: this.config.road.vineDamage };
      this.emit('vine-bind');
    }
    this.vines = this.vines.filter(({ gone }) => !gone);
  }

  // ---- 덫 ----

  private stepTraps(tori: Tori, input: InputState, from: number): void {
    const { hazard } = this.config;
    const { x, y } = tori.position;
    const foot = y + tori.standDistance;
    for (const trap of this.traps) {
      // 결투가 벌어지는 동안에만 나타나는 덩굴은 그 밖에서는 걸지 않는다
      if (trap.data.duel !== undefined && !this.activeDuels.has(trap.data.duel)) {
        if (trap.phase === 'holding') this.release(trap);
        continue;
      }
      switch (trap.phase) {
        case 'armed':
          if (!trap.revealed) this.stir(trap, x, foot);
          // 서 있는 식물은 몸이 닿으면, 깔린 띠는 땅에 디딘 채 그 위에 오면 걸린다. 쓰러져 있으면 걸리지 않는다.
          if (tori.downed) break;
          // 눕은 덩굴은 비탈을 따라 놓이므로, 발 높이는 덫의 가운데가 아니라 발밑의 땅과 비교한다
          if (trap.standing ? !trap.reaches(from, x, foot, hazard.trapReach) : !tori.grounded || !trap.covers(x) || Math.abs(foot - trap.groundAt(x)) > hazard.trapReach) break;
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
          if (input.pressed.attack && tori.weapon.cutsVines) trap.remaining = 0;
          else if (pressedStrike(input)) trap.remaining -= hazard.trapAttackCut;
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
    const near = ahead > 0 && Math.abs(x - trap.data.x) - trap.data.width / 2 <= ahead && Math.abs(foot - trap.root.y) <= STIR_HEIGHT;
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

  // ---- 바위 ----

  private stepBoulders(tori: Tori): void {
    for (const boulder of this.boulders) {
      // 꼬리를 자른 뒤에는 새로 굴러오지 않는다. 흔들리던 바위는 제자리에 선다
      if (this.cut && boulder.phase === 'warning') boulder.phase = 'waiting';
      if (!this.cut && boulder.phase === 'waiting' && this.triggered(boulder, tori)) {
        boulder.phase = 'warning';
        boulder.warned = 0;
        this.emit('boulder-warn');
      }
      if (boulder.phase === 'warning') {
        boulder.warned += FIXED_DT;
        if (boulder.warned + 1e-9 >= this.config.hazard.boulderWarnSeconds) {
          boulder.phase = 'rolling';
          this.emit('boulder-roll');
        }
      }
      if (boulder.phase === 'rolling') boulder.roll();
    }
  }

  /** 계기 가운데 하나라도 맞는지. 덫은 지금 묶고 있으면 맞는다. */
  private triggered(boulder: Boulder, tori: Tori): boolean {
    const { trigger } = boulder.data;
    if (trigger.trap && this.traps.some(({ data, phase }) => data.id === trigger.trap && phase === 'holding')) return true;
    if (trigger.pastX === undefined) return false;
    // 그 장면의 그림 안에서만 본다. 같은 x의 다른 층을 걸을 때는 굴러오지 않는다(known-issues 80번)
    if (trigger.scene !== undefined && this.sceneOf(tori.position) !== trigger.scene) return false;
    const { x } = tori.position;
    // 왼쪽에서 넘어올 때만이다. 다음 장면에서 거꾸로 걸어 들어오면 처음부터 선의 오른쪽이라 굴러오지 않는다.
    if (x <= trigger.pastX) boulder.seenLeft = true;
    // 뛰어서 선을 넘는 동안에는 기다리고, 땅에 내려선 뒤에 굴러온다. 덫을 넘어 내려서기도 전에 바위가 굴러와
    // 내려서자마자 다시 뛰어야 했다(2026-12-06 사용자 지적, known-issues 75번)
    return boulder.seenLeft && x > trigger.pastX && tori.grounded;
  }

  /**
   * 바위가 토리에 닿았다. 토리를 바위가 가는 쪽으로 밀어내고, returnSeconds 뒤에 그 위험 앞의 안전한 자리(safe, 없으면 장면 입구)에
   * 다시 세운다. 화면은 어둡게 하지 않는다. 꼬리는 그대로이고 길의 체력이 깎인다(PLAN 6.1, Simulation이 takeStruck으로 깎는다).
   */
  private hit(tori: Tori, boulder: Boulder): void {
    const { hazard } = this.config;
    for (const trap of this.traps) this.release(trap);
    this.vineBind = 0;
    tori.motion.stopDash();
    tori.knockback(boulder.data.direction, hazard.hitPush, hazard.hitLift);
    const { data } = boulder;
    this.returnScene = data.scene;
    this.returnTo = data.safe ? { at: data.safe, facing: data.direction === 1 ? -1 : 1 } : null;
    this.returnToFooting = false;
    this.returnElapsed = 0;
    this.struck = { side: data.direction, damage: this.config.road.health * this.config.road.boulderDamageShare };
    this.emit('boulder-hit');
  }

  // ---- 떨어지는 바위 조각 ----

  /** 조각을 진행한다. 쓰러지거나 돌아가는 동안에는 새로 부르지 않고, 떨어지던 것만 마저 떨어진다. */
  private stepRockDrops(tori: Tori): void {
    const { position } = tori;
    const scene = this.rockDrops.length > 0 && !this.collapsed && this.returnScene === null ? this.sceneOf(position) : null;
    for (const drop of this.rockDrops) {
      const happened = drop.step(position, scene === drop.data.scene, this.config);
      if (happened) this.emit(happened === 'fall' ? 'rock-fall' : 'rock-break');
    }
  }

  /**
   * 떨어지는 조각이 토리의 몸통이나 머리에 닿으면 보스전처럼 조각의 반대쪽으로 밀려나고 조각은 부서진다. 길의 체력이 road.rockDamage만큼
   * 깎이고, returnSeconds 뒤에 마지막으로 디딘 안전한 자리에 다시 선다(새 계획 6.1). 대시하는 동안에는 지나간다.
   */
  private hitRocks(tori: Tori): void {
    if (tori.dashing || tori.downed) return;
    const { bossRock, road } = this.config;
    for (const { rock, data } of this.rockDrops) {
      const box = rock?.box(bossRock);
      if (!rock || !box || !tori.colliders.some((collider) => boxOverlaps(collider, box))) continue;
      rock.shatter();
      for (const trap of this.traps) this.release(trap);
      this.vineBind = 0;
      tori.motion.stopDash();
      const side = Math.sign(tori.position.x - rock.x) || 1;
      tori.knockback(side, bossRock.knockback, bossRock.lift);
      this.returnScene = data.scene;
      this.returnTo = null;
      this.returnToFooting = true;
      this.returnElapsed = 0;
      this.struck = { side, damage: road.rockDamage };
      this.emit('rock-hit');
      this.emit('rock-break');
      return;
    }
  }

  // ---- 쓰러짐 ----

  /**
   * 길에서 쓰러져 있을 때. 연타하면 게이지가 차고, 다 차면 true를 준다. 결투처럼 duel.downSeconds가 지나면 탈락이다.
   * 자를 구간이 없으면 게이지가 차지 않아 시간이 다 되어 탈락한다.
   */
  private struggle(tori: Tori, input: InputState, canCut: boolean): boolean {
    const { duel } = this.config;
    this.downElapsed += FIXED_DT / this.pace;
    // 처음 쓰러졌을 때는 시간이 다 되어도 탈락하지 않고 자르기를 기다린다(spare, PLAN 6.4)
    if (!this.spare && this.downElapsed + 1e-9 >= duel.downSeconds) {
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

  /** 쓰러진 뒤 탈락까지 지난 정도(0~1). 시야가 이만큼 좁아진다. 길에서 쓰러져 있지 않으면 null이다. 결투와 같은 시간을 쓴다. */
  get fading(): number | null {
    if (!this.collapsed || this.cut || this.lost) return null;
    return Math.min(1, this.downElapsed / Math.max(this.config.duel.downSeconds, FIXED_DT));
  }
}

/** 바위가 토리의 몸통이나 머리에 닿았는지. 맞는 원은 그림의 share배 크기이고 그림의 바닥에 붙어 있다(hazard.boulderHitShare) */
function touches(tori: Tori, boulder: Boulder, share: number): boolean {
  const radius = boulder.radius * share;
  const ball = new RAPIER.Ball(radius);
  const center = { x: boulder.x, y: boulder.y + boulder.radius - radius };
  return tori.colliders.some((collider) => collider.intersectsShape(ball, center, 0));
}

/** x에서 near에 가장 가까운 땅 윗면의 y. 그 x에 땅이 없으면 null이다. */
function nearestTop(terrain: readonly TerrainData[], x: number, near: number): number | null {
  const tops = surfacesAt(terrain, x);
  if (tops.length === 0) return null;
  return tops.reduce((best, top) => (Math.abs(top - near) < Math.abs(best - near) ? top : best));
}
