import type { Point } from '../rooms/rooms';
import type { Paint } from '../tori/paint';
import { mix } from '../tori/paint';
import { gradient, hash, INK, lerp, lit } from './ink';

/**
 * 첫 맵(#1)의 뛰어넘는 턱. 주황 빗금의 임시 블록 대신 배경 그림의 앞 실루엣처럼 검은 막돌을 쌓은 낮은 돌담으로 그린다
 * (2026-12-15, 오프닝 씬에 맞춰 첫 맵을 다듬은 일, PLAN 5절의 "돌담"). 둥근 바위(맞으면 다침)나 나무상자(치면 부서짐)로 읽히지 않게
 * 돌은 납작하고 모가 나게 그리고, 윗면은 충돌 상자의 윗변에 평평하게 맞춘다. 몸은 검은 실루엣이고, 돌마다 빛이 오는 왼쪽 위
 * 가장자리에만 그늘 색의 가는 테를 두고, 토리가 딛는 윗면에만 배경의 윗변 빛을 가늘게 얹는다(known-issues 91번, 93번).
 * 처음에는 단마다 높이가 같은 네모 돌로 쌓았더니 반듯한 벽돌 블록으로 읽혀서, 단의 경계를 물결지게 하고 세로 이음매를 기울였다.
 */

/** 치수(m). 돌 사이의 틈, 모서리를 깎는 폭, 테의 굵기, 단마다의 높이 비율(아래에서 위로), 단 경계가 출렁이는 폭 */
export const STONE_WALL = { gap: 0.018, chamfer: 0.04, rim: 0.013, rows: [0.4, 0.33, 0.27], wave: 0.03 } as const;

/** 돌의 몸과 테의 색. 위쪽 단일수록 빛을 조금 더 받는다(아래 단부터) */
const BODY_TOP = [INK.black, mix(INK.black, INK.deep, 0.5), mix(INK.black, INK.deep, 0.8)] as const;
const RIM = [INK.dark, INK.moss, mix(INK.moss, INK.fog, 0.35)] as const;

/** 단 사이의 경계선. 폭을 따라 몇 군데의 높이를 정하고 그 사이를 곧게 잇는다 */
function boundary(left: number, right: number, y: number, seed: number, wave: number): (x: number) => number {
  const count = 5;
  const ys = Array.from({ length: count + 1 }, (_, i) => y + (hash(seed * 23 + i) - 0.5) * 2 * wave);
  return (x) => {
    const t = Math.min(count, Math.max(0, ((x - left) / (right - left)) * count));
    const i = Math.min(count - 1, Math.floor(t));
    return lerp(ys[i], ys[i + 1], t - i);
  };
}

/** 한 단의 세로 이음매. [윗변에서의 x, 아랫변에서의 x]이고, 단마다 첫 돌의 길이를 달리해 이음매가 위아래로 겹치지 않게 한다 */
function joints(left: number, right: number, row: number): [number, number][] {
  const out: [number, number][] = [];
  // 바깥 끝은 단마다 조금 나오거나 들어가 둘레가 반듯하지 않다
  const end = (k: number): number => (hash(row * 41 + k) - 0.6) * 0.05;
  out.push([left + end(1), left + end(2)]);
  let x = left;
  let length = [0.42, 0.22, 0.33][row % 3];
  for (let i = 1; ; i += 1) {
    x += length;
    if (right - x < 0.16) break;
    const slant = (hash(row * 59 + i) - 0.5) * 0.07;
    out.push([x + slant, x - slant]);
    length = 0.2 + hash(row * 31 + i * 7) * 0.26;
  }
  out.push([right - end(3), right - end(4)]);
  return out;
}

/** 깎은 모서리 넷과 물결진 윗변, 아랫변으로 된 돌 하나의 윤곽 */
function stoneOutline(top: (x: number) => number, bottom: (x: number) => number, left: [number, number], right: [number, number], seed: number): Point[] {
  const corner = (k: number): number => STONE_WALL.chamfer * (0.4 + hash(seed * 13 + k) * 1.1);
  const [c1, c2, c3, c4] = [corner(1), corner(2), corner(3), corner(4)];
  const sideAt = ([atTop, atBottom]: [number, number], y: number, y0: number, y1: number): number => lerp(atTop, atBottom, (y - y0) / Math.max(1e-6, y1 - y0));
  const points: Point[] = [];
  const steps = 3;
  // 윗변(왼쪽에서 오른쪽)
  for (let k = 0; k <= steps; k += 1) {
    const x = lerp(left[0] + c1, right[0] - c2, k / steps);
    points.push({ x, y: top(x) });
  }
  // 오른쪽 옆면
  const [yt, yb] = [top(right[0]), bottom(right[1])];
  points.push({ x: sideAt(right, yt + c2, yt, yb), y: yt + c2 });
  points.push({ x: sideAt(right, yb - c3, yt, yb), y: yb - c3 });
  // 아랫변(오른쪽에서 왼쪽)
  for (let k = 0; k <= steps; k += 1) {
    const x = lerp(right[1] - c3, left[1] + c4, k / steps);
    points.push({ x, y: bottom(x) });
  }
  // 왼쪽 옆면
  const [lt, lb] = [top(left[0]), bottom(left[1])];
  points.push({ x: sideAt(left, lb - c4, lt, lb), y: lb - c4 });
  points.push({ x: sideAt(left, lt + c1, lt, lb), y: lt + c1 });
  return points;
}

/** 위로 솟은 가는 풀잎 몇 가닥. 덫 식물(plant.ts)로 읽히지 않게 짧고 어둡게 둔다 */
function tuft(x: number, y: number, seed: number, flip: number): Paint[] {
  const blades: Paint[] = [];
  for (let i = 0; i < 4; i += 1) {
    const lean = (hash(seed * 7 + i) - 0.35) * 0.05 * flip;
    const tall = 0.035 + hash(seed * 11 + i) * 0.035;
    const root = { x: x + (i - 1.5) * 0.012, y };
    blades.push({
      kind: 'line',
      points: [root, { x: root.x + lean * 0.4, y: y - tall * 0.55 }, { x: root.x + lean, y: y - tall }],
      width: 0.008,
      color: i % 2 === 0 ? INK.moss : INK.fog,
      alpha: i % 2 === 0 ? 0.9 : 0.5,
    });
  }
  return blades;
}

/** 왼쪽 위 끝이 (left, top)이고 폭과 높이가 width, height(m)인 돌담 */
export function stoneWallPaints({ left, top, width, height }: { left: number; top: number; width: number; height: number }): Paint[] {
  const right = left + width;
  const bottom = top + height;
  const { gap, rim, rows, wave } = STONE_WALL;
  const paints: Paint[] = [];

  // 밑동의 그늘. 그림의 땅 띠와 이어지게 양옆으로 조금 넓게 깐다
  paints.push({
    kind: 'poly',
    points: [
      { x: left - 0.12, y: bottom + 0.02 },
      { x: left - 0.03, y: bottom - 0.05 },
      { x: right + 0.03, y: bottom - 0.05 },
      { x: right + 0.12, y: bottom + 0.02 },
    ],
    fill: INK.black,
  });
  // 돌 사이로 보이는 속. 둘레보다 조금 안쪽에만 깔아, 깎은 모서리로는 뒤의 배경이 비친다
  paints.push({ kind: 'poly', points: [{ x: left + 0.04, y: top + 0.03 }, { x: right - 0.04, y: top + 0.03 }, { x: right - 0.03, y: bottom }, { x: left + 0.03, y: bottom }], fill: INK.black });

  // 단의 경계. 맨 아래는 땅, 맨 위는 토리가 딛는 윗면이라 곧다
  const lines: ((x: number) => number)[] = [() => bottom];
  let y = bottom;
  rows.forEach((share, row) => {
    y -= height * share;
    lines.push(row === rows.length - 1 ? () => top : boundary(left, right, y, row + 1, wave));
  });

  rows.forEach((_, row) => {
    const isTop = row === rows.length - 1;
    const upper = lines[row + 1];
    const lower = lines[row];
    const stoneTop = (x: number): number => (isTop ? upper(x) : upper(x) + gap / 2);
    const stoneBottom = (x: number): number => lower(x) - gap / 2;
    const cuts = joints(left, right, row);
    for (let i = 0; i + 1 < cuts.length; i += 1) {
      const outline = stoneOutline(stoneTop, stoneBottom, [cuts[i][0] + gap / 2, cuts[i][1] + gap / 2], [cuts[i + 1][0] - gap / 2, cuts[i + 1][1] - gap / 2], row * 101 + i * 37 + 5);
      const ys = outline.map((p) => p.y);
      const body = gradient({ x: 0, y: Math.min(...ys) }, { x: 0, y: Math.max(...ys) }, [0, BODY_TOP[row]], [1, INK.black]);
      paints.push(...lit(outline, body, RIM[row], rim));
    }
  });

  // 토리가 딛는 윗면의 가는 빛. 맨 윗단 돌마다 깎은 모서리 안쪽에만 얹는다
  const cuts = joints(left, right, rows.length - 1);
  for (let i = 0; i + 1 < cuts.length; i += 1) {
    const [x0, x1] = [cuts[i][0] + 0.05, cuts[i + 1][0] - 0.05];
    if (x1 - x0 < 0.05) continue;
    paints.push({ kind: 'poly', points: [{ x: x0, y: top }, { x: x1, y: top }, { x: x1 - 0.01, y: top + 0.011 }, { x: x0 + 0.01, y: top + 0.011 }], fill: INK.rim, alpha: 0.42 });
  }
  // 윗면의 이끼 두 군데와 양 끝의 풀
  for (const [at, wide] of [[0.24, 0.09], [0.7, 0.06]] as const) {
    const x = left + width * at;
    paints.push({ kind: 'ellipse', x, y: top + 0.006, rx: wide, ry: 0.014, fill: INK.moss, alpha: 0.85 });
    paints.push({ kind: 'ellipse', x: x - wide * 0.2, y: top + 0.002, rx: wide * 0.55, ry: 0.006, fill: INK.fog, alpha: 0.5 });
  }
  paints.push(...tuft(left + 0.07, top + 0.004, 3, -1), ...tuft(right - 0.1, top + 0.004, 9, 1));
  // 밑동에 굴러 내린 납작한 돌 조각. 모가 나게 그려 굴러오는 바위와 다르게 읽히게 한다
  for (const [x, w, h, seed] of [[left - 0.09, 0.08, 0.035, 1], [right + 0.02, 0.1, 0.04, 2], [right + 0.1, 0.05, 0.025, 3]] as const) {
    const outline = stoneOutline(() => bottom - h, () => bottom, [x, x], [x + w, x + w], seed + 40);
    paints.push(...lit(outline, INK.black, RIM[0], rim * 0.8));
  }
  return paints;
}
