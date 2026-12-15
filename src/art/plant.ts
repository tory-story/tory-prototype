import type { Point } from '../rooms/rooms';
import type { Paint } from '../tori/paint';
import { mix } from '../tori/paint';
import { add, bezier, clamp01, ease, glow, gradient, INK, LIGHT, lerp, lit, ribbon, ribbonRim, rotate, smooth } from './ink';

/**
 * 덩굴 덫의 그림. 한 자리에서 위로 자라 끝이 고사리 순처럼 말린 식물 한 줄기다(2026-12-06과 12-07 사용자 지시, known-issues 90번).
 * 몸은 배경의 앞 실루엣처럼 검고 위로 갈수록 이끼 색이 돌며, 빛이 오는 왼쪽 위 가장자리에 가는 빛이 얹힌다. 말린 끝의 한가운데에
 * 포자 색으로 빛나는 싹이 있어, 어두운 계단 위에서도 살아 있는 덫이라는 것이 보인다. 디자인 담당의 그림이 오면 바꾼다.
 */

/** 줄기의 색. 뿌리에서 말린 끝으로 가며 밝아진다. */
/**
 * 가장자리의 빛은 배경의 안개 낀 중간 면과 밝은 안개 사이의 초록이다. 처음에는 가장 밝은 빛(#c2e6b6)을 썼는데, #2의 밝은 안개 앞에서
 * 줄기가 회색 쇠 파이프처럼 보였다. 이 초록은 밝은 안개 앞에서는 줄기의 결로, 어두운 계단 앞에서는 가장자리로 읽힌다.
 */
const STEM = { root: INK.black, mid: 0x0f1c11, top: 0x1c331d, rim: mix(INK.fog, INK.haze, 0.6), thorn: 0x070d07 };
/** 줄기의 굵기(m, 키 1m일 때). 뿌리, 말리기 시작하는 곳, 끝 */
const WIDTH = { root: 0.105, neck: 0.066, tip: 0.03 };
/** 말린 끝의 반지름(키에 대한 비)과 감긴 바퀴 수 */
const CURL = { radius: 0.215, turns: 1.5, inner: 0.24 };

export interface PlantPose {
  /** 뿌리의 자리(땅 윗면) */
  root: Point;
  /** 다 자랐을 때 눈에 보이는 키(m). 말린 끝의 꼭대기까지다. */
  height: number;
  /** 말리는 쪽. 1이면 오른쪽으로 넘어가며 말린다. */
  curl: 1 | -1;
  /** 솟은 정도(0~1) */
  grow: number;
  /** 말린 정도. 1이면 다 말려 있고 0이면 풀려 있다. */
  coil: number;
  /** 꼭대기가 옆으로 비킨 거리(m). 숨 쉬듯 흔들리고, 토리가 다가오면 그쪽으로 기운다. */
  lean: number;
  /** 싹의 빛(0~1) */
  glow: number;
  /** 늘어진 정도(0~1). 묶었다가 풀린 뒤다. */
  droop: number;
  /** 흘러간 시간(초). 포자가 떠오른다. */
  time: number;
  /** 땅의 기울기(라디안, 오른쪽이 높으면 음수). 뿌리와 밑동의 잎이 땅을 따라 눕는다. */
  slope: number;
}

interface Stem {
  /** 뿌리에서 끝까지의 가운데 선 */
  path: Point[];
  /** 자리(0~1)의 굵기 */
  width: (t: number) => number;
  /** 줄기가 말리기 시작하는 자리(0~1) */
  neck: number;
  /** 싹의 자리(말린 끝의 한가운데) */
  bud: Point;
  /** 굵기와 가시의 배율 */
  size: number;
}

/** 키에 맞춘 굵기의 배율. 작은 줄기도 너무 가늘어지지 않게 한다. */
const sizeOf = (height: number): number => Math.min(1.35, Math.max(0.62, height));

function stemOf(pose: PlantPose): Stem {
  const size = sizeOf(pose.height);
  const grow = ease(pose.grow);
  const droop = ease(pose.droop);
  const coil = clamp01(pose.coil) * (1 - 0.6 * droop);
  const height = Math.max(0.04, pose.height * grow * (1 - 0.45 * droop));
  const radius = Math.min(height * 0.45, pose.height * CURL.radius * (0.55 + 0.45 * grow) * (1 + 0.45 * (1 - coil)));
  const { curl } = pose;
  const lean = pose.lean * grow + curl * droop * pose.height * 0.42;
  // 말린 끝의 가운데. 꼭대기가 키에 닿는다.
  const center = { x: lean + curl * radius * 0.25, y: -height + radius };
  const start = { x: center.x - curl * radius, y: center.y };
  // 밑동에서 말리는 쪽의 반대로 배를 내밀었다가 돌아와, 곧게 선 지팡이가 아니라 몸을 뒤로 젖힌 것처럼 보인다
  const stalk = bezier(
    { x: 0, y: -0.04 * size },
    { x: -curl * 0.26 * height, y: -0.3 * height },
    { x: start.x + curl * (0.03 * height - droop * 0.1), y: start.y + 0.42 * height },
    start,
    18,
  );
  const turns = (0.3 + (CURL.turns - 0.3) * coil) * Math.PI * 2;
  const from = curl > 0 ? Math.PI : 0;
  const spiral: Point[] = [];
  const steps = 30;
  for (let i = 1; i <= steps; i += 1) {
    const u = i / steps;
    const a = from + curl * u * turns;
    const r = radius * (1 - (1 - CURL.inner) * Math.pow(u, 0.85));
    spiral.push({ x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r });
  }
  const path = [...stalk, ...spiral].map((p) => add(p, pose.root));
  const neck = stalk.length / (stalk.length + spiral.length);
  const width = (t: number): number => {
    const w = t < neck ? lerp(WIDTH.root, WIDTH.neck, Math.pow(t / neck, 0.7)) : lerp(WIDTH.neck, WIDTH.tip, (t - neck) / (1 - neck));
    return w * size * (0.6 + 0.4 * grow);
  };
  return { path, width, neck, bud: path[path.length - 1], size };
}

/** 가운데 선 위의 자리(0~1)의 점과, 진행 방향의 왼쪽 법선 */
function at(path: readonly Point[], t: number): { point: Point; normal: Point; tangent: Point } {
  const f = clamp01(t) * (path.length - 1);
  const i = Math.min(path.length - 2, Math.floor(f));
  const k = f - i;
  const [a, b] = [path[i], path[i + 1]];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length = Math.hypot(dx, dy) || 1;
  return { point: { x: a.x + dx * k, y: a.y + dy * k }, tangent: { x: dx / length, y: dy / length }, normal: { x: dy / length, y: -dx / length } };
}

/**
 * 줄기 옆으로 솟은 가시 하나. side는 진행 방향의 왼쪽(1)인지 오른쪽(-1)인지다. 줄기의 가장자리에서 솟아, 끝이 줄기가 자라는 쪽으로 휜다.
 * 처음에는 가운데 선에서 솟게 그렸는데, 가시의 몸이 줄기에 묻히고 가장자리의 빛만 바늘처럼 삐져나와 보였다.
 */
function thorn(path: readonly Point[], width: (t: number) => number, t: number, side: number, length: number): Paint[] {
  const { point, normal, tangent } = at(path, t);
  const half = width(t) / 2;
  const base = Math.max(0.018, half * 0.75);
  const out = { x: normal.x * side, y: normal.y * side };
  const to = (along: number, away: number): Point => ({ x: point.x + tangent.x * along + out.x * away, y: point.y + tangent.y * along + out.y * away });
  const edge = half * 0.6;
  const [a, b] = [to(-base, edge), to(base * 1.2, edge)];
  const tip = to(length * 0.55, half + length);
  const back = to(-base * 0.2, half + length * 0.5);
  const belly = to(base * 1.1 + length * 0.2, half + length * 0.42);
  const paints: Paint[] = [{ kind: 'poly', points: [a, back, tip, belly, b], fill: STEM.thorn }];
  // 가시의 등이 빛을 볼 때만 가는 빛을 긋는다
  const facing = (out.x * 0.75 - tangent.x * 0.65) * LIGHT.x + (out.y * 0.75 - tangent.y * 0.65) * LIGHT.y;
  if (facing > 0.25) paints.push({ kind: 'line', points: [to(-base * 0.6, half), back, tip], width: 0.008, color: STEM.rim, alpha: 0.75 * clamp01(facing * 1.4) });
  return paints;
}

/**
 * 밑동. 낮은 둔덕에서 줄기가 솟고, 둔덕 양쪽으로 뿌리 넷이 손가락처럼 땅을 쥔다. 줄기는 하나뿐이다
 * (사용자가 "한 줄만 자라게" 해 달라고 했다). grow는 솟은 정도, slope는 땅의 기울기다.
 * 둥근 알뿌리와 꽃받침으로 그렸을 때는 귀가 달린 쥐처럼, 낫처럼 휜 잎 둘로 그렸을 때는 배나 닻처럼 보였다.
 */
function base(root: Point, size: number, grow: number, slope: number): Paint[] {
  const k = size * (0.35 + 0.65 * grow);
  const local = (x: number, y: number): Point => add(root, rotate({ x: x * k, y: y * k }, slope));
  const paints: Paint[] = [];
  // 뿌리: [쪽, 뻗은 거리, 땅 위로 솟은 높이, 땅에 박힌 깊이]
  for (const [side, reach, arch, dig] of [[-1, 0.3, 0.07, 0.05], [1, 0.25, 0.06, 0.045], [-1, 0.17, 0.035, 0.04], [1, 0.14, 0.03, 0.035]] as const) {
    const x = (d: number): number => side * (0.04 + reach * d);
    const path = bezier(local(side * 0.04, -0.03), local(x(0.35), -arch * 1.5), local(x(0.75), -arch * 0.9), local(x(1), dig), 10);
    const width = (t: number): number => lerp(0.056, 0.01, Math.pow(t, 0.8)) * k;
    paints.push({ kind: 'poly', points: ribbon(path, width), fill: STEM.root });
    paints.push(...ribbonRim(path, width, 0.012, STEM.rim, side < 0 ? 0.85 : 0.45));
  }
  const mound = smooth([local(-0.11, 0.03), local(-0.085, -0.035), local(-0.03, -0.075), local(0.035, -0.072), local(0.085, -0.03), local(0.11, 0.03)], true, 4);
  paints.push(...lit(mound, gradient(local(0, -0.075), local(0, 0.03), [0, STEM.mid], [1, STEM.root]), STEM.rim, 0.01));
  return paints;
}

/** 줄기 한 줄(가운데 선과 굵기)을 몸, 빛, 가시로 칠한다 */
function strand(path: readonly Point[], width: (t: number) => number, alpha: number, dim = 0): Paint[] {
  const [first, last] = [path[0], path[path.length - 1]];
  const top = path.reduce((best, p) => (p.y < best.y ? p : best), first);
  const body = gradient(first, { x: first.x, y: Math.min(top.y, last.y, first.y - 0.05) }, [0, STEM.root], [0.45, STEM.mid], [1, mix(STEM.top, STEM.mid, dim)]);
  return [
    { kind: 'poly', points: ribbon(path, width), fill: body, alpha },
    ...ribbonRim(path, width, 0.017, STEM.rim, (0.95 - 0.5 * dim) * alpha),
  ];
}

/** 싹의 빛과 떠오르는 포자. 말린 끝의 한가운데에서 눈처럼 빛난다. */
function bud(at: Point, size: number, light: number, time: number): Paint[] {
  if (light <= 0.01) return [];
  const pulse = 0.85 + 0.15 * Math.sin(time * 3.1);
  const r = 0.046 * size;
  const paints: Paint[] = [
    glow(at.x, at.y, 0.55 * size, INK.spore, 0.14 * light * pulse),
    glow(at.x, at.y, 0.2 * size, INK.spore, 0.55 * light * pulse),
    { kind: 'ellipse', x: at.x, y: at.y, rx: r * 1.2, ry: r * 1.2, fill: STEM.root },
    { kind: 'ellipse', x: at.x, y: at.y, rx: r, ry: r, fill: [[0, 0xffffff, light], [0.45, INK.spore, light], [1, mix(INK.spore, INK.fog, 0.5), light]] },
  ];
  for (let i = 0; i < 3; i += 1) {
    const phase = (time * 0.22 + i / 3) % 1;
    const x = at.x + Math.sin(time * 0.9 + i * 2.1) * 0.07 * size + (i - 1) * 0.05;
    const y = at.y - 0.05 - phase * 0.6 * size;
    const fade = Math.sin(Math.PI * phase) * light;
    paints.push(glow(x, y, 0.06 * size, INK.spore, 0.4 * fade), { kind: 'ellipse', x, y, rx: 0.012, ry: 0.012, fill: 0xf2ffd6, alpha: 0.95 * fade });
  }
  return paints;
}

/** 서 있는 식물. 걸리기를 기다릴 때와 풀려서 늘어져 있을 때 그린다. */
export function plantPaints(pose: PlantPose): Paint[] {
  if (pose.grow <= 0.01) return [];
  const stem = stemOf(pose);
  const { root, slope } = pose;
  const grow = ease(pose.grow);
  const size = stem.size;
  const paints: Paint[] = [];
  paints.push(...strand(stem.path, stem.width, 1, pose.droop));
  paints.push(...base(root, size, grow, slope));
  // 줄기의 가시는 번갈아 양쪽으로, 말린 끝의 가시는 바깥쪽으로 난다
  if (grow > 0.5) {
    const spike = 0.062 * size;
    for (const [t, side] of [[0.34, 1], [0.52, -1], [0.72, 1], [0.9, -1]] as const) paints.push(...thorn(stem.path, stem.width, t * stem.neck, side * pose.curl, spike));
    const outer = -pose.curl;
    for (const u of [0.1, 0.24, 0.38]) paints.push(...thorn(stem.path, stem.width, stem.neck + (1 - stem.neck) * u, outer, spike * 0.8));
  }
  paints.push(...bud(stem.bud, size, pose.glow * grow, pose.time));
  return paints;
}

export interface WrapPose {
  /** 줄기가 올라오는 자리(땅 윗면). 날아온 덩굴에 묶였을 때처럼 땅에서 올라온 줄기가 없으면 null이다. */
  root: Point | null;
  /** 뿌리에 밑동(둔덕과 땅을 쥔 뿌리)을 그릴지. 보스가 깐 덫은 바닥을 기는 줄기에서 올라오므로 그리지 않는다. */
  mound?: boolean;
  /** 토리의 몸통 가운데와 기울기(라디안) */
  body: Point;
  tilt: number;
  /** 감기는 몸통의 반 두께(m)와, 감기는 범위의 앞뒤 끝(몸통 가운데에서 몸의 축을 따라 잰 m) */
  radius: number;
  from: number;
  to: number;
  /** 다 자랐을 때의 키(m). 굵기를 정한다. */
  height: number;
  /** 감아 오른 정도(0~1) */
  grow: number;
  /** 조이는 정도(0~1). 막 감았을 때와 토리가 꼬리로 칠 때 튄다. */
  squeeze: number;
  glow: number;
  time: number;
}

/** 몸통을 감는 바퀴 수. 한 바퀴 반이면 앞으로 넘어오는 띠가 둘이고 등 위에서 끝난다. */
const LOOPS = 1.5;

/**
 * 토리를 묶은 줄기. 뿌리에서 올라와 몸통을 한 바퀴 반 감고, 등 위에서 다시 말린다. 몸통 뒤로 돌아가는 부분(back)은 토리보다 먼저,
 * 앞으로 넘어오는 부분(front)은 토리보다 나중에 그려야 감긴 것으로 보인다.
 */
export function wrapPaints(pose: WrapPose): { back: Paint[]; front: Paint[] } {
  const size = sizeOf(pose.height);
  const grow = ease(pose.grow);
  const width = WIDTH.neck * size * 1.15;
  const radius = pose.radius * (1 - 0.12 * pose.squeeze) + 0.02 + 0.006 * Math.sin(pose.time * 8.5);
  const total = LOOPS * 2 * Math.PI;
  const shown = total * grow;
  const world = (along: number, up: number): Point => add(pose.body, rotate({ x: along, y: up }, pose.tilt));
  // 감긴 선. 각 0은 배 밑이고, 0~π는 몸통 앞으로 올라오고 π~2π는 몸통 뒤로 내려간다. 띠가 몸통 위아래로 조금 넘쳐 감긴 굵기가 보인다.
  const helix = (phi: number): Point => world(lerp(pose.from, pose.to, phi / total), (radius + width * 0.2) * Math.cos(phi));
  const back: Paint[] = [];
  const front: Paint[] = [];

  // 뿌리에서 배 밑까지 올라오는 줄기. 바깥으로 배를 내밀며 올라와 다리에 가리지 않는다.
  const belly = helix(0);
  const { root } = pose;
  if (root) {
    const reach = Math.max(0.2, Math.hypot(belly.x - root.x, belly.y - root.y));
    const bow = root.x <= belly.x ? -1 : 1;
    const stalk = bezier(
      { x: root.x, y: root.y - 0.04 * size },
      { x: root.x + bow * 0.5 * reach, y: root.y - 0.35 * reach },
      { x: belly.x + bow * 0.45 * reach, y: belly.y + 0.5 * reach },
      belly,
      14,
    );
    const stalkWidth = (t: number): number => lerp(WIDTH.root * size, width, Math.pow(t, 0.7));
    back.push(...strand(stalk, stalkWidth, 1));
    if (pose.mound ?? true) back.push(...base(root, size, 1, 0));
    back.push(...thorn(stalk, stalkWidth, 0.4, bow, 0.062 * size), ...thorn(stalk, stalkWidth, 0.75, -bow, 0.055 * size));
  }

  // 반 바퀴씩 끊어 앞과 뒤로 나눈다
  const halves = Math.ceil(shown / Math.PI - 1e-6);
  for (let h = 0; h < halves; h += 1) {
    const [a, b] = [h * Math.PI, Math.min(shown, (h + 1) * Math.PI)];
    if (b - a < 0.05) continue;
    const path: Point[] = [];
    const steps = 12;
    for (let i = 0; i <= steps; i += 1) path.push(helix(lerp(a, b, i / steps)));
    const band = (): number => width;
    if (h % 2 === 0) {
      // 몸통에 드리운 그늘을 먼저 깔아 띠가 몸에서 떠 보이게 한다
      front.push({ kind: 'poly', points: ribbon(path.map((p) => ({ x: p.x + 0.018, y: p.y + 0.02 })), band), fill: 0x000000, alpha: 0.28 });
      front.push(...strand(path, band, 1));
      front.push(...thorn(path, band, 0.32, -1, 0.05 * size), ...thorn(path, band, 0.7, 1, 0.045 * size));
    } else back.push({ kind: 'poly', points: ribbon(path, band), fill: STEM.root });
  }

  // 등 위에서 다시 말린 끝과 싹. 다 감은 뒤에 솟는다.
  const tipGrow = clamp01((pose.grow - 0.7) / 0.3);
  if (tipGrow > 0.02) {
    const top = helix(total);
    const up = rotate({ x: 0, y: -1 }, pose.tilt);
    const r = 0.1 * size * ease(tipGrow);
    const center = add(top, { x: up.x * r * 2.1 + r * 0.9, y: up.y * r * 2.1 });
    const neck = bezier(top, add(top, { x: up.x * r * 1.0 - r * 0.5, y: up.y * r * 1.0 }), add(center, { x: -r, y: r * 1.0 }), add(center, { x: -r, y: 0 }), 8);
    const spiral: Point[] = [];
    for (let i = 1; i <= 20; i += 1) {
      const u = i / 20;
      const angle = Math.PI + u * 1.3 * Math.PI * 2;
      const rr = r * (1 - 0.72 * Math.pow(u, 0.85));
      spiral.push({ x: center.x + Math.cos(angle) * rr, y: center.y + Math.sin(angle) * rr });
    }
    const path = [...neck, ...spiral];
    const taper = (t: number): number => lerp(width, WIDTH.tip * size, t);
    front.push(...strand(path, taper, 1));
    front.push(...thorn(path, taper, 0.2, 1, 0.045 * size));
    front.push(...bud(path[path.length - 1], size * 0.85, pose.glow * tipGrow, pose.time));
  }
  return { back, front };
}

export interface CreeperPose {
  /** 덫이 덮은 땅의 윗면(왼쪽 끝부터 오른쪽 끝까지) */
  ground: readonly Point[];
  /** 뻗은 정도(0~1). 가운데에서 양 끝으로 자란다. */
  grow: number;
  glow: number;
  /** 늘어진 정도(0~1) */
  droop: number;
  time: number;
}

/**
 * 보스가 까는 덫. 걸리는 폭(config의 bossSnare.width)이 넓어 한 자리에 선 줄기로는 그 폭을 보여 줄 수 없으므로, 바닥을 기는 줄기
 * 하나로 그리고 양 끝만 짧게 말아 올린다. 규칙(땅에 디딘 채 그 위에 오면 걸린다)은 길의 식물과 다르다.
 */
export function creeperPaints(pose: CreeperPose): Paint[] {
  const { ground } = pose;
  if (ground.length < 2 || pose.grow <= 0.01) return [];
  const grow = ease(pose.grow);
  const count = 36;
  const sample = (t: number): Point => {
    const f = clamp01(t) * (ground.length - 1);
    const i = Math.min(ground.length - 2, Math.floor(f));
    const k = f - i;
    return { x: lerp(ground[i].x, ground[i + 1].x, k), y: lerp(ground[i].y, ground[i + 1].y, k) };
  };
  const [from, to] = [0.5 - 0.5 * grow, 0.5 + 0.5 * grow];
  const lift = 1 - 0.6 * ease(pose.droop);
  const path: Point[] = [];
  for (let i = 0; i <= count; i += 1) {
    const t = lerp(from, to, i / count);
    const p = sample(t);
    // 땅에 닿았다 떴다 하며 긴다
    const hump = Math.pow(Math.abs(Math.sin(t * Math.PI * 3.5 + 0.4)), 1.6);
    path.push({ x: p.x, y: p.y + 0.01 - 0.085 * hump * lift });
  }
  const curlUp = (end: Point, side: 1 | -1): Point[] => {
    const r = 0.1 * grow * lift;
    const center = { x: end.x + side * r * 0.4, y: end.y - r * 1.5 };
    const points: Point[] = [];
    for (let i = 1; i <= 16; i += 1) {
      const u = i / 16;
      const angle = Math.PI / 2 - side * u * 1.4 * Math.PI * 2;
      const rr = r * 1.5 * (1 - 0.8 * Math.pow(u, 0.8));
      points.push({ x: center.x + side * Math.cos(angle) * rr * side, y: center.y + Math.sin(angle) * rr });
    }
    return points;
  };
  const left = curlUp(path[0], -1).reverse();
  const right = curlUp(path[path.length - 1], 1);
  const whole = [...left, ...path, ...right];
  const width = (t: number): number => 0.03 + 0.045 * Math.sin(Math.PI * clamp01(t));
  const paints: Paint[] = [...strand(whole, width, 1, pose.droop)];
  for (let i = 0; i < 7; i += 1) {
    const t = lerp(0.2, 0.8, i / 6);
    paints.push(...thorn(whole, width, t, 1, 0.055 * lift + 0.02));
  }
  paints.push(...bud(whole[0], 0.7, pose.glow * grow, pose.time), ...bud(whole[whole.length - 1], 0.7, pose.glow * grow, pose.time + 1.3));
  return paints;
}

/** 날아가는 덩굴 한 줄(#9의 장치와 보스가 쏜다). tail에서 head로 가며, 머리는 뾰족하고 꼬리는 가늘게 흩어진다. */
export function dartPaints(tail: Point, head: Point, thickness: number, time: number, light: number = INK.spore): Paint[] {
  const length = Math.hypot(head.x - tail.x, head.y - tail.y);
  if (length < 0.05) return [];
  const direction = Math.sign(head.x - tail.x) || 1;
  const path: Point[] = [];
  for (let i = 0; i <= 14; i += 1) {
    const t = i / 14;
    path.push({ x: lerp(tail.x, head.x, t), y: lerp(tail.y, head.y, t) + 0.05 * Math.sin(t * Math.PI * 2.2 - time * 16) * (1 - t) });
  }
  const width = (t: number): number => thickness * (0.25 + 0.75 * Math.pow(t, 0.6)) * (t > 0.86 ? (1 - t) / 0.14 : 1) + 0.012;
  // 어두운 땅 앞을 지날 때도 피할 것이 보여야 한다. 머리 둘레가 싹의 빛으로 빛나고, 몸 전체를 같은 빛이 감싸며 윤곽에 밝은 테가 선다.
  // 몸이 검어서 등에만 빛의 줄을 그었을 때는 결투장의 남색 바닥에 묻혀 날아오는 것이 잘 보이지 않았다(2026-12-15)
  // 보스의 패턴 색(light)을 받은 덩굴은 빛을 더 짙게 두르고 몸도 그 색으로 물들인다. 싹의 빛보다 어두운 색이라 그대로 두면 잘 보이지 않는다
  const themed = light !== INK.spore;
  const strong = themed ? 1.8 : 1;
  const paints: Paint[] = [
    glow(head.x - direction * 0.14, head.y, 0.46, light, 0.34 * strong),
    glow(head.x - direction * 0.14, head.y, 0.17, light, 0.6),
    { kind: 'line', points: path, width: thickness * 2.3, color: light, alpha: 0.14 * strong },
    { kind: 'line', points: path, width: thickness * 1.5, color: light, alpha: 0.26 * strong },
  ];
  // 꼬리 뒤로 흩어지는 포자
  for (let i = 0; i < 4; i += 1) {
    const drift = 0.1 + 0.11 * i + 0.05 * Math.sin(time * 9 + i * 2.1);
    const rise = 0.05 * Math.sin(time * 7 + i * 1.7);
    const size = 0.02 - 0.003 * i;
    paints.push({ kind: 'ellipse', x: tail.x - direction * drift, y: tail.y + rise, rx: size, ry: size, fill: light, alpha: 0.6 - 0.13 * i });
  }
  paints.push(...strand(path, width, 1));
  if (themed) paints.push({ kind: 'poly', points: ribbon(path, width), fill: light, alpha: 0.55 });
  paints.push(...ribbonRim(path, width, 0.022, light, 0.95));
  for (const [t, side] of [[0.3, 1], [0.5, -1], [0.7, 1]] as const) paints.push(...thorn(path, width, t, side * -direction, 0.06));
  paints.push({ kind: 'ellipse', x: head.x - direction * 0.16, y: head.y, rx: 0.03, ry: 0.03, fill: mix(light, 0xffffff, 0.35), alpha: 1 });
  return paints;
}

export interface PodPose {
  /** 꼬투리가 선 땅의 자리 */
  x: number;
  y: number;
  /** 쏘는 쪽 */
  direction: 1 | -1;
  /** 입의 높이(땅에서 위로, m). 덩굴이 이 높이로 나간다. */
  mouth: number;
  /** 예고가 지나간 정도(0~1). 예고가 아니면 0이다. */
  warning: number;
  time: number;
}

/**
 * #9의 덩굴을 쏘는 장치. 땅을 쥔 뿌리 위에 앉은 검은 꼬투리이고, 쏘는 쪽 옆면에 입이 있다. 입 안은 평소에 싹의 빛으로 희미하게 빛나고,
 * 예고하는 동안에는 꼬투리가 부풀며 입 안이 등불의 주황으로 달아오른다. 가운데는 땅에서 0.3m 위다.
 */
export function podPaints(pose: PodPose): Paint[] {
  const { x, y, direction, time } = pose;
  const warning = clamp01(pose.warning);
  const swell = 1 + 0.12 * warning * (0.8 + 0.2 * Math.sin(time * 38));
  const at = (dx: number, dy: number): Point => ({ x: x + direction * dx * swell, y: y + dy * swell });
  const paints: Paint[] = [...base({ x, y }, 1.3, 1, 0)];
  // 꼬투리: 뒤로 조금 젖혀진 봉오리. 꼭대기가 뾰족하다.
  const outline = smooth(
    [at(-0.31, -0.25), at(-0.3, -0.43), at(-0.2, -0.57), at(-0.06, -0.66), at(0.12, -0.6), at(0.27, -0.46), at(0.32, -0.27), at(0.24, -0.09), at(0.02, -0.02), at(-0.2, -0.07)],
    true,
    5,
  );
  const rim = mix(STEM.rim, INK.ember, 0.7 * warning);
  paints.push(...lit(outline, gradient(at(0, -0.66), at(0, 0), [0, STEM.top], [0.5, STEM.mid], [1, STEM.root]), rim, 0.014));
  // 세로 골: 꼭대기에서 밑으로 흐르는 결
  const ribs: Paint[] = [];
  for (const k of [-0.62, -0.2, 0.25]) {
    const rib = bezier(at(-0.06 + k * 0.08, -0.64), at(k * 0.42, -0.5), at(k * 0.5, -0.2), at(k * 0.3, -0.03), 10);
    ribs.push({ kind: 'line', points: rib, width: 0.014, color: STEM.rim, alpha: 0.28 });
    ribs.push({ kind: 'line', points: rib.map((q) => ({ x: q.x + 0.012, y: q.y + 0.006 })), width: 0.016, color: STEM.root, alpha: 0.8 });
  }
  paints.push({ kind: 'clip', points: outline, paints: ribs });
  // 꼭대기의 가시 셋
  for (const [dx, dy, lean] of [[-0.2, -0.57, -0.08], [-0.06, -0.66, -0.03], [0.12, -0.6, 0.05]] as const) {
    const [a, b, tip] = [at(dx - 0.035, dy + 0.02), at(dx + 0.04, dy + 0.02), at(dx + lean, dy - 0.13)];
    paints.push({ kind: 'poly', points: [a, tip, b], fill: STEM.thorn });
    paints.push({ kind: 'line', points: [a, tip], width: 0.009, color: STEM.rim, alpha: 0.7 });
  }
  // 입: 쏘는 쪽 옆면의 어두운 구멍. 안에서 빛이 샌다.
  const mouth = { x: x + direction * 0.235 * swell, y: y - pose.mouth };
  const light = mix(INK.spore, INK.ember, warning);
  const power = 0.3 + 0.7 * warning;
  paints.push(glow(mouth.x + direction * 0.04, mouth.y, 0.2 + 0.4 * warning, light, 0.3 * power));
  paints.push({ kind: 'ellipse', x: mouth.x, y: mouth.y, rx: 0.075, ry: 0.1, angle: direction * 0.25, fill: STEM.root });
  paints.push({ kind: 'ellipse', x: mouth.x + direction * 0.012, y: mouth.y, rx: 0.05, ry: 0.074, angle: direction * 0.25, fill: [[0, mix(light, 0xffffff, 0.5 * warning), power], [0.6, light, 0.55 * power], [1, light, 0]] });
  return paints;
}
