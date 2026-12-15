import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_BRIDGE_GAP } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

/**
 * 대시와, 점프에 대시를 붙이기(PLAN 2.7, 10절 묶음 타). 점프는 세로만, 대시는 가로만 바꾸고 둘은 따로 더해진다(2026-12-15 개발 담당).
 * 평지에서 재고, #3 다리의 끊긴 자리와 같은 폭의 구멍을 건너는지 본다. 테스트 방은 바닥 윗면이 y = 0이다.
 */
const FLAT: RoomData = { ...room([ground(0, 80)]), spawn: { x: 10, y: -0.5 } };
/** #3 다리의 끊긴 자리(4m)와 같은 폭의 구멍. 깊이는 6m다 */
const HOLE = (GI_BRIDGE_GAP.right - GI_BRIDGE_GAP.left) / 150;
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

/** 평지에서 한 번 뛴 것. 스텝으로 적은 때에 키를 누르고(없으면 누르지 않는다), 오른쪽은 처음부터 누른 채다. */
interface Leap {
  /** 꼭대기에서 발밑의 높이(m) */
  top: number;
  /** 뜬 자리에서 내려선 자리까지(m) */
  flew: number;
  /** 첫 키를 누른 때부터 내려설 때까지 간 거리에서 같은 시간을 걸었을 거리를 뺀 것(m). 대시가 더한 거리다. */
  gained: number;
}

function leap({ jump, dash = [], config = cloneConfig(DEFAULTS) }: { jump: number; dash?: readonly number[]; config?: GameConfig }): Leap {
  const { sim, input } = setup(FLAT, UNLOCKED, config);
  run(sim, input, 10, (_, inp) => (inp.moveX = 1));
  const x0 = sim.tori.position.x;
  let top = 0;
  let off: number | null = null;
  for (let i = 0; i < 200; i += 1) {
    const before = sim.tori.position.x;
    input.pressed.jump = i === jump;
    input.pressed.dash = dash.includes(i);
    sim.step(input);
    top = Math.max(top, -footY(sim));
    if (off === null && i >= jump && !sim.tori.grounded) off = before;
    if (off !== null && sim.tori.grounded) {
      const { x } = sim.tori.position;
      return { top, flew: x - off, gained: x - x0 - (i + 1) * FIXED_DT * config.move.maxSpeed };
    }
  }
  throw new Error('내려서지 않았다');
}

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

  it('점프에 대시를 붙이면 어느 키를 먼저 눌러도 꼭대기는 보통 점프 높이이고, 대시가 더하는 거리도 같다(2026-12-15)', () => {
    const plain = leap({ jump: 0 });
    expect(Math.abs(plain.top - DEFAULTS.jump.height)).toBeLessThan(DEFAULTS.jump.height * 0.05);
    expect(Math.abs(plain.gained)).toBeLessThan(0.1);
    // 대시가 걷기보다 더 간 거리. 잦아드는 동안 걷는 빠르기 밑으로는 내려가지 않아 (대시 거리 - 같은 시간을 걸은 거리)보다 조금 길다
    const { distance, seconds } = DEFAULTS.dash;
    const extra = distance - seconds * DEFAULTS.move.maxSpeed;
    const cases = [
      // 함께, 그리고 뛴 직후부터 내려오는 동안(0.57초)까지
      ...[0, 1, 4, 10, 18, 26, 34].map((after) => ({ name: `점프 ${after}스텝 뒤 대시`, jump: 0, dash: [after] })),
      // 대시하는 동안(0.22초, 13스텝)
      ...[1, 3, 6, 9, 12].map((after) => ({ name: `대시 ${after}스텝 뒤 점프`, jump: after, dash: [0] })),
    ];
    for (const { name, jump, dash } of cases) {
      const { top, gained } = leap({ jump, dash });
      expect({ name, top: Math.abs(top - plain.top) < 0.05 }).toEqual({ name, top: true });
      expect(gained, name).toBeGreaterThan(extra);
      expect(gained, name).toBeLessThan(extra + 0.25);
    }
  });

  it('대시가 끝난 뒤에 뛰면 보통 점프만큼만 간다', () => {
    // 대시 시간 0.22초(13스텝)가 끝난 뒤 2스텝(0.03초)에 뛴다. 2026-12-15까지는 이때도 7m를 가는 대시 점프였다
    const { top, flew } = leap({ jump: 15, dash: [0] });
    const plain = leap({ jump: 0 });
    expect(Math.abs(top - plain.top)).toBeLessThan(0.05);
    expect(Math.abs(flew - plain.flew)).toBeLessThan(0.15);
  });

  it('땅에서 대시하다 뛰면 그 대시가 이번 점프의 대시다. 다시 쓸 시간이 지나도 내려서기 전에는 또 대시하지 않는다', () => {
    const once = leap({ jump: 3, dash: [0] });
    // 대시를 시작하고 0.5초(다시 쓸 시간)가 지난 스텝들에 또 누른다. 아직 공중이다
    const twice = leap({ jump: 3, dash: [0, 32, 36, 40] });
    expect(twice.gained).toBeCloseTo(once.gained, 6);
  });

  it('공중 대시 동안 높이를 지키는 설정(dash.airArc 끔)에서는 꼭대기 앞에서 대시하는 동안 떨어지지 않는다', () => {
    const config = cloneConfig(DEFAULTS);
    config.dash.airArc = false;
    const { sim, input } = setup(FLAT, UNLOCKED, config);
    const heights: number[] = [];
    run(sim, input, 40, (i, inp) => {
      inp.moveX = 1;
      inp.pressed.jump = i === 0;
      inp.pressed.dash = i === 20;
      if (sim.tori.dashing) heights.push(-footY(sim));
    });
    expect(heights.length).toBeGreaterThan(10);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.01);
  });

  it('공중에서 대시는 한 번만 되고, 공중에서 다시 뛰지 못한다', () => {
    // 다시 쓸 시간을 없애, 공중에서 두 번 누른 것이 땅에 닿기 전에 오게 한다
    const config = cloneConfig(DEFAULTS);
    config.dash.cooldownSeconds = 0;
    const { sim, input } = setup(FLAT, UNLOCKED, config);
    let top = 0;
    const x0 = sim.tori.position.x;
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

  /** 구멍 앞 발판 끝의 before(m) 앞에서 뛴다. dash면 0.1초 뒤에 대시를 붙인다. 건넜으면 내려선 x에서 구멍 오른쪽 끝을 뺀 값을 준다. */
  function crossGap(before: number, dash: boolean): number | null {
    const { sim, input } = setup(GAP);
    let jumpedAt = -1;
    for (let i = 0; i < 600; i += 1) {
      input.moveX = 1;
      input.pressed.jump = jumpedAt < 0 && sim.tori.position.x >= HOLE_LEFT - before;
      if (input.pressed.jump) jumpedAt = i;
      input.pressed.dash = dash && jumpedAt >= 0 && i === jumpedAt + 6;
      sim.step(input);
      if (jumpedAt >= 0 && sim.tori.grounded) break;
    }
    const { x, y } = sim.tori.position;
    if (y > 0) return null;
    return x - (HOLE_LEFT + HOLE);
  }

  it('보통 점프로는 4m 구멍을 건너지 못하고, 대시를 붙이면 끝의 0.8m 앞부터 건넌다', () => {
    expect(HOLE).toBeCloseTo(4, 6);
    for (const before of [0, 0.2, 0.4, 0.6, 0.8]) {
      expect(crossGap(before, false), `보통 점프 ${before}m 앞`).toBeNull();
      expect(crossGap(before, true), `대시를 붙여 ${before}m 앞`).not.toBeNull();
    }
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
