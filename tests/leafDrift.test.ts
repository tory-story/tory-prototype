import { describe, expect, it } from 'vitest';
import { leafLook } from '../src/art/leafDrift';
import type { LeafLayer } from '../src/art/leafDrift';

const view = { width: 1280, height: 720 };
const LAYERS: LeafLayer[] = ['back', 'middle', 'front'];
const LIFE = 2.4;

describe('마을의 나뭇잎', () => {
  // 걷는 카메라(3.6m/s)와 바람(2.2m/s)으로 2분 동안 이어 잰다. 자리를 새로 고르는 때에는 투명해야 한다
  it('보이는 잎은 한 프레임에 튀지 않고 갑자기 나타나거나 사라지지 않는다', () => {
    for (const layer of LAYERS) {
      for (let slot = 0; slot < 4; slot += 1) {
        let before = leafLook(layer, slot, 4, LIFE, 0, 0, { x: 0, y: 0 }, view);
        for (let i = 1; i < 7200; i += 1) {
          const t = i / 60;
          const now = leafLook(layer, slot, 4, LIFE, 220 * t, t, { x: 360 * t, y: 120 * Math.sin(t) }, view);
          const inside = (look: typeof now): boolean => look.x > 0 && look.x < view.width && look.y > 0;
          if (inside(now) && inside(before)) {
            expect(Math.abs(now.alpha - before.alpha), `${layer} ${slot} ${i}`).toBeLessThan(0.12);
            if (now.alpha > 0.03 && before.alpha > 0.03) expect(Math.hypot(now.x - before.x, now.y - before.y), `${layer} ${slot} ${i}`).toBeLessThan(12);
          }
          before = now;
        }
      }
    }
  });

  it('서 있는 동안 잎은 화면을 다 건너기 전에 사라진다', () => {
    for (const layer of LAYERS) {
      let flown = 0;
      let longest = 0;
      let before = leafLook(layer, 0, 4, LIFE, 0, 0, { x: 0, y: 0 }, view);
      for (let i = 1; i < 7200; i += 1) {
        const t = i / 60;
        const now = leafLook(layer, 0, 4, LIFE, 220 * t, t, { x: 0, y: 0 }, view);
        flown = now.alpha > 0.02 && now.x > before.x ? flown + now.x - before.x : 0;
        longest = Math.max(longest, flown);
        before = now;
      }
      expect(longest, layer).toBeGreaterThan(view.width * 0.15);
      expect(longest, layer).toBeLessThan(view.width * 0.75);
    }
  });

  it('화면 아래쪽 4분의 1에는 잎이 보이지 않는다', () => {
    for (let t = 0; t < 600; t += 0.5) {
      const look = leafLook('middle', 1, 4, LIFE, 220 * t, t, { x: 0, y: 0 }, view);
      if (look.y > view.height * 0.765) expect(look.alpha).toBeLessThan(0.15);
    }
  });
});
