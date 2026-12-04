import type { GameConfig } from '../config/defaults';
import type { Pose } from '../physics/world';
import type { Point } from '../rooms/rooms';
import { firstLinkOf, linkCount } from './sections';

/**
 * 토리의 윤곽을 만드는 계산. 그림에서 옮긴 몸통, 머리, 다리 모양은 src/tori/drawing.ts에 있다. Phaser를 쓰지 않아 Node에서 테스트한다.
 * 그리는 쪽(src/view/toriView.ts)은 여기서 나온 다각형과 원을 칠하기만 한다. 길이는 모두 m다.
 *
 * 꼬리는 마디 사슬을 따라가는 띠다. 띠는 이웃한 두 점을 잇는 사다리꼴과 점마다 놓는 원으로 그린다.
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

/** 자세(pose)의 몸에 붙은 점을 세계 좌표로. flip은 좌우 배율이다(오른쪽 1, 왼쪽 -1, 돌아서는 중에는 그 사이). */
export function toWorld(pose: Pose, flip: number, local: Point): Point {
  const lx = local.x * flip;
  const cos = Math.cos(pose.angle);
  const sin = Math.sin(pose.angle);
  return { x: pose.x + cos * lx - sin * local.y, y: pose.y + sin * lx + cos * local.y };
}

/**
 * 등뼈가 휘는 각(arch)을 재는 길이(m). 예전 몸의 어깨와 엉덩이 사이(0.6m)다.
 * 2026-12-02에 몸을 걷기 프레임에 맞춰 어깨와 엉덩이 사이가 0.34m가 됐지만 이 값은 두었다. 줄이면 같은 arch에 목과 머리가 더 크게 움직여서,
 * 맞춰 둔 걸음과 공격 동작의 폭(src/config/moves.ts의 arch)이 달라진다.
 */
export const SPINE_SPAN = 0.6;

/** 어깨와 엉덩이의 가운데가 몸 가운데보다 앞에 있는 거리(m). 몸통의 맞는 판정과 몸통 그림이 이 자리를 가운데로 놓인다. */
export function torsoMid({ legs }: GameConfig): number {
  return (legs.frontX - legs.hindX) / 2;
}

/**
 * 몸 좌표(m, x는 앞, y는 아래)의 점을 휜 등뼈에 얹는다. 등뼈는 몸통 가운데를 지나는 고른 원호이고,
 * arch는 어깨와 엉덩이 사이에서 등뼈의 방향이 바뀌는 각(라디안)이다. 양수면 등이 솟아 양 끝이 내려가고(웅크린 고양이),
 * 음수면 등이 꺼져 양 끝이 들린다. 0이면 점을 그대로 둔다. 몸통 가운데와 그 자리의 방향은 arch와 상관없이 그대로다.
 */
export function bendLocal(arch: number, local: Point): Point {
  const k = arch / SPINE_SPAN;
  if (Math.abs(k) < 1e-9) return { ...local };
  const phi = k * local.x;
  const [sin, cos] = [Math.sin(phi), Math.cos(phi)];
  return { x: sin / k - local.y * sin, y: (1 - cos) / k + local.y * cos };
}

/** 휜 등뼈에서 몸 앞쪽으로 u(m) 간 자리의 방향이 몸통 방향과 다른 각. 양수면 화면에서 앞쪽이 아래로 숙는다. */
export function spineTurn(arch: number, u: number): number {
  return (arch / SPINE_SPAN) * u;
}

/** 몸통 자세와 등뼈 휨으로 몸 좌표의 점을 세계 좌표로. arch가 0이면 toWorld와 같다. */
export function onSpine(pose: Pose, arch: number, flip: number, local: Point): Point {
  return toWorld(pose, flip, bendLocal(arch, local));
}

/**
 * 등뼈 위 u(m) 자리의 자세 각. 머리와 꼬리 밑동이 이 각에 붙어 돈다. 왼쪽을 보면 휨의 부호가 뒤집히고,
 * 돌아서는 동안에는 좌우 배율만큼 줄어 끊기지 않고 넘어간다.
 */
export function spineAngle(pose: Pose, arch: number, flip: number, u: number): number {
  return pose.angle + flip * spineTurn(arch, u);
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
  return linkCount(tail, tail.sections);
}

/** 구간 번호로 그 구간 첫 마디의 꼬리 전체에서의 번호. 밑동(0)은 0번부터다. */
export function firstLinkIndex({ tail }: GameConfig, section: number): number {
  return firstLinkOf(tail, section);
}

/**
 * 꼬리 띠의 폭(전체 폭). u는 꼬리 전체에서 몇 번째 마디 자리인지(밑동이 0, 소수 가능)다.
 * 디자인 담당 그림의 꼬리처럼 밑동에서 끝까지 tailBase × (1 - u/전체)^tailTaper로 가늘어진다.
 * 자르지 않은 꼬리는 끝에서 0이 되어 뾰족하고, 자른 꼬리는 잘린 자리의 폭 그대로 끝나 뭉툭하다.
 */
export function tailWidth(config: GameConfig, u: number, pointed: boolean): number {
  const { tailBase, tailTaper } = config.look;
  const total = totalLinks(config);
  const f = Math.min(1, Math.max(0, u / Math.max(total, 1e-6)));
  const width = tailBase * (1 - f) ** tailTaper;
  // 자른 꼬리의 끝(pointed가 아님)은 원래 끝에 닿지 않으므로 0이 되지 않는다. 안전하게 아주 가는 폭을 남긴다
  return pointed ? width : Math.max(width, tailBase * 0.02);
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

/** 회귀 비늘의 자리가 구간 안에서 몸 쪽 끝으로부터 얼마나 떨어져 있는지(구간 길이에 대한 비율) */
const SPOT_IN_SECTION = 0.2;

/**
 * 회귀 비늘 자리. 디자인 담당의 그림처럼 자를 수 있는 구간마다 하나씩 놓여, 구간을 자르면 비늘도 함께 떨어져 나간다.
 * 붙어 있는 비늘 수가 남은 회귀 수다. samples는 몸 쪽부터의 꼬리 등뼈이고(붙은 꼬리나 잘린 조각),
 * 그 안에 자리가 들어 있는 비늘만 몸 쪽부터 돌려준다. r은 그 자리에서 꼬리 띠 폭의 절반이다.
 */
export function spotPlaces(config: GameConfig, samples: readonly (Sample & { u: number })[]): Sample[] {
  const { tail } = config;
  if (samples.length < 2) return [];
  const [from, to] = [samples[0].u, samples[samples.length - 1].u];
  const out: Sample[] = [];
  for (let k = 0; k < tail.sections; k++) {
    // 비늘은 구간 첫 마디에서 보통 구간 길이(linksPerSection)의 SPOT_IN_SECTION만큼 들어간 자리다. 맨 끝 구간이 길어도
    // 비늘은 구간 앞쪽에 있어서, 프레임의 가장 바깥 가시처럼 자르는 자리 바로 뒤에 놓인다
    const u = firstLinkOf(tail, k + 1) + SPOT_IN_SECTION * tail.linksPerSection;
    if (u >= from && u <= to) out.push(pointAt(samples, u));
  }
  return out;
}

function pointAt(samples: readonly (Sample & { u: number })[], u: number): Sample {
  for (let i = 1; i < samples.length; i++) {
    const [a, b] = [samples[i - 1], samples[i]];
    if (u <= b.u) {
      const t = b.u === a.u ? 0 : Math.max(0, (u - a.u) / (b.u - a.u));
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, r: a.r + (b.r - a.r) * t };
    }
  }
  const last = samples[samples.length - 1];
  return { x: last.x, y: last.y, r: last.r };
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
