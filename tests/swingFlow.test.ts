import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT, setParam } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import type { RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { AutoTail } from '../src/tori/controllers/autoTail';
import { fangBox } from '../src/sim/strike';
import { Duelist, duelRoom } from './duelist';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

/**
 * 휘두르기를 이어 하고 빠져나오는 규칙(2026-12-15 사용자 결정, config의 auto.bufferSeconds, againSeconds, leaveSeconds).
 * 치기 전과 치는 구간은 끊지 못하고, 친 뒤의 되돌아서는 동작은 다음 휘두르기나 물러나기로 끊는다.
 */
const FLAT: RoomData = { ...room([ground(0, 80)]), spawn: { x: 30, y: -0.5 } };
const READY: Partial<GameState> = { rewinds: 1, lights: 2 };
const WEAPONS = [null, 'hidden', 'heavy', 'cutter'] as const;
type Weapon = (typeof WEAPONS)[number];

/** 무기를 들고 평지에 서 있는 토리. 처음에는 오른쪽을 본다 */
function standing(weapon: Weapon = null, values: Record<string, number> = {}): { sim: Simulation; tail: AutoTail; step: (set?: (input: InputState) => void) => void } {
  const config = cloneConfig(DEFAULTS);
  for (const [path, value] of Object.entries(values)) setParam(config, path, value);
  const sim = new Simulation(config, FLAT, 'B', { ...READY, weapon, weaponsHeld: weapon ? [weapon] : [] });
  const input = createInputState();
  const step = (set: (input: InputState) => void = () => undefined): void => {
    input.moveX = 0;
    input.pressed = createInputState().pressed;
    set(input);
    sim.step(input);
  };
  for (let i = 0; i < 20; i += 1) step();
  return { sim, tail: sim.controller as AutoTail, step };
}

/** 공격을 한 번 눌러 치는 구간이 끝난 바로 다음 스텝까지 돌린다. 누른 뒤 걸린 시간(초)을 준다. */
function strikeOnce({ tail, step }: ReturnType<typeof standing>, hold = 0): number {
  step((input) => (input.pressed.attack = true));
  let time = FIXED_DT;
  let struck = false;
  for (let i = 0; i < 120; i += 1) {
    if (tail.swinging) struck = true;
    else if (struck) return time;
    step((input) => (input.moveX = hold));
    time += FIXED_DT;
  }
  throw new Error('치는 구간이 오지 않았다');
}

describe('휘두르는 중의 대시', () => {
  it('어느 무기로 언제 눌러도 누르고 있는 쪽으로 나간다. 아무 키도 누르지 않으면 보는 쪽이다', () => {
    for (const weapon of WEAPONS)
      for (const after of [0.05, 0.2, 0.4, 0.55, 0.7])
        for (const held of [-1, 0, 1]) {
          const run = standing(weapon);
          run.step((input) => (input.pressed.attack = true));
          for (let t = FIXED_DT; t < after; t += FIXED_DT) run.step();
          const from = run.sim.tori.position.x;
          run.step((input) => {
            input.moveX = held;
            input.pressed.dash = true;
          });
          for (let t = 0; t < DEFAULTS.dash.seconds; t += FIXED_DT) run.step();
          const moved = run.sim.tori.position.x - from;
          const side = held === 0 ? 1 : held;
          expect({ weapon, after, held, far: moved * side > DEFAULTS.dash.distance * 0.9 }).toEqual({ weapon, after, held, far: true });
        }
  });

  it('독니로 무는 중에 뒤로 대시해도 무는 자리는 그림이 보는 쪽(누른 순간 보던 쪽)에 남는다', () => {
    const run = standing('hidden');
    run.step((input) => (input.pressed.attack = true));
    for (let i = 0; i < 15; i += 1) run.step();
    run.step((input) => {
      input.moveX = -1;
      input.pressed.dash = true;
    });
    const { tori } = run.sim;
    expect(tori.facing).toBe(-1);
    expect(run.tail.playing?.side).toBe(1);
    const box = fangBox(tori, DEFAULTS, run.tail.playing?.side);
    expect((box.left + box.right) / 2).toBeGreaterThan(tori.position.x);
  });
});

describe('친 뒤의 되돌아서는 동작', () => {
  it('치는 구간이 끝나면 뒤로 걸어 바로 빠져나오고, 그 전에는 물러나지 못한다', () => {
    for (const weapon of WEAPONS) {
      const run = standing(weapon);
      const from = run.sim.tori.position.x;
      strikeOnce(run, -1);
      // 치는 동안 뒤를 누르고 있어도 물러나지 않았다(칠 쪽으로 조금 내밀었다)
      expect(run.sim.tori.position.x).toBeGreaterThanOrEqual(from - 1e-3);
      const at = run.sim.tori.position.x;
      for (let i = 0; i < 6; i += 1) run.step((input) => (input.moveX = -1));
      expect(run.tail.move).toBeNull();
      expect(run.sim.tori.facing).toBe(-1);
      // 0.1초에 걷는 속도의 절반 넘게 물러났다
      expect(at - run.sim.tori.position.x).toBeGreaterThan(DEFAULTS.move.maxSpeed * 0.05);
    }
  });

  it('아무 키도 누르지 않거나 칠 쪽으로 걸으면 끝까지 되돌아선다', () => {
    for (const hold of [0, 1]) {
      const run = standing();
      strikeOnce(run, hold);
      for (let i = 0; i < 6; i += 1) run.step((input) => (input.moveX = hold));
      expect(run.tail.move).toBe('spinLash');
    }
  });

  it('물러날 수 있을 때까지의 시간(auto.leaveSeconds)을 늘리면 그만큼 늦게 빠져나온다', () => {
    const run = standing(null, { 'auto.leaveSeconds': 0.15 });
    strikeOnce(run, -1);
    for (let i = 0; i < 6; i += 1) run.step((input) => (input.moveX = -1));
    expect(run.tail.move).toBe('spinLash');
    for (let i = 0; i < 6; i += 1) run.step((input) => (input.moveX = -1));
    expect(run.tail.move).toBeNull();
  });
});

describe('미리 누른 공격 키', () => {
  /** 첫 공격을 누르고 press초 뒤에 한 번 더 눌러, 두 번째 휘두르기가 시작되는 때(초)를 잰다. 시작하지 않으면 null이다. */
  const second = (press: number, values: Record<string, number> = {}): number | null => {
    const run = standing(null, values);
    run.step((input) => (input.pressed.attack = true));
    let last = run.tail.playing?.elapsed ?? 0;
    for (let i = 1; i < 120; i += 1) {
      run.step((input) => (input.pressed.attack = i === Math.round(press / FIXED_DT)));
      const now = run.tail.playing?.elapsed;
      if (now !== undefined && now < last) return i * FIXED_DT;
      last = now ?? last;
    }
    return null;
  };

  it('휘두를 수 있기 0.3초 전부터 누른 키를 기억했다가 친다. 그보다 이르면 버린다', () => {
    const free = second(0.75);
    expect(free).not.toBeNull();
    for (const press of [0.5, 0.6, 0.7]) expect(second(press)).toBeCloseTo(second(0.6) ?? 0, 6);
    for (const press of [0.1, 0.3, 0.4]) expect(second(press)).toBeNull();
    // 0으로 하면 예전처럼 버린다
    expect(second(0.6, { 'auto.bufferSeconds': 0 })).toBeNull();
  });

  it('연타해도 치는 구간이 끝난 뒤 0.2초(auto.againSeconds)는 지나야 다시 휘두르고, 휘두르는 수가 예전보다 10~30% 늘어난다', () => {
    // 2026-12-15 고치기 전에 1초에 8번 눌러 잰 수
    const before: Record<string, number> = { bare: 1.2, hidden: 1, heavy: 0.9, cutter: 1.2 };
    for (const weapon of WEAPONS) {
      const run = standing(weapon);
      let swings = 0;
      let was = false;
      let ended = Infinity;
      for (let i = 0; i < 20 / FIXED_DT; i += 1) {
        run.step((input) => (input.pressed.attack = i % 8 === 0));
        const now = run.tail.swinging;
        if (now && !was) {
          swings += 1;
          if (Number.isFinite(ended)) expect((i - ended) * FIXED_DT).toBeGreaterThan(DEFAULTS.auto.againSeconds);
        }
        if (!now && was) ended = i;
        was = now;
      }
      const share = swings / 20 / before[weapon ?? 'bare'];
      expect({ weapon, share: share > 1.1 && share < 1.3 }).toEqual({ weapon, share: true });
    }
  });

  it('물러나며 끊어도 다시 휘두르는 때는 당겨지지 않는다', () => {
    const run = standing();
    strikeOnce(run);
    // 한 스텝 물러나 동작을 끊고, 곧바로 앞을 보며 누른다
    run.step((input) => (input.moveX = -1));
    run.step((input) => (input.moveX = -1));
    expect(run.tail.move).toBeNull();
    let wait = 2 * FIXED_DT;
    for (let i = 0; i < 60 && run.tail.move === null; i += 1) {
      run.step((input) => {
        input.moveX = 1;
        input.pressed.attack = i % 3 === 0;
      });
      wait += FIXED_DT;
    }
    expect(wait).toBeGreaterThanOrEqual(DEFAULTS.auto.againSeconds - FIXED_DT);
  });

  it('물러나기 시작하면 그 전에 눌러 둔 공격을 잊고, 물러나며 새로 누른 공격은 기억한다', () => {
    const held = (pressLate: boolean): boolean => {
      const run = standing();
      run.step((input) => (input.pressed.attack = true));
      // 치는 구간 끝 무렵(0.5초)에 한 번 더 누르고, 바로 뒤로 걷는다
      for (let i = 1; i < 60; i += 1)
        run.step((input) => {
          input.pressed.attack = i === 30 || (pressLate && i === 37);
          input.moveX = i > 31 ? -1 : 0;
        });
      return run.tail.move !== null;
    };
    expect(held(false)).toBe(false);
    expect(held(true)).toBe(true);
  });

  it('휘두르는 중에 말을 걸어 조작이 막히면 잊어, 대화가 떠 있는 동안 저절로 휘두르지 않는다', () => {
    const swingsWhile = (talk: boolean): number => {
      const run = new Duelist('B', duelRoom(), {}, READY);
      run.seconds(0.5);
      const tail = run.sim.controller as AutoTail;
      let swings = 0;
      let was = false;
      for (let i = 0; i < 90; i += 1) {
        // 치는 구간 끝 무렵(0.5초)에 한 번 더 누르고, 그다음 스텝에 말을 건다
        run.input.pressed.attack = i === 0 || i === 30;
        run.input.pressed.interact = talk && i === 31;
        run.seconds(FIXED_DT);
        if (tail.swinging && !was) swings += 1;
        was = tail.swinging;
      }
      expect(run.sim.dialogue !== null).toBe(talk);
      return swings;
    };
    expect(swingsWhile(false)).toBe(2);
    expect(swingsWhile(true)).toBe(1);
  });
});
