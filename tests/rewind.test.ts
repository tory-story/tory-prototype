import { beforeAll, describe, expect, it } from 'vitest';
import { ABILITIES, abilitiesFor } from '../src/config/abilities';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { DIALOGUES, TALKER_NAMES } from '../src/config/dialogue';
import type { Scheme } from '../src/config/presets';
import { angleDiff, initPhysics } from '../src/physics/world';
import { standDistance } from '../src/rooms/mapSheet';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import { parseCheckpoint, serializeCheckpoint, takeCheckpoint } from '../src/state/checkpoints';
import type { GameState } from '../src/state/gameState';
import { CLEAR, eyeOpening, fadeDarkness, wakeTotal } from '../src/state/rewind';
import { linkCount } from '../src/tori/sections';
import { NEAR_TALKER, TALKER_COURSE } from './courses';
import { box, ground, room } from './testRooms';

beforeAll(() => initPhysics());

const FLAT: RoomData = { ...room([ground(0, 60)]), spawn: { x: 30, y: -0.5 } };
const { baseLinks, tipSectionLinks, sections } = DEFAULTS.tail;
const FULL_LINKS = linkCount(DEFAULTS.tail, sections);
/** 처음 자를 때 떨어지는 맨 끝 구간의 마디 수 */
const FIRST_CUT = tipSectionLinks;
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
/** 자르고 나서 회귀하고 눈을 다 뜰 때까지(초) */
const REWIND_AND_WAKE = DEFAULTS.cut.rewindSeconds + wakeTotal(DEFAULTS.cut);

class Run {
  readonly sim: Simulation;
  readonly input: InputState = createInputState();

  constructor(scheme: Scheme, roomData: RoomData = FLAT, initial: Partial<GameState> = {}, config = cloneConfig(DEFAULTS)) {
    this.sim = new Simulation(config, roomData, scheme, initial);
  }

  seconds(seconds: number, each?: (time: number) => void): this {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
      each?.(i * FIXED_DT);
      this.sim.step(this.input);
    }
    return this;
  }

  /** done이 참이 될 때까지, 길어도 limit초 동안 흘린다 */
  until(done: () => boolean, limit: number): this {
    for (let i = 0; i < Math.round(limit / FIXED_DT) && !done(); i += 1) this.sim.step(this.input);
    return this;
  }

  /** E를 한 번 누른다. 인물 앞이면 말을 건다. 대사는 넘기지 않는다(nextLine) */
  pressE(): this {
    this.input.pressed.interact = true;
    return this.seconds(FIXED_DT);
  }

  /** 대사를 넘길 수 있을 때까지(talk.lineHoldSeconds) 기다렸다가 Space나 Enter를 한 번 눌러 다음 줄로 넘긴다. 마지막 줄이면 닫힌다 */
  nextLine(): this {
    this.until(() => this.sim.dialogue === null || this.sim.lineReady, 2);
    this.input.pressed.nextLine = true;
    return this.seconds(FIXED_DT);
  }

  /** Q를 seconds 동안 누르고 뗀다 */
  holdQ(seconds: number): this {
    this.input.held.cutTail = true;
    this.seconds(seconds);
    this.input.held.cutTail = false;
    return this.seconds(FIXED_DT);
  }

  get x(): number {
    return this.sim.tori.torso.translation().x;
  }

  get links(): number {
    return this.sim.tori.tail.links.length;
  }
}

describe('꼬리 자르기', () => {
  it('자르면 마디 수가 구간만큼 줄고, 꼬리 끝에 들고 있던 물건이 함께 떨어진다', () => {
    const item = { ...box(28.4, -0.09, 0.18, 0), grabbable: true };
    const run = new Run('A', { ...FLAT, boxes: [item] });
    run.input.pointerActive = true;
    run.input.pointer = { x: 28.4, y: -0.1 };
    run.input.held.pointerGrab = true;
    run.seconds(2);
    expect(run.sim.tori.grab.holding).not.toBeNull();
    run.input.pointer = { x: 29.8, y: -1.8 };
    run.seconds(1.5);
    const { body } = run.sim.objects[0];
    expect(body.translation().y).toBeLessThan(-1.2);

    expect(run.sim.cutTail()).toBe(true);
    expect(run.links).toBe(FULL_LINKS - FIRST_CUT);
    expect(run.sim.tori.grab.holding).toBeNull();
    const [piece] = run.sim.severed;
    expect(piece.links.length).toBe(FIRST_CUT);
    expect(piece.carried?.body.handle).toBe(body.handle);

    // 잡기 입력을 그대로 누르고 있어도 물건은 잘린 꼬리에 붙은 채 바닥까지 떨어진다
    let maxGap = 0;
    run.seconds(1.2, () => {
      const tip = piece.links[piece.links.length - 1].body.translation();
      maxGap = Math.max(maxGap, distance(tip, body.translation()));
    });
    expect(body.translation().y).toBeGreaterThan(-0.3);
    expect(maxGap).toBeLessThan(0.4);
    expect(run.sim.tori.grab.holding).toBeNull();
  });

  it('가지에 걸린 채 자르면 가지를 놓고 떨어진다', () => {
    const branch = { x: 30, y: -2.2, length: 0.7, thickness: 0.1 };
    const run = new Run('B', { ...room([ground(0, 60)], [], [branch]), spawn: { x: 30.4, y: -0.5 } });
    run.input.held.grab = true;
    run.seconds(0.5);
    run.input.pressed.jump = true;
    run.seconds(1.5);
    expect(run.sim.tori.grab.hooked).toBe(true);
    run.sim.cutTail();
    expect(run.sim.tori.grab.hooked).toBe(false);
    run.seconds(1);
    expect(run.sim.tori.grounded).toBe(true);
  });

  it('잘린 꼬리는 꿈틀거리고, 토리의 몸과 부딪히지 않고, 멀리 날아가지 않는다', () => {
    const run = new Run('B').seconds(1);
    run.sim.cutTail();
    const [piece] = run.sim.severed;
    const start = piece.links[0].body.translation();
    const angles: number[] = [];
    let farthest = 0;
    run.seconds(1.8, () => {
      angles.push(angleDiff(piece.links[1].body.rotation(), piece.links[0].body.rotation()));
      farthest = Math.max(farthest, distance(piece.links[0].body.translation(), start));
    });
    // 관절마다 ±30도를 목표로 흔든다
    expect(Math.max(...angles) - Math.min(...angles)).toBeGreaterThan(0.9);
    expect(farthest).toBeLessThan(2);
    const torso = run.sim.tori.torso.collider(0);
    for (const { collider } of piece.links) {
      expect(run.sim.world.intersectionPair(collider, torso) || collider.contactCollider(torso, 0) !== null).toBe(false);
    }
  });

  it('Q를 1초 누르면 자르고, 그보다 짧게 누르면 자르지 않는다', () => {
    const run = new Run('A').seconds(0.5);
    run.holdQ(0.8);
    expect(run.links).toBe(FULL_LINKS);
    run.holdQ(1.05);
    expect(run.links).toBe(FULL_LINKS - FIRST_CUT);
  });

  it('Q를 계속 누르고 있어도 한 번만 자른다', () => {
    const run = new Run('A').seconds(0.5);
    run.input.held.cutTail = true;
    run.seconds(5);
    expect(run.sim.state.rewinds).toBe(1);
    expect(run.links).toBe(FULL_LINKS - FIRST_CUT);
  });

  it('남은 구간이 0이면 자르기 계기가 와도 잘리지 않는다', () => {
    const run = new Run('B', FLAT, { sectionsLeft: 0 }).seconds(0.5);
    expect(run.links).toBe(baseLinks);
    expect(run.sim.cutTail()).toBe(false);
    run.holdQ(1.5).seconds(2.5);
    expect(run.links).toBe(baseLinks);
    expect(run.sim.severed).toEqual([]);
    expect(run.sim.state.rewinds).toBe(0);
  });
});

describe('회귀', () => {
  it('저장 지점을 지나기 전이면 처음 자리로 돌아오고, 꼬리가 짧아진 채로 선다', () => {
    const run = new Run('B').seconds(0.5);
    run.input.moveX = 1;
    run.seconds(2);
    run.input.moveX = 0;
    expect(run.x).toBeGreaterThan(33);
    run.sim.cutTail();
    run.seconds(DEFAULTS.cut.rewindSeconds + 0.1);
    expect(run.sim.state.sectionsLeft).toBe(sections - 1);
    expect(run.sim.state.rewinds).toBe(1);
    expect(Math.abs(run.x - FLAT.spawn.x)).toBeLessThan(0.3);
    expect(run.links).toBe(FULL_LINKS - FIRST_CUT);
    expect(run.sim.dialogue).toBeNull();
  });

  it('세 번 자른 뒤에는 더 잘리지 않는다', () => {
    const run = new Run('A').seconds(0.5);
    for (let i = 0; i < sections; i += 1) {
      expect(run.sim.cutTail()).toBe(true);
      run.seconds(REWIND_AND_WAKE + 0.1);
    }
    expect(run.links).toBe(baseLinks);
    expect(run.sim.cutTail()).toBe(false);
    expect(run.sim.state).toMatchObject({ sectionsLeft: 0, rewinds: sections });
  });

  it('회귀 횟수 범위를 벗어난 것은 방을 다시 만들 때 생기지 않는다', () => {
    const always = box(25, -0.25, 0.5, 0);
    const firstOnly = { ...box(27, -0.25, 0.5, 0), maxRewinds: 0 };
    const afterOne = { ...box(33, -0.25, 0.5, 0), minRewinds: 1 };
    const betweenTwo = { ...box(35, -0.25, 0.5, 0), minRewinds: 2, maxRewinds: 2 };
    const run = new Run('A', { ...FLAT, boxes: [always, firstOnly, afterOne, betweenTwo] }).seconds(0.2);
    const present = (): number[] => run.sim.objects.map(({ data }) => data.x);
    expect(present()).toEqual([25, 27]);
    for (const expected of [
      [25, 33],
      [25, 33, 35],
      [25, 33],
    ]) {
      run.sim.cutTail();
      run.seconds(REWIND_AND_WAKE + 0.1);
      expect(present()).toEqual(expected);
    }
  });

  it('처음부터 하면 꼬리와 상태와 체크포인트가 모두 새 판으로 돌아간다', () => {
    const run = new Run('A', TALKER_COURSE).seconds(0.5);
    run.input.moveX = 1;
    run.seconds(2.5).pressE().nextLine().nextLine();
    run.seconds(3);
    expect(run.sim.savedScene).toBe(3);
    run.sim.cutTail();
    run.seconds(DEFAULTS.cut.rewindSeconds + 0.1);
    expect(run.sim.state.talkedTo).toEqual(['gate-1']);
    run.sim.reset();
    expect(run.links).toBe(FULL_LINKS);
    expect(run.sim.state).toMatchObject({ sectionsLeft: sections, rewinds: 0, checkpoints: [], talkedTo: [] });
    expect(run.sim.savedScene).toBeNull();
    expect(run.sim.talkers[0].doorClosed).toBe(true);
  });
});

/** 장면의 들어서는 자리(발밑)에 섰을 때의 몸통 중심 */
const entryTorso = (number: number): Point => {
  const scene = TALKER_COURSE.scenes?.find((each) => each.number === number);
  if (!scene) throw new Error(`장면 ${number}이 없다`);
  return { x: scene.entry.x, y: scene.entry.y - standDistance(DEFAULTS.torso) };
};

describe('대화하는 인물과 저장 지점(예전 방 3의 땅)', () => {
  const [talker] = TALKER_COURSE.talkers;
  const door = talker.door!;

  for (const scheme of ['A', 'B'] as const) {
    it(`${scheme} 방식: 말을 걸어 문을 열고 저장 지점을 지난 뒤 Q로 자르면, 그 장면의 들어서는 자리로 돌아온다`, () => {
      const run = new Run(scheme, TALKER_COURSE).seconds(0.5);

      // 말을 걸기 전에는 문에 막힌다
      run.input.moveX = 1;
      run.seconds(4);
      expect(run.x).toBeLessThan(door.x - 0.6);
      expect(run.sim.nearTalker?.id).toBe('gate-1');

      // 말을 걸면 문이 열리고 첫 줄이 뜬다. 말을 걸어도 체크포인트는 생기지 않는다.
      run.input.moveX = 0;
      run.pressE();
      expect(run.sim.dialogue).toEqual({ talker: 'gate-1', speaker: '', text: DIALOGUES['scene-2-boss'][0].text });
      expect(run.sim.talkers[0].doorClosed).toBe(false);
      expect(run.sim.state.talkedTo).toEqual(['gate-1']);
      expect(run.sim.checkpoint.timeline).toMatchObject({ room: 3, checkpoints: [], talkedTo: [] });
      expect(run.sim.savedScene).toBeNull();

      // 대화 중에는 움직이지 않는다. Space나 Enter를 누르면 다음 줄로 넘어가고, 마지막 줄에서 누르면 닫힌다.
      const before = run.x;
      run.input.moveX = 1;
      run.seconds(1);
      expect(Math.abs(run.x - before)).toBeLessThan(0.1);
      run.nextLine();
      expect(run.sim.dialogue).toEqual({ talker: 'gate-1', speaker: TALKER_NAMES.boss, text: DIALOGUES['scene-2-boss'][1].text });
      expect(Math.abs(run.x - before)).toBeLessThan(0.1);
      run.nextLine();
      expect(run.sim.dialogue).toBeNull();

      // 문을 지나 첫 저장 지점(#2)의 띠에 들어서면 그 순간의 상태가 체크포인트가 된다
      run.until(() => run.x > 8.5, 3);
      expect(run.sim.savedScene).toBe(2);
      expect(run.sim.checkpoint.timeline).toMatchObject({ room: 3, checkpoints: [2], talkedTo: ['gate-1'] });
      run.until(() => run.x > 9.8, 2);
      run.input.moveX = 0;
      expect(run.sim.savedScene).toBe(2);

      run.holdQ(DEFAULTS.cut.holdSeconds + 0.05);
      expect(run.sim.rewinding).toBe(true);
      expect(run.sim.severed.length).toBe(1);
      run.seconds(DEFAULTS.cut.rewindSeconds);
      expect(run.sim.rewinding).toBe(false);
      expect(run.sim.waking).toBe(true);
      run.seconds(wakeTotal(DEFAULTS.cut));
      // 눈을 떠도 대사는 뜨지 않는다. 문은 저장하기 전에 열어서 열린 채다.
      expect(run.sim.dialogue).toBeNull();
      expect(distance(run.sim.tori.torso.translation(), entryTorso(2))).toBeLessThan(0.3);
      expect(run.sim.tori.facing).toBe(1);
      expect(run.sim.state).toMatchObject({ room: 3, sectionsLeft: sections - 1, rewinds: 1, checkpoints: [2] });
      expect(run.links).toBe(FULL_LINKS - FIRST_CUT);
      expect(run.sim.talkers[0].doorClosed).toBe(false);

      // 짧아진 꼬리로 다시 걷는다
      run.input.moveX = 1;
      run.seconds(1);
      expect(run.x).toBeGreaterThan(entryTorso(2).x + 1);
    }, 60_000);
  }

  it('저장 지점을 지나기 전에 자르면 처음 자리로 돌아오고, 말을 걸어 연 문이 다시 닫힌다', () => {
    const run = new Run('B', TALKER_COURSE).seconds(0.5);
    run.input.moveX = 1;
    run.seconds(2.5);
    run.input.moveX = 0;
    run.pressE().nextLine().nextLine();
    expect(run.sim.talkers[0].doorClosed).toBe(false);
    run.sim.cutTail();
    run.seconds(REWIND_AND_WAKE + 0.1);
    expect(Math.abs(run.x - TALKER_COURSE.spawn.x)).toBeLessThan(0.3);
    expect(run.sim.state).toMatchObject({ rewinds: 1, checkpoints: [], talkedTo: [] });
    expect(run.sim.talkers[0].doorClosed).toBe(true);
  });

  it('저장 지점을 차례로 지나면 체크포인트가 그 장면이 되고, 되돌아 지나가도 바뀌지 않는다', () => {
    const run = new Run('B', TALKER_COURSE, { talkedTo: ['gate-1'] }).seconds(0.2);
    run.input.moveX = 1;
    run.until(() => run.x > 8.5, 5);
    expect(run.sim.savedScene).toBe(2);
    run.until(() => run.x > 12.5, 5);
    expect(run.sim.savedScene).toBe(3);
    expect(run.sim.state.checkpoints).toEqual([2, 3]);
    const saved = JSON.stringify(run.sim.checkpoint);

    // #2의 띠를 왼쪽으로 지나 문 앞까지 되돌아갔다가 다시 온다
    run.input.moveX = -1;
    run.until(() => run.x < 7.5, 5);
    expect(run.x).toBeLessThan(8);
    run.input.moveX = 1;
    run.until(() => run.x > 9, 5);
    run.input.moveX = 0;
    expect(run.sim.state.checkpoints).toEqual([2, 3]);
    expect(JSON.stringify(run.sim.checkpoint)).toBe(saved);

    // 자르면 마지막으로 저장한 #3의 들어서는 자리에, 그 장면이 정한 쪽(왼쪽)을 보고 선다
    run.sim.cutTail();
    run.seconds(REWIND_AND_WAKE + 0.1);
    expect(distance(run.sim.tori.torso.translation(), entryTorso(3))).toBeLessThan(0.3);
    expect(run.sim.tori.facing).toBe(-1);
    expect(run.sim.state.checkpoints).toEqual([2, 3]);
  });

  it('다른 방에서 잘라도 마지막 저장 지점의 방으로 돌아간다', () => {
    const run = new Run('A', TALKER_COURSE, { talkedTo: ['gate-1'] }).seconds(0.2);
    run.input.moveX = 1;
    run.until(() => run.x > 9, 5);
    run.input.moveX = 0;
    expect(run.sim.savedScene).toBe(2);
    run.sim.enterRoom({ ...FLAT, number: 2 });
    expect(run.sim.state.room).toBe(2);
    run.seconds(0.5);
    run.sim.cutTail();
    run.seconds(REWIND_AND_WAKE + 0.1);
    expect(run.sim.roomData.number).toBe(3);
    expect(run.sim.state.room).toBe(3);
    expect(distance(run.sim.tori.torso.translation(), entryTorso(2))).toBeLessThan(0.3);
  });

  it('장면으로 건너뛰면 걸어서 왔을 때의 상태로 그 입구에 서고, 그 상태를 직렬화했다가 복원하면 같다', () => {
    const run = new Run('B', TALKER_COURSE).seconds(0.2);
    expect(run.sim.skipToScene(9)).toBe(false);
    expect(run.sim.skipToScene(3)).toBe(true);
    run.seconds(0.2);
    expect(distance(run.sim.tori.torso.translation(), entryTorso(3))).toBeLessThan(0.3);
    expect(run.sim.tori.facing).toBe(-1);
    // #3에는 회귀를 한 번 하고 온다(arrivalRewinds). 이 방에는 맵 그림이 없어 인물이 어느 장면에 있는지 알 수 없으므로
    // 문은 열지 않는다. 앞 장면의 문이 열리는 것은 방 5로 본다(scenes.test.ts).
    expect(run.sim.state).toMatchObject({ room: 3, checkpoints: [2, 3], talkedTo: [], rewinds: 1, sectionsLeft: sections - 1 });
    expect(run.links).toBe(FULL_LINKS - FIRST_CUT);
    expect(run.sim.savedScene).toBe(3);
    expect(parseCheckpoint(serializeCheckpoint(run.sim.checkpoint))).toEqual(run.sim.checkpoint);
    const now = takeCheckpoint(run.sim.state);
    expect(parseCheckpoint(serializeCheckpoint(now))).toEqual(now);
    expect(now).toEqual(run.sim.checkpoint);

    // 저장 지점이 아닌 #1로 건너뛰면 회귀 지점은 게임의 시작이다
    expect(run.sim.skipToScene(1)).toBe(true);
    expect(run.sim.state).toMatchObject({ checkpoints: [], talkedTo: [], rewinds: 0, sectionsLeft: sections });
    expect(run.sim.savedScene).toBeNull();
  });
});

describe('능력표', () => {
  it('남은 구간 수의 줄을 읽고, 없는 줄은 가장 가까운 줄을 쓴다', () => {
    expect(Object.keys(ABILITIES).sort()).toEqual(Array.from({ length: DEFAULTS.tail.sections + 1 }, (_, i) => String(i)));
    expect(abilitiesFor(2)).toEqual(ABILITIES['2']);
    expect(abilitiesFor(9)).toEqual(ABILITIES[String(DEFAULTS.tail.sections)]);
    expect(abilitiesFor(-1)).toEqual(ABILITIES['0']);
  });

  it('남은 구간이 바뀌면 그 줄의 잡기와 직립 세기를 반영한다', () => {
    const row = ABILITIES[String(DEFAULTS.tail.sections - 1)];
    const saved = { ...row };
    try {
      Object.assign(row, { canGrab: false, balance: 0.5 });
      const run = new Run('A').seconds(0.2);
      expect(run.sim.tori).toMatchObject({ canGrab: true, balance: 1 });
      run.sim.cutTail();
      run.seconds(DEFAULTS.cut.rewindSeconds + 0.1);
      expect(run.sim.tori).toMatchObject({ canGrab: false, balance: 0.5 });
    } finally {
      Object.assign(row, saved);
    }
  });
});

describe('회귀 연출: 암전과 눈 뜨기', () => {
  const timing = DEFAULTS.cut;
  /** 한 스텝마다의 값 */
  const sample = (seconds: number, at: (t: number) => number): number[] =>
    Array.from({ length: Math.round(seconds / FIXED_DT) + 1 }, (_, i) => at(i * FIXED_DT));
  const largestStep = (values: number[]): number => Math.max(...values.slice(1).map((v, i) => Math.abs(v - values[i])));

  it('꿈틀거림이 끝나 갈 때 어두워지기 시작해 회귀하는 순간 깜깜하다', () => {
    const fade = sample(timing.rewindSeconds, (t) => fadeDarkness(t, timing));
    const start = Math.floor((timing.rewindSeconds - timing.fadeSeconds) / FIXED_DT);
    expect(fade.slice(0, start + 1).every((d) => d === 0)).toBe(true);
    expect(fade.at(-1)).toBe(1);
    expect(fade.every((d, i) => i === 0 || d >= fade[i - 1])).toBe(true);
    expect(largestStep(fade)).toBeLessThan(0.1);
  });

  it('깜깜한 채 있다가 뜰 때마다 조금 더 크게 떴다 감기를 두 번 한 뒤 다 뜨고, 한 스텝에 튀지 않는다', () => {
    const eyes = sample(wakeTotal(timing), (t) => eyeOpening(t, timing));
    expect(eyes.slice(0, Math.floor(timing.darkSeconds / FIXED_DT)).every((e) => e === 0)).toBe(true);
    expect(eyes.at(-1)).toBe(1);
    expect(largestStep(eyes)).toBeLessThan(0.1);
    // 떴다가 다시 감은 번수와 그때 뜬 정도
    const peaks: number[] = [];
    let high = 0;
    for (const e of eyes) {
      if (e > 0.02) high = Math.max(high, e);
      else if (high > 0 && e < 0.01) {
        peaks.push(high);
        high = 0;
      }
    }
    expect(peaks).toHaveLength(timing.blinks);
    expect(peaks[0]).toBeLessThan(peaks[1]);
    expect(peaks[1]).toBeCloseTo(timing.peek, 5);
  });

  it('회귀한 뒤 눈을 다 뜰 때까지 움직이지도 말을 걸지도 못하고, 다 뜨면 다시 말을 걸 수 있다', () => {
    // 저장 지점을 지나기 전이라 처음 자리로 돌아온다. 처음 자리를 인물 앞에 두어, 눈을 뜨는 동안 누른 E가 먹지 않는지 본다.
    const run = new Run('B', { ...TALKER_COURSE, spawn: NEAR_TALKER }).seconds(0.5);
    expect(run.sim.nearTalker?.id).toBe('gate-1');
    run.sim.cutTail();
    run.seconds(timing.rewindSeconds - FIXED_DT);
    expect(run.sim.blackout.darkness).toBeGreaterThan(0.99);
    run.seconds(FIXED_DT);
    expect(run.sim.rewinding).toBe(false);
    expect(run.sim.waking).toBe(true);
    expect(run.sim.blackout).toEqual({ darkness: 0, eyes: 0 });
    expect(run.sim.dialogue).toBeNull();

    const x = run.x;
    run.input.moveX = 1;
    run.seconds(wakeTotal(timing) - 0.1, () => {
      run.input.pressed.interact = true;
    });
    expect(Math.abs(run.x - x)).toBeLessThan(0.05);
    expect(run.sim.dialogue).toBeNull();
    expect(run.sim.cutTail()).toBe(false);

    run.input.moveX = 0;
    run.seconds(0.1 + FIXED_DT);
    expect(run.sim.waking).toBe(false);
    expect(run.sim.blackout).toEqual(CLEAR);
    expect(run.sim.dialogue).toBeNull();
    run.pressE();
    expect(run.sim.dialogue?.talker).toBe('gate-1');
  });

  it('눈을 뜨는 시간을 0으로 두면 회귀하자마자 조작이 돌아온다', () => {
    const config = cloneConfig(DEFAULTS);
    Object.assign(config.cut, { darkSeconds: 0, wakeSeconds: 0 });
    const run = new Run('B', { ...TALKER_COURSE, spawn: NEAR_TALKER }, {}, config).seconds(0.5);
    run.sim.cutTail();
    run.seconds(timing.rewindSeconds);
    expect(run.sim.waking).toBe(false);
    expect(run.sim.nearTalker?.id).toBe('gate-1');
  });
});
