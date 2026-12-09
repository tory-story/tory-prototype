import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT, PPM, VIEW_HEIGHT, VIEW_WIDTH } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import { standDistance } from '../src/rooms/mapSheet';
import type { GameState } from '../src/state/gameState';
import { cameraGoalX, duelHold, FollowCamera } from '../src/view/camera';
import { Duelist } from './duelist';

beforeAll(() => initPhysics());

// 카메라가 화면 가운데를 둘 x(2026-12-04 사용자 지시). 평상시 토리는 화면 왼쪽에 서고, 결투 중에는 화면이 결투장에 머문다.
const HALF = VIEW_WIDTH / PPM / 2;
const { anchorX } = DEFAULTS.camera;
/** #8 받침대의 윗면(m). 받침대의 왼쪽 끝은 싸움의 시작 자리와 같은 x다(rooms/giSection.ts의 FAR_WEST_DECK). */
const DECK_TOP = -3160 / 150;
/** #8에 온 상태. tests/firstFight.test.ts와 같다. */
const ARRIVED: Partial<GameState> = { checkpoints: [2, 7], talkedTo: ['scene-4-boss'], rewinds: 1, sectionsLeft: DEFAULTS.tail.sections - 1 };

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

  it('#8의 받침대에서 발판을 거치지 않고 바닥으로 떨어져도, 내려선 뒤 바닥 선이 화면 아래 끝에서 1.0m 위에 온다', () => {
    // 2026-12-09 사용자 지적(known-issues 97번). 받침대 왼쪽 끝에서 떨어지며 오른쪽으로 틀면, 토리가 바닥에서 2m 안의 공중에 있을 때
    // 싸움이 시작된다. 그때의 몸통 높이로 화면을 붙잡았더니 화면이 1.4~1.7m 위에 멈춰 바닥 선이 화면 아래 끝보다 0.7m 밑에 있었다.
    const [duel] = GI_SECTION.duels;
    const run = new Duelist('B', { ...GI_SECTION, spawn: { x: duel.startX + 1, y: DECK_TOP - 0.5 } }, {}, ARRIVED);
    const camera = { width: VIEW_WIDTH, height: VIEW_HEIGHT, zoom: 1, centerY: 0, setBounds: () => {} };
    const follow = new FollowCamera({ ...camera, centerOn: (_x: number, y: number) => (camera.centerY = y) } as never);
    const { tori } = run.sim;
    const play = (seconds: number, done: () => boolean = () => false): void => {
      for (let i = 0; i < Math.round(seconds / FIXED_DT) && !done(); i += 1) {
        run.seconds(FIXED_DT);
        const hold = duelHold(run.sim.duel?.active ? run.sim.duel.data : null, DEFAULTS.torso);
        follow.update(FIXED_DT, run.sim.toriLook().torso, tori.facing, DEFAULTS, undefined, hold);
      }
    };
    play(0.5);
    // 받침대 왼쪽 끝(시작 자리와 같은 x)에서 걸어 내려가 0.2초 더 왼쪽으로 가다가 오른쪽으로 튼다
    run.input.moveX = -1;
    play(3, () => !tori.grounded && run.center.x < duel.startX);
    play(0.2);
    run.input.moveX = 1;
    play(2, () => run.sim.duel?.active === true);
    expect(run.sim.duel?.active).toBe(true);
    expect(tori.grounded).toBe(false);
    run.input.moveX = 0;
    play(2, () => tori.grounded);
    expect(tori.grounded).toBe(true);
    play(2);
    const floorAboveBottom = camera.centerY / PPM + VIEW_HEIGHT / PPM / 2 - duel.floorY;
    expect(floorAboveBottom).toBeCloseTo(1.0, 1);
  });
});
