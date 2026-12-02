import type { GameConfig } from '../config/defaults';
import type { Pose } from '../physics/world';
import type { Point } from '../rooms/rooms';
import { onSpine, smooth, spineAngle, spotPlaces, tailSamples, torsoMid, toWorld } from './look';
import type { Sample } from './look';
import { darken, mix } from './paint';
import type { Paint, Stop } from './paint';

/**
 * 디자인 담당의 도마뱀 그림(2026-11-30, 팀 피그마)에서 옮긴 토리의 모양과 명암. Phaser를 쓰지 않아 Node에서 테스트한다.
 * 그림의 테두리와 색을 재서 꼭짓점과 색 단계로 적었다. 그림 파일은 쓰지 않는다.
 *
 * 좌표는 그 그림을 1600px 폭으로 받았을 때의 px이고, 그림처럼 왼쪽을 본다(x는 꼬리 쪽으로, y는 아래로 커진다). 750px이 1m다.
 * 그러면 어깨(430)와 엉덩이(880) 사이가 0.6m, 몸통 두께가 0.3m, 키가 0.8m로, 디자인 담당이 적은 캐릭터 높이(125px, 0.83m)와 맞는다.
 * 2026-12-02부터는 이 그림을 걷기 프레임의 토리 크기로 줄여 그린다(drawScale). 몸통은 어깨와 엉덩이가 legs의 자리에, 두께가 torso.thickness에 오게
 * 가로와 세로를 따로 줄이고, 머리는 look.headScale만큼 고르게 줄인다. 몸 치수를 바꾸면 그림이 함께 따라간다.
 *
 * 도형은 뼈대 셋에 묶여 움직인다. 머리는 머리 충돌 구에, 몸통은 몸통 충돌 상자에, 엉덩이 뒤는 꼬리의 첫 마디에 묶이고,
 * 목과 엉덩이는 두 뼈대 사이를 섞어 이음매가 벌어지지 않는다. 쉬는 자세에서는 그림과 같은 모양이 된다.
 * 꼬리는 물리 마디를 따라가는 관이고, 다리는 걸음 계산(src/view/legs.ts)이 준 어깨, 무릎, 발 자리를 잇는 관이다.
 *
 * 입체감은 빛 계산으로 낸다. 몸통, 꼬리, 다리는 둥근 관으로 보고, 관을 얇게 썬 조각마다 그 조각이 놓인 방향과 빛의 방향으로
 * 가로지르는 그라데이션을 만든다(위를 보는 면은 밝고 아래를 보는 면은 어둡다). 색 단계는 그림의 세로줄에서 잰 것이다.
 * 머리는 그림에서 잰 면(이마, 턱, 뺨)을 그라데이션으로 칠하고, 먼 쪽 눈은 머리 뒤에 그려 이마 너머로 일부만 보이게 한다.
 * 여기서는 칠할 도형의 목록(Paint)만 만들고, 그리는 쪽(src/view/toriView.ts)은 그 목록을 캔버스에 순서대로 칠하기만 한다.
 */
export const DRAWING_PX_PER_M = 750;
const PX = 1 / DRAWING_PX_PER_M;
const DEG = Math.PI / 180;

type Px = readonly [number, number];

/** 그림에서 어깨와 엉덩이의 가운데. 발바닥(895)에서 0.3m 위다. 몸 좌표에서는 몸 가운데보다 (legs.frontX - legs.hindX) / 2 앞에 놓인다(drawScale). */
export const TORSO_AT: Px = [655, 670];
/**
 * 그림에서 머리 충돌 구의 가운데가 쉬는 자세에서 오는 자리. 머리 윤곽(x 66~367, y 292~535)의 가운데다.
 * 2026-12-02에 턱 밑(235, 520)에서 옮겨, 머리를 줄여도 맞는 판정이 머리를 덮게 했다. 몸 가운데에서의 자리는 head.neckX + forward, neckY + up이다.
 */
export const HEAD_AT: Px = [216, 414];
/** 그림에서 꼬리 밑동 관절이 오는 자리(예전 몸의 tail.hipX 0.37m 뒤, hipY 0.02m 위)와, 그림 속 꼬리가 밑동에서 뻗는 방향(뒤로, 18도 아래로) */
export const HIP_AT: Px = [930, 652];
export const TAIL_REST_DEG = 18;

/** 그림에서 어깨(430)와 엉덩이(880) 사이의 길이와 몸통 두께(m). 게임의 몸 치수를 이 값으로 나눈 것이 몸통 그림의 배율이다. */
const DRAWING_SPAN = 0.6;
const DRAWING_THICKNESS = 0.3;

/** 목이 머리를 따라가는 구간. x가 from보다 앞(작음)이면 머리에, to보다 뒤면 몸통에 묶인다. */
const NECK = { from: 350, to: 450 };
/** 엉덩이가 꼬리의 첫 마디를 따라가는 구간의 반폭(그림 px). 꼬리 밑동 관절이 그림에 오는 x의 앞뒤로 이만큼이다(예전 870~990, 밑동 930). */
const RUMP_HALF = 60;

/** 그림을 게임의 몸 치수에 맞추는 배율과 자리(2026-12-02) */
export interface DrawScale {
  /** 몸통 그림의 가로와 세로 배율. 어깨와 엉덩이 사이가 legs.frontX + legs.hindX, 두께가 torso.thickness가 된다. */
  x: number;
  y: number;
  /** 그림의 어깨와 엉덩이 가운데(TORSO_AT)가 몸 가운데보다 앞에 오는 거리(m) */
  dx: number;
  /** 머리 그림의 배율(look.headScale) */
  head: number;
  /** 꼬리 밑동 관절의 몸 좌표 x(m, 앞이 +). 엉덩이 그림이 이 둘레로 꼬리를 따라 돈다. */
  rootU: number;
}

export function drawScale(config: GameConfig): DrawScale {
  const { legs, torso, look, tail } = config;
  return {
    x: (legs.frontX + legs.hindX) / DRAWING_SPAN,
    y: torso.thickness / DRAWING_THICKNESS,
    dx: torsoMid(config),
    head: look.headScale,
    rootU: -tail.hipX,
  };
}

/**
 * 몸통의 세로 단면. [x, 등, 배]. 머리 공 밑에서 나오는 목 앞(턱 밑에서 가슴으로 내려가는 선)에서 꼬리에 덮이는 엉덩이 뒤까지다.
 * 머리에 가려지는 앞쪽의 등 값은 머리 속에 숨는 자리다.
 * 앞다리와 뒷다리에 가려 그림에서 보이지 않는 배 선은 양쪽을 이어 그었다.
 */
const TRUNK: readonly (readonly [number, number, number])[] = [
  [180, 480, 528],
  [198, 480, 540],
  [214, 480, 549],
  [230, 480, 556],
  [250, 478, 566],
  [270, 470, 577],
  [290, 455, 597],
  [310, 445, 622],
  [330, 440, 648],
  [350, 448, 675],
  [366, 460, 696],
  [382, 474, 714],
  [400, 489, 733],
  [430, 509, 752],
  [470, 530, 766],
  [510, 546, 776],
  [550, 556, 782],
  [590, 562, 785],
  [630, 566, 781],
  [670, 568, 773],
  [710, 570, 763],
  [750, 571, 755],
  [800, 571, 750],
  [850, 570, 745],
  [890, 574, 738],
  [930, 584, 730],
  [965, 596, 734],
  [1000, 608, 741],
];
/** 단면 사이를 곡선으로 고를 때 한 칸을 나누는 수 */
const TRUNK_STEPS = 3;
/** 옆구리의 갈비 자국. 그림에서 앞다리 뒤에 희미하게 보이는 굽은 선 셋이다. */
const RIBS: readonly (readonly Px[])[] = [
  [[690, 655], [701, 690], [692, 728]],
  [[716, 650], [728, 688], [719, 726]],
  [[742, 648], [753, 684], [746, 720]],
];

/**
 * 머리. 둥근 공 모양이다. 코끝에서 주둥이 위를 지나 먼 쪽 눈 앞(이마의 모서리)을 타고 정수리를 넘어 뒤통수로,
 * 뺨 아래를 돌아 턱 끝으로 돌아온다. 목은 이 공 밑에서 나오고 몸통 단면이 그린다.
 */
const HEAD: readonly Px[] = [
  [66, 440], [69, 426], [76, 412], [86, 400], [97, 389], [105, 380], [112, 362], [119, 340], [125, 319], [135, 303],
  [150, 299], [168, 301], [185, 302], [200, 298], [215, 294], [230, 292], [248, 294], [264, 300], [280, 311], [294, 326],
  [308, 345], [322, 362], [338, 377], [352, 392], [362, 412], [367, 435], [365, 460], [354, 484], [336, 503], [314, 517],
  [290, 527], [262, 531], [230, 533], [200, 535], [170, 532], [150, 527], [130, 519], [110, 507], [92, 490], [78, 472],
  [69, 456],
];
/** 정수리에서 뒤통수로 가는 밝은 테. HEAD의 이 구간을 따라 width(px)만큼 안쪽이 밝다. */
const CROWN = { from: 9, to: 25, width: 6 };
/** 그림에서 머리 명암이 바뀌는 축. 정수리에서 입 높이까지와, 입에서 턱 밑까지다. */
const HEAD_AXIS = { top: [232, 290] as Px, mouth: [220, 458] as Px, chin: [214, 538] as Px };
/** 두 눈 사이의 이마. 위를 보는 면이라 밝다. */
const FOREHEAD: readonly Px[] = [
  [133, 304], [168, 300], [176, 322], [172, 344], [152, 359], [128, 350], [118, 342], [124, 320],
];
/** 웃는 입. 코끝 아래에서 뺨까지 살짝 처졌다가 끝이 올라간다. */
const MOUTH: readonly Px[] = [
  [69, 449], [100, 453], [150, 456], [195, 457], [235, 453], [265, 446], [295, 434], [315, 422], [321, 414],
];
/** 입 아래의 턱. 입 선 아래 전부이고, 머리 밖으로 나간 곳은 머리 윤곽이 잘라 낸다. */
const JAW: readonly Px[] = [
  ...MOUTH,
  [345, 422], [378, 430], [378, 470], [362, 494], [340, 512], [316, 526], [290, 536], [262, 540], [230, 542], [200, 544],
  [170, 541], [150, 536], [128, 528], [106, 515], [87, 497], [72, 478], [60, 458],
];
/**
 * 가까운 쪽 눈. 머리 위쪽에 크게 올라앉는다. 검은 테, 흰자, 눈동자 순서이고,
 * 눈동자가 앞 위쪽으로 치우쳐 흰자가 뒤 아래쪽에 초승달처럼 남는다.
 */
const EYE = { at: [228.8, 370.2] as Px, outline: 58.5, white: 55.5, pupilAt: [224.3, 369.2] as Px, pupil: 48 };
/** 눈의 반짝임. [x, y, 가로 반지름, 세로 반지름, 기운 각(도), 불투명도] */
const EYE_GLINTS: readonly (readonly [number, number, number, number, number, number])[] = [[198, 349.6, 7.5, 15.5, 20, 1]];
/** 눈 둘레의 그늘(눈두덩). 눈보다 조금 앞 아래에 치우쳐 있다. */
const SOCKET = { at: [224, 374] as Px, r: 74 };
/**
 * 먼 쪽 눈. 머리 건너편에 붙은 같은 눈알이라, 옆에서 보면 가로로 눌린 타원이다.
 * 머리보다 먼저 그려서 이마의 모서리가 뒤쪽 절반을 가리고, 앞쪽만 이마 너머로 보인다.
 */
const FAR_EYE = { at: [119, 350] as Px, rx: 24, ry: 33, tilt: 6, ring: 2, shift: 1.1, glint: [107.5, 337, 3.4, 11, 14] as const };
const NOSTRILS: readonly (readonly [number, number, number, number])[] = [
  [80, 430, 2.4, 3.2],
  [94, 424, 2.6, 3.6],
];
/** 입선 두께(m)와 색 */
const MOUTH_LINE = { width: 0.006, color: 0x0d2a1f };

// ---- 빛 ----

/**
 * 그림(왼쪽을 본다)에서 빛이 오는 쪽. 위에서, 조금 뒤(꼬리 쪽)에서 온다. 화면 좌표라 위쪽이 -y다.
 * 토리가 돌아서면 빛도 함께 뒤집어, 어느 쪽을 보든 그림과 같은 명암이 된다.
 */
const KEY = { x: 0.5, y: -0.866 };
/** 빛이 화면 앞쪽(보는 사람 쪽)에서도 오는 정도. 관의 가운데가 가장자리보다 밝아져 둥글어 보인다. */
const KEY_Z = 0.3;
/** 앞쪽에서 약하게 받는 빛과 그 세기 */
const FILL = { x: -0.95, y: -0.3 };
const FILL_GAIN = 0.18;
/** 관을 가로지르는 그라데이션의 점. -1이 한쪽 가장자리, 1이 반대쪽이다. 가장자리의 밝은 테가 가늘게 나오도록 끝을 촘촘히 둔다. */
const ACROSS = [-1, -0.97, -0.93, -0.875, -0.75, -0.625, -0.5, -0.375, -0.25, -0.125, 0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 0.93, 0.97, 1];
/** 색 단계가 놓이는 빛의 세기. 몸통을 수평으로 놓았을 때 그림의 x=650 세로줄에서 잰 색이 나오게 맞췄다. */
const RAMP_AT = [-1.2, -0.85, -0.55, -0.42, -0.3, -0.08, 0.15, 0.33, 0.44, 0.5, 0.62, 0.8, 1.2];
/** 조각이 겹치는 폭(m). 이웃한 조각 사이로 바탕이 비치지 않게 한다. */
const SEAM = 0.004;

/** 부위의 밝기. bias는 빛의 세기에 더하는 값, warm은 꼬리 쪽 색 단계를 섞는 비율, rim은 가장자리 밝은 테의 세기다. */
interface Tone {
  bias: number;
  warm: number;
  rim: number;
  /** 이 색으로 물들이는 비율(먼 쪽 다리) */
  tint?: number;
  /** 다리의 청록 색 단계를 섞는 비율 */
  limb?: number;
  /** 가장자리 사이의 밝기 차이에 곱한다. 가는 다리는 1보다 작게 둔다. */
  contrast?: number;
}

interface Shade {
  cool: number[];
  warm: number[];
  limb: number[];
  rim: number;
  tintColor: number;
  key: Point;
  fill: Point;
}

type Look = GameConfig['look'];

/** 설정의 색 일곱 개에서 색 단계를 만든다. 차가운 쪽은 몸통, 따뜻한 쪽은 꼬리다(그림의 꼬리는 옆구리보다 노랗고 밝다). */
function shadeFor(look: Look, side: number): Shade {
  // light는 옆구리 색과 밝은 면 사이의 단계다
  const ramp = (belly: number, body: number, light: number): number[] => [
    darken(belly, 0.35),
    darken(belly, 0.62),
    belly,
    mix(belly, body, 0.3),
    mix(belly, body, 0.62),
    mix(belly, body, 0.86),
    body,
    mix(body, look.colorHead, 0.55),
    light,
    mix(look.colorHead, look.colorUpper, 0.85),
    look.colorUpper,
    mix(look.colorUpper, look.colorBack, 0.3),
    mix(look.colorUpper, look.colorBack, 0.65),
  ];
  return {
    cool: ramp(look.colorBelly, look.colorBody, look.colorHead),
    warm: ramp(mix(look.colorBelly, look.colorTail, 0.2), look.colorTail, mix(look.colorTail, look.colorUpper, 0.3)),
    // 그림의 가까운 쪽 다리는 턱과 같은 청록이고, 색 단계가 끊기지 않고 부드럽게 넘어간다
    limb: [0.4, 0.55, 0.68, 0.76, 0.84, 0.93].map((k) => darken(look.colorThroat, k)).concat(
      look.colorThroat,
      [0.22, 0.35, 0.5, 0.68].map((t) => mix(look.colorThroat, look.colorUpper, t)),
      [0.8, 0.92].map((t) => mix(look.colorThroat, look.colorBack, t)),
    ),
    rim: look.colorBack,
    tintColor: look.colorFarLeg,
    // 그림은 왼쪽을 본다(side -1). 오른쪽을 보면 빛의 좌우를 뒤집는다
    key: { x: -side * KEY.x, y: KEY.y },
    fill: { x: -side * FILL.x, y: FILL.y },
  };
}

function rampColor(shade: Shade, s: number, tone: Tone): number {
  const last = RAMP_AT.length - 1;
  let i = 0;
  while (i < last - 1 && s > RAMP_AT[i + 1]) i += 1;
  const t = clamp01((s - RAMP_AT[i]) / (RAMP_AT[i + 1] - RAMP_AT[i]));
  const at = (ramp: readonly number[]): number => mix(ramp[i], ramp[i + 1], t);
  let color = at(shade.cool);
  if (tone.warm > 0) color = mix(color, at(shade.warm), Math.min(1, tone.warm));
  if (tone.limb) color = mix(color, at(shade.limb), Math.min(1, tone.limb));
  return color;
}

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
const smoothstep = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

/**
 * 관을 가로지르는 그라데이션. p는 관의 한쪽 가장자리(v = 1)를 향하는 단위 벡터다.
 * 표면이 빛을 보는 정도(v가 가장자리로 갈수록 p 쪽을, 가운데는 화면 앞쪽을 본다)로 색 단계를 고르고,
 * 빛을 보는 가장자리에는 그림의 등처럼 밝은 테를 얹는다.
 */
function toneStops(shade: Shade, p: Point, tone: Tone): Stop[] {
  const k = p.x * shade.key.x + p.y * shade.key.y;
  const f = p.x * shade.fill.x + p.y * shade.fill.y;
  const rim = tone.rim * clamp01((Math.abs(k) - 0.2) / 0.5);
  return ACROSS.map((v) => {
    const s = (tone.contrast ?? 1) * v * k + KEY_Z * Math.sqrt(1 - v * v) + FILL_GAIN * Math.max(0, v * f) + tone.bias;
    let color = rampColor(shade, s, tone);
    if (rim > 0) color = mix(color, shade.rim, rim * smoothstep((v * Math.sign(k) - 0.92) / 0.06));
    if (tone.tint) color = mix(color, shade.tintColor, tone.tint);
    return [(v + 1) / 2, color] as const;
  });
}

// ---- 도형 ----

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** 닫힌 윤곽을 Catmull-Rom 곡선으로 고른다 */
function smoothClosed(points: readonly Point[], steps: number): Point[] {
  const n = points.length;
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [points[(i + n - 1) % n], points[i], points[(i + 1) % n], points[(i + 2) % n]];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const [t2, t3] = [t * t, t * t * t];
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  return out;
}

/**
 * 위 선과 아래 선 사이를 얇게 썬 조각들. 조각마다 아래에서 위로 가는 그라데이션을 만든다. 그라데이션은 조각의 위아래 변에 수직으로 둔다.
 * 그래야 이웃한 조각이 맞닿는 변에서 색이 이어지고(변을 비스듬히 썰어도 줄이 지지 않는다), 그 방향이 곧 표면이 바라보는 쪽이다.
 * toneAt은 조각 번호로 그 자리의 밝기를 준다.
 */
function slices(top: readonly Point[], bottom: readonly Point[], toneAt: (i: number) => Tone, shade: Shade, out: Paint[]): void {
  const n = Math.min(top.length, bottom.length);
  for (let i = 0; i < n - 1; i++) {
    const [tm, bm] = [mid(top[i], top[i + 1]), mid(bottom[i], bottom[i + 1])];
    const edge = { x: top[i + 1].x - top[i].x + bottom[i + 1].x - bottom[i].x, y: top[i + 1].y - top[i].y + bottom[i + 1].y - bottom[i].y };
    const edgeLength = Math.hypot(edge.x, edge.y);
    if (edgeLength < 1e-9) continue;
    let p = { x: edge.y / edgeLength, y: -edge.x / edgeLength };
    let across = (tm.x - bm.x) * p.x + (tm.y - bm.y) * p.y;
    if (across < 0) {
      p = { x: -p.x, y: -p.y };
      across = -across;
    }
    if (across < 1e-5) continue;
    // 다음 조각 쪽으로 조금 겹친다. 마지막 조각은 윤곽 밖으로 나가지 않게 그대로 둔다
    const [a0, a1] = [mid(top[i], bottom[i]), mid(top[i + 1], bottom[i + 1])];
    const along = dist(a0, a1) || 1;
    const lap = i < n - 2 ? SEAM / along : 0;
    const [ex, ey] = [(a1.x - a0.x) * lap, (a1.y - a0.y) * lap];
    out.push({
      kind: 'poly',
      points: [top[i], { x: top[i + 1].x + ex, y: top[i + 1].y + ey }, { x: bottom[i + 1].x + ex, y: bottom[i + 1].y + ey }, bottom[i]],
      fill: { from: bm, to: { x: bm.x + p.x * across, y: bm.y + p.y * across }, stops: toneStops(shade, p, toneAt(i)) },
    });
  }
}

/** 관의 가운데 선 위의 점. r은 반지름이다. */
type Station = Sample;

interface Tube {
  top: Point[];
  bottom: Point[];
  outline: Point[];
  /** 둥근 끝을 칠할 반원(시작, 끝) */
  caps: { points: Point[]; from: Point; to: Point; p: Point; index: number }[];
}

/** 가운데 선과 반지름으로 관의 양쪽 가장자리와 윤곽을 만든다. round는 시작과 끝을 둥글게 닫을지다. */
function tube(stations: readonly Station[], round: { start: boolean; end: boolean }): Tube {
  const n = stations.length;
  const top: Point[] = [];
  const bottom: Point[] = [];
  const frames = stations.map((s, i) => {
    const [a, b] = [stations[Math.max(0, i - 1)], stations[Math.min(n - 1, i + 1)]];
    const length = dist(a, b) || 1;
    const t = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
    // 가운데 선이 오른쪽으로 갈 때 위쪽이 top이다
    const nrm = { x: t.y, y: -t.x };
    top.push({ x: s.x + nrm.x * s.r, y: s.y + nrm.y * s.r });
    bottom.push({ x: s.x - nrm.x * s.r, y: s.y - nrm.y * s.r });
    return { t, nrm };
  });
  const arc = (index: number, from: Point, through: Point): Point[] => {
    const s = stations[index];
    return [1, 2, 3, 4, 5, 6, 7].map((k) => {
      const a = (k / 8) * Math.PI;
      return { x: s.x + (from.x * Math.cos(a) + through.x * Math.sin(a)) * s.r, y: s.y + (from.y * Math.cos(a) + through.y * Math.sin(a)) * s.r };
    });
  };
  const neg = (v: Point): Point => ({ x: -v.x, y: -v.y });
  const caps: Tube['caps'] = [];
  const endArc = round.end && stations[n - 1].r > 1e-4 ? arc(n - 1, frames[n - 1].nrm, frames[n - 1].t) : [];
  const startArc = round.start && stations[0].r > 1e-4 ? arc(0, neg(frames[0].nrm), neg(frames[0].t)) : [];
  if (endArc.length) caps.push({ points: [top[n - 1], ...endArc, bottom[n - 1]], from: bottom[n - 1], to: top[n - 1], p: frames[n - 1].nrm, index: n - 1 });
  if (startArc.length) caps.push({ points: [bottom[0], ...startArc, top[0]], from: bottom[0], to: top[0], p: frames[0].nrm, index: 0 });
  return { top, bottom, outline: [...top, ...endArc, ...[...bottom].reverse(), ...startArc], caps };
}

/** 관을 칠한다. toneAt은 가운데 선의 점 번호로 그 자리의 밝기를 준다. */
function tubePaint(shape: Tube, toneAt: (i: number) => Tone, shade: Shade, out: Paint[]): void {
  for (const cap of shape.caps) {
    out.push({ kind: 'poly', points: cap.points, fill: { from: cap.from, to: cap.to, stops: toneStops(shade, cap.p, toneAt(cap.index)) } });
  }
  slices(shape.top, shape.bottom, toneAt, shade, out);
}

type At = (p: Px) => Point;

/** 그림의 점을 뼈대에 묶어 세계 좌표로 옮기는 함수를 만든다 */
function skinner(pose: ToriPose, scale: DrawScale): { skin: At; onHead: At } {
  const { torso, head, flip, tailJoints } = pose;
  const arch = pose.arch ?? 0;
  // 그림의 점을 몸 좌표(m, 오른쪽을 볼 때 x가 앞)로. 몸통은 어깨와 엉덩이 가운데를, 머리는 머리 충돌 구의 가운데를 기준으로 줄인다.
  const torsoLocal = ([x, y]: Px): Point => ({ x: scale.dx - (x - TORSO_AT[0]) * PX * scale.x, y: (y - TORSO_AT[1]) * PX * scale.y });
  const headLocal = ([x, y]: Px): Point => ({ x: -(x - HEAD_AT[0]) * PX * scale.head, y: (y - HEAD_AT[1]) * PX * scale.head });
  // 몸통은 휜 등뼈(look.ts의 onSpine)에 얹는다. 휨이 0이면 단단한 몸통과 같다.
  const onTorso: At = (p) => onSpine(torso, arch, flip, torsoLocal(p));
  const onHead: At = (p) => toWorld(head, flip, headLocal(p));
  // 꼬리의 첫 마디가 그림 속 방향에서 돈 만큼, 엉덩이를 밑동 관절 둘레로 돌린다. 그림 속 방향은 휜 등뼈의 밑동 자리에서 잰다.
  const rootX = TORSO_AT[0] + (scale.dx - scale.rootU) / (PX * scale.x);
  const rump = { from: rootX - RUMP_HALF, to: rootX + RUMP_HALF };
  let turn = 0;
  const hip = tailJoints[0];
  if (tailJoints.length > 1) {
    const pelvis = spineAngle(torso, arch, flip, scale.rootU);
    const rest = toWorld({ x: 0, y: 0, angle: pelvis }, flip, { x: -Math.cos(TAIL_REST_DEG * DEG), y: Math.sin(TAIL_REST_DEG * DEG) });
    const now = { x: tailJoints[1].x - hip.x, y: tailJoints[1].y - hip.y };
    turn = Math.atan2(now.y, now.x) - Math.atan2(rest.y, rest.x);
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  }
  const skin: At = (p) => {
    const base = onTorso(p);
    const toHead = 1 - smoothstep((p[0] - NECK.from) / (NECK.to - NECK.from));
    if (toHead > 0) {
      const h = onHead(p);
      return { x: base.x + (h.x - base.x) * toHead, y: base.y + (h.y - base.y) * toHead };
    }
    const toTail = smoothstep((p[0] - rump.from) / (rump.to - rump.from));
    if (toTail > 0 && turn !== 0) {
      const a = turn * toTail;
      const [dx, dy] = [base.x - hip.x, base.y - hip.y];
      return { x: hip.x + dx * Math.cos(a) - dy * Math.sin(a), y: hip.y + dx * Math.sin(a) + dy * Math.cos(a) };
    }
    return base;
  };
  return { skin, onHead };
}

interface EllipseAt {
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle: number;
}

/** 그림 속 타원을 세계 좌표의 타원으로. 좌우 배율이 줄면(돌아서는 중) 함께 눌린다. */
function ellipseAt(at: At, [cx, cy]: Px, rx: number, ry: number, tiltDeg = 0): EllipseAt {
  const c = at([cx, cy]);
  const t = tiltDeg * DEG;
  const ax = at([cx + Math.cos(t) * rx, cy + Math.sin(t) * rx]);
  const ay = at([cx - Math.sin(t) * ry, cy + Math.cos(t) * ry]);
  return { x: c.x, y: c.y, rx: dist(ax, c), ry: dist(ay, c), angle: Math.atan2(ax.y - c.y, ax.x - c.x) };
}

function ellipsePoints(e: EllipseAt, count = 20): Point[] {
  const [cos, sin] = [Math.cos(e.angle), Math.sin(e.angle)];
  return Array.from({ length: count }, (_, k) => {
    const a = (k / count) * Math.PI * 2;
    const [ux, uy] = [Math.cos(a) * e.rx, Math.sin(a) * e.ry];
    return { x: e.x + ux * cos - uy * sin, y: e.y + ux * sin + uy * cos };
  });
}

/** 가운데가 진하고 가장자리로 사라지는 부드러운 얼룩 */
function blob(e: EllipseAt, color: number, alpha: number, core = 0): Paint {
  return { kind: 'ellipse', ...e, fill: [[0, color, alpha], [core, color, alpha], [1, color, 0]] };
}

// ---- 몸통 ----

interface TrunkShape {
  top: Point[];
  bottom: Point[];
  outline: Point[];
}

function trunkShape(skin: At): TrunkShape {
  const top = smooth(TRUNK.map(([x, back]) => skin([x, back])), TRUNK_STEPS);
  const bottom = smooth(TRUNK.map(([x, , belly]) => skin([x, belly])), TRUNK_STEPS);
  return { top, bottom, outline: [...top, ...[...bottom].reverse()] };
}

/** 조각 번호로 그 자리의 그림 속 x */
function trunkX(i: number): number {
  const at = Math.min(TRUNK.length - 1, (i + 0.5) / TRUNK_STEPS);
  const k = Math.min(TRUNK.length - 2, Math.floor(at));
  return TRUNK[k][0] + (TRUNK[k + 1][0] - TRUNK[k][0]) * (at - k);
}

/** 몸통의 밝기. 엉덩이부터는 꼬리의 색 단계로 넘어간다. */
function trunkTone(i: number): Tone {
  return { bias: -0.15, warm: smoothstep((trunkX(i) - 820) / 200), rim: 1 };
}

/** 몸통 윤곽(목 앞에서 엉덩이 뒤까지). 테스트에서 뼈대를 따라가는지 볼 때 쓴다. */
export function trunkOutline(config: GameConfig, pose: ToriPose): Point[] {
  return trunkShape(skinner(pose, drawScale(config)).skin).outline;
}

/** 머리 윤곽 */
export function headOutline(config: GameConfig, pose: ToriPose): Point[] {
  return smoothClosed(HEAD.map(skinner(pose, drawScale(config)).onHead), 3);
}

// ---- 머리 ----

function headPaints(look: Look, at: At, outline: readonly Point[]): { farEye: Paint[]; farEyeOutline: Point[]; head: Paint[] } {
  const r = (px: number): number => px * PX * look.headScale;
  const upper = look.colorUpper;
  const head = look.colorHead;
  const throat = look.colorThroat;
  /** 눈 아래에서 입까지의 밝은 청록 */
  const lip = mix(throat, look.colorBack, 0.26);

  // 먼 쪽 눈: 검은 테, 흰자, 앞쪽으로 흰자를 초승달만큼 남기고 치우친 눈동자, 반짝임
  const far = FAR_EYE;
  const farAt = (grow: number, shift = 0): EllipseAt => ellipseAt(at, [far.at[0] + shift, far.at[1]], far.rx + grow, far.ry + grow, far.tilt);
  const farEye: Paint[] = [
    { kind: 'ellipse', ...farAt(far.ring), fill: 0x0a0a0a },
    { kind: 'ellipse', ...farAt(0), fill: [[0, 0xffffff], [0.8, 0xffffff], [1, 0xd4d9dc]] },
    { kind: 'ellipse', ...ellipseAt(at, [far.at[0] + far.shift, far.at[1]], far.rx - far.shift * 0.6, far.ry - 1.2, far.tilt), fill: [[0, 0x000000], [0.85, 0x060606], [1, 0x1c140d]] },
    { kind: 'ellipse', ...ellipseAt(at, [far.glint[0], far.glint[1]], far.glint[2], far.glint[3], far.glint[4]), fill: 0xffffff },
  ];

  const crown = smooth(HEAD.slice(CROWN.from, CROWN.to + 1).map(at), 3);
  const jaw = [...smooth(JAW.slice(0, MOUTH.length).map(at), 3), ...smooth(JAW.slice(MOUTH.length).map(at), 2)];
  const eye = ellipseAt(at, EYE.at, EYE.outline, EYE.outline);
  const inside: Paint[] = [
    // 바탕: 정수리는 밝고 입 높이로 내려가며 청록이 섞인다
    {
      kind: 'poly',
      points: outline,
      fill: {
        from: at(HEAD_AXIS.top),
        to: at(HEAD_AXIS.mouth),
        stops: [
          [0, mix(head, upper, 0.6)],
          [0.12, mix(head, upper, 0.22)],
          [0.4, head],
          [0.72, mix(head, lip, 0.6)],
          [1, lip],
        ],
      },
    },
    // 주둥이 끝으로 갈수록 청록이 섞인다
    blob(ellipseAt(at, [84, 432], 62, 50), throat, 0.4),
    // 뒤통수 쪽 뺨은 빛을 받아 밝다
    blob(ellipseAt(at, [330, 402], 34, 48, 20), mix(head, upper, 0.55), 0.6),
    // 정수리 바로 아래의 밝은 면
    blob(ellipseAt(at, [255, 316], 88, 20, 13), upper, 0.55),
    // 입 아래의 턱은 청록이고 턱 밑으로 갈수록 어둡다
    {
      kind: 'poly',
      points: jaw,
      fill: { from: at(HEAD_AXIS.mouth), to: at(HEAD_AXIS.chin), stops: [[0, throat], [0.55, darken(throat, 0.95)], [1, darken(throat, 0.8)]] },
    },
    blob(ellipseAt(at, [195, 488], 112, 24, 2), mix(throat, look.colorBack, 0.24), 0.5),
    blob(ellipseAt(at, [215, 544], 150, 24), darken(look.colorBelly, 0.8), 0.5),
    // 두 눈 사이의 이마
    { kind: 'poly', points: smoothClosed(FOREHEAD.map(at), 3), fill: { from: at([150, 300]), to: at([150, 358]), stops: [[0, mix(upper, look.colorBack, 0.2)], [1, mix(head, upper, 0.55)]] } },
    // 눈두덩의 그늘과 눈 밑의 주름
    { kind: 'ellipse', ...ellipseAt(at, SOCKET.at, SOCKET.r, SOCKET.r), fill: [[0, darken(head, 0.62), 0.5], [0.76, darken(head, 0.62), 0.5], [1, darken(head, 0.62), 0]] },
    blob(ellipseAt(at, [150, 425], 26, 7, -5), darken(head, 0.55), 0.4),
    // 정수리에서 뒤통수로 넘어가는 밝은 테. 윤곽 위에 굵게 긋고 안쪽 절반만 남긴다
    { kind: 'line', points: crown, width: r(CROWN.width * 2), color: look.colorBack, alpha: 0.95 },
    { kind: 'line', points: smooth(MOUTH.map(at), 3), width: MOUTH_LINE.width, color: MOUTH_LINE.color },
    ...NOSTRILS.map(([x, y, rx, ry]): Paint => ({ kind: 'ellipse', ...ellipseAt(at, [x, y], rx, ry, -25), fill: MOUTH_LINE.color })),
  ];
  const pupil = ellipseAt(at, EYE.pupilAt, EYE.pupil, EYE.pupil);
  const headPaint: Paint[] = [
    { kind: 'clip', points: outline, paints: inside },
    { kind: 'ellipse', ...eye, fill: 0x0a0a0a },
    { kind: 'ellipse', ...ellipseAt(at, EYE.at, EYE.white, EYE.white), fill: [[0, 0xffffff], [0.86, 0xffffff], [1, 0xcfd5d8]] },
    { kind: 'ellipse', ...pupil, fill: [[0, 0x000000], [0.82, 0x040404], [0.94, 0x1c130c], [1, 0x000000]] },
    ...EYE_GLINTS.map(([x, y, rx, ry, tilt, alpha]): Paint => ({ kind: 'ellipse', ...ellipseAt(at, [x, y], rx, ry, tilt), fill: 0xffffff, alpha })),
  ];
  return { farEye, farEyeOutline: ellipsePoints(farAt(far.ring)), head: headPaint };
}

// ---- 다리 ----

export interface LegPose {
  front: boolean;
  near: boolean;
  /** 어깨나 엉덩이, 무릎, 발이 바닥에 닿는 자리 */
  hip: Point;
  knee: Point;
  foot: Point;
}

/** 다리 굵기(반지름, legWidth에 대한 비율)가 어깨(0)에서 무릎(1)을 지나 발목(2)까지 변하는 모양. 그림에서 쟀다. */
const LIMB_FRONT: readonly Px[] = [[0, 0.5], [0.5, 0.47], [0.85, 0.43], [1, 0.45], [1.25, 0.4], [1.7, 0.3], [2, 0.21]];
const LIMB_HIND: readonly Px[] = [[0, 0.52], [0.5, 0.5], [1, 0.38], [1.35, 0.31], [1.7, 0.25], [2, 0.19]];
/** 무릎을 둥글게 돌리는 구간(윗다리의 끝과 아랫다리의 처음, 각 다리 길이에 대한 비율) */
const KNEE_ROUND = 0.18;
/** 먼 쪽 다리는 조금 가늘게 그려 뒤에 있어 보이게 한다 */
const FAR_SCALE = 0.9;
/** 먼 쪽 다리의 윗다리가 화면에서 짧아 보이는 비율 */
const FAR_UPPER = 0.6;
/**
 * 손바닥과 발가락. 손바닥은 발목에서 앞으로 납작하게 뻗고, 그 끝에서 짧고 끝이 둥근 발가락 넷이 부채꼴로 퍼진다.
 * [발이 향하는 쪽으로 뻗는 길이(m), 바닥에서 뜬 높이(m)]. 먼 쪽 발가락일수록 화면에서 조금 위에 놓인다.
 */
const PALM: readonly Px[] = [
  [0.04, 0.015],
  [0.085, 0.01],
];
const TOES: readonly Px[] = [
  [0.15, -0.002],
  [0.172, 0.004],
  [0.165, 0.012],
  [0.145, 0.02],
];
const BACK_TOE: Px = [-0.05, 0.008];
/** 뒷발은 앞발보다 길다 */
const HIND_FOOT = 1.25;

function profile(table: readonly Px[], q: number): number {
  for (let i = 1; i < table.length; i++) {
    if (q <= table[i][0]) {
      const t = (q - table[i - 1][0]) / (table[i][0] - table[i - 1][0]);
      return table[i - 1][1] + (table[i][1] - table[i - 1][1]) * t;
    }
  }
  return table[table.length - 1][1];
}

interface LegShape {
  /** 바깥 윤곽들(다리, 손바닥, 발가락). 외곽선과 그림자에 쓴다. */
  outlines: Point[][];
  paints: Paint[];
}

/**
 * 다리 하나. 어깨에서 무릎을 둥글게 돌아 발목까지 가는 관과, 바닥에 퍼진 손바닥과 발가락이다.
 * side는 토리가 보는 쪽(오른쪽 1)이고 발가락은 그쪽으로 뻗는다.
 */
function legShape(config: GameConfig, shade: Shade, leg: LegPose, side: number): LegShape {
  const { front, near, hip, foot } = leg;
  const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  // 먼 쪽 다리는 몸 건너편으로 벌어져 있어 윗다리가 짧아 보인다. 그림의 먼 쪽 앞다리는 팔꿈치가 가슴 뒤에 숨고
  // 아래팔만 가슴 밑에서 앞으로 뻗어 턱 밑을 채운다. 이것이 없으면 목 밑이 비어 목이 길어 보인다
  const knee = near ? leg.knee : lerp(hip, leg.knee, FAR_UPPER);
  const w = config.look.legWidth * (near ? 1 : FAR_SCALE);
  const table = front ? LIMB_FRONT : LIMB_HIND;
  const ankleR = profile(table, 2) * w;
  // 발이 바닥에 닿는 자리에서 발목은 반지름만큼 떠 있다
  const ankle = { x: foot.x, y: foot.y - ankleR * 0.9 };
  const center: { p: Point; q: number }[] = [];
  for (let i = 0; i <= 3; i++) center.push({ p: lerp(hip, knee, (i / 3) * (1 - KNEE_ROUND)), q: (i / 3) * (1 - KNEE_ROUND) });
  const [k0, k2] = [lerp(hip, knee, 1 - KNEE_ROUND), lerp(knee, ankle, KNEE_ROUND)];
  for (let i = 1; i <= 5; i++) {
    const t = i / 5;
    const u = 1 - t;
    center.push({ p: { x: u * u * k0.x + 2 * u * t * knee.x + t * t * k2.x, y: u * u * k0.y + 2 * u * t * knee.y + t * t * k2.y }, q: 1 - KNEE_ROUND + t * 2 * KNEE_ROUND });
  }
  for (let i = 1; i <= 3; i++) center.push({ p: lerp(knee, ankle, KNEE_ROUND + (i / 3) * (1 - KNEE_ROUND)), q: 1 + KNEE_ROUND + (i / 3) * (1 - KNEE_ROUND) });
  const stations: Station[] = center.map(({ p, q }) => ({ ...p, r: profile(table, q) * w }));

  // 가까운 쪽 다리는 청록이다. 앞다리는 아래팔이 몸 그늘에 들어 어둡고, 뒷다리는 넓적다리가 가장 밝다(그림)
  const [upperBias, lowerBias] = front ? [-0.1, -0.62] : [0.26, -0.3];
  const tone = (q: number): Tone =>
    near
      ? { bias: upperBias + (lowerBias - upperBias) * smoothstep((q - 0.7) / 0.8), warm: 0, rim: 0.6, limb: 1, contrast: 0.55 }
      : { bias: -0.75, warm: 0, rim: 0.2, tint: 0.72 };
  const limb = tube(stations, { start: true, end: true });
  const paints: Paint[] = [];
  const outlines: Point[][] = [];

  // 손바닥과 발가락은 다리 뒤에 먼저 그린다
  const reach = front ? 1 : HIND_FOOT;
  const footTone: Tone = near ? { bias: front ? -0.05 : 0.3, warm: 0, rim: 0.4, limb: 1, contrast: 0.5 } : { bias: -0.6, warm: 0, rim: 0.2, tint: 0.6 };
  const piece = (points: Station[]): void => {
    const shape = tube(points, { start: true, end: true });
    outlines.push(shape.outline);
    tubePaint(shape, () => footTone, shade, paints);
  };
  const along = ([length, lift]: Px, r: number): Station => ({ x: foot.x + side * length * reach, y: foot.y - lift - r * 0.9, r });
  const palmEnd = along(PALM[1], w * 0.12);
  piece([{ ...ankle, r: ankleR }, along(PALM[0], w * 0.16), palmEnd]);
  for (const toe of TOES) piece([{ ...palmEnd, r: w * 0.09 }, along(toe, w * 0.055)]);
  piece([{ ...ankle, r: w * 0.11 }, along(BACK_TOE, w * 0.06)]);

  outlines.unshift(limb.outline);
  tubePaint(limb, (i) => tone(center[Math.min(center.length - 1, i)].q), shade, paints);
  return { outlines, paints };
}

// ---- 꼬리 ----

/** 꼬리의 밝기. 그림의 꼬리는 옆구리보다 노랗고 밝다. */
const TAIL_TONE: Tone = { bias: -0.12, warm: 1, rim: 1 };
/** 켜진 비늘 둘레의 은은한 빛(반지름 배율과 불투명도). 회의에서 "살짝 띄게"로 정했다(PLAN 2.5). */
const GLOW = { scale: 2, alpha: 0.42 };
/** 비늘이 꼬리 폭에서 차지하는 비율의 상한. 가는 끝 쪽에서 비늘이 꼬리 밖으로 나가지 않게 한다. */
const SPOT_FILL = 0.95;

type TailSamples = ReturnType<typeof tailSamples>;

function tailShape(samples: TailSamples, caps: { body: boolean; tip: boolean }): Tube {
  return tube(samples, { start: caps.body, end: caps.tip });
}

/**
 * 회귀 비늘. 자를 수 있는 구간마다 하나씩 있다(그림의 푸른 점). 붙어 있는 꼬리의 비늘은 켜져 있고(lit),
 * 잘려 나간 조각의 비늘은 꺼진다.
 */
function spotPaints(config: GameConfig, samples: TailSamples, lit: boolean): Paint[] {
  const { look } = config;
  const out: Paint[] = [];
  for (const p of spotPlaces(config, samples)) {
    const r = Math.min(look.spotSize, p.r * SPOT_FILL);
    if (r <= 0) continue;
    const disc = { x: p.x, y: p.y, rx: r, ry: r };
    if (lit) {
      out.push({ kind: 'ellipse', x: p.x, y: p.y, rx: r * GLOW.scale, ry: r * GLOW.scale, fill: [[0, look.colorSpot, GLOW.alpha], [0.5, look.colorSpot, GLOW.alpha], [1, look.colorSpot, 0]] });
      out.push({ kind: 'ellipse', ...disc, fill: look.colorSpotRim });
      out.push({
        kind: 'ellipse',
        x: p.x,
        y: p.y,
        rx: r * 0.88,
        ry: r * 0.88,
        fill: [[0, look.colorSpotCore], [0.35, look.colorSpotCore], [0.72, look.colorSpot], [1, mix(look.colorSpot, look.colorSpotRim, 0.55)]],
      });
    } else {
      out.push({ kind: 'ellipse', ...disc, fill: look.colorOutline });
      out.push({ kind: 'ellipse', x: p.x, y: p.y, rx: r * 0.82, ry: r * 0.82, fill: look.colorSpotOff });
    }
  }
  return out;
}

/** 윤곽들을 굵은 선으로 그어 외곽선이나 밝은 테를 만든다. 안쪽 절반은 뒤에 칠하는 면이 덮는다. */
function strokeAll(outlines: readonly (readonly Point[])[], grow: number, color: number, out: Paint[], alpha = 1): void {
  for (const points of outlines) if (points.length > 2) out.push({ kind: 'line', points, width: grow * 2, color, alpha, closed: true });
}

/** 바깥 밝은 테의 불투명도. 불투명하면 스티커 테두리처럼 보인다. */
const RIM_ALPHA = 0.6;

function rims(look: Look, outlines: readonly (readonly Point[])[], out: Paint[]): void {
  if (look.rim > 0) strokeAll(outlines, look.outline + look.rim, look.colorRim, out, RIM_ALPHA);
  if (look.outline > 0) strokeAll(outlines, look.outline, look.colorOutline, out);
}

/**
 * 잘려 나간 꼬리 조각. joints는 몸 쪽 관절부터 마디마다 먼 끝까지의 자리, first는 첫 마디의 꼬리 전체에서의 번호,
 * pointed는 원래 꼬리 끝이 붙어 있는지, side는 잘린 순간 토리가 보던 쪽이다. 잘린 자리는 평평하게 끝난다.
 */
export function severedPaint(config: GameConfig, joints: readonly Point[], first: number, pointed: boolean, side: number): Paint[] {
  const shade = shadeFor(config.look, side);
  const samples = tailSamples(config, joints, first, pointed);
  const shape = tailShape(samples, { body: false, tip: false });
  const out: Paint[] = [];
  rims(config.look, [shape.outline], out);
  out.push({ kind: 'poly', points: shape.outline, fill: config.look.colorTail });
  tubePaint(shape, () => TAIL_TONE, shade, out);
  out.push(...spotPaints(config, samples, false));
  return out;
}

// ---- 전체 ----

export interface ToriPose {
  /** 몸통 충돌 상자와 머리 충돌 구의 자세 */
  torso: Pose;
  head: Pose;
  /** 등뼈가 어깨와 엉덩이 사이에서 휜 각(라디안, look.ts의 bendLocal). 양수면 등이 솟는다. 없으면 0이다. */
  arch?: number;
  /** 좌우 배율. 오른쪽을 보면 1, 왼쪽이면 -1, 돌아서는 중에는 그 사이다. */
  flip: number;
  /** 꼬리 관절 자리. 밑동 관절부터 마디마다 먼 끝까지(마디 수 + 1개) */
  tailJoints: readonly Point[];
  /** 첫 마디의 꼬리 전체에서의 번호와, 맨 끝이 자르지 않은 꼬리 끝인지 */
  tailFirst: number;
  pointed: boolean;
  legs: readonly LegPose[];
  /** 몸통 아래 바닥의 높이(세계 y). 있으면 바닥에 그림자를 깐다. */
  ground?: number | null;
}

/**
 * 목과 어깨의 그늘. 그림에서 목은 등 쪽의 밝은 띠 아래가 머리 그늘에 들어 옆구리보다 어두운 청록이고, 그 경계가 면이 꺾인 듯 또렷하다.
 * edge는 그 경계(밝은 띠의 아랫선)이고, 어깨를 지나며 from에서 to(그림 x)까지 옅어진다.
 */
const NECK_SHADE = {
  edge: [[300, 446], [340, 478], [376, 520], [420, 575], [480, 614], [540, 636], [600, 650], [670, 660]] as Px[],
  from: 330,
  to: 660,
  alpha: 0.9,
};
/** 목 앞(턱 밑에서 가슴까지)의 아랫선은 바닥에서 되비친 빛으로 조금 밝다 */
const THROAT_LIGHT = { from: 6, to: 14, width: 0.03, alpha: 0.36 };
/** 머리가 목에 바짝 드리우는 그늘이 떨어지는 거리(그림 px)와 진하기 */
const HEAD_SHADOW = { dx: 10, dy: 16, alpha: 0.45 };
/** 가까운 쪽 다리가 옆구리에 드리우는 그늘이 떨어지는 거리(m)와 진하기 */
const LEG_SHADOW = { dx: 0.019, dy: 0.013, alpha: 0.42 };
/** 바닥 그림자. 몸통 가운데 아래에 깔리고, 몸이 바닥에서 fade(m)만큼 뜨면 사라진다. */
const GROUND_SHADOW = { rx: 0.78, ry: 0.05, alpha: 0.4, fade: 0.9 };

/**
 * 토리 전체를 칠하는 목록. 뒤에서 앞으로 바닥 그림자, 밝은 테와 외곽선, 먼 쪽 다리, 꼬리와 회귀 비늘, 몸통과 그 위의 그늘,
 * 먼 쪽 눈, 머리, 가까운 쪽 다리 순서다. 테와 외곽선은 모든 부위의 윤곽을 먼저 그어서 부위 사이에는 남지 않고 바깥에만 남는다.
 */
export function toriPaint(config: GameConfig, pose: ToriPose): Paint[] {
  const { look } = config;
  const side = pose.flip >= 0 ? 1 : -1;
  const shade = shadeFor(look, side);
  const scale = drawScale(config);
  const { skin, onHead } = skinner(pose, scale);
  const out: Paint[] = [];

  const trunk = trunkShape(skin);
  const headLine = smoothClosed(HEAD.map(onHead), 3);
  const head = headPaints(look, onHead, headLine);
  const samples = tailSamples(config, pose.tailJoints, pose.tailFirst, pose.pointed);
  const tail = tailShape(samples, { body: true, tip: false });
  const legs = pose.legs.map((leg) => ({ leg, shape: legShape(config, shade, leg, side) }));
  const far = legs.filter(({ leg }) => !leg.near);
  const near = legs.filter(({ leg }) => leg.near);

  if (pose.ground !== undefined && pose.ground !== null) {
    // 서 있는 높이(몸통 가운데에서 바닥까지)보다 뜬 만큼 옅어진다. 그림자는 어깨와 엉덩이 가운데 아래에, 몸통 그림의 가로 배율만큼 줄여 깐다.
    const height = pose.ground - pose.torso.y;
    const strength = clamp01(1 - (height - (config.torso.thickness / 2 + config.torso.clearance)) / GROUND_SHADOW.fade);
    if (strength > 0) {
      const a = GROUND_SHADOW.alpha * strength;
      const x = toWorld({ ...pose.torso, angle: 0 }, pose.flip, { x: scale.dx, y: 0 }).x;
      out.push({ kind: 'ellipse', x, y: pose.ground, rx: GROUND_SHADOW.rx * scale.x, ry: GROUND_SHADOW.ry, fill: [[0, 0x000000, a], [0.55, 0x000000, a * 0.6], [1, 0x000000, 0]] });
    }
  }

  // 먼 쪽 다리는 그늘 속에 있어 밝은 테를 두르지 않는다. 가는 다리에 테를 두르면 게임 화면 크기에서 다리가 밝아 보인다
  const lit = [tail.outline, trunk.outline, headLine, head.farEyeOutline, ...near.flatMap(({ shape }) => shape.outlines)];
  if (look.rim > 0) strokeAll(lit, look.outline + look.rim, look.colorRim, out, RIM_ALPHA);
  if (look.outline > 0) strokeAll([...far.flatMap(({ shape }) => shape.outlines), ...lit], look.outline, look.colorOutline, out);

  for (const { shape } of far) out.push(...shape.paints);

  out.push({ kind: 'poly', points: tail.outline, fill: look.colorTail });
  tubePaint(tail, () => TAIL_TONE, shade, out);
  out.push(...spotPaints(config, samples, true));

  // 몸통: 조각 사이로 바탕이 비치지 않게 한 번 칠하고 조각을 얹는다
  out.push({ kind: 'poly', points: trunk.outline, fill: look.colorBody });
  slices(trunk.top, trunk.bottom, trunkTone, shade, out);
  const shadowColor = darken(look.colorBelly, 0.75);
  const neckColor = mix(look.colorBelly, look.colorBody, 0.5);
  const onTrunk: Paint[] = [
    {
      kind: 'poly',
      points: [...smooth(NECK_SHADE.edge.map(skin), 3), skin([NECK_SHADE.to + 10, 820]), skin([150, 820]), skin([150, 440])],
      fill: {
        from: skin([NECK_SHADE.from, 600]),
        to: skin([NECK_SHADE.to, 600]),
        stops: [
          [0, mix(look.colorBelly, look.colorThroat, 0.28), 0.95],
          [0.45, mix(look.colorBelly, look.colorThroat, 0.42), NECK_SHADE.alpha],
          [0.75, neckColor, NECK_SHADE.alpha * 0.5],
          [1, neckColor, 0],
        ],
      },
    },
    { kind: 'line', points: smooth(TRUNK.slice(THROAT_LIGHT.from, THROAT_LIGHT.to + 1).map(([x, , belly]) => skin([x, belly])), 3), width: THROAT_LIGHT.width, color: mix(look.colorBody, look.colorTail, 0.6), alpha: THROAT_LIGHT.alpha },
    { kind: 'poly', points: smoothClosed(HEAD.map(([x, y]) => onHead([x + HEAD_SHADOW.dx, y + HEAD_SHADOW.dy])), 3), fill: shadowColor, alpha: HEAD_SHADOW.alpha },
  ];
  for (const { shape } of near) {
    const moved = shape.outlines[0].map((p) => ({ x: p.x + side * LEG_SHADOW.dx, y: p.y + LEG_SHADOW.dy }));
    onTrunk.push({ kind: 'poly', points: moved, fill: shadowColor, alpha: LEG_SHADOW.alpha });
  }
  for (const rib of RIBS) {
    onTrunk.push({ kind: 'line', points: smooth(rib.map(skin), 4), width: 0.006, color: mix(look.colorBody, look.colorHead, 0.7), alpha: 0.24 });
  }
  out.push({ kind: 'clip', points: trunk.outline, paints: onTrunk });

  out.push(...head.farEye);
  out.push(...head.head);

  for (const { shape } of near) {
    if (look.outline > 0) strokeAll(shape.outlines, look.outline, look.colorOutline, out);
    out.push(...shape.paints);
  }
  return out;
}
