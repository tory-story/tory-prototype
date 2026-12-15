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
const AFTER_CUT: Partial<GameState> = { rewinds: 1, lights: 2 };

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

describe('#1 마을 첫째 장: 친구와 놀며 걷기, 점프, 꼬리 공격', () => {
  const ledge = GI_SECTION.terrain.find(({ look, points }) => look === 'stonewall' && sceneAt(GI_SECTION, { x: points[0].x, y: points[0].y - 0.3 })?.number === 1);
  const foes = (GI_SECTION.guards ?? []).filter(({ id }) => id.startsWith('scene-1-'));
  const scarecrow = byId(GI_SECTION.scarecrows, 'scene-1-scarecrow');
  const crates = GI_SECTION.crates ?? [];

  it('턱은 걸어 오르는 높이보다 높고 보통 점프보다 0.2m 넘게 낮다. 상자 둘, 허수아비, 돌아다니는 작은 몬스터 둘의 차례다', () => {
    expect(ledge).toBeDefined();
    const ys = ledge!.points.map(({ y }) => y);
    const height = Math.max(...ys) - Math.min(...ys);
    expect(height).toBeGreaterThan(DEFAULTS.torso.stepHeight + 0.2);
    expect(height).toBeLessThan(DEFAULTS.jump.height - 0.2);
    expect(crates.length).toBe(2);
    expect(Math.max(...crates.map(({ x }) => x))).toBeLessThan(scarecrow.x);
    // 첫 맵에 서서 밀쳐 내는 경비 몬스터는 없다(2026-12-15 개발 담당)
    expect(foes.map(({ kind }) => kind)).toEqual(['charger', 'spitter']);
    for (const foe of foes) {
      expect(foe.tame).toBe(true);
      expect(foe.zone![0]).toBeGreaterThan(scarecrow.x);
      expect(sceneAt(GI_SECTION, { x: foe.x, y: foe.y - 0.5 })?.number).toBe(1);
    }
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

  it('정해 둔 입력으로 입구에서 턱을 넘고, 상자를 부수고, 허수아비를 치고, 몬스터 둘을 쓰러뜨려 #2의 저장 띠를 지난다', () => {
    const run = Run.scene(1);
    const face = Math.min(...ledge!.points.map(({ x }) => x));
    run.walkTo(face - 1);
    run.leap(false);
    // 친구가 앞의 상자를 깨 보이고, 토리는 남은 상자를 깬다
    run.input.moveX = 0;
    run.until(4, () => run.count('crate-break') > 0);
    run.walkTo(crates[1].x - 0.9);
    run.hammer(2, () => run.count('crate-break') > 1);
    expect(run.count('crate-break')).toBe(2);
    run.walkTo(scarecrow.x - 0.75);
    run.hammer(2, () => run.sim.scarecrows[0].hits > 1);
    expect(run.sim.scarecrows[0].hits).toBeGreaterThan(1);
    // 몬스터 구역에 들어가 하나씩 붙어서 친다. 다가오는 돌진은 맞아도 그대로 친다
    for (const foe of foes) {
      for (let tries = 0; tries < 12 && !run.sim.state.guardsDown.includes(foe.id); tries += 1) {
        const guard = run.sim.guards.list.find(({ data }) => data.id === foe.id);
        if (!guard) break;
        run.input.moveX = guard.x > run.x ? 1 : -1;
        run.until(2, () => Math.abs(guard.x - run.x) < 0.9);
        run.hammer(1.2, () => run.sim.state.guardsDown.includes(foe.id));
      }
      expect(run.sim.state.guardsDown).toContain(foe.id);
    }
    expect(run.walkTo(m(-4441), 10)).toBe(true);
    expect(run.sim.state.checkpoints).toContain(2);
  });
});

describe('#3 다리: 가시 띠 없이 덩굴 벽까지 걷는다(10절 1단계)', () => {
  const wall = byId(GI_SECTION.vineWalls, 'scene-3-wall');

  it('다리 위에 구덩이와 가시 띠가 없고, 왼쪽 끝에서 걸어서 덩굴 벽 앞에 닿는다', () => {
    expect((GI_SECTION.pits ?? []).filter(({ x, y }) => sceneAt(GI_SECTION, { x, y })?.number === 3)).toEqual([]);
    const run = Run.on(groundAt(-1300, BRIDGE));
    run.walkTo(wall.x - wall.width / 2 - 0.6, 10);
    expect(run.count('pit-fall')).toBe(0);
    expect(run.x).toBeGreaterThan(wall.x - wall.width / 2 - 1);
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

  it('맨꼬리와 숨은 무기로는 덤불이 열리지 않고, 근접 강타 무기의 불로 치면 타서 덤불 너머의 승강장으로 건너간다', () => {
    for (const weapon of [null, 'hidden'] as const) {
      const run = onSecond({ ...AFTER_CUT, talkedTo: [boss.id], weapon });
      strike(run, 4);
      expect({ weapon, opened: run.sim.state.wallsOpened }).toEqual({ weapon, opened: [] });
      expect(run.x).toBeLessThan(thorn.x);
    }
    const run = onSecond({ ...AFTER_CUT, talkedTo: [boss.id], weapon: 'heavy' });
    strike(run, 4);
    expect(run.sim.state.wallsOpened).toEqual([THORN_4]);
    const [left, , top] = GI_LOOP.landing;
    run.input.moveX = 1;
    run.until(3, () => run.x >= m(second[1]) - 0.3);
    run.leap(false);
    expect(run.x).toBeGreaterThan(m(left));
    expect(run.sim.tori.position.y).toBeLessThan(m(top));
  });

  it('숨은 무기는 리프트 꼭대기 왼쪽의 곁 발판 위에 있어, 리프트 꼭대기의 왼쪽 끝에서 보통 점프로는 닿지 않고 대시 점프로 닿는다', () => {
    const [ledgeLeft, ledgeRight, ledgeTop] = GI_LOOP.fang;
    const { lift } = GI_LOOP;
    expect(fang.x).toBeGreaterThan(m(ledgeLeft));
    expect(fang.x).toBeLessThan(m(ledgeRight));
    expect(ledgeTop).toBe(lift.high);
    // 꼭대기에 멈춘 리프트 대신 그 자리에 판을 둔다(올라서면 0.4초 뒤에 내려가 버린다)
    const top = m(lift.high);
    const plate: RoomData['terrain'][number] = {
      points: [{ x: m(lift.left), y: top }, { x: m(lift.right), y: top }, { x: m(lift.right), y: top + 0.2 }, { x: m(lift.left), y: top + 0.2 }],
      surface: 'normal',
      oneWay: true,
    };
    const room: RoomData = { ...GI_SECTION, lifts: [], terrain: [...GI_SECTION.terrain, plate] };
    for (const dash of [false, true]) {
      const run = Run.on({ x: m(lift.left) + 1.2, y: top }, AFTER_CUT, room);
      run.input.moveX = -1;
      run.until(2, () => run.x <= m(lift.left) + 0.2);
      if (dash) run.input.pressed.dash = true;
      run.input.pressed.jump = true;
      run.input.held.jump = true;
      run.wait(0.35);
      run.input.held.jump = false;
      run.until(3, () => run.sim.tori.grounded);
      run.input.moveX = 0;
      const onLedge = run.x > m(ledgeLeft) && run.x < m(ledgeRight) && Math.abs(run.sim.tori.position.y + 0.5 - m(ledgeTop)) < 0.3;
      expect({ dash, onLedge }).toEqual({ dash, onLedge: dash });
    }
  });

  it('뚜껑 위는 #7의 저장 띠이고, 덫은 뚜껑 왼쪽의 계단 둘째 칸 위에, 경비 몬스터 2는 뚜껑의 오른쪽에 있다', () => {
    const run = Run.on({ x: m((GI_LOOP.lid.left + GI_LOOP.lid.right) / 2), y: m(GI_LOOP.lid.top) }, { ...AFTER_CUT, checkpoints: [2] });
    run.wait(0.3);
    expect(run.sim.state.checkpoints).toEqual([2, 7]);
    const trap = byId(GI_SECTION.traps, 'scene-7-trap');
    const guard = byId(GI_SECTION.guards, 'scene-7-guard');
    expect(trap.x + trap.width / 2).toBeLessThan(m(GI_LOOP.lid.left));
    expect(trap.y).toBeLessThan(m(GI_LOOP.lid.top) - 1);
    expect(guard.x).toBeGreaterThan(m(GI_LOOP.lid.right));
  });
});

describe('밀도를 채우려고 놓았던 것을 뺐다(10절 1단계, known-issues 119번)', () => {
  it('#6 바닥, #7 지붕, #8 받침대의 덫과 #7 지붕의 작은 경비 몬스터, #9의 구르는 바위와 뒤쪽 덩굴 장치가 없다', () => {
    const ids = [
      ...(GI_SECTION.traps ?? []),
      ...(GI_SECTION.guards ?? []),
      ...(GI_SECTION.boulders ?? []),
      ...(GI_SECTION.launchers ?? []),
      ...(GI_SECTION.pits ?? []),
    ].map(({ id }) => id);
    for (const gone of ['scene-6-trap', 'scene-8-trap-roof', 'scene-8-trap-ledge', 'scene-8-guard-roof', 'scene-9-boulder-1', 'scene-9-boulder-2']) {
      expect(ids).not.toContain(gone);
    }
    expect((GI_SECTION.boulders ?? []).map(({ id }) => id)).toEqual(['scene-2-boulder']);
  });
});

describe('#9 위층 복도: 앞쪽의 덩굴 장치 둘, 끝의 표창', () => {
  const cutter = byId(GI_SECTION.weapons?.map((weapon) => ({ ...weapon, id: weapon.kind })), 'cutter');
  const launchers = GI_SECTION.launchers ?? [];
  const host = byId(GI_SECTION.talkers, 'scene-10-host');

  it('덩굴 장치는 둘이고 모두 표창보다 앞에 있으며, 표창은 #9의 끝(결투장 앞 인물의 왼쪽)에 있다', () => {
    expect(launchers).toHaveLength(2);
    for (const { x } of launchers) expect(x).toBeLessThan(cutter.x);
    expect(sceneAt(GI_SECTION, cutter)?.number).toBe(9);
    expect(cutter.x).toBeLessThan(host.x);
    expect(cutter.x).toBeCloseTo(m(13900), 1);
  });
});

/** 다리의 바닥 높이(피그마 px) */
const BRIDGE = 669;
