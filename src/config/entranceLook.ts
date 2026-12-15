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
export const WHITE_OUT = { clearBy: 0.75 } as const;
