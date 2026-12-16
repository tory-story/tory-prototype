import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { ParamValue } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { boxOverlaps } from '../src/sim/opponent';
import { Vine } from '../src/sim/vines';
import { ground, room } from './testRooms';
import { Duelist, duelRoom, faceToFace, NO_FREEZE } from './duelist';
import type { GameState } from '../src/state/gameState';
import type { RoomData } from '../src/rooms/rooms';

/** 잔상을 골라 돌아가는 회귀(sim/recall.ts, PLAN 6절). 쓰러질 타가 닿기 직전에 세상이 멈추고, 고른 때의 자리와 체력으로 토리만 돌아간다. */

beforeAll(initPhysics);

const RECALL = { ...NO_FREEZE, 'recall.enabled': true };
/** 상대가 거리만 재게 한다. duelist의 PASSIVE(20초)는 30초 전까지 보는 이 테스트보다 짧다 */
const STILL = { 'foe1.measureMinSeconds': 500, 'foe1.measureMaxSeconds': 500 };
const { recall } = DEFAULTS;
const SECTIONS = DEFAULTS.tail.sections;

/** 상대가 가만히 있는 싸움. 토리는 상대에게서 떨어져 선다 */
function quietFight(config: Record<string, ParamValue> = {}, initial: Partial<GameState> = {}, data: RoomData = duelRoom({ spawnX: 12, opponentX: 28 })): Duelist {
  return new Duelist('B', data, { ...RECALL, ...STILL, ...config }, initial).until(() => false, 0.1);
}

/** 토리에게 타를 하나 넣는다. 체력보다 큰 타면 위기가 열린다 */
const strike = (run: Duelist, damage = 9999): void => run.duel['hurtTori'](run.sim.tori, damage, 1, 0, 0);

/** 걸어 다니며 seconds초를 보내고 스텝마다의 자리를 준다. 4초마다 방향을 바꾸고, 체력은 시각에 따라 healthAt이 정한다 */
function wander(run: Duelist, seconds: number, healthAt: (time: number) => number = () => run.duel.toriMaxHealth): { x: number; health: number; facing: number }[] {
  const trail: { x: number; health: number; facing: number }[] = [];
  run.seconds(seconds, (time) => {
    run.input.moveX = Math.floor(time / 4) % 2 === 0 ? -1 : 1;
    run.duel.toriHealth = healthAt(time);
    trail.push({ x: run.center.x, health: run.duel.toriHealth, facing: run.sim.tori.facing });
  });
  run.input.moveX = 0;
  // 위에서는 스텝을 보내기 전에 적었다. 마지막 스텝이 끝난 자리까지 넣고 처음 자리를 뺀다
  trail.push({ x: run.center.x, health: run.duel.toriHealth, facing: run.sim.tori.facing });
  return trail.slice(1);
}

/** 위기가 열린 뒤 키를 받을 때까지 기다린다 */
const settle = (run: Duelist): Duelist => run.seconds(recall.lockSeconds + FIXED_DT);

function press(run: Duelist, side: -1 | 1): void {
  run.input.moveX = side;
  run.seconds(FIXED_DT);
  run.input.moveX = 0;
  run.seconds(FIXED_DT);
}

/** 고른 잔상으로 돌아간 다음 스텝까지 돌린다 */
function goBack(run: Duelist): Duelist {
  run.pressE();
  expect(run.sim.recall.phase).toBe('returning');
  return run.until(() => !run.sim.recall.active, 3);
}

describe('위기', () => {
  it('맞으면 쓰러질 타가 닿기 직전에 열리고, 체력은 깎이지 않는다', () => {
    const run = new Duelist('B', faceToFace(0.8), { ...RECALL, 'duel.toriHealth': 5 });
    run.until(() => run.sim.recall.active, 10);
    expect(run.sim.recall.phase).toBe('choosing');
    expect(run.events).toContain('recall-open');
    expect(run.events).not.toContain('tori-hurt');
    expect(run.duel.toriHealth).toBe(run.duel.toriMaxHealth);
    expect(run.duel.phase).toBe('fighting');
    expect(run.sim.state.lights).toBe(SECTIONS);
  });

  it('쓰러지지 않을 타에는 열리지 않는다', () => {
    const run = quietFight();
    strike(run, 10);
    expect(run.sim.recall.active).toBe(false);
    expect(run.duel.toriHealth).toBe(run.duel.toriMaxHealth - 10);
  });

  it('켜진 꼬리 불빛이 없으면 열리지 않고 그대로 쓰러져 recall.downSeconds 뒤에 탈락한다', () => {
    const run = quietFight({}, { lights: 0, rewinds: 3 });
    strike(run);
    expect(run.sim.recall.active).toBe(false);
    run.until(() => run.duel.phase === 'downed', 1);
    run.seconds(recall.downSeconds + 0.1);
    expect(run.sim.eliminated).toBe(true);
  });

  it('고르는 동안 세상은 거의 멈추고, 다가오던 것은 아주 조금만 나아간다', () => {
    const run = quietFight({}, { memory: { recalled: true } });
    wander(run, 12);
    const before = run.sim.stepCount;
    strike(run);
    run.seconds(recall.chooseSeconds - 0.1);
    expect(run.sim.recall.phase).toBe('choosing');
    const steps = run.sim.stepCount - before;
    expect(steps).toBeGreaterThanOrEqual(1);
    expect(steps * FIXED_DT).toBeLessThanOrEqual(recall.chooseSeconds * recall.slow + FIXED_DT);
  });

  it('5초 안에 고르지 않으면 세상이 다시 흐르고, 그 타가 들어오면 쓰러져 탈락한다', () => {
    const run = new Duelist('B', faceToFace(0.8), { ...RECALL, 'duel.toriHealth': 5 }, { memory: { recalled: true } });
    run.until(() => run.sim.recall.active, 10);
    run.seconds(recall.chooseSeconds + 0.05);
    expect(run.events).toContain('recall-lapse');
    run.until(() => run.duel.phase === 'downed', 1);
    expect(run.duel.phase).toBe('downed');
    run.seconds(recall.downSeconds + 0.1);
    expect(run.sim.eliminated).toBe(true);
    expect(run.sim.state).toMatchObject({ lights: SECTIONS, rewinds: 0 });
  });

  it('흘려보낸 타가 빗나가면 꼬리 불빛이 줄지 않고 싸움이 이어진다', () => {
    const run = quietFight({}, { memory: { recalled: true } });
    strike(run);
    run.seconds(recall.chooseSeconds + 1);
    expect(run.events).toContain('recall-lapse');
    expect(run.duel.phase).toBe('fighting');
    expect(run.sim.state).toMatchObject({ lights: SECTIONS, rewinds: 0 });
    // 잠시 뒤에는 위기가 다시 열린다
    strike(run);
    expect(run.sim.recall.active).toBe(true);
  });

  it('맨 처음 위기에서는 시간을 재지 않고 고를 때까지 기다린다', () => {
    const run = quietFight();
    wander(run, 12);
    strike(run);
    run.seconds(recall.chooseSeconds * 4);
    expect(run.sim.recall.phase).toBe('choosing');
    expect(run.sim.recall.patient).toBe(true);
    goBack(run);
    // 한 번 해 본 다음부터는 시간을 잰다
    run.seconds(recall.safeSeconds + 0.1);
    strike(run);
    expect(run.sim.recall.patient).toBe(false);
  });
});

describe('닿기 직전에 멈추기(sim/foresee.ts)', () => {
  /** 상대의 첫 공격에 쓰러질 체력으로 마주 선다 */
  const doomed = (config: Record<string, ParamValue> = {}): Duelist => new Duelist('B', faceToFace(0.8), { ...RECALL, 'duel.toriHealth': 5, ...config }, { memory: { recalled: true } });
  /** 상대의 공격 판정이 토리에게 닿아 있는지 */
  const touching = ({ duel, sim }: Duelist): boolean => {
    const box = duel.opponent.hitBox;
    return box !== null && sim.tori.colliders.some((collider) => boxOverlaps(collider, box));
  };

  it('상대의 판정이 토리에게 닿기 전에 멈추고, 그대로 두면 닿는다', () => {
    const run = doomed();
    run.until(() => run.sim.recall.active, 10);
    expect(touching(run)).toBe(false);
    const before = run.sim.stepCount;
    run.until(() => run.duel.phase === 'downed', recall.chooseSeconds + 1);
    expect(run.events).toContain('recall-lapse');
    expect(run.duel.phase).toBe('downed');
    expect((run.sim.stepCount - before) * FIXED_DT).toBeLessThanOrEqual(recall.leadSeconds + 3 * FIXED_DT);
  });

  it('미리 보지 않게 하면 닿는 순간에 멈춘다', () => {
    const run = doomed({ 'recall.leadSeconds': 0 });
    run.until(() => run.sim.recall.active, 10);
    expect(touching(run)).toBe(true);
    expect(run.events).not.toContain('tori-hurt');
  });

  it('그 타에 쓰러지지 않으면 미리 멈추지도 않는다', () => {
    const run = doomed({ 'duel.toriHealth': 500 });
    run.until(() => run.events.includes('tori-hurt'), 10);
    expect(run.events).toContain('tori-hurt');
    expect(run.events).not.toContain('recall-open');
  });

  it('날아오는 덩굴도 닿기 전에 멈추고, 비껴가는 덩굴에는 멈추지 않는다', () => {
    const shoot = (lift: number): Duelist => {
      // 싸움이 시작되기 전에는 날아가는 것을 치운다
      const run = quietFight({ 'duel.toriHealth': 5 });
      run.until(() => run.duel.phase === 'fighting', 5);
      const { x, y } = run.center;
      run.duel.vines.push(new Vine(x + 3, y - lift, -1));
      return run.until(() => run.sim.recall.active, 2);
    };
    const hit = shoot(0);
    expect(hit.events).toContain('recall-open');
    expect(hit.duel.vines).toHaveLength(1);
    const { bossVine } = hit.sim['config'];
    expect(hit.sim.tori.colliders.some((collider) => boxOverlaps(collider, hit.duel.vines[0].box(bossVine)))).toBe(false);
    expect(shoot(2.5).events).not.toContain('recall-open');
  });
});

describe('잔상', () => {
  it('10초, 20초, 30초 전의 자리와 체력이고, 왼쪽은 더 먼 때로 오른쪽은 가까운 때로 간다', () => {
    const run = quietFight();
    const trail = wander(run, 40, (time) => 100 - Math.floor(time));
    strike(run);
    const { echoes } = run.sim.recall;
    expect(echoes.map(({ slot }) => slot)).toEqual([0, 1, 2]);
    echoes.forEach((echo, i) => {
      const past = trail[trail.length - 1 - Math.round([recall.nearSeconds, recall.middleSeconds, recall.farSeconds][i] / FIXED_DT)];
      expect(echo.at.x).toBeCloseTo(past.x, 1);
      expect(Math.abs(echo.health - past.health)).toBeLessThanOrEqual(1);
    });
    settle(run);
    press(run, -1);
    press(run, -1);
    press(run, -1);
    expect(run.sim.recall.selected).toBe(2);
    press(run, 1);
    expect(run.sim.recall.selected).toBe(1);
  });

  it('위기가 열리기 전부터 누르고 있던 이동 키와 막 열렸을 때 누른 E는 받지 않는다', () => {
    const run = quietFight();
    wander(run, 25);
    run.input.moveX = -1;
    run.seconds(0.2);
    strike(run);
    run.pressE();
    run.seconds(1);
    expect(run.sim.recall).toMatchObject({ phase: 'choosing', selected: 0 });
    run.input.moveX = 0;
    run.seconds(FIXED_DT);
    press(run, -1);
    expect(run.sim.recall.selected).toBe(1);
  });

  it('싸움이 시작되기 전으로는 가지 않고, 같은 때를 가리키는 잔상은 하나만 남는다', () => {
    const run = quietFight();
    wander(run, 5);
    strike(run);
    expect(run.sim.recall.echoes.map(({ slot, index }) => [slot, index])).toEqual([[0, 0]]);
  });

  it('공중이던 순간이면 그 앞에 마지막으로 디딘 자리에 선다', () => {
    const run = quietFight();
    run.seconds(1);
    run.input.pressed.jump = true;
    run.input.held.jump = true;
    run.seconds(0.3);
    expect(run.sim.tori.grounded).toBe(false);
    const height = run.center.y;
    run.seconds(recall.nearSeconds);
    run.input.held.jump = false;
    strike(run);
    const [echo] = run.sim.recall.echoes;
    expect(echo.at.y).toBeGreaterThan(height + 0.3);
    expect(echo.at.y).toBeCloseTo(run.center.y, 2);
  });
});

describe('돌아가기', () => {
  it('토리만 그때의 자리, 쪽, 체력으로 돌아가고 상대와 방은 지금 그대로다', () => {
    const run = quietFight();
    wander(run, 25, (time) => 100 - 3 * Math.floor(time));
    run.foe.health = 33;
    const generation = run.sim.generation;
    const foeX = run.foe.x;
    strike(run);
    settle(run);
    press(run, -1);
    const echo = run.sim.recall.echo;
    expect(echo?.slot).toBe(1);
    run.pressE();
    expect(run.sim.state).toMatchObject({ lights: SECTIONS - 1, echoesUsed: [1] });
    run.until(() => !run.sim.recall.active, 3);
    expect(run.events).toContain('recall-arrive');
    expect(run.sim.tori.facing).toBe(echo?.facing);
    expect(run.duel.toriHealth).toBe(echo?.health);
    expect(run.sim.state).toMatchObject({ rewinds: 1, lights: SECTIONS - 1 });
    expect(run.sim.generation).toBe(generation);
    expect(run.foe.health).toBe(33);
    expect(Math.abs(run.foe.x - foeX)).toBeLessThan(0.2);
    expect(run.duel.phase).toBe('fighting');
    run.seconds(0.5);
    expect(run.center.x).toBeCloseTo(echo?.at.x ?? Number.NaN, 2);
    expect(run.center.y).toBeCloseTo(echo?.at.y ?? Number.NaN, 2);
    expect(run.sim.tori.grounded).toBe(true);
  });

  it('돌아온 뒤 recall.safeSeconds 동안은 다치지 않는다', () => {
    const run = quietFight();
    wander(run, 12);
    strike(run);
    settle(run);
    goBack(run);
    const { toriHealth } = run.duel;
    run.seconds(recall.safeSeconds - 0.1);
    strike(run, 10);
    expect(run.duel.toriHealth).toBe(toriHealth);
    run.seconds(0.2);
    strike(run, 10);
    expect(run.duel.toriHealth).toBe(toriHealth - 10);
  });

  it('쓴 잔상은 다시 나오지 않고, 다음 위기의 10초 전은 토리가 실제로 겪은 10초 전이다', () => {
    const run = quietFight();
    wander(run, 40, (time) => 100 - Math.floor(time));
    strike(run);
    settle(run);
    goBack(run);
    // 30초 때로 돌아왔다. 기록도 거기서 이어진다
    expect(run.sim.recall.now * FIXED_DT).toBeCloseTo(30, 0);
    run.seconds(5);
    // 돌아오며 빈 꼬리 게이지를 쳐서 다시 채운 셈이다
    run.sim.state.gauge = 1;
    strike(run);
    expect(run.sim.recall.echoes.map(({ slot }) => slot)).toEqual([1, 2]);
    expect(run.sim.recall.echoes[0].index * FIXED_DT).toBeCloseTo(15, 0);
  });

  it('잔상마다 한 번씩만 쓰기를 끄면 쓴 거리도 다시 나온다', () => {
    const run = quietFight({ 'recall.oncePerGhost': false }, { echoesUsed: [0, 1], lights: 1, rewinds: 2 });
    wander(run, 35);
    strike(run);
    expect(run.sim.recall.echoes.map(({ slot }) => slot)).toEqual([0, 1, 2]);
  });

  it('돌아오면 꼬리 게이지가 비고, 다시 채우기 전의 위기는 열리지 않는다', () => {
    const run = quietFight();
    wander(run, 40);
    strike(run);
    settle(run);
    goBack(run);
    expect(run.sim.state).toMatchObject({ lights: SECTIONS - 1, gauge: 0 });
    run.seconds(recall.safeSeconds + 1);
    strike(run);
    expect(run.sim.recall.active).toBe(false);
  });

  it('게이지를 채우면 세 번까지 돌아갈 수 있고, 네 번째 위기는 열리지 않는다', () => {
    const run = quietFight();
    wander(run, 60);
    for (let i = 0; i < SECTIONS; i += 1) {
      strike(run);
      expect(run.sim.recall.active, `${i + 1}번째`).toBe(true);
      settle(run);
      goBack(run);
      run.seconds(recall.safeSeconds + 1);
      run.sim.state.gauge = 1;
    }
    expect(run.sim.state).toMatchObject({ lights: 0, rewinds: SECTIONS });
    strike(run);
    expect(run.sim.recall.active).toBe(false);
  });

  it('쏜살같이 되감기지 않게 먼 때일수록 오래 되감는다', () => {
    const seconds = (side: number): number => {
      const run = quietFight();
      wander(run, 40);
      strike(run);
      settle(run);
      for (let i = 0; i < side; i += 1) press(run, -1);
      run.pressE();
      const from = run.events.length;
      let steps = 0;
      while (run.sim.recall.active && steps < 300) {
        run.seconds(FIXED_DT);
        steps += 1;
      }
      expect(run.events.slice(from)).toContain('recall-arrive');
      return steps * FIXED_DT;
    };
    expect(seconds(0)).toBeCloseTo(recall.returnSeconds, 1);
    expect(seconds(2)).toBeCloseTo(recall.returnSeconds * Math.sqrt(3), 1);
  });

  it('디딘 발판이 그사이 사라졌으면 아래 바닥에 선다', () => {
    const run = quietFight({}, {}, duelRoom({ spawnX: 12, opponentX: 28 }));
    run.seconds(11);
    strike(run);
    const floor = run.sim.recall.echoes[0].at.y;
    // 잔상의 자리보다 2m 위에서 물어도 바닥에 닿은 자리를 준다
    expect(run.sim.tori.landing({ x: 12, y: floor - 2 }).y).toBeCloseTo(floor, 2);
  });
});

describe('설정을 끄면', () => {
  it('예전처럼 쓰러지고, 기록은 남지만 위기는 열리지 않는다', () => {
    const run = quietFight({ 'recall.enabled': false });
    wander(run, 12);
    strike(run);
    run.until(() => run.duel.phase === 'downed', 1);
    expect(run.duel.phase).toBe('downed');
    expect(run.events).not.toContain('recall-open');
  });

  it('싸움이 없는 방에서는 기록하지 않는다', () => {
    const run = new Duelist('B', { ...room([ground(0, 20)]), spawn: { x: 5, y: -0.5 } }, RECALL).seconds(2);
    expect(run.sim.recall.now).toBe(-1);
  });
});
