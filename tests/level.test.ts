import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_LOOP, GI_SECTION, THORN_4 } from '../src/rooms/giSection';
import { surfacesAt } from '../src/rooms/mapSheet';
import type { Point, RoomData } from '../src/rooms/rooms';
import { sceneAt } from '../src/rooms/scenes';
import { createInputState } from '../src/sim/inputState';
import type { SimEvent } from '../src/sim/simulation';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';

// 묶음 레(PLAN 2.10)에서 다시 놓은 장면을 정해 둔 입력으로 지나간다. 높이와 거리는 숫자로 박지 않고 설정값(jump, dash, torso)에서 읽는다.

beforeAll(() => initPhysics());

const m = (px: number): number => px / 150;

function byId<T extends { id: string }>(list: readonly T[] | undefined, id: string): T {
  const found = list?.find((each) => each.id === id);
  if (!found) throw new Error(`${id}가 방 데이터에 없다`);
  return found;
}

/** 첫 절단 뒤(대시가 열림)의 상태 */
const AFTER_CUT: Partial<GameState> = { rewinds: 1, sectionsLeft: 2 };

class Run {
  readonly sim: Simulation;
  readonly input = createInputState();
  readonly events: SimEvent[] = [];

  constructor(room: RoomData, initial: Partial<GameState>) {
    this.sim = new Simulation(cloneConfig(DEFAULTS), room, 'B', initial);
  }

  /** 땅 위의 점에 선다(몸통 중심이 땅 위 0.5m) */
  static on(ground: Point, initial: Partial<GameState> = AFTER_CUT, room: RoomData = GI_SECTION): Run {
    const run = new Run(room, initial);
    run.sim.enterRoom(room, { x: ground.x, y: ground.y - 0.5 });
    run.wait(0.2);
    return run;
  }

  static scene(number: number): Run {
    const run = new Run(GI_SECTION, {});
    if (!run.sim.skipToScene(number)) throw new Error(`장면 ${number}이 없다`);
    run.wait(0.2);
    return run;
  }

  get x(): number {
    return this.sim.tori.position.x;
  }

  step(): void {
    this.sim.step(this.input);
    this.events.push(...this.sim.drainEvents());
  }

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

  count(event: SimEvent): number {
    return this.events.filter((each) => each === event).length;
  }

  /** 오른쪽을 누른 채 x까지 간다 */
  walkTo(x: number, seconds = 8): boolean {
    this.input.moveX = 1;
    return this.until(seconds, () => this.x >= x);
  }

  /** 오른쪽을 누른 채 뛴다. dash면 대시하며 뛴다(대시 점프). 땅에 내려설 때까지 */
  leap(dash: boolean): void {
    this.input.moveX = 1;
    if (dash) this.input.pressed.dash = true;
    this.input.pressed.jump = true;
    this.input.held.jump = true;
    this.wait(0.35);
    this.input.held.jump = false;
    this.until(2, () => this.sim.tori.grounded);
  }

  /** 서서 공격을 0.25초마다 누른다 */
  hammer(seconds: number, done: () => boolean): void {
    this.input.moveX = 0;
    for (let i = 0; i < Math.round(seconds / FIXED_DT) && !done(); i += 1) {
      this.input.pressed.attack = i % 15 === 0;
      this.step();
    }
  }
}

/** 땅 위 x의 발밑 높이 가운데 near에 가장 가까운 것(피그마 px로 받는다) */
function groundAt(x: number, near: number): Point {
  const y = surfacesAt(GI_SECTION.terrain, m(x)).sort((a, b) => Math.abs(a - m(near)) - Math.abs(b - m(near)))[0];
  return { x: m(x), y };
}

describe('#1 마을 첫째 장(레-2): 걷기, 점프, 꼬리 공격', () => {
  const ledge = GI_SECTION.terrain.find(({ look, points }) => look === 'temporary' && sceneAt(GI_SECTION, { x: points[0].x, y: points[0].y - 0.3 })?.number === 1);
  const guard = byId(GI_SECTION.guards, 'scene-1-guard');
  const crates = GI_SECTION.crates ?? [];

  it('턱은 걸어 오르는 높이보다 높고 보통 점프보다 0.2m 넘게 낮다. 상자 둘 다음에 맨꼬리 한 번에 쓰러지는 작은 경비 몬스터가 있다', () => {
    expect(ledge).toBeDefined();
    const ys = ledge!.points.map(({ y }) => y);
    const height = Math.max(...ys) - Math.min(...ys);
    expect(height).toBeGreaterThan(DEFAULTS.torso.stepHeight + 0.2);
    expect(height).toBeLessThan(DEFAULTS.jump.height - 0.2);
    expect(crates.length).toBe(2);
    expect(Math.max(...crates.map(({ x }) => x))).toBeLessThan(guard.x);
    expect(guard.health).toBe(1);
    expect(guard.armor).toBe(false);
    expect(sceneAt(GI_SECTION, { x: guard.x, y: guard.y - 0.5 })?.number).toBe(1);
  });

  it('걷기만 하면 턱에 막히고, 뛰면 넘는다', () => {
    const run = Run.scene(1);
    const face = Math.min(...ledge!.points.map(({ x }) => x));
    expect(run.walkTo(face + 0.5, 5)).toBe(false);
    run.input.moveX = 0;
    run.wait(0.2);
    run.leap(false);
    expect(run.x).toBeGreaterThan(face + 0.5);
  });

  it('정해 둔 입력으로 입구에서 턱을 넘고, 상자 둘을 부수고, 작은 경비 몬스터를 쓰러뜨려 #2의 저장 띠를 지난다', () => {
    const run = Run.scene(1);
    const face = Math.min(...ledge!.points.map(({ x }) => x));
    run.walkTo(face - 1);
    run.leap(false);
    for (const crate of crates) {
      run.walkTo(crate.x - 0.9);
      run.hammer(2, () => run.count('crate-break') > crates.indexOf(crate));
    }
    expect(run.count('crate-break')).toBe(2);
    run.walkTo(guard.x - guard.width / 2 - DEFAULTS.guard.noticeRange - 0.3);
    // 예고를 보고 물러서지 않고, 다가가 친다
    run.walkTo(guard.x - guard.width / 2 - 0.7, 2);
    run.hammer(3, () => run.sim.state.guardsDown.includes(guard.id));
    expect(run.sim.state.guardsDown).toContain(guard.id);
    expect(run.walkTo(m(-4441), 10)).toBe(true);
    expect(run.sim.state.checkpoints).toContain(2);
  });
});

describe('#3 다리(레-2): 보통 점프로 넘는 가시 띠, 대시 점프로만 넘는 가시 띠, 덩굴 벽', () => {
  const short = byId(GI_SECTION.pits, 'scene-3-spikes-1');
  const long = byId(GI_SECTION.pits, 'scene-3-spikes-2');
  const wall = byId(GI_SECTION.vineWalls, 'scene-3-wall');

  it('차례가 짧은 띠, 긴 띠, 덩굴 벽이고 모두 #3 안이다', () => {
    expect(short.x + short.width).toBeLessThan(long.x);
    expect(long.x + long.width).toBeLessThan(wall.x - wall.width / 2);
    for (const { x, y } of [short, long]) expect(sceneAt(GI_SECTION, { x, y })?.number).toBe(3);
  });

  it('짧은 띠는 1m 앞에서 보통 점프로 넘는다', () => {
    const run = Run.on(groundAt(-1300, BRIDGE));
    run.walkTo(short.x - 1);
    run.leap(false);
    expect(run.count('pit-fall')).toBe(0);
    expect(run.x).toBeGreaterThan(short.x + short.width);
  });

  it('긴 띠는 어디서 보통 점프로 뛰어도 넘지 못하고 빠진다', () => {
    for (const before of [0.3, 0.6, 1, 1.4]) {
      const run = Run.on(groundAt(-500, BRIDGE));
      run.walkTo(long.x - before);
      run.leap(false);
      run.wait(0.3);
      expect({ before, fell: run.count('pit-fall') > 0 }).toEqual({ before, fell: true });
    }
  });

  it('긴 띠는 0.4~1.1m 앞에서 대시 점프로 넘어 덩굴 벽 앞에 내려선다', () => {
    for (const before of [0.4, 0.75, 1.1]) {
      const run = Run.on(groundAt(-500, BRIDGE));
      run.walkTo(long.x - before);
      run.leap(true);
      run.wait(0.3);
      expect({ before, fell: run.count('pit-fall') }).toEqual({ before, fell: 0 });
      expect(run.x).toBeGreaterThan(long.x + long.width);
      expect(run.x).toBeLessThan(wall.x);
    }
  });

  it('긴 띠에 빠지면 두 띠 사이의 땅으로 돌아가고 길의 체력이 한 칸 깎인다', () => {
    const run = Run.on(groundAt(-500, BRIDGE));
    const full = run.sim.roadHealth;
    run.input.moveX = 1;
    run.until(4, () => run.count('pit-fall') > 0);
    run.input.moveX = 0;
    run.wait(0.1);
    expect(run.count('pit-fall')).toBe(1);
    expect(run.sim.roadHealth).toBe(full - DEFAULTS.road.pitDamage);
    expect(run.x).toBeGreaterThan(short.x + short.width);
    expect(run.x).toBeLessThan(long.x);
  });
});

describe('#4 큰 방(레-3): 인물, 가시덤불, 고리, 독니의 곁 발판', () => {
  const thorn = byId(GI_SECTION.vineWalls, THORN_4);
  const boss = byId(GI_SECTION.talkers, 'scene-4-boss');
  const fang = byId(GI_SECTION.weapons?.map((weapon) => ({ ...weapon, id: weapon.kind })), 'hidden');
  const [, second] = GI_LOOP.talkRungs;
  const face = thorn.x - thorn.width / 2;
  const onSecond = (initial: Partial<GameState>): Run => Run.on({ x: m(second[0]) + 0.4, y: m(second[2]) }, initial);
  /** 둘째 칸에서 덤불 앞까지 걸어가 공격을 연타한다 */
  const strike = (run: Run, seconds: number): void => {
    run.input.moveX = 1;
    run.until(3, () => run.x >= face - 0.8);
    run.hammer(seconds, () => run.sim.state.wallsOpened.includes(THORN_4));
  };

  it('덤불은 인물이 선 둘째 칸의 오른쪽 끝에 서고, 인물과 덤불이 한 칸 위에 있다', () => {
    expect(thorn).toMatchObject({ burnOnly: true });
    expect(thorn.y).toBeCloseTo(m(second[2]), 6);
    expect(thorn.x + thorn.width / 2).toBeLessThanOrEqual(m(second[1]));
    expect(boss.x).toBeLessThan(face - 1);
    expect(boss.y).toBeCloseTo(m(second[2]), 6);
  });

  it('맨꼬리와 숨은 무기로는 덤불이 열리지 않고, 근접 강타 무기의 불로 치면 타서 고리의 첫 칸으로 건너간다', () => {
    for (const weapon of [null, 'hidden'] as const) {
      const run = onSecond({ ...AFTER_CUT, talkedTo: [boss.id], weapon });
      strike(run, 4);
      expect({ weapon, opened: run.sim.state.wallsOpened }).toEqual({ weapon, opened: [] });
      expect(run.x).toBeLessThan(thorn.x);
    }
    const run = onSecond({ ...AFTER_CUT, talkedTo: [boss.id], weapon: 'heavy' });
    strike(run, 4);
    expect(run.sim.state.wallsOpened).toEqual([THORN_4]);
    const [left, , top] = GI_LOOP.rungs[0];
    run.input.moveX = 1;
    run.until(3, () => run.x >= m(second[1]) - 0.3);
    run.leap(false);
    expect(run.x).toBeGreaterThan(m(left));
    expect(run.sim.tori.position.y).toBeLessThan(m(top));
  });

  it('숨은 무기는 고리의 아홉째 칸에서 왼쪽 위로 한 번 뛰어 오르는 곁 발판 위에 있다', () => {
    const [ledgeLeft, ledgeRight, ledgeTop] = GI_LOOP.fang;
    expect(fang.x).toBeGreaterThan(m(ledgeLeft));
    expect(fang.x).toBeLessThan(m(ledgeRight));
    const [left, , top] = GI_LOOP.rungs[8];
    expect(top - ledgeTop).toBeLessThan(DEFAULTS.jump.height * 150 - 20);
    const run = Run.on({ x: m(left) + 0.6, y: m(top) }, AFTER_CUT);
    run.input.moveX = -1;
    run.until(2, () => run.x <= m(left) + 0.2);
    run.input.pressed.jump = true;
    run.input.held.jump = true;
    run.wait(0.35);
    run.input.held.jump = false;
    run.until(2, () => run.sim.tori.grounded);
    run.input.moveX = 0;
    expect(run.x).toBeLessThan(m(ledgeRight));
    expect(run.sim.tori.position.y).toBeLessThan(m(ledgeTop));
  });

  it('뚜껑 위는 #7의 저장 띠이고, 덫과 경비 몬스터 2는 뚜껑의 오른쪽에 있다', () => {
    const run = Run.on({ x: m((GI_LOOP.lid.left + GI_LOOP.lid.right) / 2), y: m(GI_LOOP.lid.top) }, { ...AFTER_CUT, checkpoints: [2] });
    run.wait(0.3);
    expect(run.sim.state.checkpoints).toEqual([2, 7]);
    const trap = byId(GI_SECTION.traps, 'scene-7-trap');
    const guard = byId(GI_SECTION.guards, 'scene-7-guard');
    expect(trap.x - trap.width / 2).toBeGreaterThan(m(GI_LOOP.lid.right));
    expect(guard.x).toBeGreaterThan(trap.x);
  });
});

describe('#6~#8의 길에 더 놓은 덫과 작은 경비 몬스터(레-5)', () => {
  const traps = ['scene-6-trap', 'scene-8-trap-roof', 'scene-8-trap-ledge'].map((id) => byId(GI_SECTION.traps, id));

  for (const trap of traps) {
    it(`${trap.id}: 걸어 들어가면 걸리고, 1m 앞에서 보통 점프로 뛰면 넘는다`, () => {
      const walk = Run.on({ x: trap.x - 2, y: trap.y });
      walk.walkTo(trap.x + 1, 3);
      expect(walk.count('trap-caught')).toBe(1);
      const jump = Run.on({ x: trap.x - 2, y: trap.y });
      jump.walkTo(trap.x - 1);
      jump.leap(false);
      jump.wait(0.3);
      expect(jump.count('trap-caught')).toBe(0);
      expect(jump.x).toBeGreaterThan(trap.x + trap.width / 2);
    });
  }

  it('지붕의 작은 경비 몬스터는 계단 쪽(오른쪽)을 보고, 맨꼬리 한 번에 쓰러진다', () => {
    const guard = byId(GI_SECTION.guards, 'scene-8-guard-roof');
    expect(guard).toMatchObject({ facing: 1, health: 1, armor: false });
    const run = Run.on({ x: guard.x + guard.width / 2 + 1.4, y: guard.y });
    run.input.moveX = -1;
    run.until(1, () => run.x <= guard.x + guard.width / 2 + 0.9);
    run.hammer(2, () => run.sim.state.guardsDown.includes(guard.id));
    expect(run.sim.state.guardsDown).toContain(guard.id);
  });
});

describe('#9 위층 복도(레-6): 앞쪽 덩굴과 바위, 가운데 표창, 뒤쪽 덩굴', () => {
  const cutter = byId(GI_SECTION.weapons?.map((weapon) => ({ ...weapon, id: weapon.kind })), 'cutter');
  const launchers = GI_SECTION.launchers ?? [];
  const door = byId(GI_SECTION.keyDoors, 'scene-9-door');
  const host = byId(GI_SECTION.talkers, 'scene-10-host');

  it('표창은 열쇠 문과 결투장 앞 인물 사이의 가운데쯤에 있고, 앞쪽과 뒤쪽에 덩굴 장치가 둘씩 있다', () => {
    const middle = (door.x + host.x) / 2;
    expect(Math.abs(cutter.x - middle)).toBeLessThan(3);
    expect(launchers.filter(({ x }) => x < cutter.x)).toHaveLength(2);
    expect(launchers.filter(({ x }) => x > cutter.x)).toHaveLength(2);
    // 둘째 바위는 표창을 얻은 뒤에 굴러오기 시작한다
    const second = byId(GI_SECTION.boulders, 'scene-9-boulder-2');
    expect(second.trigger.pastX!).toBeGreaterThan(cutter.x + 1);
  });

  it('뒤쪽 장치의 덩굴을 표창으로 꼬리가 닿지 않는 거리에서 끊어 묶이지 않는다', () => {
    const launcher = launchers.filter(({ x }) => x > cutter.x)[0];
    const run = Run.on({ x: launcher.x - 3.5, y: launcher.y }, { ...AFTER_CUT, weapon: 'cutter', checkpoints: [2, 9] });
    run.input.moveX = 0;
    for (let i = 0; i < Math.round(8 / FIXED_DT); i += 1) {
      // 덩굴이 날아오는 것을 보면 표창을 던진다(0.17초마다 누른다)
      run.input.pressed.attack = run.sim.hazards.vines.length > 0 && i % 10 === 0;
      run.step();
    }
    expect(run.count('vine-cut')).toBeGreaterThan(0);
    expect(run.count('vine-bind')).toBe(0);
  });
});

/** 다리의 바닥 높이(피그마 px) */
const BRIDGE = 669;
