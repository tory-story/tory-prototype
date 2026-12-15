/**
 * 보스전 접수(무기 맡기기)와 결투장 문의 모습(2026-12-16, view/receptionView.ts). 건네고 걸리고 열리는 때는 sim/simulation.ts가 정하고,
 * 여기는 보이는 것만 둔다. 길이는 m, 시간은 초다. 자리는 진행자의 발밑에서 잰다(x는 오른쪽, up은 위). 숫자는 모두 자리값이다.
 */
export const RECEPTION = {
  /** 진행자에게서 카메라 가운데가 이만큼(m) 넘게 떨어지면 그리지 않는다 */
  near: 15,
  /** 무기가 토리에게서 거치대로 날아가는 시간, 포물선의 높이, 도는 바퀴 수, 뒤에 남는 빛의 수 */
  flight: { seconds: 0.46, arc: 0.85, turns: 2, trail: 7 },
  /** 걸린 뒤의 흔들림: 처음 기울기(rad), 흔들리는 빠르기, 잦아드는 빠르기. 무기의 가운데는 고리에서 hook만큼 아래다 */
  swing: { angle: 0.75, speed: 13, damp: 2.7, hook: 0.3 },
  /** 걸릴 때 튀는 먼지와 화면 흔들림 */
  dust: { count: 12, seconds: 0.8 },
  shake: { ms: 70, intensity: 0.0016 },
  /** 거치대: 기둥의 높이와 굵기, 칸 바깥의 여유, 칸의 등이 가로대에서 올라간 높이 */
  rack: { height: 1.05, post: 0.1, margin: 0.26, lampUp: 0.11 },
  /** 보관 걸이의 판 두께와 바깥 여유 */
  store: { board: 0.15, margin: 0.22 },
  /** 천장에서 내려온 흔들리는 등. 빛은 이 등에서 바닥까지 떨어진다. kick은 무기가 걸리거나 문이 덜컥할 때 밀리는 정도다 */
  lamp: { x: -0.85, up: 3.2, cord: 3.4, width: 3.1, color: 0xffc48a, alpha: 0.4, sway: 0.035, kick: 0.16 },
  /** 접수 둘레의 어둠과, 문이 닫혀 있는 동안 문 너머를 덮는 어둠 */
  dark: { around: 0.5, beyond: 0.64 },
  motes: 34,
  /** 문: 그림의 폭, 덜컥 걸리는 때와 그 높이, 들어 올리기 시작하는 때와 걸리는 시간, 다 올랐을 때 바닥에서 문 아래 끝까지 */
  gate: { width: 0.46, jolt: 0.12, joltLift: 0.1, liftFrom: 0.42, seconds: 1.7, up: 3.35, light: 0xd9ffe9, shake: { ms: 160, intensity: 0.003 } },
} as const;
