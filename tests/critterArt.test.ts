import { describe, expect, it } from 'vitest';
import { CRITTER_CANVAS, critterPaints } from '../src/art/critter';
import type { CritterKind, CritterPose } from '../src/art/critter';
import { DEFAULTS } from '../src/config/defaults';
import { GI_SECTION } from '../src/rooms/giSection';
import type { GuardData } from '../src/rooms/rooms';
import type { Paint } from '../src/tori/paint';
import { GUARD_FALL, critterCanvasCenter } from '../src/view/guardCanvas';
import { bounds, gap } from './paintMeasure';
import { SPITTER } from './spitter';

/**
 * 작은 몬스터 셋(돌진, 뛰어들기, 침)의 자리표시 그림(src/art/critter.ts)을 숫자로 본다. 보기에 좋은지는 npm run props -- critter로
 * 찍은 그림에서 직접 본다. 여기서는 캔버스에서 잘리지 않는지, 땅 밑으로 들어가지 않는지, 움직임이 끊기지 않는지(known-issues 94번)를 본다.
 */

const CRITTERS: readonly GuardData[] = [...(GI_SECTION.guards ?? []).filter(({ kind }) => kind === 'charger' || kind === 'leaper'), SPITTER];

function pose(data: GuardData, over: Partial<CritterPose>): CritterPose {
  return { kind: data.kind as CritterKind, x: data.x, y: data.y, height: data.height, facing: data.facing, phase: 'idle', progress: 0, stride: 0, pace: 0, hurt: 0, time: 0, fall: 0, ...over };
}

/** 한 몬스터가 지나는 순간들: 서 있기, 걷기, 예고, 공격, 쉬기, 쓰러짐. 양쪽을 다 본다. */
function moments(data: GuardData, count = 40): CritterPose[] {
  const list: CritterPose[] = [];
  for (const facing of [1, -1] as const) {
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const time = 0.3 + t * 4;
      const at = { facing, time };
      list.push(pose(data, { ...at }), pose(data, { ...at, pace: 1, stride: t * 2 }), pose(data, { ...at, hurt: 1 }));
      for (const phase of ['windup', 'attack', 'recover'] as const) list.push(pose(data, { ...at, phase, progress: t }), pose(data, { ...at, phase, progress: t, hurt: 1 }));
      list.push(pose(data, { ...at, phase: 'down', fall: t }));
    }
  }
  return list;
}

const label = (each: CritterPose): string => `${each.kind} ${each.phase} ${each.progress.toFixed(2)} fall ${each.fall.toFixed(2)} pace ${each.pace} facing ${each.facing}`;

describe('작은 몬스터의 그림', () => {
  it('세 종류를 다 본다', () => {
    expect([...new Set(CRITTERS.map((data) => data.kind))].sort()).toEqual(['charger', 'leaper', 'spitter']);
  });

  it('어느 순간에도 그림이 캔버스에서 잘리지 않는다', () => {
    const half = CRITTER_CANVAS.size / 2;
    let [tightest, when] = [Infinity, ''];
    for (const data of CRITTERS) {
      for (const each of moments(data)) {
        const box = bounds(critterPaints(each), true);
        const center = critterCanvasCenter(each);
        const room = Math.min(box.left - (center.x - half), center.x + half - box.right, box.top - (center.y - half), center.y + half - box.bottom);
        if (room < tightest) [tightest, when] = [room, label(each)];
      }
    }
    expect(tightest, `가장 빠듯한 때: ${when}`).toBeGreaterThan(0.1);
  });

  it('땅에 선 동안 몸은 발밑 선 아래로 내려가지 않는다', () => {
    let [deepest, when] = [-Infinity, ''];
    for (const data of CRITTERS) {
      for (const each of moments(data)) {
        const below = bounds(critterPaints(each), true).bottom - data.y;
        if (below > deepest) [deepest, when] = [below, label(each)];
      }
    }
    // 발가락 끝이 땅에 살짝 묻히는 것(0.01m 남짓)까지는 둔다
    expect(deepest, `가장 깊이 내려간 때: ${when}`).toBeLessThan(0.025);
  });

  it('단계가 바뀌는 순간에 자세가 그대로 이어진다', () => {
    for (const data of CRITTERS) {
      const time = 2.2;
      const at = (over: Partial<CritterPose>): Paint[] => critterPaints(pose(data, { time, ...over }));
      // 침 몬스터는 예고가 끝나면 침을 뱉고 바로 쉬기로 간다(공격 단계가 없다). 돌진과 뛰어들기는 공격이 끝나면 쉰다.
      const strike: [string, Paint[], Paint[]][] =
        data.kind === 'spitter'
          ? [['예고가 끝나 침을 뱉을 때', at({ phase: 'windup', progress: 1 }), at({ phase: 'recover', progress: 0 })]]
          : [
              ['예고가 끝나 공격할 때', at({ phase: 'windup', progress: 1 }), at({ phase: 'attack', progress: 0 })],
              ['공격이 끝나 쉴 때', at({ phase: 'attack', progress: 1 }), at({ phase: 'recover', progress: 0 })],
            ];
      const pairs: [string, Paint[], Paint[]][] = [
        ['서 있다가 예고를 시작할 때', at({ phase: 'idle' }), at({ phase: 'windup', progress: 0 })],
        ...strike,
        ['쉬기가 끝나 다시 설 때', at({ phase: 'recover', progress: 1 }), at({ phase: 'idle' })],
        ['서 있다가 쓰러질 때', at({ phase: 'idle' }), at({ phase: 'down', fall: 0 })],
      ];
      for (const [name, before, after] of pairs) {
        const moved = gap(before, after);
        expect(moved, `${data.kind}: ${name}`).not.toBeNull();
        expect(moved ?? 1, `${data.kind}: ${name}`).toBeLessThan(0.08);
      }
    }
  });

  it('어느 점도 한순간에 튀지 않는다', () => {
    const DT = 0.001;
    /** 가장 빠른 점의 빠르기 상한(m/s). 관절이 뒤집히거나 도형이 건너뛰면 이 값을 넘는다. */
    const LIMIT = 30;
    for (const data of CRITTERS) {
      const values = data.kind === 'charger' ? DEFAULTS.foeCharge : data.kind === 'leaper' ? DEFAULTS.foeLeap : DEFAULTS.foeSpit;
      const run = (seconds: number, make: (t: number, time: number) => Partial<CritterPose>): { speed: number; at: number; skipped: number } => {
        const steps = Math.round(seconds / DT);
        let previous: Paint[] | null = null;
        const result = { speed: 0, at: 0, skipped: 0 };
        for (let i = 0; i <= steps; i++) {
          const paints = critterPaints(pose(data, make(i / steps, 2.2 + i * DT)));
          if (previous) {
            const moved = gap(previous, paints);
            if (moved === null) result.skipped += 1;
            else if (moved / DT > result.speed) [result.speed, result.at] = [moved / DT, i / steps];
          }
          previous = paints;
        }
        return result;
      };
      const runs: [string, ReturnType<typeof run>][] = [
        ['서 있기', run(1, (_, time) => ({ time }))],
        ['걷기', run(1, (t, time) => ({ time, pace: values.walkSpeed, stride: t * values.walkSpeed }))],
        ['예고', run(values.windupSeconds, (t, time) => ({ phase: 'windup', progress: t, time }))],
        ['공격', run(0.5, (t, time) => ({ phase: 'attack', progress: t, time }))],
        ['쉬기', run(values.recoverSeconds, (t, time) => ({ phase: 'recover', progress: t, time }))],
        ['쓰러짐', run(GUARD_FALL.topple, (t, time) => ({ phase: 'down', fall: t, time }))],
      ];
      for (const [name, result] of runs) {
        expect(result.speed, `${data.kind} ${name}: ${result.at.toFixed(3)}에서 가장 빠르다`).toBeLessThan(LIMIT);
        expect(result.skipped, `${data.kind} ${name}: 도형의 수가 바뀐 걸음`).toBeLessThan(10);
      }
    }
  });
});
