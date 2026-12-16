import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import { takeCheckpoint } from '../src/state/checkpoints';
import { createGameState } from '../src/state/gameState';
import { rewindState } from '../src/state/rewind';
import { groundWeapons } from '../src/sim/weapons';
import { Duelist, mashE, OLD_REWIND } from './duelist';

beforeAll(() => initPhysics());

/**
 * 회귀해도 무기를 잃지 않는다(2026-12-16 개발 담당, 새 계획 6.1). 전에는 방금 전투에서 가장 많이 맞힌 무기를 잃었다(옛 계획 11.10).
 * 보스전에서 쓰러져 접수 전으로 돌아가는 것은 tests/bossPicks.test.ts에 있다.
 */
const ALL = ['hidden', 'heavy', 'cutter'];

describe('회귀해도 무기가 그대로 남는다', () => {
  it('지닌 무기와 든 무기가 그대로이고, 몇 번을 회귀해도 같다', () => {
    const state = createGameState({ weapon: 'heavy', weaponsHeld: ALL });
    const checkpoint = takeCheckpoint(state);
    for (const rewinds of [1, 2, 3]) {
      rewindState(state, checkpoint);
      expect(state).toMatchObject({ rewinds, weapon: 'heavy', weaponsHeld: ALL });
    }
  });

  it('저장한 뒤에 집은 무기도 남아, 놓였던 자리에 다시 놓이지 않는다', () => {
    const state = createGameState();
    const checkpoint = takeCheckpoint(state);
    Object.assign(state, { weapon: 'heavy', weaponsHeld: ['heavy'] });
    rewindState(state, checkpoint);
    expect(state).toMatchObject({ weapon: 'heavy', weaponsHeld: ['heavy'] });
    expect(groundWeapons(GI_SECTION, state).map(({ kind }) => kind)).not.toContain('heavy');
  });

  it('무기를 맡겨 맨꼬리일 때 회귀하면 지닌 꼬리 무기 가운데 처음 집은 것을 들고, 독니뿐이거나 지닌 것이 없으면 맨꼬리다', () => {
    const state = createGameState({ weapon: null, weaponsHeld: ALL });
    rewindState(state, takeCheckpoint(state));
    expect(state.weapon).toBe('heavy');
    for (const weaponsHeld of [['hidden'], []]) {
      const bare = createGameState({ weaponsHeld });
      rewindState(bare, takeCheckpoint(bare));
      expect(bare).toMatchObject({ weapon: null, weaponsHeld });
    }
  });

  it('예전 회귀: 첫 전투에서 불 무기로 싸우다 쓰러져 회귀해도 그 무기를 들고 일어난다', () => {
    const [duel] = GI_SECTION.duels;
    const room: RoomData = { ...GI_SECTION, spawn: { x: duel.startX + 0.5, y: duel.floorY - 0.5 } };
    // 상대의 체력을 크게 해 이기지 않게 하고, 토리는 어느 공격에든 세 대 맞으면 쓰러지게 한다(싸움의 세기를 바꿔도 이 테스트는 그대로다)
    const settings = { ...OLD_REWIND, 'duel.toriHealth': 30, 'foe1.maxHealth': 100000, 'foe1Dash.damage': 10, 'foe1Shove.damage': 10, 'foe1Slam.damage': 10, 'foe1Wave.damage': 10 };
    const lights = DEFAULTS.tail.sections - 1;
    const run = new Duelist('B', room, settings, { checkpoints: [2, 7], talkedTo: ['scene-4-boss'], rewinds: 1, lights, weapon: 'heavy', weaponsHeld: ['hidden', 'heavy'] });
    run.closeIntro().until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
    for (let i = 0; i < Math.round(60 / FIXED_DT) && run.duel.phase === 'fighting'; i += 1) {
      const gap = run.foe.gapTo(run.center.x, DEFAULTS.torso.length / 2);
      run.input.moveX = gap <= 0.5 ? 0 : Math.sign(run.foe.x - run.center.x);
      run.input.pressed.attack = i % 6 === 0;
      run.seconds(FIXED_DT);
    }
    run.input.moveX = 0;
    expect(run.duel.phase).toBe('downed');
    expect(run.foe.struck).toBeGreaterThan(0);
    run.seconds(2.5, mashE(run));
    expect(run.events).toContain('cut');
    run.until(() => !run.sim.rewinding && !run.sim.waking, 10);
    expect(run.sim.state).toMatchObject({ rewinds: 2, weapon: 'heavy', weaponsHeld: ['hidden', 'heavy'] });
    expect(run.sim.tori.weapon.id).toBe('heavy');
  });
});
