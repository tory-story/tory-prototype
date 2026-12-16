import RAPIER from '@dimforge/rapier2d-compat';
import { abilitiesFor } from '../config/abilities';
import type { Abilities } from '../config/abilities';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { DEFAULT_SCHEME } from '../config/presets';
import type { Scheme } from '../config/presets';
import { groundProbeGroups } from '../physics/groups';
import { FixedStepper, PhysicsWorld } from '../physics/world';
import type { Pose } from '../physics/world';
import { standDistance } from '../rooms/mapSheet';
import { BridgeFall } from './bridgeFall';
import type { Caterpillars } from './caterpillars';
import { findRoom, roomByNumber, wallKey } from '../rooms/rooms';
import type { ExitData, NpcData, PitData, Point, RoomData, SceneData } from '../rooms/rooms';
import { MAP_VIEW } from '../config/mapView';
import { arrivalState, findScene, inSaveArea, sceneAt, savedArrival } from '../rooms/scenes';
import { restoreCheckpoint, takeCheckpoint } from '../state/checkpoints';
import type { Checkpoint } from '../state/checkpoints';
import { createGameState } from '../state/gameState';
import type { GameState } from '../state/gameState';
import { canCut, CLEAR, eyeOpening, fadeDarkness, fillGauge, gaugeOpen, irisBlackout, rewindState, RewindSequence, spendLight, wakeTotal } from '../state/rewind';
import { Souls } from './souls';
import type { SoulMote, SoulSource } from './souls';
import type { Blackout } from '../state/rewind';
import { Tori } from '../tori/body';
import type { TailController } from '../tori/controllers/aim';
import { AutoTail } from '../tori/controllers/autoTail';
import type { Scarecrow } from './scarecrow';
import { MouseTail } from '../tori/controllers/mouseTail';
import type { ToriLook } from '../tori/pose';
import { crisisStage } from './crisis';
import type { CrisisStage } from './crisis';
import type { Duel, DuelEvent } from './duel';
import { clearMomentary, createInputState } from './inputState';
import type { InputState } from './inputState';
import type { Hazards, HazardEvent } from './hazards';
import { Hints } from './hints';
import type { HintContext, HintMark, WeaponNudge } from './hints';
import { byStrength, hurtLookOf, hurtOver, hurtStrengthOf } from './hurt';
import type { HurtLook, HurtMoment } from './hurt';
import type { Keys, KeyEvent } from './keys';
import type { Lifts } from './lifts';
import { isBigGuard } from './guards';
import type { Guards, GuardEvent } from './guards';
import type { Breakables, BreakableEvent } from './breakables';
import { MoveCues } from './moveCues';
import type { MoveEvent } from './moveCues';
import { cycleWeapon, handOver, hostOf, ownsBite, picksDone, reachableWeapon, received, STORE, storedWeapons, storeSlots, swappable, takeWeapon } from './weapons';
import { ArenaEntrance } from './arenaEntrance';
import { HEARD, LEARNED, RECALLED, SEEN_ENTRANCE, SEEN_MACHINE } from '../state/memory';
import { Recall } from './recall';
import type { RecallEvent } from './recall';
import type { GroundWeapon } from './weapons';
import { BITE_WEAPON, weaponStats } from '../config/weapons';
import type { WeaponStats } from '../config/weapons';
import { spokenLines } from './talker';
import type { Dialogue, Talker } from './talker';
import type { DialogueKey, EarlyEndingKind, EndingSide } from '../config/dialogue';
import { Room } from './roomBuilder';
import type { SimObject } from './roomBuilder';
import type { ScriptedEvent } from './scripted';
import { flameBox, Flames, spraysFlame } from './flame';
import { boxesOverlap, fangBox, Strikes } from './strike';
import { ANSWER } from './opponent';
import type { Box, Opponent } from './opponent';
import { Shurikens } from './shuriken';
import type { StarHits } from './shuriken';

/** 엔딩이 갈리는 결투를 이긴 뒤 이긴 뒤 대사를 띄울 때까지(초). 상대가 쓰러지는 것을 보여 준다. 자리값이다. */
const OUTRO_DELAY_SECONDS = 1;
/** 지난 자리로 막 돌아온 순간 세상이 흐르는 빠르기. 여기서 recall.easeSeconds에 걸쳐 제 빠르기로 돌아온다 */
const ARRIVAL_PACE = 0.2;
/** 결투장 문이 열린 뒤 관중 소리가 새어 나와 다 커지기까지(초) */
const GATE_SOUND_SECONDS = 1.8;

/**
 * 그리기 쪽이 연출과 소리를 붙일 일. 체크포인트가 생긴 것은 화면에 알리지 않으므로 없다(PLAN 7.8).
 * 'no-room'은 아직 없는 방으로 가는 출구에 들어선 것이다(방 번호는 missingRoom). 사건마다 내는 소리는 src/audio/cues.ts가 고른다.
 */
export type SimEvent =
  | 'cut'
  | 'tail-full'
  | 'rewind'
  | 'no-room'
  | 'back-to-entry'
  | 'respawn'
  | 'pit-fall'
  | 'bridge-fall'
  | 'weapon-taken'
  | 'weapon-swapped'
  | 'weapon-drop'
  | 'weapon-handed'
  | 'weapon-stowed'
  | 'arena-entrance'
  | 'heavy-hit'
  | 'road-hurt'
  | 'recall-open'
  | `recall-${RecallEvent}`
  | DuelEvent
  | HazardEvent
  | KeyEvent
  | GuardEvent
  | BreakableEvent
  | MoveEvent;

/** 위기에 좁아진 시야. 모두 0~1이다. */
export interface Sight {
  /** 검은 테두리가 걸린 정도. 0이면 그리지 않는다 */
  shade: number;
  /** 탈락까지 지난 정도. 1이면 토리 둘레만 보인다 */
  narrow: number;
  /** 탈락해 남은 시야까지 닫힌 정도 */
  shut: number;
}

/**
 * 월드, 방, 토리, 게임 상태를 묶어 한 스텝씩 진행한다. 화면 없이도 돈다.
 * 상태는 방을 다시 만들어도 남는다. 회귀는 상태를 고친 뒤 방을 다시 만든다(PLAN 7.4).
 * 만들기 전에 physics/world.ts의 initPhysics()를 기다려야 한다.
 */
export class Simulation {
  roomData: RoomData;
  /** 게임 상태(state/schema.ts). 처음부터 하기(R)만 새로 만든다. */
  state: GameState;
  /** 마지막 체크포인트. 저장 지점(장면 #2, #7, #9의 입구)을 한 번도 지나지 않았으면 처음 상태다. */
  checkpoint: Checkpoint;
  /** 화면에 띄운 인물의 대사 한 줄. 대화 중에는 이동과 꼬리 입력을 막는다. */
  dialogue: Dialogue | null = null;
  /** 지금 줄 뒤에 남은 대사. Space나 Enter를 누를 때마다 한 줄씩 꺼낸다. */
  private dialogueRest: Dialogue[] = [];
  /** 지금 대사 줄이 뜬 뒤 흐른 시간(초). talk.lineHoldSeconds가 지나기 전에는 넘기기 키를 받지 않는다(lineReady). */
  private lineAge = 0;
  /**
   * 길의 체력(config의 road.health, PLAN 2.3). 경비 몬스터의 밀치기나 구르는 바위에 맞거나 구덩이에 빠지면 깎이고, 저장 지점을 처음 지날 때와 회귀한 뒤에
   * 다시 꽉 찬다. 방을 다시 만들어도(맞아서 장면 입구로 돌아가도) 남는다. 다 깎이면 쓰러진다(Hazards.collapse). 화면에는 띄우지 않고
   * 위기 단계(danger)로만 알린다.
   */
  roadHealth: number;
  tori!: Tori;
  controller!: TailController;
  strikes!: Strikes;
  /** 날아가는 표창(덩굴을 끊는 무기, sim/shuriken.ts) */
  readonly shurikens = new Shurikens();
  /** 근접 강타 무기의 불 뿜기가 맞힌 상대를 기억한다(sim/flame.ts) */
  private flames = new Flames();
  /** 이번 스텝에 불이 닿는 사각형(방 좌표). 뿜지 않으면 null이다. 그리기 쪽이 불 그림을 여기에 맞춰 그린다(view/guardView.ts). */
  spray: Box | null = null;
  /** 남은 구간의 능력표 줄(PLAN 7.5). 남은 구간이 바뀌면 방을 다시 만들므로 그때 다시 읽는다. */
  abilities!: Abilities;
  /** 방을 다시 만들 때마다 1씩 커진다. 그리기 쪽은 이 값이 바뀌면 그림을 다시 만든다. */
  generation = 0;
  stepCount = 0;
  /**
   * 싸움이 시작되며 떨어지는 맡긴 무기(stepBossDrop). kinds와 xs는 아직 집지 않은 무기와 그 자리(발밑 가운데의 x)이고, elapsed는 떨어지기
   * 시작한 뒤 지난 시간이다. 떨어지기 전이거나 다 집었으면 null이다. 방을 다시 만들면 지운다.
   */
  private bossDrop: { kinds: string[]; xs: number[]; elapsed: number; floorY: number } | null = null;
  /** 보스전에서 떨어진 무기를 집은 것. 바꾸기 키는 이 사이를 바꾼다. 방을 다시 만들면 비운다. */
  private bossCollected: string[] = [];
  /** 이번 보스전에서 무기를 떨어뜨렸는지 */
  private bossDropped = false;
  /**
   * 결투장 칸을 다 채운 뒤 진행자가 남은 무기를 보관 걸이에 거는 중(weapon.stowSeconds). from은 토리에게서 빠져나온 자리,
   * elapsed는 지난 시간이다. 다 걸면 문이 열리고 null이 된다.
   */
  private stow: { kinds: string[]; from: Point; elapsed: number } | null = null;
  /** 문을 열기 전에 할 말(TalkerData.doorLines)을 하고 있는 진행자. 그 말을 닫으면 문이 열린다(handleTalk) */
  private opening: Talker | null = null;
  /** 진행자의 문이 열린 정도(0~1). 문 너머의 관중 소리가 이만큼 새어 나온다. 모습은 view/receptionView.ts가 따로 그린다 */
  private gateOpen = 0;
  /** 결투장에 들어서는 연출(sim/arenaEntrance.ts). 토리를 옆문으로 옮기며 방을 다시 만들 때는 그치지 않는다(arriving). */
  private readonly entrance = new ArenaEntrance();
  private arriving = false;
  /** 옆문에서 걸어 나오는 동안의 입력(오른쪽으로 걷기만) */
  private readonly walkInput = createInputState();
  /** 히트스톱으로 남은 멈춤 스텝 수. 꼬리가 상대를 맞히면 한 타의 세기와 단 무기에 따라(hitStop), 토리가 맞으면 깎인 체력에 따라(flinch) 모두가 멈춘다. */
  private frozen = 0;
  /** 마지막으로 돌린 스텝이 멈춘 스텝이었는지 */
  private halted = false;
  /** 잔상을 골라 돌아가는 회귀(sim/recall.ts). 위기 동안에는 step이 세상 대신 이것을 진행한다 */
  readonly recall = new Recall();
  /** 지난 자리로 돌아온 뒤 실제로 지난 시간(초). 세상이 제 빠르기로 돌아왔으면 null이다 */
  private arrivedFor: number | null = null;
  /** 토리가 맞은 순간(sim/hurt.ts). 젖혀진 몸이 돌아오고 깜빡임이 끝나면 null이다 */
  private hurting: HurtMoment | null = null;
  /** 이번 스텝에 길에서 맞아 깎인 체력의 몫(0~1). 구덩이에 빠진 것은 맞은 것이 아니라 넣지 않는다 */
  private roadBlow = 0;
  /**
   * 구덩이에 떨어지면 돌아갈 마지막으로 디딘 자리(몸통 중심과 보던 쪽, PLAN 2.10). 땅에 서 있고 구덩이에서 road.pitSafeMargin보다 떨어져 있을 때마다
   * 적는다. 방을 다시 만들면 그 자리에서 다시 시작한다.
   */
  private footing: { at: Point; facing: 1 | -1 } | null = null;
  /** 이번 스텝에 구덩이에 빠졌는지. 방은 스텝 맨 끝에서 다시 만든다. */
  private fellInPit = false;
  /** #3의 끊긴 다리에 빠진 뒤 무너지는 장면(sim/bridgeFall.ts). 그리기 쪽이 장면을 그리고, 영상을 트는 동안 held를 켠다. */
  readonly bridgeFall = new BridgeFall();
  /** 끊긴 다리에서 꼬리를 잘라 회귀하는 중이면 다시 설 자리. 회귀가 끝나면 저장 지점 대신 이 자리에 선다. */
  private bridgeBack: NonNullable<PitData['collapse']> | null = null;
  /** 끊긴 다리에 빠졌는데 꼬리 게이지가 덜 차 탈락했는지 */
  private fellOff = false;
  /** 마지막으로 들어선 출구가 가리킨, 아직 없는 방의 번호 */
  missingRoom: number | null = null;
  /** 토리가 지금 서 있는 출구. 들어선 순간에 한 번만 옮기거나 알린다. */
  private atExit: ExitData | null = null;
  /** 출구가 가리키는 방을 찾는다. 테스트는 테스트용 방을 넣는다. */
  private readonly lookup: (room: number) => RoomData | undefined;

  private scheme: Scheme;
  private readonly config: GameConfig;
  private readonly stepper = new FixedStepper();
  private readonly sequence = new RewindSequence();
  /** 꼬리 공격, 대시, 점프, 착지의 순간을 사건으로 고른다(소리를 붙인다) */
  private readonly moveCues = new MoveCues();
  /** 회귀한 뒤 눈을 뜨는 동안 지난 시간(초). 눈을 다 떴으면 null이다. */
  private wakeElapsed: number | null = null;
  /** 위기에 들어선 정도(0~1). 실제 시간으로 cut.crisisEaseSeconds에 걸쳐 오르내린다. 세상이 느려지는 정도가 따른다. */
  private perilLevel = 0;
  /** 위기에 좁아진 시야(stepSight). 그리기는 view/wakeView.ts가 한다. */
  private readonly narrowed: Sight = { shade: 0, narrow: 0, shut: 0 };
  /** 보스를 쓰러뜨린 뒤 실제로 지난 시간(초). 마지막 타에 세상이 멈췄다가 느리게 흐른다(duel.finishFreezeSeconds 등). 아직이면 null이다 */
  private finishing: number | null = null;
  /** 보스에게 맞는 무기의 키를 띄울 남은 시간(초)과 그 키, 마지막으로 본 보스의 막힌 횟수(nudgeWeapon) */
  private nudge: { key: WeaponNudge; left: number } | null = null;
  private blockedSeen = 0;
  private readonly events: SimEvent[] = [];
  /** 회귀로 돌아갈 수 있게 들어가 본 방을 번호로 기억한다. 테스트용 방은 ROOMS에 없다. */
  private readonly knownRooms = new Map<number, RoomData>();
  /** 막은 입력. 대화를 시작할 때 잡고 있던 것만 이어서 잡는다. */
  private readonly blockedInput = createInputState();
  /** 덫에 묶인 동안의 입력. 꼬리 공격과 깨물기만 받는다(PLAN 2.3). */
  private readonly boundInput = createInputState();
  /**
   * 땅의 위험에 맞거나 구덩이에 빠져 다시 선 뒤 지난 시간. 그동안 토리가 하얗게 번쩍인다(hazard.flashSeconds, 새 계획 6.1).
   * 다 번쩍였으면 null이다.
   */
  private flashing: number | null = null;
  /** 번쩍이는 길이(초). 땅의 위험에 맞았으면 hazard.flashSeconds이고, 지난 자리로 돌아왔으면 다치지 않는 동안이다 */
  private flashFor = 0;
  private keptGrab = { grab: false, pointerGrab: false };
  /** 상태를 만들 때의 tail.sections(꼬리 불빛 수). 패널에서 가시 수를 바꾸면 꺼진 불빛 수를 그대로 두고 맞춘다. */
  private fullSections: number;
  private cutHold = 0;
  private cutLatched = false;
  /** 영혼 빛(PLAN 6.2). 방을 다시 만들어도 이어진다. 자르거나 처음부터 하면 지운다. */
  private readonly soulMotes = new Souls();
  private physics!: PhysicsWorld;
  private room!: Room;
  /** 조작 안내(PLAN 2.5). 방을 만들 때마다 새로 만든다. */
  private hints!: Hints;

  /** initial로 새 판의 상태를 바꾼다(예: 남은 꼬리 구간). 방 번호는 roomData를 따른다. lookup은 출구가 가리키는 방을 찾는다. */
  constructor(
    config: GameConfig,
    roomData: RoomData,
    scheme: Scheme = DEFAULT_SCHEME,
    initial: Partial<GameState> = {},
    lookup: (room: number) => RoomData | undefined = findRoom,
  ) {
    this.config = config;
    this.lookup = lookup;
    this.roomData = roomData;
    this.scheme = scheme;
    this.knownRooms.set(roomData.number, roomData);
    this.fullSections = config.tail.sections;
    this.state = createGameState({ lights: config.tail.sections, ...initial, room: roomData.number });
    this.checkpoint = takeCheckpoint(this.state);
    this.roadHealth = config.road.health;
    this.build(roomData.spawn);
  }

  get objects(): readonly SimObject[] {
    return this.room.objects;
  }

  /** 대화하는 인물 */
  get talkers(): readonly Talker[] {
    return this.room.talkers;
  }

  /** 치면 휘청이는 허수아비(#1) */
  get scarecrows(): readonly Scarecrow[] {
    return this.room.scarecrows;
  }

  /** 회귀하면 서는 장면의 번호. 저장 지점을 지나기 전이면 null이고, 그때는 게임의 시작 자리로 돌아간다. */
  get savedScene(): number | null {
    return this.checkpoint.timeline.checkpoints.at(-1) ?? null;
  }

  get duels(): readonly Duel[] {
    return this.room.duels;
  }

  /** 방에 있는 덤불과 애벌레. 결투장의 것과, 이긴 결투장에 남은 덤불이다 */
  get caterpillars(): readonly Caterpillars[] {
    return [...this.room.duels.flatMap(({ caterpillars }) => caterpillars ?? []), ...this.room.thickets];
  }

  /** 대본 사건(PLAN 7.8). 저마다 딸린 결투가 진행한다. */
  get scripted(): readonly ScriptedEvent[] {
    return this.room.events;
  }

  /** 덩굴 덫, 구르는 바위, 덩굴 장치(PLAN 2.3) */
  get hazards(): Hazards {
    return this.room.hazards;
  }

  /** 열쇠와 열쇠 문(PLAN 2.4) */
  get keys(): Keys {
    return this.room.keys;
  }

  /** 리프트(새 계획 7.4) */
  get lifts(): Lifts {
    return this.room.lifts;
  }

  /** 길을 막는 경비 몬스터(PLAN 2.1) */
  get guards(): Guards {
    return this.room.guards;
  }

  /** 꼬리로 쳐서 부수는 나무상자와 여는 덩굴 벽(PLAN 2.7, 묶음 너) */
  get breakables(): Breakables {
    return this.room.breakables;
  }

  /** E를 누르면 주울 무기. 말을 걸 인물이 있거나, 대화 중이거나, 회귀 연출 중이면 없다(PLAN 2.4). */
  get nearWeapon(): GroundWeapon | null {
    if (this.dialogue || this.sequence.active || this.waking || this.nearTalker) return null;
    return reachableWeapon(this.roomData, this.state, this.tori.position, this.config);
  }

  /** 친구 NPC 자리 */
  get npcs(): readonly NpcData[] {
    return this.room.npcs;
  }

  /**
   * 엔딩의 선택지를 띄울 쪽(PLAN 2.1의 #11, 10절 묶음 하). 엔딩이 갈리는 결투(DuelData.finale)를 이기고 이긴 뒤 대사를 닫았으면 won,
   * 쓰러진 채 시간이 다 됐으면 lost다. 쓰러졌는데 자를 가시가 없으면 자르지 못하므로 시간이 다 되어 lost가 된다.
   */
  get ending(): EndingSide | null {
    for (const duel of this.room.duels) {
      if (!duel.data.finale) continue;
      if (duel.phase === 'lost') return 'lost';
      if (duel.phase === 'won' && !this.dialogue && (!duel.data.outro || duel.outroShown)) return 'won';
    }
    return null;
  }

  /** 지금 화면에 보여 줄 결투. 결투 밖이거나 이긴 뒤면 없다. */
  get duel(): Duel | null {
    return this.room.duels.find((duel) => duel.active || duel.phase === 'cut' || duel.phase === 'lost') ?? null;
  }

  /**
   * 탈락했는지. 첫 전투에서 쓰러진 채, 길에서 쓰러진 채(road.health), #2에서 깔린 채(hazard.firstCutCounted) 시간이 다 될 때까지
   * 자르지 않았을 때다. 빠른 엔딩 화면을 띄운다(PLAN 2.2, 7.6).
   */
  get eliminated(): boolean {
    return this.eliminatedOn !== null;
  }

  /** 탈락한 자리. 길에서 쓰러졌으면 road, 첫 전투에서 쓰러졌으면 duel이다. 빠른 엔딩의 글이 자리마다 다르다(config/dialogue.ts). */
  get eliminatedOn(): EarlyEndingKind | null {
    if (this.room.hazards.lost || this.fellOff) return 'road';
    return this.room.duels.some((duel) => duel.phase === 'lost' && !duel.data.finale) ? 'duel' : null;
  }

  /**
   * 토리의 위기 단계(PLAN 2.3의 [결정]). 남은 체력 비율이 crisis.warnBelow 아래면 1, dangerBelow 아래면 2다. 싸우는 동안에는 싸움의
   * 체력을, 길에서는 길의 체력을 본다. 그리기 쪽이 화면 가장자리를 붉게 칠한다. 설정(crisis.enabled)을 끄면 늘 0이다.
   */
  get danger(): CrisisStage {
    const { crisis } = this.config;
    if (!crisis.enabled) return 0;
    return crisisStage(this.healthRatio ?? 1, crisis.warnBelow, crisis.dangerBelow);
  }

  /**
   * 토리의 남은 체력 비율(0~1). 싸우는 동안에는 싸움의 체력을, 길에서는 길의 체력을 본다. 왼쪽 위의 체력 칸(PLAN 6.3)과 위기 단계가 쓴다.
   * 길에 체력이 없고(road.health 0) 싸우는 중도 아니면 null이다.
   */
  get healthRatio(): number | null {
    const { road } = this.config;
    const duel = this.room.duels.find((each) => each.active);
    if (duel) return Math.max(0, Math.min(1, duel.toriHealth / duel.toriMaxHealth));
    return road.health > 0 ? Math.max(0, Math.min(1, this.roadHealth / road.health)) : null;
  }

  /** 디버그 그리기용 Rapier 월드 */
  get world(): RAPIER.World {
    return this.physics.raw;
  }

  /** 꼬리가 잘린 뒤 회귀하기 전까지 */
  get rewinding(): boolean {
    return this.sequence.active;
  }

  /** 회귀한 뒤 눈을 다 뜨기 전까지. 그동안 조작을 막는다. */
  get waking(): boolean {
    return this.wakeElapsed !== null;
  }

  /** 회귀 연출이 화면에 그릴 것. 자른 뒤 어두워지고, 회귀한 뒤 깜깜한 채 있다가 눈을 꿈뻑이며 뜬다(PLAN 7.4). */
  get blackout(): Blackout {
    const { cut } = this.config;
    // 결투장에 들어서는 것은 장면 전환이라 화면 전체가 어두워졌다 밝아진다(sim/arenaEntrance.ts)
    if (this.entrance.active) return { darkness: this.entrance.darkness(this.config), eyes: 1, iris: 1 };
    // 끊긴 다리에 빠지면 무너지는 장면 끝에 화면이 검게 닫히고, 자르는 동안과 탈락한 뒤에도 깜깜한 채다(새 계획 6.1)
    if (this.bridgeFall.active) return { darkness: this.bridgeFall.darkness(this.config), eyes: 1, iris: 1 };
    if (this.fellOff || (this.bridgeBack && this.sequence.active)) return { darkness: 1, eyes: 1, iris: 1 };
    if (this.sequence.active) {
      // 자른 뒤 화면이 토리를 가운데로 동그랗게 모이며 깜깜해진다(10절 3단계). irisSeconds가 0이면 예전처럼 화면 전체가 어두워진다
      if (cut.irisSeconds > 0) return irisBlackout(this.sequence.seconds, cut.irisSeconds);
      return { darkness: fadeDarkness(this.sequence.seconds, cut), eyes: 1, iris: 1 };
    }
    if (this.wakeElapsed !== null) return { darkness: 0, eyes: eyeOpening(this.wakeElapsed, cut), iris: 1 };
    // 바위나 밀치기에 밀려 돌아가거나 구덩이에 빠져 다시 설 때는 어둡게 하지 않는다. 어두워졌다가 눈을 뜨는 화면은 회귀에만 쓴다(새 계획 6.1).
    return CLEAR;
  }

  /**
   * 땅의 위험에 맞아 다시 선 뒤 번쩍이는 동안 지난 시간(초). 번쩍이지 않으면 null이다. 그리기 쪽이 이 동안 토리를 하얗게 깜빡인다(새 계획 6.1).
   */
  get respawnFlash(): number | null {
    return this.flashing;
  }

  /** 말을 걸 수 있는 인물. 대화 중이거나 회귀 연출 중이면 없다. */
  get nearTalker(): Talker | null {
    if (this.dialogue || this.sequence.active || this.waking) return null;
    const center = this.tori.position;
    return this.room.talkers.find((talker) => !talker.away && talker.hears(center, this.config)) ?? null;
  }

  /** 지금 띄울 조작 안내의 키 그림(PLAN 2.5). 조작을 그대로 받는 때에만 있다(대화 중, 회귀 연출 중, 묶였거나 쓰러진 때에는 없다). */
  get hintMarks(): HintMark[] {
    if (this.control() !== 'free') return [];
    return this.hints.marks(this.hintContext());
  }

  /** 대시가 열렸는지(PLAN 2.2, 2.7). 회귀 횟수가 dash.unlockRewinds 이상이면 열린다. 도움말의 대시 키 안내도 이것을 본다. */
  get dashUnlocked(): boolean {
    return this.state.rewinds >= this.config.dash.unlockRewinds;
  }

  /** 디버그 키 Q를 누른 정도(0~1). 자를 수 없으면 0이다. */
  get cutHoldProgress(): number {
    if (this.cutLatched || this.sequence.active || this.waking || !canCut(this.state)) return 0;
    return Math.min(1, this.cutHold / Math.max(this.config.cut.holdSeconds, FIXED_DT));
  }

  /** 꼬리 조작 방식을 바꾼다. 방은 그대로 둔다. */
  setScheme(scheme: Scheme): void {
    this.scheme = scheme;
    this.controller = createController(scheme);
  }

  /**
   * 다른 방으로 옮긴다. 상태(남은 꼬리, 체크포인트)는 그대로 두고 방 번호만 바꾼다. at(몸통 중심)을 주면 처음 자리 대신 거기에 선다.
   * 개발자용 전체 맵 보기의 순간이동도 이것을 부른다. 같은 방이어도 걸어서 들어선 것처럼 방을 다시 만들어, 하던 동작과 결투는 처음으로 돌아간다.
   */
  enterRoom(roomData: RoomData, at: Point = roomData.spawn): void {
    this.settleRewind();
    // 날아가던 영혼 빛은 다른 방까지 따라가지 않고 바로 흡수된다
    this.absorb(this.soulMotes.absorbAll());
    this.knownRooms.set(roomData.number, roomData);
    this.roomData = roomData;
    this.state.room = roomData.number;
    this.stepper.reset();
    this.rebuildWorld(at);
  }

  /**
   * 디버그의 장면 건너뛰기(PLAN 10절 묶음 카). 지금 방의 그 장면 입구에, 처음부터 걸어서 왔을 때의 상태로 선다(rooms/scenes.ts의 arrivalState).
   * 회귀 지점은 그 장면까지 오며 마지막으로 지난 저장 지점이다. 없는 장면이면 아무 일도 하지 않고 false를 준다.
   */
  skipToScene(number: number): boolean {
    const scene = findScene(this.roomData, number);
    const arrival = arrivalState(this.roomData, number, this.config.tail.sections);
    if (!scene || !arrival) return false;
    this.sequence.stop();
    this.soulMotes.clear();
    this.fullSections = this.config.tail.sections;
    this.state = createGameState(arrival);
    const saved = savedArrival(this.roomData, number, this.fullSections);
    this.checkpoint = takeCheckpoint(createGameState(saved ?? { room: this.roomData.number }));
    this.roadHealth = this.config.road.health;
    this.stepper.reset();
    this.rebuildWorld(this.entryOf(scene), scene.entry.facing);
    return true;
  }

  free(): void {
    this.tori.free();
    this.physics.free();
  }

  /** 처음부터(R). 방을 처음 배치로 다시 만들고 상태와 체크포인트도 새 판으로 돌린다(PLAN 7.10). */
  reset(): void {
    this.sequence.stop();
    this.soulMotes.clear();
    this.perilLevel = 0;
    this.fullSections = this.config.tail.sections;
    this.state = createGameState({ lights: this.fullSections, room: this.roomData.number });
    this.checkpoint = takeCheckpoint(this.state);
    this.roadHealth = this.config.road.health;
    this.stepper.reset();
    this.rebuildWorld(this.roomData.spawn);
  }

  /** 튜닝 패널에서 다시 만들어야 하는 값을 바꿨을 때. 상태는 그대로 두고 방을 처음 배치로 다시 만든다. */
  rebuild(): void {
    this.fitSections();
    this.stepper.reset();
    if (this.sequence.active) this.finishRewind();
    else this.rebuildWorld(this.roomData.spawn);
  }

  /** 튜닝 패널에서 바뀐 값을 지금 있는 물체에 반영한다 */
  applyConfig(): void {
    this.physics.applyConfig(this.config);
    this.room.applyMaterials(this.config);
    this.tori.applyConfig();
  }

  /**
   * 자르기 계기. 꼬리 불빛 하나를 끄고 꼬리 게이지를 비운 뒤 회귀 연출을 시작한다(PLAN 6.2). 꼬리는 짧아지지 않는다.
   * 디버그 키 Q와 버둥거림 게이지(묶음 나)가 부른다. 켜진 불빛이 없거나 게이지가 덜 찼거나 이미 연출 중이면 아무 일도 일어나지 않고 false를 준다.
   */
  cutTail(keepGauge = false): boolean {
    if (this.sequence.active || this.waking || !canCut(this.state)) return false;
    // 꼬리 게이지 없이도 회귀 셋을 다 쓸 수 있으면(cut.needGauge 끔, 2026-12-16 연출 담당) 게이지를 비우지 않는다
    spendLight(this.state, keepGauge || !this.config.cut.needGauge);
    // 꼬리 게이지가 비었으니 날아가던 빛도 함께 사라진다
    this.soulMotes.clear();
    this.dialogue = null;
    this.dialogueRest = [];
    this.sequence.start();
    for (const duel of this.room.duels) duel.markCut();
    this.room.hazards.markCut();
    this.events.push('cut');
    return true;
  }

  /** 쌓인 일을 꺼낸다. 그리기 쪽이 프레임마다 부른다. */
  drainEvents(): SimEvent[] {
    return this.events.splice(0);
  }

  /**
   * 프레임 시간만큼 진행한다. 위기에는 세상이 느려져(cut.crisisSlow) 그만큼 적게 진행한다(10절 3단계).
   * 느려지는 정도는 실제 시간으로 cut.crisisEaseSeconds에 걸쳐 바뀐다.
   */
  advance(frameSeconds: number, input: InputState): void {
    const { crisisEaseSeconds } = this.config.cut;
    const target = this.peril ? 1 : 0;
    const change = crisisEaseSeconds > 1e-6 ? Math.max(0, frameSeconds) / crisisEaseSeconds : 1;
    this.perilLevel += Math.max(-change, Math.min(change, target - this.perilLevel));
    this.stepSight(change);
    if (this.finishing !== null) this.finishing += Math.max(0, frameSeconds);
    if (this.arrivedFor !== null) {
      this.arrivedFor += Math.max(0, frameSeconds);
      if (this.arrivedFor >= this.config.recall.easeSeconds) this.arrivedFor = null;
    }
    this.stepper.advance(frameSeconds * this.timeScale, this.config.physics.maxStepsPerFrame, () => this.step(input));
  }

  /**
   * 위기인지(10절 3단계). 결투나 길에서 쓰러져 자를 수 있을 때다.
   * 자른 뒤에는 위기가 아니다.
   */
  get peril(): boolean {
    if (this.sequence.active || this.waking) return false;
    return this.room.hazards.mashing || this.room.duels.some((duel) => duel.mashing);
  }

  /**
   * 토리의 꼬리 가시에 켜 보일 불빛 수. 불빛은 자르는 순간 꺼지지만(spendLight), 화면이 깜깜해진 뒤 왼쪽 위 꼬리 그림에서 꺼지는 것을
   * 보여 주므로 회귀하기 전까지는 하나 더 켜 둔다(10절 3단계).
   */
  get shownLights(): number {
    return this.state.lights + (this.sequence.active ? 1 : 0);
  }

  /** 세상이 흐르는 빠르기(1이면 그대로). 위기에 들어선 정도만큼 cut.crisisSlow에 다가간다. 보스를 쓰러뜨린 직후에는 멈췄다가 느리게 흐른다. */
  get timeScale(): number {
    const slow = Math.min(1, Math.max(0.05, this.config.cut.crisisSlow));
    return (1 + (slow - 1) * this.perilLevel) * this.finishPace * this.arrivalPace;
  }

  /** 지난 자리로 막 돌아왔을 때의 빠르기. 느리게 시작해 recall.easeSeconds에 걸쳐 제 빠르기가 된다. 옮겨진 자리와 상대를 알아볼 틈이다 */
  private get arrivalPace(): number {
    if (this.arrivedFor === null) return 1;
    return ARRIVAL_PACE + (1 - ARRIVAL_PACE) * Math.min(1, this.arrivedFor / Math.max(this.config.recall.easeSeconds, 1e-3));
  }

  /**
   * 위기와 되감기 동안 세상이 흐르는 빠르기(1이면 그대로). 시뮬레이션은 스스로 세상을 띄엄띄엄 보내므로(stepRecall) timeScale에는 넣지 않고,
   * 시뮬레이션 밖에서 움직이는 그림(불티, 나뭇잎, 장치의 빛)이 이만큼만 나아가게 그리기 쪽이 쓴다.
   */
  get worldPace(): number {
    const { phase } = this.recall;
    return phase === 'idle' ? 1 : phase === 'choosing' ? this.config.recall.slow : 0;
  }

  /** 보스를 쓰러뜨린 마지막 타 뒤의 빠르기. 멈춤(0), 느림(duel.finishSlow), 제 빠르기(1) 차례다 */
  private get finishPace(): number {
    if (this.finishing === null) return 1;
    const { finishFreezeSeconds, finishSlow, finishSlowSeconds, finishEaseSeconds } = this.config.duel;
    const since = this.finishing - finishFreezeSeconds;
    if (since < 0) return 0;
    const back = Math.min(1, Math.max(0, (since - finishSlowSeconds) / Math.max(finishEaseSeconds, 1e-3)));
    return finishSlow + (1 - finishSlow) * back;
  }

  /** 위기에 좁아진 시야. 쓰러지면 검은 테두리가 걸리고, 탈락할 때까지 토리 둘레로 다가온다(2026-12-16, 심판 카운트를 대신한다). */
  get sight(): Readonly<Sight> {
    return this.narrowed;
  }

  /**
   * 좁아진 시야를 맞춘다. change는 이번 프레임에 cut.crisisEaseSeconds를 얼마나 지났는지다.
   * 꼬리를 자르면 그 시야에서 그대로 동그랗게 닫히도록 깜깜해질 때까지 붙들고, 깜깜한 동안 걷는다. 탈락하면 남은 시야까지 닫고 그대로 둔다.
   */
  private stepSight(change: number): void {
    const sight = this.narrowed;
    if (this.peril) {
      sight.shade = Math.min(1, sight.shade + change);
      sight.narrow = this.room.hazards.fading ?? this.duel?.fading ?? 0;
      return;
    }
    const lost = this.room.hazards.lost || this.duel?.phase === 'lost';
    if (lost && sight.shade > 0) {
      sight.shut = Math.min(1, sight.shut + change);
      return;
    }
    const { darkness, iris } = this.blackout;
    if (this.sequence.active && darkness < 1 && iris > 0) return;
    sight.shade = this.sequence.active || this.waking ? 0 : Math.max(0, sight.shade - change);
    if (sight.shade === 0) sight.narrow = sight.shut = 0;
  }

  /**
   * 자르고 나서 지난 시간(초)과 화면이 다 닫히는 때(cut.irisSeconds). 왼쪽 위 꼬리 그림이 깜깜해진 뒤에 떨며 불빛 하나가 꺼진다.
   * 자르고 나서 회귀하기 전이 아니면 null이다.
   */
  get tailCut(): { seconds: number; darkAt: number } | null {
    if (!this.sequence.active) return null;
    const { irisSeconds, rewindSeconds, fadeSeconds } = this.config.cut;
    return { seconds: this.sequence.seconds, darkAt: irisSeconds > 0 ? irisSeconds : Math.max(0, rewindSeconds - fadeSeconds) };
  }

  /**
   * 허수아비를 친다(#1). 한 번 휘두를 때 한 번 맞고, 맞으면 크게 휘청이며 영혼 빛을 낸다(tailGauge.scarecrow).
   */
  private strikeScarecrows(touches: (box: Box) => boolean, swinging: boolean, mark: (at: Point) => void): void {
    for (const scarecrow of this.room.scarecrows) {
      const box = scarecrow.hitBox(this.config);
      if (!scarecrow.strike(swinging && touches(box), swinging, this.tori.position, this.config)) continue;
      const at = scarecrow.chest;
      mark(at);
      this.releaseSoul(at, 'scarecrow');
      this.events.push('guard-hit');
    }
  }

  /** 고정 스텝 한 번. 위기에는 세상 대신 잔상 고르기가 진행된다 */
  step(input: InputState): void {
    if (this.recall.active) this.stepRecall(input);
    else this.worldStep(input);
  }

  // ---- 잔상을 골라 돌아가는 회귀 ----

  /** 위기나 되감기의 한 스텝(실제 시간, sim/recall.ts). 세상은 recall.slow만큼만 흘러서, 그 몫이 한 스텝 쌓일 때마다 세상을 한 스텝 보낸다 */
  private stepRecall(input: InputState): void {
    const event = this.recall.step(input, this.config);
    // 위기에 누른 키가 세상이 다시 흐른 뒤의 동작으로 새지 않게 한다
    clearMomentary(input);
    if (event) this.events.push(`recall-${event}`);
    if (event === 'go') this.spendEcho();
    else if (event === 'arrive') this.arriveAtEcho();
    else if (this.recall.takeWorldStep()) this.worldStep(input);
  }

  /**
   * 위기를 연다. 세상이 거의 멈추고 지난 토리의 잔상이 켜진다. 설정이 꺼져 있거나, 켜진 꼬리 불빛이 없거나, 고를 잔상이 없으면 열지 않고
   * false를 준다. 그때는 맞은 대로 쓰러진다.
   */
  private openRecall(): boolean {
    const { recall, state, config } = this;
    const busy = this.sequence.active || this.waking || this.entrance.active;
    if (!config.recall.enabled || busy || !recall.ready || !canCut(state)) return false;
    const patient = config.recall.firstWaits && !state.memory[RECALLED];
    if (!recall.open(state.echoesUsed, patient, config, (at) => this.tori.landing(at))) return false;
    this.events.push('recall-open');
    return true;
  }

  /** 토리가 싸움에서 맞기 직전이다(Duel.holdBlow). 쓰러질 타면 위기를 열고, 위기 동안에는 어떤 타도 들어오지 못하게 붙잡는다 */
  private holdBlow(fatal: boolean): boolean {
    return this.recall.active || (fatal && this.openRecall());
  }

  /** 잔상을 골랐다. 꼬리 불빛 하나가 꺼지고 그 거리는 다시 쓰지 못한다 */
  private spendEcho(): void {
    const { echo } = this.recall;
    if (!echo) return;
    spendLight(this.state, !this.config.cut.needGauge);
    if (this.state.gauge <= 0) this.soulMotes.clear();
    this.state.echoesUsed = [...this.state.echoesUsed, echo.slot];
    this.state.memory[RECALLED] = true;
  }

  /**
   * 지난 자리에 닿았다. 토리만 그때의 자리, 쪽, 체력이 되고 방은 다시 만들지 않는다. 상대와 날아가는 것, 장치, 문, 무기는 지금 그대로다.
   * 스텝 안이므로 stepper는 비우지 않는다(known-issues 17번).
   */
  private arriveAtEcho(): void {
    const { recall, tori, config } = this;
    const { echo } = recall;
    if (echo) {
      this.duel?.comeBack(tori, echo.health, config.recall.safeSeconds);
      tori.warp(echo.at, echo.facing);
      // 보간이 옛 자리에서 새 자리까지 한 프레임에 그어지지 않게 한다
      this.physics.track(tori.torso);
      this.controller = createController(this.scheme);
      this.moveCues.reset();
      this.spray = null;
      this.hurting = null;
      this.roadBlow = 0;
      this.frozen = 0;
      this.flashing = 0;
      this.flashFor = config.recall.safeSeconds;
      this.arrivedFor = 0;
      this.state.rewinds += 1;
    }
    recall.arrive();
  }

  /**
   * 이번 스텝의 토리를 회귀의 기록에 적는다. 싸움이 시작된 때부터 적고, 싸움이 끝나면 지운다. 대사를 읽거나 기계가 깨어나는 동안은 잃을 것이
   * 없어 넣지 않는다. 넣으면 10초 전이 대사를 읽던 때가 된다.
   */
  private recordMoment(): void {
    const { recall, tori } = this;
    const duel = this.room.duels.find(({ phase }) => phase === 'starting' || phase === 'fighting');
    if (!duel) {
      if (recall.now >= 0) recall.forget();
      return;
    }
    if (recall.active || this.dialogue || duel.waking !== null) return;
    recall.record({ at: tori.position, facing: tori.facing, health: duel.toriHealth, grounded: tori.grounded });
  }

  /** 세상의 고정 스텝 한 번 */
  private worldStep(input: InputState): void {
    // 히트스톱(사쿠라이 마사히로가 설명한 손맛의 무게): 맞히거나 맞은 순간 토리와 상대가 함께 멈춘다. 그동안 누른 키는 지우지 않고 다음 스텝에 쓴다.
    this.halted = this.frozen > 0;
    if (this.halted) {
      this.frozen -= 1;
      this.ageHurt();
      return;
    }
    this.tori.pushedTo = null;
    // 독니를 집기 전에는 깨물기 키를 눌러도 아무 일이 없다
    if (!this.canBite) input.pressed.bite = false;
    this.holdCutKey(input);
    // 위기에 세상이 느려져도 탈락까지의 시간과 연타 게이지는 실제 시간으로 센다
    const pace = Math.max(0.05, this.timeScale);
    // 아직 한 번도 회귀하지 않았으면 처음 쓰러진 것이라 탈락하지 않는다(PLAN 6.4)
    const spare = this.config.cut.spareFirstDown && this.state.rewinds === 0 && canCut(this.state);
    this.room.hazards.pace = pace;
    this.room.hazards.spare = spare;
    for (const duel of this.room.duels) {
      duel.pace = pace;
      duel.spare = spare && !this.config.recall.enabled;
    }
    this.stepEntrance(input);
    this.handleTalk(input);
    this.takeTouched();
    this.handleSwap(input);
    this.holdBoss();
    const fought = this.duel;
    const healthBefore = fought?.toriHealth ?? 0;
    this.stepDuels(input);
    this.stepBossDrop();
    this.stepStow();
    if (!this.sequence.active && !this.waking) {
      // 밀치기에 맞으면 밀려나며 길의 체력이 깎인다(road.guardDamage). config의 guard.sendBack을 켜면
      // 장면 입구로도 돌아간다(기본은 끔, known-issues 109번). 체력이 다 깎여 쓰러졌으면 돌아가지 않는다(Hazards.sendBack이 넘긴다)
      const shove = this.room.guards.act(this.tori, this.config);
      if (shove) {
        this.hurtOnRoad(this.config.road.guardDamage, shove.side);
        if (shove.back !== null) this.room.hazards.sendBack(shove.back);
      }
    }
    this.room.hazards.activeDuels = new Set(this.room.duels.filter((duel) => duel.active).map((duel) => duel.data.id));
    if (this.room.hazards.beforeStep(this.tori, input, canCut(this.state))) this.cutTail();
    this.room.releaseHanging(this.tori.position.x);
    this.hints.step(this.hintContext(), input, this.control() === 'free');
    for (const scarecrow of this.room.scarecrows) scarecrow.step(this.config);
    const live = this.liveInput(input);
    const { tori, config } = this;
    tori.canDash = this.dashUnlocked;
    tori.motion.pace = Math.min(1, ...this.room.duels.map(({ caterpillars }) => caterpillars?.toriPace ?? 1));
    tori.weapon = weaponStats(config, this.state.weapon);
    const command = this.controller.update(live, { tori, config, grabbables: this.room.grabbables });
    tori.step(live, command);
    // 리프트는 토리의 스텝 뒤, 물리 스텝 전에 옮긴다. 위에 선 토리를 같은 만큼 함께 옮겨 둘이 같은 물리 스텝에 움직인다(sim/lifts.ts)
    const keysLeft = this.room.keys.shown(this.state);
    this.room.lifts.step(tori, config, this.control() === 'blocked', (duel) => keysLeft.some((key) => key.duel === duel));
    this.events.push(...this.moveCues.step(tori, command, config.weapon.ownMoves, config.sound.landFrom));
    const foes = this.room.duels.flatMap(({ target }) => (target ? [target] : []));
    this.strikes.before(tori, this.objects, foes);
    this.physics.step();
    this.stepCount += 1;
    const swinging = command.strike ?? !command.idle;
    // 독니 공격은 꼬리가 아니라 입 앞의 사각형이 문다(config/moves.ts의 fang, config.fang). 그동안 꼬리는 치지 않는다
    const bite = swinging && command.mouth ? fangBox(tori, config, command.body?.side) : null;
    const lashing = swinging && !command.mouth;
    if (command.mouth) this.state.memory[LEARNED.bite] = true;
    // 이번 공격의 값. 물 때는 꼬리에 단 무기가 아니라 독니의 값이다. tori.weapon은 늘 꼬리에 단 무기라, 날아가던 표창과 꼬리 끝 그림은 그대로다
    const weapon = command.mouth ? weaponStats(config, BITE_WEAPON) : tori.weapon;
    // 근접 강타 무기는 치는 구간 동안 칠 쪽으로 불을 뿜고(sim/flame.ts), 결투 상대는 꼬리 대신 불이 맞힌다. 덩굴, 경비 몬스터, 나무상자는
    // 불이나 꼬리 어느 쪽에 닿아도 한 번 맞는다. 불이 몸통 높이로 뻗어 바닥의 상자와 덫의 덩굴에 닿지 않아도 예전처럼 꼬리로 치울 수 있다
    const flame = lashing && command.body && spraysFlame(tori, config) ? flameBox(tori, command.body.side, config.weaponHeavy) : null;
    // 공격의 피해에는 능력표의 whipPower와 무기의 피해 배율을 곱한다(PLAN 7.5, 7.9)
    const power = this.abilities.whipPower * weapon.damage;
    this.strikes.after(this.world, tori, this.objects, config, this.stepCount, flame ? [] : foes, power, lashing);
    this.strikes.bite(tori, config, this.stepCount, foes, power, bite, weapon);
    this.spray = flame;
    this.flames.spray(tori, config, this.stepCount, foes, power, flame, (strike) => this.strikes.mark(strike));
    const touches = (box: Box): boolean =>
      bite ? boxesOverlap(bite, box) : (flame !== null && boxesOverlap(flame, box)) || this.strikes.touches(tori, config, box, lashing);
    // 보스의 덩굴과 #9의 장치가 쏜 덩굴은 꼬리를 휘둘러 닿으면 끊어진다(PLAN 2.1의 보스전, 2.3)
    for (const duel of this.room.duels) duel.cutVines(touches);
    this.room.hazards.cutVines(touches);
    // 경비 몬스터, 덩굴 벽, 나무상자는 한 번 휘두를 때 한 번 맞는다. 맨꼬리의 한 번이 1이다(PLAN 2.3, 2.7)
    const step = this.stepCount;
    const mark = (at: Point): void =>
      this.strikes.mark({ ...at, speed: config.hit.minSpeed, step, damage: power, strength: power });
    const guardMark = (at: Point, outcome: 'hit' | 'blocked', facing: number): void => {
      if (outcome === 'hit') return mark(at);
      // 방어구에 튕겼다. 짧게 멈추고, 토리가 몬스터 반대쪽으로 조금 밀려난다(config의 guard.armor)
      this.strikes.mark({ ...at, speed: config.hit.minSpeed, step, damage: 0, strength: config.guard.blockStrength });
      tori.knockback(facing, config.guard.blockPush, 0);
      this.controller.recoil?.();
    };
    // 경비 몬스터는 불의 아랫변을 더 내려 맞힌다(weaponHeavy.flameReachDown, 키 0.5m인 돌진 몬스터도 불이 닿는 거리에서 잡게)
    const lowFlame = flame && { ...flame, bottom: flame.bottom + config.weaponHeavy.flameReachDown };
    // 애벌레는 불과 독니로만 없어지고, 꼬리로 치면 눌렸다 펴지기만 한다. 불은 천장의 덤불에도 붙는다(sim/caterpillars.ts)
    const lash = (box: Box): boolean => !bite && !flame && this.strikes.touches(tori, config, box, lashing);
    for (const caterpillars of this.caterpillars) caterpillars.strike({ flame: lowFlame, bite, lash });
    const touchesGuard = (box: Box): boolean =>
      bite ? boxesOverlap(bite, box) : (lowFlame !== null && boxesOverlap(lowFlame, box)) || this.strikes.touches(tori, config, box, lashing);
    // 불을 뿜는 동안 맞으면 결투 상대처럼 불에 탄다(sim/flame.ts와 같은 값, 2026-12-15 밤 연출 담당)
    const guardRules = flame ? { ...tori.weapon, poisonSeconds: config.weaponHeavy.burnSeconds, poisonDamage: config.weaponHeavy.burnDamage, burns: true } : weapon;
    this.room.guards.strike(touchesGuard, swinging, power, this.state, config, guardMark, guardRules, tori.position);
    this.room.hazards.strikeLaunchers(touches, swinging, power, this.state, mark);
    this.strikeScarecrows(touches, swinging, mark);
    this.room.breakables.tick();
    // 가시덤불은 불이 닿아야 타고, 꼬리나 다른 무기로 치면 튕긴다(PLAN 2.10)
    const burns = (box: Box): boolean => flame !== null && boxesOverlap(flame, box);
    const thornBlocked = (at: Point): void => guardMark(at, 'blocked', at.x > tori.position.x ? -1 : 1);
    this.room.breakables.strike(touches, swinging, power, this.state, config, mark, burns, thornBlocked, weapon.id);
    // 덩굴을 끊는 무기는 휘두르면 표창이 날아간다(PLAN 2.4, 11.10). 꼬리의 타를 본 뒤라, 붙어서 치면 꼬리가 먼저 맞고 표창은 멈추기만 한다
    const side = this.controller instanceof AutoTail ? (this.controller.playing?.side ?? tori.facing) : tori.facing;
    this.shurikens.launch(tori, command, side, config.weaponCutter);
    this.shurikens.fly(this.world, config.weaponCutter, this.starHits(foes, this.abilities.whipPower * tori.weapon.damage, mark));
    this.hitStop(config, weapon);
    for (const duel of this.room.duels) {
      const fighting = duel.phase === 'fighting';
      duel.afterStep(tori, this.state);
      if (fighting && duel.phase === 'won' && duel.opponent.kind === 'boss') this.finishing = 0;
    }
    // 저절로 떨어진 것은 터는 법을 배운 것이 아니다
    if (this.events.includes('caterpillar-off') && this.tori.dashing) this.state.memory[LEARNED.shakeOff] = true;
    this.nudgeWeapon();
    this.chargeGauge();
    this.duelLines();
    if (!this.sequence.active) {
      this.room.hazards.afterStep(tori);
      // 구르는 바위, 떨어지는 바위 조각, 날아온 덩굴에 맞았으면 길의 체력이 깎인다(road.boulderDamageShare, road.rockDamage, road.vineDamage).
      // 다 깎이면 돌아가지 않고 쓰러진다
      const struck = this.room.hazards.takeStruck();
      if (struck) this.hurtOnRoad(struck.damage, struck.side);
    }
    if (!this.sequence.active) {
      this.room.keys.step(tori.position, this.state, config, (id) => this.room.duels.find(({ data }) => data.id === id)?.opponent.body.translation() ?? null);
    }
    if (!this.sequence.active && !this.room.hazards.collapsed && !this.bridgeFall.active && !this.fellOff) this.watchPits();
    this.passSavePoints();
    this.noteMap();
    this.advanceWake();
    this.advanceFlash();
    this.ageHurt();
    this.flinch(fought ? (healthBefore - fought.toriHealth - fought.seeped) / fought.toriMaxHealth : 0);
    this.recordMoment();
    // 방을 다시 만들면 지금 월드를 지우므로 스텝의 맨 끝에서 한다
    if (this.bridgeFall.advance(FIXED_DT, config)) this.afterBridgeScene();
    else if (this.bridgeFall.active || this.fellOff) {
      // 무너지는 장면 동안과 탈락한 뒤에는 출구와 구덩이를 보지 않는다
    } else if (this.sequence.advance(FIXED_DT, config.cut.rewindSeconds)) this.finishRewind();
    else if (this.room.duels.some((duel) => duel.retryDue)) this.retry();
    else if (this.room.hazards.returnDue) this.goBack();
    else if (this.fellInPit) this.outOfPit();
    else this.passExit();
    // 한 프레임에 여러 스텝이 돌아도 누른 순간은 한 번만 쓴다. 스텝이 돌지 않은 프레임의 입력은 다음까지 남는다.
    clearMomentary(input);
  }

  /**
   * 날아가는 표창이 지나간 자리에서 닿는 것(sim/shuriken.ts). 날아오는 덩굴과 보스가 쏜 덩굴은 끊고 지나가고, 결투 상대와 보스,
   * 서 있는 경비 몬스터에 닿으면 맞히고 멈춘다. 매달린 보스를 맞히면 무기의 규칙(cutsVines)대로 덩굴 줄이 한 번에 끊긴다(sim/opponent.ts의 hurt).
   * 피해는 꼬리로 친 한 타의 상한에 starDamage와 power(능력표의 whipPower × 무기의 피해 배율)를 곱한 것이다.
   * 경비 몬스터의 방어구에 튕겨도 토리는 밀려나지 않는다(멀리서 던졌다).
   */
  private starHits(foes: readonly Opponent[], power: number, mark: (at: Point) => void): StarHits {
    const { config, tori } = this;
    const { duel, weaponCutter } = config;
    return (star, sweep) => {
      const meets = (box: Box): boolean => boxesOverlap(sweep, box);
      let cut = false;
      const cutting = (box: Box): boolean => {
        const met = meets(box);
        cut ||= met;
        return met;
      };
      for (const fight of this.room.duels) fight.cutVines(cutting);
      this.room.hazards.cutVines(cutting);
      const at = { x: star.x, y: star.y };
      // 몬스터와 상대는 아래로 더 너그럽게 맞힌다(weaponCutter.starReachDown, 키 0.5m인 돌진 몬스터 위로 지나가지 않게)
      const low: Box = { ...sweep, bottom: sweep.bottom + weaponCutter.starReachDown };
      for (const foe of foes) {
        if (foe.defeated || !foe.touchedByBox(low)) continue;
        const push = Math.min(duel.maxPush, duel.strikePush * weaponCutter.starSpeed);
        this.strikes.shoot(tori, foe, duel.maxDamage * weaponCutter.starDamage * power, push, star.x - star.direction, at, this.stepCount, config);
        return 'stop';
      }
      const guardHit = (spot: Point, outcome: 'hit' | 'blocked'): void => {
        if (outcome === 'hit') return mark(spot);
        this.strikes.mark({ ...spot, speed: config.hit.minSpeed, step: this.stepCount, damage: 0, strength: config.guard.blockStrength });
      };
      // 표창으로만 끊는 밧줄 발(2026-12-15)
      if (this.room.breakables.shoot(sweep, this.state, mark)) return 'stop';
      const starPower = power * weaponCutter.starDamage;
      if (this.room.hazards.shootLaunchers(low, starPower, this.state, mark)) return 'stop';
      if (this.room.guards.shoot(low, starPower, this.state, config, guardHit, tori.weapon)) return 'stop';
      return cut ? 'pass' : null;
    };
  }

  /**
   * 히트스톱(사쿠라이 마사히로가 설명한 손맛의 무게). 이번 스텝에 친 타 가운데 가장 오래 멈출 타만큼 멈추고, 최소와 최대 사이로 자른다.
   * 무기마다 빈틈에 친 보통 타의 멈춤(weapon.hitStop, 맨꼬리는 auto.hitStopSeconds)이 있고, 한 타의 세기를 무기의 피해 배율로 나눈 값을 곱한다.
   * 빈틈이 아니라 피해가 줄어든 타는 짧게, 굳은 상대를 친 타는 길게 멈춰서, 체력바 없이도 한 타의 세기가 전해진다(2026-12-07).
   * 근접 강타 무기는 길게(0.12초), 빠른 무기는 짧게(0.03초) 멈춘다(10절 "싸움의 압박과 손맛" 2단계). 방어구에 튕긴 타는 무기와 상관없이
   * auto.hitStopSeconds에 곱한다. 세기가 auto.heavyHitFrom 이상이면 그리기 쪽이 화면을 흔들도록 'heavy-hit'을 알린다.
   */
  private hitStop({ auto }: GameConfig, weapon: WeaponStats): void {
    let strongest = 0;
    let longest = 0;
    for (const strike of this.strikes.recent) {
      if (strike.step !== this.stepCount || strike.strength <= 0) continue;
      strongest = Math.max(strongest, strike.strength);
      const perStrength = strike.damage > 0 ? weapon.hitStop / Math.max(weapon.damage, 1e-3) : auto.hitStopSeconds;
      longest = Math.max(longest, perStrength * strike.strength);
    }
    if (strongest <= 0) return;
    const seconds = Math.min(auto.hitStopMax, Math.max(auto.hitStopMin, longest));
    this.frozen = Math.round(seconds / FIXED_DT);
    if (strongest >= auto.heavyHitFrom) this.events.push('heavy-hit');
  }

  /**
   * 토리가 맞았으면 세상을 잠깐 멈추고, 그리기 쪽이 쓸 맞은 순간을 남긴다(sim/hurt.ts, 2026-12-16). fightBlow는 이번 스텝에 싸움에서 깎인 체력의
   * 몫(0~1)이고, 길에서 깎인 몫은 roadBlow에 있다. 많이 깎일수록 오래 멈춘다(hurt.freezeSmall~freezeBig). 같은 스텝에 토리도 상대를
   * 맞혔으면(hitStop) 긴 쪽만큼 멈춘다. 애벌레의 독(Duel.seeped)은 0.5초마다 조금씩 깎는 것이라 넣지 않는다. 쓰러뜨린 타는 남아 있던 체력이 적었어도 가장 센 타로 친다. 밀려나지 않는 타(덩굴, 덫)는 보는 쪽의
   * 반대로 젖혀진다.
   */
  private flinch(fightBlow: number): void {
    const { hurt } = this.config;
    const share = Math.max(fightBlow, this.roadBlow);
    this.roadBlow = 0;
    if (share <= 1e-6) return;
    const strength = this.tori.downed ? 1 : hurtStrengthOf(share, hurt);
    const freeze = byStrength(hurt.freezeSmall, hurt.freezeBig, strength);
    this.hurting = { strength, side: this.tori.pushedTo ?? (this.tori.facing === 1 ? -1 : 1), seconds: 0, freeze };
    this.frozen = Math.max(this.frozen, Math.round(freeze / FIXED_DT));
  }

  /** 맞은 뒤 지난 시간을 센다. 세상이 멈춘 스텝에서도 세어, 멈춘 동안 토리가 번쩍이고 떤다 */
  private ageHurt(): void {
    if (!this.hurting) return;
    this.hurting.seconds += FIXED_DT;
    if (hurtOver(this.hurting, this.mercy, this.config.hurt)) this.hurting = null;
  }

  /** 토리가 다시 맞지 않는 남은 시간(초). 싸움에서는 결투가, 길에서는 경비 몬스터들이 센다. 쓰러졌으면 0이다 */
  private get mercy(): number {
    if (this.tori.downed) return 0;
    const { duel } = this;
    return duel ? duel.invulnerable : this.room.guards.mercyLeft;
  }

  /** 맞은 토리를 그릴 모습. 맞은 뒤가 아니면 null이다 */
  get hurtLook(): HurtLook | null {
    return this.hurting && hurtLookOf(this.hurting, this.mercy, this.config.hurt);
  }

  /** 방금 맞은 세기(0~1). 화면이 흔들리고 가장자리가 붉어지는 정도를 정한다(scenes/RoomScene.ts) */
  get hurtStrength(): number {
    return this.hurting?.strength ?? 0;
  }

  /** 히트스톱이나 위기로 세상이 멈춰 있는지. 그동안 토리의 걷기 그림도 넘기지 않는다(view/toriView.ts) */
  get stopped(): boolean {
    return this.halted || this.recall.active;
  }

  /**
   * 직전 스텝(0)과 이번 스텝(1) 사이에서 지금 그릴 자리. 멈춘 스텝에서는 움직인 것이 없으므로 이번 스텝의 자리에 세워 둔다. 스텝보다 자주
   * 그리는 모니터(120Hz, 144Hz)에서는 멈춘 동안에도 이 값이 오르내려, 빠르게 달려들던 상대가 두 자리를 오가며 떨린다.
   * 위기에는 세상의 한 스텝이 실제로는 1초가 넘으므로, 그동안 쌓인 몫(recall.creep)만큼 아주 천천히 나아간 자리다.
   */
  private get blend(): number {
    if (!this.config.view.interpolate || this.halted) return 1;
    const { recall } = this;
    if (!recall.active) return this.stepper.alpha;
    return Math.min(1, recall.creep + (recall.phase === 'choosing' ? this.config.recall.slow * this.stepper.alpha : 0));
  }

  /** 지금 그릴 토리의 자세. 직전 스텝과 이번 스텝 사이를 보간한다. */
  toriLook(): ToriLook {
    return this.tori.look(this.blend);
  }

  /** 지금 그릴 날아가는 표창. 직전 스텝과 이번 스텝 사이를 보간한 가운데(파란 점)와 돈 각(라디안)이다. */
  starLooks(): { x: number; y: number; angle: number }[] {
    const alpha = this.blend;
    return this.shurikens.stars.map(({ x, y, previousX, spin, previousSpin }) => ({
      x: previousX + (x - previousX) * alpha,
      y,
      angle: previousSpin + (spin - previousSpin) * alpha,
    }));
  }

  /** 지금 그릴 자세 */
  poseOf(body: RAPIER.RigidBody): Pose {
    return this.physics.poseOf(body, this.blend);
  }

  /** 바디 안의 점이 지금 그려질 자리 */
  pointOf(body: RAPIER.RigidBody, local: Point): Point {
    const { x, y, angle } = this.poseOf(body);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return { x: x + local.x * cos - local.y * sin, y: y + local.x * sin + local.y * cos };
  }

  /**
   * (x, y)에서 아래로 maxDistance까지 디딜 바닥을 찾아 그 y를 준다. 토리 그림(다리와 프레임을 땅에 붙이는 계산)만 쓴다.
   * 그림은 프레임 사이로 보간한 자리에 그리므로, 움직이는 물체(리프트)에 닿으면 이번 스텝의 자리가 아니라 그려지는 자리의 높이를 준다.
   * 이번 스텝의 자리를 주었더니 리프트가 움직이는 동안 그려진 발과 바닥의 차이가 프레임마다 0~5cm로 바뀌어,
   * 발을 바닥에 붙이는 계산이 토리를 오르내려 덜덜 떨렸다(2026-12-15 사용자 지적, known-issues 124번).
   */
  groundBelow(x: number, y: number, maxDistance: number, platforms?: (collider: RAPIER.Collider) => boolean): number | null {
    const ray = new RAPIER.Ray({ x, y }, { x: 0, y: 1 });
    const hit = this.world.castRay(ray, maxDistance, true, undefined, groundProbeGroups(), undefined, undefined, platforms);
    if (!hit) return null;
    const body = hit.collider.parent();
    const drawn = body ? this.poseOf(body).y - body.translation().y : 0;
    return y + hit.timeOfImpact + drawn;
  }

  /**
   * 토리의 그림이 발을 디딜 땅. 윗면이 토리의 발보다 높은 한쪽 발판은 땅으로 치지 않는다. 치면 승강기에 실려 바닥의 뚜껑을 지나는 마지막 0.4m에서
   * 그림만 뚜껑 위로 먼저 튀어 오른다(known-issues 208번).
   */
  groundUnderTori(x: number, y: number, maxDistance: number): number | null {
    return this.groundBelow(x, y, maxDistance, this.tori.standable);
  }

  // ---- 대화하는 인물 ----

  /** 지금 대사 줄을 넘길 수 있는지. 줄이 뜨고 talk.lineHoldSeconds가 지나야 참이다. 대사 상자의 넘김 표시(▼)도 이때 뜬다. */
  get lineReady(): boolean {
    return this.dialogue !== null && this.lineAge + 1e-9 >= this.config.talk.lineHoldSeconds;
  }

  /**
   * 떠 있는 대사를 닫는다(Esc, 2026-12-14 팀 회의). 남은 줄을 끝까지 넘긴 것과 같아서, 닫으면 결투가 시작되거나 상대가 다음 단계로 넘어가고
   * 이긴 뒤 대사였으면 엔딩으로 간다. 대사가 떠 있지 않았으면 아무 일도 하지 않고 false를 준다.
   */
  closeDialogue(): boolean {
    if (!this.dialogue) return false;
    this.showLines([]);
    return true;
  }

  /**
   * 대사가 떠 있으면 Space나 Enter(nextLine)로 다음 줄로 넘기고, 마지막 줄에서 누르면 닫는다. E로는 넘기지 않는다(2026-12-14 팀 회의).
   * 넘기거나 닫는 데 쓴 Space는 같은 스텝에 점프로 새지 않게 지운다. 줄이 막 뜬 순간(talk.lineHoldSeconds 안)에 누른 것은 받지 않는다.
   * 싸우며 점프하려고 누른 Space로 읽지도 않은 줄을 넘기지 않게 하려는 것이다.
   * 대사가 없으면 E를 눌러 가까운 인물에게 말을 건다. 묶였거나 깔렸거나 결투에서 쓰러져 있으면 E는 연타(버둥거림)로만 읽는다.
   * 쓰러진 채 연타하다 옆의 무기를 줍지 않게 한다.
   */
  private handleTalk(input: InputState): void {
    if (this.sequence.active || this.waking) return;
    if (this.dialogue) {
      this.lineAge += FIXED_DT;
      if (!input.pressed.nextLine || !this.lineReady) return;
      input.pressed.jump = false;
      this.dialogue = this.dialogueRest.shift() ?? null;
      this.lineAge = 0;
      return;
    }
    // 진행자가 문을 열기 전에 하는 말을 다 들었다(Esc로 닫은 것도 같다)
    if (this.opening) {
      this.opening.openDoor();
      this.opening = null;
    }
    if (!input.pressed.interact) return;
    if (this.room.hazards.bound || this.room.hazards.holdsTori || this.room.duels.some((duel) => duel.bound || duel.holdsTori)) return;
    if (this.entrance.active || this.stow) return;
    const talker = this.nearTalker;
    // 경기 진행자에게 말을 건 뒤에는 E로 든 무기를 건넨다. 거치대에 걸리고, 다 맡기면 진행자가 남은 무기를 받아 보관 걸이에 건 뒤 비켜서며 문이 열린다
    if (talker && talker.data.role === 'host' && handOver(this.roomData, this.state, this.config)) {
      this.events.push('weapon-handed');
      if (picksDone(this.state, this.config)) this.startStow(talker);
      this.tori.weapon = weaponStats(this.config, this.state.weapon);
      return;
    }
    if (talker) {
      this.talk(talker, input);
      return;
    }
    // 말을 걸 인물이 없으면 길의 무기를 주워 지닌 무기에 더해 든다
    if (this.nearWeapon) this.pickUp(this.nearWeapon);
  }

  private pickUp({ kind }: GroundWeapon): void {
    takeWeapon(this.state, kind);
    this.tori.weapon = weaponStats(this.config, this.state.weapon);
    this.events.push('weapon-taken');
  }

  /**
   * 닿기만 해도 집는 무기(뚜껑 밑의 독니)를 집는다. 승강기가 그 앞을 0.3초 만에 지나므로, 그때 뛰어 떠 있어도 집는다. 발을 디뎌야 집게 하면
   * 타고 가며 뛰던 사람은 독니를 지나치고, 위로만 나르는 승강기라 돌아올 길이 멀다(2026-12-16).
   */
  private takeTouched(): void {
    const weapon = this.nearWeapon;
    if (weapon?.onTouch) this.pickUp(weapon);
  }

  /**
   * 바꾸기 키로 지닌 꼬리 무기의 다음 것을 든다(2026-12-15 팀 회의). 보스전에는 하나만 들고 들어가므로 바꿀 것이 없다.
   * 대화 중이나 회귀 연출 중에는 바꾸지 않는다. 묶이거나 쓰러져 있어도 바꾸지 않는다.
   */
  private handleSwap(input: InputState): void {
    if (!input.pressed.swap) return;
    if (this.dialogue || this.sequence.active || this.waking || this.control() !== 'free') return;
    if (!cycleWeapon(this.state, this.swapOrder)) return;
    this.state.memory[LEARNED.swap] = true;
    this.tori.weapon = weaponStats(this.config, this.state.weapon);
    this.nudge = null;
    this.events.push('weapon-swapped');
  }

  /**
   * 맞지 않는 무기가 보스에게 막히면(sim/opponent.ts의 deflected), 맞는 무기를 지니고 있을 때만 그 무기를 쓰는 키를 한동안 띄운다(hint.swapSeconds).
   * 독니면 깨물기 키, 꼬리에 단 것이면 공격 키, 바꿔 들 수 있는 것이면 바꾸기 키다. 맞는 것을 지니지 않았으면 피하는 수밖에 없어 띄우지 않는다.
   */
  private nudgeWeapon(): void {
    if (this.nudge && (this.nudge.left -= FIXED_DT) <= 0) this.nudge = null;
    const boss = this.bossDuel;
    const blocked = boss?.active ? boss.opponent.deflected : 0;
    if (blocked > this.blockedSeen) {
      const weakness = boss?.opponent.weakness ?? null;
      const key = weakness && this.keyFor(ANSWER[weakness]);
      if (key) this.nudge = { key, left: this.config.hint.swapSeconds };
    }
    this.blockedSeen = blocked;
  }

  /** 그 무기로 치려면 누를 키. 지니지 않았으면 null이다 */
  private keyFor(kind: string): WeaponNudge | null {
    if (kind === BITE_WEAPON) return this.canBite ? 'bite' : null;
    if (kind === this.state.weapon) return 'attack';
    return this.swapOrder.includes(kind) ? 'swap' : null;
  }

  /** 독니를 집어 깨물 수 있는지. 무는 동작은 B 방식에만 있다 */
  get canBite(): boolean {
    return this.controller instanceof AutoTail && ownsBite(this.state);
  }

  /**
   * 화면의 무기 칸(ui/weaponHud.ts)에 보일 것. held는 꼬리에 든 무기, next는 바꾸기 키를 누르면 들 무기, bite는 독니를 집었는지다.
   * 접수에서 맡긴 무기는 빠지고, 결투장에서 다시 집으면 held에 온다.
   */
  get weaponSlots(): { held: string | null; next: string | null; bite: boolean } {
    const { weapon } = this.state;
    const order = this.swapOrder;
    const next = order.length === 0 ? null : order[(order.indexOf(weapon ?? '') + 1) % order.length];
    return { held: weapon, next: next === weapon ? null : next, bite: ownsBite(this.state) };
  }

  /** 바꾸기 키로 바꿔 들 무기가 둘 이상인지. 보스전에서는 고른 무기가 떨어져 붙은 뒤다. */
  get canSwap(): boolean {
    return this.swapOrder.length >= 2;
  }

  /** 바꾸기 키로 도는 무기의 차례. 보스전에서는 떨어진 무기 가운데 집은 것이고, 그 밖에는 진행자에게 맡기지 않은 지닌 무기다. 접수를 마친 뒤로는 없다. */
  private get swapOrder(): string[] {
    const boss = this.bossDuel;
    return swappable(this.state, boss !== null && boss.active, this.bossCollected, received(this.state, this.config));
  }

  /**
   * 결투장 칸을 다 채웠을 때. 남은 무기가 있으면 토리에게서 빼 진행자가 받아 보관 걸이에 걸게 하고(stepStow), 다 걸면 문을 연다(seeOff).
   * 남은 무기가 없으면 바로 문을 연다. 토리는 맨꼬리가 된다.
   */
  private startStow(host: Talker): void {
    const kinds = storedWeapons(this.state, this.config);
    this.state.weapon = null;
    if (kinds.length === 0) {
      this.seeOff(host);
      return;
    }
    const { x, y } = this.tori.position;
    this.stow = { kinds, from: { x, y }, elapsed: 0 };
    this.events.push('weapon-stowed');
  }

  private stepStow(): void {
    const open = this.room.talkers.some(({ data, doorClosed }) => data.role === 'host' && !doorClosed);
    this.gateOpen = open ? Math.min(1, this.gateOpen + FIXED_DT / GATE_SOUND_SECONDS) : 0;
    const stow = this.stow;
    if (!stow) return;
    stow.elapsed += FIXED_DT;
    if (stow.elapsed + 1e-9 < this.config.weapon.stowSeconds) return;
    this.stow = null;
    this.events.push('weapon-handed');
    const host = this.room.talkers.find(({ data }) => data.role === 'host');
    if (host) this.seeOff(host);
  }

  /** 무기를 다 맡은 진행자가 토리를 들여보낸다. 문을 열기 전에 할 말이 있으면 띄우고 닫을 때 연다(handleTalk). 들은 말이면 바로 연다 */
  private seeOff(host: Talker): void {
    const { doorLines, role, id } = host.data;
    if (!doorLines || !this.fresh(doorLines)) {
      host.openDoor();
      return;
    }
    this.opening = host;
    this.showLines(spokenLines(doorLines, role, id));
  }

  /** 진행자가 보관 걸이에 거는 중인지. 다 걸어야 문이 열린다. */
  get stowing(): boolean {
    return this.stow !== null;
  }

  /**
   * 진행자가 보관 걸이로 옮기는 중인 무기를 그릴 자리(m). 앞의 절반은 토리에게서 진행자의 손으로 떠서 가고, 잠깐 손에 들렸다가 뒤의 절반에 걸이로 간다.
   * 옮기는 중이 아니면 빈 목록이다. 아직 걸이에 닿지 않은 무기는 storeSlots에서 뺀다(hide).
   */
  get stowingWeapons(): { kind: string; x: number; y: number }[] {
    const stow = this.stow;
    const host = hostOf(this.roomData);
    if (!stow || !host) return [];
    const t = Math.min(1, stow.elapsed / Math.max(this.config.weapon.stowSeconds, 1e-3));
    const hand = { x: host.x + STORE.hand.x, y: host.y - STORE.hand.y };
    const slots = storeSlots(this.roomData, this.state, this.config);
    const ease = (s: number): number => s * s * (3 - 2 * s);
    return stow.kinds.map((kind, i) => {
      const slot = slots.find((each) => each.kind === kind) ?? slots[0];
      // 0~0.4는 토리에게서 손으로(위로 볼록하게), 0.4~0.6은 손에 들린 채, 0.6~1은 손에서 걸이로
      const lag = i * 0.08;
      const s = Math.max(0, Math.min(1, t - lag));
      if (s < 0.4) {
        const u = ease(s / 0.4);
        return { kind, x: stow.from.x + (hand.x - stow.from.x) * u, y: stow.from.y + (hand.y - stow.from.y) * u - 0.35 * Math.sin(Math.PI * u) };
      }
      if (s < 0.6) return { kind, ...hand };
      const u = ease((s - 0.6) / 0.4);
      return { kind, x: hand.x + (slot.x - hand.x) * u, y: hand.y + (slot.y + 0.3 - hand.y) * u - 0.2 * Math.sin(Math.PI * u) };
    });
  }

  /** 보스전(엔딩이 갈리는 결투). 이 방에 없거나 이미 이겼으면 null이다. */
  get bossDuel(): Duel | null {
    return this.room.duels.find(({ data }) => data.finale) ?? null;
  }

  /**
   * 맡긴 무기가 떨어져 토리가 다 집을 때까지 보스를 세워 둔다(weapon.dropWaitSeconds까지). 무기를 집는 동안 첫 공격을 맞지 않게 하려는 것이고,
   * 먼저 보스를 쳤거나 맡긴 무기가 없으면 기다리지 않는다.
   */
  private holdBoss(): void {
    const boss = this.bossDuel;
    if (!boss) return;
    const { dropSeconds, dropWaitSeconds } = this.config.weapon;
    const coming = !this.bossDropped && this.state.bossPicks.some((kind) => this.state.weaponsHeld.includes(kind));
    const lying = this.bossDrop !== null && this.bossDrop.elapsed < dropSeconds + dropWaitSeconds;
    boss.holding = dropWaitSeconds > 0 && (coming || lying) && boss.opponent.struck === 0;
  }

  /**
   * 맡긴 무기를 떨어뜨리고 집게 한다(2026-12-15 개발 담당. 2026-12-16부터 하나다). 싸움이 시작되는
   * 순간 결투장 위에서 토리 앞 바닥으로 떨어진다(weapon.dropSeconds). 땅에 닿은 뒤 토리의 몸통이 닿으면 집는다. 처음 집은 것을 들고,
   * 바꾸기 키는 집은 것 사이를 바꾼다. 맡긴 무기가 없으면 아무것도 떨어지지 않는다. 독니는 맡기지 않아 집기 전에도 깨물 수 있다.
   */
  private stepBossDrop(): void {
    const boss = this.bossDuel;
    if (!boss || boss.phase !== 'fighting') return;
    const { weapon } = this.config;
    if (!this.bossDropped) {
      this.bossDropped = true;
      const kinds = this.state.bossPicks.filter((kind) => this.state.weaponsHeld.includes(kind));
      if (kinds.length === 0) return;
      // 경기장에 들고 오는 것은 맡긴 무기만이다. 떨어진 것을 집을 때까지 맨꼬리다(맡긴 것이 없으면 든 그대로다)
      this.state.weapon = null;
      this.tori.weapon = weaponStats(this.config, null);
      const { x } = this.tori.position;
      const toward = x < (boss.data.left + boss.data.right) / 2 ? 1 : -1;
      const xs = kinds.map((_, i) => x + toward * (weapon.dropAhead + i * weapon.dropGap));
      this.bossDrop = { kinds, xs, elapsed: 0, floorY: boss.data.floorY };
      this.events.push('weapon-drop');
    }
    const drop = this.bossDrop;
    if (!drop) return;
    drop.elapsed += FIXED_DT;
    if (drop.elapsed + 1e-9 < weapon.dropSeconds) return;
    const center = this.tori.position;
    if (center.y < drop.floorY - weapon.height - 0.3) return;
    const i = drop.xs.findIndex((x) => Math.abs(x - center.x) <= weapon.range * 0.6);
    if (i < 0) return;
    const kind = drop.kinds[i];
    drop.kinds.splice(i, 1);
    drop.xs.splice(i, 1);
    this.bossCollected = [...this.bossCollected, kind];
    if (this.state.weapon === null) {
      this.state.weapon = kind;
      this.tori.weapon = weaponStats(this.config, kind);
    }
    this.events.push('weapon-taken');
    if (drop.kinds.length === 0) this.bossDrop = null;
  }

  /**
   * 보스전의 떨어지는 무기와 바닥에 놓인 무기를 그릴 자리. kind마다 x(발밑 가운데)와 y(땅에서 위로 높이를 뺀 자리, m)이고,
   * progress는 떨어진 비율(0~1, 1이면 바닥에 놓였다)이다. 없으면 빈 목록이다.
   */
  get droppingWeapons(): { kind: string; x: number; y: number; progress: number }[] {
    const drop = this.bossDrop;
    if (!drop) return [];
    const progress = Math.min(1, drop.elapsed / Math.max(this.config.weapon.dropSeconds, 1e-3));
    // 처음에는 느리고 끝에서 빨라지는 떨어짐(가속)이다. 6m 위에서 떨어진다
    const height = 6 * (1 - progress * progress);
    return drop.kinds.map((kind, i) => ({ kind, x: drop.xs[i], y: drop.floorY - height, progress }));
  }

  /**
   * 결투장에 들어서기(sim/arenaEntrance.ts). 경기 진행자에게 다 맡기고 문을 지나 들어서기 네모(DuelData.entrance.from)에 닿으면 시작한다.
   * 화면이 다 어두워지면 토리를 결투장의 옆문 앞으로 옮기고(맨꼬리로), 밝아지면 싸움이 시작되는 자리까지 저절로 걸어 나온다.
   */
  private stepEntrance(input: InputState): void {
    const boss = this.bossDuel;
    const data = boss?.data.entrance;
    if (!boss || !data) return;
    if (!this.entrance.active) {
      if (boss.phase !== 'waiting' || this.sequence.active || this.waking) return;
      const { x, y } = this.tori.position;
      const { left, right, top, bottom } = data.from;
      if (x < left || x > right || y < top || y > bottom) return;
      this.entrance.start(this.state.memory[SEEN_ENTRANCE] === true);
      this.events.push('arena-entrance');
      return;
    }
    // 한 번 본 것은 걸어 나올 때 적는다. 회귀해도 남아, 다시 들어설 때는 짧다
    if (this.entrance.phase === 'walk') this.state.memory[SEEN_ENTRANCE] = true;
    if (input.pressed.jump || input.pressed.nextLine) this.entrance.skip(this.config);
    const arrived = this.tori.position.x >= boss.data.startX + 0.2;
    const step = this.entrance.step(FIXED_DT, this.config, arrived);
    if (step !== 'arrive') return;
    this.state.weapon = null;
    this.arriving = true;
    // 스텝 안이므로 stepper는 비우지 않는다(known-issues 17번)
    this.rebuildWorld({ x: data.x, y: boss.data.floorY - standDistance(this.config.torso) }, 1);
    this.arriving = false;
  }

  /** 결투장에 들어서는 연출의 통로를 걸은 비율(0~1). 통로가 아니면 null이다. 그리기 쪽이 통로 그림을 띄운다. */
  get entrancePassage(): number | null {
    return this.entrance.passage(this.config);
  }

  /**
   * 통로가 끝나고 결투장이 드러난 비율(0~1), 옆문에서 걸어 나온 시간(초), 통로가 걸리는 시간(초), 한 번 본 뒤의 짧은 들어서기인지.
   * 그때가 아니면 reveal과 walked는 null이다
   */
  get entranceReveal(): { reveal: number | null; walked: number | null; seconds: number; quick: boolean } {
    const { entrance } = this;
    return {
      reveal: entrance.reveal(this.config),
      walked: entrance.phase === 'walk' ? entrance.elapsed : null,
      seconds: entrance.seconds('passage', this.config),
      quick: entrance.quick,
    };
  }

  /** 결투장에 들어서는 중인지(옆문에서 걸어 나오는 동안까지). 그동안 화면의 표시를 감춘다 */
  get entering(): boolean {
    return this.entrance.active;
  }

  /** 관중 소리의 크기(0~1). 결투장에 들어서는 동안 커지고, 보스전 동안 이어지며, 끝나면 그친다. */
  get crowdLevel(): number {
    const { crowdGate, crowdFight } = this.config.entrance;
    if (this.entrance.active) return Math.max(this.entrance.phase === 'out' ? crowdGate * this.gateOpen : 0, this.entrance.crowd(this.config));
    const boss = this.bossDuel;
    if (boss?.phase === 'waiting') return crowdGate * this.gateOpen;
    return boss && boss.active && boss.data.entrance ? crowdFight : 0;
  }

  /** 말을 건다. 문이 있으면 열고 첫 줄을 띄운다. 저장하지 않는다(저장은 passSavePoints가 맡는다). */
  private talk(talker: Talker, input: InputState): void {
    const { state } = this;
    const { lines, again, doorLines, openLines, role, id } = talker.data;
    if (!state.talkedTo.includes(id)) state.talkedTo.push(id);
    const host = role === 'host';
    const key = host && openLines && !talker.doorClosed ? openLines : this.fresh(lines) ? lines : (again ?? lines);
    const said = spokenLines(key, role, id);
    if (!host) talker.openDoor();
    else if (talker.doorClosed && picksDone(state, this.config)) {
      // 진행자의 문은 무기를 다 맡아야 열린다(handleTalk). 지닌 무기가 없으면 맡길 것이 없으니, 인사에 이어 남은 말까지 하고 연다
      if (doorLines && this.fresh(doorLines)) said.push(...spokenLines(doorLines, role, id));
      this.opening = talker;
    }
    this.showLines(said);
    this.keptGrab = { grab: input.held.grab, pointerGrab: input.held.pointerGrab };
  }

  /**
   * 이 대화를 처음부터 띄울지 정하고 들은 것으로 적는다. 들은 것은 memory라 회귀해도 남는다. 회귀할 때마다 같은 말을 처음부터 다시 듣지 않게
   * 하려는 것이다(2026-12-16). talk.repeatLines를 켜면 늘 처음부터 띄운다.
   */
  private fresh(key: DialogueKey): boolean {
    const { memory } = this.state;
    const first = memory[HEARD + key] !== true;
    memory[HEARD + key] = true;
    return first || this.config.talk.repeatLines;
  }

  /** 대사의 첫 줄을 띄우고 나머지는 넘길 때마다 하나씩 띄운다. 빈 목록이면 대사를 닫는다. */
  private showLines([first, ...rest]: readonly Dialogue[]): void {
    this.dialogue = first ?? null;
    this.dialogueRest = rest;
    this.lineAge = 0;
  }

  // ---- 저장 지점 ----

  /**
   * 장면 입구의 저장(PLAN 2.2). 토리의 몸통 중심이 아직 저장하지 않은 저장 지점의 네모에 들어서면 그 순간의 timeline을 체크포인트로 남긴다.
   * 화면에는 알리지 않는다. 한 타임라인에서 지점마다 한 번만 저장하므로, #8에서 #7을 되돌아 나와도 회귀 지점이 뒤로 가지 않는다.
   * 꼬리가 잘려 회귀를 기다리는 동안에는 저장하지 않는다.
   */
  private passSavePoints(): void {
    if (this.sequence.active) return;
    const { state } = this;
    const center = this.tori.position;
    for (const scene of this.roomData.scenes ?? []) {
      if (state.checkpoints.includes(scene.number) || !inSaveArea(scene, center)) continue;
      state.checkpoints.push(scene.number);
      this.checkpoint = takeCheckpoint(state);
      // 저장 지점을 처음 지나면 길의 체력이 다시 꽉 찬다(PLAN 2.3)
      this.roadHealth = this.config.road.health;
    }
  }

  /**
   * 길에서 맞았다. 길의 체력을 amount만큼 깎고, 다 깎이면 쓰러뜨린다(PLAN 2.3). 길에 체력이 없으면(road.health가 0) 아무 일도 없다.
   * side는 밀려난 쪽이다. 첫 전투와 보스전의 체력은 결투가 따로 센다(sim/duel.ts). 구덩이에 빠진 것처럼 맞은 것이 아니면 blow를 끈다(flinch).
   */
  private hurtOnRoad(amount: number, side: number, blow = true): void {
    const { road } = this.config;
    if (road.health <= 0 || amount <= 0 || this.room.hazards.collapsed) return;
    const left = Math.min(this.roadHealth, road.health) - amount;
    // 비율로 깎은 뒤에 남는 계산 오차로, 막대가 비었는데 쓰러지지 않는 일이 없게 한다
    this.roadHealth = left < 1e-6 ? 0 : left;
    if (blow) this.roadBlow = amount / road.health;
    this.events.push('road-hurt');
    if (this.roadHealth <= 0) this.room.hazards.collapse(this.tori, side);
  }


  /**
   * 플레이어 지도(M, PLAN 2.10)에 적는다. 토리의 몸통이 들어선 맵 그림과, 화면쯤의 거리(config/mapView.ts의 player) 안에 들어온
   * 닫힌 열쇠 문, 말을 걸어야 열리는 문, 가시덤불을 상태의 mapSeen에 더한다.
   */
  private noteMap(): void {
    const { x, y } = this.tori.position;
    const seen = this.state.mapSeen;
    for (const { file, x: left, y: top, width, height } of this.roomData.backdrops ?? []) {
      if (x >= left && x <= left + width && y >= top && y <= top + height && !seen.pictures.includes(file)) seen.pictures.push(file);
    }
    const { seenX, seenY } = MAP_VIEW.player;
    const note = (id: string, at: Point): void => {
      if (Math.abs(at.x - x) <= seenX && Math.abs(at.y - y) <= seenY && !seen.marks.includes(id)) seen.marks.push(id);
    };
    for (const { id, door } of this.roomData.talkers) if (door) note(id, door);
    for (const door of this.roomData.keyDoors ?? []) note(door.id, door);
    for (const wall of this.roomData.vineWalls ?? []) if (wallKey(wall)) note(wall.id, wall);
  }

  /**
   * 구덩이(PLAN 2.10). 몸통 중심이 구덩이에 들어가면 이번 스텝 끝에 마지막으로 디딘 자리로 돌려보낸다(outOfPit).
   * 땅에 서 있고 모든 구덩이에서 가로로 road.pitSafeMargin보다 떨어져 있으면 그 자리를 마지막으로 디딘 자리로 적는다.
   * 떨어지는 바위 조각도 이 자리로 돌려보내므로, 조각을 부르는 거리(hazard.rockAhead) 안의 땅은 적지 않는다(새 계획 6.1).
   */
  private watchPits(): void {
    const pits = this.roomData.pits ?? [];
    const { rockDrops } = this.room.hazards;
    if (pits.length === 0 && rockDrops.length === 0) return;
    const { x, y } = this.tori.position;
    const fell = pits.find((pit) => x >= pit.x && x <= pit.x + pit.width && y >= pit.y && y <= pit.y + pit.height);
    if (fell?.collapse && this.config.bridge.rewindOnFall && !this.duel) {
      this.bridgeFall.start(fell, this.tori.position);
      this.events.push('bridge-fall');
      return;
    }
    if (fell) {
      this.fellInPit = true;
      return;
    }
    const margin = this.config.road.pitSafeMargin;
    const clear =
      pits.every((pit) => x < pit.x - margin || x > pit.x + pit.width + margin) && !rockDrops.some((drop) => drop.near({ x, y }, this.config));
    if (this.tori.grounded && clear && !this.duel) this.footing = { at: { x, y }, facing: this.tori.facing };
  }

  /**
   * 구덩이에 빠졌다. 방을 다시 만들어 마지막으로 디딘 자리에 세우고 길의 체력을 깎는다. 경비 몬스터가 입은 피해는 입구로 돌아갈 때처럼 남는다.
   * 디딘 자리가 없으면(방을 만든 뒤 한 번도 땅을 디디지 않았으면) 그 장면의 입구로 돌아간다.
   */
  private outOfPit(): void {
    this.fellInPit = false;
    const footing = this.footing;
    if (!footing) {
      this.backToEntry(sceneAt(this.roomData, this.tori.position)?.number ?? null);
      this.hurtOnRoad(this.config.road.pitDamage, 1, false);
      return;
    }
    const healths = this.config.guard.healOnReturn ? null : this.room.guards.healths();
    // 스텝 안이므로 stepper는 비우지 않는다(known-issues 17번)
    this.rebuildWorld(footing.at, footing.facing);
    if (healths) this.room.guards.restore(healths);
    this.footing = footing;
    this.flashing = 0;
    this.events.push('pit-fall');
    this.hurtOnRoad(this.config.road.pitDamage, -footing.facing, false);
  }

  /** 장면의 들어서는 자리(발밑)에 섰을 때의 몸통 중심 */
  private entryOf({ entry }: SceneData): Point {
    return { x: entry.x, y: entry.y - standDistance(this.config.torso) };
  }

  // ---- 결투 ----

  /** 결투를 한 스텝 진행한다. 쓰러져 버둥거린 게이지가 다 차면 꼬리를 자른다(PLAN 7.6의 자르기 계기). */
  private stepDuels(input: InputState): void {
    for (const thicket of this.room.thickets) {
      thicket.step(false, 0);
      this.events.push(...thicket.takeSignals());
    }
    for (const duel of this.room.duels) {
      // 싸움 전 대사가 있는 결투는 토리가 시작 자리를 넘으면 대사부터 띄운다. 대사를 닫으면 결투가 시작된다. 회귀해서 다시 왔으면 바로 시작된다.
      const { intro, rally } = duel.data;
      if (intro && duel.phase === 'waiting' && !duel.introShown && !this.dialogue && duel.reached(this.tori)) {
        duel.introShown = true;
        if (this.fresh(intro)) this.say(intro, duel, input);
      }
      // 싸우다가 상대가 2페이즈로 넘어가 서면 그 대사를 띄운다. 닫을 때까지 상대는 올라가지 않는다(sim/duel.ts의 stepSecond).
      if (rally && duel.rallyDue && !this.dialogue) {
        duel.rallyShown = true;
        if (this.fresh(rally)) this.say(rally, duel, input);
      }
      // 잔상을 골라 돌아가는 회귀를 쓰면 쓰러진 뒤에 꼬리를 자르지 않는다. 쓰러지기 전에 고른다
      const cuttable = canCut(this.state) && !this.config.recall.enabled;
      if (duel.beforeStep(this.tori, input, cuttable, this.dialogue !== null)) this.cutTail();
      // 기계가 깨어나는 장면은 한 번만 보여 준다. 회귀해서 다시 싸울 때는 건너뛴다
      if (duel.waking !== null) this.state.memory[SEEN_MACHINE] = true;
    }
  }

  /** 이긴 결투에 이긴 뒤 대사가 있으면 띄운다 */
  private duelLines(): void {
    for (const duel of this.room.duels) {
      const { outro } = duel.data;
      // 상대가 쓰러지는 것을 잠깐 보여 준 뒤에 띄운다
      if (!outro || duel.phase !== 'won' || duel.outroShown || duel.elapsed + 1e-9 < OUTRO_DELAY_SECONDS) continue;
      duel.outroShown = true;
      this.say(outro, duel, null);
    }
  }

  /** 결투에 딸린 대사를 띄운다. 이름 칸은 결투에 적힌 역할(DuelData.speaker)의 이름이다. */
  private say(key: NonNullable<Duel['data']['intro']>, duel: Duel, input: InputState | null): void {
    this.showLines(spokenLines(key, duel.data.speaker ?? 'boss', duel.data.id));
    this.keptGrab = { grab: input?.held.grab ?? false, pointerGrab: input?.held.pointerGrab ?? false };
  }

  /**
   * 조작을 얼마나 받는지. 대화 중, 회귀 연출 중(눈을 다 뜰 때까지), 결투에서 맞아 경직됐거나 쓰러져 있을 때, 길에서 쓰러졌거나 밀쳐져
   * 입구로 돌아갈 때는 막고(blocked), 덫에 묶여 있으면 꼬리 공격과 깨물기만 받는다(bound, PLAN 2.3).
   */
  private control(): 'free' | 'bound' | 'blocked' {
    const held = this.room.duels.some((duel) => duel.holdsTori) || this.room.hazards.holdsTori;
    const scene = this.sequence.active || this.waking || this.entrance.blocking || this.bridgeFall.active || this.recall.active;
    if (this.dialogue || scene || held || this.fellOff) return 'blocked';
    return this.room.hazards.bound || this.room.duels.some((duel) => duel.bound) ? 'bound' : 'free';
  }

  /** 조작 안내가 보는 것 */
  private hintContext(): HintContext {
    const { tori, state } = this;
    const { hazards, breakables, scarecrows } = this.room;
    return { tori, state, hazards, crates: breakables.crates, scarecrows, nearTalker: this.nearTalker, nearWeapon: this.nearWeapon, canSwap: this.canSwap, canBite: this.canBite, nudge: this.nudge?.key ?? null, dashUnlocked: this.dashUnlocked, clungFor: this.duel?.caterpillars?.clinging?.elapsed ?? null };
  }

  /**
   * 토리에게 넘길 입력. 막는 때에는 이동과 꼬리 입력을 막고, 묶여 있으면 꼬리 공격과 깨물기만 넘긴다(control).
   * 대시 점프를 알려 주는 자리에서 멈춰 서는 동안에는 좌우 이동만 막는다(sim/hints.ts).
   */
  private liveInput(input: InputState): InputState {
    const control = this.control();
    if (control === 'bound') {
      this.boundInput.held.attack = input.held.attack;
      this.boundInput.pressed.attack = input.pressed.attack;
      this.boundInput.pressed.bite = input.pressed.bite;
      return this.boundInput;
    }
    if (control === 'free' && this.entrance.phase === 'walk') {
      this.walkInput.moveX = this.config.entrance.walkPace;
      return this.walkInput;
    }
    if (control === 'free') return this.hints.halting ? { ...input, moveX: 0 } : input;
    this.controller.forget?.();
    const talking = this.dialogue !== null;
    this.blockedInput.held.grab = talking && this.keptGrab.grab;
    this.blockedInput.held.pointerGrab = talking && this.keptGrab.pointerGrab;
    return this.blockedInput;
  }

  // ---- 자르기와 회귀 ----

  /**
   * 꼬리 게이지(PLAN 6.2, 2026-12-15 개발 담당 결정). 이번 스텝에 공격이 경비 몬스터, 첫 전투 상대, 보스, 나무상자에 맞을 때마다
   * 맞은 자리에서 영혼 빛을 내고(releaseSoul), 날아가던 빛이 토리에 닿으면 그 값만큼 채운다. 가득 차면 'tail-full'을 알린다.
   * 나무상자는 한 번 맞으면 부서지므로 부서진 상자가 맞힌 상자다. 첫 전투 상대와 보스는 세게 친 타일수록 더 찬다(tailGauge.byDamage).
   */
  private chargeGauge(): void {
    const { guards, duels, breakables } = this.room;
    for (const data of guards.takeHits()) {
      const guard = guards.list.find((each) => each.data === data);
      const box = guard?.box;
      const at = box ? { x: (box.left + box.right) / 2, y: box.top + (box.bottom - box.top) * 0.4 } : this.tori.position;
      this.releaseSoul(at, isBigGuard(data) ? 'bigGuard' : 'smallGuard');
    }
    for (const duel of duels) {
      const hits = duel.takeHits();
      if (hits.length === 0) continue;
      const { x, y } = duel.opponent.body.translation();
      for (const share of hits) this.releaseSoul({ x, y }, duel.data.finale ? 'boss' : 'firstFight', share * this.config.tailGauge.byDamage);
    }
    for (const at of breakables.takeBroken()) this.releaseSoul(at, 'crate');
    this.absorb(this.soulMotes.step(this.tori.position, FIXED_DT, this.config.soul));
  }

  /**
   * at에서 source 갈래만큼(config의 tailGauge)의 영혼 빛을 낸다. 꼬리 게이지에 자리가 남았으면(날아가는 빛까지 세어) 토리에게
   * 날아가고, 가득 찼거나 켜진 불빛이 없으면 그 자리에서 떠올라 사라진다. #1의 허수아비처럼 Simulation 밖에서 맞는 것도 이것을 부른다.
   * 세게 친 타는 갈래의 값 대신 atLeast만큼 낸다.
   */
  releaseSoul(at: Point, source: SoulSource, atLeast = 0): void {
    const amount = Math.max(this.config.tailGauge[source], atLeast);
    const room = gaugeOpen(this.state) && this.state.gauge + this.soulMotes.pending < 1 - 1e-6;
    const side = this.tori.position.x >= at.x ? 1 : -1;
    this.soulMotes.release(at, amount, room, side, this.config.soul);
  }

  /** 흡수한 빛만큼 게이지를 채운다. 이번에 가득 찼으면 알린다. */
  private absorb(gained: number): void {
    if (fillGauge(this.state, gained)) this.events.push('tail-full');
  }

  /** 떠 있거나 날아가는 영혼 빛(PLAN 6.2). 그리기 쪽이 읽는다. */
  get souls(): readonly SoulMote[] {
    return this.soulMotes.motes;
  }

  /** 디버그 키 Q를 cut.holdSeconds만큼 누르고 있으면 자른다. 한 번 자르면 키를 뗄 때까지 다시 자르지 않는다. */
  private holdCutKey(input: InputState): void {
    if (!input.held.cutTail) {
      this.cutHold = 0;
      this.cutLatched = false;
      return;
    }
    if (this.cutLatched || this.sequence.active || this.waking) return;
    this.cutHold += FIXED_DT;
    if (this.cutHold + 1e-9 < this.config.cut.holdSeconds) return;
    this.cutHold = 0;
    this.cutLatched = true;
    // 싸우는 중이면 위기를 바로 연다. 쓰러질 때까지 맞지 않고도 해 볼 수 있다
    if (!this.openRecall()) this.cutTail();
  }

  /** 꿈틀거림이 끝나면 meta를 고치고 timeline을 되돌린 뒤 방을 다시 만들어 마지막 저장 지점에 선다(PLAN 7.4) */
  private finishRewind(): void {
    this.sequence.stop();
    const back = this.bridgeBack;
    this.bridgeBack = null;
    rewindState(this.state, this.checkpoint);
    this.roadHealth = this.config.road.health;
    if (back) this.backToBridge(back);
    else this.backToCheckpoint();
  }

  /**
   * 끊긴 다리의 무너지는 장면이 끝났다(새 계획 6.1). 꼬리 게이지가 차 있고 켜진 불빛이 있으면 꼬리를 잘라 회귀하고, 회귀가 끝나면
   * 저장 지점이 아니라 다리 앞에 선다(backToBridge). 덜 찼으면 탈락해 빠른 엔딩으로 간다. 다리 앞에는 게이지를 채울 것이 없어서,
   * 불빛만 쓰고 게이지는 그대로 둔다(bridge.keepGauge, 2026-12-15 개발 담당). 비웠을 때는 두 번 이어 빠지면 바로 탈락했다.
   */
  private afterBridgeScene(): void {
    const collapse = this.bridgeFall.pit?.collapse ?? null;
    this.bridgeFall.stop();
    if (collapse && canCut(this.state)) {
      this.bridgeBack = collapse;
      if (this.cutTail(this.config.bridge.keepGauge)) return;
      this.bridgeBack = null;
    }
    this.fellOff = true;
  }

  /** 끊긴 다리에서 회귀한 뒤 다리 앞에 서서 눈을 뜬다. 세상은 저장한 때로 돌아갔다(rewindState). */
  private backToBridge({ back, facing }: NonNullable<PitData['collapse']>): void {
    // 스텝 안이므로 stepper는 비우지 않는다(known-issues 17번)
    this.rebuildWorld({ x: back.x, y: back.y - standDistance(this.config.torso) }, facing);
    if (wakeTotal(this.config.cut) > 1e-9) this.wakeElapsed = 0;
    this.events.push('rewind');
  }

  /**
   * 회귀한 뒤 또 깔렸는데 자르지 않기로 했을 때(scripted.repinCuts). 꼬리를 자르지 않고 마지막 저장 지점으로 돌아가 다시 한다.
   * timeline만 체크포인트로 되돌리고 meta(남은 구간, 회귀 횟수)는 그대로 둔다.
   */
  private retry(): void {
    restoreCheckpoint(this.state, this.checkpoint);
    this.roadHealth = this.config.road.health;
    this.backToCheckpoint();
  }

  /**
   * 체크포인트의 방을 다시 만들어, 마지막으로 저장한 장면의 들어서는 자리에 그 장면이 정한 쪽을 보고 선다.
   * 저장 지점을 지나기 전이면(장면 목록이 없는 방도) 그 방의 처음 자리다.
   */
  private backToCheckpoint(): void {
    const roomData = this.knownRooms.get(this.state.room) ?? roomByNumber(this.state.room);
    this.roomData = roomData;
    this.state.room = roomData.number;
    const saved = this.state.checkpoints.at(-1);
    const scene = saved === undefined ? undefined : findScene(roomData, saved);
    // 스텝 안이므로 stepper는 비우지 않는다(known-issues 17번)
    if (scene) this.rebuildWorld(this.entryOf(scene), scene.entry.facing);
    else this.rebuildWorld(roomData.spawn);
    // 깜깜한 채 눈을 뜨기 시작한다. 눈을 뜨는 시간이 0이면 바로 조작을 돌려준다.
    if (wakeTotal(this.config.cut) > 1e-9) this.wakeElapsed = 0;
    this.events.push('rewind');
  }

  /** 오프닝이 끝나고 게임이 열릴 때 깜깜한 데서 눈을 뜨며 시작한다(scenes/RoomScene.ts). 회귀가 아니므로 'rewind' 이벤트는 내지 않는다 */
  wakeUp(): void {
    if (wakeTotal(this.config.cut) > 1e-9) this.wakeElapsed = 0;
  }

  /**
   * 바위나 밀치기에 맞은 뒤 다시 선다(PLAN 6.1). 바위에 안전한 자리(BoulderData.safe)가 있으면 거기에, 떨어지는 바위 조각에 맞았으면
   * 구덩이처럼 마지막으로 디딘 안전한 자리(footing)에, 둘 다 없으면 그 장면의 입구에 선다.
   * 회귀가 아니라 상태는 그대로 두고 방만 다시 만들어, 덫과 바위가 처음 자리로 돌아간다. 화면은 어둡게 하지 않고 토리가 하얗게 번쩍인다.
   */
  private goBack(): void {
    const { returnTo, returnScene, returnToFooting } = this.room.hazards;
    const footing = returnToFooting ? this.footing : null;
    const spot = footing ?? (returnTo && { at: { x: returnTo.at.x, y: returnTo.at.y - standDistance(this.config.torso) }, facing: returnTo.facing });
    if (!spot) {
      this.backToEntry(returnScene);
      return;
    }
    const healths = this.config.guard.healOnReturn ? null : this.room.guards.healths();
    // 스텝 안이므로 stepper는 비우지 않는다(known-issues 17번)
    this.rebuildWorld(spot.at, spot.facing);
    if (healths) this.room.guards.restore(healths);
    if (footing) this.footing = footing;
    this.flashing = 0;
    this.events.push('respawn');
  }

  /**
   * 경비 몬스터의 밀치기에 맞아 장면 입구로 돌려보낸다(config의 guard.sendBack). 회귀가 아니라 상태는 그대로 두고
   * 방만 다시 만들어, 덫이 처음 상태로 돌아간다. 화면은 어둡게 하지 않고 토리가 하얗게 번쩍인다(새 계획 6.1).
   * 그 장면이 없으면 방의 처음 자리다.
   */
  private backToEntry(sceneNumber: number | null): void {
    const scene = sceneNumber === null ? undefined : findScene(this.roomData, sceneNumber);
    // 경비 몬스터가 입은 피해는 입구로 돌아가도 남는다(config의 guard.healOnReturn을 켜면 다시 꽉 찬다)
    const healths = this.config.guard.healOnReturn ? null : this.room.guards.healths();
    // 스텝 안이므로 stepper는 비우지 않는다(known-issues 17번)
    if (scene) this.rebuildWorld(this.entryOf(scene), scene.entry.facing);
    else this.rebuildWorld(this.roomData.spawn);
    if (healths) this.room.guards.restore(healths);
    this.flashing = 0;
    this.events.push('back-to-entry');
  }

  /** 다시 선 뒤 번쩍이는 시간을 센다 */
  private advanceFlash(): void {
    if (this.flashing === null) return;
    this.flashing += FIXED_DT;
    if (this.flashing + 1e-9 < Math.max(this.flashFor, this.config.hazard.flashSeconds)) return;
    this.flashing = null;
    this.flashFor = 0;
  }

  /** 눈을 다 뜨면 조작을 돌려준다 */
  private advanceWake(): void {
    if (this.wakeElapsed === null) return;
    this.wakeElapsed += FIXED_DT;
    if (this.wakeElapsed + 1e-9 < wakeTotal(this.config.cut)) return;
    this.wakeElapsed = null;
  }

  // ---- 출구 ----

  /**
   * 토리의 몸통 중심이 출구에 들어서면 다음 방의 도착 자리로 옮긴다(PLAN 9절). 상태는 그대로 두고 방 번호만 바꾼다.
   * 아직 없는 방이면 옮기지 않고 'no-room'을 한 번 알린다. 출구에 서 있는 동안에는 다시 알리지 않는다.
   */
  private passExit(): void {
    const { x, y } = this.tori.position;
    const inside = ({ x: ex, y: ey, width, height }: ExitData): boolean =>
      Math.abs(x - ex) <= width / 2 && y <= ey && y >= ey - height;
    const exit = (this.roomData.exits ?? []).find(inside) ?? null;
    if (exit === this.atExit) return;
    this.atExit = exit;
    if (!exit) return;
    const next = this.lookup(exit.to);
    if (!next) {
      this.missingRoom = exit.to;
      this.events.push('no-room');
      return;
    }
    this.knownRooms.set(next.number, next);
    this.roomData = next;
    this.state.room = next.number;
    // 스텝 안이므로 stepper는 비우지 않는다(known-issues 17번)
    this.rebuildWorld(exit.arrive ?? next.spawn);
  }

  /** 연출 중에 방을 옮기면, 남은 연출을 건너뛰고 회귀의 상태 부분만 마친다 */
  private settleRewind(): void {
    if (!this.sequence.active) return;
    this.sequence.stop();
    rewindState(this.state, this.checkpoint);
  }

  /** 설정의 구간 수가 바뀌었으면 자른 횟수를 그대로 두고 남은 구간을 맞춘다 */
  private fitSections(): void {
    const { sections } = this.config.tail;
    if (sections === this.fullSections) return;
    const cuts = this.fullSections - this.state.lights;
    this.fullSections = sections;
    this.state.lights = Math.max(0, sections - cuts);
  }

  // ---- 만들기 ----

  private rebuildWorld(spawn: Point, facing: 1 | -1 = 1): void {
    this.tori.free();
    this.physics.free();
    this.stepCount = 0;
    this.generation += 1;
    this.moveCues.reset();
    this.build(spawn, facing);
  }

  private build(spawn: Point, facing: 1 | -1 = 1): void {
    const { config, state } = this;
    this.physics = new PhysicsWorld(config);
    // 남은 구간이 바뀌면 방을 다시 만들므로, 능력표도 여기서 다시 읽는다
    this.abilities = abilitiesFor(state.lights);
    this.room = new Room(this.physics, this.roomData, config, state, this.abilities, (event) => this.events.push(event));
    this.hints = new Hints(this.roomData, config);
    for (const duel of this.room.duels) duel.holdBlow = (fatal) => this.holdBlow(fatal);
    this.recall.forget();
    this.arrivedFor = null;
    const surroundings = { surfaceOf: (c: RAPIER.Collider) => this.room.surfaceOf(c), grabbables: this.room.grabbables };
    // 꼬리는 잘려 짧아지지 않는다(PLAN 6.2). 켜진 불빛 수와 상관없이 늘 가시 셋이 다 붙은 꼬리다
    this.tori = new Tori(this.physics, config, spawn, surroundings, config.tail.sections, facing);
    this.tori.applyAbilities(this.abilities);
    this.tori.weapon = weaponStats(config, state.weapon);
    this.strikes = new Strikes();
    this.shurikens.clear();
    this.flames = new Flames();
    this.spray = null;
    this.bossDrop = null;
    this.bossCollected = [];
    this.bossDropped = false;
    this.stow = null;
    this.opening = null;
    if (!this.arriving) this.entrance.stop();
    this.controller = createController(this.scheme);
    this.dialogue = null;
    this.dialogueRest = [];
    // 다시 만들면 눈을 뜨던 것도 그친다. 회귀는 다시 만든 뒤에 눈을 뜨기 시작한다.
    this.wakeElapsed = null;
    this.flashing = null;
    this.hurting = null;
    this.roadBlow = 0;
    this.keptGrab = { grab: false, pointerGrab: false };
    this.cutHold = 0;
    this.atExit = null;
    this.footing = null;
    this.fellInPit = false;
    this.bridgeFall.stop();
    this.fellOff = false;
  }
}

function createController(scheme: Scheme): TailController {
  return scheme === 'A' ? new MouseTail() : new AutoTail();
}
