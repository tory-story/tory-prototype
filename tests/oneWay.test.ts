import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_CATWALK, GI_SECTION } from '../src/rooms/giSection';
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

/**
 * 위층 왼쪽 방(#7)의 쇠 다리(2026-12-16). 계단을 비탈인 한쪽 발판으로 적어, 위에서는 걸어 오르내리고 아래에서는 뚫고 오른다.
 */
describe('쇠 다리의 계단(비탈인 한쪽 발판)', () => {
  const { landing, deck, stairFoot, stairTop, end, left } = GI_CATWALK;
  /** 긴 판의 오른쪽 끝 가까이 */
  const far = end - 100;
  const feet = (sim: Simulation): number => sim.tori.position.y + sim.tori.standDistance;
  const run = (sim: Simulation, input: InputState, seconds: number, each: (step: number) => void = () => {}): void => {
    for (let step = 0; step < Math.round(seconds / FIXED_DT); step += 1) {
      each(step);
      sim.step(input);
    }
  };
  /** 계단에서 x의 윗면 */
  const stair = (x: number): number => m(landing) + ((m(deck) - m(landing)) * (x - m(stairFoot))) / (m(stairTop) - m(stairFoot));

  it('건물 계단의 칸에서 오른쪽으로 걷기만 하면 계단참과 계단을 지나 긴 판의 끝까지 가고, 왼쪽으로 걸으면 되돌아온다', () => {
    const { sim, input } = start({ x: m(4400), y: m(landing) - 0.5 });
    run(sim, input, 0.5);
    input.moveX = 1;
    let airborne = 0;
    run(sim, input, 6, () => {
      if (sim.tori.position.x >= m(far)) input.moveX = 0;
      if (!sim.tori.grounded) airborne += 1;
    });
    expect(sim.tori.position.x).toBeGreaterThan(m(far) - 0.1);
    expect(feet(sim)).toBeCloseTo(m(deck), 1);
    expect(airborne).toBeLessThan(3);
    input.moveX = -1;
    run(sim, input, 6, () => {
      if (sim.tori.position.x <= m(4400)) input.moveX = 0;
    });
    expect(feet(sim)).toBeCloseTo(m(landing), 1);
    expect(sim.tori.position.x).toBeLessThan(m(4400) + 0.1);
  });

  it('계단을 오르다 멈춰 서 있거나, 뛰거나, 쳐도 미끄러지거나 뚫고 떨어지지 않는다', () => {
    const x = m((stairFoot + stairTop) / 2);
    for (const [name, play] of Object.entries(PLAYS)) {
      const { sim, input } = start({ x: m(4500), y: m(landing) - 0.5 });
      run(sim, input, 0.3);
      input.moveX = 1;
      run(sim, input, 3, () => {
        if (sim.tori.position.x >= x) input.moveX = 0;
      });
      const stood = sim.tori.position.x;
      let sank = 0;
      run(sim, input, 4, (step) => {
        play(input, step);
        // 몸은 높은 쪽 모서리로 닿아 가운데의 발밑은 윗면보다 조금 떠 있다
        sank = Math.max(sank, feet(sim) - stair(sim.tori.position.x));
      });
      expect({ name, held: sank < 0.05, at: Math.abs(stood - x) < 0.5 }).toEqual({ name, held: true, at: true });
      // 치는 동작은 평지에서도 한 번에 조금씩 앞으로 나가므로, 미끄러지는지는 치지 않을 때만 본다
      if (!name.includes('공격')) expect({ name, slid: Math.abs(sim.tori.position.x - stood) > 0.1 }).toEqual({ name, slid: false });
    }
  });

  it('계단 위 어디에 바로 놓여도(주소의 at, 전체 맵 보기) 그 자리에 서 있다', () => {
    for (let px = stairFoot + 20; px < stairTop; px += 24) {
      const { sim, input } = start({ x: m(px), y: stair(m(px)) });
      run(sim, input, 1);
      expect({ px, sank: feet(sim) - stair(m(px)) > 0.05 }).toEqual({ px, sank: false });
    }
  });

  it('계단과 그 둘레를 마구 걷고 뛰고 대시하고 쳐도 계단을 뚫고 떨어지지 않는다', () => {
    let seed = 7;
    const roll = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const on = (sim: Simulation): boolean => sim.tori.position.x > m(stairFoot) && sim.tori.position.x < m(stairTop) && Math.abs(feet(sim) - stair(sim.tori.position.x)) < 0.4;
    let stood = 0;
    for (let round = 0; round < 8; round += 1) {
      const { sim, input } = start({ x: m(4500 + 60 * round), y: Math.min(m(landing), stair(m(4500 + 60 * round))) - 0.3 });
      run(sim, input, 0.5);
      let was = on(sim) && sim.tori.grounded;
      run(sim, input, 12, () => {
        if (roll() < 0.03) input.moveX = [-1, 0, 1][Math.floor(roll() * 3)];
        // 계단 쪽으로 자꾸 돌아온다
        if (sim.tori.position.x < m(4400)) input.moveX = 1;
        if (sim.tori.position.x > m(5100)) input.moveX = -1;
        if (roll() < 0.02) input.pressed.jump = true;
        input.held.jump = roll() < 0.7;
        if (roll() < 0.01) input.pressed.dash = true;
        if (roll() < 0.02) input.pressed.attack = true;
        const now = on(sim) && sim.tori.grounded;
        if (now) stood += 1;
        // 딛고 있던 계단에서 발이 윗면보다 깊이 내려가면 뚫고 빠진 것이다
        const { x } = sim.tori.position;
        const under = x > m(stairFoot) && x < m(stairTop) && feet(sim) - stair(x) > 0.05 && feet(sim) - stair(x) < 0.4;
        expect({ round, x, fell: was && under }).toEqual({ round, x, fell: false });
        was = now && !under;
      });
    }
    // 시험이 헛돌지 않았는지 본다
    expect(stood).toBeGreaterThan(300);
  });

  it('밑의 칸에서 뛰면 계단참과 계단에 머리가 걸리지 않고, 계단참 밑에서 뛰면 그 위에 올라선다', () => {
    // 덫이 있는 칸(-2848). 계단참은 0.84m 위라 뚫고 올라서고, 계단 밑에서도 보통 점프의 높이가 줄지 않는다
    const step = m(-2848);
    for (const [x, lands] of [[m(4590), null], [m(4700), step]] as const) {
      const { sim, input } = start({ x, y: step - 0.5 });
      run(sim, input, 0.5);
      const from = feet(sim);
      let top = from;
      input.pressed.jump = true;
      input.held.jump = true;
      run(sim, input, 1.5, () => {
        top = Math.min(top, feet(sim));
      });
      expect(from - top).toBeGreaterThan(DEFAULTS.jump.height - 0.1);
      expect(feet(sim)).toBeCloseTo(lands ?? stair(sim.tori.position.x + 0.3), 1);
    }
    const { sim, input } = start({ x: m(4640), y: step - 0.5 });
    run(sim, input, 0.3);
    input.moveX = -1;
    input.pressed.jump = true;
    input.held.jump = true;
    run(sim, input, 0.4);
    run(sim, input, 1, () => {
      if (sim.tori.position.x < m((left + stairFoot) / 2)) input.moveX = 0;
    });
    expect(feet(sim)).toBeCloseTo(m(landing), 1);
  });

  it('지붕에서 오른쪽으로 걷기만 하면 다리를 건너 끊긴 끝에서 바닥에 내려서고 방의 오른쪽 끝까지 간다(열쇠를 얻고 돌아오는 길)', () => {
    // 계단참이 건물 계단과 이어져 늘 다리로 올라서므로, 다리 끝이 막혀 있으면 바닥으로 내려갈 길이 없다(아래로 뚫고 내려가는 키가 없다)
    const { sim, input } = start({ x: m(3900), y: m(-3238) - 0.5 });
    run(sim, input, 0.3);
    input.moveX = 1;
    let onDeck = false;
    run(sim, input, 9, () => {
      onDeck ||= sim.tori.grounded && Math.abs(feet(sim) - m(deck)) < 0.05;
      if (sim.tori.position.x > m(6600)) input.moveX = 0;
    });
    expect(onDeck).toBe(true);
    expect(sim.tori.position.x).toBeGreaterThan(m(6600) - 0.1);
    expect(feet(sim)).toBeCloseTo(m(-2590), 1);
  });

  it('바닥에서는 끊긴 끝 밑에서 대시 점프를 해도 다리에 올라서지 못해, 독니는 계단으로만 얻는다', () => {
    for (const x of [m(end) - 1, m(end) + 0.2, m(end) + 1.5]) {
      for (const dir of [-1, 1] as const) {
        const { sim, input } = start({ x, y: m(-2590) - 0.5 });
        run(sim, input, 0.3);
        input.moveX = dir;
        input.pressed.dash = true;
        input.pressed.jump = true;
        input.held.jump = true;
        let top = feet(sim);
        run(sim, input, 1.2, () => (top = Math.min(top, feet(sim))));
        expect(top).toBeGreaterThan(m(deck) + 1.5);
      }
    }
  });
});
