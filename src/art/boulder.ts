import type { Point } from '../rooms/rooms';
import type { Paint } from '../tori/paint';
import { mix } from '../tori/paint';
import { clamp01, hash, INK, LIGHT, ramp, rotate } from './ink';

/**
 * 바위 조각의 그림(보스전 2페이즈에서 떨어지는 것). 깎인 면이 여럿인 검은 돌이고, 구르는 동안에도 빛은 늘 왼쪽 위에서 온다. 면마다 바깥을 보는 방향을 두고 바위가 돈
 * 각만큼 돌려 빛과 견주므로, 구르면 밝은 면이 차례로 넘어가 굴러간다는 것이 보인다. 판정은 반지름이 radius인 원 그대로다(sim/hazards.ts).
 * 예전의 베이지색 공은 배경과 따로 놀고 달걀처럼 보였다(2026-12-07 사용자 지적, known-issues 91번).
 */

/**
 * 면의 밝기(0~1)에 따른 색. 대부분의 면은 배경의 앞 실루엣만큼 검고, 빛을 똑바로 보는 몇 면만 이끼 낀 면(#26422c)까지 밝아진다.
 * 처음에는 가장 밝은 면을 #4d6d56까지 올렸는데, 바위가 회색 보석처럼 가볍게 보였다.
 */
const TONES: readonly (readonly [number, number])[] = [
  [0, INK.black],
  [0.35, 0x070c08],
  [0.6, 0x0f1811],
  [0.82, 0x1a2a1e],
  [1, 0x30493a],
];
/** 바깥 고리와 안쪽 고리의 꼭짓점 수 */
const RING = { outer: 13, inner: 7 };

interface Mesh {
  /** 바깥 고리(반지름 1 기준) */
  outer: Point[];
  /** 면마다의 꼭짓점과, 바깥을 보는 방향(x, y, 화면 밖으로 나오는 z) */
  faces: { points: Point[]; normal: readonly [number, number, number] }[];
  /** 금(꺾은선) */
  cracks: Point[][];
}

const meshes = new Map<number, Mesh>();

function meshOf(seed: number): Mesh {
  const cached = meshes.get(seed);
  if (cached) return cached;
  const h = (i: number): number => hash(seed * 1000 + i);
  const polar = (angle: number, radius: number): Point => ({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
  const outerAngles = Array.from({ length: RING.outer }, (_, i) => ((i + 0.55 * (h(i) - 0.5)) / RING.outer) * Math.PI * 2);
  // 몇 군데는 깨져 나간 것처럼 안으로 들어간다
  const outer = outerAngles.map((a, i) => polar(a, h(i + 40) < 0.25 ? 0.86 + 0.04 * h(i + 60) : 0.93 + 0.07 * h(i + 80)));
  const innerAngles = Array.from({ length: RING.inner }, (_, j) => ((j + 0.5 * (h(j + 100) - 0.5)) / RING.inner) * Math.PI * 2 + 0.3);
  const inner = innerAngles.map((a, j) => polar(a, 0.46 + 0.18 * h(j + 120)));
  const center = { x: 0.14 * (h(200) - 0.5), y: 0.14 * (h(201) - 0.5) };
  const faces: Mesh['faces'] = [];
  const push = (points: Point[], key: number): void => {
    const c = { x: (points[0].x + points[1].x + points[2].x) / 3, y: (points[0].y + points[1].y + points[2].y) / 3 };
    // 공 위의 면처럼 가운데일수록 화면 쪽을 본다. 면마다 조금씩 틀어 깎인 맛을 낸다.
    const z = Math.sqrt(Math.max(0.04, 1 - (c.x * c.x + c.y * c.y) * 0.95));
    const n = [c.x + 0.34 * (h(key) - 0.5), c.y + 0.34 * (h(key + 1) - 0.5), z * 0.85];
    const length = Math.hypot(n[0], n[1], n[2]) || 1;
    faces.push({ points, normal: [n[0] / length, n[1] / length, n[2] / length] });
  };
  // 두 고리 사이를 각 순서로 지퍼처럼 잇는다
  let [i, j] = [0, 0];
  const innerAt = (k: number): number => innerAngles[k % RING.inner] + (k >= RING.inner ? Math.PI * 2 : 0);
  const outerAt = (k: number): number => outerAngles[k % RING.outer] + (k >= RING.outer ? Math.PI * 2 : 0);
  while (i < RING.outer || j < RING.inner) {
    const advanceOuter = j >= RING.inner || (i < RING.outer && outerAt(i + 1) <= innerAt(j + 1));
    if (advanceOuter) {
      push([outer[i % RING.outer], outer[(i + 1) % RING.outer], inner[j % RING.inner]], 300 + i * 2);
      i += 1;
    } else {
      push([inner[j % RING.inner], inner[(j + 1) % RING.inner], outer[i % RING.outer]], 400 + j * 2);
      j += 1;
    }
  }
  for (let k = 0; k < RING.inner; k += 1) push([inner[k], inner[(k + 1) % RING.inner], center], 500 + k * 2);
  const cracks = [2, 7, 10].map((k) => {
    const from = outer[k % RING.outer];
    const to = inner[Math.floor((k / RING.outer) * RING.inner) % RING.inner];
    const mid = { x: (from.x + to.x) / 2 + 0.08 * (h(600 + k) - 0.5), y: (from.y + to.y) / 2 + 0.08 * (h(610 + k) - 0.5) };
    return [from, mid, to, { x: to.x * 0.55 + center.x * 0.45, y: to.y * 0.55 + center.y * 0.45 }];
  });
  const mesh = { outer, faces, cracks };
  meshes.set(seed, mesh);
  return mesh;
}

/** 빛이 오는 쪽. 왼쪽 위에서 화면 앞쪽으로 조금 기울어 온다. */
const LIGHT_3 = ((): readonly [number, number, number] => {
  const v = [LIGHT.x * 0.85, LIGHT.y * 0.85, 0.52];
  const length = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / length, v[1] / length, v[2] / length];
})();

export interface BoulderPose {
  /** 가운데 */
  x: number;
  y: number;
  radius: number;
  /** 구른 각(라디안) */
  angle: number;
  /** 모양을 정하는 씨앗. 바위마다 다르게 준다. */
  seed: number;
}

export function boulderPaints({ x, y, radius, angle, seed }: BoulderPose): Paint[] {
  const mesh = meshOf(seed);
  const world = (p: Point, grow = 1): Point => {
    const r = rotate(p, angle);
    return { x: x + r.x * radius * grow, y: y + r.y * radius * grow };
  };
  const paints: Paint[] = [];
  // 면 사이로 배경이 새지 않게 실루엣을 먼저 깐다
  paints.push({ kind: 'poly', points: mesh.outer.map((p) => world(p, 1.015)), fill: INK.black });
  for (const face of mesh.faces) {
    const n = rotate({ x: face.normal[0], y: face.normal[1] }, angle);
    const facing = n.x * LIGHT_3[0] + n.y * LIGHT_3[1] + face.normal[2] * LIGHT_3[2];
    const tone = ramp(TONES, Math.pow(clamp01(facing * 0.5 + 0.5), 2.3) * 1.3 - 0.08);
    const c = { x: (face.points[0].x + face.points[1].x + face.points[2].x) / 3, y: (face.points[0].y + face.points[1].y + face.points[2].y) / 3 };
    // 면을 가운데에서 조금 키워 이웃 면과 겹치게 한다(틈에 가는 선이 생기지 않는다)
    paints.push({ kind: 'poly', points: face.points.map((p) => world({ x: c.x + (p.x - c.x) * 1.04, y: c.y + (p.y - c.y) * 1.04 })), fill: tone });
  }
  for (const crack of mesh.cracks) paints.push({ kind: 'line', points: crack.map((p) => world(p)), width: 0.022 * Math.max(0.6, radius / 0.6), color: INK.black, alpha: 0.85 });
  // 빛을 보는 바깥 모서리에 가는 빛을 얹는다
  const count = mesh.outer.length;
  for (let i = 0; i < count; i += 1) {
    const [a, b] = [world(mesh.outer[i]), world(mesh.outer[(i + 1) % count])];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const length = Math.hypot(dx, dy) || 1;
    // 바깥을 보는 법선(가운데에서 멀어지는 쪽)
    let [nx, ny] = [dy / length, -dx / length];
    if (nx * ((a.x + b.x) / 2 - x) + ny * ((a.y + b.y) / 2 - y) < 0) [nx, ny] = [-nx, -ny];
    const facing = nx * LIGHT.x + ny * LIGHT.y;
    if (facing < 0.25) continue;
    const inset = 0.008;
    paints.push({
      kind: 'line',
      points: [
        { x: a.x - nx * inset, y: a.y - ny * inset },
        { x: b.x - nx * inset, y: b.y - ny * inset },
      ],
      width: 0.016,
      color: mix(INK.fog, INK.haze, 0.75),
      alpha: clamp01((facing - 0.25) * 1.6),
    });
  }
  return paints;
}

/**
 * 바위가 땅을 긁으며 일으키는 먼지. (x, groundY)는 먼지가 이는 자리(바위가 땅에 닿은 곳의 뒤쪽)이고, amount는 0~1, phase는 흘러간 시간이다.
 * 배경의 밝은 안개 색이라 검은 땅 위에서 보인다.
 */
export function dustPaints(x: number, groundY: number, radius: number, amount: number, phase: number, back: 1 | -1 = 1): Paint[] {
  if (amount <= 0.01) return [];
  const paints: Paint[] = [];
  const puffs = 9;
  for (let k = 0; k < puffs; k += 1) {
    const age = (phase * 1.3 + k / puffs + 0.37 * hash(k * 5 + 2)) % 1;
    const drift = hash(k * 7 + 3) - 0.5;
    const size = radius * (0.22 + 0.62 * age);
    const fade = amount * Math.pow(1 - age, 1.4);
    paints.push({
      kind: 'ellipse',
      x: x + back * age * radius * (1.3 + 0.9 * drift),
      y: groundY - size * 0.5 - age * radius * (0.3 + 0.45 * hash(k * 11 + 5)),
      rx: size,
      ry: size * 0.74,
      fill: [
        [0, INK.haze, 0.5 * fade],
        [0.55, INK.fog, 0.32 * fade],
        [1, INK.fog, 0],
      ],
    });
  }
  // 튀는 돌 조각. 모난 조각이 포물선으로 튄다.
  for (let k = 0; k < 6; k += 1) {
    const age = (phase * 1.7 + k / 6 + 0.5 * hash(k * 3 + 8)) % 1;
    const reach = radius * (0.6 + 1.3 * hash(k * 13 + 1));
    const size = radius * (0.035 + 0.05 * hash(k * 19));
    const cx = x + back * age * reach;
    const cy = groundY - 0.03 - Math.sin(Math.PI * age) * radius * (0.3 + 0.6 * hash(k * 17 + 2));
    const spin = age * 9 + k;
    paints.push({
      kind: 'poly',
      points: [0, 2.2, 4.1].map((a) => ({ x: cx + Math.cos(a + spin) * size, y: cy + Math.sin(a + spin) * size })),
      fill: INK.black,
      alpha: amount * (1 - age * 0.4),
    });
  }
  return paints;
}
