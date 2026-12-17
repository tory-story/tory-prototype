import Phaser from 'phaser';
import { heldLevels, soundsFor } from '../audio/cues';
import { musicLevels } from '../audio/music';
import { isMuted } from '../audio/mute';
import type { SoundName } from '../audio/sounds';
import { PPM } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { MAP_VIEW } from '../config/mapView';
import { DEFAULT_ROOM, withAt, withoutAt, withScene } from '../config/share';
import type { Session } from '../config/share';
import { spotOf, standBody, standDistance, standSpot } from '../rooms/mapSheet';
import type { StandBody } from '../rooms/mapSheet';
import { findRoom, hasRoom, ROOMS, roomByNumber } from '../rooms/rooms';
import { PlayLog, taintOf } from '../records/playLog';
import { snapshotOf } from '../records/snapshot';
import type { AreaData, BackdropData, LidLightData, Point } from '../rooms/rooms';
import { toPx } from '../physics/world';
import { clampViewX, SceneChange } from '../rooms/sceneCuts';
import { FACTORY_GATE } from '../config/factoryGateLook';
import { confineView, viewAreas, viewFloorAt } from '../rooms/viewAreas';
import { WALL_WIDTH } from '../sim/duel';
import { byStrength } from '../sim/hurt';
import { groundRumble } from '../sim/rumble';
import { Simulation } from '../sim/simulation';
import type { SimEvent } from '../sim/simulation';
import { groundWeapons, ownsBite } from '../sim/weapons';
import { Hud, scoreboardFor } from '../ui/hud';
import { TuningPanel } from '../ui/tuningPanel';
import { queueBackdrops, releaseBackdrops } from '../view/backdrops';
import { arenaShot } from '../view/arenaCamera';
import type { Shot } from '../view/arenaCamera';
import { ArenaFrame } from '../view/arenaFrame';
import { duelHold, FollowCamera } from '../view/camera';
import { DebugDraw } from '../view/debugDraw';
import { ArenaView } from '../view/arenaView';
import { CaterpillarView } from '../view/caterpillarView';
import { DuelView } from '../view/duelView';
import { EventView } from '../view/eventView';
import { HazardView } from '../view/hazardView';
import { HintView } from '../view/hintView';
import { SoulView } from '../view/soulView';
import { BridgeView } from '../view/bridgeView';
import { CUTSCENES } from '../config/cutscenes';
import { isAway, onAwayChange } from '../ui/away';
import { hasCutscene, playCutscene } from '../ui/cutscene';
import type { Cutscene } from '../ui/cutscene';
import { freeze, thaw } from '../ui/freeze';
import { GuardView } from '../view/guardView';
import { LidLightView } from '../view/lidLightView';
import { ScarecrowView } from '../view/scarecrowView';
import { BreakableView } from '../view/breakableView';
import { InputReader } from '../view/inputReader';
import { PixelFilter } from '../view/pixelFilter';
import type { SystemCommands } from '../view/inputReader';
import { RoomView } from '../view/roomView';
import { IDLE_EVENT } from '../ui/idleReset';
import { MusicPlayer } from '../view/musicPlayer';
import { onSettingsChange, withUserVolume } from '../config/userSettings';
import { SoundPlayer } from '../view/soundPlayer';
import { TailOverlay } from '../view/tailOverlay';
import { RecallView } from '../view/recallView';
import { ToriView } from '../view/toriView';
import { TapeOverlay } from '../ui/tapeOverlay';
import { WakeView } from '../view/wakeView';
import { IntroWake, IntroZoom, introBounds } from '../view/introView';
import { resetNaruActs } from '../view/naruTalk';
import { IntroCaption, LineCaption } from '../ui/introCaption';
import { sceneAt } from '../rooms/scenes';
import { AREA_TITLES, BRIDGE_MONOLOGUE, CHANCE_LINES, FACTORY_MONOLOGUE, FANG_GATE_LINES, FANG_LOOK_LINE, LAST_CHANCE_LINES, LID_LINES, LOCKED_DOOR_LINES, REWIND_LINES, TRAP_LINES } from '../config/dialogue';
import type { AreaId } from '../config/dialogue';
import { OPENING } from '../config/opening';
import { TrapScene } from '../ui/trapScene';
import { FactoryFog } from '../view/factoryFog';
import { NaruTalkView } from '../view/naruTalk';
import type { FogTile } from '../view/factoryFog';
import { AreaTitle } from '../ui/areaTitle';
import { SelfTalk } from '../ui/selfTalk';
import type { Done } from '../ui/selfTalk';
import { CrisisCaption, RewindCaption } from '../ui/rewindCaption';
import { RecallSound } from '../ui/recallSound';
import { RewindScene } from '../ui/rewindScene';
import { TAIL_TIP_KEY, TAIL_TIP_WIDTH } from '../view/tailTip';
import { ArenaRevealView } from '../view/arenaRevealView';
import { EntranceView } from '../view/entranceView';
import { VillageLeaves } from '../view/villageLeaves';
import { ReceptionView } from '../view/receptionView';
import { RECEPTION } from '../config/receptionLook';
import { cutLine } from '../view/toriFrames';
import type { MapSceneData } from './MapScene';

/** 탭을 떠났다 돌아왔을 때 다리 그림과 카메라가 한 번에 움직일 시간의 상한(초) */
const MAX_VIEW_SECONDS = 0.1;
/** 꼬리가 끊길 때 화면이 흔들린다(ms, 세기). 그 뒤 어두워졌다가 눈을 뜨는 회귀 연출은 WakeView가 그린다(PLAN 7.4). */
const CUT_SHAKE = { ms: 150, intensity: 0.004 };
/** #3의 부서진 다리를 이번 판에 비췄는지. 오프닝에서 새로 시작하면 지운다 */
let bridgeLooked = false;
/** 이름을 이번 판에 띄운 구역 */
const areasShown = new Set<AreaId>();
/** 다리를 비춘 뒤 끊긴 자리의 오른쪽 끝에서 이만큼(m) 너머에 세운다 */
const BRIDGE_LANDING = 1.5;
/** 중간보스(첫 전투)가 있는 장면. 여기서는 맨 앞 장식을 띄우지 않는다 */
const MIDBOSS_SCENE = 8;
/** 보스전 결투장은 옆문(들어서는 자리)에서 이만큼(m) 왼쪽, 윗단의 벽에서 시작한다 */
const ARENA_DOOR_BACK = 0.5;
/** #4에서 기폭 장치로 문을 부수는 나루 */
const BOMB_TALKER = 'scene-4-boss';
/** 부서진 문 조각과 연기. 조각 수, 조각 크기(m), 튀는 빠르기(m/s), 떨어지는 가속(m/s²), 연기 덩이 수 */
const BLAST = { pieces: 40, size: [0.12, 0.38], speed: [3, 9], gravity: 16, puffs: 16, color: 0x1b1f1d, smoke: 0x9a9890 };
/** 안개를 깔 땅을 맵 그림의 아래 끝에서 이만큼(m) 위부터 찾는다 */
const FOG_FLOOR_PROBE = 4;
/** 안개 반쪽을 깔 간격(반쪽 폭에 대한 비율). 1보다 작아 이웃끼리 겹친다 */
const FOG_OVERLAP = 0.75;
/** 독니로 여는 문 앞의 속말을 이번 판에 띄웠는지 */
let fangGateShown = false;
/** 잠긴 문 앞의 속말을 이번 판에 띄웠는지 */
let lockedDoorShown = false;
/** 밑에 독니가 놓인 뚜껑 위의 속말을 이번 판에 띄웠는지, 덤불 앞에서 그 독니를 비췄는지 */
let lidShown = false;
let fangLooked = false;
/** 덤불에 가장 가까이 간 자리에서 이만큼(m) 물러나면 돌아서서 떠나는 것으로 본다 */
const FANG_GATE_LEAVE = 1;
/** 뚜껑 위에 멈춰 서서 화면이 내려간 뒤 속말이 뜰 때까지(초). 속말의 검은 띠가 내려가기 전의 독니를 덮지 않게 한다 */
const LID_LINE_DELAY = 0.5;
/** 그 문 앞에 왔다고 보는 거리(m, 가로와 세로) */
const FANG_GATE_NEAR = { x: 3, y: 2 };
/** #2의 첫 덩굴 연출을 이번 판에 보였는지 */
let trapShown = false;
/**
 * 시간을 돌리는 힘을 받는 장면(가위 영상과 글)을 이 판에 틀었는지. 판마다 한 번, 첫 회귀에 튼다. 끊긴 다리에서 먼저 회귀했으면 거기서 틀고,
 * 그 뒤 싸움의 첫 위기에서는 장면 없이 잔상이 켜진다
 */
let giftShown = false;
/** 첫 덩굴 연출이 비추는 덫과 바위 */
const TRAP_SCENE = { trap: 'scene-2-trap', boulder: 'scene-2-boulder' };
/** 마을의 마지막 장면 번호(#1, #2) */
const VILLAGE_LAST_SCENE = 2;
/** 폐품공장의 장면 번호(#4~#9). 결투장(#10)은 들지 않는다 */
const FACTORY_SCENES = { from: 4, to: 9 };
/** 잘린 꼬리 끝 그림의 깊이. 상자와 토리보다 앞에 그려 가려지지 않게 한다 */
const TAIL_TIP_DEPTH = 40;
/** 센 타(세기가 config의 auto.heavyHitFrom 이상: 굳은 상대를 친 타, 센 무기)를 맞혔을 때. 맞는 쪽(config의 hurt)보다 약하게 흔든다. */
const HEAVY_HIT_SHAKE = { ms: 100, intensity: 0.004 };
/** 토리가 쓰러질 때. 가장 세게 맞았을 때(hurt.shakeBig)와 같은 세기로 더 길게 흔들린다 */
const DOWN_SHAKE = { ms: 300, intensity: 0.012 };
/** 보스를 쓰러뜨린 마지막 타. 세상이 멈춰 있는 동안 흔들린다(duel.finishFreezeSeconds) */
const FINISH_SHAKE = { ms: 360, intensity: 0.012 };
/**
 * 왼쪽 아래의 무기 칸과 겹치는지 볼 때 토리로 치는 자리(m). 발은 몸통 가운데에서 양옆과 아래고(서 있는 높이 0.255m보다 조금 위), 꼬리는 뒤쪽이다.
 * 그림의 꼬리는 몸통 높이에서 위로 들려 있어서 시뮬레이션의 꼬리 점(바닥 쪽으로 처진다)을 쓰지 않는다
 */
const TORI_FEET = { across: 0.3, below: 0.2 };
const TORI_TAIL = 0.6;
/** 엔딩이 정해진 뒤(이긴 뒤 대사를 닫거나, 쓰러진 채 시간이 다 된 뒤) 엔딩의 선택지를 띄울 때까지(ms) */
const FINALE_DELAY_MS = 1200;
/** 대본 사건의 구조물이 바닥이나 토리에 떨어질 때 흔들린다(ms, 세기) */
const DROP_SHAKE = { ms: 250, intensity: 0.012 };
/** 땅이 울리는 동안 이어 붙이는 화면 흔들림 한 번의 길이(ms). 세기는 설정의 hazard 값이다(groundRumble). */
const RUMBLE_SHAKE_MS = 120;
/** 결투장의 등이 하나씩 켜질 때(view/arenaRevealView.ts) */
const LAMP_SHAKE = { ms: 110, intensity: 0.0025 };
/** 승강기가 바닥의 뚜껑을 밀어 열거나 뚜껑이 닫힐 때의 흔들림 */
const HATCH_SHAKE = { ms: 120, intensity: 0.0025 };
/** 보스전에서 결투장의 기계가 깨어나기 시작할 때 */
const WAKE_SHAKE = { ms: 520, intensity: 0.0035 };
/** 장면 전환에서 화면을 덮는 검은 판. 디버그 그림(1000)보다도 앞이다. */
const DARKNESS_DEPTH = 2000;
/** 잔상을 골라 불빛을 쓴 뒤 왼쪽 위 꼬리 그림에서 불빛이 꺼지는 것을 보이는 시간(초, ui/tailHud.ts의 BREAK) */
const LIGHT_OUT_SECONDS = 1.25;
/** 세상이 멈춘 동안 남기는 관중 소리의 크기 */
const RECALL_CROWD = 0.2;

/** 시뮬레이션을 프레임마다 진행하고 그린다. 게임 규칙은 sim/에 두고 여기에는 넣지 않는다. */
export class RoomScene extends Phaser.Scene {
  private readonly session: Session;
  private sim!: Simulation;
  private reader!: InputReader;
  private panel!: TuningPanel;
  private hud!: Hud;
  private debugDraw!: DebugDraw;
  private follow!: FollowCamera;
  /** 오프닝 뒤 첫 판의 줌과 아래 검은 띠의 속말(2026-12-15 연출 담당). 오프닝을 거치지 않고 열린 판에는 없다 */
  private introZoom: IntroZoom | null = null;
  private introCaption: IntroCaption | null = null;
  private introWake: IntroWake | null = null;
  /** 꼬리를 자른 뒤의 회귀 연출(ui/rewindScene.ts)과 바닥에 남은 꼬리 끝 그림. 연출이 끝나도 꼬리 끝은 회귀할 때까지 남는다 */
  private rewindScene: RewindScene | null = null;
  /** 회귀한 뒤 눈을 뜨기 전 검은 화면의 글(ui/rewindCaption.ts)과, 지난 프레임에 회귀 연출 중이었는지 */
  private rewindCaption: RewindCaption | null = null;
  /** 잔상을 고르는 회귀의 맨 처음 위기에 끼어드는 장면(updateGift). 멈춘 화면, 가위 영상, 글의 차례다 */
  private gift: { stage: 'stop' | 'scene' | 'words'; time: number } | null = null;
  /** #3에 처음 들어설 때 부서진 다리를 비추는 카메라(지난 시간, 초)와 그동안의 속말. 끝나면 null이다 */
  private bridgeLook: { time: number; caption: LineCaption } | null = null;
  /** 보라 덤불에 막혔을 때 뚜껑 밑의 독니를 비추는 카메라. 덤불 앞에서 때를 기다리는 동안 time은 null이고 closest(m)는 덤불에 가장 가까이 간 거리다 */
  private fangLook: { closest: number; time: number | null } | null = null;
  /** 밑에 독니가 놓인 뚜껑 위에 멈춰 선 시간(초) */
  private lidStill = 0;
  /** 구역에 들어설 때 화면 위쪽에 뜨는 이름. then은 이름이 사라진 뒤 이어질 속말이다 */
  private areaTitle: { view: AreaTitle; then: { text: string; done: Done } | null } | null = null;
  /** #4 나루의 폭탄 연출(2026-12-16 연출 담당). press는 기폭 장치를 누르는 때, pan은 문으로 옮겨 가는 때, hold는 터진 뒤 비추는 때, back은 돌아오는 때다 */
  private naruBomb: {
    stage: 'talk' | 'press' | 'pan' | 'hold' | 'back';
    time: number;
    door: { x: number; y: number; width: number; height: number };
    pieces: { x: number; y: number; vx: number; vy: number; size: number; spin: number; angle: number }[];
    puffs: { x: number; y: number; r: number; grow: number; rise: number }[];
    graphics: Phaser.GameObjects.Graphics | null;
  } | null = null;
  /** 지난 프레임에 그 나루의 문이 닫혀 있었는지 */
  private bombDoorWasClosed: boolean | null = null;
  /** 세 번째 회귀에 거꾸로 감을, 지나온 게임 화면을 작게 찍어 둔 것(오래된 것부터). 오프닝의 되감기와 같은 간격과 크기다 */
  private pastFrames: HTMLCanvasElement[] = [];
  private frameClock = 0;
  private readonly recordFrame = (): void => {
    const now = performance.now();
    const r = OPENING.rewind;
    if (now - this.frameClock < r.snapshotEvery * 1000 || this.rewindScene || this.rewindCaption || this.sim?.rewinding) return;
    this.frameClock = now;
    const source = this.game.canvas;
    const canvas = document.createElement('canvas');
    canvas.width = r.snapshotWidth;
    canvas.height = Math.round((r.snapshotWidth * source.height) / Math.max(source.width, 1));
    try {
      canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height);
    } catch {
      return;
    }
    this.pastFrames.push(canvas);
    // 오프닝의 되감기 길이(seconds)에 맞춰 최근 8초쯤만 둔다
    if (this.pastFrames.length > 16) this.pastFrames.shift();
  };
  /** #2의 첫 덩굴 연출(ui/trapScene.ts)과, 그 동안 바위에 맞은 뒤 지난 시간(초) */
  private trapScene: TrapScene | null = null;
  private trapHitSeconds: number | null = null;
  /** 토리가 폐품공장(#4~#9) 안에 있는지. 장면 그림 밖(길목)에서는 마지막 값을 둔다 */
  private inFactory = false;
  /** 다음 연기 소리까지 남은 시간(초) */
  private steamIn = 5;
  private factoryFog: FactoryFog | null = null;
  /** 마을 바깥길에 날리는 나뭇잎(view/villageLeaves.ts) */
  private villageLeaves: VillageLeaves | null = null;
  private readonly selfTalk = new SelfTalk();
  private wasRewinding = false;
  private tailTip: Phaser.GameObjects.Image | null = null;
  /** 잘린 꼬리 끝이 토리의 꼬리 끝(from, px)에서 떨어져 바닥(to, px)에 눕는 길. spin은 떨어지며 도는 각(라디안)이다 */
  private tailTipFall: { from: { x: number; y: number }; to: { x: number; y: number }; spin: number } | null = null;
  private pixels!: PixelFilter;
  /** 맵 사이의 장면 전환(PLAN 10절 묶음 차) */
  private sceneChange!: SceneChange;
  /** 카메라가 보여 줄 수 있는 곳. 방에 들어올 때 정한다(rooms/viewAreas.ts) */
  private viewAreas: AreaData[] = [];
  /** 토리가 마지막으로 땅에 섰던 몸통 높이. 카메라를 가로로 가둘 범위를 이 높이에서 잰다(rooms/viewAreas.ts의 confineView) */
  private standY = 0;
  /** 앞 프레임에 보스전의 고정 시야(view/arenaCamera.ts)로 보았는지 */
  private arenaHeld = false;
  /** 끊긴 다리에 빠진 자리. 카메라가 여기에 멈춘다. 빠지지 않았으면 null이다 */
  private fallView: { x: number; y: number } | null = null;
  private darkness!: Phaser.GameObjects.Rectangle;
  /** 회귀 연출의 검은 화면과 눈꺼풀 */
  private wake!: WakeView;
  /** 보스전 결투장에 들어서는 통로(view/entranceView.ts) */
  private entranceView!: EntranceView;
  /** 통로가 끝나고 결투장이 드러나는 순간(view/arenaRevealView.ts) */
  private revealView!: ArenaRevealView;
  private roomView?: RoomView;
  private toriView?: ToriView;
  /** 잔상을 골라 돌아가는 회귀의 화면과, 되감는 동안 입히는 테이프 화면, 고르는 동안의 째깍 소리(sim/recall.ts) */
  private recallView?: RecallView;
  private tape: TapeOverlay | null = null;
  private recallSound: RecallSound | null = null;
  /** 꼬리 불빛이 하나 남은 위기에 뜨는 글 */
  private crisisCaption: CrisisCaption | null = null;
  private duelView?: DuelView;
  private caterpillarView?: CaterpillarView;
  /** 보스전 결투장의 장치와 분위기(2026-12-16) */
  private arenaView?: ArenaView;
  private arenaFrame?: ArenaFrame;
  private eventView?: EventView;
  private hazardView?: HazardView;
  private guardView?: GuardView;
  private lidLightView?: LidLightView;
  /** 보스전 접수의 거치대와 결투장 문(view/receptionView.ts) */
  private receptionView?: ReceptionView;
  private scarecrowView?: ScarecrowView;
  private breakableView?: BreakableView;
  private hintView?: HintView;
  private soulView?: SoulView;
  private bridgeView?: BridgeView;
  /** 도움말에 대시 키를 넣었는지 */
  private shownDash = false;
  private shownBite = false;
  private overlay?: TailOverlay;
  private drawnGeneration = -1;
  /** 그린 때의 배경 그림 설정. 튜닝 패널에서 바꾸면 그림을 다시 그린다. */
  private drawnBackdrop = false;
  private paused = false;
  /** 지금 화면을 덮고 도는 영상(ui/cutscene.ts) */
  private cutscene: Cutscene | null = null;
  /** 플레이테스트 기록(src/records/). 화면에는 아무것도 띄우지 않는다 */
  private log!: PlayLog;
  private readonly onPageHide = (): void => this.log?.leave({ kind: 'closed' });
  private readonly onVisibility = (): void => {
    if (document.visibilityState === 'hidden') this.log?.flush();
  };
  /** 개발자용 전체 맵 보기(MapScene)가 열려 있는지. 열려 있는 동안 이 장면은 멈춘다. */
  private mapOpen = false;
  /** 엔딩이 정해진 뒤 지난 시간(ms). 정해지기 전에는 null이다. */
  private finaleFor: number | null = null;
  /** 효과음(PLAN 3.1). Phaser 장면의 sound와 헷갈리지 않게 이름을 달리 붙였다 */
  private soundPlayer!: SoundPlayer;
  private musicPlayer!: MusicPlayer;
  /** 소리를 껐는지(audio/mute.ts). 첫 입력 전에는 소리 장치가 멎어 있어 Phaser의 sound.mute를 읽어서는 껐는지 알 수 없다 */
  private silenced = false;

  constructor(session: Session) {
    super('Room');
    this.session = session;
  }

  create(data?: { fromOpening?: boolean }): void {
    const { session } = this;
    // 주소로 연 판은 합친 표에서 뺀다. at과 scene은 아래 startAtAddress가 지우므로 그 전에 읽는다
    this.log = new PlayLog(taintOf(new URLSearchParams(location.search), session));
    window.addEventListener('pagehide', this.onPageHide);
    document.addEventListener('visibilitychange', this.onVisibility);
    const missing = hasRoom(session.room) ? null : session.room;
    if (missing !== null) session.room = DEFAULT_ROOM;
    this.paused = false;
    this.mapOpen = false;
    this.drawnGeneration = -1;
    this.finaleFor = null;
    this.sim = new Simulation(session.config, roomByNumber(session.room), session.scheme);
    // 오프닝의 되감기 뒤에는 회귀한 뒤처럼 깜깜한 데서 눈을 뜨며 첫 장면이 열린다(config cut.wakeAfterOpening)
    if (data?.fromOpening && session.config.cut.wakeAfterOpening) this.sim.wakeUp();
    this.soundPlayer = new SoundPlayer(this, () => withUserVolume(session.config.sound));
    this.musicPlayer = new MusicPlayer(this);
    this.silenced = false;
    if (isMuted()) this.silence();
    this.follow = new FollowCamera(this.cameras.main);
    this.cameras.main.setZoom(1);
    // 오프닝을 거쳐 새 판이 열리면 #2의 나루가 다시 걸어 들어온다(view/naruTalk.ts)
    if (data?.fromOpening) {
      resetNaruActs();
      bridgeLooked = false;
      areasShown.clear();
      trapShown = false;
      giftShown = false;
      fangGateShown = false;
      lockedDoorShown = false;
      lidShown = false;
      fangLooked = false;
    }
    this.lidStill = 0;
    // 안개 자리는 땅을 찾아야 해서 물리 세계가 한 번 돈 뒤 첫 그리기에서 만든다
    this.factoryFog = null;
    // 그린 직후의 화면을 찍어 둔다. WebGL 화면은 그린 프레임 안에서만 읽힌다
    this.game.events.off('postrender', this.recordFrame);
    this.game.events.on('postrender', this.recordFrame);
    this.inFactory = false;
    this.introZoom = data?.fromOpening ? new IntroZoom(this.cameras.main, introBounds(this.sim.roomData, this.sim.tori.position)) : null;
    this.introCaption = data?.fromOpening ? new IntroCaption(document.body) : null;
    this.introWake = data?.fromOpening ? new IntroWake(this.game.canvas) : null;
    this.pixels = new PixelFilter(this.cameras.main);
    this.sceneChange = new SceneChange();
    // 화면 좌표에 고정한 검은 판. 창 크기가 바뀌어도 덮이도록 화면의 세 배로 둔다.
    const { width, height } = this.scale;
    this.darkness = this.add
      .rectangle(-width, -height, width * 3, height * 3, 0x000000)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(DARKNESS_DEPTH)
      .setAlpha(0);
    this.wake = new WakeView(this);
    this.entranceView = new EntranceView(this);
    this.revealView = new ArenaRevealView(this);
    this.debugDraw = new DebugDraw(this);

    const commands: SystemCommands = {
      toggleDebug: () => {
        this.debugDraw.toggle();
        this.hud.setToggle('debug', this.debugDraw.visible);
      },
      togglePanel: () => {
        this.panel.toggle();
        this.hud.setToggle('panel', this.panel.visible);
      },
      toggleHelp: () => this.hud.toggleHelp(),
      restartRoom: () => {
        this.cutscene?.remove();
        this.sim.reset();
        this.log.begin();
        this.setPaused(false);
        this.clearAddress();
      },
      togglePause: () => (this.mapOpen ? this.closeMap() : this.setPaused(!this.paused)),
      // Esc는 전체 맵 보기를 닫고, 멈춰 있으면 풀고, 대사가 떠 있으면 대사를 닫는다(2026-12-14 팀 회의). 닫을 것이 없으면 멈춘다.
      // 영상이 도는 동안에는 영상을 건너뛴다. 대사를 닫는 것은 끝까지 넘긴 것과 같다. 엔딩의 선택지는 대사가 아니라서 Esc로 건너뛰지 않는다
      // 엔딩 장면(ui/endingScene.ts)은 화면을 모두 덮으므로 그 뒤에 일시정지 창을 띄우지 않는다. Esc는 장면이 받아 건너뛴다
      escape: () => {
        if (this.hud.endingScenePlaying) return;
        if (this.mapOpen) this.closeMap();
        else if (this.paused) this.setPaused(false);
        else if (this.cutscene) this.cutscene.skip();
        else if (!this.sim.closeDialogue()) this.setPaused(true);
      },
      pause: () => this.setPaused(true),
      goToRoom: (room) => this.goToRoom(room),
      toStart: () => {
        this.clearAddress();
        this.scene.start('Start');
      },
      toggleMap: () => (this.mapOpen ? this.closeMap() : this.openMap()),
    };
    this.hud = new Hud(document.getElementById('hud') as HTMLElement, commands, session.debug);
    this.hud.onEndingChosen = (id) => this.log.chooseEnding(id);
    // 설정 화면이 열려 있는 동안에는 키를 설정 화면이 받고, 바꾼 크기를 들을 수 있게 음악만 다시 튼다
    this.hud.onSettings = (open) => {
      this.reader.suspended = open;
      this.reader.clear();
      this.musicPlayer.pause(!open && (this.paused || this.mapOpen));
    };
    this.hud.onVolume = (name) => name !== 'music' && this.soundPlayer.play('swing', true);
    this.panel = new TuningPanel(session, {
      // 몸의 치수를 바꿔도 자른 꼬리와 회귀 횟수는 그대로 둔다
      onParamChange: (meta) => (meta.rebuild ? this.sim.rebuild() : this.sim.applyConfig()),
      onSchemeChange: () => {
        this.sim.setScheme(session.scheme);
        this.sim.applyConfig();
        this.showStatus();
      },
      onRestart: commands.restartRoom,
      notify: (message) => this.hud.notify(message),
      showCopyFallback: (text) => this.hud.showCopyFallback(text),
    });
    this.reader = new InputReader(this.game.canvas, commands, () => this.wantsPointerLock(), session.debug);
    this.showStatus();
    if (missing !== null) this.notifyMissing(missing);
    this.startAtAddress();

    // 키를 바꾸면 도움말의 키도 바뀐다
    const offSettings = onSettingsChange(() => this.showStatus());
    // 전시용 주소에서 오래 입력이 없으면 첫 화면으로 돌아간다(ui/idleReset.ts)
    this.game.events.on(IDLE_EVENT, commands.toStart);
    const offAway = onAwayChange((away) => away && this.pauseAway());
    if (isAway()) this.pauseAway();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offSettings();
      offAway();
      this.game.events.off(IDLE_EVENT, commands.toStart);
      this.cleanUp();
    });
    // 브라우저 콘솔에서 상태를 들여다보는 용도. 팀용 주소의 빌드에는 디버그 키를 켤 때(주소 끝의 ?debug=1)만 넣는다.
    // 브랜치가 main 하나가 된 뒤로 배포된 주소에서 확인하려면 이것이 있어야 한다(known-issues 7번).
    if (!__BUILD_VERSION__.startsWith('main') || session.debug) {
      Object.assign(window, { tori: { sim: this.sim, input: this.reader.state, sounds: this.soundPlayer.played, music: this.musicPlayer, audio: this.sound, camera: this.cameras.main, frames: () => this.pastFrames, fog: () => this.factoryFog } });
    }
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, MAX_VIEW_SECONDS);
    if (isMuted() && !this.silenced) this.silence();
    this.reader.poll(this.cameras.main);
    // 엔딩 화면이 뜨면 게임을 멈춘다
    const ended = this.updateFinale(deltaMs);
    // 회귀 연출이 도는 동안에는 시뮬레이션이 기다린다(ui/rewindScene.ts)
    const sceneSeconds = this.paused ? 0 : deltaMs / 1000;
    if (this.rewindScene) {
      this.rewindScene.update(sceneSeconds, this.session.config);
      if (this.rewindScene.current === 'done') {
        // 연출이 끝나 꼬리 불빛이 꺼지는 것을 보여 주는 동안 째깍 소리가 잦아든다
        this.rewindScene.fadeTick(this.session.config.rewindScene.tickFadeSeconds);
        this.rewindScene = null;
      }
    }
    // 회귀를 마치고 눈을 뜨기 전, 검은 화면 가운데에 글을 띄운다(첫 회귀, 꼬리 불빛이 둘 남았을 때)
    const rewinding = this.sim.rewinding;
    // 세 번째 회귀(남은 불빛이 없을 때)에는 마지막 기회라는 글을 띄운다(2026-12-16 연출 담당)
    if (this.wasRewinding && !rewinding && this.sim.waking && this.session.config.rewindScene.captions && !this.rewindCaption) {
      const lights = this.sim.state.lights;
      // 끊긴 다리나 길에서 한 첫 회귀다. 싸움의 첫 위기가 먼저였으면 같은 글을 그때 띄웠고(updateGift) 여기로 오지 않는다
      if (lights === 2) this.rewindCaption = new RewindCaption(REWIND_LINES);
      else if (lights === 0) this.rewindCaption = new RewindCaption(LAST_CHANCE_LINES);
    }
    this.wasRewinding = rewinding;
    if (this.rewindCaption) {
      this.rewindCaption.update(sceneSeconds);
      if (this.rewindCaption.finished) this.rewindCaption = null;
    }
    this.updateGift(sceneSeconds);
    this.startBridgeLook();
    this.watchAreas();
    this.updateAreaTitle(sceneSeconds, rewinding);
    this.watchFangGate();
    this.stepFangLook(sceneSeconds);
    this.watchLid(sceneSeconds);
    this.watchLockedDoor();
    this.selfTalk.update(sceneSeconds, this.session.config, this.sim.dialogue !== null);
    if (this.bridgeLook) {
      this.bridgeLook.time += sceneSeconds;
      this.bridgeLook.caption.update(sceneSeconds, this.session.config);
      const { moveSeconds, holdSeconds } = this.session.config.bridgeLook;
      if (this.bridgeLook.time >= moveSeconds * 2 + holdSeconds) {
        this.bridgeLook.caption.destroy();
        this.bridgeLook = null;
        // 다리를 비춘 뒤에는 끊긴 다리 너머(폐품공장 입구 쪽)로 바로 넘어간다(2026-12-16 연출 담당)
        const span = this.sim.roomData.brokenSpans?.[0];
        if (span && this.session.config.bridgeLook.carryOver) this.moveToriTo({ x: span.right + BRIDGE_LANDING, y: span.deck - 0.1 });
      }
    }
    this.updateTrapScene(this.paused ? 0 : deltaMs / 1000);
    this.watchNaruBomb();
    this.updateNaruBomb(this.paused ? 0 : deltaMs / 1000);
    if (!this.paused && !ended && !this.rewindScene && !this.rewindCaption && !this.gift && !this.bridgeLook && this.fangLook?.time == null && !this.trapScene?.frozen && (!this.naruBomb || this.naruBomb.stage === 'talk')) this.sim.advance(deltaMs / 1000, this.reader.state);
    // 회귀하면 바닥에 남은 꼬리 끝을 치운다
    if (this.tailTip && !this.rewindScene && !this.sim.rewinding) {
      this.tailTip.destroy();
      this.tailTip = null;
      this.tailTipFall = null;
    }

    const events = this.playEvents();
    // 기록은 게임을 막으면 안 된다. 읽다 실패하면 그 프레임의 기록만 건너뛴다
    try {
      if (!this.paused) this.log.advance(deltaMs);
      this.log.observe(snapshotOf(this.sim, this.session.config), events);
    } catch (error) {
      console.warn('플레이테스트 기록을 남기지 못했습니다.', error);
    }
    this.playHeld(deltaMs / 1000);
    this.playMusic(deltaMs / 1000, ended);
    // 회귀하면 마지막 저장 지점의 방으로 돌아간다
    if (this.sim.state.room !== this.session.room && hasRoom(this.sim.state.room)) {
      this.session.room = this.sim.state.room;
      this.showStatus();
    }
    // 첫 회귀로 대시가 열리거나 독니를 집으면 도움말에 그 키를 넣는다
    if (this.sim.dashUnlocked !== this.shownDash || this.sim.canBite !== this.shownBite) this.showStatus();
    const { view } = this.session.config;
    if (this.drawnGeneration !== this.sim.generation || this.drawnBackdrop !== view.backdrop) this.rebuildViews();
    this.hud.showDialogue(this.sim.dialogue, this.sim.lineReady);
    this.showDuel();
    const { tori } = this.sim;
    // 위기에는 세상이 거의 멈추므로 시뮬레이션 밖에서 움직이는 그림(불티, 나뭇잎, 장치의 빛)도 그만큼만 나아간다
    const viewDt = this.paused ? 0 : dt * this.sim.worldPace;
    const framed = this.inArena && (this.arenaFrame?.ready ?? false);
    this.arenaFrame?.show(framed);
    this.roomView?.update(view.backdropShade, viewDt, this.session.config, framed);
    if (this.villageLeaves?.room !== this.sim.roomData) {
      this.villageLeaves?.destroy();
      this.villageLeaves = new VillageLeaves(this, this.sim.roomData);
    }
    this.villageLeaves.update(viewDt, this.session.config);
    // 승강기가 바닥의 뚜껑을 밀어 열거나, 내려간 뒤 뚜껑이 닫히는 "철컥"(view/hoistArt.ts)
    if (this.roomView?.hatchKnocked) {
      this.soundPlayer.play('rack-hang');
      this.cameras.main.shake(HATCH_SHAKE.ms, HATCH_SHAKE.intensity);
    }
    this.duelView?.update(viewDt, framed);
    this.caterpillarView?.update(viewDt, this.paused ? 0 : dt);
    this.arenaView?.update(viewDt);
    this.eventView?.update(viewDt);
    this.hazardView?.update(viewDt);
    this.breakableView?.update(viewDt);
    this.scarecrowView?.update();
    this.toriView?.update(viewDt);
    // 꼬리가 짧아진 토리의 그림과 되감는 소리는 준비하는 데 오래 걸려, 첫 회귀의 검은 화면에 글이 가만히 떠 있는 동안 해 둔다
    if (this.rewindCaption?.resting) {
      this.toriView?.prepareCuts();
      this.recallSound?.prepare();
    }
    // 꼬리 끝 무기는 이번 장의 토리 그림에 붙이므로 토리 다음에 그린다
    this.guardView?.update(viewDt);
    this.lidLightView?.update(viewDt);
    this.hintView?.update(this.paused ? 0 : dt);
    this.soulView?.update(viewDt);
    this.bridgeView?.update(view.backdropShade, viewDt);
    this.updateRecall(this.paused ? 0 : dt);
    this.overlay?.update(this.usesRelativeCursor());
    const { torso, head } = this.sim.toriLook();
    this.updateSceneChange(this.paused ? 0 : dt, torso);
    const cuts = this.sim.roomData.sceneCuts ?? [];
    const { shown } = this.sceneChange;
    const { config } = this.session;
    const hold = duelHold(this.sim.duel?.active ? this.sim.duel.data : null, config.torso);
    if (tori.grounded) this.standY = torso.y;
    const anchor = { x: torso.x, y: this.standY };
    // 끊긴 다리에 빠지면 카메라는 빠진 자리에 멈추고, 토리는 화면 아래로 떨어져 사라진다(sim/bridgeFall.ts). 회귀하면 방을 다시 그리며 풀린다
    if (this.sim.bridgeFall.active && !this.fallView) this.fallView = { ...this.sim.bridgeFall.at };
    this.cameras.main.setZoom(1);
    this.introZoom?.update(torso.x, this.paused ? 0 : dt, config);
    if (this.introZoom?.finished) this.introZoom = null;
    this.introWake?.update(this.paused ? 0 : dt, config);
    if (this.introWake?.finished) this.introWake = null;
    if (this.introCaption) {
      // #2의 나루(대화하는 인물)가 화면 안에 들어왔는지
      const view = this.cameras.main.worldView;
      const naru = this.sim.talkers.find(({ data }) => data.lines === 'scene-2-boss');
      const naruOnScreen = naru !== undefined && view.contains(toPx(naru.data.x), toPx(naru.data.y) - 1);
      this.introCaption.update(this.paused ? 0 : dt, config, {
        x: torso.x,
        zoomedOut: this.introZoom === null,
        naruOnScreen,
        talking: this.sim.dialogue !== null,
        covered: this.trapScene !== null || this.bridgeLook !== null || this.selfTalk.showing,
        leftVillage: (this.settledScene() ?? 0) > VILLAGE_LAST_SCENE,
      });
    }
    const floor = config.camera.confine ? this.viewFloor(anchor) : null;
    const arena = this.fixedShot();
    // 고정 시야에서 벗어나면 카메라가 먼 데서 끌려오지 않고 토리에게 바로 간다
    if (this.arenaHeld && !arena) this.follow.jump();
    this.arenaHeld = arena !== null;
    // 카메라는 방의 끝에서 멈추게 묶여 있다. 결투장은 방의 오른쪽 끝이라, 묶어 두면 옆으로 긴 창에서 싸움터가 화면 가운데에 오지 못한다
    this.cameras.main.useBounds = arena === null;
    this.follow.update(dt, this.fallView ?? torso, tori.facing, config, {
      grounded: tori.grounded,
      clampX: (x, half) => clampViewX(cuts, shown, torso.y, x, half),
      hold,
      floor,
      confine: (goal, half) => (config.camera.confine ? confineView(this.viewAreas, anchor, goal, half, config.camera.confineMinWidth, this.sim.state.wallsOpened) : goal),
    });
    // 당긴 화면이 맵 그림 밖으로 나가지 않게 민다(오프닝 뒤 첫 판)
    this.introZoom?.confine();
    // #3에 처음 들어서면 카메라가 부서진 다리로 갔다가 토리로 돌아온다
    const span = this.sim.roomData.brokenSpans?.[0];
    if (this.bridgeLook && span) {
      this.lookAway({ x: toPx((span.left + span.right) / 2), y: toPx(span.deck) - this.cameras.main.height * 0.12 }, this.bridgeLook.time, config.bridgeLook);
    }
    // 보라 덤불에 막히면 바닥의 뚜껑 밑에 놓인 독니로 갔다가 돌아온다
    const lid = this.sim.roomData.lidLights?.[0];
    if (lid && this.fangLook && this.fangLook.time !== null) {
      this.lookAway({ x: toPx(lid.x + lid.width / 2), y: toPx(lid.shelf) }, this.fangLook.time, config.fangLook);
    }
    this.aimTrapCamera(torso);
    this.aimBombCamera(torso);
    if (arena) {
      this.cameras.main.setZoom(arena.zoom);
      this.cameras.main.centerOn(toPx(arena.x), toPx(arena.y));
    } else this.aimRecallCamera(anchor);
    // 폐품공장에 들어서면 안개가 좌우에서 다가온다
    const here = sceneAt(this.sim.roomData, tori.position)?.number;
    if (here !== undefined) this.inFactory = here >= FACTORY_SCENES.from && here <= FACTORY_SCENES.to;
    // 맨 앞 장식은 상대가 말을 걸 때부터 싸움이 끝날 때까지 감춘다(factoryMood.fightFront)
    // 중간보스가 있는 #8에서는 싸움 전후에도 맨 앞 장식을 늘 감춘다(2026-12-16 연출 담당)
    // 뚜껑 밑의 독니를 보여 주는 동안에도 감춘다. 맨 앞 장식이 화면 아래를 덮어 독니를 가린다
    const facing = here === MIDBOSS_SCENE || floor !== null || this.sim.duels.some(({ active, introShown, phase }) => active || (introShown && phase === 'waiting'));
    this.factoryFog ??= new FactoryFog(this, this.fogTiles());
    this.factoryFog.update(this.paused ? 0 : dt, this.inFactory, facing, tori.position, config);
    // 회귀 연출에서 섬광이 걷히는 동안 바닥에 남은 꼬리 끝을 당겨 비춘다
    if (this.rewindScene && this.tailTip && this.rewindScene.revealed > 0) {
      const t = this.rewindScene.revealed;
      const ease = t * t * (3 - 2 * t);
      // 섬광이 걷히는 앞부분(tipFallShare) 동안 꼬리 끝이 토리의 꼬리에서 떨어져 나가 포물선을 그리며 바닥에 눕는다
      const fall = this.tailTipFall;
      if (fall) {
        const f = Math.min(1, t / Math.max(config.rewindScene.tipFallShare, 1e-3));
        const x = fall.from.x + (fall.to.x - fall.from.x) * f;
        const y = fall.from.y + (fall.to.y - fall.from.y) * f * f - toPx(0.35) * Math.sin(Math.PI * f);
        this.tailTip.setPosition(x, y).setRotation(fall.spin * (1 - f));
      }
      this.cameras.main.setZoom(1 + (config.rewindScene.zoom - 1) * (0.6 + 0.4 * ease));
      const target = fall?.to ?? this.tailTip;
      this.cameras.main.centerOn(target.x, target.y - this.tailTip.displayHeight * 0.4);
    }
    // 눈꺼풀은 카메라를 옮긴 뒤의 토리 머리 높이에서 만난다
    // 자를 때 화면은 토리 몸통을 가운데로 동그랗게 모이고, 위기의 비네트도 그 자리를 가운데로 한다(10절 3단계)
    const camera = this.cameras.main;
    // 화면의 자리. 오프닝 뒤 첫 판에는 카메라를 화면 가운데를 중심으로 당기므로(view/introView.ts) 배율을 넣어 잰다
    const screenX = (x: number): number => (toPx(x) - camera.scrollX - camera.width / 2) * camera.zoom + camera.width / 2;
    const screenY = (y: number): number => (toPx(y) - camera.scrollY - camera.height / 2) * camera.zoom + camera.height / 2;
    const center = { x: screenX(torso.x), y: screenY(torso.y) };
    this.wake.update(this.sim.blackout, screenY(head.y), center, this.sim.sight, this.session.config.cut);
    this.showWeapons((x) => screenX(x) / camera.width, (y) => screenY(y) / camera.height);
    this.showReception(this.paused ? 0 : dt);
    this.showEntrance(this.paused ? 0 : dt);
    this.arenaView?.moveCamera(camera);
    this.pixels.update(view.pixelSize);
    this.debugDraw.draw(this.sim);
    this.panel.setFps(this.game.loop.actualFps);
  }

  /** 왼쪽 아래의 무기 칸. x와 y는 방 좌표(m)를 게임 화면에서의 비율(0~1)로 바꾼다. 쓰러지거나 회귀하는 동안에는 감춘다 */
  private showWeapons(x: (at: number) => number, y: (at: number) => number): void {
    const { sim } = this;
    const { torso, head, turn } = sim.toriLook();
    const falling = sim.tailCut !== null || sim.recall.active || sim.rewinding || sim.waking;
    const quiet = falling || sim.eliminatedOn !== null || sim.sight.shade > 0;
    const feet = [-1, 1].map((side) => ({ x: torso.x + side * TORI_FEET.across, y: torso.y + TORI_FEET.below }));
    const tail = { x: torso.x - turn * TORI_TAIL, y: torso.y };
    const points = [torso, head, tail, ...feet].map((at) => ({ x: x(at.x), y: y(at.y) }));
    this.hud.showWeapons(sim.weaponSlots, quiet, points);
  }

  /** 보스전 접수. 맡긴 무기가 걸리는 소리와 문이 들리는 소리도 여기서 낸다. 접수에 있는 동안 통로의 그림을 한 장씩 미리 칠한다 */
  private showReception(dt: number): void {
    const { receptionView: view, sim } = this;
    if (!view) return;
    const camera = this.cameras.main;
    const { tail, torso } = sim.toriLook();
    view.update(
      {
        // 맡기는 것은 꼬리에 단 무기뿐이다. 독니는 맡기지 않는다(config/weapons.ts의 tailWeapons)
        from: () => this.toriView?.frameTailTip()?.tip ?? tail[tail.length - 1] ?? torso,
        viewX: (camera.scrollX + camera.width / 2) / PPM,
        inside: this.inArena,
      },
      dt,
    );
    for (let i = 0; i < view.hangs; i += 1) this.soundPlayer.play('rack-hang');
    if (view.hangs > 0) camera.shake(RECEPTION.shake.ms, RECEPTION.shake.intensity);
    if (view.jolts > 0) {
      this.soundPlayer.play('gate-lift');
      camera.shake(RECEPTION.gate.shake.ms, RECEPTION.gate.shake.intensity);
    }
    if (view.active && !this.entranceView.warm(this.tailCut())) this.revealView.warm();
  }

  /** 꼬리를 자른 자리(걷기 그림 px). 자르지 않았으면 0이다 */
  private tailCut(): number {
    const { config } = this.session;
    const { links } = this.sim.tori.tail;
    const cuts = links.length > 0 ? Math.max(0, config.tail.sections - links[links.length - 1].section) : 0;
    return cutLine(config.frames, cuts) ?? 0;
  }

  /** 결투장에 들어서는 통로와, 빛이 걷히며 드러나는 결투장. 통로를 걷는 발소리도 여기서 낸다(view/entranceView.ts) */
  private showEntrance(dt: number): void {
    const { reveal, walked, seconds, quick } = this.sim.entranceReveal;
    this.entranceView.update({ passage: this.sim.entrancePassage, clearing: reveal, quick, seconds, cut: this.tailCut() }, dt);
    if (this.entranceView.footfalls > 0) this.soundPlayer.play('step-echo');
    this.hud.setCinema(this.sim.entering || (this.sim.bossDuel?.waking ?? null) !== null);
    const boss = this.sim.bossDuel;
    this.revealView.update(
      {
        reveal,
        walked,
        quick,
        over: !boss || boss.phase === 'fighting' || boss.phase === 'downed' || boss.phase === 'won' || boss.phase === 'lost',
        generation: this.sim.generation,
        tori: this.sim.tori.position,
        boss: boss ? { x: boss.opponent.x, floorY: boss.data.floorY } : null,
        picture: this.arenaPicture,
      },
      dt,
    );
    if (this.revealView.thumps > 0) {
      this.soundPlayer.play('lamp-on');
      this.cameras.main.shake(LAMP_SHAKE.ms, LAMP_SHAKE.intensity);
    }
  }

  /**
   * 토리가 끊기는 선을 넘으면 화면을 어둡게 했다 밝히고, 가장 어두울 때 카메라를 넘어간 쪽으로 옮긴다(PLAN 10절 묶음 차).
   * 그동안에도 시뮬레이션과 조작은 그대로 돈다.
   */
  private updateSceneChange(dt: number, torso: Point): void {
    if (this.sceneChange.update(dt, torso, this.session.config.sceneChange)) this.follow.jump();
    this.darkness.setAlpha(this.sceneChange.darkness);
  }

  private silence(): void {
    this.sound.mute = true;
    this.silenced = true;
  }

  /** 시뮬레이션에서 일어난 일에 화면 연출을 붙인다 */
  private playEvents(): readonly SimEvent[] {
    const camera = this.cameras.main;
    const events = this.sim.drainEvents();
    // #2의 첫 덩굴에 처음 걸리면 연출을 시작한다. 바위가 흔들리기 시작하는 소리는 연출이 바위를 비춘 뒤로 미룬다
    const trapStarts = events.includes('trap-caught') && this.startTrapScene();
    // 끊긴 다리의 영상이 있으면 영상의 소리를 쓰고 무너지는 소리를 내지 않는다
    const video = events.includes('bridge-fall') && hasCutscene(CUTSCENES.bridgeFall);
    for (const name of soundsFor(events.filter((event) => !(video && event === 'bridge-fall') && !(trapStarts && event === 'boulder-warn')))) this.soundPlayer.play(name);
    if (video) this.playBridgeScene();
    for (const event of events) {
      if (event === 'cut') {
        camera.shake(CUT_SHAKE.ms, CUT_SHAKE.intensity);
        this.startRewindScene();
      }
      else if (event === 'recall-open') this.startGift();
      else if (event === 'tori-hurt' || event === 'road-hurt') this.playHurt();
      else if (event === 'heavy-hit') camera.shake(HEAVY_HIT_SHAKE.ms, HEAVY_HIT_SHAKE.intensity);
      else if (event === 'down') camera.shake(DOWN_SHAKE.ms, DOWN_SHAKE.intensity, true);
      else if (event === 'won' && this.sim.duels.some((duel) => duel.opponent.kind === 'boss' && duel.phase === 'won')) camera.shake(FINISH_SHAKE.ms, FINISH_SHAKE.intensity);
      else if (event === 'pinned' || event === 'event-land' || event === 'guard-down' || event === 'wall-open' || event === 'boss-crash')
        camera.shake(DROP_SHAKE.ms, DROP_SHAKE.intensity);
      else if (event === 'gate-hit') camera.shake(FACTORY_GATE.shakeHit.ms, FACTORY_GATE.shakeHit.intensity);
      // 마지막 타의 흔들림(gate-hit)이 남아 있어도 큰 흔들림으로 바꾼다
      else if (event === 'gate-break') camera.shake(FACTORY_GATE.shakeBreak.ms, FACTORY_GATE.shakeBreak.intensity, true);
      else if (event === 'rope-cut') camera.shake(HEAVY_HIT_SHAKE.ms, HEAVY_HIT_SHAKE.intensity);
      else if (event === 'machine-wake') camera.shake(WAKE_SHAKE.ms, WAKE_SHAKE.intensity);
      else if (event === 'machine-lamp') camera.shake(LAMP_SHAKE.ms, LAMP_SHAKE.intensity);
      else if (event === 'boulder-roll') this.startShake(this.session.config.hazard.boulderStartShake);
      else if (event === 'rock-fall') this.startShake(this.session.config.hazard.rockStartShake);
      else if (event === 'no-room' && this.sim.missingRoom !== null) this.notifyMissing(this.sim.missingRoom);
    }
    // 첫 덩굴 연출 중 바위에 맞으면 맞을 때의 붉은 빛을 더 짙고 길게 띄운다
    if (this.trapScene && !this.trapScene.frozen && events.includes('boulder-hit')) {
      const { hitRed, hitRedSeconds } = this.session.config.trapScene;
      this.hud.flashHurt(hitRed, hitRedSeconds);
      this.trapHitSeconds = 0;
    }
    return events;
  }

  /** 독니로 여는 줄기 벽이 닫힌 채 그 앞에 판마다 처음 오면 토리의 속말 둘을 차례로 띄운다(2026-12-16 연출 담당) */
  private watchFangGate(): void {
    if (fangGateShown || this.selfTalk.showing || this.sim.waking || this.sim.rewinding) return;
    const { x, y } = this.sim.tori.position;
    const near = this.sim.breakables.walls.find(
      ({ data, closed }) => closed && data.opensWith === 'hidden' && Math.abs(data.x - x) < FANG_GATE_NEAR.x && Math.abs(data.y - y) < FANG_GATE_NEAR.y,
    );
    if (!near) return;
    fangGateShown = true;
    // 독니가 없으면 둘째 속말은 독니를 비추면서 띄운다(stepFangLook)
    const looks = this.session.config.fangLook.enabled && !ownsBite(this.sim.state) && this.sim.roomData.lidLights !== undefined;
    this.selfTalk.say(looks ? [FANG_GATE_LINES[0]] : FANG_GATE_LINES, this.wallGone(near.data.id));
    if (looks) this.fangLook = { closest: Infinity, time: null };
  }

  /**
   * 보라 덤불 앞에서 첫 속말이 끝나거나, 덤불을 쳐 보거나, 돌아서서 떠나면 둘째 속말을 띄우면서 카메라가 뚜껑 밑의 독니를 비추고 돌아온다(2026-12-16).
   * 2026-12-16 플레이테스트에서 사람들이 이 덤불 앞에서 가장 많이 헤맸다. 그동안 게임은 멈추고, 판마다 한 번이다.
   */
  private stepFangLook(seconds: number): void {
    const look = this.fangLook;
    if (!look) return;
    if (look.time !== null) {
      look.time += seconds;
      const { moveSeconds, holdSeconds } = this.session.config.fangLook;
      if (look.time < moveSeconds * 2 + holdSeconds) return;
      this.fangLook = null;
      this.selfTalk.say([FANG_LOOK_LINE], () => ownsBite(this.sim.state));
      // 비추는 동안 누른 공격과 점프가 끝나는 순간 나가지 않게 한다(known-issues 199번)
      this.reader.dropPresses();
      return;
    }
    const gate = this.sim.breakables.walls.find(({ data, closed }) => closed && data.opensWith === 'hidden');
    if (!gate || ownsBite(this.sim.state) || this.sim.rewinding) {
      this.fangLook = null;
      return;
    }
    const { position, grounded } = this.sim.tori;
    const away = Math.abs(gate.data.x - position.x);
    look.closest = Math.min(look.closest, away);
    const read = !this.selfTalk.busy;
    if (!grounded || !(read || gate.flash > 0 || away > look.closest + FANG_GATE_LEAVE)) return;
    this.selfTalk.sayNow(FANG_GATE_LINES[1], this.wallGone(gate.data.id));
    look.time = 0;
    fangLooked = true;
  }

  /** 토리가 딛고 선 뚜껑. 밑의 무기를 아직 집지 않았을 때만이다 */
  private lidUnder(): LidLightData | null {
    const { state, tori, roomData } = this.sim;
    const { x, y } = tori.position;
    const under = (lid: LidLightData): boolean => x >= lid.x && x <= lid.x + lid.width && y < lid.lidTop && y > lid.lidTop - 0.5;
    return (tori.grounded && roomData.lidLights?.find((lid) => !state.weaponsHeld.includes(lid.weapon) && under(lid))) || null;
  }

  /** 밑에 독니가 놓인 뚜껑 위에 멈춰 선 시간을 재고, 판마다 처음 멈춰 서면 토리의 속말을 띄운다 */
  private watchLid(seconds: number): void {
    const still = this.lidUnder() !== null && Math.abs(this.sim.tori.motion.velocity.x) < 0.1;
    this.lidStill = still ? this.lidStill + seconds : 0;
    if (lidShown || this.lidStill < this.session.config.fangLook.stillSeconds + LID_LINE_DELAY) return;
    if (this.selfTalk.busy || this.sim.waking || this.sim.rewinding) return;
    lidShown = true;
    const weapon = this.lidUnder()?.weapon;
    this.selfTalk.say([fangLooked ? LID_LINES.again : LID_LINES.first], () => weapon !== undefined && this.sim.state.weaponsHeld.includes(weapon));
  }

  /**
   * 화면의 아래 끝이 더 올라가지 않을 높이(y, m). 위층 왼쪽 방에서는 바닥의 뚜껑 밑에 놓인 독니가 보이게 낮춰 두고(rooms.ts의 ViewFloorData),
   * 뚜껑 위에 멈춰 서 있으면 더 낮춰 독니를 내려다본다. 속말이 뜨는 화면 아래의 띠가 독니를 덮지 않는 깊이다
   */
  private viewFloor(anchor: Point): number | null {
    const floor = viewFloorAt(this.sim.roomData, anchor, this.sim.state.weaponsHeld);
    const { stillSeconds, lidDepth } = this.session.config.fangLook;
    const lid = this.lidStill >= stillSeconds ? this.lidUnder() : null;
    return lid ? Math.max(floor ?? -Infinity, lid.lidTop + lidDepth) : floor;
  }

  /** 연출이 비추는 자리(화면 px)로 카메라가 moveSeconds초에 걸쳐 갔다가 holdSeconds초 머물고 돌아온다. t는 떠난 뒤 지난 시간(초)이다 */
  private lookAway(to: { x: number; y: number }, t: number, { moveSeconds, holdSeconds }: { moveSeconds: number; holdSeconds: number }): void {
    const out = Math.min(1, t / Math.max(moveSeconds, 1e-3));
    const back = Math.max(0, Math.min(1, (t - moveSeconds - holdSeconds) / Math.max(moveSeconds, 1e-3)));
    const smooth = (v: number): number => v * v * (3 - 2 * v);
    const share = smooth(out) * (1 - smooth(back));
    const camera = this.cameras.main;
    const from = { x: camera.midPoint.x, y: camera.midPoint.y };
    camera.centerOn(from.x + (to.x - from.x) * share, from.y + (to.y - from.y) * share);
  }

  /** #9 입구의 잠긴 문 앞에 카드키 없이 판마다 처음 오면 토리의 속말 둘을 차례로 띄운다(2026-12-16 연출 담당) */
  private watchLockedDoor(): void {
    if (lockedDoorShown || this.selfTalk.showing || this.sim.waking || this.sim.rewinding) return;
    const { x, y } = this.sim.tori.position;
    const near = this.sim.keys.doors.find(
      ({ data, closed }) =>
        closed && !this.sim.state.keys.includes(data.key) && Math.abs(data.x - x) < FANG_GATE_NEAR.x && y <= data.y + 0.5 && y >= data.y - FANG_GATE_NEAR.y,
    );
    if (!near) return;
    lockedDoorShown = true;
    // 카드키를 얻었거나 문이 열렸으면 잠겼다는 말은 필요 없다
    const { id, key } = near.data;
    this.selfTalk.say(LOCKED_DOOR_LINES, () => this.sim.state.keys.includes(key) || !this.sim.keys.doors.some(({ data, closed }) => closed && data.id === id));
  }

  /** #4의 나루가 문을 열어 주는 순간(문이 닫힘에서 열림으로 바뀔 때) 폭탄 연출을 시작한다(2026-12-16 연출 담당) */
  private watchNaruBomb(): void {
    const talker = this.sim.talkers.find(({ data }) => data.id === BOMB_TALKER);
    const door = talker?.data.door;
    if (!talker || !door) return;
    const closed = talker.doorClosed;
    const opened = this.bombDoorWasClosed === true && !closed;
    this.bombDoorWasClosed = closed;
    if (!opened || this.naruBomb || !this.session.config.naruBomb.enabled || !this.roomView) return;
    this.roomView.heldDoors.add(BOMB_TALKER);
    // 말이 끝날 때까지 기다렸다가 기폭 장치를 누른다
    this.naruBomb = { stage: 'talk', time: 0, door: { x: door.x, y: door.y, width: door.width, height: door.height }, pieces: [], puffs: [], graphics: null };
  }

  private updateNaruBomb(seconds: number): void {
    const bomb = this.naruBomb;
    if (!bomb) return;
    const c = this.session.config.naruBomb;
    bomb.time += seconds;
    if (bomb.stage === 'talk') {
      if (this.sim.dialogue !== null) return;
      if (!this.roomView?.startNaruBomb(BOMB_TALKER)) {
        // 그림이 없으면 기다리지 않고 문으로 간다
        bomb.stage = 'pan';
        bomb.time = 0;
        return;
      }
      bomb.stage = 'press';
      bomb.time = 0;
      return;
    }
    if (bomb.stage === 'press' && bomb.time >= NaruTalkView.bombSeconds) {
      bomb.stage = 'pan';
      bomb.time = 0;
    } else if (bomb.stage === 'pan' && bomb.time >= c.panSeconds) {
      bomb.stage = 'hold';
      bomb.time = 0;
      this.blowDoor(bomb);
    } else if (bomb.stage === 'hold' && bomb.time >= c.holdSeconds) {
      bomb.stage = 'back';
      bomb.time = 0;
    } else if (bomb.stage === 'back' && bomb.time >= c.backSeconds) {
      bomb.graphics?.destroy();
      this.naruBomb = null;
      return;
    }
    // 조각은 튀어 올랐다 떨어지며 돌고, 연기는 부풀며 오르다 옅어진다
    const g = bomb.graphics;
    if (!g) return;
    g.clear();
    const age = bomb.stage === 'hold' ? bomb.time : bomb.stage === 'back' ? c.holdSeconds + bomb.time : 0;
    const fade = Math.max(0, 1 - age / (c.holdSeconds + c.backSeconds));
    for (const puff of bomb.puffs) {
      puff.r += puff.grow * seconds;
      puff.y -= puff.rise * seconds;
      g.fillStyle(BLAST.smoke, 0.4 * fade).fillCircle(toPx(puff.x), toPx(puff.y), toPx(puff.r));
    }
    for (const piece of bomb.pieces) {
      piece.vy += BLAST.gravity * seconds;
      piece.x += piece.vx * seconds;
      piece.y += piece.vy * seconds;
      piece.angle += piece.spin * seconds;
      const half = toPx(piece.size / 2);
      const [cos, sin] = [Math.cos(piece.angle), Math.sin(piece.angle)];
      const corner = (dx: number, dy: number): Phaser.Math.Vector2 =>
        new Phaser.Math.Vector2(toPx(piece.x) + dx * cos - dy * sin, toPx(piece.y) + dx * sin + dy * cos);
      g.fillStyle(BLAST.color, Math.min(1, fade * 1.5)).fillPoints([corner(-half, -half), corner(half, -half), corner(half, half), corner(-half, half)], true);
    }
  }

  /** 문 구조물을 터뜨린다. 쾅 소리, 하얀 번쩍임, 흔들림과 함께 문을 감추고 조각과 연기를 흩뿌린다 */
  private blowDoor(bomb: NonNullable<RoomScene['naruBomb']>): void {
    const { x, y, width, height } = bomb.door;
    this.soundPlayer.play('blast');
    this.cameras.main.shake(500, this.session.config.naruBomb.shake, true);
    this.cameras.main.flash(250, 255, 236, 200);
    this.roomView?.heldDoors.delete(BOMB_TALKER);
    const between = (range: readonly number[]): number => range[0] + Math.random() * (range[1] - range[0]);
    for (let i = 0; i < BLAST.pieces; i += 1) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
      const speed = between(BLAST.speed);
      bomb.pieces.push({
        x: x + (Math.random() - 0.5) * width,
        // 문과 함께 옆의 높은 기둥도 터지므로 위로 넓게 흩뿌린다
        y: y - Math.random() * Math.min(height, 5),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: between(BLAST.size),
        spin: (Math.random() - 0.5) * 14,
        angle: Math.random() * Math.PI,
      });
    }
    for (let i = 0; i < BLAST.puffs; i += 1) {
      bomb.puffs.push({ x: x + (Math.random() - 0.5) * 1.8, y: y - Math.random() * 4, r: 0.15 + Math.random() * 0.2, grow: 0.18 + Math.random() * 0.22, rise: 0.25 + Math.random() * 0.3 });
    }
    bomb.graphics = this.add.graphics().setDepth(35);
  }

  /** 폭탄 연출 동안 카메라를 문으로 당겼다가 토리에게 돌려보낸다 */
  private aimBombCamera(torso: { x: number; y: number }): void {
    const bomb = this.naruBomb;
    if (!bomb || bomb.stage === 'press' || bomb.stage === 'talk') return;
    const c = this.session.config.naruBomb;
    const camera = this.cameras.main;
    const ease = (t: number): number => {
      const v = Math.max(0, Math.min(1, t));
      return v * v * (3 - 2 * v);
    };
    const share = bomb.stage === 'pan' ? ease(bomb.time / c.panSeconds) : bomb.stage === 'hold' ? 1 : 1 - ease(bomb.time / c.backSeconds);
    const follow = { x: camera.scrollX + camera.width / 2, y: camera.scrollY + camera.height / 2 };
    const door = { x: toPx(bomb.door.x), y: toPx(bomb.door.y - Math.min(bomb.door.height, 2.4) / 2) };
    void torso;
    camera.setZoom(1 + (c.zoom - 1) * share);
    camera.centerOn(follow.x + (door.x - follow.x) * share, follow.y + (door.y - follow.y) * share);
  }

  /** #2의 첫 덩굴에 판마다 처음 걸렸을 때 연출을 시작하고 true를 낸다(ui/trapScene.ts, 2026-12-16 연출 담당) */
  private startTrapScene(): boolean {
    const { config } = this.session;
    if (trapShown || this.trapScene || !config.trapScene.enabled || this.rewindScene || this.rewindCaption || this.bridgeLook) return false;
    const trap = this.sim.hazards.traps.find(({ data }) => data.id === TRAP_SCENE.trap);
    const boulder = this.sim.hazards.boulders.find(({ data }) => data.id === TRAP_SCENE.boulder);
    if (trap?.phase !== 'holding' || boulder?.phase !== 'warning') return false;
    trapShown = true;
    this.trapScene = new TrapScene(TRAP_LINES);
    this.trapHitSeconds = null;
    return true;
  }

  /** 첫 덩굴 연출의 시간을 보내고, 단계에 들어서는 순간 땅을 흔든다 */
  private updateTrapScene(seconds: number): void {
    const scene = this.trapScene;
    if (!scene) return;
    const { config } = this.session;
    const boulder = this.sim.hazards.boulders.find(({ data }) => data.id === TRAP_SCENE.boulder);
    if (this.trapHitSeconds !== null) this.trapHitSeconds += seconds;
    // 바위가 토리에게 맞고 잠시 뒤, 토리를 지나 2m 넘게 갔을 때, 사라졌을 때 연출을 마친다
    const passed = boulder !== undefined && (boulder.x - this.sim.tori.position.x) * boulder.data.direction > 2;
    const over = !boulder || boulder.phase === 'gone' || boulder.phase === 'waiting' || passed || (this.trapHitSeconds ?? 0) > 0.7;
    scene.update(seconds, config, over);
    const camera = this.cameras.main;
    const { quakeShake, quakeSeconds } = config.trapScene;
    if (scene.entered === 'line2') {
      camera.shake((config.intro.lineSeconds + 1) * 1000, quakeShake * 0.4, true);
      this.soundPlayer.play('tremor');
    } else if (scene.entered === 'quake') {
      camera.shake(quakeSeconds * 1000, quakeShake, true);
      this.soundPlayer.play('tremor');
    } else if (scene.entered === 'roll') this.soundPlayer.play('tremor');
    if (scene.finished) {
      scene.destroy();
      this.trapScene = null;
    }
  }

  /** 첫 덩굴 연출 동안 카메라를 토리에게 당겼다가 바위로 옮기고, 바위를 따라간 뒤 원래대로 넓힌다 */
  private aimTrapCamera(torso: { x: number; y: number }): void {
    const scene = this.trapScene;
    if (!scene) return;
    const c = this.session.config.trapScene;
    const camera = this.cameras.main;
    const boulder = this.sim.hazards.boulders.find(({ data }) => data.id === TRAP_SCENE.boulder);
    const tori = { x: toPx(torso.x), y: toPx(torso.y) };
    const rock = boulder ? { x: toPx(boulder.x), y: toPx(boulder.y) - camera.height * 0.08 } : tori;
    const follow = { x: camera.scrollX + camera.width / 2, y: camera.scrollY + camera.height / 2 };
    const lerp = (a: { x: number; y: number }, b: { x: number; y: number }, t: number): { x: number; y: number } => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    let zoom = c.zoom;
    let focus = tori;
    let share = 1;
    if (scene.stage === 'zoom') {
      share = scene.eased(c.zoomSeconds);
      zoom = 1 + (c.zoom - 1) * share;
    } else if (scene.stage === 'pan') {
      const e = scene.eased(c.panSeconds);
      zoom = c.zoom + (c.lookZoom - c.zoom) * e;
      focus = lerp(tori, rock, e);
    } else if (scene.stage === 'hold') {
      zoom = c.lookZoom;
      focus = rock;
    } else if (scene.stage === 'roll') {
      // 구르는 동안 바위와 토리가 함께 보이게 바위에서 토리 쪽으로 조금 옮겨 간다
      zoom = c.lookZoom;
      focus = lerp(rock, tori, 0.4 * scene.eased(1));
    } else if (scene.stage === 'back') {
      const e = scene.eased(c.backSeconds);
      zoom = c.lookZoom + (1 - c.lookZoom) * e;
      focus = lerp(rock, tori, 0.4);
      share = 1 - e;
    } else if (scene.stage === 'done') return;
    const at = lerp(follow, focus, share);
    camera.setZoom(zoom);
    camera.centerOn(at.x, at.y);
  }

  /**
   * 구역에 처음 들어서면 판마다 한 번 화면 위쪽에 이름을 띄운다(2026-12-16 연출 담당의 폐품공장, 2026-12-17 개발 담당의 마을과 경기장). 게임은 멈추지 않는다.
   * 폐품공장에서는 이름이 사라진 뒤 토리의 속말이 이어진다
   */
  private watchAreas(): void {
    if (!this.session.config.areaTitle.enabled || this.areaTitle || this.rewindScene || this.rewindCaption || this.sim.rewinding || this.sim.waking) return;
    const area = this.enteredArea();
    if (!area || areasShown.has(area)) return;
    areasShown.add(area);
    const then = area === 'factory' ? { text: FACTORY_MONOLOGUE, done: this.factoryTipDone() } : null;
    this.areaTitle = { view: new AreaTitle(AREA_TITLES[area], this.session.config), then };
  }

  /** 이름을 띄울 만큼 다 들어선 구역. 들어서는 연출이나 화면 전환이 끝나기 전이면 null이다 */
  private enteredArea(): AreaId | null {
    const { sim } = this;
    // 경기장은 깜깜한 통로를 걸어 나와 빛이 걷힌 뒤다
    if (this.inArena) return sim.entering ? null : 'arena';
    const scene = this.settledScene();
    // 마을은 눈을 뜬 뒤 당겼던 화면이 다 넓어진 때다. 그 전에는 흐린 화면과 첫 속말이 먼저다
    if (scene !== null && scene <= VILLAGE_LAST_SCENE) return this.introZoom || this.introWake ? null : 'village';
    if (scene !== FACTORY_SCENES.from) return null;
    // 폐품공장은 부서진 문을 지나 화면 전환이 다 끝난 뒤다. 순간이동하지 않는다
    const gate = sim.breakables.walls.find(({ data }) => data.look === 'gate');
    return gate && !gate.closed && sim.tori.position.x >= gate.data.x + 1 ? 'factory' : null;
  }

  private updateAreaTitle(dt: number, rewinding: boolean): void {
    const title = this.areaTitle;
    if (!title) return;
    title.view.update(dt, this.session.config);
    // 이름이 떠 있는 동안에도 게임이 이어지므로, 그 사이에 회귀가 시작되면 바로 치운다. 이어질 속말이 필요 없어졌으면 버린다
    if (this.rewindScene || this.rewindCaption || rewinding) title.view.finish();
    if (title.then?.done()) title.then = null;
    if (!title.view.finished || (title.then && (this.selfTalk.busy || this.sim.waking))) return;
    if (title.then) this.selfTalk.say([title.then.text], title.then.done);
    this.areaTitle = null;
  }

  /** 엘리베이터를 쓰고 아이템을 찾아보라는 속말을 이미 따랐는지. 들어선 뒤로 엘리베이터를 타고 움직였거나 무기를 새로 집었으면 참이다 */
  private factoryTipDone(): Done {
    const held = this.sim.state.weaponsHeld.length;
    let done = false;
    return () => {
      done ||= this.sim.state.weaponsHeld.length > held || this.sim.lifts.items.some((lift) => lift.moving && lift.riding(this.sim.tori));
      return done;
    };
  }

  /** 그 줄기 벽이 사라졌는지 */
  private wallGone(id: string): Done {
    return () => !this.sim.breakables.walls.some(({ data, closed }) => closed && data.id === id);
  }

  /**
   * 화면 전환이 다 끝나 화면이 비추고 있는 장면의 번호. 전환 중이거나 아직 시작하지 않았으면 null이다. 장면과 전환을 같은 자리로 본다.
   * 그려지는 자리(toriLook)는 실제 자리보다 한 걸음 늦어서, 둘을 섞으면 선을 넘는 프레임에 어긋난다(known-issues 205번)
   */
  private settledScene(): number | null {
    const at = this.sim.tori.position;
    return this.sceneChange.settledAt(at) ? (sceneAt(this.sim.roomData, at)?.number ?? null) : null;
  }

  /** 토리가 #3(다리)에 처음 땅을 딛고 들어서면 속말을 띄우고 부서진 다리를 비춘다(2026-12-16 연출 담당). 판마다 한 번이다 */
  private startBridgeLook(): void {
    const { config } = this.session;
    if (bridgeLooked || this.bridgeLook || !config.bridgeLook.enabled || this.rewindScene || this.rewindCaption) return;
    if (!this.sim.roomData.brokenSpans?.length || !this.sim.tori.grounded || this.sim.waking || this.sim.rewinding) return;
    // 다리 맵으로 넘어가는 화면 전환이 다 끝난 뒤에 비춘다. 전환 중에 비추면 앞 맵이 보인다(2026-12-16 연출 담당)
    if (this.settledScene() !== 3) return;
    bridgeLooked = true;
    this.bridgeLook = { time: 0, caption: new LineCaption(document.body, BRIDGE_MONOLOGUE) };
  }

  /**
   * 꼬리를 자른 뒤의 회귀 연출을 시작한다(2026-12-16 연출 담당). 가위 영상과 섬광 뒤에 비출 잘린 꼬리 끝을 토리의 꼬리 끝 뒤 바닥에 놓는다.
   * 끊긴 다리에 빠졌을 때는 화면이 이미 깜깜하므로 하지 않는다
   */
  private startRewindScene(): void {
    const { config } = this.session;
    if (!config.rewindScene.enabled || this.sim.bridgeFall.active || this.rewindScene) return;
    // 몇 번째 자르기인지. 첫 번째는 모든 연출, 두 번째는 잘린 꼬리만, 세 번째부터는 지나온 화면을 거꾸로 감는다(ui/rewindScene.ts)
    const cuts = config.tail.sections - this.sim.state.lights;
    const mode = cuts <= 1 ? 'full' : cuts === 2 ? 'tail' : 'tape';
    if (mode === 'tape') {
      this.rewindScene = new RewindScene(this.game.canvas, config, 'tape', this.pastFrames);
      return;
    }
    const look = this.sim.toriLook();
    // 그림에서 잰 꼬리 끝이 있으면 그 자리에서 떨어져 나간다
    const tip = this.toriView?.frameTailTip()?.tip ?? look.tail.at(-1) ?? look.torso;
    const facing = this.sim.tori.facing;
    const x = tip.x - facing * config.rewindScene.tipBehind;
    // 꼬리 끝 아래의 땅. 찾지 못하면 몸통보다 조금 아래에 둔다
    const groundY = this.sim.groundBelow(x, Math.min(tip.y, look.torso.y) - 0.3, 3) ?? look.torso.y + 0.35;
    if (this.textures.exists(TAIL_TIP_KEY)) {
      this.tailTip?.destroy();
      const image = this.add.image(toPx(x), toPx(groundY), TAIL_TIP_KEY).setOrigin(0.5, 0.92).setDepth(TAIL_TIP_DEPTH);
      image.setScale(toPx(TAIL_TIP_WIDTH) / image.width).setFlipX(facing < 0);
      this.tailTip = image;
      this.tailTipFall = { from: { x: toPx(tip.x), y: toPx(tip.y) }, to: { x: image.x, y: image.y }, spin: -facing * 0.9 };
    }
    if (mode === 'full') giftShown = true;
    this.rewindScene = new RewindScene(this.game.canvas, config, mode);
  }

  /**
   * 맨 처음 위기에는 연출 담당의 장면(2026-12-16)이 끼어든다. 세상이 멈추고 배경이 어두워진 뒤 가위 영상과 섬광이 나오고, 검은 화면에 시간을 돌리는
   * 힘을 준다는 글이 뜬 다음, 멈춘 싸움으로 돌아와 잔상이 켜진다. 받은 힘을 그 자리에서 바로 써 보게 하려는 차례다. 그동안 게임은 기다린다
   */
  private startGift(): void {
    if (giftShown || !this.sim.recall.patient || !this.session.config.rewindScene.enabled || !this.recallView) return;
    giftShown = true;
    this.gift = { stage: 'stop', time: 0 };
    this.recallView.waiting = true;
  }

  private updateGift(dt: number): void {
    const { gift } = this;
    if (!gift) return;
    const { config } = this.session;
    const scene = config.rewindScene;
    gift.time += dt;
    if (gift.stage === 'stop' && gift.time >= scene.giftAfterSeconds) {
      this.rewindScene = new RewindScene(this.game.canvas, config, 'gift');
      gift.stage = 'scene';
    } else if (gift.stage === 'scene' && this.rewindScene?.current === 'white') {
      const count = CHANCE_LINES[this.sim.state.lights];
      const lines = scene.captions ? [REWIND_LINES[0], ...(count ? [count] : [])] : [];
      this.rewindCaption = new RewindCaption(lines, { in: scene.giftFadeInSeconds, out: scene.giftFadeOutSeconds });
      gift.stage = 'words';
    } else if (gift.stage === 'words') {
      // 검은 화면이 다 덮이면 밑에 깔린 하얀 화면을 치운다. 검은 화면이 걷히면 멈춘 싸움이 보인다
      if (this.rewindScene && this.rewindCaption?.covered) {
        this.rewindScene.fadeTick(scene.tickFadeSeconds);
        this.rewindScene.finish();
        this.rewindScene = null;
      }
      if (!this.rewindScene && !this.rewindCaption) this.endGift();
    }
  }

  private endGift(): void {
    this.gift = null;
    if (this.recallView) this.recallView.waiting = false;
  }

  /**
   * 토리가 맞은 순간 화면이 흔들리고 가장자리가 한 번 붉어졌다 걷힌다(2026-12-16). 정도는 깎인 체력에 따른다(config의 hurt, sim/hurt.ts).
   * Phaser는 화면이 이미 흔들리는 중이면 새 흔들림을 버린다. 바위가 구르는 동안에는 늘 흔들리고 있으므로 덮어쓴다(known-issues 175번).
   */
  private playHurt(): void {
    const { hurt } = this.session.config;
    const strength = this.sim.hurtStrength;
    this.cameras.main.shake(hurt.shakeSeconds * 1000, byStrength(hurt.shakeSmall, hurt.shakeBig, strength), true);
    this.hud.flashHurt(byStrength(hurt.edgeSmall, hurt.edgeBig, strength), hurt.edgeSeconds);
  }

  /** 끊긴 다리가 무너지는 연출 담당의 영상을 틀고, 끝날 때까지 시뮬레이션이 장면을 끝내지 않게 한다(sim/bridgeFall.ts) */
  private playBridgeScene(): void {
    const fall = this.sim.bridgeFall;
    fall.held = true;
    const cutscene = playCutscene(CUTSCENES.bridgeFall);
    this.cutscene = cutscene;
    void cutscene.done.then(() => {
      if (this.cutscene === cutscene) this.cutscene = null;
      if (!fall.active) return;
      fall.held = false;
      fall.ended = true;
    });
  }

  /**
   * 결투 중에는 전광판을(디버그 모드에서만 체력바와 함께, scoreboardFor), 탈락하면 빠른 엔딩 화면을 띄운다.
   * 체력이 줄면 화면 가장자리를 붉게 한다.
   */
  private showDuel(): void {
    const { duel } = this.sim;
    const { config, debug } = this.session;
    const board = duel?.active
      ? scoreboardFor(
          duel.data.numbers,
          [duel.toriHealth / duel.toriMaxHealth, duel.opponent.health / duel.opponent.maxHealth],
          config.duel.scoreboard,
          debug,
        )
      : null;
    this.hud.showScoreboard(board);
    // 탈락하면 언제든 바로 첫 화면으로 간다(2026-12-17 연출 담당. 꼬리를 못 자르고 탈락해도 같다)
    this.hud.showEnding(this.sim.eliminatedOn, true);
    // 쓰러져 시야가 좁아지는 동안에는 검은 테두리 위에 붉은 빛이 겹치지 않게 걷는다
    // 잔상을 고르는 동안에도 걷는다. 붉은 테두리가 겹치면 푸른 잔상과 빠진 배경색이 묻힌다
    this.hud.showDanger(this.sim.sight.shade > 0 || this.sim.recall.active ? 0 : this.sim.danger);
    const { state } = this.sim;
    // 잔상을 골라 불빛을 썼으면 그때부터 불빛이 꺼지는 것을 보인다. 예전 회귀에서는 화면이 깜깜해진 때부터다
    const spent = this.recallView?.spentFor ?? null;
    this.hud.showTail({
      lights: state.lights,
      maxLights: config.tail.sections,
      gauge: state.gauge,
      health: this.recallView?.refill ?? this.sim.healthRatio,
      cells: config.road.health,
      cut: this.sim.tailCut ?? (spent !== null && spent < LIGHT_OUT_SECONDS ? { seconds: spent, darkAt: 0 } : null),
      drains: config.cut.needGauge,
      preview: this.recallView?.preview ?? null,
    });
  }

  /** 잔상을 골라 돌아가는 회귀의 화면과 소리(view/recallView.ts, sim/recall.ts). 토리를 그린 다음에 부른다 */
  private updateRecall(dt: number): void {
    const { recall } = this.sim;
    const { config } = this.session;
    this.recallView?.update(dt);
    const sound = (this.recallSound ??= new RecallSound());
    this.tape ??= new TapeOverlay(this.game.canvas, (seconds) => sound.tape(seconds));
    this.tape.update(recall.rewound(config), recall.returnSeconds(config.recall));
    this.musicPlayer.muffle(recall.active);
    // 불빛이 하나 남았으면 마지막 기회라는 글이 뜬다. 맨 처음 위기에서는 장면의 글이 이미 말했다(updateGift)
    const last = recall.phase === 'choosing' && !recall.patient && this.sim.state.lights === 1 && config.rewindScene.captions;
    if (last) this.crisisCaption ??= new CrisisCaption(CHANCE_LINES[1]);
    if (this.crisisCaption?.update(dt, last)) {
      this.crisisCaption.destroy();
      this.crisisCaption = null;
    }
    // 시간을 재는 위기에서만 째깍거린다
    sound.tick(recall.phase === 'choosing' && !recall.patient, config.recall.tickVolume * withUserVolume(config.sound).volume);
  }

  /** 보스전 결투장의 바닥에 있는지. 통로를 걷는 동안에도 토리는 이미 결투장의 옆문 앞에 옮겨져 있다(sim/arenaEntrance.ts) */
  private get inArena(): boolean {
    const door = this.sim.bossDuel?.data.entrance;
    return door !== undefined && this.sim.tori.position.x > door.x - ARENA_DOOR_BACK;
  }

  /** 결투장 그림. 그림을 껐거나 이 방에 없으면 null이다 */
  private get arenaPicture(): BackdropData | null {
    if (!this.session.config.view.backdrop) return null;
    return this.sim.roomData.backdrops?.find(({ file }) => file === 'gi-arena') ?? null;
  }

  /**
   * 보스전 동안의 고정 시야. 결투장에 들어선 때부터 엔딩까지 싸움터만 한가운데에 비춘다. 들어서는 장면과 기계가 깨어나는 장면은 여기서 시작해
   * 여기로 돌아온다. 통로를 걷는 동안에는 통로 그림이 화면을 덮으므로 평소 배율로 둔다.
   */
  private fixedShot(): Shot | null {
    const { camera } = this.session.config;
    const { bossDuel, entrancePassage } = this.sim;
    const picture = this.arenaPicture;
    if (!camera.arenaFixed || !bossDuel || !picture || !this.inArena || entrancePassage !== null) return null;
    return arenaShot(picture, bossDuel.data, this.cameras.main, camera.arenaFloor);
  }

  /** 위기에는 화면이 물러나 싸움터가 다 들어오고, 지난 자리로 돌아오면 다시 다가간다(view/recallView.ts의 framing) */
  private aimRecallCamera(anchor: Point): void {
    const framing = this.recallView?.framing ?? null;
    if (!framing) return;
    const camera = this.cameras.main;
    const { config } = this.session;
    const { share, zoom } = framing;
    const from = { x: camera.scrollX + camera.width / 2, y: camera.scrollY + camera.height / 2 };
    const arena = this.sim.duel?.data;
    const half = { x: camera.width / 2 / zoom / PPM, y: camera.height / 2 / zoom / PPM };
    // 바닥이 화면에서 있던 높이에 그대로 있게 한다. 그냥 물러나면 바닥 아래의 빈자리가 더 보인다
    const floor = arena ? toPx(arena.floorY) : from.y;
    const goal = { x: arena ? (arena.left + arena.right) / 2 : from.x / PPM, y: (floor - (floor - from.y) / zoom) / PPM };
    const fit = config.camera.confine ? confineView(this.viewAreas, anchor, goal, half, config.camera.confineMinWidth, this.sim.state.wallsOpened) : goal;
    camera.setZoom(zoom);
    camera.centerOn(from.x + (toPx(fit.x) - from.x) * share, from.y + (toPx(fit.y) - from.y) * share);
  }

  /** 엔딩이 정해지고 잠깐 뒤에 엔딩의 선택지를 띄운다(PLAN 10절 묶음 하). 화면이 떠 있으면 true를 준다. */
  private updateFinale(deltaMs: number): boolean {
    const side = this.sim.ending;
    if (!side) {
      this.finaleFor = null;
    } else if (!this.paused) {
      this.finaleFor = (this.finaleFor ?? 0) + deltaMs;
    }
    const ended = side !== null && this.finaleFor !== null && this.finaleFor >= FINALE_DELAY_MS;
    this.hud.showFinale(ended ? side : null);
    return ended;
  }

  /** atOnce면 소리를 서서히 줄이지 않고 바로 끊는다(창이 포커스를 잃었을 때, view/musicPlayer.ts) */
  private setPaused(paused: boolean, atOnce = false): void {
    if (this.paused === paused) return;
    this.paused = paused;
    // 회귀 연출과 영상처럼 Phaser 밖에서 도는 것도 함께 멈춘다
    if (paused) freeze();
    else {
      thaw();
      this.reader.dropPresses();
    }
    this.hud.setPaused(paused);
    this.soundPlayer.pause(paused || this.mapOpen, atOnce);
    this.musicPlayer.pause(paused || this.mapOpen, atOnce);
  }

  /**
   * 창이 포커스를 잃으면 일시정지 창을 띄운다(2026-12-16 개발 담당). 돌아와도 저절로 풀지 않고 Esc나 계속하기를 기다린다.
   * 이미 멈춘 전체 맵 보기와, 더 움직일 것이 없는 엔딩 화면에는 띄우지 않는다. 그때의 소리는 Phaser가 멈춘다(pauseOnBlur).
   */
  private pauseAway(): void {
    const ended = this.sim.eliminated || (this.finaleFor !== null && this.finaleFor >= FINALE_DELAY_MS);
    if (!this.mapOpen && !ended) this.setPaused(true, true);
  }

  /**
   * 구르는 바위와 떨어지는 바위 조각이 움직이기 시작할 때 화면을 짧게 한 번 흔든다(10절 8단계). 바위가 구르기 직전의 흔들림(sim/rumble.ts)이
   * 돌고 있으면 Phaser가 새 흔들림을 받지 않으므로 덮어쓴다(force). 낮은 울림은 소리 표(audio/cues.ts)의 tremor다.
   */
  private startShake(intensity: number): void {
    const seconds = this.session.config.hazard.startShakeSeconds;
    if (intensity > 0 && seconds > 0) this.cameras.main.shake(seconds * 1000, intensity, true);
  }

  /** 길과 싸움의 배경음악을 바꾼다. 어느 때 어느 곡인지는 audio/music.ts가 정한다. */
  private playMusic(seconds: number, ended: boolean): void {
    const { sim } = this;
    const sound = withUserVolume(this.session.config.sound);
    const levels = musicLevels(
      {
        // 꼬리를 자르는 동안(cut)에도 길의 곡으로 넘어가지 않고 전투 곡을 줄인 채 둔다
        fighting: sim.duel !== null,
        downed: sim.duel?.phase === 'downed' || sim.hazards.fading !== null || sim.tailCut !== null,
        silent: ended || sim.eliminated || sim.entrancePassage !== null || sim.bridgeFall.active,
        factory: this.inFactory,
      },
      sound,
    );
    this.musicPlayer.update(levels, seconds, sound.musicFadeSeconds);
    // 폐품공장의 곡이 나는 동안 3~10초(factoryMood)마다 한 번씩 연기가 뿜어져 나오는 쉬이익을 낸다
    if (levels.factory > 0 && !this.paused) {
      this.steamIn -= seconds;
      if (this.steamIn <= 0) {
        this.soundPlayer.play('steam');
        const { steamMinSeconds, steamMaxSeconds } = this.session.config.factoryMood;
        this.steamIn = steamMinSeconds + Math.random() * Math.max(0, steamMaxSeconds - steamMinSeconds);
      }
    }
  }

  /**
   * 되풀이하는 소리의 크기를 맞춘다. 바위가 구르는 동안 구르는 소리를, 통로에서는 관중 소리를 낸다.
   */
  private playHeld(seconds: number): void {
    const frozen = this.trapScene?.frozen === true;
    const ground = groundRumble(this.sim.roomData, this.sim.hazards, this.sim.tori.position, this.session.config);
    // 첫 덩굴 연출로 멈춘 동안에는 흔들리기 시작한 바위의 울림을 내지 않는다
    const { rumble, shake } = frozen ? { rumble: 0, shake: 0 } : ground;
    const levels = heldLevels(rumble, this.sim.crowdLevel * (this.sim.recall.active ? RECALL_CROWD : 1));
    for (const name of Object.keys(levels) as SoundName[]) this.soundPlayer.hold(name, levels[name] ?? 0, seconds);
    // 땅이 울리는 동안 화면을 계속 흔든다. 흔들림이 이미 돌고 있으면 Phaser가 새 흔들림을 받지 않으므로 짧게 이어 붙인다
    const camera = this.cameras.main;
    if (shake > 0 && !camera.shakeEffect.isRunning) camera.shake(RUMBLE_SHAKE_MS, shake);
  }

  /**
   * 디버그 모드에서 주소에 scene(건너뛸 장면)이나 at(전체 맵 보기에서 순간이동한 자리)이 있으면 처음 자리 대신 거기서 시작한다. 한 번만 쓴다.
   * scene은 그 장면에 걸어서 왔을 때의 상태로 입구에 세우고, at은 상태를 그대로 둔 채 자리만 옮긴다. 둘 다 있으면 scene을 먼저 한다.
   * at의 값은 발밑 자리라 그 위의 땅을 다시 찾는다. 맵 그림의 이름을 찾지 못하거나 땅이 없으면 옮기지 않고 알린다.
   */
  private startAtAddress(): void {
    const { at, scene } = this.session;
    delete this.session.scene;
    if (scene !== undefined && !this.sim.skipToScene(scene)) this.hud.notify(`장면 ${scene}은 아직 없습니다.`);
    if (!at) return;
    delete this.session.at;
    const target = spotOf(this.sim.roomData, at);
    if (!target) {
      this.hud.notify('주소의 맵 그림을 찾지 못했습니다.');
      return;
    }
    const spot = standSpot(this.sim.roomData, target, mapStandBody(this.session.config));
    if (!spot) {
      this.hud.notify('주소의 자리에 설 땅이 없습니다.');
      return;
    }
    this.sim.enterRoom(this.sim.roomData, this.torsoAt(spot));
  }

  /**
   * 폐품공장(#4~#9)의 맵 그림마다 바닥을 따라 안개 반쪽을 번갈아 깔 자리(2026-12-16 연출 담당). 바닥은 그림 아래 끝에서 FOG_FLOOR_PROBE(m) 위부터
   * 찾은 땅이다(그림의 아래 끝은 땅보다 1~2m 아래라 거기에 두면 화면 밖에 묻힌다). 반쪽 하나의 폭은 화면 폭의 factoryMood.fogWidth이고 조금씩 겹친다
   */
  private fogTiles(): FogTile[] {
    const room = this.sim.roomData;
    const { factoryMood } = this.session.config;
    const files = new Set(
      (room.scenes ?? []).filter(({ number }) => number >= FACTORY_SCENES.from && number <= FACTORY_SCENES.to).flatMap(({ pictures }) => pictures),
    );
    const width = (this.cameras.main.width * factoryMood.fogWidth) / PPM;
    const step = width * FOG_OVERLAP;
    const tiles: FogTile[] = [];
    for (const picture of room.backdrops ?? []) {
      if (!files.has(picture.file)) continue;
      const bottom = picture.y + picture.height;
      // 아래에 다른 그림이 붙은 그림(큰 방의 윗부분)은 바닥이 아니라 공중이라 깔지 않는다
      const middle = picture.x + picture.width / 2;
      const below = (room.backdrops ?? []).some((other) => other !== picture && middle >= other.x && middle <= other.x + other.width && bottom + 0.1 >= other.y && bottom + 0.1 <= other.y + other.height);
      if (below) continue;
      const floorAt = (x: number): number | null => {
        const ground = this.sim.groundBelow(x, bottom - FOG_FLOOR_PROBE, FOG_FLOOR_PROBE);
        return ground === null ? null : toPx(ground);
      };
      let i = 0;
      for (let x = picture.x; x < picture.x + picture.width; x += step, i += 1) {
        const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
        // 왼쪽 반쪽은 왼쪽 끝을, 오른쪽 반쪽은 오른쪽 끝을 x에 둔다
        const edge = side < 0 ? x : Math.min(x + width, picture.x + picture.width);
        const floor = floorAt(Math.min(x + width / 2, picture.x + picture.width - 0.1));
        if (floor !== null) tiles.push({ x: toPx(edge), floor, side });
      }
    }
    return tiles;
  }

  /** 토리를 발밑 자리 근처의 땅 위로 옮긴다. 설 땅이 없으면 옮기지 않는다 */
  private moveToriTo(feet: Point): void {
    const spot = standSpot(this.sim.roomData, feet, mapStandBody(this.session.config));
    if (spot) this.sim.enterRoom(this.sim.roomData, this.torsoAt(spot));
  }

  private torsoAt(spot: Point): Point {
    return { x: spot.x, y: spot.y - standDistance(this.session.config.torso) };
  }

  /** 지도를 연다(M). 디버그 키가 켜져 있으면 전체 맵 보기다. 맵 보기가 열려 있는 동안 이 장면은 멈추고, 그동안 누른 키는 닫을 때 버린다. */
  private openMap(): void {
    if (this.mapOpen) return;
    this.mapOpen = true;
    this.reader.clear();
    this.hud.setMapOpen(true);
    const start = roomByNumber(DEFAULT_ROOM);
    const { state } = this.sim;
    // 디버그 키가 꺼져 있으면 플레이어 지도다. 지금 방 한 장에 다녀간 그림과 본 적 있는 문과 덤불만 그린다(PLAN 2.10)
    const player = this.session.debug ? null : { pictures: [...state.mapSeen.pictures], marks: [...state.mapSeen.marks] };
    const rooms = player ? [this.sim.roomData] : [start, ...ROOMS.filter((room) => room !== start)];
    const data: MapSceneData = {
      rooms,
      player,
      opened: [...state.talkedTo, ...state.wallsOpened, ...this.sim.keys.doors.filter(({ closed }) => !closed).map(({ data }) => data.id)],
      current: { room: this.sim.roomData.number, torso: { ...this.sim.tori.position } },
      checkpoint: { room: this.sim.checkpoint.timeline.room, scene: this.sim.savedScene },
      weapons: {
        lying: rooms.flatMap((room) => groundWeapons(room, state).map(({ kind, x, y }) => ({ room: room.number, kind, at: { x, y } }))),
        held: state.weapon,
      },
      body: mapStandBody(this.session.config),
      teleport: (room, spot) => this.teleport(room, spot),
      skipToScene: (room, scene) => this.skipToScene(room, scene),
      notify: (message) => this.hud.notify(message),
    };
    this.soundPlayer.pause(true);
    this.musicPlayer.pause(true);
    this.scene.launch('Map', data);
    this.scene.pause();
  }

  private closeMap(): void {
    if (!this.mapOpen) return;
    this.mapOpen = false;
    this.scene.stop('Map');
    this.scene.resume();
    this.reader.clear();
    this.hud.setMapOpen(false);
    this.soundPlayer.pause(this.paused);
    this.musicPlayer.pause(this.paused);
  }

  /**
   * 전체 맵 보기에서 누른 자리로 토리를 옮긴다. 걸어서 그 방에 들어선 것처럼 방을 다시 만들고(카메라 범위, 끊기는 선, 앞에 그리는 구조물),
   * 장면 전환의 어두워지는 연출은 건너뛴다. 꼬리와 체크포인트는 그대로다. 옮긴 자리는 주소의 at에 맵 그림의 이름과 그 그림 안의 자리로 남겨,
   * 새로고침하면 같은 자리에서 시작한다(config/share.ts의 withAt). 처음부터, 첫 화면으로, 숫자 키의 방 이동을 고르면 지운다(clearAddress).
   */
  private teleport(room: number, spot: Point): void {
    const data = findRoom(room);
    if (!data) return;
    this.closeMap();
    this.session.room = room;
    this.sim.enterRoom(data, this.torsoAt(spot));
    this.setPaused(false);
    this.showStatus();
    history.replaceState(history.state, '', withAt(location.href, data, spot));
  }

  /**
   * 전체 맵 보기에서 장면 번호를 누르면 그 장면으로 건너뛴다(PLAN 10절 묶음 카). 순간이동과 달리 상태를 그 장면에 걸어서 왔을 때의 것으로
   * 맞춘다(회귀 횟수, 남은 꼬리, 지난 저장 지점, 연 문). 주소에는 scene으로 남겨, 새로고침하면 같은 장면에서 시작한다(config/share.ts의 withScene).
   */
  private skipToScene(room: number, scene: number): void {
    const data = findRoom(room);
    if (!data) return;
    this.closeMap();
    if (this.sim.roomData !== data) this.sim.enterRoom(data);
    if (!this.sim.skipToScene(scene)) return;
    this.session.room = room;
    this.setPaused(false);
    this.showStatus();
    history.replaceState(history.state, '', withScene(location.href, scene));
  }

  /** 주소에서 순간이동한 자리와 건너뛴 장면을 지운다(2026-12-05 사용자 지시, config/share.ts의 withoutAt). 바뀔 것이 없으면 주소를 건드리지 않는다. */
  private clearAddress(): void {
    const next = withoutAt(location.href, this.session.room);
    if (next !== location.href) history.replaceState(history.state, '', next);
  }

  private goToRoom(room: number): void {
    if (!hasRoom(room)) {
      this.notifyMissing(room);
      return;
    }
    this.session.room = room;
    this.sim.enterRoom(roomByNumber(room));
    this.setPaused(false);
    this.showStatus();
    this.clearAddress();
  }

  private notifyMissing(room: number): void {
    this.hud.notify(`방 ${room}은 아직 없습니다.`);
  }

  private usesRelativeCursor(): boolean {
    return this.session.scheme === 'A' && this.session.config.mouse.relative;
  }

  private wantsPointerLock(): boolean {
    return this.usesRelativeCursor() && !this.paused && !this.mapOpen;
  }

  private rebuildViews(): void {
    this.roomView?.destroy();
    this.duelView?.destroy();
    this.caterpillarView?.destroy();
    this.arenaView?.destroy();
    this.arenaFrame?.destroy();
    this.eventView?.destroy();
    this.hazardView?.destroy();
    this.guardView?.destroy();
    this.lidLightView?.destroy();
    this.receptionView?.destroy();
    this.scarecrowView?.destroy();
    this.breakableView?.destroy();
    this.hintView?.destroy();
    this.soulView?.destroy();
    this.bridgeView?.destroy();
    this.fallView = null;
    this.recallView?.destroy();
    this.toriView?.destroy();
    this.overlay?.destroy();
    const { backdrop } = this.session.config.view;
    this.loadBackdrops(backdrop);
    this.roomView = new RoomView(this, this.sim, backdrop, this.session.config.look.detail, this.session.config);
    this.duelView = new DuelView(this, this.sim, this.session.config, this.roomView.silhouette);
    this.caterpillarView = new CaterpillarView(this, this.sim, this.session.config);
    this.arenaView = new ArenaView(this, this.sim, this.session.config, backdrop);
    this.arenaFrame = new ArenaFrame(this, this.arenaPicture, this.sim.bossDuel?.data ?? null);
    this.eventView = new EventView(this, this.sim, this.session.config, this.roomView.silhouette);
    this.hazardView = new HazardView(this, this.sim, this.session.config);
    this.breakableView = new BreakableView(this, this.sim, this.session.config);
    this.scarecrowView = new ScarecrowView(this, this.sim, this.session.config);
    this.receptionView = new ReceptionView(this, this.sim, this.session.config);
    this.guardView = new GuardView(this, this.sim, this.session.config, () => this.toriView?.frameTailTip() ?? null);
    this.lidLightView = new LidLightView(this, this.sim, this.session.config);
    // 배경 그림이 없는 자리는 검게 둔다(PLAN 9.1). 그림이 없는 방은 게임의 기본 배경색 그대로다.
    this.cameras.main.setBackgroundColor(this.roomView.silhouette ? '#000000' : 'rgba(0,0,0,0)');
    this.toriView = new ToriView(this, this.sim, this.session.config);
    this.recallView = new RecallView(this, this.sim, this.session.config, this.toriView, (name) => this.soundPlayer.play(name));
    this.hintView = new HintView(this, this.sim, () => this.reader.moveSlot);
    this.soulView = new SoulView(this, this.sim, this.session.config);
    this.bridgeView = backdrop ? new BridgeView(this, this.sim, this.session.config) : undefined;
    this.overlay = new TailOverlay(this, this.sim);
    this.follow.enterRoom(this.sim.roomData);
    this.viewAreas = viewAreas(this.sim.roomData);
    this.standY = this.sim.toriLook().torso.y;
    this.sceneChange.reset(this.sim.roomData.sceneCuts ?? [], this.sim.toriLook().torso);
    this.darkness.setAlpha(0);
    this.drawnGeneration = this.sim.generation;
    this.drawnBackdrop = backdrop;
  }

  /**
   * 지금 방의 배경 그림만 남기고, 아직 없는 그림을 불러온다(PLAN 9.1). 다 불러오면 그림을 다시 그린다.
   * 이전 방의 화면 물체를 지운 뒤에 부른다. 지운 그림을 쓰는 물체가 남지 않게 하려는 것이다.
   */
  private loadBackdrops(backdrop: boolean): void {
    const room = this.sim.roomData;
    releaseBackdrops(this, room);
    if (!backdrop || queueBackdrops(this, room) === 0) return;
    this.load.once(Phaser.Loader.Events.COMPLETE, () => {
      // 불러오는 사이에 다른 방으로 옮겼으면 그 방이 자기 그림을 부른다
      if (this.sim.roomData === room) this.drawnGeneration = -1;
    });
    this.load.start();
  }

  private showStatus(): void {
    const { scheme, room } = this.session;
    this.shownDash = this.sim.dashUnlocked;
    this.shownBite = this.sim.canBite;
    this.hud.setStatus(__BUILD_VERSION__, scheme, room, this.shownDash, this.shownBite);
  }

  /** 첫 화면으로 나갈 때. Phaser 물체는 씬이 스스로 지운다. */
  private cleanUp(): void {
    this.introCaption?.destroy();
    this.introCaption = null;
    this.introWake?.reset();
    this.introWake = null;
    this.cutscene?.remove();
    this.cutscene = null;
    this.rewindScene?.fadeTick(0.05);
    this.rewindScene?.finish();
    this.rewindScene = null;
    this.rewindCaption?.finish();
    this.rewindCaption = null;
    this.gift = null;
    this.crisisCaption?.destroy();
    this.crisisCaption = null;
    this.tape?.destroy();
    this.tape = null;
    this.recallSound?.destroy();
    this.recallSound = null;
    this.bridgeLook?.caption.destroy();
    this.bridgeLook = null;
    this.fangLook = null;
    this.areaTitle?.view.finish();
    this.areaTitle = null;
    this.selfTalk.clear();
    // 멈춘 채 첫 화면으로 나가도 다음 판에서 다시 멈출 수 있게 푼다
    thaw();
    this.trapScene?.destroy();
    this.trapScene = null;
    this.naruBomb?.graphics?.destroy();
    this.naruBomb = null;
    this.bombDoorWasClosed = null;
    // 그리기 직전에 자리를 고치는 것들의 듣기를 거둔다
    this.factoryFog?.destroy();
    this.factoryFog = null;
    this.villageLeaves?.destroy();
    this.villageLeaves = null;
    this.game.events.off('postrender', this.recordFrame);
    this.pastFrames = [];
    this.roomView?.destroy();
    this.roomView = undefined;
    this.tailTip?.destroy();
    this.tailTip = null;
    this.tailTipFall = null;
    // 이때는 Phaser가 카메라를 이미 치워 this.cameras.main이 없다. 당긴 화면은 create()가 되돌린다(known-issues 189번)
    this.introZoom = null;
    if (this.mapOpen) this.scene.stop('Map');
    this.mapOpen = false;
    window.removeEventListener('pagehide', this.onPageHide);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.log.leave({ kind: 'title' });
    this.reader.dispose();
    this.soundPlayer.destroy();
    this.musicPlayer.destroy();
    this.entranceView.destroy();
    this.revealView.destroy();
    this.panel.destroy();
    this.hud.destroy();
    this.sim.free();
    this.roomView = undefined;
    this.duelView = undefined;
    this.arenaView = undefined;
    this.arenaFrame = undefined;
    this.eventView = undefined;
    this.hazardView = undefined;
    this.guardView = undefined;
    this.lidLightView = undefined;
    this.receptionView = undefined;
    this.breakableView = undefined;
    this.toriView = undefined;
    this.recallView = undefined;
    this.overlay = undefined;
  }
}

/** 설 자리를 찾는 몸(rooms/mapSheet.ts). 튜닝 패널에서 바꾼 몸의 치수를 따른다. */
function mapStandBody(config: GameConfig): StandBody {
  return standBody(config.torso, MAP_VIEW.stand, { width: WALL_WIDTH, height: config.duel.wallHeight });
}
