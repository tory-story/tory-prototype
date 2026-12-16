import { describe, expect, it } from 'vitest';
import { leafLook } from '../src/art/leafDrift';
import type { LeafLayer } from '../src/art/leafDrift';

const view = { width: 1920, height: 1080 };
const LAYERS: LeafLayer[] = ['back', 'middle', 'front'];

describe('마을의 나뭇잎', () => {
  // 걷는 카메라(3.6m/s)와 보통 바람(1.1m/s)으로 2분 동안 이어 잰다
  it('화면에 보이는 잎은 한 프레임에 튀지 않는다', () => {
    for (const layer of LAYERS) {
      let before = leafLook(layer, 0, 5, layer === 'front' ? 3 : 1, 0, 0, { x: 0, y: 0 }, view);
      for (let i = 1; i < 7200; i += 1) {
        const t = i / 60;
        const scroll = { x: 360 * t, y: 120 * Math.sin(t) };
        const now = leafLook(layer, 0, 5, layer === 'front' ? 3 : 1, 110 * t, t, scroll, view);
        const onScreen = (look: typeof now): boolean => look.alpha > 0.02 && look.x > -100 && look.x < view.width + 100 && look.y > -60;
        if (onScreen(now) && onScreen(before)) {
          expect(Math.abs(now.x - before.x), `${layer} ${i}`).toBeLessThan(12);
          expect(Math.abs(now.y - before.y), `${layer} ${i}`).toBeLessThan(8);
        }
        before = now;
      }
    }
  });

  it('카메라가 어디로 옮겨 가도 토리 뒤의 잎은 화면 폭에 고루 흩어진다', () => {
    for (const x of [-60000, 0, 12345, 80000]) {
      const xs = Array.from({ length: 5 }, (_, slot) => leafLook('middle', slot, 5, 1, 500, 10, { x, y: 0 }, view).x).sort((a, b) => a - b);
      xs.slice(1).forEach((value, i) => expect(value - xs[i]).toBeLessThan(view.width * 0.6));
    }
  });

  it('화면 아래쪽 4분의 1에는 잎이 보이지 않는다', () => {
    for (let t = 0; t < 600; t += 0.5) {
      const look = leafLook('middle', 1, 5, 1, 110 * t, t, { x: 0, y: 0 }, view);
      if (look.y > view.height * 0.765) expect(look.alpha).toBeLessThan(0.15);
    }
  });
});
