import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import { surfacesAt } from '../src/rooms/mapSheet';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import { groundRumble } from '../src/sim/rumble';
import type { SimEvent } from '../src/sim/simulation';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { wakeTotal } from '../src/state/rewind';

// 길의 위험(PLAN 2.3, 10절 묶음 타): #2의 덩굴 덫과 구르는 바위, 첫 절단, 대시 점프로 넘기.
// 덫은 한 자리에서 위로 말려 자란 식물 한 줄기다(TrapData.height). 줄기에 들어서면 묶이고, 줄기보다 높이 뛰어넘으면 걸리지 않는다.
// 첫 절단은 정리의 #2대로다: 묶이고 바위가 굴러오는 동안 꼬리에 E 연타 표시가 뜨고, 그때 자른다(known-issues 95번).

beforeAll(async () => {
  await initPhysics();
});

const m = (px: number): number => px / 150;
const SCENE_2 = GI_SECTION.scenes!.find(({ number }) => number === 2)!;
const TRAP = GI_SECTION.traps![0];
const TRAP_LEFT = TRAP.x - TRAP.width / 2;
const TRAP_RIGHT = TRAP.x + TRAP.width / 2;
/** 덫 식물을 대시 점프로 넘을 때 대시를 누르는 자리와 점프를 누르는 자리. 줄기에서 3m와 2.4m 앞이다. */
const DASH_AT = TRAP.x - 3;
const JUMP_AT = TRAP.x - 2.4;
/** #2의 끝. 다리 복도로 넘어가는 끊기는 선(-1654) 조금 앞이다. */
const SCENE_2_END = m(-1700);
/** 첫 회귀를 마친 상태. #2의 입구를 지나 저장했고 가시가 둘이다. */
const AFTER_FIRST_CUT: Partial<GameState> = { rewinds: 1, lights: DEFAULTS.tail.sections - 1, checkpoints: [2] };
/** 굴러오는 바위와 이만큼(m, 가운데 사이) 가까워지면 대시 점프한다. 사람이 바위를 보고 뛰는 거리다. */
const BOULDER_JUMP_DISTANCE = 4;
/** 자르고 회귀해 눈을 다 뜰 때까지 */
const REWIND_SECONDS = DEFAULTS.cut.rewindSeconds + wakeTotal(DEFAULTS.cut) + 0.2;
/** 첫 절단에서 게이지가 다 차는 연타 횟수 */
const FIRST_CUT_PRESSES = Math.ceil(1 / DEFAULTS.hazard.firstCutPerInput - 1e-9);

class Run {
  readonly sim: Simulation;
  readonly input = createInputState();
  readonly events: SimEvent[] = [];

  constructor(roomData: RoomData, initial: Partial<GameState> = {}, config = cloneConfig(DEFAULTS)) {
    this.sim = new Simulation(config, roomData, 'B', initial);
  }

  /** 회귀 0번으로 #2의 입구에 선다(디버그의 장면 건너뛰기와 같다) */
  static firstVisit(roomData: RoomData = GI_SECTION, config = cloneConfig(DEFAULTS)): Run {
    const run = new Run(roomData, {}, config);
    run.sim.skipToScene(2);
    return run;
  }

  /** 첫 회귀를 마치고 #2의 입구에 선다 */
  static afterCut(roomData: RoomData = GI_SECTION, config = cloneConfig(DEFAULTS)): Run {
    return new Run({ ...roomData, spawn: { x: SCENE_2.entry.x, y: SCENE_2.entry.y - 0.5 } }, AFTER_FIRST_CUT, config);
  }

  get x(): number {
    return this.sim.tori.position.x;
  }

  /** 한 스텝. 누른 것(pressed)은 이 스텝에만 쓰고 지운다. */
  step(): void {
    this.sim.step(this.input);
    this.input.pressed.jump = false;
    this.input.pressed.dash = false;
    this.input.pressed.attack = false;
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

  /** E를 count번 누른다. 한 번 누르고 every초 뒤에 다시 누른다(기본은 1초에 10번). */
  mash(count: number, every = 0.1): void {
    for (let i = 0; i < count; i += 1) {
      // E를 누른 채로 두고(PLAN 6.4의 꾹 누르기), 누른 순간도 넣는다
      this.input.held.interact = true;
      this.input.pressed.interact = true;
      this.step();
      this.wait(every - FIXED_DT);
    }
  }

  /** 좌우를 번갈아 count번 누른다(왼쪽부터). 한 번에 3스텝 누르고 3스텝 뗀다. duel.struggleOneKey를 끈 때의 버둥거림이다. */
  struggle(count: number): void {
    for (let i = 0; i < count; i += 1) {
      this.input.moveX = i % 2 === 0 ? -1 : 1;
      this.wait(3 * FIXED_DT);
      this.input.moveX = 0;
      this.wait(3 * FIXED_DT);
    }
  }

  /** 오른쪽으로 걸어 #2의 덫에 묶일 때까지 간 뒤 방향 키를 뗀다 */
  walkIntoTrap(): boolean {
    this.input.moveX = 1;
    const bound = this.until(15, () => this.sim.hazards.bound);
    this.input.moveX = 0;
    return bound;
  }

  /**
   * 오른쪽을 누른 채 x가 dashAt을 넘으면 대시하고, jumpAt을 넘으면 점프한다. 내려설 때까지 기다린다.
   * 대시하는 동안 점프하므로 대시 점프다.
   */
  dashJump(dashAt: number, jumpAt: number): boolean {
    this.input.moveX = 1;
    if (!this.until(10, () => this.x >= dashAt)) return false;
    this.input.pressed.dash = true;
    if (!this.until(2, () => this.x >= jumpAt)) return false;
    this.input.pressed.jump = true;
    this.step();
    return this.until(3, () => this.sim.tori.grounded);
  }

  /**
   * 오른쪽을 누른 채 x가 jumpAt을 넘으면 점프하고, after 스텝 뒤에 대시한다. 점프를 먼저 누르는 사람의 순서이고,
   * dash.jumpFirstSeconds 안이면 대시 점프로 바뀐다. 내려설 때까지 기다린다.
   */
  jumpThenDash(jumpAt: number, after: number): boolean {
    this.input.moveX = 1;
    if (!this.until(10, () => this.x >= jumpAt)) return false;
    this.press('jump', 'dash', after);
    return this.until(3, () => this.sim.tori.grounded);
  }

  /** first를 누르고 after 스텝 뒤에 second를 누른다. after가 0이면 같은 스텝이다. */
  press(first: 'dash' | 'jump', second: 'dash' | 'jump', after: number): void {
    this.input.pressed[first] = true;
    if (after === 0) this.input.pressed[second] = true;
    this.step();
    if (after === 0) return;
    this.wait((after - 1) * FIXED_DT);
    this.input.pressed[second] = true;
    this.step();
  }

  /** 오른쪽을 누른 채 굴러오는 바위가 distance(m) 안에 오면 대시 점프한다. 내려설 때까지 기다린다. */
  dashJumpOverBoulder(distance = BOULDER_JUMP_DISTANCE): boolean {
    this.input.moveX = 1;
    const boulder = this.sim.hazards.boulders[0];
    if (!this.until(3, () => boulder.phase === 'rolling' && boulder.x - this.x <= distance)) return false;
    this.input.pressed.dash = true;
    this.step();
    this.input.pressed.jump = true;
    this.step();
    return this.until(3, () => this.sim.tori.grounded);
  }

  near(point: Point, within = 0.5): boolean {
    return Math.abs(this.x - point.x) < within;
  }

  /**
   * 오른쪽으로 걸어 #3의 덩굴 벽에 막힐 때까지 다가가, 열릴 때까지 0.25초마다 꼬리 공격을 누른다(묶음 너). 열었으면 참이다.
   * 벽에 막히면 몸통 중심이 벽면에서 0.71m 앞에 선다.
   */
  openWall(): boolean {
    const wall = this.sim.breakables.walls.find(({ data }) => data.id === 'scene-3-wall');
    if (!wall) return false;
    this.input.moveX = 1;
    if (!this.until(30, () => this.x >= wall.data.x - wall.data.width / 2 - 0.8)) return false;
    this.input.moveX = 0;
    for (let i = 0; i < Math.round(10 / FIXED_DT); i += 1) {
      this.input.pressed.attack = i % 15 === 0;
      this.step();
      if (!wall.closed) return true;
    }
    return false;
  }
}

/**
 * 옛 첫 절단. 2026-12-14에 개발 담당이 없앴고(PLAN 3.5, 8.2) 설정(hazard.firstCutForced)으로만 남는다. 그때의 대시 잠금(회귀 1번),
 * E 연타(duel.struggleMash), 처음 쓰러져도 탈락하는 규칙(cut.spareFirstDown 끔)을 함께 켜서 잰다.
 */
/**
 * 옛 첫 절단은 덫 줄기가 0.9m여서 대시 없이는 넘지 못할 때의 규칙이다. 2026-12-15에 대시 점프를 낮추며 줄기를 0.3m로 낮춰(10절 8단계)
 * 지금 줄기는 보통 점프로도 넘으므로, 옛 첫 절단은 그때의 줄기(0.9m)를 세운 방으로 잰다.
 */
const OLD_TRAP_ROOM: RoomData = { ...GI_SECTION, traps: [{ ...TRAP, height: 0.9 }, ...GI_SECTION.traps!.slice(1)] };

function oldFirstCut(): GameConfig {
  const config = cloneConfig(DEFAULTS);
  config.hazard.firstCutForced = true;
  config.dash.unlockRewinds = 1;
  config.duel.struggleMash = true;
  config.duel.struggleHoldSeconds = 0;
  config.cut.spareFirstDown = false;
  return config;
}

describe('#2의 첫 절단을 다시 켰을 때(hazard.firstCutForced, 회귀 0번)', () => {
  it('덫은 폭 0.4m, 키 0.3m의 식물 한 줄기이고, 기획 담당이 짚은 오르막 가운데에 서 있다', () => {
    expect(TRAP).toMatchObject({ width: 0.4, height: 0.3 });
    expect(TRAP.x).toBeCloseTo(m(-3120), 6);
    const trap = Run.firstVisit(OLD_TRAP_ROOM, oldFirstCut()).sim.hazards.traps[0];
    expect(trap.standing).toBe(true);
    // 뿌리는 그 자리의 땅 윗면이다
    expect(surfacesAt(GI_SECTION.terrain, TRAP.x).some((top) => Math.abs(top - trap.root.y) < 1e-6)).toBe(true);
  });

  it('덫은 처음부터 보이고, 오르막을 걸어 오르면 묶이며, 연타하지 않으면 바위가 굴러와 깔린다', () => {
    const run = Run.firstVisit(OLD_TRAP_ROOM, oldFirstCut());
    const { hazards } = run.sim;
    expect(hazards.traps[0].revealed).toBe(true);
    expect(hazards.mashing).toBe(false);
    run.input.moveX = 1;
    expect(run.until(15, () => hazards.bound)).toBe(true);
    // 묶인 순간부터 꼬리 위에 연타 표시가 뜬다(정리의 #2)
    expect(hazards.mashing).toBe(true);
    expect(hazards.gauge.value).toBe(0);
    expect(run.x).toBeGreaterThanOrEqual(TRAP_LEFT - 0.05);
    expect(run.x).toBeLessThanOrEqual(TRAP_RIGHT);
    // 묶인 동안 방향 키를 눌러도 움직이지 않는다
    const caughtAt = run.x;
    run.wait(0.5);
    expect(Math.abs(run.x - caughtAt)).toBeLessThan(0.05);
    expect(run.until(5, () => hazards.pinnedBy !== null)).toBe(true);
    expect(run.events).toEqual(expect.arrayContaining(['trap-caught', 'boulder-roll', 'pinned']));
    expect(run.events).not.toContain('boulder-hit');
  });

  it('덫이 보여도 첫 방문에는 대시가 없어, 오르막의 어느 자리에서 점프를 끝까지 눌러 뛰어도 넘지 못하고 묶인다', () => {
    const cleared: number[] = [];
    for (let before = 3; before >= 0.3 - 1e-9; before -= 0.1) {
      const run = Run.firstVisit(OLD_TRAP_ROOM, oldFirstCut());
      run.input.moveX = 1;
      if (!run.until(15, () => run.x >= TRAP.x - before || run.sim.hazards.bound)) continue;
      run.input.pressed.jump = true;
      run.input.held.jump = true;
      const caught = run.until(3, () => run.sim.hazards.bound || run.x > TRAP_RIGHT + 0.5);
      if (!caught || !run.sim.hazards.bound) cleared.push(Number(before.toFixed(1)));
    }
    expect(cleared).toEqual([]);
  });

  it('묶인 동안 E를 연타해 게이지를 채우면 바위가 닿기 전에 꼬리가 끊기고, #2의 입구로 회귀하며 가시가 둘 남는다', () => {
    const run = Run.firstVisit(OLD_TRAP_ROOM, oldFirstCut());
    expect(run.walkIntoTrap()).toBe(true);
    run.mash(FIRST_CUT_PRESSES - 1);
    expect(run.events).not.toContain('cut');
    expect(run.sim.hazards.gauge.value).toBeGreaterThan(0.8);
    run.mash(1);
    expect(run.events).toContain('cut');
    // 깔리기 전에 잘랐다. 1초에 10번 누르면 바위가 구르기 전에 흔들리는 동안(hazard.boulderWarnSeconds) 잘려서,
    // 바위는 구르지 않고 처음 자리에서 기다린다. 땅 울림도 그친다
    const boulder = run.sim.hazards.boulders[0];
    expect(run.sim.hazards.pinnedBy).toBeNull();
    expect(run.sim.hazards.cut).toBe(true);
    expect(run.events).toContain('boulder-warn');
    expect(run.events).not.toContain('boulder-roll');
    const start = boulder.x;
    run.wait(1);
    expect(boulder.phase).toBe('waiting');
    expect(boulder.x).toBe(start);
    run.wait(REWIND_SECONDS);
    expect(run.events).toContain('rewind');
    expect(run.events).not.toContain('pinned');
    expect(run.events).not.toContain('boulder-hit');
    expect(run.sim.state).toMatchObject({ rewinds: 1, lights: DEFAULTS.tail.sections - 1, checkpoints: [2] });
    expect(run.near(SCENE_2.entry)).toBe(true);
    // 돌아온 #2에서는 덫이 처음부터 보이고, 바위는 처음 자리에서 기다린다. 대시가 열렸다.
    expect(run.sim.hazards.traps[0]).toMatchObject({ revealed: true, phase: 'armed' });
    expect(run.sim.hazards.boulders[0].phase).toBe('waiting');
    expect(run.sim.hazards.mashing).toBe(false);
    expect(run.sim.dashUnlocked).toBe(true);
  });

  it('바위가 구르기 시작한 뒤에 다 채우면, 굴러오던 바위는 느려지다 멈추고 토리에 닿지 않는다', () => {
    const run = Run.firstVisit(OLD_TRAP_ROOM, oldFirstCut());
    expect(run.walkIntoTrap()).toBe(true);
    const boulder = run.sim.hazards.boulders[0];
    expect(run.until(DEFAULTS.hazard.boulderWarnSeconds + 0.1, () => boulder.phase === 'rolling')).toBe(true);
    run.mash(FIRST_CUT_PRESSES);
    expect(run.events).toContain('cut');
    expect(run.sim.hazards.pinnedBy).toBeNull();
    const atCut = boulder.x;
    run.wait(DEFAULTS.hazard.cutStopSeconds + 0.1);
    const stopped = boulder.x;
    expect(atCut - stopped).toBeGreaterThan(0);
    expect(atCut - stopped).toBeLessThan(boulder.data.speed * DEFAULTS.hazard.cutStopSeconds);
    run.wait(0.5);
    expect(boulder.x).toBe(stopped);
    expect(boulder.x - boulder.radius).toBeGreaterThan(run.x);
  });

  it('1초 늦게 알아채고 1초에 4번을 눌러도 바위가 닿기 전에 끊긴다', () => {
    // 테스트가 사람보다 빨리 누르면 사람은 못 하는 것을 통과시킨다(known-issues 50, 75번). 느린 사람의 빠르기로 잰다.
    const run = Run.firstVisit(OLD_TRAP_ROOM, oldFirstCut());
    expect(run.walkIntoTrap()).toBe(true);
    run.wait(1);
    run.mash(FIRST_CUT_PRESSES, 0.25);
    expect(run.events).toContain('cut');
    expect(run.events).not.toContain('pinned');
  });

  it('언제 누르기 시작해도 끊기고 회귀한다. 늦으면 깔린 채로 이어서 채우고, 바위는 한 번도 토리를 지나치지 않는다', () => {
    for (let delay = 0; delay <= 4; delay += 0.2) {
      const run = Run.firstVisit(OLD_TRAP_ROOM, oldFirstCut());
      expect(run.walkIntoTrap()).toBe(true);
      const boulder = run.sim.hazards.boulders[0];
      run.wait(delay);
      for (let i = 0; i < FIRST_CUT_PRESSES && !run.events.includes('cut'); i += 1) run.mash(1, 0.15);
      expect(run.events, `${delay.toFixed(1)}초 뒤부터`).toContain('cut');
      let passed = false;
      run.until(REWIND_SECONDS, () => {
        passed ||= !run.sim.rewinding ? false : boulder.x + boulder.radius < run.x;
        return false;
      });
      expect(passed, `${delay.toFixed(1)}초 뒤부터`).toBe(false);
      expect(run.sim.state, `${delay.toFixed(1)}초 뒤부터`).toMatchObject({ rewinds: 1, lights: DEFAULTS.tail.sections - 1 });
      expect(run.near(SCENE_2.entry)).toBe(true);
    }
  });

  it('다 채우지 못하고 깔리면 채운 만큼은 남고, 깔린 채 이어서 눌러 끊는다', () => {
    const run = Run.firstVisit(OLD_TRAP_ROOM, oldFirstCut());
    expect(run.walkIntoTrap()).toBe(true);
    // 바위가 흔들리는 동안 누르고 손을 떼면 깔리기까지 게이지가 다 줄어, 구르기 시작한 뒤에 누른다
    expect(run.until(DEFAULTS.hazard.boulderWarnSeconds + 0.1, () => run.sim.hazards.boulders[0].phase === 'rolling')).toBe(true);
    run.mash(FIRST_CUT_PRESSES - 3);
    const filled = run.sim.hazards.gauge.value;
    expect(filled).toBeGreaterThan(0);
    expect(run.until(5, () => run.sim.hazards.pinnedBy !== null)).toBe(true);
    // 깔리기까지 손을 떼고 기다리는 동안 1초에 0.2씩 줄지만(duel.struggleDecay), 깔렸다고 비우지는 않는다
    expect(run.sim.hazards.gauge.value).toBeGreaterThan(0);
    expect(run.sim.hazards.gauge.value).toBeLessThan(filled);
    expect(run.sim.hazards.mashing).toBe(true);
    run.mash(FIRST_CUT_PRESSES);
    expect(run.events).toContain('cut');
    run.wait(REWIND_SECONDS);
    expect(run.sim.state).toMatchObject({ rewinds: 1, lights: DEFAULTS.tail.sections - 1, checkpoints: [2] });
    expect(run.near(SCENE_2.entry)).toBe(true);
  });

  it('묶인 채 E를 연타해도 #2 입구의 인물에게 말을 걸지 않고, 좌우 키와 꼬리 공격으로는 게이지가 차지 않는다', () => {
    const run = Run.firstVisit(OLD_TRAP_ROOM, oldFirstCut());
    expect(run.walkIntoTrap()).toBe(true);
    run.struggle(6);
    run.input.pressed.attack = true;
    run.step();
    expect(run.sim.hazards.gauge.value).toBe(0);
    run.mash(2);
    expect(run.sim.hazards.gauge.value).toBeGreaterThan(0);
    expect(run.sim.dialogue).toBeNull();
  });

  it('묶인 동안 자르기를 끄면(hazard.firstCutWhileBound) 묶인 동안에는 차지 않고, 깔린 뒤에만 찬다', () => {
    const config = oldFirstCut();
    config.hazard.firstCutWhileBound = false;
    const run = Run.firstVisit(OLD_TRAP_ROOM, config);
    expect(run.walkIntoTrap()).toBe(true);
    expect(run.sim.hazards.mashing).toBe(false);
    run.mash(FIRST_CUT_PRESSES);
    expect(run.sim.hazards.gauge.value).toBe(0);
    expect(run.events).not.toContain('cut');
    expect(run.until(5, () => run.sim.hazards.pinnedBy !== null)).toBe(true);
    run.mash(FIRST_CUT_PRESSES);
    expect(run.events).toContain('cut');
  });

  it('E 연타를 끄면(duel.struggleOneKey) 좌우 이동 키를 번갈아 눌러 채운다', () => {
    const config = oldFirstCut();
    config.duel.struggleOneKey = false;
    const run = Run.firstVisit(OLD_TRAP_ROOM, config);
    expect(run.walkIntoTrap()).toBe(true);
    run.mash(FIRST_CUT_PRESSES);
    expect(run.sim.hazards.gauge.value).toBe(0);
    run.struggle(FIRST_CUT_PRESSES);
    expect(run.events).toContain('cut');
  });

  it('누르지 않으면 60초 뒤에도 깔린 채이고 탈락하지 않는다', () => {
    const run = Run.firstVisit(OLD_TRAP_ROOM, oldFirstCut());
    run.input.moveX = 1;
    expect(run.until(15, () => run.sim.hazards.bound)).toBe(true);
    run.input.moveX = 0;
    expect(run.until(5, () => run.sim.hazards.pinnedBy !== null)).toBe(true);
    run.wait(60);
    expect(run.sim.hazards.pinnedBy).not.toBeNull();
    expect(run.sim.state.lights).toBe(DEFAULTS.tail.sections);
    expect(run.sim.eliminated).toBe(false);
    expect(run.events).not.toContain('cut');
    expect(run.events).not.toContain('rewind');
  });

  it('심판이 세게 바꾸면(hazard.firstCutCounted) 깔린 뒤 다 세도록 자르지 않을 때 탈락한다', () => {
    const config = oldFirstCut();
    config.hazard.firstCutCounted = true;
    const run = Run.firstVisit(OLD_TRAP_ROOM, config);
    run.input.moveX = 1;
    expect(run.until(15, () => run.sim.hazards.bound)).toBe(true);
    run.input.moveX = 0;
    expect(run.until(5, () => run.sim.hazards.pinnedBy !== null)).toBe(true);
    expect(run.sim.hazards.count).toBe(1);
    const { countTo, countSeconds } = DEFAULTS.duel;
    run.wait(countTo * countSeconds - 0.1);
    expect(run.sim.hazards.count).toBe(countTo);
    expect(run.sim.eliminated).toBe(false);
    run.wait(0.2);
    expect(run.sim.eliminated).toBe(true);
    expect(run.sim.hazards.count).toBeNull();
  });
});

describe('덫과 바위의 조짐(2026-12-14 팀 회의)', () => {
  // 길의 덫은 모두 처음부터 보이게 바꿔(2026-12-14 사용자 지시) 숨은 덫이 없다. 들썩임은 데이터의 visibleFrom으로 다시 숨기면 쓰이므로,
  // #2의 덫을 숨긴 방으로 잰다
  const HIDDEN: RoomData = { ...GI_SECTION, traps: GI_SECTION.traps!.map((trap, i) => (i === 0 ? { ...trap, visibleFrom: 1 } : trap)) };

  it('숨은 덫은 묶기 전에 걸어서 0.5초 넘게 들썩이고, 들썩이기 시작할 때 한 번 소리를 낸다', () => {
    const run = Run.firstVisit(HIDDEN);
    const trap = run.sim.hazards.traps[0];
    run.input.moveX = 1;
    let stirred = 0;
    const bound = run.until(15, () => {
      if (trap.stirring) stirred += FIXED_DT;
      return run.sim.hazards.bound;
    });
    expect(bound).toBe(true);
    expect(stirred).toBeGreaterThanOrEqual(0.5);
    expect(trap.stirring).toBe(false);
    expect(run.events.filter((event) => event === 'trap-stir')).toHaveLength(1);
    expect(run.events.indexOf('trap-stir')).toBeLessThan(run.events.indexOf('trap-caught'));
  });

  it('들썩이는 거리를 0으로 하면(hazard.trapStirAhead) 들썩이지 않고 묶는다', () => {
    const config = cloneConfig(DEFAULTS);
    config.hazard.trapStirAhead = 0;
    const run = Run.firstVisit(HIDDEN, config);
    run.input.moveX = 1;
    expect(run.until(15, () => run.sim.hazards.traps[0].stirring || run.sim.hazards.bound)).toBe(true);
    expect(run.sim.hazards.bound).toBe(true);
    expect(run.events).not.toContain('trap-stir');
  });

  it('회귀한 뒤의 #2에서 바위는 덫 너머에 내려서면 제자리에서 hazard.boulderWarnSeconds 동안 흔들린 뒤 구른다', () => {
    const run = Run.afterCut();
    expect(run.dashJump(DASH_AT, JUMP_AT)).toBe(true);
    const boulder = run.sim.hazards.boulders[0];
    expect(run.until(0.1, () => boulder.phase === 'warning')).toBe(true);
    const start = boulder.x;
    run.input.moveX = 0;
    let steps = 1;
    let moved = 0;
    const rolled = run.until(2, () => {
      if (boulder.phase === 'warning') {
        steps += 1;
        moved = Math.max(moved, Math.abs(boulder.x - start));
      }
      return boulder.phase === 'rolling';
    });
    expect(rolled).toBe(true);
    expect(steps * FIXED_DT).toBeCloseTo(DEFAULTS.hazard.boulderWarnSeconds, 1);
    expect(moved).toBe(0);
    expect(run.events.indexOf('boulder-warn')).toBeGreaterThanOrEqual(0);
    expect(run.events.indexOf('boulder-warn')).toBeLessThan(run.events.indexOf('boulder-roll'));
  });

  it('흔들리는 시간을 0으로 하면 예전처럼 내려서자마자 구른다', () => {
    const config = cloneConfig(DEFAULTS);
    config.hazard.boulderWarnSeconds = 0;
    const run = Run.afterCut(GI_SECTION, config);
    expect(run.dashJump(DASH_AT, JUMP_AT)).toBe(true);
    expect(run.until(0.1, () => run.sim.hazards.boulders[0].phase === 'rolling')).toBe(true);
  });
});

describe('땅 울림과 화면 흔들림(sim/rumble.ts)', () => {
  it('토리가 있는 장면의 위험만 세고, 다음 맵으로 넘어가면 바로 멈춘다(2026-12-15, known-issues 129번)', () => {
    const run = Run.firstVisit();
    const [trap] = run.sim.hazards.traps;
    trap.stirring = true;
    const at = (x: number) => groundRumble(GI_SECTION, run.sim.hazards, { x, y: trap.root.y - 0.5 }, DEFAULTS);
    expect(at(trap.root.x)).toEqual({ rumble: 0.35, shake: DEFAULTS.hazard.trapStirShake });
    // 다리 복도(#3)는 #2 다음 맵이다
    expect(at(SCENE_2_END + 1)).toEqual({ rumble: 0, shake: 0 });
  });
});

describe('회귀한 뒤의 #2(회귀 1번)', () => {
  it('대시 점프 두 번으로 덫과 바위를 넘어 #2의 끝에 닿는다', () => {
    const run = Run.afterCut();
    expect(run.dashJump(DASH_AT, JUMP_AT)).toBe(true);
    // 덫을 넘어 내려서면 바위가 굴러온다. 가까워지면 대시 점프로 넘는다.
    expect(run.x).toBeGreaterThan(TRAP_RIGHT);
    expect(run.until(0.1, () => run.sim.hazards.boulders[0].phase === 'warning')).toBe(true);
    expect(run.until(DEFAULTS.hazard.boulderWarnSeconds + 0.1, () => run.sim.hazards.boulders[0].phase === 'rolling')).toBe(true);
    expect(run.dashJumpOverBoulder()).toBe(true);
    expect(run.until(10, () => run.x >= SCENE_2_END)).toBe(true);
    expect(run.events).toContain('boulder-roll');
    expect(run.events).not.toContain('trap-caught');
    expect(run.events).not.toContain('boulder-hit');
    expect(run.sim.state.lights).toBe(DEFAULTS.tail.sections - 1);
  });

  it('덫을 넘는 동안에는 바위가 기다리고, 덫 너머에 내려서면 굴러온다', () => {
    const run = Run.afterCut();
    run.input.moveX = 1;
    run.until(10, () => run.x >= JUMP_AT);
    run.press('dash', 'jump', 2);
    expect(run.until(2, () => run.x > TRAP_RIGHT && !run.sim.tori.grounded)).toBe(true);
    expect(run.sim.hazards.boulders[0].phase).toBe('waiting');
    expect(run.until(2, () => run.sim.tori.grounded)).toBe(true);
    // 내려서면 곧바로 흔들리기 시작하고, hazard.boulderWarnSeconds 뒤에 구른다
    expect(run.until(0.1, () => run.sim.hazards.boulders[0].phase === 'warning')).toBe(true);
    expect(run.until(DEFAULTS.hazard.boulderWarnSeconds + 0.1, () => run.sim.hazards.boulders[0].phase === 'rolling')).toBe(true);
  });

  it('덫 너머에 내려선 뒤 바위를 넘을 여유가 넉넉하다(대시 먼저, 오른쪽을 누른 채 0.5초, 멈춰 서서 0.9초 넘게)', () => {
    // 내려선 뒤 wait초에 first를 누르고 after 스텝 뒤에 다른 키를 누른다. 사람의 두 키 사이는 대시 먼저 50ms, 점프 먼저 100ms로 잡는다.
    // 2026-12-06에 지름 1.2m 바위는 대시 먼저 50ms로 누르면 넘는 때가 0.1초 안팎이라, 키를 알고도 넘지 못했다(known-issues 75번).
    const overBoulder = (hold: boolean, wait: number, first: 'dash' | 'jump', after: number): boolean => {
      const run = Run.afterCut();
      if (!run.dashJump(DASH_AT, JUMP_AT)) return false;
      const boulder = run.sim.hazards.boulders[0];
      run.input.moveX = hold ? 1 : 0;
      run.wait(wait);
      run.press(first, first === 'dash' ? 'jump' : 'dash', after);
      run.until(3, () => run.sim.tori.grounded && boulder.x < run.x - boulder.radius);
      return !run.events.includes('boulder-hit') && boulder.x < run.x;
    };
    // 2026-12-15에 바위를 2.75m/s로 늦춰(10절 8단계) 멈춰 서서 넘는 때가 내려선 뒤 1.8~2.6초로 늦어졌다. 3.5초까지 잰다
    const waits = Array.from({ length: 36 }, (_, i) => i * 0.1);
    const window = (hold: boolean, first: 'dash' | 'jump', after: number): number =>
      waits.filter((wait) => overBoulder(hold, wait, first, after)).length * 0.1;
    // 2026-12-14 팀 회의 뒤로 점프 뒤의 대시는 대시 점프가 아니라서(dash.jumpFirstSeconds 0) 대시 먼저만 잰다
    expect(window(true, 'dash', 3)).toBeGreaterThanOrEqual(0.5);
    expect(window(false, 'dash', 3)).toBeGreaterThanOrEqual(0.9);
  });

  it('덫에 걸리면 꼬리 구간은 그대로이고, 굴러온 바위에 맞으면 길의 체력 한 칸을 잃고 화면을 어둡게 하지 않은 채 덫 앞에 하얗게 번쩍이며 선다', () => {
    const run = Run.afterCut();
    const health = run.sim.roadHealth;
    const safe = GI_SECTION.boulders!.find(({ id }) => id === 'scene-2-boulder')!.safe!;
    expect(safe.x).toBeLessThan(TRAP.x - DEFAULTS.hint.dashStopAhead);
    expect(safe.x).toBeGreaterThan(SCENE_2.entry.x);
    run.input.moveX = 1;
    expect(run.until(15, () => run.sim.hazards.bound)).toBe(true);
    expect(run.until(5, () => run.events.includes('boulder-hit'))).toBe(true);
    expect(run.sim.roadHealth).toBe(health - DEFAULTS.road.boulderDamage);
    // 새 계획 6.1: 맞은 뒤 다시 설 때까지 화면은 한 번도 어두워지지 않는다
    let darkest = 0;
    expect(
      run.until(DEFAULTS.hazard.returnSeconds + 0.1, () => {
        darkest = Math.max(darkest, run.sim.blackout.darkness);
        return run.events.includes('respawn');
      }),
    ).toBe(true);
    expect(darkest).toBe(0);
    expect(run.events).not.toContain('back-to-entry');
    expect(run.near(safe)).toBe(true);
    expect(run.sim.tori.facing).toBe(1);
    expect(run.sim.respawnFlash).not.toBeNull();
    run.wait(DEFAULTS.hazard.flashSeconds + 0.1);
    expect(run.sim.respawnFlash).toBeNull();
    expect(run.sim.blackout.darkness).toBe(0);
    expect(run.sim.roadHealth).toBe(health - DEFAULTS.road.boulderDamage);
    expect(run.sim.state).toMatchObject({ rewinds: 1, lights: DEFAULTS.tail.sections - 1 });
    expect(run.events).not.toContain('cut');
    expect(run.events).not.toContain('pinned');
    // 덫과 바위는 처음 자리로 돌아와 다시 넘을 수 있다
    expect(run.sim.hazards.traps[0].phase).toBe('armed');
    expect(run.sim.hazards.boulders[0].phase).toBe('waiting');
    expect(run.dashJump(DASH_AT, JUMP_AT)).toBe(true);
    expect(run.dashJumpOverBoulder()).toBe(true);
    expect(run.until(10, () => run.x >= SCENE_2_END)).toBe(true);
  });

  it('묶인 동안 꼬리 공격을 누를 때마다 남은 시간이 줄어 일찍 풀린다', () => {
    const run = Run.afterCut({ ...GI_SECTION, boulders: [] });
    run.input.moveX = 1;
    expect(run.until(15, () => run.sim.hazards.bound)).toBe(true);
    let held = 0;
    while (run.sim.hazards.bound && held < 10) {
      if (Math.round(held / FIXED_DT) % 10 === 0) run.input.pressed.attack = true;
      run.step();
      held += FIXED_DT;
    }
    expect(run.events).toContain('trap-free');
    // 0.4초씩 줄어 2.5초보다 훨씬 일찍 풀린다
    expect(held).toBeLessThan(DEFAULTS.hazard.trapSeconds * 0.6);
  });

  it('그 오르막에서 대시 점프로 넘는 자리가 2m 넘게 넓고, 보통 점프로도 넘는다', () => {
    const noBoulder = { ...GI_SECTION, boulders: [] };
    /** 오른쪽을 누른 채 줄기에서 before(m) 앞에 오면 뛴다. 걸리지 않고 줄기 너머에 섰으면 넘은 것이다. */
    const clears = (before: number, how: 'jump' | 'dash'): boolean => {
      const run = Run.afterCut(noBoulder);
      run.input.moveX = 1;
      run.until(10, () => run.x >= TRAP.x - before);
      if (how === 'jump') {
        run.input.pressed.jump = true;
        run.step();
      } else run.press('dash', 'jump', 3);
      run.until(3, () => run.sim.tori.grounded || run.sim.hazards.bound);
      run.wait(0.3);
      return !run.events.includes('trap-caught') && run.x > TRAP_RIGHT;
    };
    // 줄기에서 0.25~4.75m 앞
    const befores = Array.from({ length: 46 }, (_, i) => 0.25 + i * 0.1);
    // 대시를 누르고 0.05초 뒤에 점프하면 줄기 1.65~4.35m 앞에서 넘는다(2026-12-15 측정). 2m 넘게 넓다
    const dashFirst = befores.filter((before) => clears(before, 'dash'));
    expect(dashFirst.length).toBeGreaterThan(20);
    expect(Math.min(...dashFirst)).toBeLessThan(1.9);
    // 2026-12-14까지는 줄기가 0.9m라 보통 점프로는 넘지 못했다. 대시 점프를 보통 점프 가까이 낮춘 뒤로는 오르막에서 대시 점프가
    // 보통 점프보다 높이 뜨지 못해, 줄기를 낮추면서 보통 점프로도 0.55~2.25m 앞에서 넘게 되었다(10절 8단계)
    expect(befores.filter((before) => clears(before, 'jump')).length).toBeGreaterThan(0);
  });

  it('땅에서 대시로 지나가도 걸리고, 뛰어서 줄기 위에 내려앉아도 걸린다', () => {
    const noBoulder = { ...GI_SECTION, boulders: [] };
    const dash = Run.afterCut(noBoulder);
    dash.input.moveX = 1;
    dash.until(10, () => dash.x >= TRAP.x - 1);
    dash.input.pressed.dash = true;
    dash.wait(0.5);
    expect(dash.events).toContain('trap-caught');
    expect(Math.abs(dash.x - TRAP.x)).toBeLessThan(TRAP.width / 2 + 0.35);

    // 보통 점프로 줄기 2.7m 앞에서 뛰면 내려오다 줄기에 걸리고, 그 자리에 내려앉아 묶인다
    const jump = Run.afterCut(noBoulder);
    jump.input.moveX = 1;
    jump.until(10, () => jump.x >= TRAP.x - 2.7);
    jump.input.pressed.jump = true;
    jump.step();
    expect(jump.until(2, () => jump.sim.hazards.bound)).toBe(true);
    expect(jump.sim.tori.grounded).toBe(false);
    const caughtAt = jump.x;
    expect(jump.until(2, () => jump.sim.tori.grounded)).toBe(true);
    expect(Math.abs(jump.x - caughtAt)).toBeLessThan(0.1);
    expect(jump.sim.hazards.bound).toBe(true);
  });

  it('풀린 줄기는 토리가 줄기에서 벗어나야 다시 걸린다', () => {
    const run = Run.afterCut({ ...GI_SECTION, boulders: [] });
    run.input.moveX = 1;
    expect(run.until(15, () => run.sim.hazards.bound)).toBe(true);
    expect(run.until(DEFAULTS.hazard.trapSeconds + 0.2, () => !run.sim.hazards.bound)).toBe(true);
    const trap = run.sim.hazards.traps[0];
    expect(trap.phase).toBe('spent');
    // 그대로 걸어 줄기를 지나가는 동안에는 다시 묶이지 않고, 벗어나면 다시 걸리기를 기다린다
    expect(run.until(3, () => trap.phase === 'armed')).toBe(true);
    expect(run.sim.hazards.bound).toBe(false);
    expect(run.x).toBeGreaterThan(TRAP_RIGHT + 0.2);
    expect(run.events.filter((event) => event === 'trap-caught')).toHaveLength(1);
  });
});

describe('대시 점프로 넘지 말아야 할 것', () => {
  it('#4와 #10의 문은 대시 점프로도 넘지 못한다', () => {
    const doors = GI_SECTION.talkers.filter(({ door }) => door).map(({ id, door }) => ({ id, door: door! }));
    expect(doors.map(({ id }) => id)).toEqual(['scene-4-boss', 'scene-10-host']);
    for (const { id, door } of doors) {
      // 둘 다 문 앞의 바닥에서 뛴다. #4의 문 위를 건너는 고리의 칸은 가시덤불을 불로 태워야 오르고, 불 무기는 문 너머(#5)에 있다(묶음 레-3)
      const height = 0.5;
      for (const lead of [0.6, 1.2, 1.8, 2.4]) {
        const run = new Run({ ...GI_SECTION, spawn: { x: door.x - 3, y: door.y - height } }, { rewinds: 1, lights: 2 });
        run.wait(0.3);
        run.dashJump(door.x - lead - 0.9, door.x - lead);
        run.input.pressed.jump = true;
        run.until(3, () => false);
        expect({ id, lead, past: run.x > door.x }).toEqual({ id, lead, past: false });
        // 점프를 먼저 누르고 꼭대기 바로 앞(0.43초)에서 대시하면 가장 멀리 간다. 꼭대기 높이는 같다.
        const late = new Run({ ...GI_SECTION, spawn: { x: door.x - 3, y: door.y - height } }, { rewinds: 1, lights: 2 });
        late.wait(0.3);
        late.jumpThenDash(door.x - lead - 1.5, 26);
        late.until(3, () => false);
        expect({ id, lead, jumpFirst: late.x > door.x }).toEqual({ id, lead, jumpFirst: false });
      }
    }
  });

  it('방의 왼쪽과 오른쪽 끝의 벽은 대시 점프로 닿는 높이보다 높다', () => {
    const { bounds } = GI_SECTION;
    for (const [x, dir] of [
      [bounds.left + 2.5, -1],
      [bounds.right - 2.5, 1],
    ] as const) {
      const floor = surfacesAt(GI_SECTION.terrain, x).sort((a, b) => b - a)[0];
      const run = new Run({ ...GI_SECTION, spawn: { x, y: floor - 0.5 } }, { rewinds: 1, lights: 2 });
      run.wait(0.3);
      run.input.moveX = dir;
      run.input.pressed.dash = true;
      run.step();
      run.input.pressed.jump = true;
      run.wait(2.5);
      expect(run.x).toBeGreaterThan(bounds.left);
      expect(run.x).toBeLessThan(bounds.right);
      const late = new Run({ ...GI_SECTION, spawn: { x, y: floor - 0.5 } }, { rewinds: 1, lights: 2 });
      late.wait(0.3);
      late.input.moveX = dir;
      late.press('jump', 'dash', 26);
      late.wait(2.5);
      expect(late.x).toBeGreaterThan(bounds.left);
      expect(late.x).toBeLessThan(bounds.right);
    }
  });

  it('땅 어디에서 양쪽으로 대시 점프해도 방 밖으로 나가지 않고 땅에 내려선다', () => {
    // 4m마다 땅의 윗면에 세우고 좌우로 대시 점프한다. 끊기는 선을 넘는 것은 장면 전환이라 괜찮다.
    // 맵 그림 안(옆으로 3.5m까지, 그림 사이 빈자리의 이음 바닥을 넣으려고)에 선 자리만 본다. 그림 밖의 땅 윗면은
    // 폐품 방 지붕(그림의 위 끝)처럼 오를 수 없는 자리라 넣지 않는다.
    const { bounds } = GI_SECTION;
    const inPicture = (x: number, y: number): boolean =>
      (GI_SECTION.backdrops ?? []).some((b) => x > b.x - 3.5 && x < b.x + b.width + 3.5 && y > b.y && y < b.y + b.height);
    const stuck: string[] = [];
    let tried = 0;
    for (let x = bounds.left + 1; x < bounds.right - 1; x += 4) {
      for (const top of surfacesAt(GI_SECTION.terrain, x).filter((y) => inPicture(x, y - 0.6))) {
        // 대시를 먼저 누른 대시 점프와, 점프를 먼저 누르고 꼭대기 바로 앞(0.43초)에서 대시한 대시 점프(가장 멀리 간다)
        for (const [dir, first] of [
          [-1, 'dash'],
          [1, 'dash'],
          [-1, 'jump'],
          [1, 'jump'],
        ] as const) {
          const run = new Run({ ...PATH_ONLY, spawn: { x, y: top - 0.5 } }, { rewinds: 1, lights: 2 });
          run.wait(0.2);
          if (!run.sim.tori.grounded) continue;
          tried += 1;
          run.input.moveX = dir;
          if (first === 'dash') run.press('dash', 'jump', 1);
          else run.press('jump', 'dash', 26);
          const landed = run.until(4, () => run.sim.tori.grounded);
          const { x: tx, y: ty } = run.sim.tori.position;
          const inside = tx > bounds.left && tx < bounds.right && ty > bounds.top && ty < bounds.bottom;
          if (!landed || !inside) stuck.push(`${Math.round(x * 150)}/${Math.round(top * 150)} ${dir > 0 ? '→' : '←'}${first === 'jump' ? ' 점프 먼저' : ''}`);
        }
      }
    }
    expect(stuck).toEqual([]);
    expect(tried).toBeGreaterThan(200);
  });
});

/** #2의 덫과 바위를 뺀 기 구간. 길만 보는 테스트가 쓴다(known-issues 72번). */
const PATH_ONLY: RoomData = { ...GI_SECTION, traps: [], boulders: [] };

describe('처음부터 #4까지', () => {
  it('#2의 입구에서 걸어 꼬리를 자르지 않고 처음부터 열린 대시 점프로 덫과 바위를 넘어 #4의 문 앞에 닿는다(PLAN 8.2)', () => {
    // #1의 턱과 작은 경비 몬스터는 tests/level.test.ts가 본다. 여기서는 #2의 덫과 바위만 겪는다
    const run = new Run({ ...GI_SECTION, pits: [], spawn: { x: SCENE_2.entry.x - 1.5, y: SCENE_2.entry.y - 0.8 } });
    expect(run.sim.dashUnlocked).toBe(true);
    expect(run.dashJump(DASH_AT, JUMP_AT)).toBe(true);
    expect(run.sim.state.checkpoints).toEqual([2]);
    expect(run.dashJumpOverBoulder()).toBe(true);
    expect(run.events).not.toContain('cut');
    expect(run.events).not.toContain('trap-caught');
    expect(run.sim.state).toMatchObject({ rewinds: 0, lights: DEFAULTS.tail.sections });
    // 다리 끝의 덩굴 벽을 꼬리로 쳐서 연다(묶음 너)
    expect(run.openWall()).toBe(true);
    // #4의 인물은 임시 발판 위에 서 있어(2026-12-08) 복도 바닥을 걸어서는 말을 걸 자리에 들지 않고, 문 앞까지 간다
    const boss = GI_SECTION.talkers.find(({ id }) => id === 'scene-4-boss')!;
    run.input.moveX = 1;
    let heard = false;
    expect(
      run.until(40, () => {
        heard ||= run.sim.nearTalker?.id === boss.id;
        return run.sim.tori.position.x >= boss.door!.x - 1;
      }),
    ).toBe(true);
    expect(heard).toBe(false);
    expect(run.events).not.toContain('boulder-hit');
  });

  it('처음 온 #2에서 덫에 걸려도 묶였다 풀리고, 바위에 맞으면 꼬리를 자르지 않고 안전한 자리로 돌아간다(PLAN 6.1, 8.2)', () => {
    const run = Run.firstVisit();
    const health = run.sim.roadHealth;
    run.input.moveX = 1;
    expect(run.until(15, () => run.sim.hazards.bound)).toBe(true);
    expect(run.sim.hazards.mashing).toBe(false);
    expect(run.until(8, () => run.events.includes('boulder-hit'))).toBe(true);
    expect(run.until(DEFAULTS.hazard.returnSeconds + 0.2, () => run.events.includes('respawn'))).toBe(true);
    expect(run.sim.roadHealth).toBe(health - DEFAULTS.road.boulderDamage);
    expect(run.events).not.toContain('pinned');
    expect(run.events).not.toContain('cut');
    expect(run.sim.state).toMatchObject({ rewinds: 0, lights: DEFAULTS.tail.sections });
  });
});
