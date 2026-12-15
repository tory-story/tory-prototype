import type { Point } from '../rooms/rooms';
import type { Paint } from '../tori/paint';
import { mix } from '../tori/paint';
import { clamp01, ease, glow, HIDE, INK, lerp, normals, place, ribbon, smooth } from './ink';

/**
 * 작은 경비 몬스터 셋의 자리표시 그림(2026-12-15). 디자인 담당이나 연출 담당의 그림이 올 때까지 쓴다.
 * 큰 경비 몬스터(art/guard.ts)처럼 토리와 같은 도마뱀들의 세계의 생물이라, 토리의 그림말(테두리 없는 면, 어두운 등과 밝은 배,
 * 등의 돌기, 흰자에 세로로 선 눈동자)을 따르고 색은 HIDE에서만 고른다(known-issues 91번, 93번).
 * 하는 일마다 실루엣이 달라 한눈에 구별되게 했다(새 계획 4절 1번).
 * - 돌진(charger): 낮고 긴 몸에 뿔 달린 무거운 머리와 큰 등 돌기. 가시도마뱀처럼 생겼다. 예고 때 머리를 숙이고 앞발로 땅을 긁는다.
 * - 뛰어들기(leaper): 쪼그려 앉은 둥근 몸과 큰 뒷다리. 예고 때 깊이 웅크리고, 뛰는 동안 뒷다리를 뒤로 뻗는다.
 * - 침(spitter): 뒷다리로 앉아 몸을 세운 가는 몸과 말린 꼬리. 아놀도마뱀처럼 목주머니가 있어 예고 때 부풀린다.
 * 예고하는 동안에는 몸이나 목주머니가 주황으로 깜빡인다(새 계획 5절의 깜빡이는 주황). 걸을 때는 네 발이 대각선 짝으로 번갈아 디딘다.
 * 자세는 정해 둔 값 사이를 잇기만 해서 단계가 바뀔 때도 끊기지 않는다(CLAUDE.md 반드시 지킬 것 4번). tests/critterArt.test.ts가 잰다.
 */

export type CritterKind = 'charger' | 'leaper' | 'spitter';

export interface CritterPose {
  kind: CritterKind;
  /** 발밑 가운데(뛰어오르면 뜬 자리의 발밑) */
  x: number;
  y: number;
  /** 몸의 키(m). 판정 상자와 같다. 그림은 키에 맞춰 통째로 늘인다. */
  height: number;
  facing: 1 | -1;
  phase: 'idle' | 'windup' | 'attack' | 'recover' | 'down';
  /** 지금 단계가 지나간 정도(0~1) */
  progress: number;
  /** 걸은 거리(m). 다리가 이 박자로 움직인다. */
  stride: number;
  /** 걷는 빠르기(m/s, 보는 쪽이 +). 0이면 서 있다. */
  pace: number;
  /** 맞아서 번쩍이는 정도(0~1) */
  hurt: number;
  /** 흘러간 시간(초) */
  time: number;
  /** 쓰러져 넘어간 정도(0~1) */
  fall: number;
}

type Pair = readonly [number, number];
const P = (a: Pair): Point => ({ x: a[0], y: -a[1] });
const plus = (a: Pair, b: Pair): Pair => [a[0] + b[0], a[1] + b[1]];
const between = (a: Pair, b: Pair, t: number): Pair => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const DEG = Math.PI / 180;

/** 한 순간의 몸: 골반, 어깨, 턱 경첩의 자리, 머리가 보는 각(도, 위가 +), 입을 벌린 각, 네 발의 발끝 자리, 꼬리 끝을 든 높이 */
interface Frame {
  hip: Pair;
  chest: Pair;
  head: Pair;
  look: number;
  jaw: number;
  /** 가까운 앞발, 가까운 뒷발, 먼 앞발, 먼 뒷발의 발끝(발밑 가운데에서 잰 m) */
  feet: readonly [Pair, Pair, Pair, Pair];
  tail: number;
  /** 눈꺼풀이 내려온 정도와 혀를 늘어뜨린 정도(0~1) */
  lid: number;
  loll: number;
  /** 목주머니를 부풀린 정도(침 몬스터, 0~1) */
  sac: number;
}

/** 종류마다의 생김새. 길이는 그 종류의 설계 키(design)일 때의 m다. */
interface Build {
  design: number;
  /** 몸통의 굵기(골반, 가운데, 어깨) */
  body: readonly [number, number, number];
  /** 꼬리: 골반에서 끝까지 몇 점(골반에서 잰 자리)과 굵기(뿌리에서 끝으로) */
  tail: readonly Pair[];
  tailWidth: readonly number[];
  /** 머리의 길이와 높이, 주둥이의 뾰족함(0~1) */
  skull: { length: number; height: number; point: number };
  eye: number;
  /** 다리: 어깨와 골반에서 내려오는 뿌리(어깨나 골반에서 잰 m), 마디 길이, 굵기 */
  arm: { root: Pair; upper: number; lower: number; thick: number };
  leg: { root: Pair; upper: number; lower: number; thick: number };
  /** 등의 돌기: [몸통 위의 자리(0은 골반, 1은 어깨), 높이] */
  spikes: readonly Pair[];
  /** 걸을 때 발끝이 앞뒤로 가는 폭과 드는 높이, 한 걸음의 길이 */
  gait: { reach: number; lift: number; length: number };
}

const BUILDS: Record<CritterKind, Build> = {
  charger: {
    design: 0.5,
    body: [0.24, 0.27, 0.24],
    tail: [[-0.2, -0.08], [-0.45, -0.16], [-0.7, -0.2]],
    tailWidth: [0.2, 0.13, 0.07, 0.025],
    skull: { length: 0.3, height: 0.17, point: 0.2 },
    eye: 0.045,
    arm: { root: [0, -0.05], upper: 0.12, lower: 0.12, thick: 0.05 },
    leg: { root: [0, -0.05], upper: 0.13, lower: 0.13, thick: 0.065 },
    spikes: [[0.15, 0.09], [0.4, 0.11], [0.65, 0.1], [0.88, 0.08]],
    gait: { reach: 0.1, lift: 0.06, length: 0.42 },
  },
  leaper: {
    design: 0.6,
    body: [0.3, 0.3, 0.22],
    tail: [[-0.18, -0.14], [-0.38, -0.2], [-0.52, -0.16]],
    tailWidth: [0.13, 0.08, 0.045, 0.02],
    skull: { length: 0.26, height: 0.19, point: 0.1 },
    eye: 0.058,
    arm: { root: [0.02, -0.06], upper: 0.12, lower: 0.12, thick: 0.035 },
    leg: { root: [0.02, -0.02], upper: 0.2, lower: 0.2, thick: 0.1 },
    spikes: [[0.3, 0.05], [0.6, 0.06]],
    gait: { reach: 0.09, lift: 0.08, length: 0.4 },
  },
  spitter: {
    design: 0.78,
    body: [0.17, 0.16, 0.14],
    tail: [[-0.16, -0.16], [-0.42, -0.2], [-0.6, -0.1], [-0.55, 0.04]],
    tailWidth: [0.1, 0.06, 0.035, 0.022, 0.015],
    skull: { length: 0.25, height: 0.13, point: 0.6 },
    eye: 0.042,
    arm: { root: [0.02, -0.03], upper: 0.11, lower: 0.1, thick: 0.03 },
    leg: { root: [0, -0.02], upper: 0.15, lower: 0.15, thick: 0.06 },
    spikes: [[0.45, 0.04], [0.75, 0.045]],
    gait: { reach: 0.07, lift: 0.06, length: 0.32 },
  },
};

/** 서 있는 자세(종류마다). 발끝은 [가까운 앞, 가까운 뒤, 먼 앞, 먼 뒤]다. */
const STAND: Record<CritterKind, Frame> = {
  charger: {
    hip: [-0.24, 0.26], chest: [0.2, 0.27], head: [0.32, 0.29], look: -8, jaw: 0,
    feet: [[0.26, 0], [-0.18, 0], [0.18, 0], [-0.26, 0]], tail: 0, lid: 0, loll: 0, sac: 0,
  },
  leaper: {
    hip: [-0.13, 0.25], chest: [0.1, 0.36], head: [0.17, 0.44], look: 4, jaw: 0,
    feet: [[0.17, 0], [0.02, 0], [0.12, 0], [-0.04, 0]], tail: 0, lid: 0, loll: 0, sac: 0,
  },
  spitter: {
    hip: [-0.06, 0.2], chest: [0.04, 0.5], head: [0.08, 0.6], look: 8, jaw: 0,
    feet: [[0.16, 0.24], [0.06, 0], [0.12, 0.28], [-0.02, 0]], tail: 0, lid: 0, loll: 0, sac: 0,
  },
};

const blend = (a: Frame, b: Frame, t: number): Frame => ({
  hip: between(a.hip, b.hip, t),
  chest: between(a.chest, b.chest, t),
  head: between(a.head, b.head, t),
  look: lerp(a.look, b.look, t),
  jaw: lerp(a.jaw, b.jaw, t),
  feet: a.feet.map((foot, i) => between(foot, b.feet[i], t)) as unknown as Frame['feet'],
  tail: lerp(a.tail, b.tail, t),
  lid: lerp(a.lid, b.lid, t),
  loll: lerp(a.loll, b.loll, t),
  sac: lerp(a.sac, b.sac, t),
});

/** 몸을 통째로 옮긴다(발은 그대로 둔다) */
const lifted = (f: Frame, dx: number, dy: number, look = 0): Frame => ({
  ...f,
  hip: plus(f.hip, [dx, dy]),
  chest: plus(f.chest, [dx, dy]),
  head: plus(f.head, [dx, dy]),
  look: f.look + look,
});

/** 예고, 공격, 쉬기의 끝 자세. 단계 안에서는 서 있는 자세에서 이 자세로 가고, 쉬기의 끝에서 서 있는 자세로 돌아온다. */
function keyFrames(kind: CritterKind): { coil: Frame; strike: Frame; spent: Frame } {
  const s = STAND[kind];
  if (kind === 'charger')
    return {
      // 머리를 숙이고 몸을 낮춰 뒷발에 힘을 준다
      coil: { ...lifted(s, -0.05, -0.08, -16), feet: [[0.3, 0], [-0.26, 0], [0.2, 0], [-0.3, 0]], tail: 0.08 },
      // 몸을 앞으로 뻗어 달린다
      strike: { ...lifted(s, 0.05, -0.02, -14), jaw: 10, tail: 0.1 },
      // 머리를 떨구고 헐떡인다
      spent: { ...lifted(s, 0, -0.03, -16), jaw: 16, lid: 0.5, loll: 1 },
    };
  if (kind === 'leaper')
    return {
      // 깊이 웅크린다
      coil: { ...lifted(s, -0.04, -0.08, -6), feet: [[0.2, 0], [0.04, 0], [0.15, 0], [-0.02, 0]], tail: 0.05 },
      // 공중: 몸을 펴고 뒷발을 뒤로, 앞발을 앞으로 뻗는다
      strike: {
        ...lifted(s, 0.04, 0.02, 10),
        jaw: 30,
        feet: [[0.34, 0.24], [-0.42, 0.14], [0.3, 0.2], [-0.46, 0.18]],
        tail: 0.14,
      },
      // 내린 채 납작 엎드린다
      spent: { ...lifted(s, 0.02, -0.06, -8), feet: [[0.3, 0], [-0.14, 0], [0.24, 0], [-0.2, 0]], lid: 0.6, jaw: 12, loll: 0.6 },
    };
  return {
    // 고개를 젖히고 목주머니를 부풀린다
    coil: { ...lifted(s, -0.04, 0.02, 22), feet: [[0.1, 0.3], s.feet[1], [0.06, 0.32], s.feet[3]], sac: 1, tail: 0.04 },
    // 고개를 앞으로 내밀며 뱉는다
    strike: { ...lifted(s, 0.05, -0.04, -12), jaw: 36, sac: 0.35 },
    spent: { ...lifted(s, 0.02, -0.02, -4), jaw: 8, sac: 0 },
  };
}

/** 한 순간의 자세와 예고의 달아오름(0~1), 달리는 기세(0~1) */
function moment(pose: CritterPose): { frame: Frame; warn: number; rush: number } {
  const { kind, phase } = pose;
  const progress = clamp01(pose.progress);
  const key = keyFrames(kind);
  const stand = STAND[kind];
  if (phase === 'windup') return { frame: blend(stand, key.coil, ease(progress / 0.5)), warn: ease(progress / 0.1), rush: 0 };
  if (phase === 'attack') {
    // 돌진은 웅크린 자세에서 곧 몸을 뻗어 달리고, 뛰어들기는 웅크린 자세에서 펴서 날아간다
    const t = ease(progress / (kind === 'leaper' ? 0.25 : 0.15));
    return { frame: blend(key.coil, key.strike, t), warn: 1 - ease(progress / 0.3), rush: ease(progress / 0.1) };
  }
  if (phase === 'recover') {
    // 돌진과 뛰어들기는 공격의 끝 자세에서, 침은 예고의 끝 자세에서 고개를 내밀어 뱉으며 시작한다
    const from =
      kind === 'spitter' ? blend(key.coil, key.strike, ease(progress / 0.12)) : kind === 'leaper' ? blend(key.strike, key.spent, ease(progress / 0.15)) : key.strike;
    const slump = blend(from, key.spent, ease((progress - (kind === 'spitter' ? 0.12 : 0)) / 0.35));
    return {
      frame: blend(slump, stand, ease((progress - 0.75) / 0.25)),
      warn: kind === 'spitter' ? 1 - ease(progress / 0.12) : 0,
      rush: kind === 'charger' ? 1 - ease(progress / 0.3) : 0,
    };
  }
  return { frame: stand, warn: 0, rush: 0 };
}

/** 걸을 때 발끝을 옮긴다. 대각선 짝(가까운 앞과 먼 뒤, 먼 앞과 가까운 뒤)이 번갈아 뜬다. */
function walking(frame: Frame, build: Build, stride: number, amount: number, beat: number | null): Frame {
  if (amount <= 0.001) return frame;
  const cycle = beat ?? (stride / build.gait.length) * Math.PI * 2;
  const pairs = [0, Math.PI, Math.PI, 0];
  const feet = frame.feet.map((foot, i) => {
    const a = cycle + pairs[i];
    return [foot[0] + build.gait.reach * Math.cos(a) * amount, foot[1] + build.gait.lift * Math.max(0, Math.sin(a)) * amount] as Pair;
  }) as unknown as Frame['feet'];
  const bob = 0.012 * Math.abs(Math.sin(cycle)) * amount;
  return { ...lifted(frame, 0, bob), feet };
}

export function critterPaints(pose: CritterPose): Paint[] {
  const { kind, time } = pose;
  const build = BUILDS[kind];
  const hurt = clamp01(pose.hurt);
  const down = pose.phase === 'down';
  let { frame, warn, rush } = moment(pose);
  // 걷거나 달린다. 돌진은 달리는 동안 다리가 빨리 돈다
  // 돌진은 달리는 동안 다리가 빨리 돌고, 멈춘 뒤 쉬는 동안 잦아든다(rush)
  const running = kind === 'charger' && rush > 0.001;
  const walk = running ? rush : Math.min(1, Math.abs(pose.pace) / 0.6);
  frame = walking(frame, build, pose.stride, walk, running ? time * 26 : null);
  // 땅을 긁는 앞발(돌진의 예고). 예고의 처음과 끝에서는 잦아든다
  if (kind === 'charger' && pose.phase === 'windup') {
    const amount = ease(pose.progress / 0.2) * (1 - ease((pose.progress - 0.8) / 0.2));
    const scrape = Math.sin(time * 22) * amount;
    const feet = [...frame.feet] as Pair[];
    feet[0] = [feet[0][0] + 0.07 * scrape, feet[0][1] + 0.03 * Math.max(0, -scrape)];
    frame = { ...frame, feet: feet as unknown as Frame['feet'] };
  }
  // 숨
  const breath = Math.sin(time * (frame.loll > 0.3 ? 10 : 2.4)) * (down ? 0 : 1);
  frame = lifted(frame, 0, 0.006 * breath);
  // 쓰러짐: 옆으로 뒤집혀 배를 드러낸다(몸을 뒤로 눕힌다)
  const roll = down ? ease(pose.fall) : 0;
  if (roll > 0) {
    // 몸이 땅에 눕되 땅 밑으로는 들어가지 않는다(몸통의 가장 굵은 반지름만큼 뜬다)
    const floor = Math.max(...build.body) / 2 + 0.02;
    const flat = (p: Pair): Pair => [p[0], lerp(p[1], Math.max(floor, p[1] * 0.35), roll)];
    frame = {
      ...frame,
      hip: flat(frame.hip),
      chest: flat(frame.chest),
      // 머리는 벌린 아래턱이 땅에 닿을 만큼 뜬다
      head: [frame.head[0], lerp(frame.head[1], Math.max(floor + build.skull.height * 0.4, frame.head[1] * 0.35), roll)],
      look: lerp(frame.look, -20, roll),
      jaw: lerp(frame.jaw, 18, roll),
      lid: lerp(frame.lid, 1, roll),
      feet: frame.feet.map((f, i) => between(f, [f[0] * 0.9, 0.12 + 0.06 * (i % 2)], roll)) as unknown as Frame['feet'],
    };
    warn = 0;
    rush = 0;
  }

  const heat = warn * (0.6 + 0.4 * Math.sin(time * 50));
  /** 몸 색. 예고하는 동안 주황으로 달아오른다(돌진과 뛰어들기는 몸, 침은 목주머니만) */
  const bodyHeat = kind === 'spitter' ? 0 : heat;
  const tone = (color: number): number => mix(color, HIDE.hot, 0.55 * bodyHeat);
  const paints: Paint[] = [];
  const solids: (readonly Point[])[] = [];
  const body = (outline: readonly Point[], fill: number): void => {
    paints.push({ kind: 'poly', points: outline, fill });
    solids.push(outline);
  };
  if (bodyHeat > 0.02) {
    const c = P(between(frame.hip, frame.chest, 0.5));
    paints.push(glow(c.x, c.y, build.design * 1.1, INK.ember, 0.3 * bodyHeat));
  }

  const spine = [frame.chest[0] - frame.hip[0], frame.chest[1] - frame.hip[1]] as Pair;
  const spineLength = Math.hypot(spine[0], spine[1]) || 1;
  const up: Pair = [-spine[1] / spineLength, spine[0] / spineLength];
  const shoulder = plus(frame.chest, [up[0] * build.arm.root[1], up[1] * build.arm.root[1]]);
  const haunch = plus(frame.hip, [up[0] * build.leg.root[1], up[1] * build.leg.root[1]]);

  /** 두 마디 다리. 무릎은 앞다리는 뒤로, 뒷다리는 앞으로 꺾인다. */
  const limb = (root: Pair, foot: Pair, size: { upper: number; lower: number; thick: number }, bend: 1 | -1, color: number, thighScale = 1): void => {
    const a = P(root);
    const b = P(foot);
    const bent = knee(a, b, size.upper, size.lower, bend);
    // 무릎이 땅 밑으로 꺾이지 않게 땅 위에서 멈춘다
    const joint = { x: bent.x, y: Math.min(bent.y, -size.thick * 0.8) };
    body(capsule(a, joint, size.thick * thighScale, size.thick * 0.8), color);
    // 발목의 둥근 끝이 땅 밑으로 내려가지 않게 그 반지름만큼 올려 잇는다
    body(capsule(joint, { x: b.x, y: Math.min(b.y, -size.thick * 0.55) }, size.thick * 0.75, size.thick * 0.55), color);
    // 발가락 셋
    const toe = (k: number): Point => ({ x: b.x + 0.035 + k * 0.022, y: Math.min(b.y + 0.004, 0) });
    paints.push({ kind: 'poly', points: [{ x: b.x - 0.01, y: b.y - 0.015 }, toe(0), toe(1), toe(2), { x: b.x + 0.01, y: b.y + 0.01 }], fill: mix(color, HIDE.spike, 0.35) });
  };
  const far = tone(HIDE.far);
  const near = tone(HIDE.light);

  // 먼 쪽 다리
  limb(plus(shoulder, [-0.03, 0]), frame.feet[2], build.arm, -1, far);
  limb(plus(haunch, [-0.04, 0]), frame.feet[3], build.leg, 1, far, kind === 'leaper' ? 1.25 : 1);

  // 꼬리: 골반에서 뒤로, 땅에 닿으면 땅을 따라간다
  const sway = (down ? 0 : 1) * (0.02 * Math.sin(time * 1.7) + 0.05 * rush * Math.sin(time * 18));
  const tailPoints = [frame.hip, ...build.tail.map(([dx, dy], i) => {
    const t = (i + 1) / build.tail.length;
    return [frame.hip[0] + dx, Math.max(0.02 + t * frame.tail, frame.hip[1] + dy + t * frame.tail + t * sway)] as Pair;
  })].reverse();
  const tailPath = smooth(tailPoints.map(P), false, 6);
  const tailWidth = (t: number): number => curveOf(build.tailWidth.slice().reverse(), t);
  body(ribbon(tailPath, tailWidth), tone(HIDE.mid));
  paints.push({ kind: 'poly', points: halfRibbon(tailPath, tailWidth, 1), fill: tone(HIDE.back) });

  // 몸통
  const neck = between(frame.chest, frame.head, 0.55);
  const bodyPath = smooth([P(frame.hip), P(plus(between(frame.hip, frame.chest, 0.5), [up[0] * 0.02, up[1] * 0.02])), P(frame.chest), P(neck)], false, 6);
  const bodyWidth = (t: number): number => (t < 0.5 ? lerp(build.body[0], build.body[1], t * 2) : lerp(build.body[1], build.body[2], (t - 0.5) * 2));
  const side = normals(bodyPath);
  // 등의 돌기
  for (const [at, height] of build.spikes) {
    const i = Math.round(clamp01(at) * (bodyPath.length - 1));
    const p = bodyPath[i];
    const n = side[i];
    const half = bodyWidth(i / (bodyPath.length - 1)) / 2;
    const root = { x: p.x + n.x * (half - 0.015), y: p.y + n.y * (half - 0.015) };
    const along = { x: -n.y, y: n.x };
    const w = height * 0.55;
    body([
      { x: root.x - along.x * w, y: root.y - along.y * w },
      { x: root.x + n.x * height - along.x * w * 0.8, y: root.y + n.y * height - along.y * w * 0.8 },
      { x: root.x + along.x * w, y: root.y + along.y * w },
    ], tone(HIDE.spike));
  }
  body(ribbon(bodyPath, bodyWidth), tone(HIDE.mid));
  const hipBall = P(frame.hip);
  paints.push({ kind: 'ellipse', x: hipBall.x, y: hipBall.y, rx: build.body[0] / 2, ry: build.body[0] / 2, fill: tone(HIDE.mid) });
  paints.push({ kind: 'poly', points: halfRibbon(bodyPath, bodyWidth, 1, 0.3), fill: tone(HIDE.back) });
  paints.push({ kind: 'poly', points: halfRibbon(bodyPath, bodyWidth, -1, -0.35), fill: tone(HIDE.belly) });

  // 머리
  const theta = frame.look * DEG;
  const { length, height, point } = build.skull;
  const H = (hx: number, hy: number): Point => P([frame.head[0] + hx * Math.cos(theta) - hy * Math.sin(theta), frame.head[1] + hx * Math.sin(theta) + hy * Math.cos(theta)]);
  const gape = frame.jaw * DEG;
  const J = (hx: number, hy: number): Point => H(hx * Math.cos(gape) + hy * Math.sin(gape), -hx * Math.sin(gape) + hy * Math.cos(gape));
  // 침의 목주머니: 턱 밑에서 가슴까지 늘어진 막. 예고하는 동안 부풀며 주황으로 깜빡인다
  if (kind === 'spitter') {
    const sac = clamp01(frame.sac);
    const root = J(length * 0.35, -height * 0.25);
    const r = 0.03 + 0.12 * sac;
    const fill = mix(mix(HIDE.mid, HIDE.frill[2], 0.4 + 0.6 * sac), HIDE.hot, 0.7 * heat);
    if (heat > 0.02) paints.push(glow(root.x, root.y + r * 0.8, 0.45, INK.ember, 0.35 * heat));
    body(smooth([root, { x: root.x + r * 0.9, y: root.y + r * 0.4 }, { x: root.x + r * 0.6, y: root.y + r * 1.7 }, { x: root.x - r * 0.4, y: root.y + r * 1.5 }, { x: root.x - r * 0.6, y: root.y + r * 0.3 }], true, 4), fill);
  }
  const skull = smooth([H(-0.06, 0.02), H(-0.05, height * 0.75), H(length * 0.3, height), H(length * 0.75, height * (0.75 - 0.3 * point)), H(length, height * 0.2 * (1 - point)), H(length * 0.95, -0.01), H(0, -0.01)], true, 4);
  const jawbone = smooth([J(-0.04, 0), J(length * 0.9, -0.012), J(length * 0.8, -height * 0.3), J(length * 0.2, -height * 0.45), J(-0.05, -height * 0.3)], true, 4);
  body(jawbone, tone(HIDE.belly));
  if (frame.jaw > 1) {
    const mouth = [H(0, -0.005), H(length * 0.9, -0.012), J(length * 0.9, -0.012), J(0, -0.005)];
    paints.push({ kind: 'poly', points: mouth, fill: HIDE.mouth });
  }
  if (frame.loll > 0.05) {
    const root = J(length * 0.7, -0.02);
    paints.push({ kind: 'poly', points: capsule(root, { x: root.x + 0.01, y: root.y + 0.1 * frame.loll }, 0.018, 0.024), fill: HIDE.tongue });
  }
  body(skull, tone(HIDE.mid));
  paints.push({ kind: 'poly', points: [H(length * 0.15, height * 0.95), H(length * 0.6, height * (0.8 - 0.3 * point)), H(length * 0.45, height * 0.55), H(length * 0.1, height * 0.7)], fill: tone(HIDE.back) });
  // 돌진의 뿔: 주둥이 끝에서 앞위로 휜 큰 뿔과 눈썹 위의 작은 뿔
  if (kind === 'charger') {
    body(smooth([H(length * 0.7, height * 0.6), H(length * 0.95, height * 1.25), H(length * 1.12, height * 1.6), H(length * 0.98, height * 0.9), H(length * 0.92, height * 0.3)], true, 3), tone(HIDE.spike));
    body([H(length * 0.05, height * 0.85), H(-0.02, height * 1.55), H(length * 0.22, height * 0.95)], tone(HIDE.spike));
  }
  // 눈
  const eye = H(length * 0.34, height * 0.78);
  paints.push({ kind: 'ellipse', x: eye.x, y: eye.y, rx: build.eye, ry: build.eye, fill: mix(HIDE.eye, INK.ember, 0.3 * heat) });
  paints.push({ kind: 'ellipse', x: eye.x + build.eye * 0.2 * pose.facing * 0, y: eye.y, rx: build.eye * 0.32, ry: build.eye * 0.72, angle: -theta, fill: HIDE.pupil });
  const shut = clamp01(frame.lid);
  if (shut > 0.02) {
    const r = build.eye + 0.003;
    const socket = Array.from({ length: 14 }, (_, i) => ({ x: eye.x + Math.cos((i / 14) * Math.PI * 2) * r, y: eye.y + Math.sin((i / 14) * Math.PI * 2) * r }));
    const edge = eye.y - r + 2 * r * shut;
    paints.push({ kind: 'clip', points: socket, paints: [{ kind: 'poly', points: [{ x: eye.x - r, y: eye.y - r }, { x: eye.x + r, y: eye.y - r }, { x: eye.x + r, y: edge }, { x: eye.x - r, y: edge }], fill: tone(HIDE.lid) }] });
  }

  // 가까운 쪽 다리
  limb(haunch, frame.feet[1], build.leg, 1, near, kind === 'leaper' ? 1.35 : 1);
  limb(shoulder, frame.feet[0], build.arm, -1, near);

  // 달리는 기세: 뒤로 흩어지는 흙먼지 결
  if (rush > 0.25 && kind === 'charger') {
    for (const k of [0, 1, 2]) {
      const y = -0.04 - k * 0.07;
      const x = frame.hip[0] - 0.25 - 0.08 * k;
      paints.push({ kind: 'poly', points: [{ x, y: y - 0.012 }, { x: x - 0.35 - 0.1 * (1 - k / 2), y }, { x, y: y + 0.012 }], fill: INK.haze, alpha: 0.55 * rush });
    }
  }
  // 맞음: 하얗게 번쩍인다
  if (hurt > 0.02) for (const outline of solids) paints.push({ kind: 'poly', points: outline, fill: 0xf4fff0, alpha: 0.85 * hurt });

  const size = pose.height / build.design;
  return place(paints, { x: pose.x, y: pose.y }, 0, pose.facing * size, size);
}

/** 침 한 방울. 크림색 덩이에 가운데가 짙고, 날아가는 반대쪽으로 꼬리가 끌린다. 꼬리로 쳐 터뜨릴 수 있다는 것이 보이게 둥글고 또렷하게 그린다. */
export function spitPaints(x: number, y: number, radius: number, direction: 1 | -1, age: number): Paint[] {
  const wobble = 1 + 0.08 * Math.sin(age * 30);
  const tail = Array.from({ length: 3 }, (_, i) => ({ x: x - direction * radius * (1.3 + i * 0.9), y: y + Math.sin(age * 20 + i) * radius * 0.15, r: radius * (0.55 - i * 0.15) }));
  return [
    glow(x, y, radius * 3.2, HIDE.pale, 0.25),
    ...tail.map((t): Paint => ({ kind: 'ellipse', x: t.x, y: t.y, rx: t.r, ry: t.r, fill: HIDE.pale, alpha: 0.7 })),
    { kind: 'ellipse', x, y, rx: radius * wobble, ry: radius / wobble, fill: HIDE.pale },
    { kind: 'ellipse', x: x + direction * radius * 0.15, y: y + radius * 0.1, rx: radius * 0.55, ry: radius * 0.45, fill: mix(HIDE.pale, HIDE.frill[2], 0.45) },
    { kind: 'ellipse', x: x - direction * radius * 0.3, y: y - radius * 0.35, rx: radius * 0.22, ry: radius * 0.16, fill: INK.glare },
  ];
}

/** 같은 간격으로 놓인 값들을 부드럽게 잇는다 */
function curveOf(values: readonly number[], t: number): number {
  const x = clamp01(t) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(x));
  return lerp(values[i], values[i + 1], ease(x - i));
}

/** 띠의 한쪽 몫. side 1은 등 쪽, -1은 배 쪽이고, to는 가운데에서 잰 안쪽 경계(-1~1)다. */
function halfRibbon(path: readonly Point[], width: (t: number) => number, side: 1 | -1, to = 0.25): Point[] {
  const n = normals(path);
  const last = path.length - 1;
  const outer: Point[] = [];
  const inner: Point[] = [];
  path.forEach((p, i) => {
    const half = width(i / last) / 2;
    outer.push({ x: p.x + n[i].x * half * side, y: p.y + n[i].y * half * side });
    inner.push({ x: p.x + n[i].x * half * to * side, y: p.y + n[i].y * half * to * side });
  });
  return [...outer, ...inner.reverse()];
}

/**
 * 두 마디로 a에서 b를 잇는 관절의 자리. 아래가 +인 좌표에서 side 1이면 a에서 b를 볼 때 왼쪽으로 꺾인다.
 * 닿지 않으면 다 편 데까지만 가고, 다 펴지기 직전에는 관절이 천천히 펴지게 여유를 둔다(known-issues 94번).
 */
function knee(a: Point, b: Point, upper: number, lower: number, side: 1 | -1): Point {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const far = Math.hypot(dx, dy) || 1e-6;
  const full = upper + lower;
  const slack = full * 0.12;
  const start = full - slack;
  const eased = far > start ? start + slack * (1 - Math.exp(-(far - start) / slack)) : far;
  const span = Math.min(Math.max(eased, Math.abs(upper - lower) + 1e-4), full - 1e-4);
  const along = (upper * upper - lower * lower + span * span) / (2 * span);
  const off = Math.sqrt(Math.max(0, upper * upper - along * along)) * side;
  const [ux, uy] = [dx / far, dy / far];
  return { x: a.x + ux * along + uy * off, y: a.y + uy * along - ux * off };
}

/** 두 원을 이은 덩어리 */
function capsule(a: Point, b: Point, ra: number, rb: number, count = 10): Point[] {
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

/** 작은 몬스터의 캔버스 한 변(m)과, 몸 가운데에서 뒤로(back), 발밑에서 위로(up) 옮긴 캔버스의 가운데(view/guardView.ts) */
export const CRITTER_CANVAS = { size: 2.6, back: 0.2, up: 0.45 };
