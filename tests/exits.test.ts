import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import type { RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

// 구간 끝의 출구(PLAN 9절, 10절 묶음 가-1)
class Walker {
  readonly sim: Simulation;
  readonly input = createInputState();

  constructor(roomData: RoomData, lookup: (room: number) => RoomData | undefined) {
    this.sim = new Simulation(cloneConfig(DEFAULTS), roomData, 'B', {}, lookup);
  }

  get x(): number {
    return this.sim.tori.torso.translation().x;
  }

  /** 오른쪽으로 걷다가 until이 참이 되면 참을 준다 */
  walk(seconds: number, until: () => boolean): boolean {
    this.input.moveX = 1;
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
      this.sim.step(this.input);
      if (until()) return true;
    }
    return false;
  }
}

describe('출구', () => {
  it('출구에 들어서면 다음 방의 도착 자리로 옮기고, 아직 없는 방이면 옮기지 않는다', () => {
    const next: RoomData = { ...room([ground(0, 30)]), number: 91, spawn: { x: 20, y: -0.5 } };
    const first: RoomData = {
      ...room([ground(0, 30)]),
      number: 90,
      exits: [{ x: 12, y: 0, width: 1, height: 2, to: 91, arrive: { x: 5, y: -0.5 } }],
    };
    const run = new Walker(first, (n) => (n === 91 ? next : undefined));
    expect(run.walk(6, () => run.sim.state.room === 91)).toBe(true);
    expect(run.sim.roomData).toBe(next);
    expect(Math.abs(run.x - 5)).toBeLessThan(0.3);

    const nowhere: RoomData = { ...first, exits: [{ x: 12, y: 0, width: 1, height: 2, to: 92 }] };
    const stay = new Walker(nowhere, () => undefined);
    expect(stay.walk(6, () => stay.sim.missingRoom !== null)).toBe(true);
    expect(stay.sim.state.room).toBe(90);
    // 출구에 서 있는 동안에는 한 번만 알린다
    stay.walk(1, () => false);
    expect(stay.sim.drainEvents().filter((event) => event === 'no-room')).toHaveLength(1);
  });
});
