import RAPIER from '@dimforge/rapier2d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_ARENA, GI_SECTION } from '../src/rooms/giSection';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';

beforeAll(() => initPhysics());

// 기 구간(방 5, PLAN 10절 묶음 가-1과 가-2a). 좌표는 피그마 px을 150으로 나눈 미터다.
const m = (px: number): number => px / 150;

/** 결투장 윗단의 오른쪽 끝. 여기서 결투장 바닥으로 2.9m 내려선다. */
const STEP_EDGE = m(15317);

class Walker {
  readonly sim: Simulation;
  readonly input = createInputState();

  constructor(roomData: RoomData, initial: Partial<GameState> = {}) {
    this.sim = new Simulation(cloneConfig(DEFAULTS), roomData, 'B', initial);
  }

  /** E를 한 번 누른다. 기록관 앞이면 말을 걸고, 대사가 떠 있으면 닫는다. */
  talk(): void {
    this.input.pressed.interact = true;
    this.sim.step(this.input);
  }

  get center(): Point {
    return this.sim.tori.torso.translation();
  }

  /** until이 참이 되면 멈추고 참을 준다. seconds 안에 되지 않으면 거짓이다. */
  walk(dir: number, seconds: number, until: () => boolean): boolean {
    this.input.moveX = dir;
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
      this.sim.step(this.input);
      if (until()) return true;
    }
    return false;
  }
}

/**
 * 아래 그림의 계단(8115~8459, 1958~2215의 위쪽 칸이나 2300 밑의 아래쪽 칸)에 서 있는지. 구멍으로 떨어질 때 오른쪽 키를 누르고 있으면
 * 구멍 안 오른쪽 줄의 발판(1477)에 내려앉아 걸어 나가 계단 위쪽 칸(오른쪽 벽 앞)에 선다. 가감속을 빼기 전에는 머리가 발판에 닿아
 * 물러선 속도(2m/s)가 감속으로 천천히 줄어 발판 사이로 계단 아래쪽까지 떨어졌다(2026-12-03, 묶음 아). 구멍 안 맨 아래 발판(7716~7990,
 * 2067)에 선 것은 넣지 않는다.
 */
function onLowerStairs(run: Walker): boolean {
  const { x, y } = run.center;
  return run.sim.tori.grounded && ((x > m(8100) && y > m(1900)) || y > m(2300));
}

/** 방의 땅만 담은 월드. 첫 스텝 전에도 잡히게 콜라이더마다 쏜다(known-issues 32번). */
function terrainColliders(roomData: RoomData): RAPIER.Collider[] {
  const world = new RAPIER.World({ x: 0, y: 9.81 });
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  return roomData.terrain.map(({ points }) => {
    const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(points.flatMap(({ x, y }) => [x, y])));
    if (!desc) throw new Error('지형 다각형이 납작하다');
    return world.createCollider(desc, body);
  });
}

/** (x, y)에서 (dx, dy) 쪽으로 쏴서 가장 가까운 땅까지의 거리. 없으면 Infinity다. */
function rayToTerrain(colliders: RAPIER.Collider[], from: Point, dir: Point, max: number): number {
  const ray = new RAPIER.Ray(from, dir);
  let best = Infinity;
  for (const collider of colliders) {
    const t = collider.castRay(ray, max, true);
    if (t >= 0 && t < best) best = t;
  }
  return best;
}

describe('기 구간(방 5)', () => {
  const colliders = (() => {
    let cached: RAPIER.Collider[] | null = null;
    return () => (cached ??= terrainColliders(GI_SECTION));
  })();
  const down = { x: 0, y: 1 };

  it('시작 자리와 출구가 땅 위 0.1m 안에 있다', () => {
    // 시작 자리는 몸통 중심이라 다른 방처럼 땅에서 0.5m 위에 둔다
    const { spawn } = GI_SECTION;
    expect(Math.abs(rayToTerrain(colliders(), spawn, down, 2) - 0.5)).toBeLessThanOrEqual(0.1);
    const exits = GI_SECTION.exits ?? [];
    expect(exits.length).toBeGreaterThan(0);
    for (const exit of exits) {
      expect(rayToTerrain(colliders(), { x: exit.x, y: exit.y - 0.5 }, down, 2) - 0.5).toBeLessThanOrEqual(0.1);
      expect(rayToTerrain(colliders(), { x: exit.x, y: exit.y - 0.5 }, down, 2) - 0.5).toBeGreaterThanOrEqual(-0.1);
    }
  });

  it('방의 테두리에 빠져나갈 구멍이 없다', () => {
    const { bounds } = GI_SECTION;
    // 위에서 아래로 쏘면 어느 자리든 방의 아래 경계 전에 땅에 닿는다
    const holes: number[] = [];
    for (let x = bounds.left + 0.05; x < bounds.right; x += 0.1) {
      const t = rayToTerrain(colliders(), { x, y: bounds.top }, down, bounds.bottom - bounds.top);
      if (!Number.isFinite(t)) holes.push(Math.round(x * 10) / 10);
    }
    expect(holes).toEqual([]);
    // 왼쪽과 오른쪽 끝에는 바닥에서 뛰어 닿는 높이(3m)보다 높은 벽이 있다
    for (const [x, dir] of [
      [bounds.left + 0.3, -1],
      [bounds.right - 0.3, 1],
    ] as const) {
      const floorY = bounds.top + rayToTerrain(colliders(), { x, y: bounds.top }, down, 40);
      for (let h = 0.1; h <= 3; h += 0.1) {
        expect(rayToTerrain(colliders(), { x, y: floorY - h }, { x: dir, y: 0 }, 1)).toBeLessThan(1);
      }
    }
  });

  it('결투장이 너비 14m, 높이 4.5m 이상 비어 있다', () => {
    const { left, right, floorY } = GI_ARENA;
    expect(right - left).toBeGreaterThanOrEqual(14);
    for (let x = left; x <= right; x += 0.25) {
      // 바닥 위 4.5m에서 아래로 쏘면 결투장 바닥까지 아무것도 없다
      expect(Math.abs(rayToTerrain(colliders(), { x, y: floorY - 4.5 }, down, 5) - 4.5)).toBeLessThanOrEqual(0.02);
    }
    for (let h = 0.05; h <= 4.5; h += 0.25) {
      expect(rayToTerrain(colliders(), { x: left, y: floorY - h }, { x: 1, y: 0 }, right - left)).toBe(Infinity);
    }
  });

  it('정해 둔 입력으로 마을을 지나 다리 복도의 들머리에 닿는다', () => {
    const run = new Walker(GI_SECTION);
    expect(run.walk(1, 30, () => run.center.x >= m(-1600))).toBe(true);
    // 오르막 끝(피그마 681)과 다리 복도 바닥(669) 높이에 서 있다
    expect(run.center.y).toBeLessThan(m(681));
  });

  it('정해 둔 입력으로 가운데 복도 셋을 지나 등이 달린 방 바닥의 구멍 앞에 닿는다', () => {
    const run = new Walker({ ...GI_SECTION, spawn: { x: m(-1554), y: m(669) - 0.5 } });
    expect(run.walk(1, 30, () => run.center.x >= m(7050))).toBe(true);
    expect(run.center.y).toBeLessThan(m(738));
    expect(run.center.y).toBeGreaterThan(m(738) - 1);
  });

  it('정해 둔 입력으로 세로 통로를 올라 위층 복도에 닿는다', () => {
    const run = new Walker({ ...GI_SECTION, spawn: { x: m(7000), y: m(738) - 0.5 } });
    climbShaft(run);
  });

  it('등이 달린 방 바닥의 구멍으로 내려가 아래 그림의 계단과 턱을 지나 폐품 방 끝까지 가고, 임시 발판으로 등이 달린 방 바닥의 오른쪽에 돌아온다', () => {
    const run = new Walker({ ...GI_SECTION, spawn: { x: m(7000), y: m(738) - 0.5 } });
    // 구멍으로 걸어 들어가면 구멍 위 임시 발판 밑을 지나 구멍 안으로 떨어지고, 아래 그림의 계단에 내려선다(onLowerStairs)
    expect(run.walk(1, 6, () => onLowerStairs(run))).toBe(true);
    // 왼쪽으로 걸으면 계단과 턱을 내려가고, 턱 끝에서 폐품 방 쪽 임시 발판을 거쳐 폐품 방 바닥에 내려서 폐품 더미를 오른다
    expect(walkJumping(run, -1, 40, () => run.center.x < m(4700))).toBe(true);
    expect(run.center.y).toBeGreaterThan(m(3440));
    expect(run.center.y).toBeLessThan(m(3825));
    // 돌아오기: 폐품 방 바닥에서 첫 임시 발판의 왼쪽 끝 1.35m 앞에서 뛰어 오르고, 두 줄 발판을 올라 턱에 선다
    run.input.moveX = 0;
    climbRoute(run, LOWER_TO_LEDGE, LOWER_TO_LEDGE[0].left - 1.35);
    // 턱에서 오른쪽으로 걸으며 막힐 때마다 뛰어 계단 윗부분(8115~8215)까지 오른다. 걸음의 탄력으로 한 칸 더 올랐으면 한 칸 내려온다.
    expect(walkJumping(run, 1, 20, () => run.center.x >= m(8135))).toBe(true);
    run.walk(0, 0.5, () => false);
    expect(run.walk(-1, 2, () => run.center.x <= m(8185))).toBe(true);
    // 구멍 안의 두 줄 발판을 올라 등이 달린 방 바닥의 오른쪽에 선다. 이 사다리는 발판 끝 0.4m 앞에서 뛴다
    // (왼쪽 줄에서 오른쪽 줄로는 0.2m 앞에서 뛰면 시작 자리에 따라 떨어진다).
    climbRoute(run, HOLE_UP, m(8115) + 0.2, {}, 0.4);
    expect(run.center.x).toBeGreaterThan(m(7956));
    expect(run.center.y).toBeLessThan(m(738));
    expect(run.center.y).toBeGreaterThan(m(738) - 1);
  });

  // 사람이 하듯 지나간다(2026-12-03). 위 테스트들은 뛰기 전에 멈춰 서고 물러서서 도움닫기하지만, 사람은 방향 키를 누른 채 달리다가
  // 발판 끝이 가까워지거나 벽에 막히면 점프를 누른다. 기본 가속에서 그렇게 하면 구멍 위 발판에서 둘째 계단으로 오르지 못했다(known-issues 50번).
  // 점프를 누르는 자리(발판 끝에서 LEADS만큼 앞)와 다음 발판 위에서 키를 놓는지를 바꿔 가며 모두 지나가야 한다.
  it('구멍 위 발판을 건너 긴 발판에 오른다: 방향 키를 누른 채 발판 끝 가까이에서 뛰기만 한다', () => {
    for (const lead of LEADS) {
      for (const release of [true, false]) {
        const run = new Walker({ ...GI_SECTION, spawn: { x: m(6700), y: m(738) - 0.5 } });
        runRoute(run, [box(6400, 7226, 738), ...SHAFT_ROUTE.slice(0, 4)], lead, release);
      }
    }
  });

  it('세로 통로를 올라 위층 복도 입구에 선다: 방향 키를 누른 채 발판 끝 가까이에서 뛰거나 막히면 뛴다', () => {
    for (const lead of LEADS) {
      for (const release of [true, false]) {
        const run = new Walker({ ...GI_SECTION, spawn: { x: m(6700), y: m(738) - 0.5 } });
        runRoute(run, [box(6400, 7226, 738), ...SHAFT_ROUTE], lead, release);
      }
    }
  });

  // 통로 위쪽의 첫 임시 발판은 위층 복도 바닥 위 1.21m에 떠 있고 밑으로 바닥이 이어져, 발판 끝 앞에서 뛰는 사람 흉내가 맞지 않는다.
  // 그래서 뛸 수 있는 자리의 폭을 잰다. 바닥 위 1.21m에 있을 때는 세로 통로를 올라와 서는 자리(6979)에서 출발하면 폭 0.55m라,
  // 0.88m로 낮췄다. 2026-12-03 측정은 입구 쪽 0.80m(발판 왼쪽 끝 1.0~1.7m 앞), 복도 쪽 2.25m다.
  // 같은 날 가감속을 뺀 기본값(묶음 아)으로는 입구 쪽 1.40m(발판 왼쪽 끝 0.6~1.95m 앞), 복도 쪽 2.70m다. 아래 기준은 예전 가감속에서도 지키는 값으로 둔다.
  it('위층 복도 바닥에서 통로 위쪽의 첫 임시 발판으로 뛸 수 있는 자리가 입구 쪽에서 0.75m, 복도 쪽에서 2m 넘게 넓다', () => {
    const rung = WEST_ROUTE[0];
    const fromEntrance = jumpWindow({ x: m(6979), y: m(-1889) - 0.5 }, rung, 1, m(6990), m(7400));
    const fromCorridor = jumpWindow({ x: m(8200), y: m(-1889) - 0.5 }, rung, -1, m(8190), m(7500));
    expect(fromEntrance).toBeGreaterThan(0.75);
    expect(fromCorridor).toBeGreaterThan(2);
  });

  // 위층 왼쪽 끝 방의 첫 임시 발판도 이어진 바닥 위에 떠 있다. 2026-12-03 측정은 받침대 쪽에서 1.50m, 방 왼쪽 끝에서 2.20m다.
  // 가감속을 뺀 기본값(묶음 아)으로는 받침대 쪽 1.95m, 방 왼쪽 끝 2.60m다.
  it('위층 왼쪽 끝 방의 바닥에서 첫 임시 발판으로 뛸 수 있는 자리가 양쪽에서 1.4m 넘게 넓다', () => {
    const rung = FAR_WEST_UP[0];
    expect(jumpWindow({ x: m(1450), y: m(-2215) - 0.5 }, rung, -1, m(1440), m(600))).toBeGreaterThan(1.4);
    expect(jumpWindow({ x: m(-600), y: m(-2215) - 0.5 }, rung, 1, m(-590), m(600))).toBeGreaterThan(1.4);
  });

  it('통로 위쪽의 첫 임시 발판에서 왼쪽 위 방의 바닥까지 오른다: 방향 키를 누른 채 발판 끝 가까이에서 뛰거나 막히면 뛴다', () => {
    for (const lead of LEADS) {
      for (const release of [true, false]) {
        // 세로 통로를 올라와 서는 자리에서 달려 발판 왼쪽 끝 1.35m 앞(뛸 수 있는 자리의 가운데)에서 뛰어 첫 발판에 오른 뒤 이어 간다
        const run = new Walker({ ...GI_SECTION, spawn: { x: m(6979), y: m(-1889) - 0.5 } });
        expect(leap(run, WEST_ROUTE[0], WEST_ROUTE[0].left - 1.35, 1, release)).toBe(true);
        runRoute(run, WEST_ROUTE, lead, release);
      }
    }
  });

  it('지붕에서 위층 왼쪽 끝 방에 내려가고, 바닥에서 임시 발판을 올라 지붕에 돌아온다: 방향 키를 누른 채 발판 끝 가까이에서 뛰거나 막히면 뛴다', () => {
    for (const lead of LEADS) {
      for (const release of [true, false]) {
        const run = new Walker({ ...GI_SECTION, spawn: { x: m(3400), y: m(-3238) - 0.5 } });
        // 비탈을 걸어 내려가 받침대 왼쪽 끝에서 떨어지고, 방 왼쪽 끝 가까이까지 걷는다
        expect(walkJumping(run, -1, 20, () => run.center.x < m(-600))).toBe(true);
        // 오른쪽으로 달려 첫 발판 왼쪽 끝 1.5m 앞(뛸 수 있는 자리의 가운데)에서 뛰고, 두 줄 발판을 올라 받침대에 선 뒤 비탈로 지붕에 오른다
        expect(leap(run, FAR_WEST_UP[0], FAR_WEST_UP[0].left - 1.5, 1, release)).toBe(true);
        runRoute(run, FAR_WEST_UP, lead, release);
        expect({ lead, release, roof: run.walk(1, 5, () => run.center.x > m(3100) && run.center.y < m(-3238)) }).toEqual({ lead, release, roof: true });
      }
    }
  });

  it('구멍으로 걸어 내려가 폐품 방 바닥에 닿는다: 방향 키만 누르고, 막히면 뛴다', () => {
    const run = new Walker({ ...GI_SECTION, spawn: { x: m(7000), y: m(738) - 0.5 } });
    expect(run.walk(1, 6, () => onLowerStairs(run))).toBe(true);
    expect(walkJumping(run, -1, 40, () => run.center.x < m(6400) && run.center.y > m(3825) - 1)).toBe(true);
  });

  it('폐품 방 바닥에서 다시 올라와 등이 달린 방 바닥의 오른쪽을 거쳐 긴 발판에 오른다: 방향 키를 누른 채 발판 끝 가까이에서 뛰거나 막히면 뛴다', () => {
    for (const [lead, release] of LEADS.flatMap((lead) => [[lead, true], [lead, false]] as const)) {
      const run = new Walker({ ...GI_SECTION, spawn: { x: m(5200), y: m(3825) - 0.5 } });
      runRoute(run, [box(4880, 6768, 3825), ...LOWER_TO_LEDGE], lead, release);
      // 턱에서 오른쪽으로 걸으며 막힐 때마다 뛰어 계단 위쪽 끝의 벽에 닿는다. 맨 위 두 칸은 벽에 머리가 닿아 몸이 올라서지 못하고,
      // 몸통 중심이 8353에서 막힌다. 키를 놓고 서 있다가 돌아서서 맨 위 칸(8410~8459, 1958)의 끝에서 뛰면 구멍 안의 셋째 발판
      // (7716~8076, 1772)에 바로 내려앉는다. 가감속이 없으면 왼쪽을 누른 첫 스텝에 최고 속도로 맨 위 칸을 떠나 아래 칸들을 밟지 않고
      // 날아가므로, 아래 칸(8220~, 2155)의 끝에 이르면 이미 공중이고 떨어진 뒤 점프를 받아 주는 0.1초도 지난다. 예전에는 0에서 천천히
      // 출발해 아래 칸들을 밟고 내려가 그 왼쪽 끝에서 첫 발판으로 뛰었다(2026-12-03, 묶음 아). 첫째와 둘째 발판은 위 테스트의
      // climbRoute가 계단 윗부분에서 지난다.
      expect({ lead, top: walkJumping(run, 1, 20, () => run.center.x >= m(8340)) }).toEqual({ lead, top: true });
      run.walk(0, 2, () => run.sim.tori.grounded && Math.abs(run.sim.tori.velocity.x) < 0.05);
      runRoute(run, [box(8410, 8459, 1958), ...HOLE_UP.slice(2), box(8126, 8459, 606), ...SHAFT_ROUTE.slice(1, 4)], lead, release);
    }
  });

  it('아래 그림과 폐품 방의 어느 발판에서도 왼쪽으로 걸으면 폐품 방 바닥에 닿는다', () => {
    // 계단 위 끝과 가운데, 턱, 구멍 안의 두 줄 발판, 아래 그림의 바닥, 폐품 방 쪽 임시 발판
    const spots = [
      [8430, 1958], [7980, 2370], [7100, 2700], [7370, 1920], [7830, 1477], [7370, 1034],
      [7300, 3698], [6900, 3698], [6630, 3403], [6170, 3263], [6630, 2841],
    ];
    // 왼쪽으로 걷거나, 오른쪽 끝에서 한 번 떨어진 뒤 왼쪽으로 걷는다(구멍 안 왼쪽 줄의 위쪽 발판은 왼쪽이 바닥 밑면에 막힌다)
    const reachesJunk = (x: number, top: number, dropRightFirst: boolean): boolean => {
      const run = new Walker({ ...GI_SECTION, spawn: { x: m(x), y: m(top) - 0.5 } });
      if (dropRightFirst) run.walk(1, 3, () => run.center.y > m(top));
      return walkJumping(run, -1, 40, () => run.center.x < m(6400) && run.center.y > m(3825) - 1);
    };
    for (const [x, top] of spots) {
      const down = reachesJunk(x, top, false) || reachesJunk(x, top, true);
      expect({ x, top, down }).toEqual({ x, top, down: true });
    }
  });

  it('아래 그림의 바닥에서 오른쪽으로 걸으면 뛰지 않고 계단 밑을 지나 오른쪽 벽 앞까지 간다', () => {
    // 계단은 칸마다 한 칸 아래 칸의 윗면 밑 0.2m까지만 채워, 그림처럼 트인 계단 밑으로 바닥이 이어진다(2026-12-03, known-issues 54번)
    const run = new Walker({ ...GI_SECTION, spawn: { x: m(6900), y: m(3698) - 0.5 } });
    expect(run.walk(1, 6, () => run.center.x > m(8300))).toBe(true);
    expect(run.center.y).toBeGreaterThan(m(3698) - 1);
  });

  it('세로 통로 왼쪽 위 방의 지붕 끝에서 위층 왼쪽 끝 방에 들어가 끝까지 가고, 임시 발판으로 지붕에 돌아온다', () => {
    const run = new Walker({ ...GI_SECTION, spawn: { x: m(3400), y: m(-3238) - 0.5 } });
    // 지붕에서 비탈을 걸어 내려가 받침대를 지나고, 받침대 왼쪽 끝에서 떨어져 바닥에 내려서 방 왼쪽 끝까지 걷는다
    expect(walkJumping(run, -1, 20, () => run.center.x < m(-600))).toBe(true);
    expect(run.center.y).toBeLessThan(m(-2215));
    expect(run.center.y).toBeGreaterThan(m(-2215) - 1);
    // 돌아오기: 첫 임시 발판의 왼쪽 끝 1.35m 앞에서 뛰어 오르고, 두 줄 발판을 지나 받침대에 서서 비탈로 지붕에 오른다
    run.input.moveX = 0;
    climbRoute(run, FAR_WEST_UP, FAR_WEST_UP[0].left - 1.35);
    expect(run.walk(1, 5, () => run.center.x > m(3100))).toBe(true);
    expect(run.center.x).toBeGreaterThan(m(3050));
    expect(run.center.y).toBeLessThan(m(-3238));
  });

  it('위층 왼쪽 끝 방의 어느 발판에서도 왼쪽으로 걸으면 바닥에 내려선다', () => {
    const spots = [[2735, -3200], [2000, -3160], [1170, -3025], [610, -2890], [1170, -2485], [610, -2350]];
    for (const [x, top] of spots) {
      const run = new Walker({ ...GI_SECTION, spawn: { x: m(x), y: m(top) - 0.5 } });
      const down = walkJumping(run, -1, 20, () => run.center.y > m(-2215) - 1);
      expect({ x, top, down }).toEqual({ x, top, down: true });
    }
  });

  it('정해 둔 입력으로 세로 통로 위쪽의 발판을 올라 왼쪽 위 방에 들어가, 그림의 계단으로 지붕까지 가고 위층 복도로 돌아온다', () => {
    const run = new Walker({ ...GI_SECTION, spawn: { x: m(7000), y: m(-1889) - 0.5 } });
    climbWest(run);
    // 바닥에서 왼쪽으로 걸으며 막힐 때마다 뛰어 계단을 오르고, 지붕의 왼쪽 끝 가까이에 선다
    expect(walkJumping(run, -1, 20, () => run.center.x < m(3300))).toBe(true);
    expect(run.center.y).toBeLessThan(m(-3238));
    // 오른쪽으로 걸으면 계단을 내려와 띠 끝에서 임시 발판으로 내려서고, 위층 복도 바닥에 닿는다
    expect(walkJumping(run, 1, 30, () => run.center.x > m(8200))).toBe(true);
    expect(run.center.y).toBeLessThan(m(-1889));
    expect(run.center.y).toBeGreaterThan(m(-1889) - 1);
  });

  it('왼쪽 위 방과 세로 통로 위쪽의 어느 발판에서도 오른쪽으로 걸으면 위층 복도로 돌아온다', () => {
    // 지붕, 계단, 바닥, 띠 끝, 임시 발판 셋, 159:69(띠 밑과 그 오른쪽)
    const spots = [
      [3300, -3238], [4030, -3130], [4400, -2974], [4600, -2848], [5500, -2590], [6600, -2590],
      [6900, -2451], [7450, -2313], [6600, -2174], [6950, -2174], [7450, -2020],
    ];
    for (const [x, top] of spots) {
      const run = new Walker({ ...GI_SECTION, spawn: { x: m(x), y: m(top) - 0.5 } });
      const back = walkJumping(run, 1, 30, () => run.center.x > m(8200));
      const onCorridor = run.center.y < m(-1889) && run.center.y > m(-1889) - 1;
      expect({ x, back, onCorridor }).toEqual({ x, back: true, onCorridor: true });
    }
  });

  it('기록관과 문이 결투장 윗단의 땅 위 0.1m 안에 있고, 회귀하면 서는 자리는 땅에서 0.5m 위다', () => {
    const [recorder] = GI_SECTION.recorders;
    const { door } = recorder;
    if (!door) throw new Error('결투장 앞 기록관에 문이 없다');
    // (x, y)에서 땅까지의 높이. 0.5m 위에서 아래로 쏜다.
    const height = (x: number, y: number): number => rayToTerrain(colliders(), { x, y: y - 0.5 }, down, 2) - 0.5;
    expect(Math.abs(height(recorder.x, recorder.y))).toBeLessThanOrEqual(0.1);
    expect(Math.abs(height(door.x, door.y))).toBeLessThanOrEqual(0.1);
    expect(Math.abs(height(recorder.stand.x, recorder.stand.y) - 0.5)).toBeLessThanOrEqual(0.1);
    // 토리, 기록관, 문, 내려서는 곳, 결투장 순서다
    expect(recorder.stand.x).toBeLessThan(recorder.x);
    expect(recorder.x).toBeLessThan(door.x);
    expect(door.x + door.width / 2).toBeLessThan(STEP_EDGE);
    expect(STEP_EDGE).toBeLessThan(GI_ARENA.left);
    const [duel] = GI_SECTION.duels;
    expect(duel).toMatchObject({ ...GI_ARENA, endsDemo: true });
    expect(GI_SECTION.events.map(({ duel: id }) => id)).toEqual([duel.id]);
  });

  it('정해 둔 입력으로 시작 자리에서 기록관을 지나 결투장에 들어선다', () => {
    const run = new Walker(GI_SECTION);
    const [recorder] = GI_SECTION.recorders;
    const doorX = recorder.door?.x ?? Infinity;
    // 마을과 가운데 복도 셋을 지나 등이 달린 방 바닥의 구멍 앞까지 걷고, 세로 통로를 올라 위층 복도 입구에 선다
    expect(run.walk(1, 60, () => run.center.x >= m(6900))).toBe(true);
    climbShaft(run);
    // 위층 복도를 걸어 기록관 앞에 닿는다. 말을 걸기 전에는 문에 막혀 결투장으로 내려서지 못하고 윗단 위에 남는다.
    expect(run.walk(1, 40, () => run.sim.nearRecorder?.id === recorder.id)).toBe(true);
    expect(run.walk(1, 2, () => run.center.x > doorX)).toBe(false);
    expect(run.center.y).toBeLessThan(m(-1889));
    // 말을 걸면 문이 열리고 대사가 뜬다. 한 번 더 누르면 대사가 닫힌다.
    run.input.moveX = 0;
    run.talk();
    expect(run.sim.dialogue?.recorder).toBe(recorder.id);
    expect(run.sim.state).toMatchObject({ room: 5, recorder: recorder.id, talkedTo: [recorder.id] });
    run.talk();
    expect(run.sim.dialogue).toBeNull();
    // 윗단에서 결투장 바닥으로 내려서 걸어 들어가면 결투가 시작된다
    expect(run.walk(1, 10, () => run.sim.duels[0].phase !== 'waiting')).toBe(true);
    expect(run.center.x).toBeGreaterThan(GI_ARENA.left);
    expect(run.center.y).toBeGreaterThan(GI_ARENA.floorY - 1);
  });

  it('결투 1을 이긴 뒤에는 위층 복도를 지나 결투장에 내려가고, 구간 끝의 출구에 닿는다', () => {
    // 기록관에게 말을 걸어 문이 열려 있고, 결투 1을 이겨 상대가 없다. 지금은 결투 1을 이기면 체험판이 끝나 출구까지 오지 않는다.
    const [recorder] = GI_SECTION.recorders;
    const [duel] = GI_SECTION.duels;
    const run = new Walker(
      { ...GI_SECTION, spawn: { x: m(7400), y: m(-1889) - 0.5 } },
      { recorder: recorder.id, talkedTo: [recorder.id], duelsWon: [duel.id] },
    );
    expect(run.sim.duels).toEqual([]);
    expect(run.walk(1, 40, () => run.center.x >= GI_ARENA.left && run.center.y > GI_ARENA.floorY - 1)).toBe(true);
    // 다음 구간(승, 방 6)은 아직 없어서 옮기지 않고 알리기만 한다
    expect(run.walk(1, 20, () => run.sim.missingRoom !== null)).toBe(true);
    expect(run.sim.missingRoom).toBe(6);
    expect(run.sim.drainEvents()).toContain('no-room');
    expect(run.sim.state.room).toBe(5);
  });
});

type Box = { left: number; right: number; top: number };
const box = (left: number, right: number, top: number): Box => ({ left: m(left), right: m(right), top: m(top) });

/**
 * 세로 통로의 길. 등이 달린 방 바닥 왼쪽 끝에서 구멍 위의 임시 발판으로 뛰어 계단 둘과 긴 발판을 지나, 두 줄 사다리를 번갈아 오르고,
 * 디자인 담당의 발판 둘을 거쳐 위층 복도 입구에 선다.
 */
const SHAFT_ROUTE = [
  box(7376, 7556, 620),
  box(7616, 7916, 474),
  box(7136, 7406, 342),
  box(5686, 6926, 206),
  ...[79, -48, -176, -303, -430, -557, -684, -812, -939, -1066, -1193, -1320].map((top, i) =>
    i % 2 === 0 ? box(7136, 7496, top) : box(6566, 6926, top),
  ),
  box(6002, 6539, -1460),
  box(6749, 7149, -1609),
  box(6002, 6539, -1749),
  box(6749, 7636, -1889),
];

/**
 * 등이 달린 방 바닥의 왼쪽(구멍 앞)에서 세로 통로를 올라 위층 복도 입구에 선다. 구멍 위의 임시 발판으로는 바닥 끝(7226) 0.3m 앞에서
 * 뛰고(오르는 폭 1.7m), 그 발판에서 둘째 계단으로는 발판 왼쪽 끝에서 0.3m 안에서 뛴다(계단 밑으로 들어가면 머리가 걸린다, 폭 0.6m).
 * 둘째 계단에서 첫째 계단으로는 0.4m 일찍 뛴다. 계단 끝에서 뛰면 첫째 계단의 왼쪽 끝에 내려앉아, 긴 발판으로 도움닫기 없이 뛰게 된다.
 */
function climbShaft(run: Walker): void {
  climbRoute(run, SHAFT_ROUTE, m(7226) - 0.3, { 1: m(7376) + 0.3, 2: m(7616) + 0.4 });
}

/** 아래 그림의 바닥에서 턱으로 오르는 길. 폐품 방 쪽 임시 발판 7개를 두 줄로 번갈아 올라 턱의 왼쪽 끝에 선다. */
const LOWER_TO_LEDGE = [
  box(6510, 6748, 3684), box(5940, 6300, 3544), box(6510, 6870, 3403), box(5940, 6300, 3263),
  box(6510, 6870, 3122), box(5940, 6300, 2981), box(6510, 6748, 2841), box(6768, 7470, 2700),
];

/** 아래 그림의 계단 윗부분(8115~8215)에서 구멍 안의 두 줄 발판 9개를 올라 등이 달린 방 바닥의 오른쪽에 서는 길 */
const HOLE_UP = [
  box(7716, 7990, 2067), box(7146, 7506, 1920), box(7716, 8076, 1772), box(7146, 7506, 1624), box(7716, 8076, 1477),
  box(7146, 7506, 1329), box(7716, 8076, 1181), box(7236, 7506, 1034), box(7716, 7946, 886),
  box(7956, 8459, 738),
];

/** 위층 왼쪽 끝 방의 바닥에서 두 줄 발판 6개를 올라 받침대(그림)에 서는 길. 받침대에서 지붕까지는 비탈을 걸어 오른다. */
const FAR_WEST_UP = [
  box(430, 790, -2350), box(1000, 1340, -2485), box(430, 790, -2620), box(1000, 1340, -2755), box(430, 790, -2890),
  box(1000, 1340, -3025), box(1550, 2450, -3160),
];

/**
 * route의 발판을 차례로 한 번씩 뛰어 옮기고, 발판마다 내려앉았는지 본다. 첫 도약은 firstJumpAt에서 뛰고, 나머지는 다음 발판 쪽
 * 끝에서 edge(기본 0.2m) 앞(몸통 중심)에서 뛴다. jumpAt에 도약 번호를 주면 그 도약은 그 자리에서 뛴다. 뛰기 전에 몇 스텝 서서 내려앉는다.
 * 앞 도약의 탄력으로 뛸 자리를 이미 지나 내려앉았으면, 사람이 하듯 0.4m 물러섰다가 도움닫기해서 뛴다(정한 자리에서 뛰는 도약은 빼고).
 * 도약마다 먼저 멈춰 선다. 2026-12-02에 몸 치수를 걷기 프레임에 맞추자 내려앉는 자리가 달라져, 세로 통로의 둘째 계단에 내려앉아
 * 오른쪽으로 미끄러지는 채로 왼쪽 첫째 계단으로 뛰다가 떨어졌다. 멈춰 서서 뛰면 그 칸의 뛸 수 있는 폭은 예전 몸과 같다.
 */
function climbRoute(run: Walker, route: readonly Box[], firstJumpAt: number, jumpAt: Record<number, number> = {}, edge = 0.2): void {
  run.input.moveX = 0;
  for (let i = 0; i < 30; i += 1) run.sim.step(run.input);
  let from: Box | null = null;
  for (const [i, to] of route.entries()) {
    const toward = (to.left + to.right) / 2;
    const dir = (from ? (from.left + from.right) / 2 : run.center.x) < toward ? 1 : -1;
    const at = jumpAt[i] ?? (from === null ? firstJumpAt : dir > 0 ? from.right - edge : from.left + edge);
    if (from !== null) run.walk(0, 1, () => Math.abs(run.sim.tori.velocity.x) < 0.05);
    if (from !== null && jumpAt[i] === undefined) {
      const back = at - dir * 0.4;
      if ((run.center.x - back) * dir > 0) run.walk(-dir, 1, () => (run.center.x - back) * dir <= 0);
    }
    expect({ step: i, landed: hop(run, to, at, dir) }).toEqual({ step: i, landed: true });
    from = to;
  }
}

/**
 * 세로 통로 위쪽의 길(묶음 가-2b 1부). 위층 복도 입구(159:67)에서 임시 발판, 디자인 담당의 발판 159:69, 임시 발판 둘을 지나
 * 왼쪽 위 방의 바닥(띠 159:74)에 선다.
 */
const WEST_ROUTE = [
  box(7297, 7636, -2020),
  box(6550, 7087, -2174),
  box(7297, 7636, -2313),
  box(6672, 7087, -2451),
  box(4835, 6672, -2590),
];

/** 위층 복도 입구에서 세로 통로 위쪽을 올라 왼쪽 위 방의 바닥에 선다. 첫 발판은 입구 바닥에서 발판 왼쪽 끝 1.4m 앞에서 뛴다(오르는 폭 1.2~1.6m). */
function climbWest(run: Walker): void {
  climbRoute(run, WEST_ROUTE, WEST_ROUTE[0].left - 1.4);
}

/** 사람이 점프를 누르는 자리. 서 있는 발판의 끝에서 이만큼(m) 앞이다. 0은 끝을 막 지난 순간이다(떨어진 뒤 0.1초 동안 점프를 받아 준다). */
const LEADS = [0, 0.15, 0.3];

/**
 * route의 발판을 사람이 하듯 차례로 뛰어 옮긴다. 다음 발판 쪽 방향 키를 누른 채 서 있는 발판의 끝 lead 앞에 오거나 벽에 막히면
 * 점프를 누른다. release가 참이면 다음 발판 위에 오면 키를 놓고, 거짓이면 키를 놓지 않는다. 내려앉은 자리가 이미 끝에서 lead 안이면
 * 끝까지 달려가서 뛴다. 점프는 다음 발판 쪽으로 움직이는 중에만 누른다(돌아서는 중에는 누르지 않는다). 내려앉으면 멈춰 서기를 기다리지
 * 않고 곧바로 그다음 발판 쪽 키를 누른다. 물러서서 도움닫기하지 않는다. 예전 가감속에서는 키를 놓지 않고 4m/s로 내려앉은 뒤 돌아서면
 * 감속(7m/s²) 때문에 1.1m 넘게 미끄러져서, 지그재그 발판은 폭을 2.4m로 둔다(2026-12-03, known-issues 50번). 가감속을 뺀 기본값(묶음 아)에서는
 * 미끄러지지 않지만, 설정(move.instant)을 끄면 다시 미끄러지므로 폭은 그대로 둔다.
 */
function runRoute(run: Walker, route: readonly Box[], lead: number, release = true): void {
  for (let i = 1; i < route.length; i += 1) {
    const from = route[i - 1];
    const to = route[i];
    const dir = to.left + to.right > from.left + from.right ? 1 : -1;
    const edge = dir > 0 ? from.right : from.left;
    // 내려앉은 자리가 이미 끝에서 lead 안이면 끝까지 달려가서 뛴다
    const jumpAt = (run.center.x - (edge - dir * lead)) * dir >= 0 ? edge : edge - dir * lead;
    expect({ lead, release, step: i, landed: leap(run, to, jumpAt, dir, release) }).toEqual({ lead, release, step: i, landed: true });
  }
}

/** 방향 키를 누른 채 다음 발판 쪽으로 움직이며 jumpAt을 지나거나, 벽에 막히면 뛴다. to 위에 오면 키를 놓고, 내려앉으면 참이다. */
function leap(run: Walker, to: Box, jumpAt: number, dir: number, release = true): boolean {
  let jumped = false;
  let stuck = 0;
  let still = 0;
  let last = run.center;
  for (let i = 0; i < Math.round(4 / FIXED_DT); i += 1) {
    const p = run.center;
    run.input.moveX = release && jumped && p.x > to.left && p.x < to.right && p.y < to.top ? 0 : dir;
    stuck = Math.abs(p.x - last.x) < 1e-4 ? stuck + 1 : 0;
    last = p;
    const toward = run.sim.tori.velocity.x * dir > 0;
    if (!jumped && ((toward && (p.x - jumpAt) * dir >= 0) || stuck > 3)) {
      run.input.pressed.jump = true;
      jumped = true;
    }
    run.sim.step(run.input);
    const q = run.center;
    const on = q.x > to.left && q.x < to.right && q.y < to.top && q.y > to.top - 1;
    still = jumped && on && run.sim.tori.grounded ? still + 1 : 0;
    // 키를 놓지 않으면 같은 쪽으로 이어 뛰는 발판에 내려앉자마자 끝을 지나기도 하므로, 한 스텝만 디뎌도 내려앉은 것으로 본다
    if (still > (release ? 2 : 0)) return true;
  }
  return false;
}

/**
 * start에서 dir 쪽으로 달려 몸통 중심이 각 자리를 지날 때 뛰어 보고(from에서 to까지 0.05m 간격), to에 내려앉은 자리의 수에 0.05m를 곱해 돌려준다.
 * 막히면 그 자리에서 뛴다. 자리마다 새로 시작한다.
 */
function jumpWindow(start: Point, to: Box, dir: number, from: number, until: number): number {
  let count = 0;
  for (let x = from; (until - x) * dir >= 0; x += dir * 0.05) {
    const run = new Walker({ ...GI_SECTION, spawn: start });
    run.walk(0, 40 * FIXED_DT, () => false);
    if (leap(run, to, x, dir)) count += 1;
  }
  return count * 0.05;
}

/**
 * dir 쪽으로 걷다가 막혀 서면 뛴다. 사람이 방향 키를 누른 채 막힐 때마다 점프 키를 누르는 것과 같다.
 * until이 seconds 안에 참이 되면 참이다.
 */
function walkJumping(run: Walker, dir: number, seconds: number, until: () => boolean): boolean {
  let last = run.center;
  let stuck = 0;
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
    run.input.moveX = dir;
    if (stuck > 10) {
      run.input.pressed.jump = true;
      stuck = 0;
    }
    run.sim.step(run.input);
    const p = run.center;
    stuck = Math.abs(p.x - last.x) < 1e-3 ? stuck + 1 : 0;
    last = p;
    if (until()) return true;
  }
  return false;
}

/**
 * 다음 발판 to로 한 번 뛰어 옮긴다. dir 쪽으로 걷다가 몸통 중심이 jumpAt을 지나거나 벽에 막히면 뛰고, 내려앉으면 손을 뗀다.
 * 발판 위에 멈춰 서면 참이다.
 */
function hop(run: Walker, to: { left: number; right: number; top: number }, jumpAt: number, dir: number): boolean {
  let jumped = false;
  let still = 0;
  let stuck = 0;
  let last = run.center;
  for (let i = 0; i < Math.round(4 / FIXED_DT); i += 1) {
    const p = run.center;
    const over = p.x > to.left && p.x < to.right && p.y < to.top;
    run.input.moveX = jumped && over ? 0 : dir;
    stuck = !jumped && Math.abs(p.x - last.x) < 1e-4 ? stuck + 1 : 0;
    if (!jumped && ((dir > 0 ? p.x >= jumpAt : p.x <= jumpAt) || stuck > 20)) {
      run.input.pressed.jump = true;
      jumped = true;
    }
    last = p;
    run.sim.step(run.input);
    const q = run.center;
    still = jumped && over && Math.abs(q.y - p.y) < 1e-4 ? still + 1 : 0;
    if (still > 5) return true;
  }
  return false;
}
