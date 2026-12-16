import type { FoePhase } from '../sim/opponent';

/**
 * 디자인 담당이 그린 나루(보스) 그림 한 장을 그물(mesh)에 입혀 몸짓을 만드는 계산(2026-12-15). Phaser를 쓰지 않는다.
 * 그림이 서 있는 모습 한 장뿐이라, 12월 15일까지는 공격하고 맞고 매달릴 때마다 보스가 네모로 바뀌었다. 그림을 잘게 나눈 그물의 점을 옮겨
 * 허리를 젖히고 숙이고, 고개를 들고, 웅크리고, 앞발을 뻗고, 꼬리를 흔든다. 공격 동작의 그림이 오면 그 단계만 그림으로 바꾸면 된다.
 *
 * 단계마다의 자세(poseTarget)로 곧바로 바꾸지 않고 용수철처럼 따라가게 해(PoseFollower) 모든 몸짓이 이어진다(CLAUDE.md 반드시 지킬 것 4번).
 * 자리는 그림의 px(오른쪽을 본다, 왼쪽 위가 0)이고, 각도는 바라보는 쪽으로 숙이는 쪽이 양수다. 값은 모두 자리값이다.
 */
export interface NaruPose {
  /** 허리를 숙이는 각도(rad). 음수면 뒤로 젖힌다 */
  bend: number;
  /** 고개를 숙이는 각도(rad). 음수면 든다 */
  head: number;
  /** 웅크리는 비율. 0.3이면 키가 70%가 되고 옆으로 조금 퍼진다. 음수면 몸을 편다 */
  squash: number;
  /** 꼬리를 드는 높이(px). 음수면 늘어뜨린다 */
  tail: number;
  /** 앞발을 앞으로 뻗어 드는 각도(rad) */
  arm: number;
  /** 몸 전체가 도는 각도(rad). 매달렸을 때는 줄을 잡은 손, 그 밖에는 발이 가운데다 */
  turn: number;
}

export const REST: NaruPose = { bend: 0, head: 0, squash: 0, tail: 0, arm: 0, turn: 0 };
const KEYS = Object.keys(REST) as (keyof NaruPose)[];

/** 자세를 정할 때 보는 것. sim/opponent.ts의 Opponent에서 읽는다 */
export interface NaruState {
  phase: FoePhase;
  /** 이 단계에 들어선 뒤 지난 시간(초) */
  elapsed: number;
  /** 예고나 공격 중인 공격의 묶음 이름(config/opponents.ts) */
  attack: string | null;
  /** 예고의 길이(초) */
  windupSeconds: number;
  /** 몇째 타인지(0부터) */
  strike: number;
  /** 바라보는 쪽으로 걷는 빠르기(m/s). 물러나면 음수다 */
  speed: number;
  /** 위로 뜨는 빠르기(m/s) */
  rise: number;
  /** 바위 조각을 떨어뜨리려고 줄을 흔드는지 */
  dropping: boolean;
  /** 지난 시간(초). 숨쉬기와 걸음이 이것으로 흔들린다 */
  time: number;
}

const wave = (time: number, hz: number, offset = 0): number => Math.sin((time * hz + offset) * Math.PI * 2);
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const smooth = (from: number, to: number, value: number): number => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** 쓰러질 때 젖혀지는 시간(초). 마지막 타 뒤에는 세상이 느리게 흘러 길게 보인다(duel.finishSlow) */
export const FALL_SECONDS = 0.22;

/** 단계와 공격마다 가려는 자세 */
export function poseTarget(state: NaruState): NaruPose {
  const { phase, attack, elapsed, time } = state;
  const breath = 0.012 * wave(time, 0.45);
  const tailSway = 7 * wave(time, 0.6, 0.2);
  const ready = clamp01(elapsed / Math.max(state.windupSeconds, 1e-3));
  switch (phase) {
    case 'windup': {
      // 예고는 공격마다 몸의 윤곽이 다르게 보여야 무엇이 오는지 읽힌다. 끝으로 갈수록 더 간다
      const deep = 0.55 + 0.45 * ready;
      const quiver = 0.018 * wave(time, 13) * ready;
      // 할퀴기는 몸을 낮춰 턱을 당기고 앞발만 높이 치켜든다. 둘째는 아래로 당겼다가 올려 긋고, 셋째는 다시 크게 치켜든다
      if (attack === 'bossClaw') {
        return state.strike % 2 === 1
          ? { bend: 0.16 * deep, head: 0.06, squash: 0.12 * deep + quiver, tail: 16, arm: -0.5 * deep, turn: 0 }
          : { bend: -0.1 * deep, head: 0.2 * deep, squash: 0.14 * deep + quiver, tail: 56 * deep, arm: 1.5 * deep, turn: 0 };
      }
      // 꼬리 휩쓸기는 몸을 낮추고 꼬리를 높이 든다
      if (attack === 'bossSpin') return { bend: 0.18 * deep, head: -0.14 * deep, squash: 0.26 * deep + quiver, tail: 92 * deep, arm: 0.1, turn: 0 };
      // 덮치기는 뛰기 전에 깊이 웅크린다
      if (attack === 'bossPounce') return { bend: 0.26 * deep, head: -0.24 * deep, squash: 0.36 * deep + quiver, tail: 34 * deep, arm: -0.1, turn: 0 };
      if (attack === 'bossHop') return { bend: 0.1 * ready, head: 0, squash: 0.24 * ready, tail: 20, arm: 0, turn: 0 };
      // 덫 깔기는 땅을 짚으려고 낮게 엎드린다
      if (attack === 'bossTrap') return { bend: 0.2 * deep, head: 0.3 * deep, squash: 0.24 * deep + quiver, tail: 46 * deep, arm: 0, turn: 0 };
      // 연사는 몸을 높이 펴고 고개를 든다. 둘째 발부터는 짧게 움츠렸다 편다
      if (attack === 'bossVolley') {
        const first = state.strike === 0;
        return { bend: -0.2 * deep, head: -0.36 * deep, squash: (first ? -0.07 : 0.04) * deep + quiver, tail: 30, arm: 0.25 * deep, turn: 0 };
      }
      // 덩굴 쏘기는 앞발을 뒤로 당기고 윗몸을 뒤로 젖힌다
      return { bend: -0.34 * deep, head: -0.2 * deep, squash: 0.07 * deep + quiver, tail: 18, arm: -0.26 * deep, turn: 0 };
    }
    case 'attack':
      if (attack === 'bossClaw') {
        return state.strike % 2 === 1
          ? { bend: -0.12, head: -0.2, squash: -0.07, tail: -6, arm: 1.35, turn: 0 }
          : { bend: 0.42, head: 0.1, squash: 0.06, tail: -8, arm: -0.1, turn: 0 };
      }
      // 도는 동안에는 몸을 낮게 편다. 도는 것은 그림을 좌우로 뒤집어 보인다(view/naruView.ts)
      if (attack === 'bossSpin') return { bend: 0.1, head: -0.1, squash: 0.2, tail: -2, arm: 0.35, turn: 0 };
      // 뛰어오를 때는 몸을 길게 펴고, 내리꽂을 때는 앞발을 내민다
      if (attack === 'bossPounce') {
        return state.rise > 0
          ? { bend: -0.16, head: -0.28, squash: -0.12, tail: -30, arm: 0.9, turn: 0 }
          : { bend: 0.3, head: 0.2, squash: -0.04, tail: 72, arm: 0.35, turn: 0 };
      }
      if (attack === 'bossHop') return { bend: -0.2, head: -0.1, squash: -0.04, tail: 40, arm: 0.5, turn: 0 };
      if (attack === 'bossTrap') return { bend: 0.24, head: 0.34, squash: 0.27 + 0.01 * wave(time, 7), tail: 40 + tailSway, arm: 0, turn: 0 };
      return { bend: 0.36, head: 0.16, squash: 0.05, tail: -4, arm: 0.75, turn: 0 };
    // 공격 뒤의 빈틈. 고개를 떨구고 숨을 몰아쉰다
    case 'recover':
      // 내리꽂은 뒤에는 깊이 주저앉아 앞발로 땅을 짚는다
      if (attack === 'bossPounce') return { bend: 0.3, head: 0.34, squash: 0.3 * (1 - smooth(0.5, 1.1, elapsed)) + 0.06, tail: 10, arm: -0.1, turn: 0 };
      return { bend: 0.22, head: 0.38, squash: 0.2 + 0.035 * wave(time, 1.5), tail: 0, arm: 0.1, turn: 0 };
    case 'stagger':
      return { bend: -0.26, head: -0.32, squash: 0.04, tail: 22, arm: 0.5, turn: 0 };
    // 무기 상성에 무너지거나 벽에 부딪혀 굳었다. 머리가 빙빙 돈다
    case 'stunned':
      return { bend: -0.12 + 0.12 * wave(time, 0.9), head: 0.2 + 0.16 * wave(time, 0.9, 0.25), squash: 0.2, tail: 0, arm: 0.15, turn: 0 };
    case 'grounded':
      return { bend: 0.3 + 0.07 * wave(time, 0.9), head: 0.42 + 0.1 * wave(time, 0.9, 0.25), squash: 0.34, tail: 0, arm: 0.3, turn: 0 };
    case 'crouch':
      return { bend: 0.16, head: -0.1, squash: 0.3, tail: 30, arm: 0, turn: 0 };
    // 뛰는 동안에는 오를 때 몸을 펴고 내릴 때 앞발을 내민다
    case 'leap':
      return { bend: state.rise > 0 ? -0.1 : 0.18, head: state.rise > 0 ? -0.2 : 0.1, squash: -0.1, tail: state.rise > 0 ? -24 : 44, arm: 0.5, turn: 0 };
    case 'taunt':
      return { bend: -0.07, head: -0.12 + 0.05 * wave(time, 1.1), squash: breath, tail: 14 + tailSway * 2, arm: 0, turn: 0 };
    // 줄을 타고 오르거나 건너간다. 가는 쪽으로 몸이 쏠린다
    case 'ride':
      return { bend: 0.1, head: -0.1, squash: -0.05, tail: -34, arm: -0.2, turn: 0.2 * Math.max(-1, Math.min(1, state.speed / 5)) };
    // 매달려 천천히 흔들린다. 바위 조각을 떨어뜨리기 전에는 줄을 세게 흔든다
    case 'hang':
      return state.dropping
        ? { bend: 0.14 * wave(time, 4.5), head: -0.3, squash: -0.02, tail: -20, arm: 0.5, turn: 0.07 * wave(time, 4.5) }
        : { bend: 0.06, head: 0.08, squash: -0.05, tail: -34 + tailSway, arm: -0.1, turn: 0.06 * wave(time, 0.55) };
    case 'plunge':
      return { bend: -0.4, head: -0.4, squash: -0.06, tail: 70, arm: 0.7, turn: -0.35 };
    // 쓰러지는 순간에는 맞은 쪽으로 크게 젖혀졌다가 주저앉는다
    case 'defeated':
      return elapsed < FALL_SECONDS
        ? { bend: -0.4, head: -0.55, squash: -0.06, tail: 46, arm: 0.6, turn: 0 }
        : { bend: 0.42, head: 0.5, squash: 0.4 + breath, tail: -4, arm: 0.2, turn: 0 };
    case 'roar':
      return { bend: -0.3 + 0.03 * wave(time, 14), head: -0.4, squash: -0.05, tail: 40, arm: 0.3, turn: 0 };
    default: {
      // 서 있거나 걷는다. 걸으면 걸음마다 몸이 들썩이고 가는 쪽으로 조금 쏠린다
      const pace = clamp01(Math.abs(state.speed) / 1.2);
      const step = Math.abs(wave(time, 1.6));
      return {
        bend: 0.05 * Math.sign(state.speed) * pace,
        head: 0.03 * wave(time, 0.45, 0.3) - 0.05 * pace,
        squash: breath * (1 - pace) + pace * (0.035 - 0.06 * step),
        tail: 8 * pace + tailSway * (1 + pace),
        arm: 0.3 * pace * wave(time, 1.6),
        turn: 0,
      };
    }
  }
}

/** 자세를 용수철처럼 따라간다. 조금 지나쳤다가 돌아와 몸짓에 힘이 실린다 */
export class PoseFollower {
  readonly pose: NaruPose = { ...REST };
  private readonly speed: NaruPose = { ...REST };

  step(target: NaruPose, dt: number, quick = false): void {
    // 쏘거나 맞는 순간은 빠르게, 나머지는 느긋하게 따라간다(1초에 몇 번 흔들리는 용수철인지)
    const omega = Math.PI * 2 * (quick ? 7 : 3.6);
    const damping = quick ? 0.55 : 0.72;
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i += 1) {
      for (const key of KEYS) {
        this.speed[key] += (omega * omega * (target[key] - this.pose[key]) - 2 * damping * omega * this.speed[key]) * h;
        this.pose[key] += this.speed[key] * h;
      }
    }
  }
}

/** 그물. 그림을 가로 cols, 세로 rows 칸으로 나눈다 */
export interface NaruMesh {
  /** 점마다 x, y, u, v(Phaser의 Mesh2D가 읽는 꼴) */
  vertices: number[];
  /** 세모마다 점 셋과 그림의 쪽(0) */
  indices: number[];
  /** 점마다 그림에서의 자리(px) */
  rest: readonly { x: number; y: number }[];
}

export function createNaruMesh(width: number, height: number, cols = 18, rows = 16): NaruMesh {
  const rest: { x: number; y: number }[] = [];
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= rows; r += 1) {
    for (let c = 0; c <= cols; c += 1) {
      rest.push({ x: (c / cols) * width, y: (r / rows) * height });
      // Mesh2D는 그림의 세로를 아래에서 위로 읽는다
      vertices.push(0, 0, c / cols, 1 - r / rows);
    }
  }
  const at = (c: number, r: number): number => r * (cols + 1) + c;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const [a, b, d, e] = [at(c, r), at(c + 1, r), at(c, r + 1), at(c + 1, r + 1)];
      // 두 세모가 변 b-d를 함께 써 네모 하나로 묶인다(Mesh2D의 useOrderedIndices)
      indices.push(a, b, d, 0, b, d, e, 0);
    }
  }
  return { vertices, indices, rest };
}

/** 그림에서 몸이 도는 자리(px) */
const JOINT = { hip: { x: 345, y: 400 }, neck: { x: 405, y: 185 }, shoulder: { x: 440, y: 295 } };

/** 그림의 한 점이 자세에 따라 가는 자리(px). 발이 선 자리가 (0, 0)이고 오른쪽과 아래가 양수다. 오른쪽을 본 모습이다 */
export function bendPoint(x: number, y: number, pose: NaruPose, size: { width: number; height: number; centerX: number }): { x: number; y: number } {
  let [px, py] = [x, y];
  const turn = (joint: { x: number; y: number }, angle: number): void => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const [dx, dy] = [px - joint.x, py - joint.y];
    px = joint.x + dx * cos - dy * sin;
    py = joint.y + dx * sin + dy * cos;
  };
  // 앞발. 어깨를 가운데로 앞으로 든다(그림에서 앞발은 x 395 오른쪽, 어깨 아래다)
  const arm = smooth(365, 430, x) * smooth(285, 385, y);
  if (arm > 0) turn(JOINT.shoulder, -pose.arm * arm);
  // 고개. 목 위로 갈수록 다 돈다
  const head = smooth(215, 150, y);
  if (head > 0) turn(JOINT.neck, pose.head * head);
  // 허리. 엉덩이에서 목까지 조금씩 더 휘고, 꼬리(아래쪽의 왼편)는 따라오지 않는다
  const spine = smooth(JOINT.hip.y, 175, y) * (1 - smooth(280, 345, y) * (1 - smooth(215, 320, x)));
  if (spine > 0) turn(JOINT.hip, pose.bend * spine);
  // 꼬리. 끝으로 갈수록 크게 든다. 그림의 이 왼편에는 꼬리밖에 없어서 높이를 가리지 않는다(가리면 꼬리 윗변에서 그물이 접힌다)
  const tail = smooth(300, 20, x);
  py -= pose.tail * tail * tail * 1.6;
  // 웅크리면 키가 줄고 옆으로 조금 퍼진다
  return { x: (px - size.centerX) * (1 + pose.squash * 0.45), y: (py - size.height) * (1 - pose.squash) };
}
