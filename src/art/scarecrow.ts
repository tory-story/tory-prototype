import type { Point } from '../rooms/rooms';
import type { Paint } from '../tori/paint';
import { mix } from '../tori/paint';
import { WOOD } from './crate';
import { gradient, place } from './ink';

/**
 * #1의 허수아비 그림(2026-12-15). 같은 날 오후부터 개발 담당이 나노바나나3로 만든 그림으로 그리고(art/propPictures.ts),
 * 이 도형은 그 그림을 불러오지 못했을 때만 쓴다.
 * 땅에 박은 기둥에 가로대를 대고, 자루 천을 덮은 머리와 누더기 옷을 걸쳤다. 소매 끝과 옷자락에 지푸라기가 삐져나온다.
 * 기둥과 가로대는 나무상자와 같은 나무 색(WOOD)이고, 천은 그보다 조금 밝은 바랜 자루 색이라 어두운 배경 앞에서 떠 보이지 않는다
 * (known-issues 91번). 빛은 왼쪽 위에서 온다. 기둥 밑을 축으로 angle만큼 기울여 그린다(sim/scarecrow.ts).
 */

/** 자루 천과 지푸라기의 색. 배경의 녹슨 면(#8d4931)보다 어둡다. */
export const SACK = { dark: 0x241c12, body: 0x4d3f29, light: 0x77643f, straw: 0x8c7a47, rope: 0x1a130b, stitch: 0x0d0906 } as const;

export interface ScarecrowPose {
  /** 기둥이 박힌 땅(m) */
  x: number;
  y: number;
  /** 땅에서 머리 위 끝까지(m) */
  height: number;
  /** 기운 각(라디안, 시계 방향이 +) */
  angle: number;
  /** 맞은 동안 밝아지는 정도(0~1) */
  flash: number;
}

/** 키 1을 기준으로 한 치수. 머리 위 끝이 -1이다. */
const SHAPE = {
  pole: 0.07,
  poleTop: -0.86,
  armY: -0.66,
  armHalf: 0.34,
  arm: 0.055,
  head: { y: -0.88, rx: 0.12, ry: 0.12 },
  shirt: { top: -0.78, bottom: -0.36, half: 0.17, flare: 0.22 },
} as const;

export function scarecrowPaints(pose: ScarecrowPose): Paint[] {
  const k = pose.height;
  const lit = (color: number): number => mix(color, 0xffffff, Math.min(1, Math.max(0, pose.flash)) * 0.45);
  const paints: Paint[] = [];
  const rect = (left: number, top: number, right: number, bottom: number): Point[] => [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
  const s = SHAPE;
  // 땅에 박힌 자리의 흙무더기(기울어도 따라 돌지 않게 따로 놓는다)
  const mound: Paint[] = [{ kind: 'ellipse', x: 0, y: 0.005, rx: 0.16, ry: 0.035, fill: [[0, WOOD.dark], [1, WOOD.edge]], alpha: 0.9 }];

  // 기둥: 왼쪽이 밝은 나무
  paints.push({ kind: 'poly', points: rect(-s.pole / 2 - 0.012, s.poleTop - 0.01, s.pole / 2 + 0.012, 0), fill: WOOD.edge });
  paints.push({
    kind: 'poly',
    points: rect(-s.pole / 2, s.poleTop, s.pole / 2, 0),
    fill: gradient({ x: -s.pole / 2, y: 0 }, { x: s.pole / 2, y: 0 }, [0, lit(WOOD.light)], [0.45, lit(WOOD.body)], [1, lit(WOOD.dark)]),
  });
  // 가로대
  paints.push({ kind: 'poly', points: rect(-s.armHalf - 0.01, s.armY - s.arm / 2 - 0.01, s.armHalf + 0.01, s.armY + s.arm / 2 + 0.01), fill: WOOD.edge });
  paints.push({
    kind: 'poly',
    points: rect(-s.armHalf, s.armY - s.arm / 2, s.armHalf, s.armY + s.arm / 2),
    fill: gradient({ x: 0, y: s.armY - s.arm / 2 }, { x: 0, y: s.armY + s.arm / 2 }, [0, lit(WOOD.light)], [0.5, lit(WOOD.body)], [1, lit(WOOD.dark)]),
  });
  // 소매 끝의 지푸라기
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      const y = s.armY - 0.03 + i * 0.02;
      const x0 = side * (s.armHalf - 0.02);
      paints.push({ kind: 'line', points: [{ x: x0, y }, { x: x0 + side * (0.06 + 0.02 * (i % 2)), y: y + 0.015 * (i - 1.5) }], width: 0.012, color: lit(SACK.straw), alpha: 0.85 });
    }
  }
  // 누더기 옷: 어깨에서 아래로 넓어지고, 옷자락은 들쭉날쭉하다
  const { top, bottom, half, flare } = s.shirt;
  const hem: Point[] = [];
  const teeth = 6;
  for (let i = 0; i <= teeth; i += 1) {
    const x = flare - (2 * flare * i) / teeth;
    hem.push({ x, y: bottom + (i % 2 === 0 ? 0.03 : -0.01) });
  }
  const shirt: Point[] = [{ x: -half, y: top }, { x: half, y: top }, ...hem];
  paints.push({ kind: 'poly', points: shirt.map((p) => ({ x: p.x * 1.06, y: p.y + (p.y > -0.5 ? 0.008 : -0.008) })), fill: SACK.dark, alpha: 0.9 });
  paints.push({
    kind: 'poly',
    points: shirt,
    fill: gradient({ x: -flare, y: top }, { x: flare, y: bottom }, [0, lit(SACK.light)], [0.45, lit(SACK.body)], [1, lit(SACK.dark)]),
  });
  // 기운 자국 둘과 허리 끈
  paints.push({ kind: 'poly', points: rect(0.03, -0.62, 0.11, -0.54), fill: lit(mix(SACK.body, SACK.dark, 0.45)) });
  paints.push({ kind: 'line', points: [{ x: 0.03, y: -0.62 }, { x: 0.11, y: -0.62 }, { x: 0.11, y: -0.54 }, { x: 0.03, y: -0.54 }], width: 0.008, color: SACK.stitch, alpha: 0.7, closed: true });
  paints.push({ kind: 'line', points: [{ x: -half - 0.01, y: -0.47 }, { x: half + 0.02, y: -0.46 }], width: 0.022, color: SACK.rope });
  // 옷자락 밑의 지푸라기
  for (let i = 0; i < 5; i += 1) {
    const x = -flare * 0.7 + (flare * 1.4 * i) / 4;
    paints.push({ kind: 'line', points: [{ x, y: bottom }, { x: x + 0.015 * (i - 2), y: bottom + 0.05 + 0.015 * (i % 2) }], width: 0.01, color: lit(SACK.straw), alpha: 0.8 });
  }
  // 머리: 자루를 씌우고 목을 끈으로 묶었다. 눈은 꿰맨 X 둘
  const { y: hy, rx, ry } = s.head;
  paints.push({ kind: 'ellipse', x: 0, y: hy, rx: rx + 0.012, ry: ry + 0.012, fill: SACK.dark });
  paints.push({ kind: 'ellipse', x: 0, y: hy, rx, ry, fill: [[0, lit(SACK.light)], [0.7, lit(SACK.body)], [1, lit(SACK.dark)]] });
  paints.push({ kind: 'poly', points: [{ x: -0.05, y: hy + ry - 0.01 }, { x: 0.05, y: hy + ry - 0.01 }, { x: 0.07, y: hy + ry + 0.05 }, { x: -0.07, y: hy + ry + 0.05 }], fill: lit(SACK.body) });
  paints.push({ kind: 'line', points: [{ x: -0.055, y: hy + ry + 0.005 }, { x: 0.055, y: hy + ry + 0.005 }], width: 0.02, color: SACK.rope });
  for (const ex of [-0.045, 0.045]) {
    const e = 0.022;
    paints.push({ kind: 'line', points: [{ x: ex - e, y: hy - 0.02 - e }, { x: ex + e, y: hy - 0.02 + e }], width: 0.012, color: SACK.stitch });
    paints.push({ kind: 'line', points: [{ x: ex - e, y: hy - 0.02 + e }, { x: ex + e, y: hy - 0.02 - e }], width: 0.012, color: SACK.stitch });
  }
  paints.push({ kind: 'line', points: [{ x: -0.04, y: hy + 0.05 }, { x: 0, y: hy + 0.06 }, { x: 0.04, y: hy + 0.05 }], width: 0.009, color: SACK.stitch, alpha: 0.8 });

  const at = { x: pose.x, y: pose.y };
  return [...place(mound, at, 0, k), ...place(paints, at, pose.angle, k)];
}
