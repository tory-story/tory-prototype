import type { Point } from '../rooms/rooms';
import { mix } from '../tori/paint';
import type { Paint } from '../tori/paint';
import { clamp01, glow, INK, lerp, ribbon, ribbonRim } from './ink';

/**
 * 날아가는 덩굴(#9의 장치와 보스가 쏜다). 연출 담당의 엉킨 덩굴 그림(src/assets/traps/bush-1.png)에서 줄기 하나가 뻗어 나온 것으로 보이게,
 * 그 그림의 갈색 줄기, 모난 담쟁이 잎, 말린 덩굴손을 그대로 본떴다. 두 줄기가 서로 꼬이며 뱀처럼 물결치고, 앞은 뾰족한 순, 뒤는 풀린 덩굴손이다.
 * 예전 그림은 검고 매끈한 몸에 빛나는 점이 있어 물고기처럼 보였다(2026-12-16 사용자 지적, known-issues 172번).
 */

/** 줄기와 잎의 색. bush-1.png에서 자주 나오는 색이다 */
export const BARK = { edge: 0x19140b, dark: 0x574029, body: 0x7a5a3b, light: 0xd3ab81 };
export const LEAF = { edge: 0x19140b, olive: 0x644f31, oliveLight: 0x856841, red: 0x553225, vein: 0xbd9469 };

/** 꼬인 횟수, 꼬인 두 줄기가 벌어진 거리(굵기에 대한 비), 몸이 물결치는 폭(m)과 빠르기(라디안/초) */
const BODY = { twists: 4.6, apart: 0.3, strand: 0.36, wave: 0.045, waves: 2.6, speed: 15, steps: 44 };
/** 잎의 자리(뒤 0, 앞 1), 붙은 쪽, 크기(m), 붉은 잎인지 */
const LEAVES: readonly { t: number; side: 1 | -1; size: number; red: boolean }[] = [
  { t: 0.14, side: 1, size: 0.15, red: true },
  { t: 0.3, side: -1, size: 0.18, red: false },
  { t: 0.46, side: 1, size: 0.19, red: false },
  { t: 0.62, side: -1, size: 0.165, red: true },
  { t: 0.77, side: 1, size: 0.14, red: false },
];
/** 담쟁이 잎의 윤곽(길이 1). 잎자루가 원점이고 끝이 +x다. 다섯 갈래의 끝이 뾰족하다 */
const IVY: readonly (readonly [number, number])[] = [
  [0, 0], [-0.1, 0.34], [0.2, 0.28], [0.34, 0.56], [0.52, 0.24], [1, 0], [0.52, -0.24], [0.34, -0.56], [0.2, -0.28], [-0.1, -0.34],
];

/** 잎 한 장. angle은 잎끝이 향하는 쪽(라디안), squash는 날리며 옆으로 선 정도다(1이면 정면) */
export function leaf(at: Point, angle: number, size: number, squash: number, fill: number, alpha = 1): Paint[] {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const to = (x: number, y: number): Point => ({ x: at.x + (x * cos - y * squash * sin) * size, y: at.y + (x * sin + y * squash * cos) * size });
  const outline = IVY.map(([x, y]) => to(x, y));
  const half = [to(0, 0), ...IVY.slice(5).map(([x, y]) => to(x, y))];
  return [
    { kind: 'line', points: outline, width: 0.016, color: LEAF.edge, alpha, closed: true },
    { kind: 'poly', points: outline, fill, alpha },
    { kind: 'poly', points: half, fill: mix(fill, LEAF.vein, 0.35), alpha },
    { kind: 'line', points: [to(0, 0), to(0.85, 0)], width: 0.007, color: LEAF.vein, alpha: 0.9 * alpha },
  ];
}

/** 줄기 한 가닥. 어두운 테, 몸, 빛이 오는 쪽의 밝은 줄을 겹친다. tint는 보스의 패턴 색을 물들이는 정도다 */
function stem(path: readonly Point[], width: (t: number) => number, light: number, tint: number): Paint[] {
  return [
    { kind: 'poly', points: ribbon(path, (t) => width(t) + 0.02), fill: BARK.edge },
    { kind: 'poly', points: ribbon(path, width), fill: mix(BARK.body, light, tint) },
    ...ribbonRim(path, width, 0.02, mix(BARK.light, light, 0.25 + tint), 1),
  ];
}

/** 풀린 덩굴손. at에서 angle 쪽으로 뻗다가 turn 쪽으로 말린다 */
export function tendril(at: Point, angle: number, turn: 1 | -1, size: number, light: number, tint: number): Paint[] {
  const path: Point[] = [at];
  let [x, y, a] = [at.x, at.y, angle];
  for (let i = 1; i <= 22; i += 1) {
    const u = i / 22;
    a += turn * (0.03 + 0.56 * u * u);
    x += Math.cos(a) * size * 0.1;
    y += Math.sin(a) * size * 0.1;
    path.push({ x, y });
  }
  return stem(path, (t) => 0.026 * (1 - 0.6 * t), light, tint);
}

/**
 * 서로 꼬인 두 줄기. 둘째를 깔고 첫째를 얹은 뒤 둘째가 앞으로 나오는 마디만 다시 얹는다(아래 날아가는 덩굴의 몸과 같은 방법).
 * twists는 꼬인 횟수, phase는 꼬임이 시작하는 자리다.
 */
export function twine(path: readonly Point[], width: (t: number) => number, twists: number, phase: number, light: number, tint: number, shade = 0): Paint[] {
  const n = path.length - 1;
  const turn = (t: number): number => phase + t * Math.PI * twists;
  const strand = (k: 0 | 1, from = 0, to = n): Point[] =>
    path.slice(from, to + 1).map((p, i) => {
      const at = from + i;
      const [a, b] = [path[Math.max(0, at - 1)], path[Math.min(n, at + 1)]];
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const off = Math.sin(turn(at / n) + k * Math.PI) * width(at / n) * 0.27;
      return { x: p.x - ((b.y - a.y) / length) * off, y: p.y + ((b.x - a.x) / length) * off };
    });
  const body = (k: 0 | 1, from = 0, to = n): Paint[] => stem(strand(k, from, to), (t) => width(lerp(from, to, t) / n) * 0.56, light, tint);
  const paints = [...body(1), ...body(0)];
  let start: number | null = null;
  for (let i = 0; i <= n; i += 1) {
    const front = i < n && Math.cos(turn(i / n)) < 0;
    if (front && start === null) start = i;
    if (!front && start !== null) {
      if (i - start > 1) paints.push(...body(1, start, i));
      start = null;
    }
  }
  if (shade > 0) paints.push({ kind: 'line', points: path, width: width(0.5) * 1.15, color: BARK.edge, alpha: shade });
  return paints;
}

/**
 * 날아가는 덩굴 한 줄. tail에서 head로 가고, 판정 네모(길이와 thickness)의 앞 끝에 순의 끝이 온다. light는 둘레를 감싸는 빛이다.
 * 보스의 패턴 색을 받으면 빛이 짙어지고 줄기도 그 색으로 물든다.
 */
export function vineShotPaints(tail: Point, head: Point, thickness: number, time: number, light: number = INK.spore): Paint[] {
  const length = Math.hypot(head.x - tail.x, head.y - tail.y);
  if (length < 0.05) return [];
  const direction = Math.sign(head.x - tail.x) || 1;
  const themed = light !== INK.spore;
  const tint = themed ? 0.42 : 0;
  // 막 나온 동안에는 길이가 짧다. 물결과 꼬임, 잎을 길이에 맞춰 줄여 한 점에 뭉치지 않게 한다
  const grown = clamp01(length / 0.9);
  const centre = (t: number): Point => ({
    x: lerp(tail.x, head.x, t),
    y: lerp(tail.y, head.y, t) + BODY.wave * grown * (1 - t ** 3) * Math.sin(t * Math.PI * BODY.waves * grown + time * BODY.speed),
  });
  // 앞의 10%에서 두 줄기가 하나로 모여 순이 된다
  const gather = (t: number): number => clamp01((1 - t) / 0.16);
  const turn = (t: number): number => t * Math.PI * BODY.twists * grown + time * 3;
  const strandAt = (t: number, k: 0 | 1): Point => {
    const c = centre(t);
    return { x: c.x, y: c.y + Math.sin(turn(t) + k * Math.PI) * thickness * BODY.apart * gather(t) };
  };
  const line = (k: 0 | 1, from = 0, to = 1): Point[] => {
    const count = Math.max(2, Math.round((to - from) * BODY.steps));
    return Array.from({ length: count + 1 }, (_, i) => strandAt(lerp(from, to, i / count), k));
  };
  const widthAt = (t: number): number => thickness * BODY.strand * (0.55 + 0.45 * clamp01(t / 0.3)) * (t > 0.9 ? Math.max(0.1, (1 - t) / 0.1) : 1);

  // 어두운 바닥 앞에서도 피할 것이 보여야 하므로(2026-12-15) 몸을 따라 옅은 빛을 두른다. 형태가 묻히지 않게 예전보다 옅다
  const middle = Array.from({ length: 15 }, (_, i) => centre(i / 14));
  const strong = themed ? 2.2 : 1;
  const paints: Paint[] = [
    glow(head.x - direction * 0.12, head.y, 0.36, light, 0.26 * strong),
    // 겹을 여럿 얇게 쌓아 가장자리가 번지게 한다. 두 겹이면 몸 둘레에 단단한 껍질이 보인다
    ...Array.from({ length: 6 }, (_, i): Paint => ({ kind: 'line', points: middle, width: thickness * (0.9 + 0.36 * i), color: light, alpha: 0.045 * strong })),
  ];

  // 지나간 자리에 떨어져 나간 잎 둘이 돌며 흐려진다
  for (let i = 0; i < 2; i += 1) {
    const age = (time * 1.7 + i * 0.5) % 1;
    const at = { x: tail.x - direction * (0.1 + 0.42 * age), y: tail.y + (i === 0 ? -0.05 : 0.04) + 0.16 * age * age };
    paints.push(...leaf(at, time * 7 + i * 2, 0.065 * grown, 0.35 + 0.6 * Math.abs(Math.sin(time * 9 + i)), i === 0 ? LEAF.red : LEAF.olive, (1 - age) * grown));
  }

  // 뒤로 풀린 덩굴손 둘. 하나는 위로, 하나는 아래로 말린다
  const back = direction > 0 ? Math.PI : 0;
  const flick = 0.18 * Math.sin(time * 11);
  paints.push(...tendril(strandAt(0, 0), back + direction * 0.35 + flick, direction > 0 ? 1 : -1, 0.2 * grown, light, tint));
  paints.push(...tendril(strandAt(0, 1), back - direction * 0.3 + flick, direction > 0 ? -1 : 1, 0.16 * grown, light, tint));

  // 뒤로 젖혀져 팔랑이는 잎. 줄기 가장자리에서 돋고, 아래쪽 잎은 줄기 뒤에, 위쪽 잎은 줄기 앞에 온다
  const color = (red: boolean): number => mix(red ? LEAF.red : LEAF.oliveLight, light, tint * 0.6);
  const leaves = (above: boolean): Paint[] =>
    LEAVES.filter(({ side }) => side < 0 === above).flatMap(({ t, side, size, red }) => {
      const c = centre(t);
      const angle = back - direction * side * (0.75 + 0.25 * Math.sin(time * 13 + t * 9));
      return leaf({ x: c.x, y: c.y + side * thickness * 0.2 }, angle, size * grown, 0.8 + 0.2 * Math.sin(time * 10 + t * 5), color(red));
    });
  paints.push(...leaves(false));

  // 꼬인 두 줄기. 둘째를 먼저 그리고 첫째를 얹은 뒤, 둘째가 앞으로 나오는 마디만 다시 얹으면 새끼줄처럼 감겨 보인다
  const whole = (path: readonly Point[], from: number, to: number): Paint[] => stem(path, (u) => widthAt(lerp(from, to, u)), light, tint);
  paints.push(...whole(line(1), 0, 1), ...whole(line(0), 0, 1));
  const cells = 40;
  let start: number | null = null;
  for (let i = 0; i <= cells; i += 1) {
    const t = (i / cells) * 0.88;
    const front = i < cells && Math.cos(turn(t)) < 0;
    if (front && start === null) start = t;
    if (!front && start !== null) {
      if (t - start > 0.03) paints.push(...whole(line(1, start, t), start, t));
      start = null;
    }
  }

  paints.push(...leaves(true));

  // 앞의 순. 뾰족한 끝 양옆에 어린잎 둘이 화살촉처럼 뒤로 젖혀져 가는 쪽이 보인다
  const neck = { x: head.x - direction * 0.13 * grown, y: head.y };
  const tip = (side: 1 | -1): Paint[] => leaf(neck, back + direction * side * 0.5, 0.1 * grown, 0.6, color(side > 0));
  const bud = [
    head,
    { x: head.x - direction * 0.1 * grown, y: head.y - 0.042 * grown },
    { x: head.x - direction * 0.19 * grown, y: head.y },
    { x: head.x - direction * 0.1 * grown, y: head.y + 0.042 * grown },
  ];
  paints.push(...tip(1), ...tip(-1));
  paints.push({ kind: 'line', points: bud, width: 0.018, color: BARK.edge, closed: true });
  paints.push({ kind: 'poly', points: bud, fill: mix(BARK.light, light, 0.2 + tint) });
  paints.push({ kind: 'poly', points: [bud[0], bud[2], bud[3]], fill: mix(BARK.dark, light, tint) });
  return paints;
}
