import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT, PPM, VIEW_FIT, VIEW_HEIGHT, VIEW_WIDTH } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import { standDistance, surfacesAt } from '../src/rooms/mapSheet';
import { confineView, viewAreas } from '../src/rooms/viewAreas';
import type { GameState } from '../src/state/gameState';
import { cameraGoalX, duelHold, FollowCamera, viewOffsetY } from '../src/view/camera';
import { Duelist } from './duelist';

beforeAll(() => initPhysics());

// 카메라가 화면 가운데를 둘 x(2026-12-04 사용자 지시). 평상시 토리는 화면 왼쪽에 서고, 결투 중에는 화면이 결투장에 머문다.
const HALF = VIEW_WIDTH / PPM / 2;
const { anchorX } = DEFAULTS.camera;
/** #8 받침대의 윗면(m). 받침대의 왼쪽 끝은 싸움의 시작 자리와 같은 x다(rooms/giSection.ts의 FAR_WEST_DECK). */
const DECK_TOP = -3160 / 150;
/** #8에 온 상태. tests/firstFight.test.ts와 같다. */
const ARRIVED: Partial<GameState> = { checkpoints: [2, 7], talkedTo: ['scene-4-boss'], rewinds: 1, lights: DEFAULTS.tail.sections - 1 };
/** 대시가 열리고 #9까지 온 상태 */
const AT_9: Partial<GameState> = { checkpoints: [2, 7, 9], rewinds: 1, lights: DEFAULTS.tail.sections - 1 };
const HALF_H = VIEW_HEIGHT / PPM / 2;

/** 점프 하나를 찍은 결과(m). 바닥 선은 화면 아래 끝에서 잰 바닥의 높이다 */
interface FilmedJump {
  /** 몸통이 뛴 자리에서 가장 높이 솟은 거리 */
  rise: number;
  /** 뛴 자리의 바닥 높이와 내려선 자리의 바닥 높이 */
  takeoffFloor: number;
  landedFloor: number;
  /** 공중에 있는 동안 뛴 자리의 바닥 선이 가장 낮았을 때 */
  lowestFloorLine: number;
  /** 공중에 있는 동안 화면 위 끝이 가장 높았을 때의 높이 */
  highestTop: number;
  /** 공중에 있는 동안 몸통과 화면 아래 끝, 화면 위 끝 사이가 가장 좁았을 때 */
  minAboveBottom: number;
  minBelowTop: number;
  /** 내려서고 settle초 뒤에 내려선 자리의 바닥 선 */
  landedFloorLine: number;
}

/**
 * 기 구간의 x(m)에서 nearY(m)에 가장 가까운 바닥에 토리를 세우고, RoomScene과 같은 순서로 카메라를 돌리며 뛰게 한다.
 * dash면 오른쪽으로 대시하고 0.07초 뒤에 뛰고, 아니면 그 자리에서 뛴다. 덩굴은 날아오지 않게 해서 맞아 밀려나지 않게 한다.
 */
function filmJump(x: number, nearY: number, dash: boolean, settle: number): FilmedJump {
  // 카메라만 보므로 덫과 바위는 뺀다. #2의 비탈에서는 눕은 덩굴에 묶이거나 굴러온 바위에 밀린다
  const floorAt = (at: number, near: number): number => [...surfacesAt(GI_SECTION.terrain, at)].sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0];
  const run = new Duelist('B', { ...GI_SECTION, traps: [], boulders: [], spawn: { x, y: floorAt(x, nearY) - 0.6 } }, { 'launcher.intervalSeconds': 999 }, AT_9);
  const { tori } = run.sim;
  // 덩굴의 간격만 바꿨으므로 카메라와 몸의 값은 기본값 그대로다
  const config = DEFAULTS;
  const view = { centerY: 0 };
  const camera = { width: VIEW_WIDTH, height: VIEW_HEIGHT, zoom: 1, setBounds: () => {}, centerOn: (_x: number, y: number) => (view.centerY = y / PPM) };
  const follow = new FollowCamera(camera as never);
  const areas = viewAreas(GI_SECTION);
  let standY = run.sim.toriLook().torso.y;
  const tick = (): void => {
    run.seconds(FIXED_DT);
    const { torso } = run.sim.toriLook();
    if (tori.grounded) standY = torso.y;
    const anchor = { x: torso.x, y: standY };
    follow.update(FIXED_DT, torso, tori.facing, config, {
      grounded: tori.grounded,
      confine: (goal, half) => (config.camera.confine ? confineView(areas, anchor, goal, half, config.camera.confineMinWidth) : goal),
    });
  };
  // 몸통 아래의 바닥(m). 내려서거나 뛸 때 몸통이 눌리고 펴져도 바닥 선은 그림의 땅에서 잰다
  const floorUnder = (): number => floorAt(run.sim.toriLook().torso.x, standY + standDistance(config.torso));
  for (let i = 0; i < Math.round(1.5 / FIXED_DT); i += 1) tick();
  if (dash) {
    run.input.moveX = 1;
    run.input.pressed.dash = true;
    run.input.held.dash = true;
    tick();
    run.input.held.dash = false;
    for (let i = 0; i < 4; i += 1) tick();
  }
  run.input.pressed.jump = true;
  run.input.held.jump = true;
  const film: FilmedJump = {
    rise: 0, takeoffFloor: NaN, landedFloor: NaN, lowestFloorLine: Infinity, highestTop: Infinity,
    minAboveBottom: Infinity, minBelowTop: Infinity, landedFloorLine: NaN,
  };
  for (let i = 0; i < Math.round(3 / FIXED_DT) && Number.isNaN(film.landedFloor); i += 1) {
    tick();
    if (tori.grounded) {
      if (!Number.isNaN(film.takeoffFloor)) film.landedFloor = floorUnder();
      continue;
    }
    if (Number.isNaN(film.takeoffFloor)) film.takeoffFloor = floorUnder();
    const { torso } = run.sim.toriLook();
    const [top, bottom] = [view.centerY - HALF_H, view.centerY + HALF_H];
    film.rise = Math.max(film.rise, standY - torso.y);
    film.lowestFloorLine = Math.min(film.lowestFloorLine, bottom - film.takeoffFloor);
    film.highestTop = Math.min(film.highestTop, top);
    film.minAboveBottom = Math.min(film.minAboveBottom, bottom - torso.y);
    film.minBelowTop = Math.min(film.minBelowTop, torso.y - top);
  }
  run.input.moveX = 0;
  run.input.held.jump = false;
  for (let i = 0; i < Math.round(settle / FIXED_DT); i += 1) tick();
  film.landedFloorLine = view.centerY + HALF_H - floorUnder();
  return film;
}

describe('카메라', () => {
  it('토리가 서 있으면 바닥 선이 화면 아래 끝에서 1.0m(디자인 담당 지정 150px) 위에 온다', () => {
    // 카메라는 몸통 가운데에서 offsetY만큼 위를 화면 가운데에 둔다(view/camera.ts). 바닥은 몸통 가운데에서 standDistance만큼 아래다.
    // 화면 높이나 몸의 치수를 바꾸면 offsetY도 다시 셈해야 한다. 2026-12-05까지 1.15m였다(known-issues 69번).
    const floorAboveBottom = VIEW_HEIGHT / PPM / 2 - DEFAULTS.camera.offsetY - standDistance(DEFAULTS.torso);
    expect(floorAboveBottom).toBeCloseTo(1.0, 2);
  });

  it('세로가 긴 창에서 화면이 높아져도 바닥 선은 화면 아래 끝에서 1.0m 위에 있다(2026-12-15)', () => {
    const half = VIEW_FIT.maxHeight / PPM / 2;
    expect(half - viewOffsetY(DEFAULTS.camera.offsetY, half) - standDistance(DEFAULTS.torso)).toBeCloseTo(1.0, 2);
    expect(viewOffsetY(DEFAULTS.camera.offsetY, HALF_H)).toBeCloseTo(DEFAULTS.camera.offsetY, 9);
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
    // 받침대 왼쪽 끝에 붙은 리프트(10절 6단계)를 빼고 떨어진다. 리프트가 있어도 받침대에서 왼쪽으로 뛰어 리프트를 건너뛰면 이렇게 떨어진다.
    // 싸움 전 대사(2026-12-15)를 빼서, 떨어지는 도중에 싸움이 시작되는 때의 화면을 잰다. 대사가 있으면 닫을 때쯤 이미 내려서 있다
    const duels = GI_SECTION.duels.map((each) => ({ ...each, intro: undefined }));
    const run = new Duelist('B', { ...GI_SECTION, lifts: [], duels, spawn: { x: duel.startX + 1, y: DECK_TOP - 0.5 } }, {}, ARRIVED);
    const camera = { width: VIEW_WIDTH, height: VIEW_HEIGHT, zoom: 1, centerY: 0, setBounds: () => {} };
    const follow = new FollowCamera({ ...camera, centerOn: (_x: number, y: number) => (camera.centerY = y) } as never);
    const { tori } = run.sim;
    const play = (seconds: number, done: () => boolean = () => false): void => {
      for (let i = 0; i < Math.round(seconds / FIXED_DT) && !done(); i += 1) {
        run.seconds(FIXED_DT);
        const hold = duelHold(run.sim.duel?.active ? run.sim.duel.data : null, DEFAULTS.torso);
        const { torso } = run.sim.toriLook();
        follow.update(FIXED_DT, torso, tori.facing, DEFAULTS, { grounded: tori.grounded, hold });
        // 떨어지고 내려서는 동안에도 몸통이 화면 아래 끝에서 airBottomMargin 위에 머문다(view/camera.ts)
        lowestTorso = Math.min(lowestTorso, camera.centerY / PPM + VIEW_HEIGHT / PPM / 2 - torso.y);
      }
    };
    let lowestTorso = Infinity;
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
    expect(lowestTorso).toBeGreaterThanOrEqual(DEFAULTS.camera.airBottomMargin - 1e-6);
  });

  it('#9 복도에서 뛰어도 화면이 따라 올라가지 않아, 바닥을 구르는 바위와 날아오는 덩굴이 화면 안에 남는다', () => {
    // 2026-12-12 사용자 지적(known-issues 110번). 공중에서도 몸통을 따라 올라갔더니 대시 점프 때 화면이 1.93m 올라가
    // 바닥 선이 화면 아래 끝보다 0.93m 밑으로 내려갔고, 바닥에서 0.4m 위로 날아오는 덩굴이 화면 밖으로 나갔다.
    const { bossVine, camera } = DEFAULTS;
    const boulder = Math.max(...(GI_SECTION.boulders ?? []).filter((b) => b.id.startsWith('scene-9')).map((b) => b.diameter));
    for (const dash of [false, true]) {
      const jump = filmJump(8500 / 150, -1889 / 150, dash, 0.5);
      // 대시 점프의 높이는 설정에서 읽는다(2026-12-15에 2.4m에서 보통 점프 가까이 낮췄다, 10절 8단계)
      expect(jump.rise).toBeGreaterThan(dash ? DEFAULTS.dash.jumpHeight * 0.9 : 1.2);
      // 화면이 뛴 높이에 머물러 바닥 선이 1.0m 아래로 내려가지 않는다
      expect(jump.lowestFloorLine).toBeGreaterThanOrEqual(1.0 - 1e-6);
      // 덩굴의 아래 끝과 바위의 윗면이 화면 안에 있다
      expect(jump.lowestFloorLine + bossVine.height - bossVine.thickness / 2).toBeGreaterThan(0);
      expect(jump.takeoffFloor - boulder).toBeGreaterThan(jump.highestTop);
      // 토리도 화면 위 끝의 여유 띠에 들어가지 않는다
      expect(jump.minBelowTop).toBeGreaterThan(camera.airTopMargin);
      expect(jump.minAboveBottom).toBeGreaterThanOrEqual(camera.airBottomMargin - 1e-6);
    }
  });

  it('#2 오르막에서 대시 점프를 해도 공중에서는 화면이 뛴 높이에 머물고, 내려선 뒤에 그 높이로 옮겨 간다', () => {
    const jump = filmJump(-4300 / 150, 1500 / 150, true, 2);
    expect(jump.rise).toBeGreaterThan(DEFAULTS.dash.jumpHeight * 0.9);
    expect(jump.lowestFloorLine).toBeGreaterThanOrEqual(1.0 - 1e-6);
    expect(jump.minAboveBottom).toBeGreaterThanOrEqual(DEFAULTS.camera.airBottomMargin - 1e-6);
    expect(jump.landedFloorLine).toBeCloseTo(1.0, 1);
  });
});
