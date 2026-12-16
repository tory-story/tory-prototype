import { MACHINE, onMachine } from './arenaLook';

/**
 * 보스전 결투장에 들어서는 장면의 모습(2026-12-16). 순서와 시간은 config/defaults.ts의 entrance(튜닝 패널의 보스전 들어서기)가,
 * 그리기는 view/entranceView.ts가 정한다. 숫자는 모두 자리값이다.
 *
 * 벽과 천장과 바닥은 개발 담당이 제미나이로 뽑은 그림 한 장이다(src/assets/arena-entrance/README.md). 그려진 창, 등, 문의 자리를 재서
 * 그 위에 흔들리는 빛과 먼지, 걷는 토리를 얹는다. 빛과 어두운 둘레가 볼 곳을 정하고, 장면은 화면이 빛으로 다 덮였을 때 바뀐다.
 *
 * 자리와 크기는 높이 720px 화면에서 잰 px이고, 벽 그림의 왼쪽 위가 (0, 0)이다. 창이 다르면 높이의 비율만큼 키운다.
 */
export const PASSAGE = {
  /** 벽 그림. 높이를 720px에 맞추면 폭이 1680px이다 */
  wall: { key: 'arena-entrance/wall.jpg', width: 1680 },
  /**
   * 그림의 원근. 벽은 ceiling과 floor 사이이고, 그 위의 천장과 아래의 바닥은 화면 쪽으로 다가온다. 카메라가 벽에 대해 1만큼 옮기면
   * 화면의 위 끝은 top, 아래 끝은 bottom만큼 움직인다(지평선이 350px일 때의 비율). center는 이 그림을 정면에서 보는 카메라의 자리다.
   */
  room: { ceiling: 126, floor: 584, top: 1.56, bottom: 1.58, center: 840 },
  /** 토리의 발이 닿는 줄. 등의 붉은빛이 떨어진 자리를 밟고 지나간다 */
  ground: 636,
  /** 토리가 걷는 처음과 끝의 x, 화면에서 토리가 서는 처음과 끝의 자리(화면 폭에 대한 비율). 끝에서는 문 앞에 검게 선다 */
  walk: { from: 320, to: 1060, screenFrom: 0.2, screenTo: 0.57 },
  /** 한 화면에 담는 벽의 가장 넓은 폭. 옆으로 더 긴 창에서는 그림이 모자라지 않게 더 다가간다 */
  widest: 1400,
  /** 토리 그림의 폭, 1초에 넘기는 걷기 장 수, 걷기 그림 네 장마다 발이 닿는 줄(그림 높이에 대한 비율, 2026-12-16에 잼) */
  tori: { width: 270, fps: 8, feet: [0.9035, 0.9129, 0.9176, 0.9271] },
  /** 벽에 뚫린 밝은 문. 가운데 x, 빛이 번지는 가운데의 y */
  exit: { x: 1078, y: 380 },
  /**
   * 쇠창살 창의 가운데 x와 y. 결투장의 거대한 기계 쪽에서 무언가 창밖을 지나간다. at(통로 비율)에 그 창의 빛이 가려졌다가, lag 뒤에 환하게 밝아진다.
   * width는 밝아져 있는 동안이다. 관중의 그림자를 비치게 해 봤지만, 결투장 그림에 관중이 없어 다음 장면과 어긋나서 뺐다(2026-12-16)
   */
  windows: { x: [212, 544, 830], y: 340, at: [0.17, 0.36, 0.53], lag: 0.085, width: 0.06 },
  /** 붉은 등의 x와 전구의 y, 바닥에 떨어진 빛의 y */
  lamps: { x: [376, 686, 960], y: 172, pool: 628 },
  /** 화면 바로 앞을 스쳐 지나가는 것. at(통로 비율)에 화면 가운데를 지나고, 통로를 걷는 동안 speed(px)만큼 움직인다 */
  front: [
    { kind: 'chains', at: 0.15, speed: 2200 },
    { kind: 'pillar', at: 0.37, speed: 3000 },
  ],
  /** 먼지의 수와 크기(먼 것, 가까운 것) */
  dust: { count: 90, size: [2, 8] as const, drift: 14 },
  /** 카메라가 걷는 동안 다가가는 정도 */
  zoom: { from: 1.02, to: 1.2 },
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
 * 결투장의 옆문. 토리가 걷는 줄보다 back(m)만큼 위, 배경 그림의 건물 벽이 바닥에 닿는 줄에 세운다. tint는 어두운 결투장에 맞춰 누르는 색이다.
 */
export const SIDE_DOOR = { back: 0.39, tint: 0xb4c6cc } as const;

/** 배경의 등 한 무리가 켜지는 때(at)와 색, 밝히는 자리(holes: x, y, 가로와 세로 반지름), 번쩍이는 자리(lens: x, y, 크기) */
interface RevealLamp {
  at: number;
  color: number;
  holes: readonly (readonly [number, number, number, number])[];
  lens: readonly (readonly [number, number, number])[];
}

/** 기계에 달린 등의 자리(config/arenaLook.ts) */
const ON = {
  left: onMachine('left'),
  right: onMachine('right'),
  top: onMachine('top'),
  middle: onMachine('middle'),
  window: onMachine('window'),
  farLeft: onMachine('farLeft'),
  farRight: onMachine('farRight'),
};
/** 기계를 줄여 놓은 만큼 등의 크기와 밝히는 자리도 줄인다 */
const M = MACHINE.scale;

/**
 * 결투장이 드러나는 순간(view/arenaRevealView.ts, 2026-12-16). 빛이 걷히면 불이 꺼진 결투장의 거대한 기계가 보이고, 배경의 등이
 * 하나씩 켜지는 동안 카메라가 물러나 싸움터가 다 보인다. 때(at)는 드러나는 시간(entrance.fadeInSeconds)의 비율이고,
 * 자리와 반지름은 결투장 그림(gi-arena, 2248×963px)에서 잰 그림 px이다. 기계에 달린 것은 config/arenaLook.ts에서 읽는다.
 */
export const REVEAL = {
  /** 카메라가 시작하는 자리와 배율, 그 자리에 머무는 때와 싸우는 화면으로 다 물러나는 때 */
  camera: { x: ON.middle.x, y: ON.middle.y + 78 * M, zoom: 1.2 / M, holdUntil: 0.3, arriveAt: 0.94 },
  /** 불이 꺼진 결투장의 어둠(0~1)과, 등이 다 켜진 뒤 걷히기 시작하는 때 */
  dark: { alpha: 0.93, color: 0x010808, liftFrom: 0.72 },
  /** 켜지는 차례. 가운데 등 둘, 큰 등 둘, 창과 벽의 작은 등, 왼쪽 건물의 붉은 창 둘 */
  lamps: [
    { at: 0.2, color: 0xffe2b0, holes: [[ON.middle.x, ON.middle.y - 35 * M, 270 * M, 300 * M]], lens: [[ON.top.x, ON.top.y, M], [ON.middle.x, ON.middle.y, M]] },
    {
      at: 0.36,
      color: 0xffd9a0,
      holes: [[ON.left.x, ON.left.y, 330 * M, 300 * M], [ON.right.x, ON.right.y, 330 * M, 300 * M]],
      lens: [[ON.left.x, ON.left.y, 1.45 * M], [ON.right.x, ON.right.y, 1.45 * M]],
    },
    {
      at: 0.51,
      color: 0xffe6c0,
      holes: [[ON.window.x, ON.window.y + 110 * M, 900 * M, 430 * M], [ON.farLeft.x, ON.farLeft.y, 190 * M, 210 * M], [ON.farRight.x, ON.farRight.y, 190 * M, 210 * M]],
      lens: [[ON.farLeft.x, ON.farLeft.y, 0.45 * M], [ON.farRight.x, ON.farRight.y, 0.45 * M]],
    },
    { at: 0.64, color: 0xff6a58, holes: [[870, 780, 280, 190]], lens: [[833, 763, 0.55], [907, 763, 0.5]] },
    { at: 0.78, color: 0xff5a48, holes: [[707, 790, 170, 150]], lens: [[707, 790, 0.4]] },
  ] as readonly RevealLamp[],
  /** 토리가 걸어 나온 뒤 이만큼(초) 지나면 보스에게 조명이 떨어진다. 그동안과 대사 동안 둘레는 dim만큼 어둡다 */
  spot: { delay: 0.5, dim: 0.5, color: 0xd6f6ff, width: 3.4, fade: 0.8 },
  /** 흩날리는 종이 조각. 먼 것부터 가까운 것까지 세 겹의 수, 크기(m), 떨어지는 빠르기(m/s), 카메라에 대한 빠르기 */
  scraps: [
    { count: 60, size: 0.07, fall: 0.35, parallax: 0.8, alpha: 0.5, tint: 0x9fc9c0 },
    { count: 52, size: 0.17, fall: 0.62, parallax: 1, alpha: 0.75, tint: 0xd9e6d2 },
    { count: 7, size: 1.25, fall: 2.4, parallax: 1.6, alpha: 0.85, tint: 0x020606 },
  ] as const,
} as const;
