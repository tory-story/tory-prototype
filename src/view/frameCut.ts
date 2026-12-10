/**
 * 걷기 프레임에서 잘려 나간 꼬리를 지울 자리(PLAN 2.9, 2026-12-04). Phaser도 DOM도 쓰지 않아 Node에서 테스트한다.
 *
 * 프레임은 꼬리를 자르지 않은 모습이라, 자른 뒤에는 그림의 세로선 x에서 꼬리를 끊고 몸에서 떨어져 나간 쪽을 지운다.
 * 세로선 전체를 지우면 같은 세로선을 지나는 뒷다리까지 끊기므로, 끊는 곳은 꼬리 끝 쪽에서 이어져 온 픽셀 줄만이다.
 * 1. 몸 안의 한 점(seed)에서 이어진 픽셀이 토리 전체다. 그림에 따로 떨어져 있는 점이나 획은 건드리지 않는다.
 * 2. 토리에서 가장 왼쪽 픽셀(꼬리 끝 쪽)에서 x 앞까지만 퍼져 꼬리 끝 쪽을 찾는다.
 * 3. 세로선 x에서 그 꼬리 끝 쪽과 맞닿은 픽셀 줄을 끊고, 몸에서 다시 퍼져 닿지 않게 된 픽셀을 지운다.
 * 4. 반투명한 가장자리(solid 이하)는 지운 픽셀에 가깝고 남은 픽셀에서 먼 것만 함께 지운다.
 * 그림은 오른쪽을 보고 있고(꼬리가 왼쪽), 왼쪽을 볼 때는 화면에 놓을 때 뒤집는다.
 * 꼬리가 위로 휘어 올라간 그림(독니 공격, 2026-12-10)은 세로선으로 끊으면 꼬리를 비스듬히 지나 끝이 두껍게 남는다.
 * 그래서 선을 돌릴 수 있다(CutLine.deg). 돌린 선에서는 "x 앞"이 "선의 꼬리 끝 쪽"이 되고, 세로선은 선에 닿은 한 줄 대신 선 위의 픽셀 띠다.
 */

/** 꼬리를 끊는 선(그림 px). 숫자만 주면 그 x의 세로선이다. */
export interface CutLine {
  /** 선이 지나는 점 */
  x: number;
  y?: number;
  /** 선을 세로에서 시계 방향으로 돌린 각(도). 0이면 세로선이고, 60이면 오른쪽 위로 30도 오르는 선이다. 꼬리 끝 쪽은 선의 왼쪽 위다. */
  deg?: number;
  /**
   * 몸과 이어지지 않은 획 가운데 꼬리를 끊으면 함께 지울 것이 든 사각형. 꼬리 끝이 지나간 자국처럼 꼬리 끝 옆에 떨어져 그린 획이다.
   * 사각형 안에서도 남길 몸의 픽셀은 지우지 않는다.
   */
  strays?: readonly { left: number; top: number; right: number; bottom: number }[];
}

export interface CutOptions {
  /** 이 값보다 불투명해야 이어진 픽셀로 본다(0~255) */
  solid: number;
  /** 지운 픽셀에서 이 거리(px) 안의 반투명한 가장자리도 지운다 */
  fringe: number;
}

export const CUT_OPTIONS: CutOptions = { solid: 40, fringe: 3 };

/** 지울 픽셀이 1인 마스크(가로 width, 세로 height). alpha는 픽셀마다 불투명도다. */
export function cutAway(
  alpha: ArrayLike<number>,
  width: number,
  height: number,
  line: number | CutLine,
  seed: { x: number; y: number },
  options: CutOptions = CUT_OPTIONS,
): Uint8Array {
  const size = width * height;
  const erase = new Uint8Array(size);
  const { x, y = 0, deg = 0, strays = [] } = typeof line === 'number' ? { x: line } : line;
  const cut = Math.round(x);
  const start = Math.round(seed.y) * width + Math.round(seed.x);
  const solid = (i: number): boolean => alpha[i] > options.solid;
  if (cut <= 0 || cut >= width || start < 0 || start >= size || !solid(start)) return erase;
  // 선에서 잰 자리(px). 음수가 꼬리 끝 쪽이고, 0 이상 1 미만이 선 위의 띠다. 세로선이면 열 번호에서 x를 뺀 값이다.
  const [cos, sin] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  const sideOf = (i: number): number => {
    const col = i % width;
    return (col - cut) * cos + ((i - col) / width - y) * sin;
  };

  // 1. 토리 전체
  const whole = fill(width, height, [start], (i) => solid(i));

  // 2. 꼬리 끝 쪽: 토리에서 선의 꼬리 끝 쪽으로 가장 먼 픽셀(세로선이면 가장 왼쪽 열의 맨 위)에서 선 앞까지
  let tip = -1;
  let farthest = 0;
  for (let col = 0; col < width; col += 1) {
    for (let row = 0; row < height; row += 1) {
      const i = row * width + col;
      if (!whole[i]) continue;
      const side = sideOf(i);
      if (side < farthest) [tip, farthest] = [i, side];
    }
  }
  if (tip < 0) return erase;
  const outer = fill(width, height, [tip], (i) => whole[i] === 1 && sideOf(i) < 0);

  // 3. 선 위의 띠에서 꼬리 끝 쪽과 맞닿은 픽셀 덩어리를 끊는다. 세로선이면 덩어리는 그 열의 이어진 픽셀 줄이다
  const band = (i: number): boolean => {
    const side = sideOf(i);
    return whole[i] === 1 && side >= 0 && side < 1;
  };
  const blocked = new Uint8Array(size);
  const seen = new Uint8Array(size);
  for (let i = 0; i < size; i += 1) {
    if (seen[i] || !band(i)) continue;
    const piece = fill8(width, height, i, band);
    let touches = false;
    for (const j of piece) {
      seen[j] = 1;
      const col = j % width;
      if ((col > 0 && outer[j - 1]) || (col < width - 1 && outer[j + 1]) || (j >= width && outer[j - width]) || (j + width < size && outer[j + width])) touches = true;
    }
    if (touches) for (const j of piece) blocked[j] = 1;
  }
  const kept = fill(width, height, [start], (i) => whole[i] === 1 && !blocked[i]);
  for (let i = 0; i < size; i += 1) if (whole[i] && !kept[i]) erase[i] = 1;
  // 꼬리 끝 옆에 떨어져 그린 획
  for (const box of strays) {
    for (let row = Math.max(0, box.top); row <= Math.min(height - 1, box.bottom); row += 1) {
      for (let col = Math.max(0, box.left); col <= Math.min(width - 1, box.right); col += 1) {
        const i = row * width + col;
        if (alpha[i] > 0 && !kept[i]) erase[i] = 1;
      }
    }
  }

  // 4. 반투명한 가장자리
  if (options.fringe > 0) {
    const nearErased = dilate(erase, width, height, options.fringe);
    const nearKept = dilate(kept, width, height, options.fringe);
    for (let i = 0; i < size; i += 1) {
      if (!erase[i] && alpha[i] > 0 && !solid(i) && nearErased[i] && !nearKept[i]) erase[i] = 1;
    }
  }
  return erase;
}

/** seeds에서 위아래 왼쪽 오른쪽으로 이어진 픽셀 가운데 open인 것. 대각선으로는 건너지 않는다. */
function fill(width: number, height: number, seeds: readonly number[], open: (i: number) => boolean): Uint8Array {
  const reached = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let [head, tail] = [0, 0];
  for (const seed of seeds) {
    if (!reached[seed] && open(seed)) {
      reached[seed] = 1;
      queue[tail++] = seed;
    }
  }
  while (head < tail) {
    const i = queue[head++];
    const col = i % width;
    const next = [col > 0 ? i - 1 : -1, col < width - 1 ? i + 1 : -1, i >= width ? i - width : -1, i + width < width * height ? i + width : -1];
    for (const j of next) {
      if (j >= 0 && !reached[j] && open(j)) {
        reached[j] = 1;
        queue[tail++] = j;
      }
    }
  }
  return reached;
}

/** start에서 대각선까지 여덟 방향으로 이어진 open 픽셀의 목록. 돌린 선의 띠는 계단꼴이라 대각선으로 이어진다. */
function fill8(width: number, height: number, start: number, open: (i: number) => boolean): number[] {
  const found = new Set<number>([start]);
  const stack = [start];
  while (stack.length > 0) {
    const i = stack.pop() as number;
    const col = i % width;
    const row = (i - col) / width;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const [c, r] = [col + dx, row + dy];
        if (c < 0 || c >= width || r < 0 || r >= height) continue;
        const j = r * width + c;
        if (!found.has(j) && open(j)) {
          found.add(j);
          stack.push(j);
        }
      }
    }
  }
  return [...found];
}

/** mask를 r px(가로세로 같은 칸 수) 넓힌다 */
function dilate(mask: Uint8Array, width: number, height: number, r: number): Uint8Array {
  const rows = new Uint8Array(mask.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue;
      for (let dx = Math.max(0, x - r); dx <= Math.min(width - 1, x + r); dx += 1) rows[y * width + dx] = 1;
    }
  }
  const out = new Uint8Array(mask.length);
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      if (!rows[y * width + x]) continue;
      for (let dy = Math.max(0, y - r); dy <= Math.min(height - 1, y + r); dy += 1) out[dy * width + x] = 1;
    }
  }
  return out;
}
