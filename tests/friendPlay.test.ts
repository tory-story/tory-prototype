import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { HintMark } from '../src/sim/hints';
import { createInputState } from '../src/sim/inputState';
import type { SimEvent } from '../src/sim/simulation';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { LEARNED, PLAYED } from '../src/state/memory';

// #1에서 친구 인물과 놀며 걷기, 점프, 꼬리 공격을 익힌다(sim/friendPlay.ts, 2026-12-15 개발 담당 지적).
// 친구가 먼저 해 보이고 토리가 따라 할 때까지 기다리며, 키 그림은 한동안 따라 하지 않을 때만 뜬다.

beforeAll(async () => {
  await initPhysics();
});

const PLAY = GI_SECTION.lessons!.play!;
const FRIEND = GI_SECTION.talkers.find(({ id }) => id === PLAY.friend)!;
const SCARECROW = GI_SECTION.scarecrows!.find(({ id }) => id === PLAY.scarecrow)!;
const TORI_CRATE = GI_SECTION.crates!.find(({ id }) => id === PLAY.toriCrate)!;
const { friendPlay } = DEFAULTS;

class Run {
  readonly sim: Simulation;
  readonly input = createInputState();
  readonly events: SimEvent[] = [];

  constructor(initial: Partial<GameState> = {}) {
    this.sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', initial);
    if (!this.sim.skipToScene(1)) throw new Error('장면 1이 없다');
  }

  get x(): number {
    return this.sim.tori.position.x;
  }

  get friend() {
    return this.sim.friendPlay!;
  }

  get marks(): HintMark[] {
    return this.sim.hintMarks;
  }

  step(): void {
    this.sim.step(this.input);
    this.events.push(...this.sim.drainEvents());
    this.input.pressed = createInputState().pressed;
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

  walkTo(x: number, seconds = 8): boolean {
    this.input.moveX = x > this.x ? 1 : -1;
    const right = x > this.x;
    const done = this.until(seconds, () => (right ? this.x >= x : this.x <= x));
    this.input.moveX = 0;
    return done;
  }

  leap(): void {
    this.input.moveX = 1;
    this.input.pressed.jump = true;
    this.input.held.jump = true;
    this.wait(0.35);
    this.input.held.jump = false;
    this.until(2, () => this.sim.tori.grounded);
    this.input.moveX = 0;
  }

  /** 공격을 한 번 누르고 seconds만큼 기다린다 */
  attack(seconds = 0.25): void {
    this.input.pressed.attack = true;
    this.wait(seconds);
  }
}

describe('#1 친구와 놀기의 자리', () => {
  it('친구는 시작 자리 바로 앞에서 토리를 보고, 상자와 허수아비와 몬스터 구역이 차례로 놓였다', () => {
    const entry = GI_SECTION.scenes!.find(({ number }) => number === 1)!.entry;
    expect(FRIEND.x - entry.x).toBeGreaterThan(0.6);
    expect(FRIEND.x).toBeLessThan(PLAY.wall.left);
    expect(PLAY.callX).toBeGreaterThan(PLAY.wall.right);
    const demo = GI_SECTION.crates!.find(({ id }) => id === PLAY.demoCrate)!;
    expect(demo.x).toBeGreaterThan(PLAY.callX);
    expect(TORI_CRATE.x).toBeGreaterThan(demo.x);
    expect(PLAY.crateWatchX).toBeGreaterThan(TORI_CRATE.x);
    expect(SCARECROW.x).toBeGreaterThan(PLAY.crateWatchX);
    expect(PLAY.scarecrowDemoX).toBeLessThan(SCARECROW.x);
    expect(PLAY.scarecrowWatchX).toBeLessThan(PLAY.scarecrowDemoX);
    // 허수아비를 왼쪽에서 치는 토리가 몬스터의 알아보는 거리 밖이다
    for (const id of PLAY.foes) {
      const foe = GI_SECTION.guards!.find((guard) => guard.id === id)!;
      expect(foe.zone![0] - (SCARECROW.x - 0.75)).toBeGreaterThan(friendPlay.foeSight);
    }
  });
});

describe('#1 친구와 놀기', () => {
  it('처음에는 서서 말을 걸 수 있고, 토리가 움직이면 앞서 달려 돌담을 뛰어넘은 뒤 돌아서서 부른다', () => {
    const run = new Run();
    run.wait(0.5);
    expect(run.friend.stage).toBe('start');
    // 다가가면 친구가 달려 나가기 전에 말을 걸 수 있다
    run.input.moveX = 1;
    expect(run.until(2, () => run.sim.nearTalker?.id === FRIEND.id)).toBe(true);
    expect(run.friend.stage).toBe('start');
    let lowest = Infinity;
    const found = run.until(6, () => {
      const { x, y } = run.friend.position;
      // 친구의 발은 돌담 위를 지나는 동안 돌담 윗면보다 높다
      if (x >= PLAY.wall.left && x <= PLAY.wall.right) lowest = Math.min(lowest, PLAY.wall.top - y);
      return run.friend.stage === 'call';
    });
    expect(found).toBe(true);
    run.wait(0.1);
    expect(lowest).toBeGreaterThan(0.05);
    expect(run.friend.position.x).toBeCloseTo(PLAY.callX, 1);
    expect(run.friend.facing).toBe(-1);
    // 달리는 동안과 부르는 동안에는 말을 걸 수 없다
    expect(run.sim.nearTalker).toBeNull();
  });

  it('돌담 앞에서 따라 하지 않으면 한동안 뒤에 점프 키가 뜨고, 넘으면 친구가 반긴 뒤 상자 하나를 깨 보인다', () => {
    const run = new Run();
    run.wait(0.3);
    run.walkTo(PLAY.wall.left - 1);
    run.until(5, () => run.friend.stage === 'call');
    // 해 보인 바로 뒤에는 키 그림이 없다
    expect(run.marks.filter(({ keys }) => keys.includes('jump'))).toEqual([]);
    run.wait(friendPlay.hintSeconds + 0.1);
    expect(run.marks).toContainEqual({ keys: ['jump'], at: { kind: 'tori' } });
    run.leap();
    expect(run.x).toBeGreaterThan(PLAY.wall.right);
    expect(run.until(1, () => run.friend.pose === 'cheer')).toBe(true);
    expect(run.until(friendPlay.cheerSeconds + friendPlay.swingSeconds + 0.5, () => run.events.includes('crate-break'))).toBe(true);
    expect(run.sim.breakables.crates.find(({ data }) => data.id === PLAY.demoCrate)?.broken).toBe(true);
    expect(run.sim.breakables.crates.find(({ data }) => data.id === PLAY.toriCrate)?.broken).toBe(false);
    // 상자를 깨 보였지만 토리가 깬 것이 아니라 꼬리 공격은 아직 배우지 않았다
    expect(run.sim.state.memory[LEARNED.attack]).toBeUndefined();
    expect(run.until(3, () => run.friend.stage === 'crate' && Math.abs(run.friend.position.x - PLAY.crateWatchX) < 0.05)).toBe(true);
  });

  it('토리가 남은 상자를 깨면 반기고 허수아비를 1타와 2타로 쳐 보인 뒤 물러나고, 토리가 이어 치면 몬스터 쪽을 본다', () => {
    const run = new Run();
    run.wait(0.3);
    run.walkTo(PLAY.wall.left - 1);
    run.leap();
    run.until(4, () => run.friend.stage === 'crate');
    // 남은 상자 앞에서 가만히 있으면 한동안 뒤에 그 상자 위에 공격 키가 뜬다
    run.walkTo(TORI_CRATE.x - 0.9);
    run.wait(friendPlay.hintSeconds + 0.1);
    expect(run.marks).toContainEqual({ keys: ['attack'], at: { kind: 'above', x: TORI_CRATE.x, y: TORI_CRATE.y - TORI_CRATE.size } });
    run.attack(0.8);
    expect(run.sim.state.memory[LEARNED.attack]).toBe(true);
    expect(run.until(friendPlay.cheerSeconds + 3, () => run.friend.stage === 'demoScarecrow')).toBe(true);
    // 친구가 허수아비를 두 번 친다. 허수아비가 크게 휘청이지만 쓰러지지 않고, 토리가 친 것이 아니라 세지 않는다
    let widest = 0;
    run.until(3, () => {
      widest = Math.max(widest, Math.abs(run.sim.scarecrows[0].angle));
      return run.friend.stage === 'scarecrow';
    });
    expect(widest).toBeGreaterThan((15 * Math.PI) / 180);
    expect(run.sim.scarecrows[0].hits).toBe(0);
    run.wait(1);
    expect(run.friend.position.x).toBeCloseTo(PLAY.scarecrowWatchX, 1);
    // 토리가 허수아비 앞에서 1타 뒤 0.3초에 다시 눌러 2타까지 잇는다
    run.walkTo(SCARECROW.x - 0.75);
    run.attack(0.3);
    run.attack(1.2);
    expect(run.sim.scarecrows[0].comboLanded).toBe(true);
    expect(run.until(friendPlay.cheerSeconds + 0.5, () => run.friend.stage === 'foes')).toBe(true);
    // 허수아비를 치는 동안 몬스터는 토리를 알아보지 못해 구역 왼쪽 끝을 넘지 않았다
    for (const guard of run.sim.guards.list) expect(guard.phase).toBe('idle');
  });

  it('몬스터 둘이 쓰러지면 친구가 반긴 뒤 #2 쪽으로 달려 나가 사라지고, 떠난 것은 회귀해도 남는다', () => {
    const run = new Run({ memory: { [LEARNED.attack]: true } });
    run.wait(0.3);
    run.walkTo(PLAY.wall.left - 1);
    run.leap();
    run.walkTo(SCARECROW.x - 0.75);
    run.attack(0.3);
    run.attack(1.2);
    run.until(6, () => run.friend.stage === 'foes');
    expect(run.friend.stage).toBe('foes');
    run.sim.state.guardsDown.push(...PLAY.foes);
    expect(run.until(friendPlay.cheerSeconds + 0.2, () => run.friend.stage === 'leave')).toBe(true);
    expect(run.sim.state.memory[PLAYED.friendLeft]).toBe(true);
    expect(run.until(6, () => run.friend.stage === 'gone')).toBe(true);
    expect(run.friend.alpha).toBe(0);
    // 회귀해 방을 다시 만들어도 나오지 않는다(장면 건너뛰기는 상태를 그 장면에 걸어서 온 때로 바꾸므로 쓰지 않는다)
    const again = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', { memory: { ...run.sim.state.memory } });
    again.enterRoom(GI_SECTION, { x: FRIEND.x, y: FRIEND.y - 0.5 });
    again.step(createInputState());
    expect(again.friendPlay!.present).toBe(false);
    expect(again.nearTalker).toBeNull();
  });

  it('토리가 몬스터 구역 너머로 앞서 가면 친구는 기다리지 않고 떠난다', () => {
    const run = new Run();
    run.wait(0.3);
    run.walkTo(PLAY.wall.left - 1);
    run.leap();
    run.sim.enterRoom(GI_SECTION, { x: PLAY.passX + 0.5, y: run.sim.tori.position.y });
    run.until(10, () => run.friend.stage === 'leave' || run.friend.stage === 'gone');
    expect(['leave', 'gone']).toContain(run.friend.stage);
  });

  it('친구 놀이를 끄면 친구는 처음 자리에 서 있기만 하고 키 그림도 뜨지 않는다', () => {
    const config = cloneConfig(DEFAULTS);
    config.friendPlay.enabled = false;
    const sim = new Simulation(config, GI_SECTION, 'B', {});
    sim.skipToScene(1);
    const input = createInputState();
    input.moveX = 1;
    for (let i = 0; i < 120; i += 1) sim.step(input);
    expect(sim.friendPlay!.stage).toBe('start');
    expect(sim.friendPlay!.position.x).toBeCloseTo(FRIEND.x, 3);
  });
});
