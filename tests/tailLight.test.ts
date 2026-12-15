import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { SimEvent } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { PLAYED } from '../src/state/memory';
import { wakeTotal } from '../src/state/rewind';

beforeAll(() => initPhysics());

/**
 * 꼬리 불빛과 꼬리 게이지(PLAN 6.2, 2026-12-15 개발 담당 결정). 불빛 셋은 최대 목숨이고 다시 켜지지 않는다. 꼬리 게이지는 새 판에 가득 차 있고,
 * 자르면 빈다. 공격이 맞으면 맞은 자리에서 영혼 빛이 나와 토리에게 날아가고, 닿을 때 config의 tailGauge만큼 찬다.
 * 가득 차야 다음 불빛을 쓸 수 있다. 큰 경비 몬스터, 첫 전투 상대, 보스는 tests/guards.test.ts, firstFight.test.ts, boss.test.ts가 본다.
 * 덜 찬 채 쓰러져 탈락하는 것은 tests/road.test.ts와 duel.test.ts가 본다.
 */
const FULL = DEFAULTS.tail.sections;
/** 덫과 바위를 뺀 방 */
const NO_HAZARDS: RoomData = { ...GI_SECTION, traps: [], boulders: [] };
const [CRATE] = GI_SECTION.crates ?? [];
const SCARECROW = GI_SECTION.scarecrows?.find(({ id }) => id === 'scene-1-scarecrow');

/** at(발밑)에 선 토리. tailGauge의 값을 gauge로 바꾼다. */
function standAt(at: Point, initial: Partial<GameState>, gauge: Partial<typeof DEFAULTS.tailGauge> = {}): Simulation {
  const config = cloneConfig(DEFAULTS);
  Object.assign(config.tailGauge, gauge);
  // #1의 친구 인물이 곁의 상자를 깨 보이면 빛이 더 나오므로, 친구는 떠난 것으로 둔다(sim/friendPlay.ts)
  const sim = new Simulation(config, NO_HAZARDS, 'B', { ...initial, memory: { [PLAYED.friendLeft]: true, ...initial.memory } });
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

/** 영혼 빛이 다 닿거나 사라질 때까지 가만히 둔다 */
function settle(sim: Simulation): SimEvent[] {
  return swing(sim, 2, () => false, 0);
}

describe('꼬리 게이지', () => {
  it('새 판에는 가득 차 있어 처음 쓰러졌을 때 늘 자를 수 있고, 자르면 불빛 하나가 꺼지며 게이지가 빈다. 회귀해도 빈 채다', () => {
    const sim = standAt({ x: CRATE.x - 3, y: CRATE.y }, {});
    expect(sim.state).toMatchObject({ lights: FULL, gauge: 1 });
    expect(sim.cutTail()).toBe(true);
    expect(sim.state).toMatchObject({ lights: FULL - 1, gauge: 0 });
    swing(sim, DEFAULTS.cut.rewindSeconds + wakeTotal(DEFAULTS.cut) + 0.2, () => false, 0);
    expect(sim.state).toMatchObject({ lights: FULL - 1, gauge: 0, rewinds: 1 });
    expect(sim.cutTail()).toBe(false);
  });

  it('나무상자를 부수면 영혼 빛이 나와 토리에 닿을 때 정한 양만큼 찬다. 불빛은 그대로다', () => {
    const sim = standAt({ x: CRATE.x - 0.6, y: CRATE.y }, { rewinds: 1, lights: 1, gauge: 0 }, { crate: 0.3 });
    const input = createInputState();
    input.pressed.attack = true;
    let broke = false;
    for (let i = 0; i < 120 && !broke; i += 1) {
      input.pressed.attack = i % 15 === 0;
      sim.step(input);
      broke = sim.drainEvents().includes('crate-break');
    }
    expect(broke).toBe(true);
    // 부서진 순간에는 빛이 상자 자리에 있고 게이지는 그대로다
    expect(sim.souls.length).toBeGreaterThanOrEqual(DEFAULTS.soul.minMotes);
    expect(sim.souls.every((mote) => mote.absorbing)).toBe(true);
    expect(sim.state.gauge).toBe(0);
    settle(sim);
    expect(sim.souls).toHaveLength(0);
    expect(sim.state.gauge).toBeCloseTo(0.3, 6);
    expect(sim.state.lights).toBe(1);
  });

  it('빛은 맞은 자리에서 나와 토리의 몸통 쪽으로 다가간다', () => {
    const sim = standAt({ x: CRATE.x - 0.6, y: CRATE.y }, { rewinds: 1, lights: 1, gauge: 0 });
    const at = { x: CRATE.x, y: CRATE.y - CRATE.size / 2 };
    sim.releaseSoul(at, 'crate');
    const start = Math.max(...sim.souls.map((mote) => Math.hypot(mote.x - at.x, mote.y - at.y)));
    expect(start).toBeLessThan(0.2);
    const gap = (): number => Math.min(...sim.souls.map((mote) => Math.hypot(mote.x - sim.tori.position.x, mote.y - sim.tori.position.y)));
    const first = gap();
    swing(sim, 0.3, () => false, 0);
    if (sim.souls.length > 0) expect(gap()).toBeLessThan(first);
    settle(sim);
    expect(sim.state.gauge).toBeCloseTo(DEFAULTS.tailGauge.crate, 6);
  });

  it('가득 차면 다음 불빛을 쓸 수 있다고 알리고(tail-full), 꺼진 불빛은 다시 켜지지 않는다', () => {
    const sim = standAt({ x: CRATE.x - 0.6, y: CRATE.y }, { rewinds: 1, lights: 1, gauge: 0.8 }, { crate: 0.3 });
    expect(sim.cutTail()).toBe(false);
    const events = [...swing(sim, 1), ...settle(sim)];
    expect(events).toContain('crate-break');
    expect(events).toContain('tail-full');
    expect(sim.state).toMatchObject({ lights: 1, gauge: 1 });
    expect(sim.cutTail()).toBe(true);
    expect(sim.state).toMatchObject({ lights: 0, gauge: 0 });
  });

  it('가득 찼으면 빛이 날아가지 않고 그 자리에서 떠올라 사라진다. 게이지는 그대로다', () => {
    const sim = standAt({ x: CRATE.x - 0.6, y: CRATE.y }, {});
    expect(swing(sim, 1)).toContain('crate-break');
    expect(sim.souls.length).toBeGreaterThan(0);
    expect(sim.souls.every((mote) => !mote.absorbing && mote.value === 0)).toBe(true);
    const rising = sim.souls[0].y;
    swing(sim, 0.3, () => false, 0);
    if (sim.souls.length > 0) expect(sim.souls[0].y).toBeLessThan(rising);
    settle(sim);
    expect(sim.souls).toHaveLength(0);
    expect(sim.state).toMatchObject({ lights: FULL, gauge: 1 });
  });

  it('켜진 불빛이 없으면 빛이 날아가지 않고 게이지도 차지 않는다', () => {
    const sim = standAt({ x: CRATE.x - 0.6, y: CRATE.y }, { rewinds: FULL, lights: 0, gauge: 0 });
    expect(swing(sim, 1)).toContain('crate-break');
    expect(sim.souls.every((mote) => !mote.absorbing)).toBe(true);
    settle(sim);
    expect(sim.state).toMatchObject({ lights: 0, gauge: 0 });
  });

  it('날아가는 빛까지 세어 가득 찰 만큼이면 그 뒤에 나온 빛은 날아가지 않는다', () => {
    const sim = standAt({ x: CRATE.x - 3, y: CRATE.y }, { rewinds: 1, lights: 1, gauge: 0.9 });
    sim.releaseSoul({ x: CRATE.x, y: CRATE.y - 0.3 }, 'firstFight');
    expect(sim.souls.every((mote) => mote.absorbing)).toBe(true);
    const before = sim.souls.length;
    sim.releaseSoul({ x: CRATE.x, y: CRATE.y - 0.3 }, 'firstFight');
    expect(sim.souls.slice(before).every((mote) => !mote.absorbing)).toBe(true);
  });

  it('허수아비를 맞히면 쓰러지지 않고 휘청이며, 맞을 때마다 scarecrow만큼 찬다', () => {
    if (!SCARECROW) throw new Error('#1의 허수아비가 방 데이터에 없다');
    const sim = standAt({ x: SCARECROW.x - 0.75, y: SCARECROW.y }, { rewinds: 1, lights: 1, gauge: 0 }, { scarecrow: 0.3 });
    const events = swing(sim, 0.7, () => true, 1);
    expect(events).toContain('guard-hit');
    const [scarecrow] = sim.scarecrows;
    expect(scarecrow.hits).toBeGreaterThan(0);
    expect(sim.state.guardsDown).toEqual([]);
    // 눌러 둔 2타가 이어 나와 한 번 더 맞을 수 있다
    settle(sim);
    expect(sim.state.gauge).toBeCloseTo(0.3 * scarecrow.hits, 6);
  });

  it('자르면 날아가던 빛도 사라져, 회귀한 뒤 게이지가 빈 채로 시작한다', () => {
    const sim = standAt({ x: CRATE.x - 3, y: CRATE.y }, { rewinds: 1, lights: 2, gauge: 1 });
    sim.releaseSoul({ x: CRATE.x, y: CRATE.y - 0.3 }, 'bigGuard');
    expect(sim.cutTail()).toBe(true);
    expect(sim.souls).toHaveLength(0);
    swing(sim, DEFAULTS.cut.rewindSeconds + wakeTotal(DEFAULTS.cut) + 0.2, () => false, 0);
    expect(sim.state).toMatchObject({ lights: 1, gauge: 0, rewinds: 2 });
  });
});
