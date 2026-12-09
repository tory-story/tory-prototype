import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { ENDINGS, endingsFor } from '../src/config/dialogue';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import { findScene } from '../src/rooms/scenes';
import type { GameState } from '../src/state/gameState';
import { Duelist, mashE } from './duelist';

beforeAll(() => initPhysics());

/**
 * #10의 보스전 1페이즈와 엔딩 넷(PLAN 10절 묶음 하). 덩굴 쏘기, 덫 깔기, 거리 벌리기, 이기고 지는 쪽의 엔딩, 쓰러진 뒤의 회귀를 본다.
 * 경기 진행자에게 말을 걸어 문을 열고 결투장에 내려서 보스의 대사가 뜨는 길은 tests/giSection.test.ts의 경로 테스트가 본다.
 */
const BOSS = GI_SECTION.duels.find(({ id }) => id === 'scene-10-boss')!;
const TORSO_HALF = DEFAULTS.torso.length / 2;

/** 보스전만 남긴 기 구간. 결투장 바닥의 시작 자리 바로 오른쪽에서 시작해, 첫 스텝에 보스의 대사가 뜬다. */
const AT_10: RoomData = { ...GI_SECTION, duels: [BOSS], spawn: { x: BOSS.startX + 0.5, y: BOSS.floorY - 0.5 } };

/** #10에 온 상태. #2, #7, #9를 지나 저장했고, 첫 전투를 이겨 열쇠를 지녔고, 경기 진행자에게 말을 걸었다. */
const ARRIVED: Partial<GameState> = {
  checkpoints: [2, 7, 9],
  talkedTo: ['scene-4-boss', 'scene-10-host'],
  keys: ['scene-8-key'],
  duelsWon: ['scene-8-duel'],
  rewinds: 1,
  sectionsLeft: DEFAULTS.tail.sections - 1,
};

/** 보스가 덩굴만 쏘게 하는 설정과 덫만 깔게 하는 설정. 다른 공격은 닿을 수 없는 거리에만 쓴다. */
const SHOT_ONLY = { 'bossTrap.minRange': 50, 'bossTrap.maxRange': 60 };
const TRAP_ONLY = { 'bossShot.minRange': 50, 'bossShot.maxRange': 60 };

/** 보스의 대사를 닫고 싸움이 시작될 때까지 돌린다 */
function fighting(run: Duelist): Duelist {
  run.seconds(FIXED_DT);
  expect(run.sim.dialogue).toMatchObject({ talker: BOSS.id, speaker: '나루' });
  expect(run.duel.phase).toBe('waiting');
  run.pressE();
  expect(run.sim.dialogue).toBeNull();
  run.until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
  expect(run.duel.phase).toBe('fighting');
  return run;
}

/** 날아오는 덩굴 가운데 토리에 가장 가까운 것의 끝에서 토리 몸통 끝까지의 거리. 없으면 무한대다. */
function nearestVine(run: Duelist): number {
  const x = run.center.x;
  return Math.min(Infinity, ...run.duel.vines.map((vine) => Math.max(0, Math.abs(vine.tipX - x) - TORSO_HALF)));
}

describe('#10의 보스전', () => {
  it('결투장에 내려서면 보스의 대사가 먼저 뜨고, 닫아야 벽이 서고 싸움이 시작된다', () => {
    const run = new Duelist('B', AT_10, {}, ARRIVED);
    run.seconds(1);
    expect(run.sim.dialogue?.text).toContain('이번엔 봐주지 않을 거야');
    expect(run.duel.phase).toBe('waiting');
    expect(run.duel.closed).toBe(false);
    fighting(run);
    expect(run.duel.closed).toBe(true);
  });

  it('덩굴은 예고가 끝난 뒤에만 날아간다', () => {
    const run = fighting(new Duelist('B', AT_10, SHOT_ONLY, ARRIVED));
    let shots = 0;
    for (let i = 0; i < Math.round(12 / FIXED_DT); i += 1) {
      const { phase, elapsed } = run.foe;
      const before = run.events.length;
      run.seconds(FIXED_DT);
      if (!run.events.slice(before).includes('vine-shot')) continue;
      shots += 1;
      expect(phase).toBe('windup');
      expect(elapsed + FIXED_DT).toBeGreaterThanOrEqual(DEFAULTS.bossShot.windupSeconds - 1e-9);
    }
    expect(shots).toBeGreaterThan(1);
  });

  it('가만히 서 있으면 덩굴에 맞아 피해를 받고 짧게 묶인다', () => {
    const run = fighting(new Duelist('B', AT_10, SHOT_ONLY, ARRIVED));
    run.until(() => run.events.includes('tori-hurt'), 10);
    expect(run.events).toContain('tori-hurt');
    expect(run.duel.toriHealth).toBe(run.duel.toriMaxHealth - DEFAULTS.bossVine.damage);
    expect(run.duel.bound).toBe(true);
    run.seconds(DEFAULTS.bossVine.bindSeconds + FIXED_DT);
    expect(run.duel.bound).toBe(false);
  });

  it('날아오는 덩굴을 꼬리로 치면 끊어지고 맞지 않는다', () => {
    const run = fighting(new Duelist('B', AT_10, SHOT_ONLY, ARRIVED));
    run.until(() => run.duel.vines.length > 0, 10);
    // 1타는 누르고 0.4초 뒤(그림의 5번 장)부터 맞아(2026-12-09), 덩굴이 몸 앞 2.8~3.6m에 있을 때 눌러야 끊긴다(1초에 7m라 약 0.1초 폭).
    // 예전에는 0.9~2.0m였다
    run.until(() => nearestVine(run) < 3.2, 4);
    run.input.pressed.attack = true;
    run.seconds(0.7);
    expect(run.events).toContain('vine-cut');
    expect(run.events).not.toContain('tori-hurt');
  });

  it('대시하는 동안에는 덩굴을 지나간다', () => {
    const run = fighting(new Duelist('B', AT_10, SHOT_ONLY, ARRIVED));
    run.until(() => run.duel.vines.length > 0, 10);
    run.until(() => nearestVine(run) < 0.6, 4);
    run.input.moveX = 1;
    run.input.pressed.dash = true;
    run.seconds(DEFAULTS.dash.seconds);
    run.input.moveX = 0;
    expect(run.events).not.toContain('tori-hurt');
    expect(run.events).not.toContain('vine-cut');
  });

  it('덫은 예고가 끝난 뒤에만 생기고, 밟으면 피해를 받고 묶인다', () => {
    const run = fighting(new Duelist('B', AT_10, TRAP_ONLY, ARRIVED));
    let laid = 0;
    for (let i = 0; i < Math.round(10 / FIXED_DT) && laid === 0; i += 1) {
      const { phase, elapsed } = run.foe;
      const before = run.events.length;
      run.seconds(FIXED_DT);
      if (!run.events.slice(before).includes('snare-laid')) continue;
      laid += 1;
      expect(phase).toBe('windup');
      expect(elapsed + FIXED_DT).toBeGreaterThanOrEqual(DEFAULTS.bossTrap.windupSeconds - 1e-9);
    }
    expect(laid).toBe(1);
    // 예고 동안 토리가 있던 자리에 깔렸고, 가만히 서 있던 토리가 묶인다
    const [snare] = run.duel.snares;
    expect(snare.covers(run.center.x)).toBe(true);
    run.seconds(FIXED_DT * 2);
    expect(run.duel.bound).toBe(true);
    expect(run.duel.toriHealth).toBe(run.duel.toriMaxHealth - DEFAULTS.bossSnare.damage);
  });

  it('토리가 다가가면 물러나고, 벽에 몰리면 더 물러나지 못한다', () => {
    const run = fighting(new Duelist('B', AT_10, { 'boss.measureMinSeconds': 20, 'boss.measureMaxSeconds': 20 }, ARRIVED));
    const start = run.foe.x;
    run.input.moveX = 1;
    run.until(() => run.foe.cornered, 10);
    run.input.moveX = 0;
    expect(run.foe.cornered).toBe(true);
    expect(run.foe.x).toBeGreaterThan(start + 1);
    // 오른쪽 벽에 붙었다. 더 걸어 붙어도 물러나지 않는다.
    expect(BOSS.right - (run.foe.x + run.foe.width / 2)).toBeLessThan(0.4);
    const cornered = run.foe.x;
    run.input.moveX = 1;
    run.seconds(1);
    expect(Math.abs(run.foe.x - cornered)).toBeLessThan(0.15);
    // 몰렸을 때는 피해를 다 받고, 아닐 때는 줄여 받는다
    const health = run.foe.health;
    run.foe.hurt(10, 0, run.center.x);
    expect(health - run.foe.health).toBeCloseTo(10, 6);
  });

  it('몰리지 않았을 때는 받는 피해가 줄어든다', () => {
    const run = fighting(new Duelist('B', AT_10, { 'boss.measureMinSeconds': 20, 'boss.measureMaxSeconds': 20 }, ARRIVED));
    expect(run.foe.cornered).toBe(false);
    const health = run.foe.health;
    run.foe.hurt(10, 0, run.center.x);
    expect(health - run.foe.health).toBeCloseTo(10 * DEFAULTS.boss.guardDamage, 6);
  });

  it('예고와 공격 중에는 맞아도 끊기지 않는다(armor)', () => {
    const run = fighting(new Duelist('B', AT_10, SHOT_ONLY, ARRIVED));
    run.until(() => run.foe.phase === 'windup', 10);
    expect(run.foe.phase).toBe('windup');
    const before = run.events.length;
    run.foe.hurt(10, 2, run.center.x);
    expect(run.foe.phase).toBe('windup');
    run.until(() => run.events.slice(before).includes('vine-shot'), DEFAULTS.bossShot.windupSeconds + 0.1);
    expect(run.events.slice(before)).toContain('vine-shot');
  });

  it('벽에 몰린 채 cornerSeconds가 지나면 웅크려 예고한 뒤 토리를 뛰어넘어 반대쪽에 내려선다', () => {
    const { boss } = DEFAULTS;
    // 공격하지 않게 거리 재기를 길게 둔다
    const run = fighting(new Duelist('B', AT_10, { 'boss.measureMinSeconds': 20, 'boss.measureMaxSeconds': 20 }, ARRIVED));
    run.input.moveX = 1;
    run.until(() => run.foe.cornered, 10);
    run.input.moveX = 0;
    expect(run.foe.cornered).toBe(true);
    let cornered = 0;
    run.until(() => {
      cornered += FIXED_DT;
      return run.foe.phase === 'crouch';
    }, 5);
    expect(run.foe.phase).toBe('crouch');
    expect(Math.abs(cornered - boss.cornerSeconds)).toBeLessThan(0.1);
    // 뛰기 예고는 맞아도 끊기지 않고, 몰린 채라 피해를 다 받는다
    const health = run.foe.health;
    run.foe.hurt(10, 2, run.center.x);
    expect(run.foe.phase).toBe('crouch');
    expect(health - run.foe.health).toBeCloseTo(10, 6);
    run.until(() => run.foe.phase === 'leap', boss.leapWindupSeconds + 0.1);
    expect(run.foe.phase).toBe('leap');

    const toriX = run.center.x;
    const landing = run.foe.landingX!;
    expect(toriX - landing).toBeCloseTo(TORSO_HALF + boss.leapGap + run.foe.width / 2, 1);
    // 뛰는 동안은 맞지 않는다
    expect(run.foe.hurt(10, 2, toriX)).toBe(0);
    let peak = 0;
    let overTori = Infinity;
    run.until(() => {
      const feet = BOSS.floorY - (run.foe.body.translation().y + run.foe.height / 2);
      peak = Math.max(peak, feet);
      if (Math.abs(run.foe.x - toriX) < TORSO_HALF) overTori = Math.min(overTori, feet);
      return run.foe.phase !== 'leap';
    }, boss.leapSeconds + 0.1);
    expect(run.foe.phase).toBe('measure');
    expect(Math.abs(peak - boss.leapHeight)).toBeLessThan(0.1);
    // 토리 몸통 위를 지나는 동안 발밑이 0.9m 넘게 떠 있다(토리는 머리까지 0.7m가 안 된다)
    expect(overTori).toBeGreaterThan(0.9);
    // 결투장 안, 토리 너머의 바닥에 내려서고, 몰림이 풀린다
    expect(Math.abs(run.foe.x - landing)).toBeLessThan(0.05);
    expect(Math.abs(run.foe.body.translation().y + run.foe.height / 2 - BOSS.floorY)).toBeLessThan(0.05);
    expect(run.foe.x - run.foe.width / 2).toBeGreaterThan(BOSS.left);
    run.seconds(0.2);
    expect(run.foe.cornered).toBe(false);
    expect(run.foe.facing).toBe(1);
  });

  // 사용자가 2026-12-07에 "붙어서 J만 계속 누르면 무조건 이긴다"고 짚은 입력이다. 그때는 약 15초에 이겼고 토리 체력이 80 남았다.
  // 2026-12-07 측정(armor와 뛰어넘기를 넣은 뒤, 90초까지): 누르는 간격 0.1~0.7초와 붙으면 멈춰 서는지를 바꾼 18가지 가운데 12가지는
  // 토리가 먼저 쓰러졌고, 이긴 6가지도 35~83초가 걸려 체력이 4~44 남았다. 피하며 싸우는 아래의 정해 둔 입력은 23초에 이기고 92가 남는다.
  it('보스 쪽을 향해 걸으며 J만 연타하면 25초 안에 이기지 못하고, 보스가 두 번 넘게 뛰어 빠져나온다', () => {
    for (const period of [0.1, 0.3, 0.5]) {
      const run = fighting(new Duelist('B', AT_10, {}, ARRIVED));
      let last = -1;
      let leaps = 0;
      let was = run.foe.phase;
      run.seconds(25, (time) => {
        if (run.foe.phase === 'leap' && was !== 'leap') leaps += 1;
        was = run.foe.phase;
        if (run.duel.phase !== 'fighting') {
          run.input.moveX = 0;
          return;
        }
        run.input.moveX = Math.sign(run.foe.x - run.center.x);
        run.input.pressed.attack = time - last >= period - 1e-9;
        if (run.input.pressed.attack) last = time;
      });
      expect(run.duel.phase).not.toBe('won');
      expect(run.foe.health).toBeGreaterThan(0);
      expect(leaps).toBeGreaterThanOrEqual(2);
    }
  });

  // 2026-12-07 측정: 보스가 벽에 몰렸다가 세 번 뛰어 빠져나온 뒤 약 23초에 이기고, 토리는 한 번 맞아 체력 92가 남는다.
  // (뛰어넘기를 넣기 직전에는 같은 입력이 약 10초에 이기고 100이 남았다. 2026-12-06에 처음 쟀을 때는 16초와 74였다.)
  // 정해 둔 입력: 덩굴은 가까이 오면 꼬리로 끊고, 덫 예고가 발밑에 뜨면 그 자리를 벗어나고, 나머지는 보스를 쫓아 벽에 몰고 친다.
  it('정해 둔 입력으로 이기면 이긴 뒤 대사가 뜨고, 닫으면 이긴 쪽 엔딩의 선택지가 뜬다', () => {
    const run = fighting(new Duelist('B', AT_10, {}, ARRIVED));
    let lastAttack = -1;
    let dodge = 0;
    run.seconds(120, (time) => {
      if (run.duel.phase !== 'fighting') return;
      const { foe } = run;
      const gap = foe.gapTo(run.center.x, TORSO_HALF);
      const toward = Math.sign(foe.x - run.center.x);
      run.input.moveX = toward;
      const warning = run.duel.snareWarning;
      // 덫 예고가 발밑에 뜨면 보스 반대쪽으로 비켜 선다
      if (warning && Math.abs(warning.x - run.center.x) < warning.width / 2 + 0.6) dodge = 0.5;
      if (dodge > 0) {
        dodge -= FIXED_DT;
        run.input.moveX = -toward;
        if (warning && warning.progress > 0.6) run.input.pressed.dash = true;
      }
      const canSwing = time - lastAttack > 0.3;
      if (canSwing && (nearestVine(run) < 0.9 || (foe.cornered && gap < 0.6) || run.duel.bound)) {
        run.input.pressed.attack = true;
        lastAttack = time;
      }
      if (foe.cornered && gap < 0.4) run.input.moveX = 0;
    });
    expect(run.duel.phase).toBe('won');
    expect(run.sim.state.duelsWon).toContain(BOSS.id);
    // 상대가 쓰러지는 것을 보여 준 뒤 이긴 뒤 대사가 뜬다. 그동안은 엔딩이 아니다.
    run.until(() => run.sim.dialogue !== null, 2);
    expect(run.sim.dialogue?.text).toContain('친구였잖아');
    expect(run.sim.ending).toBeNull();
    run.pressE();
    expect(run.sim.ending).toBe('won');
  });

  it('쓰러진 채 카운트가 끝나면 진 쪽 엔딩의 선택지가 뜬다(배드엔딩 화면이 아니다)', () => {
    const run = fighting(new Duelist('B', AT_10, { 'duel.toriHealth': 1 }, ARRIVED));
    run.until(() => run.duel.phase === 'downed', 30);
    expect(run.duel.phase).toBe('downed');
    expect(run.sim.ending).toBeNull();
    run.seconds(DEFAULTS.duel.countTo * DEFAULTS.duel.countSeconds + 0.5);
    expect(run.duel.phase).toBe('lost');
    expect(run.sim.ending).toBe('lost');
    expect(run.sim.eliminated).toBe(false);
  });

  it('자를 가시가 없으면 버둥거려도 자르지 못하고 진 쪽 엔딩으로 간다', () => {
    const run = fighting(new Duelist('B', AT_10, { 'duel.toriHealth': 1 }, { ...ARRIVED, sectionsLeft: 0, rewinds: 3 }));
    run.until(() => run.duel.phase === 'downed', 30);
    run.seconds(DEFAULTS.duel.countTo * DEFAULTS.duel.countSeconds + 0.5, mashE(run));
    expect(run.events).not.toContain('cut');
    expect(run.sim.ending).toBe('lost');
  });

  it('쓰러진 뒤 E를 연타해 자르면 #9의 입구로 회귀한다', () => {
    const run = fighting(new Duelist('B', AT_10, { 'duel.toriHealth': 1 }, ARRIVED));
    run.until(() => run.duel.phase === 'downed', 30);
    run.seconds(2.5, mashE(run));
    expect(run.events).toContain('cut');
    run.until(() => !run.sim.rewinding && !run.sim.waking, 10);
    const entry = findScene(GI_SECTION, 9)!.entry;
    expect(Math.abs(run.center.x - entry.x)).toBeLessThan(0.5);
    expect(Math.abs(run.center.y - (entry.y - 0.5))).toBeLessThan(0.6);
    expect(run.sim.state).toMatchObject({ rewinds: 2, checkpoints: [2, 7, 9], duelsWon: ['scene-8-duel'] });
    expect(run.sim.ending).toBeNull();
  });
});

describe('엔딩 넷', () => {
  it('이긴 쪽 둘과 진 쪽 둘이고, 선택지와 글이 비어 있지 않다', () => {
    expect(ENDINGS.map(({ id }) => id)).toEqual(['A', 'B', 'C', 'D']);
    expect(endingsFor('won').map(({ id }) => id)).toEqual(['A', 'B']);
    expect(endingsFor('lost').map(({ id }) => id)).toEqual(['C', 'D']);
    for (const ending of ENDINGS) {
      for (const text of [ending.title, ending.choice, ending.reply, ending.scene]) expect(text.trim().length).toBeGreaterThan(0);
      // 화면 문구에 em dash를 쓰지 않는다
      expect(JSON.stringify(ending)).not.toContain('—');
    }
  });
});
