import type { FoePhase } from '../sim/opponent';

/**
 * 첫 전투 상대(네 발 도마뱀)가 지금 어느 그림을 어떤 자세로 보일지 정하는 계산(2026-12-16). Phaser를 쓰지 않는다(tests/foe1Pose.test.ts).
 * 그림 20장은 연출 담당이 걷기 여섯 장과 공격 열네 장으로 나눠 그려 줬다(assets/foe1). 장을 넘기는 빠르기는 함께 받은 설계 문서를 따르고,
 * 예고의 길이는 공격의 값(config/opponents.ts)을 따른다. 그림 사이를 잇는 것(웅크림, 떨림, 기울기)만 여기서 더한다.
 * 그림은 800×480이고 왼쪽을 본다. 값은 모두 자리값이다.
 */

/** 그림마다 발이 닿는 줄과, 빈틈 동안 별이 도는 머리 위의 자리(px) */
interface Foe1Frame {
  feet: number;
  head: { x: number; y: number };
}

const ground = (x = 168, y = 176): Foe1Frame => ({ feet: 458, head: { x, y } });

/** 파일 이름(확장자 빼고)마다의 그림. 이 이름으로 다시 올리면 그 장이 바뀐다 */
export const FOE1_FRAMES = {
  lizard_01: ground(),
  lizard_02: ground(),
  lizard_03: ground(),
  lizard_04: ground(),
  lizard_05: ground(),
  lizard_06: ground(),
  lizard_L_idle_01: ground(),
  lizard_L_idle_02: ground(),
  lizard_L_charge_windup_01: ground(160, 200),
  lizard_L_charge_windup_02: ground(180, 218),
  lizard_L_charge_01: ground(130, 196),
  // 네 발이 다 뜬 장이지만 달리는 동안의 출렁임이라 발 줄을 그대로 둔다
  lizard_L_charge_02: ground(130, 178),
  lizard_L_hurt_01: ground(180, 182),
  lizard_L_pounce_01: ground(180, 224),
  // 뛰어오른 장. 가장 낮은 곳이 371이고, 얼마나 떴는지는 상대의 자리(sim/opponent.ts의 Arc)가 정한다
  lizard_L_pounce_02: { feet: 371, head: { x: 140, y: 108 } },
  lizard_L_pounce_03: ground(130, 244),
  lizard_L_roar_01: ground(150, 134),
  lizard_L_tailswipe_01: ground(),
  lizard_L_tailswipe_02: ground(),
  lizard_L_tailswipe_03: ground(),
} satisfies Record<string, Foe1Frame>;

export type Foe1FrameName = keyof typeof FOE1_FRAMES;

/** 그림에서 잰 자리(px). idle 장의 머리 가시 끝에서 발까지가 몸의 키이고, centerX가 판정 상자의 가운데다 */
export const FOE1_PICTURE = { width: 800, height: 480, bodyHeight: 285, centerX: 265 };

export interface Foe1Pose {
  frame: Foe1FrameName;
  /** 토리에게 등을 돌렸는지. 꼬리로 치는 동안이다(Opponent.tailFirst) */
  turned: boolean;
  /** 가로와 세로로 늘이는 배율. 발밑이 그대로다 */
  sx: number;
  sy: number;
  /** 발밑 가운데를 축으로 도는 각(rad). 코가 내려가는 쪽이 양수다 */
  tilt: number;
  /** 바라보는 쪽으로 옮겨 그리는 거리(m) */
  shift: number;
}

/** 자세를 정할 때 보는 것. sim/opponent.ts의 Opponent에서 읽는다 */
export interface Foe1State {
  phase: FoePhase;
  /** 이 단계에 들어선 뒤 지난 시간(초) */
  elapsed: number;
  /** 예고하거나 치거나 쉬는 공격의 묶음 이름(config/opponents.ts) */
  attack: string | null;
  windupSeconds: number;
  /** 몇째 타인지(0부터) */
  strike: number;
  /** 뛰는 곡선 위에서 지난 몫(0~1). 뛰는 중이 아니면 null이다 */
  progress: number | null;
  /** 바라보는 쪽으로 걷는 빠르기(m/s)와 지금까지 걸은 거리(m). 물러나면 줄어든다 */
  speed: number;
  travelled: number;
  time: number;
}

/** 장을 넘기는 시간(초). 설계 문서의 값이다 */
const SECONDS = { idle: 0.4, gallop: 0.08, swipe: 0.08, land: 0.26, turnBack: 0.1 };
/** 여섯 장이 한 바퀴 도는 동안 걷는 거리(m). 그림의 발이 땅에서 미끄러져 보이지 않게, 디딘 발이 뒤로 가는 거리에서 쟀다 */
const STRIDE = 0.8;
/** 이보다 느리면 서 있는 그림이다(m/s) */
const WALKING = 0.25;

const WALK: readonly Foe1FrameName[] = ['lizard_01', 'lizard_02', 'lizard_03', 'lizard_04', 'lizard_05', 'lizard_06'];
const IDLE: readonly Foe1FrameName[] = ['lizard_L_idle_01', 'lizard_L_idle_02'];
const GALLOP: readonly Foe1FrameName[] = ['lizard_L_charge_01', 'lizard_L_charge_02'];

const wave = (time: number, hz: number, offset = 0): number => Math.sin((time * hz + offset) * Math.PI * 2);
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const smooth = (from: number, to: number, value: number): number => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const turnOf = (frames: readonly Foe1FrameName[], seconds: number, time: number): Foe1FrameName => frames[Math.floor(time / seconds) % frames.length];
const pose = (frame: Foe1FrameName, rest: Partial<Foe1Pose> = {}): Foe1Pose => ({ frame, turned: false, sx: 1, sy: 1, tilt: 0, shift: 0, ...rest });

/** 꼬리로 세 번 치는 동안 꼬리가 있는 쪽. 짝수째는 뒤로 뻗은 꼬리를 위로 휘두르고, 홀수째는 위로 감긴 꼬리를 내려친다(설계 문서의 좌 → 우 → 좌) */
const swipeFrom = (strike: number): Foe1FrameName => (strike % 2 === 0 ? 'lizard_L_tailswipe_01' : 'lizard_L_tailswipe_03');
const swipeTo = (strike: number): Foe1FrameName => swipeFrom(strike + 1);

export function foe1Pose(state: Foe1State): Foe1Pose {
  const { phase, attack, elapsed, strike, time } = state;
  const idle = turnOf(IDLE, SECONDS.idle, time);
  const ready = clamp01(elapsed / Math.max(state.windupSeconds, 1e-3));
  const quiver = 0.012 * wave(time, 13) * ready;
  switch (phase) {
    case 'windup':
      // 몸통 박치기는 앞발을 낮추고 몸을 뒤로 당긴다. 돌아서 다시 올 때(2페이즈)는 예고가 짧아 다 당긴 장부터 보인다
      if (attack === 'foe1Dash') {
        const frame = ready < 0.5 && strike === 0 ? 'lizard_L_charge_windup_01' : 'lizard_L_charge_windup_02';
        return pose(frame, { sx: 1 - 0.03 * ready, sy: 1 - 0.04 * ready + quiver, shift: -0.2 * smooth(0, 1, ready) });
      }
      // 꼬리 후려치기는 등을 돌려 꼬리를 토리 쪽에 둔다
      if (attack === 'foe1Shove') return pose(swipeFrom(strike), { turned: true, sy: 1 - 0.05 * ready + quiver, tilt: 0.04 * ready });
      // 뛰어내리기는 뛰기 전에 깊이 웅크린다. 뒤로 뛰기는 짧게 움츠리기만 한다
      if (attack === 'foe1Slam') return pose('lizard_L_pounce_01', { sx: 1 + 0.05 * ready, sy: 1 - 0.16 * ready + quiver });
      return pose('lizard_L_pounce_01', { sy: 1 - 0.07 * ready });
    case 'attack': {
      if (attack === 'foe1Dash') return pose(turnOf(GALLOP, SECONDS.gallop, elapsed));
      if (attack === 'foe1Shove') return pose(elapsed < SECONDS.swipe ? 'lizard_L_tailswipe_02' : swipeTo(strike), { turned: true });
      const through = state.progress ?? 1;
      // 오를 때는 코를 들고, 꼭대기를 지나 떨어지며 코를 숙인다
      if (attack === 'foe1Slam') return pose('lizard_L_pounce_02', { tilt: -0.2 + 0.46 * smooth(0.3, 0.95, through), sx: 1.02 });
      return pose(through < 0.12 ? 'lizard_L_pounce_01' : 'lizard_L_pounce_02', { tilt: -0.16 + 0.18 * smooth(0.5, 1, through) });
    }
    // 공격 뒤의 쉬는 틈. 숨을 몰아쉰다. 뛰어내린 뒤에는 앞발로 땅을 짚은 장에서 일어나고, 꼬리로 친 뒤에는 잠깐 뒤에 돌아선다
    case 'recover': {
      if (attack === 'foe1Slam' && elapsed < SECONDS.land) return pose('lizard_L_pounce_03', { sy: 1 - 0.16 * (1 - smooth(0, SECONDS.land, elapsed)), sx: 1.03 });
      if (attack === 'foe1Shove' && elapsed < SECONDS.turnBack) return pose(swipeTo(strike), { turned: true });
      return pose(idle, { sy: 0.93 + 0.025 * wave(time, 1.6), tilt: 0.03 });
    }
    // 벽에 코를 박고 굳었다. 부딪힌 순간 짧게 찌그러졌다가 어질어질 흔들린다
    case 'stunned': {
      const crash = 1 - smooth(0, 0.16, elapsed);
      return pose('lizard_L_hurt_01', { sx: 1 - 0.14 * crash, sy: 0.95 + 0.08 * crash, tilt: 0.03 * wave(time, 0.9), shift: 0.02 * wave(time, 0.9, 0.25) });
    }
    case 'stagger':
      return pose('lizard_L_hurt_01', { shift: -0.1 * (1 - smooth(0, 0.3, elapsed)), tilt: -0.05 });
    case 'roar':
      return pose('lizard_L_roar_01', { sy: 1 + 0.015 * wave(time, 14), shift: 0.02 * wave(time, 14, 0.25), tilt: -0.04 });
    // 쓰러지면 맞은 쪽으로 움찔한 뒤 눈을 감은 채 배를 깔고 주저앉는다
    case 'defeated': {
      const sink = smooth(0.12, 0.55, elapsed);
      return pose('lizard_L_hurt_01', { sy: 1 - 0.28 * sink, sx: 1 + 0.04 * sink, tilt: -0.1 * (1 - sink) * smooth(0, 0.1, elapsed) });
    }
    default: {
      if (Math.abs(state.speed) < WALKING) return pose(idle);
      const at = Math.floor((state.travelled / STRIDE) * WALK.length);
      return pose(WALK[((at % WALK.length) + WALK.length) % WALK.length]);
    }
  }
}
