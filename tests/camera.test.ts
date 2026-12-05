import { describe, expect, it } from 'vitest';
import { DEFAULTS, PPM, VIEW_HEIGHT, VIEW_WIDTH } from '../src/config/defaults';
import { GI_SECTION } from '../src/rooms/giSection';
import { standDistance } from '../src/rooms/mapSheet';
import { cameraGoalX } from '../src/view/camera';

// 카메라가 화면 가운데를 둘 x(2026-12-04 사용자 지시). 평상시 토리는 화면 왼쪽에 서고, 결투 중에는 화면이 결투장에 머문다.
const HALF = VIEW_WIDTH / PPM / 2;
const { anchorX } = DEFAULTS.camera;

describe('카메라', () => {
  it('토리가 서 있으면 바닥 선이 화면 아래 끝에서 1.0m(디자인 담당 지정 150px) 위에 온다', () => {
    // 카메라는 몸통 가운데에서 offsetY만큼 위를 화면 가운데에 둔다(view/camera.ts). 바닥은 몸통 가운데에서 standDistance만큼 아래다.
    // 화면 높이나 몸의 치수를 바꾸면 offsetY도 다시 셈해야 한다. 2026-12-05까지 1.15m였다(known-issues 69번).
    const floorAboveBottom = VIEW_HEIGHT / PPM / 2 - DEFAULTS.camera.offsetY - standDistance(DEFAULTS.torso);
    expect(floorAboveBottom).toBeCloseTo(1.0, 2);
  });


  it('평상시에는 토리가 화면 왼쪽 끝에서 화면 폭의 anchorX 자리에 선다', () => {
    expect(anchorX).toBeLessThan(0.5);
    for (const toriX of [-40, 0, 12.5]) {
      const center = cameraGoalX(toriX, 0, HALF, anchorX, null);
      expect((toriX - (center - HALF)) / (2 * HALF)).toBeCloseTo(anchorX, 9);
    }
    // anchorX가 0.5면 예전처럼 가운데다
    expect(cameraGoalX(3, 0, HALF, 0.5, null)).toBe(3);
  });

  it('결투 중에는 토리가 어디에 있든 화면이 결투장 밖으로 나가지 않는다', () => {
    const [duel] = GI_SECTION.duels;
    const hold = { left: duel.left, right: duel.right };
    const wide = duel.right - duel.left > 2 * HALF;
    for (let toriX = duel.left; toriX <= duel.right; toriX += 0.25) {
      for (const look of [-0.8, 0.8]) {
        const center = cameraGoalX(toriX, look, HALF, anchorX, hold);
        if (wide) {
          expect(center - HALF).toBeGreaterThanOrEqual(duel.left - 1e-9);
          expect(center + HALF).toBeLessThanOrEqual(duel.right + 1e-9);
        } else {
          expect(center).toBeCloseTo((duel.left + duel.right) / 2, 9);
        }
      }
    }
  });

  it('결투장이 화면보다 좁으면 화면이 결투장 가운데에 멈춘다', () => {
    const hold = { left: 0, right: 10 };
    expect(cameraGoalX(1, 0.8, HALF, anchorX, hold)).toBe(5);
    expect(cameraGoalX(9, -0.8, HALF, anchorX, hold)).toBe(5);
  });
});
