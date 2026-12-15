import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';

/**
 * 한쪽 발판에서 뜻하지 않게 아래로 빠지지 않는다(PLAN 10절 8단계). 이 게임에는 아래 키와 앉기가 없어 일부러 내려가는 방법도 없다.
 * 2026-12-15에 재 보니 멈춘 발판에서는 서 있기, 뛰기, 치기, 쓰러지기, 높은 데서 떨어지기 모두 빠지지 않았고,
 * 오르는 리프트 위에서 뛰면 내려오는 발밑으로 판이 치고 올라와 판을 뚫고 떨어졌다(sim/lifts.ts의 catchRising).
 */

beforeAll(async () => {
  await initPhysics();
});

const m = (px: number): number => px / 150;
const WAY: RoomData = { ...GI_SECTION, duels: [], keyDoors: [], guards: [], traps: [], boulders: [], launchers: [], rockDrops: [], pits: [] };
/** 등이 달린 방의 긴 발판(그림, 한쪽 발판). 바닥에서 3.55m 위다. */
const LONG = { left: m(5686), right: m(6926), top: m(206) };

type Play = (input: InputState, step: number) => void;
const PLAYS: Record<string, Play> = {
  서기: () => {},
  '제자리 점프': (input, step) => {
    if (step % 70 === 0) input.pressed.jump = true;
  },
  '공격 연타': (input, step) => {
    if (step % 9 === 0) input.pressed.attack = true;
  },
  '점프하며 공격': (input, step) => {
    if (step % 60 === 0) input.pressed.jump = true;
    if (step % 60 === 25 || step % 60 === 40) input.pressed.attack = true;
  },
};

function start(spawn: { x: number; y: number }): { sim: Simulation; input: InputState } {
  const sim = new Simulation(cloneConfig(DEFAULTS), { ...WAY, spawn }, 'B', {});
  return { sim, input: createInputState() };
}

describe('한쪽 발판', () => {
  it('멈춘 발판 위에서 서 있기, 제자리 점프, 공격 연타, 점프하며 공격, 쓰러지기를 해도 뚫고 떨어지지 않는다', () => {
    const x = m(6200);
    for (const [name, play] of Object.entries(PLAYS)) {
      const { sim, input } = start({ x, y: LONG.top - 0.5 });
      let lowest = -Infinity;
      for (let step = 0; step < Math.round(4 / FIXED_DT); step += 1) {
        play(input, step);
        sim.step(input);
        lowest = Math.max(lowest, sim.tori.position.y + sim.tori.standDistance - LONG.top);
      }
      expect({ name, sank: lowest < 0.05 }).toEqual({ name, sank: true });
    }
    // 길의 체력이 다 깎여 쓰러져도 발판 위에 남는다
    const { sim, input } = start({ x, y: LONG.top - 0.5 });
    for (let step = 0; step < 30; step += 1) sim.step(input);
    sim.hazards.collapse(sim.tori, 1);
    for (let step = 0; step < Math.round(3 / FIXED_DT); step += 1) sim.step(input);
    expect(sim.tori.position.y + sim.tori.standDistance - LONG.top).toBeLessThan(0.05);
  });

  it('오르는 리프트 위에서 뛰거나 뛰며 쳐도 판을 뚫고 떨어지지 않고 판 위에 다시 내려선다', () => {
    const lift = GI_SECTION.lifts!.find(({ id }) => id === 'scene-6-lift')!;
    const middle = (lift.left + lift.right) / 2;
    for (const attack of [false, true]) {
      for (const at of [1, 2, 3]) {
        const { sim, input } = start({ x: m(6200), y: LONG.top - 0.5 });
        for (let step = 0; step < Math.round(6 / FIXED_DT) && sim.tori.position.x < middle; step += 1) {
          input.moveX = 1;
          sim.step(input);
        }
        input.moveX = 0;
        const plank = sim.lifts.items.find(({ data }) => data.id === lift.id)!;
        let rising = 0;
        let below = 0;
        for (let step = 0; step < Math.round(9 / FIXED_DT); step += 1) {
          if (plank.moving) rising += FIXED_DT;
          if (rising > 0 && Math.abs(rising - at) < FIXED_DT / 2) input.pressed.jump = true;
          if (attack && rising > 0 && Math.abs(rising - at - 0.2) < FIXED_DT / 2) input.pressed.attack = true;
          sim.step(input);
          below = Math.max(below, sim.tori.position.y + sim.tori.standDistance - plank.top);
        }
        expect({ attack, at, below: below < 0.1 }).toEqual({ attack, at, below: true });
        // 위 끝(입구 층)에 멈춘 판 위에 서 있다
        expect(plank.top).toBeCloseTo(lift.high, 6);
        expect(plank.riding(sim.tori)).toBe(true);
      }
    }
  });
});
