import RAPIER from '@dimforge/rapier2d-compat';
import type { Abilities } from '../config/abilities';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import type { SecondPhaseConfig, WaveConfig } from '../config/opponents';
import { collisionGroups } from '../physics/groups';
import { markOneWay } from '../physics/world';
import type { PhysicsWorld } from '../physics/world';
import type { DuelData, ScriptedEventData } from '../rooms/rooms';
import type { GameState } from '../state/gameState';
import type { Tori } from '../tori/body';
import { ArenaDevices } from './arenaDevices';
import type { DeviceSignal } from './arenaDevices';
import { Caterpillars } from './caterpillars';
import type { CaterpillarSignal } from './caterpillars';
import { Foresight } from './foresee';
import type { Threat } from './foresee';
import { pressedStrike } from './inputState';
import type { InputState } from './inputState';
import { boxOverlaps, Opponent } from './opponent';
import type { Box, FoeOrder, FoePhase } from './opponent';
import { ScriptedEvent } from './scripted';
import type { EventContext, EventSignal } from './scripted';
import { StruggleGauge } from './struggle';
import { Rock, Snare, Vine } from './vines';

/**
 * 결투의 단계(PLAN 7.6). 결투 밖(waiting) → 시작(starting) → 싸움(fighting) → 끝.
 * 싸움은 셋으로 끝난다. 상대의 체력이 0이면 승리(won)다. 토리의 체력이 0이면 쓰러짐(downed)으로 가고,
 * 거기서 꼬리를 자르면 회귀(cut), duel.downSeconds가 먼저 지나면 탈락(lost)이다.
 */
export type DuelPhase = 'waiting' | 'starting' | 'fighting' | 'downed' | 'won' | 'cut' | 'lost';

/** 그리기 쪽이 연출을 붙일 일. pinned는 대본 사건의 구조물에 깔린 것이다. */
export type DuelEvent =
  | 'duel-start'
  | 'tori-hurt'
  | 'down'
  | 'pinned'
  | 'struggle'
  | 'won'
  | 'lost'
  | 'vine-shot'
  | 'vine-cut'
  | 'snare-laid'
  | 'phase-two'
  | 'boss-climb'
  | 'rock-fall'
  | 'rock-break'
  | 'rope-hit'
  | 'rope-cut'
  | 'boss-crash'
  | 'foe-windup'
  | 'foe-attack'
  | 'foe-leap'
  | 'foe-stunned'
  | 'foe-break'
  | 'foe-crack'
  | 'foe-slam'
  | 'perch-fall'
  | DeviceSignal
  | CaterpillarSignal
  | 'foe-hit'
  | 'foe-block'
  | EventSignal;

/**
 * 첫 전투 상대가 내려찍은 자리에서 한쪽으로 땅을 타고 가는 충격파(config/opponents.ts의 WaveConfig, 2026-12-15).
 * x는 가운데, direction은 가는 쪽, travelled는 간 거리다. 정해 둔 빠르기로 옮기고 물리로 굴리지 않는다.
 */
export class Wave {
  travelled = 0;
  gone = false;
  constructor(
    public x: number,
    readonly direction: 1 | -1,
    readonly floorY: number,
  ) {}

  /** 한 스텝 간다. 가는 거리를 다 갔거나 결투장 끝(left, right)에 닿으면 사라진다. */
  move(wave: WaveConfig, left: number, right: number): void {
    const step = wave.speed * FIXED_DT;
    this.x += this.direction * step;
    this.travelled += step;
    if (this.travelled >= wave.range || this.x - wave.width / 2 <= left || this.x + wave.width / 2 >= right) this.gone = true;
  }

  box(wave: WaveConfig): Box {
    return { left: this.x - wave.width / 2, right: this.x + wave.width / 2, top: this.floorY - wave.height, bottom: this.floorY };
  }
}

/** 결투장 벽의 두께(m, 자리값) */
/** 결투장 벽의 두께(m). 전체 맵 보기의 설 자리 찾기(rooms/mapSheet.ts)도 이 값으로 벽 옆을 비킨다. */
export const WALL_WIDTH = 0.3;
/** 처음 한 번의 대본 사건이 일어나기 전에 두 참가자의 체력이 내려가지 않는 하한(scripted.forceFirst) */
const GUARD_HEALTH = 1;
/** 가시덤불 갑옷에 찔린 토리가 튕겨 나가는 속도와 떠오르는 속도(m/s). 능력표의 poise로 나눈다. 자리값이다 */
const THORN_KNOCKBACK = 4;
const THORN_LIFT = 1.5;
/** 2페이즈의 위쪽 발판의 두께(m). 길의 임시 발판과 같다. */
const PERCH_THICKNESS = 0.2;
/** 위쪽 발판은 토리의 몸이 이만큼(m) 안에 없을 때 굳는다. 뛰던 토리가 막 생긴 발판 안에 끼지 않게 한다. */
const PERCH_CLEAR = 0.15;

/**
 * 2페이즈의 위쪽 발판 하나(PLAN 7.9). 결투장 그림이 오지 않아 결투가 임시 발판으로 세운다. 2페이즈로 넘어갈 때 자리가 정해져 그리기 쪽이
 * 내려오는 모습을 그리고, 보스가 올라가기 시작한 뒤 토리의 몸과 겹치지 않을 때 굳는다(body가 생긴다). 1페이즈에는 없다.
 * 처음부터 있으면 발판 위에 선 토리에게 바닥을 나는 덩굴과 덫이 닿지 않는다.
 */
export interface Perch {
  box: Box;
  body: RAPIER.RigidBody | null;
}

/** 단계마다 상대에게 시키는 일 */
const ORDERS: Record<DuelPhase, FoeOrder> = {
  waiting: 'wait',
  starting: 'wait',
  fighting: 'fight',
  downed: 'retreat',
  won: 'wait',
  cut: 'retreat',
  lost: 'retreat',
};

/**
 * 결투장 하나의 진행. 벽, 상대, 두 참가자의 체력, 토리가 맞은 뒤의 경직과 무적, 쓰러진 뒤의 시간, 버둥거림 게이지를 들고 있다.
 * 체력은 결투 안에만 있는 값이라 게임 상태(state/)에 넣지 않는다. 이긴 결투만 상태의 duelsWon에 적는다.
 * 꼬리로 상대를 치는 판정은 sim/strike.ts가 하고, 여기서는 상대의 공격이 토리에 닿는지를 본다.
 * 결투에 딸린 대본 사건(sim/scripted.ts)도 여기서 진행한다. 구조물에 깔리면 쓰러졌을 때와 같은 단계(downed)로 가서
 * 같은 시간 제한과 버둥거림 게이지를 쓴다(PLAN 7.6).
 */
export class Duel {
  readonly data: DuelData;
  readonly opponent: Opponent;
  phase: DuelPhase = 'waiting';
  /** 지금 단계에 들어온 뒤 지난 시간 */
  elapsed = 0;
  /** 세상이 흐르는 빠르기(1이면 그대로). 위기에 세상이 느려지면 Simulation이 스텝마다 넣는다(cut.crisisSlow, sim/hazards.ts의 pace와 같다). */
  pace = 1;
  /** 켜면 싸우는 중에도 상대가 공격하지 않고 선 채로 기다린다. 보스전에서 떨어진 무기를 집는 동안 Simulation이 켠다(weapon.dropWaitSeconds) */
  holding = false;
  /** 처음 쓰러졌는지. 그러면 시간이 다 되어도 탈락하지 않는다(PLAN 6.4, cut.spareFirstDown). Simulation이 스텝마다 넣는다. */
  spare = false;
  readonly toriMaxHealth: number;
  toriHealth: number;
  /** 맞은 토리의 이동과 꼬리 입력이 먹지 않는 남은 시간 */
  stagger = 0;
  /** 맞은 토리가 다시 맞지 않는 남은 시간 */
  invulnerable = 0;
  /** 지난 자리로 돌아온 뒤 덫에도 걸리지 않는 남은 시간(sim/recall.ts). 덫은 invulnerable을 보지 않는다 */
  private sheltered = 0;
  /**
   * 토리가 맞기 직전에 Simulation에 묻는다(sim/recall.ts). fatal은 맞으면 쓰러지는지다. 참을 주면 그 타는 붙잡혀 아직 맞지 않은 것이다.
   * 넣지 않으면 모든 타가 그대로 들어온다.
   */
  holdBlow: ((fatal: boolean) => boolean) | null = null;
  /** 이번 스텝에 애벌레의 독으로 깎인 체력. 조금씩 새는 것이라 맞은 것으로 치지 않는다(Simulation의 flinch) */
  seeped = 0;
  readonly gauge = new StruggleGauge();
  /** 이 결투에 딸린 대본 사건 */
  readonly events: ScriptedEvent[] = [];
  /** 쓰러진 것이 대본 사건의 구조물에 깔려서인지 */
  pinned = false;
  /**
   * 다시 깔렸는데 자르지 않기로 해서(scripted.repinCuts), 마지막 저장 지점으로 돌아가 다시 할 때가 됐는지.
   * Simulation이 스텝 끝에서 보고 돌려보낸다.
   */
  retryDue = false;
  /** 보스가 쏜 덩굴(PLAN 2.1의 보스전). 싸우는 동안에만 있다. */
  vines: Vine[] = [];
  /** 보스가 깐 덩굴 덫 */
  snares: Snare[] = [];
  /** 첫 전투 상대가 내려찍어 보낸 충격파 */
  waves: Wave[] = [];
  /** 첫 전투 상대가 2페이즈에 들어선 것을 알렸는지 */
  private rageShown = false;
  /** 덩굴에 맞아 묶인 남은 시간 */
  vineBind = 0;
  /** 싸움 전 대사(DuelData.intro)를 띄웠는지. Simulation이 띄우고 적는다. 띄우기 전에는 결투가 시작되지 않는다. */
  introShown = false;
  /** 이긴 뒤 대사(DuelData.outro)를 띄웠는지 */
  outroShown = false;
  /** 2페이즈로 넘어갈 때의 대사(DuelData.rally)를 띄웠는지. Simulation이 띄우고 적는다. */
  rallyShown = false;
  /** 2페이즈의 보스가 떨어뜨린 바위 조각 */
  rocks: Rock[] = [];
  /** 2페이즈의 위쪽 발판. 2페이즈로 넘어가기 전에는 비어 있다. */
  perches: Perch[] = [];
  /** 위쪽 발판으로 오르는 디딤판(boss2.stepHeight). 발판과 같은 차례로 놓이고, 발판과 함께 나타난다. */
  steps: Perch[] = [];
  /** 결투장의 장치(보스전). 바닥을 쓸고 가는 빛과 솟는 가시다 */
  readonly devices: ArenaDevices | null;
  /** 천장 덤불과 애벌레(첫 전투). 덤불이 없는 결투장이면 null이다 */
  readonly caterpillars: Caterpillars | null;

  /** 쓰러질 타가 닿기 직전인지 미리 본다(sim/foresee.ts) */
  private readonly foresight = new Foresight();

  private readonly world: RAPIER.World;
  private readonly config: GameConfig;
  private readonly abilities: Abilities;
  private readonly emit: (event: DuelEvent) => void;
  /** 마지막으로 본 상대의 wounds. 바뀌면 'foe-hit'을 알린다. */
  private woundsSeen = 0;
  private woundDamageSeen = 0;
  /** 마지막으로 본 상대의 deflected. 바뀌었으면 맞은 타가 막힌 것이라 'foe-block'을 알린다 */
  private deflectedSeen = 0;
  /** 마지막으로 본 상대의 cracked. 바뀌었으면 맞는 무기로 칸을 채운 것이라 'foe-crack'을 알린다 */
  private crackedSeen = 0;
  /** 대시로 상대를 지나가던 토리가 대시가 끝난 뒤에도 상대와 겹쳐 있는 시간(초). 상대의 slipSeconds가 지나면 다시 맞는다 */
  private slipFor = 0;
  /** 방을 만들 때의 회귀 횟수 */
  private readonly rewinds: number;
  private walls: RAPIER.RigidBody[] = [];
  /** 싸우는 동안 사라지는 발판(TerrainData.vanishWith). 방을 만들 때 Room이 넘겨준다. */
  private vanishing: readonly RAPIER.Collider[] = [];
  /** 깔린 뒤 버둥거림으로 자르지 않고 다시 하기를 기다리는 중인지 */
  private retrying = false;
  /** 이번 스텝에 켜진 꼬리 불빛이 남았는지(자를 수 있는지) */
  private canCut = true;
  /** Simulation이 아직 꺼내지 않은, 상대를 맞힌 타마다 깎은 체력의 몫(최대 체력이 1). 맞힐 때마다 꼬리 게이지가 찬다(takeHits, PLAN 6.2). */
  private hitsPending: number[] = [];
  /** 깐 덫에 붙이는 번호 */
  private snareCount = 0;
  /** 떨어뜨린 바위 조각에 붙이는 번호. 그림의 모양을 정한다. */
  private rockCount = 0;
  /** 2페이즈로 넘어간 뒤 상대가 서서 기다린 시간 */
  private rallyFor = 0;

  /** 토리의 체력 상한에는 능력표의 maxHealth를 곱한다(PLAN 7.5). rewinds는 방을 만들 때의 회귀 횟수다. */
  constructor(
    physics: PhysicsWorld,
    data: DuelData,
    config: GameConfig,
    abilities: Abilities,
    emit: (event: DuelEvent) => void,
    rewinds = 0,
  ) {
    this.data = data;
    this.world = physics.raw;
    this.config = config;
    this.abilities = abilities;
    this.emit = emit;
    this.rewinds = rewinds;
    const share = data.opponent === 'opponent-1' ? config.duel.firstFightHealth : 1;
    this.toriMaxHealth = config.duel.toriHealth * share * abilities.maxHealth;
    this.toriHealth = this.toriMaxHealth;
    this.opponent = new Opponent(physics, data.opponent, data.opponentX, data.floorY, config, { left: data.left, right: data.right });
    const [inner, outer] = [data.left + WALL_WIDTH / 2, data.right - WALL_WIDTH / 2];
    this.devices = data.opponent === 'boss' ? new ArenaDevices(config, inner, outer) : null;
    // 회귀할 때마다 다른 차례로 나온다
    const seed = this.opponent.data.body.seed * 131 + rewinds;
    this.caterpillars = data.bushes ? new Caterpillars(config, data.bushes, data.floorY, inner, outer, seed) : null;
  }

  /** 벽이 닫혀 있는지 */
  get closed(): boolean {
    return this.walls.length > 0;
  }

  /** 결투 중인지(시작부터 끝나기 전까지). 전광판은 이때만 뜬다. */
  get active(): boolean {
    return this.phase === 'starting' || this.phase === 'fighting' || this.phase === 'downed';
  }

  /**
   * 꼬리로 칠 수 있는 상대. 싸우는 동안에만 있다. 맞아서 경직된 동안에는 없다.
   * 밀려나는 몸과 함께 꼬리가 상대에 대해 빨라져, 휘두르지 않았는데도 타격으로 잡혔다.
   */
  get target(): Opponent | null {
    return this.phase === 'fighting' && this.stagger === 0 ? this.opponent : null;
  }

  /** 쓰러진 뒤 탈락까지 지난 정도(0~1). 시야가 이만큼 좁아진다. 쓰러져 있고 시간이 흐르는 동안만 있다. */
  get fading(): number | null {
    if (!this.counting) return null;
    return Math.min(1, this.elapsed / Math.max(this.downSeconds, FIXED_DT));
  }

  /** 쓰러진 뒤 탈락할 때까지(초). 잔상을 골라 돌아가는 회귀를 쓰면 쓰러진 뒤에 할 일이 없으므로 짧다 */
  private get downSeconds(): number {
    const { duel, recall } = this.config;
    return recall.enabled ? recall.downSeconds : duel.downSeconds;
  }

  /** 대본 사건을 붙인다. 방을 만들 때 Room이 부른다. */
  addEvent(data: ScriptedEventData): ScriptedEvent {
    const { left, right, floorY } = this.data;
    const inside = { left: left + WALL_WIDTH / 2, right: right - WALL_WIDTH / 2, floorY };
    const event = new ScriptedEvent(data, this.config, this.rewinds, inside);
    this.events.push(event);
    return event;
  }

  /**
   * 싸우는 동안 사라질 발판을 받는다(PLAN 2.1의 첫 전투). 결투가 시작되면 사라지고 이기면 다시 생긴다.
   * 쓰러져 자르거나 탈락하면 방을 다시 만들므로 그때 처음 모습(있음)으로 돌아간다.
   */
  attachVanishing(colliders: readonly RAPIER.Collider[]): void {
    this.vanishing = colliders;
  }

  /** 싸우는 동안 사라지는 발판이 지금 사라져 있는지. 그리기 쪽이 본다. */
  get platformsGone(): boolean {
    return this.vanishing.length > 0 && !this.vanishing[0].isEnabled();
  }

  /** 맞은 뒤 경직 중이거나 쓰러져 있거나 기계가 깨어나는 장면이어서 토리의 이동과 꼬리 입력을 막아야 하는지 */
  get holdsTori(): boolean {
    return this.stagger > 0 || this.phase === 'downed' || this.phase === 'lost' || this.waking !== null;
  }

  /** 쓰러져서 연타로 게이지를 채우는 중인지. 그리는 쪽이 누를 키의 그림을 띄운다. 다시 깔려 자르지 않기로 한 때는 아니다. */
  get mashing(): boolean {
    return this.phase === 'downed' && !this.retrying;
  }

  /** 보스의 덩굴이나 덫에 묶여 있는지. 묶인 동안은 꼬리 공격만 된다(PLAN 2.3). */
  get bound(): boolean {
    return this.vineBind > 0 || this.snares.some(({ trap }) => trap.phase === 'holding');
  }

  /** 덫 깔기를 예고하는 동안 땅에 띄울 표시의 자리(가운데 x와 폭). 예고 중이 아니면 없다. */
  get snareWarning(): { x: number; width: number; progress: number } | null {
    const { opponent } = this;
    if (opponent.phase !== 'windup' || opponent.attack?.kind !== 'trap') return null;
    return { x: opponent.aimX, width: this.config.bossSnare.width, progress: opponent.elapsed / Math.max(opponent.windupSeconds, 1e-3) };
  }

  /**
   * 내려찍기를 예고하는 동안 상대가 내려설 자리(가운데 x)와 맞는 자리의 폭. 땅에 띠와 빛기둥을 띄운다(위에서 떨어지는 바위 조각의 표시와 같은 뜻).
   * 예고 중이 아니면 없다.
   */
  get slamWarning(): { x: number; width: number; progress: number } | null {
    const { opponent } = this;
    if (opponent.phase !== 'windup' || opponent.attack?.kind !== 'slam') return null;
    return { x: opponent.aimX, width: opponent.width + opponent.attack.reach * 2, progress: opponent.elapsed / Math.max(opponent.windupSeconds, 1e-3) };
  }

  /** 덩굴 쏘기를 예고하는 동안 덩굴이 날아갈 줄(시작 x, 쪽, 높이). 예고 중이 아니면 없다. */
  get shotWarning(): { x: number; y: number; direction: 1 | -1; progress: number } | null {
    const { opponent } = this;
    if (opponent.phase !== 'windup' || opponent.attack?.kind !== 'shot') return null;
    return { ...this.muzzle, progress: opponent.elapsed / Math.max(opponent.windupSeconds, 1e-3) };
  }

  /**
   * 2페이즈로 넘어가 상대가 서서 기다리는데 띄울 대사(DuelData.rally)를 아직 띄우지 않았는지. Simulation이 보고 대사를 띄운다.
   * 대사를 닫을 때까지 상대는 올라가지 않는다.
   */
  get rallyDue(): boolean {
    return this.phase === 'fighting' && this.opponent.phase === 'taunt' && this.data.rally !== undefined && !this.rallyShown;
  }

  /**
   * 바위 조각을 예고하는 동안 표시를 띄울 자리. x는 떨어질 자리의 가운데, y는 닿을 면(바닥이나 위쪽 발판의 윗면), width는 조각의 폭이다.
   * 예고 중이 아니면 없다.
   */
  get rockWarning(): { x: number; y: number; width: number; progress: number } | null {
    const warning = this.opponent.dropWarning;
    return warning && { ...warning, y: this.landingY(warning.x), width: this.config.bossRock.size };
  }

  /** 덩굴이 나가는 자리. 상대 몸의 앞쪽 끝, 바닥에서 bossVine.height 위다. 연사의 둘째 발은 highHeight 위다. */
  private get muzzle(): { x: number; y: number; direction: 1 | -1 } {
    const { opponent } = this;
    const { bossVine } = this.config;
    const high = opponent.attack?.group === 'bossVolley' && opponent.strike % 2 === 1;
    return {
      x: opponent.x + (opponent.facing * opponent.width) / 2,
      y: this.data.floorY - (high ? bossVine.highHeight : bossVine.height),
      direction: opponent.facing,
    };
  }

  /**
   * 꼬리가 덩굴을 끊는다. touches는 꼬리를 휘둘러 그 사각형에 닿았는지를 본다(sim/strike.ts의 Strikes.touches).
   * Simulation이 꼬리 타격을 본 뒤 부른다.
   */
  cutVines(touches: (box: Box) => boolean): void {
    for (const vine of this.vines) {
      if (vine.gone || !touches(vine.box(this.config.bossVine))) continue;
      vine.gone = true;
      this.emit('vine-cut');
    }
    this.vines = this.vines.filter(({ gone }) => !gone);
  }

  /**
   * 물리 스텝 직전. input은 막기 전의 입력이다(쓰러져 있어도 버둥거림은 읽는다).
   * canCut은 자를 구간이 남았는지다. 버둥거림 게이지가 다 찬 스텝에 true를 준다. 그때 자르는 것은 Simulation이 한다.
   */
  beforeStep(tori: Tori, input: InputState, canCut: boolean, talking = false): boolean {
    const { duel } = this.config;
    this.canCut = canCut;
    // 쓰러져 있는 동안의 시간은 위기에 세상이 느려져도 실제 시간으로 센다(pace)
    this.elapsed += this.phase === 'downed' ? FIXED_DT / this.pace : FIXED_DT;
    this.stagger = Math.max(0, this.stagger - FIXED_DT);
    this.invulnerable = Math.max(0, this.invulnerable - FIXED_DT);
    this.sheltered = Math.max(0, this.sheltered - FIXED_DT);
    let full = false;

    switch (this.phase) {
      case 'waiting':
        // 싸움 전 대사가 있으면 그 대사를 띄우고 닫은 뒤에 시작한다
        if (this.reached(tori) && (!this.data.intro || this.introShown) && !talking) this.begin();
        break;
      case 'starting':
        if (this.elapsed + 1e-9 >= duel.startSeconds) this.enter('fighting');
        break;
      case 'fighting':
        this.toriHealth = Math.min(this.toriMaxHealth, this.toriHealth + duel.regenPerSecond * FIXED_DT);
        break;
      case 'downed':
        full = this.stepDowned(tori, input, canCut);
        break;
      default:
        break;
    }

    this.stepEvents(tori);
    if (this.phase !== 'won') {
      const was = this.opponent.phase;
      this.opponent.step(this.order, tori.torso.translation().x, this.config.torso.length / 2);
      this.signalFoe(was);
      // 맞는 무기에 패턴이 무너졌다(무기 상성, config/opponents.ts의 MatchConfig)
      if (this.opponent.takeBreak()) this.emit('foe-break');
      // 첫 전투 상대가 빨라지는 2페이즈에 들어섰다. 꼬리에 맞아 넘어가면 단계가 스텝 사이에 바뀌므로 단계 대신 enraged를 본다
      if (this.opponent.enraged && !this.rageShown) {
        this.rageShown = true;
        this.emit('phase-two');
      }
    }
    if (this.phase === 'fighting') {
      this.stepSecond(tori, talking);
      this.stepVines(tori, input);
      this.stepRocks();
      this.stepWaves();
      this.stepDevices(tori, talking);
    } else this.clearVines();
    this.stepCaterpillars(tori);
    return full;
  }

  /**
   * 2페이즈(PLAN 7.9). 상대가 넘어가는 체력에 닿아 서면(taunt) 날아가던 덩굴과 덫을 치우고 위쪽 발판의 자리를 정한다.
   * 넘어갈 때의 대사가 있으면 Simulation이 띄우고(rallyDue), 닫힌 뒤에 상대를 올려 보낸다. 대사가 있든 없든 tauntSeconds는 기다린다.
   * 그동안 그리기 쪽이 발판이 내려오는 모습을 보여 준다(view/duelView.ts).
   * 상대가 올라가기 시작하면 발판이 굳는다. 상대가 알린 일(줄이 상함, 끊김, 바닥에 떨어짐)은 그리기 쪽으로 넘긴다.
   */
  private stepSecond(tori: Tori, talking: boolean): void {
    const { opponent } = this;
    const second = opponent.data.second;
    // 매달리는 부분이 끝나면(boss2.returnHealth) 발판의 덩굴이 끊겨 떨어진다. 그 위에 선 토리도 바닥으로 내려온다
    if (opponent.finale && this.perches.length > 0) {
      for (const { body } of [...this.perches, ...this.steps]) if (body) this.world.removeRigidBody(body);
      this.perches = [];
      this.steps = [];
      this.rocks = [];
      this.emit('perch-fall');
    }
    if (!second || !opponent.second) return;
    if (this.perches.length === 0) {
      this.clearVines();
      this.perches = this.planPerches(second);
      this.steps = this.planSteps(second);
      this.emit('phase-two');
    }
    if (opponent.phase === 'taunt') {
      this.rallyFor += FIXED_DT;
      const said = !this.data.rally || (this.rallyShown && !talking);
      if (!said || this.rallyFor + 1e-9 < second.tauntSeconds) return;
      opponent.climb(tori.torso.translation().x);
    }
    this.raisePerches(tori);
    for (const signal of opponent.takeSignals()) {
      this.emit(signal === 'climb' ? 'boss-climb' : signal === 'crash' ? 'boss-crash' : signal);
    }
  }

  /** 위쪽 발판 둘의 자리. 결투장 양 끝에서 platformInset만큼 안쪽에 하나씩이다. */
  private planPerches(second: SecondPhaseConfig): Perch[] {
    const { left, right, floorY } = this.data;
    const top = floorY - second.platformHeight;
    return [left + second.platformInset, right - second.platformInset - second.platformWidth].map((x) => ({
      box: { left: x, right: x + second.platformWidth, top, bottom: top + PERCH_THICKNESS },
      body: null,
    }));
  }

  /**
   * 위쪽 발판마다 하나씩 놓는 디딤판(boss2.stepHeight, 10절 8단계). 발판의 안쪽 끝을 사이에 두고 3분의 2는 발판 밑에, 3분의 1은 가운데 쪽으로
   * 나와 계단처럼 보인다. 높이가 0이면 놓지 않는다.
   */
  private planSteps(second: SecondPhaseConfig): Perch[] {
    if (second.stepHeight <= 0) return [];
    const top = this.data.floorY - second.stepHeight;
    const under = (second.stepWidth * 2) / 3;
    return this.perches.map(({ box }, i) => {
      const left = i === 0 ? box.right - under : box.left - second.stepWidth / 3;
      return { box: { left, right: left + second.stepWidth, top, bottom: top + PERCH_THICKNESS }, body: null };
    });
  }

  /** 아직 굳지 않은 위쪽 발판과 디딤판을 굳힌다. 토리의 몸이 그 자리에 걸쳐 있으면 비킬 때까지 미룬다. 벽처럼 지형으로 막는다. */
  private raisePerches(tori: Tori): void {
    for (const perch of [...this.perches, ...this.steps]) {
      if (perch.body) continue;
      const { left, right, top, bottom } = perch.box;
      const near = { left: left - PERCH_CLEAR, right: right + PERCH_CLEAR, top: top - PERCH_CLEAR, bottom: bottom + PERCH_CLEAR };
      if (tori.colliders.some((collider) => boxOverlaps(collider, near))) continue;
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation((left + right) / 2, (top + bottom) / 2));
      const desc = RAPIER.ColliderDesc.cuboid((right - left) / 2, (bottom - top) / 2).setCollisionGroups(collisionGroups('Terrain'));
      // 길의 발판처럼 아래에서는 뚫고 오르고 위에서는 디딘다(2026-12-14 팀 회의, TerrainData.oneWay)
      markOneWay(this.world, this.world.createCollider(desc, body), top);
      perch.body = body;
    }
  }

  /** x에 떨어지는 바위 조각이 닿을 면의 y. 굳은 위쪽 발판이나 디딤판에 걸치면 그 가운데 가장 높은 윗면이고, 아니면 결투장 바닥이다. */
  private landingY(x: number): number {
    const half = this.config.bossRock.size / 2;
    const tops = [...this.perches, ...this.steps]
      .filter(({ box, body }) => body && x + half > box.left && x - half < box.right)
      .map(({ box }) => box.top);
    return Math.min(this.data.floorY, ...tops);
  }

  /** 상대가 이번 스텝에 내려찍었으면 그 자리에서 양쪽으로 충격파를 보내고, 가는 충격파를 옮긴다 */
  private stepWaves(): void {
    const { wave } = this.opponent.data;
    const x = this.opponent.takeSlam();
    const { left, right, floorY } = this.data;
    const [inner, outer] = [left + WALL_WIDTH / 2, right - WALL_WIDTH / 2];
    if (x !== null) {
      for (const direction of [-1, 1] as const) this.waves.push(new Wave(x, direction, floorY));
      this.emit('foe-slam');
      this.caterpillars?.quake();
    }
    for (const flying of this.waves) flying.move(wave, inner, outer);
    this.waves = this.waves.filter(({ gone }) => !gone);
  }

  /**
   * 토리의 체력을 damage만큼 깎는다. 맞으면 쓰러질 타에 위기가 열리거나 이미 위기 중이면(holdBlow) 깎지 않고 false를 준다. 그때는 아직 맞지 않은
   * 것이라 부르는 쪽도 아무것도 바꾸지 않고 물러나야 한다. guarded를 끄면 처음 한 번의 대본 사건 전에도 체력의 하한을 두지 않는다.
   */
  private wound(damage: number, guarded = true): boolean {
    const left = this.healthAfter(damage, guarded);
    if (this.holdBlow?.(left <= 0)) return false;
    this.toriHealth = left;
    return true;
  }

  private healthAfter(damage: number, guarded: boolean): number {
    return Math.max(guarded && this.guarding ? GUARD_HEALTH : 0, this.toriHealth - damage);
  }

  /** 쓰러질 타가 곧 닿으면(recall.leadSeconds) 닿기 전에 위기를 연다. 미리 보지 못한 것은 닿는 순간 wound가 연다 */
  private foresee(tori: Tori): void {
    const { enabled, leadSeconds } = this.config.recall;
    if (!enabled || leadSeconds <= 0) return;
    const blow = this.foresight.coming(this.threats(tori, leadSeconds), tori, leadSeconds, ({ damage, guarded }) => this.healthAfter(damage, guarded) <= 0);
    if (blow) this.holdBlow?.(true);
  }

  /**
   * 지금 토리에게 올 수 있는 공격들. 대시로 지나가거나 다시 맞지 않는 동안을 빼는 조건은 맞는 자리(hitTori, hitThorns, hitVines, hitRocks, hitWaves,
   * hitDevices)와 같다. 그 자리에서 조건이 바뀌면 여기도 고친다.
   */
  private threats(tori: Tori, lead: number): Threat[] {
    if (this.invulnerable > 0) return [];
    const { opponent, config, devices } = this;
    const { attack, thornBox } = opponent;
    const { wave } = opponent.data;
    const scale = opponent.rage?.damageScale ?? 1;
    const passing = tori.dashing || tori.ghost;
    const list: Threat[] = this.waves.map((each) => ({ source: each, box: each.box(wave), damage: wave.damage * scale, guarded: true, wait: 0 }));
    if (!passing) {
      const coming = opponent.landed ? null : opponent.coming(lead);
      if (coming && attack) list.push({ source: opponent, ...coming, damage: attack.damage * scale, guarded: true });
      if (thornBox) list.push({ source: 'thorns', box: thornBox, damage: config.bossMatch.thornDamage, guarded: true, wait: 0 });
      for (const each of this.vines) if (!each.gone) list.push({ source: each, box: each.box(config.bossVine), damage: config.bossVine.damage, guarded: false, wait: 0 });
      for (const each of this.rocks) {
        const box = each.box(config.bossRock);
        if (box) list.push({ source: each, box, damage: config.bossRock.damage, guarded: false, wait: 0 });
      }
    }
    if (devices && !tori.dashing) {
      const { floorY } = this.data;
      for (const each of devices.beams) if (each.sweeping) list.push({ source: each, box: each.box(floorY), damage: config.bossBeam.damage, guarded: true, wait: 0 });
      for (const each of devices.beds) if (each.sharp) list.push({ source: each, box: each.box(floorY), damage: config.bossBed.damage, guarded: true, wait: 0 });
    }
    return list;
  }

  /**
   * 충격파가 토리의 몸통이나 머리에 닿으면 피해를 받고 충격파가 가는 쪽으로 밀려 떠오른다. 대시로는 지나가지 못하고(돌진과 대응을 나눈다)
   * 뛰어넘어야 한다. 맞은 뒤 다시 맞지 않는 동안에는 지나간다.
   */
  private hitWaves(tori: Tori): void {
    const { duel } = this.config;
    const { wave } = this.opponent.data;
    for (const flying of this.waves) {
      if (this.invulnerable > 0) return;
      if (!tori.colliders.some((collider) => boxOverlaps(collider, flying.box(wave)))) continue;
      if (!this.wound(wave.damage * (this.opponent.rage?.damageScale ?? 1))) return;
      // 토리에 맞은 충격파는 사라진다. 덩굴과 바위 조각처럼 맞은 뒤 계속 지나가지 않는다(2026-12-16 연출 담당)
      flying.gone = true;
      this.stagger = duel.hurtStaggerSeconds;
      this.invulnerable = duel.hurtInvulnSeconds;
      tori.motion.stopDash();
      tori.knockback(flying.direction, wave.knockback / Math.max(this.abilities.poise, 1e-3), wave.lift);
      this.emit('tori-hurt');
    }
    this.waves = this.waves.filter(({ gone }) => !gone);
  }

  /**
   * 천장 덤불과 애벌레를 진행한다(sim/caterpillars.ts). 붙은 애벌레의 독은 체력을 1까지만 깎는다(자리값). 독만으로 쓰러지면
   * 무엇에 졌는지 알기 어렵다. 눈이 가려진 동안에는 상대가 몸통 박치기를 새로 시작하지 않는다.
   */
  private stepCaterpillars(tori: Tori): void {
    const { caterpillars } = this;
    if (!caterpillars) return;
    const poison = caterpillars.step(this.phase === 'fighting', tori.torso.translation().x);
    const before = this.toriHealth;
    this.toriHealth = Math.max(Math.min(GUARD_HEALTH, before), before - poison);
    this.seeped = before - this.toriHealth;
    this.opponent.toriBlind = caterpillars.blinding && this.config.cling.blindNoDash;
    this.tellCaterpillars();
  }

  private tellCaterpillars(): void {
    for (const signal of this.caterpillars?.takeSignals() ?? []) this.emit(signal);
  }

  /** 결투장의 장치를 진행한다. 보스가 거리를 재거나 매달려 있을 때만 새로 움직이고, 장치가 토리를 지나갈 때까지 보스가 기다린다 */
  private stepDevices(tori: Tori, talking: boolean): void {
    const { devices, opponent } = this;
    if (!devices) return;
    const { phase } = opponent;
    const { x: toriX } = tori.torso.translation();
    const calm = talking || this.holding || this.bound || (phase !== 'measure' && phase !== 'hang');
    devices.step({ part: opponent.part, health: opponent.health / opponent.maxHealth, toriX, calm });
    opponent.waits = devices.busy(toriX);
    opponent.calling = devices.calling;
    for (const signal of devices.takeSignals()) {
      this.emit(signal);
      if (signal !== 'machine-wake') continue;
      // 기계가 깨어나는 장면 동안 토리가 못 움직이므로 날아가던 것과 깔린 것을 치우고, 보스는 서서 포효한다
      this.vines = [];
      this.snares = [];
      this.waves = [];
      opponent.howl(this.config.bossStage.wakeSeconds);
    }
  }

  /** 결투장의 기계가 깨어나는 장면이 지난 몫(0~1). 그 장면이 아니면 null이다. 이 동안 토리를 움직일 수 없고 다치는 것도 없다 */
  get waking(): number | null {
    return this.devices?.waking ?? null;
  }

  /** 빛을 따라 솟는 가시나 바닥 한 구역에서 솟은 가시에 닿으면 다친다. 뛰어넘거나 대시로 지나간다 */
  private hitDevices(tori: Tori): void {
    const { devices } = this;
    if (!devices || tori.dashing) return;
    const { bossBeam, bossBed } = this.config;
    const { floorY } = this.data;
    const touches = (box: Box): boolean => tori.colliders.some((collider) => boxOverlaps(collider, box));
    const beam = devices.beams.find((each) => each.sweeping && touches(each.box(floorY)));
    if (beam) this.hurtTori(tori, bossBeam.damage, beam.direction, bossBeam.knockback, bossBeam.lift);
    const bed = devices.beds.find((each) => each.sharp && touches(each.box(floorY)));
    if (!bed) return;
    // 가까운 쪽 끝으로 튕겨 나간다
    const { x } = tori.torso.translation();
    this.hurtTori(tori, bossBed.damage, x - bed.left < bed.right - x ? -1 : 1, bossBed.lift * 0.6, bossBed.lift);
  }

  /** 토리가 장치에 다친다. 다시 맞지 않는 동안이면 아무 일도 없다 */
  private hurtTori(tori: Tori, damage: number, direction: 1 | -1, knockback: number, lift: number): void {
    if (this.invulnerable > 0 || !this.wound(damage)) return;
    const { duel } = this.config;
    this.stagger = duel.hurtStaggerSeconds;
    this.invulnerable = duel.hurtInvulnSeconds;
    tori.motion.stopDash();
    tori.knockback(direction, knockback / Math.max(this.abilities.poise, 1e-3), lift);
    this.emit('tori-hurt');
  }

  /** 보스가 이번 스텝에 떨어뜨린 바위 조각을 만들고, 떨어지는 조각을 진행한다 */
  private stepRocks(): void {
    const { bossRock } = this.config;
    const x = this.opponent.takeDropped();
    if (x !== null) {
      this.rockCount += 1;
      this.rocks.push(new Rock(x, this.data.floorY - bossRock.dropHeight, this.landingY(x), this.rockCount));
      this.emit('rock-fall');
    }
    for (const rock of this.rocks) {
      if (rock.fall(bossRock)) this.emit('rock-break');
    }
    this.rocks = this.rocks.filter(({ gone }) => !gone);
  }

  /** 보스가 이번 스텝에 쏘거나 깐 것을 만들고, 덩굴을 날리고, 덫을 진행한다 */
  private stepVines(tori: Tori, input: InputState): void {
    const { bossVine, bossSnare, hazard } = this.config;
    const fired = this.opponent.takeFired();
    if (fired?.kind === 'shot') {
      const { x, y, direction } = this.muzzle;
      const vine = new Vine(x, y, direction);
      vine.weakness = this.opponent.weakness;
      this.vines.push(vine);
      this.emit('vine-shot');
    } else if (fired?.kind === 'trap') {
      this.snareCount += 1;
      this.snares.push(new Snare(`${this.data.id}-snare-${this.snareCount}`, this.opponent.aimX, this.data.floorY, bossSnare));
      this.emit('snare-laid');
    }
    for (const vine of this.vines) vine.fly(bossVine);
    this.vineBind = Math.max(0, this.vineBind - FIXED_DT);
    // 날아온 덩굴에 묶여도 덩굴을 끊는 무기로는 꼬리 공격 한 번에 풀린다
    if (input.pressed.attack && tori.weapon.cutsVines) this.vineBind = 0;

    const { x, y } = tori.position;
    const foot = y + tori.standDistance;
    for (const snare of this.snares) {
      const { trap } = snare;
      snare.age += FIXED_DT;
      if (trap.phase === 'armed') {
        // #2의 덫처럼 땅에 디딘 채 덫 위에 오면 걸린다(sim/hazards.ts). 걸리면 피해를 받는다.
        const stepped = tori.grounded && !tori.downed && this.sheltered <= 0 && snare.covers(x) && Math.abs(foot - trap.data.y) <= hazard.trapReach;
        if (stepped && this.wound(bossSnare.damage, false)) {
          trap.phase = 'holding';
          trap.remaining = bossSnare.bindSeconds;
          tori.motion.stopDash();
          this.opponent.mend();
          this.emit('tori-hurt');
        } else if (snare.age >= bossSnare.lifeSeconds) snare.gone = true;
      } else if (trap.phase === 'holding') {
        trap.remaining -= FIXED_DT;
        // 덩굴을 끊는 무기를 달았으면 꼬리 공격 한 번에 풀린다(PLAN 2.4, 10절 묶음 거)
        if (input.pressed.attack && tori.weapon.cutsVines) trap.remaining = 0;
        else if (pressedStrike(input)) trap.remaining -= hazard.trapAttackCut;
        if (trap.remaining <= 1e-9) {
          trap.phase = 'spent';
          snare.gone = true;
        }
      }
    }
    this.vines = this.vines.filter(({ gone }) => !gone);
    this.snares = this.snares.filter(({ gone }) => !gone);
  }

  /** 싸움이 끝나거나 쓰러지면 날아가던 덩굴, 깔린 덫, 떨어지던 바위 조각을 치운다 */
  private clearVines(): void {
    this.vines = [];
    this.snares = [];
    this.rocks = [];
    this.waves = [];
    this.vineBind = 0;
    this.devices?.clear();
    this.opponent.waits = this.opponent.calling = false;
  }

  /**
   * 떨어지는 바위 조각이 토리의 몸통이나 머리에 닿으면 피해를 받고 조각의 반대쪽으로 밀려나 짧게 경직된다. 조각은 그 자리에서 부서진다.
   * 덩굴처럼 대시하는 동안과 맞은 뒤 다시 맞지 않는 동안에는 지나간다.
   */
  /**
   * 가시덤불 갑옷(무기 상성의 불 패턴)에 토리의 몸통이나 머리가 닿으면 찔려 피해를 받고 튕겨 나간다. 대시로 지나가는 동안과
   * 맞은 뒤 다시 맞지 않는 동안에는 찔리지 않는다. 불로 태우면 갑옷이 무너져 찌르지 않는다.
   */
  private hitThorns(tori: Tori): void {
    const box = this.opponent.thornBox;
    if (!box || tori.dashing || tori.ghost || this.invulnerable > 0) return;
    if (!tori.colliders.some((collider) => boxOverlaps(collider, box))) return;
    const { bossMatch, duel } = this.config;
    if (!this.wound(bossMatch.thornDamage)) return;
    this.stagger = duel.hurtStaggerSeconds;
    this.invulnerable = duel.hurtInvulnSeconds;
    const away = Math.sign(tori.torso.translation().x - this.opponent.x) || -this.opponent.facing;
    tori.knockback(away, THORN_KNOCKBACK / Math.max(this.abilities.poise, 1e-3), THORN_LIFT);
    this.emit('tori-hurt');
  }

  private hitRocks(tori: Tori): void {
    const { bossRock, duel } = this.config;
    for (const rock of this.rocks) {
      const box = rock.box(bossRock);
      if (!box || tori.dashing || tori.ghost || this.invulnerable > 0) continue;
      if (!tori.colliders.some((collider) => boxOverlaps(collider, box))) continue;
      if (!this.wound(bossRock.damage, false)) return;
      rock.shatter();
      this.stagger = duel.hurtStaggerSeconds;
      this.invulnerable = duel.hurtInvulnSeconds;
      tori.motion.stopDash();
      const away = Math.sign(tori.torso.translation().x - rock.x) || 1;
      tori.knockback(away, bossRock.knockback / Math.max(this.abilities.poise, 1e-3), bossRock.lift);
      this.emit('tori-hurt');
      this.emit('rock-break');
    }
  }

  /**
   * 날아가는 덩굴이 토리의 몸통이나 머리에 닿으면 피해를 받고 짧게 묶인다. 대시하는 동안(상대를 지나가는 동안도)과
   * 맞은 뒤 다시 맞지 않는 동안에는 지나간다(PLAN 2.1의 보스전).
   */
  private hitVines(tori: Tori): void {
    const { bossVine, duel } = this.config;
    for (const vine of this.vines) {
      if (vine.gone || tori.dashing || tori.ghost || this.invulnerable > 0) continue;
      const box = vine.box(bossVine);
      if (!tori.colliders.some((collider) => boxOverlaps(collider, box))) continue;
      if (!this.wound(bossVine.damage, false)) break;
      vine.gone = true;
      this.vineBind = Math.max(this.vineBind, bossVine.bindSeconds);
      this.invulnerable = duel.hurtInvulnSeconds;
      tori.motion.stopDash();
      this.emit('tori-hurt');
    }
    this.vines = this.vines.filter(({ gone }) => !gone);
  }

  /**
   * 상대에게 시킬 일. 대본 사건이 예고하고 떨어지는 동안에는 공격을 멈추고 물러난다(scripted.foeBacksOff).
   * 토리가 벽과 상대 사이에 몰려 있으면 예고를 보고도 비킬 자리가 없었다(2단계에서 배포한 화면으로 확인).
   */
  private get order(): FoeOrder {
    const order = ORDERS[this.phase];
    if (order === 'fight' && this.holding) return 'wait';
    if (order === 'fight' && this.config.scripted.foeBacksOff && this.events.some((event) => event.busy)) return 'retreat';
    return order;
  }

  /**
   * 탈락까지의 시간이 흐르는지. 쓰러졌으면 늘 흐르고, 깔렸으면 scripted.pinCount를 따른다. 자를 구간이 없으면 깔려도 흐른다.
   * 다시 깔렸는데 자르지 않기로 했으면 흐르지 않고 마지막 저장 지점으로 돌아간다.
   */
  private get counting(): boolean {
    if (this.phase !== 'downed' || this.retrying) return false;
    return !this.pinned || this.config.scripted.pinCount || !this.canCut;
  }

  /** 쓰러져 있거나 깔려 있을 때. 버둥거리면 게이지가 차고, 시간이 다 되면 탈락이다. 게이지가 다 찬 스텝에 true를 준다. */
  private stepDowned(tori: Tori, input: InputState, canCut: boolean): boolean {
    const { duel, scripted } = this.config;
    const full = this.gauge.step(input, this.config, canCut && !this.retrying, duel.strugglePerInput, FIXED_DT / this.pace);
    if (this.gauge.pulses > 0) {
      tori.struggle(this.gauge.count % 2 === 0 ? 1 : -1);
      this.emit('struggle');
    }
    if (this.retrying && this.elapsed + 1e-9 >= scripted.retrySeconds) this.retryDue = true;
    // 처음 쓰러졌을 때는 시간이 다 되어도 탈락하지 않고 자르기를 기다린다(spare, PLAN 6.4)
    if (!full && this.counting && !this.spare && this.elapsed + 1e-9 >= this.downSeconds) {
      this.enter('lost');
      this.emit('lost');
    }
    return full;
  }

  /**
   * 딸린 대본 사건을 진행한다. 계기는 싸우는 동안에만 보고, 토리를 까는 것도 싸우는 동안뿐이다.
   * 처음 한 번의 사건이 끝나기 전에는 두 참가자의 체력이 1 밑으로 내려가지 않고, 1이 되면 사건이 바로 온다(scripted.forceFirst).
   * 처음 하는 사람이 사건 전에 쓰러지거나 이겨서 첫 절단을 건너뛰지 않게 한 것이다(PLAN 7.8).
   */
  private stepEvents(tori: Tori): void {
    if (this.phase === 'waiting' || this.events.length === 0) return;
    const fighting = this.phase === 'fighting';
    const guarding = fighting && this.guarding;
    this.opponent.minHealth = guarding ? GUARD_HEALTH : 0;
    const context: EventContext = {
      fighting,
      fightSeconds: fighting ? this.elapsed : 0,
      toriHealth: this.toriHealth / this.toriMaxHealth,
      foeHealth: this.opponent.health / this.opponent.maxHealth,
      force: guarding && (this.toriHealth <= GUARD_HEALTH || this.opponent.health <= GUARD_HEALTH),
    };
    for (const event of this.events) {
      if (event.step(context, tori, this.emit) && this.phase === 'fighting') this.pin(tori, event);
    }
  }

  /** 처음 한 번의 대본 사건이 아직 끝나지 않았는지 */
  private get guarding(): boolean {
    return this.events.some((event) => event.guards);
  }

  /** 대본 사건의 구조물에 깔렸다. 쓰러졌을 때처럼 탈락까지의 시간이 흐르고 버둥거림 게이지가 찬다. */
  private pin(tori: Tori, event: ScriptedEvent): void {
    this.enter('downed');
    this.pinned = true;
    // 회귀한 뒤 또 깔렸는데 자르지 않기로 했으면, 버둥거려도 자르지 않고 다시 하기를 기다린다(11.1의 4번)
    this.retrying = this.rewinds > 0 && !this.config.scripted.repinCuts;
    this.stagger = 0;
    this.gauge.reset();
    tori.pinDown(event.x);
    this.emit('pinned');
  }

  /** 물리 스텝 직후. 꼬리 타격(sim/strike.ts)으로 상대가 쓰러졌는지, 상대의 공격이 토리에 닿았는지를 본다. */
  afterStep(tori: Tori, state: GameState): void {
    if (this.opponent.wounds !== this.woundsSeen) {
      const fresh = Math.max(0, this.opponent.wounds - this.woundsSeen);
      const share = (this.opponent.woundDamage - this.woundDamageSeen) / Math.max(1, fresh * this.opponent.maxHealth);
      for (let k = 0; k < fresh; k += 1) this.hitsPending.push(share);
      this.woundsSeen = this.opponent.wounds;
      this.woundDamageSeen = this.opponent.woundDamage;
      this.emit(this.opponent.deflected === this.deflectedSeen ? 'foe-hit' : 'foe-block');
      this.deflectedSeen = this.opponent.deflected;
    }
    if (this.opponent.cracked !== this.crackedSeen) {
      this.crackedSeen = this.opponent.cracked;
      this.emit('foe-crack');
    }
    if (this.phase !== 'fighting') return;
    if (this.opponent.defeated) {
      this.win(state);
      return;
    }
    const before = this.toriHealth;
    this.slipFor = tori.ghost && !tori.dashing ? this.slipFor + FIXED_DT : 0;
    this.hitTori(tori);
    this.hitThorns(tori);
    this.hitVines(tori);
    this.hitRocks(tori);
    this.hitWaves(tori);
    // 보스에게 맞으면 무너뜨리려고 쌓은 칸이 비고, 하던 공격 뒤의 빈틈도 없다(Opponent.mend). 밟은 덫은 stepVines에서 본다
    if (this.toriHealth < before && this.opponent.kind === 'boss') this.opponent.mend();
    const left = this.toriHealth;
    this.hitDevices(tori);
    if (this.toriHealth < left) this.opponent.mend(false);
    if (this.toriHealth > 0) {
      // 맞고 굳은 동안과, 지난 자리로 막 돌아온 동안(recall.safeSeconds)에는 새로 붙지 않는다
      this.caterpillars?.touch(tori, this.stagger > 0 || this.sheltered > 0);
      this.tellCaterpillars();
      this.foresee(tori);
      return;
    }
    this.clearVines();
    this.enter('downed');
    this.gauge.reset();
    tori.knockDown(Math.sign(tori.torso.translation().x - this.opponent.x) || this.opponent.facing);
    this.emit('down');
  }

  /**
   * 토리가 지난 자리로 돌아간다(sim/recall.ts). 그때의 체력을 돌려받고, 묶고 있던 덩굴과 덫이 풀리고, 붙은 애벌레가 떨어진다.
   * safeSeconds 동안은 다치지도 덫에 걸리지도 않는다. 상대와 날아가는 것, 깔린 것은 지금 그대로다. 토리를 옮기기 전에 부른다.
   */
  comeBack(tori: Tori, health: number, safeSeconds: number): void {
    this.toriHealth = Math.min(this.toriMaxHealth, health);
    this.stagger = 0;
    this.invulnerable = safeSeconds;
    this.sheltered = safeSeconds;
    this.vineBind = 0;
    this.slipFor = 0;
    for (const snare of this.snares) {
      if (snare.trap.phase !== 'holding') continue;
      snare.trap.phase = 'spent';
      snare.gone = true;
    }
    this.snares = this.snares.filter(({ gone }) => !gone);
    this.caterpillars?.letGo(tori);
    this.tellCaterpillars();
    this.foresight.forget();
  }

  /** 꼬리가 잘렸다. 회귀 연출이 끝나면 방을 다시 만들므로 결투도 그때 처음으로 돌아간다. */
  markCut(): void {
    if (this.active) this.enter('cut');
  }

  /**
   * 토리의 몸통 중심이 시작 자리를 넘었는지. startAbove가 있으면 바닥에서 그 높이 안에 있어야 한다(#8은 발판으로 바닥에 내려선 뒤 시작한다).
   * 몸통 중심은 결투장 바닥보다 위(y가 floorY 이하)여야 한다. 방 5는 맵 그림이 위아래로 쌓인 한 방이라, 가로 자리만 보면
   * 결투장 아래층에서도 시작했다. #8의 결투장 바로 아래가 #4의 큰 방이어서, 큰 방을 걸으면 첫 전투가 보이지 않는 자리에서 시작했다
   * (2026-12-06 사용자 지적, known-issues 80번).
   */
  reached(tori: Tori): boolean {
    const { x, y } = tori.torso.translation();
    const { startX, right, floorY, startAbove } = this.data;
    const above = y <= floorY && (startAbove === undefined || y >= floorY - startAbove);
    return x >= startX && x <= right && above;
  }

  /**
   * 상대의 단계가 바뀐 순간을 알린다(소리, src/audio/cues.ts). 예고는 공격을 시작할 때 한 번만 알리고, 여러 번 치는 공격(세 번 베기)의
   * 둘째 타부터의 예고는 알리지 않는다. 몸으로 치는 공격만 'foe-attack'이고, 덩굴을 쏘거나 덫을 까는 공격은 'vine-shot'과 'snare-laid'가 알린다.
   */
  private signalFoe(was: FoePhase): void {
    const { phase, attack } = this.opponent;
    if (phase === was) return;
    // 뒤로 뛰기는 치지 않으므로 예고 소리를 내지 않는다. 이어 치는 공격의 둘째 타부터도 내지 않는다
    if (phase === 'windup' && was !== 'attack' && attack?.kind !== 'hop') this.emit('foe-windup');
    else if (phase === 'attack' && (attack?.kind === 'body' || attack?.kind === 'spin')) this.emit('foe-attack');
    else if (phase === 'attack' && (attack?.kind === 'slam' || attack?.kind === 'hop')) this.emit('foe-leap');
    else if (phase === 'leap') this.emit('foe-leap');
    else if (phase === 'stunned') this.emit('foe-stunned');
  }

  private begin(): void {
    this.toriHealth = this.toriMaxHealth;
    this.stagger = 0;
    this.invulnerable = 0;
    this.gauge.reset();
    this.closeWalls();
    for (const collider of this.vanishing) collider.setEnabled(false);
    this.enter('starting');
    this.emit('duel-start');
  }

  private enter(phase: DuelPhase): void {
    this.phase = phase;
    this.elapsed = 0;
  }

  /** 상대의 공격 판정 범위가 토리의 몸통이나 머리에 닿으면 피해, 넉백, 경직이다. 꼬리가 맞는 것은 치지 않는다(PLAN 7.6). */
  private hitTori(tori: Tori): void {
    const { opponent } = this;
    const box = opponent.hitBox;
    const attack = opponent.attack;
    // 대시로 상대를 지나가는 동안은 맞지 않는다(dash.passFoes, PLAN 2.7). 몸이 긴 상대 안에 남아 서 있으면 잠시 뒤부터 맞는다(slipSeconds)
    const { slipSeconds } = opponent.data.body;
    const slipping = tori.ghost && (slipSeconds <= 0 || this.slipFor < slipSeconds);
    if (!box || !attack || opponent.landed || this.invulnerable > 0 || slipping) return;
    if (!tori.colliders.some((collider) => boxOverlaps(collider, box))) return;
    if (!this.wound(attack.damage * (opponent.rage?.damageScale ?? 1))) return;
    const { duel } = this.config;
    opponent.landed = true;
    opponent.landedAny = true;
    this.stagger = duel.hurtStaggerSeconds;
    this.invulnerable = duel.hurtInvulnSeconds;
    const away = Math.sign(tori.torso.translation().x - opponent.x) || opponent.facing;
    // 넉백은 능력표의 poise로 나눈다(PLAN 7.5)
    tori.knockback(away, attack.knockback / Math.max(this.abilities.poise, 1e-3), attack.lift);
    this.emit('tori-hurt');
  }

  /** 지난번에 꺼낸 뒤 상대를 맞힌 타마다 깎은 체력의 몫(0~1)을 꺼낸다. 매달린 줄을 친 것과 독으로 깎인 것은 세지 않는다 */
  takeHits(): readonly number[] {
    const hits = this.hitsPending;
    this.hitsPending = [];
    return hits;
  }

  private win(state: GameState): void {
    this.clearVines();
    this.enter('won');
    this.openWalls();
    for (const collider of this.vanishing) collider.setEnabled(true);
    if (!state.duelsWon.includes(this.data.id)) state.duelsWon.push(this.data.id);
    this.emit('won');
  }

  /** 결투장 벽의 높이. 2페이즈가 있는 결투는 위쪽 발판에서 대시 점프를 뛰어도 넘지 못하게 더 높다(config/opponents.ts의 boss2.wallHeight). */
  private get wallHeight(): number {
    const { second } = this.opponent.data;
    return Math.max(this.config.duel.wallHeight, second?.enabled ? second.wallHeight : 0);
  }

  /** 양쪽 끝에 벽을 세운다. 지형처럼 몸, 꼬리, 물건, 상대를 모두 막는다. */
  private closeWalls(): void {
    const { left, right, floorY } = this.data;
    const height = this.wallHeight;
    this.walls = [left, right].map((x) => {
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, floorY - height / 2));
      const desc = RAPIER.ColliderDesc.cuboid(WALL_WIDTH / 2, height / 2).setCollisionGroups(collisionGroups('Terrain'));
      this.world.createCollider(desc, body);
      return body;
    });
  }

  private openWalls(): void {
    for (const body of this.walls) this.world.removeRigidBody(body);
    this.walls = [];
  }

  /** 그리기용: 닫힌 벽의 사각형 */
  get wallBoxes(): Box[] {
    if (!this.closed) return [];
    const { left, right, floorY } = this.data;
    const height = this.wallHeight;
    return [left, right].map((x) => ({ left: x - WALL_WIDTH / 2, right: x + WALL_WIDTH / 2, top: floorY - height, bottom: floorY }));
  }
}
