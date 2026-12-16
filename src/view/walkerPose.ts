import type { GuardPhase } from '../sim/guards';
import { WALKER_HULLS, WALKER_PICTURE } from './walkerShape';

/**
 * 두 발로 걷는 몬스터(돌진과 뛰어들기)의 자세(2026-12-16). 팀원이 준 그림은 걷기 여덟 장뿐이라, 예고와 공격과 쉬기와 쓰러짐은
 * 그 장을 기울이고 늘이고 옮겨서 만든다. 화면에 놓는 일은 view/walkerFigure.ts가 한다.
 * - 돌진: 예고 때 몸을 뒤로 젖힌 채 발을 구르고, 달릴 때 앞으로 크게 숙인다.
 * - 뛰어들기: 예고 때 깊이 웅크리고, 뛰는 동안 몸을 늘여 코를 들었다 숙인다.
 * - 쉬는 틈: 눈을 감은 장(4번)으로 주저앉아 헐떡인다. 이때 친다.
 */
export type WalkerKind = 'charger' | 'leaper';

export interface WalkerState {
  kind: WalkerKind;
  phase: GuardPhase;
  /** 지금 단계가 지나간 정도(0~1)와 지난 시간(초) */
  progress: number;
  elapsed: number;
  /** 걸은 거리의 합(m)과 걷는 빠르기(m/s) */
  stride: number;
  pace: number;
  time: number;
  /** 쓰러져 넘어간 정도(0~1) */
  fall: number;
}

export interface WalkerPose {
  /** 걷기 그림의 번호(0~7) */
  frame: number;
  sx: number;
  sy: number;
  /** 앞으로 숙인 각(라디안). 뒤로 젖히면 -다 */
  tilt: number;
  /** 보는 쪽으로 옮긴 거리(m) */
  shift: number;
  /** 예고의 달아오름(0~1)과 지쳐서 바랜 정도(0~1) */
  warn: number;
  spent: number;
}

const FRAMES = WALKER_HULLS.length;
/** 눈을 감은 장. 쉬는 틈과 쓰러질 때 쓴다 */
const CLOSED = 3;
/** 발을 구르는 예고와 달리기에서 1초에 넘기는 장 수. 달릴 때 걸은 거리로 넘기면 1초에 120장이 되어 떨려 보인다 */
const FPS = { stomp: 18, run: 26 };
/** 이보다 느리면 서 있는 것이다(m/s) */
const WALKING = 0.05;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const smooth = (from: number, to: number, value: number): number => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const wave = (time: number, hz: number): number => Math.sin(time * hz * Math.PI * 2);

/** cycle은 여덟 장이 한 바퀴 도는 동안 걷는 거리(m)다 */
export function walkerPose(state: WalkerState, cycle: number): WalkerPose {
  const { kind, phase, progress, elapsed, time } = state;
  const pose = (frame: number, rest: Partial<WalkerPose> = {}): WalkerPose => ({ frame, sx: 1, sy: 1, tilt: 0, shift: 0, warn: 0, spent: 0, ...rest });
  const turn = (fps: number, count = FRAMES): number => Math.floor(elapsed * fps) % count;
  switch (phase) {
    case 'windup': {
      const ready = smooth(0, 0.5, progress);
      const warn = smooth(0, 0.1, progress);
      if (kind === 'charger') return pose(turn(FPS.stomp, 2), { tilt: -0.2 * ready, shift: -0.08 * ready, sy: 1 - 0.06 * ready, warn });
      return pose(CLOSED - 1, { sx: 1 + 0.12 * ready, sy: 1 - 0.28 * ready + 0.015 * wave(time, 13) * ready, warn });
    }
    case 'attack': {
      const warn = 1 - smooth(0, 0.3, progress);
      if (kind === 'charger') return pose(turn(FPS.run), { tilt: 0.42, sx: 1.06, warn });
      return pose(4, { sx: 0.94, sy: 1.08, tilt: -0.15 + 0.55 * smooth(0.25, 0.9, progress), warn });
    }
    case 'recover': {
      const landed = kind === 'leaper' ? 1 - smooth(0, 0.2, progress) : 0;
      const up = smooth(0.8, 1, progress);
      const slump = 1 - up;
      return pose(up > 0.3 ? 0 : CLOSED, {
        sx: 1 + (0.05 + 0.1 * landed) * slump,
        sy: 1 - (0.12 + 0.16 * landed) * slump + 0.03 * wave(time, 1.8) * slump,
        tilt: 0.12 * slump,
        spent: slump,
      });
    }
    // 앞으로 고꾸라져 배를 깐다
    case 'down':
      return pose(CLOSED, { tilt: 1.15 * smooth(0, 0.8, state.fall), sy: 1 - 0.08 * smooth(0.6, 1, state.fall), spent: smooth(0, 1, state.fall) });
    default: {
      if (Math.abs(state.pace) < WALKING) return pose(0, { sy: 1 + 0.015 * wave(time, 0.5) });
      const at = Math.floor((state.stride / Math.max(cycle, 0.05)) * FRAMES);
      // 뒷걸음질하면 거꾸로 넘긴다
      return pose(state.pace < 0 ? FRAMES - 1 - (at % FRAMES) : at % FRAMES);
    }
  }
}

/**
 * 발밑을 축으로 늘이고 기울인 몸의 가장 낮은 점이 발밑보다 얼마나 내려가는지(그림 px). 그만큼 들어 올리면 몸이 땅 위에 놓인다.
 * 뒤쪽이 앞으로 숙여 들리면 값이 0보다 작아질 수 없다(발은 늘 땅에 있다).
 */
export function walkerSink({ frame, sx, sy, tilt }: Pick<WalkerPose, 'frame' | 'sx' | 'sy' | 'tilt'>): number {
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  // 그림이 왼쪽을 보므로 앞(-x)으로 숙이면 앞쪽 점이 내려간다
  return Math.max(0, ...WALKER_HULLS[frame].map(([x, y]) => -x * sx * sin + y * sy * cos));
}

/** 몸의 꼭대기가 발밑에서 얼마나 위인지(그림 px). 체력바를 띄울 높이다 */
export const WALKER_TOP = WALKER_PICTURE.bodyHeight;
