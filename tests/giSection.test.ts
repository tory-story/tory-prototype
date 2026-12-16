import RAPIER from '@dimforge/rapier2d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT, VIEW_FIT, VIEW_HEIGHT } from '../src/config/defaults';
import { DIALOGUES } from '../src/config/dialogue';
import { initPhysics, toMeters } from '../src/physics/world';
import { GI_ARENA, GI_LOOP, GI_SECTION, THORN_4 } from '../src/rooms/giSection';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { duelHold } from '../src/view/camera';
import { mendBridge } from './mendBridge';

beforeAll(() => initPhysics());

// 기 구간(방 5, PLAN 10절 묶음 가-1과 가-2a). 좌표는 피그마 px을 150으로 나눈 미터다.
const m = (px: number): number => px / 150;

/**
 * #4의 인물에게 말을 걸어 문을 열고, #3의 덩굴 벽을 꼬리로 쳐서 연 상태(묶음 너). 문 왼쪽에서 시작해 길만 보는 테스트가 문과 벽에
 * 막히지 않게 한다(known-issues 72번). 벽을 실제로 쳐서 여는 것은 아래 "시작 자리에서 결투장까지"의 경로 테스트가 본다.
 */
const DOOR_OPEN: Partial<GameState> = { talkedTo: ['scene-4-boss'], wallsOpened: ['scene-3-wall', THORN_4] };

/**
 * #2와 #7의 덫, #2와 #9의 바위, #9의 덩굴을 쏘는 장치, #5와 #7의 경비 몬스터를 뺀 기 구간. 그 자리를 지나는 경로 테스트는 길만 보므로
 * 이것을 쓴다(known-issues 72번). 덫과 바위를 겪으며 처음부터 #4까지 가는 경로와 #9를 지나는 경로는 tests/hazards.test.ts가,
 * 경비 몬스터를 쓰러뜨리고 지나가는 경로는 tests/guards.test.ts가 본다. #3의 덩굴 벽은 남겨 두어, 처음부터 걷는 테스트가 쳐서 연다.
 */
// 무기로만 여는 문(#7 지붕의 줄기 벽, #9 끝의 밧줄 발, 2026-12-15)도 뺀다. 문은 tests/weaponGates.test.ts가 본다
const PATH_ONLY: RoomData = { ...mendBridge(GI_SECTION), traps: [], boulders: [], launchers: [], rockDrops: [], guards: [], pits: [], vineWalls: (GI_SECTION.vineWalls ?? []).filter(({ opensWith }) => !opensWith) };

/**
 * #8의 첫 전투와 #9 입구의 열쇠 문을 뺀 기 구간(묶음 파). 위층 왼쪽 끝 방과 위층 복도에서 길만 보는 테스트가 이것을 쓴다(known-issues 72번).
 * 결투가 시작되면 #8의 임시 발판이 사라지고, 열쇠 문은 열쇠 없이는 막혀 있어서다. 싸움과 문을 겪으며 가는 경로는 아래 "첫 전투와 열쇠"가 본다.
 * 경비 몬스터도 뺀다(묶음 거). #7의 덫과 #9의 바위, 덩굴을 쏘는 장치도 뺀다(묶음 너, tests/hazards.test.ts가 본다).
 */
// 무기로만 여는 문(2026-12-15)도 뺀다. 문은 tests/weaponGates.test.ts가 본다
const WAY: RoomData = { ...mendBridge(GI_SECTION), duels: [], keyDoors: [], guards: [], traps: [], boulders: [], launchers: [], rockDrops: [], pits: [], vineWalls: (GI_SECTION.vineWalls ?? []).filter(({ opensWith }) => !opensWith) };

/** 결투장 윗단의 오른쪽 끝. 여기서 결투장 바닥으로 2.9m 내려선다. */
const STEP_EDGE = m(15317);

/** 식별자로 찾은 대화하는 인물 */
function talker(id: string): RoomData['talkers'][number] {
  const found = GI_SECTION.talkers.find((each) => each.id === id);
  if (!found) throw new Error(`no talker ${id}`);
  return found;
}

class Walker {
  readonly sim: Simulation;
  readonly input = createInputState();

  constructor(roomData: RoomData, initial: Partial<GameState> = {}) {
    this.sim = new Simulation(cloneConfig(DEFAULTS), roomData, 'B', initial);
  }

  /** E를 한 번 누른다. 인물 앞이면 말을 건다. 대사는 넘기지 않는다(nextLine). */
  talk(): void {
    this.input.pressed.interact = true;
    this.sim.step(this.input);
  }

  /** 대사를 넘길 수 있을 때까지(talk.lineHoldSeconds) 기다렸다가 Space나 Enter를 한 번 눌러 다음 줄로 넘긴다. 마지막 줄이면 닫힌다. */
  nextLine(): void {
    for (let i = 0; i < Math.round(2 / FIXED_DT) && this.sim.dialogue && !this.sim.lineReady; i += 1) this.sim.step(this.input);
    this.input.pressed.nextLine = true;
    this.sim.step(this.input);
  }

  /** 싸움 전 대사(#8 첫 전투 상대의 한 줄, 2026-12-15)가 뜰 때까지 서 있다가 닫는다. 대사를 닫아야 싸움이 시작된다 */
  closeIntro(): void {
    this.walk(0, 1, () => this.sim.dialogue !== null);
    expect(this.sim.dialogue).not.toBeNull();
    this.closeLines();
  }

  /** 대사가 닫힐 때까지 한 줄씩 넘긴다 */
  closeLines(): void {
    for (let i = 0; i < 10 && this.sim.dialogue; i += 1) this.nextLine();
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

  /**
   * walk와 같은데, 땅에 선 채 0.2초 동안 0.1m도 나아가지 못하면 뛴다(#1의 턱, 묶음 레-2). 넘지 못하는 문과 벽 앞에서는 제자리에서 뛰기만 한다.
   */
  hop(dir: number, seconds: number, until: () => boolean): boolean {
    this.input.moveX = dir;
    let mark = this.center.x;
    let since = 0;
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
      this.input.held.jump = false;
      since += 1;
      if (Math.abs(this.center.x - mark) > 0.1) {
        mark = this.center.x;
        since = 0;
      } else if (since > Math.round(0.2 / FIXED_DT) && this.sim.tori.grounded) {
        this.input.pressed.jump = true;
        this.input.held.jump = true;
        since = 0;
      }
      this.sim.step(this.input);
      if (until()) return true;
    }
    return false;
  }

  /**
   * 오른쪽으로 걸어 #3의 덩굴 벽 앞에 서서, 열릴 때까지 0.25초마다 꼬리 공격을 누른다(묶음 너). 열었으면 참이다.
   * 벽에 막히면 몸통 중심이 벽면에서 0.71m 앞에 선다. 벽 앞에 다가서지 못하거나 seconds 안에 열리지 않으면 거짓이다.
   */
  openWall(seconds = 30): boolean {
    const wall = this.sim.breakables.walls.find(({ data }) => data.id === 'scene-3-wall');
    if (!wall) return false;
    const face = wall.data.x - wall.data.width / 2;
    if (!this.hop(1, seconds, () => this.center.x >= face - 0.8)) return false;
    this.input.moveX = 0;
    for (let i = 0; i < Math.round(10 / FIXED_DT); i += 1) {
      this.input.pressed.attack = i % 15 === 0;
      this.sim.step(this.input);
      if (!wall.closed) return true;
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

  it('장면 열 개가 모두 들어서는 자리를 갖고, 그 자리가 땅 위 0.1m 안이다', () => {
    const scenes = GI_SECTION.scenes ?? [];
    expect(scenes.length).toBe(10);
    for (const { number, entry } of scenes) {
      // 들어서는 자리는 발밑이다. 0.5m 위에서 아래로 쏜다.
      const off = Math.abs(rayToTerrain(colliders(), { x: entry.x, y: entry.y - 0.5 }, down, 2) - 0.5);
      expect({ number, onGround: off <= 0.1 }).toEqual({ number, onGround: true });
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
    const run = new Walker(PATH_ONLY);
    expect(run.hop(1, 30, () => run.center.x >= m(-1600))).toBe(true);
    // 오르막 끝(피그마 690)과 다리 복도 바닥(669) 높이에 서 있다
    expect(run.center.y).toBeLessThan(m(690));
  });

  it('정해 둔 입력으로 가운데 복도 셋을 지나 등이 달린 방 바닥의 오른쪽 끝에 닿는다. 바닥의 구멍은 2026-12-12에 메워 떨어지지 않는다', () => {
    const run = new Walker({ ...WAY, spawn: { x: m(-1554), y: m(669) - 0.5 } }, DOOR_OPEN);
    // 메운 자리(7200~8000)와 그 둘레를 지나는 동안 몸이 가장 낮았던 높이
    let lowest = -Infinity;
    const reached = run.walk(1, 40, () => {
      if (run.center.x > m(7100)) lowest = Math.max(lowest, run.center.y);
      // 오른쪽 끝의 바위(8352)에 코가 닿으면 몸통 중심은 8245다
      return run.center.x >= m(8240);
    });
    expect(reached).toBe(true);
    expect(run.center.y).toBeLessThan(m(738));
    expect(run.center.y).toBeGreaterThan(m(738) - 1);
    expect(lowest).toBeLessThan(m(738));
  });

  it('정해 둔 입력으로 임시 계단과 긴 발판, 세로 통로를 올라 위층 복도에 닿는다', () => {
    const run = new Walker({ ...WAY, spawn: { x: m(4200), y: m(719) - 0.5 } });
    climbShaft(run);
  });

  // 사람이 하듯 지나간다(2026-12-03). 위 테스트들은 뛰기 전에 멈춰 서고 물러서서 도움닫기하지만, 사람은 방향 키를 누른 채 달리다가
  // 발판 끝이 가까워지거나 벽에 막히면 점프를 누른다(known-issues 50번).
  // 점프를 누르는 자리(발판 끝에서 LEADS만큼 앞)와 다음 발판 위에서 키를 놓는지를 바꿔 가며 모두 지나가야 한다.
  // 이어진 바닥 위에 떠 있는 첫 발판(임시 계단의 첫 칸, 사다리의 첫 칸)은 끝에서 뛰는 자리가 아니라서, 발판의 가까운 끝 1.5m 앞에서 뛰고
  // 뛸 수 있는 자리의 폭을 따로 잰다.
  it('임시 계단 둘을 뛰어 긴 발판에 오른다: 방향 키를 누른 채 발판 끝 가까이에서 뛰기만 한다', () => {
    for (const lead of LEADS) {
      for (const release of [true, false]) {
        const run = new Walker({ ...WAY, spawn: { x: m(3900), y: m(719) - 0.5 } }, DOOR_OPEN);
        expect({ lead, release, first: leap(run, SHAFT_ROUTE[0], SHAFT_ROUTE[0].left - 1.5, 1, release) }).toEqual({ lead, release, first: true });
        runRoute(run, SHAFT_ROUTE.slice(0, 3), lead, release);
      }
    }
  });

  // 세로 통로의 리프트(새 계획 7.4, 10절 5단계). 지그재그 판 대신 리프트 하나로 긴 발판에서 위층 복도 입구 층까지 오른다.
  it('세로 통로에는 지그재그 판이 없고, 긴 발판과 입구 층 사이에는 리프트만 있다', () => {
    const between = GI_SECTION.terrain.filter(({ points }) => {
      const xs = points.map(({ x }) => x);
      const top = Math.min(...points.map(({ y }) => y));
      return Math.max(...xs) > m(6002) && Math.min(...xs) < m(7636) && top > m(-1889) + 0.05 && top < m(206) - 0.05;
    });
    // 남는 것은 디자인 담당의 발판 159:68 하나다
    expect(between.map(({ look }) => look)).toEqual(['picture']);
    expect(LIFT.left).toBeGreaterThan(m(6539));
    expect(LIFT.right).toBeLessThan(m(6922));
  });

  it('긴 발판에서 리프트에 서면 입구 층까지 오르고, 오르는 동안 토리는 판 위에 선 채 함께 오른다', () => {
    const run = new Walker({ ...WAY, spawn: { x: m(6200), y: m(206) - 0.5 } });
    const lift = run.sim.lifts.items[0];
    expect(lift.top).toBeCloseTo(LIFT.low, 6);
    expect(walkTo(run, (LIFT.left + LIFT.right) / 2)).toBe(true);
    // 올라선 뒤 lift.departSeconds를 기다렸다가 떠나고, 가는 동안 발은 판 윗면에서 0.03m 안에 있다
    let steps = 0;
    let worst = 0;
    let left = false;
    for (let i = 0; i < Math.round(10 / FIXED_DT) && (steps === 0 || lift.moving); i += 1) {
      run.sim.step(run.input);
      if (!lift.moving) continue;
      steps += 1;
      const feet = run.sim.tori.position.y + run.sim.tori.standDistance;
      worst = Math.max(worst, Math.abs(feet - lift.top));
      left ||= !run.sim.tori.grounded;
    }
    expect(lift.top).toBeCloseTo(LIFT.high, 6);
    expect({ worst: worst < 0.03, left }).toEqual({ worst: true, left: false });
    // 빠르기 3m/s로 13.97m를 가는 데 걸리는 시간(약 4.7초)에 출발과 멈춤의 부드러움을 더한 만큼이다
    const seconds = steps * FIXED_DT;
    expect(seconds).toBeGreaterThan((LIFT.low - LIFT.high) / DEFAULTS.lift.speed);
    expect(seconds).toBeLessThan((LIFT.low - LIFT.high) / DEFAULTS.lift.speed + DEFAULTS.lift.easeSeconds * 2);
    // 입구 층에 닿은 채 위에 서 있으면 다시 떠나지 않는다
    run.walk(0, 2, () => false);
    expect(lift.top).toBeCloseTo(LIFT.high, 6);
    expect(walkTo(run, ENTRANCE_X)).toBe(true);
    expect(run.center.y).toBeLessThan(m(-1889));
    expect(run.center.y).toBeGreaterThan(m(-1889) - 1);
  });

  it('리프트로 오르내리는 동안 그림이 재는 바닥은 프레임마다 그려진 발과 판의 높이에 있다(덜덜 떨리지 않는다)', () => {
    // 144Hz 화면처럼 고정 스텝보다 짧은 프레임으로 진행해, 스텝 사이로 보간한 그림의 자리에서 잰다(known-issues 124번).
    // 리프트를 모두 잰다. 처음 자리에서 올라서 반대쪽 끝까지 가고, 그 끝의 승강장(off)으로 내렸다가 다시 올라서 돌아온다.
    // 뚜껑을 밀고 위층으로 오르는 승강기는 위로만 나르므로 오르는 쪽만 잰다(off가 없다). 판 끝에 서서 구멍 안쪽으로 옮겨지며 오르는 것(from)도 잰다.
    // 큰 방 고리의 리프트는 승강장이 가까워 걸어 올라선 토리가 멈춰 서는 자세를 다 잡기 전에 떠난다. 걸음을 멈춘 뒤 0.3초 동안은
    // 그 자세 때문에 발이 판에서 1px 안쪽으로 벌어졌다가 매끄럽게 붙으므로, 그동안은 프레임 사이에 벌어진 폭이 튀지 않는지만 잰다
    const deck = box(...GI_LOOP.deck);
    const lid = liftOf('scene-4-lid-lift');
    const lifts: { lift: typeof LIFT; off?: number; from?: number }[] = [
      { lift: LIFT, off: ENTRANCE_X },
      { lift: liftOf('scene-8-lift'), off: liftOf('scene-8-lift').right + 0.8 },
      { lift: liftOf('scene-4-lift'), off: deck.left + 0.5 },
      { lift: lid },
      { lift: lid, from: lid.left + 0.05 },
    ];
    const settle = Math.round(144 * 0.3);
    for (const { lift: data, off, from = (data.left + data.right) / 2 } of lifts) {
      const run = new Walker({ ...WAY, spawn: { x: from, y: data[data.start] - 0.6 } }, DOOR_OPEN);
      const lift = liftIn(run, data.id);
      const ride = (data.low - data.high) / DEFAULTS.lift.speed;
      const half = Math.ceil(144 * (ride + 2.5));
      let frames = 0;
      let worst = 0;
      let jump = 0;
      let last: number | null = null;
      const ways = off === undefined ? 1 : 2;
      for (let i = 0; i < half * ways; i += 1) {
        run.sim.advance(1 / 144, run.input);
        if (i === half && off !== undefined) {
          expect({ id: data.id, off: walkTo(run, off) }).toEqual({ id: data.id, off: true });
          expect({ id: data.id, on: walkTo(run, (data.left + data.right) / 2) }).toEqual({ id: data.id, on: true });
          last = null;
        }
        // 걸어서 내렸다 오르는 동안은 고정 스텝(sim.step)으로 진행해 보간할 앞 자리가 없으므로, 다시 프레임으로 진행하는 첫 프레임은 재지 않는다
        if (!lift.moving || i === half) continue;
        // 위층 바닥까지 오르는 승강기는 끝의 3cm에서 발이 바닥(뚜껑)에 먼저 닿는다. 판이 세 스텝 뒤에 따라와 같은 높이에 선다
        if (data.upOnly && lift.top - data.high < 0.03) continue;
        const { torso } = run.sim.toriLook();
        const feet = torso.y + run.sim.tori.standDistance;
        const plate = run.sim.poseOf(lift.body).y - data.thickness / 2;
        const ground = run.sim.groundUnderTori(torso.x, torso.y, 2);
        frames += 1;
        if (last !== null) jump = Math.max(jump, Math.abs(plate - feet - last));
        last = plate - feet;
        if (i > half && i <= half + settle) continue;
        worst = Math.max(worst, Math.abs((ground ?? Infinity) - feet), Math.abs(plate - feet));
      }
      expect({ id: data.id, rode: frames > 144 * ride * ways * 0.9 }).toEqual({ id: data.id, rode: true });
      expect({ id: data.id, still: worst < 0.002, steady: jump < 0.002 }).toEqual({ id: data.id, still: true, steady: true });
    }
  });

  it('입구 층의 승강장에 서면 리프트가 올라오고, 올라서면 긴 발판으로 내려간다', () => {
    const run = new Walker({ ...WAY, spawn: { x: m(7000), y: m(-1889) - 0.5 } });
    const lift = run.sim.lifts.items[0];
    expect(waitForLift(run)).toBe(true);
    expect(lift.top).toBeCloseTo(LIFT.high, 6);
    expect(walkTo(run, (LIFT.left + LIFT.right) / 2)).toBe(true);
    expect(waitForLift(run)).toBe(true);
    expect(lift.top).toBeCloseTo(LIFT.low, 6);
    expect(run.sim.tori.grounded).toBe(true);
    expect(run.center.y).toBeLessThan(m(206));
    expect(run.center.y).toBeGreaterThan(m(206) - 1);
  });

  it('위에 있는 리프트를 긴 발판에서 부르면 선 자리로 내려오고, 토리는 긴 발판을 뚫고 떨어지지 않는다', () => {
    const high = { ...WAY, lifts: [{ ...LIFT, start: 'high' as const }] };
    // 판 바로 밑(판이 멈출 자리)과 승강장의 바깥쪽 끝에 서서 부른다
    for (const x of [(LIFT.left + LIFT.right) / 2, LIFT.left - DEFAULTS.lift.callReach + 0.1]) {
      const run = new Walker({ ...high, spawn: { x, y: m(206) - 0.5 } });
      const lift = run.sim.lifts.items[0];
      expect(lift.top).toBeCloseTo(LIFT.high, 6);
      let lowest = -Infinity;
      for (let i = 0; i < Math.round(8 / FIXED_DT) && lift.top < LIFT.low - 1e-6; i += 1) {
        run.sim.step(run.input);
        lowest = Math.max(lowest, run.center.y);
      }
      expect({ x, arrived: lift.top }).toEqual({ x, arrived: LIFT.low });
      run.walk(0, 0.3, () => false);
      expect({ x, fell: Math.max(lowest, run.center.y) > m(206) }).toEqual({ x, fell: false });
    }
  });

  it('임시 계단의 첫 칸으로 뛸 수 있는 자리가 양쪽에서 1.4m 넘게 넓다', () => {
    const [step] = SHAFT_ROUTE;
    expect(jumpWindow({ x: m(3900), y: m(719) - 0.5 }, step, 1, m(3910), step.left)).toBeGreaterThan(1.4);
    expect(jumpWindow({ x: m(5500), y: m(738) - 0.5 }, step, -1, m(5490), step.right)).toBeGreaterThan(1.4);
  });

  it('큰 기계가 있는 복도의 바닥에서 윗부분으로 오르는 첫 임시 발판으로 뛸 수 있는 자리가 양쪽에서 1.4m 넘게 넓다', () => {
    const rung = GIANT_UP[0];
    expect(jumpWindow({ x: m(1800), y: m(719) - 0.5 }, rung, 1, m(1810), rung.left)).toBeGreaterThan(1.4);
    expect(jumpWindow({ x: m(3500), y: m(719) - 0.5 }, rung, -1, m(3490), rung.right)).toBeGreaterThan(1.4);
  });

  it('큰 방에서 두 칸과 덤불 너머의 승강장에 올라 리프트로 윗부분까지 가고, 긴 판 끝의 승강기를 타면 뛰지 않고도 독니를 집고 뚜껑을 밀고 올라와 #7에 저장된다', () => {
    const lift = liftOf('scene-4-lift');
    const lidLift = liftOf('scene-4-lid-lift');
    for (const lead of LEADS) {
      for (const release of [true, false]) {
        const run = new Walker({ ...WAY, spawn: { x: m(1800), y: m(719) - 0.5 } }, { ...DOOR_OPEN, checkpoints: [2] });
        expect({ lead, release, first: leap(run, GIANT_UP[0], GIANT_UP[0].left - 1.5, 1, release) }).toEqual({ lead, release, first: true });
        runRoute(run, GIANT_UP, lead, release);
        // 승강장을 지나 리프트 가운데에 서면 윗부분까지 오른다
        expect(walkTo(run, (lift.left + lift.right) / 2)).toBe(true);
        expect(waitForLift(run, 10, lift.id)).toBe(true);
        expect({ lead, release, top: run.center.y < lift.high && run.center.y > lift.high - 1 }).toEqual({ lead, release, top: true });
        // 오른쪽의 긴 판으로 뛰어 건너고, 걸어서 승강기에 올라선다
        expect({ lead, release, deck: leap(run, LOOP_DECK, lift.right - lead, 1, release) }).toEqual({ lead, release, deck: true });
        expect(run.walk(1, 4, () => run.center.x >= lidLift.left + lead)).toBe(true);
        expect(run.sim.state).toMatchObject({ weaponsHeld: [], checkpoints: [2] });
        expect({ lead, release, up: waitForLift(run, 6, lidLift.id) }).toEqual({ lead, release, up: true });
        expect(run.sim.state).toMatchObject({ weaponsHeld: ['hidden'], checkpoints: [2, 7] });
        // 위층 바닥과 같은 높이에 서므로 그대로 걸어 나간다
        expect(Math.abs(run.center.y + run.sim.tori.standDistance - LID.top)).toBeLessThan(0.02);
        expect({ lead, release, out: run.walk(1, 1, () => run.center.x > LID.right + 0.3) }).toEqual({ lead, release, out: true });
        expect(Math.abs(run.center.y + run.sim.tori.standDistance - LID.top)).toBeLessThan(0.02);
      }
    }
  });

  it('뚜껑을 밀고 오르는 승강기는 판의 어느 끝에 서서 타도, 타고 가며 바깥으로 걸어도 구멍 둘레의 땅에 박히지 않고 독니를 집어 위층 바닥에 선다', () => {
    const { left, right, low, mouth, id } = liftOf('scene-4-lid-lift');
    const half = DEFAULTS.torso.footprint / 2;
    const hole = { left: mouth!.left + half, right: mouth!.right - half };
    for (const x of [left - 0.05, left + 0.2, (left + right) / 2, right - 0.2, right + 0.05]) {
      // push는 구멍에 들기 전 1.2m부터 그쪽으로 걷는다. 판 끝에서 떨어지지 않게 끝에 닿으면 멈춘다
      for (const push of [0, -1, 1]) {
        const run = new Walker({ ...WAY, spawn: { x, y: LOOP_DECK.top - 0.5 } }, DOOR_OPEN);
        const lift = liftIn(run, id);
        for (let i = 0; i < Math.round(6 / FIXED_DT) && !(lift.top === lift.data.high && !lift.moving); i += 1) {
          const near = lift.top < mouth!.y + 1.7;
          run.input.moveX = near && (push > 0 ? run.center.x < right : run.center.x > left) ? push : 0;
          run.sim.step(run.input);
          // 위층 바닥까지 0.2m쯤 남으면 바닥으로 발을 올려 먼저 걸어 나갈 수 있다
          if (lift.top < mouth!.y && lift.top > lift.data.high + 0.2 && run.sim.tori.grounded) {
            expect(run.center.x).toBeGreaterThan(hole.left - 0.08);
            expect(run.center.x).toBeLessThan(hole.right + 0.08);
          }
        }
        run.input.moveX = 0;
        run.walk(0, 0.2, () => false);
        const feet = run.center.y + run.sim.tori.standDistance;
        expect({ x, push, held: run.sim.state.weaponsHeld, up: Math.abs(feet - LID.top) < 0.02 }).toEqual({ x, push, held: ['hidden'], up: true });
        expect(low).toBeCloseTo(LOOP_DECK.top, 6);
      }
    }
  });

  it('위로만 나르는 승강기는 위에 닿은 뒤 다시 올라서도 내려가지 않고, 아래에 있을 때 위층의 뚜껑에 서도 올라오지 않는다', () => {
    const { left, right, low, high, id } = liftOf('scene-4-lid-lift');
    const middle = (left + right) / 2;
    const rider = new Walker({ ...WAY, spawn: { x: middle, y: LOOP_DECK.top - 0.5 } }, DOOR_OPEN);
    expect(waitForLift(rider, 6, id)).toBe(true);
    for (const x of [right + 1.2, middle]) {
      expect(walkTo(rider, x)).toBe(true);
      rider.walk(0, 1, () => false);
      expect(liftIn(rider, id).top).toBeCloseTo(high, 6);
    }
    const above = new Walker({ ...WAY, spawn: { x: middle, y: LID.top - 0.5 } }, DOOR_OPEN);
    above.walk(0, 3, () => false);
    expect(liftIn(above, id).top).toBeCloseTo(low, 6);
    expect(above.center.y).toBeLessThan(LID.top);
  });

  it('승강기를 타고 오르는 내내 점프를 눌러 독니 앞을 떠서 지나도 독니를 집고 위층 바닥에 선다', () => {
    const { left, right, id } = liftOf('scene-4-lid-lift');
    for (const beat of [34, 41, 47, 53, 60]) {
      const run = new Walker({ ...WAY, spawn: { x: (left + right) / 2, y: LOOP_DECK.top - 0.5 } }, DOOR_OPEN);
      run.walk(0, 0.8, () => liftIn(run, id).moving);
      for (let i = 0; i < Math.round(4 / FIXED_DT); i += 1) {
        run.input.pressed.jump = i % beat === 0;
        run.input.held.jump = i % beat < 20;
        run.sim.step(run.input);
      }
      run.input.held.jump = false;
      run.walk(0, 1, () => false);
      const feet = run.center.y + run.sim.tori.standDistance;
      expect({ beat, held: run.sim.state.weaponsHeld, up: Math.abs(feet - LID.top) < 0.02 }).toEqual({ beat, held: ['hidden'], up: true });
    }
  });

  it('승강기를 타고 오르는 동안 마구 걷고 뛰고 대시하고 쳐도 끼이거나 갇히지 않는다', () => {
    const lidLift = liftOf('scene-4-lid-lift');
    const middle = (lidLift.left + lidLift.right) / 2;
    let seed = 11;
    const roll = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let reached = 0;
    for (let round = 0; round < 24; round += 1) {
      const run = new Walker({ ...WAY, spawn: { x: middle, y: LOOP_DECK.top - 0.5 } }, DOOR_OPEN);
      run.walk(0, 0.4 + roll() * 2, () => false);
      for (let i = 0; i < Math.round(6 / FIXED_DT); i += 1) {
        if (roll() < 0.06) run.input.moveX = [-1, 0, 1][Math.floor(roll() * 3)];
        if (run.center.x < lidLift.left - 1) run.input.moveX = 1;
        if (run.center.x > lidLift.right + 0.5) run.input.moveX = -1;
        if (roll() < 0.02) run.input.pressed.jump = true;
        if (roll() < 0.01) run.input.pressed.dash = true;
        if (roll() < 0.02) run.input.pressed.attack = true;
        run.input.held.jump = roll() < 0.7;
        run.sim.step(run.input);
      }
      run.input.held.jump = false;
      // 어디에 있든 길을 이어 간다. 판에서 떨어졌으면 걸어가 다시 탄다
      const up = (): boolean => run.sim.tori.grounded && run.center.y < LID.top;
      for (let i = 0; i < 6 && !up(); i += 1) {
        run.walk(0, 1.2, () => false);
        if (run.center.y > LOOP_DECK.top + 1) break;
        walkTo(run, middle);
        waitForLift(run, 8, lidLift.id);
      }
      // 긴 판의 오른쪽 끝으로 걸어 나가면 아래층으로 떨어진다(길은 거기서 이어진다)
      const fell = run.center.y > LOOP_DECK.top + 1;
      if (up()) reached += 1;
      expect({ round, out: up() || fell }).toEqual({ round, out: true });
    }
    expect(reached).toBeGreaterThan(16);
  });

  it('뚜껑 위에서는 걷고 서고 E를 눌러도 밑의 독니가 집히지 않고, 독니를 집은 뒤에는 아무것도 놓여 있지 않다', () => {
    const run = new Walker({ ...WAY, spawn: { x: LID.left + 0.3, y: LID.top - 1.5 } }, DOOR_OPEN);
    for (const x of [LID.right - 0.3, (LID.left + LID.right) / 2]) {
      expect(walkTo(run, x)).toBe(true);
      run.walk(0, 1, () => false);
      expect(run.sim.nearWeapon).toBeNull();
      run.talk();
      run.walk(0, 0.5, () => false);
    }
    expect(run.sim.state.weaponsHeld).toEqual([]);
    expect(run.center.y).toBeLessThan(LID.top);
    const taken = new Walker({ ...WAY, spawn: { x: (LID.left + LID.right) / 2, y: LOOP_DECK.top - 0.5 } }, DOOR_OPEN);
    expect(waitForLift(taken, 6, 'scene-4-lid-lift')).toBe(true);
    expect(taken.sim.state.weaponsHeld).toEqual(['hidden']);
    expect(taken.sim.nearWeapon).toBeNull();
  });

  it('위층에 올라가 있는 승강기는 긴 판에서 그 자리에 다가서면 내려온다', () => {
    const lift = liftOf('scene-4-lid-lift');
    const high = { ...WAY, lifts: GI_SECTION.lifts!.map((each) => (each.id === lift.id ? { ...each, start: 'high' as const } : each)) };
    const run = new Walker({ ...high, spawn: { x: lift.left - 2, y: LOOP_DECK.top - 0.5 } }, DOOR_OPEN);
    expect(walkTo(run, lift.left + 0.5)).toBe(true);
    expect(waitForLift(run, 10, lift.id)).toBe(true);
    expect(liftIn(run, lift.id).top).toBeCloseTo(lift.low, 6);
    // 서서 기다리면 그대로 태우고 다시 오른다
    expect(waitForLift(run, 10, lift.id)).toBe(true);
    expect(liftIn(run, lift.id).top).toBeCloseTo(lift.high, 6);
    expect(run.center.y).toBeLessThan(lift.high);
  });

  it('큰 방 고리의 리프트가 꼭대기에 있으면 승강장에서 부르고, 긴 판에서도 부른다', () => {
    const lift = liftOf('scene-4-lift');
    const [left, right, top] = GI_LOOP.landing;
    const high = { ...WAY, lifts: GI_SECTION.lifts!.map((each) => (each.id === lift.id ? { ...each, start: 'high' as const } : each)) };
    const below = new Walker({ ...high, spawn: { x: m((left + right) / 2), y: m(top) - 0.5 } }, DOOR_OPEN);
    expect(waitForLift(below, 10, lift.id)).toBe(true);
    expect(liftIn(below, lift.id).top).toBeCloseTo(lift.low, 6);
    const above = new Walker({ ...WAY, spawn: { x: LOOP_DECK.left + 0.3, y: LOOP_DECK.top - 0.5 } }, DOOR_OPEN);
    expect(waitForLift(above, 10, lift.id)).toBe(true);
    expect(liftIn(above, lift.id).top).toBeCloseTo(lift.high, 6);
  });

  it('덤불을 태우지 않으면 둘째 칸에서 대시 점프로도 승강장과 리프트에 오르지 못하고, 바닥에서는 승강장과 리프트에 닿지 않는다', () => {
    const [, second] = GIANT_UP;
    const landing = box(...GI_LOOP.landing);
    const lift = liftOf('scene-4-lift');
    for (const lead of [0.3, 0.9, 1.5]) {
      const run = new Walker({ ...WAY, spawn: { x: second.left + 0.3, y: second.top - 0.5 } }, { talkedTo: ['scene-4-boss'], rewinds: 1, lights: 2 });
      run.walk(1, 3, () => run.center.x >= second.right - lead);
      run.input.pressed.dash = true;
      run.input.pressed.jump = true;
      run.input.held.jump = true;
      run.walk(1, 2, () => false);
      expect({ lead, onLoop: run.center.x > landing.left && run.center.y < landing.top }).toEqual({ lead, onLoop: false });
    }
    expect(landing.top).toBeLessThan(m(GI_LOOP.hallFloor) - DEFAULTS.jump.height - 0.3);
    expect(lift.low).toBe(landing.top);
  });

  it('큰 방의 어느 판에서도 걸어 나가면 바닥에 내려서고, 바닥을 걸으면 판 밑을 뛰지 않고 지나간다', () => {
    const onRung = (run: Walker) => HALL_RUNGS.some(({ left, right, top }) => run.center.x > left && run.center.x < right && Math.abs(run.center.y + 0.5 - top) < 0.15);
    for (const { left, right, top } of HALL_RUNGS) {
      for (const dir of [-1, 1]) {
        const run = new Walker({ ...WAY, spawn: { x: (left + right) / 2, y: top - 0.5 } }, DOOR_OPEN);
        const floor = run.walk(dir, 12, () => run.sim.tori.grounded && run.center.y > m(400) && !onRung(run));
        expect({ top, dir, floor }).toEqual({ top, dir, floor: true });
      }
    }
    const run = new Walker({ ...WAY, spawn: { x: m(1800), y: m(719) - 0.5 } });
    expect(run.walk(1, 6, () => run.center.x > m(3800))).toBe(true);
    expect(run.center.y).toBeGreaterThan(m(719) - 1);
  });

  // 통로 위쪽의 첫 임시 판(입구 층 위 0.87m)은 밑으로 입구 층이 이어져, 판 끝 앞에서 뛰는 사람 흉내가 맞지 않는다. 그래서 뛸 수 있는 자리의
  // 폭을 잰다. 2026-12-03에는 세로 통로를 올라와 서는 자리(6979)에서 출발해 입구 쪽 0.80~1.40m, 복도 쪽 2.25~2.70m였다.
  // 2026-12-15에 대시 점프를 낮추며(10절 8단계) 이 판 셋을 되살렸고, 입구 쪽은 리프트에서 내려선 자리(7000)에서 출발한다.
  it('입구 층에서 통로 위쪽의 첫 임시 판으로 뛸 수 있는 자리가 리프트 쪽에서 0.75m, 복도 쪽에서 2m 넘게 넓다', () => {
    const rung = WEST_ROUTE[0];
    // 오래 걸려서 0.1m 간격으로 잰다
    const fromLift = jumpWindow({ x: m(7000), y: m(-1889) - 0.5 }, rung, 1, m(7000), m(7400), 0.1);
    const fromCorridor = jumpWindow({ x: m(8200), y: m(-1889) - 0.5 }, rung, -1, m(8190), m(7500), 0.1);
    expect(fromLift).toBeGreaterThan(0.75);
    expect(fromCorridor).toBeGreaterThan(2);
  });

  it('위층 왼쪽 끝 방에는 받침대와 바닥 사이에 리프트만 있고, 리프트는 받침대 왼쪽 끝에 붙어 받침대 높이에서 시작한다', () => {
    const lift = liftOf('scene-8-lift');
    const between = GI_SECTION.terrain.filter(({ points }) => {
      const xs = points.map(({ x }) => x);
      const top = Math.min(...points.map(({ y }) => y));
      return Math.max(...xs) > m(-808) && Math.min(...xs) < m(1550) && top > m(-3160) + 0.05 && top < m(-2215) - 0.05;
    });
    expect(between).toEqual([]);
    expect(lift).toMatchObject({ high: m(-3160), low: m(-2215), start: 'high', duel: 'scene-8-duel' });
    expect(m(1550) - lift.right).toBeLessThan(0.1);
    expect(lift.left).toBeGreaterThan(GI_SECTION.duels[0].left);
  });

  it('통로 위쪽의 첫 임시 판에서 왼쪽 위 방의 바닥까지 오른다: 방향 키를 누른 채 판 끝 가까이에서 뛰거나 막히면 뛴다', () => {
    for (const lead of LEADS) {
      for (const release of [true, false]) {
        // 리프트에서 내려선 자리에서 달려 판 왼쪽 끝 1.35m 앞에서 뛰어 첫 판에 오른 뒤 이어 간다
        const run = new Walker({ ...WAY, spawn: { x: m(7000), y: m(-1889) - 0.5 } });
        expect(leap(run, WEST_ROUTE[0], WEST_ROUTE[0].left - 1.35, 1, release)).toBe(true);
        runRoute(run, WEST_ROUTE, lead, release);
      }
    }
  });

  it('세로 통로 왼쪽 위 방의 지붕 끝에서 위층 왼쪽 끝 방에 들어가 리프트로 바닥에 내려가 끝까지 가고, 리프트를 불러 지붕에 돌아온다', () => {
    const lift = liftOf('scene-8-lift');
    const middle = (lift.left + lift.right) / 2;
    const run = new Walker({ ...WAY, spawn: { x: m(3400), y: m(-3238) - 0.5 } });
    // 지붕에서 비탈을 걸어 내려가 받침대를 지나고, 받침대 높이에 멈춘 리프트에 올라서 바닥으로 내려간다
    expect(walkJumping(run, -1, 20, () => run.center.x <= middle)).toBe(true);
    run.walk(0, 0.1, () => false);
    expect(waitForLift(run, 10, lift.id)).toBe(true);
    expect(liftIn(run, lift.id).top).toBeCloseTo(lift.low, 6);
    expect(run.center.y).toBeLessThan(m(-2215));
    expect(run.center.y).toBeGreaterThan(m(-2215) - 1);
    // 방 왼쪽 끝까지 걷는다
    expect(walkJumping(run, -1, 20, () => run.center.x < m(-590))).toBe(true);
    // 돌아오기: 바닥에 멈춘 리프트에 서서 받침대로 오르고, 오른쪽으로 걸어 비탈로 지붕에 오른다
    expect(walkTo(run, middle, 12)).toBe(true);
    expect(waitForLift(run, 10, lift.id)).toBe(true);
    expect(liftIn(run, lift.id).top).toBeCloseTo(lift.high, 6);
    expect(run.walk(1, 8, () => run.center.x > m(3100))).toBe(true);
    expect(run.center.y).toBeLessThan(m(-3238));
  });

  it('위층 왼쪽 끝 방의 리프트가 바닥에 있으면 받침대에서 부르고, 받침대에 있으면 바닥에서 부른다', () => {
    const lift = liftOf('scene-8-lift');
    const low = { ...WAY, lifts: GI_SECTION.lifts!.map((each) => (each.id === lift.id ? { ...each, start: 'low' as const } : each)) };
    const above = new Walker({ ...low, spawn: { x: m(1650), y: m(-3160) - 0.5 } });
    expect(waitForLift(above, 10, lift.id)).toBe(true);
    expect(liftIn(above, lift.id).top).toBeCloseTo(lift.high, 6);
    const below = new Walker({ ...WAY, spawn: { x: lift.right + 0.5, y: m(-2215) - 0.5 } });
    expect(waitForLift(below, 10, lift.id)).toBe(true);
    expect(liftIn(below, lift.id).top).toBeCloseTo(lift.low, 6);
  });

  // 2026-12-15까지는 토리가 리프트 자리에 먼저 와서 기다리면 닿은 리프트가 떠나지 않아, 내렸다가 다시 올라서야 했다(known-issues 145번)
  it('리프트 자리 한가운데에 서서 부른 리프트는 닿은 뒤 토리를 태우고 떠난다', () => {
    const lift = liftOf('scene-8-lift');
    const run = new Walker({ ...WAY, spawn: { x: (lift.left + lift.right) / 2, y: lift.low - 0.5 } });
    expect(run.walk(0, 12, () => !liftIn(run, lift.id).moving && run.center.y < lift.high)).toBe(true);
  });

  it('위에서 부른 세로 통로의 리프트가 빈 통로로 떨어진 토리를 받아 올라오면, 꼭대기에 닿은 뒤 다시 태우고 내려간다', () => {
    const run = new Walker({ ...WAY, spawn: { x: m(7000), y: m(-1889) - 0.5 } }, DOOR_OPEN);
    const lift = liftIn(run, LIFT.id);
    expect(lift.top).toBeCloseTo(LIFT.low, 6);
    // 리프트가 아직 올라오지 않은 빈 통로로 걸어 떨어진다
    walkTo(run, (LIFT.left + LIFT.right) / 2);
    let top = lift.top;
    expect(
      run.walk(0, 20, () => {
        top = Math.min(top, lift.top);
        return top < LIFT.high + 0.01 && !lift.moving && run.center.y > LIFT.low - 1;
      }),
    ).toBe(true);
    expect(run.center.y).toBeLessThan(LIFT.low);
  });

  it('위층 왼쪽 끝 방의 받침대에서 왼쪽으로 걸으면 바닥에 내려선다', () => {
    const spots = [[2735, -3200], [2000, -3160]];
    for (const [x, top] of spots) {
      const run = new Walker({ ...WAY, spawn: { x: m(x), y: m(top) - 0.5 } });
      const down = walkJumping(run, -1, 20, () => run.center.y > m(-2215) - 1);
      expect({ x, top, down }).toEqual({ x, top, down: true });
    }
  });

  it('정해 둔 입력으로 세로 통로 위쪽의 발판을 올라 왼쪽 위 방에 들어가, 그림의 계단으로 지붕까지 가고 위층 복도로 돌아온다', () => {
    const run = new Walker({ ...WAY, spawn: { x: m(7300), y: m(-1889) - 0.5 } });
    climbWest(run);
    // 바닥에서 왼쪽으로 걸으며 막힐 때마다 뛰어 계단을 오르고, 지붕의 왼쪽 끝 가까이에 선다
    expect(walkJumping(run, -1, 20, () => run.center.x < m(3300))).toBe(true);
    expect(run.center.y).toBeLessThan(m(-3238));
    // 오른쪽으로 걸으면 계단을 내려와 띠 끝에서 임시 판으로 내려서고, 판 끝에서 159:69 옆을 지나 입구 층에 내려서 위층 복도 바닥에 닿는다
    expect(walkJumping(run, 1, 30, () => run.center.x > m(8200))).toBe(true);
    expect(run.center.y).toBeLessThan(m(-1889));
    expect(run.center.y).toBeGreaterThan(m(-1889) - 1);
  });

  it('왼쪽 위 방과 세로 통로 위쪽의 어느 발판에서도 오른쪽으로 걸으면 위층 복도로 돌아온다', () => {
    // 지붕, 계단, 바닥, 띠 끝, 임시 판 셋, 159:69(띠 밑과 그 오른쪽)
    const spots = [
      [3300, -3238], [4030, -3130], [4400, -2974], [4600, -2848], [5500, -2590], [6600, -2590],
      [6900, -2451], [7450, -2313], [7450, -2020], [6600, -2174], [6950, -2174],
    ];
    for (const [x, top] of spots) {
      const run = new Walker({ ...WAY, spawn: { x: m(x), y: m(top) - 0.5 } });
      const back = walkJumping(run, 1, 30, () => run.center.x > m(8200));
      const onCorridor = run.center.y < m(-1889) && run.center.y > m(-1889) - 1;
      expect({ x, back, onCorridor }).toEqual({ x, back: true, onCorridor: true });
    }
  });

  it('대화하는 인물 셋과 문 둘이 땅 위 0.1m 안에 있고, 결투장 앞의 문은 윗단의 끝보다 왼쪽이다', () => {
    // (x, y)에서 땅까지의 높이. 0.5m 위에서 아래로 쏜다.
    const height = (x: number, y: number): number => rayToTerrain(colliders(), { x, y: y - 0.5 }, down, 2) - 0.5;
    expect(GI_SECTION.talkers.map(({ id }) => id)).toEqual(['scene-2-boss', 'scene-4-boss', 'scene-10-host']);
    for (const { id, x, y, door } of GI_SECTION.talkers) {
      expect({ id, off: Math.abs(height(x, y)) <= 0.1 }).toEqual({ id, off: true });
      if (door) {
        expect({ id, off: Math.abs(height(door.x, door.y)) <= 0.1 }).toEqual({ id, off: true });
        // 토리, 인물, 문 순서다
        expect(x).toBeLessThan(door.x);
      }
    }
    expect(GI_SECTION.talkers.filter(({ door }) => door).map(({ id }) => id)).toEqual(['scene-4-boss', 'scene-10-host']);
    // 인물, 문, 내려서는 곳, 결투장 순서다
    const host = talker('scene-10-host');
    expect(host.door!.x + host.door!.width / 2).toBeLessThan(STEP_EDGE);
    expect(STEP_EDGE).toBeLessThan(GI_ARENA.left);
    // 결투 1은 묶음 파에서 #8로 옮겼고, 결투장(#10)에는 묶음 하에서 보스전을 놓았다. 시작 자리는 윗단 끝보다 오른쪽의 결투장 바닥이다.
    expect(GI_SECTION.duels.map(({ id }) => id)).toEqual(['scene-8-duel', 'scene-10-boss']);
    const boss = GI_SECTION.duels[1];
    expect(boss).toMatchObject({ left: GI_ARENA.left, right: GI_ARENA.right, floorY: GI_ARENA.floorY, opponent: 'boss', finale: true });
    expect(boss.startX).toBeGreaterThan(GI_ARENA.left + 1);
    // 결투장의 구조물 사건은 묶음 타에서 지웠다. 첫 절단은 #2의 덫과 바위가 맡는다.
    expect(GI_SECTION.events).toEqual([]);
  });

  it('#4의 인물은 임시 발판의 둘째 칸 위에 서 있어, 복도 바닥이나 첫째 칸에서는 말을 걸 수 없고 둘째 칸에 올라야 걸 수 있다', () => {
    const boss = talker('scene-4-boss');
    expect(boss.id).toBe('scene-4-boss');
    const [first, second] = GIANT_UP;
    expect(boss.y).toBeCloseTo(second.top, 6);
    expect(boss.x).toBeGreaterThan(second.left + 0.5);
    expect(boss.x).toBeLessThan(second.right - 0.5);
    // 인물 바로 밑의 복도 바닥에서는 서 있어도, 뛰어올라 발판 밑면에 머리가 닿아도 걸 수 없다. 발판 오른쪽 옆에서 뛰어도 마찬가지다
    for (const x of [boss.x, second.right + 0.4, second.left - 0.4]) {
      const run = new Walker({ ...WAY, spawn: { x, y: m(719) - 0.5 } });
      expect(run.walk(0, 0.5, () => run.sim.nearTalker !== null)).toBe(false);
      run.input.pressed.jump = true;
      run.input.held.jump = true;
      expect({ x, heard: run.walk(0, 1.5, () => run.sim.nearTalker !== null) }).toEqual({ x, heard: false });
    }
    // 첫째 칸의 오른쪽 끝에서도 걸 수 없다(가로로 3m 떨어져 있다)
    const below = new Walker({ ...WAY, spawn: { x: first.right - 0.2, y: first.top - 0.5 } });
    expect(below.walk(0, 0.5, () => below.sim.nearTalker !== null)).toBe(false);
    // 둘째 칸의 왼쪽 끝에 올라서서 인물 쪽으로 걸으면 걸 수 있다
    const on = new Walker({ ...WAY, spawn: { x: second.left + 0.3, y: second.top - 0.5 } });
    expect(on.walk(1, 2, () => on.sim.nearTalker?.id === boss.id)).toBe(true);
    expect(on.center.x).toBeLessThan(boss.x);
  });

  it('정해 둔 입력으로 시작 자리에서 #4의 인물과 결투장 앞의 인물을 지나 결투장에 내려서면 보스의 대사가 뜨고, 닫으면 보스전이 시작된다', () => {
    // 열쇠를 지닌 채 시작해 #7과 #8을 들르지 않는다. #8의 싸움과 열쇠 문은 아래 "첫 전투와 열쇠"의 경로 테스트가 본다.
    const run = new Walker(PATH_ONLY, { keys: ['scene-8-key'] });
    const [boss, host] = [talker('scene-4-boss'), talker('scene-10-host')];
    // 마을을 지나 다리 끝의 덩굴 벽을 꼬리로 쳐서 연다(묶음 너). 열기 전에는 벽에 막혀 지나가지 못한다.
    expect(run.openWall()).toBe(true);
    expect(run.sim.state.wallsOpened).toEqual(['scene-3-wall']);
    // 가운데 복도를 걸어 #4의 문 앞에 닿는다. #2의 입구를 지나며 저장된다. 말을 걸기 전에는 문에 막힌다.
    expect(run.walk(1, 60, () => run.center.x >= boss.door!.x - 1)).toBe(true);
    expect(run.sim.state.checkpoints).toEqual([2]);
    expect(run.walk(1, 3, () => run.center.x > boss.door!.x)).toBe(false);
    // 인물은 임시 발판의 둘째 칸 위에 서 있다(2026-12-08). 돌아가 두 칸을 올라 말을 건다
    expect(run.walk(-1, 20, () => run.center.x <= GIANT_UP[0].left - 1.5)).toBe(true);
    climbRoute(run, GIANT_UP.slice(0, 2), GIANT_UP[0].left - 1.5);
    expect(run.walk(1, 3, () => run.sim.nearTalker?.id === boss.id)).toBe(true);
    const below = GIANT_UP[1];
    run.input.moveX = 0;
    run.talk();
    expect(run.sim.dialogue).toMatchObject({ talker: boss.id, speaker: '나루' });
    expect(run.sim.savedScene).toBe(2);
    expect(run.sim.checkpoint.timeline.talkedTo).toEqual([]);
    // 마지막 줄이 작별 인사이고, 끝에 속마음이 작게 붙는다(config/dialogue.ts)
    run.nextLine();
    run.nextLine();
    expect(run.sim.dialogue).toMatchObject({ talker: boss.id, speaker: '나루', aside: '...미안.' });
    run.nextLine();
    expect(run.sim.dialogue).toBeNull();
    // 둘째 칸의 오른쪽 끝은 가시덤불이 막아, 왼쪽으로 걸어 바닥에 내려선다. 큰 기계가 있는 복도의 끝까지 걷고, 임시 계단과 긴 발판, 세로 통로를 올라 위층 복도 입구에 선다
    expect(run.walk(-1, 5, () => run.sim.tori.grounded && run.center.y > below.top + 0.5)).toBe(true);
    expect(run.walk(1, 20, () => run.center.x >= m(4200))).toBe(true);
    climbShaft(run);
    // 열쇠를 지녔으니 입구의 열쇠 문이 다가가면 열린다
    expect(run.sim.keys.doors[0].closed).toBe(true);
    // 위층 복도를 걸어 결투장 앞의 인물에게 닿는다. 말을 걸기 전에는 문에 막혀 결투장으로 내려서지 못하고 윗단 위에 남는다.
    expect(run.walk(1, 40, () => run.sim.nearTalker?.id === host.id)).toBe(true);
    expect(run.walk(1, 2, () => run.center.x > host.door!.x)).toBe(false);
    expect(run.center.y).toBeLessThan(m(-1889));
    // 말을 걸면 문이 열리고 대사가 뜬다. Space나 Enter를 누르면 대사가 닫힌다.
    run.input.moveX = 0;
    run.talk();
    expect(run.sim.dialogue).toMatchObject({ talker: host.id, speaker: '경기 진행자' });
    // 열쇠를 지닌 채 시작해 #7을 들르지 않고 #9의 입구를 지났다
    expect(run.sim.keys.doors[0].closed).toBe(false);
    expect(run.sim.state).toMatchObject({ room: 5, checkpoints: [2, 9], talkedTo: [boss.id, host.id] });
    expect(run.sim.checkpoint.timeline).toMatchObject({ checkpoints: [2, 9], talkedTo: [boss.id] });
    // 지닌 무기가 없어 맡길 것이 없으니, 인사에 이어 문을 열기 전의 말까지 하고 닫으면 문이 열린다
    run.closeLines();
    expect(run.sim.dialogue).toBeNull();
    // 문을 지나면 화면이 어두워지고 통로를 걸은 뒤 결투장 옆문에서 걸어 나와 보스의 대사가 뜬다(2026-12-15, sim/arenaEntrance.ts).
    // 대사를 닫으면 벽이 서고 보스전이 시작된다(묶음 하). 옆문으로 옮길 때 방을 다시 만들므로 결투는 그 뒤에 찾는다
    expect(run.walk(1, 10, () => run.sim.dialogue !== null)).toBe(true);
    const fight = run.sim.duels.find(({ data }) => data.id === 'scene-10-boss')!;
    expect(run.sim.dialogue).toMatchObject({ talker: 'scene-10-boss', speaker: '나루' });
    expect(run.center.x).toBeGreaterThan(STEP_EDGE);
    expect(fight.phase).toBe('waiting');
    run.input.moveX = 0;
    run.closeLines();
    expect(run.sim.dialogue).toBeNull();
    run.walk(0, 0.1, () => false);
    expect(fight.phase).toBe('starting');
    expect(fight.closed).toBe(true);
  });

  it('결투를 뺀 방에서 결투장 바닥을 끝까지 걸어 구간 끝의 출구에 닿는다', () => {
    // 결투장 앞의 인물에게 말을 걸어 문이 열려 있다. 사람은 보스전이 엔딩으로 끝나 출구까지 오지 않는다.
    const host = talker('scene-10-host');
    const run = new Walker({ ...WAY, spawn: { x: m(7400), y: m(-1889) - 0.5 } }, { talkedTo: [host.id] });
    expect(run.sim.duels).toEqual([]);
    expect(run.walk(1, 40, () => run.center.x >= GI_ARENA.left && run.center.y > GI_ARENA.floorY - 1)).toBe(true);
    // 다음 구간(승, 방 6)은 아직 없어서 옮기지 않고 알리기만 한다
    expect(run.walk(1, 20, () => run.sim.missingRoom !== null)).toBe(true);
    expect(run.sim.missingRoom).toBe(6);
    expect(run.sim.drainEvents()).toContain('no-room');
    expect(run.sim.state.room).toBe(5);
  });
});

/** #9 입구의 열쇠 문 앞까지의 상태. 첫 절단으로 회귀해 대시가 열려 있다(arrivalRewinds 1). */
const AFTER_CUT: Partial<GameState> = { rewinds: 1, lights: DEFAULTS.tail.sections - 1 };

describe('기 구간(방 5)의 첫 전투와 열쇠(묶음 파)', () => {
  const [duel] = GI_SECTION.duels;
  const [key] = GI_SECTION.keys!;
  const [door] = GI_SECTION.keyDoors!;

  it('열쇠 없이는 위층 복도 입구의 문을 지나지 못하고(대시 점프로도), 열쇠가 있으면 다가가 연다', () => {
    const blocked = new Walker({ ...PATH_ONLY, spawn: { x: m(7000), y: m(-1889) - 0.5 } }, AFTER_CUT);
    expect(blocked.sim.dashUnlocked).toBe(true);
    expect(blocked.walk(1, 3, () => blocked.center.x > door.x)).toBe(false);
    // 문 앞 2m에서 달려 뛰고 공중에서 대시한다
    blocked.walk(-1, 2, () => blocked.center.x < door.x - 2);
    expect(blocked.walk(1, 1, () => blocked.center.x > door.x - 1.2)).toBe(true);
    blocked.input.pressed.jump = true;
    blocked.input.held.jump = true;
    blocked.sim.step(blocked.input);
    blocked.walk(1, 0.15, () => false);
    blocked.input.pressed.dash = true;
    expect(blocked.walk(1, 3, () => blocked.center.x > door.x)).toBe(false);
    expect(blocked.sim.keys.doors[0].closed).toBe(true);

    const run = new Walker({ ...PATH_ONLY, spawn: { x: m(7000), y: m(-1889) - 0.5 } }, { ...AFTER_CUT, keys: [key.id] });
    expect(run.walk(1, 5, () => run.center.x > door.x + 1)).toBe(true);
    expect(run.sim.keys.doors[0].closed).toBe(false);
    expect(run.sim.drainEvents()).toContain('key-door-open');
  });

  it('열쇠 문과 상관없이 위층 복도 입구 층에서 #7로 오른다', () => {
    const run = new Walker({ ...PATH_ONLY, duels: [], spawn: { x: m(7300), y: m(-1889) - 0.5 } }, AFTER_CUT);
    expect(run.sim.keys.doors[0].closed).toBe(true);
    climbWest(run);
    expect(run.sim.keys.doors[0].closed).toBe(true);
  });

  it('정해 둔 입력으로 #5의 끝에서 세로 통로와 #7을 지나 리프트로 #8의 바닥에 내려서 걸어가면 싸움이 시작되고 리프트가 위로 올라간다', () => {
    const run = new Walker({ ...PATH_ONLY, spawn: { x: m(4200), y: m(719) - 0.5 } }, { ...AFTER_CUT, checkpoints: [2], talkedTo: ['scene-4-boss'] });
    climbShaft(run);
    climbWest(run);
    expect(walkJumping(run, -1, 20, () => run.center.x < m(3300))).toBe(true);
    expect(run.sim.state.checkpoints).toEqual([2, 7]);
    const fight = run.sim.duels[0];
    const lift = liftIn(run, 'scene-8-lift');
    expect(fight.phase).toBe('waiting');
    // 지붕에서 비탈과 받침대를 지나 받침대 높이의 리프트에 서서 바닥으로 내려간다. 받침대 위와 시작 자리 왼쪽에서는 싸움이 시작되지 않는다.
    expect(walkJumping(run, -1, 20, () => run.center.x <= (lift.data.left + lift.data.right) / 2)).toBe(true);
    run.walk(0, 0.1, () => false);
    expect(waitForLift(run, 10, lift.data.id)).toBe(true);
    expect(run.center.y).toBeGreaterThan(duel.floorY - 1);
    expect(run.center.x).toBeLessThan(duel.startX);
    expect(fight.phase).toBe('waiting');
    // 상대 쪽으로 걸어 시작 자리를 지나면 첫 전투 상대의 한 줄이 뜬다(2026-12-15). 이름 칸은 비어 있다
    expect(run.walk(1, 5, () => run.sim.dialogue !== null)).toBe(true);
    expect(run.sim.dialogue).toMatchObject({ talker: 'scene-8-duel', speaker: '', text: DIALOGUES['scene-8-opponent-before'][0].text });
    expect(fight.phase).toBe('waiting');
    // 대사를 닫으면 싸움이 시작되고, 리프트가 위로 올라가 붙들린다
    run.input.moveX = 0;
    run.nextLine();
    expect(run.sim.dialogue).toBeNull();
    run.walk(0, 0.1, () => false);
    expect(fight.phase).not.toBe('waiting');
    run.walk(0, 4, () => false);
    expect(lift.top).toBeCloseTo(lift.data.heldAt!, 6);
    expect(run.sim.drainEvents()).not.toContain('down');
  });

  it('싸우는 동안에는 받침대로 돌아가지 못한다: 리프트 밑에 서도 오지 않고, 바닥에서 뛰어도 닿지 않는다', () => {
    const data = liftOf('scene-8-lift');
    const spawn = { x: duel.startX + 0.5, y: duel.floorY - 0.5 };
    // 싸움이 없으면 리프트 밑에 서서 부르면 내려온다
    const calm = new Walker({ ...PATH_ONLY, duels: [], spawn }, AFTER_CUT);
    expect(walkTo(calm, (data.left + data.right) / 2)).toBe(true);
    expect(calm.walk(0, 4, () => Math.abs(liftIn(calm, data.id).top - data.low) < 1e-6)).toBe(true);
    const run = new Walker({ ...PATH_ONLY, spawn }, AFTER_CUT);
    run.closeIntro();
    run.walk(0, DEFAULTS.duel.startSeconds + 0.2, () => false);
    expect(run.sim.duels[0].phase).toBe('fighting');
    const lift = liftIn(run, data.id);
    // 리프트 밑으로 걸어가 서 있어도 위에 붙들려 꼼짝하지 않는다(결투장 왼쪽 벽 앞이다)
    expect(walkTo(run, (data.left + data.right) / 2)).toBe(true);
    for (let i = 0; i < Math.round(4 / FIXED_DT); i += 1) {
      run.walk(0, FIXED_DT, () => false);
      expect(lift.top).toBe(data.heldAt);
      expect(lift.moving).toBe(false);
    }
    // 리프트 밑에서 대시 점프해도 받침대 높이에 닿지 않는다
    run.input.pressed.dash = true;
    run.input.pressed.jump = true;
    run.input.held.jump = true;
    let highest = Infinity;
    for (let i = 0; i < Math.round(1.5 / FIXED_DT); i += 1) {
      run.sim.step(run.input);
      highest = Math.min(highest, run.center.y);
    }
    run.input.held.jump = false;
    expect(highest).toBeGreaterThan(data.high);
    run.walk(0, 2, () => false);
    expect(run.center.y).toBeGreaterThan(duel.floorY - 1);
  });

  it('싸우는 동안 붙들린 리프트는 결투 화면 위로 벗어나 보이지 않는다(받침대 높이에서는 판의 아랫부분이 화면 위 끝에 걸렸다)', () => {
    const data = liftOf('scene-8-lift');
    const center = duelHold(duel, DEFAULTS.torso)!.standY - DEFAULTS.camera.offsetY;
    // 세로가 긴 창에서는 화면이 VIEW_FIT.maxHeight까지 높아지고, 늘어난 만큼 위가 더 보인다(ui/viewFit.ts)
    const viewTop = center - toMeters(VIEW_HEIGHT) / 2;
    expect(data.heldAt! + data.thickness).toBeLessThan(viewTop - toMeters(VIEW_FIT.maxHeight - VIEW_HEIGHT) - 0.3);
    // 화면 흔들림에도 걸리지 않게 판의 아랫면이 화면 위 끝보다 0.5m 넘게 위다
    expect(data.heldAt! + data.thickness).toBeLessThan(viewTop - 0.5);
  });

  it('이긴 뒤 열쇠를 줍고 리프트 밑에 먼저 가서 기다리면, 내려온 리프트가 lift.wonDepartSeconds 뒤에 토리를 태우고 올라간다', () => {
    const run = new Walker({ ...PATH_ONLY, spawn: { x: duel.startX + 0.5, y: duel.floorY - 0.5 } }, AFTER_CUT);
    run.closeIntro();
    run.walk(0, DEFAULTS.duel.startSeconds + 0.2, () => false);
    run.sim.duels[0].opponent.hurt(1000, 0, run.center.x);
    run.sim.state.keys.push(key.id);
    const lift = liftIn(run, 'scene-8-lift');
    expect(walkTo(run, (lift.data.left + lift.data.right) / 2)).toBe(true);
    expect(lift.moving).toBe(true);
    expect(run.walk(0, 4, () => !lift.moving)).toBe(true);
    expect(lift.top).toBeCloseTo(lift.data.low, 6);
    run.walk(0, DEFAULTS.lift.wonDepartSeconds - 0.1, () => false);
    expect(lift.top).toBeCloseTo(lift.data.low, 6);
    expect(run.walk(0, 8, () => !lift.moving && run.center.y < lift.data.high)).toBe(true);
  });

  it('열쇠를 줍지 않고 리프트 밑에 서 있으면 내려온 리프트가 태워 가지 않고, 열쇠를 줍고 돌아와 올라서면 태우고 올라간다', () => {
    const run = new Walker({ ...PATH_ONLY, spawn: { x: duel.startX + 0.5, y: duel.floorY - 0.5 } }, AFTER_CUT);
    run.closeIntro();
    run.walk(0, DEFAULTS.duel.startSeconds + 0.2, () => false);
    run.sim.duels[0].opponent.hurt(1000, 0, run.center.x);
    const lift = liftIn(run, 'scene-8-lift');
    const middle = (lift.data.left + lift.data.right) / 2;
    expect(walkTo(run, middle)).toBe(true);
    run.walk(0, 8, () => false);
    expect(run.sim.state.keys).toEqual([]);
    expect(lift.moving).toBe(false);
    expect(lift.top).toBeCloseTo(lift.data.low, 6);
    // 열쇠는 상대가 쓰러진 자리의 바닥에 놓여 있다
    expect(walkTo(run, run.sim.keys.shown(run.sim.state)[0].x)).toBe(true);
    expect(run.sim.state.keys).toEqual([key.id]);
    expect(walkTo(run, middle)).toBe(true);
    expect(run.walk(0, 8, () => !lift.moving && run.center.y < lift.data.high)).toBe(true);
  });

  it('싸우던 방을 다시 만들면 리프트는 받침대 높이로 돌아오고, 다시 싸우면 또 올라가 붙들린다', () => {
    const data = liftOf('scene-8-lift');
    const spawn = { x: duel.startX + 0.5, y: duel.floorY - 0.5 };
    const run = new Walker({ ...PATH_ONLY, spawn }, AFTER_CUT);
    const fightOnce = (): void => {
      run.closeIntro();
      run.walk(0, 4, () => false);
      expect(run.sim.duels[0].active).toBe(true);
      expect(liftIn(run, data.id).top).toBe(data.heldAt);
    };
    fightOnce();
    run.sim.reset();
    expect(liftIn(run, data.id).top).toBe(data.high);
    expect(liftIn(run, data.id).moving).toBe(false);
    fightOnce();
  });

  it('이기면 열쇠가 쓰러진 상대의 몸에서 튀어나와 토리 쪽 바닥에 떨어지고, 놓인 뒤에는 움직이지 않는다(2026-12-16 개발 담당)', () => {
    const run = new Walker({ ...PATH_ONLY, spawn: { x: duel.startX + 0.5, y: duel.floorY - 0.5 } }, AFTER_CUT);
    run.closeIntro();
    run.walk(0, DEFAULTS.duel.startSeconds + 0.2, () => false);
    const foe = run.sim.duels[0].opponent;
    foe.hurt(1000, 0, run.center.x);
    expect(run.walk(0, 0.1, () => run.sim.duels[0].phase === 'won')).toBe(true);
    const shown = () => run.sim.keys.shown(run.sim.state)[0];
    const from = foe.body.translation();
    expect(shown()).toMatchObject({ landed: false });
    expect(shown().x).toBeCloseTo(from.x, 1);
    expect(shown().y).toBeCloseTo(from.y, 1);
    // 위로 조금 튀었다가 떨어지고, 바닥 밑으로 내려가지 않는다
    let highest = Infinity;
    let seconds = 0;
    while (!shown().landed && seconds < 2) {
      run.walk(0, FIXED_DT, () => false);
      seconds += FIXED_DT;
      highest = Math.min(highest, shown().y);
      expect(shown().y).toBeLessThanOrEqual(key.y + 1e-9);
    }
    expect(seconds).toBeLessThan(1);
    expect(highest).toBeLessThan(from.y - 0.1);
    const rest = shown();
    expect(rest).toMatchObject({ y: key.y, turn: 0, landed: true });
    // 토리가 왼쪽에 서 있었으므로 상대의 왼쪽에 놓인다
    expect(rest.x).toBeCloseTo(from.x - DEFAULTS.key.dropSide, 1);
    for (let i = 0; i < Math.round(2 / FIXED_DT); i += 1) {
      run.walk(0, FIXED_DT, () => false);
      expect(shown()).toEqual(rest);
    }
  });

  it('토리 바로 앞에서 이겨도 열쇠가 바닥에 놓인 뒤에 줍는다', () => {
    const run = new Walker({ ...PATH_ONLY, spawn: { x: duel.startX + 0.5, y: duel.floorY - 0.5 } }, AFTER_CUT);
    run.closeIntro();
    run.walk(0, DEFAULTS.duel.startSeconds + 0.2, () => false);
    const foe = run.sim.duels[0].opponent;
    foe.body.setTranslation({ x: run.center.x + DEFAULTS.key.dropSide, y: foe.body.translation().y }, true);
    foe.hurt(1000, 0, run.center.x);
    let flying = 0;
    expect(
      run.walk(0, 2, () => {
        if (run.sim.keys.shown(run.sim.state).some(({ landed }) => !landed)) flying += FIXED_DT;
        return run.sim.state.keys.includes(key.id);
      }),
    ).toBe(true);
    expect(flying).toBeGreaterThan(0.4);
  });

  it('이긴 채로 다시 만든 방에는 상대가 없어, 열쇠가 방 데이터의 자리에 놓여 있다', () => {
    const run = new Walker({ ...PATH_ONLY, spawn: { x: duel.startX + 0.5, y: duel.floorY - 0.5 } }, { ...AFTER_CUT, duelsWon: [duel.id] });
    run.walk(0, 0.2, () => false);
    expect(run.sim.keys.shown(run.sim.state)).toEqual([{ ...key, turn: 0, landed: true }]);
    expect(walkTo(run, key.x)).toBe(true);
    expect(run.sim.state.keys).toEqual([key.id]);
  });

  it('이기면 리프트가 바닥으로 내려오고 열쇠가 나온다. 열쇠를 얻고 리프트로 받침대에 올라 위층 복도의 문을 열고 #9의 입구를 지나면 저장된다', () => {
    const run = new Walker({ ...PATH_ONLY, spawn: { x: duel.startX + 0.5, y: duel.floorY - 0.5 } }, { ...AFTER_CUT, checkpoints: [2, 7] });
    run.closeIntro();
    run.walk(0, DEFAULTS.duel.startSeconds + 0.2, () => false);
    const fight = run.sim.duels[0];
    expect(fight.phase).toBe('fighting');
    expect(run.sim.keys.shown(run.sim.state)).toEqual([]);
    fight.opponent.hurt(1000, 0, run.center.x);
    run.walk(0, FIXED_DT * 2, () => false);
    expect(fight.phase).toBe('won');
    const lift = liftIn(run, 'scene-8-lift');
    // 위에서 바닥까지 한 번에 내려온다: 내려오는 동안 도로 올라가지 않는다
    let before = lift.top;
    for (let i = 0; i < Math.round(4 / FIXED_DT); i += 1) {
      run.walk(0, FIXED_DT, () => false);
      expect(lift.top).toBeGreaterThanOrEqual(before);
      before = lift.top;
    }
    expect(lift.top).toBeCloseTo(lift.data.low, 6);
    const [loose, ...rest] = run.sim.keys.shown(run.sim.state);
    expect(rest).toEqual([]);
    expect(loose).toMatchObject({ id: key.id, landed: true });
    // 열쇠 쪽으로 걸어가 닿으면 얻는다
    const dir = loose.x > run.center.x ? 1 : -1;
    expect(run.walk(dir, 5, () => run.sim.state.keys.includes(key.id))).toBe(true);
    expect(run.sim.drainEvents()).toContain('key-taken');
    // 리프트로 걸어가 받침대에 오르고, 오른쪽으로 걸어 지붕과 #7을 지나 위층 복도로 간다
    expect(walkTo(run, (lift.data.left + lift.data.right) / 2)).toBe(true);
    expect(waitForLift(run, 10, lift.data.id)).toBe(true);
    expect(lift.top).toBeCloseTo(lift.data.high, 6);
    expect(walkJumping(run, 1, 40, () => run.center.x > m(8200))).toBe(true);
    expect(run.sim.keys.doors[0].closed).toBe(false);
    expect(run.sim.state.checkpoints).toEqual([2, 7, 9]);
    expect(run.sim.checkpoint.timeline).toMatchObject({ keys: [key.id], duelsWon: [duel.id] });
  });
});

type Box = { left: number; right: number; top: number };
const box = (left: number, right: number, top: number): Box => ({ left: m(left), right: m(right), top: m(top) });

/** 큰 기계가 있는 복도의 끝에서 임시 계단 둘을 뛰어 오르는 등이 달린 방의 긴 발판 */
const SHAFT_ROUTE = [box(4546, 4906, 551), box(5116, 5476, 379), box(5686, 6926, 206)];

/** 방 데이터의 리프트 */
function liftOf(id: string): NonNullable<RoomData['lifts']>[number] {
  const found = GI_SECTION.lifts?.find((each) => each.id === id);
  if (!found) throw new Error(`리프트 ${id}가 방 데이터에 없다`);
  return found;
}
/** 시뮬레이션의 리프트 */
function liftIn(run: Walker, id: string) {
  const found = run.sim.lifts.items.find(({ data }) => data.id === id);
  if (!found) throw new Error(`리프트 ${id}가 방에 없다`);
  return found;
}
/** 세로 통로의 리프트(새 계획 7.4). 긴 발판의 오른쪽 끝(low)과 위층 복도 입구 층(high) 사이를 오르내린다. */
const LIFT = liftOf('scene-6-lift');
/** 위층 복도 입구 층(159:67)에서 리프트의 승강장 밖에 서는 자리 */
const ENTRANCE_X = m(7300);

/** 몸통 중심이 x에 올 때까지 걷고 선다 */
function walkTo(run: Walker, x: number, seconds = 8): boolean {
  const dir = x > run.center.x ? 1 : -1;
  const reached = run.walk(dir, seconds, () => (run.center.x - x) * dir >= 0);
  run.walk(0, 0.1, () => false);
  return reached;
}

/**
 * 리프트가 멈출 때까지 서서 기다린다. 끝에 닿아 멈추면 참이다. 올라선 뒤 떠날 때까지 기다리는 동안은 멈춘 것으로 보지 않도록,
 * 한 번 움직인 뒤에 멈추는 것을 기다린다.
 */
function waitForLift(run: Walker, seconds = 10, id = LIFT.id): boolean {
  const lift = liftIn(run, id);
  run.input.moveX = 0;
  let moved = false;
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
    run.sim.step(run.input);
    moved ||= lift.moving;
    if (moved && !lift.moving) return true;
  }
  return false;
}

/** 긴 발판에서 리프트에 올라 위층 복도 입구 층까지 가고, 오른쪽으로 걸어 입구 발판(159:67)에 선다 */
function rideUp(run: Walker): void {
  expect(walkTo(run, (LIFT.left + LIFT.right) / 2)).toBe(true);
  expect(run.sim.lifts.items[0].riding(run.sim.tori)).toBe(true);
  expect(waitForLift(run)).toBe(true);
  expect(run.sim.lifts.items[0].top).toBeCloseTo(LIFT.high, 6);
  expect(run.center.y).toBeLessThan(LIFT.high);
  expect(run.center.y).toBeGreaterThan(LIFT.high - 1);
  expect(walkTo(run, ENTRANCE_X)).toBe(true);
  expect(run.center.y).toBeLessThan(m(-1889));
  expect(run.center.y).toBeGreaterThan(m(-1889) - 1);
}

/**
 * 큰 기계가 있는 복도의 끝에서 세로 통로를 올라 위층 복도 입구에 선다. 임시 계단 둘을 뛰어 긴 발판에 오르고(첫 칸은 이어진 바닥 위에
 * 떠 있어 발판 왼쪽 끝 1.5m 앞에서 뛴다), 긴 발판의 오른쪽 끝에 멈춘 리프트로 오른다.
 */
function climbShaft(run: Walker): void {
  climbRoute(run, SHAFT_ROUTE, SHAFT_ROUTE[0].left - 1.5);
  rideUp(run);
}

/**
 * 큰 방의 판(새 계획 7.4). 바닥에서 인물이 선 두 칸에 오르고, 덤불 너머의 승강장으로 뛰어 오른다(GIANT_UP). 승강장 오른쪽의 리프트로
 * 윗부분까지 올라 긴 판(LOOP_DECK)으로 건너가고, 그 오른쪽 끝에서 승강기(scene-4-lid-lift)를 타면 독니 앞을 지나 뚜껑(LID)을 밀고 #7의 바닥에 선다.
 */
const LANDING = box(...GI_LOOP.landing);
/** 승강장(폭 0.8m)으로 뛴 토리는 바로 옆에 같은 높이로 멈춘 리프트까지 미끄러져 내려앉기도 해서, 둘을 한 판으로 본다 */
const GIANT_UP = [...GI_LOOP.talkRungs.map(([left, right, top]) => box(left, right, top)), { ...LANDING, right: GI_LOOP.lift.right / 150 }];
const LOOP_DECK = box(...GI_LOOP.deck);
const LID = box(GI_LOOP.lid.left, GI_LOOP.lid.right, GI_LOOP.lid.top);
/** 큰 방에서 걸어 나가면 바닥으로 내려서는 판. 인물이 선 두 칸, 승강장, 긴 판이다. */
const HALL_RUNGS = [...GIANT_UP.slice(0, 2), LANDING, LOOP_DECK];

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
 * 세로 통로 위쪽의 길(새 계획 7.4). 위층 복도 입구 층(159:67)에서 임시 판, 디자인 담당의 발판 159:69, 임시 판 둘을 번갈아 딛고
 * 왼쪽 위 방의 바닥(띠 159:74)에 선다. 2026-12-14에 159:69와 판 하나를 대시 점프로 딛게 줄였다가, 2026-12-15에 대시 점프를 1.5m로
 * 낮추며(10절 8단계) 그 전의 판 셋으로 되돌렸다(rooms/giSection.ts의 WEST_RUNGS).
 */
const WEST_ROUTE = [
  box(7297, 7636, -2020),
  box(6550, 7087, -2174),
  box(7297, 7636, -2313),
  box(6672, 7087, -2451),
  box(4835, 6672, -2590),
];

/**
 * 위층 복도 입구 층에서 세로 통로 위쪽을 올라 왼쪽 위 방의 바닥에 선다. 리프트에서 내려선 자리(7000)로 걸어가, 첫 판의 왼쪽 끝
 * 1.4m 앞에서 뛴다(오르는 폭 1.2~1.6m).
 */
function climbWest(run: Walker): void {
  expect(walkTo(run, m(7000))).toBe(true);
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
 * start에서 dir 쪽으로 달려 몸통 중심이 각 자리를 지날 때 뛰어 보고(from에서 to까지 spacing 간격), to에 내려앉은 자리의 수에 spacing을 곱해 돌려준다.
 * 막히면 그 자리에서 뛴다. 자리마다 새로 시작한다.
 */
function jumpWindow(start: Point, to: Box, dir: number, from: number, until: number, spacing = 0.05): number {
  let count = 0;
  for (let x = from; (until - x) * dir >= 0; x += dir * spacing) {
    const run = new Walker({ ...WAY, spawn: start }, DOOR_OPEN);
    run.walk(0, 40 * FIXED_DT, () => false);
    if (leap(run, to, x, dir)) count += 1;
  }
  return count * spacing;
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
