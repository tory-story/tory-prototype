import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { WeaponId } from '../src/config/weapons';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION, THORN_4 } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import { takeCheckpoint } from '../src/state/checkpoints';
import { createGameState } from '../src/state/gameState';
import type { GameState } from '../src/state/gameState';
import { mostUsedWeapon, rewindState } from '../src/state/rewind';
import { countWeaponHits, groundWeapons, reachableWeapon } from '../src/sim/weapons';
import { Duelist, mashE } from './duelist';

beforeAll(() => initPhysics());

/**
 * 회귀하면 방금 전투에서 가장 많이 맞힌 무기를 잃는다(PLAN 11.10의 [제안], 설정의 weapon.loseMostUsed).
 * 맞힌 횟수는 무기마다 세고 맨꼬리는 세지 않는다. 잃은 무기는 회귀해도 돌아오지 않고, 꼬리에서 사라지며, 길에 놓인 것은 집지 못한다.
 */
const [DUEL] = GI_SECTION.duels;
const TORSO_HALF = DEFAULTS.torso.length / 2;
const AT_8: RoomData = { ...GI_SECTION, spawn: { x: DUEL.startX + 0.5, y: DUEL.floorY - 0.5 } };
const ARRIVED: Partial<GameState> = { checkpoints: [2, 7], talkedTo: ['scene-4-boss'], rewinds: 1, lights: DEFAULTS.tail.sections - 1 };
/** #5의 근접 강타 무기가 놓인 자리 */
const HEAVY = GI_SECTION.weapons!.find(({ kind }) => kind === 'heavy')!;

describe('맞힌 횟수와 잃을 무기', () => {
  it('무기마다 세고 맨꼬리는 세지 않으며, 다른 싸움에서 맞히기 시작하면 처음부터 센다', () => {
    const state = createGameState();
    countWeaponHits(state, 'first', null, 3);
    expect(state.weaponHits.hits).toEqual({});
    countWeaponHits(state, 'first', 'heavy', 2);
    countWeaponHits(state, 'first', 'hidden', 1);
    expect(state.weaponHits).toEqual({ duel: 'first', hits: { heavy: 2, hidden: 1 }, last: 'hidden' });
    countWeaponHits(state, 'boss', 'cutter', 1);
    expect(state.weaponHits).toEqual({ duel: 'boss', hits: { cutter: 1 }, last: 'cutter' });
  });

  it('가장 많이 맞힌 무기를 고르고, 횟수가 같으면 마지막으로 맞힌 무기를 고른다', () => {
    expect(mostUsedWeapon({ duel: 'a', hits: { heavy: 3, hidden: 1 }, last: 'hidden' })).toBe('heavy');
    expect(mostUsedWeapon({ duel: 'a', hits: { heavy: 2, hidden: 2 }, last: 'hidden' })).toBe('hidden');
    expect(mostUsedWeapon({ duel: 'a', hits: { hidden: 2, heavy: 2 }, last: 'heavy' })).toBe('heavy');
    expect(mostUsedWeapon({ duel: null, hits: {}, last: null })).toBeNull();
  });

  it('회귀하면 잃은 무기가 지닌 무기에서 빠지고 남은 무기를 들며, 다시 회귀해도 돌아오지 않는다. 설정을 끄면 잃지 않는다', () => {
    for (const lose of [true, false]) {
      const state = createGameState({ weapon: 'heavy', weaponsHeld: ['hidden', 'heavy'] });
      const checkpoint = takeCheckpoint(state);
      countWeaponHits(state, 'first', 'heavy', 4);
      rewindState(state, checkpoint, lose);
      expect(state.weaponHits.hits).toEqual({});
      if (!lose) {
        expect(state).toMatchObject({ weapon: 'heavy', weaponsHeld: ['hidden', 'heavy'], weaponsLost: [] });
        continue;
      }
      expect(state).toMatchObject({ weapon: 'hidden', weaponsHeld: ['hidden'], weaponsLost: ['heavy'] });
      // 처음 자리에 흐리게 남고 집지 못한다
      expect(groundWeapons(GI_SECTION, state).find(({ kind }) => kind === 'heavy')).toMatchObject({ lost: true });
      rewindState(state, checkpoint, lose);
      expect(state).toMatchObject({ weapon: 'hidden', weaponsHeld: ['hidden'], weaponsLost: ['heavy'] });
    }
  });

  it('길에 놓인 잃은 무기는 그 자리에 흐리게 남고 집지 못한다', () => {
    const state = createGameState();
    const checkpoint = takeCheckpoint(state);
    // 저장한 뒤에 근접 강타 무기를 집어 싸우다 회귀했다. 잃은 무기는 #5의 처음 자리에 흐리게 남는다
    state.weapon = 'heavy';
    state.weaponsHeld = ['heavy'];
    countWeaponHits(state, 'first', 'heavy', 2);
    rewindState(state, checkpoint, true);
    expect(state.weapon).toBeNull();
    const heavy = groundWeapons(GI_SECTION, state).find(({ kind }) => kind === 'heavy');
    expect(heavy).toMatchObject({ x: HEAVY.x, y: HEAVY.y, lost: true });
    const standing = { x: HEAVY.x, y: HEAVY.y - 0.6 };
    expect(reachableWeapon(GI_SECTION, state, standing, DEFAULTS)).toBeNull();
    // 잃지 않은 무기는 그대로 집는다
    const fresh = createGameState();
    expect(reachableWeapon(GI_SECTION, fresh, standing, DEFAULTS)?.kind).toBe('heavy');
  });
});

describe('#8의 첫 전투', () => {
  /** 상대 쪽으로 걸으며 0.1초마다 공격을 누른다. 싸움이 끝나거나 쓰러질 때까지(최대 seconds) */
  function attackUntilDown(run: Duelist, seconds: number): void {
    for (let i = 0; i < Math.round(seconds / FIXED_DT) && run.duel.phase === 'fighting'; i += 1) {
      const gap = run.foe.gapTo(run.center.x, TORSO_HALF);
      run.input.moveX = gap <= 0.5 ? 0 : Math.sign(run.foe.x - run.center.x);
      run.input.pressed.attack = i % 6 === 0;
      run.seconds(FIXED_DT);
    }
    run.input.moveX = 0;
  }

  /** 무기를 달고 #8에서 싸우다 쓰러져 E 연타로 잘라 회귀한다. 회귀 직전에 센 횟수를 준다. */
  function fightAndRewind(weapon: WeaponId | null, settings: Record<string, boolean | number> = {}, burned = true) {
    // 상대의 체력을 크게 해 이기지 않게 하고, 토리는 어느 공격에든 세 대 맞으면 쓰러지게 한다(싸움의 세기를 바꿔도 이 테스트는 그대로다).
    // burned면 #4의 가시덤불을 이미 태웠다
    const opened = burned ? { wallsOpened: [THORN_4] } : {};
    const light = { 'foe1Dash.damage': 10, 'foe1Shove.damage': 10, 'foe1Slam.damage': 10, 'foe1Wave.damage': 10 };
    const run = new Duelist('B', AT_8, { 'duel.toriHealth': 30, 'foe1.maxHealth': 100000, ...light, ...settings }, { ...ARRIVED, ...opened, weapon });
    run.closeIntro().until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
    attackUntilDown(run, 60);
    expect(run.duel.phase).toBe('downed');
    const counted = structuredClone(run.sim.state.weaponHits);
    run.seconds(2.5, mashE(run));
    expect(run.events).toContain('cut');
    run.until(() => !run.sim.rewinding && !run.sim.waking, 10);
    return { run, counted };
  }

  it('근접 강타 무기로 맞힌 횟수를 세고, 회귀하면 그 무기를 잃어 맨꼬리로 #7의 입구에 선다', () => {
    const { run, counted } = fightAndRewind('heavy');
    expect(counted.duel).toBe(DUEL.id);
    expect(counted.hits.heavy).toBeGreaterThan(0);
    expect(run.sim.state).toMatchObject({ rewinds: 2, weapon: null, weaponsLost: ['heavy'], weaponHits: { hits: {} } });
    expect(run.sim.tori.weapon.id).toBeNull();
  });

  it('#4의 가시덤불을 태우기 전이면 불 무기로 싸우다 져도 잃지 않는다(덤불을 여는 열쇠라서)', () => {
    const { run, counted } = fightAndRewind('heavy', {}, false);
    expect(counted.hits.heavy).toBeGreaterThan(0);
    expect(run.sim.state).toMatchObject({ rewinds: 2, weapon: 'heavy', weaponsLost: [] });
    expect(run.sim.tori.weapon.id).toBe('heavy');
  });

  it('이기면 센 횟수를 비워, 이긴 뒤 길에서 회귀해도 잃는 무기가 없다', () => {
    const run = new Duelist('B', AT_8, { 'foe1.maxHealth': 1 }, { ...ARRIVED, weapon: 'heavy' });
    run.closeIntro().until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
    attackUntilDown(run, 30);
    expect(run.duel.phase).toBe('won');
    expect(run.foe.struck).toBeGreaterThan(0);
    expect(run.sim.state.weaponHits.hits).toEqual({});
    rewindState(run.sim.state, run.sim.checkpoint, true);
    expect(run.sim.state).toMatchObject({ weapon: 'heavy', weaponsLost: [] });
  });

  it('맨꼬리로 싸우면 세지 않고 아무것도 잃지 않는다', () => {
    const { run, counted } = fightAndRewind(null);
    expect(counted.hits).toEqual({});
    expect(run.sim.state.weaponsLost).toEqual([]);
  });

  it('weapon.loseMostUsed를 끄면 회귀해도 무기를 그대로 단다', () => {
    const { run, counted } = fightAndRewind('heavy', { 'weapon.loseMostUsed': false });
    expect(counted.hits.heavy).toBeGreaterThan(0);
    expect(run.sim.state).toMatchObject({ weapon: 'heavy', weaponsLost: [] });
    expect(run.sim.tori.weapon.id).toBe('heavy');
  });
});
