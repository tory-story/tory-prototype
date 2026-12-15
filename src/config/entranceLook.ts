/**
 * 보스전 결투장에 들어서는 장면의 모습(2026-12-16). 순서와 시간은 config/defaults.ts의 entrance(튜닝 패널의 보스전 들어서기)가,
 * 그리기는 view/entranceView.ts가 정한다. 숫자는 모두 자리값이다.
 *
 * 연출 담당의 오프닝과 타이틀의 나뭇잎에서 가져온 원리 셋을 쓴다. 앞, 가운데, 뒤의 겹이 다른 빠르기로 지나가고,
 * 빛과 어두운 둘레가 볼 곳을 정하고, 장면은 화면이 빛으로 다 덮였을 때 바뀐다.
 *
 * 자리와 크기는 높이 720px 화면에서 잰 px이다. 창이 다르면 높이의 비율만큼 키운다.
 */
export const PASSAGE = {
  /** 바닥 선의 높이 */
  floor: 588,
  /** 토리가 걷는 처음과 끝의 x(통로에서 잰 자리), 화면에서 토리가 서는 처음과 끝의 자리(화면 폭에 대한 비율) */
  walk: { from: 380, to: 1290, screenFrom: 0.27, screenTo: 0.46 },
  /** 토리 그림의 폭, 1초에 넘기는 걷기 장 수 */
  tori: { width: 330, fps: 8 },
  /** 끝의 문. 가운데 x, 폭, 윗변의 높이 */
  exit: { x: 1620, width: 320, top: 132 },
  /** 벽에 난 아치 창의 가운데 x와 폭, 붉은 등의 x */
  arches: [120, 690, 1180] as const,
  archWidth: 250,
  lamps: [405, 935, 1405] as const,
  /** 카메라에 대한 겹의 빠르기. 1이면 벽과 같다 */
  parallax: { far: 0.3, beyond: 0.93, front: 4.4 },
  /** 화면 앞을 스쳐 지나가는 검은 실루엣. 벽을 기준으로 한 자리(카메라가 at에 왔을 때 화면 가운데를 지난다)와 종류 */
  front: [
    { kind: 'cables', at: 70 },
    { kind: 'pillar', at: 210 },
    { kind: 'cables', at: 375 },
    { kind: 'beam', at: 505 },
  ] as const,
  /** 먼지의 수와 크기(먼 것, 가까운 것) */
  dust: { count: 70, size: [2, 9] as const, drift: 14 },
  /** 카메라가 걷는 동안 다가가는 정도 */
  zoom: { from: 1.02, to: 1.16 },
  /** 검은 화면에서 떠오르는 시간(통로 비율), 빛이 화면을 덮기 시작하는 때(통로 비율) */
  riseBy: 0.16,
  whiteFrom: 0.72,
  /** 빛의 색. 결투장 그림의 큰 창에서 뽑았다 */
  light: 0xd9ffe9,
  red: 0xff4a3d,
} as const;

/** 빛이 덮은 화면이 걷히는 모습. 밝아지는 동안(entrance.fadeInSeconds)의 비율로 잰다 */
export const WHITE_OUT = { clearBy: 0.2, quickClearBy: 0.8 } as const;

/**
 * 결투장이 드러나는 순간(view/arenaRevealView.ts, 2026-12-16). 빛이 걷히면 불이 꺼진 결투장의 거대한 기계가 보이고, 배경의 등이
 * 하나씩 켜지는 동안 카메라가 옆문 앞의 토리에게 내려온다. 때(at)는 드러나는 시간(entrance.fadeInSeconds)의 비율이고,
 * 자리와 반지름은 결투장 그림(gi-arena.jpg, 2248×963px)에서 잰 그림 px이다.
 */
export const REVEAL = {
  /** 카메라가 시작하는 자리와 배율, 그 자리에 머무는 때와 토리에게 다 내려오는 때 */
  camera: { x: 1390, y: 262, zoom: 1.42, holdUntil: 0.3, arriveAt: 0.94 },
  /** 불이 꺼진 결투장의 어둠(0~1)과, 등이 다 켜진 뒤 걷히기 시작하는 때 */
  dark: { alpha: 0.93, color: 0x010808, liftFrom: 0.72 },
  /** 켜지는 차례. holes는 등이 밝히는 자리(x, y, 가로와 세로 반지름), lens는 번쩍이는 자리다 */
  lamps: [
    { at: 0.2, color: 0xffe2b0, holes: [[1390, 190, 250, 300]], lens: [[1390, 175, 1], [1388, 265, 0.8]] },
    { at: 0.36, color: 0xffd9a0, holes: [[1105, 370, 300, 280], [1680, 370, 300, 280]], lens: [[1100, 365, 1.35], [1684, 365, 1.35]] },
    { at: 0.51, color: 0x9fdcff, holes: [[1725, 190, 240, 330], [2080, 260, 200, 260], [1390, 620, 620, 260]], lens: [[1727, 72, 0.6], [2080, 150, 0.5]] },
    { at: 0.64, color: 0xff6a58, holes: [[300, 450, 210, 240], [672, 450, 230, 260], [385, 90, 190, 170]], lens: [[300, 376, 0.8], [670, 376, 0.8], [385, 80, 1]] },
    { at: 0.78, color: 0xff5a48, holes: [[700, 810, 420, 190], [1300, 800, 330, 170], [118, 780, 160, 200]], lens: [[630, 785, 0.7], [1300, 780, 0.6], [118, 705, 0.7]] },
  ] as const,
  /** 토리가 걸어 나온 뒤 이만큼(초) 지나면 보스에게 조명이 떨어진다. 그동안과 대사 동안 둘레는 dim만큼 어둡다 */
  spot: { delay: 0.5, dim: 0.5, color: 0xd6f6ff, width: 3.4, fade: 0.8 },
  /** 흩날리는 종이 조각. 먼 것부터 가까운 것까지 세 겹의 수, 크기(m), 떨어지는 빠르기(m/s), 카메라에 대한 빠르기 */
  scraps: [
    { count: 34, size: 0.05, fall: 0.35, parallax: 0.8, alpha: 0.5, tint: 0x9fc9c0 },
    { count: 30, size: 0.13, fall: 0.62, parallax: 1, alpha: 0.75, tint: 0xd9e6d2 },
    { count: 5, size: 0.95, fall: 2.1, parallax: 1.6, alpha: 0.85, tint: 0x020606 },
  ] as const,
} as const;
