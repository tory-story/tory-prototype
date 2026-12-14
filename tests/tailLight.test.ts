import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { SimEvent } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { wakeTotal } from '../src/state/rewind';

beforeAll(() => initPhysics());

/**
 * 꼬리 불빛과 꼬리 게이지(PLAN 6.2). 공격이 적이나 나무상자에 맞을 때마다 config의 tailGauge만큼 게이지가 차고, 다 차면 꺼진 불빛 하나가 켜진다.
 * 큰 경비 몬스터, 첫 전투 상대, 보스를 맞힐 때 차는 것은 tests/guards.test.ts, firstFight.test.ts, boss.test.ts가 본다.
 * 불빛이 다 켜져 있으면 차지 않는다. 불빛과 게이지는 회귀해도 남는다.
 */
const FULL = DEFAULTS.tail.sections;
/** 덫과 바위를 뺀 방 */
const NO_HAZARDS: RoomData = { ...GI_SECTION, traps: [], boulders: [] };
const [CRATE] = GI_SECTION.crates ?? [];
const SMALL = GI_SECTION.guards?.find(({ id }) => id === 'scene-1-guard');

/** at(발밑)에 선 토리. tailGauge의 값을 gauge로 바꾼다. */
function standAt(at: Point, initial: Partial<GameState>, gauge: Partial<typeof DEFAULTS.tailGauge> = {}): Simulation {
  const config = cloneConfig(DEFAULTS);
  Object.assign(config.tailGauge, gauge);
  const sim = new Simulation(config, NO_HAZARDS, 'B', initial);
  sim.enterRoom(NO_HAZARDS, { x: at.x, y: at.y - 0.5 });
  return sim;
}

/** seconds 동안 period 스텝마다 공격을 누르며 일어난 일을 모은다. facing 쪽으로 걷다가 near가 참이면 멈춰 친다. */
function swing(sim: Simulation, seconds: number, near: () => boolean = () => true, facing = 1): SimEvent[] {
  const input = createInputState();
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
    input.pressed = createInputState().pressed;
    const close = near();
    input.moveX = close ? 0 : facing;
    input.pressed.attack = close && i % 15 === 0;
    sim.step(input);
    events.push(...sim.drainEvents());
  }
  return events;
}

describe('꼬리 게이지', () => {
  it('나무상자를 부수면 정한 양만큼 차고, 불빛은 그대로다', () => {
    const sim = standAt({ x: CRATE.x - 0.6, y: CRATE.y }, { rewinds: 1, lights: 1 }, { crate: 0.3 });
    const events = swing(sim, 2);
    expect(events).toContain('crate-break');
    expect(sim.state.gauge).toBeCloseTo(0.3, 6);
    expect(sim.state.lights).toBe(1);
  });

  it('불빛이 다 켜져 있으면 나무상자를 부숴도 차지 않는다', () => {
    const sim = standAt({ x: CRATE.x - 0.6, y: CRATE.y }, {}, { crate: 0.3 });
    expect(swing(sim, 2)).toContain('crate-break');
    expect(sim.state).toMatchObject({ lights: FULL, gauge: 0 });
  });

  it('다 차면 꺼진 불빛 하나가 켜지고 게이지가 빈다', () => {
    const sim = standAt({ x: CRATE.x - 0.6, y: CRATE.y }, { rewinds: 1, lights: 1, gauge: 0.8 }, { crate: 0.3 });
    const events = swing(sim, 2);
    expect(events).toContain('light-on');
    expect(sim.state).toMatchObject({ lights: 2, gauge: 0 });
  });

  it('작은 경비 몬스터를 맞히면(한 번에 쓰러진다) smallGuard만큼 찬다', () => {
    if (!SMALL) throw new Error('#1의 작은 경비 몬스터가 방 데이터에 없다');
    const front = SMALL.x + (SMALL.facing * SMALL.width) / 2;
    const sim = standAt({ x: front + SMALL.facing * 1.4, y: SMALL.y }, { rewinds: 1, lights: 1 }, { smallGuard: 0.4 });
    const gap = (): number => Math.abs(sim.tori.position.x - front);
    const events = swing(sim, 6, () => gap() < 0.75 || sim.state.guardsDown.includes(SMALL.id), -SMALL.facing);
    expect(events).toContain('guard-down');
    expect(sim.state.gauge).toBeCloseTo(0.4, 6);
  });

  it('불빛과 게이지는 회귀해도 남는다', () => {
    const sim = standAt({ x: CRATE.x - 3, y: CRATE.y }, { rewinds: 1, lights: 2, gauge: 0.5 });
    expect(sim.cutTail()).toBe(true);
    expect(sim.state.lights).toBe(1);
    swing(sim, DEFAULTS.cut.rewindSeconds + wakeTotal(DEFAULTS.cut) + 0.2, () => false, 0);
    expect(sim.state).toMatchObject({ lights: 1, gauge: 0.5, rewinds: 2 });
  });
});
