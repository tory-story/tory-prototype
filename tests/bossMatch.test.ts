import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { ParamValue } from '../src/config/defaults';
import { weaponStats } from '../src/config/weapons';
import { initPhysics } from '../src/physics/world';
import { LEARNED } from '../src/state/memory';
import type { FoeHitRules } from '../src/sim/opponent';
import { ARRIVED, AT_10, collect, FAR_ONLY, fighting, hanging, NO_ROCKS, QUIET } from './bossRun';
import { Duelist, NO_FREEZE } from './duelist';

beforeAll(() => initPhysics());

/**
 * 보스전의 무기 상성(2026-12-15, config/opponents.ts의 MatchConfig). 덫 깔기는 빨간 가시 갑옷이 되어 불에 무너지고,
 * 덩굴 연사는 분홍으로 빛나며 독니에 끊기고, 2페이즈의 매달리기는 하늘색 매듭 밧줄이라 표창으로 끊으면 더 크게 다친다.
 * 맞지 않는 무기는 그 패턴 동안 피해가 bossMatch.guard배다. 2026-12-16부터는 맞는 무기로도 여러 번 쳐야 무너지고, 그사이 맞으면 처음부터다.
 */
const { bossMatch, boss2 } = DEFAULTS;
const fire: FoeHitRules = { ...weaponStats(DEFAULTS, 'heavy'), burns: true };
const fang = weaponStats(DEFAULTS, 'hidden');
const star = weaponStats(DEFAULTS, 'cutter');
const bare = weaponStats(DEFAULTS, null);

/** 한 패턴만 쓰게 하고 싸움을 시작해 그 패턴의 예고가 시작될 때까지 돌린다 */
function only(group: 'bossShot' | 'bossTrap' | 'bossVolley', extra: Record<string, ParamValue> = {}): Duelist {
  const weights = { ...FAR_ONLY, 'bossShot.weight': 0, 'bossTrap.weight': 0, 'bossVolley.weight': 0, [`${group}.weight`]: 1 };
  const run = fighting(new Duelist('B', AT_10, { ...weights, ...NO_FREEZE, ...extra }, ARRIVED));
  run.until(() => run.foe.phase === 'windup', 5);
  expect(run.foe.attack?.group).toBe(group);
  return run;
}

/** 맞는 무기로 need번 쳐 무너뜨린다. 마지막 타 앞까지는 무너지지 않는 것도 본다 */
function crack(run: Duelist, rules: FoeHitRules, need = bossMatch.breakHits): void {
  for (let hit = 1; hit <= need; hit += 1) {
    expect(run.foe.crackMeter).toMatchObject({ filled: hit - 1, need });
    run.foe.hurt(1, 0, run.center.x, rules);
    if (hit < need) expect(run.foe.phase).not.toBe('stunned');
  }
  expect(run.foe.phase).toBe('stunned');
}

describe('보스전의 무기 상성', () => {
  it('가시덤불 갑옷은 불로 breakHits번 치면 무너져 굳고, 다른 무기는 피해가 guard배로 준다', () => {
    const run = only('bossTrap');
    expect(run.foe.weakness).toBe('fire');
    run.until(() => run.foe.thorny, 2);
    expect(run.foe.thorny).toBe(true);
    // 표창으로 치면 거의 들지 않는다
    let health = run.foe.health;
    run.foe.hurt(10, 0, run.center.x, star);
    const blocked = health - run.foe.health;
    expect(blocked).toBeGreaterThan(0);
    expect(blocked).toBeLessThanOrEqual(10 * bossMatch.guard + 1e-6);
    expect(run.foe.thorny).toBe(true);
    // 불에 타면 무너져 굳고(무너지는 순간 breakDamage가 깎인다) 그 타는 다 받는다
    health = run.foe.health;
    crack(run, fire);
    expect(run.foe.thorny).toBe(false);
    expect(health - run.foe.health).toBeGreaterThan(run.foe.maxHealth * bossMatch.breakDamage + 0.9);
    run.seconds(0.05);
    expect(run.events).toContain('foe-break');
    // breakSeconds 동안 굳는다
    run.seconds(bossMatch.breakSeconds - 0.2);
    expect(run.foe.phase).toBe('stunned');
    run.seconds(0.4);
    expect(run.foe.phase).not.toBe('stunned');
  });

  it('가시덤불 갑옷에 닿은 토리는 찔려 피해를 받는다', () => {
    // 토리가 결투장을 건너가는 동안 갑옷이 남아 있게 늘린다
    const run = only('bossTrap', { 'bossTrap.activeSeconds': 10 });
    run.until(() => run.foe.thorny, 2);
    const health = run.duel.toriHealth;
    run.input.moveX = Math.sign(run.foe.x - run.center.x);
    run.until(() => run.duel.toriHealth < health, 8);
    run.input.moveX = 0;
    expect(health - run.duel.toriHealth).toBeGreaterThanOrEqual(bossMatch.thornDamage - 1e-6);
  });

  it('무너질 때마다 한 번씩 더 쳐야 하고 breakHitsMax에서 멈춘다. 토리가 맞으면 쌓은 칸이 빈다', () => {
    const run = only('bossTrap', { 'boss.maxHealth': 100000, 'duel.toriHealth': 100000, 'bossStage.enabled': false, 'boss2.enabled': false });
    const windup = (): void => {
      run.until(() => run.foe.phase === 'windup', 20);
      expect(run.foe.crackMeter).not.toBeNull();
    };
    const needs: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      windup();
      const { need } = run.foe.crackMeter!;
      needs.push(need);
      crack(run, fire, need);
      run.until(() => run.foe.phase !== 'stunned', bossMatch.breakSeconds + 0.5);
    }
    const { breakHits, breakHitsGrow, breakHitsMax } = bossMatch;
    expect(needs).toEqual([0, 1, 2, 3].map((times) => Math.min(breakHitsMax, breakHits + breakHitsGrow * times)));

    windup();
    run.foe.hurt(1, 0, run.center.x, fire);
    expect(run.foe.crackMeter!.filled).toBe(1);
    run.foe.mend();
    expect(run.foe.crackMeter!.filled).toBe(0);
  });

  it('덩굴 연사는 독니로 breakHits번 물리면 끊기고 굳는다. 다른 무기는 거의 들지 않는다', () => {
    const run = only('bossVolley');
    expect(run.foe.weakness).toBe('fang');
    // 맨꼬리는 거의 들지 않는다
    let health = run.foe.health;
    run.foe.hurt(10, 0, run.center.x, bare);
    expect(health - run.foe.health).toBeLessThanOrEqual(10 * bossMatch.guard + 1e-6);
    health = run.foe.health;
    crack(run, fang);
    expect(run.foe.weakness).toBeNull();
    expect(health - run.foe.health).toBeGreaterThan(run.foe.maxHealth * bossMatch.breakDamage + 0.9);
    // 굳은 동안은 쏘지 않는다
    const shots = run.events.filter((event) => event === 'vine-shot').length;
    run.seconds(bossMatch.breakSeconds - 0.2);
    expect(run.events.filter((event) => event === 'vine-shot').length).toBe(shots);
  });

  it('무너져 굳은 보스는 boss.openingHits번 더 맞으면 깨어나고, 토리가 붙어 있으면 꼬리 휩쓸기를 예고한다. 무너뜨린 그 타는 세지 않는다', () => {
    const run = only('bossTrap');
    run.until(() => run.foe.thorny, 2);
    crack(run, fire);
    expect(run.foe.openSeconds).toBe(bossMatch.breakSeconds);
    expect(run.foe.hurt(10, 0, run.center.x, star)).toBeCloseTo(10, 6);
    expect(run.foe.phase).toBe('stagger');
    expect(run.foe.openSeconds).toBeNull();
    // 움찔하는 동안은 빈틈이 아니고, 한 번 무너진 동안의 상한(breakCap)도 풀려 있다
    expect(run.foe.opening).toBe(false);
    expect(run.foe.hurt(10, 0, run.center.x, star)).toBeCloseTo(10 * DEFAULTS.boss.guardDamage, 6);
    run.input.moveX = Math.sign(run.foe.x - run.center.x);
    run.until(() => run.foe.phase !== 'stagger', 1);
    const near = run.foe.gapTo(run.center.x, 0.5) <= DEFAULTS.bossSpin.maxRange;
    expect(run.foe.phase).toBe(near ? 'windup' : 'measure');
    if (near) expect(run.foe.attack?.group).toBe('bossSpin');
  });

  it('한 번 무너진 동안 breakCap만큼 깎이면 일찍 일어나고, 일어난 뒤에는 다시 깎인다', () => {
    const run = only('bossTrap', { 'boss.openingHits': 0 });
    run.until(() => run.foe.thorny, 2);
    for (let hit = 1; hit < bossMatch.breakHits; hit += 1) run.foe.hurt(1, 0, run.center.x, fire);
    // 상한은 무너진 순간부터 센다
    const start = run.foe.health;
    run.foe.hurt(1, 0, run.center.x, fire);
    expect(run.foe.phase).toBe('stunned');
    for (let i = 0; i < 10; i += 1) run.foe.hurt(10, 0, run.center.x, fang);
    expect(start - run.foe.health).toBeCloseTo(run.foe.maxHealth * bossMatch.breakCap, 5);
    run.seconds(0.05);
    expect(run.foe.phase).not.toBe('stunned');
    const health = run.foe.health;
    run.foe.hurt(10, 0, run.center.x, fang);
    expect(run.foe.health).toBeLessThan(health);
  });

  it('매듭 밧줄을 표창으로 끊으면 starStunSeconds 동안 굳고 starFallDamage까지 깎이며, 맨꼬리로 상하게 하면 그보다 덜하다', () => {
    const fall = (rules: FoeHitRules): { seconds: number; taken: number } => {
      const run = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS }, ARRIVED)));
      expect(run.foe.weakness).toBe('star');
      for (let i = 0; i < 10 && run.foe.phase === 'hang'; i += 1) run.foe.hurt(10, 0, run.center.x, rules);
      run.until(() => run.foe.phase === 'grounded', boss2.fallSeconds + 0.2);
      const health = run.foe.health;
      let seconds = 0;
      run.until(() => {
        seconds += 1 / 60;
        return run.foe.phase !== 'grounded';
      }, 10);
      // 굳기가 끝난 뒤에 따로 다시 깎아 본다(굳는 시간을 재는 동안에는 깎지 않는다)
      const again = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS }, ARRIVED)));
      for (let i = 0; i < 10 && again.foe.phase === 'hang'; i += 1) again.foe.hurt(10, 0, again.center.x, rules);
      again.until(() => again.foe.phase === 'grounded', boss2.fallSeconds + 0.2);
      const before = again.foe.health;
      for (let i = 0; i < 20; i += 1) again.foe.hurt(10, 0, again.center.x, fang);
      expect(health).toBeGreaterThan(0);
      return { seconds, taken: before - again.foe.health };
    };
    const cut = fall(star);
    const frayed = fall(bare);
    expect(cut.seconds).toBeCloseTo(bossMatch.starStunSeconds, 1);
    expect(frayed.seconds).toBeCloseTo(boss2.stunSeconds, 1);
    expect(cut.taken).toBeCloseTo(DEFAULTS.boss.maxHealth * bossMatch.starFallDamage, 5);
    expect(frayed.taken).toBeCloseTo(DEFAULTS.boss.maxHealth * boss2.fallDamage, 5);
  });

  it('상성을 끄면 덫 깔기와 덩굴 연사의 피해가 줄지 않고 무너지지도 않는다', () => {
    const run = only('bossTrap', { 'bossMatch.enabled': false });
    expect(run.foe.weakness).toBeNull();
    run.until(() => run.foe.phase === 'attack', 2);
    run.foe.hurt(10, 0, run.center.x, fire);
    expect(run.foe.phase).not.toBe('stunned');
  });

  it('맞지 않는 무기는 막힌 타로 알리고, 맞는 무기나 상성 없는 패턴의 타는 맞은 타로 알린다', () => {
    const run = only('bossTrap');
    run.until(() => run.foe.thorny, 2);
    run.events.length = 0;
    run.foe.hurt(10, 0, run.center.x, star);
    run.seconds(0.05);
    expect(run.events).toContain('foe-block');
    expect(run.events).not.toContain('foe-hit');
    run.events.length = 0;
    run.foe.hurt(10, 0, run.center.x, fire);
    run.seconds(0.05);
    expect(run.events).toContain('foe-hit');
    expect(run.events).not.toContain('foe-block');
  });

  it('짝이 없는 패턴에서도 빈틈이 아닐 때 치면 막힌 타로 알리고, 굳은 동안 치면 맞은 타로 알린다', () => {
    const run = only('bossShot');
    run.until(() => run.foe.phase === 'windup', 2);
    expect(run.foe.weakness).toBeNull();
    expect(run.foe.openSeconds).toBeNull();
    run.events.length = 0;
    run.foe.hurt(10, 0, run.center.x, star);
    run.seconds(0.05);
    expect(run.events).toContain('foe-block');
    const trap = only('bossTrap');
    trap.until(() => trap.foe.thorny, 2);
    for (let hit = 0; hit < bossMatch.breakHits; hit += 1) trap.foe.hurt(1, 0, trap.center.x, fire);
    expect(trap.foe.openSeconds).toBe(bossMatch.breakSeconds);
    trap.seconds(0.05);
    trap.events.length = 0;
    trap.foe.hurt(10, 0, trap.center.x, star);
    trap.seconds(0.05);
    expect(trap.events).toContain('foe-hit');
    expect(trap.events).not.toContain('foe-block');
  });

  it('맞지 않는 무기가 막히면 맞는 무기를 지녔을 때만 바꾸기 키가 hint.swapSeconds 동안 다시 뜬다', () => {
    const shown = (run: Duelist): boolean => run.sim.hintMarks.some(({ keys }) => keys.includes('swap'));
    const trial = (picks: string[]): Duelist => {
      const weights = { ...FAR_ONLY, 'bossShot.weight': 0, 'bossVolley.weight': 0 };
      const state = { ...ARRIVED, weaponsHeld: ['hidden', 'heavy', 'cutter'], weapon: null, bossPicks: picks, memory: { [LEARNED.swap]: true } };
      const run = collect(fighting(new Duelist('B', AT_10, weights, state)));
      // 예고 동안에 친다. 덫이 솟으면 서 있던 토리가 묶여 키 그림이 뜨지 않는다
      run.until(() => run.foe.phase === 'windup', 6);
      expect(run.foe.weakness).toBe('fire');
      expect(shown(run)).toBe(false);
      run.foe.hurt(10, 0, run.center.x, star);
      run.seconds(0.05);
      return run;
    };
    const fits = trial(['cutter', 'heavy']);
    expect(shown(fits)).toBe(true);
    fits.seconds(DEFAULTS.hint.swapSeconds + 0.1);
    expect(shown(fits)).toBe(false);
    expect(shown(trial(['cutter', 'hidden']))).toBe(false);
  });

  it('보스를 쓰러뜨리면 세상이 잠깐 멈췄다가 느리게 흐르고, 제 빠르기로 돌아온 뒤에 대사가 뜬다', () => {
    const run = only('bossTrap', { 'boss2.enabled': false });
    run.foe.health = 1;
    run.foe.hurt(20, 0, run.center.x, fire);
    run.sim.advance(FIXED_DT * 1.5, run.input);
    expect(run.duel.phase).toBe('won');
    const { finishFreezeSeconds, finishSlow, finishSlowSeconds, finishEaseSeconds } = DEFAULTS.duel;
    const advance = (seconds: number): void => {
      for (let i = 0; i < Math.round(seconds * 60); i += 1) run.sim.advance(1 / 60, run.input);
    };
    expect(run.sim.timeScale).toBe(0);
    advance(finishFreezeSeconds + 0.1);
    expect(run.sim.timeScale).toBeCloseTo(finishSlow, 5);
    expect(run.sim.dialogue).toBeNull();
    advance(finishSlowSeconds + finishEaseSeconds);
    expect(run.sim.timeScale).toBe(1);
    advance(1);
    expect(run.sim.dialogue).not.toBeNull();
  });
});
