import type { BushShape } from '../config/caterpillars';
import type { Point } from '../rooms/rooms';
import { FACE_DROP, SQUASH_SECONDS } from '../sim/caterpillars';
import type { Bush, Caterpillar } from '../sim/caterpillars';
import { windAt } from './vineSway';

/**
 * 첫 전투의 덤불과 애벌레가 보이는 모습의 셈(2026-12-16). 판정(sim/caterpillars.ts)의 단계와 시간만 보고 자리, 각도, 늘임, 장을 준다.
 * 연출 담당의 문서대로 떨어짐, 착지, 붙음은 기어가는 여섯 장을 돌리고 늘여서 만든다. 그리는 것은 view/caterpillarView.ts다.
 * Phaser를 쓰지 않아 테스트에서 부를 수 있다.
 */

/** 기어가는 그림 여섯 장(src/assets/caterpillar의 crawl-1.png ~ crawl-6.png). 왼쪽을 보고, 1m가 200px이다 */
export const WORM_ART = {
  width: 196,
  height: 100,
  frames: 6,
  /** 배가 닿는 줄과, 펴진 몸의 가운데(그림 px) */
  foot: 94,
  middle: { x: 95, y: 64 },
} as const;
/** 눈을 가리는 큰 그림 두 장(cover-1.png, cover-2.png). 몸을 구부린 장이고, 몸의 평균 폭과 가운데(그림 px)를 적는다 */
export const COVER_ART = { width: 552, height: 280, body: 413, middle: { x: 223, y: 150 } } as const;
const PX_PER_M = 200;

/** 기어가며 여섯 장이 한 바퀴 도는 거리(m) */
const STRIDE = 0.4;
/** 매달린 얼굴이 나오고 들어가는 빠르기(1초에 몇 배로 다가가는지) */
export const PEEK_RATE = { out: 9, in: 16 };
/** 숨었을 때 머리 끝이 잎 끝보다 이만큼(m) 위에 있다 */
const HIDDEN_DEPTH = 0.25;

export interface WormPose {
  /** 그림에서 펴진 몸의 가운데(WORM_ART.middle)가 오는 자리(m) */
  x: number;
  y: number;
  /** 그림의 번호(1~6) */
  frame: number;
  /** 시계 방향으로 도는 각(라디안) */
  angle: number;
  sx: number;
  sy: number;
  alpha: number;
  /** 오른쪽을 보면 그림을 뒤집는다 */
  flip: boolean;
  /** 탄 정도(0~1). 1이면 까맣다 */
  char: number;
}

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
/** 배에서 펴진 몸의 가운데까지의 높이(m) */
const RISE = (WORM_ART.foot - WORM_ART.middle.y) / PX_PER_M;
/** 머리를 아래로 하고 매달렸을 때 머리 끝에서 몸의 가운데까지(m) */
const HANG = 0.45;

const frameAt = (turns: number): number => (((Math.floor(turns * WORM_ART.frames) % WORM_ART.frames) + WORM_ART.frames) % WORM_ART.frames) + 1;

/** 덤불에서 얼굴을 내민 애벌레. out은 나온 정도(0~1)이고, spot은 잎의 아래 끝(m)이다. 떨어지기 직전이면 더 버둥거리며 미끄러진다 */
export function peekPose(bush: Bush, spot: Point, out: number, time: number): WormPose {
  const slipping = bush.phase === 'loose' ? Math.min(1, bush.elapsed / Math.max(bush.seconds, 1e-3)) : 0;
  const hz = slipping > 0 ? 4.5 : 1.1;
  const swing = (slipping > 0 ? 0.2 : 0.13) * Math.sin(time * Math.PI * 2 * hz + bush.face);
  const tip = spot.y - HIDDEN_DEPTH + (HIDDEN_DEPTH + FACE_DROP) * out + 0.08 * slipping;
  // 꼬리 쪽(위)을 축으로 흔들린다
  const pivot = { x: spot.x, y: tip - HANG * 2 };
  const angle = (bush.facing > 0 ? 1 : -1) * (Math.PI / 2) + swing;
  return {
    x: pivot.x - Math.sin(swing) * HANG,
    y: pivot.y + Math.cos(swing) * HANG,
    // 몸을 편 장만 쓴다. 구부린 장은 머리의 자리가 달라 얼굴이 들쭉날쭉해진다
    frame: [1, 2, 3, 2][Math.floor(time * (slipping > 0 ? 12 : 5)) % 4],
    angle,
    sx: 1,
    sy: 1,
    alpha: 1,
    flip: bush.facing > 0,
    char: 0,
  };
}

/** 떨어졌거나 기어가거나 사라지는 애벌레. floorY는 바닥, from은 떨어지기 시작한 높이(m)다. 붙은 것은 clingPose가 정한다 */
export function wormPose(worm: Caterpillar, floorY: number, from: number): WormPose {
  const { x, y, elapsed, facing, phase } = worm;
  const flip = facing > 0;
  const pose: WormPose = { x, y: y - RISE, frame: frameAt(worm.travelled / STRIDE), angle: 0, sx: 1, sy: 1, alpha: 1, flip, char: 0 };
  const lift = (sy: number): void => {
    pose.sy = sy;
    pose.y = y - RISE * sy;
  };
  switch (phase) {
    case 'falling': {
      // 머리를 아래로 하고 떨어지다 배가 바닥에 닿게 몸을 돌린다
      const turned = smooth(((y - from) / Math.max(floorY - from, 1e-3) - 0.15) / 0.8);
      pose.angle = (flip ? 1 : -1) * (Math.PI / 2) * (1 - turned);
      pose.y = y - (HANG + (RISE - HANG) * turned);
      pose.frame = turned < 0.5 ? 1 : 5;
      break;
    }
    case 'landing': {
      // 납작하게 눌렸다가 조금 튀어 오르고 제 모습이 된다
      const t = elapsed / 0.3;
      lift(t < 1 ? 1 - 0.5 * Math.exp(-t * 4) * Math.cos(t * 9) : 1);
      pose.sx = 2 - pose.sy;
      pose.frame = 2;
      break;
    }
    case 'crawling': {
      const pressed = Math.sin(Math.PI * Math.min(1, worm.squash / SQUASH_SECONDS));
      lift(1 - 0.45 * pressed);
      pose.sx = 1 + 0.2 * pressed;
      break;
    }
    case 'burnt': {
      // 몸을 말며 까맣게 타서 쪼그라든다
      const t = Math.min(1, elapsed / 0.55);
      pose.frame = 4;
      pose.sx = 1 - 0.45 * t;
      lift(1 - 0.6 * t);
      pose.char = smooth(t * 1.8);
      pose.alpha = 1 - smooth((t - 0.6) / 0.4);
      break;
    }
    case 'bitten': {
      const t = Math.min(1, elapsed / 0.3);
      pose.frame = 4;
      pose.sx = 1 + 0.25 * Math.sin(Math.PI * Math.min(1, t * 2)) - 0.7 * t;
      lift(1 - 0.7 * t);
      pose.alpha = 1 - smooth((t - 0.3) / 0.7);
      break;
    }
    case 'shaken': {
      // 대시하는 반대쪽으로 튕겨 구르며 사라진다
      const side = -facing;
      pose.frame = 4;
      pose.x = x + side * (0.3 + 3 * elapsed);
      pose.y = y - 0.5 - 2.6 * elapsed + 7 * elapsed * elapsed;
      pose.angle = side * elapsed * 13;
      pose.alpha = 1 - smooth((elapsed - 0.35) / 0.25);
      break;
    }
    case 'left':
      pose.frame = 4;
      pose.alpha = 1 - smooth(elapsed / 0.45);
      break;
    default:
      break;
  }
  return pose;
}

/** 토리에게 붙은 애벌레. 머리(head)와 몸통(torso)은 그려지는 자세(m), footY는 발이 닿는 높이다. 달라붙은 채 몸을 꿈틀거린다 */
export function clingPose(worm: Caterpillar, torso: Point, head: Point, facing: number, footY: number, time: number): WormPose {
  const grab = 1 - smooth(worm.elapsed / 0.12);
  const wriggle = Math.sin(time * 14);
  const flip = facing > 0;
  const base: WormPose = { x: torso.x, y: torso.y, frame: Math.floor(time * 5) % 2 === 0 ? 4 : 5, angle: 0.05 * wriggle, sx: 0.75 + 0.25 * grab, sy: 0.75 + 0.1 * grab, alpha: 1, flip, char: 0 };
  switch (worm.site) {
    case 'eyes':
      return { ...base, x: head.x - facing * 0.12, y: head.y - 0.13, angle: facing * 0.15 + 0.06 * wriggle };
    case 'legs':
      return { ...base, x: torso.x + facing * 0.12, y: footY - RISE * base.sy - 0.02 };
    default:
      return { ...base, x: torso.x - facing * 0.08, y: torso.y - 0.24 };
  }
}

// ---- 덤불 ----

/** 덤불 그림을 나눈 칸의 수. 아래로 늘어진 줄기가 따로 흔들릴 만큼 나눈다 */
export const BUSH_GRID = { columns: 14, rows: 8 } as const;

/** 덤불 그물의 세모. Mesh2D의 꼴대로 꼭짓점 셋과 그림 번호(0)를 적는다 */
export const BUSH_INDICES: readonly number[] = Array.from({ length: BUSH_GRID.rows }, (_, row) =>
  Array.from({ length: BUSH_GRID.columns }, (__, column) => {
    const a = row * (BUSH_GRID.columns + 1) + column;
    const [b, c, d] = [a + 1, a + BUSH_GRID.columns + 1, a + BUSH_GRID.columns + 2];
    return [a, b, c, 0, b, c, d, 0];
  }).flat(),
).flat();

/** 흔들리는 덤불(Bush.shake)의 폭(m). rustle은 떨어지기 직전의 잔떨림이고, quake는 상대가 내려앉아 세 번 크게 흔들리는 것이다 */
const SHAKE = { rustle: { x: 0.07, y: 0.025, hz: 9 }, quake: { x: 0.16, y: 0.09, times: 3 } };
const WIND = { reach: 0.035, hz: 0.22 };

/**
 * 덤불 그림의 한 점이 제자리에서 밀린 거리(m). u는 가로(0~1), v는 세로(0~1, 위가 0)다. 천장에 붙은 위는 그대로이고 아래가 흔들린다.
 * 옆의 줄기끼리 조금씩 어긋나게 흔들려 판자처럼 통째로 밀리지 않는다
 */
export function bushShift(shake: Bush['shake'], u: number, v: number, time: number, x: number): Point {
  const free = v ** 1.3;
  const wind = WIND.reach * free * windAt(time - 0.4 * free, x + u * 3, WIND.hz);
  if (!shake) return { x: wind, y: 0 };
  const t = Math.min(1, shake.elapsed / Math.max(shake.seconds, 1e-3));
  const turn = Math.PI * 2;
  if (shake.kind === 'rustle') {
    const strength = Math.min(1, t / 0.12) * (1 - t ** 4);
    return {
      x: wind + SHAKE.rustle.x * free * strength * Math.sin(turn * SHAKE.rustle.hz * shake.elapsed + u * 7),
      y: SHAKE.rustle.y * free * strength * Math.sin(turn * SHAKE.rustle.hz * 1.3 * shake.elapsed + u * 11),
    };
  }
  // 세 번. 한 번마다 힘이 줄어든다
  const beat = t * SHAKE.quake.times;
  const strength = (1 - t) ** 0.7;
  return {
    x: wind + SHAKE.quake.x * free * strength * Math.sin(turn * beat - v * 1.2 + u * 1.6),
    y: SHAKE.quake.y * (0.25 + 0.75 * free) * strength * Math.abs(Math.sin(Math.PI * beat - v * 0.6)),
  };
}

/**
 * 덤불 그물의 꼭짓점(x, y, u, v). 덤불의 왼쪽 위에서 잰 화면 px이고, ppm은 1m의 px다. v는 위가 0이라 Mesh2D를 만들 때 flipV를 켠다.
 * 자라는 동안(Bush.grown)에는 위가 붙은 채 아래로 늘어난다. 처음에 빠르고 끝에서 느려진다
 */
export function bushVertices(bush: Bush, time: number, ppm: number): number[] {
  const { width } = bush.shape;
  const height = bush.shape.height * (1 - (1 - bush.grown) ** 3);
  const out: number[] = [];
  for (let row = 0; row <= BUSH_GRID.rows; row += 1) {
    for (let column = 0; column <= BUSH_GRID.columns; column += 1) {
      const [u, v] = [column / BUSH_GRID.columns, row / BUSH_GRID.rows];
      const shift = bushShift(bush.shake, u, v, time, bush.data.left);
      out.push((u * width + shift.x) * ppm, (v * height + shift.y) * ppm, u, v);
    }
  }
  return out;
}

/** 덤불이 타는 동안 불꽃이 피는 자리. lit은 불이 옮겨붙는 때(타는 시간의 몫), size는 크기의 배율이다 */
export interface Ember extends Point {
  lit: number;
  size: number;
  seed: number;
}

/** 불이 옮겨붙는 시간(타는 시간의 몫)과 불꽃 하나가 타는 시간 */
export const BURN = { spread: 0.5, life: 0.45, gap: 0.5 };

/** 불이 붙은 자리(at, m)에서 번져 나가는 불꽃의 자리들. 불이 붙는 네모(tinder)를 gap마다 나눈다 */
export function embersOf(shape: BushShape, left: number, top: number, at: Point): Ember[] {
  const spots: Point[] = [];
  for (const [l, t, r, b] of shape.tinder) {
    const [columns, rows] = [Math.max(1, Math.round((r - l) / BURN.gap)), Math.max(1, Math.round((b - t) / BURN.gap))];
    for (let i = 0; i < columns; i += 1) {
      for (let j = 0; j < rows; j += 1) {
        const wobble = (k: number): number => (Math.sin((i * 12.9 + j * 78.2 + k * 37.7 + l * 5) * 43.7) * 0.5) * BURN.gap * 0.7;
        spots.push({ x: left + l + ((i + 0.5) * (r - l)) / columns + wobble(1), y: top + t + ((j + 0.5) * (b - t)) / rows + wobble(2) });
      }
    }
  }
  // 가장 가까운 자리에는 곧바로 붙고, 가장 먼 자리에는 spread만큼 지나서 붙는다
  const gaps = spots.map((spot) => Math.hypot(spot.x - at.x, spot.y - at.y));
  const near = Math.min(...gaps);
  const span = Math.max(1e-3, Math.max(...gaps) - near);
  return spots.map((spot, seed) => ({
    ...spot,
    lit: ((gaps[seed] - near) / span) * BURN.spread,
    size: 0.8 + 0.5 * Math.abs(Math.sin(seed * 2.39)),
    seed,
  }));
}
