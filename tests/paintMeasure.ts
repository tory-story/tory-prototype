import type { Point } from '../src/rooms/rooms';
import type { Paint } from '../src/tori/paint';

/** 코드로 그린 그림(도형 목록)을 숫자로 재는 도구. tests/guardArt.test.ts와 tests/critterArt.test.ts가 쓴다. */

interface Shape {
  kind: Paint['kind'];
  /** 목도리의 빛처럼 가장자리로 갈수록 사라지는 둥근 빛인지 */
  glow: boolean;
  /** 모양을 정하는 점. 타원은 가운데와, 가운데에서 두 반지름만큼 옮긴 점이다. */
  points: readonly Point[];
  /** 점에서 바깥으로 더 칠하는 거리(선의 굵기 절반, 타원의 반지름) */
  spread: number;
}

/** 도형 목록을 납작하게 편다. 오려 낸 안쪽(clip)의 도형은 오리는 틀 밖으로 나가지 못하므로 틀과 안쪽을 모두 넣되 안쪽에는 표시를 한다. */
export function shapes(paints: readonly Paint[], clipped = false, out: (Shape & { clipped: boolean })[] = []): (Shape & { clipped: boolean })[] {
  for (const paint of paints) {
    if (paint.kind === 'clip') {
      out.push({ kind: 'clip', glow: false, points: paint.points, spread: 0, clipped });
      shapes(paint.paints, true, out);
    } else if (paint.kind === 'ellipse') {
      const points = [{ x: paint.x, y: paint.y }, { x: paint.x + paint.rx, y: paint.y + paint.ry }];
      out.push({ kind: 'ellipse', glow: typeof paint.fill !== 'number', points: points.slice(0, 1), spread: Math.max(paint.rx, paint.ry), clipped });
      // 반지름이 튀는 것도 잡도록 둘째 점을 따로 넣는다
      out.push({ kind: 'ellipse', glow: true, points: points.slice(1), spread: 0, clipped: true });
    } else if (paint.kind === 'line') out.push({ kind: 'line', glow: false, points: paint.points, spread: paint.width / 2, clipped });
    else out.push({ kind: 'poly', glow: false, points: paint.points, spread: 0, clipped });
  }
  return out;
}

/** 칠해지는 범위. 오려 낸 안쪽의 도형은 틀이 대신한다. */
export function bounds(paints: readonly Paint[], solidOnly = false): { left: number; right: number; top: number; bottom: number } {
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const shape of shapes(paints)) {
    if (shape.clipped || (solidOnly && shape.glow)) continue;
    for (const { x, y } of shape.points) {
      box.left = Math.min(box.left, x - shape.spread);
      box.right = Math.max(box.right, x + shape.spread);
      box.top = Math.min(box.top, y - shape.spread);
      box.bottom = Math.max(box.bottom, y + shape.spread);
    }
  }
  return box;
}

/** 두 그림에서 같은 도형의 같은 점이 가장 멀리 떨어진 거리(m). 도형의 수나 점의 수가 다르면 null이다. */
export function gap(a: readonly Paint[], b: readonly Paint[]): number | null {
  const [sa, sb] = [shapes(a), shapes(b)];
  if (sa.length !== sb.length) return null;
  let worst = 0;
  for (let i = 0; i < sa.length; i++) {
    if (sa[i].kind !== sb[i].kind || sa[i].points.length !== sb[i].points.length) return null;
    for (let k = 0; k < sa[i].points.length; k++) worst = Math.max(worst, Math.hypot(sa[i].points[k].x - sb[i].points[k].x, sa[i].points[k].y - sb[i].points[k].y));
  }
  return worst;
}
