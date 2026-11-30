import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, DEG } from '../src/config/defaults';
import type { Scheme } from '../src/config/presets';
import { initPhysics } from '../src/physics/world';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import { Follow, Glide } from '../src/tori/follow';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

/**
 * "움직임이 끊기지 않고 이어진다"를 기계로 잰다(PLAN 2.9, 7.2). 그리는 쪽이 받는 자세(sim.toriLook)를 고정 스텝마다 읽어,
 * 프레임 사이에 머리 자리, 꼬리 끝, 몸 기울기가 바뀐 양(1차 차분)과 그 양이 바뀐 정도(2차 차분)에 상한을 둔다.
 *
 * 상한은 정상인 움직임보다 넉넉하고, 튀는 것보다는 작게 잡았다. 2026-11-30에 잰 가장 큰 값은 머리 0.14m와 0.08m, 꼬리 끝 0.36m와 0.10m,
 * 기울기 1.8도와 1.0도였다(돌아서기의 꼬리 끝은 머리 위로 넘어가며 채찍처럼 빠르다). 튀는 것은 이보다 훨씬 크다. 0.2m 턱을 한 스텝에 오르면
 * 머리의 2차 차분이 0.2m를 넘고, 꼬리가 반대편으로 뒤집히면 끝이 한 스텝에 1m 넘게 옮겨진다.
 */
const LIMIT = {
  head: 0.18,
  headChange: 0.12,
  tip: 0.45,
  tipChange: 0.15,
  tiltDeg: 3,
  tiltChangeDeg: 1.5,
};

const FLAT: RoomData = { ...room([ground(0, 60)]), spawn: { x: 30, y: -0.5 } };
/** 0.2m 턱을 오르고, 0.2m 계단 세 단을 내려온다 */
const STEPS: RoomData = {
  ...room([ground(0, 32), ground(32, 36, 0.2), ground(36, 36.5, 0.2), ground(36.5, 37, 0), ground(37, 60, -0.2)]),
  spawn: { x: 30, y: -0.5 },
};

type Script = (frame: number, input: InputState) => void;

/** 입력 열. 이름, 프레임 수, 프레임마다 입력을 정하는 함수 */
const SCRIPTS: [string, number, Script, RoomData][] = [
  ['걷다 멈추기', 150, (i, input) => (input.moveX = i < 70 ? 1 : 0), FLAT],
  ['걷다 돌아서기', 150, (i, input) => (input.moveX = i < 50 ? 1 : i < 110 ? -1 : 0), FLAT],
  ['제자리에서 돌아서기', 120, (i, input) => (input.moveX = i < 3 ? -1 : i > 60 && i < 63 ? 1 : 0), FLAT],
  ['제자리 점프와 착지', 120, (i, input) => (input.pressed.jump = i === 5), FLAT],
  ['달리며 뛰기', 150, (i, input) => {
    input.moveX = 1;
    input.pressed.jump = i === 40;
  }, FLAT],
  ['공중에서 돌아서기', 150, (i, input) => {
    input.moveX = i < 40 ? 1 : -1;
    input.pressed.jump = i === 30;
  }, FLAT],
  ['턱을 오르고 계단을 내려오기', 200, (_, input) => (input.moveX = 1), STEPS],
];

interface Trace {
  head: Point[];
  tip: Point[];
  tilt: number[];
}

function trace(scheme: Scheme, frames: number, script: Script, roomData: RoomData): Trace {
  const sim = new Simulation(cloneConfig(DEFAULTS), roomData, scheme);
  const input = createInputState();
  for (let i = 0; i < 30; i += 1) sim.step(input);
  const out: Trace = { head: [], tip: [], tilt: [] };
  for (let i = 0; i < frames; i += 1) {
    script(i, input);
    sim.step(input);
    const look = sim.toriLook();
    out.head.push({ x: look.head.x, y: look.head.y });
    out.tip.push({ ...look.tail[look.tail.length - 1] });
    out.tilt.push(look.torso.angle);
  }
  return out;
}

const steps = (points: Point[]): Point[] => points.slice(1).map((p, i) => ({ x: p.x - points[i].x, y: p.y - points[i].y }));
const size = ({ x, y }: Point): number => Math.hypot(x, y);
const most = (values: number[]): number => Math.max(0, ...values.map(Math.abs));

describe('움직임이 끊기지 않는다', () => {
  for (const scheme of ['A', 'B'] as const) {
    for (const [name, frames, script, roomData] of SCRIPTS) {
      it(`${scheme} 방식, ${name}: 프레임 사이의 머리, 꼬리 끝, 몸 기울기 변화와 그 변화율이 상한 안이다`, () => {
        const { head, tip, tilt } = trace(scheme, frames, script, roomData);
        const headSteps = steps(head);
        const tipSteps = steps(tip);
        const tiltSteps = tilt.slice(1).map((a, i) => a - tilt[i]);
        expect(most(headSteps.map(size)), '머리').toBeLessThan(LIMIT.head);
        expect(most(steps(headSteps).map(size)), '머리 변화율').toBeLessThan(LIMIT.headChange);
        expect(most(tipSteps.map(size)), '꼬리 끝').toBeLessThan(LIMIT.tip);
        expect(most(steps(tipSteps).map(size)), '꼬리 끝 변화율').toBeLessThan(LIMIT.tipChange);
        expect(most(tiltSteps) / DEG, '기울기').toBeLessThan(LIMIT.tiltDeg);
        expect(most(tiltSteps.slice(1).map((a, i) => a - tiltSteps[i])) / DEG, '기울기 변화율').toBeLessThan(LIMIT.tiltChangeDeg);
      });
    }
  }

  it('보이는 몸통은 0.2m 턱을 여러 스텝에 걸쳐 오른다', () => {
    const sim = new Simulation(cloneConfig(DEFAULTS), STEPS, 'B');
    const input = createInputState();
    input.moveX = 1;
    let last = sim.toriLook().torso.y;
    let biggest = 0;
    let climbed = false;
    for (let i = 0; i < 120; i += 1) {
      sim.step(input);
      const { y } = sim.toriLook().torso;
      biggest = Math.max(biggest, Math.abs(y - last));
      last = y;
      climbed ||= sim.tori.position.x > 33 && sim.tori.position.y < -0.45;
    }
    expect(climbed).toBe(true);
    // 한 스텝에 턱 높이의 절반 넘게 옮겨지지 않는다
    expect(biggest).toBeLessThan(0.1);
  });
});

describe('추종 계산', () => {
  it('2차 추종은 목표가 한 번에 바뀌어도 천천히 출발해 목표에 닿는다', () => {
    const follow = new Follow(0);
    const spec = { hz: 3, damping: 0.6, response: 0 };
    const values: number[] = [];
    for (let i = 0; i < 120; i += 1) values.push(follow.update(1 / 60, 1, spec));
    // 첫 스텝에는 거의 움직이지 않고(목표로 바로 건너뛰지 않는다), 어느 스텝에도 목표까지의 4분의 1 넘게 움직이지 않는다
    expect(values[0]).toBeLessThan(0.1);
    expect(Math.max(...values.slice(1).map((v, i) => Math.abs(v - values[i])))).toBeLessThan(0.25);
    expect(values[values.length - 1]).toBeCloseTo(1, 2);
  });

  it('최소 저크 곡선은 정해진 시간에 목표에 닿고, 가는 도중에 목표가 바뀌어도 속도가 이어진다', () => {
    const glide = new Glide(1);
    const seconds = 0.25;
    const dt = 1 / 600;
    let velocity = 0;
    let jump = 0;
    for (let i = 0; i < 600; i += 1) {
      // 0.1초 뒤에 다시 원래 쪽으로 돌아선다. 잘게 나눈 스텝에서도 속도가 한 번에 바뀌지 않아야 이어진 것이다.
      glide.update(dt, i < 60 ? -1 : 1, seconds);
      jump = Math.max(jump, Math.abs(glide.velocity - velocity));
      velocity = glide.velocity;
    }
    expect(glide.value).toBe(1);
    // 가장 빠를 때 15/초로 움직이므로, 속도를 버리고 새로 출발하면 한 스텝에 10 넘게 바뀐다
    expect(jump).toBeLessThan(1);
    const fresh = new Glide(1);
    for (let i = 0; i < Math.round(seconds * 60); i += 1) fresh.update(1 / 60, -1, seconds);
    expect(fresh.value).toBeCloseTo(-1, 6);
  });
});
