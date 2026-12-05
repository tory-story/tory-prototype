import { describe, expect, it } from 'vitest';
import { DEFAULTS, PPM, VIEW_HEIGHT, VIEW_WIDTH } from '../src/config/defaults';
import { GI_SECTION } from '../src/rooms/giSection';
import { bodyFits, standBody, standDistance, surfacesAt } from '../src/rooms/mapSheet';
import { MAP_VIEW } from '../src/config/mapView';
import type { AreaData, Point } from '../src/rooms/rooms';
import { clampViewX, sideOf } from '../src/rooms/sceneCuts';
import { confineView, spanThrough, viewAreas } from '../src/rooms/viewAreas';
import { WALL_WIDTH } from '../src/sim/duel';
import { cameraGoalX, FollowCamera } from '../src/view/camera';

// 카메라가 맵 그림이 끝나는 쪽을 따라가지 않는다(2026-12-05 사용자 지시, src/rooms/viewAreas.ts).
// 방 5의 숫자는 피그마 px이고 150px이 1m다(src/rooms/giSection.ts).
const px = (value: number): number => value / 150;
const HALF: Point = { x: VIEW_WIDTH / PPM / 2, y: VIEW_HEIGHT / PPM / 2 };
const AREAS = viewAreas(GI_SECTION);
const LIFT = standDistance(DEFAULTS.torso);
/** 점프 꼭대기에서 몸통이 오르는 높이(m). 디자인 담당 지정의 점프 200px이다 */
const JUMP = px(200);

/** 피그마 x에서 높이가 y에 가장 가까운 땅 위에 선 몸통 */
function standing(x: number, y: number): Point {
  const tops = surfacesAt(GI_SECTION.terrain, px(x));
  expect(tops.length, `x ${x}에 땅이 없다`).toBeGreaterThan(0);
  const top = tops.reduce((best, t) => (Math.abs(t - px(y)) < Math.abs(best - px(y)) ? t : best));
  return { x: px(x), y: top - LIFT };
}

/** 토리가 서 있고(lift만큼 뛰어오른) 카메라가 다 따라왔을 때의 화면 가운데. FollowCamera와 같은 순서로 계산한다 */
function restView(torso: Point, facing: 1 | -1, lift = 0): Point {
  const { camera } = DEFAULTS;
  const cuts = GI_SECTION.sceneCuts ?? [];
  const shown = cuts.map((cut) => sideOf(cut, torso.x));
  const x = clampViewX(cuts, shown, torso.y, cameraGoalX(torso.x, facing * camera.lookAhead, HALF.x, camera.anchorX, null), HALF.x);
  return confineView(AREAS, torso, { x, y: torso.y - lift - camera.offsetY }, HALF, camera.confineMinWidth);
}

const left = (view: Point): number => view.x - HALF.x;
const right = (view: Point): number => view.x + HALF.x;
const top = (view: Point): number => view.y - HALF.y;

describe('보여 줄 수 있는 곳의 구간', () => {
  const areas: AreaData[] = [
    { x: 0, y: 0, width: 10, height: 5 },
    { x: 10, y: 0, width: 5, height: 5 },
    { x: 20, y: 0, width: 5, height: 5 },
    { x: 0, y: -10, width: 3, height: 10.5 },
  ];

  it('맞닿은 네모는 잇고, 떨어진 네모는 따로 센다', () => {
    expect(spanThrough(areas, 'x', [2, 2], 1)).toEqual({ low: 0, high: 15 });
    expect(spanThrough(areas, 'x', [2, 2], 22)).toEqual({ low: 20, high: 25 });
    expect(spanThrough(areas, 'x', [2, 2], 17)).toBeNull();
    expect(spanThrough(areas, 'x', [7, 7], 1)).toBeNull();
  });

  it('띠와 겹치는 네모만 세고, minWidth보다 좁게 걸친 네모는 세지 않는다', () => {
    expect(spanThrough(areas, 'y', [0, 10], 1)).toEqual({ low: -10, high: 5 });
    expect(spanThrough(areas, 'y', [0, 10], 1, 4)).toEqual({ low: 0, high: 5 });
    expect(spanThrough(areas, 'y', [5, 10], 1)).toEqual({ low: 0, high: 5 });
  });
});

describe('카메라를 가두는 자리', () => {
  const hall: AreaData[] = [{ x: 0, y: 0, width: 30, height: 8 }];
  const shaft: AreaData[] = [{ x: 0, y: 0, width: 10, height: 20 }];

  it('막힌 끝에서는 화면 끝이 그림 끝에서 멈춘다', () => {
    expect(confineView(hall, { x: 29, y: 6 }, { x: 35, y: 3 }, HALF).x).toBeCloseTo(30 - HALF.x, 9);
    expect(confineView(hall, { x: 1, y: 6 }, { x: 2, y: 3 }, HALF).x).toBeCloseTo(HALF.x, 9);
    expect(confineView(hall, { x: 15, y: 6 }, { x: 16, y: 4 }, HALF)).toEqual({ x: 16, y: 4 });
  });

  it('화면보다 좁은 곳에서는 토리가 어디 있든 가운데에 둔다', () => {
    expect(confineView(shaft, { x: 2, y: 10 }, { x: 8, y: 6 }, HALF).x).toBe(5);
    expect(confineView(shaft, { x: 9, y: 10 }, { x: 1, y: 6 }, HALF).x).toBe(5);
  });

  it('위는 그림의 위 끝에서 멈추고, 아래는 가두지 않는다', () => {
    expect(confineView(hall, { x: 10, y: 6 }, { x: 12, y: 1 }, HALF).y).toBeCloseTo(HALF.y, 9);
    expect(confineView(hall, { x: 10, y: 6 }, { x: 12, y: 6 }, HALF).y).toBe(6);
  });

  it('토리가 그림 밖에 있거나 그림이 없는 방이면 가두지 않는다', () => {
    expect(confineView(hall, { x: 40, y: 20 }, { x: 45, y: 1 }, HALF)).toEqual({ x: 45, y: 1 });
    expect(confineView([], { x: 1, y: 1 }, { x: 45, y: -9 }, HALF)).toEqual({ x: 45, y: -9 });
  });
});

describe('방 5에서 카메라가 갈 데 없는 쪽을 따라가지 않는다', () => {
  it('막힌 끝 세 곳에서 화면 끝이 그림 끝을 넘지 않는다', () => {
    for (const facing of [1, -1] as const) {
      // 등이 달린 방(gi-hall-3)의 오른쪽 끝과, 그 아래 그림(gi-lower-shaft) 바닥의 오른쪽 끝. 둘 다 x 8459에서 막힌다
      expect(right(restView(standing(8400, 738), facing))).toBeLessThanOrEqual(px(8459) + 1e-9);
      expect(right(restView(standing(8400, 3698), facing))).toBeLessThanOrEqual(px(8459) + 1e-9);
      // 위층 왼쪽 끝 방(gi-west-2)의 왼쪽 끝. x -808에서 막힌다
      expect(left(restView(standing(-754, -2215), facing))).toBeGreaterThanOrEqual(px(-808) - 1e-9);
    }
  });

  it('화면보다 좁은 세로 통로 두 곳에서는 화면이 통로의 가운데에 선다', () => {
    for (const facing of [1, -1] as const) {
      // 세로 통로(gi-shaft, 폭 1634px)의 사다리 칸과, 등이 달린 방 아래 그림(gi-lower-shaft, 폭 1691px)의 임시 발판
      expect(restView(standing(6746, -812), facing).x).toBeCloseTo(px((6002 + 7636) / 2), 9);
      expect(restView(standing(7326, 1624), facing).x).toBeCloseTo(px((6768 + 8459) / 2), 9);
    }
  });

  it('위로 갈 곳이 없으면 점프해도 화면이 그림 위로 올라가지 않는다', () => {
    for (const facing of [1, -1] as const) {
      // 다리가 있는 복도(gi-hall-1)와 마을 첫째 장(gi-village-1)의 왼쪽에서 점프 꼭대기
      expect(top(restView(standing(0, 669), facing, JUMP))).toBeGreaterThanOrEqual(px(-268) - 1e-9);
      expect(top(restView(standing(-7000, 1813), facing, JUMP))).toBeGreaterThanOrEqual(px(782) - 1e-9);
      // 마을 둘째 장(gi-village-2)의 언덕 꼭대기와 위층 왼쪽 끝 방(gi-west-2)의 높은 받침대에 서 있을 때
      expect(top(restView(standing(-1684, 706), facing))).toBeGreaterThanOrEqual(px(78) - 1e-9);
      expect(top(restView(standing(2000, -3160), facing))).toBeGreaterThanOrEqual(px(-3737) - 1e-9);
    }
  });

  it('길이 이어지는 쪽으로는 그대로 따라간다', () => {
    // 큰 기계가 있는 복도(gi-hall-2)의 오른쪽 끝에서는 그림 사이의 빈자리(임시 땅)와 그 너머가 보인다
    expect(right(restView(standing(4100, 719), 1))).toBeGreaterThan(px(4138) + 3);
    // 폐품 방의 임시 발판을 오를 때는 오른쪽 위의 턱과 계단이 보이게 폐품 방 그림 위로 올라간다
    expect(top(restView(standing(6536, 2841), 1))).toBeLessThan(px(2682));
    // 등이 달린 방의 긴 발판(세로 통로 아래)에서는 사다리가 이어지는 세로 통로 쪽으로 올라간다
    expect(top(restView(standing(6300, 206), 1))).toBeLessThan(px(-473));
    // 위층 복도에서는 좁혀지지 않고 토리를 따라간다
    const corridor = standing(9000, -1889);
    expect(restView(corridor, 1).x).toBeCloseTo(cameraGoalX(corridor.x, DEFAULTS.camera.lookAhead, HALF.x, DEFAULTS.camera.anchorX, null), 9);
  });

  it('설 수 있는 모든 자리에서 토리가 화면 안에 있다', () => {
    const body = standBody(DEFAULTS.torso, MAP_VIEW.stand, { width: WALL_WIDTH, height: DEFAULTS.duel.wallHeight });
    const { bounds } = GI_SECTION;
    const outside: string[] = [];
    for (let x = bounds.left + 0.3; x < bounds.right - 0.3; x += 0.5) {
      for (const surface of surfacesAt(GI_SECTION.terrain, x)) {
        if (!bodyFits(GI_SECTION.terrain, x, surface, body)) continue;
        const torso = { x, y: surface - LIFT };
        // 끊기는 선 0.5m 안은 토리가 선을 넘어 화면 밖으로 걸어 나가게 둔 자리라 뺀다(sceneChange.margin, PLAN 10절 묶음 차)
        if ((GI_SECTION.sceneCuts ?? []).some((cut) => Math.abs(cut.x - x) < 0.5 && torso.y >= cut.top && torso.y <= cut.bottom)) continue;
        for (const facing of [1, -1] as const) {
          const view = restView(torso, facing);
          const margin = Math.min(torso.x - left(view), right(view) - torso.x, torso.y - top(view), top(view) + 2 * HALF.y - torso.y);
          if (margin < 0.3) outside.push(`${Math.round(x * 150)},${Math.round(torso.y * 150)} 여유 ${margin.toFixed(2)}m`);
        }
      }
    }
    expect(outside).toEqual([]);
  });
});

describe('따라가는 카메라', () => {
  it('가둔 자리로 부드럽게 옮겨 가서 멈춘다', () => {
    const placed: Point[] = [];
    const camera = {
      width: VIEW_WIDTH,
      height: VIEW_HEIGHT,
      zoom: 1,
      setBounds: () => camera,
      centerOn: (x: number, y: number) => placed.push({ x: x / PPM, y: y / PPM }),
    };
    const follow = new FollowCamera(camera as never);
    const torso = standing(8400, 738);
    const confine = (goal: Point, half: Point): Point => confineView(AREAS, torso, goal, half, DEFAULTS.camera.confineMinWidth);
    for (let i = 0; i < 180; i += 1) follow.update(1 / 60, torso, 1, DEFAULTS, (x) => x, null, confine);
    expect(right(placed[0])).toBeLessThanOrEqual(px(8459) + 1e-9);
    expect(right(placed[placed.length - 1])).toBeCloseTo(px(8459), 6);
  });
});
