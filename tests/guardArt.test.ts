import { describe, expect, it } from 'vitest';
import { guardPaints } from '../src/art/guard';
import type { GuardPose } from '../src/art/guard';
import { DEFAULTS } from '../src/config/defaults';
import { GI_SECTION } from '../src/rooms/giSection';
import type { GuardData, Point } from '../src/rooms/rooms';
import type { Paint } from '../src/tori/paint';
import { GUARD_CANVAS, GUARD_FALL, guardCanvasCenter } from '../src/view/guardView';

/**
 * 경비 몬스터의 자리표시 그림(큰 도마뱀, src/art/guard.ts)을 숫자로 본다. 그림이 보기에 좋은지는 npm run props -- guard guard-motion으로
 * 찍은 그림에서 직접 본다. 여기서는 그림이 캔버스에서 잘리지 않는지, 땅 밑으로 들어가지 않는지,
 * 움직임이 끊기지 않고 이어지는지(CLAUDE.md 반드시 지킬 것 4번)를 본다.
 */

type Living = 'idle' | 'windup' | 'recover';
/** 큰 도마뱀 그림(art/guard.ts)으로 그리는 몬스터: 제자리와 방패. 작은 몬스터는 art/critter.ts가 그린다 */
const GUARDS: readonly GuardData[] = (GI_SECTION.guards ?? []).filter(({ kind }) => (kind ?? 'post') === 'post' || kind === 'shield');
/**
 * 쓰러지기 바로 전의 순간들. 쉬는 틈의 가운데가 보통이고, 달려든 직후, 늘어지는 중, 일어서는 중이 있다.
 * 방어구를 끄거나 뚫으면 서 있을 때, 예고하는 중, 달려드는 중에도 쓰러진다.
 */
const DEATHS: readonly { phase: Living; progress: number }[] = [
  { phase: 'recover', progress: 0.5 },
  { phase: 'recover', progress: 0.02 },
  { phase: 'recover', progress: 0.15 },
  { phase: 'recover', progress: 0.93 },
  { phase: 'idle', progress: 0 },
  { phase: 'windup', progress: 0.6 },
  { phase: 'windup', progress: 0.97 },
];

function pose(data: GuardData, over: Partial<GuardPose>): GuardPose {
  return { x: data.x, y: data.y, width: data.width, height: data.height, facing: data.facing, phase: 'idle', progress: 0, hurt: 0, blocked: 0, time: 0, fall: 0, armored: true, ...over };
}

/** 한 몬스터가 지나는 순간들을 고르게 훑는다: 서 있기, 예고, 쉬는 틈(번쩍임을 넣은 것과 뺀 것), 그리고 쓰러짐 */
function moments(data: GuardData, count = 50): GuardPose[] {
  const list: GuardPose[] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    for (const time of [0.05, 1.9]) {
      const at = time + t * 5;
      list.push(pose(data, { phase: 'idle', time: at }), pose(data, { phase: 'idle', time: at, hurt: 1 }), pose(data, { phase: 'idle', time: at, blocked: 1 }));
      list.push(pose(data, { phase: 'windup', progress: t, time: at }), pose(data, { phase: 'windup', progress: t, time: at, blocked: 1 }));
      list.push(pose(data, { phase: 'recover', progress: t, time: at }), pose(data, { phase: 'recover', progress: t, time: at, hurt: 1 }));
    }
    for (const from of DEATHS) list.push(pose(data, { phase: 'down', progress: 1, fall: t, hurt: Math.max(0, 1 - t * 3), time: 1 + t, from }));
  }
  return list;
}

interface Shape {
  kind: Paint['kind'];
  /** 목도리의 빛처럼 가장자리로 갈수록 사라지는 둥근 빛인지 */
  glow: boolean;
  /** 모양을 정하는 점. 타원은 가운데와, 가운데에서 두 반지름만큼 옮긴 점이다. */
  points: readonly Point[];
  /** 점에서 바깥으로 더 칠하는 거리(선의 굵기 절반, 타원의 반지름) */
  spread: number;
}

/** 도형 목록을 납작하게 편다. 오려 낸 안쪽(clip)의 도형은 오리는 틀 밖으로 나가지 못하므로 틀과 안쪽을 모두 넣되 안쪽에는 표시를 한다. */
function shapes(paints: readonly Paint[], clipped = false, out: (Shape & { clipped: boolean })[] = []): (Shape & { clipped: boolean })[] {
  for (const paint of paints) {
    if (paint.kind === 'clip') {
      out.push({ kind: 'clip', glow: false, points: paint.points, spread: 0, clipped });
      shapes(paint.paints, true, out);
    } else if (paint.kind === 'ellipse') {
      const points = [{ x: paint.x, y: paint.y }, { x: paint.x + paint.rx, y: paint.y + paint.ry }];
      out.push({ kind: 'ellipse', glow: typeof paint.fill !== 'number', points: points.slice(0, 1), spread: Math.max(paint.rx, paint.ry), clipped });
      // 반지름이 튀는 것도 잡도록 둘째 점을 따로 넣는다
      out.push({ kind: 'ellipse', glow: true, points: points.slice(1), spread: 0, clipped: true });
    } else if (paint.kind === 'line') out.push({ kind: 'line', glow: false, points: paint.points, spread: paint.width / 2, clipped });
    else out.push({ kind: 'poly', glow: false, points: paint.points, spread: 0, clipped });
  }
  return out;
}

/** 칠해지는 범위. 오려 낸 안쪽의 도형은 틀이 대신한다. */
function bounds(paints: readonly Paint[], solidOnly = false): { left: number; right: number; top: number; bottom: number } {
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const shape of shapes(paints)) {
    if (shape.clipped || (solidOnly && shape.glow)) continue;
    for (const { x, y } of shape.points) {
      box.left = Math.min(box.left, x - shape.spread);
      box.right = Math.max(box.right, x + shape.spread);
      box.top = Math.min(box.top, y - shape.spread);
      box.bottom = Math.max(box.bottom, y + shape.spread);
    }
  }
  return box;
}

/** 두 그림에서 같은 도형의 같은 점이 가장 멀리 떨어진 거리(m). 도형의 수나 점의 수가 다르면 null이다. */
function gap(a: readonly Paint[], b: readonly Paint[]): number | null {
  const [sa, sb] = [shapes(a), shapes(b)];
  if (sa.length !== sb.length) return null;
  let worst = 0;
  for (let i = 0; i < sa.length; i++) {
    if (sa[i].kind !== sb[i].kind || sa[i].points.length !== sb[i].points.length) return null;
    for (let k = 0; k < sa[i].points.length; k++) worst = Math.max(worst, Math.hypot(sa[i].points[k].x - sb[i].points[k].x, sa[i].points[k].y - sb[i].points[k].y));
  }
  return worst;
}

const label = (each: GuardPose): string => `${each.phase} ${each.progress.toFixed(2)} fall ${each.fall.toFixed(2)} hurt ${each.hurt} blocked ${each.blocked} facing ${each.facing}`;

describe('경비 몬스터의 그림', () => {
  it('방 데이터의 몬스터들이 양쪽을 다 보고, 큰 것과 작은 것이 다 있다(양쪽과 두 크기를 모두 훑는다)', () => {
    expect([...new Set(GUARDS.map((guard) => guard.facing))].sort()).toEqual([-1, 1]);
    expect([...new Set(GUARDS.map((guard) => guard.height))].sort()).toEqual([1.1, 1.8]);
  });

  it('어느 순간에도 그림이 캔버스에서 잘리지 않는다', () => {
    const half = GUARD_CANVAS.size / 2;
    let [tightest, when] = [Infinity, ''];
    for (const data of GUARDS) {
      for (const each of moments(data)) {
        const box = bounds(guardPaints(each));
        const center = guardCanvasCenter(data, each.fall);
        const room = Math.min(box.left - (center.x - half), center.x + half - box.right, box.top - (center.y - half), center.y + half - box.bottom);
        if (room < tightest) [tightest, when] = [room, label(each)];
      }
    }
    // 가장자리까지 0.1m는 남긴다(2026-12-07에 잰 가장 작은 여유는 0.21m)
    expect(tightest, `가장 빠듯한 때: ${when}`).toBeGreaterThan(0.1);
  });

  it('빛을 뺀 몸은 발밑 선 아래로 내려가지 않는다', () => {
    let [deepest, when] = [-Infinity, ''];
    for (const data of GUARDS) {
      for (const each of moments(data)) {
        const below = bounds(guardPaints(each), true).bottom - data.y;
        if (below > deepest) [deepest, when] = [below, label(each)];
      }
    }
    expect(deepest, `가장 깊이 내려간 때: ${when}`).toBeLessThan(0.015);
  });

  it('단계가 바뀌는 순간에 자세가 그대로 이어진다', () => {
    for (const data of GUARDS) {
      const time = 2.2;
      const at = (over: Partial<GuardPose>): Paint[] => guardPaints(pose(data, { time, ...over }));
      const pairs: [string, Paint[], Paint[]][] = [
        ['서 있다가 예고를 시작할 때', at({ phase: 'idle' }), at({ phase: 'windup', progress: 0 })],
        ['예고가 끝나 밀친 순간', at({ phase: 'windup', progress: 1 }), at({ phase: 'recover', progress: 0 })],
        ['쉬는 틈이 끝나 다시 설 때', at({ phase: 'recover', progress: 1 }), at({ phase: 'idle' })],
        ...DEATHS.map((from): [string, Paint[], Paint[]] => [`${from.phase} ${from.progress}에서 쓰러질 때`, at(from), at({ phase: 'down', fall: 0, from })]),
      ];
      for (const [name, before, after] of pairs) {
        const moved = gap(before, after);
        expect(moved, name).not.toBeNull();
        expect(moved ?? 1, name).toBeLessThan(1e-6);
      }
    }
  });

  it('어느 점도 한순간에 튀지 않는다', () => {
    const DT = 0.001;
    /**
     * 가장 빠른 점의 빠르기 상한(m/s). 2026-12-07에 잰 값은 서 있을 때 0.1, 예고 28(끝에서 달려드는 주둥이와 목도리), 쉬는 틈 9.3, 쓰러짐 16.2다.
     * 팔꿈치가 뒤집히거나(95m/s) 도형이 건너뛰면 이 값을 넘는다.
     */
    const LIMIT = { idle: 1, windup: 35, recover: 15, down: 22 };
    const data = GUARDS[0];
    const run = (seconds: number, make: (t: number, time: number) => Partial<GuardPose>): { speed: number; at: number; skipped: number } => {
      const steps = Math.round(seconds / DT);
      let previous: Paint[] | null = null;
      const result = { speed: 0, at: 0, skipped: 0 };
      for (let i = 0; i <= steps; i++) {
        const paints = guardPaints(pose(data, make(i / steps, 2.2 + i * DT)));
        if (previous) {
          const moved = gap(previous, paints);
          if (moved === null) result.skipped += 1;
          else if (moved / DT > result.speed) [result.speed, result.at] = [moved / DT, i / steps];
        }
        previous = paints;
      }
      return result;
    };
    const { windupSeconds, recoverSeconds } = DEFAULTS.guard;
    const runs: [string, number, ReturnType<typeof run>][] = [
      ['서 있기', LIMIT.idle, run(2, (_, time) => ({ phase: 'idle', time }))],
      ['예고', LIMIT.windup, run(windupSeconds, (t, time) => ({ phase: 'windup', progress: t, time }))],
      ['쉬는 틈', LIMIT.recover, run(recoverSeconds, (t, time) => ({ phase: 'recover', progress: t, time }))],
      ...DEATHS.map((from): [string, number, ReturnType<typeof run>] => [
        `${from.phase} ${from.progress}에서 쓰러짐`,
        LIMIT.down,
        run(GUARD_FALL.topple, (t, time) => ({ phase: 'down', fall: t, time, from })),
      ]),
    ];
    for (const [name, limit, result] of runs) {
      expect(result.speed, `${name}: ${result.at.toFixed(3)}에서 가장 빠르다`).toBeLessThan(limit);
      // 눈꺼풀이나 달려드는 결처럼 도형이 생기고 사라지는 걸음은 비교하지 못한다. 그런 걸음이 많으면 위의 비교가 뜻이 없다.
      expect(result.skipped, `${name}: 도형의 수가 바뀐 걸음`).toBeLessThan(10);
    }
  });
});
