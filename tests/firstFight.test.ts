import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { readOpponent } from '../src/config/opponents';
import { WEAPON_IDS, weaponStats } from '../src/config/weapons';
import type { WeaponId } from '../src/config/weapons';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import { findScene } from '../src/rooms/scenes';
import type { GameState } from '../src/state/gameState';
import { scoreboardFor } from '../src/ui/hud';
import { Duelist, mashE } from './duelist';

beforeAll(() => initPhysics());

/**
 * #8의 첫 전투(PLAN 10절 묶음 파). 상대의 돌진, 세 번 베기, 벽에 부딪혀 굳음, 대시로 상대를 지나감, 쓰러진 뒤의 회귀와 탈락을 본다.
 * 발판과 열쇠, 열쇠 문을 지나는 길은 tests/giSection.test.ts의 "첫 전투와 열쇠"가 본다.
 */
const [DUEL] = GI_SECTION.duels;
const TORSO_HALF = DEFAULTS.torso.length / 2;
const STUN = DEFAULTS.foe1Dash.wallStunSeconds;

/** #8 바닥의 시작 자리 바로 오른쪽에서 시작하는 기 구간. 첫 스텝에 첫 전투 상대의 한 줄이 뜨고, 닫으면 싸움이 시작된다. */
const AT_8: RoomData = { ...GI_SECTION, spawn: { x: DUEL.startX + 0.5, y: DUEL.floorY - 0.5 } };

/** #8에 온 상태. #2와 #7을 지나 저장했고, 첫 절단으로 한 번 회귀해 대시가 열려 있다. */
const ARRIVED: Partial<GameState> = { checkpoints: [2, 7], talkedTo: ['scene-4-boss'], rewinds: 1, lights: DEFAULTS.tail.sections - 1 };

/** 상대가 돌진만 하게 하는 설정. 세 번 베기는 닿을 수 없는 거리에만 쓴다. */
const DASH_ONLY = { 'foe1Shove.minRange': 50, 'foe1Shove.maxRange': 60 };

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
    const run = fighting(new Duelist('B', AT_8, {}, ARRIVED));
    run.foe.hurt(10, 0, run.center.x);
    run.seconds(0.1);
    expect(run.sim.state.gauge).toBeCloseTo(DEFAULTS.tailGauge.firstFight, 6);
    run.foe.hurt(10, 0, run.center.x);
    run.seconds(0.1);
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

  // 2026-12-06 측정: 대시로 지나간 뒤 걷기만 하면 굳은 1.5초 안에 닿지 못해(6.8m 떨어짐) 굳은 동안 치지 못했다.
  // 지나간 뒤 곧바로 쫓고 대시로 다가가면 돌진 세 번(약 13초)에 이긴다.
  for (const weapon of [null, ...WEAPON_IDS]) {
    it(`정해 둔 입력으로 ${weapon ?? '맨꼬리'}로 체력을 절반 넘게 남기고 이긴다: 돌진은 대시로 지나가 쫓고, 굳은 상대에게 대시로 다가가 꼬리로 친다`, () => {
      const run = fighting(new Duelist('B', AT_8, {}, { ...ARRIVED, weapon }));
      let lastAttack = -1;
      run.seconds(90, (time) => {
        if (run.duel.phase !== 'fighting') return;
        const { foe } = run;
        const gap = foe.gapTo(run.center.x, TORSO_HALF);
        const toward = Math.sign(foe.x - run.center.x);
        run.input.moveX = 0;
        if (foe.phase === 'attack' && foe.attack?.group === 'foe1Dash') {
          // 다가오는 돌진은 가까이 오면 대시로 지나가고, 지나간 뒤에는 상대를 쫓는다
          if (foe.facing !== toward && gap < 0.8) {
            run.input.moveX = toward;
            run.input.pressed.dash = true;
          } else if (foe.facing === toward) run.input.moveX = toward;
        } else if (foe.phase === 'stunned' || foe.phase === 'recover') {
          // 굳은 상대에게는 대시로 다가가고, 닿으면 친다
          run.input.moveX = gap > 0.3 ? toward : 0;
          if (gap > 2.4) run.input.pressed.dash = true;
          if (gap < 0.6 && time - lastAttack > 0.25) {
            run.input.pressed.attack = true;
            lastAttack = time;
          }
        } else if (gap < 3) {
          // 베기 거리 밖, 돌진 거리 안에 선다. 등 뒤에 벽이 있으면 상대 쪽으로 대시해 지나간다.
          const away = -toward;
          const room = away > 0 ? DUEL.right - run.center.x : run.center.x - DUEL.left;
          if (room > 1.5) run.input.moveX = away;
          else if (gap < 1) {
            run.input.moveX = toward;
            run.input.pressed.dash = true;
          }
        }
      });
      expect(run.duel.phase).toBe('won');
      expect(run.sim.state.duelsWon).toEqual([DUEL.id]);
      expect(run.duel.toriHealth).toBeGreaterThan(DEFAULTS.duel.toriHealth / 2);
      // 굳은 상대를 친 타는 세기(준 피해를 duel.maxDamage로 나눈 값)가 auto.heavyHitFrom 이상이면 화면을 흔든다.
      // 빠른 무기는 한 타가 약해(0.7배) 굳은 상대를 쳐도 세기가 1.4라 흔들지 않는다. 근접 강타 무기의 불은 한 번 맞히는 피해가 꼬리 한 타의
      // weaponHeavy.flameStrength배라(나머지는 불에 타서 깎인다) 그만큼 약하다
      const flame = weapon === 'heavy' && DEFAULTS.weaponHeavy.flame ? DEFAULTS.weaponHeavy.flameStrength : 1;
      if (weaponStats(DEFAULTS, weapon).damage * DEFAULTS.foe1.stunDamage * flame >= DEFAULTS.auto.heavyHitFrom) expect(run.events).toContain('heavy-hit');
    });
  }

  it('다가가 공격만 연타하면 어느 무기로도 체력을 절반 넘게 남기고 이기지 못한다(known-issues 81번)', () => {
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
    for (const weapon of [null, ...WEAPON_IDS])
      for (const every of [0.1, 0.25, 0.4])
        for (const stopNear of [false, true]) {
          const left = mash(weapon, every, stopNear);
          if (left > DEFAULTS.duel.toriHealth / 2) easy.push(`${weapon ?? 'bare'} ${every}초 ${stopNear ? '멈춤' : '걸음'} 남은 체력 ${left}`);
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
      const settings = { ...DASH_ONLY, 'duel.toriHealth': 10000, 'weaponHidden.openingNeedsMiss': needsMiss };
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
    for (const cooldown of [DEFAULTS.foe1.windupBreakCooldownSeconds, 0]) {
      const run = fighting(new Duelist('B', AT_8, { 'duel.toriHealth': 10000, 'foe1.windupBreakCooldownSeconds': cooldown }, { ...ARRIVED, weapon: 'heavy' }));
      const heavy = run.sim.tori.weapon;
      run.until(() => run.foe.phase === 'windup', 20);
      const x = run.foe.x;
      run.foe.hurt(5, 0, run.center.x, heavy);
      expect(run.foe.phase).toBe('stagger');
      run.until(() => !run.foe.sliding, 2);
      expect(Math.abs(run.foe.x - x)).toBeCloseTo(heavy.pushDistance, 1);
      // 경직 뒤 다시 경직되지 않는 시간(staggerCooldownSeconds)이 지난 뒤의 예고를 친다
      run.until(() => run.foe.phase === 'windup' && run.foe.elapsed > 0.32, 10);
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

  it('쓰러진 뒤 E를 연타해 자르면 #7의 입구로 회귀하고, 열쇠도 이긴 기록도 없다', () => {
    const run = fighting(new Duelist('B', AT_8, { 'duel.toriHealth': 1 }, ARRIVED));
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

  it('쓰러진 채 카운트가 끝나면 탈락해 배드엔딩 화면이 뜬다', () => {
    const run = fighting(new Duelist('B', AT_8, { 'duel.toriHealth': 1 }, ARRIVED));
    run.until(() => run.duel.phase === 'downed', 30);
    expect(run.sim.eliminated).toBe(false);
    run.seconds(DEFAULTS.duel.countTo * DEFAULTS.duel.countSeconds + 0.5);
    expect(run.duel.phase).toBe('lost');
    expect(run.sim.eliminated).toBe(true);
    // 첫 전투에서 탈락했을 때의 글은 정리에 없어 자리표시가 뜬다(config/dialogue.ts의 EARLY_ENDINGS.duel)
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
