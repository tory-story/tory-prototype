import type { Point } from '../rooms/rooms';
import type { LinearFill, Paint } from '../tori/paint';
import { mix } from '../tori/paint';
import { clamp01, ease, glow, gradient, hash, INK, lerp, lit, smooth } from './ink';

/**
 * 경비 몬스터의 자리표시 그림. 디자인 담당의 그림(12월 11일 예정)이 올 때까지 쓴다. 이름과 설정을 지어내지 않고, 길을 막고 밀치는
 * 덩치라는 것만 실루엣으로 보여 준다. 배경의 앞 실루엣처럼 검은 몸에 왼쪽 위의 가는 빛을 얹고, 투구의 틈 하나만 등불의 주황으로 빛난다.
 * 몸은 둥글게, 몸에 댄 판(투구, 어깨, 팔뚝, 가슴)은 각지게 그려 서로 다른 것으로 읽히게 한다.
 *
 * 꼬리가 들어가는 때를 몸으로 보여 준다. 예고하는 동안에는 눈과 주먹이 달아오르고, 밀친 뒤 쉬는 틈(sim/guards.ts의 exposed)에는
 * 눈이 꺼지고 가슴의 판 둘이 위아래로 벌어져 그 안의 빛이 드러난다. 틈이 끝나기 직전에 판이 닫힌다.
 * 예전의 벽돌색 상자는 배경과 따로 놀았다(2026-12-07 사용자 지적, known-issues 91번).
 */

export interface GuardPose {
  /** 발밑 가운데 */
  x: number;
  y: number;
  /** 몸의 폭과 키(m). 판정 상자와 같다. */
  width: number;
  height: number;
  facing: 1 | -1;
  phase: 'idle' | 'windup' | 'recover' | 'down';
  /** 지금 단계가 지나간 정도(0~1) */
  progress: number;
  /** 맞아서 번쩍이는 정도(0~1) */
  hurt: number;
  /** 꼬리가 방어구에 튕겨 번쩍이는 정도(0~1) */
  blocked: number;
  /** 흘러간 시간(초). 숨 쉬고, 예고가 깜빡이고, 가슴의 빛이 뛴다. */
  time: number;
  /** 뒤로 넘어간 정도(0~1) */
  fall: number;
  /** 방어구를 둘렀는지(config의 guard.armor). 끄면 늘 꼬리가 들어가므로 가슴을 열어 보이지 않는다. */
  armored?: boolean;
}

/** 밀친 뒤 쉬는 시간 가운데 팔을 뻗고 있는 몫 */
const THRUST_SHARE = 0.22;
/** 쉬는 시간 가운데 가슴의 판이 열리는 데 드는 몫과 닫히는 데 드는 몫 */
const OPEN = { in: 0.1, out: 0.12 };
/** 팔을 가장 멀리 뻗었을 때 주먹이 몸 앞면에서 나가는 거리(m). 밀치기가 닿는 거리(guard.shoveReach)의 눈에 보이는 몫이다. */
const REACH = 0.62;
const TONE = {
  top: 0x16241a,
  mid: INK.deep,
  low: INK.black,
  far: 0x060b06,
  plateTop: 0x1d2d22,
  plateLow: 0x0b130d,
  /** 몸의 가장자리에 얹는 빛. 배경의 안개 낀 면과 밝은 안개 사이다. */
  rim: mix(INK.fog, INK.haze, 0.55),
  /** 판의 가장자리에 얹는 빛. 몸보다 밝아 쇠처럼 보인다. */
  edge: mix(INK.haze, INK.rim, 0.45),
  /** 꺼진 눈 */
  dead: 0x1a1410,
};
/** 가장자리의 빛의 굵기(m). 처음에는 0.024였는데 모든 부분에 굵은 테두리를 두른 장난감처럼 보였다. */
const INSET = { body: 0.011, plate: 0.015 };

interface Limb {
  shoulder: readonly [number, number];
  elbow: readonly [number, number];
  fist: readonly [number, number];
}

/** 팔의 네 자세(폭과 키에 대한 비). 늘어뜨림, 당겨 모음, 내뻗음, 힘이 빠짐 */
const ARM: Record<'rest' | 'cocked' | 'thrust' | 'limp', Limb> = {
  rest: { shoulder: [0.14, 0.85], elbow: [0.3, 0.55], fist: [0.44, 0.24] },
  cocked: { shoulder: [0.1, 0.84], elbow: [-0.22, 0.62], fist: [0.1, 0.52] },
  thrust: { shoulder: [0.2, 0.81], elbow: [0.42, 0.7], fist: [0.56, 0.66] },
  // 힘이 빠진 팔은 내뻗은 자리에서 앞으로 떨어져, 열린 가슴을 가리지 않는다
  limp: { shoulder: [0.22, 0.79], elbow: [0.5, 0.52], fist: [0.62, 0.15] },
};

const blend = (a: Limb, b: Limb, t: number): Limb => ({
  shoulder: [lerp(a.shoulder[0], b.shoulder[0], t), lerp(a.shoulder[1], b.shoulder[1], t)],
  elbow: [lerp(a.elbow[0], b.elbow[0], t), lerp(a.elbow[1], b.elbow[1], t)],
  fist: [lerp(a.fist[0], b.fist[0], t), lerp(a.fist[1], b.fist[1], t)],
});

type Pair = readonly [number, number];

export function guardPaints(pose: GuardPose): Paint[] {
  const { width: W, height: H, facing, phase, time } = pose;
  const armored = pose.armored ?? true;
  const windup = phase === 'windup' ? ease(pose.progress) : 0;
  const thrust = phase === 'recover' ? 1 - ease(pose.progress / THRUST_SHARE) : 0;
  const resting = phase === 'recover' ? ease((pose.progress - THRUST_SHARE * 0.6) / 0.2) : 0;
  const open = phase === 'recover' && armored ? ease(pose.progress / OPEN.in) * (1 - ease((pose.progress - (1 - OPEN.out)) / OPEN.out)) : 0;
  const down = phase === 'down';
  const hurt = clamp01(pose.hurt);
  const blocked = clamp01(pose.blocked);

  // 자세: 위로 갈수록 옆으로 미는 거리(m, 앞이 +), 웅크림(비율), 숨
  const lean = -0.2 * windup + 0.24 * thrust + 0.1 * resting - 0.12 * hurt;
  const crouch = 0.09 * windup + 0.05 * resting;
  const breathe = down ? 0 : 0.012 * Math.sin(time * (resting > 0 ? 5.2 : 2.1));
  const hip = 0.38 * H;
  const fall = ease(pose.fall) * (Math.PI / 2);
  const pivot = { u: -0.4 * W, v: 0 };
  const world = (fu: number, fv: number, extra = 0): Point => {
    const v0 = fv * H;
    const v = v0 <= hip ? v0 : hip + (v0 - hip) * (1 - crouch + breathe);
    const u = fu * W + extra + lean * (v0 / H);
    const [du, dv] = [u - pivot.u, v - pivot.v];
    const ru = du * Math.cos(fall) - dv * Math.sin(fall) + pivot.u;
    const rv = du * Math.sin(fall) + dv * Math.cos(fall) + pivot.v;
    return { x: pose.x + facing * ru, y: pose.y - rv };
  };
  const blob = (points: readonly Pair[], steps = 5): Point[] => smooth(points.map(([u, v]) => world(u, v)), true, steps);
  /** 각진 판. 모서리만 조금 죽인다. */
  const plate = (points: readonly Pair[], dv = 0, cut = 0.2): Point[] => chamfer(points.map(([u, v]) => world(u, v + dv)), cut);
  const top = world(0, 1);
  const foot = world(0, 0);
  const bodyFill: LinearFill = gradient(top, foot, [0, TONE.top], [0.4, TONE.mid], [1, TONE.low]);
  const plateFill: LinearFill = gradient(top, foot, [0.05, TONE.plateTop], [0.7, TONE.plateLow]);
  // 예고하는 동안 가장자리의 빛이 주황으로 달아오르며 깜빡인다
  const flicker = windup > 0 ? 0.65 + 0.35 * Math.sin(time * 50) : 0;
  const heat = windup * flicker;
  const rim = mix(TONE.rim, INK.ember, heat);
  const edge = mix(mix(TONE.edge, INK.ember, heat), 0xffffff, 0.6 * blocked);
  const paints: Paint[] = [];
  const solids: Point[][] = [];
  const solid = (outline: Point[], fill: number | LinearFill, light: number, inset: number): void => {
    paints.push(...lit(outline, fill, light, inset));
    solids.push(outline);
  };
  const matte = (outline: Point[], fill: number | LinearFill): void => {
    paints.push({ kind: 'poly', points: outline, fill });
    solids.push(outline);
  };

  // 팔의 자세
  let arm = down ? ARM.limp : ARM.rest;
  if (windup > 0) arm = blend(ARM.rest, ARM.cocked, windup);
  else if (phase === 'recover') arm = thrust > 0.01 ? blend(ARM.limp, ARM.thrust, thrust) : ARM.limp;
  const reach = REACH * thrust;
  /**
   * 팔 하나. 위팔은 끝이 둥근 덩어리, 팔뚝은 팔꿈치 쪽이 벌어지고 뾰족하게 솟은 판, 주먹은 울퉁불퉁한 큰 덩어리다. 주먹의 자리를 준다.
   * 굵기가 고른 띠로 그렸을 때는 팔이 널빤지처럼 보였다.
   */
  const limb = (limbPose: Limb, offset: Pair, thickness: number, near: boolean): Point => {
    const s = world(limbPose.shoulder[0] + offset[0], limbPose.shoulder[1] + offset[1]);
    const e = world(limbPose.elbow[0] + offset[0], limbPose.elbow[1] + offset[1], reach * 0.45);
    const f = world(limbPose.fist[0] + offset[0], limbPose.fist[1] + offset[1], reach);
    const upper = capsule(s, e, thickness * 0.6, thickness * 0.46);
    if (near) solid(upper, bodyFill, rim, INSET.body);
    else matte(upper, TONE.far);
    // 팔뚝의 판: 팔꿈치 쪽 끝이 뒤로 뾰족하게 솟는다
    const [ax, ay] = [f.x - e.x, f.y - e.y];
    const span = Math.hypot(ax, ay) || 1;
    const along = { x: ax / span, y: ay / span };
    const side = { x: -along.y, y: along.x };
    const at = (t: number, w: number): Point => ({ x: e.x + along.x * span * t + side.x * w * thickness, y: e.y + along.y * span * t + side.y * w * thickness });
    const outer = facing * side.x > 0 ? -1 : 1;
    const vambrace = [at(-0.12, 0.72 * outer), at(-0.34, 0.5 * outer), at(-0.1, 0.1 * outer), at(-0.06, -0.62 * outer), at(0.3, -0.5 * outer), at(0.86, -0.6 * outer), at(0.86, 0.6 * outer), at(0.3, 0.52 * outer)];
    if (near) solid(vambrace, plateFill, edge, INSET.plate);
    else matte(vambrace, TONE.far);
    // 주먹
    const angle = Math.atan2(along.y, along.x);
    const knuckles = [1.0, 0.9, 1.02, 0.94, 0.82, 0.86, 0.98].map((r, i, all) => {
      const a = angle + (i / all.length) * Math.PI * 2;
      return { x: f.x + Math.cos(a) * r * thickness * 0.82, y: f.y + Math.sin(a) * r * thickness * 0.82 };
    });
    const fistShape = smooth(knuckles, true, 3);
    if (near) solid(fistShape, plateFill, edge, INSET.plate);
    else matte(fistShape, TONE.far);
    return f;
  };

  // 뒤쪽 팔과 다리(먼 쪽이라 가장 어둡고 빛이 얹히지 않는다)
  limb(arm, [-0.13, 0.02], 0.2 * W, false);
  matte(plate([[-0.34, 0.4], [-0.08, 0.4], [-0.1, 0.17], [-0.02, 0.05], [-0.02, 0], [-0.48, 0], [-0.42, 0.15]]), TONE.far);
  solid(plate([[0.02, 0.4], [0.3, 0.4], [0.3, 0.17], [0.44, 0.055], [0.45, 0], [0.02, 0], [0.05, 0.15]]), bodyFill, rim, INSET.body);

  // 등의 가시. 뒤로 휘어 있다.
  for (const [base, tip, lean2] of [
    [[-0.45, 0.8], [-0.7, 0.99], -0.03],
    [[-0.36, 0.93], [-0.52, 1.1], -0.025],
    [[-0.2, 0.99], [-0.3, 1.1], -0.015],
  ] as const) {
    const a = world(base[0] - 0.055, base[1] - 0.035);
    const c = world(base[0] + 0.07, base[1] + 0.012);
    const b = world(tip[0], tip[1]);
    const m1 = world(lerp(base[0] - 0.055, tip[0], 0.55) + lean2, lerp(base[1] - 0.035, tip[1], 0.5));
    const m2 = world(lerp(base[0] + 0.07, tip[0], 0.5) + lean2 * 0.4, lerp(base[1] + 0.012, tip[1], 0.5));
    solid([a, m1, b, m2, c], TONE.mid, rim, INSET.body);
  }

  // 몸통. 앞으로 숙인 큰 덩어리다.
  const torso = blob([
    [-0.28, 0.33],
    [-0.45, 0.52],
    [-0.5, 0.74],
    [-0.4, 0.93],
    [-0.16, 1.0],
    [0.12, 0.97],
    [0.33, 0.86],
    [0.43, 0.68],
    [0.4, 0.48],
    [0.22, 0.34],
  ]);
  solid(torso, bodyFill, rim, INSET.body);

  // 가슴 속의 빛. 판이 벌어진 틈으로만 보인다.
  if (open > 0.01) {
    const pulse = 0.8 + 0.2 * Math.sin(time * 11);
    const core = world(0.2, 0.515);
    const [rx, ry] = [0.23 * W, (0.012 + 0.05 * open) * H];
    paints.push({
      kind: 'clip',
      points: torso,
      paints: [
        { kind: 'ellipse', x: core.x, y: core.y, rx: rx * 1.12, ry: ry * 1.5, fill: INK.black },
        { kind: 'ellipse', x: core.x, y: core.y, rx, ry, fill: [[0, 0xffffff, open], [0.35, INK.glare, open], [0.8, INK.ember, 0.9 * open], [1, INK.ember, 0]] },
      ],
    });
    paints.push(glow(core.x, core.y, 0.62 * W, INK.ember, 0.32 * open * pulse));
    paints.push(glow(core.x, core.y, 0.26 * W, INK.glare, 0.5 * open * pulse));
  }

  // 가슴의 판 둘. 쉬는 틈에는 위아래로 벌어지고, 꼬리가 튕기면 가장자리가 밝게 번쩍인다.
  solid(plate([[-0.07, 0.66], [0.19, 0.725], [0.45, 0.71], [0.455, 0.575], [0.2, 0.525], [-0.05, 0.53]], 0.045 * open), plateFill, edge, INSET.plate);
  solid(plate([[-0.045, 0.5], [0.2, 0.495], [0.43, 0.545], [0.385, 0.4], [0.2, 0.355], [-0.01, 0.37]], -0.04 * open), plateFill, edge, INSET.plate);

  // 머리: 어깨 밑으로 파묻힌 투구. 쉬는 틈에는 떨군다.
  const droop = 0.07 * resting;
  solid(plate([[0.26, 0.79 - droop * 0.4], [0.46, 0.83 - droop * 0.6], [0.66, 0.735 - droop], [0.64, 0.64 - droop], [0.5, 0.575 - droop], [0.34, 0.57 - droop * 0.8], [0.26, 0.64 - droop * 0.5]], 0, 0.1), plateFill, edge, INSET.plate);

  // 어깨의 판. 뒤쪽 끝이 뿔처럼 솟는다.
  solid(plate([[-0.16, 0.86], [-0.27, 1.1], [-0.04, 1.02], [0.2, 1.06], [0.4, 0.99], [0.48, 0.855], [0.32, 0.77], [0.06, 0.775]], 0, 0.1), plateFill, edge, INSET.plate * 1.2);

  // 앞쪽 팔
  const fist = limb(arm, [0, 0], 0.2 * W, true);

  // 눈: 투구의 틈으로 새는 등불 빛. 예고하면 달아오르고, 쉬는 틈과 쓰러진 뒤에는 꺼진다.
  const eye = world(0.53, 0.705 - droop);
  const awake = down ? 0 : armored ? 1 - 0.94 * resting : 1;
  const flare = awake * (0.75 + 0.1 * Math.sin(time * 2.6) + 1.1 * windup * (0.75 + 0.25 * flicker));
  if (flare > 0.02) {
    paints.push(glow(eye.x, eye.y, 0.36 * W * (1 + 0.5 * windup), INK.ember, 0.3 * clamp01(flare)));
    paints.push(glow(eye.x, eye.y, 0.1 * W, INK.glare, 0.85 * clamp01(flare)));
  }
  const slit = [world(0.43, 0.725 - droop), world(0.625, 0.688 - droop)];
  paints.push({ kind: 'line', points: slit, width: 0.03, color: mix(mix(TONE.dead, INK.ember, clamp01(flare * 1.5)), INK.glare, clamp01(flare - 0.5)), alpha: 1 });

  // 예고: 주먹이 달아오른다
  if (windup > 0.02) {
    paints.push(glow(fist.x, fist.y, (0.22 + 0.3 * windup) * W, INK.ember, (0.18 + 0.4 * windup) * (0.7 + 0.3 * flicker)));
    paints.push(glow(fist.x, fist.y, 0.1 * W, INK.glare, 0.5 * windup));
  }
  // 밀치는 순간: 주먹 앞에 밀어내는 결이 번진다
  if (thrust > 0.25) {
    for (const k of [-1, 0, 1]) {
      const from = { x: fist.x + facing * 0.2, y: fist.y + k * 0.12 };
      const length = 0.3 + 0.14 * (1 - Math.abs(k));
      paints.push({
        kind: 'poly',
        points: [
          { x: from.x, y: from.y - 0.016 },
          { x: from.x + facing * length, y: from.y + k * 0.05 },
          { x: from.x, y: from.y + 0.016 },
        ],
        fill: INK.glare,
        alpha: 0.7 * thrust,
      });
    }
  }

  // 튕김: 앞면에서 불꽃이 튄다
  if (blocked > 0.02) {
    const at = world(0.52, 0.56);
    paints.push(glow(at.x, at.y, 0.34, INK.glare, 0.5 * blocked));
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2 + 0.4 + 0.5 * hash(i);
      const [r0, r1] = [0.05 + 0.12 * (1 - blocked), 0.16 + (0.2 + 0.14 * hash(i + 9)) * (1 - blocked) + 0.08];
      paints.push({
        kind: 'line',
        points: [
          { x: at.x + Math.cos(a) * r0, y: at.y + Math.sin(a) * r0 },
          { x: at.x + Math.cos(a) * r1, y: at.y + Math.sin(a) * r1 },
        ],
        width: 0.02,
        color: INK.glare,
        alpha: blocked,
      });
    }
  }

  // 맞음: 온몸이 하얗게 번쩍인다
  if (hurt > 0.02) for (const outline of solids) paints.push({ kind: 'poly', points: outline, fill: 0xf4fff0, alpha: 0.85 * hurt });
  return paints;
}

/** 두 원을 이은 덩어리(끝이 둥글다). a와 b는 두 끝의 가운데, ra와 rb는 반지름이다. */
function capsule(a: Point, b: Point, ra: number, rb: number, count = 7): Point[] {
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const points: Point[] = [];
  for (let i = 0; i <= count; i += 1) {
    const t = angle + Math.PI / 2 + (i / count) * Math.PI;
    points.push({ x: a.x + Math.cos(t) * ra, y: a.y + Math.sin(t) * ra });
  }
  for (let i = 0; i <= count; i += 1) {
    const t = angle - Math.PI / 2 + (i / count) * Math.PI;
    points.push({ x: b.x + Math.cos(t) * rb, y: b.y + Math.sin(t) * rb });
  }
  return points;
}

/** 다각형의 모서리마다 양옆으로 변 길이의 amount만큼 물러난 두 점을 두어, 모서리를 비스듬히 깎는다 */
function chamfer(points: readonly Point[], amount: number): Point[] {
  const n = points.length;
  const out: Point[] = [];
  for (let i = 0; i < n; i += 1) {
    const [prev, here, next] = [points[(i + n - 1) % n], points[i], points[(i + 1) % n]];
    out.push({ x: lerp(here.x, prev.x, amount), y: lerp(here.y, prev.y, amount) }, { x: lerp(here.x, next.x, amount), y: lerp(here.y, next.y, amount) });
  }
  return out;
}
