import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import { hostOf, laidOutWeapons } from '../src/sim/weapons';
import { Duelist } from './duelist';
import { ARRIVED, BOSS } from './bossRun';

beforeAll(() => initPhysics());

/**
 * 보스전에 가져갈 무기 고르기(2026-12-15 팀 회의, 새 계획 8.2의 #10). 경기 진행자에게 말을 걸면 지닌 무기를 윗단에 내려놓고,
 * 둘을 E로 골라 집으면 문이 열린다. 보스전이 시작되면 고른 둘이 위에서 떨어져 꼬리에 붙고, 바꾸기 키로 둘 사이를 바꾼다.
 */
const HOST = hostOf(GI_SECTION)!;
const ALL = ['hidden', 'heavy', 'cutter'];
/** #10 입구에 온 상태에서 진행자에게 아직 말을 걸지 않았다 */
const BEFORE_HOST = { ...ARRIVED, talkedTo: ['scene-4-boss'], weaponsHeld: ALL, weapon: 'cutter' };

function atHost(held = ALL): Duelist {
  const run = new Duelist('B', { ...GI_SECTION, spawn: { x: HOST.x - 0.6, y: HOST.y - 0.5 } }, {}, { ...BEFORE_HOST, weaponsHeld: held });
  run.seconds(0.3);
  return run;
}

/** 진행자에게 말을 걸고 대사를 닫는다 */
function greet(run: Duelist): Duelist {
  run.pressE();
  expect(run.sim.dialogue).not.toBeNull();
  return run.closeLines();
}

/** 내려놓은 무기 앞으로 옮겨 E로 집는다 */
function pick(run: Duelist, kind: string): void {
  const item = laidOutWeapons(run.sim.roomData, run.sim.state, DEFAULTS).find((each) => each.kind === kind);
  if (!item) throw new Error(`${kind}가 놓여 있지 않다`);
  run.sim.enterRoom(run.sim.roomData, { x: item.x, y: item.y - 0.5 });
  run.seconds(0.3);
  expect(run.sim.nearWeapon?.kind).toBe(kind);
  run.pressE();
}

describe('보스전에 가져갈 무기 고르기', () => {
  it('진행자에게 말을 걸면 지닌 셋을 내려놓아 맨꼬리가 되고, 둘을 고를 때까지 문이 닫혀 있다', () => {
    const run = greet(atHost());
    expect(run.sim.state.weapon).toBeNull();
    expect(run.sim.tori.weapon.id).toBeNull();
    expect(laidOutWeapons(run.sim.roomData, run.sim.state, DEFAULTS).map(({ kind }) => kind)).toEqual(ALL);
    const door = run.sim.talkers.find(({ id }) => id === HOST.id)!;
    expect(door.doorClosed).toBe(true);
    pick(run, 'heavy');
    expect(run.sim.state.bossPicks).toEqual(['heavy']);
    expect(run.sim.talkers.find(({ id }) => id === HOST.id)!.doorClosed).toBe(true);
    pick(run, 'cutter');
    expect(run.sim.state.bossPicks).toEqual(['heavy', 'cutter']);
    expect(run.sim.talkers.find(({ id }) => id === HOST.id)!.doorClosed).toBe(false);
    // 다 고르면 늘어놓은 무기가 사라진다
    expect(laidOutWeapons(run.sim.roomData, run.sim.state, DEFAULTS)).toEqual([]);
  });

  it('지닌 무기가 둘 이하이면 고르지 않고 모두 가져가며 문이 바로 열린다', () => {
    const run = greet(atHost(['hidden', 'cutter']));
    expect(run.sim.state.bossPicks).toEqual(['hidden', 'cutter']);
    expect(run.sim.talkers.find(({ id }) => id === HOST.id)!.doorClosed).toBe(false);
  });

  it('보스전이 시작되면 고른 둘이 떨어져 붙고, 바꾸기 키로 둘 사이만 바꾼다', () => {
    const room = { ...GI_SECTION, duels: [BOSS], spawn: { x: BOSS.startX + 0.5, y: BOSS.floorY - 0.5 } };
    const run = new Duelist('B', room, {}, { ...ARRIVED, weaponsHeld: ALL, weapon: null, bossPicks: ['hidden', 'heavy'] });
    run.seconds(DEFAULTS.duel.startSeconds / 2);
    run.closeIntro().until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
    // 떨어지는 동안은 맨꼬리이고 바꿀 수 없다
    expect(run.sim.droppingWeapons.length + (run.sim.state.weapon === null ? 0 : 1)).toBeGreaterThan(0);
    run.until(() => run.sim.state.weapon !== null, DEFAULTS.weapon.dropSeconds + 2);
    expect(run.sim.state.weapon).toBe('hidden');
    expect(run.events).toContain('weapon-drop');
    expect(run.sim.canSwap).toBe(true);
    const order: (string | null)[] = [];
    for (let i = 0; i < 3; i += 1) {
      run.input.pressed.swap = true;
      run.seconds(0.05);
      order.push(run.sim.state.weapon);
    }
    // 고르지 않은 덩굴을 끊는 무기는 들지 않는다
    expect(order).toEqual(['heavy', 'hidden', 'heavy']);
  });
});
