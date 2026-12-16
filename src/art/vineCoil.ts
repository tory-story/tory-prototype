import type { Point } from '../rooms/rooms';
import { mix } from '../tori/paint';
import type { Paint } from '../tori/paint';
import { bezier, clamp01, ease, glow, INK, lerp } from './ink';
import { BARK, LEAF, leaf, tendril, twine } from './vineShot';

/**
 * #9의 덩굴을 쏘는 장치. 날아가는 덩굴(art/vineShot.ts)과 같은 굵은 갈색 줄기가 똬리를 틀고 앉아 쏘는 쪽으로 순을 내민 모습이다.
 * 똬리의 층 수가 남은 체력이다. 꼬리에 맞을 때마다 맨 위층이 풀려 날아가고, 다 풀리면 땅에 늘어진다.
 * 예전에는 길의 덫과 같은 덤불을 높이 쌓아 그려서, 밟는 덫인지 쏘는 것인지 칠 수 있는 것인지 알 수 없었다(2026-12-16 사용자 지적, known-issues 174번).
 */
export interface CoilPose {
  /** 가운데의 땅 윗면 */
  x: number;
  y: number;
  /** 쏘는 쪽 */
  direction: 1 | -1;
  /** 순의 높이(땅에서 위로, m). 덩굴이 이 높이로 나간다 */
  mouth: number;
  /** 남은 층 수 */
  layers: number;
  /** 예고가 오른 정도(0~1) */
  charge: number;
  /** 맞아서 밝아진 정도(0~1) */
  hurt: number;
  /** 마지막으로 풀린 층이 날아간 정도(0~1). 1이면 그리지 않는다 */
  burst: number;
  /** 시들어 늘어진 정도(0~1) */
  wilt: number;
  /** 바람에 위쪽이 밀린 거리(m) */
  sway: number;
  time: number;
}

/** 층 하나의 높이(m), 맨 아래층의 반 폭과 위로 갈수록 줄어드는 폭, 고리를 비스듬히 본 납작한 정도, 줄기의 굵기 */
const RING = { rise: 0.165, radius: 0.36, taper: 0.055, squash: 0.2, width: 0.17, base: 0.1 };
/** 시든 덩굴의 색 */
const DRY = 0x3b3226;

export function vineCoilPaints(pose: CoilPose): Paint[] {
  const { x, y, direction, time } = pose;
  const charge = clamp01(pose.charge);
  const wilt = ease(clamp01(pose.wilt));
  const light = mix(INK.ember, 0xffffff, pose.hurt);
  const tint = Math.max(0.32 * charge * (0.75 + 0.25 * Math.sin(time * 30)), 0.6 * pose.hurt);
  const drop = 1 - 0.75 * wilt;
  const paints: Paint[] = [{ kind: 'ellipse', x, y: y - 0.005, rx: 0.5, ry: 0.07, fill: [[0, 0x000000, 0.5], [1, 0x000000, 0]] }];

  // i층 고리의 가운데. 위층일수록 바람과 예고에 더 밀린다
  const full = Math.max(1, pose.layers);
  const centre = (i: number): Point => {
    const up = (i + 0.4) / 3.4;
    return { x: x + (pose.sway - direction * 0.06 * charge) * up, y: y - (RING.base + i * RING.rise) * drop };
  };
  const ring = (i: number, from: number, to: number, spread = 1): Point[] => {
    const c = centre(i);
    const r = (RING.radius - i * RING.taper) * spread * (1 + 0.05 * charge + 0.25 * wilt);
    return Array.from({ length: 33 }, (_, k) => {
      const a = lerp(from, to, k / 32);
      // 한 층이 조금씩 기울어 고리를 쌓은 탑이 아니라 이어서 감은 똬리로 보인다
      return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r * RING.squash * drop + Math.cos(a) * 0.03 * (i % 2 === 0 ? 1 : -1) };
    });
  };
  const width = (t: number): number => RING.width * (0.8 + 0.2 * Math.sin(t * Math.PI));
  const dry = (list: Paint[]): Paint[] => (wilt <= 0 ? list : list.map((paint) => dried(paint, 0.65 * wilt)));

  // 층마다 앞면에 돋은 잎 셋과 삐져나온 덩굴손 하나. 층이 풀리면 함께 사라진다
  const sprouts = (i: number): Paint[] => {
    const path = ring(i, Math.PI, 0);
    const turned = i % 2 === 0 ? 1 : -1;
    const out: Paint[] = [...tendril(path[turned > 0 ? 29 : 3], turned > 0 ? -0.3 : Math.PI + 0.3, turned > 0 ? -1 : 1, 0.12, light, tint)];
    for (const [at, size, angle] of [[6, 0.15, 2.3], [17, 0.17, 1.2], [26, 0.14, 0.5]] as const) {
      const p = path[turned > 0 ? at : 32 - at];
      const a = (turned > 0 ? angle : Math.PI - angle) + 0.07 * Math.sin(time * 2.2 + at + i);
      out.push(...leaf({ x: p.x, y: p.y + (at === 17 ? -0.03 : 0.02) }, a, size, 0.85, mix((at + i) % 2 === 0 ? LEAF.red : LEAF.oliveLight, light, tint * 0.6)));
    }
    return out;
  };

  // 밑동 둘레의 잎. 똬리 뒤에서 삐져나온다
  for (const [dx, up, angle, size, red] of [[-0.36, 0.1, -2.6, 0.2, false], [0.36, 0.1, -0.5, 0.2, true], [-0.2, 0.2, -2.1, 0.17, true], [0.22, 0.22, -0.95, 0.17, false]] as const) {
    const droop = (angle < -Math.PI / 2 ? -1 : 1) * 0.5 * wilt;
    paints.push(...dry(leaf({ x: x + dx, y: y - up * drop }, angle + droop + 0.05 * Math.sin(time * 2 + dx * 9), size, 0.85, red ? LEAF.red : LEAF.oliveLight)));
  }

  // 뒤로 돌아간 반 바퀴를 먼저 깔고, 아래층부터 앞쪽 반 바퀴를 얹는다
  for (let i = 0; i < full; i += 1) paints.push(...dry(twine(ring(i, Math.PI, Math.PI * 2), width, 3, i, light, tint, 0.5)));

  // 맨 위층 가운데에서 솟아 쏘는 쪽으로 고개를 숙인 목과 순. 예고하는 동안 뒤로 당겼다가 쏠 때 튀어 나간다
  if (pose.layers > 0) {
    const top = centre(full - 1);
    const pull = 0.16 * ease(charge);
    const head = { x: x + direction * (0.44 - pull) + pose.sway, y: y - pose.mouth - 0.02 * Math.sin(time * 2.1) };
    const crest = Math.max(y - top.y + 0.34, pose.mouth + 0.2) + 0.08 * charge;
    const neck = bezier(
      { x: top.x - direction * 0.08, y: top.y },
      { x: top.x - direction * (0.3 + 0.12 * charge), y: y - crest - 0.12 },
      { x: head.x - direction * 0.02, y: y - crest - 0.1 },
      head,
      30,
    );
    const thin = (t: number): number => lerp(0.15, 0.085, t);
    for (let i = 0; i < full; i += 1) paints.push(...twine(ring(i, Math.PI, 0), width, 4.2 - i * 0.5, i * 2.1, light, tint), ...sprouts(i));
    paints.push(...tendril(neck[11], -Math.PI / 2 - direction * 0.5, direction > 0 ? -1 : 1, 0.13, light, tint));
    paints.push(...twine(neck, thin, 5, 0.6, light, tint));
    paints.push(...leaf(neck[8], Math.PI / 2 + direction * 1.9, 0.17, 0.85, mix(LEAF.oliveLight, light, tint * 0.6)));
    paints.push(...leaf(neck[19], -Math.PI / 2 + direction * 0.5, 0.14, 0.8, mix(LEAF.red, light, tint * 0.6)));
    // 순. 예고가 차오를수록 벌어지며 안에서 주황 빛이 샌다
    const open = 0.35 + 0.55 * charge;
    if (charge > 0.01) paints.push(glow(head.x + direction * 0.06, head.y, 0.16 + 0.22 * charge, INK.ember, 0.7 * charge));
    for (const side of [1, -1] as const) paints.push(...leaf(head, (direction > 0 ? 0 : Math.PI) + direction * side * open, 0.23, 0.62, mix(side > 0 ? LEAF.red : LEAF.oliveLight, light, tint)));
    const bud = [0.19, 0.03, -0.06, 0.03].map((along, i): Point => ({ x: head.x + direction * along, y: head.y + [0, -0.058, 0, 0.058][i] }));
    paints.push({ kind: 'line', points: bud, width: 0.018, color: BARK.edge, closed: true });
    paints.push({ kind: 'poly', points: bud, fill: mix(BARK.light, INK.ember, 0.75 * charge) });
  } else {
    paints.push(...dry(twine(ring(0, Math.PI, 0), width, 4.2, 0, light, tint)));
    // 시들어 앞으로 늘어진 목
    const fall = bezier({ x, y: y - 0.14 * drop - 0.4 * (1 - wilt) }, { x: x + direction * 0.2, y: y - 0.2 - 0.5 * (1 - wilt) }, { x: x + direction * 0.45, y: y - 0.16 }, { x: x + direction * 0.62, y: y - 0.04 }, 16);
    paints.push(...dry(twine(fall, (t) => lerp(0.13, 0.06, t), 4, 0.6, light, tint)));
    paints.push(...dry(leaf(fall[15], direction > 0 ? 0.25 : Math.PI - 0.25, 0.14, 0.45, LEAF.red)));
  }

  // 방금 맞아 풀린 층. 넓게 풀리며 들리고, 잎이 흩어져 흐려진다
  if (pose.burst < 1) {
    const b = clamp01(pose.burst);
    const i = pose.layers;
    const fade = 1 - b;
    const away = (p: Point): Point => ({ x: p.x - direction * 0.25 * b, y: p.y - 0.35 * b + 0.3 * b * b });
    for (const path of [ring(i, Math.PI * 1.05, Math.PI * 1.9, 1 + 0.9 * b), ring(i, Math.PI * 0.95, Math.PI * 0.1, 1 + 0.9 * b)]) {
      paints.push(...twine(path.map(away), (t) => width(t) * (1 - 0.6 * b), 2.2, 0, 0xffffff, 0.5 * fade).map((paint) => faded(paint, fade)));
    }
    const c = centre(i);
    for (let k = 0; k < 6; k += 1) {
      const a = -Math.PI * (0.1 + 0.16 * k);
      const far = 0.2 + 0.6 * b;
      const at = { x: c.x + Math.cos(a) * far, y: c.y + Math.sin(a) * far * 0.7 + 0.6 * b * b };
      paints.push(...leaf(at, a + b * (k % 2 === 0 ? 5 : -5), 0.11, 0.4 + 0.6 * Math.abs(Math.sin(b * 9 + k)), k % 2 === 0 ? LEAF.red : LEAF.oliveLight, fade));
    }
  }
  return paints;
}

/** 도형의 색을 시든 색으로 물들인다 */
function dried(paint: Paint, amount: number): Paint {
  if (paint.kind === 'line') return { ...paint, color: mix(paint.color, DRY, amount) };
  if (paint.kind === 'poly' && typeof paint.fill === 'number') return { ...paint, fill: mix(paint.fill, DRY, amount) };
  return paint;
}

/** 도형을 alpha만큼 흐리게 한다 */
function faded(paint: Paint, alpha: number): Paint {
  return paint.kind === 'clip' ? paint : { ...paint, alpha: (paint.alpha ?? 1) * alpha };
}
