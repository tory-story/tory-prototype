import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { Point, RoomData } from '../src/rooms/rooms';
import { arrivalState } from '../src/rooms/scenes';
import type { HintMark } from '../src/sim/hints';
import { createInputState } from '../src/sim/inputState';
import type { SimEvent } from '../src/sim/simulation';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { LEARNED, TRIED } from '../src/state/memory';

// 조작 안내(PLAN 2.5, sim/hints.ts). 글 없이 키 그림만, 그 조작을 처음 사용해야 하는 자리에서 띄운다.
// 정리의 #1(친구 인물이 꼬리 공격을 안내하고 나무상자에 해 본다)과 #2(회귀한 뒤 멈춰 서고 대시와 점프가 열린다)를 본다(known-issues 95번).

beforeAll(async () => {
  await initPhysics();
});

const FULL = DEFAULTS.tail.sections;
const SCENE_2 = GI_SECTION.scenes!.find(({ number }) => number === 2)!;
const TRAP = GI_SECTION.traps!.find(({ id }) => id === 'scene-2-trap')!;
const TRAP_LEFT = TRAP.x - TRAP.width / 2;
const TRAP_RIGHT = TRAP.x + TRAP.width / 2;
const FRIEND = GI_SECTION.talkers.find(({ id }) => id === 'scene-1-friend')!;
const [CRATE_1, CRATE_2] = GI_SECTION.crates!;
/**
 * #1의 턱(돌담)과 작은 경비 몬스터를 뺀 기 구간(묶음 레-2). 안내만 보는 테스트가 턱에 막히거나 밀치기에 맞지 않게 한다.
 * 턱과 몬스터를 겪으며 #1을 지나는 것은 tests/level.test.ts가 본다.
 */
const PLAIN: RoomData = {
  ...GI_SECTION,
  terrain: GI_SECTION.terrain.filter(({ look, points }) => !(look === 'stonewall' && points[0].x < FRIEND.x)),
  guards: GI_SECTION.guards!.filter(({ id }) => id !== 'scene-1-guard'),
};
/** 첫 회귀를 마친 상태. #2의 입구를 지나 저장했고 가시가 둘이다. */
const AFTER_FIRST_CUT: Partial<GameState> = { rewinds: 1, lights: FULL - 1, checkpoints: [2], talkedTo: ['scene-2-boss'] };
const { hint } = DEFAULTS;

const DASH_JUMP: HintMark = { keys: ['dash', 'jump'], gap: 0.1, at: { kind: 'tori' } };
const talkerMark = (key: 'interact' | 'attack', { x, y }: Point): HintMark => ({ keys: [key], at: { kind: 'talker', x, y } });
const aboveMark = (key: 'interact' | 'attack', x: number, y: number): HintMark => ({ keys: [key], at: { kind: 'above', x, y } });

class Run {
  readonly sim: Simulation;
  readonly input = createInputState();
  readonly events: SimEvent[] = [];

  constructor(room: RoomData = PLAIN, initial: Partial<GameState> = {}, config: GameConfig = cloneConfig(DEFAULTS)) {
    this.sim = new Simulation(config, room, 'B', initial);
  }

  /** 땅 위의 점(ground)에 선다. 몸통 중심이 땅 위 0.5m다. */
  static on(ground: Point, initial: Partial<GameState> = {}, config = cloneConfig(DEFAULTS)): Run {
    const run = new Run(PLAIN, initial, config);
    run.sim.enterRoom(PLAIN, { x: ground.x, y: ground.y - 0.5 });
    return run;
  }

  /** 첫 회귀를 마치고 #2의 입구에 선다 */
  static afterCut(extra: Partial<GameState> = {}, config = cloneConfig(DEFAULTS)): Run {
    const spawn = { x: SCENE_2.entry.x, y: SCENE_2.entry.y - 0.5 };
    return new Run({ ...GI_SECTION, spawn }, { ...AFTER_FIRST_CUT, ...extra }, config);
  }

  get x(): number {
    return this.sim.tori.position.x;
  }

  /** 덫의 줄기까지 남은 거리(m) */
  get ahead(): number {
    return TRAP_LEFT - this.x;
  }

  get marks(): HintMark[] {
    return this.sim.hintMarks;
  }

  get showsDash(): boolean {
    return this.marks.some(({ keys }) => keys.includes('dash'));
  }

  step(): void {
    this.sim.step(this.input);
    this.events.push(...this.sim.drainEvents());
  }

  /** until이 참이 되면 멈추고 참을 준다. seconds 안에 되지 않으면 거짓이다. */
  until(seconds: number, until: () => boolean): boolean {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
      this.step();
      if (until()) return true;
    }
    return false;
  }

  wait(seconds: number): void {
    this.until(seconds, () => false);
  }

  /** 한 스텝 동안 제자리였는지 */
  stoodStill(): boolean {
    const before = this.x;
    this.step();
    return Math.abs(this.x - before) < 1e-6;
  }

  /** 잠깐 서 있다가 오른쪽을 누른 채 걷다가 제자리에 멈출 때까지. 멈췄으면 참이다. */
  walkUntilHalted(seconds = 15): boolean {
    this.wait(0.3);
    this.input.moveX = 1;
    return this.until(seconds, () => this.stoodStill());
  }

  /** 제자리에 서 있는 동안의 시간(초). 오른쪽을 누른 채 다시 움직일 때까지 센다. */
  haltedFor(limit = 5): number {
    let steps = 0;
    while (steps < limit / FIXED_DT && this.stoodStill()) steps += 1;
    return steps * FIXED_DT;
  }

  /**
   * 잠깐 서 있다가 오른쪽을 누른 채 #2의 덫에 묶일 때까지 걷는다. 그동안 대시 키가 한 번이라도 떴는지(shown)와
   * 묶이기 전에 제자리에 선 적이 있는지(halted)를 준다. 방을 만든 첫 스텝에는 움직이지 않으므로 먼저 0.3초를 보낸다.
   */
  walkIntoTrap(): { shown: boolean; halted: boolean; bound: boolean } {
    this.wait(0.3);
    this.input.moveX = 1;
    let shown = false;
    let halted = false;
    let last = this.x;
    const bound = this.until(15, () => {
      shown ||= this.showsDash;
      halted ||= !this.sim.hazards.bound && Math.abs(this.x - last) < 1e-6;
      last = this.x;
      return this.sim.hazards.bound;
    });
    return { shown, halted, bound };
  }

  /** Space나 Enter를 0.1초마다 눌러 대화를 끝까지 넘긴다. 줄이 뜨고 talk.lineHoldSeconds 안에 누른 것은 넘어가지 않는다 */
  talkThrough(): void {
    for (let i = 0; i < 40; i += 1) {
      this.input.pressed.nextLine = true;
      this.step();
      this.wait(0.1);
      if (i > 0 && !this.sim.dialogue) return;
    }
  }

  /** first를 누르고 after 스텝 뒤에 second를 누른다. after가 0이면 같은 스텝이다. 내려설 때까지 기다린다. */
  press(first: 'dash' | 'jump', second: 'dash' | 'jump', after: number): void {
    this.input.pressed[first] = true;
    if (after === 0) this.input.pressed[second] = true;
    this.step();
    if (after > 0) {
      this.wait((after - 1) * FIXED_DT);
      this.input.pressed[second] = true;
      this.step();
    }
    this.wait(0.1);
    this.until(3, () => this.sim.tori.grounded);
  }

  /** 0.25초마다 꼬리 공격을 누른다 */
  attackFor(seconds: number): void {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
      this.input.pressed.attack = i % 15 === 0;
      this.step();
    }
  }
}

describe('조작을 알려 주는 자리의 데이터', () => {
  it('방 5의 lessons가 가리키는 인물, 나무상자, 덫, 바위가 모두 방에 있다', () => {
    const { attack, dash } = GI_SECTION.lessons!;
    expect(GI_SECTION.talkers.map(({ id }) => id)).toContain(attack!.talker);
    expect(GI_SECTION.crates!.map(({ id }) => id)).toEqual(expect.arrayContaining([...attack!.crates]));
    expect(attack!.crates.length).toBeGreaterThan(0);
    expect(GI_SECTION.traps!.map(({ id }) => id)).toContain(dash!.trap);
    expect(GI_SECTION.boulders!.map(({ id }) => id)).toContain(dash!.boulder);
    expect(dash!.scene).toBe(2);
    // 다 넘은 자리는 덫의 오른쪽이고 #2의 그림 안이다
    expect(dash!.doneX).toBeGreaterThan(TRAP_RIGHT);
  });
});

describe('#1의 꼬리 공격 안내', () => {
  it('친구 인물 앞에 오면 E가 뜨고, 대화하는 동안에는 숨고, 대화를 마치면 그 인물 위에 J가 뜬다', () => {
    const run = new Run();
    run.wait(0.3);
    expect(run.marks).toEqual([]);
    run.input.moveX = 1;
    expect(run.until(10, () => run.sim.nearTalker?.id === FRIEND.id)).toBe(true);
    expect(run.marks).toEqual([talkerMark('interact', FRIEND)]);
    run.input.moveX = 0;
    run.input.pressed.interact = true;
    run.step();
    expect(run.sim.dialogue).not.toBeNull();
    expect(run.marks).toEqual([]);
    run.talkThrough();
    expect(run.sim.dialogue).toBeNull();
    expect(run.marks).toEqual([talkerMark('attack', FRIEND)]);
    // 인물에게서 멀어지면 사라지고, 돌아오면 다시 뜬다
    run.input.moveX = 1;
    expect(run.until(5, () => run.x > FRIEND.x + hint.range + 0.1)).toBe(true);
    expect(run.marks).toEqual([]);
    run.input.moveX = -1;
    expect(run.until(5, () => run.x < FRIEND.x + 1)).toBe(true);
    run.input.moveX = 0;
    expect(run.marks).toEqual([talkerMark('attack', FRIEND)]);
    // 그 앞에서 꼬리 공격을 한 번 눌러 보면 인물 위의 키는 내려가고, 나무상자 위의 키는 남는다
    run.input.pressed.attack = true;
    run.step();
    expect(run.sim.state.memory[TRIED.attack]).toBe(true);
    expect(run.marks).toEqual([]);
    expect(run.sim.state.memory[LEARNED.attack]).toBeUndefined();
    run.input.moveX = 1;
    expect(run.until(10, () => run.marks.length > 0)).toBe(true);
    expect(run.marks).toEqual([aboveMark('attack', CRATE_1.x, CRATE_1.y - CRATE_1.size)]);
  });

  it('나무상자에 가까이 가면 상자 위에 J가 뜨고, 하나를 부수면 배운 것으로 적혀 다른 상자에도 뜨지 않는다', () => {
    const run = Run.on({ x: CRATE_1.x - hint.range - 1, y: CRATE_1.y });
    run.wait(0.3);
    expect(run.marks).toEqual([]);
    run.input.moveX = 1;
    expect(run.until(5, () => run.marks.length > 0)).toBe(true);
    expect(run.marks).toEqual([aboveMark('attack', CRATE_1.x, CRATE_1.y - CRATE_1.size)]);
    expect(CRATE_1.x - run.x).toBeLessThanOrEqual(hint.range);
    expect(run.until(5, () => run.x >= CRATE_1.x - 0.6)).toBe(true);
    run.input.moveX = 0;
    run.attackFor(2);
    expect(run.events).toContain('crate-break');
    expect(run.sim.state.memory[LEARNED.attack]).toBe(true);
    expect(run.marks).toEqual([]);
    run.input.moveX = 1;
    expect(run.until(5, () => run.x >= CRATE_2.x - 1)).toBe(true);
    expect(run.marks).toEqual([]);
  });

  it('배운 것은 회귀해도 남고, 장면을 건너뛰어 와도 앞 장면의 것은 배운 것으로 적힌다', () => {
    const learned = Run.on({ x: CRATE_1.x - 1, y: CRATE_1.y }, { memory: { [LEARNED.attack]: true } });
    learned.wait(0.3);
    expect(learned.marks).toEqual([]);
    expect(arrivalState(GI_SECTION, 1, FULL)?.memory).toEqual({});
    expect(arrivalState(GI_SECTION, 2, FULL)?.memory).toEqual({ [LEARNED.attack]: true });
    expect(arrivalState(GI_SECTION, 3, FULL)?.memory).toEqual({ [LEARNED.attack]: true, [LEARNED.dashJump]: true });
  });
});

describe('#2의 대시 점프 안내', () => {
  it('대시가 잠겨 있으면(dash.unlockRewinds 1, 회귀 0번) 대시 키가 뜨지 않고, 묶일 때까지 멈춰 서지 않는다', () => {
    const config = cloneConfig(DEFAULTS);
    config.dash.unlockRewinds = 1;
    const run = new Run(undefined, {}, config);
    run.sim.skipToScene(2);
    expect(run.walkIntoTrap()).toEqual({ shown: false, halted: false, bound: true });
  });

  it('회귀한 뒤에는 덫 왼쪽 끝의 3.4m 앞에서 토리 위에 Shift와 Space가 뜨고, 2.3m 앞에서 1.2초 멈춰 섰다가 다시 걷는다', () => {
    const run = Run.afterCut();
    run.wait(0.3);
    expect(run.marks).toEqual([]);
    run.input.moveX = 1;
    expect(run.until(10, () => run.showsDash)).toBe(true);
    expect(run.marks).toEqual([DASH_JUMP]);
    expect(run.ahead).toBeLessThanOrEqual(hint.dashShowAhead);
    expect(run.ahead).toBeGreaterThan(hint.dashShowAhead - 0.15);
    expect(run.walkUntilHalted()).toBe(true);
    expect(run.ahead).toBeLessThanOrEqual(hint.dashStopAhead);
    expect(run.ahead).toBeGreaterThan(hint.dashStopAhead - 0.1);
    expect(run.marks).toEqual([DASH_JUMP]);
    const seconds = run.haltedFor();
    expect(seconds).toBeGreaterThan(hint.dashStopSeconds - 0.1);
    expect(seconds).toBeLessThanOrEqual(hint.dashStopSeconds);
    // 누르고 있던 오른쪽 키로 다시 걸어 덫에 걸린다. 한 번 다가오는 동안에는 한 번만 멈춘다
    expect(run.until(3, () => run.sim.hazards.bound)).toBe(true);
    expect(run.showsDash).toBe(false);
  });

  it('멈춰 선 동안 방향 키를 뗐다가 다시 누르면 바로 걷는다', () => {
    const run = Run.afterCut();
    expect(run.walkUntilHalted()).toBe(true);
    run.wait(0.2);
    run.input.moveX = 0;
    run.wait(0.1);
    run.input.moveX = 1;
    run.step();
    expect(run.stoodStill()).toBe(false);
  });

  it('멈춰 선 자리에서 Shift를 누르고 0.18초 안에 Space를 누르면, 방향 키를 누르고 있든 뗐든 덫을 넘는다', () => {
    // 2026-12-14 팀 회의 뒤로 점프 뒤의 대시는 옆으로만 가는 공중 대시라 점프 먼저는 대시 점프가 아니다(dash.jumpFirstSeconds 0)
    const cases = [
      ['dash', 0],
      ['dash', 3],
      ['dash', 6],
      ['dash', 10],
    ] as const;
    for (const hold of [true, false]) {
      for (const [first, after] of cases) {
        for (const delay of [0.1, 0.6, 1.1]) {
          const run = Run.afterCut();
          expect(run.walkUntilHalted()).toBe(true);
          if (!hold) run.input.moveX = 0;
          run.wait(delay);
          run.press(first, first === 'dash' ? 'jump' : 'dash', after);
          const label = `${hold ? '누른 채' : '뗀 채'} ${first} 먼저 ${after}스텝 뒤, 멈춘 뒤 ${delay}초`;
          expect(run.events, label).not.toContain('trap-caught');
          expect(run.x, label).toBeGreaterThan(TRAP_RIGHT);
        }
      }
    }
  });

  it('키 그림의 순서와 박자대로 누르면 멈춘 자리에서 덫을 넘는다(그림보다 0.08초 늦거나 함께 눌러도, 방향 키를 누르고 있든 뗐든). 예전 설정(점프 뒤 대시를 대시 점프로)을 켜면 Space 다음 Shift 그림이다', () => {
    // 2026-12-12까지 그림은 Shift를 누르고 0.33초 뒤에 Space를 누르는 모습이라, 덫 3m 앞에서 오른쪽 키를 누른 채 따라 누르면 덫에 걸렸다(known-issues 108번).
    // 2026-12-15부터는 폭 3.2m의 눕은 덩굴이라, 멈춘 자리에서 Shift와 Space를 함께 누르거나 0.18초 안에 이어 눌러야 넘는다
    const jumpFirst = cloneConfig(DEFAULTS);
    jumpFirst.hint.jumpFirstKeys = true;
    jumpFirst.hint.dashStopAhead = 1.6;
    jumpFirst.dash.jumpFirstSeconds = 0.45;
    jumpFirst.dash.airArc = false;
    const cases = [
      { config: cloneConfig(DEFAULTS), keys: ['dash', 'jump'], early: 0.1, late: 0.08 },
      // 예전 설정은 오른쪽 키를 누른 채일 때만 본다. 방향 키를 떼면 늦게 누른 공중 대시가 3.1m를 못 넘는다
      { config: jumpFirst, keys: ['jump', 'dash'], early: 0.1, late: 0.1 },
    ] as const;
    for (const { config, keys, early, late } of cases) {
      const probe = Run.afterCut({}, config);
      expect(probe.walkUntilHalted()).toBe(true);
      const [mark] = probe.marks;
      expect(mark.keys).toEqual(keys);
      const [first, second] = mark.keys as readonly ('dash' | 'jump')[];
      const gap = mark.gap ?? 0;
      for (const hold of config.hint.jumpFirstKeys ? [true] : [true, false]) {
        for (let seconds = Math.max(0, gap - early); seconds <= gap + late + 1e-9; seconds += 0.05) {
          const run = Run.afterCut({}, config);
          expect(run.walkUntilHalted()).toBe(true);
          if (!hold) run.input.moveX = 0;
          run.wait(0.3);
          run.press(first, second, Math.round(seconds / FIXED_DT));
          const label = `${first} 다음 ${second} ${seconds.toFixed(2)}초, ${hold ? '누른 채' : '뗀 채'}`;
          expect(run.events, label).not.toContain('trap-caught');
          expect(run.x, label).toBeGreaterThan(TRAP_RIGHT);
        }
      }
    }
  });

  it('덫을 넘은 뒤에도 바위를 넘을 때까지 키가 떠 있고, 바위까지 넘으면 배운 것으로 적혀 다시 뜨지 않는다', () => {
    const run = Run.afterCut();
    expect(run.walkUntilHalted()).toBe(true);
    run.press('dash', 'jump', 3);
    expect(run.x).toBeGreaterThan(TRAP_RIGHT);
    const boulder = run.sim.hazards.boulders.find(({ data }) => data.id === 'scene-2-boulder')!;
    // 내려서면 바위가 hazard.boulderWarnSeconds 동안 흔들린 뒤 구른다. 걸음을 멈추고 지켜본다
    run.input.moveX = 0;
    expect(run.until(0.2 + DEFAULTS.hazard.boulderWarnSeconds, () => boulder.phase === 'rolling')).toBe(true);
    expect(run.showsDash).toBe(true);
    expect(run.sim.state.memory[LEARNED.dashJump]).toBeUndefined();
    // 서서 지켜보다가 바위가 3.5m 안에 오면 대시 점프한다(가만히 선 채 2.5m에서 대시하면 낮게 뜬 채 부딪힌다)
    expect(run.until(3, () => boulder.x - run.x <= 3.5)).toBe(true);
    run.input.moveX = 1;
    run.press('dash', 'jump', 1);
    expect(run.events).not.toContain('boulder-hit');
    expect(run.until(1, () => run.sim.state.memory[LEARNED.dashJump] === true)).toBe(true);
    expect(run.marks).toEqual([]);
    // 배운 뒤에는 #2에 다시 와도 뜨지 않고 멈추지 않는다
    const again = Run.afterCut({ memory: { [LEARNED.dashJump]: true } });
    expect(again.walkIntoTrap()).toEqual({ shown: false, halted: false, bound: true });
  });

  it('덫에 걸려 바위에 맞고 덫 앞에 다시 서면, 다시 다가올 때 또 멈춰 선다', () => {
    const run = Run.afterCut();
    expect(run.walkUntilHalted()).toBe(true);
    expect(run.until(10, () => run.events.includes('respawn'))).toBe(true);
    expect(run.sim.state.memory[LEARNED.dashJump]).toBeUndefined();
    run.wait(0.5);
    expect(run.walkUntilHalted()).toBe(true);
    expect(run.ahead).toBeGreaterThan(hint.dashStopAhead - 0.1);
    expect(run.showsDash).toBe(true);
  });

  it('멈춰 서는 시간을 0으로 두면 키만 뜨고 멈추지 않으며, 조작 안내를 끄면 키도 뜨지 않는다', () => {
    const noStop = cloneConfig(DEFAULTS);
    noStop.hint.dashStopSeconds = 0;
    const off = cloneConfig(DEFAULTS);
    off.hint.enabled = false;
    expect(Run.afterCut({}, noStop).walkIntoTrap()).toEqual({ shown: true, halted: false, bound: true });
    expect(Run.afterCut({}, off).walkIntoTrap()).toEqual({ shown: false, halted: false, bound: true });
  });
});

describe('말 걸기와 무기 줍기의 키', () => {
  it('주울 수 있는 무기 위에 E가 뜬다', () => {
    const heavy = GI_SECTION.weapons!.find(({ kind }) => kind === 'heavy')!;
    const run = Run.on({ x: heavy.x - 0.3, y: heavy.y }, { rewinds: 1, lights: FULL - 1, memory: { [LEARNED.attack]: true, [LEARNED.dashJump]: true } });
    run.wait(0.5);
    expect(run.sim.nearWeapon?.kind).toBe('heavy');
    expect(run.marks).toEqual([aboveMark('interact', heavy.x, heavy.y - hint.weaponLift)]);
  });

  it('이미 말을 건 인물 앞에서는 E가 뜨지 않는다', () => {
    const boss = GI_SECTION.talkers.find(({ id }) => id === 'scene-2-boss')!;
    const fresh = Run.on(boss, { memory: { [LEARNED.attack]: true, [LEARNED.dashJump]: true } });
    fresh.wait(0.5);
    expect(fresh.marks).toEqual([talkerMark('interact', boss)]);
    const met = Run.on(boss, { talkedTo: [boss.id], memory: { [LEARNED.attack]: true, [LEARNED.dashJump]: true } });
    met.wait(0.5);
    expect(met.sim.nearTalker?.id).toBe(boss.id);
    expect(met.marks).toEqual([]);
  });
});
