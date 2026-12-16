/**
 * #3 다리 그림 속 끊긴 자리(2026-12-15, 새 계획 8.2의 #3). 기획 담당의 끊긴 다리 그림이 오기 전까지, 배경 그림의 검은 다리 부재를
 * 그 위아래의 배경색으로 메워 지운다. 다리 뒤의 배경은 붓으로 칠한 평평한 덩어리라, 세로로 위아래 색을 잇고 가로로 조금 고르면
 * 이음매가 거의 보이지 않는다. 지우는 경계는 줄마다 들쭉날쭉하게 잡아, 남은 다리 끝이 부러진 판처럼 보이게 한다.
 * 새로 칠하는 색은 모두 그림에서 가져온다(known-issues 91번). Phaser를 쓰지 않아 Node에서 테스트한다.
 */

/** 캔버스의 ImageData와 같은 꼴 */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** 다리 부재로 보는 밝기(0~255). 그림의 다리는 30~70, 뒤의 건물과 안개는 140~245다 */
const DARK = 120;
/** 조금 밝아도 바로 위 6px보다 이만큼 어두우면 다리 부재의 가장자리다 */
const EDGE_DROP = 40;
const EDGE_BELOW = 150;

function lum({ data, width }: Pixels, x: number, y: number): number {
  const i = (y * width + x) * 4;
  return (data[i] + data[i + 1] + data[i + 2]) / 3;
}

/** 그 픽셀이 검은 다리 부재인지 */
export function isBridge(p: Pixels, x: number, y: number): boolean {
  const here = lum(p, x, y);
  if (here < DARK) return true;
  return here < EDGE_BELOW && y >= 6 && lum(p, x, y - 6) - here > EDGE_DROP;
}

/** 정수 둘로 0~1의 값을 정해 준다. 같은 자리는 늘 같은 값이다 */
function hash(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * 부러진 끝의 들쭉날쭉한 경계. 줄을 2~5px 높이의 판으로 나눠 판마다 base에서 ±amplitude 안으로 밀고 당긴다.
 * seed가 같으면 늘 같은 모양이다.
 */
export function brokenEdge(base: number, y: number, seed: number, amplitude: number): number {
  let top = 0;
  let board = 0;
  for (;;) {
    const height = 2 + Math.floor(hash(seed, board * 2) * 4);
    if (y < top + height) break;
    top += height;
    board += 1;
  }
  return base + (hash(seed, board * 2 + 1) * 2 - 1) * amplitude;
}

/** 부재 둘레의 밝은 테(JPEG의 번짐)까지 넣으려고 넓히는 폭(px) */
const HALO = 2;

/** inside 안의 다리 부재 자리. HALO만큼 넓혀 부재 둘레의 밝은 테까지 넣는다 */
function bridgeMask(p: Pixels, inside: (x: number, y: number) => boolean, halo = HALO): Uint8Array {
  const { width, height } = p;
  let mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (inside(x, y) && isBridge(p, x, y)) mask[y * width + x] = 1;
  for (let pass = 0; pass < halo; pass += 1) {
    const core = mask;
    mask = new Uint8Array(core);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (core[y * width + x] || !inside(x, y)) continue;
        const near = (x > 0 && core[y * width + x - 1]) || (x < width - 1 && core[y * width + x + 1]) || (y > 0 && core[(y - 1) * width + x]) || (y < height - 1 && core[(y + 1) * width + x]);
        if (near) mask[y * width + x] = 1;
      }
    }
  }
  return mask;
}

/** 지운 줄 위(또는 아래)에서 색을 가져올 픽셀. 번짐을 피해 HALO만큼 더 떨어진 곳이 남은 색이면 그곳을 쓴다 */
function sourceRow(mask: Uint8Array, width: number, height: number, x: number, edge: number, step: -1 | 1): number {
  const far = edge + step * HALO;
  return far >= 0 && far < height && !mask[far * width + x] ? far : edge;
}

/**
 * inside 안의 다리 부재를 지운다(p를 고친다). 지운 픽셀마다 같은 세로줄에서 위아래로 가장 가까운 남은 색을 이어 칠한 뒤,
 * 가로 7px로 골라 붓질의 결을 맞춘다. 지운 픽셀 수를 준다.
 */
export function eraseBridge(p: Pixels, inside: (x: number, y: number) => boolean): number {
  const { width, height, data } = p;
  const mask = bridgeMask(p, inside);
  let erased = 0;
  for (let x = 0; x < width; x += 1) {
    let y = 0;
    while (y < height) {
      if (!mask[y * width + x]) {
        y += 1;
        continue;
      }
      let end = y;
      while (end < height && mask[end * width + x]) end += 1;
      const above = y > 0 ? sourceRow(mask, width, height, x, y - 1, -1) : end < height ? end : -1;
      const below = end < height ? sourceRow(mask, width, height, x, end, 1) : above;
      if (above >= 0) {
        for (let k = y; k < end; k += 1) {
          const f = (k - y + 1) / (end - y + 1);
          // 2026-12-16: 층을 나눈 그림은 다리 위아래가 투명하다. 투명도까지 메워야 지운 자리에 검은 판이 남지 않는다
          for (let c = 0; c < 4; c += 1) {
            data[(k * width + x) * 4 + c] = data[(above * width + x) * 4 + c] * (1 - f) + data[(below * width + x) * 4 + c] * f;
          }
          erased += 1;
        }
      }
      y = end;
    }
  }
  const filled = new Uint8ClampedArray(data);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue;
      const sum = [0, 0, 0, 0];
      let count = 0;
      for (let dx = -3; dx <= 3; dx += 1) {
        const u = x + dx;
        if (u < 0 || u >= width) continue;
        for (let c = 0; c < 4; c += 1) sum[c] += filled[(y * width + u) * 4 + c];
        count += 1;
      }
      for (let c = 0; c < 4; c += 1) data[(y * width + x) * 4 + c] = sum[c] / count;
    }
  }
  return erased;
}

/** inside 안의 다리 부재만 남긴 새 그림. 나머지는 투명하다. 무너질 때 떨어지는 조각에 쓴다 */
export function liftBridge(p: Pixels, inside: (x: number, y: number) => boolean): Pixels {
  const { width, height } = p;
  const mask = bridgeMask(p, inside, 1);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    if (!mask[i]) continue;
    data[i * 4] = p.data[i * 4];
    data[i * 4 + 1] = p.data[i * 4 + 1];
    data[i * 4 + 2] = p.data[i * 4 + 2];
    data[i * 4 + 3] = 255;
  }
  return { data, width, height };
}

/** 지우는 띠와 끊긴 자리. 모두 그림 조각 안의 px이다 */
export interface GapLayout {
  /** 끊긴 자리의 왼쪽 끝과 오른쪽 끝 */
  left: number;
  right: number;
  /** 상판 윗면의 높이. 이 높이 근처(상판의 두께)는 판이 길게 삐져나오게 더 들쭉날쭉하다 */
  deck: number;
  /** 무너질 때 끊긴 자리 양쪽에서 함께 떨어지는 남은 다리의 폭 */
  stub: number;
  /** 들쭉날쭉한 폭. 상판은 이 값, 아치와 기둥은 그 절반이다 */
  jag: number;
}

/** 줄 y에서 끊긴 자리의 양 끝. grow만큼 양쪽으로 넓힌다(무너진 뒤의 자리) */
export function gapEdges({ left, right, deck, jag }: GapLayout, y: number, grow = 0): [number, number] {
  const amplitude = Math.abs(y - deck) < 24 ? jag : jag / 2;
  const seed = grow > 0 ? 7 : 3;
  return [brokenEdge(left - grow, y, seed, amplitude), brokenEdge(right + grow, y, seed + 100, amplitude)];
}

/** 줄마다 양 끝을 미리 잰 것. 픽셀마다 다시 재면 느리다 */
function edgeRows(layout: GapLayout, height: number, grow: number): [Float32Array, Float32Array] {
  const lefts = new Float32Array(height);
  const rights = new Float32Array(height);
  for (let y = 0; y < height; y += 1) [lefts[y], rights[y]] = gapEdges(layout, y, grow);
  return [lefts, rights];
}

/** 처음부터 끊겨 있는 자리. height는 그림 조각의 높이다 */
export function insideGap(layout: GapLayout, height: number): (x: number, y: number) => boolean {
  const [lefts, rights] = edgeRows(layout, height, 0);
  return (x, y) => x >= lefts[y] && x <= rights[y];
}

/** 남은 다리까지 무너진 뒤의 자리 */
export function insideCollapsed(layout: GapLayout, height: number): (x: number, y: number) => boolean {
  const [lefts, rights] = edgeRows(layout, height, layout.stub);
  return (x, y) => x >= lefts[y] && x <= rights[y];
}

/**
 * 무너질 때 떨어지는 조각의 가로 범위. 양쪽의 남은 다리를 pieces개씩 나눈다. 끊긴 자리에 가까운 것부터 차례다(먼저 떨어진다).
 * side는 왼쪽 -1, 오른쪽 1이다.
 */
export function stubPieces({ left, right, stub, jag }: GapLayout, pieces: number): { from: number; to: number; side: -1 | 1; order: number }[] {
  const out: { from: number; to: number; side: -1 | 1; order: number }[] = [];
  const width = (stub + jag * 2) / pieces;
  for (let i = 0; i < pieces; i += 1) {
    out.push({ from: left - (i + 1) * width + jag, to: left - i * width + jag + 1, side: -1, order: i });
    out.push({ from: right + i * width - jag - 1, to: right + (i + 1) * width - jag, side: 1, order: i });
  }
  return out;
}
