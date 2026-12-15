import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT, PARAM_META, setParam } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import type { RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import { MOVE_COURSE } from './courses';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

const FLAT = room([ground(0, 60)]);
const STAND_Y = -(DEFAULTS.torso.clearance + DEFAULTS.torso.thickness / 2);
const toDeg = (radians: number): number => Math.abs((radians * 180) / Math.PI);

/** 시뮬레이션과 입력을 묶어, 몇 초 동안 돌리며 가장 크게 기운 각도와 가장 높은 자리를 잰다 */
class Run {
  readonly sim: Simulation;
  readonly input: InputState = createInputState();
  maxTilt = 0;
  minY = Infinity;

  constructor(roomData: RoomData, config: GameConfig = cloneConfig(DEFAULTS)) {
    this.sim = new Simulation(config, roomData);
    this.seconds(1);
    this.clear();
  }

  seconds(seconds: number, moveX = 0): this {
    this.input.moveX = moveX;
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
      this.sim.step(this.input);
      this.maxTilt = Math.max(this.maxTilt, toDeg(this.sim.tori.tilt));
      this.minY = Math.min(this.minY, this.y);
    }
    return this;
  }

  pressJump(): this {
    this.input.pressed.jump = true;
    return this;
  }

  clear(): void {
    this.maxTilt = 0;
    this.minY = Infinity;
  }

  get x(): number {
    return this.sim.tori.torso.translation().x;
  }

  get y(): number {
    return this.sim.tori.torso.translation().y;
  }

  get vx(): number {
    return this.sim.tori.velocity.x;
  }
}

describe('토리 몸', () => {
  it('가만히 있으면 몸통 아랫면이 정해진 높이에 뜨고 수평으로 선다', () => {
    const run = new Run(FLAT).seconds(2);
    // 꼬리 무게로 조금 기울어 있어 2cm까지 봐준다
    expect(Math.abs(run.y - STAND_Y)).toBeLessThan(0.02);
    expect(run.x).toBeCloseTo(2, 1);
    expect(run.maxTilt).toBeLessThan(3);
    // 레이캐스트가 자기 몸을 맞았다면 거리가 0에 가깝다
    for (const { from, to, hit } of run.sim.tori.probeLines) {
      expect(hit).toBe(true);
      expect(to.y - from.y).toBeGreaterThan(DEFAULTS.torso.thickness / 2);
      expect(to.y).toBeCloseTo(0, 2);
    }
  });

  it('평지에서 3초 걸어도 몸통 기울기가 45도 미만이다', () => {
    for (const direction of [1, -1]) {
      const run = new Run({ ...FLAT, spawn: { x: 30, y: -0.5 } }).seconds(3, direction);
      expect((run.x - 30) * direction).toBeGreaterThan(9);
      expect(run.maxTilt).toBeLessThan(45);
    }
  });

  it('높이 0.2m 턱을 넘는다', () => {
    const run = new Run(room([ground(0, 6), ground(6, 60, 0.2)])).seconds(3, 1);
    expect(run.x).toBeGreaterThan(9);
    expect(run.maxTilt).toBeLessThan(45);
    run.seconds(1.5);
    expect(Math.abs(run.y - (STAND_Y - 0.2))).toBeLessThan(0.02);
  });

  // 묶음 아(2026-12-03): 기본은 가감속 없이 움직인다(move.instant). 예전 기본값(가속 9, 감속 7)은 instant를 끄면 그대로 돈다.
  it('가감속 없이(기본) 누른 스텝에 최고 속도가 되고, 뗀 스텝에 서고, 반대로 누른 스텝에 방향이 바뀐다', () => {
    const { maxSpeed } = DEFAULTS.move;
    const run = new Run(FLAT).seconds(FIXED_DT, 1);
    expect(run.vx).toBeGreaterThanOrEqual(maxSpeed * 0.95);
    run.seconds(1, 1);
    const stopFrom = run.x;
    run.seconds(FIXED_DT);
    expect(Math.abs(run.vx)).toBeLessThanOrEqual(0.05);
    run.seconds(1);
    expect(run.x - stopFrom).toBeLessThanOrEqual(0.1);
    run.seconds(1, 1).seconds(FIXED_DT, -1);
    expect(run.vx).toBeLessThanOrEqual(-maxSpeed * 0.95);
  });

  it('가감속 없이(기본) 움직이면 공중에서도 누른 스텝에 최고 속도가 되고 뗀 스텝에 선다', () => {
    const { maxSpeed } = DEFAULTS.move;
    const run = new Run(FLAT).pressJump().seconds(0.2);
    expect(run.sim.tori.grounded).toBe(false);
    run.seconds(FIXED_DT, 1);
    expect(run.vx).toBeGreaterThanOrEqual(maxSpeed * 0.95);
    run.seconds(0.1, 1).seconds(FIXED_DT);
    expect(run.sim.tori.grounded).toBe(false);
    expect(Math.abs(run.vx)).toBeLessThanOrEqual(0.05);
  });

  it('가감속을 켜면(예전 설정값) 걷는 속도를 가속으로 나눈 시간에 걸쳐 빨라지고, 가속과 감속 값을 따로 따른다', () => {
    const config = cloneConfig(DEFAULTS);
    config.move.instant = false;
    const { accel, decel, maxSpeed } = config.move;
    const full = maxSpeed / accel;
    const run = new Run(FLAT, config).seconds(full * 0.45, 1);
    expect(run.vx).toBeCloseTo(maxSpeed * 0.45, 0);
    run.seconds(full * 0.4, 1);
    expect(run.vx).toBeLessThan(maxSpeed * 0.95);
    run.seconds(full * 0.25, 1);
    expect(run.vx).toBeCloseTo(maxSpeed, 1);
    run.seconds(1.5, 1);
    const stopFrom = run.x;
    run.seconds(2);
    expect(Math.abs(run.vx)).toBeLessThan(0.05);
    expect(run.x - stopFrom).toBeCloseTo(maxSpeed ** 2 / (2 * decel), 0);
  });

  it('맞아서 밀려난 속도는 가감속 없이(기본) 움직여도 감속 값으로 줄어든다', () => {
    const { decel } = DEFAULTS.move;
    const run = new Run(FLAT);
    const from = run.x;
    run.sim.tori.knockback(1, 3, 0);
    run.seconds(FIXED_DT);
    expect(run.vx).toBeGreaterThan(2.8);
    run.seconds(1.5);
    expect(Math.abs(run.vx)).toBeLessThan(0.05);
    expect(run.x - from).toBeCloseTo(3 ** 2 / (2 * decel), 1);
  });

  it('공격 동작이 몸을 내미는 거리는 가감속을 빼도 예전과 같다', () => {
    const lunge = (instant: boolean): number => {
      const config = cloneConfig(DEFAULTS);
      config.move.instant = instant;
      const run = new Run(FLAT, config);
      const from = run.x;
      run.input.pressed.attack = true;
      run.seconds(1);
      return Math.abs(run.x - from);
    };
    expect(lunge(true)).toBeGreaterThan(0.05);
    expect(lunge(true)).toBeCloseTo(lunge(false), 2);
  });

  it('미끄러운 바닥에서는 더 오래 미끄러진다', () => {
    const slide = (surface: 'normal' | 'slippery'): number => {
      const run = new Run(room([ground(0, 8), ground(8, 60, 0, 0, surface)])).seconds(2.5, 1);
      const from = run.x;
      run.seconds(4);
      return run.x - from;
    };
    expect(slide('slippery')).toBeGreaterThan(slide('normal') * 3);
  });

  it('돌아서면 머리가 반대쪽으로 넘어간다', () => {
    const run = new Run({ ...FLAT, spawn: { x: 30, y: -0.5 } });
    const headSide = (): number => run.sim.tori.headPose.x - run.x;
    expect(headSide()).toBeGreaterThan(0.4);
    run.seconds(1, -1).seconds(1);
    expect(headSide()).toBeLessThan(-0.4);
    expect(run.maxTilt).toBeLessThan(45);
  });
});

describe('점프', () => {
  /** 1m 높이 발판에서 오른쪽으로 걸어 나간다 */
  const LEDGE = { ...room([ground(0, 6, 1), ground(6, 60)]), spawn: { x: 4, y: -1.5 } };

  it('뛰면 정해진 높이만큼 올라갔다가 45도 넘게 기울지 않고 선다', () => {
    const run = new Run(FLAT).seconds(1, 1);
    run.pressJump().seconds(2, 1).seconds(1);
    // 높이는 디자인 담당 지정(200px, 1.33m)이고 2cm 안으로 맞는다(PLAN 9.2)
    expect(Math.abs(STAND_Y - run.minY - DEFAULTS.jump.height)).toBeLessThan(0.02);
    expect(run.maxTilt).toBeLessThan(45);
    expect(run.y).toBeCloseTo(STAND_Y, 1);
  });

  it('공중에서는 다시 뛰지 못한다', () => {
    const once = new Run(FLAT).pressJump().seconds(1.5);
    const twice = new Run(FLAT).pressJump().seconds(0.5).pressJump().seconds(1);
    expect(twice.minY).toBeCloseTo(once.minY, 3);
  });

  it('발판 끝에서 떨어진 직후의 점프는 받고, 늦은 점프는 받지 않는다', () => {
    const riseAfter = (delay: number): number => {
      const run = new Run(LEDGE);
      for (let i = 0; i < 300 && (run.sim.tori.grounded || run.x < 5); i += 1) run.seconds(FIXED_DT, 1);
      run.seconds(delay, 1).clear();
      const from = run.y;
      run.pressJump().seconds(0.3, 1);
      return from - run.minY;
    };
    expect(riseAfter(0.05)).toBeGreaterThan(0.8);
    expect(riseAfter(0.15)).toBeLessThan(0.1);
  });

  it('착지 직전에 누른 점프는 착지하자마자 실행한다', () => {
    // 먼저 한 번 뛰어 착지까지 걸리는 스텝 수를 잰다
    const probe = new Run(FLAT).pressJump().seconds(0.3);
    let air = Math.round(0.3 / FIXED_DT);
    while (!probe.sim.tori.grounded) {
      probe.seconds(FIXED_DT);
      air += 1;
    }
    const riseAfter = (lead: number): number => {
      const run = new Run(FLAT).pressJump().seconds(air * FIXED_DT - lead);
      run.pressJump().seconds(lead + FIXED_DT).clear();
      return STAND_Y - run.seconds(0.6).minY;
    };
    expect(riseAfter(0.07)).toBeGreaterThan(0.8);
    expect(riseAfter(0.2)).toBeLessThan(0.4);
  });
});

describe('걷기 코스(예전 방 1의 땅)', () => {
  it('오른쪽으로만 걸어도 경사, 턱, 계단을 지나 끝 벽까지 갔다가 되돌아온다', () => {
    const run = new Run(MOVE_COURSE).seconds(25, 1);
    expect(run.x).toBeGreaterThan(55);
    expect(run.maxTilt).toBeLessThan(60);
    run.clear();
    run.seconds(25, -1);
    expect(run.x).toBeLessThan(2);
    expect(run.maxTilt).toBeLessThan(60);
  });

  it('설정값을 패널 범위의 양 끝으로 밀어도 몸이 튕겨 나가지 않는다', () => {
    for (const [path, { min, max }] of Object.entries(PARAM_META)) {
      for (const value of [min, max]) {
        if (value === undefined) continue;
        const config = cloneConfig(DEFAULTS);
        setParam(config, path, value);
        const run = new Run(MOVE_COURSE, config).seconds(1, 1).pressJump().seconds(1.5, -1);
        // 토리가 선 왼쪽 평지의 벽과 바닥(x는 0~25, y는 6까지) 사이에 남아 있다
        const { x, y } = run;
        expect(x > 0 && x < 25 && y < 6 && y > -10, `${path} = ${value}: (${x}, ${y})`).toBe(true);
      }
    }
  }, 120_000);
});
