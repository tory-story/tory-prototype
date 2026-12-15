import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { GameConfig, ParamValue } from '../src/config/defaults';
import type { WeaponId } from '../src/config/weapons';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { GuardData, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { Star } from '../src/sim/shuriken';
import { Simulation } from '../src/sim/simulation';
import type { SimEvent } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { ARRIVED, AT_10, FAR_ONLY, fighting, hanging, mount, NO_ROCKS, QUIET } from './bossRun';
import { Duelist, duelRoom, faceToFace, PASSIVE } from './duelist';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

/**
 * 덩굴을 끊는 무기의 표창 날리기(PLAN 2.4, 11.10의 기본값, sim/shuriken.ts). 꼬리를 휘두르면 칠 수 있는 구간이 시작될 때 꼬리 끝 높이에서
 * 칠 쪽으로 곧게 6m까지 날아가고, 결투 상대, 보스, 경비 몬스터에 닿거나 벽에 닿으면 멈춘다. 덩굴은 끊고 지나간다.
 */

const CUTTER = DEFAULTS.weaponCutter;
const withWeapon = (weapon: WeaponId | null): Partial<GameState> => ({ ...ARRIVED, weapon });

/** 넓은 평지에서 무기를 달고 선 토리. 결투장은 멀리(x 39에서 시작) 있어 끼어들지 않는다. */
function onFlat(weapon: WeaponId | null, config: Record<string, ParamValue> = {}, data: RoomData = duelRoom({ startX: 39, spawnX: 10 })): Duelist {
  const run = new Duelist('B', data, config, { weapon });
  run.seconds(0.5);
  return run;
}

/**
 * 공격을 times번(1타, 이어서 2타) 누르고 그동안 나온 표창을 처음 본 때의 날리는 자리(꼬리 끝 구간이 붙는 관절, sim/shuriken.ts)와 함께 모은다.
 * 사라진 표창도 마지막 모습이 남는다.
 */
function throwStars(run: Duelist, times = 1, seconds = 2): { star: Star; tipY: number }[] {
  const seen = new Map<Star, number>();
  run.seconds(seconds, (time) => {
    for (const star of run.sim.shurikens.stars) if (!seen.has(star)) seen.set(star, (run.sim.tori.tail.cutPoint ?? run.sim.tori.tail.tip).y);
    for (let i = 0; i < times; i += 1) if (Math.abs(time - i * 1) < FIXED_DT / 2) run.input.pressed.attack = true;
  });
  return [...seen].map(([star, tipY]) => ({ star, tipY }));
}

/** 표창이 날아가는 동안 매 스텝의 자리 */
function trackY(run: Duelist, seconds: number): number[] {
  const ys: number[] = [];
  run.seconds(seconds, () => {
    for (const star of run.sim.shurikens.stars) ys.push(star.y);
  });
  return ys;
}

describe('표창 날리기', () => {
  it('1타를 두 번 치면 표창을 한 번씩 가장 바깥 가시 높이에서 날리고, 곧게 6m를 가서 사라진다', () => {
    const run = onFlat('cutter');
    const thrown = throwStars(run, 2, 2.5);
    expect(thrown).toHaveLength(2);
    for (const { star, tipY } of thrown) {
      expect(star.y).toBeCloseTo(tipY, 6);
      // 발(바닥 y 0)에서 0.6m 안팎 위다(2026-12-14 측정 0.58~0.67m. 꼬리 맨 끝에서 날리던 12월 12일에는 0.81~0.85m)
      expect(-star.y).toBeGreaterThan(0.45);
      expect(-star.y).toBeLessThan(0.9);
      expect(star.direction).toBe(1);
      expect(star.gone).toBe(true);
      expect(star.travelled).toBeCloseTo(CUTTER.starRange, 6);
    }
    expect(run.sim.shurikens.flying).toBe(false);
  });

  it('날아가는 동안 높이가 바뀌지 않는다(위로 겨누지 않는다)', () => {
    const run = onFlat('cutter');
    run.input.pressed.attack = true;
    run.until(() => run.sim.shurikens.flying, 1);
    const ys = trackY(run, 0.3);
    expect(ys.length).toBeGreaterThan(5);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(1e-9);
  });

  it('왼쪽을 보고 치면 왼쪽으로 날아간다', () => {
    const run = onFlat('cutter');
    run.input.moveX = -1;
    run.seconds(0.3);
    run.input.moveX = 0;
    run.seconds(0.3);
    const [first] = throwStars(run);
    expect(first.star.direction).toBe(-1);
    expect(first.star.x).toBeLessThan(run.center.x - 4);
  });

  it('다른 무기와 맨꼬리는 날리지 않고, 설정을 끄면 덩굴을 끊는 무기도 꼬리로만 친다', () => {
    for (const weapon of [null, 'hidden', 'heavy', 'quick'] as const) expect(throwStars(onFlat(weapon), 2, 2.5)).toHaveLength(0);
    expect(throwStars(onFlat('cutter', { 'weaponCutter.throwStar': false }), 2, 2.5)).toHaveLength(0);
  });

  it('다시 날리는 간격 안에 시작한 공격은 날리지 않는다', () => {
    expect(throwStars(onFlat('cutter', { 'weaponCutter.starCooldown': 1.5 }), 2, 2.5)).toHaveLength(1);
  });

  it('날리는 때를 늦추면 그만큼 늦게 나온다', () => {
    const at = (delay: number): number => {
      const run = onFlat('cutter', { 'weaponCutter.throwDelay': delay });
      run.input.pressed.attack = true;
      let steps = 0;
      run.until(() => {
        steps += 1;
        return run.sim.shurikens.flying;
      }, 1.5);
      return steps * FIXED_DT;
    };
    expect(at(0.1) - at(0)).toBeCloseTo(0.1, 1);
  });

  it('벽에 닿으면 멈춘다', () => {
    // 토리(x 10) 앞 3m 남짓에 높이 3m의 벽이 있다
    const walled = { ...room([ground(0, 40), ground(13.5, 14.5, 3)]), spawn: { x: 10, y: -0.5 } };
    const run = onFlat('cutter', {}, walled);
    const [first] = throwStars(run);
    expect(first.star.gone).toBe(true);
    expect(first.star.travelled).toBeLessThan(CUTTER.starRange - 1);
    expect(first.star.x).toBeLessThanOrEqual(13.5 + 1e-6);
    expect(first.star.x).toBeGreaterThan(13.2);
  });
});

describe('표창이 맞히는 것', () => {
  it('꼬리가 닿지 않는 4m 앞의 결투 상대를 맞히고 거기서 멈춘다', () => {
    const run = new Duelist('B', faceToFace(4), PASSIVE, { weapon: 'cutter' });
    run.until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
    const before = run.foe.health;
    const [first] = throwStars(run, 1, 1);
    expect(run.foe.health).toBeLessThan(before);
    expect(first.star.gone).toBe(true);
    expect(first.star.travelled).toBeLessThan(4.5);

    // 표창을 끄면 같은 자리에서 닿지 않는다
    const tail = new Duelist('B', faceToFace(4), { ...PASSIVE, 'weaponCutter.throwStar': false }, { weapon: 'cutter' });
    tail.until(() => tail.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
    const full = tail.foe.health;
    tail.input.pressed.attack = true;
    tail.seconds(1);
    expect(tail.foe.health).toBe(full);
  });

  it('붙어서 치면 꼬리와 표창이 두 번 치지 않는다(표창을 껐을 때와 깎인 체력이 같다)', () => {
    const lost = (throwStar: boolean): number => {
      const run = new Duelist('B', faceToFace(0.3), { ...PASSIVE, 'weaponCutter.throwStar': throwStar }, { weapon: 'cutter' });
      run.until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
      const before = run.foe.health;
      run.input.pressed.attack = true;
      run.seconds(1);
      return before - run.foe.health;
    };
    const tailOnly = lost(false);
    expect(tailOnly).toBeGreaterThan(0);
    expect(lost(true)).toBeCloseTo(tailOnly, 6);
  });

  it('보스가 쏜 덩굴을 꼬리가 닿기 전 먼 자리에서 끊는다', () => {
    const run = fighting(new Duelist('B', AT_10, { ...FAR_ONLY, 'bossTrap.weight': 0 }, withWeapon('cutter')));
    run.until(() => run.duel.vines.length > 0, 10);
    const nearest = (): number => Math.min(Infinity, ...run.duel.vines.map((vine) => Math.abs(vine.tipX - run.center.x)));
    run.until(() => nearest() < 5, 4);
    run.input.pressed.attack = true;
    let cutAt = Infinity;
    let last = nearest();
    run.seconds(0.8, () => {
      if (cutAt === Infinity && run.events.includes('vine-cut')) cutAt = last;
      last = nearest();
    });
    expect(run.events).toContain('vine-cut');
    expect(run.events).not.toContain('tori-hurt');
    // 꼬리는 몸통 가운데에서 1.2m 남짓까지만 닿는다
    expect(cutAt).toBeGreaterThan(1.6);
  });

  // 매달린 보스는 바닥에서 뛰어 쳐서는 닿지 않는다(tests/boss2.test.ts가 표창을 켠 채로 본다). 발판 위에서는 꼬리가 닿지 않는 안쪽에서도 맞힌다
  it('발판 위에서 꼬리가 닿지 않는 안쪽에서 던져도 매달린 보스의 덩굴 줄을 두 번에 끊는다', () => {
    const cut = (throwStar: boolean): SimEvent[] => {
      const run = hanging(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS, 'weaponCutter.throwStar': throwStar }, withWeapon('cutter'))));
      mount(run, 1, 2);
      for (let i = 0; i < 2; i += 1) {
        run.input.pressed.attack = true;
        run.seconds(1.3);
      }
      return run.events;
    };
    expect(cut(true)).toContain('rope-cut');
    const tail = cut(false);
    expect(tail).not.toContain('rope-cut');
    expect(tail).not.toContain('rope-hit');
  });

  it('경비 몬스터를 멀리서 맞히고, 방어구에 튕겨도 토리는 밀려나지 않는다', () => {
    const guard = GI_SECTION.guards?.find(({ id }) => id === 'scene-7-guard') as GuardData;
    const room: RoomData = { ...GI_SECTION, traps: [], boulders: [] };
    const shoot = (armor: boolean): { events: SimEvent[]; health: number; moved: number } => {
      const config: GameConfig = cloneConfig(DEFAULTS);
      config.guard.armor = armor;
      // 예고하지 않게 해서 서 있는 몬스터를 잰다
      config.guard.noticeRange = 0.5;
      // 앞의 돌진 몬스터는 쓰러뜨린 것으로 두고 방패 몬스터만 본다
      const sim = new Simulation(config, room, 'B', { rewinds: 1, lights: DEFAULTS.tail.sections - 1, weapon: 'cutter', guardsDown: ['scene-7-guard-2'] });
      const front = guard.x + (guard.facing * guard.width) / 2;
      sim.enterRoom(room, { x: front + guard.facing * 4, y: guard.y - 0.5 });
      const input = createInputState();
      const events: SimEvent[] = [];
      const run = (steps: number, each: (i: number) => void = () => {}): void => {
        for (let i = 0; i < steps; i += 1) {
          input.pressed = createInputState().pressed;
          each(i);
          sim.step(input);
          events.push(...sim.drainEvents());
        }
      };
      // 몬스터 쪽을 보게 한 걸음 디딘다
      run(2, () => (input.moveX = -guard.facing));
      input.moveX = 0;
      run(20);
      const x = sim.tori.position.x;
      run(60, (i) => (input.pressed.attack = i === 0));
      const health = sim.guards.list.find(({ data }) => data.id === guard.id)?.health ?? 0;
      return { events, health, moved: Math.abs(sim.tori.position.x - x) };
    };
    const open = shoot(false);
    expect(open.events).toContain('guard-hit');
    expect(open.health).toBeLessThan(guard.health);
    const armored = shoot(true);
    expect(armored.events).toContain('guard-block');
    expect(armored.health).toBe(guard.health);
    // 1타가 몸을 조금 내미는 것(0.1m 남짓)뿐이고, 튕겨 밀려나지 않는다
    expect(armored.moved).toBeLessThan(0.3);
  });
});

/**
 * 키가 낮은 길의 몬스터(돌진 0.5m, 뛰어들기 0.6m)도 연달아 던진 표창이 모두 맞힌다(known-issues 141번).
 * 표창은 휘두르는 자세에 따라 바닥에서 0.55~0.70m로 날아가, 2026-12-15에 몬스터를 낮추자 두 번에 한 번은 돌진 몬스터의 머리 위로 지나갔다.
 */
describe('키가 낮은 몬스터와 표창', () => {
  for (const [kind, height] of [['charger', 0.5], ['leaper', 0.6]] as const) {
    it(`${kind === 'charger' ? '돌진' : '뛰어들기'} 몬스터(키 ${height}m)를 2.5m 앞에서 J를 연타해 던진 표창이 모두 맞힌다`, () => {
      const guard: GuardData = { id: 'low', kind, x: 14, y: 0, width: 0.8, height, health: 100, facing: -1, armor: false };
      const data: RoomData = { ...room([ground(0, 40)]), guards: [guard], spawn: { x: 14 - 2.5 - 0.4, y: -0.5 } };
      const config: GameConfig = cloneConfig(DEFAULTS);
      // 알아보지 못하게 해서 제자리에 선 몬스터를 잰다
      config.guard.noticeRange = 0.1;
      config.foeCharge.sight = 0.1;
      config.foeLeap.sight = 0.1;
      const sim = new Simulation(config, data, 'B', { rewinds: 1, lights: DEFAULTS.tail.sections - 1, weapon: 'cutter', weaponsHeld: ['cutter'] });
      const input = createInputState();
      const events: SimEvent[] = [];
      let thrown = 0;
      for (let i = 0; i < Math.round(5 / FIXED_DT); i += 1) {
        input.pressed = createInputState().pressed;
        input.moveX = i < 2 ? 1 : 0;
        if (i > 20 && i % 30 === 0) input.pressed.attack = true;
        const before = sim.shurikens.stars.length;
        sim.step(input);
        if (sim.shurikens.stars.length > before) thrown += 1;
        events.push(...sim.drainEvents());
      }
      const hits = events.filter((event) => event === 'guard-hit').length;
      expect(thrown).toBeGreaterThanOrEqual(4);
      expect(hits).toBe(thrown);
    });
  }
});
