import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import { findScene } from '../src/rooms/scenes';
import { byStrength, hurtLookOf, hurtOver, hurtStrengthOf } from '../src/sim/hurt';
import type { HurtMoment } from '../src/sim/hurt';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { SimEvent } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { Duelist, duelRoom, OLD_REWIND } from './duelist';
import { ground, room } from './testRooms';

const { hurt } = DEFAULTS;

// 토리가 맞는 순간(2026-12-16, src/sim/hurt.ts)
describe('맞은 세기', () => {
  it('깎인 몫이 클수록 세고, 작은 타와 큰 타에서 멈춘다', () => {
    expect(hurtStrengthOf(0.02, hurt)).toBe(0);
    expect(hurtStrengthOf(hurt.smallShare, hurt)).toBe(0);
    expect(hurtStrengthOf(hurt.bigShare, hurt)).toBe(1);
    expect(hurtStrengthOf(1, hurt)).toBe(1);
    const middle = hurtStrengthOf((hurt.smallShare + hurt.bigShare) / 2, hurt);
    expect(middle).toBeCloseTo(0.5, 6);
    expect(byStrength(hurt.freezeSmall, hurt.freezeBig, middle)).toBeCloseTo((hurt.freezeSmall + hurt.freezeBig) / 2, 6);
  });
});

describe('맞은 토리의 모습', () => {
  const at = (seconds: number): HurtMoment => ({ strength: 1, side: -1, seconds, freeze: hurt.freezeBig });

  it('맞은 순간 하얗게 번쩍이며 다 젖혀지고, 멈춘 동안 떨다가 멈춤이 끝나면 떨지 않는다', () => {
    const first = hurtLookOf(at(0), 0.5, hurt);
    expect(first).toMatchObject({ white: true, side: -1, lean: 1, alpha: 1 });
    expect(Math.abs(first.shake)).toBeCloseTo(hurt.tremble, 6);
    expect(Math.sign(hurtLookOf(at(FIXED_DT), 0.5, hurt).shake)).toBe(-Math.sign(first.shake));
    const after = hurtLookOf(at(hurt.freezeBig + FIXED_DT), 0.5, hurt);
    expect(after.shake).toBe(0);
    expect(after.white).toBe(false);
  });

  it('다시 맞지 않는 동안에만 깜빡인다', () => {
    const seen = new Set<number>();
    for (let t = hurt.freezeBig; t < hurt.freezeBig + 0.4; t += FIXED_DT) seen.add(hurtLookOf(at(t), 0.2, hurt).alpha);
    expect([...seen].sort()).toEqual([hurt.blinkAlpha, 1]);
    for (let t = hurt.freezeBig; t < hurt.freezeBig + 0.4; t += FIXED_DT) expect(hurtLookOf(at(t), 0, hurt).alpha).toBe(1);
  });

  it('젖혀진 몸이 돌아오고 무적이 끝나면 끝난다', () => {
    const end = hurt.freezeBig + hurt.recoverSeconds;
    expect(hurtLookOf(at(end), 0, hurt).lean).toBeCloseTo(0, 6);
    expect(hurtOver(at(end), 0, hurt)).toBe(true);
    expect(hurtOver(at(end), 0.1, hurt)).toBe(false);
    expect(hurtOver(at(hurt.freezeBig), 0, hurt)).toBe(false);
  });
});

const AFTER_CUT: Partial<GameState> = { rewinds: 1, lights: DEFAULTS.tail.sections - 1, checkpoints: [2] };

/** 키를 누르지 않거나 오른쪽으로만 걸으며, name이 일어난 스텝까지 돌린다. 그 스텝에서 멈춘다 */
function untilEvent(sim: Simulation, name: SimEvent, moveX: number, seconds = 20): void {
  const input = createInputState();
  input.moveX = moveX;
  for (let i = 0; i < seconds / FIXED_DT; i += 1) {
    sim.step(input);
    if (sim.drainEvents().includes(name)) return;
  }
  throw new Error(`${name}가 오지 않았다`);
}

/** 지금부터 세상이 멈춰 있는 스텝 수. 그동안 본 좌우 떨림도 함께 돌려준다 */
function stillSteps(sim: Simulation): { steps: number; shakes: number[] } {
  const shakes: number[] = [];
  for (let steps = 0; steps < 60; steps += 1) {
    const at = sim.stepCount;
    sim.step(createInputState());
    if (sim.stepCount !== at) return { steps, shakes };
    expect(sim.stopped).toBe(true);
    shakes.push(sim.hurtLook?.shake ?? 0);
  }
  throw new Error('멈춤이 끝나지 않았다');
}

const stepsFor = (share: number): number => Math.round(byStrength(hurt.freezeSmall, hurt.freezeBig, hurtStrengthOf(share, hurt)) / FIXED_DT);

describe('맞으면 세상이 잠깐 멈춘다', () => {
  beforeAll(() => initPhysics());

  it('길의 경비 몬스터에게 맞으면 밀려나는 쪽으로 젖혀지고 멈췄다가, 다시 맞지 않는 동안 깜빡인다', () => {
    const guard = GI_SECTION.guards!.find(({ id }) => id === 'scene-7-guard')!;
    const open: RoomData = { ...GI_SECTION, traps: [], boulders: [], guards: [{ ...guard, after: undefined }] };
    const sim = new Simulation(cloneConfig(DEFAULTS), open, 'B', { ...AFTER_CUT, checkpoints: [2, 7] });
    sim.enterRoom(open, { x: guard.x + guard.facing * (guard.width / 2 + 0.9), y: guard.y - 0.5 });
    untilEvent(sim, 'road-hurt', 0);
    const look = sim.hurtLook;
    expect(look).toMatchObject({ white: true, side: Math.sign(sim.tori.velocity.x), lean: hurt.smallLook });
    const { steps, shakes } = stillSteps(sim);
    expect(steps).toBe(stepsFor(DEFAULTS.road.guardDamage / DEFAULTS.road.health));
    expect(steps).toBe(6);
    expect(Math.min(...shakes)).toBeLessThan(0);
    expect(Math.max(...shakes)).toBeGreaterThan(0);
    const alphas = new Set<number>();
    for (let i = 0; i < 2 / FIXED_DT && sim.hurtLook; i += 1) {
      alphas.add(sim.hurtLook.alpha);
      sim.step(createInputState());
    }
    expect([...alphas].sort()).toEqual([hurt.blinkAlpha, 1]);
    expect(sim.hurtLook).toBeNull();
    expect(sim.guards.mercyLeft).toBe(0);
  });

  it('첫 전투 상대의 돌진에 맞으면 길에서보다 오래 멈춘다', () => {
    // 돌진만 하게 한다
    const run = new Duelist('B', duelRoom({ spawnX: 12 }), { 'foe1Shove.weight': 0, 'foe1Slam.weight': 0, 'foe1Dash.minRange': 0 });
    run.until(() => run.events.includes('tori-hurt'), 20);
    const share = 1 - run.duel.toriHealth / run.duel.toriMaxHealth;
    expect(share).toBeCloseTo(DEFAULTS.foe1Dash.damage / run.duel.toriMaxHealth, 6);
    const { steps } = stillSteps(run.sim);
    expect(steps).toBe(stepsFor(share));
    expect(steps).toBeGreaterThan(stepsFor(DEFAULTS.road.guardDamage / DEFAULTS.road.health));
  });

  it('쓰러뜨린 타는 남은 체력이 적었어도 가장 센 타다', () => {
    const run = new Duelist('B', duelRoom({ spawnX: 12 }), { ...OLD_REWIND, 'duel.toriHealth': 100 });
    run.until(() => run.duel.phase === 'fighting', 6);
    run.duel.toriHealth = 1;
    run.until(() => run.events.includes('down'), 20);
    expect(run.sim.tori.downed).toBe(true);
    expect(run.sim.hurtStrength).toBe(1);
    expect(stillSteps(run.sim).steps).toBe(Math.round(hurt.freezeBig / FIXED_DT));
  });

  it('구르는 바위에 맞아도 멈추고 젖혀진다', () => {
    const entry = findScene(GI_SECTION, 2)!.entry;
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', AFTER_CUT);
    sim.enterRoom(GI_SECTION, { x: entry.x, y: entry.y - 0.5 });
    untilEvent(sim, 'boulder-hit', 1, 30);
    expect(sim.hurtLook).toMatchObject({ white: true });
    expect(stillSteps(sim).steps).toBe(stepsFor(DEFAULTS.road.boulderDamageShare));
  });

  it('구덩이에 빠진 것은 맞은 것이 아니라 멈추지 않는다', () => {
    const open = room([ground(0, 6), ground(12, 20)]);
    const gap: RoomData = { ...open, bounds: { ...open.bounds, bottom: 8 }, pits: [{ id: 'gap', x: 6, y: 1, width: 6, height: 6 }] };
    const sim = new Simulation(cloneConfig(DEFAULTS), gap, 'B', AFTER_CUT);
    untilEvent(sim, 'road-hurt', 1);
    expect(sim.hurtLook).toBeNull();
    expect(stillSteps(sim).steps).toBe(0);
  });
});
