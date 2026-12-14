import type { Point } from '../rooms/rooms';
import type { Paint } from '../tori/paint';
import { mix } from '../tori/paint';
import { gradient, hash, INK, place } from './ink';

/**
 * 꼬리로 쳐서 부수는 나무상자의 그림(PLAN 5절의 "나무상자"). #1의 상자 둘과 #3의 상자 더미가 같은 그림을 쓴다.
 * 판자 셋을 댄 상자에 틀, 대각선 버팀대, 모서리의 못을 그린다. 빛은 왼쪽 위에서 와서 위와 왼쪽 틀이 밝고 아래와 오른쪽 틀은 어둡다.
 * 색은 배경의 녹슨 면(#8d4931, #9b614c)보다 어둡게 잡아 검은 앞 실루엣 사이에 놓인 낡은 상자로 보이게 한다(known-issues 91번).
 * 맞아서 금이 간 정도(damage)를 0, 1, 2로 받는다. 1이면 판자에 금이 가고, 2이면 판자 한 조각이 떨어져 나가 속의 어둠이 보인다.
 */

/** 나무 색. 2026-12-07에 view/breakableView.ts에서 정한 값을 그대로 옮겼다. */
export const WOOD = { dark: 0x160e08, body: 0x39251a, light: 0x6b4d33, edge: 0x060403, nail: 0x0a0806, split: 0x9a7650 } as const;
/** 판자 틀의 굵기(상자 한 변에 대한 비) */
const FRAME = 0.13;

export interface CratePose {
  /** 상자 가운데(m) */
  x: number;
  y: number;
  /** 한 변(m) */
  size: number;
  /** 돌린 각(라디안, 시계 방향) */
  angle: number;
  /** 금이 간 정도. 0은 멀쩡하고 1은 금, 2는 판자 한 조각이 빠졌다 */
  damage: number;
  /** 금과 빠진 조각의 모양을 정하는 씨앗 */
  seed: number;
  /** 맞은 동안 밝아지는 정도(0~1) */
  flash?: number;
  /** 땅에 놓였으면 그 땅까지의 그림자를 그린다 */
  shadow?: boolean;
}

/** 나무상자 하나. 가운데를 (0, 0)으로 한 변 1의 상자를 그린 뒤 자리와 각과 크기로 옮긴다. */
export function cratePaints(pose: CratePose): Paint[] {
  const { size, damage, seed } = pose;
  const h = (i: number): number => hash(seed * 97 + i);
  const half = 0.5;
  const frame = FRAME;
  const inner = 1 - frame * 2;
  const rect = (left: number, top: number, width: number, height: number): Point[] => [
    { x: left, y: top },
    { x: left + width, y: top },
    { x: left + width, y: top + height },
    { x: left, y: top + height },
  ];
  const paints: Paint[] = [];
  // 바깥 테
  paints.push({ kind: 'poly', points: rect(-half - 0.035, -half - 0.035, 1.07, 1.07), fill: WOOD.edge });
  // 안쪽 판자 셋. 위에서 아래로 조금씩 어둡고, 판자마다 위가 밝다
  for (let i = 0; i < 3; i += 1) {
    const top = -half + frame + (inner * i) / 3;
    const base = mix(WOOD.body, WOOD.dark, 0.15 + 0.15 * i);
    paints.push({
      kind: 'poly',
      points: rect(-half + frame, top, inner, inner / 3),
      fill: gradient({ x: 0, y: top }, { x: 0, y: top + inner / 3 }, [0, mix(base, WOOD.light, 0.18)], [0.5, base], [1, mix(base, WOOD.dark, 0.5)]),
    });
    paints.push({ kind: 'poly', points: rect(-half + frame, top, inner, 0.02), fill: WOOD.edge, alpha: 0.85 });
    // 나뭇결 두 줄
    for (const k of [0.35, 0.7]) {
      const y = top + (inner / 3) * k + 0.01 * (h(i * 4 + k * 10) - 0.5);
      paints.push({ kind: 'line', points: [{ x: -half + frame + 0.04, y }, { x: half - frame - 0.06, y: y + 0.012 }], width: 0.008, color: WOOD.dark, alpha: 0.6 });
    }
  }
  // 판자 한 조각이 빠진 자리. 가운데 판자의 한쪽이 들쭉날쭉하게 뜯겨 속의 어둠이 보인다
  if (damage >= 2) {
    const top = -half + frame + inner / 3;
    const bottom = top + inner / 3;
    const from = -half + frame + inner * (0.04 + 0.2 * h(30));
    const to = Math.min(half - frame, from + inner * (0.55 + 0.2 * h(31)));
    const teeth = 5;
    const hole: Point[] = [];
    for (let k = 0; k <= teeth; k += 1) hole.push({ x: from + ((to - from) * k) / teeth + 0.03 * (h(40 + k) - 0.5), y: top + 0.025 * h(50 + k) });
    for (let k = teeth; k >= 0; k -= 1) hole.push({ x: from + ((to - from) * k) / teeth + 0.03 * (h(60 + k) - 0.5), y: bottom - 0.025 * h(70 + k) });
    paints.push({ kind: 'poly', points: hole, fill: INK.black });
    // 뜯긴 결의 밝은 속
    paints.push({ kind: 'line', points: hole.slice(0, teeth + 1), width: 0.018, color: WOOD.split, alpha: 0.75 });
    paints.push({ kind: 'line', points: hole.slice(teeth + 1), width: 0.012, color: WOOD.split, alpha: 0.4 });
  }
  // 대각선 버팀대(왼쪽 아래에서 오른쪽 위로)
  const brace = [
    { x: -half + frame, y: half - frame },
    { x: half - frame, y: -half + frame },
  ];
  paints.push({ kind: 'line', points: brace, width: frame * 0.95, color: WOOD.dark });
  paints.push({ kind: 'line', points: brace, width: frame * 0.6, color: WOOD.body });
  paints.push({ kind: 'line', points: brace.map((p) => ({ x: p.x - 0.012, y: p.y - 0.012 })), width: 0.012, color: WOOD.light, alpha: 0.4 });
  // 틀: 위와 왼쪽은 빛을 받고, 아래와 오른쪽은 그늘이다
  paints.push({ kind: 'poly', points: rect(-half, -half, 1, frame), fill: WOOD.light });
  paints.push({ kind: 'poly', points: rect(-half, -half, frame, 1), fill: mix(WOOD.light, WOOD.body, 0.4) });
  paints.push({ kind: 'poly', points: rect(-half, half - frame, 1, frame), fill: WOOD.dark });
  paints.push({ kind: 'poly', points: rect(half - frame, -half, frame, 1), fill: mix(WOOD.dark, WOOD.body, 0.35) });
  // 틀의 바깥 모서리에 얹은 빛(배경의 윗변 빛)
  paints.push({ kind: 'poly', points: rect(-half, -half, 1, 0.022), fill: INK.rim, alpha: 0.32 });
  paints.push({ kind: 'poly', points: rect(-half, -half, 0.018, 1), fill: INK.rim, alpha: 0.14 });
  // 금: 판자를 가로지르는 꺾은선. 금 위쪽에 쪼개진 속의 밝은 줄을 얹는다
  if (damage >= 1) {
    const start = { x: -half + frame + inner * (0.1 + 0.3 * h(10)), y: -half + frame * 0.5 };
    const crack: Point[] = [start];
    for (let k = 1; k <= 5; k += 1) {
      crack.push({ x: start.x + 0.085 * k + 0.08 * (h(11 + k) - 0.5), y: start.y + (0.85 * k) / 5 + 0.04 * (h(20 + k) - 0.5) });
    }
    paints.push({ kind: 'line', points: crack, width: 0.03, color: WOOD.edge });
    paints.push({ kind: 'line', points: crack.map((p) => ({ x: p.x - 0.018, y: p.y - 0.006 })), width: 0.01, color: WOOD.split, alpha: 0.7 });
    // 갈라진 가지
    const fork = crack[2];
    paints.push({ kind: 'line', points: [fork, { x: fork.x - 0.14, y: fork.y + 0.1 + 0.05 * h(29) }], width: 0.018, color: WOOD.edge });
  }
  // 모서리의 못
  for (const [fx, fy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    const [nx, ny] = [fx * (half - frame / 2), fy * (half - frame / 2)];
    paints.push({ kind: 'ellipse', x: nx, y: ny, rx: frame * 0.19, ry: frame * 0.19, fill: WOOD.nail });
    paints.push({ kind: 'ellipse', x: nx - 0.006, y: ny - 0.006, rx: frame * 0.07, ry: frame * 0.07, fill: WOOD.light, alpha: 0.5 });
  }
  // 맞은 동안 밝아진다
  const flash = pose.flash ?? 0;
  if (flash > 0) paints.push({ kind: 'poly', points: rect(-half, -half, 1, 1), fill: mix(INK.rim, 0xffffff, 0.3), alpha: 0.3 * flash });
  const placed = place(paints, { x: pose.x, y: pose.y }, pose.angle, size);
  if (!pose.shadow) return placed;
  const foot = pose.y + size / 2;
  return [{ kind: 'ellipse', x: pose.x, y: foot - 0.01, rx: size * 0.6, ry: 0.05, fill: 0x000000, alpha: 0.28 }, ...placed];
}

/**
 * 상자 더미의 상자 하나. 자리는 더미 가운데의 발밑(땅 윗면)에서 잰 상자의 가운데이고 y는 위쪽이 음수다.
 * crack은 맞을 때 금이 가는 차례(0부터)다. 꼬리가 닿는 높이에 가까운 앞줄 상자부터 간다.
 */
export interface StackedCrate {
  x: number;
  y: number;
  size: number;
  angle: number;
  seed: number;
  crack: number;
}

/**
 * 나무상자 더미의 배치(PLAN 8.2의 #3). 왼쪽 면을 막는 폭의 왼쪽 끝(-width/2)에 맞춰 쌓아, 왼쪽에서 오는 토리가 판정의 벽에 닿는 자리와
 * 상자의 앞면이 맞는다. 아래 세 층은 상자 둘을 놓아 오른쪽(토리가 열기 전에는 가지 못하는 쪽)으로 넓게 받치고, 위로 갈수록 하나씩 쌓아
 * 맨 위 상자의 윗변이 높이(height)에 온다. 같은 이름은 늘 같은 모양이다. 크기와 층은 자리값이다.
 */
export const CRATE_STACK = {
  /** 층마다의 상자 크기(m). 앞의 수가 아래층이다. 두 수면 상자 둘을 나란히 놓는다. 합이 높이에 맞게 늘이고 줄인다 */
  rows: [[0.8, 0.74], [0.74, 0.7], [0.72, 0.66], [0.7], [0.66], [0.64]] as readonly (readonly number[])[],
  /** 상자를 기울이는 각(도, 양쪽으로)과 가로로 흩는 폭(m, 양쪽으로) */
  tilt: 4,
  jitter: 0.035,
  /** 꼬리가 닿는 높이(m, 발밑에서). 이 높이에 가까운 앞줄 상자부터 금이 간다 */
  reach: 1.0,
} as const;

export function crateStackLayout(id: string, width: number, height: number): StackedCrate[] {
  const seed = nameSeed(id);
  const h = (i: number): number => hash(seed + i * 131);
  const total = CRATE_STACK.rows.reduce((sum, row) => sum + Math.max(...row), 0);
  const k = height / total;
  const crates: StackedCrate[] = [];
  let floor = 0;
  CRATE_STACK.rows.forEach((row, r) => {
    let left = -width / 2;
    for (const [c, raw] of row.entries()) {
      const size = raw * k;
      const n = crates.length;
      // 맨 아래층은 땅에 얹혀 거의 기울지 않는다. 앞줄(첫 상자)의 왼쪽 면은 판정의 벽에서 벗어나지 않게 흩지 않는다
      const tilt = ((r === 0 ? 0.3 : 1) * CRATE_STACK.tilt * (h(n) * 2 - 1) * Math.PI) / 180;
      const shift = c === 0 ? 0 : CRATE_STACK.jitter * (h(n + 50) * 2 - 1);
      crates.push({ x: left + size / 2 + shift, y: -(floor + size / 2), size, angle: tilt, seed: (seed + n * 7) % 100000, crack: 0 });
      left += size;
    }
    floor += Math.max(...row) * k;
  });
  // 앞줄이면서 꼬리가 닿는 높이에 가까운 상자부터 금이 간다
  const order = crates
    .map((crate, index) => ({ index, score: Math.abs(-crate.y - CRATE_STACK.reach) + (crate.x - crate.size / 2 > -width / 2 + 0.05 ? 1.5 : 0) + h(index + 90) * 0.3 }))
    .sort((a, b) => a.score - b.score);
  order.forEach(({ index }, rank) => {
    crates[index].crack = rank;
  });
  return crates;
}

/**
 * 체력이 full에서 health로 깎였을 때 상자마다의 금(0, 1, 2). 깎인 만큼 금이 가는 차례대로 금이 가고, 한 바퀴를 돌면 판자가 빠진다.
 * 열리기 전에는 share만큼까지만 간다(마지막 한 번에 더미가 무너진다).
 */
export function stackDamage(crates: readonly StackedCrate[], health: number, full: number, share = 0.9): number[] {
  const lost = 1 - Math.max(0, Math.min(1, health / Math.max(full, 1e-6)));
  const steps = Math.floor(lost * crates.length * 2 * share + 1e-6);
  return crates.map(({ crack }) => (crack < steps ? 1 : 0) + (crack < steps - crates.length ? 1 : 0));
}

/** 이름에서 씨앗을 만든다(FNV-1a) */
function nameSeed(id: string): number {
  let value = 2166136261;
  for (const char of id) {
    value ^= char.codePointAt(0) ?? 0;
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0) % 1000003;
}
