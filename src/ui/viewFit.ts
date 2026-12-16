import { VIEW_FIT, VIEW_HEIGHT, VIEW_WIDTH } from '../config/defaults';

/** 창의 왼쪽 위에서 잰 네모(화면 px) */
export interface FrameRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 창 크기에 맞춘 게임 화면 */
export interface ViewFit {
  /** 게임 화면이 창에 놓이는 네모. 비율이 VIEW_FIT의 범위 안이면 창 전체다 */
  frame: FrameRect;
  /** 게임이 그리는 화면 크기(게임 px). frame과 비율이 같다(1px 안으로 반올림) */
  view: { width: number; height: number };
}

/** 왼쪽 위의 꼬리와 체력 그림을 이 배율보다 작게 그리지 않는다. 작은 창에서도 2026-12-16 전의 고정 크기(폭 247px)를 지킨다 */
const HUD_MIN_SCALE = 0.72;

/**
 * 왼쪽 위의 꼬리와 체력 그림을 키우는 배율(CSS px / 게임 px). 게임 화면과 같은 배율이라 창이 커지면 같이 커진다(2026-12-16 사용자 결정).
 * 예전에는 크기가 고정이라 1920×1080에서 체력 막대가 화면 폭의 8%뿐이었다.
 */
export function hudScale({ frame, view }: ViewFit): number {
  return Math.max(HUD_MIN_SCALE, frame.height / view.height);
}

/**
 * 게임 화면이 창을 꽉 채우게 한다(2026-12-15 사용자 지시). 예전에는 16:9로 묶어서(Phaser의 Scale.FIT) 브라우저 창에서는 좌우에 띠가 생겼고,
 * 창의 왼쪽 위에 붙인 꼬리와 체력 그림이 그 띠 위로 나가 게임 화면과 어긋났다(known-issues 153번).
 *
 * 그림을 늘이거나 자르지 않고 보이는 범위를 바꾼다.
 * - 16:9보다 넓은 창: 높이 720은 그대로 두고 옆을 더 보여 준다.
 * - 16:9보다 세로가 긴 창: 폭 1280은 그대로 두고 위를 더 보여 준다. 바닥 선은 화면 아래에서 1.0m 그대로다(view/camera.ts).
 *   높이가 VIEW_FIT.maxHeight에 닿으면 더 늘리지 않고 폭을 줄인다. 더 높이면 싸우는 동안 화면 위에 감춰 둔 것이 보인다.
 * 비율이 VIEW_FIT의 범위를 넘는 창에서만 범위 끝의 비율로 그리고, 남는 쪽을 둘로 나눠 비워 둔다.
 */
export function fitView(windowWidth: number, windowHeight: number): ViewFit {
  const [w, h] = [Math.max(1, windowWidth), Math.max(1, windowHeight)];
  const aspect = Math.min(VIEW_FIT.maxAspect, Math.max(VIEW_FIT.minAspect, w / h));
  const width = Math.min(w, h * aspect);
  const height = Math.min(h, w / aspect);
  const viewHeight = Math.min(VIEW_FIT.maxHeight, Math.max(VIEW_HEIGHT, VIEW_WIDTH / aspect));
  return {
    frame: { x: Math.floor((w - width) / 2), y: Math.floor((h - height) / 2), width, height },
    view: { width: Math.round(viewHeight * aspect), height: Math.round(viewHeight) },
  };
}
