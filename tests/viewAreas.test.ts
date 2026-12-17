import { describe, expect, it } from 'vitest';
import { DEFAULTS, PPM, VIEW_HEIGHT, VIEW_WIDTH } from '../src/config/defaults';
import { FANG_GATE, GI_LOOP, GI_SECTION } from '../src/rooms/giSection';
import { bodyFits, standBody, standDistance, surfacesAt } from '../src/rooms/mapSheet';
import { MAP_VIEW } from '../src/config/mapView';
import type { AreaData, CameraAreaData, Point } from '../src/rooms/rooms';
import { clampViewX, sideOf } from '../src/rooms/sceneCuts';
import { confineView, spanThrough, viewAreas, viewFloorAt } from '../src/rooms/viewAreas';
import { WALL_WIDTH } from '../src/sim/duel';
import { fitView } from '../src/ui/viewFit';
import { cameraGoalX, FollowCamera, viewOffsetY } from '../src/view/camera';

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
function restView(torso: Point, facing: 1 | -1, lift = 0, half = HALF, opened: readonly string[] = []): Point {
  const { camera } = DEFAULTS;
  const cuts = GI_SECTION.sceneCuts ?? [];
  const shown = cuts.map((cut) => sideOf(cut, torso.x));
  const x = clampViewX(cuts, shown, torso.y, cameraGoalX(torso.x, facing * camera.lookAhead, half.x, camera.anchorX, null), half.x);
  const goal = { x, y: torso.y - lift - viewOffsetY(camera.offsetY, half.y) };
  const { x: centerX, y } = confineView(AREAS, torso, goal, half, camera.confineMinWidth, opened);
  return { x: clampViewX(cuts, shown, torso.y, centerX, half.x), y };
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

  it('잠금 구역은 토리가 stand 안에 섰을 때만 세고, 그동안은 그 네모 하나로 가둔다', () => {
    // 아래 방(x 0~30, y 0~8)과, 오른쪽으로 10 어긋나고 위로 1 떨어진 위 방(x 10~40, y -13~-1). 구역은 위 방의 가로 범위와 두 방의 높이다
    const stacked: CameraAreaData[] = [
      { x: 0, y: 0, width: 30, height: 8 },
      { x: 10, y: -13, width: 30, height: 12 },
      { x: 10, y: -13, width: 30, height: 21, stand: { x: 10, y: -13, width: 20, height: 17 } },
    ];
    // 아래 방의 바닥(몸통 y 6)은 구역 밖이다. 화면은 아래 방의 왼쪽 끝까지 가고, 아래 방의 위 끝(0)을 넘지 않는다
    const below = confineView(stacked, { x: 12, y: 6 }, { x: 3, y: 1 }, HALF);
    expect(below.x).toBeCloseTo(HALF.x, 9);
    expect(below.y).toBeCloseTo(HALF.y, 9);
    // 구역 안(몸통 y 3)에 서면 화면의 왼쪽 끝이 위 방의 왼쪽 끝(10)에서 멈추고, 두 방 사이를 지나 위 방의 위 끝(-13)까지 따라간다
    const within = confineView(stacked, { x: 12, y: 3 }, { x: 3, y: -4 }, HALF);
    expect(within.x).toBeCloseTo(10 + HALF.x, 9);
    expect(within.y).toBe(-4);
    expect(confineView(stacked, { x: 12, y: 3 }, { x: 3, y: -20 }, HALF).y).toBeCloseTo(-13 + HALF.y, 9);
    // 구역의 가로 범위 밖(x 5)에서는 같은 높이에 서 있어도 세지 않는다
    expect(confineView(stacked, { x: 5, y: 3 }, { x: 3, y: 1 }, HALF).y).toBeCloseTo(HALF.y, 9);
  });

  it('토리가 그림 밖에 있거나 그림이 없는 방이면 가두지 않는다', () => {
    expect(confineView(hall, { x: 40, y: 20 }, { x: 45, y: 1 }, HALF)).toEqual({ x: 45, y: 1 });
    expect(confineView([], { x: 1, y: 1 }, { x: 45, y: -9 }, HALF)).toEqual({ x: 45, y: -9 });
  });
});

describe('방 5에서 카메라가 갈 데 없는 쪽을 따라가지 않는다', () => {
  it('막힌 끝 두 곳에서 화면 끝이 그림 끝을 넘지 않는다', () => {
    for (const facing of [1, -1] as const) {
      // 등이 달린 방(gi-hall-3)의 오른쪽 끝. x 8352의 바위에서 막힌다
      expect(right(restView(standing(8245, 738), facing))).toBeLessThanOrEqual(px(8459) + 1e-9);
      // 위층 왼쪽 끝 방(gi-west-2)의 왼쪽 끝. x -702의 바위에서 막힌다
      expect(left(restView(standing(-595, -2215), facing))).toBeGreaterThanOrEqual(px(-808) - 1e-9);
    }
  });

  it('화면보다 좁은 세로 통로에서는 화면이 통로의 가운데에 선다', () => {
    for (const facing of [1, -1] as const) {
      // 세로 통로(gi-shaft, 폭 1634px)를 오르는 리프트(6556~6905) 위. 양옆에 그림이 없는 높이다
      expect(restView({ x: px(6730), y: px(-800) - LIFT }, facing).x).toBeCloseTo(px((6002 + 7636) / 2), 9);
    }
  });

  it('세로 통로의 왼쪽 발판에서는 옆에 붙은 지름길 그림(gi-gap-2)까지만 보인다', () => {
    for (const facing of [1, -1] as const) {
      // 2026-12-16에 지름길에 그림을 깔기 전에는 왼쪽이 비어 있어 화면이 통로의 가운데에 섰다
      const view = restView(standing(6300, -1460), facing);
      expect(left(view)).toBeGreaterThanOrEqual(px(4482) - 1e-9);
      expect(right(view)).toBeLessThanOrEqual(px(7636) + 1e-9);
    }
  });

  it('위로 갈 곳이 없으면 점프해도 화면이 그림 위로 올라가지 않는다', () => {
    for (const facing of [1, -1] as const) {
      // 다리가 있는 복도(gi-hall-1, 끊긴 자리 -629~121의 오른쪽)와 마을 첫째 장(gi-village-1)의 왼쪽에서 점프 꼭대기
      expect(top(restView(standing(300, 669), facing, JUMP))).toBeGreaterThanOrEqual(px(-268) - 1e-9);
      expect(top(restView(standing(-7000, 1813), facing, JUMP))).toBeGreaterThanOrEqual(px(-39) - 1e-9);
      // 마을 둘째 장(gi-village-2)의 언덕 꼭대기와 위층 왼쪽 끝 방(gi-west-2)의 높은 받침대에 서 있을 때
      expect(top(restView(standing(-1684, 706), facing))).toBeGreaterThanOrEqual(px(-39) - 1e-9);
      expect(top(restView(standing(2000, -3160), facing))).toBeGreaterThanOrEqual(px(-3737) - 1e-9);
    }
  });

  it('큰 방의 바닥에서 뛰면 화면이 바로 위에 붙은 윗부분 그림으로 따라 올라가고, 임시 발판에 올라서면 윗부분 그림의 가로 범위와 위 끝 안에서 따라 올라간다', () => {
    // 인물이 선 두 칸, 덤불 너머의 승강장, 리프트가 오르는 길 가운데 오른쪽이 열리기 전까지(새 계획 7.4). 판의 가운데에 선다
    const { lift } = GI_LOOP;
    const rungs = [
      ...[...GI_LOOP.talkRungs, GI_LOOP.landing].map(([l, r, y]) => [(l + r) / 2, y] as const),
    ];
    // 리프트 위(땅이 아니라 standing으로 찾지 않는다)
    const riding = Array.from({ length: 7 }, (_, i) => ({ x: px((lift.left + lift.right) / 2), y: px(lift.low + ((lift.high + 600 - lift.low) * i) / 6) - LIFT }));
    for (const facing of [1, -1] as const) {
      // 윗부분 그림(1426~4482, -2058~-268)은 복도 그림(위 끝 -268) 바로 위에 붙어 있다. 바닥에서 뛰면 화면이 복도 그림의 위 끝을 넘어
      // 윗부분의 아래쪽을 비춘다. 발판 밑(2640)과 발판 옆(2400, 3000)에서는 화면의 가로가 윗부분 그림 안이라 그림 없는 자리가 들어오지 않는다
      for (const x of [2400, 2640, 3000]) {
        const view = restView(standing(x, 719), facing, JUMP);
        expect(top(view), `바닥 x ${x}`).toBeLessThan(px(-268));
        expect(left(view), `바닥 x ${x}`).toBeGreaterThanOrEqual(px(1426) - 1e-9);
        expect(right(view), `바닥 x ${x}`).toBeLessThanOrEqual(px(4482) + 1e-9);
      }
      for (const torso of [...rungs.map(([x, y]) => standing(x, y)), ...riding]) {
        const y = Math.round((torso.y + LIFT) * 150);
        const view = restView(torso, facing);
        // 화면이 토리를 따라 올라가고, 윗부분의 왼쪽 바깥(1426보다 왼쪽)과 오른쪽 바깥(4482보다 오른쪽)을 비추지 않는다
        // 고리의 위쪽 칸에서는 화면의 위 끝이 윗부분의 위 끝(-2058)에 닿아 더 따라 올라가지 않는다
        expect(top(view), `발판 ${y}`).toBeGreaterThanOrEqual(px(-2058) - 1e-9);
        if (top(view) > px(-2058) + 1e-6) expect(view.y, `발판 ${y}`).toBeCloseTo(torso.y - DEFAULTS.camera.offsetY, 9);
        expect(left(view), `발판 ${y}`).toBeGreaterThanOrEqual(px(1426) - 1e-9);
        expect(right(view), `발판 ${y}`).toBeLessThanOrEqual(px(4482) + 1e-9);
        // 토리는 화면 왼쪽 끝에서 1m 넘게 떨어져 있다
        expect(torso.x - left(view), `발판 ${y}`).toBeGreaterThan(1);
      }
      // 오른쪽 줄의 오른쪽 끝(3360)에 서서 오른쪽을 보면 가려던 화면은 4482를 넘지만, 화면의 오른쪽 끝이 윗부분의 오른쪽 끝에서 멈춘다
      if (facing === 1) expect(right(restView(standing(3360, 375), facing))).toBeCloseTo(px(4482), 9);
      // 리프트의 꼭대기에서는 화면이 통째로 윗부분 그림 안에 들고, 뛰어도 윗부분의 위 끝(-2058)을 넘지 않아 위층 왼쪽 끝 방의 바닥 밑을 비추지 않는다
      const summit = { x: px((lift.left + lift.right) / 2), y: px(lift.high) - LIFT };
      expect(top(restView(summit, facing)) + 2 * HALF.y).toBeLessThanOrEqual(px(-268) + 1e-9);
      expect(top(restView(summit, facing))).toBeGreaterThanOrEqual(px(-2058) - 1e-9);
      expect(top(restView(summit, facing, JUMP))).toBeCloseTo(px(-2058), 9);
    }
  });

  it('고리의 긴 판에서는 어디에 서도 그 위의 몬스터가 오가는 구역이 다 보인다(2026-12-16 "적이 안 보여서 너무 불편하고 불쾌하다")', () => {
    const { lift, deck } = GI_LOOP;
    const foes = (GI_SECTION.guards ?? []).filter(({ y }) => Math.abs(y - px(deck[2])) < 1e-6);
    expect(foes.length).toBeGreaterThan(0);
    const [from, to] = [Math.min(...foes.map(({ zone }) => zone![0])), Math.max(...foes.map(({ zone }) => zone![1]))];
    // 리프트가 꼭대기에 닿았을 때부터 판의 오른쪽 끝까지. 토리는 몬스터 쪽(오른쪽)을 본다
    const top4 = { x: px((lift.left + lift.right) / 2), y: px(lift.high) - LIFT };
    for (const torso of [top4, ...[deck[0] + 20, 4100, 4290, 4310, 4480, 4700].map((x) => standing(x, deck[2]))]) {
      const view = restView(torso, 1);
      expect(right(view), `x ${Math.round(torso.x * 150)}`).toBeGreaterThan(to);
      expect(left(view), `x ${Math.round(torso.x * 150)}`).toBeLessThan(Math.min(from, torso.x - 1));
    }
  });

  it('리프트가 꼭대기에 닿기 전 4m 동안 화면이 오른쪽으로 고르게 열려, 긴 판으로 건너갈 때 옆으로 크게 밀리지 않는다', () => {
    const { lift, deck } = GI_LOOP;
    const x = px((lift.left + lift.right) / 2);
    // 0.1m 오를 때(리프트로 0.03초)마다 움직인 거리
    let last = restView({ x, y: px(lift.high) - LIFT + 5 }, 1).x;
    for (let up = 5; up >= 0; up -= 0.1) {
      const now = restView({ x, y: px(lift.high) - LIFT + up }, 1).x;
      expect(now - last, `꼭대기까지 ${up.toFixed(1)}m`).toBeLessThan(0.5);
      last = now;
    }
    const stepped = restView(standing(deck[0] + 10, deck[2]), 1);
    expect(stepped.x - last).toBeLessThan(px(deck[0] + 10) - x + 0.01);
    expect(stepped.y).toBeCloseTo(restView({ x, y: px(lift.high) - LIFT }, 1).y, 2);
  });

  it('지붕의 줄기 벽 앞에서 벽 쪽을 보고 서면 벽과 바닥의 뚜껑이 한 화면에 들어오고, 벽을 열면 왼쪽 길이 앞까지 보인다', () => {
    const gate = GI_SECTION.vineWalls!.find(({ id }) => id === FANG_GATE)!;
    const { lid } = GI_LOOP;
    // 벽에 코가 닿는 자리(3645 + 몸 길이의 반)부터 지붕 위 1.5m를 물러선 자리까지
    for (const x of [3760, 3850, 3960]) {
      const torso = standing(x, -3238);
      const shut = restView(torso, -1);
      // 벽은 화면의 왼쪽 끝에서 1m 넘게, 뚜껑은 오른쪽 끝에서 1m 넘게 안쪽이다
      expect(gate.x - gate.width / 2 - left(shut), `x ${x}`).toBeGreaterThan(1);
      expect(right(shut) - px(lid.right), `x ${x}`).toBeGreaterThan(1);
      expect(left(restView(torso, -1, 0, HALF, [FANG_GATE])), `x ${x}`).toBeLessThan(left(shut) - 0.5);
    }
  });

  it('위층 왼쪽 방에서는 독니를 집을 때까지 화면이 낮게 머물러, 바닥에서는 뚜껑 밑의 독니가, 지붕에서는 뚜껑이 보인다(2026-12-16)', () => {
    const { lid, fangShelf } = GI_LOOP;
    const bottom = (torso: Point, held: readonly string[] = []): number | null => viewFloorAt(GI_SECTION, torso, held);
    // 바닥, 건물 계단, 쇠 다리. 독니가 놓인 선반의 윗면과 그 밑 0.3m까지 보인다
    for (const spot of [standing(5800, -2590), standing(4967, -2590), standing(4400, -2974), standing(5000, -3151)]) {
      expect(bottom(spot)! - px(fangShelf)).toBeGreaterThan(0.3);
      expect(bottom(spot, ['heavy', 'hidden'])).toBeNull();
      // 화면을 낮춰도 토리의 등은 화면 왼쪽 위의 꼬리와 체력 표시(위 끝에서 약 1.5m)보다 아래에 있다
      expect(spot.y - 0.3 - (bottom(spot)! - HALF.y * 2)).toBeGreaterThan(1.5);
    }
    // 지붕. 뚜껑 윗면이 화면 아래 끝에서 0.5m 안쪽이고, 벽 앞의 토리는 표시보다 아래에 있다
    for (const x of [3760, 3960]) {
      const spot = standing(x, -3238);
      expect(bottom(spot)! - px(lid.top)).toBeGreaterThan(0.5);
      expect(spot.y - 0.3 - (bottom(spot)! - HALF.y * 2)).toBeGreaterThan(1.5);
    }
    // 다른 방은 그대로다
    expect(bottom(standing(4500, GI_LOOP.deck[2]))).toBeNull();
    expect(bottom(standing(9000, -1889))).toBeNull();
  });

  it('등이 달린 방의 임시 계단과 긴 발판은 큰 방의 잠금 구역 밖이라, 화면이 가는 쪽(오른쪽)을 그대로 보여 준다', () => {
    for (const spot of [standing(4726, 551), standing(5296, 379), standing(5800, 206)]) {
      const view = restView(spot, 1);
      expect(view.x).toBeCloseTo(cameraGoalX(spot.x, DEFAULTS.camera.lookAhead, HALF.x, DEFAULTS.camera.anchorX, null), 9);
    }
  });

  it('길이 이어지는 쪽으로는 그대로 따라간다', () => {
    // 큰 기계가 있는 복도(gi-hall-2)의 오른쪽 끝에서는 그림 사이의 빈자리(임시 땅)와 그 너머가 보인다
    expect(right(restView(standing(4100, 719), 1))).toBeGreaterThan(px(4138) + 3);
    // 폐품 방의 임시 발판을 오를 때는 오른쪽 위의 턱과 계단이 보이게 폐품 방 그림 위로 올라간다
    expect(top(restView(standing(6378, 2866), 1))).toBeLessThan(px(2682));
    // 등이 달린 방의 긴 발판(세로 통로 아래)에서는 리프트가 오르는 세로 통로 쪽으로 올라간다
    expect(top(restView(standing(6300, 206), 1))).toBeLessThan(px(-473));
    // 위층 복도에서는 좁혀지지 않고 토리를 따라간다
    const corridor = standing(9000, -1889);
    expect(restView(corridor, 1).x).toBeCloseTo(cameraGoalX(corridor.x, DEFAULTS.camera.lookAhead, HALF.x, DEFAULTS.camera.anchorX, null), 9);
  });

  // 16:9, 최대화한 브라우저, 노트북의 브라우저, 21:9, 16:10, 3:2, 4:3 창(ui/viewFit.ts). 창의 비율에 따라 보이는 범위가 달라진다
  it.each([
    [1920, 1080],
    [1920, 950],
    [1536, 730],
    [2560, 1080],
    [1920, 1200],
    [1500, 1000],
    [1024, 768],
  ])('설 수 있는 모든 자리에서 토리가 화면 안에 있다(창 %i×%i)', (windowWidth, windowHeight) => {
    const { view: size } = fitView(windowWidth, windowHeight);
    const half: Point = { x: size.width / PPM / 2, y: size.height / PPM / 2 };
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
          const view = restView(torso, facing, 0, half);
          const margin = Math.min(half.x - Math.abs(torso.x - view.x), half.y - Math.abs(torso.y - view.y));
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
    const torso = standing(8245, 738);
    const confine = (goal: Point, half: Point): Point => confineView(AREAS, torso, goal, half, DEFAULTS.camera.confineMinWidth);
    for (let i = 0; i < 180; i += 1) follow.update(1 / 60, torso, 1, DEFAULTS, { confine });
    expect(right(placed[0])).toBeLessThanOrEqual(px(8459) + 1e-9);
    expect(right(placed[placed.length - 1])).toBeCloseTo(px(8459), 6);
  });

  it('floor를 주면 화면의 아래 끝이 그 높이보다 올라가지 않게 낮춰 두고, 거두면 부드럽게 되돌아간다', () => {
    const placed: Point[] = [];
    const camera = {
      width: VIEW_WIDTH,
      height: VIEW_HEIGHT,
      zoom: 1,
      setBounds: () => camera,
      centerOn: (x: number, y: number) => placed.push({ x: x / PPM, y: y / PPM }),
    };
    const follow = new FollowCamera(camera as never);
    const torso = standing(5800, -2590);
    const floor = viewFloorAt(GI_SECTION, torso, [])!;
    const run = (seconds: number, value: number | null): void => {
      for (let i = 0; i < seconds * 60; i += 1) follow.update(1 / 60, torso, 1, DEFAULTS, { floor: value });
    };
    run(4, floor);
    const low = placed.at(-1)!.y;
    expect(low + HALF.y).toBeCloseTo(floor, 2);
    const count = placed.length;
    run(4, null);
    expect(placed.at(-1)!.y).toBeLessThan(low - 0.2);
    for (let i = count; i < placed.length; i += 1) expect(Math.abs(placed[i].y - placed[i - 1].y)).toBeLessThan(0.05);
  });
});
