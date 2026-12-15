import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { ParamValue } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { ArenaDevices } from '../src/sim/arenaDevices';
import type { BossPart } from '../src/sim/arenaDevices';
import type { SimEvent } from '../src/sim/simulation';
import { SEEN_MACHINE } from '../src/state/memory';
import { ARRIVED, AT_10, BOSS, fighting, QUIET, walkTo } from './bossRun';
import { Duelist } from './duelist';

beforeAll(() => initPhysics());

/**
 * 보스전 결투장의 장치(src/sim/arenaDevices.ts, 2026-12-16). 기계가 깨어나는 장면, 빛은 예고이고 가시만 다치는 것, 보스와 차례를 나누는 것을 본다.
 * 세기와 시간은 자리값이라 적지 않고 설정에서 읽는다.
 */
const { bossBeam, bossStage, torso } = DEFAULTS;
const MIDDLE = (BOSS.left + BOSS.right) / 2;
/** 보스가 제자리에서 거리만 재는 설정. 장치만 본다 */
const STILL = { ...QUIET, 'bossStage.enabled': true, 'boss.prowlSpeed': 0 };
const SEEN = { ...ARRIVED, memory: { [SEEN_MACHINE]: true } };

const count = (run: Duelist, ...names: SimEvent[]): number => run.events.filter((seen) => names.includes(seen)).length;

/** 싸움을 시작해 토리를 x에 세우고, 보스의 체력을 장치가 깨어나는 만큼 깎는다 */
function roused(x: number, config: Record<string, ParamValue> = STILL, state = SEEN): Duelist {
  const run = fighting(new Duelist('B', AT_10, config, state));
  walkTo(run, x);
  run.events.length = 0;
  run.foe.health = run.foe.maxHealth * (bossStage.fromHealth - 0.01);
  return run;
}

/** 다가오는 가시 줄의 앞 끝이 몸에 닿기까지 남은 시간(초). 오는 줄이 없으면 무한대다 */
function arrival(run: Duelist): number {
  const { x } = run.center;
  const left = run.duel.devices!.beams.filter(({ sweeping }) => sweeping).map((beam) => ((x - beam.x) * beam.direction - bossBeam.width / 2 - torso.length / 2) / bossBeam.speed);
  return Math.min(Infinity, ...left.filter((seconds) => seconds > 0));
}

describe('보스전 결투장의 장치', () => {
  it('보스의 체력이 fromHealth까지 줄어야 깨어나고, 먼저 깨어나는 장면을 보여 준다. 그동안 토리는 움직이지 못하고 다치지 않는다', () => {
    const run = fighting(new Duelist('B', AT_10, STILL, ARRIVED));
    run.seconds(bossStage.firstSeconds + bossStage.restSeconds);
    expect(count(run, 'machine-wake', 'beam-charge', 'bed-warn')).toBe(0);

    run.foe.health = run.foe.maxHealth * (bossStage.fromHealth - 0.01);
    run.until(() => run.duel.waking !== null, 1);
    expect(run.duel.waking).not.toBeNull();
    expect(run.foe.phase).toBe('roar');
    run.seconds(0.4);
    const { x } = run.center;
    run.input.moveX = 1;
    run.seconds(bossStage.wakeSeconds - 0.6);
    run.input.moveX = 0;
    expect(run.duel.waking).not.toBeNull();
    expect(run.center.x).toBeCloseTo(x, 1);
    expect(count(run, 'machine-lamp')).toBe(3);

    // 장면이 끝나면 곧바로 첫 빛이 오고, 보스가 기계를 부른다
    run.until(() => run.duel.devices!.beams.length > 0, 1);
    expect(run.duel.waking).toBeNull();
    expect(run.foe.calling).toBe(true);
    expect(count(run, 'tori-hurt')).toBe(0);
    expect(run.sim.state.memory[SEEN_MACHINE]).toBe(true);
  });

  it('한 번 본 뒤에는 장면 없이 첫 빛이 온다', () => {
    const run = roused(MIDDLE);
    run.until(() => count(run, 'beam-charge') > 0, bossStage.firstSeconds + 1);
    expect(count(run, 'beam-charge')).toBe(1);
    expect(count(run, 'machine-wake')).toBe(0);
  });

  it('빛이 먼저 지나가고 leadSeconds 뒤에 그 길을 따라 가시가 솟는다. 빛에는 다치지 않고 가시에는 다친다', () => {
    const run = roused(MIDDLE);
    run.until(() => run.duel.devices!.beams.length > 0, bossStage.firstSeconds + 1);
    const beam = run.duel.devices!.beams[0];
    run.until(() => (beam.light - run.center.x) * beam.direction >= 0, 6);
    expect((beam.x - run.center.x) * beam.direction).toBeLessThan(0);
    expect(count(run, 'tori-hurt')).toBe(0);
    let waited = 0;
    run.until(() => {
      waited += FIXED_DT;
      return count(run, 'tori-hurt') > 0;
    }, bossBeam.leadSeconds + 0.2);
    expect(count(run, 'tori-hurt')).toBe(1);
    // 몸의 앞 끝과 가시의 폭만큼은 몸 가운데보다 먼저 닿는다
    const reach = (bossBeam.width / 2 + torso.length) / bossBeam.speed;
    expect(waited).toBeGreaterThan(bossBeam.leadSeconds - reach - 0.05);
    expect(waited).toBeLessThanOrEqual(bossBeam.leadSeconds + 0.05);
  });

  it('줄지어 오는 가시는 뛰어넘거나 대시로 지나간다', () => {
    for (const key of ['jump', 'dash'] as const) {
      const run = roused(MIDDLE);
      run.until(() => run.duel.devices!.beams.length > 0, bossStage.firstSeconds + 1);
      const { direction } = run.duel.devices!.beams[0];
      run.until(() => arrival(run) < (key === 'jump' ? 0.2 : 0.06), 6);
      if (key === 'dash') run.input.moveX = -direction;
      run.input.pressed[key] = true;
      run.seconds(FIXED_DT);
      run.input.moveX = 0;
      run.until(() => run.duel.devices!.beams.length === 0, 6);
      expect(count(run, 'tori-hurt'), key).toBe(0);
    }
  });

  it('끝 부분에서 둘씩 와도 어디에 서 있든 뛰고 내려서서 다시 뛰면 넘는다', () => {
    for (const share of [0.15, 0.35, 0.5, 0.65, 0.85]) {
      const run = roused(BOSS.left + (BOSS.right - BOSS.left) * share);
      run.foe.finale = true;
      run.until(() => run.duel.devices!.beams.length > 1, bossStage.firstSeconds + 1);
      expect(run.duel.devices!.beams).toHaveLength(2);
      run.until(() => {
        if (arrival(run) < 0.2 && run.sim.tori.grounded) run.input.pressed.jump = true;
        return run.duel.devices!.beams.length === 0;
      }, 8);
      expect(count(run, 'tori-hurt'), `${share}`).toBe(0);
    }
  });

  it('훑는 빛과 한 구역의 가시를 번갈아 쓴다. 매달린 동안에는 훑는 빛만, 끝 부분에서는 줄을 둘씩 쓴다', () => {
    const used = (part: BossPart): string[] => {
      const devices = new ArenaDevices(DEFAULTS, 0, 16);
      devices.recall(true);
      const seen: string[] = [];
      for (let t = 0; t < 60; t += FIXED_DT) {
        devices.step({ part, health: 0.5, toriX: 3, calm: false });
        for (const signal of devices.takeSignals()) {
          if (signal === 'bed-warn') seen.push('구역');
          if (signal === 'beam-charge') seen.push(`줄 ${devices.beams.length}`);
        }
      }
      return seen.slice(0, 4);
    };
    expect(used(1)).toEqual(['줄 1', '구역', '줄 1', '구역']);
    expect(used(2)).toEqual(['줄 1', '줄 1', '줄 1', '줄 1']);
    expect(used(3)).toEqual(['줄 2', '구역', '줄 2', '구역']);
  });

  it('보스가 공격하는 동안에는 장치가 시작하지 않고, 장치가 토리를 지나갈 때까지 보스가 새 공격을 시작하지 않는다', () => {
    const run = roused(MIDDLE, { 'duel.toriHealth': 100000, 'boss2.enabled': false });
    let [started, held] = [0, 0];
    for (let i = 0; i < 60 / FIXED_DT; i += 1) {
      const was = run.foe.phase;
      const busy = run.duel.devices!.busy(run.center.x);
      run.events.length = 0;
      run.seconds(FIXED_DT);
      if (count(run, 'beam-charge', 'bed-warn') > 0) {
        started += 1;
        expect(['measure', 'hang']).toContain(run.foe.phase);
      }
      if (busy && was === 'measure') {
        held += 1;
        expect(run.foe.phase).not.toBe('windup');
      }
    }
    expect(started).toBeGreaterThan(2);
    expect(held).toBeGreaterThan(0);
  });
});
