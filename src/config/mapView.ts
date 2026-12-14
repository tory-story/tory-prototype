/**
 * 개발자용 전체 맵 보기와 순간이동(2026-12-05 사용자 요청). 디버그 키가 켜져 있을 때(주소의 ?debug=1) M으로 연다.
 * 게임 규칙이 아니라 확인 도구의 값이라 튜닝 패널과 공유 링크에는 넣지 않는다(config/title.ts와 같다).
 * 화면 px 값은 캔버스 높이 720px 기준이고, 캔버스 높이가 다르면 같은 비율로 맞춘다(view/mapScene.ts의 unit).
 */
export const MAP_VIEW = {
  /** 화면 px 값의 기준 캔버스 높이 */
  baseHeight: 720,
  /** 처음 열 때 전체가 들어오게 축소하고, 가장자리에 화면 폭의 이 비율만큼 여백을 둔다 */
  marginRatio: 0.05,
  /** 가장 크게 확대하는 배율. 게임 화면 배율(1m가 PPM px)의 몇 배인지 */
  maxZoomOfGame: 2,
  /** 휠 한 칸에 배율을 곱하는 값 */
  wheelStep: 1.2,
  /** 왼쪽 단추를 누른 채 이만큼(px) 넘게 움직이면 화면을 옮기고, 떼어도 순간이동하지 않는다 */
  dragThreshold: 5,
  /** 따로 좌표를 쓰는 방(방 4)을 첫 방 아래에 놓는 간격(m) */
  roomGap: 6,
  /** 선 굵기와 점 크기와 글자 크기(px). 배율이 바뀌어도 화면에서 같은 크기다. */
  lineWidth: 2,
  frameWidth: 2,
  labelSize: 14,
  readoutSize: 14,
  hintSize: 14,
  toriDot: 12,
  previewDot: 10,
  markerSize: 10,
  /** 땅에 놓인 무기 그림의 높이(px). 받은 무기 그림이 있는 무기만 그림을 띄운다(view/weaponArt.ts) */
  weaponIcon: 26,
  /** 장면 번호 이름표의 글자 크기(px)와, 누를 수 있는 범위를 글자 둘레로 넓히는 폭(px) */
  sceneLabelSize: 18,
  sceneLabelPad: 6,
  arrowHead: 8,
  /** 끊기는 선의 양쪽에서 이만큼(m) 떨어진 자리의 땅을 재어 이어진 곳을 찾는다 */
  cutProbe: 1,
  /**
   * 설 자리를 찾는 몸의 치수(자리값). 폭과 높이는 토리의 디디는 길이(torso.footprint)와 서 있는 높이에서 정하고,
   * 그 위로 headroom만큼 더 비어 있어야 선다. 발밑은 걸어 오르는 턱(torso.stepHeight)에 비탈 기울기(slopeTan, 45도)만큼 더 높아도 된다.
   * 처음 고른 x에 몸이 들어가지 않으면(벽 옆) 같은 땅 위에서 nudgeStep씩 nudge까지 옆으로 옮겨 본다.
   */
  stand: { headroom: 0.15, slopeTan: 1, nudge: 0.6, nudgeStep: 0.05, sameGround: 0.5 },
  /**
   * 플레이어 지도(PLAN 2.10). 토리의 몸통에서 가로 seenX, 세로 seenY(m) 안에 들어온 잠긴 문과 가시덤불을 지도에 적는다.
   * 게임 화면(19.2m x 10.8m)의 반쯤이다. markWidth는 지도에 그리는 문과 덤불의 폭(px)이다.
   */
  player: { seenX: 9.6, seenY: 5.4, markWidth: 8 },
  /** 색. 배경 그림 위에서도 보이게 밝은 색을 쓴다. */
  colors: {
    background: 0x101316,
    terrain: 0x7cf0ff,
    temporary: 0xffa040,
    frame: 0xffffff,
    roomFrame: 0x8b97a5,
    cut: 0xff5cf0,
    link: 0x7cff8a,
    deadEnd: 0xff4040,
    tori: 0x5cff7a,
    spawn: 0xffe066,
    checkpoint: 0xff9f43,
    scene: 0x9fd8ff,
    weapon: 0xb48cff,
    preview: 0xffffff,
    lockedDoor: 0xf2c14e,
    thorn: 0xff6a3d,
    /** 리프트(새 계획 7.4). 오르내리는 길을 세로선으로, 두 멈추는 자리를 가로 막대로 그린다 */
    lift: 0xd9e3de,
  },
} as const;
