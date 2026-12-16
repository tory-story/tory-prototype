import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { readOpponent } from '../src/config/opponents';
import { WEAPON_IDS } from '../src/config/weapons';
import type { WeaponId } from '../src/config/weapons';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import { findScene } from '../src/rooms/scenes';
import { boxOverlaps } from '../src/sim/opponent';
import type { GameState } from '../src/state/gameState';
import { scoreboardFor } from '../src/ui/hud';
import { Duelist, mashE, OLD_REWIND } from './duelist';
import { skilled } from './firstFightBot';

beforeAll(() => initPhysics());

/**
 * #8의 첫 전투(PLAN 8.2). 상대의 네 동작(돌진, 세 번 베기, 뛰어 내려찍기와 충격파, 뒤로 뛰기)과 고르기, 2페이즈, 벽에 부딪혀 굳음,
 * 대시로 상대를 지나감, 쓰러진 뒤의 회귀와 탈락을 본다. 2026-12-15에 상대를 다시 짜며 정해 둔 입력을 사람처럼 늦게 반응하는 입력으로 바꿨다.
 * 발판과 열쇠, 열쇠 문을 지나는 길은 tests/giSection.test.ts의 "첫 전투와 열쇠"가 본다.
 */
const [DUEL] = GI_SECTION.duels;
const TORSO_HALF = DEFAULTS.torso.length / 2;
const STUN = DEFAULTS.foe1Dash.wallStunSeconds;

/** #8 바닥의 시작 자리 바로 오른쪽에서 시작하는 기 구간. 첫 스텝에 첫 전투 상대의 한 줄이 뜨고, 닫으면 싸움이 시작된다. */
const AT_8: RoomData = { ...GI_SECTION, spawn: { x: DUEL.startX + 0.5, y: DUEL.floorY - 0.5 } };

/** #8에 온 상태. #2와 #7을 지나 저장했고, 첫 절단으로 한 번 회귀해 대시가 열려 있다. */
const ARRIVED: Partial<GameState> = { checkpoints: [2, 7], talkedTo: ['scene-4-boss'], rewinds: 1, lights: DEFAULTS.tail.sections - 1 };

/** 상대가 돌진만 하게 하는 설정. 나머지 공격은 무게를 0으로 둔다. */
const DASH_ONLY = { 'foe1Shove.weight': 0, 'foe1Slam.weight': 0, 'foe1Hop.weight': 0 };
/** 상대가 내려찍기만 하게 하는 설정 */
const SLAM_ONLY = { 'foe1Shove.weight': 0, 'foe1Dash.weight': 0, 'foe1Hop.weight': 0 };

describe('첫 전투 상대의 막힌 타', () => {
  it('빈틈이 아닐 때 치면 막힌 타로, 벽에 부딪혀 굳은 동안 치면 맞은 타로 알린다', () => {
    const run = fighting(new Duelist('B', AT_8, DASH_ONLY, ARRIVED));
    run.until(() => run.foe.phase === 'windup', 3);
    run.events.length = 0;
    run.foe.hurt(10, 0, run.center.x);
    run.seconds(0.05);
    expect(run.events).toContain('foe-block');
    expect(run.events).not.toContain('foe-hit');
    run.foe.landedAny = false;
    (run.foe as unknown as { enter(phase: string): void }).enter('stunned');
    run.events.length = 0;
    run.foe.hurt(10, 0, run.center.x);
    run.seconds(0.05);
    expect(run.events).toContain('foe-hit');
    expect(run.events).not.toContain('foe-block');
  });
});

/** policy로 싸움이 끝날 때까지(최대 seconds) 돌린다. 싸움 도중에 대사가 뜨면 넘긴다(known-issues 101번). 고른 공격의 차례와 걸린 시간을 준다. */
function play(run: Duelist, policy: (run: Duelist, time: number) => void, seconds = 120): { moves: string[]; seconds: number } {
  const moves: string[] = [];
  let was = run.foe.phase;
  let time = 0;
  for (let i = 0; i < Math.round(seconds / FIXED_DT) && run.duel.phase === 'fighting'; i += 1) {
    if (run.sim.dialogue) run.input.pressed.nextLine = true;
    policy(run, time);
    run.seconds(FIXED_DT);
    time += FIXED_DT;
    const { phase, attack } = run.foe;
    if (phase === 'windup' && was !== 'windup' && was !== 'attack') moves.push(attack?.group ?? '');
    if (phase === 'roar' && was !== 'roar') moves.push('roar');
    was = phase;
  }
  return { moves, seconds: time };
}

/** 싸움 전에 뜨는 첫 전투 상대의 한 줄(2026-12-15)을 닫고 싸움이 시작될 때까지 돌린다 */
function fighting(run: Duelist): Duelist {
  run.closeIntro();
  run.until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
  expect(run.duel.phase).toBe('fighting');
  return run;
}

/** 다가오는 돌진을 상대 쪽으로 대시해 지나간다. 돌진이 시작되면 상대와의 간격이 0.8m 안에 올 때 대시를 누른다. */
function dashThrough(run: Duelist): void {
  run.until(() => run.foe.phase === 'attack' && run.foe.attack?.group === 'foe1Dash', 20);
  expect(run.foe.attack?.group).toBe('foe1Dash');
  run.until(() => run.foe.gapTo(run.center.x, TORSO_HALF) < 0.8, 2);
  run.input.moveX = Math.sign(run.foe.x - run.center.x);
  run.input.pressed.dash = true;
  run.seconds(DEFAULTS.dash.seconds + 0.1);
  run.input.moveX = 0;
}

describe('#8의 첫 전투', () => {
  it('상대를 맞혀 체력을 깎을 때마다 꼬리 게이지가 tailGauge.firstFight만큼 찬다(PLAN 6.2, 2026-12-15)', () => {
    const run = fighting(new Duelist('B', AT_8, {}, { ...ARRIVED, gauge: 0 }));
    run.foe.hurt(10, 0, run.center.x);
    run.seconds(1.5);
    expect(run.sim.state.gauge).toBeCloseTo(DEFAULTS.tailGauge.firstFight, 6);
    run.foe.hurt(10, 0, run.center.x);
    run.seconds(1.5);
    expect(run.sim.state.gauge).toBeCloseTo(2 * DEFAULTS.tailGauge.firstFight, 6);
  });

  it('돌진을 대시로 지나가면 맞지 않고, 상대가 벽에 닿아 설정값만큼 굳는다', () => {
    const run = fighting(new Duelist('B', AT_8, DASH_ONLY, ARRIVED));
    const side = Math.sign(run.foe.x - run.center.x);
    dashThrough(run);
    // 상대의 몸을 지나 반대편에 있다
    expect(Math.sign(run.foe.x - run.center.x)).toBe(-side);
    run.until(() => run.foe.phase !== 'attack', 4);
    expect(run.foe.phase).toBe('stunned');
    expect(run.events).not.toContain('tori-hurt');
    // 왼쪽 벽 앞에서 굳었다
    expect(run.foe.x - run.foe.width / 2).toBeLessThan(DUEL.left + 0.3);
    let stunned = 0;
    run.until(() => {
      if (run.foe.phase === 'stunned') stunned += FIXED_DT;
      return run.foe.phase !== 'stunned';
    }, STUN + 1);
    expect(Math.abs(stunned - STUN)).toBeLessThan(FIXED_DT * 2);
  });

  it('맞힌 돌진은 벽에 닿아도 굳지 않는다', () => {
    const run = fighting(new Duelist('B', AT_8, { ...DASH_ONLY, 'duel.toriHealth': 10000 }, ARRIVED));
    run.until(() => run.foe.phase === 'attack' && run.foe.attack?.group === 'foe1Dash', 20);
    run.until(() => run.foe.phase !== 'attack', 4);
    expect(run.events).toContain('tori-hurt');
    expect(run.foe.phase).not.toBe('stunned');
  });

  it('굳은 동안 준 피해는 설정한 배율이다', () => {
    const run = fighting(new Duelist('B', AT_8, DASH_ONLY, ARRIVED));
    dashThrough(run);
    run.until(() => run.foe.phase === 'stunned', 4);
    expect(run.foe.phase).toBe('stunned');
    const health = run.foe.health;
    run.foe.hurt(5, 0, run.center.x);
    expect(health - run.foe.health).toBeCloseTo(5 * DEFAULTS.foe1.stunDamage, 6);
  });

  it('굳은 상대는 foe1.openingHits번 맞으면 움찔한 뒤 바로 다시 싸우고, 움찔하는 동안 또 치면 막힌다', () => {
    const { guardDamage, stunDamage, staggerSeconds } = DEFAULTS.foe1;
    const stunned = (extra: Record<string, number> = {}): Duelist => {
      const run = fighting(new Duelist('B', AT_8, { ...DASH_ONLY, ...extra }, ARRIVED));
      dashThrough(run);
      run.until(() => run.foe.phase === 'stunned', 4);
      expect(run.foe.openSeconds).toBe(STUN);
      return run;
    };
    const run = stunned();
    expect(run.foe.hurt(5, 0, run.center.x)).toBeCloseTo(5 * stunDamage, 6);
    expect(run.foe.phase).toBe('stagger');
    expect(run.foe.openSeconds).toBeNull();
    expect(run.foe.opening).toBe(false);
    const blocked = run.foe.deflected;
    expect(run.foe.hurt(5, 0, run.center.x)).toBeCloseTo(5 * guardDamage, 6);
    expect(run.foe.deflected).toBe(blocked + 1);
    run.seconds(staggerSeconds + FIXED_DT * 2);
    expect(run.foe.phase).toBe('measure');
    // 0이면 예전처럼 굳은 시간이 다 될 때까지 열려 있다
    const open = stunned({ 'foe1.openingHits': 0 });
    for (let hit = 0; hit < 3; hit += 1) expect(open.foe.hurt(5, 0, open.center.x)).toBeCloseTo(5 * stunDamage, 6);
    expect(open.foe.phase).toBe('stunned');
  });

  it('세 번 베기는 베기마다 예고가 있고, 둘째 타부터의 예고 시간이 0이면 데이터를 읽을 때 오류다', () => {
    expect(DEFAULTS.foe1Shove.strikes).toBe(3);
    expect(DEFAULTS.foe1Shove.strikeWindupSeconds).toBeGreaterThan(0);
    const config = cloneConfig(DEFAULTS);
    config.foe1Shove.strikeWindupSeconds = 0;
    expect(() => readOpponent(config, 'opponent-1')).toThrow();
    // 한 번만 치는 돌진은 둘째 타가 없어 상관없다
    const dash = cloneConfig(DEFAULTS);
    dash.foe1Dash.strikeWindupSeconds = 0;
    expect(() => readOpponent(dash, 'opponent-1')).not.toThrow();
  });

  // 2026-12-15 측정: 체력 140과 걷는 속도 3.6m/s에서 잘하는 입력은 맨꼬리로 37~47초, 숨은 무기로 24초쯤에 이긴다. 길에서는 숨은 무기를
  // 얻어야 첫 전투에 오므로 맨꼬리로 싸우는 일은 없다. 상대의 공격을 보고 피할 수 있는지를 재는 것이라 천장의 애벌레는 떨어지지 않게 한다
  for (const weapon of [null, ...WEAPON_IDS]) {
    for (const aggressive of [false, true]) {
      it(`예고를 보고 0.2초 뒤에 대응하는 입력은 ${weapon ?? '맨꼬리'}로 체력을 절반 넘게 남기고 이긴다(${aggressive ? '쉬는 동안에도 붙어서 친다' : '빈틈에만 친다'})`, () => {
        const run = fighting(new Duelist('B', AT_8, { 'caterpillar.maxCrawling': 0 }, { ...ARRIVED, weapon }));
        const { moves, seconds } = play(run, skilled(aggressive));
        expect(run.duel.phase).toBe('won');
        expect(run.sim.state.duelsWon).toEqual([DUEL.id]);
        // 쉬는 동안에도 붙어서 치면 세 번 베기와 내려찍기에 맞곤 해서 체력을 반 넘게 잃기도 한다(근접 강타 무기 37~43, 2026-12-15 측정)
        if (!aggressive) expect(run.duel.toriHealth).toBeGreaterThan(run.duel.toriMaxHealth / 2);
        // 2페이즈에 들어섰다
        expect(moves).toContain('roar');
        if (weapon === null) {
          expect(seconds).toBeGreaterThan(15);
          expect(seconds).toBeLessThan(55);
        }
      });
    }
  }

  it('애벌레가 떨어지고 달라붙어도, 붙은 뒤 0.4초에 대시로 터는 입력은 첫 전투에 들고 오는 무기로 이긴다', () => {
    let clung = 0;
    for (const weapon of ['hidden', 'heavy'] as const) {
      for (const aggressive of [false, true]) {
        const run = fighting(new Duelist('B', AT_8, {}, { ...ARRIVED, weapon }));
        play(run, skilled(aggressive));
        expect(run.duel.phase, `${weapon} ${aggressive}`).toBe('won');
        clung += run.events.filter((event) => event === 'caterpillar-cling').length;
      }
    }
    // 네 판에서 한 번도 붙지 않았으면 이 테스트는 아무것도 재지 못한 것이다
    expect(clung).toBeGreaterThan(0);
  });

  it('맨꼬리로 싸우면 상대는 네 동작을 모두 쓰고, 같은 공격을 세 번 잇지 않는다', () => {
    const seen = new Set<string>();
    for (const aggressive of [false, true]) {
      const run = fighting(new Duelist('B', AT_8, {}, ARRIVED));
      const attacks = play(run, skilled(aggressive)).moves.filter((move) => move !== 'roar');
      for (const attack of attacks) seen.add(attack);
      // 거리에 맞는 공격이 이미 두 번 이은 것뿐이면 다른 공격이 닿는 거리로 걷는다(sim/opponent.ts의 shiftFor). 걷기 전에는 2타를 없앤 뒤(2026-12-15)
      // 붙어서 1타만 치는 이 입력에 내려찍기를 네 번 이었다
      let streak = 1;
      for (let i = 1; i < attacks.length; i += 1) {
        streak = attacks[i] === attacks[i - 1] ? streak + 1 : 1;
        expect(streak, `${aggressive} ${attacks.join(',')}`).toBeLessThanOrEqual(2);
      }
    }
    expect(seen).toEqual(new Set(['foe1Dash', 'foe1Shove', 'foe1Slam', 'foe1Hop']));
  });

  it('다가가 공격만 연타하면 첫 전투에 들고 올 수 있는 어느 무기로도 체력을 절반 넘게 남기고 이기지 못한다(known-issues 81번)', () => {
    // 표창은 첫 전투에서 나오는 열쇠로 여는 문 뒤(#9 끝)에 있고, 빠른 무기는 길에 놓지 않았다. 그래서 맨꼬리와 독니, 불로만 잰다.
    // 표창의 연타는 보스전에서 본다(tests/bossPicks.test.ts)
    const here: readonly (WeaponId | null)[] = [null, 'hidden', 'heavy'];
    /** 상대 쪽으로 걸으며 every초마다 공격을 누른다. stopNear면 붙은 뒤 걸음을 멈춘다. 이기면 남은 체력, 지면 0을 준다. */
    const mash = (weapon: WeaponId | null, every: number, stopNear: boolean): number => {
      const run = fighting(new Duelist('B', AT_8, {}, { ...ARRIVED, weapon }));
      const period = Math.round(every / FIXED_DT);
      for (let i = 0; i < Math.round(90 / FIXED_DT) && run.duel.phase === 'fighting'; i += 1) {
        const gap = run.foe.gapTo(run.center.x, TORSO_HALF);
        run.input.moveX = stopNear && gap <= 0.5 ? 0 : Math.sign(run.foe.x - run.center.x);
        run.input.pressed.attack = i % period === 0;
        run.seconds(FIXED_DT);
      }
      return run.duel.phase === 'won' ? run.duel.toriHealth : 0;
    };
    // 2026-12-07 측정에서 남은 체력이 가장 많았던 것은 1단계에서 숨은 무기로 0.1초마다 누른 46이었다.
    // 2단계(무기마다 규칙)에서는 숨은 무기로 0.1초마다 걸으며 누른 46과 빠른 무기로 0.25초마다 멈춰 누른 46이다
    const easy: string[] = [];
    for (const weapon of here)
      for (const every of [0.1, 0.25, 0.4])
        for (const stopNear of [false, true]) {
          const left = mash(weapon, every, stopNear);
          if (left > (DEFAULTS.duel.toriHealth * DEFAULTS.duel.firstFightHealth) / 2) easy.push(`${weapon ?? 'bare'} ${every}초 ${stopNear ? '멈춤' : '걸음'} 남은 체력 ${left}`);
        }
    expect(easy).toEqual([]);
  });

  // 무기마다 붙인 규칙(PLAN 10절 "싸움의 압박과 손맛" 2단계). 값은 설정에서 읽어, 자리값을 바꿔도 테스트가 따라간다
  it('숨은 무기는 굳은 상대에게 빈틈 피해 배율을 더 곱하고, 빈틈 밖에서는 맨꼬리처럼 guardDamage배만 들어간다', () => {
    const run = fighting(new Duelist('B', AT_8, DASH_ONLY, { ...ARRIVED, weapon: 'hidden' }));
    const hidden = run.sim.tori.weapon;
    expect(hidden.openingDamage).toBeGreaterThan(1);
    let health = run.foe.health;
    run.foe.hurt(5, 0, run.center.x, hidden);
    expect(health - run.foe.health).toBeCloseTo(5 * DEFAULTS.foe1.guardDamage, 6);
    dashThrough(run);
    run.until(() => run.foe.phase === 'stunned', 4);
    health = run.foe.health;
    run.foe.hurt(5, 0, run.center.x, hidden);
    expect(health - run.foe.health).toBeCloseTo(5 * DEFAULTS.foe1.stunDamage * hidden.openingDamage, 6);
  });

  it('숨은 무기의 빈틈 피해 배율은 토리를 맞힌 공격 뒤의 빈틈에는 곱하지 않는다(weaponHidden.openingNeedsMiss를 끄면 곱한다)', () => {
    for (const needsMiss of [true, false]) {
      // 첫 전투 상대는 토리를 맞힌 공격 뒤를 빈틈으로 보지 않는다(foe1.hitOpens). 무기의 규칙만 보려고 켠다
      const settings = { ...DASH_ONLY, 'duel.toriHealth': 10000, 'weaponHidden.openingNeedsMiss': needsMiss, 'foe1.hitOpens': true };
      const run = fighting(new Duelist('B', AT_8, settings, { ...ARRIVED, weapon: 'hidden' }));
      run.until(() => run.foe.phase === 'recover', 20);
      expect(run.foe.landedAny).toBe(true);
      const hidden = run.sim.tori.weapon;
      const health = run.foe.health;
      run.foe.hurt(5, 0, run.center.x, hidden);
      expect(health - run.foe.health).toBeCloseTo(needsMiss ? 5 : 5 * hidden.openingDamage, 6);
    }
  });

  it('근접 강타 무기는 예고를 끊어 상대를 경직시키고 정한 거리만큼 밀어내며, 끊은 뒤 foe1.windupBreakCooldownSeconds 안의 예고는 끊지 못한다', () => {
    // 다시 끊기지 않는 시간을 넉넉히(10초) 두어, 경직 뒤 다시 경직되지 않는 시간을 기다린 다음의 예고도 그 안에 들게 한다
    for (const cooldown of [10, 0]) {
      const run = fighting(new Duelist('B', AT_8, { 'duel.toriHealth': 10000, 'foe1.windupBreakCooldownSeconds': cooldown }, { ...ARRIVED, weapon: 'heavy' }));
      const heavy = run.sim.tori.weapon;
      run.until(() => run.foe.phase === 'windup', 20);
      const x = run.foe.x;
      run.foe.hurt(5, 0, run.center.x, heavy);
      expect(run.foe.phase).toBe('stagger');
      run.until(() => !run.foe.sliding, 2);
      expect(Math.abs(run.foe.x - x)).toBeCloseTo(heavy.pushDistance, 1);
      // 경직 뒤 다시 경직되지 않는 시간(staggerCooldownSeconds)이 지난 뒤의 예고를 친다
      run.until(() => run.foe.phase !== 'stagger', 2);
      run.seconds(DEFAULTS.foe1.staggerCooldownSeconds + FIXED_DT);
      run.until(() => run.foe.phase === 'windup', 10);
      expect(run.foe.phase).toBe('windup');
      run.foe.hurt(5, 0, run.center.x, heavy);
      expect(run.foe.phase).toBe(cooldown > 0 ? 'windup' : 'stagger');
    }
    // 예고 끊기(weaponHeavy.breaksWindup)를 끄면 방어구가 예고를 지킨다
    const run = fighting(new Duelist('B', AT_8, { 'weaponHeavy.breaksWindup': false }, { ...ARRIVED, weapon: 'heavy' }));
    run.until(() => run.foe.phase === 'windup', 20);
    run.foe.hurt(5, 0, run.center.x, run.sim.tori.weapon);
    expect(run.foe.phase).toBe('windup');
  });

  it('빠른 무기는 맞힌 뒤 정한 시간 동안 독으로 체력을 깎고(poisoned), 빈틈 밖에서 맞힌 독은 guardDamage배다(weaponQuick.poisonSeconds가 0이면 독이 없다)', () => {
    for (const [opening, seconds] of [[true, DEFAULTS.weaponQuick.poisonSeconds], [false, DEFAULTS.weaponQuick.poisonSeconds], [true, 0]] as const) {
      const run = fighting(new Duelist('B', AT_8, { ...DASH_ONLY, 'weaponQuick.poisonSeconds': seconds }, { ...ARRIVED, weapon: 'quick' }));
      if (opening) {
        dashThrough(run);
        run.until(() => run.foe.phase === 'stunned', 4);
      }
      const quick = run.sim.tori.weapon;
      const health = run.foe.health;
      const dealt = run.foe.hurt(5, 0, run.center.x, quick);
      expect(run.foe.poisoned).toBeCloseTo(seconds, 6);
      run.seconds(DEFAULTS.weaponQuick.poisonSeconds + 0.5);
      expect(run.foe.poisoned).toBe(0);
      const rate = quick.poisonDamage * (opening ? 1 : DEFAULTS.foe1.guardDamage);
      expect(health - run.foe.health - dealt).toBeCloseTo(rate * seconds, 1);
    }
  });

  /** 내려찍기만 하는 상대가 예고를 시작할 때까지 돌리고, 그때 토리와 땅의 표시 사이의 거리를 준다 */
  function slamWindup(run: Duelist): void {
    run.until(() => run.foe.phase === 'windup' && run.foe.attack?.group === 'foe1Slam', 20);
    expect(run.foe.attack?.group).toBe('foe1Slam');
  }

  it('내려찍기는 예고 동안 땅에 표시를 띄우고 그 자리에 내려서며, 내려선 자리에서 충격파가 양쪽으로 간다', () => {
    const run = fighting(new Duelist('B', AT_8, { ...SLAM_ONLY, 'duel.toriHealth': 10000 }, ARRIVED));
    slamWindup(run);
    const mark = run.duel.slamWarning;
    expect(mark).not.toBeNull();
    // 표시는 예고가 시작될 때 토리가 있던 자리 쪽으로 leapDistance까지다
    const reach = Math.min(Math.abs(run.center.x - run.foe.x), DEFAULTS.foe1Slam.leapDistance);
    expect(Math.abs(Math.abs((mark?.x ?? 0) - run.foe.x) - reach)).toBeLessThan(0.3);
    run.until(() => run.duel.waves.length > 0, 3);
    expect(Math.abs(run.foe.x - (mark?.x ?? 0))).toBeLessThan(0.1);
    expect(run.duel.waves.map(({ direction }) => direction).sort()).toEqual([-1, 1]);
    expect(run.events).toContain('foe-slam');
  });

  it('충격파는 뛰어넘으면 맞지 않고, 서 있거나 대시로 지나가면 맞는다', () => {
    /** 표시에서 2m 비킨 뒤 how대로 충격파를 맞는다 */
    const meet = (how: 'jump' | 'stand' | 'dash'): boolean => {
      const run = fighting(new Duelist('B', AT_8, { ...SLAM_ONLY, 'duel.toriHealth': 10000 }, ARRIVED));
      slamWindup(run);
      const side = Math.sign(run.center.x - run.foe.x) || 1;
      run.input.moveX = side;
      run.seconds(0.45);
      run.input.moveX = 0;
      run.until(() => run.duel.waves.length > 0, 3);
      const wave = run.duel.waves.find(({ direction }) => direction === side);
      expect(wave).toBeDefined();
      const reach = () => Math.abs(run.center.x - (wave?.x ?? 0)) - DEFAULTS.foe1Wave.width / 2 - TORSO_HALF;
      run.until(() => reach() < (how === 'dash' ? 0.5 : 0.8), 2);
      if (how === 'jump') run.input.pressed.jump = true;
      if (how === 'dash') {
        run.input.moveX = -side;
        run.input.pressed.dash = true;
      }
      run.input.held.jump = how === 'jump';
      run.seconds(0.7);
      return run.events.includes('tori-hurt');
    };
    expect(meet('jump')).toBe(false);
    expect(meet('stand')).toBe(true);
    expect(meet('dash')).toBe(true);
  });

  it('체력이 foe1Rage.atHealth 아래로 내려가면 포효한 뒤 예고가 windupScale배로 짧아지고, 돌진은 벽에 닿으면 돌아서 한 번 더 온 뒤에 굳는다', () => {
    const run = fighting(new Duelist('B', AT_8, DASH_ONLY, ARRIVED));
    run.foe.hurt(DEFAULTS.foe1.maxHealth * (1 - DEFAULTS.foe1Rage.atHealth) / DEFAULTS.foe1.guardDamage + 1, 0, run.center.x);
    expect(run.foe.phase).toBe('roar');
    run.seconds(FIXED_DT * 2);
    expect(run.events).toContain('phase-two');
    run.until(() => run.foe.phase === 'windup', 5);
    expect(run.foe.windupSeconds).toBeCloseTo(DEFAULTS.foe1Dash.windupSeconds * DEFAULTS.foe1Rage.windupScale, 6);
    // 돌진을 대시로 지나가면 벽에 닿아 돌아서고, 다시 지나가야 굳는다
    dashThrough(run);
    run.until(() => run.foe.phase !== 'attack', 4);
    expect(run.foe.phase).toBe('windup');
    expect(run.foe.strike).toBe(1);
    run.until(() => run.foe.phase === 'attack', 2);
    run.until(() => run.foe.gapTo(run.center.x, TORSO_HALF) < 0.8, 3);
    run.input.moveX = Math.sign(run.foe.x - run.center.x);
    run.input.pressed.dash = true;
    run.seconds(DEFAULTS.dash.seconds + 0.1);
    run.input.moveX = 0;
    run.until(() => run.foe.phase !== 'attack', 4);
    expect(run.foe.phase).toBe('stunned');
    expect(run.events).not.toContain('tori-hurt');
  });

  it('포효한 뒤의 공격은 damageScale배로 아프다', () => {
    /** 가만히 서서 처음 맞은 돌진이 깎은 체력 */
    const hit = (raged: boolean): number => {
      const run = fighting(new Duelist('B', AT_8, DASH_ONLY, ARRIVED));
      if (raged) run.foe.hurt(DEFAULTS.foe1.maxHealth * (1 - DEFAULTS.foe1Rage.atHealth) / DEFAULTS.foe1.guardDamage + 1, 0, run.center.x);
      const before = run.duel.toriHealth;
      run.until(() => run.duel.toriHealth < before, 10);
      return before - run.duel.toriHealth;
    };
    expect(hit(false)).toBeCloseTo(DEFAULTS.foe1Dash.damage, 6);
    expect(hit(true)).toBeCloseTo(DEFAULTS.foe1Dash.damage * DEFAULTS.foe1Rage.damageScale, 6);
  });

  it('몸 뒤로 뻗은 꼬리를 쳐도 맞지만, 토리는 꼬리를 지나간다(foe1.tailLength)', () => {
    const run = fighting(new Duelist('B', AT_8, { 'foe1.measureMinSeconds': 20, 'foe1.measureMaxSeconds': 20 }, ARRIVED));
    const { foe } = run;
    const tail = foe.tailBox;
    if (!tail) throw new Error('꼬리의 판정이 없다');
    // 왼쪽의 토리를 보고 있으므로 꼬리는 오른쪽에 있고, 몸 끝에서 시작한다
    expect(foe.facing).toBe(-1);
    expect(tail.left).toBeCloseTo(foe.x + foe.width / 2, 6);
    expect(tail.right - tail.left).toBeCloseTo(DEFAULTS.foe1.tailLength, 6);
    const at = (x: number) => ({ left: x - 0.1, right: x + 0.1, top: tail.bottom - 0.5, bottom: tail.bottom - 0.3 });
    expect(foe.touchedByBox(at(tail.right - 0.15))).toBe(true);
    expect(foe.touchedByBox(at(tail.right + 0.15))).toBe(false);
    // 꼬리 위의 빈 곳은 맞지 않는다
    const above = tail.bottom - DEFAULTS.foe1.tailTop;
    expect(foe.touchedByBox({ ...at(tail.right - 0.15), top: above - 0.4, bottom: above - 0.1 })).toBe(false);
    // 토리를 막는 것은 몸뿐이다
    expect(boxOverlaps(foe.collider, at(tail.right - 0.15))).toBe(false);
  });

  it('세 번 베기는 토리를 보며 몸 가운데부터 앞을 치고, 그동안에도 등 뒤의 꼬리는 맞는다', () => {
    const run = fighting(new Duelist('B', AT_8, { 'foe1Dash.weight': 0, 'foe1Slam.weight': 0, 'foe1Hop.weight': 0, 'duel.toriHealth': 10000 }, ARRIVED));
    run.input.moveX = 1;
    run.until(() => run.foe.phase === 'windup', 10);
    run.input.moveX = 0;
    expect(run.foe.tailFirst).toBe(false);
    expect(run.foe.tailBox).not.toBeNull();
    run.until(() => run.foe.phase === 'attack', 2);
    const box = run.foe.hitBox;
    if (!box) throw new Error('맞는 자리가 없다');
    const { x, width, facing } = run.foe;
    expect(facing > 0 ? box.left : box.right).toBeCloseTo(x, 2);
    expect(facing > 0 ? box.right : box.left).toBeCloseTo(x + facing * (width / 2 + DEFAULTS.foe1Shove.reach), 2);
  });

  it('foe1.tailSwipe를 켜면(분홍 L) 같은 자리를 등을 돌려 꼬리로 치고, 그동안 등 뒤에는 꼬리가 없다', () => {
    const SHOVE_ONLY = { 'foe1Dash.weight': 0, 'foe1Slam.weight': 0, 'foe1Hop.weight': 0, 'duel.toriHealth': 10000, 'foe1.tailSwipe': true };
    const run = fighting(new Duelist('B', AT_8, SHOVE_ONLY, ARRIVED));
    run.input.moveX = 1;
    run.until(() => run.foe.phase === 'windup', 10);
    run.input.moveX = 0;
    expect(run.foe.tailFirst).toBe(true);
    // 꼬리가 토리 쪽에 있으므로 등 뒤의 꼬리 판정은 없다
    expect(run.foe.tailBox).toBeNull();
    run.until(() => run.foe.phase === 'attack', 2);
    const box = run.foe.hitBox;
    if (!box) throw new Error('맞는 자리가 없다');
    const { x, width, facing } = run.foe;
    expect(facing > 0 ? box.left : box.right).toBeCloseTo(x, 2);
    expect(facing > 0 ? box.right : box.left).toBeCloseTo(x + facing * (width / 2 + DEFAULTS.foe1Shove.reach), 2);
    run.until(() => run.foe.phase === 'recover', 5);
    expect(run.foe.tailFirst).toBe(false);
    expect(run.events).toContain('tori-hurt');
  });

  it('대시로 지나간 토리가 긴 몸 안에 남아 서 있으면 foe1.slipSeconds 뒤부터 다시 맞는다', () => {
    const SHOVE_ONLY = { 'foe1Dash.weight': 0, 'foe1Slam.weight': 0, 'foe1Hop.weight': 0, 'duel.toriHealth': 10000 };
    for (const [slip, hurt] of [[DEFAULTS.foe1.slipSeconds, true], [0, false]] as const) {
      const run = fighting(new Duelist('B', AT_8, { ...SHOVE_ONLY, 'foe1.slipSeconds': slip }, ARRIVED));
      run.input.moveX = 1;
      run.until(() => run.foe.phase === 'windup', 10);
      // 예고를 보고 대시로 파고들어 몸 안에 선다
      run.input.pressed.dash = true;
      run.seconds(DEFAULTS.dash.seconds * 0.6);
      run.input.moveX = 0;
      run.until(() => !run.sim.tori.dashing, 1);
      expect(run.sim.tori.ghost).toBe(true);
      run.events.length = 0;
      run.until(() => run.foe.phase === 'recover', 5);
      expect(run.events.includes('tori-hurt')).toBe(hurt);
    }
  });

  it('뛰어내리기의 땅 표시는 맞는 폭만큼이다', () => {
    const run = fighting(new Duelist('B', AT_8, SLAM_ONLY, ARRIVED));
    run.until(() => run.foe.phase === 'windup', 10);
    const warning = run.duel.slamWarning;
    expect(warning?.width).toBeCloseTo(DEFAULTS.foe1.width + 2 * DEFAULTS.foe1Slam.reach, 6);
    // 표시의 끝에서 몸 하나 밖에 선 토리는 몸통에 맞지 않는다
    run.until(() => run.foe.phase === 'attack' && run.foe.hitBox !== null, 3);
    const box = run.foe.hitBox;
    expect((box?.right ?? 0) - (box?.left ?? 0)).toBeCloseTo(warning?.width ?? 0, 6);
  });

  it('뒤로 뛰기는 붙은 토리에게서 물러나며 치지 않고, 등 뒤가 벽이면 토리를 뛰어넘는다', () => {
    const HOP_ONLY = { 'foe1Shove.weight': 0, 'foe1Dash.weight': 0, 'foe1Slam.weight': 0, 'duel.toriHealth': 10000 };
    const run = fighting(new Duelist('B', AT_8, HOP_ONLY, ARRIVED));
    run.input.moveX = Math.sign(run.foe.x - run.center.x);
    run.until(() => run.foe.phase === 'attack' && run.foe.attack?.group === 'foe1Hop', 10);
    expect(run.foe.attack?.group).toBe('foe1Hop');
    run.input.moveX = 0;
    const before = run.foe.gapTo(run.center.x, TORSO_HALF);
    run.until(() => run.foe.phase !== 'attack', 2);
    expect(run.foe.gapTo(run.center.x, TORSO_HALF) - before).toBeGreaterThan(1.5);
    expect(run.events).not.toContain('tori-hurt');
    // 상대를 벽에 몰면 토리를 뛰어넘어 반대편에 내려선다
    const side = Math.sign(run.foe.x - run.center.x);
    run.input.moveX = side;
    run.until(() => run.foe.phase === 'attack' && run.foe.attack?.group === 'foe1Hop' && Math.sign(run.foe.x - run.center.x) === side && (side > 0 ? DUEL.right - run.foe.x : run.foe.x - DUEL.left) < 2.5, 15);
    run.input.moveX = 0;
    run.until(() => run.foe.phase !== 'attack', 2);
    expect(Math.sign(run.foe.x - run.center.x)).toBe(-side);
    expect(run.events).not.toContain('tori-hurt');
  });

  it('예전 회귀: 쓰러진 뒤 E를 연타해 자르면 #7의 입구로 회귀하고, 열쇠도 이긴 기록도 없다', () => {
    const run = fighting(new Duelist('B', AT_8, { ...OLD_REWIND, 'duel.toriHealth': 1 }, ARRIVED));
    run.until(() => run.duel.phase === 'downed', 30);
    expect(run.duel.phase).toBe('downed');
    run.seconds(2.5, mashE(run));
    expect(run.events).toContain('cut');
    run.until(() => !run.sim.rewinding && !run.sim.waking, 10);
    const entry = findScene(GI_SECTION, 7)!.entry;
    expect(Math.abs(run.center.x - entry.x)).toBeLessThan(0.5);
    expect(Math.abs(run.center.y - (entry.y - 0.5))).toBeLessThan(0.6);
    expect(run.sim.state).toMatchObject({ rewinds: 2, keys: [], duelsWon: [], checkpoints: [2, 7] });
    expect(run.sim.eliminated).toBe(false);
  });

  it('쓰러진 채 시간이 다 되면 탈락해 배드엔딩 화면이 뜬다', () => {
    const run = fighting(new Duelist('B', AT_8, { ...OLD_REWIND, 'duel.toriHealth': 1 }, ARRIVED));
    run.until(() => run.duel.phase === 'downed', 30);
    expect(run.sim.eliminated).toBe(false);
    run.seconds(DEFAULTS.duel.downSeconds + 0.5);
    expect(run.duel.phase).toBe('lost');
    expect(run.sim.eliminated).toBe(true);
    // 첫 전투에서 탈락했을 때의 글이 뜬다(config/dialogue.ts의 EARLY_ENDINGS.duel)
    expect(run.sim.eliminatedOn).toBe('duel');
    expect(run.events).not.toContain('cut');
  });

  it('결투장 아래층(#4의 큰 방)을 걸어도 첫 전투가 시작하지 않는다', () => {
    // #8의 결투장(피그마 x 895~3060, 바닥 y -2215) 바로 아래가 #4의 큰 방(바닥 y 719)이다. 큰 방의 입구(x 1400)에서
    // 오른쪽으로 걸어 결투장의 시작 자리(x 1550)와 오른쪽 끝(x 3060) 밑을 지나간다(known-issues 80번)
    const AT_4: RoomData = { ...GI_SECTION, spawn: { x: 1400 / 150, y: 719 / 150 - 0.6 } };
    const run = new Duelist('B', AT_4, {}, ARRIVED);
    run.input.moveX = 1;
    run.until(() => run.center.x > 3100 / 150, 12);
    expect(run.center.x).toBeGreaterThan(3060 / 150);
    expect(run.duel.phase).toBe('waiting');
    expect(run.duel.active).toBe(false);
  });

  it('전광판은 디버그 모드에서만 번호와 체력바를 함께 띄우고, 평소에는 띄우지 않는다(duel.scoreboard를 켜면 번호만 띄운다)', () => {
    // 2026-12-09 사용자 결정. 체력은 화면에 띄우지 않고(PLAN 2.3) 번호는 자리표시라, 체력바 없는 전광판은 내용 없는 띠로만 보였다.
    const health = [0.5, 0.75] as const;
    expect(DEFAULTS.duel.scoreboard).toBe(false);
    expect(scoreboardFor(DUEL.numbers, health, DEFAULTS.duel.scoreboard, false)).toBeNull();
    expect(scoreboardFor(DUEL.numbers, health, DEFAULTS.duel.scoreboard, true)).toEqual({ numbers: DUEL.numbers, health });
    expect(scoreboardFor(DUEL.numbers, health, true, false)).toEqual({ numbers: DUEL.numbers, health: null });
  });
});
