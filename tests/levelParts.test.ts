import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { beatsAlong, emptyStretches } from '../src/rooms/pace';
import type { PacePoint } from '../src/rooms/pace';
import type { RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { SimEvent } from '../src/sim/simulation';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { ground, room } from './testRooms';

// 묶음 레의 새로 만드는 것(PLAN 2.10): 불로만 태우는 가시덤불, 구덩이, 플레이어 지도에 적는 것, 빈 걸음 재기.

beforeAll(() => initPhysics());

/** 대시가 열린 뒤(회귀 1번)의 상태. 첫 절단 전의 규칙이 끼지 않게 한다. */
const AFTER_CUT: Partial<GameState> = { rewinds: 1, lights: 2 };

class Run {
  readonly sim: Simulation;
  readonly input = createInputState();
  readonly events: SimEvent[] = [];

  constructor(data: RoomData, initial: Partial<GameState> = {}) {
    this.sim = new Simulation(cloneConfig(DEFAULTS), data, 'B', { ...AFTER_CUT, ...initial });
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

  count(event: SimEvent): number {
    return this.events.filter((each) => each === event).length;
  }

  /** 오른쪽 앞의 것에 0.8m까지 다가가 seconds 동안 공격을 연타한다(0.25초마다) */
  hammer(face: number, seconds: number, done: () => boolean): void {
    this.input.moveX = 1;
    this.until(3, () => this.x >= face - 0.8);
    this.input.moveX = 0;
    for (let i = 0; i < Math.round(seconds / FIXED_DT) && !done(); i += 1) {
      this.input.pressed.attack = i % 15 === 0;
      this.step();
    }
  }
}

describe('불로만 태우는 가시덤불', () => {
  const thorn = { id: 'thorn', x: 8, y: 0, width: 0.6, height: 4.2, health: 1, burnOnly: true };
  const data: RoomData = { ...room([ground(0, 40)]), vineWalls: [thorn] };
  const face = thorn.x - thorn.width / 2;

  it('맨꼬리로 아무리 쳐도 튕기기만 하고 열리지 않아 지나가지 못한다', () => {
    const run = new Run(data);
    run.hammer(face, 4, () => false);
    // 튕기면 조금 밀려나서, 다시 다가가지 않으면 몇 번만 닿는다
    expect(run.count('thorn-blocked')).toBeGreaterThan(0);
    expect(run.count('wall-open')).toBe(0);
    expect(run.sim.breakables.walls[0].closed).toBe(true);
    run.input.moveX = 1;
    expect(run.until(2, () => run.x > thorn.x)).toBe(false);
  });

  it('근접 강타 무기의 불을 뿜으면 타서 열리고, 연 것이 상태(wallsOpened)에 적힌다', () => {
    const run = new Run(data, { weapon: 'heavy' });
    run.hammer(face, 4, () => !run.sim.breakables.walls[0].closed);
    expect(run.count('wall-open')).toBe(1);
    expect(run.sim.state.wallsOpened).toEqual(['thorn']);
    run.input.moveX = 1;
    expect(run.until(3, () => run.x > thorn.x + 1)).toBe(true);
  });

  it('다른 무기(숨은 무기, 덩굴을 끊는 무기)로는 열리지 않는다', () => {
    for (const weapon of ['hidden', 'cutter']) {
      const run = new Run(data, { weapon });
      run.hammer(face, 3, () => false);
      expect({ weapon, open: run.sim.breakables.walls[0].closed }).toEqual({ weapon, open: true });
    }
  });
});

describe('구덩이', () => {
  // 바닥 0~10m와 12.2~40m 사이에 2.2m 틈이 있고, 틈 밑 1m부터 구덩이다. 보통 점프는 평지에서 3m를 간다
  const pit = { id: 'pit', x: 10, y: 1, width: 2.2, height: 6 };
  const base = room([ground(0, 10), ground(12.2, 40)]);
  const data: RoomData = { ...base, bounds: { ...base.bounds, bottom: 8 }, pits: [pit] };

  it('걸어서 떨어지면 마지막으로 디딘 자리(구덩이에서 pitSafeMargin 넘게 떨어진 땅)로 돌아가고 길의 체력이 한 칸 깎인다', () => {
    const run = new Run(data);
    const full = run.sim.roadHealth;
    run.input.moveX = 1;
    expect(run.until(5, () => run.count('pit-fall') > 0)).toBe(true);
    run.input.moveX = 0;
    expect(run.sim.roadHealth).toBe(full - DEFAULTS.road.pitDamage);
    expect(run.x).toBeLessThan(pit.x - DEFAULTS.road.pitSafeMargin + 0.05);
    expect(run.x).toBeGreaterThan(pit.x - DEFAULTS.road.pitSafeMargin - 1);
    // 돌아간 자리에서 다시 땅에 선다
    expect(run.until(1, () => run.sim.tori.grounded)).toBe(true);
  });

  it('보통 점프로 틈을 넘으면 빠지지 않는다', () => {
    const run = new Run(data);
    run.input.moveX = 1;
    run.until(5, () => run.x >= pit.x - 0.6);
    run.input.pressed.jump = true;
    run.input.held.jump = true;
    run.until(0.5, () => false);
    run.input.held.jump = false;
    run.until(2, () => false);
    expect(run.count('pit-fall')).toBe(0);
    expect(run.x).toBeGreaterThan(pit.x + pit.width);
  });

  it('길의 체력이 한 칸 남았을 때 빠지면 쓰러진다', () => {
    const run = new Run(data);
    run.sim.roadHealth = 1;
    run.input.moveX = 1;
    run.until(5, () => run.count('pit-fall') > 0);
    expect(run.sim.roadHealth).toBe(0);
    expect(run.sim.hazards.collapsed).toBe(true);
  });
});

describe('플레이어 지도에 적는 것', () => {
  const door = { id: 'door', key: 'k', x: 30, y: 0, width: 0.3, height: 4.2 };
  const thorn = { id: 'thorn', x: 60, y: 0, width: 0.6, height: 4.2, health: 1, burnOnly: true };
  const base = room([ground(0, 80)]);
  const data: RoomData = {
    ...base,
    bounds: { ...base.bounds, right: 80 },
    keyDoors: [door],
    vineWalls: [thorn],
    backdrops: [
      { file: 'a', x: 0, y: -10, width: 20, height: 12 },
      { file: 'b', x: 20, y: -10, width: 20, height: 12 },
    ],
  };

  it('들어선 맵 그림과 화면쯤의 거리 안에 들어온 잠긴 문을 적고, 멀리 있는 덤불은 적지 않는다', () => {
    const run = new Run(data);
    run.step();
    expect(run.sim.state.mapSeen.pictures).toEqual(['a']);
    expect(run.sim.state.mapSeen.marks).toEqual([]);
    run.input.moveX = 1;
    run.until(8, () => run.x > 22);
    expect(run.sim.state.mapSeen.pictures).toEqual(['a', 'b']);
    expect(run.sim.state.mapSeen.marks).toEqual(['door']);
  });
});

describe('빈 걸음 재기', () => {
  const data: RoomData = {
    ...room([ground(0, 100)]),
    crates: [{ id: 'crate', x: 10, y: 0, size: 0.6 }],
    traps: [{ id: 'trap', x: 40, y: 0, width: 0.4, height: 0.9 }],
    // 길에서 5m 위의 곁 발판에 놓인 무기는 길의 할 일로 세지 않는다
    weapons: [{ kind: 'hidden', x: 25, y: -5 }],
  };
  const path: PacePoint[] = [
    { x: 2, y: 0, scene: 1 },
    { x: 50, y: 0, scene: 1, act: 'gap' },
    { x: 60, y: 0, scene: 2 },
  ];

  it('길 위의 것과 길의 점에 적힌 일을 길의 차례로 늘어놓는다', () => {
    expect(beatsAlong(data, path).map(({ kind, along }) => [kind, Math.round(along)])).toEqual([
      ['start', 0],
      ['crate', 8],
      ['trap', 38],
      ['gap', 48],
      ['end', 58],
    ]);
  });

  it('한 화면(12.8m)보다 긴 빈 걸음을 긴 차례로 찾는다', () => {
    const gaps = emptyStretches(data, path, 12.8);
    expect(gaps.map(({ from, to, length }) => [from.kind, to.kind, Math.round(length)])).toEqual([['crate', 'trap', 30]]);
  });

  it('높이 오르는 구간은 오르기로 센다', () => {
    const climb: PacePoint[] = [
      { x: 0, y: 0, scene: 1 },
      { x: 3, y: 0, scene: 1 },
      { x: 4, y: -2, scene: 1 },
      { x: 20, y: -2, scene: 1 },
    ];
    expect(beatsAlong(room([ground(0, 30)]), climb).map(({ kind }) => kind)).toEqual(['start', 'climb', 'end']);
  });
});
