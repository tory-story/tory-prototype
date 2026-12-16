import type { WeaponId } from './weapons';

/** 무기가 쇠갈고리에 걸리는 점(무기 가운데에서 m, x는 오른쪽, y는 아래)과 걸린 채 기운 각도(rad). 스프레이는 손잡이 고리로 걸려 조금 기운다. 독니는 빈 밑동의 왼쪽 테두리로 걸려 무게 중심이 갈고리 바로 아래에 온다 */
export const WEAPON_GRIP: Record<WeaponId, { x: number; y: number; turn: number }> = {
  hidden: { x: -0.083, y: -0.18, turn: 0.33 },
  heavy: { x: -0.09, y: -0.075, turn: 0.38 },
  quick: { x: 0, y: -0.17, turn: 0 },
  cutter: { x: 0.005, y: -0.085, turn: 0.12 },
};

/**
 * 보스전 접수(무기 맡기기)와 결투장 문의 모습(2026-12-16, view/receptionView.ts). 건네고 걸리고 열리는 때는 sim/simulation.ts가 정하고,
 * 여기는 보이는 것만 둔다. 길이는 m, 시간은 초다. 자리는 진행자의 발밑에서 잰다(x는 오른쪽, up은 위). 숫자는 모두 자리값이다.
 */
export const RECEPTION = {
  /** 진행자에게서 카메라 가운데가 이만큼(m) 넘게 떨어지면 그리지 않는다 */
  near: 15,
  /** 무기가 토리에게서 거치대로 날아가는 시간, 포물선의 높이, 도는 바퀴 수, 뒤에 남는 빛의 수 */
  flight: { seconds: 0.46, arc: 0.85, turns: 2, trail: 7 },
  /** 걸린 뒤 쇠갈고리와 무기가 함께 흔들리는 크기(rad), 빠르기, 잦아드는 빠르기. others는 다른 칸의 빈 갈고리가 따라 떨리는 크기다 */
  swing: { angle: 0.8, speed: 11, damp: 2.3, others: 0.16 },
  /** 걸릴 때 튀는 먼지와 화면 흔들림 */
  dust: { count: 12, seconds: 0.8 },
  shake: { ms: 70, intensity: 0.0016 },
  /** 그림을 누르는 색. 받은 그림은 밝은 데서 그린 것이라 어두운 접수에 맞게 낮추고, 등의 빛은 그 위에 얹는다 */
  tint: { rack: 0xb9b0a8, hook: 0xc8c0b8, store: 0x8a8886, gate: 0x9fa8a6, chain: 0x6f7472, lamp: 0xffffff },
  /** 칸의 등. 쇠갈고리 위 쇠판의 위쪽 못에서 빛난다. 갈고리가 달린 자리에서 위로 잰 높이 */
  lampUp: { rack: 0.107, store: 0.07 },
  /** 천장에서 내려온 흔들리는 등. 빛은 이 등에서 바닥까지 떨어진다. kick은 무기가 걸리거나 문이 덜컥할 때 밀리는 빠르기(rad/s), max는 그 끝이다 */
  lamp: { x: -0.85, up: 3.2, cord: 3.4, width: 3.1, color: 0xffc48a, alpha: 0.4, sway: 0.03, kick: 0.26, max: 0.36 },
  /** 접수 둘레의 어둠과, 문이 닫혀 있는 동안 문 너머를 덮는 어둠 */
  dark: { around: 0.5, beyond: 0.64 },
  motes: 34,
  /** 문: 덜컥 걸리는 때와 그 높이, 들어 올리기 시작하는 때와 걸리는 시간, 다 올랐을 때 바닥에서 문 아래 끝까지 */
  gate: { jolt: 0.12, joltLift: 0.1, liftFrom: 0.42, seconds: 1.7, up: 3.35, light: 0xd9ffe9, shake: { ms: 160, intensity: 0.003 } },
} as const;
