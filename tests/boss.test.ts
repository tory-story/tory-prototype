import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { DIALOGUES, ENDINGS, endingsFor } from '../src/config/dialogue';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import { findScene } from '../src/rooms/scenes';
import type { GameState } from '../src/state/gameState';
import type { Vine } from '../src/sim/vines';
import { FAR_ONLY, KEEP_AWAY } from './bossRun';
import { Duelist, mashE, OLD_REWIND } from './duelist';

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
  lights: DEFAULTS.tail.sections - 1,
};

/** 보스가 덩굴만 쏘게 하는 설정과 덫만 깔게 하는 설정. 다른 공격은 닿을 수 없는 거리에만 쓴다. */
// 연사(2026-12-15)는 무게 0으로 끈다. 연사는 아래 '덩굴 연사' 테스트가 따로 본다
const SHOT_ONLY = { ...FAR_ONLY, 'bossTrap.weight': 0, 'bossVolley.weight': 0 };
const TRAP_ONLY = { ...FAR_ONLY, 'bossShot.weight': 0, 'bossVolley.weight': 0 };
/** 보스가 연사만 하게 하는 설정 */
const VOLLEY_ONLY = { ...FAR_ONLY, 'bossShot.weight': 0, 'bossTrap.weight': 0 };

/** 보스의 대사를 닫고 싸움이 시작될 때까지 돌린다 */
function fighting(run: Duelist): Duelist {
  run.seconds(FIXED_DT);
  expect(run.sim.dialogue).toMatchObject({ talker: BOSS.id, speaker: '나루' });
  expect(run.duel.phase).toBe('waiting');
  run.closeLines();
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
    expect(run.sim.dialogue?.text).toBe(DIALOGUES['scene-10-boss-before'][0].text);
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
    // 맞은 순간 세상이 멈춘 동안(hurt.freezeBig까지)에는 묶인 시간이 흐르지 않는다
    run.seconds(DEFAULTS.hurt.freezeBig + DEFAULTS.bossVine.bindSeconds + FIXED_DT);
    expect(run.duel.bound).toBe(false);
  });

  it('날아오는 덩굴을 꼬리로 치면 끊어지고 맞지 않는다', () => {
    const run = fighting(new Duelist('B', AT_10, SHOT_ONLY, ARRIVED));
    run.until(() => run.duel.vines.length > 0, 10);
    // 1타는 누르고 조금 뒤(그림의 5번 장)부터 맞아, 덩굴이 몸 앞 2.2~2.9m에 있을 때 누르면 늘 끊긴다(1초에 7m라 약 0.1초 폭, 2026-12-15에 잼).
    // 3.0~3.2m에서는 꼬리의 흔들림에 따라 끊기기도 하고 안 끊기기도 하므로 가운데에서 누른다
    run.until(() => nearestVine(run) < 2.6, 4);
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

  it('덩굴 연사는 낮게, 높게, 낮게 세 발이고, 예고의 줄이 발마다 그 높이에 뜬다', () => {
    const run = fighting(new Duelist('B', AT_10, VOLLEY_ONLY, ARRIVED));
    const { bossVine } = DEFAULTS;
    const heights: number[] = [];
    const warned: number[] = [];
    // 새로 생긴 덩굴을 생긴 차례대로 본다
    const seen = new Set<Vine>();
    run.until(() => {
      const warning = run.duel.shotWarning;
      if (warning && run.foe.attack?.group === 'bossVolley') warned[run.foe.strike] = BOSS.floorY - warning.y;
      run.seconds(FIXED_DT);
      for (const vine of run.duel.vines) {
        if (seen.has(vine)) continue;
        seen.add(vine);
        heights.push(BOSS.floorY - vine.y);
      }
      return heights.length >= 3;
    }, 8);
    expect(heights).toHaveLength(3);
    const expected = [bossVine.height, bossVine.highHeight, bossVine.height];
    heights.forEach((height, i) => expect(height).toBeCloseTo(expected[i], 6));
    expect(warned).toHaveLength(3);
    warned.forEach((height, i) => expect(height).toBeCloseTo(expected[i], 6));
  });

  it('연사의 높은 덩굴은 서 있는 토리의 머리 위로 지나가고, 뛰어오르면 맞는다', () => {
    const { bossVine } = DEFAULTS;
    for (const jump of [false, true]) {
      const run = fighting(new Duelist('B', AT_10, { ...VOLLEY_ONLY, 'duel.toriHealth': 10000 }, ARRIVED));
      const high = (): Vine | undefined => run.duel.vines.find((vine) => Math.abs(BOSS.floorY - vine.y - bossVine.highHeight) < 1e-6);
      run.until(() => high() !== undefined, 8);
      const vine = high()!;
      expect(vine).toBeDefined();
      const reach = (): number => vine.direction * (run.center.x - vine.tipX) - TORSO_HALF;
      // 앞선 낮은 덩굴에 맞았으면 맞은 뒤 무적이 풀리도록 높은 덩굴이 1.5m 앞에 올 때까지 기다린다
      run.until(() => reach() < 1.5, 2);
      const hurts = run.events.filter((event) => event === 'tori-hurt').length;
      if (jump) {
        run.until(() => reach() < 0.9, 1);
        run.input.pressed.jump = true;
      }
      run.until(() => run.events.filter((event) => event === 'tori-hurt').length > hurts || reach() < -DEFAULTS.bossVine.length - 2 * TORSO_HALF, 1.5);
      expect(run.events.filter((event) => event === 'tori-hurt').length > hurts).toBe(jump);
    }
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

  // 물러나기와 몰림은 2026-12-16부터 게임에서 꺼 두었다(KEEP_AWAY). 붙어서 치는 토리를 칠 수단이 없어, 가까이에서 쓰는 공격으로 바꿨다
  it('keepAwayGap을 켜면 토리가 다가갈 때 물러나고, 벽에 몰리면 더 물러나지 못한다', () => {
    const run = fighting(new Duelist('B', AT_10, { ...KEEP_AWAY, 'boss.measureMinSeconds': 20, 'boss.measureMaxSeconds': 20 }, ARRIVED));
    const start = run.foe.x;
    run.input.moveX = 1;
    run.until(() => run.foe.cornered, 10);
    run.input.moveX = 0;
    expect(run.foe.cornered).toBe(true);
    expect(run.foe.x).toBeGreaterThan(start + 1);
    // 오른쪽 벽에 붙었다. 더 걸어 붙어도 물러나지 않는다.
    expect(BOSS.right - (run.foe.x + run.foe.width / 2)).toBeLessThan(0.45);
    const cornered = run.foe.x;
    run.input.moveX = 1;
    run.seconds(1);
    expect(Math.abs(run.foe.x - cornered)).toBeLessThan(0.15);
    // 몰렸을 때는 피해를 다 받고, 아닐 때는 줄여 받는다
    const health = run.foe.health;
    run.foe.hurt(10, 0, run.center.x);
    expect(health - run.foe.health).toBeCloseTo(10, 6);
  });

  it('보스를 맞혀 체력을 깎을 때마다 영혼 빛이 나와 토리에 닿으면 꼬리 게이지가 tailGauge.boss만큼 찬다(PLAN 6.2, 2026-12-15)', () => {
    const run = fighting(new Duelist('B', AT_10, { 'boss.measureMinSeconds': 20, 'boss.measureMaxSeconds': 20 }, { ...ARRIVED, gauge: 0 }));
    run.foe.hurt(10, 0, run.center.x);
    run.seconds(0.05);
    expect(run.sim.souls.length).toBeGreaterThan(0);
    expect(run.sim.state.gauge).toBe(0);
    run.seconds(1.5);
    expect(run.sim.souls).toHaveLength(0);
    expect(run.sim.state.gauge).toBeCloseTo(DEFAULTS.tailGauge.boss, 6);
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

  it('keepAwayGap을 켜면 벽에 몰린 채 cornerSeconds가 지났을 때 웅크려 예고한 뒤 토리를 뛰어넘어 반대쪽에 내려선다', () => {
    const { boss } = DEFAULTS;
    // 공격하지 않게 거리 재기를 길게 둔다
    const run = fighting(new Duelist('B', AT_10, { ...KEEP_AWAY, 'boss.measureMinSeconds': 20, 'boss.measureMaxSeconds': 20 }, ARRIVED));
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
  // 2페이즈를 켠 채 같은 입력이 이기지 못하는 것은 tests/boss2.test.ts가 본다. 여기서는 닿지 못하는 매달림을 꺼서, 바닥에서 쓰는 공격만으로도
  // 막는지 본다. 2026-12-16에 뛰어 빠져나오기(KEEP_AWAY)를 가까이에서 쓰는 공격으로 바꿨다(개발 담당: 맞으면서 해도 안 죽고 금방 깬다)
  it('2페이즈를 꺼도 보스 쪽으로 걸으며 J만 연타하면 보스의 체력을 절반도 깎지 못하고 쓰러진다', () => {
    for (const period of [0.1, 0.3, 0.5]) {
      // 처음 쓰러질 때까지만 본다. 잔상을 골라 돌아가면 싸움이 이어진다
      const run = fighting(new Duelist('B', AT_10, { ...OLD_REWIND, 'boss2.enabled': false }, ARRIVED));
      let last = -1;
      let time = 0;
      run.until(() => {
        run.input.moveX = Math.sign(run.foe.x - run.center.x);
        run.input.pressed.attack = time - last >= period - 1e-9;
        if (run.input.pressed.attack) last = time;
        time += FIXED_DT;
        return run.duel.phase !== 'fighting';
      }, 60);
      expect(run.duel.phase, `${period}`).toBe('downed');
      expect(run.foe.health, `${period}`).toBeGreaterThan(run.foe.maxHealth / 2);
    }
  });

  it('토리와의 거리로 공격을 고른다. 붙어 있으면 가까이에서 쓰는 공격을, 멀리 있으면 멀리서 쓰는 공격을 쓴다', () => {
    const used = (near: boolean): Set<string> => {
      const run = fighting(new Duelist('B', AT_10, { 'duel.toriHealth': 100000, 'boss2.enabled': false, 'bossStage.enabled': false }, ARRIVED));
      const groups = new Set<string>();
      let was = run.foe.phase;
      run.seconds(60, () => {
        const away = Math.abs(run.foe.x - run.center.x);
        const toward = Math.sign(run.foe.x - run.center.x);
        // 멀리 있을 때는 보스와 가장 먼 벽 쪽에 선다
        run.input.moveX = near ? (away > 1 ? toward : 0) : Math.abs((toward > 0 ? BOSS.left + 1 : BOSS.right - 1) - run.center.x) > 0.2 ? -toward : 0;
        const gap = run.foe.gapTo(run.center.x, TORSO_HALF);
        // 예고를 시작한 순간의 거리로 본다. 뒤로 뛴 다음에는 따라붙은 토리 앞에서도 멀리서 쓰는 공격을 잇고(boss.hopChains), 연사는 발마다
        // 예고가 다시 있어서, 거리를 재다가(measure) 고른 공격만 센다
        if (run.foe.phase === 'windup' && was === 'measure' && (near ? gap < 1.3 : gap > 2.2)) groups.add(run.foe.attack!.group);
        was = run.foe.phase;
      });
      return groups;
    };
    const close = used(true);
    for (const group of ['bossClaw', 'bossSpin']) expect(close, group).toContain(group);
    for (const group of ['bossShot', 'bossPounce', 'bossVolley']) expect(close, group).not.toContain(group);
    const far = used(false);
    for (const group of ['bossShot', 'bossPounce', 'bossVolley']) expect(far, group).toContain(group);
    for (const group of ['bossClaw', 'bossSpin', 'bossHop']) expect(far, group).not.toContain(group);
  });

  it('쓰러진 채 시간이 다 되면 진 쪽 엔딩의 선택지가 뜬다(배드엔딩 화면이 아니다)', () => {
    const run = fighting(new Duelist('B', AT_10, { ...OLD_REWIND, 'duel.toriHealth': 1 }, ARRIVED));
    run.until(() => run.duel.phase === 'downed', 30);
    expect(run.duel.phase).toBe('downed');
    expect(run.sim.ending).toBeNull();
    run.seconds(DEFAULTS.duel.downSeconds + 0.5);
    expect(run.duel.phase).toBe('lost');
    expect(run.sim.ending).toBe('lost');
    expect(run.sim.eliminated).toBe(false);
  });

  it('자를 가시가 없으면 버둥거려도 자르지 못하고 진 쪽 엔딩으로 간다', () => {
    const run = fighting(new Duelist('B', AT_10, { 'duel.toriHealth': 1 }, { ...ARRIVED, lights: 0, rewinds: 3 }));
    run.until(() => run.duel.phase === 'downed', 30);
    run.seconds(DEFAULTS.duel.downSeconds + 0.5, mashE(run));
    expect(run.events).not.toContain('cut');
    expect(run.sim.ending).toBe('lost');
  });

  it('예전 회귀: 쓰러진 뒤 E를 연타해 자르면 #9의 입구로 회귀한다', () => {
    const run = fighting(new Duelist('B', AT_10, { ...OLD_REWIND, 'duel.toriHealth': 1 }, ARRIVED));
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
      for (const text of [ending.title, ending.choice, ending.reply, ...ending.scene]) expect(text.trim().length).toBeGreaterThan(0);
      // 화면 문구에 em dash를 쓰지 않는다
      expect(JSON.stringify(ending)).not.toContain('—');
    }
  });
});
