import type { Point } from '../rooms/rooms';

/**
 * 칠할 도형의 목록. 토리의 그림(src/tori/drawing.ts)이 이 목록을 만들고, 그리는 쪽(src/view/paintSurface.ts)이 캔버스에 순서대로 칠한다.
 * Phaser를 쓰지 않는다. 길이는 m, 각도는 라디안, 색은 0xRRGGBB다.
 */

/** 그라데이션의 한 점. [자리(0~1), 색, 불투명도(없으면 1)] */
export type Stop = readonly [number, number, number?];

/** from에서 to로 가는 직선 그라데이션 */
export interface LinearFill {
  from: Point;
  to: Point;
  stops: readonly Stop[];
}

export type Paint =
  /** 다각형. 단색이나 직선 그라데이션으로 채운다. */
  | { kind: 'poly'; points: readonly Point[]; fill: number | LinearFill; alpha?: number }
  /** 타원. 단색이나, 가운데(0)에서 가장자리(1)로 가는 방사 그라데이션으로 채운다. */
  | { kind: 'ellipse'; x: number; y: number; rx: number; ry: number; angle?: number; fill: number | readonly Stop[]; alpha?: number }
  /** 이음과 끝이 둥근 선. closed면 끝점을 처음과 잇는다. */
  | { kind: 'line'; points: readonly Point[]; width: number; color: number; alpha?: number; closed?: boolean }
  /** points 다각형 안쪽에만 paints를 칠한다. */
  | { kind: 'clip'; points: readonly Point[]; paints: readonly Paint[] };

export function mix(a: number, b: number, t: number): number {
  const channel = (shift: number): number => {
    const [ca, cb] = [(a >> shift) & 255, (b >> shift) & 255];
    return Math.max(0, Math.min(255, Math.round(ca + (cb - ca) * t)));
  };
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

/** 색을 k배로 어둡게(k < 1) */
export const darken = (color: number, k: number): number => mix(0x000000, color, k);
