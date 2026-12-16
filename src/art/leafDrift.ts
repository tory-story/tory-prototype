/**
 * 마을 바깥길(#1, #2)에 날리는 나뭇잎의 자리 계산(2026-12-17 개발 담당). 그리기는 view/villageLeaves.ts가 한다.
 * 타이틀의 잎(ui/titleLeaves.ts)과 같은 움직임이지만, 카메라가 움직이면 맵과 함께 지나가야 해서 잎마다 카메라를 따라가는 비율을 둔다.
 * 잎 하나는 폭 span인 띠를 왼쪽에서 오른쪽으로 돌고, 한 바퀴를 돌 때마다 높이와 크기와 돌아가는 빠르기를 새로 고른다.
 * 자리를 쌓아 두지 않고 흘러간 거리와 카메라 자리에서 바로 구하므로, 순간이동이나 회귀로 카메라가 멀리 옮겨져도 잎이 몰리거나 비지 않는다.
 */

/** 잎이 날리는 층. back은 맵 그림(큰 나무와 땅) 뒤, middle은 맵 그림과 토리 사이, front는 토리 앞이다 */
export type LeafLayer = 'back' | 'middle' | 'front';

export interface LeafLook {
  /** 화면 왼쪽 위에서 잰 자리(px, 당기지 않은 화면) */
  x: number;
  y: number;
  /** 잎의 긴 변이 기준 크기의 몇 배인지 */
  size: number;
  rotation: number;
  /** 뒤집히며 납작해진 정도(-1~1). 0.2보다 얇아지지 않는다 */
  flat: number;
  /** 0~1 */
  alpha: number;
}

/** 층마다 카메라를 따라가는 비율, 바람에 실려 가는 빠르기의 배수, 크기의 배수 */
const LAYERS: Record<LeafLayer, { follow: number; wind: number; size: readonly [number, number]; alpha: number }> = {
  back: { follow: 0.8, wind: 0.7, size: [0.6, 0.9], alpha: 0.7 },
  middle: { follow: 1, wind: 1, size: [0.85, 1.25], alpha: 1 },
  front: { follow: 1.35, wind: 1.5, size: [1.9, 2.4], alpha: 0.9 },
};

/** 띠가 화면 양옆으로 나가는 폭(화면 폭에 대한 비율). 잎이 화면 밖에서 높이를 바꾸게 한다 */
const MARGIN = 0.08;
/** 잎이 나는 높이(화면 높이에 대한 비율). 아래쪽 fade부터 bottom까지 옅어져, 땅 위를 미끄러지는 잎이 보이지 않게 한다 */
const BAND = { top: -0.1, fade: 0.55, bottom: 0.74 };

const wrap = (value: number, span: number): number => ((value % span) + span) % span;

/** 0 이상 1 미만의 정해진 난수 */
function noise(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** 바람의 세기(1이 보통). 타이틀의 잎과 같은 박자로 세졌다 약해진다 */
export const gustAt = (time: number): number => 1 + 0.35 * Math.sin(time * 0.45) + 0.15 * Math.sin(time * 1.7);

/**
 * 잎 하나의 모습. travelled는 바람에 실려 온 거리(px), time은 흘러간 시간(초), scroll은 카메라의 왼쪽 위(px), view는 화면 크기(px)다.
 * slot은 같은 층의 잎 count장 가운데 몇째인지, gap은 같은 층의 잎이 도는 띠의 폭이 화면 폭의 몇 배인지다.
 */
export function leafLook(
  layer: LeafLayer,
  slot: number,
  count: number,
  gap: number,
  travelled: number,
  time: number,
  scroll: { x: number; y: number },
  view: { width: number; height: number },
): LeafLook {
  const { follow, wind, size, alpha } = LAYERS[layer];
  const id = slot + (layer === 'back' ? 0 : layer === 'middle' ? 100 : 200);
  const span = view.width * Math.max(gap, 1 + MARGIN * 2);
  const along = ((slot + noise(id, 1)) / count) * span + travelled * wind - scroll.x * follow;
  const lap = Math.floor(along / span);
  const x = wrap(along, span) - view.width * MARGIN;

  const phase = noise(id, lap + 2) * Math.PI * 2;
  const turn = 0.5 + noise(id, lap + 3.3) * 0.9;
  const spin = (noise(id, lap + 4.7) < 0.5 ? -1 : 1) * (0.25 + noise(id, lap + 5.9) * 0.5);
  const tall = (BAND.bottom - BAND.top) * view.height;
  const bob = Math.sin(time * (0.7 + turn * 0.3) + phase) * 0.022 * view.height;
  // 조금씩 내려앉는다. 카메라가 위아래로 움직이면 맵과 함께 지나간다
  const down = noise(id, lap + 7.1) * tall + time * 0.006 * view.height - scroll.y * follow;
  const y = BAND.top * view.height + wrap(down, tall);
  const low = (y / view.height - BAND.fade) / (BAND.bottom - BAND.fade);

  const turning = Math.cos(time * turn + phase);
  return {
    x,
    y: y + bob,
    size: size[0] + (size[1] - size[0]) * noise(id, lap + 8.3),
    rotation: phase + time * spin + Math.sin(time * 1.3 + phase) * 0.35,
    flat: Math.sign(turning || 1) * Math.max(0.2, Math.abs(turning)),
    alpha: alpha * Math.min(1, Math.max(0, 1 - low)),
  };
}
