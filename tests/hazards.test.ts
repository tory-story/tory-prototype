import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import { surfacesAt } from '../src/rooms/mapSheet';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import { groundRumble } from '../src/sim/rumble';
import type { SimEvent } from '../src/sim/simulation';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';

// 길의 위험(PLAN 2.3, 10절 묶음 타): #2의 덩굴 덫과 대시 점프로 넘기.
// 덫은 한 자리에서 위로 말려 자란 식물 한 줄기다(TrapData.height). 줄기에 들어서면 묶이고, 줄기보다 높이 뛰어넘으면 걸리지 않는다.
// 2026-12-15까지는 #2에 구르는 바위도 있었다(known-issues 130번).

beforeAll(async () => {
  await initPhysics();
});

const m = (px: number): number => px / 150;
const SCENE_2 = GI_SECTION.scenes!.find(({ number }) => number === 2)!;
const TRAP = GI_SECTION.traps![0];
const TRAP_RIGHT = TRAP.x + TRAP.width / 2;
/** 덫 식물을 대시 점프로 넘을 때 대시를 누르는 자리와 점프를 누르는 자리. 줄기에서 3m와 2.4m 앞이다. */
const DASH_AT = TRAP.x - 3;
const JUMP_AT = TRAP.x - 2.4;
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

describe('#2의 덩굴 덫', () => {
  it('폭 0.4m, 키 0.3m의 식물 한 줄기이고, 기획 담당이 짚은 오르막 가운데에 처음부터 보이게 서 있다', () => {
    expect(TRAP).toMatchObject({ width: 0.4, height: 0.3 });
    expect(TRAP.x).toBeCloseTo(m(-3120), 6);
    const trap = Run.firstVisit().sim.hazards.traps[0];
    expect(trap.standing).toBe(true);
    expect(trap.revealed).toBe(true);
    // 뿌리는 그 자리의 땅 윗면이다
    expect(surfacesAt(GI_SECTION.terrain, TRAP.x).some((top) => Math.abs(top - trap.root.y) < 1e-6)).toBe(true);
  });

  it('처음 온 #2에서 걸려도 묶였다 풀리고, 길의 체력과 꼬리는 그대로인 채 걸어서 #2의 끝에 닿는다', () => {
    const run = Run.firstVisit();
    const health = run.sim.roadHealth;
    run.input.moveX = 1;
    expect(run.until(15, () => run.sim.hazards.bound)).toBe(true);
    expect(run.sim.hazards.mashing).toBe(false);
    expect(run.until(15, () => run.x >= SCENE_2_END)).toBe(true);
    expect(run.events).toContain('trap-free');
    expect(run.events).not.toContain('road-hurt');
    expect(run.events).not.toContain('cut');
    expect(run.sim.roadHealth).toBe(health);
    expect(run.sim.state).toMatchObject({ rewinds: 0, lights: DEFAULTS.tail.sections });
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
});

describe('회귀한 뒤의 #2(회귀 1번)', () => {
  it('대시 점프로 덫을 넘어 #2의 끝에 닿는다', () => {
    const run = Run.afterCut();
    expect(run.dashJump(DASH_AT, JUMP_AT)).toBe(true);
    expect(run.x).toBeGreaterThan(TRAP_RIGHT);
    expect(run.until(10, () => run.x >= SCENE_2_END)).toBe(true);
    expect(run.events).not.toContain('trap-caught');
    expect(run.sim.state.lights).toBe(DEFAULTS.tail.sections - 1);
  });

  it('묶인 동안 꼬리 공격을 누를 때마다 남은 시간이 줄어 일찍 풀린다', () => {
    const run = Run.afterCut();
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
    /** 오른쪽을 누른 채 줄기에서 before(m) 앞에 오면 뛴다. 걸리지 않고 줄기 너머에 섰으면 넘은 것이다. */
    const clears = (before: number, how: 'jump' | 'dash'): boolean => {
      const run = Run.afterCut();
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
    const dash = Run.afterCut();
    dash.input.moveX = 1;
    dash.until(10, () => dash.x >= TRAP.x - 1);
    dash.input.pressed.dash = true;
    dash.wait(0.5);
    expect(dash.events).toContain('trap-caught');
    expect(Math.abs(dash.x - TRAP.x)).toBeLessThan(TRAP.width / 2 + 0.35);

    // 보통 점프로 줄기 2.7m 앞에서 뛰면 내려오다 줄기에 걸리고, 그 자리에 내려앉아 묶인다
    const jump = Run.afterCut();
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
    const run = Run.afterCut();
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

/** #2의 덫을 뺀 기 구간. 길만 보는 테스트가 쓴다(known-issues 72번). */
const PATH_ONLY: RoomData = { ...GI_SECTION, traps: [] };

describe('처음부터 #4까지', () => {
  it('#2의 입구에서 걸어 꼬리를 자르지 않고 처음부터 열린 대시 점프로 덫을 넘어 #4의 문 앞에 닿는다(PLAN 8.2)', () => {
    // #1의 턱과 작은 경비 몬스터는 tests/level.test.ts가 본다. 여기서는 #2의 덫만 겪는다
    const run = new Run({ ...GI_SECTION, pits: [], spawn: { x: SCENE_2.entry.x - 1.5, y: SCENE_2.entry.y - 0.8 } });
    expect(run.sim.dashUnlocked).toBe(true);
    expect(run.dashJump(DASH_AT, JUMP_AT)).toBe(true);
    expect(run.sim.state.checkpoints).toEqual([2]);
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
  });

});
