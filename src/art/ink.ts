import type { Point } from '../rooms/rooms';
import type { LinearFill, Paint, Stop } from '../tori/paint';
import { mix } from '../tori/paint';

/**
 * 코드로 그리는 길의 물건(덫 식물, 바위, 경비 몬스터, 장치)이 함께 쓰는 색과 도형 도구. Phaser를 쓰지 않고 칠할 도형의 목록(Paint)만 만든다.
 * 그리는 쪽은 src/view/propSurface.ts이고, 같은 목록을 tools/propSheet.ts가 배경 그림 위에 찍어 눈으로 확인한다.
 *
 * 2026-12-07에 사용자가 코드로 그린 것들이 "눈이 썩을 것 같다"고 했다(known-issues 91번). 그때까지는 밝은 초록 줄기, 베이지색 공,
 * 벽돌색 상자처럼 배경 그림과 따로 노는 색과 기본 도형이었다. 배경 그림은 검은 앞 실루엣, 안개 낀 초록, 윗변의 가는 빛, 등불의 주황으로
 * 되어 있어서, 여기서도 그 넷만 쓴다. 몸은 검은 실루엣으로 두고, 빛이 오는 왼쪽 위 가장자리에만 안개 색의 가는 빛을 얹고,
 * 위험하거나 살아 있는 것에만 빛나는 점 하나를 둔다.
 */

/**
 * 배경 그림 다섯 장(gi-village-2, gi-hall-3, gi-west-1, gi-upper-1, gi-arena)에서 뽑은 색(2026-12-07 측정).
 * 어두운 15%의 평균은 #060e01, #000000, #010201, #020502였고, 밝은 3%의 평균은 #d2f4ac, #cbf4c1, #c2e6b6, #b7fed1,
 * 따뜻한 색의 평균은 #da973f(등불), #8d4931과 #9b614c(녹슨 면)였다.
 */
export const INK = {
  /** 앞 실루엣의 검정 */
  black: 0x040803,
  /** 실루엣 안의 어두운 면 */
  deep: 0x0c140d,
  /** 그늘진 면(배경의 #17261d) */
  dark: 0x17261b,
  /** 이끼 낀 면(배경의 #223a2b와 #2a4735 사이) */
  moss: 0x26422c,
  /** 안개 낀 중간 면(배경의 #4a765b) */
  fog: 0x4a765b,
  /** 밝은 안개(배경의 #8ba07d) */
  haze: 0x8ba07d,
  /** 윗변의 빛(배경의 #c2e6b6) */
  rim: 0xc2e6b6,
  /** 포자와 싹의 빛(배경의 #d2f4ac) */
  spore: 0xd8f7a4,
  /** 등불의 주황(배경의 #da973f) */
  ember: 0xf0a243,
  /** 달아오른 빛의 가운데 */
  glare: 0xffe9c2,
  /** 녹슨 면(배경의 #9b614c) */
  rust: 0x9b614c,
} as const;

/**
 * 경비 몬스터(큰 도마뱀)의 색. 길의 물건과 달리 토리와 같은 화면에 서는 생물이라, 검은 실루엣이 아니라 디자인 담당이 그린 토리의
 * 걷기 그림처럼 한 색의 세 단계를 면으로 칠한다(known-issues 93번). 토리의 그림은 등과 꼬리 #002a00, 몸 #247848, 다리와 배 #3c9048이고
 * 눈에 보이는 밝기(R 0.299, G 0.587, B 0.114로 더한 값)가 0.10, 0.35, 0.43이다(2026-12-07 측정). 여기서는 그 세 단계와 비슷한 밝기(0.12, 0.33, 0.46)를
 * 배경의 녹슨 면(#9b614c)과 등불(#da973f) 쪽 색으로 옮겼다.
 * 초록 배경과 토리에서 떨어진 색이라 한눈에 다른 것으로 읽히고, 예전의 벽돌색 상자와도 이어진다.
 */
export const HIDE = {
  /** 등과 꼬리 */
  back: 0x3d1409,
  /** 몸의 옆면과 머리 */
  mid: 0x94401f,
  /** 가까운 쪽 다리와 앞발 */
  light: 0xb8632c,
  /** 배와 턱 */
  belly: 0xe0a05c,
  /** 먼 쪽 다리와 팔 */
  far: 0x280c05,
  /** 등의 돌기와 발톱 */
  spike: 0xe0a94a,
  /** 펼친 목도리의 안쪽. 뿌리, 가운데, 가장자리 */
  frill: [0xffd060, 0xf08a2c, 0xc8401c] as const,
  /** 예고하는 동안 목도리가 달아오르는 쪽의 색 */
  hot: 0xffc04a,
  /** 눈꺼풀 */
  lid: 0x7a3116,
  mouth: 0x3c0d17,
  tongue: 0xe8788c,
  tooth: 0xfff3d6,
  eye: 0xfcfcfc,
  pupil: 0x0b0d0a,
  /** 쉬는 틈(꼬리가 들어가는 때)에 몸이 흐려지는 쪽의 색 */
  pale: 0xf3e2c6,
  /** 꼬리가 튕길 때 몸이 번쩍이는 회색. 쉬는 틈의 바랜 색(밝고 따뜻하다)과 헷갈리지 않게 어둡고 찬 색이다. */
  block: 0x7c868c,
} as const;

/** 빛이 오는 쪽(왼쪽 위)을 가리키는 단위 벡터. 방 좌표라 위가 -y다. */
export const LIGHT: Point = { x: -0.6, y: -0.8 };

/** 정수 씨앗에서 0~1의 고른 값을 낸다. 같은 씨앗은 늘 같은 값이라 프레임마다 모양이 흔들리지 않는다. */
export function hash(seed: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 0~1을 처음과 끝이 느리게 잇는다 */
export const ease = (t: number): number => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
export const scale = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k });
export const rotate = (p: Point, angle: number): Point => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
};

/** 3차 베지에 곡선 위의 점들(count + 1개) */
export function bezier(p0: Point, p1: Point, p2: Point, p3: Point, count: number): Point[] {
  const points: Point[] = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const u = 1 - t;
    const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    points.push({ x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y });
  }
  return points;
}

/** 점들을 부드럽게 잇는 곡선(Catmull-Rom). 점 사이를 steps칸으로 나눈다. closed면 끝을 처음과 잇는다. */
export function smooth(points: readonly Point[], closed: boolean, steps = 6): Point[] {
  const n = points.length;
  if (n < 3) return [...points];
  const at = (i: number): Point => (closed ? points[((i % n) + n) % n] : points[Math.min(n - 1, Math.max(0, i))]);
  const out: Point[] = [];
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i += 1) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < steps; k += 1) {
      const t = k / steps;
      const [t2, t3] = [t * t, t * t * t];
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}

/** 꺾은선의 점마다의 왼쪽 법선(진행 방향의 왼쪽). 방 좌표에서는 화면으로 볼 때 진행 방향의 왼쪽이다. */
export function normals(path: readonly Point[]): Point[] {
  return path.map((_, i) => {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(path.length - 1, i + 1)];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const length = Math.hypot(dx, dy) || 1;
    return { x: dy / length, y: -dx / length };
  });
}

/** 꺾은선을 따라 굵기가 변하는 띠의 테두리. width(t)는 자리(0~1)의 굵기(m)다. */
export function ribbon(path: readonly Point[], width: (t: number) => number): Point[] {
  if (path.length < 2) return [];
  const side = normals(path);
  const last = path.length - 1;
  const left: Point[] = [];
  const right: Point[] = [];
  path.forEach((p, i) => {
    const half = width(i / last) / 2;
    left.push({ x: p.x + side[i].x * half, y: p.y + side[i].y * half });
    right.push({ x: p.x - side[i].x * half, y: p.y - side[i].y * half });
  });
  return [...left, ...right.reverse()];
}

/**
 * 띠의 빛 받는 쪽 가장자리에 얹는 가는 빛. 띠의 법선이 빛 쪽을 볼수록 굵어지고, 등지면 없어진다. 말린 줄기는 감긴 겹마다 빛이 얹힌다.
 * width는 띠의 굵기, glint는 빛의 가장 굵은 폭(m)이다.
 */
export function ribbonRim(path: readonly Point[], width: (t: number) => number, glint: number, color: number, alpha = 1): Paint[] {
  if (path.length < 2) return [];
  const side = normals(path);
  const last = path.length - 1;
  const outer: Point[] = [];
  const inner: Point[] = [];
  path.forEach((p, i) => {
    const facing = side[i].x * LIGHT.x + side[i].y * LIGHT.y;
    const sign = facing >= 0 ? 1 : -1;
    const half = width(i / last) / 2;
    const thick = Math.min(half * 0.9, glint * Math.pow(Math.abs(facing), 1.5));
    outer.push({ x: p.x + side[i].x * sign * half, y: p.y + side[i].y * sign * half });
    inner.push({ x: p.x + side[i].x * sign * (half - thick), y: p.y + side[i].y * sign * (half - thick) });
  });
  return [{ kind: 'poly', points: [...outer, ...inner.reverse()], fill: color, alpha }];
}

/**
 * 닫힌 실루엣 하나를 몸 색으로 칠하고, 빛이 오는 쪽 가장자리에만 가는 빛을 남긴다. 실루엣을 빛 색으로 먼저 칠한 뒤 그 안쪽에만
 * 빛의 반대쪽으로 inset만큼 민 같은 모양을 몸 색으로 덮어, 빛을 보는 가장자리일수록 빛이 굵게 남는다.
 */
export function lit(outline: readonly Point[], body: number | LinearFill, rim: number, inset: number): Paint[] {
  const shifted = outline.map((p) => ({ x: p.x - LIGHT.x * inset, y: p.y - LIGHT.y * inset }));
  return [
    { kind: 'poly', points: outline, fill: rim },
    { kind: 'clip', points: outline, paints: [{ kind: 'poly', points: shifted, fill: body }] },
  ];
}

/** 가운데가 밝고 가장자리로 사라지는 둥근 빛 */
export function glow(x: number, y: number, radius: number, color: number, alpha: number, core = 0.15): Paint {
  const stops: Stop[] = [
    [0, color, alpha],
    [core, color, alpha * 0.75],
    [0.55, color, alpha * 0.2],
    [1, color, 0],
  ];
  return { kind: 'ellipse', x, y, rx: radius, ry: radius, fill: stops };
}

/** from에서 to로 가는 직선 그라데이션 */
export function gradient(from: Point, to: Point, ...stops: Stop[]): LinearFill {
  return { from, to, stops };
}

/** 색 여럿을 0~1의 자리로 잇는다. ramp는 [자리, 색]을 자리 순서로 적는다. */
export function ramp(stops: readonly (readonly [number, number])[], t: number): number {
  const x = clamp01(t);
  for (let i = 1; i < stops.length; i += 1) {
    const [t0, c0] = stops[i - 1];
    const [t1, c1] = stops[i];
    if (x <= t1) return mix(c0, c1, clamp01((x - t0) / Math.max(t1 - t0, 1e-6)));
  }
  return stops[stops.length - 1][1];
}

/** 도형 목록을 통째로 옮기고 돌리고 늘인다. 점은 가운데 (0, 0) 기준으로 만든 것을 넣는다. */
export function place(paints: readonly Paint[], at: Point, angle = 0, sx = 1, sy = sx): Paint[] {
  const move = (p: Point): Point => {
    const r = rotate({ x: p.x * sx, y: p.y * sy }, angle);
    return { x: at.x + r.x, y: at.y + r.y };
  };
  const size = Math.sqrt(Math.abs(sx * sy));
  const each = (paint: Paint): Paint => {
    if (paint.kind === 'poly') {
      const fill = typeof paint.fill === 'number' ? paint.fill : { from: move(paint.fill.from), to: move(paint.fill.to), stops: paint.fill.stops };
      return { ...paint, points: paint.points.map(move), fill };
    }
    if (paint.kind === 'ellipse') {
      const c = move({ x: paint.x, y: paint.y });
      return { ...paint, x: c.x, y: c.y, rx: paint.rx * Math.abs(sx), ry: paint.ry * Math.abs(sy), angle: (paint.angle ?? 0) * Math.sign(sx * sy || 1) + angle };
    }
    if (paint.kind === 'line') return { ...paint, points: paint.points.map(move), width: paint.width * size };
    return { ...paint, points: paint.points.map(move), paints: paint.paints.map(each) };
  };
  return paints.map(each);
}
