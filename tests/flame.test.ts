import RAPIER from '@dimforge/rapier2d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { weaponStats } from '../src/config/weapons';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import type { GameState } from '../src/state/gameState';
import { flameBox, Flames } from '../src/sim/flame';
import { boxOverlaps } from '../src/sim/opponent';
import type { Box, FoeHitRules, Opponent } from '../src/sim/opponent';
import type { Strike } from '../src/sim/strike';
import type { Tori } from '../src/tori/body';
import { Duelist } from './duelist';

// 근접 강타 무기(스프레이 통)의 불 뿜기(PLAN 2.4, 11.10의 기본값, 2026-12-12). 치는 구간 동안 칠 쪽으로 곧게 뿜는 불이 결투 상대를 맞힌다.

beforeAll(async () => {
  await initPhysics();
});

const STAND = 0.3;
const heavy = DEFAULTS.weaponHeavy;

/** 판정에 쓰는 것만 가진 토리. 발이 y = 0에 있다 */
function toriAt(x: number): Tori {
  return { position: { x, y: -STAND }, standDistance: STAND, facing: 1, weapon: weaponStats(DEFAULTS, 'heavy') } as unknown as Tori;
}

/** 방 좌표 x에 서 있는 폭 0.6m, 키 1.7m의 상대. 받은 피해와 규칙을 hits에 적는다 */
function foeAt(world: RAPIER.World, x: number): Opponent & { hits: { damage: number; rules: FoeHitRules }[] } {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, -0.85));
  const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(0.3, 0.85), body);
  const hits: { damage: number; rules: FoeHitRules }[] = [];
  const foe = {
    defeated: false,
    body,
    collider,
    hits,
    touchedByBox: (box: Box) => boxOverlaps(collider, box),
    hurt: (damage: number, _push: number, _from: number, rules: FoeHitRules) => {
      hits.push({ damage, rules });
      return damage;
    },
  };
  return foe as unknown as Opponent & { hits: { damage: number; rules: FoeHitRules }[] };
}

describe('불 뿜기의 판정', () => {
  it('불은 칠 쪽으로 노즐에서 flameRange까지 곧게 닿고, 가까운 끝은 노즐에서 flameBack 뒤다. 왼쪽을 치면 뒤집힌다', () => {
    const right = flameBox(toriAt(2), 1, heavy);
    expect(right.right).toBeCloseTo(2 + heavy.flameFrom + heavy.flameRange, 9);
    expect(right.left).toBeCloseTo(2 + Math.max(0, heavy.flameFrom - heavy.flameBack), 9);
    expect((right.top + right.bottom) / 2).toBeCloseTo(-heavy.flameHeight, 9);
    expect(right.bottom - right.top).toBeCloseTo(heavy.flameThickness, 9);
    const left = flameBox(toriAt(2), -1, heavy);
    expect(left.left).toBeCloseTo(2 - heavy.flameFrom - heavy.flameRange, 9);
    expect(left.right).toBeCloseTo(right.left - 2 * (right.left - 2), 9);
    // 기본값은 노즐(몸통 가운데에서 약 1.1m 앞)에서 1.2m까지 뿜는다(PLAN 11.10)
    expect(heavy.flameRange).toBeCloseTo(1.2, 9);
  });

  it('불 끝에 몸이 걸친 상대는 맞고 불 끝 너머의 상대는 맞지 않는다. 한 번 뿜는 동안 한 번만 맞는다', () => {
    const world = new RAPIER.World({ x: 0, y: 9.81 });
    const config = cloneConfig(DEFAULTS);
    const tori = toriAt(0);
    const box = flameBox(tori, 1, heavy);
    const reached = foeAt(world, box.right + 0.25);
    const beyond = foeAt(world, box.right + 0.35);
    const behind = foeAt(world, -1);
    const marks: Strike[] = [];
    const flames = new Flames();
    for (let step = 0; step < 0.3 / FIXED_DT; step += 1) flames.spray(tori, config, step, [reached, beyond, behind], 1.4, box, (s) => marks.push(s));
    expect(reached.hits).toHaveLength(1);
    expect(beyond.hits).toHaveLength(0);
    expect(behind.hits).toHaveLength(0);
    expect(marks).toHaveLength(1);
    // 한 번 뿜은 피해는 꼬리 한 타의 상한에 flameStrength와 무기의 피해 배율을 곱한 것이고, 불에 타는 규칙과 굳는 시간이 붙는다. 밀어내지 않는다
    const [{ damage, rules }] = reached.hits;
    expect(damage).toBeCloseTo(config.duel.maxDamage * heavy.flameStrength * 1.4, 9);
    expect(rules).toMatchObject({ burns: true, poisonSeconds: heavy.burnSeconds, poisonDamage: heavy.burnDamage, freezeSeconds: heavy.flameFreezeSeconds, pushDistance: 0 });
    // 뿜기가 끝난 뒤 다시 뿜으면 또 맞는다
    flames.spray(tori, config, 100, [reached], 1.4, null, (s) => marks.push(s));
    flames.spray(tori, config, 101, [reached], 1.4, box, (s) => marks.push(s));
    expect(reached.hits).toHaveLength(2);
  });
});

/** #8 바닥의 시작 자리 바로 오른쪽에서 시작하는 기 구간. 첫 스텝에 싸움이 시작된다(tests/firstFight.test.ts와 같다) */
const [DUEL] = GI_SECTION.duels;
const AT_8: RoomData = { ...GI_SECTION, spawn: { x: DUEL.startX + 0.5, y: DUEL.floorY - 0.5 } };
const ARRIVED: Partial<GameState> = { checkpoints: [2, 7], talkedTo: ['scene-4-boss'], rewinds: 1, lights: DEFAULTS.tail.sections - 1, weapon: 'heavy' };
/** 상대가 다가오지도 치지도 않게 하는 설정 */
const STILL = { 'foe1.walkSpeed': 0, 'foe1Dash.weight': 0, 'foe1Shove.weight': 0, 'foe1Slam.weight': 0, 'foe1Hop.weight': 0 };
const TORSO_HALF = DEFAULTS.torso.length / 2;

function fighting(run: Duelist): Duelist {
  // 싸움 전에 첫 전투 상대의 한 줄이 뜬다(2026-12-15)
  run.closeIntro();
  run.until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
  expect(run.duel.phase).toBe('fighting');
  return run;
}

/** 상대와의 간격이 gap(m)이 될 때까지 다가가 멈춘다 */
function approach(run: Duelist, gap: number): Duelist {
  run.until(() => {
    run.input.moveX = Math.sign(run.foe.x - run.center.x);
    return run.foe.gapTo(run.center.x, TORSO_HALF) <= gap;
  }, 10);
  run.input.moveX = 0;
  run.seconds(0.3);
  return run;
}

describe('첫 전투에서 불 뿜기', () => {
  it('1.5m 떨어져 뿜으면 맞은 상대가 굳고 불에 타서 한동안 깎인다. 꼬리로 내려치면(불 뿜기를 끄면) 닿지 않는다', () => {
    const run = approach(fighting(new Duelist('B', AT_8, STILL, ARRIVED)), 1.5);
    const before = run.foe.health;
    run.input.pressed.attack = true;
    let froze = false;
    let sprayed = false;
    run.seconds(0.8, () => {
      froze ||= run.foe.phase === 'stagger';
      sprayed ||= run.sim.spray !== null;
    });
    expect(sprayed).toBe(true);
    expect(froze).toBe(true);
    expect(run.foe.burning).toBe(true);
    expect(run.foe.poisoned).toBeGreaterThan(0);
    const hit = run.foe.health;
    expect(hit).toBeLessThan(before);
    // 타는 동안 더 깎인다
    run.seconds(heavy.burnSeconds);
    expect(run.foe.health).toBeLessThan(hit - 1);
    expect(run.foe.poisoned).toBe(0);

    const chop = approach(fighting(new Duelist('B', AT_8, { ...STILL, 'weaponHeavy.flame': false }, ARRIVED)), 1.5);
    const full = chop.foe.health;
    chop.input.pressed.attack = true;
    let chopSprayed = false;
    chop.seconds(1.2, () => {
      chopSprayed ||= chop.sim.spray !== null;
    });
    expect(chopSprayed).toBe(false);
    expect(chop.foe.health).toBe(full);
  });

  // known-issues 81번과 83번. 불은 몸에 붙지 않고도 닿으므로, 붙어서 치는 연타(tests/firstFight.test.ts)에 더해 떨어져 서서 뿜는 연타도 잰다
  it('1~2m 떨어져 서서 공격만 연타해도 체력을 절반 넘게 남기고 이기지 못한다', () => {
    const easy: string[] = [];
    for (const every of [0.25, 0.4, 0.7])
      for (const stopAt of [1, 1.5, 2]) {
        const run = fighting(new Duelist('B', AT_8, {}, ARRIVED));
        const period = Math.round(every / FIXED_DT);
        for (let i = 0; i < Math.round(60 / FIXED_DT) && run.duel.phase === 'fighting'; i += 1) {
          const gap = run.foe.gapTo(run.center.x, TORSO_HALF);
          run.input.moveX = gap <= stopAt ? 0 : Math.sign(run.foe.x - run.center.x);
          run.input.pressed.attack = i % period === 0;
          run.seconds(FIXED_DT);
        }
        if (run.duel.phase === 'won' && run.duel.toriHealth > DEFAULTS.duel.toriHealth / 2)
          easy.push(`${every}초마다 ${stopAt}m에서 남은 체력 ${run.duel.toriHealth}`);
      }
    expect(easy).toEqual([]);
  });
});
