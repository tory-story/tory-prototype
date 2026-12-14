import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import type { RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

/**
 * 대시와 대시 점프(PLAN 2.7, 10절 묶음 타). 평지에서 재고, 4.87m 구멍(예전 #5 바닥의 구멍 폭)을 건너는지 본다.
 * 테스트 방은 바닥 윗면이 y = 0이다.
 */
const FLAT: RoomData = { ...room([ground(0, 80)]), spawn: { x: 10, y: -0.5 } };
/** 예전 #5 바닥의 구멍(7226~7956px, 4.87m)과 같은 폭의 구멍. 구멍은 깊이 6m다. 맵의 구멍은 2026-12-12에 메웠지만 대시 점프가 닿는 거리의 기준으로 남긴다. */
const HOLE = 730 / 150;
const HOLE_LEFT = 20;
const GAP: RoomData = {
  ...room([ground(0, HOLE_LEFT), ground(HOLE_LEFT, HOLE_LEFT + HOLE, -6), ground(HOLE_LEFT + HOLE, 80)]),
  spawn: { x: 10, y: -0.5 },
};

const UNLOCKED: Partial<GameState> = { rewinds: 1, lights: 2 };

function setup(roomData: RoomData, initial: Partial<GameState> = UNLOCKED, config: GameConfig = cloneConfig(DEFAULTS)) {
  const sim = new Simulation(config, roomData, 'B', initial);
  const input = createInputState();
  // 처음 몇 스텝은 땅에 내려앉는다
  for (let i = 0; i < 20; i += 1) sim.step(input);
  return { sim, input };
}

function run(sim: Simulation, input: InputState, frames: number, script: (frame: number, input: InputState) => void): void {
  for (let i = 0; i < frames; i += 1) {
    script(i, input);
    sim.step(input);
  }
}

/** 몸통 아랫면(발밑) 높이. 서 있을 때 0이다. */
const footY = (sim: Simulation): number => sim.tori.position.y + sim.tori.standDistance;

describe('대시', () => {
  it('대시는 처음(회귀 0번)부터 된다(PLAN 8.2). 열리는 회귀 횟수(dash.unlockRewinds)를 1로 두면 회귀 0번에는 아무 일도 하지 않는다', () => {
    const locked = cloneConfig(DEFAULTS);
    locked.dash.unlockRewinds = 1;
    for (const [initial, config, moves] of [
      [{}, cloneConfig(DEFAULTS), true],
      [{}, locked, false],
      [UNLOCKED, locked, true],
    ] as const) {
      const { sim, input } = setup(FLAT, initial, config);
      const x0 = sim.tori.position.x;
      run(sim, input, 30, (i) => (input.pressed.dash = i === 0));
      const moved = sim.tori.position.x - x0;
      expect(moved > 1).toBe(moves);
    }
  });

  it('대시 한 번에 설정한 거리만큼 보는 쪽으로 간다', () => {
    const { sim, input } = setup(FLAT);
    const x0 = sim.tori.position.x;
    run(sim, input, 40, (i) => (input.pressed.dash = i === 0));
    expect(Math.abs(sim.tori.position.x - x0 - DEFAULTS.dash.distance)).toBeLessThan(DEFAULTS.dash.distance * 0.05);
  });

  it('다시 쓸 시간이 지나기 전에는 다시 대시하지 않는다', () => {
    const { sim, input } = setup(FLAT);
    const x0 = sim.tori.position.x;
    // 대시가 끝나자마자 다시 누른다(0.25초 뒤). 다시 쓸 시간(0.5초)이 안 됐다.
    run(sim, input, 40, (i) => (input.pressed.dash = i === 0 || i === 15));
    expect(sim.tori.position.x - x0).toBeLessThan(DEFAULTS.dash.distance * 1.1);
  });

  it('대시 점프의 높이와 평지 거리가 설정값의 5% 안이다', () => {
    const { sim, input } = setup(FLAT);
    const x0 = sim.tori.position.x;
    let top = 0;
    let takeoff: number | null = null;
    let landing: number | null = null;
    run(sim, input, 150, (i, inp) => {
      inp.moveX = 1;
      inp.pressed.dash = i === 0;
      inp.pressed.jump = i === 1;
      if (takeoff === null && !sim.tori.grounded) takeoff = sim.tori.position.x;
      if (takeoff !== null && landing === null && sim.tori.grounded) landing = sim.tori.position.x;
      top = Math.max(top, -footY(sim));
    });
    expect(takeoff).not.toBeNull();
    expect(landing).not.toBeNull();
    const distance = (landing as unknown as number) - (takeoff as unknown as number);
    const { jumpHeight, jumpDistance } = DEFAULTS.dash;
    expect(Math.abs(top - jumpHeight) / jumpHeight).toBeLessThan(0.05);
    expect(Math.abs(distance - jumpDistance) / jumpDistance).toBeLessThan(0.05);
    expect(sim.tori.position.x).toBeGreaterThan(x0);
  });

  it('대시가 끝난 직후에 누른 점프도 대시 점프다', () => {
    const { sim, input } = setup(FLAT);
    let top = 0;
    let takeoff: number | null = null;
    let landing: number | null = null;
    // 대시 시간 0.22초(13스텝)가 끝난 뒤 2스텝(0.03초)에 누른다. 2026-12-15에 대시 점프를 보통 점프 가까이 낮춰(10절 8단계)
    // 높이로는 보통 점프와 가르기 어려워, 평지에서 가는 거리로 가른다(보통 점프는 3.4~3.7m)
    run(sim, input, 150, (i, inp) => {
      inp.moveX = 1;
      inp.pressed.dash = i === 0;
      inp.pressed.jump = i === 15;
      if (takeoff === null && !sim.tori.grounded) takeoff = sim.tori.position.x;
      if (takeoff !== null && landing === null && sim.tori.grounded) landing = sim.tori.position.x;
      top = Math.max(top, -footY(sim));
    });
    const { jumpHeight, jumpDistance } = DEFAULTS.dash;
    expect(Math.abs(top - jumpHeight) / jumpHeight).toBeLessThan(0.05);
    expect(landing).not.toBeNull();
    expect((landing as unknown as number) - (takeoff as unknown as number)).toBeGreaterThan(jumpDistance * 0.9);
  });

  it('공중에서 대시는 한 번만 되고, 그 뒤 점프는 대시 점프가 아니다', () => {
    // 다시 쓸 시간을 없애, 공중에서 두 번 누른 것이 땅에 닿기 전에 오게 한다
    const config = cloneConfig(DEFAULTS);
    config.dash.cooldownSeconds = 0;
    const { sim, input } = setup(FLAT, UNLOCKED, config);
    let top = 0;
    const x0 = sim.tori.position.x;
    // 예전에는 뛴 뒤 0.45초(dash.jumpFirstSeconds) 안의 대시가 대시 점프로 바뀌어, 첫 공중 대시를 그 뒤(0.47초)에 눌렀다
    run(sim, input, 120, (i, inp) => {
      inp.pressed.jump = i === 0 || i === 40;
      inp.pressed.dash = i === 28 || i === 40;
      top = Math.max(top, -footY(sim));
    });
    expect(top).toBeLessThan(DEFAULTS.jump.height * 1.05);
    // 공중 대시 한 번만 갔다
    expect(sim.tori.position.x - x0).toBeLessThan(DEFAULTS.dash.distance * 1.1);
    expect(sim.tori.position.x - x0).toBeGreaterThan(DEFAULTS.dash.distance * 0.8);
  });

  it('점프를 먼저 누르고 오르는 동안 대시하면 꼭대기는 보통 점프 높이 그대로이고 옆으로만 더 간다(2026-12-14 팀 회의)', () => {
    // 뛴 직후부터 꼭대기 바로 앞(0.43초)까지 여러 때에 대시를 누른다. 점프는 위로, 대시는 옆으로 따로 더해진다(dash.airArc)
    const plain = (() => {
      const { sim, input } = setup(FLAT);
      const x0 = sim.tori.position.x;
      let landedAt = 0;
      run(sim, input, 150, (i, inp) => {
        inp.moveX = 1;
        inp.pressed.jump = i === 0;
        if (i > 5 && landedAt === 0 && sim.tori.grounded) landedAt = sim.tori.position.x;
      });
      return landedAt - x0;
    })();
    for (const after of [1, 4, 10, 18, 26]) {
      const { sim, input } = setup(FLAT);
      let top = 0;
      const x0 = sim.tori.position.x;
      let landedAt = 0;
      run(sim, input, 150, (i, inp) => {
        inp.moveX = 1;
        inp.pressed.jump = i === 0;
        inp.pressed.dash = i === after;
        top = Math.max(top, -footY(sim));
        if (i > after + 5 && landedAt === 0 && sim.tori.grounded) landedAt = sim.tori.position.x;
      });
      expect({ after, top: top > DEFAULTS.jump.height * 0.95 && top < DEFAULTS.jump.height * 1.05 }).toEqual({ after, top: true });
      // 보통 점프보다 대시가 더한 만큼(걷기로 갔을 거리를 빼고 1m 넘게) 멀리 가고, 대시 점프보다는 짧다
      expect({ after, farther: landedAt - x0 > plain + 1 }).toEqual({ after, farther: true });
      expect(landedAt - x0).toBeLessThan(DEFAULTS.dash.jumpDistance);
    }
  });

  it('예전 설정(dash.jumpFirstSeconds 0.45초, dash.airArc 끔)을 켜면 점프 뒤의 대시가 대시 점프로 바뀌어 꼭대기가 dash.jumpHeight이다', () => {
    const config = cloneConfig(DEFAULTS);
    config.dash.jumpFirstSeconds = 0.45;
    config.dash.airArc = false;
    const { sim, input } = setup(FLAT, UNLOCKED, config);
    let top = 0;
    run(sim, input, 150, (i, inp) => {
      inp.moveX = 1;
      inp.pressed.jump = i === 0;
      inp.pressed.dash = i === 10;
      top = Math.max(top, -footY(sim));
    });
    expect(top).toBeGreaterThan(DEFAULTS.dash.jumpHeight * 0.95);
  });

  it('뛴 뒤 dash.jumpFirstSeconds가 지나 누른 대시는 옆으로만 가는 공중 대시다', () => {
    const { sim, input } = setup(FLAT);
    let top = 0;
    run(sim, input, 120, (i, inp) => {
      inp.moveX = 1;
      inp.pressed.jump = i === 0;
      inp.pressed.dash = i === 30;
      top = Math.max(top, -footY(sim));
    });
    expect(top).toBeLessThan(DEFAULTS.jump.height * 1.05);
  });

  /** 구멍 앞 발판 끝 0.15m 앞에서 뛴다. dash면 끝 2.2m 앞에서 대시를 시작해 대시 중에 뛴다. 건넜으면 착지한 x에서 구멍 오른쪽 끝을 뺀 값을 준다. */
  function crossGap(dash: boolean): number | null {
    const { sim, input } = setup(GAP);
    let dashed = false;
    let jumped = false;
    for (let i = 0; i < 600; i += 1) {
      const { x } = sim.tori.position;
      input.moveX = 1;
      if (dash && !dashed && x >= HOLE_LEFT - 2.2) {
        input.pressed.dash = true;
        dashed = true;
      }
      if (!jumped && x >= HOLE_LEFT - 0.15) {
        input.pressed.jump = true;
        jumped = true;
      }
      sim.step(input);
      if (jumped && sim.tori.grounded) break;
    }
    const { x, y } = sim.tori.position;
    if (y > 0) return null;
    return x - (HOLE_LEFT + HOLE);
  }

  it('보통 점프로는 4.87m 구멍을 건너지 못하고, 대시 점프로는 0.5m 넘게 남기고 건넌다', () => {
    expect(crossGap(false)).toBeNull();
    const margin = crossGap(true);
    expect(margin).not.toBeNull();
    expect(margin as number).toBeGreaterThan(0.5);
  });

  it('대시 시간이 지나면 다시 걷는 빠르기로 돌아온다', () => {
    const { sim, input } = setup(FLAT);
    run(sim, input, 40, (i, inp) => {
      inp.moveX = 1;
      inp.pressed.dash = i === 0;
    });
    expect(sim.tori.velocity.x).toBeCloseTo(DEFAULTS.move.maxSpeed, 5);
    expect(sim.tori.dashing).toBe(false);
    void FIXED_DT;
  });
});
