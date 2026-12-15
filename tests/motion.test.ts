import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, DEG, FIXED_DT } from '../src/config/defaults';
import type { Scheme } from '../src/config/presets';
import { initPhysics } from '../src/physics/world';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { Follow, Glide } from '../src/tori/follow';
import { SPINE_SPAN } from '../src/tori/look';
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
  // 2026-12-03(묶음 아)에 0.18에서 몸이 최고 속도로 한 프레임에 가는 거리(0.067m)만큼 올렸다. 가감속을 빼자 걷다 돌아서면
  // 몸이 그 스텝부터 반대쪽으로 최고 속도로 가는데, 머리도 같은 쪽으로 넘어가서 둘이 더해져 0.14가 0.21이 됐다. 예전에는 몸이 감속하며 0을 지났다.
  // 머리의 2차 차분(headChange)은 그대로 상한 안이다
  head: 0.18 + DEFAULTS.move.maxSpeed * FIXED_DT,
  headChange: 0.12,
  tip: 0.45,
  // 2026-12-02에 0.15에서 올렸다. 몸 치수를 걷기 프레임에 맞추며 꼬리 밑동을 몸 가운데 가까이 옮기자(tail.hipX 0.37에서 0.02),
  // 돌아서는 동안 밑동이 함께 옮겨 가며 덜어 주던 몫이 없어져 돌아서다 공격의 1타 시작에서 0.145가 0.150이 됐다.
  // 2026-12-09에 팀이 1타를 조금 빠르게 해 달라고 해 1타만 1.2배로 재생하며(auto.lashSpeed) 0.16에서 다시 올렸다. 1타의 꼬리 끝이 빨라진 만큼
  // 세게 휘어 걸으며 치기가 0.207, 돌아서다 치기가 0.197이 됐고, 튀는 것으로 보던 0.2m를 조금 넘는다. 자르지 않은 꼬리의 1타는 그림으로 그려
  // 이 꼬리가 보이지 않지만, 자른 꼬리의 1타는 코드로 그리므로 화면에서 튀어 보이는지는 후속으로 본다
  tipChange: 0.21,
  tiltDeg: 3,
  tiltChangeDeg: 1.5,
  // 등뼈의 휨(2026-11-30 밤에 더함). 등뼈가 휘면 목의 방향이 휨의 neckX / SPINE_SPAN(0.7)배만큼 돈다.
  // 목에서 보이는 각이 몸 기울기의 상한(3도, 1.5도) 안에 들도록 그 비로 나눈 값을 둔다.
  archDeg: 3 / (DEFAULTS.head.neckX / SPINE_SPAN),
  archChangeDeg: 1.5 / (DEFAULTS.head.neckX / SPINE_SPAN),
};

const FLAT: RoomData = { ...room([ground(0, 60)]), spawn: { x: 30, y: -0.5 } };
/** 0.2m 턱을 오르고, 0.2m 계단 세 단을 내려온다 */
const STEPS: RoomData = {
  ...room([ground(0, 32), ground(32, 36, 0.2), ground(36, 36.5, 0.2), ground(36.5, 37, 0), ground(37, 60, -0.2)]),
  spawn: { x: 30, y: -0.5 },
};

type Script = (frame: number, input: InputState) => void;

/** 입력 열. 이름, 프레임 수, 프레임마다 입력을 정하는 함수 */
const SCRIPTS: [string, number, Script, RoomData, Partial<GameState>?][] = [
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
  // 무겁게 기는 걸음(2026-11-30 밤): 몸통이 오르내리고 흔들리며 등이 물결치는 빠르기마다
  ['천천히 걷기', 240, (_, input) => (input.moveX = 0.5), FLAT],
  ['오래 달리다 멈추기', 300, (i, input) => (input.moveX = i < 240 ? 1 : 0), FLAT],
  ['걷다가 빠르기 바꾸기', 240, (i, input) => (input.moveX = i < 80 ? 0.3 : i < 160 ? 1 : 0.5), FLAT],
  // B 방식의 공격(2026-11-30 밤): 몸 돌려 후려치기와 엉덩이 들어 내려찍기. A 방식에서는 공격 키가 아무 일도 하지 않는다.
  ['공격 1타', 90, (i, input) => (input.pressed.attack = i === 10), FLAT],
  ['공격 2타 콤보', 120, (i, input) => (input.pressed.attack = i === 10 || i === 28), FLAT],
  ['공격을 연타하기', 150, (i, input) => (input.pressed.attack = i % 6 === 0), FLAT],
  // 무기마다 따로 만든 동작(PLAN 10절 "싸움의 압박과 손맛" 2단계)
  ['근접 강타 무기로 내리치기', 100, (i, input) => (input.pressed.attack = i === 10), FLAT, { weapon: 'heavy' }],
  ['빠른 무기로 이어 치기를 연타하기', 150, (i, input) => (input.pressed.attack = i % 6 === 0), FLAT, { weapon: 'quick' }],
  // 친 뒤의 되돌아서는 동작을 다음 휘두르기나 물러나기로 끊는다(auto.againSeconds, auto.leaveSeconds, 2026-12-15). 불은 반쯤 되돌아선 몸에서 다음
  // 동작을 시작하고, 물러날 때는 등을 돌린 몸이 그대로 걸어 나간다
  ['근접 강타 무기를 연타하기', 240, (i, input) => (input.pressed.attack = i % 6 === 0), FLAT, { weapon: 'heavy' }],
  ['독니 공격을 연타하기', 240, (i, input) => (input.pressed.attack = i % 6 === 0), FLAT, { weapon: 'hidden' }],
  ...([undefined, 'hidden', 'heavy'] as const).map((weapon): [string, number, Script, RoomData, Partial<GameState>] => [
    `${weapon ?? '맨꼬리'}로 치고 뒤로 물러나기`,
    150,
    (i, input) => {
      input.pressed.attack = i === 10;
      input.moveX = i > 20 && i < 110 ? -1 : 0;
    },
    FLAT,
    weapon ? { weapon } : {},
  ]),
  ['걸으며 공격', 120, (i, input) => {
    input.moveX = 1;
    input.pressed.attack = i === 40;
  }, FLAT],
  ['공격하다 반대로 누르기', 120, (i, input) => {
    input.pressed.attack = i === 10;
    input.moveX = i > 15 && i < 60 ? -1 : 0;
  }, FLAT],
  ['뛰어올라 공격', 120, (i, input) => {
    input.pressed.jump = i === 5;
    input.pressed.attack = i === 15;
  }, FLAT],
  ['돌아서다 공격', 90, (i, input) => {
    input.moveX = i < 3 ? -1 : 0;
    input.pressed.attack = i === 6;
  }, FLAT],
];

/**
 * 대시와, 점프에 대시를 붙이기(PLAN 10절 묶음 타). 대시가 열린 상태(회귀 1번)로 돈다. 대시는 걷기보다 훨씬 빨라서 머리가 한 프레임에 가는 거리의 상한만
 * 대시의 가장 빠른 속도가 한 프레임에 가는 거리만큼 올린다. 튀는지를 보는 변화율의 상한은 그대로다.
 */
const DASH_SCRIPTS: [string, number, Script][] = [
  ['제자리에서 대시', 90, (i, input) => (input.pressed.dash = i === 10)],
  ['걷다 대시', 120, (i, input) => {
    input.moveX = 1;
    input.pressed.dash = i === 30;
  }],
  ['대시하다 점프', 150, (i, input) => {
    input.moveX = 1;
    input.pressed.dash = i === 20;
    input.pressed.jump = i === 24;
  }],
  ['대시가 끝난 직후 점프', 150, (i, input) => {
    input.moveX = 1;
    input.pressed.dash = i === 20;
    input.pressed.jump = i === 34;
  }],
  ['점프와 대시를 함께', 150, (i, input) => {
    input.moveX = 1;
    input.pressed.jump = i === 10;
    input.pressed.dash = i === 10;
  }],
  ['내려오며 대시', 120, (i, input) => {
    input.moveX = 1;
    input.pressed.jump = i === 10;
    input.pressed.dash = i === 38;
  }],
  ['점프 직후 대시', 150, (i, input) => {
    input.moveX = 1;
    input.pressed.jump = i === 10;
    input.pressed.dash = i === 16;
  }],
  ['점프 꼭대기에서 대시', 150, (i, input) => {
    input.moveX = 1;
    input.pressed.jump = i === 10;
    input.pressed.dash = i === 36;
  }],
  ['돌아서며 대시', 120, (i, input) => {
    input.moveX = i < 3 ? -1 : 0;
    input.pressed.dash = i === 3;
  }],
  ['대시하다 점프해 반대로 누르기', 150, (i, input) => {
    input.moveX = i < 40 ? 1 : -1;
    input.pressed.dash = i === 20;
    input.pressed.jump = i === 24;
  }],
];

/** 대시의 가장 빠른 속도(m/s). 속도 곡선의 넓이로 나눈다(src/tori/motion.ts의 dashShapeArea). */
const DASH_PEAK = DEFAULTS.dash.distance / DEFAULTS.dash.seconds / (1 - (DEFAULTS.dash.riseShare + DEFAULTS.dash.fallShare) / 2);

interface Trace {
  head: Point[];
  tip: Point[];
  tilt: number[];
  arch: number[];
}

function trace(scheme: Scheme, frames: number, script: Script, roomData: RoomData, initial: Partial<GameState> = {}): Trace {
  const sim = new Simulation(cloneConfig(DEFAULTS), roomData, scheme, initial);
  const input = createInputState();
  for (let i = 0; i < 30; i += 1) sim.step(input);
  const out: Trace = { head: [], tip: [], tilt: [], arch: [] };
  for (let i = 0; i < frames; i += 1) {
    script(i, input);
    sim.step(input);
    const look = sim.toriLook();
    out.head.push({ x: look.head.x, y: look.head.y });
    out.tip.push({ ...look.tail[look.tail.length - 1] });
    out.tilt.push(look.torso.angle);
    out.arch.push(look.arch);
  }
  return out;
}

const steps = (points: Point[]): Point[] => points.slice(1).map((p, i) => ({ x: p.x - points[i].x, y: p.y - points[i].y }));
const size = ({ x, y }: Point): number => Math.hypot(x, y);
const most = (values: number[]): number => Math.max(0, ...values.map(Math.abs));

describe('움직임이 끊기지 않는다', () => {
  const check = ({ head, tip, tilt, arch }: Trace, headLimit: number, tipLimit: number, change = LIMIT): void => {
    const headSteps = steps(head);
    const tipSteps = steps(tip);
    const tiltSteps = tilt.slice(1).map((a, i) => a - tilt[i]);
    const archSteps = arch.slice(1).map((a, i) => a - arch[i]);
    expect(most(headSteps.map(size)), '머리').toBeLessThan(headLimit);
    expect(most(steps(headSteps).map(size)), '머리 변화율').toBeLessThan(change.headChange);
    expect(most(tipSteps.map(size)), '꼬리 끝').toBeLessThan(tipLimit);
    expect(most(steps(tipSteps).map(size)), '꼬리 끝 변화율').toBeLessThan(change.tipChange);
    expect(most(tiltSteps) / DEG, '기울기').toBeLessThan(LIMIT.tiltDeg);
    expect(most(tiltSteps.slice(1).map((a, i) => a - tiltSteps[i])) / DEG, '기울기 변화율').toBeLessThan(change.tiltChangeDeg);
    expect(most(archSteps) / DEG, '등뼈 휨').toBeLessThan(LIMIT.archDeg);
    expect(most(archSteps.slice(1).map((a, i) => a - archSteps[i])) / DEG, '등뼈 휨 변화율').toBeLessThan(LIMIT.archChangeDeg);
  };

  for (const scheme of ['A', 'B'] as const) {
    for (const [name, frames, script] of DASH_SCRIPTS) {
      it(`${scheme} 방식, ${name}: 프레임 사이의 머리, 꼬리 끝, 몸 기울기 변화와 그 변화율이 상한 안이다`, () => {
        const extra = (DASH_PEAK - DEFAULTS.move.maxSpeed) * FIXED_DT;
        check(trace(scheme, frames, script, FLAT, { rewinds: 1, lights: 2 }), LIMIT.head + extra, LIMIT.tip + extra);
      });
    }
  }

  for (const scheme of ['A', 'B'] as const) {
    for (const [name, frames, script, roomData, initial] of SCRIPTS) {
      it(`${scheme} 방식, ${name}: 프레임 사이의 머리, 꼬리 끝, 몸 기울기 변화와 그 변화율이 상한 안이다`, () => {
        const { head, tip, tilt, arch } = trace(scheme, frames, script, roomData, initial);
        const headSteps = steps(head);
        const tipSteps = steps(tip);
        const tiltSteps = tilt.slice(1).map((a, i) => a - tilt[i]);
        const archSteps = arch.slice(1).map((a, i) => a - arch[i]);
        expect(most(headSteps.map(size)), '머리').toBeLessThan(LIMIT.head);
        expect(most(steps(headSteps).map(size)), '머리 변화율').toBeLessThan(LIMIT.headChange);
        expect(most(tipSteps.map(size)), '꼬리 끝').toBeLessThan(LIMIT.tip);
        expect(most(steps(tipSteps).map(size)), '꼬리 끝 변화율').toBeLessThan(LIMIT.tipChange);
        expect(most(tiltSteps) / DEG, '기울기').toBeLessThan(LIMIT.tiltDeg);
        expect(most(tiltSteps.slice(1).map((a, i) => a - tiltSteps[i])) / DEG, '기울기 변화율').toBeLessThan(LIMIT.tiltChangeDeg);
        expect(most(archSteps) / DEG, '등뼈 휨').toBeLessThan(LIMIT.archDeg);
        expect(most(archSteps.slice(1).map((a, i) => a - archSteps[i])) / DEG, '등뼈 휨 변화율').toBeLessThan(LIMIT.archChangeDeg);
      });
    }
  }

  // 휘두르는 중의 대시는 누르고 있는 쪽으로 나간다(2026-12-15). 몸을 거꾸로 돌리는 것과 대시의 출발이 한 프레임에 겹쳐 다른 움직임보다 크게 꺾인다.
  // 게임에서는 프레임 그림이 보는 쪽이 바뀐 순간 한 번에 뒤집혀 이 꺾임이 보이지 않으므로, 몸이 튀는 것(0.2m)보다 작은지만 본다
  for (const after of [0.17, 0.47, 0.67])
    it(`B 방식, 치고 ${after}초 뒤에 뒤로 대시해도 몸이 튀지 않는다`, () => {
      const press = 10 + Math.round(after / FIXED_DT);
      const extra = (DASH_PEAK - DEFAULTS.move.maxSpeed) * FIXED_DT;
      const dashBack: Script = (i, input) => {
        input.pressed.attack = i === 10;
        input.moveX = i >= press && i < 90 ? -1 : 0;
        input.pressed.dash = i === press;
      };
      check(trace('B', 120, dashBack, FLAT, { rewinds: 1, lights: 2 }), LIMIT.head + extra + 0.02, LIMIT.tip + extra, {
        ...LIMIT,
        headChange: 0.2,
        tipChange: 0.4,
        tiltChangeDeg: 3,
      });
    });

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

/**
 * "발만 우다다다 돌아다닌다"(2026-11-30 밤 사용자 피드백)를 기계로 잰다. 1단계에서는 걸을 때 몸통 높이와 기울기의 폭이 0이었다(known-issues 34번).
 * 무겁게 기는 걸음(PLAN 7.2): 몸통이 디딜 때마다 내려가고, 앞뒤로 흔들리고, 등이 물결치고, 머리는 눈높이를 지키고, 꼬리 끝이 물결친다.
 */
describe('걸을 때 몸이 함께 움직인다', () => {
  const span = (values: number[]): number => Math.max(...values) - Math.min(...values);

  function walk(moveX: number, frames: number) {
    const sim = new Simulation(cloneConfig(DEFAULTS), FLAT, 'B');
    const input = createInputState();
    input.moveX = moveX;
    for (let i = 0; i < 90; i += 1) sim.step(input);
    const looks = [];
    for (let i = 0; i < frames; i += 1) {
      sim.step(input);
      looks.push(sim.toriLook());
    }
    return looks;
  }

  it('최고 속도의 절반(2m/s)으로 걸으면 몸통이 2cm 넘게 오르내리고 4도 넘게 흔들리며 등이 6도 넘게 물결친다', () => {
    const looks = walk(0.5, 120);
    expect(span(looks.map((look) => look.torso.y))).toBeGreaterThan(0.02);
    expect(span(looks.map((look) => look.torso.angle)) / DEG).toBeGreaterThan(4);
    expect(span(looks.map((look) => look.arch)) / DEG).toBeGreaterThan(6);
  });

  it('걸을 때 머리는 몸통보다 덜 흔들려 눈높이를 지킨다', () => {
    const looks = walk(0.5, 120);
    const torso = span(looks.map((look) => look.torso.angle));
    expect(span(looks.map((look) => look.head.angle))).toBeLessThan(torso * 0.5);
    const torsoY = span(looks.map((look) => look.torso.y));
    expect(span(looks.map((look) => look.head.y))).toBeLessThan(torsoY * 0.8);
  });

  it('걸을 때 꼬리 끝이 위아래로 4cm 넘게 물결친다', () => {
    const looks = walk(0.5, 120);
    expect(span(looks.map((look) => look.tail[look.tail.length - 1].y))).toBeGreaterThan(0.04);
  });

  it('최고 속도(4m/s)에서 발 박자는 1초에 5.5번을 넘지 않는다(1단계는 7.7번)', () => {
    const looks = walk(1, 60);
    let cycles = 0;
    for (let i = 1; i < looks.length; i += 1) {
      let step = looks[i].gait - looks[i - 1].gait;
      if (step < -0.5) step += 1;
      cycles += step;
    }
    expect(cycles).toBeGreaterThan(3);
    expect(cycles).toBeLessThan(5.5);
  });
});

/**
 * "꼬리만 휙휙 도는 게 아니라 몸 전체를 휘면서 공격하는 모션"(2026-11-30 밤 사용자 피드백)을 잰다(PLAN 7.3, src/config/moves.ts).
 * 1타는 몸을 말며 반 바퀴 돌아 엉덩이를 칠 쪽으로 돌리고 꼬리로 후려친다. 2타는 등을 돌린 채 엉덩이를 들어 내려찍는다.
 */
describe('B 방식 공격은 몸 전체로 한다', () => {
  const span = (values: number[]): number => Math.max(...values) - Math.min(...values);

  function attack(presses: number[], frames: number) {
    const sim = new Simulation(cloneConfig(DEFAULTS), FLAT, 'B');
    const input = createInputState();
    for (let i = 0; i < 30; i += 1) sim.step(input);
    const startX = sim.toriLook().torso.x;
    const looks = [];
    const moves: (string | null)[] = [];
    for (let i = 0; i < frames; i += 1) {
      input.pressed.attack = presses.includes(i);
      sim.step(input);
      looks.push(sim.toriLook());
      moves.push((sim.controller as { move?: string | null }).move ?? null);
    }
    return { looks, moves, startX };
  }

  // 2026-12-02에 몸 치수를 걷기 프레임에 맞추며 꼬리 밑동이 몸 가운데 가까이 와서(tail.hipX 0.37에서 0.02), 0.3초 안에 닿는 곳이
  // 몸통 가운데 앞 1.0m 넘던 것에서 0.91m(코끝 head.reach 0.71m보다 약 0.2m 앞)로 줄었다. 예전 기대는 1.0m였다.
  // 2026-12-09에 1타가 누르고 0.42초에 맞게 되어(그림의 5번 장, config/moves.ts의 spinLash) 0.3초를 5번 장이 끝나는 0.5초로 늘렸다
  it('1타는 누른 뒤 0.5초 안에 꼬리가 처음 몸통 가운데에서 코끝보다 0.17m 넘게 앞까지 닿는다', () => {
    const { looks, startX } = attack([0], 30);
    const reach = Math.max(...looks.flatMap((look) => look.tail.map((p) => p.x - startX)));
    expect(reach - DEFAULTS.head.reach).toBeGreaterThan(0.17);
  });

  it('1타 동안 몸이 반 바퀴 돌았다가 돌아오고, 몸통이 낮아지며 등이 휜다', () => {
    const { looks } = attack([0], 60);
    const turns = looks.map((look) => look.turn);
    expect(Math.min(...turns)).toBeLessThan(-0.9);
    expect(turns[turns.length - 1]).toBeGreaterThan(0.99);
    expect(span(looks.map((look) => look.torso.y))).toBeGreaterThan(0.03);
    expect(span(looks.map((look) => look.arch)) / DEG).toBeGreaterThan(10);
  });

  it('1타 중에 다시 눌러도 다른 동작으로 잇지 않고 1타만 끝까지 친다(2타는 2026-12-15에 뺐다)', () => {
    const { moves } = attack([0, 18], 90);
    expect(new Set(moves.filter((move) => move !== null))).toEqual(new Set(['spinLash']));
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
