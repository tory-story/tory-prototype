/**
 * 바닥에서 솟는 가시의 그림(2026-12-16). 보스의 덮치기 뒤에 번지는 가시와 결투장의 가시 바닥이 함께 쓴다.
 * 디자인 담당의 덤불 그림(assets/traps/bush-1.png)처럼 색연필로 칠한 결을 내되, 묶는 덫과 헷갈리지 않게 줄기가 아니라 곧게 솟은 뿔 모양이고
 * 밑동이 어둡고 끝이 밝다. 캔버스에 한 번 그려 텍스처로 쓴다. Phaser를 쓰지 않는다.
 */
export const THORN = { width: 96, height: 288, variants: 3 } as const;

const COLORS = { base: '#0d1a18', body: '#244238', light: '#6f9a6a', tip: '#fbffe9', edge: '#050b0a', rim: '#e6ffb8' };

interface Horn {
  /** 밑동의 가운데와 반너비, 끝의 자리(px)와 휘는 정도 */
  root: number;
  half: number;
  tip: readonly [number, number];
  bend: number;
}

const SHAPES: readonly (readonly Horn[])[] = [
  [
    { root: 70, half: 20, tip: [90, 128], bend: 8 },
    { root: 22, half: 19, tip: [5, 158], bend: -6 },
    { root: 46, half: 28, tip: [54, 8], bend: -12 },
  ],
  [
    { root: 26, half: 21, tip: [8, 112], bend: -10 },
    { root: 74, half: 18, tip: [91, 172], bend: 5 },
    { root: 52, half: 29, tip: [40, 14], bend: 12 },
  ],
  [
    { root: 68, half: 24, tip: [80, 74], bend: 10 },
    { root: 20, half: 18, tip: [8, 184], bend: -4 },
    { root: 40, half: 27, tip: [32, 20], bend: -9 },
  ],
];

/** 아무 때나 같은 결이 나오는 난수 */
function noise(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

function horn(ctx: CanvasRenderingContext2D, { root, half, tip, bend }: Horn, random: () => number): void {
  const floor = THORN.height;
  const [tx, ty] = tip;
  const middle = (floor + ty) / 2;
  const path = new Path2D();
  path.moveTo(root - half, floor);
  path.bezierCurveTo(root - half * 0.9 + bend, middle + 40, tx - half * 0.35 + bend * 0.6, middle - 50, tx, ty);
  path.bezierCurveTo(tx + half * 0.35 + bend * 0.6, middle - 50, root + half * 0.9 + bend, middle + 40, root + half, floor);
  path.closePath();

  const shade = ctx.createLinearGradient(0, floor, 0, ty);
  shade.addColorStop(0, COLORS.base);
  shade.addColorStop(0.45, COLORS.body);
  shade.addColorStop(0.82, COLORS.light);
  shade.addColorStop(1, COLORS.tip);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = COLORS.edge;
  ctx.lineWidth = 7;
  ctx.stroke(path);
  ctx.fillStyle = shade;
  ctx.fill(path);

  ctx.save();
  ctx.clip(path);
  // 왼쪽은 밝고 오른쪽은 어둡게 둥근 입체를 낸다
  const round = ctx.createLinearGradient(root - half, 0, root + half, 0);
  round.addColorStop(0, 'rgba(225,255,190,0.5)');
  round.addColorStop(0.35, 'rgba(225,255,190,0.08)');
  round.addColorStop(0.62, 'rgba(6,16,14,0)');
  round.addColorStop(1, 'rgba(6,16,14,0.72)');
  ctx.fillStyle = round;
  ctx.fillRect(0, 0, THORN.width, floor);
  // 밑동에서 끝으로 가는 색연필 결
  for (let i = 0; i < 26; i += 1) {
    const from = root + (random() * 2 - 1) * half;
    const start = floor - random() * (floor - ty) * 0.7;
    const end = start - 26 - random() * 60;
    const toward = (y: number): number => from + ((tx - from) * (floor - y)) / (floor - ty) + bend * Math.sin((Math.PI * (floor - y)) / (floor - ty)) * 0.8;
    ctx.strokeStyle = random() > 0.45 ? 'rgba(214,255,170,0.28)' : 'rgba(8,22,18,0.34)';
    ctx.lineWidth = 0.8 + random() * 1.6;
    ctx.beginPath();
    ctx.moveTo(toward(start), start);
    ctx.lineTo(toward(end), end);
    ctx.stroke();
  }
  ctx.restore();
  // 빛이 드는 쪽의 가는 테
  ctx.strokeStyle = COLORS.rim;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(root - half + 2, floor - 30);
  ctx.bezierCurveTo(root - half * 0.9 + bend + 2, middle + 36, tx - half * 0.35 + bend * 0.6 + 2, middle - 50, tx, ty + 3);
  ctx.stroke();
  ctx.globalAlpha = 1;
  // 옆으로 난 잔가시 둘
  for (const side of [-1, 1] as const) {
    const y = floor - (floor - ty) * (side < 0 ? 0.42 : 0.58);
    const share = (floor - y) / (floor - ty);
    const center = root + (tx - root) * share + bend * Math.sin(Math.PI * share) * 0.8;
    const edge = center + side * half * (1 - share) * 0.95;
    ctx.fillStyle = COLORS.light;
    ctx.strokeStyle = COLORS.edge;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(edge - side * 3, y + 9);
    ctx.lineTo(edge + side * 11, y - 11);
    ctx.lineTo(edge - side * 2, y - 7);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
  }
}

/** 가시 무더기 하나를 그린다. 아래 끝이 바닥이다 */
export function drawThorn(ctx: CanvasRenderingContext2D, variant: number): void {
  const random = noise(7919 * (variant + 1));
  ctx.clearRect(0, 0, THORN.width, THORN.height);
  for (const each of SHAPES[variant % SHAPES.length]) horn(ctx, each, random);
}
