import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_BRIDGE_GAP, GI_SECTION } from '../src/rooms/giSection';
import { surfacesAt } from '../src/rooms/mapSheet';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import { groundRumble } from '../src/sim/rumble';
import type { SimEvent } from '../src/sim/simulation';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';

// 길의 위험(PLAN 2.3): #2의 눕은 덩굴과 구르는 바위, 대시 점프로 넘기.
// #2의 덫은 비탈을 기는 폭 2.85m의 덩굴이다. 땅에 디딘 채 그 위에 오면 걸리고, 보통 점프로는 넘지 못하며 대시 점프(점프에 대시를
// 붙인 것)로 넘는다(2026-12-15 팀 회의 뒤 개발 담당 결정). 그 너머의 바위는 덩굴에 걸리거나 덩굴을 넘어 내려서면 굴러온다.

beforeAll(async () => {
  await initPhysics();
});

const m = (px: number): number => px / 150;
const SCENE_2 = GI_SECTION.scenes!.find(({ number }) => number === 2)!;
const TRAP = GI_SECTION.traps![0];
const TRAP_LEFT = TRAP.x - TRAP.width / 2;
const TRAP_RIGHT = TRAP.x + TRAP.width / 2;
/** 눕은 덩굴을 대시 점프로 넘을 때 점프를 누르는 자리. 왼쪽 끝의 0.7m 앞이고, 넘을 수 있는 자리(끝~1.3m 앞)의 가운데다. */
const JUMP_AT = TRAP_LEFT - 0.7;
/** #2의 끝. 다리 복도로 넘어가는 끊기는 선(-1654) 조금 앞이다. */
const SCENE_2_END = m(-1700);
/** 첫 회귀를 마친 상태. #2의 입구를 지나 저장했고 가시가 둘이다. */
const AFTER_FIRST_CUT: Partial<GameState> = { rewinds: 1, lights: DEFAULTS.tail.sections - 1, checkpoints: [2] };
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

  /** 오른쪽으로 걸어 #2의 덫에 묶일 때까지 간 뒤 방향 키를 뗀다 */
  walkIntoTrap(): boolean {
    this.input.moveX = 1;
    const bound = this.until(15, () => this.sim.hazards.bound);
    this.input.moveX = 0;
    return bound;
  }

  /** 대시를 먼저 누르는 대시 점프. 오른쪽을 누른 채 x가 dashAt을 넘으면 대시하고, jumpAt을 넘으면 점프한다. 내려설 때까지 기다린다. */
  dashThenJump(dashAt: number, jumpAt: number): boolean {
    this.input.moveX = 1;
    if (!this.until(10, () => this.x >= dashAt)) return false;
    this.input.pressed.dash = true;
    if (!this.until(2, () => this.x >= jumpAt)) return false;
    this.input.pressed.jump = true;
    this.step();
    return this.until(3, () => this.sim.tori.grounded);
  }

  /** 대시 점프. 오른쪽을 누른 채 x가 jumpAt을 넘으면 점프하고, after 스텝 뒤에 대시를 붙인다. 내려설 때까지 기다린다. */
  dashJump(jumpAt: number, after = 6): boolean {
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

  near(point: Point, within = 0.5): boolean {
    return Math.abs(this.x - point.x) < within;
  }

  /** 내려선 뒤, 오른쪽을 누른 채 바위가 구르기 시작하고 0.2초 뒤에 뛰어 바위가 뒤로 지나갈 때까지 기다린다. 바위를 넘었으면 참이다. */
  jumpOverBoulder(): boolean {
    const [boulder] = this.sim.hazards.boulders;
    const before = this.events.length;
    this.input.moveX = 1;
    if (!this.until(10, () => boulder.phase === 'rolling')) return false;
    this.wait(0.2);
    this.input.pressed.jump = true;
    this.step();
    this.until(3, () => this.sim.tori.grounded && boulder.x < this.x - boulder.radius);
    return !this.events.slice(before).includes('boulder-hit') && boulder.x < this.x;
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

describe('#2의 눕은 덩굴', () => {
  it('폭 1.5m로 비탈 아랫부분을 덮고, 처음부터 보이며, #2의 인물보다 오른쪽이다', () => {
    // 2026-12-16 연출 담당이 덩굴 그림 한 덩이에 맞춰 2.85m에서 줄였다
    expect(TRAP.width).toBeCloseTo(1.5, 6);
    expect(TRAP.height).toBeUndefined();
    expect(TRAP.x).toBeCloseTo(m(-3689), 6);
    // 키 그림이 뜨며 멈추는 자리가 인물 너머다
    const boss = GI_SECTION.talkers.find(({ id }) => id === 'scene-2-boss')!;
    expect(TRAP_LEFT - DEFAULTS.hint.dashStopAhead).toBeGreaterThan(boss.x);
    const trap = Run.firstVisit().sim.hazards.traps[0];
    expect(trap.standing).toBe(false);
    expect(trap.revealed).toBe(true);
    // 덮은 땅의 점은 모두 비탈의 윗면이다
    for (const point of trap.ground) expect(surfacesAt(GI_SECTION.terrain, point.x).some((top) => Math.abs(top - point.y) < 1e-6)).toBe(true);
  });

  it('처음 온 #2에서 그냥 걸어가면 묶이고, 바위에 맞으면 꼬리를 자르지 않고 비탈 앞에 다시 선다(PLAN 6.1)', () => {
    const run = Run.firstVisit();
    const health = run.sim.roadHealth;
    const { safe } = GI_SECTION.boulders![0];
    expect(safe!.x).toBeLessThan(TRAP_LEFT - DEFAULTS.hint.dashStopAhead);
    run.input.moveX = 1;
    expect(run.until(15, () => run.sim.hazards.bound)).toBe(true);
    expect(run.sim.hazards.mashing).toBe(false);
    expect(run.until(5, () => run.events.includes('boulder-hit'))).toBe(true);
    // 바위는 길의 체력의 30%를 깎는다. 왼쪽 위의 체력 막대가 읽는 비율도 그만큼 줄어든다
    expect(run.sim.roadHealth).toBeCloseTo(health - DEFAULTS.road.health * DEFAULTS.road.boulderDamageShare);
    expect(run.sim.healthRatio).toBeCloseTo(0.7);
    // 맞은 뒤 다시 설 때까지 화면은 어두워지지 않는다. 다시 서기까지의 시간은 맞은 순간의 멈춤(hurt)이 끝난 뒤부터 센다
    let darkest = 0;
    expect(
      run.until(DEFAULTS.hazard.returnSeconds + DEFAULTS.hurt.freezeBig + 0.1, () => {
        darkest = Math.max(darkest, run.sim.blackout.darkness);
        return run.events.includes('respawn');
      }),
    ).toBe(true);
    expect(darkest).toBe(0);
    expect(run.events).not.toContain('back-to-entry');
    expect(run.near(safe!)).toBe(true);
    expect(run.sim.tori.facing).toBe(1);
    expect(run.sim.respawnFlash).not.toBeNull();
    expect(run.events).not.toContain('cut');
    expect(run.sim.state).toMatchObject({ rewinds: 0, lights: DEFAULTS.tail.sections });
    // 덫과 바위는 처음 자리로 돌아와 다시 넘을 수 있다
    expect(run.sim.hazards.traps[0].phase).toBe('armed');
    expect(run.sim.hazards.boulders[0].phase).toBe('waiting');
    expect(run.dashJump(JUMP_AT)).toBe(true);
    expect(run.jumpOverBoulder()).toBe(true);
    expect(run.until(10, () => run.x >= SCENE_2_END)).toBe(true);
  });
});

describe('덫의 조짐(2026-12-14 팀 회의)', () => {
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

  it('굴러오는 바위도 다음 맵으로 넘어가면 세지 않는다', () => {
    const run = Run.firstVisit();
    const [boulder] = run.sim.hazards.boulders;
    boulder.phase = 'rolling';
    const at = (x: number) => groundRumble(GI_SECTION, run.sim.hazards, { x, y: boulder.y - 0.5 }, DEFAULTS);
    expect(at(boulder.x)).toEqual({ rumble: 1, shake: DEFAULTS.hazard.boulderRollShake });
    expect(at(SCENE_2_END + 1)).toEqual({ rumble: 0, shake: 0 });
  });
});

describe('대시 점프를 익히는 비탈(PLAN 8.2의 #2)', () => {
  const noBoulder = { ...GI_SECTION, boulders: [] };
  /** 오른쪽을 누른 채 왼쪽 끝의 before(m) 앞에 오면 뛴다. 걸리지 않고 덩굴 너머에 섰으면 넘은 것이다. */
  const clears = (before: number, how: 'jump' | 'dash'): boolean => {
    const run = Run.firstVisit(noBoulder);
    run.input.moveX = 1;
    run.until(10, () => run.x >= TRAP_LEFT - before);
    if (how === 'jump') {
      run.input.pressed.jump = true;
      run.input.held.jump = true;
      run.step();
    } else run.press('jump', 'dash', 6);
    run.until(4, () => (run.sim.tori.grounded && run.x > TRAP_RIGHT) || run.sim.hazards.bound);
    return !run.events.includes('trap-caught') && run.x > TRAP_RIGHT;
  };

  it('대시 점프로는 2.4m 넘게 넓은 자리에서 넘고, 보통 점프로는 1.5m보다 멀리서 뛰면 걸린다', () => {
    // 폭이 2.85m일 때는 보통 점프로 어디서 뛰어도 걸렸다. 1.5m로 줄인 뒤로는(2026-12-16) 왼쪽 끝의 1.3m 앞까지 다가가 뛰면 보통 점프로도 넘는다
    const befores = Array.from({ length: 54 }, (_, i) => i * 0.05);
    const cleared = (how: 'jump' | 'dash') => befores.filter((before) => clears(before, how));
    expect(cleared('dash').length * 0.05).toBeGreaterThanOrEqual(2.4);
    expect(Math.max(...cleared('jump'))).toBeLessThan(1.5);
  });

  it('대시 점프로 덩굴을, 보통 점프로 바위를 차례로 넘어 #2의 끝에 닿는다', () => {
    const run = Run.afterCut();
    expect(run.dashJump(JUMP_AT)).toBe(true);
    expect(run.x).toBeGreaterThan(TRAP_RIGHT);
    expect(run.jumpOverBoulder()).toBe(true);
    expect(run.until(10, () => run.x >= SCENE_2_END)).toBe(true);
    expect(run.events).toContain('boulder-roll');
    expect(run.events).not.toContain('trap-caught');
    expect(run.sim.state.lights).toBe(DEFAULTS.tail.sections - 1);
  });

  it('덩굴을 넘는 동안에는 바위가 기다리고, 너머에 내려서면 흔들린 뒤 굴러온다', () => {
    const run = Run.firstVisit();
    run.input.moveX = 1;
    run.until(10, () => run.x >= JUMP_AT);
    run.press('jump', 'dash', 6);
    expect(run.until(2, () => run.x > TRAP_RIGHT - 0.5 && !run.sim.tori.grounded)).toBe(true);
    expect(run.sim.hazards.boulders[0].phase).toBe('waiting');
    expect(run.until(2, () => run.sim.tori.grounded)).toBe(true);
    expect(run.until(0.1, () => run.sim.hazards.boulders[0].phase === 'warning')).toBe(true);
    expect(run.until(DEFAULTS.hazard.boulderWarnSeconds + 0.1, () => run.sim.hazards.boulders[0].phase === 'rolling')).toBe(true);
  });

  it('흔들리는 시간을 0으로 하면 내려서자마자 구른다', () => {
    const config = cloneConfig(DEFAULTS);
    config.hazard.boulderWarnSeconds = 0;
    const run = Run.firstVisit(GI_SECTION, config);
    expect(run.dashJump(JUMP_AT)).toBe(true);
    expect(run.until(0.1, () => run.sim.hazards.boulders[0].phase === 'rolling')).toBe(true);
  });

  it('구르기 시작한 바위는 걸어가며 보통 점프로도, 서서 기다리다 보통 점프나 대시 점프로도 넘을 여유가 있다(known-issues 75번)', () => {
    /** 덩굴을 넘어 내려선 뒤, 바위가 구르기 시작하고 wait초 뒤에 뛴다. hold면 그동안 오른쪽을 누른 채 걷는다 */
    const overBoulder = (hold: boolean, how: 'jump' | 'dash', wait: number): boolean => {
      const run = Run.firstVisit();
      if (!run.dashJump(JUMP_AT)) return false;
      const [boulder] = run.sim.hazards.boulders;
      run.input.moveX = hold ? 1 : 0;
      run.until(3, () => boulder.phase === 'rolling');
      run.wait(wait);
      if (run.events.includes('boulder-hit')) return false;
      run.input.moveX = 1;
      run.input.held.jump = true;
      if (how === 'jump') {
        run.input.pressed.jump = true;
        run.step();
      } else run.press('jump', 'dash', 0);
      run.until(4, () => run.events.includes('boulder-hit') || (run.sim.tori.grounded && boulder.x < run.x - boulder.radius));
      return !run.events.includes('boulder-hit') && boulder.x < run.x;
    };
    const window = (hold: boolean, how: 'jump' | 'dash', until: number): number =>
      Array.from({ length: Math.round(until / 0.05) }, (_, i) => i * 0.05).filter((wait) => overBoulder(hold, how, wait)).length * 0.05;
    // 걸어 올라가면 20도가 넘는 비탈에서 바위를 만난다. 거기서는 대시를 함께 누르면 발밑의 땅이 빨리 올라와 바위를 넘지 못해서,
    // 덩굴을 넘은 뒤의 키 그림은 점프 하나다(sim/hints.ts의 BOULDER_JUMP_MARK)
    expect(window(true, 'jump', 1)).toBeGreaterThanOrEqual(0.4);
    expect(window(false, 'jump', 3.2)).toBeGreaterThanOrEqual(1.2);
    // 덩굴이 2.85m일 때는 0.9초가 넘었다. 폭을 줄인 뒤로 0.6초다
    expect(window(false, 'dash', 3.2)).toBeGreaterThanOrEqual(0.5);
  });

  it('땅에서 대시로 지나가도 걸리고, 보통 점프로 덩굴 위에 내려앉아도 걸린다', () => {
    const dash = Run.afterCut(noBoulder);
    dash.input.moveX = 1;
    dash.until(10, () => dash.x >= TRAP_LEFT - 1);
    dash.input.pressed.dash = true;
    dash.wait(0.6);
    expect(dash.events).toContain('trap-caught');

    const jump = Run.afterCut(noBoulder);
    jump.input.moveX = 1;
    jump.until(10, () => jump.x >= TRAP_LEFT - 1.8);
    jump.input.pressed.jump = true;
    jump.input.held.jump = true;
    jump.step();
    expect(jump.until(2, () => jump.sim.hazards.bound)).toBe(true);
    expect(jump.sim.tori.grounded).toBe(true);
    expect(jump.x).toBeGreaterThan(TRAP_LEFT);
    expect(jump.x).toBeLessThan(TRAP_RIGHT);
  });

  it('풀린 덩굴은 토리가 덩굴에서 벗어나야 다시 걸린다', () => {
    const run = Run.afterCut(noBoulder);
    run.input.moveX = 1;
    expect(run.until(15, () => run.sim.hazards.bound)).toBe(true);
    expect(run.until(DEFAULTS.hazard.trapSeconds + 0.2, () => !run.sim.hazards.bound)).toBe(true);
    const trap = run.sim.hazards.traps[0];
    expect(trap.phase).toBe('spent');
    // 그대로 걸어 줄기를 지나가는 동안에는 다시 묶이지 않고, 벗어나면 다시 걸리기를 기다린다
    expect(run.until(3, () => trap.phase === 'armed')).toBe(true);
    expect(run.sim.hazards.bound).toBe(false);
    expect(run.x).toBeGreaterThan(TRAP_RIGHT);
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
        run.dashThenJump(door.x - lead - 0.9, door.x - lead);
        run.input.pressed.jump = true;
        run.until(3, () => false);
        expect({ id, lead, past: run.x > door.x }).toEqual({ id, lead, past: false });
        // 점프를 먼저 누르고 꼭대기 바로 앞(0.43초)에서 대시한다. 꼭대기 높이는 같다.
        const late = new Run({ ...GI_SECTION, spawn: { x: door.x - 3, y: door.y - height } }, { rewinds: 1, lights: 2 });
        late.wait(0.3);
        late.dashJump(door.x - lead - 1.5, 26);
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
        // 대시를 먼저 누른 대시 점프와, 점프를 먼저 누르고 꼭대기 바로 앞(0.43초)에서 대시한 대시 점프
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
          // #3 다리의 끊긴 자리에 빠지는 것은 무너지는 장면으로 이어지니 괜찮다(tests/bridge.test.ts)
          const landed = run.until(4, () => run.sim.tori.grounded || run.sim.bridgeFall.active);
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
    expect(run.dashJump(JUMP_AT)).toBe(true);
    expect(run.sim.state.checkpoints).toEqual([2]);
    expect(run.jumpOverBoulder()).toBe(true);
    expect(run.events).not.toContain('cut');
    expect(run.events).not.toContain('trap-caught');
    expect(run.sim.state).toMatchObject({ rewinds: 0, lights: DEFAULTS.tail.sections });
    // #3 다리의 끊긴 자리를 대시 점프로 넘는다(2026-12-15, tests/bridge.test.ts)
    expect(run.dashJump(m(GI_BRIDGE_GAP.left) - 0.3)).toBe(true);
    expect(run.x).toBeGreaterThan(m(GI_BRIDGE_GAP.right));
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
  });

});
