import type { Point } from '../rooms/rooms';
import type { Paint } from '../tori/paint';
import { mix } from '../tori/paint';
import { clamp01, ease, glow, hash, HIDE, INK, lerp, normals, place, ribbon, smooth } from './ink';

/**
 * 경비 몬스터의 자리표시 그림: 큰 도마뱀. 디자인 담당의 그림이 올 때까지 쓴다(2026-12-07 사용자 결정).
 * 기획 담당의 정리에는 경비 몬스터의 생김새가 "덩치 큰"밖에 없다. 처음에는 갑옷 입은 검은 거인으로 그렸다가 세계관과 맞지 않는다는
 * 지적을 받았다(known-issues 93번). 도마뱀들의 세계이므로 토리와 같은 종류의 생물로, 토리의 그림과 같은 그림말로 그린다.
 * 테두리 없이 면으로 칠하고, 등과 꼬리는 어둡게, 배와 다리는 밝게, 등에는 돌기, 눈은 흰자에 세로로 선 검은 눈동자다.
 *
 * 본은 목도리도마뱀이다. 목도리도마뱀은 뒷다리와 꼬리로 서고, 평소에는 목도리를 어깨에 망토처럼 접어 두며, 위협할 때 입과 목도리를
 * 한꺼번에 벌리고 꼬리를 휘두른다(Britannica와 National Geographic의 frilled lizard 항목). 이 몸짓에 싸움의 단계를 그대로 얹었다.
 * - 기다림(idle): 목도리를 접고 서서 숨 쉰다.
 * - 예고(windup): 입과 목도리를 먼저 벌리고 몸을 세운 뒤, 끝에서 앞으로 달려든다. 펼친 목도리가 주황으로 깜빡인다.
 * - 쉬는 틈(recover, 꼬리가 들어가는 때): 달려든 자세에서 숨이 차 머리를 떨구고 혀를 늘어뜨린다. 몸의 색이 바랜다.
 * - 꼬리가 튕길 때(blocked): 앞발로 쳐내며 회색으로 번쩍이고 불꽃이 튄다. 맞으면(hurt) 하얗게 번쩍인다.
 * - 쓰러짐(down): 머리가 젖혀지며 제 꼬리 위로 주저앉아 눕는다.
 * 자세는 정해 둔 몇 가지(STAND, REAR, COIL, LUNGE, SPENT, REEL) 사이를 잇는 값으로만 만든다. 예고의 끝과 쉬는 틈의 처음이 같은 자세이고
 * 쓰러질 때는 바로 전의 자세에서 넘어가기 시작하므로, 단계가 바뀔 때도 끊기지 않는다(CLAUDE.md 반드시 지킬 것 4번).
 * 끊기지 않는지, 캔버스와 땅을 벗어나지 않는지는 tests/guardArt.test.ts가 잰다. 글자("크항")는 띄우지 않는다(2026-12-07 사용자 결정).
 */

export interface GuardPose {
  /** 발밑 가운데 */
  x: number;
  y: number;
  /** 몸의 폭과 키(m). 판정 상자와 같다. 그림은 키에 맞춰 통째로 늘인다. */
  width: number;
  height: number;
  facing: 1 | -1;
  phase: 'idle' | 'windup' | 'recover' | 'down';
  /** 지금 단계가 지나간 정도(0~1) */
  progress: number;
  /** 맞아서 번쩍이는 정도(0~1) */
  hurt: number;
  /** 꼬리가 튕겨 번쩍이는 정도(0~1) */
  blocked: number;
  /** 흘러간 시간(초). 숨 쉬고, 꼬리를 흔들고, 예고가 깜빡인다. */
  time: number;
  /** 뒤로 넘어간 정도(0~1) */
  fall: number;
  /** 쉬는 틈에만 꼬리가 들어가는지(config의 guard.armor). 끄면 늘 들어가므로 쉬는 틈에 색을 바래게 하지 않는다. */
  armored?: boolean;
  /** 쓰러지기 바로 전의 단계와 그 단계가 지나간 정도(0~1). 쓰러지는 움직임이 그 자세에서 이어진다. 없으면 쉬는 틈의 가운데로 본다. */
  from?: { phase: 'idle' | 'windup' | 'recover'; progress: number };
  /**
   * 목도리 방패(2026-12-15)의 남은 갑옷(0~1). 있으면 기다리는 동안 목도리를 반쯤 세워 어두운 바깥 면을 방패처럼 앞으로 두르고,
   * 갑옷이 깎일수록 금이 늘며, 0이 되면 목도리를 내린다. 없으면 예전 경비 몬스터처럼 목도리를 접고 선다.
   */
  shield?: number;
  /** 걸은 거리(m)와 걷는 빠르기(m/s). 기다리는 동안 걸으면 뒷발이 번갈아 디딘다. */
  stride?: number;
  pace?: number;
}

type Pair = readonly [number, number];

/** 그림을 그린 기준 키(m). 아래의 길이는 모두 이 키일 때의 값이다. */
const DESIGN_HEIGHT = 1.8;
const DEG = Math.PI / 180;
const TURN = Math.PI * 2;

interface Stance {
  /** 골반, 어깨, 턱의 경첩의 자리(발밑 가운데에서 앞으로, 위로 잰 m) */
  hip: Pair;
  chest: Pair;
  head: Pair;
  /** 주둥이가 향하는 각(도, 위가 +) */
  look: number;
  /** 입을 벌린 각(도) */
  jaw: number;
  /** 목도리를 편 정도. 0은 어깨에 접힌 것, 1은 활짝 편 것이다. */
  frill: number;
  /** 가까운 앞발의 자리(어깨에서 잰 m) */
  hand: Pair;
  /** 꼬리 끝을 든 높이(m) */
  tail: number;
  /** 눈꺼풀이 내려온 정도(0~1) */
  lid: number;
  /** 혀를 늘어뜨린 정도(0~1) */
  loll: number;
}

/** 기다림: 뒷다리와 꼬리로 서서 토리를 내려다본다. 주둥이 끝이 판정 상자의 앞면(0.59m)쯤에 온다. */
const STAND: Stance = { hip: [-0.14, 0.62], chest: [0.08, 1.14], head: [0.14, 1.47], look: -12, jaw: 0, frill: 0, hand: [0.3, -0.32], tail: 0, lid: 0, loll: 0 };
/** 위협: 몸을 세우고 입과 목도리를 벌린다 */
const REAR: Stance = { hip: [-0.18, 0.66], chest: [-0.06, 1.24], head: [-0.02, 1.6], look: 14, jaw: 38, frill: 1, hand: [0.36, -0.06], tail: 0.1, lid: 0, loll: 0 };
/** 달려들기 직전: 뒤로 조금 더 당겨 웅크린다 */
const COIL: Stance = { hip: [-0.21, 0.61], chest: [-0.13, 1.19], head: [-0.11, 1.55], look: 6, jaw: 44, frill: 1, hand: [0.26, 0], tail: 0.16, lid: 0, loll: 0 };
/**
 * 달려듦: 세웠던 몸을 앞으로 내리꽂는다. 주둥이 끝이 앞면에서 0.7m 나가고(밀치기가 닿는 거리 guard.shoveReach의 눈에 보이는 몫),
 * 벌린 입과 앞발이 토리의 키(0.5m)까지 내려온다. 머리가 1m 높이로 지나가면 바로 앞에 선 토리의 위를 헛치는 것처럼 보였다.
 */
const LUNGE: Stance = { hip: [0.04, 0.5], chest: [0.42, 0.86], head: [0.72, 0.78], look: -12, jaw: 30, frill: 1, hand: [0.44, -0.2], tail: 0.34, lid: 0, loll: 0 };
/** 쉬는 틈: 숨이 차 머리를 떨군다. 머리가 판정 상자 안으로 들어와 꼬리가 머리에 맞는다. */
const SPENT: Stance = { hip: [-0.08, 0.55], chest: [0.1, 1.07], head: [0.3, 1.3], look: -56, jaw: 15, frill: 0.22, hand: [0.14, -0.47], tail: 0, lid: 0.55, loll: 1 };
/** 쓰러지기 시작: 맞은 머리가 뒤로 젖혀진다 */
const REEL: Stance = { hip: [-0.12, 0.6], chest: [0, 1.16], head: [-0.02, 1.5], look: 70, jaw: 30, frill: 0.3, hand: [0.2, 0.25], tail: 0.05, lid: 1, loll: 0.5 };
/** 누운 자세: 골반이 내려앉는 자리, 윗몸이 골반을 축으로 뒤로 넘어가는 각(도), 늘어진 앞발의 자리(어깨에서 잰 m) */
const LAID = { hip: [-0.32, 0.31] as Pair, turn: 85, hand: [-0.2, -0.3] as Pair };

const TIMING = {
  /** 예고 가운데 입과 목도리가 다 벌어지는 때. 실제 목도리도마뱀처럼 둘이 함께, 몸보다 먼저 벌어진다. */
  flare: 0.3,
  /** 예고 가운데 몸을 다 세우는 때 */
  rear: 0.5,
  /** 예고 가운데 달려들기 시작하는 때. 예고가 끝나는 순간(밀치기가 들어가는 순간)에 가장 멀리 나가 있다. */
  lunge: 0.88,
  /** 쉬는 시간 가운데 달려든 자세로 버티는 몫, 늘어지는 데 드는 몫, 다시 일어서는 데 드는 몫 */
  hold: 0.05,
  slump: 0.21,
  rise: 0.14,
  /** 쉬는 시간 가운데 몸의 색이 바래는 데 드는 몫과 돌아오는 데 드는 몫 */
  pale: 0.1,
  unpale: 0.12,
  /** 넘어가는 동안(0~1) 머리가 다 젖혀지는 때, 숨과 흔들림과 달아오른 빛이 잦아드는 때, 바랜 색이 제 색으로 돌아오는 때 */
  reel: 0.45,
  still: 0.3,
  flush: 0.6,
};

/** 꼬리(끝에서 뿌리로)와 몸통(골반에서 목덜미로)의 굵기(m). 같은 간격으로 놓인 자리의 값이다. */
const TAIL_WIDTH = [0.04, 0.14, 0.25, 0.37, 0.46];
const BODY_WIDTH = [0.62, 0.7, 0.58, 0.4, 0.33];
/** 등의 돌기: [띠 위의 자리(0~1), 높이(m)]. 토리의 등에 난 것처럼 끝이 둥근 세모다. */
const TAIL_SPIKES: readonly Pair[] = [[0.6, 0.06], [0.78, 0.08], [0.95, 0.095]];
const BODY_SPIKES: readonly Pair[] = [[0.16, 0.11], [0.37, 0.125], [0.57, 0.115]];
/**
 * 팔다리의 마디 길이(m)와 굵기(뿌리, 관절, 끝의 반지름). slack은 다 펴지기 전에 남기는 여유(다 편 길이에 대한 비율)다.
 * 앞발은 허공에서 움직여 팔이 다 펴졌다가 굽는 순간에 팔꿈치가 튀므로 여유를 두고, 발목이 땅에 붙은 뒷다리는 두지 않는다.
 */
interface Limb {
  upper: number;
  lower: number;
  thick: readonly [number, number, number];
  slack: number;
}
const ARM: Limb = { upper: 0.24, lower: 0.22, thick: [0.095, 0.076, 0.062], slack: 0.1 };
const LEG: Limb = { upper: 0.32, lower: 0.3, thick: [0.2, 0.115, 0.075], slack: 0 };
/** 발목의 자리. 발은 늘 땅을 디디고 있다. */
const ANKLE = { near: [0.02, 0.1] as Pair, far: [-0.17, 0.1] as Pair };
/** 앞발의 손바닥 반지름과, 손목에서 발톱 끝까지의 길이(m) */
const PAW = { palm: 0.078, claw: 0.15 };
/**
 * 목도리. 우산처럼 살(ribs)이 목을 축으로 벌어진다. fold와 open은 살이 축에서 벌어진 각(도)이고, turn은 펼친 면이 보이도록 머리를
 * 보는 쪽으로 돌린 각(도)이다. 옆에서 본 그림이라 펼친 목도리는 세로로 긴 타원이 된다. gap은 턱 밑에서 갈라진 틈(도), short는 아래쪽
 * 살이 짧은 만큼(m), sag는 살 사이의 막이 안으로 처진 비율, bands는 안쪽 면의 띠(크기와 색)다.
 */
const FRILL = {
  ribs: 13,
  radius: 0.6,
  short: 0.08,
  fold: 14,
  open: 94,
  turn: 38,
  gap: 16,
  sag: 0.9,
  bands: [[1, HIDE.frill[2]], [0.8, HIDE.frill[1]], [0.44, HIDE.frill[0]]] as const,
  /** 목도리 방패가 기다리는 동안 목도리를 세운 정도(0은 접음, 1은 활짝)와, 갑옷이 다 깎였을 때 간 금의 수 */
  guard: 0.45,
  cracks: 6,
};
/** 머리의 윤곽(턱의 경첩에서 주둥이 쪽으로, 위로 잰 m). 윗머리와 아래턱이고, LIP은 둘이 맞닿는 입술 선이다. */
const LIP: readonly Pair[] = [[0.18, -0.03], [0.38, -0.045], [0.55, -0.04]];
const SKULL: readonly Pair[] = [[-0.12, 0.02], [-0.14, 0.14], [-0.05, 0.25], [0.12, 0.27], [0.26, 0.24], [0.4, 0.19], [0.52, 0.14], [0.58, 0.06], [0.585, 0], [0.55, -0.04], [0.38, -0.045], [0.18, -0.03], [0, 0]];
const JAW: readonly Pair[] = [[-0.1, 0.02], [0, 0], [0.18, -0.03], [0.38, -0.045], [0.535, -0.04], [0.55, -0.075], [0.47, -0.13], [0.28, -0.155], [0.08, -0.16], [-0.09, -0.11]];
/** 눈은 토리의 눈처럼 머리의 윗선 위로 솟은 흰 공이고, 눈동자는 굵은 세로줄이다. lid는 앞으로 기운 눈꺼풀의 뒤쪽과 앞쪽 높이다. */
const EYE = { at: [0.14, 0.215] as Pair, radius: 0.082, pupil: [0.026, 0.058] as Pair, lid: [0.275, 0.225] as Pair };
/** 주둥이 끝(머리의 축 위) */
const SNOUT = 0.585;

const plus = (a: Pair, b: Pair): Pair => [a[0] + b[0], a[1] + b[1]];
const minus = (a: Pair, b: Pair): Pair => [a[0] - b[0], a[1] - b[1]];
const times = (a: Pair, k: number): Pair => [a[0] * k, a[1] * k];
const between = (a: Pair, b: Pair, t: number): Pair => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
/** 반시계로 돌린다(위가 +인 좌표) */
const turned = (a: Pair, angle: number): Pair => [a[0] * Math.cos(angle) - a[1] * Math.sin(angle), a[0] * Math.sin(angle) + a[1] * Math.cos(angle)];
/**
 * 어깨에서 잰 두 자리 사이를 방향과 길이로 잇는다. 늘 반시계(앞에서 위를 지나 뒤로)로 돈다.
 * 서 있는 자세의 앞발은 모두 어깨보다 앞에 있고 누운 자세의 앞발은 뒤 아래에 있어, 도는 각이 0이나 한 바퀴에 닿지 않는다.
 */
const swing = (a: Pair, b: Pair, t: number): Pair => {
  const [from, to] = [Math.atan2(a[1], a[0]), Math.atan2(b[1], b[0])];
  const sweep = (((to - from) % TURN) + TURN) % TURN;
  const [angle, length] = [from + sweep * t, lerp(Math.hypot(a[0], a[1]), Math.hypot(b[0], b[1]), t)];
  return [Math.cos(angle) * length, Math.sin(angle) * length];
};
const unit = (a: Pair): Pair => {
  const length = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / length, a[1] / length];
};
/** 앞과 위로 잰 자리를 그리는 좌표(아래가 +)로 옮긴다 */
const P = (a: Pair): Point => ({ x: a[0], y: -a[1] });

const blend = (a: Stance, b: Stance, t: number): Stance => ({
  hip: between(a.hip, b.hip, t),
  chest: between(a.chest, b.chest, t),
  head: between(a.head, b.head, t),
  look: lerp(a.look, b.look, t),
  jaw: lerp(a.jaw, b.jaw, t),
  frill: lerp(a.frill, b.frill, t),
  hand: between(a.hand, b.hand, t),
  tail: lerp(a.tail, b.tail, t),
  lid: lerp(a.lid, b.lid, t),
  loll: lerp(a.loll, b.loll, t),
});

/** 같은 간격으로 놓인 값들을 부드럽게 잇는다 */
const curve = (values: readonly number[], t: number): number => {
  const x = clamp01(t) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(x));
  return lerp(values[i], values[i + 1], ease(x - i));
};

/** 한 단계의 한 순간: 자세와, 꼬리를 휘두르는 정도, 헐떡이는 정도, 달려드는 기세, 목도리가 달아오른 정도, 몸의 색이 바랜 정도(모두 0~1) */
interface Moment {
  stance: Stance;
  lash: number;
  pant: number;
  rush: number;
  warn: number;
  pale: number;
}

/** 서 있는 동안의 한 순간. 단계가 바뀌는 자리(기다림과 예고의 처음, 예고의 끝과 쉬는 틈의 처음, 쉬는 틈의 끝과 기다림)에서 값이 같다. */
function moment(phase: 'idle' | 'windup' | 'recover', progress: number, armored: boolean): Moment {
  if (phase === 'windup') {
    const flare = ease(progress / TIMING.flare);
    const strike = clamp01((progress - TIMING.lunge) / (1 - TIMING.lunge)) ** 2;
    let stance = blend(STAND, REAR, ease(progress / TIMING.rear));
    stance = { ...stance, frill: flare, jaw: REAR.jaw * flare };
    stance = blend(stance, COIL, ease((progress - TIMING.rear) / (TIMING.lunge - TIMING.rear)));
    stance = blend(stance, LUNGE, strike);
    return { stance, lash: ease(progress / 0.2) * (1 - strike), pant: 0, rush: strike, warn: ease(progress / 0.12), pale: 0 };
  }
  if (phase === 'recover') {
    const slump = ease((progress - TIMING.hold) / TIMING.slump);
    const rise = ease((progress - (1 - TIMING.rise)) / TIMING.rise);
    return {
      stance: blend(blend(LUNGE, SPENT, slump), STAND, rise),
      lash: 0,
      pant: slump * (1 - rise),
      rush: 1 - ease(progress / (TIMING.hold + TIMING.slump * 0.5)),
      warn: 1 - ease(progress / 0.08),
      pale: armored ? ease(progress / TIMING.pale) * (1 - ease((progress - (1 - TIMING.unpale)) / TIMING.unpale)) : 0,
    };
  }
  return { stance: STAND, lash: 0, pant: 0, rush: 0, warn: 0, pale: 0 };
}

export function guardPaints(pose: GuardPose): Paint[] {
  const { phase, time } = pose;
  const armored = pose.armored ?? true;
  const progress = clamp01(pose.progress);
  const hurt = clamp01(pose.hurt);
  const blocked = clamp01(pose.blocked);
  const down = phase === 'down';

  // ---- 자세 ----
  let now: Moment;
  /** 살아 움직이는 정도. 쓰러지면 숨과 꼬리의 흔들림이 잦아든다. */
  let alive = 1;
  if (phase === 'down') {
    // 쓰러지기 바로 전의 자세에서 이어서 넘어간다. 쉬는 틈에 맞아 쓰러지는 것이 보통이라, 대개 바랜 색에서 시작해 제 색으로 돌아온다.
    const before = moment(pose.from?.phase ?? 'recover', clamp01(pose.from?.progress ?? 0.5), armored);
    alive = 1 - ease(pose.fall / TIMING.still);
    now = {
      stance: blend(before.stance, REEL, ease(pose.fall / TIMING.reel)),
      lash: before.lash * alive,
      pant: before.pant * alive,
      rush: before.rush * alive,
      warn: before.warn * alive,
      pale: before.pale * (1 - ease(pose.fall / TIMING.flush)),
    };
  } else now = moment(phase, progress, armored);
  const { stance, lash, pant, rush, warn, pale } = now;
  // 목도리 방패: 갑옷이 남아 있으면 목도리를 반쯤 세운다. 쓰러지면 내린다.
  const shield = pose.shield;
  const raised = shield !== undefined && shield > 0 ? 1 - (down ? ease(pose.fall / 0.3) : 0) : 0;
  // 걷기: 기다리는 동안만 뒷발이 번갈아 뜬다
  const walk = phase === 'idle' ? Math.min(1, Math.abs(pose.pace ?? 0) / 0.5) : 0;
  const cycle = ((pose.stride ?? 0) / 0.7) * TURN;
  const step = (offset: number): Pair => [0.09 * Math.cos(cycle + offset) * walk, 0.07 * Math.max(0, Math.sin(cycle + offset)) * walk];
  const blink = phase === 'idle' && time % 4.3 < 0.13 ? 1 : 0;

  // 숨, 맞았을 때 움찔하는 것, 꼬리를 쳐내는 앞발
  const breath = alive * ((1 - pant) * Math.sin(time * 2.1) + pant * Math.sin(time * 9));
  const swell = 0.02 + 0.008 * pant;
  let hip = stance.hip;
  let chest: Pair = [stance.chest[0] - 0.05 * hurt, stance.chest[1] + swell * breath];
  let head: Pair = [stance.head[0] - 0.09 * hurt, stance.head[1] + swell * 1.4 * breath];
  let look = stance.look + 9 * hurt + 2.5 * pant * breath;
  const jaw = Math.max(0, stance.jaw + 4 * pant * breath);
  let hand = plus(stance.hand, [0.12 * blocked, 0.16 * blocked]);

  // 쓰러짐: 윗몸이 골반을 축으로 뒤로 넘어가고 골반이 꼬리 위로 내려앉는다
  const lay = down ? ease((pose.fall - 0.1) / 0.9) : 0;
  if (down) {
    const angle = LAID.turn * DEG * lay;
    const seat = between(hip, LAID.hip, lay);
    chest = plus(seat, turned(minus(chest, hip), angle));
    head = plus(seat, turned(minus(head, hip), angle));
    // 앞발은 몸과 함께 돌다가 뒤로 넘어가 늘어진다. 자리를 곧게 이으면 앞발이 어깨를 스쳐 지나가 팔꿈치가 한순간에 뒤집히므로 방향과 길이를 잇는다.
    hand = swing(turned(hand, angle), LAID.hand, lay);
    hip = seat;
    look += LAID.turn * lay;
  }

  // 몸통의 축(골반에서 어깨로)과 배 쪽, 머리의 축
  const spine = unit(minus(chest, hip));
  const front: Pair = [spine[1], -spine[0]];
  const theta = look * DEG;
  const headAt = (hx: number, hy: number): Pair => [head[0] + hx * Math.cos(theta) - hy * Math.sin(theta), head[1] + hx * Math.sin(theta) + hy * Math.cos(theta)];
  const H = (hx: number, hy: number): Point => P(headAt(hx, hy));
  const gape = jaw * DEG;
  /** 아래턱 위의 점. 경첩을 축으로 아래로 벌어진다. */
  const J = (hx: number, hy: number): Point => H(hx * Math.cos(gape) + hy * Math.sin(gape), -hx * Math.sin(gape) + hy * Math.cos(gape));
  const nape = headAt(-0.045, 0.075);
  const neck = between(chest, nape, 0.55);

  // ---- 색 ----
  const tone = (color: number): number => mix(mix(color, HIDE.pale, 0.34 * pale), HIDE.block, 0.6 * blocked);
  const heat = warn * (0.65 + 0.35 * Math.sin(time * 50));
  const claw = tone(HIDE.spike);
  const farClaw = tone(mix(HIDE.spike, HIDE.far, 0.5));

  const paints: Paint[] = [];
  const solids: (readonly Point[])[] = [];
  /** 몸의 면 하나. 맞았을 때 하얗게 덮을 윤곽도 함께 모은다. */
  const body = (outline: readonly Point[], fill: number): void => {
    paints.push({ kind: 'poly', points: outline, fill });
    solids.push(outline);
  };

  /** 땅 밑으로 내려간 점을 땅(발밑 선)으로 올린다 */
  const grounded = (points: readonly Point[]): Point[] => points.map((p) => ({ x: p.x, y: Math.min(p.y, 0) }));
  /** 두 마디로 된 팔이나 다리. 끝과 가운데 관절의 자리를 준다. */
  const limb = (from: Pair, to: Pair, size: Limb, bend: 1 | -1, color: number): { joint: Point; end: Point } => {
    const at = reach(P(from), P(to), size.upper, size.lower, bend, size.slack);
    body(capsule(P(from), at.joint, size.thick[0], size.thick[1]), color);
    body(capsule(at.joint, at.end, size.thick[1] * 0.92, size.thick[2]), color);
    return at;
  };
  /** 앞발: 짧고 뭉툭한 발톱 셋과 둥근 손바닥 */
  const paw = (wrist: Point, elbow: Point, color: number, nail: number, spread: number): void => {
    const angle = Math.atan2(wrist.y - elbow.y, wrist.x - elbow.x);
    for (const k of [-1, 0, 1]) {
      const [dx, dy] = [Math.cos(angle + k * spread), Math.sin(angle + k * spread)];
      const base = { x: wrist.x + dx * 0.05, y: wrist.y + dy * 0.05 };
      // 팔이 아래를 향해도 발톱이 땅 밑으로 들어가지 않게 땅에서 멈춘다
      paints.push({
        kind: 'poly',
        points: grounded([
          { x: base.x - dy * 0.032, y: base.y + dx * 0.032 },
          { x: wrist.x + dx * PAW.claw, y: wrist.y + dy * PAW.claw },
          { x: base.x + dy * 0.032, y: base.y - dx * 0.032 },
        ]),
        fill: nail,
      });
    }
    paints.push({ kind: 'ellipse', x: wrist.x, y: wrist.y, rx: PAW.palm, ry: PAW.palm, fill: color });
  };
  /** 뒷발: 땅을 디딘 긴 발과 발끝의 발톱 셋 */
  const foot = ([x, y]: Pair, color: number, nail: number, lift = 0): void => {
    const F = (fx: number, fy: number): Point => P([fx, fy + lift]);
    for (const back of [0.13, 0.065, 0]) paints.push({ kind: 'poly', points: [F(x + 0.33 - back, 0.05 + back * 0.3), F(x + 0.44 - back, 0), F(x + 0.33 - back, 0)], fill: nail });
    body(smooth([F(x - 0.1, 0), F(x - 0.1, y * 0.8), F(x - 0.03, y + 0.07), F(x + 0.09, y + 0.05), F(x + 0.24, 0.085), F(x + 0.37, 0.05), F(x + 0.4, 0)], false, 3), color);
  };

  const shoulder = plus(chest, plus(times(spine, -0.02), times(front, 0.09)));
  const farShoulder = plus(shoulder, plus(times(spine, 0.03), times(front, -0.08)));
  const hipJoint = plus(hip, plus(times(spine, -0.06), times(front, 0.05)));
  const spread = lerp(0.42, 0.72, clamp01(stance.frill));

  // ---- 먼 쪽 앞발과 뒷다리 ----
  /** 앞발이 땅 밑으로 내려가지 않게 한다 */
  const aboveGround = (at: Pair): Pair => [at[0], Math.max(at[1], PAW.palm)];
  const farArm = limb(farShoulder, aboveGround(plus(farShoulder, plus(hand, [0.07, -0.08]))), ARM, -1, tone(HIDE.far));
  paw(farArm.end, farArm.joint, tone(HIDE.far), farClaw, spread);
  const [farStep, nearStep] = [step(Math.PI), step(0)];
  const farAnkle: Pair = [ANKLE.far[0] + farStep[0], ANKLE.far[1]];
  const nearAnkle: Pair = [ANKLE.near[0] + nearStep[0], ANKLE.near[1]];
  limb(plus(hipJoint, [-0.07, 0.02]), plus(farAnkle, [0, farStep[1]]), LEG, 1, tone(HIDE.far));
  foot(farAnkle, tone(HIDE.far), farClaw, farStep[1]);

  // ---- 꼬리와 몸통 ----
  // 꼬리는 땅에 끌리고 골반이 움직인 만큼 뿌리 쪽부터 따라간다. 예고하는 동안에는 끝을 휘두르고, 달려들 때는 든다.
  const shift = hip[0] - STAND.hip[0];
  const sway = alive * (0.025 * Math.sin(time * 1.3) + lash * 0.11 * Math.sin(time * 13));
  const tailPath = smooth(
    [
      P([-1.44 + 0.25 * shift, 0.09 + stance.tail + sway]),
      P([-1.16 + 0.4 * shift, 0.065 + 0.62 * stance.tail + 0.4 * sway]),
      P([-0.84 + 0.6 * shift, 0.12 + 0.3 * stance.tail]),
      P([hip[0] - 0.36, Math.max(0.17, hip[1] - 0.3)]),
      P(hip),
    ],
    false,
    6,
  );
  const tailWidth = (t: number): number => curve(TAIL_WIDTH, t);
  const tailSide = normals(tailPath);
  const bodyPath = smooth([P(hip), P(plus(between(hip, chest, 0.5), times(front, 0.045))), P(chest), P(neck), P(nape)], false, 6);
  const bodyWidth = (t: number): number => curve(BODY_WIDTH, t);
  const bodySide = normals(bodyPath);
  for (const [t, height] of TAIL_SPIKES) body(spike(tailPath, tailSide, tailWidth, t, height), claw);
  // 누우면 등의 돌기는 몸 밑에 깔린다
  if (lay < 0.98) for (const [t, height] of BODY_SPIKES) body(spike(bodyPath, bodySide, bodyWidth, t, height * (1 - lay)), claw);
  body(grounded(ribbon(tailPath, tailWidth)), tone(HIDE.mid));
  body(ribbon(bodyPath, bodyWidth), tone(HIDE.mid));
  const pelvis = P(hip);
  paints.push({ kind: 'ellipse', x: pelvis.x, y: pelvis.y, rx: BODY_WIDTH[0] / 2, ry: BODY_WIDTH[0] / 2, fill: tone(HIDE.mid) });
  // 등과 꼬리의 어두운 면, 배의 밝은 면. 꼬리는 끝으로 갈수록 통째로 어둡다.
  paints.push({ kind: 'poly', points: grounded(band(tailPath, tailSide, tailWidth, () => 1, (t) => lerp(-1, 0.3, ease(t / 0.8)))), fill: tone(HIDE.back) });
  paints.push({ kind: 'poly', points: band(bodyPath, bodySide, bodyWidth, () => 1, (t) => lerp(0.35, 0.5, t)), fill: tone(HIDE.back) });
  paints.push({ kind: 'poly', points: band(bodyPath, bodySide, bodyWidth, () => -1, (t) => lerp(-1, -0.28, ease(t / 0.18))), fill: tone(HIDE.belly) });

  // ---- 목도리 ----
  {
    // 방패로 세운 목도리는 반쯤 열린 채 바깥 면을 보인다. 안쪽 면(주황 띠)은 예고하거나 지쳐서 목도리를 활짝 펼 때만 드러난다.
    const amount = Math.max(clamp01(stance.frill), FRILL.guard * raised);
    const hub = between(nape, neck, 0.35);
    // 접혔을 때는 목을 따라 어깨로 늘어지고, 펴면 머리의 축에 수직인 면이 된다
    const folded = Math.atan2(chest[1] - nape[1], chest[0] - nape[0]);
    const swing = Math.atan2(Math.sin(theta + Math.PI - folded), Math.cos(theta + Math.PI - folded));
    const axis = folded + swing * ease(amount);
    const along: Pair = [Math.cos(axis), Math.sin(axis)];
    const across: Pair = [Math.sin(axis), -Math.cos(axis)];
    const [open, turn] = [lerp(FRILL.fold, FRILL.open, amount) * DEG, FRILL.turn * DEG];
    /** 안쪽 면이 보이는 정도. 접혀 있을 때는 어두운 바깥 면이 보인다. */
    const face = clamp01((lerp(FRILL.fold, FRILL.open, clamp01(stance.frill)) - 30) / 40);
    const tips: Pair[] = [];
    for (let i = 0; i < FRILL.ribs; i += 1) {
      const around = (180 + FRILL.gap + ((360 - 2 * FRILL.gap) * i) / (FRILL.ribs - 1)) * DEG;
      const length = FRILL.radius - FRILL.short * Math.max(0, -Math.cos(around)) ** 2;
      const a = Math.cos(open) * Math.cos(turn) + Math.sin(open) * Math.sin(around) * Math.sin(turn);
      const b = Math.sin(open) * Math.cos(around);
      tips.push([length * (a * along[0] + b * across[0]), length * (a * along[1] + b * across[1])]);
    }
    const center = P(hub);
    if (heat > 0.02) paints.push(glow(center.x, center.y, 1.05, INK.ember, 0.32 * heat));
    // 접혀 있을 때는 바랜 바깥 면이 어깨에 늘어지고, 펴면 안쪽 면의 세 띠가 드러난다. 예고하는 동안 달아오른다.
    const outside = mix(HIDE.frill[2], HIDE.mid, 0.55);
    FRILL.bands.forEach(([size, color], index) => {
      if (index > 0 && face < 0.02) return;
      const rim: Point[] = [center];
      tips.forEach((tip, i) => {
        rim.push(P(plus(hub, times(tip, size))));
        if (i < tips.length - 1) rim.push(P(plus(hub, times(plus(tip, tips[i + 1]), 0.5 * FRILL.sag * size))));
      });
      const fill = tone(mix(outside, mix(color, HIDE.hot, 0.5 * heat), face));
      if (index === 0) body(smooth(rim, true, 3), fill);
      else paints.push({ kind: 'poly', points: smooth(rim, true, 3), fill });
    });
    const rib = tone(mix(HIDE.back, HIDE.frill[2], 0.4 * face));
    for (const tip of tips) paints.push({ kind: 'line', points: [center, P(plus(hub, times(tip, 0.97)))], width: 0.016, color: rib, alpha: 0.55 });
    // 갑옷이 깎인 만큼 목도리에 금이 간다. 살이 갈라진 자리를 따라 바깥으로 꺾이며 뻗는다.
    if (shield !== undefined && shield < 0.999) {
      const cracks = Math.ceil((1 - clamp01(shield)) * FRILL.cracks);
      for (let k = 0; k < cracks; k += 1) {
        const i = Math.floor(hash(k * 7 + 3) * (tips.length - 1));
        const [a, b] = [tips[i], tips[i + 1]];
        const line: Point[] = [];
        for (let j = 0; j <= 4; j += 1) {
          const r = 0.25 + 0.17 * j;
          const t = 0.5 + (hash(k * 13 + j) - 0.5) * 0.7;
          line.push(P(plus(hub, times(plus(times(a, 1 - t), times(b, t)), r))));
        }
        paints.push({ kind: 'line', points: line, width: 0.022, color: HIDE.pale, alpha: 0.85 });
      }
    }
  }

  // ---- 머리 ----
  const skull = smooth(SKULL.map(([x, y]) => H(x, y)), true, 4);
  const jawbone = smooth(JAW.map(([x, y]) => J(x, y)), true, 4);
  body(jawbone, tone(HIDE.belly));
  if (jaw > 0.5) {
    const mouth = [H(-0.02, 0), ...LIP.map(([x, y]) => H(x, y)), ...[...LIP].reverse().map(([x, y]) => J(x, y))];
    const inside: Paint[] = [
      { kind: 'poly', points: mouth, fill: HIDE.mouth },
      { kind: 'poly', points: smooth([J(0.1, -0.035), J(0.22, 0.022), J(0.36, 0.02), J(0.47, -0.02), J(0.38, -0.05), J(0.2, -0.05)], true, 3), fill: HIDE.tongue },
    ];
    for (const x of [0.5, 0.42, 0.34, 0.26]) inside.push({ kind: 'poly', points: [H(x - 0.024, -0.035), H(x, -0.088), H(x + 0.024, -0.035)], fill: HIDE.tooth });
    for (const x of [0.46, 0.38, 0.3]) inside.push({ kind: 'poly', points: [J(x - 0.022, -0.042), J(x, 0.006), J(x + 0.022, -0.042)], fill: HIDE.tooth });
    paints.push({ kind: 'clip', points: mouth, paints: inside });
  }
  if (stance.loll > 0.05) {
    const root = J(0.45, -0.05);
    paints.push({ kind: 'poly', points: capsule(root, { x: root.x + 0.02, y: root.y + 0.16 * stance.loll }, 0.038, 0.046), fill: HIDE.tongue });
  }
  body(skull, tone(HIDE.mid));
  const nostril = H(0.52, 0.1);
  paints.push({ kind: 'ellipse', x: nostril.x, y: nostril.y, rx: 0.016, ry: 0.01, angle: -theta, fill: tone(HIDE.back) });
  paints.push({ kind: 'line', points: [H(LIP[2][0], LIP[2][1]), H(LIP[1][0], LIP[1][1]), H(LIP[0][0], LIP[0][1]), H(0.03, -0.004)], width: 0.014, color: tone(HIDE.back) });
  // 눈: 머리 위로 솟은 흰 공에 굵은 세로 눈동자(토리의 눈과 같은 꼴). 앞으로 기운 눈꺼풀이 위를 덮어 노려본다.
  const eye = H(EYE.at[0], EYE.at[1]);
  const shut = Math.max(stance.lid, blink);
  paints.push({ kind: 'ellipse', x: eye.x, y: eye.y, rx: EYE.radius, ry: EYE.radius, fill: mix(HIDE.eye, INK.ember, 0.3 * heat) });
  const pupil = H(EYE.at[0] + 0.016, EYE.at[1] - 0.02 * stance.lid);
  paints.push({ kind: 'ellipse', x: pupil.x, y: pupil.y, rx: EYE.pupil[0], ry: EYE.pupil[1], angle: -theta, fill: HIDE.pupil });
  {
    const [r, left, right, top] = [EYE.radius + 0.004, EYE.at[0] - EYE.radius - 0.01, EYE.at[0] + EYE.radius + 0.01, EYE.at[1] + EYE.radius + 0.02];
    const socket = Array.from({ length: 16 }, (_, i) => ({ x: eye.x + Math.cos((i / 16) * Math.PI * 2) * r, y: eye.y + Math.sin((i / 16) * Math.PI * 2) * r }));
    // 감을수록 눈꺼풀의 아랫선이 눈 밑까지 내려온다
    const drop = 2 * EYE.radius * shut;
    const edge = [Math.min(EYE.lid[0], top - drop), Math.min(EYE.lid[1], top - drop)];
    const cover = [H(left, top), H(right, top), H(right, edge[1]), H(left, edge[0])];
    paints.push({ kind: 'clip', points: socket, paints: [{ kind: 'poly', points: cover, fill: tone(HIDE.lid) }] });
    if (shut > 0.95) paints.push({ kind: 'line', points: [H(EYE.at[0] - 0.06, EYE.at[1] - 0.01), H(EYE.at[0], EYE.at[1] - 0.04), H(EYE.at[0] + 0.06, EYE.at[1] - 0.01)], width: 0.016, color: tone(HIDE.far) });
  }

  // ---- 가까운 쪽 뒷다리와 앞발 ----
  limb(hipJoint, plus(nearAnkle, [0, nearStep[1]]), LEG, 1, tone(HIDE.light));
  foot(nearAnkle, tone(HIDE.light), claw, nearStep[1]);
  const arm = limb(shoulder, aboveGround(plus(shoulder, hand)), ARM, -1, tone(HIDE.light));
  paw(arm.end, arm.joint, tone(HIDE.light), claw, spread);

  // 달려드는 순간: 주둥이 앞에 밀어내는 결이 번진다
  if (rush > 0.25) {
    const snout = H(SNOUT, 0);
    for (const k of [-1, 0, 1]) {
      const from = { x: snout.x + 0.16, y: snout.y + k * 0.12 };
      const length = 0.3 + 0.14 * (1 - Math.abs(k));
      paints.push({
        kind: 'poly',
        points: [
          { x: from.x, y: from.y - 0.016 },
          { x: from.x + length, y: from.y + k * 0.05 },
          { x: from.x, y: from.y + 0.016 },
        ],
        fill: INK.glare,
        alpha: 0.7 * rush,
      });
    }
  }

  // 튕김: 쳐낸 앞발에서 불꽃이 튄다
  if (blocked > 0.02) {
    const at = { x: arm.end.x + 0.1, y: arm.end.y };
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

  const size = pose.height / DESIGN_HEIGHT;
  return place(paints, { x: pose.x, y: pose.y }, 0, pose.facing * size, size);
}

/**
 * 두 마디로 from에서 to를 잇는다. 관절은 from에서 to를 볼 때 왼쪽(side 1)이나 오른쪽(-1)으로 꺾이고, 닿지 않으면 다 편 데까지만 간다.
 * 아래가 +인 좌표라, 아래로 뻗은 다리의 왼쪽은 앞이다.
 * slack을 주면 다 편 길이의 그 비율만큼을 남기고부터 끝이 천천히 따라가, 아무리 멀어도 다 펴지지는 않는다. 다 펴진 팔이 굽기 시작하는
 * 순간에는 관절이 옆으로 나가는 빠르기가 끝없이 커져 한 프레임에 튀어 보이기 때문이다.
 */
function reach(from: Point, to: Point, upper: number, lower: number, side: 1 | -1, slack = 0): { joint: Point; end: Point } {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const far = Math.hypot(dx, dy) || 1e-6;
  const full = upper + lower;
  const [ease, start] = [full * slack, full * (1 - slack)];
  const eased = slack > 0 && far > start ? start + ease * (1 - Math.exp(-(far - start) / ease)) : far;
  const span = Math.min(Math.max(eased, Math.abs(upper - lower) + 1e-4), full - 1e-4);
  const [ux, uy] = [dx / far, dy / far];
  const along = (upper * upper - lower * lower + span * span) / (2 * span);
  const off = Math.sqrt(Math.max(0, upper * upper - along * along)) * side;
  return {
    joint: { x: from.x + ux * along + uy * off, y: from.y + uy * along - ux * off },
    end: { x: from.x + ux * span, y: from.y + uy * span },
  };
}

/** 꺾은선을 따라가는 띠의 한쪽 몫. from과 to는 띠의 가운데에서 잰 자리(1은 등 쪽 가장자리, -1은 배 쪽 가장자리)다. */
function band(path: readonly Point[], side: readonly Point[], width: (t: number) => number, from: (t: number) => number, to: (t: number) => number): Point[] {
  const last = path.length - 1;
  const [outer, inner]: [Point[], Point[]] = [[], []];
  path.forEach((p, i) => {
    const t = i / last;
    const half = width(t) / 2;
    outer.push({ x: p.x + side[i].x * half * from(t), y: p.y + side[i].y * half * from(t) });
    inner.push({ x: p.x + side[i].x * half * to(t), y: p.y + side[i].y * half * to(t) });
  });
  return [...outer, ...inner.reverse()];
}

/** 등의 돌기 하나. 띠의 등 쪽 가장자리에 밑변을 두고 꼬리 쪽으로 조금 누운, 끝이 둥근 세모다. */
function spike(path: readonly Point[], side: readonly Point[], width: (t: number) => number, t: number, height: number): Point[] {
  const last = path.length - 1;
  const i = Math.min(last, Math.max(0, Math.round(t * last)));
  const [p, n] = [path[i], side[i]];
  const along = { x: -n.y, y: n.x };
  const half = width(i / last) / 2 - 0.02;
  const root = { x: p.x + n.x * half, y: p.y + n.y * half };
  const base = height * 0.6;
  return smooth(
    [
      { x: root.x - along.x * base, y: root.y - along.y * base },
      { x: root.x + n.x * (height + 0.02) - along.x * base * 0.7, y: root.y + n.y * (height + 0.02) - along.y * base * 0.7 },
      { x: root.x + along.x * base, y: root.y + along.y * base },
      { x: root.x - n.x * 0.05, y: root.y - n.y * 0.05 },
    ],
    true,
    3,
  );
}

/** 두 원을 이은 덩어리(끝이 둥글다). a와 b는 두 끝의 가운데, ra와 rb는 반지름이다. */
function capsule(a: Point, b: Point, ra: number, rb: number, count = 12): Point[] {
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
