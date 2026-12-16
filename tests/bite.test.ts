import RAPIER from '@dimforge/rapier2d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { MOVES } from '../src/config/moves';
import { weaponStats } from '../src/config/weapons';
import { initPhysics } from '../src/physics/world';
import { boxOverlaps } from '../src/sim/opponent';
import type { Box, Opponent } from '../src/sim/opponent';
import { fangBox, Strikes } from '../src/sim/strike';
import { LEARNED } from '../src/state/memory';
import type { Tori } from '../src/tori/body';
import { MovePlayer } from '../src/tori/moves';
import { Duelist, faceToFace, PASSIVE } from './duelist';

// 숨은 무기의 독니 공격(2026-12-10 사용자 결정, config/moves.ts의 fang). 꼬리가 아니라 몸 앞의 사각형(설정의 fang)이 문다.
// 2026-12-16부터는 한 번 집으면 꼬리에 무엇을 달았든 깨물기 키(C)로 늘 문다.

beforeAll(async () => {
  await initPhysics();
});

const STAND = 0.3;

/** 판정에 쓰는 것만 가진 토리 */
function toriAt(x: number, facing: 1 | -1): Tori {
  const weapon = weaponStats(DEFAULTS, 'hidden');
  return { position: { x, y: -STAND }, standDistance: STAND, facing, weapon } as unknown as Tori;
}

/** 방 좌표 x에 서 있는 폭 0.6m, 키 1m의 상대. 문 피해를 hits에 적는다 */
function foeAt(world: RAPIER.World, x: number): Opponent & { hits: number[] } {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, -0.5));
  const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(0.3, 0.5), body);
  const hits: number[] = [];
  const foe = {
    defeated: false,
    body,
    collider,
    hits,
    touchedByBox: (box: Box) => boxOverlaps(collider, box),
    hurt: (damage: number) => {
      hits.push(damage);
      return damage;
    },
  };
  return foe as unknown as Opponent & { hits: number[] };
}

describe('독니 공격', () => {
  it('무는 판정은 몸통 가운데에서 보는 쪽 앞에 있고, 왼쪽을 보면 뒤집힌다', () => {
    const { fang } = DEFAULTS;
    const right = fangBox(toriAt(2, 1), DEFAULTS);
    expect(right.left).toBeCloseTo(2 + fang.back, 9);
    expect(right.right).toBeCloseTo(2 + fang.front, 9);
    expect(right.bottom).toBeCloseTo(-fang.bottom, 9);
    expect(right.top).toBeCloseTo(-fang.top, 9);
    const left = fangBox(toriAt(2, -1), DEFAULTS);
    expect([left.left, left.right]).toEqual([2 - fang.front, 2 - fang.back]);
  });

  it('입을 벌린 동안 앞의 상대를 한 번만 물고, 무는 구간이 끝나야 다시 문다. 등 뒤의 상대는 물지 않는다', () => {
    const world = new RAPIER.World({ x: 0, y: 9.81 });
    const config = cloneConfig(DEFAULTS);
    const tori = toriAt(0, 1);
    const ahead = foeAt(world, 0.9);
    const behind = foeAt(world, -0.9);
    const strikes = new Strikes();
    const box = fangBox(tori, config);
    const foes = [ahead, behind];
    const rules = weaponStats(config, 'hidden');
    // 무는 구간 0.3초 동안 매 스텝 판정한다
    for (let step = 0; step < 0.3 / FIXED_DT; step += 1) strikes.bite(tori, config, step, foes, 1.6, box, rules);
    expect(ahead.hits).toHaveLength(1);
    expect(behind.hits).toHaveLength(0);
    // 한 번 무는 피해는 꼬리로 친 한 타의 상한에 fang.strength와 무기의 피해 배율을 곱한 것이다
    expect(ahead.hits[0]).toBeCloseTo(config.duel.maxDamage * config.fang.strength * 1.6, 9);
    // 무는 구간이 끝난 뒤 다시 물면 또 문다
    strikes.bite(tori, config, 100, foes, 1.6, null, rules);
    for (let step = 0; step < 0.4 / FIXED_DT; step += 1) strikes.bite(tori, config, 101 + step, foes, 1.6, box, rules);
    expect(ahead.hits).toHaveLength(2);
  });

  it('독니 공격 동작은 입으로 무는 동작이고, 입을 다무는 0.5~0.6초에만 물 수 있다', () => {
    const player = new MovePlayer('fang', 1, 1);
    const striking: number[] = [];
    for (let t = 0; t < 1.2; t += FIXED_DT) {
      const frame = player.step(FIXED_DT, DEFAULTS);
      if (!frame) break;
      expect(frame.mouth).toBe(true);
      if (frame.striking) striking.push(player.elapsed);
    }
    const [from, to] = MOVES.fang.strike;
    expect(Math.min(...striking)).toBeGreaterThanOrEqual(from - 1e-9);
    expect(Math.max(...striking)).toBeLessThanOrEqual(to + 1e-9);
    expect(Math.max(...striking) - Math.min(...striking)).toBeGreaterThan(0.05);
  });
});

describe('깨물기 키: 독니는 한 번 집으면 늘 쓰는 공격이다(2026-12-16)', () => {
  /** 방어구를 끈 첫 전투 상대와 마주 서서 싸움이 시작될 때까지 기다린다 */
  const facing = (weapon: 'heavy' | 'cutter' | null, weaponsHeld: string[]): Duelist =>
    new Duelist('B', faceToFace(0.3), { ...PASSIVE, 'foe1.guardDamage': 1 }, { weapon, weaponsHeld }).seconds(1.5);
  const CUES = ['swing', 'heavy-swing', 'bite'];

  it('꼬리에 무엇을 달았든 독니의 값으로 물고, 꼬리에 단 무기는 그대로다', () => {
    const hurt = new Set<string>();
    for (const weapon of [null, 'heavy', 'cutter'] as const) {
      const run = facing(weapon, weapon ? ['hidden', weapon] : ['hidden']);
      const { health } = run.foe;
      const from = run.events.length;
      run.input.pressed.bite = true;
      run.seconds(1, () => {
        expect(run.sim.shurikens.flying, `${weapon}`).toBe(false);
        expect(run.sim.spray, `${weapon}`).toBeNull();
        expect(run.sim.tori.weapon.id, `${weapon}`).toBe(weapon);
      });
      const events = run.events.slice(from);
      expect(events.filter((event) => CUES.includes(event)), `${weapon}`).toEqual(['bite']);
      expect(events, `${weapon}`).toContain('foe-hit');
      hurt.add((health - run.foe.health).toFixed(6));
    }
    // 피해는 꼬리에 단 무기와 상관없이 같다
    expect(hurt.size).toBe(1);
  });

  it('집기 전에는 깨물기 키를 눌러도 아무 일이 없다', () => {
    const run = facing('heavy', ['heavy']);
    const { health } = run.foe;
    const from = run.events.length;
    run.seconds(1, () => (run.input.pressed.bite = true));
    expect(run.sim.canBite).toBe(false);
    expect(run.events.slice(from).filter((event) => CUES.includes(event))).toEqual([]);
    expect(run.foe.health).toBe(health);
  });

  it('꼬리 공격과 번갈아 눌러도 꼬리 공격만 연타하는 것보다 자주 치지 못한다', () => {
    const count = (press: (i: number) => 'attack' | 'bite'): number => {
      const run = facing(null, ['hidden']);
      const from = run.events.length;
      let i = 0;
      run.seconds(8, () => {
        run.input.pressed[press(i)] = true;
        i += 1;
      });
      return run.events.slice(from).filter((event) => CUES.includes(event)).length;
    };
    const tail = count(() => 'attack');
    expect(tail).toBeGreaterThan(3);
    expect(count((i) => (i % 2 === 0 ? 'attack' : 'bite'))).toBeLessThanOrEqual(tail + 1);
  });

  it('집으면 한 번 깨물 때까지 토리 위에 깨물기 키를 띄운다', () => {
    const run = facing(null, ['hidden']);
    const shown = (): boolean => run.sim.hintMarks.some(({ keys }) => keys.includes('bite'));
    expect(shown()).toBe(true);
    run.input.pressed.bite = true;
    run.seconds(1);
    expect(run.sim.state.memory[LEARNED.bite]).toBe(true);
    expect(shown()).toBe(false);
  });
});
