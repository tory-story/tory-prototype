import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { DIALOGUES } from '../src/config/dialogue';
import { weaponStats } from '../src/config/weapons';
import type { WeaponId } from '../src/config/weapons';
import { initPhysics } from '../src/physics/world';
import type { SimEvent } from '../src/sim/simulation';
import { Duelist, mashE, OLD_REWIND } from './duelist';
import { above, ARRIVED, AT_10, BOSS, cutRope, FAR_ONLY, fighting, hanging, KEEP_AWAY, mount, NO_ROCKS, QUIET, rallied, walkTo } from './bossRun';
import { Flawless, humanBoss } from './humanPlayer';

beforeAll(() => initPhysics());

const { boss, boss2, bossRock } = DEFAULTS;
/** 결투장의 가운데(두 발판 사이의 바닥) */
const MIDDLE = (BOSS.left + BOSS.right) / 2;
/** 평소 배율의 화면에 보이는 높이(m, 결투장 바닥에서). 보스전의 시야를 고정한 뒤(camera.arenaFixed)에는 더 높이까지 보인다(tests/arenaCamera.test.ts) */
const SCREEN_TOP = 6.2;

/** 보스의 발밑 높이(m, 결투장 바닥에서) */
const feet = (run: Duelist): number => above(run.foe.body.translation().y + run.foe.height / 2);
const count = (run: Duelist, event: SimEvent): number => run.events.filter((seen) => seen === event).length;
const withWeapon = (weapon: WeaponId | null) => ({ ...ARRIVED, weapon });
/** 쓰러지지 않는 토리. 이긴 뒤의 차례를 볼 때 값이 바뀌어도 끝까지 가게 한다. 예전의 정해 둔 입력(pilot)은 덩굴을 끊기만 하고 피하지 않아, 실제 피해로는 끝까지 가지 못한다 */
const STURDY = { 'duel.toriHealth': 10000 };

/**
 * #10의 보스전 2페이즈(PLAN 7.9와 10절 묶음 더). 체력 절반에서 대사를 하고 위로 올라가는 것, 위쪽 발판, 바위 조각, 줄 끊기,
 * 떨어져 굳은 동안의 피해, 그리고 처음부터 끝까지 치르는 정해 둔 입력을 본다. 1페이즈는 tests/boss.test.ts가 본다.
 */
describe('#10의 보스전 2페이즈', () => {
  it('1페이즈의 타는 보스의 체력을 절반 밑으로 깎지 못하고, 절반에 닿으면 보스가 서서 대사를 한 번 한다', () => {
    const run = fighting(new Duelist('B', AT_10, QUIET, ARRIVED));
    const half = run.foe.maxHealth * boss2.atHealth;
    expect(run.duel.perches).toHaveLength(0);
    rallied(run);
    expect(run.foe.health).toBeCloseTo(half, 6);
    expect(run.foe.phase).toBe('taunt');
    expect(run.sim.dialogue?.text).toBe(DIALOGUES['scene-10-boss-phase2'][0].text);
    expect(count(run, 'phase-two')).toBe(1);
    // 대사가 떠 있는 동안에는 맞지 않고, 닫을 때까지 서서 기다린다. 발판은 자리만 정해지고 아직 굳지 않는다
    expect(run.foe.hurt(50, 0, run.center.x)).toBe(0);
    run.seconds(3);
    expect(run.foe.phase).toBe('taunt');
    expect(run.sim.dialogue).not.toBeNull();
    expect(run.foe.health).toBeCloseTo(half, 6);
    expect(run.duel.perches).toHaveLength(2);
    expect(run.duel.perches.every(({ body }) => body === null)).toBe(true);
  });

  it('대사를 닫으면 보스가 토리에게서 먼 쪽 자리로 올라가 매달리고, 위쪽 발판 둘이 굳는다', () => {
    const run = rallied(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS }, ARRIVED)));
    run.nextLine();
    run.until(() => run.foe.phase === 'ride', boss2.tauntSeconds + 0.2);
    expect(run.foe.phase).toBe('ride');
    // 토리는 결투장 왼쪽에 있어 보스는 오른쪽 자리로 간다
    expect(run.foe.perch).toBe(1);
    // 올라가는 동안에는 맞지 않는다
    expect(run.foe.hurt(50, 0, run.center.x)).toBe(0);
    run.seconds(FIXED_DT * 2);
    expect(run.events).toContain('boss-climb');
    expect(run.duel.perches.every(({ body }) => body !== null)).toBe(true);
    const [left, right] = run.duel.perches.map(({ box }) => box);
    expect(left.left - BOSS.left).toBeCloseTo(boss2.platformInset, 6);
    expect(left.right - left.left).toBeCloseTo(boss2.platformWidth, 6);
    expect(BOSS.right - right.right).toBeCloseTo(boss2.platformInset, 6);
    expect(right.right - right.left).toBeCloseTo(boss2.platformWidth, 6);
    expect(above(left.top)).toBeCloseTo(boss2.platformHeight, 6);
    expect(above(right.top)).toBeCloseTo(boss2.platformHeight, 6);
    let highest = 0;
    run.until(() => {
      highest = Math.max(highest, feet(run) + run.foe.height);
      return run.foe.phase === 'hang';
    }, boss2.climbSeconds + 0.2);
    expect(run.foe.phase).toBe('hang');
    run.seconds(0.1);
    // 매달린 자리는 오른쪽 발판의 바깥 끝에서 hangGap만큼 벽 쪽이고, 발밑이 hangHeight다
    expect(run.foe.x).toBeCloseTo(right.right + boss2.hangGap, 2);
    expect(feet(run)).toBeCloseTo(boss2.hangHeight, 2);
    // 올라가는 동안 머리가 화면 위 끝을 넘지 않는다
    expect(highest).toBeLessThan(SCREEN_TOP);
  });

  it('매달린 동안에는 체력 대신 줄이 상하고, ropeHits번째 타에 끊겨 떨어진다', () => {
    const run = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS }, ARRIVED)));
    const health = run.foe.health;
    expect(run.foe.ropeLeft).toBe(boss2.ropeHits);
    for (let hit = 1; hit < boss2.ropeHits; hit += 1) {
      // 히트스톱과 타격 자국이 빈틈에 친 타와 같게 그 타의 세기를 돌려준다
      expect(run.foe.hurt(10, 0, run.center.x)).toBe(10);
      run.seconds(FIXED_DT);
      expect(run.foe.ropeLeft).toBe(boss2.ropeHits - hit);
      expect(run.foe.phase).toBe('hang');
      expect(count(run, 'rope-hit')).toBe(hit);
    }
    run.foe.hurt(10, 0, run.center.x);
    expect(run.foe.phase).toBe('plunge');
    run.seconds(FIXED_DT);
    expect(count(run, 'rope-cut')).toBe(1);
    expect(run.foe.health).toBe(health);
    // 떨어지는 동안에는 맞지 않는다
    expect(run.foe.hurt(10, 0, run.center.x)).toBe(0);
  });

  // 2026-12-16까지는 표창 한 번에 끊겨, 매달리는 부분이 표창 한 번에 끝났다
  it('덩굴을 끊는 무기는 한 번에 줄의 절반을 끊고, ropeHits가 0이면 그 무기로만 끊긴다', () => {
    const cutter = weaponStats(DEFAULTS, 'cutter');
    expect(cutter.cutsVines).toBe(true);
    const run = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS }, ARRIVED)));
    run.foe.hurt(10, 0, run.center.x, cutter);
    expect(run.foe.phase).toBe('hang');
    expect(run.foe.ropeLeft).toBe(Math.floor(boss2.ropeHits / 2));
    run.foe.hurt(10, 0, run.center.x, cutter);
    expect(run.foe.phase).toBe('plunge');

    const strict = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS, 'boss2.ropeHits': 0 }, ARRIVED)));
    for (let i = 0; i < 5; i += 1) expect(strict.foe.hurt(10, 0, strict.center.x)).toBe(0);
    expect(strict.foe.phase).toBe('hang');
    strict.foe.hurt(10, 0, strict.center.x, cutter);
    expect(strict.foe.phase).toBe('plunge');
  });

  it('줄이 끊긴 보스는 그 자리의 바닥에 떨어져 stunSeconds 동안 굳고, 그동안 피해를 다 받은 뒤 토리에게서 먼 쪽으로 다시 오른다', () => {
    const hidden = weaponStats(DEFAULTS, 'hidden');
    for (const toriSide of [-1, 1]) {
      // 한 번 떨어져 깎이는 체력의 상한(fallDamage)은 아래의 따로 된 테스트가 본다. 표창으로 끊어 더 크게 다치는 것(무기 상성)은
      // tests/bossMatch.test.ts가 본다
      const run = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS, 'boss2.fallDamage': 0, 'boss2.maxFalls': 0, 'bossMatch.enabled': false, 'boss.openingHits': 0 }, ARRIVED)));
      // 보스는 오른쪽 자리에 매달려 있다. 토리가 오른쪽 발판 밑으로 가 있으면 떨어진 보스는 왼쪽 자리로 오른다
      if (toriSide > 0) walkTo(run, BOSS.right - boss2.platformInset - boss2.platformWidth / 2);
      const x = run.foe.x;
      cutRope(run);
      let fell = 0;
      run.until(() => {
        fell += FIXED_DT;
        return run.foe.phase === 'grounded';
      }, boss2.fallSeconds + 0.2);
      expect(run.foe.phase).toBe('grounded');
      expect(Math.abs(fell - boss2.fallSeconds)).toBeLessThan(0.05);
      run.seconds(0.1);
      expect(run.events).toContain('boss-crash');
      expect(run.foe.x).toBeCloseTo(x, 1);
      expect(feet(run)).toBeCloseTo(0, 1);
      // 굳은 동안에는 막지 못해 피해를 다 받고, openingHits가 0이면 맞아도 굳음이 풀리지 않는다. 숨은 무기의 빈틈 배율도 곱해진다
      const health = run.foe.health;
      expect(run.foe.hurt(10, 0, run.center.x)).toBeCloseTo(10, 6);
      expect(run.foe.hurt(10, 0, run.center.x, hidden)).toBeCloseTo(10 * hidden.openingDamage, 6);
      expect(health - run.foe.health).toBeCloseTo(10 + 10 * hidden.openingDamage, 6);
      expect(run.foe.phase).toBe('grounded');
      let stunned = 0.1;
      run.until(() => {
        stunned += FIXED_DT;
        return run.foe.phase === 'ride';
      }, boss2.stunSeconds + 0.2);
      expect(run.foe.phase).toBe('ride');
      expect(Math.abs(stunned - boss2.stunSeconds)).toBeLessThan(0.05);
      // 다시 오를 때마다 새 줄이고, 넘어갈 때의 대사는 다시 뜨지 않는다
      expect(run.foe.perch).toBe(-toriSide);
      expect(run.foe.ropeLeft).toBe(boss2.ropeHits);
      let highest = 0;
      run.until(() => {
        highest = Math.max(highest, feet(run) + run.foe.height);
        return run.foe.phase === 'hang';
      }, boss2.climbSeconds + 0.2);
      expect(run.foe.phase).toBe('hang');
      expect(highest).toBeLessThan(SCREEN_TOP);
      expect(run.sim.dialogue).toBeNull();
      expect(count(run, 'phase-two')).toBe(1);
      expect(count(run, 'boss-climb')).toBe(2);
    }
  });

  it('떨어진 보스는 boss.openingHits번 맞으면 움찔한 뒤 다시 오르고, 움찔하는 동안 또 치면 막힌다', () => {
    const run = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS, 'boss2.maxFalls': 0, 'bossMatch.enabled': false }, ARRIVED)));
    cutRope(run);
    run.until(() => run.foe.phase === 'grounded', boss2.fallSeconds + 0.2);
    expect(run.foe.openSeconds).toBe(boss2.stunSeconds);
    expect(run.foe.hurt(5, 0, run.center.x)).toBeCloseTo(5, 6);
    expect(run.foe.phase).toBe('grounded');
    expect(run.foe.openSeconds).toBeNull();
    expect(run.foe.hurt(5, 0, run.center.x)).toBeCloseTo(5 * DEFAULTS.boss.guardDamage, 6);
    run.seconds(DEFAULTS.boss.staggerSeconds + FIXED_DT * 2);
    expect(run.foe.phase).toBe('ride');
  });

  // 2026-12-15. 숨은 무기는 떨어진 보스를 한 번에 2페이즈 끝까지 깎았고, 근접 강타 무기는 네 번 넘게 떨어뜨려야 했다
  it('maxFalls번 떨어지면 하나도 깎이지 않았어도 다시 오르지 않고 바닥에서 포효한 뒤 끝까지 싸운다', () => {
    const run = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS, 'boss2.maxFalls': 2 }, ARRIVED)));
    const health = run.foe.health;
    for (const after of ['ride', 'roar']) {
      run.until(() => run.foe.phase === 'hang', boss2.climbSeconds + 0.5);
      cutRope(run);
      run.until(() => run.foe.phase === 'grounded', boss2.fallSeconds + 0.2);
      run.until(() => run.foe.phase !== 'grounded', 5);
      expect(run.foe.phase).toBe(after);
    }
    expect(run.foe.health).toBe(health);
    expect(run.foe.part).toBe(3);
  });

  it('떨어질 때마다 상한까지 깎아도 maxFalls번을 채우기 전에는 매달리는 부분이 끝나지 않는다', () => {
    const most = Math.max(boss2.fallDamage, DEFAULTS.bossMatch.starFallDamage);
    expect(most * boss2.maxFalls).toBeLessThanOrEqual(boss2.atHealth - boss2.returnHealth + 1e-9);
  });

  it('한 번 떨어진 동안 fallDamage만큼 깎이면 일찍 다시 오르고, 다음에 줄이 끊길 때까지 그 밑으로 깎이지 않는다', () => {
    const run = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS, 'boss2.maxFalls': 0, 'bossMatch.enabled': false, 'boss.openingHits': 0 }, ARRIVED)));
    cutRope(run);
    run.until(() => run.foe.phase === 'grounded', boss2.fallSeconds + 0.2);
    const health = run.foe.health;
    const cap = run.foe.maxHealth * boss2.fallDamage;
    run.foe.hurt(cap * 0.6, 0, run.center.x);
    run.seconds(0.1);
    expect(run.foe.phase).toBe('grounded');
    run.foe.hurt(cap, 0, run.center.x);
    expect(health - run.foe.health).toBeCloseTo(cap, 6);
    run.seconds(0.1);
    expect(run.foe.phase).toBe('ride');
    run.until(() => run.foe.phase === 'hang', boss2.climbSeconds + 0.5);
    // 매달린 동안 타는 줄만 상하고, 다시 끊기면 새로 깎을 수 있다
    cutRope(run);
    run.until(() => run.foe.phase === 'grounded', boss2.fallSeconds + 0.2);
    run.foe.hurt(5, 0, run.center.x);
    expect(health - cap - run.foe.health).toBeCloseTo(5, 6);
  });

  it('매달린 보스는 쉬고, 토리가 있는 자리를 예고하고, 그 자리에 바위 조각을 떨어뜨리기를 dropsPerSide번 한 뒤 건너편으로 옮겨 간다', () => {
    const run = fighting(new Duelist('B', AT_10, QUIET, ARRIVED));
    walkTo(run, MIDDLE);
    hanging(run);
    const first = run.foe.perch;
    // 옮겨 가도 줄은 그대로다. 먼저 한 번 상하게 해 둔다
    run.foe.hurt(10, 0, run.center.x);
    const health = run.duel.toriHealth;
    let waited = 0;
    run.until(() => {
      waited += FIXED_DT;
      return run.duel.rockWarning !== null;
    }, boss2.dropWaitSeconds + 0.2);
    expect(Math.abs(waited - boss2.dropWaitSeconds)).toBeLessThan(0.05);
    const warning = run.duel.rockWarning!;
    expect(warning.x).toBeCloseTo(run.center.x, 1);
    expect(warning.y).toBeCloseTo(BOSS.floorY, 6);
    expect(run.duel.rocks).toHaveLength(0);
    // 예고가 뜬 뒤에 비켜도 예고한 자리에 떨어진다. 걸어서 비키면 맞지 않는다
    let warned = 0;
    run.until(() => {
      run.input.moveX = -1;
      warned += FIXED_DT;
      return run.duel.rocks.length > 0;
    }, bossRock.warnSeconds + 0.2);
    run.input.moveX = 0;
    expect(Math.abs(warned - bossRock.warnSeconds)).toBeLessThan(0.05);
    expect(run.events).toContain('rock-fall');
    const [rock] = run.duel.rocks;
    expect(rock.x).toBeCloseTo(warning.x, 6);
    // 정한 높이에서 떨어지기 시작한다. 그 높이가 화면 위 끝 밖인지는 tests/arenaCamera.test.ts가 본다
    expect(above(rock.y)).toBeGreaterThan(bossRock.dropHeight - 0.2);
    run.until(() => run.events.includes('rock-break'), 1.5);
    expect(run.events).toContain('rock-break');
    expect(run.events).not.toContain('tori-hurt');
    expect(run.duel.toriHealth).toBe(health);

    const cycle = (boss2.dropWaitSeconds + bossRock.warnSeconds) * boss2.dropsPerSide + boss2.dropWaitSeconds;
    run.until(() => run.foe.phase === 'ride', cycle);
    expect(run.foe.phase).toBe('ride');
    expect(count(run, 'rock-fall')).toBe(boss2.dropsPerSide);
    expect(run.foe.perch).toBe(-first);
    // 옮겨 가는 동안에는 맞지 않는다
    expect(run.foe.hurt(10, 0, run.center.x)).toBe(0);
    let swung = 0;
    let highest = 0;
    run.until(() => {
      swung += FIXED_DT;
      highest = Math.max(highest, feet(run) + run.foe.height);
      return run.foe.phase === 'hang';
    }, boss2.swingSeconds + 0.2);
    expect(run.foe.phase).toBe('hang');
    expect(Math.abs(swung - boss2.swingSeconds)).toBeLessThan(0.05);
    expect(highest).toBeLessThan(SCREEN_TOP);
    run.seconds(0.1);
    const [left, right] = run.duel.perches.map(({ box }) => box);
    expect(run.foe.x).toBeCloseTo(first > 0 ? left.left - boss2.hangGap : right.right + boss2.hangGap, 2);
    expect(feet(run)).toBeCloseTo(boss2.hangHeight, 2);
    expect(run.foe.ropeLeft).toBe(boss2.ropeHits - 1);
  });

  it('토리가 보스가 매달린 쪽 발판 밑에 와 있으면 다 떨어뜨려도 건너편으로 옮겨 가지 않는다(stayWhileNear, 끄면 옮겨 간다)', () => {
    const cycle = (boss2.dropWaitSeconds + bossRock.warnSeconds) * boss2.dropsPerSide + boss2.dropWaitSeconds;
    for (const stay of [true, false]) {
      const run = fighting(new Duelist('B', AT_10, { ...QUIET, 'boss2.stayWhileNear': stay, 'duel.toriHealth': 10000 }, ARRIVED));
      walkTo(run, MIDDLE);
      hanging(run);
      const side = run.foe.perch;
      // 매달린 쪽 발판의 가운데 밑으로 간다. 바위 조각은 발판 위에서 부서진다
      const x = side < 0 ? BOSS.left + boss2.platformInset - boss2.platformWidth / 2 : BOSS.right - boss2.platformInset + boss2.platformWidth / 2;
      walkTo(run, x);
      run.seconds(cycle + 0.5);
      expect(run.foe.perch === side && run.foe.phase === 'hang').toBe(stay);
      if (stay) expect(count(run, 'rock-fall')).toBeGreaterThan(boss2.dropsPerSide);
    }
  });

  it('바위 조각에 맞으면 체력이 깎이고, 대시하는 동안에는 지나간다', () => {
    // 조각을 넓히고 대시를 짧게 해, 대시하는 내내 몸이 조각이 떨어지는 자리에 있게 한다
    const settings = { ...QUIET, 'bossRock.size': 1.2, 'dash.distance': 0.5 };
    for (const dash of [false, true]) {
      const run = fighting(new Duelist('B', AT_10, settings, ARRIVED));
      walkTo(run, MIDDLE);
      hanging(run);
      run.until(() => run.duel.rocks.length > 0, boss2.dropWaitSeconds + bossRock.warnSeconds + 0.2);
      const [rock] = run.duel.rocks;
      // 조각의 밑이 바닥에서 1.6m(토리의 머리 위 1m쯤)까지 내려오면 대시한다. 바닥에 닿아 부서질 때까지 약 0.1초다
      run.until(() => above(rock.y) - 0.6 < 1.6, 1);
      expect(rock.broken).toBeNull();
      if (dash) {
        run.input.moveX = 1;
        run.input.pressed.dash = true;
      }
      run.seconds(DEFAULTS.dash.seconds);
      run.input.moveX = 0;
      expect(run.events).toContain('rock-break');
      expect(run.events.includes('tori-hurt')).toBe(!dash);
      expect(run.duel.toriHealth).toBe(run.duel.toriMaxHealth - (dash ? 0 : bossRock.damage));
    }
  });

  it('발판 밑에 서 있으면 바위 조각이 발판 위에서 부서져 맞지 않고, 발판 위에 서 있으면 발판 위에서 맞는다', () => {
    const under = fighting(new Duelist('B', AT_10, QUIET, ARRIVED));
    walkTo(under, BOSS.left + boss2.platformInset + boss2.platformWidth / 2);
    hanging(under);
    const { top } = under.duel.perches[0].box;
    under.until(() => under.duel.rockWarning !== null, boss2.dropWaitSeconds + 0.2);
    expect(under.duel.rockWarning!.y).toBeCloseTo(top, 6);
    under.until(() => count(under, 'rock-break') >= boss2.dropsPerSide, 8);
    expect(count(under, 'rock-break')).toBe(boss2.dropsPerSide);
    expect(under.events).not.toContain('tori-hurt');
    expect(under.duel.toriHealth).toBe(under.duel.toriMaxHealth);

    // 발판에 오르는 동안에는 떨어뜨리지 않게 첫 예고를 늦춘다
    const over = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, 'boss2.dropWaitSeconds': 8 }, ARRIVED)));
    mount(over, 1, 1);
    over.until(() => over.duel.rockWarning !== null, 8);
    expect(over.duel.rockWarning!.y).toBeCloseTo(over.duel.perches[1].box.top, 6);
    over.until(() => over.events.includes('tori-hurt'), bossRock.warnSeconds + 1);
    expect(over.events).toContain('tori-hurt');
    expect(over.duel.toriHealth).toBe(over.duel.toriMaxHealth - bossRock.damage);
  });

  // 2026-12-09에 화면 없이 잰 것: 바닥에서 선 자리 14곳과 뛰는 때 31가지를 바꿔 가며 쳐도 맨꼬리, 숨은 무기, 근접 강타 무기, 덩굴을 끊는
  // 무기는 한 번도 닿지 않았다. 길에 놓이지 않은 빠른 무기는 꼬리를 치켜드는 동안에도 판정이 켜져 있어 434번 가운데 103번 닿았다.
  it('바닥에서 뛰어 쳐서는 매달린 보스에 닿지 않는다', () => {
    /** 매달린 보스의 밑과 옆의 바닥에서 뛰는 때와 누르는 때를 바꿔 가며 친다. 줄이 상한 횟수를 준다. */
    const leapAndStrike = (weapon: WeaponId | null, settings: Record<string, number>): number => {
      const run = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS, 'boss2.ropeHits': 99, ...settings }, withWeapon(weapon))));
      for (const offset of [-1, -0.4, 0.2]) {
        walkTo(run, run.foe.x + offset);
        // 뛴 뒤 delay초에 공격을 누른다. 음수면 공격을 먼저 누르고 뛴다(뛰어오른 꼭대기에서 2타가 나간다)
        for (const delay of [-0.5, 0, 0.15, 0.3]) {
          run.seconds(1.6, (time) => {
            const t = time - 0.6;
            if (Math.abs(t) < FIXED_DT / 2) run.input.pressed.jump = true;
            if (Math.abs(t - delay) < FIXED_DT / 2 || Math.abs(t - delay - 0.4) < FIXED_DT / 2) run.input.pressed.attack = true;
          });
          run.seconds(1);
        }
      }
      expect(run.foe.phase).toBe('hang');
      return count(run, 'rope-hit');
    };
    for (const weapon of [null, 'hidden', 'cutter'] as const) expect(leapAndStrike(weapon, {})).toBe(0);
    // 같은 입력이 낮게 매달린 보스에는 닿는다(입력이 헛도는 것이 아니다)
    expect(leapAndStrike(null, { 'boss2.hangHeight': 2 })).toBeGreaterThan(0);
  });

  // 꼬리를 더 자르고 온 토리도 줄을 끊을 수 있어야 한다. 정리는 보스전에서 지면 마지막으로 꼬리를 자르고 가장 짧은 꼬리로 다시 온다고 적었다.
  // 타격 판정은 꼬리가 짧아도 hit.minTailLength(0.83m)까지 늘여서 닿는 거리가 같다(sim/strike.ts의 hitSegments).
  it('발판 위의 바깥 끝에서 치면 1타가 매달린 보스에 닿는다. 꼬리를 세 번 다 잘랐어도 닿는다', () => {
    const cases: { weapon: WeaponId | null; lights: number | undefined }[] = [
      ...([null, 'hidden', 'heavy', 'cutter'] as const).map((weapon) => ({ weapon, lights: ARRIVED.lights })),
      { weapon: null, lights: 1 },
      { weapon: null, lights: 0 },
    ];
    for (const { weapon, lights } of cases) {
      const run = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS }, { ...withWeapon(weapon), lights })));
      mount(run, 1);
      run.input.pressed.attack = true;
      run.seconds(1.3);
      expect(run.foe.ropeLeft, `${weapon}`).toBeLessThanOrEqual(weaponStats(DEFAULTS, weapon).cutsVines ? boss2.ropeHits / 2 : boss2.ropeHits - 1);
      expect(run.foe.health).toBeCloseTo(run.foe.maxHealth * boss2.atHealth, 6);
    }
  });

  // 2026-12-14까지는 위쪽 발판에서 대시 점프를 뛰면 몸통 가운데가 바닥에서 4.76m까지 떴다. 벽이 duel.wallHeight(4m)일 때는 넘어가 결투장 밖에
  // 내려섰다. 2026-12-15에 대시 점프를 1.5m로 낮춘 뒤로는(10절 8단계) 3.85m까지 뜨고, 벽은 그대로 boss2.wallHeight(7m)다.
  it('발판 위에서 바깥쪽으로 대시 점프를 뛰어도 결투장 벽을 넘지 못한다', () => {
    for (const i of [0, 1]) {
      const run = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS }, ARRIVED)));
      expect(above(run.duel.wallBoxes[0].top)).toBeCloseTo(boss2.wallHeight, 6);
      mount(run, i, 0.7);
      const outward = i === 0 ? -1 : 1;
      let step = 0;
      let peak = 0;
      run.seconds(2.5, () => {
        run.input.moveX = outward;
        if (step === 0) run.input.pressed.dash = true;
        if (step === 1) run.input.pressed.jump = true;
        step += 1;
        peak = Math.max(peak, above(run.center.y));
      });
      run.input.moveX = 0;
      // 대시 점프가 제대로 뛰어졌는지 본다
      expect(peak).toBeGreaterThan(boss2.platformHeight + DEFAULTS.jump.height * 0.9);
      expect(run.center.x).toBeGreaterThan(BOSS.left);
      expect(run.center.x).toBeLessThan(BOSS.right);
    }
  });

  // 사용자가 2026-12-07에 "붙어서 J만 계속 누르면 무조건 이긴다"고 짚은 입력이다. 2페이즈가 있으면 이 입력은 보스의 체력을 절반까지만 깎고
  // 그 뒤로는 닿지 못한다. 2026-12-09 측정(90초까지): 무기 다섯, 시드 셋, 누르는 간격 셋(0.1, 0.3, 0.5초)의 45가지 가운데 이긴 것이 없다.
  it('보스 쪽으로 걸으며 J만 누르는 입력은 무기를 바꿔도 보스의 체력을 절반 밑으로 깎지 못한다', () => {
    for (const weapon of [null, 'hidden', 'heavy', 'cutter'] as const) {
      const run = fighting(new Duelist('B', AT_10, {}, withWeapon(weapon)));
      let last = -1;
      run.seconds(60, (time) => {
        run.input.moveX = 0;
        if (run.sim.dialogue) {
          if (Math.round(time / FIXED_DT) % 20 === 0) run.input.pressed.nextLine = true;
          return;
        }
        if (run.duel.phase !== 'fighting') return;
        run.input.moveX = Math.sign(run.foe.x - run.center.x);
        if (time - last >= 0.3) {
          run.input.pressed.attack = true;
          last = time;
        }
      });
      expect(run.duel.phase).not.toBe('won');
      expect(run.foe.health).toBeGreaterThanOrEqual(run.foe.maxHealth * boss2.atHealth - 1e-6);
      expect(run.events).not.toContain('rope-cut');
    }
  });

  it('2페이즈에서 바위 조각에 쓰러지면 보스는 매달린 채 기다리고, 시간이 다 되면 진 쪽 엔딩의 선택지가 뜬다', () => {
    const run = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...OLD_REWIND, 'duel.toriHealth': 1 }, ARRIVED)));
    // 시작 자리는 왼쪽 발판 밑이라 조각이 닿지 않는다. 가운데 바닥으로 나가 선다
    walkTo(run, MIDDLE, 1.5);
    run.until(() => run.duel.phase === 'downed', 10);
    expect(run.duel.phase).toBe('downed');
    const dropped = count(run, 'rock-fall');
    run.seconds(DEFAULTS.duel.downSeconds - 0.5);
    // 세는 동안 보스는 줄에 매달린 채이고, 바위 조각을 더 떨어뜨리지 않는다
    expect(run.foe.phase).toBe('hang');
    expect(feet(run)).toBeCloseTo(boss2.hangHeight, 1);
    expect(count(run, 'rock-fall')).toBe(dropped);
    expect(run.duel.rocks).toHaveLength(0);
    run.seconds(1);
    expect(run.duel.phase).toBe('lost');
    expect(run.sim.ending).toBe('lost');
  });

  it('예전 회귀: 2페이즈에서 쓰러진 뒤 E를 연타해 자르면 #9의 입구로 회귀하고, 보스전은 발판 없이 1페이즈부터 다시 시작한다', () => {
    const run = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...OLD_REWIND, 'duel.toriHealth': 1 }, ARRIVED)));
    walkTo(run, MIDDLE, 1.5);
    run.until(() => run.duel.phase === 'downed', 10);
    run.seconds(2.5, mashE(run));
    expect(run.events).toContain('cut');
    run.until(() => !run.sim.rewinding && !run.sim.waking, 10);
    expect(run.sim.state.rewinds).toBe(2);
    expect(run.duel.phase).toBe('waiting');
    expect(run.duel.perches).toHaveLength(0);
    expect(run.duel.rocks).toHaveLength(0);
    expect(run.foe.second).toBe(false);
    expect(run.foe.health).toBe(run.foe.maxHealth);
  });

  it('boss2.enabled를 끄면 2페이즈 없이 체력 0까지 싸우고, 벽도 duel.wallHeight 그대로다', () => {
    const run = fighting(new Duelist('B', AT_10, { ...QUIET, 'boss2.enabled': false }, ARRIVED));
    expect(above(run.duel.wallBoxes[0].top)).toBeCloseTo(DEFAULTS.duel.wallHeight, 6);
    for (let i = 0; i < 60 && !run.foe.defeated; i += 1) run.foe.hurt(50, 0, run.center.x);
    expect(run.foe.defeated).toBe(true);
    expect(run.foe.second).toBe(false);
    run.seconds(0.5);
    expect(run.duel.phase).toBe('won');
    expect(run.events).not.toContain('phase-two');
    expect(run.duel.perches).toHaveLength(0);
  });

  it('무기가 하나도 없어도 이길 수 있고, 이기면 이긴 뒤 대사가 뜨고, 닫으면 이긴 쪽 엔딩의 선택지가 뜬다', () => {
    // 무기 둘로 이길 만한지는 실수하지 않는 플레이어로 tests/bossPicks.test.ts가 본다
    const run = fighting(new Duelist('B', AT_10, STURDY, ARRIVED));
    const { fly } = humanBoss(run, new Flawless());
    let time = 0;
    run.until(() => {
      fly(time);
      time += FIXED_DT;
      return run.duel.phase !== 'fighting';
    }, 300);
    run.input.moveX = 0;
    run.seconds(FIXED_DT);
    expect(run.duel.phase).toBe('won');
    expect(run.events).toContain('phase-two');
    expect(run.events).toContain('rope-cut');
    // 매달리는 부분이 끝나면 발판이 떨어지고 바닥에서 끝까지 싸운다
    expect(run.events).toContain('perch-fall');
    expect(run.foe.finale).toBe(true);
    expect(run.sim.state.duelsWon).toContain(BOSS.id);
    // 상대가 쓰러지는 것을 보여 준 뒤 이긴 뒤 대사가 뜬다. 그동안은 엔딩이 아니다.
    run.until(() => run.sim.dialogue !== null, 2);
    expect(run.sim.dialogue?.text).toBe(DIALOGUES['scene-10-boss-won'][0].text);
    expect(run.sim.ending).toBeNull();
    run.closeLines();
    expect(run.sim.ending).toBe('won');
  }, 120_000);
});

// 물러나기와 몰림은 2026-12-16부터 게임에서 꺼 두었다(KEEP_AWAY)
describe('#10의 보스전에서 물러나기(keepAwayGap)를 켰을 때', () => {
  it('숨은 무기의 빈틈 피해 배율은 몰리기만 한 동안에는 곱하지 않는다', () => {
    const hidden = weaponStats(DEFAULTS, 'hidden');
    expect(hidden.openingDamage).toBeGreaterThan(1);
    const run = fighting(new Duelist('B', AT_10, { ...QUIET, ...KEEP_AWAY }, ARRIVED));
    run.input.moveX = 1;
    run.until(() => run.foe.cornered, 10);
    run.input.moveX = 0;
    expect(run.foe.cornered).toBe(true);
    // 몰린 보스는 피해를 다 받지만(guardDamage를 곱하지 않는다) 토리가 공격을 피해서 얻은 빈틈이 아니라 무기의 배율은 붙지 않는다
    const health = run.foe.health;
    run.foe.hurt(5, 0, run.center.x, hidden);
    expect(health - run.foe.health).toBeCloseTo(5, 6);
  });

  it('몰린 채 cornerSeconds가 지났으면 공격 뒤의 빈틈을 끝까지 보이지 않고 바로 웅크린다', () => {
    // 가까이서도 덩굴을 쏘게 해 몰린 채로 공격하게 한다. 덫은 깔지 않는다
    const settings = { ...KEEP_AWAY, ...FAR_ONLY, 'bossStage.enabled': false, 'bossShot.minRange': 0, 'bossTrap.weight': 0, 'bossVolley.weight': 0, 'duel.toriHealth': 10000 };
    const run = fighting(new Duelist('B', AT_10, settings, ARRIVED));
    let cornered = 0;
    let previous = run.foe.phase;
    let recovering = 0;
    let late = 0;
    const cuts: number[] = [];
    run.seconds(40, () => {
      run.input.moveX = Math.sign(run.foe.x - run.center.x);
      const { phase } = run.foe;
      cornered = run.foe.cornered ? cornered + FIXED_DT : Math.max(0, cornered - FIXED_DT);
      if (phase === 'recover') {
        recovering += FIXED_DT;
        if (run.foe.cornered && cornered > boss.cornerSeconds + 0.1) late += 1;
      } else {
        // 빈틈은 보통 거리 재기로 넘어간다. 곧바로 웅크리는 것은 몰린 시간이 차서 끊은 것이다
        if (previous === 'recover' && phase === 'crouch') cuts.push(recovering);
        recovering = 0;
      }
      previous = phase;
    });
    expect(cuts.length).toBeGreaterThan(0);
    for (const seconds of cuts) expect(seconds).toBeLessThan(DEFAULTS.bossShot.recoverSeconds - 0.05);
    // 몰린 채 cornerSeconds가 지난 뒤에는 빈틈으로 서 있지 않는다
    expect(late).toBe(0);
  });
});
