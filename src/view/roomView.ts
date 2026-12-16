import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import type { TalkerRole } from '../config/dialogue';
import { SIDE_DOOR } from '../config/entranceLook';
import { toPx } from '../physics/world';
import { SPIKE_SINK } from '../rooms/pits';
import type { BoxData, DecorData, DoorData, LiftData, NpcData, Point, RoomData, Surface, TalkerData, TerrainData } from '../rooms/rooms';
import type { LooseKey } from '../sim/keys';
import type { Simulation } from '../sim/simulation';
import { grateLidPaints } from '../art/grate';
import { DOORWAY_PICTURE, GATE_PICTURE, PICTURE_PX_PER_M } from '../art/propPictures';
import { stoneWallPaints } from '../art/stoneWall';
import type { Paint } from '../tori/paint';
import { drawBackdrops, hasBackdrops, shadeColor, SILHOUETTE } from './backdrops';
import { NaruTalkView, drawsNaruTalk } from './naruTalk';
import { ParallaxView } from './parallax';
import { PropSurface } from './propSurface';
import { PLATFORM_PICTURE } from '../art/propPictures';
import { placePlatform, platformArtReady, topEdgeOf } from './platformArt';
import { drawEdgeProps, drawSeamShades, keyOf } from './edgePropsView';
import { glowTexture } from './guardView';
import { HoistArt, hoistArtReady } from './hoistArt';
import { LiftArt, liftArtReady } from './liftArt';
import { ART_PX_PER_M, ROCK_ART, ROCK_FRONT_ART, ROCK_FRONT_AT, ROCK_SINK, ROCK_TINT } from './weaponArt';

/** 도형 색(자리값) */
const SURFACE_COLORS: Record<Surface, number> = { normal: 0x3b4652, slippery: 0x6f9fb8 };
const BOX_COLORS = [0xb98a5a, 0xa87c50, 0xc79a6b];
/** 꼬리로 들 수 있는 물건 */
const GRABBABLE_COLOR = 0xf2c14e;
/** 그림이 정해진 물건(BoxData.look) */
const LOOK_COLORS: Record<NonNullable<BoxData['look']>, number> = { fruit: 0xd8604a, junk: 0x7f8c99 };
/** 친구 NPC 자리와 나무 */
/**
 * 인물의 자리표시 색. 배경 그림의 초록 안개와 어두운 실루엣 어디에서나 구분되게 초록을 피한 밝은 색에 어두운 테를 두른다(PLAN 10절 묶음 바).
 * 토리(초록), 상대(보라)와 갈리고, 대화하는 인물끼리도 역할마다 색이 다르다. 인물 그림이 오면 그림으로 바꾼다(PLAN 10절 묶음 더).
 */
const NPC_COLORS = { body: 0xe0957a, head: 0xeeb096, eye: 0x20262d };
/** 대화하는 인물의 역할마다의 색. 보스와 같은 인물은 하늘색, 경기 진행자는 모래색이다. */
const EYE_COLOR = 0x20262d;
/**
 * 대화하는 인물의 자리표시 색. 진행자는 어두운 접수에 서 있어 그늘진 색으로 칠한다(2026-12-16). 밝은 베이지색 인형은 그림으로 바꾼 거치대와 문 사이에서
 * 혼자 튀었다. 생김새는 아직 정해지지 않아 모양은 그대로다.
 */
const TALKER_COLORS: Record<TalkerRole, { body: number; head: number; eye: number }> = {
  boss: { body: 0x7fa8d8, head: 0xa3c2e6, eye: EYE_COLOR },
  host: { body: 0x3a3029, head: 0x4a3d33, eye: 0xf2cf9c },
};
/** 인물 둘레의 어두운 테(색과 두께 m) */
const FIGURE_EDGE = { color: 0x14110f, width: 0.03 };
const TREE_COLORS = { trunk: 0x6b5240, leaves: 0x3f6b4a };
const BRANCH_COLOR = 0x9a6b42;
const DOOR_COLORS = { panel: 0x6b5240, frame: 0x45352a };
/**
 * 그림에 길이 없어 개발 쪽이 임시로 놓은 땅(TerrainData.look 'temporary')의 무늬. 공사장 가림막처럼 주황 바탕에 밝은 빗금을 넣고
 * 어두운 테를 둘러, 그림이 없는 검은 자리와 배경 그림 위 어디서나 보이고 임시라는 것이 드러나게 한다(2026-12-03 사용자 지시).
 * 처음에는 배경에 맞춘 실루엣 색으로 칠해 검은 자리에서 보이지 않았다(known-issues 53번). 주황은 토리(초록), 상대(보라),
 * 대화하는 인물과 갈린다. 빗금은 방 좌표에 맞춰 긋기 때문에 이웃한 조각끼리 이어진다. 길이는 m, 테 두께는 px이다.
 */
const TEMPORARY = { fill: 0xe8772e, stripe: 0xf7e3c4, edge: 0x3a1c08, stripeWidth: 0.12, period: 0.3, edgeWidth: 2 };
/** 배경 그림이 깔렸을 때의 색. 땅, 문, 나무를 어두운 실루엣으로 바꾼다(PLAN 10절 묶음 마). */
const SILHOUETTE_SURFACE: Record<Surface, number> = { normal: SILHOUETTE.ground, slippery: SILHOUETTE.slippery };
const SILHOUETTE_DOOR = { panel: SILHOUETTE.panel, frame: SILHOUETTE.frame };
const BUBBLE_COLOR = 0xe8ecf0;
/**
 * 열쇠의 자리표시 그림(PLAN 2.4). 카드키 그림을 불러오지 못했을 때 금색 고리와 자루로 그린다. 배경의 초록과 어두운 실루엣 어디서나 보이게
 * 밝은 금색에 어두운 테를 두른다. 크기는 m다. 바닥에 놓인 것으로 그린다.
 */
const KEY_LOOK = { fill: 0xf2c14e, edge: 0x3a2a08, ring: 0.13, hole: 0.055, shaft: 0.34, thick: 0.07 };
/** 열쇠 문의 색. 말을 걸어 여는 문과 갈리게 금색 띠를 두른다. */
const KEY_DOOR_COLORS = { panel: 0x5a4a3a, frame: 0x2e241b, band: 0xf2c14e };
/**
 * 열쇠 문에 걸린 자물쇠(m). 두 띠 사이, 토리의 눈높이에 그린다. 놓인 열쇠와 같은 금색과 테라서 그 열쇠로 여는 문이라는 것이 보인다.
 * 2026-12-08에 기획 담당이 #9로 그냥 지나가진다고 적어서, 길이 막힌 까닭이 화면에서 읽히게 넣었다. 문이 열리면 문과 함께 사라진다.
 * bottom은 몸통의 아래 끝이 바닥에서 뜬 높이, shackle은 고리의 반지름, bar는 고리의 굵기, hole은 열쇠 구멍의 반지름, edge는 테의 두께다.
 * 몸통은 문(0.3m)보다 넓어 문 앞에 걸린 것으로 보이고, 고리의 위 끝(바닥 위 1.45m)은 위쪽 띠(1.55m부터) 밑에 든다.
 */
const PADLOCK = { width: 0.4, height: 0.3, bottom: 0.98, shackle: 0.11, bar: 0.06, hole: 0.05, edge: 0.025, shade: 0xc9952f };

/**
 * 리프트의 겉모습(새 계획 7.4). 줄 둘에 매달린 철판이다. 세로 통로 그림의 어두운 녹회색 철골에 맞춰, 판은 위가 밝고 아래로 어두워지는
 * 녹슨 쇠로 칠하고 윗면에 빛을 받은 가는 선을 긋는다. 판 위의 대갈못과 줄을 거는 고리로 철판인 것이 읽히게 한다. 줄은 판 양 끝에서 inset(m)
 * 안쪽에 걸고, 줄 위 끝은 윗발판(159:69) 밑면에 단 도르래 틀(pulley)에 묶는다. 크기는 m, 선 굵기는 px이다. 그림이 오면 바꾼다.
 */
const LIFT_LOOK = {
  top: 0x5d6b63,
  bottom: 0x1e2522,
  shine: 0xa9bbb1,
  underside: 0x050605,
  rivet: 0x8b9a92,
  rivetEvery: 0.38,
  rivetRadius: 0.025,
  rope: 0x161c1a,
  ropeShine: 0x7c8d85,
  ropeWidth: 3,
  inset: 0.32,
  hook: 0.12,
  pulley: { width: 0.22, height: 0.1, color: 0x101412 },
};

/** 대화하는 인물의 자리표시 그림의 치수(m, 자리값) */
const TALKER_SIZE = { width: 0.5, height: 1.1, head: 0.2 };
/** 말풍선이 인물의 머리 위로 떠 있는 높이(m) */
const BUBBLE_GAP = 0.25;

/** 움직임을 가늠하게 하는 배경 눈금. 1m마다 가는 선, 5m마다 진한 선이다. */
const GRID_COLOR = 0x8b97a5;
const GRID_ALPHA = { minor: 0.08, major: 0.2 };
const GRID_MAJOR_EVERY = 5;

/** 경기 진행자가 비켜서는 모습. seconds 동안 x(m)만큼 옆으로, up(m)만큼 위로(뒤로 물러서는 것처럼) 가고 fade만큼 어두워진다. 자리값이다 */
const HOST_ASIDE = { seconds: 0.6, x: 0.25, up: 0.18, fade: 0.35 };
/**
 * #9 입구의 잠긴 문과 카드키 그림(2026-12-16 연출 담당, assets/props/key-door-*.png, keycard.png). 문은 닫힌 그림(붉은 불)과 열린 그림(초록 불, 문짝 없음)을
 * 같은 판에 맞춰 잘랐다. doorway는 그림의 문 구멍 가운데의 가로 비율, floor는 바닥 판 윗면의 세로 비율, height는 그림 전체의 키(m)다.
 * 판정은 예전 문(위층 복도 꼭대기까지 막는 벽)을 그대로 쓴다. 그래서 문틀 위에는 잠긴 동안 쇠문을 천장까지 이어 세운다(KEY_DOOR_GATE)
 */
const KEY_DOOR_ART = { closed: 'key-door-closed', open: 'key-door-open', doorway: 0.502, floor: 0.967, height: 3.3, openDepth: 30 };
/**
 * 잠긴 문의 문틀 위를 천장까지 막는 쇠문(2026-12-16 플레이테스트). 문은 천장까지 막는데 그림은 문틀에서 끝나서, 문 꼭대기 높이의 왼쪽 발판에서 문 위로
 * 넘어갈 수 있을 것처럼 보였다. 결투장 문(GATE_PICTURE)을 위로 이어 붙이고, 열쇠로 문이 열리면 위로 걷힌다. 그 뒤에는 발판에서 문 위로 넘어
 * 복도에 내려설 수 있다. bottom은 바닥에서 쇠문 아래 끝까지(m, 문틀 뒤에 가린다), step은 이어 붙이는 간격(그림 px), openSeconds는 걷히는 시간이다
 */
const KEY_DOOR_GATE = { bottom: 2.85, count: 2, step: 789, openSeconds: 0.6, tint: 0xc4ccc9 };
/** 새 층 그림을 예전 자리에 늘려 맞춰 예전 그림의 발판이 사라진 맵 그림(2026-12-16) */
const REDRAWN_PICTURES: readonly string[] = ['gi-shaft'];
/** 나루가 폭탄으로 부수는 문과 함께 사라지는 맵 끝 구조물 */
const BOMB_DOOR = { talker: 'scene-4-boss', prop: 'edge-pillar' };
/**
 * 카드키 그림. width는 그림 판의 폭(m)이고, 기울게 그려진 카드를 level(rad)만큼 돌려 수평으로 맞춘 카드의 폭과 높이가 size(m)다.
 * 상대의 몸에서 튀어나와 돌면서 떨어지고(sim/keys.ts), 마지막 flattenTurn(rad)을 도는 동안 위아래가 lie배로 눌려 바닥에 누운 모습이 된다.
 * 누우면 아랫변이 발이 닿는 줄보다 sink(m) 아래에 온다. 바닥 윗면이 보이는 그림이라, 줄 위에 세우면 서 있는 카드로 보인다.
 * 처음에는(2026-12-16 연출 담당) 바닥 위 0.65m에 떠서 오르내렸고, 같은 날 개발 담당이 바닥에 떨어지게 바꿨다.
 */
const KEYCARD_ART = { file: 'keycard', width: 0.7, level: 0.127, size: { x: 0.69, y: 0.385 }, lie: 0.6, flattenTurn: Math.PI / 2, sink: 0.08 };
/**
 * 바닥에 놓인 카드키 둘레에 번지는 빛. 카드 그림의 켜진 초록 불과 같은 색이다. 바닥과 리프트의 기둥이 카드와 비슷하게 어두워, 움직이지 않으면
 * 지나치기 쉬웠다(안개가 깔린 왼쪽 끝에서는 거의 보이지 않았다). 크기는 m이고, 놓인 뒤 inSeconds 동안 켜져 1초에 hz번 alpha의 두 값 사이를 오간다.
 */
const KEYCARD_GLOW = { color: 0xa8ff5a, width: 1.5, height: 0.62, alpha: { low: 0.22, high: 0.5 }, hz: 0.6, inSeconds: 0.5 };
/** keycard는 폐품공장의 안개(view/factoryFog.ts의 880)보다 앞이다. 이긴 뒤 바닥에 깔리는 안개가 바닥에 놓인 카드키를 흐리게 덮었다(2026-12-16) */
const DEPTH = { grid: -20, decor: -15, hole: -10.8, terrain: -10, grate: -8.5, lift: -9, talker: -8, door: -6, branch: -5, box: 5, bubble: 45, keycard: 881 };

interface Keycard {
  readonly card: Phaser.GameObjects.Container;
  readonly glow: Phaser.GameObjects.Image;
  lit: number;
}

/** 지형, 물건, 대화하는 인물과 문을 그린다. 방을 다시 만들면 새로 만든다. */
export class RoomView {
  private readonly sim: Simulation;
  private readonly still: Phaser.GameObjects.GameObject[];
  /** 보스전 결투장의 옆문. 싸움터 양옆을 철골이 막는 동안(view/arenaFrame.ts)에는 철골 뒤로 반쯤 걸치므로 감춘다 */
  private readonly sideDoors: Phaser.GameObjects.Image[];
  private readonly boxes: (Phaser.GameObjects.Rectangle | Phaser.GameObjects.Ellipse)[];
  /** 인물마다의 문. 문이 없는 인물은 null이다. */
  private readonly doors: (Phaser.GameObjects.Graphics | null)[];
  /** 경기 진행자와 그 그림, 비켜선 정도(0~1) */
  private readonly host: Simulation['talkers'][number] | null;
  private readonly hostFigure: Phaser.GameObjects.Graphics | null;
  private hostAside = 0;
  private readonly bubble: Phaser.GameObjects.Graphics;
  /** 결투가 시작되면 사라지는 땅(TerrainData.vanishWith). 결투 중에는 숨긴다. */
  private readonly vanishing: Phaser.GameObjects.Graphics;
  /** 쇠 발판 그림으로 그린 임시 발판. vanishing이면 결투에서 발판이 사라질 때 함께 숨긴다 */
  private readonly platforms: { image: Phaser.GameObjects.Image; vanishing: boolean }[];
  /** 열쇠 문마다의 그림 */
  private readonly keyDoors: Phaser.GameObjects.Graphics[];
  /** 열쇠 문마다의 연출 담당 그림(닫힘, 열림). 그림이 없으면 null이고 예전 그림을 쓴다 */
  private readonly keyDoorArts: ({ closed: Phaser.GameObjects.Image; open: Phaser.GameObjects.Image } | null)[];
  /** 열쇠 문마다 문틀 위의 쇠문과 걷힌 정도(0~1). 처음 그릴 때 이미 열려 있으면 걷힌 채다 */
  private readonly keyDoorGates: { images: Phaser.GameObjects.Image[]; opened: number | null }[];
  /** 문이 열렸어도 아직 그려 둘 인물의 문(폭탄으로 부수기 전, 2026-12-16 연출 담당) */
  readonly heldDoors = new Set<string>();
  /** 나온 카드키의 그림과 그 밑에 번지는 빛. 카드는 수평으로 맞춘 그림을 담은 채로 돌리고 누른다. lit은 빛이 켜진 정도(0~1)다 */
  private readonly keycards = new Map<string, Keycard>();
  /** 놓인 열쇠. 프레임마다 다시 그린다. */
  private readonly keyItems: Phaser.GameObjects.Graphics;
  /** 리프트마다의 판 그림(자리만 옮긴다)과, 판이 움직이면 다시 긋는 줄 */
  private readonly liftPlates: Phaser.GameObjects.Graphics[];
  private readonly liftRopes: Phaser.GameObjects.Graphics;
  private readonly liftArts: (LiftArt | HoistArt)[];
  private liftDrawnAt: number[] = [];
  /** 코드로 그리는 땅(격자 뚜껑 'grate', 돌담 'stonewall')마다의 캔버스와 그림. 가만히 있으므로 한 번 칠한 뒤 다시 칠하지 않는다 */
  private readonly grates: { surface: PropSurface; center: Point; paints: () => Paint[]; stamp: string }[];
  private readonly rocks: Phaser.GameObjects.Image[];
  private readonly edgeProps: Phaser.GameObjects.Image[];
  private readonly seamShades: Phaser.GameObjects.Graphics | null;
  private readonly detail: number;
  private time = 0;
  private readonly backdrops: Phaser.GameObjects.Image[];
  /** 패럴랙스 배경의 먼 층. 배경 그림을 끄면 없다. */
  private readonly parallax: ParallaxView | null;
  /** 말을 거는 나루의 그림(view/naruTalk.ts)과, 그림을 끌 때 대신 보이는 자리표시 */
  private readonly naruTalk: NaruTalkView;
  private readonly naruStandIn: Phaser.GameObjects.Graphics;
  private shade = -1;
  private shadeBehind = -1;
  /** 배경 그림을 깔아 땅과 벽을 실루엣 색으로 그렸는지. 결투장 벽과 대본 사건의 발판도 이것을 따른다. */
  readonly silhouette: boolean;

  /** backdrop이 거짓이면(튜닝 패널에서 끄면) 배경 그림 없이 도형만 그린다. detail은 코드로 그린 그림의 해상도(설정의 look.detail)다 */
  constructor(scene: Phaser.Scene, sim: Simulation, backdrop: boolean, detail = 2, config?: GameConfig) {
    this.sim = sim;
    this.detail = detail;
    const { roomData } = sim;
    this.parallax = backdrop ? new ParallaxView(scene, roomData) : null;
    // 맵 그림의 끝이 끊기는 자리의 구조물(2026-12-16 연출 담당, config/edgeProps.ts)
    this.edgeProps = backdrop ? drawEdgeProps(scene, roomData) : [];
    this.seamShades = backdrop ? drawSeamShades(scene, roomData) : null;
    this.backdrops = backdrop ? [...drawBackdrops(scene, roomData), ...this.parallax!.images] : [];
    // 그림을 방에 들어갈 때 불러오므로, 불러오는 동안에도 그림이 있는 방의 모습(검은 배경과 실루엣)으로 그린다
    this.silhouette = backdrop && hasBackdrops(roomData);
    const look = this.silhouette;
    // 임시 발판을 쇠 발판 그림으로 그리면(view/platformArt.ts) 빗금으로 칠하지 않는다
    const slab = config !== undefined && platformArtReady(scene, config);
    // 얇은 발판(두께 PLATFORM_MAX_THICK m 이하)만 바꾸고, 두꺼운 임시 땅(벽, 덩어리)은 그대로 빗금으로 칠한다
    // 두께는 윗변에 수직으로 잰다. 비탈진 발판도 얇으면 윗변을 따라 기울여 그린다
    const thin = ({ points }: TerrainData): boolean => topEdgeOf(points).thick <= PLATFORM_MAX_THICK;
    const plainTemporary = (terrain: TerrainData): boolean => !(slab && terrain.look === 'temporary' && thin(terrain));
    this.platforms = slab
      ? roomData.terrain
          .filter((terrain) => terrain.look === 'temporary' && thin(terrain))
          .map(({ points, vanishWith }) => {
            const { center, length, angle } = topEdgeOf(points);
            const image = placePlatform(scene.add.image(0, 0, PLATFORM_PICTURE.key).setDepth(DEPTH.terrain + 0.1), center, length, config, angle);
            return { image, vanishing: vanishWith !== undefined };
          })
      : [];
    // 2026-12-16 연출 담당: 새 층 그림을 늘려 맞춘 맵(세로 통로)은 예전 그림에 그려져 있던 발판이 없어 몬스터와 토리가 허공에 선다.
    // 그 그림 안에 든 '그려진 땅'의 윗변을 쇠 발판 그림으로 덮는다
    if (slab) {
      for (const picture of roomData.backdrops ?? []) {
        if (!REDRAWN_PICTURES.includes(picture.file)) continue;
        const [left, right, top, bottom] = [picture.x, picture.x + picture.width, picture.y, picture.y + picture.height];
        for (const terrain of roomData.terrain) {
          if (terrain.look !== 'picture') continue;
          const xs = terrain.points.map(({ x }) => x);
          const ys = terrain.points.map(({ y }) => y);
          const surface = Math.min(...ys);
          if (surface < top || surface > bottom - 0.3) continue;
          const from = Math.max(left, Math.min(...xs));
          const to = Math.min(right, Math.max(...xs));
          if (to - from < 0.3) continue;
          const image = placePlatform(scene.add.image(0, 0, PLATFORM_PICTURE.key).setDepth(DEPTH.terrain + 0.1), { x: (from + to) / 2, y: surface }, to - from, config);
          this.platforms.push({ image, vanishing: false });
        }
      }
    }
    this.still = [
      // 배경 그림이 있으면 눈금 대신 그림이 움직임을 가늠하게 한다
      ...(look ? [] : [drawGrid(scene, roomData)]),
      drawTerrain(scene, roomData.terrain.filter((terrain) => !terrain.vanishWith && plainTemporary(terrain)), look ? SILHOUETTE_SURFACE : SURFACE_COLORS, look),
      drawBranches(scene, roomData),
      // 경기 진행자는 비켜서므로, 그림이 있는 나루는 그림으로 바꿔 그리므로 아래에서 따로 그린다
      drawTalkers(scene, sim.talkers.filter(({ data }) => data.role !== 'host' && !drawsNaruTalk(scene, data)).map(({ data }) => data)),
      drawNpcs(scene, sim.npcs),
      drawDecor(scene, roomData.decor, look),
      drawHoles(scene, roomData),
      drawPits(scene, roomData),
    ];
    this.sideDoors = drawSideDoors(scene, roomData);
    this.boxes = sim.objects.map(({ width, height, data }, i) => {
      const color = data.look ? LOOK_COLORS[data.look] : data.grabbable ? GRABBABLE_COLOR : BOX_COLORS[i % BOX_COLORS.length];
      const shape =
        data.look === 'fruit'
          ? scene.add.ellipse(0, 0, toPx(width), toPx(height), color)
          : scene.add.rectangle(0, 0, toPx(width), toPx(height), color);
      if (data.look === 'junk') shape.setStrokeStyle(3, 0x4f5a66);
      return shape.setDepth(DEPTH.box);
    });
    // 경기 진행자는 무기를 다 맡기면 비켜서므로 따로 그려 옮긴다
    this.host = sim.talkers.find(({ data }) => data.role === 'host') ?? null;
    this.hostFigure = this.host ? drawTalkers(scene, [this.host.data]) : null;
    this.hostAside = this.host && !this.host.doorClosed ? 1 : 0;
    this.doors = sim.talkers.map(({ data }) => (data.door ? drawDoor(scene, data.door, look ? SILHOUETTE_DOOR : DOOR_COLORS) : null));
    const naru = sim.talkers.filter(({ data }) => drawsNaruTalk(scene, data)).map(({ data }) => data);
    this.naruTalk = new NaruTalkView(scene, sim, naru, DEPTH.talker);
    this.naruStandIn = drawTalkers(scene, naru).setVisible(false);
    this.bubble = scene.add.graphics().setDepth(DEPTH.bubble);
    this.vanishing = drawTerrain(scene, roomData.terrain.filter((terrain) => terrain.vanishWith && plainTemporary(terrain)), look ? SILHOUETTE_SURFACE : SURFACE_COLORS, look);
    this.keyDoors = sim.keys.doors.map(({ data }) => drawKeyDoor(scene, data));
    this.keyDoorArts = sim.keys.doors.map(({ data }) => {
      if (!scene.textures.exists(keyOf(KEY_DOOR_ART.closed)) || !scene.textures.exists(keyOf(KEY_DOOR_ART.open))) return null;
      const make = (file: string): Phaser.GameObjects.Image => {
        const image = scene.add.image(toPx(data.x), toPx(data.y), keyOf(file)).setOrigin(KEY_DOOR_ART.doorway, KEY_DOOR_ART.floor).setDepth(DEPTH.door);
        return image.setScale(toPx(KEY_DOOR_ART.height) / image.height);
      };
      // 열린 문틀은 토리보다 앞에 그려 토리가 문 안으로 지나가 보이게 한다(2026-12-16 연출 담당)
      return { closed: make(KEY_DOOR_ART.closed), open: make(KEY_DOOR_ART.open).setDepth(KEY_DOOR_ART.openDepth) };
    });
    this.keyDoorGates = sim.keys.doors.map(({ data }) => {
      if (!scene.textures.exists(GATE_PICTURE.key)) return { images: [], opened: null };
      const images = Array.from({ length: KEY_DOOR_GATE.count }, (_, i) =>
        scene.add
          .image(toPx(data.x), toPx(data.y - KEY_DOOR_GATE.bottom - (i * KEY_DOOR_GATE.step) / PICTURE_PX_PER_M), GATE_PICTURE.key)
          .setOrigin(GATE_PICTURE.foot.x / GATE_PICTURE.width, 1)
          .setScale(toPx(1) / PICTURE_PX_PER_M)
          .setTint(KEY_DOOR_GATE.tint)
          .setDepth(DEPTH.door - 0.1 - i * 0.01),
      );
      return { images, opened: null };
    });
    for (const item of sim.keys.items) {
      if (!scene.textures.exists(keyOf(KEYCARD_ART.file))) break;
      const image = scene.add.image(0, 0, keyOf(KEYCARD_ART.file)).setRotation(KEYCARD_ART.level);
      image.setScale(toPx(KEYCARD_ART.width) / image.width);
      const glow = scene.add.image(0, 0, glowTexture(scene)).setDepth(DEPTH.keycard - 0.1).setTint(KEYCARD_GLOW.color).setBlendMode('ADD').setVisible(false);
      glow.setDisplaySize(toPx(KEYCARD_GLOW.width), toPx(KEYCARD_GLOW.height));
      this.keycards.set(item.id, { card: scene.add.container(0, 0, [image]).setDepth(DEPTH.keycard).setVisible(false), glow, lit: 0 });
    }
    this.keyItems = scene.add.graphics().setDepth(DEPTH.box);
    this.liftRopes = scene.add.graphics().setDepth(DEPTH.lift);
    this.liftPlates = sim.lifts.items.map(({ data }) => drawLiftPlate(scene, data));
    // 엘리베이터 그림(2026-12-16 연출 담당, view/liftArt.ts). 그림이 있으면 코드로 그린 판과 줄 대신 쓴다.
    // 바닥의 격자 뚜껑을 밀고 올라오는 승강기(LiftData.mouth)는 뚜껑 두 짝까지 함께 그린다(view/hoistArt.ts)
    const hatches = new Set<TerrainData>();
    this.liftArts =
      liftArtReady(scene) && hoistArtReady(scene)
        ? sim.lifts.items.map(({ data }) => {
            const { mouth } = data;
            const lid = mouth && roomData.terrain.find(({ look, points }) => look === 'grate' && Math.abs(Math.min(...points.map(({ x }) => x)) - mouth.left) < 1e-6);
            if (!mouth || !lid) return new LiftArt(scene, data);
            hatches.add(lid);
            return new HoistArt(scene, data, mouth, Math.max(...lid.points.map(({ y }) => y)) - data.high);
          })
        : [];
    if (this.liftArts.length > 0) {
      for (const plate of this.liftPlates) plate.setVisible(false);
      this.liftRopes.setVisible(false);
    }
    this.grates = roomData.terrain.flatMap((piece) => {
      const { points, look } = piece;
      if ((look !== 'grate' && look !== 'stonewall') || hatches.has(piece)) return [];
      const xs = points.map(({ x }) => x);
      const ys = points.map(({ y }) => y);
      const [left, top] = [Math.min(...xs), Math.min(...ys)];
      const [width, thick] = [Math.max(...xs) - left, Math.max(...ys) - top];
      const paints = (): Paint[] =>
        look === 'grate' ? grateLidPaints({ left, top, width, thick }) : stoneWallPaints({ left, top, width, height: thick });
      // 캔버스는 그림의 긴 변에 둘레(뚜껑의 경첩, 돌담의 풀과 굴러 내린 돌)를 더한 정사각형이다
      const size = Math.max(width, thick) + (look === 'grate' ? 0.2 : 0.4);
      return [{ surface: new PropSurface(scene, size, DEPTH.grate), center: { x: left + width / 2, y: top + thick / 2 }, paints, stamp: look }];
    });
    // 바위 그림의 땅(look 'rock', 2026-12-16 연출 담당). 그림을 땅의 오른쪽 아래 끝에 붙여 1m가 ART_PX_PER_M px인 크기로 그린다
    this.rocks = roomData.terrain.flatMap(({ points, look }) => {
      if (look !== 'rock' || !scene.textures.exists(ROCK_ART.key)) return [];
      const right = Math.max(...points.map(({ x }) => x));
      const bottom = Math.max(...points.map(({ y }) => y));
      const scale = toPx(1) / ART_PX_PER_M;
      const rock = scene.add
        .image(toPx(right), toPx(bottom + ROCK_SINK), ROCK_ART.key)
        .setOrigin(ROCK_ART.hold.x / ROCK_ART.width, ROCK_ART.hold.y / ROCK_ART.height)
        .setScale(scale)
        .setTint(ROCK_TINT)
        .setDepth(DEPTH.grate);
      // 배경의 큰 바위 조각을 제자리에 바위보다 앞에 얹는다. 배경 밝기(view.backdropShade)를 마을 그림과 함께 받는다(2026-12-16 연출 담당)
      const picture = roomData.backdrops?.find(({ file }) => file === ROCK_FRONT_AT.picture);
      if (!backdrop || !picture || !scene.textures.exists(ROCK_FRONT_ART.key)) return [rock];
      const front = scene.add
        .image(toPx(picture.x + ROCK_FRONT_AT.x / ROCK_FRONT_AT.pxPerM), toPx(picture.y + ROCK_FRONT_AT.y / ROCK_FRONT_AT.pxPerM), ROCK_FRONT_ART.key)
        .setOrigin(0, 0)
        .setScale(toPx(1) / ROCK_FRONT_AT.pxPerM)
        .setDepth(DEPTH.grate + 0.1);
      this.backdrops.push(front);
      return [rock, front];
    });
  }

  /**
   * shade는 배경 그림의 밝기(설정의 view.backdropShade)다. config가 있으면 패럴랙스 배경의 먼 층을 그 설정에 맞춘다.
   * still은 토리가 화면을 고정해 두고 보는 자리(보스전 결투장)에 있는지다(view/parallax.ts). 그때는 그 자리의 먼 층만 더 밝게 둔다(view.arenaShade)
   */
  update(shade: number, dt = 0, config?: GameConfig, still = false): void {
    this.time += dt;
    for (const door of this.sideDoors) door.setVisible(!still);
    if (config) {
      this.parallax?.update(config, still);
      this.naruStandIn.setVisible(!this.naruTalk.update(dt, config));
    }
    const behind = still && config ? config.view.arenaShade : shade;
    if (shade !== this.shade || behind !== this.shadeBehind) {
      this.shade = shade;
      this.shadeBehind = behind;
      for (const image of this.backdrops) image.setTint(shadeColor(shade));
      for (const image of this.parallax?.stage ?? []) image.setTint(shadeColor(behind));
    }
    this.sim.objects.forEach(({ body }, i) => {
      const { x, y, angle } = this.sim.poseOf(body);
      this.boxes[i].setPosition(toPx(x), toPx(y)).setRotation(angle);
    });
    // 진행자의 문은 view/receptionView.ts가 들어 올리며 그린다
    this.sim.talkers.forEach(({ data, doorClosed }, i) => this.doors[i]?.setVisible((doorClosed || this.heldDoors.has(data.id)) && data.role !== 'host'));
    // #4 나루의 문 옆 맵 끝 기둥은 나루가 폭탄으로 문을 부술 때 함께 터져 사라진다(2026-12-16 연출 담당)
    const bombed = this.sim.talkers.find(({ data }) => data.id === BOMB_DOOR.talker);
    if (bombed) for (const image of this.edgeProps) if (image.name === BOMB_DOOR.prop) image.setVisible(bombed.doorClosed || this.heldDoors.has(BOMB_DOOR.talker));
    // 진행자는 문이 열리면 HOST_ASIDE.seconds 동안 뒤로 물러서듯 조금 올라가며 어두워진다(2026-12-15, 그림이 오면 바꾼다)
    if (this.host && this.hostFigure) {
      const goal = this.host.doorClosed ? 0 : 1;
      this.hostAside = goal > this.hostAside ? Math.min(goal, this.hostAside + dt / HOST_ASIDE.seconds) : goal;
      const t = this.hostAside * this.hostAside * (3 - 2 * this.hostAside);
      this.hostFigure.setPosition(toPx(HOST_ASIDE.x * t), toPx(-HOST_ASIDE.up * t)).setAlpha(1 - HOST_ASIDE.fade * t);
    }
    const gone = this.sim.duels.some(({ platformsGone }) => platformsGone);
    this.vanishing.setVisible(!gone);
    for (const { image, vanishing } of this.platforms) if (vanishing) image.setVisible(!gone);
    this.sim.keys.doors.forEach(({ closed }, i) => {
      const art = this.keyDoorArts[i];
      this.keyDoors[i].setVisible(closed && !art);
      art?.closed.setVisible(closed);
      art?.open.setVisible(!closed);
      const gate = this.keyDoorGates[i];
      gate.opened = closed ? 0 : gate.opened === null ? 1 : Math.min(1, gate.opened + dt / KEY_DOOR_GATE.openSeconds);
      const lift = gate.opened * gate.opened * toPx(GATE_PICTURE.height / PICTURE_PX_PER_M);
      const { y } = this.sim.keys.doors[i].data;
      gate.images.forEach((image, k) =>
        image
          .setY(toPx(y - KEY_DOOR_GATE.bottom - (k * KEY_DOOR_GATE.step) / PICTURE_PX_PER_M) - lift)
          .setAlpha(1 - (gate.opened ?? 0))
          .setVisible((gate.opened ?? 0) < 1),
      );
    });
    this.keyItems.clear();
    for (const { card, glow } of this.keycards.values()) {
      card.setVisible(false);
      glow.setVisible(false);
    }
    for (const item of this.sim.keys.shown(this.sim.state)) {
      const keycard = this.keycards.get(item.id);
      if (keycard) placeCard(keycard, item, this.time, dt);
      else drawKey(this.keyItems, item);
    }
    this.updateLifts();
    for (const { surface, center, paints, stamp } of this.grates) surface.show(center, paints, this.detail, 1, stamp);
    // 말을 걸 수 있으면 인물의 머리 위에 빈 말풍선을 띄운다. 글은 쓰지 않는다(PLAN 2.5).
    this.bubble.clear();
    const near = this.sim.nearTalker;
    // 비켜선 진행자에게 말을 걸 때는 말풍선도 따라 옮긴다
    const aside = near !== null && near === this.host ? this.hostFigure : null;
    this.bubble.setPosition(aside?.x ?? 0, aside?.y ?? 0);
    // 떠나 버린 나루(view/naruTalk.ts)의 자리에는 띄우지 않는다
    if (near && !this.naruTalk.isGone(near.id)) drawBubble(this.bubble, near);
  }

  /** 이번 프레임에 승강기가 바닥의 뚜껑을 밀어 열기 시작했거나, 내려가며 뚜껑이 닫혔는지 */
  get hatchKnocked(): boolean {
    return this.liftArts.some((art) => art instanceof HoistArt && art.knocked);
  }

  /** 리프트의 판을 보간한 자리로 옮기고, 판이 움직였으면 줄을 다시 긋는다 */
  private updateLifts(): void {
    const tops = this.sim.lifts.items.map(({ body, data }) => this.sim.poseOf(body).y - data.thickness / 2);
    tops.forEach((top, i) => this.liftPlates[i].setPosition(toPx(this.sim.lifts.items[i].data.left), toPx(top)));
    tops.forEach((top, i) => this.liftArts[i]?.update(top));
    if (tops.length === this.liftDrawnAt.length && tops.every((top, i) => Math.abs(top - this.liftDrawnAt[i]) < 1e-4)) return;
    this.liftDrawnAt = tops;
    this.liftRopes.clear();
    this.sim.lifts.items.forEach(({ data }, i) => drawLiftRopes(this.liftRopes, data, tops[i]));
  }

  /** 그 인물(나루)이 기폭 장치를 누르는 그림을 넘긴다. 그림이 없으면 false다 */
  startNaruBomb(id: string): boolean {
    return this.naruTalk.startBomb(id);
  }

  destroy(): void {
    for (const object of [...this.still, ...this.sideDoors, ...this.boxes, ...this.backdrops, this.bubble, this.vanishing, ...this.keyDoors, this.keyItems, ...this.liftPlates, this.liftRopes]) {
      object.destroy();
    }
    for (const door of this.doors) door?.destroy();
    this.hostFigure?.destroy();
    this.naruTalk.destroy();
    this.naruStandIn.destroy();
    for (const { surface } of this.grates) surface.destroy();
    for (const image of this.rocks) image.destroy();
    for (const image of this.edgeProps) image.destroy();
    for (const { images } of this.keyDoorGates) for (const image of images) image.destroy();
    for (const art of this.keyDoorArts) {
      art?.closed.destroy();
      art?.open.destroy();
    }
    for (const { card, glow } of this.keycards.values()) {
      card.destroy();
      glow.destroy();
    }
    this.parallax?.destroy();
    this.seamShades?.destroy();
    for (const art of this.liftArts) art.destroy();
    for (const { image } of this.platforms) image.destroy();
  }
}

/** 리프트의 판. 왼쪽 위 끝이 (0, 0)인 그림으로 그려 두고 자리만 옮긴다. */
function drawLiftPlate(scene: Phaser.Scene, data: LiftData): Phaser.GameObjects.Graphics {
  const L = LIFT_LOOK;
  const g = scene.add.graphics().setDepth(DEPTH.lift);
  const width = toPx(data.right - data.left);
  const height = toPx(data.thickness);
  g.fillGradientStyle(L.top, L.top, L.bottom, L.bottom, 1, 1, 1, 1);
  g.fillRect(0, 0, width, height);
  // 빛을 받은 윗면과 그늘진 밑면
  g.fillStyle(L.shine, 0.85).fillRect(0, 0, width, 2);
  g.fillStyle(L.underside, 1).fillRect(0, height - 2, width, 2);
  // 대갈못 한 줄
  g.fillStyle(L.rivet, 1);
  const count = Math.max(2, Math.floor((data.right - data.left) / L.rivetEvery));
  for (let i = 0; i < count; i += 1) g.fillCircle(((i + 0.5) / count) * width, height * 0.55, toPx(L.rivetRadius));
  // 줄을 거는 고리. 판 위에 낮은 삼각 틀로 선다
  g.lineStyle(2, L.rope, 1);
  for (const x of [toPx(L.inset), width - toPx(L.inset)]) {
    g.lineBetween(x - toPx(L.hook), 0, x, -toPx(L.hook));
    g.lineBetween(x + toPx(L.hook), 0, x, -toPx(L.hook));
  }
  return g;
}

/** 리프트의 줄 둘과 위 끝의 도르래 틀. top은 지금 판 윗면의 y(m)다. */
function drawLiftRopes(g: Phaser.GameObjects.Graphics, data: LiftData, top: number): void {
  const L = LIFT_LOOK;
  const from = toPx(data.ropeTop);
  const to = toPx(top - L.hook);
  for (const x of [toPx(data.left + L.inset), toPx(data.right - L.inset)]) {
    g.lineStyle(L.ropeWidth, L.rope, 1).lineBetween(x, from, x, to);
    g.lineStyle(1, L.ropeShine, 0.55).lineBetween(x - 1, from, x - 1, to);
    g.fillStyle(L.pulley.color, 1).fillRect(x - toPx(L.pulley.width) / 2, from, toPx(L.pulley.width), toPx(L.pulley.height));
  }
}

/**
 * 구덩이(PLAN 2.10)의 임시 그림. 네모를 검게 칠하고 위 끝에 가시를 한 줄 세운다. 그림이 올 때까지 쓰는 자리값이다.
 * 가시는 밝은 회색이라 검은 자리에서도 보인다(known-issues 53번).
 */
const PIT_LOOK = { fill: 0x07080a, spike: 0xa9b2bc, edge: 0x2b3036, width: 0.3, height: 0.45, spikeSink: SPIKE_SINK };

/** 그림 속 땅을 비운 자리(뚜껑 밑)를 검게 칠한다. 구멍 속으로 오르는 리프트의 칸(view/liftArt.ts)과 단이 그 앞에 보인다 */
function drawHoles(scene: Phaser.Scene, { holes }: RoomData): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(DEPTH.hole);
  for (const { x, y, width, height } of holes ?? []) {
    g.fillStyle(PIT_LOOK.fill, 1);
    g.fillRect(toPx(x), toPx(y), toPx(width), toPx(height));
  }
  return g;
}

function drawPits(scene: Phaser.Scene, { pits }: RoomData): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(DEPTH.terrain + 1);
  // 끊긴 다리(collapse)는 칠하지 않는다. 그림 속 다리를 지운 자리가 보인다(view/bridgeView.ts)
  for (const { x, y, width, height, spikes } of (pits ?? []).filter(({ collapse }) => !collapse)) {
    // 땅 위의 가시 띠는 땅 윗면(네모의 아래 끝에서 spikeSink 위)에 가시만 세운다
    const base = spikes ? y + height - PIT_LOOK.spikeSink : y + PIT_LOOK.height;
    if (!spikes) {
      g.fillStyle(PIT_LOOK.fill, 1);
      g.fillRect(toPx(x), toPx(y), toPx(width), toPx(height));
    }
    const count = Math.max(1, Math.floor(width / PIT_LOOK.width));
    const w = width / count;
    for (let i = 0; i < count; i += 1) {
      const left = x + i * w;
      const tip = base - PIT_LOOK.height;
      const tri = [toPx(left), toPx(base), toPx(left + w / 2), toPx(tip), toPx(left + w), toPx(base)] as const;
      g.fillStyle(PIT_LOOK.spike, 1);
      g.fillTriangle(...tri);
      g.lineStyle(2, PIT_LOOK.edge, 1);
      g.strokeTriangle(...tri);
    }
  }
  return g;
}

function drawGrid(scene: Phaser.Scene, { bounds }: RoomData): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(DEPTH.grid);
  const line = (index: number, x0: number, y0: number, x1: number, y1: number): void => {
    const major = index % GRID_MAJOR_EVERY === 0;
    g.lineStyle(2, GRID_COLOR, major ? GRID_ALPHA.major : GRID_ALPHA.minor);
    g.lineBetween(toPx(x0), toPx(y0), toPx(x1), toPx(y1));
  };
  for (let x = Math.ceil(bounds.left); x <= bounds.right; x += 1) line(x, x, bounds.top, x, bounds.bottom);
  for (let y = Math.ceil(bounds.top); y <= bounds.bottom; y += 1) line(y, bounds.left, y, bounds.right, y);
  return g;
}

function drawBranches(scene: Phaser.Scene, { branches }: RoomData): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(DEPTH.branch);
  g.fillStyle(BRANCH_COLOR);
  for (const { x, y, length, thickness } of branches) {
    const [width, height] = [toPx(length), toPx(thickness)];
    g.fillRoundedRect(toPx(x) - width / 2, toPx(y) - height / 2, width, height, height / 2);
  }
  return g;
}

/**
 * 디자인 담당의 그림에 그려진 검은 땅의 색. 그림에 끊긴 길을 팀이 이어 달라고 한 땅(look 'black')을 이 색으로 칠해 이음매가 보이지 않게 한다.
 * 실루엣 색(SILHOUETTE.ground, 0x0a0d0b)은 그림의 검정(#5 바닥에서 잰 값 0x000000) 옆에서 조금 밝게 보인다(2026-12-12).
 */
const PICTURE_BLACK = 0x000000;

/** 쇠 발판 그림으로 바꾸는 임시 땅의 두께 상한(m). 더 두꺼운 임시 땅은 벽이나 덩어리라 빗금으로 둔다(2026-12-16) */
const PLATFORM_MAX_THICK = 0.6;

/** pictureDrawn이면 배경 그림에 그려진 땅(look 'picture')은 칠하지 않고 그림이 보이게 둔다 */
function drawTerrain(
  scene: Phaser.Scene,
  terrain: readonly TerrainData[],
  colors: Record<Surface, number>,
  pictureDrawn: boolean,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(DEPTH.terrain);
  for (const { points, surface, look } of terrain) {
    // 격자 뚜껑과 돌담은 RoomView가 캔버스로 따로 그린다(art/grate.ts, art/stoneWall.ts)
    if ((pictureDrawn && look === 'picture') || look === 'grate' || look === 'stonewall' || look === 'rock') continue;
    if (look === 'temporary') {
      drawTemporary(g, points);
      continue;
    }
    g.fillStyle(pictureDrawn && look === 'black' ? PICTURE_BLACK : colors[surface]);
    tracePolygon(g, points);
    g.fillPath();
  }
  return g;
}

function tracePolygon(g: Phaser.GameObjects.Graphics, points: readonly Point[]): void {
  g.beginPath();
  points.forEach(({ x, y }, i) => (i === 0 ? g.moveTo(toPx(x), toPx(y)) : g.lineTo(toPx(x), toPx(y))));
  g.closePath();
}

/** 임시로 놓은 땅 한 조각(볼록 다각형)을 주황 바탕, 밝은 빗금, 어두운 테로 칠한다(TEMPORARY). 보스전의 위쪽 발판도 이 무늬다(view/duelView.ts). */
export function drawTemporary(g: Phaser.GameObjects.Graphics, points: readonly Point[]): void {
  const { fill, stripe, edge, stripeWidth, period, edgeWidth } = TEMPORARY;
  g.fillStyle(fill);
  tracePolygon(g, points);
  g.fillPath();
  // 빗금은 x + y가 같은 선을 따라 오른쪽 위로 긋는다. 한 줄은 x + y가 [start, start + stripeWidth]인 띠를 조각 안으로 자른 것이다.
  const sums = points.map(({ x, y }) => x + y);
  const [low, high] = [Math.min(...sums), Math.max(...sums)];
  g.fillStyle(stripe);
  for (let start = Math.floor(low / period) * period; start < high; start += period) {
    const band = keepSide(keepSide(points, 1, start), -1, -(start + stripeWidth));
    if (band.length < 3) continue;
    tracePolygon(g, band);
    g.fillPath();
  }
  g.lineStyle(edgeWidth, edge);
  tracePolygon(g, points);
  g.strokePath();
}

/** 볼록 다각형에서 sign·(x + y) ≥ limit인 쪽만 남긴다(한 직선으로 자르는 Sutherland-Hodgman) */
function keepSide(points: readonly Point[], sign: 1 | -1, limit: number): Point[] {
  const kept: Point[] = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    const [fp, fq] = [sign * (p.x + p.y) - limit, sign * (q.x + q.y) - limit];
    if (fp >= 0) kept.push(p);
    if (fp * fq < 0) {
      const t = fp / (fp - fq);
      kept.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    }
  });
  return kept;
}

/**
 * 보스전 결투장의 옆문(DuelData.entrance). 결투장에 들어서는 연출이 끝나면 토리가 이 문 앞에서 걸어 나온다.
 * 방금 지나온 통로의 문과 같은 그림이고(2026-12-16), 배경의 건물 벽에 세워 토리 뒤에 그린다.
 */
function drawSideDoors(scene: Phaser.Scene, roomData: RoomData): Phaser.GameObjects.Image[] {
  const { key, width, height, foot } = DOORWAY_PICTURE;
  if (!scene.textures.exists(key)) return [];
  return roomData.duels.flatMap(({ entrance, floorY }) =>
    entrance
      ? [scene.add.image(toPx(entrance.x), toPx(floorY - SIDE_DOOR.back), key).setOrigin(foot.x / width, foot.y / height).setScale(toPx(1) / PICTURE_PX_PER_M).setTint(SIDE_DOOR.tint).setDepth(DEPTH.talker)]
      : [],
  );
}

/** 대화하는 인물의 자리표시 그림. 몸통과 머리, 토리가 오는 쪽(왼쪽)을 보는 눈. 역할마다 색이 다르다. */
function drawTalkers(scene: Phaser.Scene, talkers: readonly TalkerData[]): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(DEPTH.talker);
  const { width, height, head } = TALKER_SIZE;
  for (const { x, y, role } of talkers) {
    const [left, top] = [toPx(x - width / 2), toPx(y - height)];
    const headY = y - height - head * 0.8;
    const colors = TALKER_COLORS[role];
    drawFigureEdge(g, x, y, width, height, headY, head);
    g.fillStyle(colors.body).fillRoundedRect(left, top, toPx(width), toPx(height), toPx(width) / 3);
    g.fillStyle(colors.head).fillCircle(toPx(x), toPx(headY), toPx(head));
    g.fillStyle(colors.eye).fillCircle(toPx(x - head * 0.45), toPx(headY - head * 0.1), toPx(head * 0.14));
  }
  return g;
}

/** 인물의 몸통과 머리를 테 두께만큼 키워 어둡게 칠한다. 그 위에 몸통과 머리를 칠하면 바깥에 테가 남는다. */
function drawFigureEdge(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, headY: number, head: number): void {
  const e = FIGURE_EDGE.width;
  g.fillStyle(FIGURE_EDGE.color);
  g.fillRoundedRect(toPx(x - w / 2 - e), toPx(y - h - e), toPx(w + 2 * e), toPx(h + e), toPx(w + 2 * e) / 3);
  g.fillCircle(toPx(x), toPx(headY), toPx(head + e));
}

/** 말을 걸 수 없는 친구 NPC 자리(방 4). 대화하는 인물보다 조금 작은 자리표시다. 토리가 오는 쪽(왼쪽)을 본다. */
function drawNpcs(scene: Phaser.Scene, npcs: readonly NpcData[]): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(DEPTH.talker);
  const { width, height, head } = TALKER_SIZE;
  for (const { x, y } of npcs) {
    const [w, h] = [width * 0.85, height * 0.8];
    const headY = y - h - head * 0.8;
    drawFigureEdge(g, x, y, w, h, headY, head);
    g.fillStyle(NPC_COLORS.body).fillRoundedRect(toPx(x - w / 2), toPx(y - h), toPx(w), toPx(h), toPx(w) / 3);
    g.fillStyle(NPC_COLORS.head).fillCircle(toPx(x), toPx(headY), toPx(head));
    g.fillStyle(NPC_COLORS.eye).fillCircle(toPx(x - head * 0.45), toPx(headY - head * 0.1), toPx(head * 0.14));
  }
  return g;
}

/** 부딪히지 않는 나무. 줄기와 둥근 잎이다. silhouette이면 배경 그림에 맞춰 어두운 한 색으로 그린다. */
function drawDecor(scene: Phaser.Scene, decor: readonly DecorData[], silhouette: boolean): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(DEPTH.decor);
  const colors = silhouette ? { trunk: SILHOUETTE.tree, leaves: SILHOUETTE.tree } : TREE_COLORS;
  for (const { x, y, height, radius } of decor) {
    const trunk = radius * 0.25;
    g.fillStyle(colors.trunk).fillRect(toPx(x - trunk / 2), toPx(y - height), toPx(trunk), toPx(height));
    g.fillStyle(colors.leaves).fillCircle(toPx(x), toPx(y - height), toPx(radius));
  }
  return g;
}

function drawDoor(
  scene: Phaser.Scene,
  { x, y, width, height }: DoorData,
  colors: { panel: number; frame: number },
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(DEPTH.door);
  const [left, top, w, h] = [toPx(x - width / 2), toPx(y - height), toPx(width), toPx(height)];
  g.fillStyle(colors.frame).fillRect(left - 4, top - 4, w + 8, h + 4);
  g.fillStyle(colors.panel).fillRect(left, top, w, h);
  return g;
}

/** 열쇠 문. 말을 걸어 여는 문과 같은 판에 금색 띠 둘을 둘러 열쇠로 연다는 것을 보인다. */
function drawKeyDoor(scene: Phaser.Scene, door: DoorData): Phaser.GameObjects.Graphics {
  const g = drawDoor(scene, door, KEY_DOOR_COLORS);
  const { x, y, width } = door;
  const [left, w] = [toPx(x - width / 2), toPx(width)];
  g.fillStyle(KEY_DOOR_COLORS.band);
  // 띠는 토리 눈높이 근처(바닥 위 0.8m와 1.6m)에 둔다. 문이 화면보다 높아 위쪽은 잘 보이지 않는다.
  for (const h of [0.8, 1.6]) g.fillRect(left - 4, toPx(y - h) - 5, w + 8, 10);
  drawPadlock(g, x, y);
  return g;
}

/** 열쇠 문의 자물쇠. 고리, 몸통, 열쇠 구멍을 어두운 테 위에 금색으로 그린다. (x, y)는 문의 발밑 가운데다. */
function drawPadlock(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
  const { width, height, bottom, shackle, bar, hole, edge, shade } = PADLOCK;
  const [cx, top] = [toPx(x), toPx(y - bottom - height)];
  const [left, w, h, e] = [toPx(x - width / 2), toPx(width), toPx(height), toPx(edge)];
  const corner = toPx(0.05);
  // 고리는 몸통의 위 끝에 걸친 반원이다. 화면의 y는 아래로 늘어서, 각도 π에서 2π로 돌면 위쪽 반원이 그려진다
  for (const [thick, color] of [[toPx(bar + edge * 2), KEY_LOOK.edge], [toPx(bar), KEY_LOOK.fill]] as const) {
    g.lineStyle(thick, color, 1).beginPath().arc(cx, top, toPx(shackle), Math.PI, Math.PI * 2).strokePath();
  }
  g.fillStyle(KEY_LOOK.edge).fillRoundedRect(left - e, top - e, w + e * 2, h + e * 2, corner + e);
  g.fillStyle(KEY_LOOK.fill).fillRoundedRect(left, top, w, h, corner);
  // 몸통의 아래 3분의 1은 그늘이다
  g.fillStyle(shade).fillRoundedRect(left, top + (h * 2) / 3, w, h / 3, { tl: 0, tr: 0, bl: corner, br: corner });
  // 열쇠 구멍은 둥근 머리와 아래로 벌어지는 자루다
  const holeY = top + h * 0.42;
  g.fillStyle(KEY_LOOK.edge).fillCircle(cx, holeY, toPx(hole));
  g.fillTriangle(cx, holeY - toPx(hole * 0.4), cx - toPx(hole * 0.8), holeY + toPx(hole * 2.2), cx + toPx(hole * 0.8), holeY + toPx(hole * 2.2));
}

/**
 * 나온 카드키 하나. 떨어지는 동안에는 돌고, 바닥에 놓이면 누운 모습으로 가만히 있으며 둘레에 빛이 번진다. 도는 동안에도 가장 낮은 모서리가
 * 발밑(y)에 오게 놓아 바닥에 파묻히지 않는다.
 */
function placeCard(keycard: Keycard, { x, y, turn, landed }: LooseKey, time: number, dt: number): void {
  const { size, lie, flattenTurn, sink } = KEYCARD_ART;
  const flat = Math.max(0, 1 - Math.abs(turn) / flattenTurn);
  const squash = 1 - (1 - lie) * flat;
  const half = (size.x * Math.abs(Math.sin(turn)) + size.y * squash * Math.abs(Math.cos(turn))) / 2;
  const middle = y - half + sink * flat;
  keycard.card.setPosition(toPx(x), toPx(middle)).setRotation(turn).setScale(1, squash).setVisible(true);
  const { alpha, hz, inSeconds } = KEYCARD_GLOW;
  keycard.lit = landed ? Math.min(1, keycard.lit + dt / inSeconds) : 0;
  const pulse = 0.5 + 0.5 * Math.sin(time * hz * Math.PI * 2);
  keycard.glow.setPosition(toPx(x), toPx(middle)).setAlpha(keycard.lit * (alpha.low + (alpha.high - alpha.low) * pulse)).setVisible(landed);
}

/** 카드키 그림이 없을 때 대신 그리는 열쇠 하나. 고리와 자루, 이 둘로 그린다. */
function drawKey(g: Phaser.GameObjects.Graphics, { x, y }: LooseKey): void {
  const { fill, edge, ring, hole, shaft, thick } = KEY_LOOK;
  const cy = y - ring;
  const ringX = x - shaft / 2;
  const pieces = (grow: number): void => {
    g.fillCircle(toPx(ringX), toPx(cy), toPx(ring + grow));
    g.fillRect(toPx(ringX), toPx(cy - thick / 2 - grow), toPx(shaft + grow), toPx(thick + grow * 2));
    // 자루 끝의 이 둘
    for (const dx of [shaft * 0.72, shaft * 0.95]) g.fillRect(toPx(ringX + dx - thick / 2 - grow), toPx(cy), toPx(thick + grow * 2), toPx(thick * 1.6 + grow));
  };
  g.fillStyle(edge);
  pieces(0.025);
  g.fillStyle(fill);
  pieces(0);
  g.fillStyle(edge).fillCircle(toPx(ringX), toPx(cy), toPx(hole));
}

/** 꼬리가 인물 쪽으로 붙은 둥근 말풍선과 점 세 개 */
function drawBubble(g: Phaser.GameObjects.Graphics, { x, y }: Point): void {
  const { height, head } = TALKER_SIZE;
  const [width, tall] = [toPx(0.42), toPx(0.26)];
  const bottom = toPx(y - height - head * 1.8 - BUBBLE_GAP);
  const [cx, top] = [toPx(x), bottom - tall];
  g.fillStyle(BUBBLE_COLOR, 0.95).fillRoundedRect(cx - width / 2, top, width, tall, tall / 2);
  g.fillTriangle(cx - 6, bottom - 1, cx + 6, bottom - 1, cx, bottom + 8);
  g.fillStyle(EYE_COLOR);
  for (const dx of [-1, 0, 1]) g.fillCircle(cx + dx * width * 0.22, top + tall / 2, 3);
}
