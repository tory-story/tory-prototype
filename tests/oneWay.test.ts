import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import type { RoomData, TerrainData } from '../src/rooms/rooms';
import { GI_SECTION } from '../src/rooms/giSection';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

/**
 * 한쪽 발판(TerrainData.oneWay, 2026-12-14 팀 회의). 아래에서는 뚫고 오르고, 위에서는 디딘다.
 * 테스트 방은 바닥 윗면이 y = 0이고, x 12~15에 두께 0.2m의 발판이 바닥 위 lift(m)에 떠 있다.
 */
function slab(lift: number, oneWay: boolean): TerrainData {
  const top = -lift;
  return {
    points: [
      { x: 12, y: top },
      { x: 15, y: top },
      { x: 15, y: top + 0.2 },
      { x: 12, y: top + 0.2 },
    ],
    surface: 'normal',
    oneWay,
  };
}

function setup(lift: number, oneWay = true, spawnX = 13.5) {
  const data: RoomData = { ...room([ground(0, 40), slab(lift, oneWay)]), spawn: { x: spawnX, y: -0.5 } };
  const sim = new Simulation(cloneConfig(DEFAULTS), data, 'B', {});
  const input = createInputState();
  for (let i = 0; i < 20; i += 1) sim.step(input);
  return { sim, input };
}

function run(sim: Simulation, input: InputState, frames: number, script: (frame: number, input: InputState) => void): void {
  for (let i = 0; i < frames; i += 1) {
    script(i, input);
    sim.step(input);
  }
}

const footY = (sim: Simulation): number => sim.tori.position.y + sim.tori.standDistance;

describe('한쪽 발판', () => {
  it('발판 밑에서 곧게 뛰면 발판을 뚫고 올라 윗면에 선다. 한쪽 발판이 아니면 머리가 밑면에 걸려 바닥으로 돌아온다', () => {
    for (const oneWay of [true, false]) {
      const { sim, input } = setup(1.0, oneWay);
      expect(footY(sim)).toBeCloseTo(0, 1);
      run(sim, input, 90, (i, inp) => {
        inp.pressed.jump = i === 0;
      });
      expect({ oneWay, grounded: sim.tori.grounded }).toEqual({ oneWay, grounded: true });
      expect({ oneWay, onTop: Math.abs(footY(sim) - -1.0) < 0.05 }).toEqual({ oneWay, onTop: oneWay });
    }
  });

  it('윗면에 선 채 걷고 서 있어도 빠지지 않고, 끝에서 걸어 나가면 바닥으로 떨어진다', () => {
    const { sim, input } = setup(1.0);
    run(sim, input, 90, (i, inp) => {
      inp.pressed.jump = i === 0;
    });
    expect(footY(sim)).toBeCloseTo(-1.0, 1);
    run(sim, input, 120, () => undefined);
    expect(footY(sim)).toBeCloseTo(-1.0, 1);
    // 오른쪽 끝(15)까지 걸어 나가면 떨어진다
    run(sim, input, 150, (_, inp) => {
      inp.moveX = 1;
    });
    expect(sim.tori.position.x).toBeGreaterThan(15.3);
    expect(footY(sim)).toBeCloseTo(0, 1);
  });

  it('위에서 내려앉으면 디딘다. 발판 옆에서 뛰어 위로 내려앉아도 같다', () => {
    const { sim, input } = setup(1.0, true, 10);
    // 왼쪽 바닥에서 오른쪽으로 걸으며 뛰어 발판 위로 내려앉는다
    let landed = false;
    run(sim, input, 150, (i, inp) => {
      inp.moveX = sim.tori.position.x < 13 ? 1 : 0;
      inp.pressed.jump = i === 10;
      if (i > 20 && sim.tori.grounded && Math.abs(footY(sim) - -1.0) < 0.05) landed = true;
    });
    expect(landed).toBe(true);
  });

  it('바닥에서 걸어 발판 밑과 옆을 지나간다(낮게 떠 있어 몸이 걸치는 발판도)', () => {
    // 밑면이 바닥 위 0.3m라 몸통이 걸리는 높이다. 한쪽 발판이 아니면 막힌다
    for (const oneWay of [true, false]) {
      const { sim, input } = setup(0.5, oneWay, 8);
      run(sim, input, 240, (_, inp) => {
        inp.moveX = 1;
      });
      const passed = sim.tori.position.x > 16 && Math.abs(footY(sim)) < 0.05;
      expect({ oneWay, passed }).toEqual({ oneWay, passed: oneWay });
    }
  });

  it('기 구간의 떠 있는 판(임시 발판, 사다리, 긴 발판, 디자인 담당의 통로 발판, 받침대)은 한쪽 발판이고, 바닥과 계단은 아니다', () => {
    const terrain = GI_SECTION.terrain;
    const oneWay = terrain.filter((piece) => piece.oneWay);
    // 큰 방 13(인물이 선 두 칸, 고리의 승강장과 긴 판, 뚜껑 밑의 겹친 판 7, 독니의 곁 발판, 뚜껑), 임시 계단 2, 긴 발판 1,
    // 세로 통로의 디자인 담당 발판 3과 임시 판 1, 위층 왼쪽 끝 방의 받침대 1. 리프트는 땅 목록에 들지 않는다(10절 5, 6단계)
    expect(oneWay.length).toBeGreaterThanOrEqual(21);
    for (const piece of oneWay) {
      const ys = piece.points.map(({ y }) => y);
      // 떠 있는 판이라 두께가 1m를 넘지 않는다
      expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(1);
    }
  });
});
