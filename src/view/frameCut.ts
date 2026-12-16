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
 * 꼬리가 몸을 감은 그림(1타의 1~3번 장, 2026-12-12)은 어떤 선으로 끊어도 몸이 함께 끊기거나 꼬리 끝이 몸에 이어져 남는다.
 * 그런 장은 떨어져 나갈 자리를 다각형으로 그려 두고 그 안을 지운다(CutArea).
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

/**
 * 떨어져 나갈 자리를 다각형으로 준 끊기(그림 px). 다각형 안의 보이는 픽셀을 모두 지우고, 그 때문에 몸(seed)에서 끊긴 조각도 지운다.
 * 첫 변이 꼬리를 가로지르는 끊는 자리이고, 나머지 변은 꼬리와 함께 떨어질 휘두른 자국까지 감싼다. 몸을 지나지 않게 그린다.
 */
export interface CutArea {
  area: readonly { x: number; y: number }[];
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
  line: number | CutLine | CutArea,
  seed: { x: number; y: number },
  options: CutOptions = CUT_OPTIONS,
): Uint8Array {
  if (typeof line !== 'number' && 'area' in line) return cutArea(alpha, width, height, line.area, seed, options);
  const size = width * height;
  const erase = new Uint8Array(size);
  const { x, y = 0, deg = 0, strays = [] } = typeof line === 'number' ? { x: line } : line;
  const cut = Math.round(x);
  const start = Math.round(seed.y) * width + Math.round(seed.x);
  if (cut <= 0 || cut >= width || start < 0 || start >= size || !(alpha[start] > options.solid)) return erase;

  // 1. 토리 전체
  const whole = fill(width, height, start, solidMask(alpha, size, options.solid));

  // 2. 꼬리 끝 쪽: 토리에서 선의 꼬리 끝 쪽으로 가장 먼 픽셀(세로선이면 가장 왼쪽 열의 맨 위)에서 선 앞까지.
  // 선에서 잰 자리(px)는 음수가 꼬리 끝 쪽이고, 0 이상 1 미만이 선 위의 띠다. 세로선이면 열 번호에서 x를 뺀 값이다
  const [cos, sin] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  const before = new Uint8Array(size);
  const band = new Uint8Array(size);
  const bandList: number[] = [];
  let tip = -1;
  let [farthest, tipCol] = [0, 0];
  for (let row = 0, i = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1, i += 1) {
      if (!whole[i]) continue;
      const side = (col - cut) * cos + (row - y) * sin;
      if (side < 0) {
        before[i] = 1;
        if (side < farthest || (side === farthest && col < tipCol)) [tip, farthest, tipCol] = [i, side, col];
      } else if (side < 1) {
        band[i] = 1;
        bandList.push(i);
      }
    }
  }
  if (tip < 0) return erase;
  const outer = fill(width, height, tip, before);

  // 3. 선 위의 띠에서 꼬리 끝 쪽과 맞닿은 픽셀 덩어리를 끊는다. 세로선이면 덩어리는 그 열의 이어진 픽셀 줄이다
  const open = whole.slice();
  const seen = new Uint8Array(size);
  for (const i of bandList) {
    if (seen[i]) continue;
    const piece = fill8(width, height, i, band);
    let touches = false;
    for (const j of piece) {
      seen[j] = 1;
      const col = j % width;
      if ((col > 0 && outer[j - 1]) || (col < width - 1 && outer[j + 1]) || (j >= width && outer[j - width]) || (j + width < size && outer[j + width])) touches = true;
    }
    if (touches) for (const j of piece) open[j] = 0;
  }
  const kept = fill(width, height, start, open);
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
  trimFringe(alpha, width, height, erase, kept, options);
  return erase;
}

/** 다각형 안을 지우는 끊기(CutArea). 몸 안의 점이 비어 있거나 다각형 안에 들면 아무것도 지우지 않는다. */
function cutArea(
  alpha: ArrayLike<number>,
  width: number,
  height: number,
  area: readonly { x: number; y: number }[],
  seed: { x: number; y: number },
  options: CutOptions,
): Uint8Array {
  const size = width * height;
  const erase = new Uint8Array(size);
  const start = Math.round(seed.y) * width + Math.round(seed.x);
  if (area.length < 3 || start < 0 || start >= size || !(alpha[start] > options.solid)) return erase;
  const inside = polygonMask(area, width, height);
  if (inside[start]) return erase;
  // 1. 다각형 안의 보이는 픽셀
  for (let i = 0; i < size; i += 1) if (inside[i] && alpha[i] > 0) erase[i] = 1;
  // 2. 지운 뒤에 몸에서 끊긴 조각
  const whole = fill(width, height, start, solidMask(alpha, size, options.solid));
  const open = whole.slice();
  for (let i = 0; i < size; i += 1) if (erase[i]) open[i] = 0;
  const kept = fill(width, height, start, open);
  for (let i = 0; i < size; i += 1) if (whole[i] && !kept[i]) erase[i] = 1;
  // 3. 반투명한 가장자리
  trimFringe(alpha, width, height, erase, kept, options);
  return erase;
}

/** 지운 픽셀에 가깝고 남은 픽셀에서 먼 반투명한 가장자리를 함께 지운다(erase를 고친다). */
function trimFringe(alpha: ArrayLike<number>, width: number, height: number, erase: Uint8Array, kept: Uint8Array, options: CutOptions): void {
  const { solid, fringe: r } = options;
  if (r <= 0) return;
  // 가장자리 픽셀은 적으므로 그 둘레만 본다. 이번에 지우는 것이 다음 픽셀의 판정에 들지 않게 모아서 한 번에 지운다
  const gone: number[] = [];
  for (let row = 0, i = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1, i += 1) {
      if (erase[i] || !(alpha[i] > 0) || alpha[i] > solid) continue;
      if (near(erase, width, height, col, row, r) && !near(kept, width, height, col, row, r)) gone.push(i);
    }
  }
  for (const i of gone) erase[i] = 1;
}

/** (col, row)에서 가로세로 r칸 안에 mask의 픽셀이 있는지 */
function near(mask: Uint8Array, width: number, height: number, col: number, row: number, r: number): boolean {
  const [left, right] = [Math.max(0, col - r), Math.min(width - 1, col + r)];
  for (let y = Math.max(0, row - r); y <= Math.min(height - 1, row + r); y += 1) {
    for (let x = left; x <= right; x += 1) if (mask[y * width + x]) return true;
  }
  return false;
}

/** solid보다 불투명한 픽셀이 1인 마스크 */
function solidMask(alpha: ArrayLike<number>, size: number, solid: number): Uint8Array {
  const mask = new Uint8Array(size);
  for (let i = 0; i < size; i += 1) if (alpha[i] > solid) mask[i] = 1;
  return mask;
}

/** 가운데가 다각형 안에 드는 픽셀이 1인 마스크. 가로줄마다 변과 만나는 자리를 구해 그 사이를 채운다. */
export function polygonMask(area: readonly { x: number; y: number }[], width: number, height: number): Uint8Array {
  const mask = new Uint8Array(width * height);
  for (let row = 0; row < height; row += 1) {
    const y = row + 0.5;
    const crossings: number[] = [];
    for (let k = 0; k < area.length; k += 1) {
      const a = area[k];
      const b = area[(k + 1) % area.length];
      if (a.y <= y !== b.y <= y) crossings.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    crossings.sort((p, q) => p - q);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const from = Math.max(0, Math.ceil(crossings[k] - 0.5));
      const to = Math.min(width - 1, Math.floor(crossings[k + 1] - 0.5));
      for (let col = from; col <= to; col += 1) mask[row * width + col] = 1;
    }
  }
  return mask;
}

/**
 * start에서 위아래 왼쪽 오른쪽으로 이어진 픽셀 가운데 open이 1인 것. 대각선으로는 건너지 않는다.
 * 그림 한 장(868×425px이나 1030×823px)마다 세 번 부르므로 픽셀 하나씩이 아니라 가로로 이어진 줄 단위로 퍼진다. 위아래 줄은 같은 열이 하나라도
 * 겹치면 이어진 것이다. 픽셀마다 퍼지면 장마다 열 배쯤 오래 걸려 화면이 끊긴다(known-issues 202번).
 */
function fill(width: number, height: number, start: number, open: Uint8Array): Uint8Array {
  const reached = new Uint8Array(width * height);
  if (!open[start]) return reached;
  // 가로로 이어진 줄마다 [시작, 끝) 픽셀 번호. first[row]는 그 행의 첫 줄이 목록에서 몇 번째인지다
  const from: number[] = [];
  const to: number[] = [];
  const first = new Int32Array(height + 1);
  for (let row = 0; row < height; row += 1) {
    first[row] = from.length;
    const line = open.subarray(row * width, (row + 1) * width);
    for (let a = line.indexOf(1); a >= 0; ) {
      const end = line.indexOf(0, a);
      const b = end < 0 ? width : end;
      from.push(a);
      to.push(b);
      a = b < width ? line.indexOf(1, b) : -1;
    }
  }
  first[height] = from.length;

  const startRow = Math.floor(start / width);
  const startCol = start - startRow * width;
  const seen = new Uint8Array(from.length);
  const stack: number[] = [];
  const rows: number[] = [];
  const visit = (k: number, row: number): void => {
    seen[k] = 1;
    reached.fill(1, row * width + from[k], row * width + to[k]);
    stack.push(k);
    rows.push(row);
  };
  for (let k = first[startRow]; k < first[startRow + 1]; k += 1) if (from[k] <= startCol && startCol < to[k]) visit(k, startRow);
  while (stack.length > 0) {
    const k = stack.pop() as number;
    const row = rows.pop() as number;
    for (const next of [row - 1, row + 1]) {
      if (next < 0 || next >= height) continue;
      for (let j = first[next]; j < first[next + 1] && from[j] < to[k]; j += 1) if (!seen[j] && to[j] > from[k]) visit(j, next);
    }
  }
  return reached;
}

/** start에서 대각선까지 여덟 방향으로 이어진 open 픽셀의 목록. 돌린 선의 띠는 계단꼴이라 대각선으로 이어진다. */
function fill8(width: number, height: number, start: number, open: Uint8Array): number[] {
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
        if (open[j] && !found.has(j)) {
          found.add(j);
          stack.push(j);
        }
      }
    }
  }
  return [...found];
}
