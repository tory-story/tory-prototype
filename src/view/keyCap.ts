import type Phaser from 'phaser';
import { keyName } from '../config/keys';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';

/**
 * 키 그림(PLAN 2.5). 글로 된 안내 대신 키보드의 키 하나를 그려, 어느 키를 누르는지 알린다.
 * #2의 연타 표시(E), 결투에서 쓰러졌을 때의 연타 표시, #1의 꼬리 공격(J나 X)과 #2의 대시 점프(SPACE, SHIFT) 안내가 함께 쓴다.
 * 키의 이름은 5×7 점 글자로 찍는다. 화살표 둘은 E 연타를 끈 때(duel.struggleOneKey)의 좌우 번갈아 누르기에 쓴다.
 */

/** 키 그림에 찍는 것. 글자는 키보드에 적힌 이름 그대로이고(GLYPHS에 있는 글자만), 방향키는 화살표로 그린다. */
export type KeyLabel = string;

const ARROWS: Record<string, { x: number; y: number }> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, up: { x: 0, y: -1 }, down: { x: 0, y: 1 } };

/** 키 자리(KeyboardEvent.code)에 맞는 키 그림. 설정 화면에서 고를 수 있는 키(config/keys.ts의 assignable)를 모두 그린다. */
export function capLabel(code: string): KeyLabel {
  return code.startsWith('Arrow') ? code.slice(5).toLowerCase() : keyName(code).toUpperCase();
}

/** 치수는 m. size는 글자 하나짜리 키의 한 변, depth는 옆면이 보이는 높이, dot은 점 글자의 점 하나, pad는 긴 키의 글자 양옆 여백이다. */
export const KEY = {
  size: 0.26,
  gap: 0.08,
  depth: 0.05,
  dot: 0.02,
  pad: 0.07,
  top: 0xe9e3d6,
  side: 0x6b6358,
  edge: 0x1b1916,
  mark: 0x2a2622,
};

/** 5×7 점 글자. 줄마다 왼쪽부터, #이 찍는 점이다. */
const GLYPHS: Record<string, readonly string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  // 설정 화면에서 고를 수 있는 나머지 키(2026-12-16)
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '..#..', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ';': ['...', '.#.', '.#.', '...', '.#.', '.#.', '#..'],
  ',': ['...', '...', '...', '...', '.#.', '.#.', '#..'],
  '.': ['...', '...', '...', '...', '...', '.#.', '.#.'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
};
const GLYPH_ROWS = 7;

const isArrow = (label: KeyLabel): boolean => label in ARROWS;

/** 이 키를 그릴 수 있는지(테스트) */
export const drawable = (label: KeyLabel): boolean => isArrow(label) || [...label].every((letter) => letter in GLYPHS);

/** 글자 줄의 폭(점의 수). 글자 사이는 점 하나다. */
function textDots(text: string): number {
  return [...text].reduce((sum, letter, i) => sum + GLYPHS[letter][0].length + (i === 0 ? 0 : 1), 0);
}

/** 키 그림의 폭(m). 글자 하나와 화살표는 정사각이고, SHIFT와 SPACE는 글자 폭만큼 길다. */
export function keyWidth(label: KeyLabel): number {
  if (isArrow(label)) return KEY.size;
  return Math.max(KEY.size, textDots(label) * KEY.dot + KEY.pad * 2);
}

/** 한 줄에 나란히 놓은 키들의 폭(m) */
export function keyRowWidth(labels: readonly KeyLabel[]): number {
  return labels.reduce((sum, label, i) => sum + keyWidth(label) + (i === 0 ? 0 : KEY.gap), 0);
}

/** 키 그림 하나. center는 윗면의 가운데(m)다. 눌리면 윗면이 옆면 쪽으로 내려앉는다. */
export function keyCap(g: Phaser.GameObjects.Graphics, center: Point, pressed: boolean, label: KeyLabel, alpha = 1): void {
  const width = toPx(keyWidth(label));
  const size = toPx(KEY.size);
  const depth = toPx(KEY.depth);
  const sink = pressed ? depth * 0.7 : 0;
  const [left, top] = [toPx(center.x) - width / 2, toPx(center.y) - size / 2];
  const corner = size * 0.18;
  g.fillStyle(KEY.edge, 0.85 * alpha);
  g.fillRoundedRect(left - 2, top - 2, width + 4, size + depth + 4, corner);
  g.fillStyle(KEY.side, alpha);
  g.fillRoundedRect(left, top + depth * 0.4, width, size + depth * 0.6, corner);
  g.fillStyle(KEY.top, alpha);
  g.fillRoundedRect(left, top + sink, width, size, corner);
  // 윗면 위쪽의 밝은 띠로 둥근 맛을 낸다
  g.fillStyle(0xffffff, 0.35 * alpha);
  g.fillRoundedRect(left + size * 0.12, top + sink + size * 0.08, width - size * 0.24, size * 0.16, corner * 0.5);
  const [cx, cy] = [left + width / 2, top + sink + size / 2];
  g.fillStyle(KEY.mark, alpha);
  if (isArrow(label)) {
    const { x: dx, y: dy } = ARROWS[label];
    const [head, stem, thick] = [size * 0.2, size * 0.2, size * 0.1];
    // 촉의 밑변 가운데. 밑변은 가리키는 쪽과 직각이고, 자루는 밑변에서 반대쪽으로 뻗는다
    const [bx, by] = [cx - dx * head * 0.1, cy - dy * head * 0.1];
    g.fillTriangle(cx + dx * head, cy + dy * head, bx - dy * head, by - dx * head, bx + dy * head, by + dx * head);
    const [ex, ey] = [bx - dx * stem, by - dy * stem];
    g.fillRect(Math.min(bx, ex) - (dy ? thick / 2 : 0), Math.min(by, ey) - (dx ? thick / 2 : 0), dx ? stem : thick, dy ? stem : thick);
    return;
  }
  const dot = toPx(KEY.dot);
  let x = cx - (textDots(label) * dot) / 2;
  const y = cy - (GLYPH_ROWS * dot) / 2;
  for (const letter of label) {
    const rows = GLYPHS[letter];
    rows.forEach((row, r) => {
      // 이어진 점은 한 번에 칠해 점 사이에 틈이 보이지 않게 한다
      for (let c = 0; c < row.length; c += 1) {
        if (row[c] !== '#') continue;
        let run = 1;
        while (row[c + run] === '#') run += 1;
        g.fillRect(x + c * dot, y + r * dot, run * dot, dot);
        c += run - 1;
      }
    });
    x += (rows[0].length + 1) * dot;
  }
}

/** 키 여럿을 center를 가운데로 한 줄에 그린다. pressed는 키마다 눌렸는지다. */
export function keyRow(
  g: Phaser.GameObjects.Graphics,
  center: Point,
  labels: readonly KeyLabel[],
  pressed: readonly boolean[],
  alpha = 1,
): void {
  let x = center.x - keyRowWidth(labels) / 2;
  labels.forEach((label, i) => {
    const width = keyWidth(label);
    keyCap(g, { x: x + width / 2, y: center.y }, pressed[i] ?? false, label, alpha);
    x += width + KEY.gap;
  });
}
