/**
 * 폐품공장 입구 철문(#3)의 모습(2026-12-16). 플레이테스트에서 공격해야 부서지는 문이라는 느낌이 없다는 말이 나와, 치기 전부터 헐거워 보이고
 * 맞을 때마다 부서져 가다가 마지막 타에 두 문짝이 안쪽으로 쓰러지게 했다. 치는 횟수는 방 데이터(rooms/giSection.ts)가 정한다.
 * 계산은 view/factoryGatePose.ts, 그리기는 view/factoryGateView.ts가 한다. 숫자는 모두 자리값이다.
 *
 * 자리는 문틀 그림(assets/props/factory-gate.png)의 왼쪽 위에서 잰 px이고, 그림은 문의 키에 맞춰 줄인다.
 */
export const FACTORY_GATE = {
  size: { width: 470, height: 823 },
  /** 문짝이 들어가는 자리. 두 문짝은 바깥 아래 모서리에 매달려 있다 */
  opening: { left: 144, right: 334, top: 216, bottom: 800 },
  /** 두 문짝을 가로지르는 빗장의 가운데와 두께의 반 */
  bar: { x: 239, y: 560, half: 26 },
  /** 꺼진 자물쇠 표시를 덮는 자리. 켜져 있으면 열쇠를 찾아야 하는 문으로 읽힌다 */
  lockOff: { x: 362, y: 574 },
  /**
   * 깎인 체력이 4분의 0, 1, 2, 3일 때의 모습. open은 문짝이 안쪽으로 밀린 몫(문짝 폭에 대한 비율), lean은 문짝이 기운 각(도),
   * tilt는 빗장이 기운 각(도), drop은 빗장이 처진 길이(px)다.
   */
  steps: [
    { open: 0.03, lean: 0, tilt: 2, drop: 0 },
    { open: 0.1, lean: 0.4, tilt: 9, drop: 4 },
    { open: 0.18, lean: 0.8, tilt: -13, drop: 12 },
    { open: 0.29, lean: 1.3, tilt: 27, drop: 26 },
  ],
  /** 오른쪽 문짝이 덜 밀리는 비율. 둘이 똑같이 밀리면 여는 문처럼 보인다 */
  rightShare: 0.7,
  /** 맞은 뒤 다음 모습으로 옮겨 가는 시간(초)과 지나쳤다 돌아오는 정도 */
  settleSeconds: 0.2,
  overshoot: 2.2,
  /** 맞은 동안 떨리는 폭(m)과 밝아지는 정도(색의 한 채널) */
  shake: 0.05,
  flash: 0x48,
  /** 쓰러지는 문짝. 늦게 쓰러지는 쪽의 차이(초), 쓰러지는 시간(초), 누웠을 때 보이는 키의 비율, 그때의 밝기 */
  fall: { lag: 0.09, seconds: 0.42, flat: 0.055, shade: 0.5 },
  /** 튕겨 나간 빗장의 처음 빠르기(m/s)와 도는 빠르기(라디안/초) */
  barFly: { vx: 2.1, vy: -4.2, spin: 7.5, gravity: 14, bounce: 0.35 },
  /**
   * 문틈으로 새는 빛. 공장 안의 안개 색이다. 주황은 경고와 임시 땅에만 쓴다(PLAN 5절).
   * half는 빛이 번지는 폭의 반(px), upper는 위 끝의 세기(아래 끝에 대한 비율), spill은 문짝 앞으로 번지는 세기다. 부서진 뒤에는 faded초 동안 꺼진다.
   * 남겨 두면 빈 문이 유리관처럼 보인다.
   */
  light: { color: 0xb9d8c4, half: 80, alpha: 0.62, upper: 0.2, spillHalf: 22, spill: 0.14, faded: 1.2 },
  /** 맞을 때와 부서질 때 튀는 불꽃과 쇳조각의 수. 불꽃은 seconds초 안에 꺼진다 */
  sparks: { hit: 12, broken: 30, seconds: 0.45, color: 0xfff2cf },
  flakes: { hit: 3, broken: 14, seconds: 1.5, colors: [0x46564b, 0x5f5a41, 0x2f3b35] },
  /** 문짝이 바닥에 닿을 때 이는 먼지 */
  dust: { count: 12, seconds: 0.9, color: 0x93a398, alpha: 0.28 },
  /** 화면 흔들림 */
  shakeHit: { ms: 90, intensity: 0.003 },
  shakeBreak: { ms: 420, intensity: 0.014 },
} as const;
