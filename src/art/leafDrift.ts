/**
 * 마을 바깥길(#1, #2)에 날리는 나뭇잎의 자리 계산(2026-12-17 개발 담당). 그리기는 view/villageLeaves.ts가 한다.
 * 타이틀의 잎(ui/titleLeaves.ts)과 같은 움직임이지만, 카메라가 움직이면 맵과 함께 지나가야 해서 잎마다 카메라를 따라가는 비율을 둔다.
 * 잎은 공중에서 떠올라 바람에 실려 가다가 화면을 다 건너기 전에 옅어져 사라지고, 다른 자리에서 다시 떠오른다. 화면 끝까지 날아가면
 * 이상해 보인다는 개발 담당의 지적으로 수명을 두었다(2026-12-17).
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

/** 층마다 카메라를 따라가는 비율, 바람에 실려 가는 빠르기의 배수, 크기의 배수. 뒤의 두 층은 설정의 size, front는 frontSize에 곱한다 */
const LAYERS: Record<LeafLayer, { follow: number; wind: number; size: readonly [number, number]; alpha: number }> = {
  back: { follow: 0.8, wind: 0.7, size: [0.75, 1], alpha: 0.8 },
  middle: { follow: 1, wind: 1, size: [0.9, 1.3], alpha: 1 },
  front: { follow: 1.35, wind: 1.3, size: [0.75, 1.25], alpha: 0.9 },
};

/** 띠가 화면 양옆으로 나가는 폭(화면 폭에 대한 비율). 잎이 화면 밖에서 반대쪽으로 넘어가게 한다 */
const MARGIN = 0.08;
/** 잎이 나는 높이(화면 높이에 대한 비율). 아래쪽 fade부터 bottom까지 옅어져, 땅 위를 미끄러지는 잎이 보이지 않게 한다. 위 끝에서는 in까지 떠오른다 */
const BAND = { top: 0, in: 0.06, fade: 0.55, bottom: 0.74 };

const wrap = (value: number, span: number): number => ((value % span) + span) % span;

/** 0 이상 1 미만의 정해진 난수 */
function noise(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** 바람의 세기(1이 보통). 타이틀의 잎과 같은 박자로 세졌다 약해진다 */
export const gustAt = (time: number): number => 1 + 0.35 * Math.sin(time * 0.45) + 0.15 * Math.sin(time * 1.7);

/** 잎 하나가 떠올랐다 사라지는 시간은 설정의 값에서 이 배수 사이로 흩는다. 떠오르는 데 앞의 fadeIn, 사라지는 데 뒤의 fadeOut만큼(수명의 비율) 쓴다 */
const LIFE = { spread: [0.8, 1.25], fadeIn: 0.2, fadeOut: 0.4 } as const;

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/**
 * 잎 하나의 모습. travelled는 바람에 실려 온 거리(px), time은 흘러간 시간(초), scroll은 카메라의 왼쪽 위(px), view는 화면 크기(px)다.
 * slot은 같은 층의 잎 count장 가운데 몇째인지, life는 잎 하나가 떠올랐다 사라지는 시간(초)이다.
 */
export function leafLook(
  layer: LeafLayer,
  slot: number,
  count: number,
  life: number,
  travelled: number,
  time: number,
  scroll: { x: number; y: number },
  view: { width: number; height: number },
): LeafLook {
  const { follow, wind, size, alpha } = LAYERS[layer];
  const id = slot + (layer === 'back' ? 0 : layer === 'middle' ? 100 : 200);
  // 몇째 수명인지와 그 안에서 지난 몫(0~1). 같은 층의 잎이 한꺼번에 떠오르지 않게 시작을 어긋낸다
  const period = Math.max(0.2, life) * (LIFE.spread[0] + (LIFE.spread[1] - LIFE.spread[0]) * noise(id, 1));
  const lived = time / period + (slot + noise(id, 2)) / count;
  const turnNo = Math.floor(lived);
  const age = lived - turnNo;

  const span = view.width * (1 + MARGIN * 2);
  const x = wrap(((slot + noise(id, turnNo + 1.1)) / count) * span + travelled * wind - scroll.x * follow, span) - view.width * MARGIN;

  const phase = noise(id, turnNo + 2) * Math.PI * 2;
  const turn = 0.9 + noise(id, turnNo + 3.3) * 1.3;
  const spin = (noise(id, turnNo + 4.7) < 0.5 ? -1 : 1) * (0.4 + noise(id, turnNo + 5.9) * 0.8);
  const tall = (BAND.bottom - BAND.top) * view.height;
  const bob = Math.sin(time * (1.2 + turn * 0.4) + phase) * 0.022 * view.height;
  // 조금씩 내려앉는다. 카메라가 위아래로 움직이면 맵과 함께 지나간다
  const down = noise(id, turnNo + 7.1) * tall + age * period * 0.025 * view.height - scroll.y * follow;
  const y = BAND.top * view.height + wrap(down, tall);
  const low = (y / view.height - BAND.fade) / (BAND.bottom - BAND.fade);

  const turning = Math.cos(time * turn + phase);
  return {
    x,
    y: y + bob,
    size: size[0] + (size[1] - size[0]) * noise(id, turnNo + 8.3),
    rotation: phase + time * spin + Math.sin(time * 1.3 + phase) * 0.35,
    flat: Math.sign(turning || 1) * Math.max(0.2, Math.abs(turning)),
    alpha: alpha * smooth(age / LIFE.fadeIn) * smooth((1 - age) / LIFE.fadeOut) * smooth((y / view.height - BAND.top) / BAND.in) * Math.min(1, Math.max(0, 1 - low)),
  };
}
