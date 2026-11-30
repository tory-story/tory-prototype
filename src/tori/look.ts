import type { GameConfig } from '../config/defaults';
import type { Pose } from '../physics/world';
import type { Point } from '../rooms/rooms';

/**
 * 토리의 윤곽을 만드는 계산(PLAN 10절 2단계 묶음 바). Phaser를 쓰지 않아 Node에서 테스트한다.
 * 그리는 쪽(src/view/toriView.ts)은 여기서 나온 다각형과 원을 칠하기만 한다. 길이는 모두 m다.
 *
 * 꼬리, 몸통, 목은 등뼈 선 하나를 따라가는 띠다. 띠는 이웃한 두 점을 잇는 사다리꼴과 점마다 놓는 원으로 그린다.
 * 한 다각형으로 그리면 꼬리가 세게 굽은 안쪽에서 선이 엇갈려 찢어져 보이기 때문이다.
 * 같은 색으로 겹쳐 칠하므로 이음매는 보이지 않는다. 외곽선은 같은 모양을 두께만큼 키워 먼저 칠한다.
 */

/** 등뼈 선 위의 점. r은 띠 폭의 절반이다. */
export interface Sample extends Point {
  r: number;
}

export interface Circle extends Point {
  r: number;
}

/** 칠할 도형 묶음 */
export interface Shapes {
  polys: Point[][];
  circles: Circle[];
}

export const emptyShapes = (): Shapes => ({ polys: [], circles: [] });

/** 링크 사이를 곡선으로 고를 때 마디 하나를 나누는 수 */
export const TAIL_STEPS = 3;
/** 타원을 다각형으로 바꿀 때의 꼭짓점 수 */
const ELLIPSE_POINTS = 28;

/** 자세(pose)의 몸에 붙은 점을 세계 좌표로. flip은 좌우 배율이다(오른쪽 1, 왼쪽 -1, 돌아서는 중에는 그 사이). */
export function toWorld(pose: Pose, flip: number, local: Point): Point {
  const lx = local.x * flip;
  const cos = Math.cos(pose.angle);
  const sin = Math.sin(pose.angle);
  return { x: pose.x + cos * lx - sin * local.y, y: pose.y + sin * lx + cos * local.y };
}

/** 점들을 지나는 Catmull-Rom 곡선. 구간마다 steps개로 나누고 양 끝 점을 그대로 둔다. */
export function smooth(points: readonly Point[], steps: number): Point[] {
  if (points.length < 3 || steps <= 1) return points.map(({ x, y }) => ({ x, y }));
  const out: Point[] = [];
  const at = (i: number): Point => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const [t2, t3] = [t * t, t * t * t];
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  const last = points[points.length - 1];
  out.push({ x: last.x, y: last.y });
  return out;
}

export function pathLength(points: readonly Point[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return length;
}

/** 꼬리 전체(자르지 않은 꼬리)의 마디 수 */
export function totalLinks({ tail }: GameConfig): number {
  return tail.baseLinks + tail.sections * tail.linksPerSection;
}

/** 구간 번호로 그 구간 첫 마디의 꼬리 전체에서의 번호. 밑동(0)은 0번부터다. */
export function firstLinkIndex({ tail }: GameConfig, section: number): number {
  return section === 0 ? 0 : tail.baseLinks + (section - 1) * tail.linksPerSection;
}

/**
 * 꼬리 띠의 폭(전체 폭). u는 꼬리 전체에서 몇 번째 마디 자리인지(밑동이 0, 소수 가능)다.
 * 밑동에서 마지막 마디가 시작하는 곳까지 tailBase에서 tailTip으로 줄고, 자르지 않은 꼬리는 마지막 마디에서 0이 된다.
 * 자른 꼬리는 잘린 자리의 폭 그대로 끝나 뭉툭하다.
 */
export function tailWidth(config: GameConfig, u: number, pointed: boolean): number {
  const { tailBase, tailTip } = config.look;
  const last = totalLinks(config) - 1;
  if (last <= 0) return tailBase;
  if (u <= last) return tailBase + (tailTip - tailBase) * Math.max(0, u / last);
  return pointed ? tailTip * Math.max(0, 1 - (u - last)) : tailTip;
}

/**
 * 꼬리 띠의 등뼈. joints는 몸 쪽 관절부터 마디마다 먼 끝까지의 점(마디 수 + 1개)이다.
 * first는 첫 마디의 꼬리 전체에서의 번호이고, pointed는 맨 끝이 자르지 않은 꼬리 끝인지다. 몸 쪽부터 끝 쪽 순서로 돌려준다.
 */
export function tailSamples(config: GameConfig, joints: readonly Point[], first: number, pointed: boolean): (Sample & { u: number })[] {
  const points = smooth(joints, TAIL_STEPS);
  const steps = joints.length < 3 ? 1 : TAIL_STEPS;
  return points.map((p, j) => {
    const u = first + j / steps;
    return { x: p.x, y: p.y, r: tailWidth(config, u, pointed) / 2, u };
  });
}

/**
 * 등뼈를 따라가는 띠. grow만큼 키운다(외곽선과 테). round가 거짓인 끝은 둥글게 닫지 않고 잘라 낸 듯 평평하게 끝낸다.
 * 키울 때는 평평한 끝도 grow만큼 내밀어 외곽선이 끝을 감싸게 한다.
 */
export function tube(samples: readonly Sample[], grow: number, out: Shapes, round = { start: true, end: true }): void {
  const n = samples.length;
  if (n === 0) return;
  if (n === 1) {
    out.circles.push({ x: samples[0].x, y: samples[0].y, r: samples[0].r + grow });
    return;
  }
  const points = samples.map((s) => ({ ...s }));
  if (grow > 0) {
    extend(points, 0, 1, round.start ? 0 : grow);
    extend(points, n - 1, n - 2, round.end ? 0 : grow);
  }
  for (let i = 0; i < n - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 1e-6) continue;
    const [nx, ny] = [-(b.y - a.y) / length, (b.x - a.x) / length];
    const [ra, rb] = [a.r + grow, b.r + grow];
    out.polys.push([
      { x: a.x + nx * ra, y: a.y + ny * ra },
      { x: b.x + nx * rb, y: b.y + ny * rb },
      { x: b.x - nx * rb, y: b.y - ny * rb },
      { x: a.x - nx * ra, y: a.y - ny * ra },
    ]);
  }
  points.forEach((p, i) => {
    if ((i === 0 && !round.start) || (i === n - 1 && !round.end)) return;
    if (p.r + grow > 0) out.circles.push({ x: p.x, y: p.y, r: p.r + grow });
  });
}

/** 끝 점(i)을 이웃 점(j)에서 멀어지는 쪽으로 distance만큼 민다 */
function extend(points: Sample[], i: number, j: number, distance: number): void {
  if (distance <= 0) return;
  const [p, q] = [points[i], points[j]];
  const length = Math.hypot(p.x - q.x, p.y - q.y);
  if (length < 1e-6) return;
  p.x += ((p.x - q.x) / length) * distance;
  p.y += ((p.y - q.y) / length) * distance;
}

/**
 * 띠 안쪽의 줄무늬(등의 밝은 줄, 배의 그늘). 등뼈에서 등 쪽(dorsal: 오른쪽을 볼 때 1, 왼쪽 -1)으로
 * center×r만큼 옮긴 선을 따라 폭 half×r로 칠한다. center + half가 1을 넘지 않으면 띠 밖으로 나가지 않는다.
 */
export function stripe(samples: readonly Sample[], dorsal: number, center: number, half: number, out: Shapes): void {
  const n = samples.length;
  if (n < 2) return;
  const moved = samples.map((s, i) => {
    const [a, b] = [samples[Math.max(0, i - 1)], samples[Math.min(n - 1, i + 1)]];
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // 등뼈가 꼬리 끝에서 머리 쪽으로 갈 때, 오른쪽을 보면 등은 진행 방향의 왼쪽(화면 위)이다
    const [nx, ny] = [((b.y - a.y) / length) * dorsal, (-(b.x - a.x) / length) * dorsal];
    return { x: s.x + nx * center * s.r, y: s.y + ny * center * s.r, r: half * s.r };
  });
  tube(moved, 0, out);
}

/** 타원을 다각형으로. 가운데와 반지름은 frame의 몸 좌표이고, grow만큼 키운다. */
export function ellipse(frame: Pose, flip: number, center: Point, rx: number, ry: number, grow = 0): Point[] {
  const points: Point[] = [];
  for (let k = 0; k < ELLIPSE_POINTS; k++) {
    const t = (k / ELLIPSE_POINTS) * Math.PI * 2;
    // 좌우 배율이 작아져도(돌아서는 중) 외곽선 두께는 그대로 둔다
    const x = center.x + (Math.cos(t) * (rx * Math.abs(flip) + grow)) / Math.max(Math.abs(flip), 1e-3);
    points.push(toWorld(frame, flip, { x, y: center.y + Math.sin(t) * (ry + grow) }));
  }
  return points;
}

/** 그린 머리. 오른쪽을 보는 머리의 몸 좌표에서 x는 앞, y는 아래이고, 단위는 머리 길이(L)와 높이(H)에 대한 비율이다. */
export interface HeadLook {
  /** 머리 가운데와 각도 */
  frame: Pose;
  /** 칠하는 순서대로: 턱 밑(어두운 색), 정수리, 주둥이 */
  throat: Point[];
  crown: Point[];
  snout: Point[];
  /** 먼 쪽 눈. 머리 뒤에 그려 이마 위로 조금 보인다. */
  farEye: Circle;
  eye: { ring: Circle; pupil: Circle; glints: Circle[] };
  farGlint: Circle;
  mouth: Point[];
  nostril: Circle;
  /** 목이 머리에 닿는 점 */
  neck: Point;
}

/** 디자인 담당의 그림에서 잰 머리 모양(머리 길이 L, 높이 H에 대한 비율) */
const HEAD = {
  crown: { x: -0.1, y: -0.08, rx: 0.34, ry: 0.42 },
  snout: { x: 0.19, y: 0.14, rx: 0.31, ry: 0.25 },
  throat: { x: -0.17, y: 0.28, rx: 0.31, ry: 0.22 },
  eye: { x: -0.04, y: -0.18, ring: 0.25, pupil: 0.2 },
  farEye: { x: 0.2, y: -0.36, r: 0.12 },
  mouth: [
    { x: 0.48, y: 0.17 },
    { x: 0.1, y: 0.19 },
    { x: -0.24, y: 0.13 },
    { x: -0.32, y: 0.05 },
  ],
  nostril: { x: 0.41, y: 0.055, r: 0.02 },
  neck: { x: -0.22, y: 0.24 },
};

/** headPose는 머리 충돌 구의 자세다. 그린 머리는 그보다 headForward만큼 앞, headLift만큼 위에 놓는다. */
export function headLook(config: GameConfig, headPose: Pose, flip: number, grow = 0): HeadLook {
  const { headLength: L, headHeight: H, headForward, headLift } = config.look;
  const frame = { ...toWorld(headPose, flip, { x: headForward, y: -headLift }), angle: headPose.angle };
  const local = ({ x, y }: Point): Point => ({ x: x * L, y: y * H });
  const at = (p: Point): Point => toWorld(frame, flip, local(p));
  const oval = (o: { x: number; y: number; rx: number; ry: number }): Point[] =>
    ellipse(frame, flip, local(o), o.rx * L, o.ry * H, grow);
  const eye = at(HEAD.eye);
  const glint = (dx: number, dy: number, r: number): Circle => ({ ...toWorld({ ...eye, angle: frame.angle }, flip, { x: dx * H, y: dy * H }), r: r * H });
  const farEye = at(HEAD.farEye);
  return {
    frame,
    throat: oval(HEAD.throat),
    crown: oval(HEAD.crown),
    snout: oval(HEAD.snout),
    farEye: { ...farEye, r: HEAD.farEye.r * H + grow },
    eye: {
      ring: { ...eye, r: HEAD.eye.ring * H + grow },
      pupil: { ...eye, r: HEAD.eye.pupil * H },
      // 그림처럼 큰 반짝임은 눈의 뒤 위쪽, 작은 반짝임은 앞 아래쪽에 둔다
      glints: [glint(-0.07, -0.07, 0.065), glint(0.08, 0.08, 0.03)],
    },
    farGlint: { ...toWorld({ ...farEye, angle: frame.angle }, flip, { x: -0.03 * H, y: -0.03 * H }), r: 0.03 * H },
    mouth: HEAD.mouth.map(at),
    nostril: { ...at(HEAD.nostril), r: HEAD.nostril.r * H },
    neck: at(HEAD.neck),
  };
}

/**
 * 몸통과 목의 등뼈(꼬리 밑동 관절 다음부터 머리까지). 몸통 좌표에서 x는 앞, y는 아래다.
 * 배가 조금 처지고(그림처럼) 어깨에서 목이 머리 쪽으로 솟는다.
 */
export function bodySamples(config: GameConfig, torso: Pose, flip: number, head: HeadLook): Sample[] {
  const { bodyWidth, neckWidth } = config.look;
  const { neckX, neckY } = config.head;
  const half = bodyWidth / 2;
  const rows: [number, number, number][] = [
    [-0.28, 0.01, half * 0.92],
    [-0.05, 0.025, half],
    [0.2, 0.01, half * 0.95],
    [neckX, -neckY, neckWidth * 0.55],
  ];
  const samples: Sample[] = rows.map(([x, y, r]) => ({ ...toWorld(torso, flip, { x, y }), r }));
  const base = samples[samples.length - 1];
  const mid = { x: (base.x + head.neck.x) / 2, y: (base.y + head.neck.y) / 2 };
  samples.push({ ...mid, r: neckWidth * 0.5 }, { ...head.neck, r: neckWidth / 2 });
  return samples;
}

/** 다리 하나(엉덩이, 무릎, 발)와 발가락. toe는 발가락이 뻗는 쪽(1이면 화면 오른쪽)이다. */
export function legSamples(config: GameConfig, hip: Point, knee: Point, foot: Point, toe: number): Sample[][] {
  const w = config.look.legWidth;
  const leg = [
    { ...hip, r: w / 2 },
    { ...knee, r: w * 0.42 },
    { ...foot, r: w * 0.32 },
  ];
  const toes = [
    { ...foot, r: w * 0.3 },
    { x: foot.x + toe * w * 0.8, y: foot.y + w * 0.12, r: w * 0.16 },
  ];
  return [leg, toes];
}

/**
 * 회귀 비늘 자리. 자를 수 없는 밑동에 같은 간격으로 놓는다(PLAN 7.3). samples는 몸 쪽부터의 꼬리 등뼈다.
 * 몸에서 가까운 비늘부터 1구간, 2구간, 3구간과 짝이다.
 */
export function spotPlaces(config: GameConfig, samples: readonly (Sample & { u: number })[]): Point[] {
  const { sections, baseLinks } = config.tail;
  if (sections === 0 || samples.length === 0) return [];
  // 밑동의 몸 쪽 끝은 몸통에 가려지므로 밑동의 뒤쪽 3분의 2에 고르게 둔다
  const [from, to] = [baseLinks * 0.35, baseLinks * 0.92];
  return Array.from({ length: sections }, (_, k) => {
    const u = sections === 1 ? (from + to) / 2 : from + ((to - from) * k) / (sections - 1);
    return pointAt(samples, u);
  });
}

function pointAt(samples: readonly (Sample & { u: number })[], u: number): Point {
  for (let i = 1; i < samples.length; i++) {
    const [a, b] = [samples[i - 1], samples[i]];
    if (u <= b.u) {
      const t = b.u === a.u ? 0 : Math.max(0, (u - a.u) / (b.u - a.u));
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
  }
  const last = samples[samples.length - 1];
  return { x: last.x, y: last.y };
}

// ---- 대비 ----

/** WCAG의 상대 밝기(0~1) */
export function luminance(color: number): number {
  const channel = (shift: number): number => {
    const c = ((color >> shift) & 0xff) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
}

/** 두 상대 밝기의 대비(1~21) */
export function contrast(a: number, b: number): number {
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * 밝기 background인 배경 앞에서 토리의 윤곽 대비. 어두운 외곽선과 밝은 테 가운데 배경과 더 많이 다른 쪽의 대비다.
 * 밝은 안개 앞에서는 외곽선이, 어두운 실루엣 앞에서는 테가 윤곽을 만든다.
 */
export function outlineContrast(config: GameConfig, background: number): number {
  const { colorOutline, colorRim, rim } = config.look;
  const dark = contrast(luminance(colorOutline), background);
  return rim > 0 ? Math.max(dark, contrast(luminance(colorRim), background)) : dark;
}
