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

  it('정해 둔 입력으로 가운데 복도 셋을 지나 등이 달린 방의 계단 앞에 닿는다', () => {
    const run = new Walker({ ...GI_SECTION, spawn: { x: m(-1554), y: m(669) - 0.5 } });
    // 계단의 첫 턱(8126)에는 머리가 먼저 닿아 몸통 중심이 턱 앞 0.78m에서 멈춘다
    expect(run.walk(1, 30, () => run.center.x >= m(7950))).toBe(true);
    expect(run.center.y).toBeLessThan(m(738));
    expect(run.center.y).toBeGreaterThan(m(738) - 1);
  });

  it('정해 둔 입력으로 세로 통로를 올라 위층 복도에 닿는다', () => {
    const run = new Walker({ ...GI_SECTION, spawn: { x: m(7900), y: m(738) - 0.5 } });
    climbShaft(run);
  });

  it('정해 둔 입력으로 세로 통로 위쪽의 발판을 올라 왼쪽 위 방에 들어가, 그림의 계단으로 지붕 끝까지 가고 위층 복도로 돌아온다', () => {
    const run = new Walker({ ...GI_SECTION, spawn: { x: m(7000), y: m(-1889) - 0.5 } });
    climbWest(run);
    // 바닥에서 왼쪽으로 걸으며 막힐 때마다 뛰어 계단을 오르고, 지붕의 왼쪽 끝에서 왼쪽 방의 건물 벽에 막힌다
    expect(walkJumping(run, -1, 20, () => run.center.x < m(3300))).toBe(true);
    expect(run.center.y).toBeLessThan(m(-3238));
    expect(walkJumping(run, -1, 3, () => run.center.x < m(3150))).toBe(false);
    // 오른쪽으로 걸으면 계단을 내려와 띠 끝에서 임시 발판으로 내려서고, 위층 복도 바닥에 닿는다
    expect(walkJumping(run, 1, 30, () => run.center.x > m(8000))).toBe(true);
    expect(run.center.y).toBeLessThan(m(-1889));
    expect(run.center.y).toBeGreaterThan(m(-1889) - 1);
  });

  it('왼쪽 위 방과 세로 통로 위쪽의 어느 발판에서도 오른쪽으로 걸으면 위층 복도로 돌아온다', () => {
    // 지붕, 계단, 바닥, 띠 끝, 임시 발판 셋, 159:69(띠 밑과 그 오른쪽)
    const spots = [
      [3300, -3238], [4030, -3130], [4400, -2974], [4600, -2848], [5500, -2590], [6600, -2590],
      [6900, -2451], [7450, -2313], [6600, -2174], [6950, -2174], [7450, -2070],
    ];
    for (const [x, top] of spots) {
      const run = new Walker({ ...GI_SECTION, spawn: { x: m(x), y: m(top) - 0.5 } });
      const back = walkJumping(run, 1, 30, () => run.center.x > m(8000));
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
    // 마을과 가운데 복도 셋을 지나 등이 달린 방의 계단 앞까지 걷고, 세로 통로를 올라 위층 복도 입구에 선다
    expect(run.walk(1, 60, () => run.center.x >= m(7950))).toBe(true);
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

const box = (left: number, right: number, top: number) => ({ left: m(left), right: m(right), top: m(top) });

/**
 * 세로 통로의 길. 오른쪽 끝 턱에 올라 계단 셋과 긴 발판을 지나, 두 줄 사다리를 번갈아 오르고,
 * 디자인 담당의 발판 둘을 거쳐 위층 복도 입구에 선다.
 */
const SHAFT_ROUTE = [
  box(8126, 8459, 606),
  box(7616, 7916, 474),
  box(7136, 7406, 342),
  box(5686, 6926, 206),
  ...[79, -48, -176, -303, -430, -557, -684, -812, -939, -1066, -1193, -1320].map((top, i) =>
    i % 2 === 0 ? box(7136, 7496, top) : box(6566, 6926, top),
  ),
  box(6002, 6539, -1460),
  box(6749, 7049, -1609),
  box(6002, 6539, -1749),
  box(6749, 7636, -1889),
];

/** 등이 달린 방의 바닥(계단 앞)에서 세로 통로를 올라 위층 복도 입구에 선다. 발판마다 내려앉았는지 본다. */
function climbShaft(run: Walker): void {
  let from = { left: m(5076), right: m(8459), top: m(738) };
  for (const [i, to] of SHAFT_ROUTE.entries()) {
    const dir = to.left + to.right > from.left + from.right ? 1 : -1;
    // 다음 발판 쪽 끝에서 0.2m 앞(몸통 중심)에서 뛴다. 처음 턱은 바닥에서 턱 앞 0.9m에서 뛴다.
    const jumpAt = i === 0 ? to.left - 0.9 : dir > 0 ? from.right - 0.2 : from.left + 0.2;
    expect({ step: i, landed: hop(run, to, jumpAt, dir) }).toEqual({ step: i, landed: true });
    from = to;
  }
}

/**
 * 세로 통로 위쪽의 길(묶음 가-2b 1부). 위층 복도 입구(159:67)에서 임시 발판, 디자인 담당의 발판 159:69, 임시 발판 둘을 지나
 * 왼쪽 위 방의 바닥(띠 159:74)에 선다.
 */
const WEST_ROUTE = [
  box(7297, 7636, -2070),
  box(6550, 7087, -2174),
  box(7297, 7636, -2313),
  box(6672, 7087, -2451),
  box(4835, 6672, -2590),
];

/** 위층 복도 입구에서 세로 통로 위쪽을 올라 왼쪽 위 방의 바닥에 선다. 발판마다 내려앉았는지 본다. */
function climbWest(run: Walker): void {
  let from = box(6749, 7636, -1889);
  for (const [i, to] of WEST_ROUTE.entries()) {
    const dir = to.left + to.right > from.left + from.right ? 1 : -1;
    // 첫 발판은 입구 바닥에서 발판 왼쪽 끝 1.4m 앞에서 뛴다(오르는 폭 1.2~1.6m). 그 뒤로는 다음 발판 쪽 끝에서 0.2m 앞에서 뛴다.
    const jumpAt = i === 0 ? to.left - 1.4 : dir > 0 ? from.right - 0.2 : from.left + 0.2;
    expect({ step: `west ${i}`, landed: hop(run, to, jumpAt, dir) }).toEqual({ step: `west ${i}`, landed: true });
    from = to;
  }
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
