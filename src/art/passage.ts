import { PASSAGE } from '../config/entranceLook';

/**
 * 결투장에 들어서는 통로의 겹(2026-12-16). 캔버스에 한 번 칠해 두고 view/entranceView.ts가 겹마다 다른 빠르기로 옮긴다.
 * 색은 결투장 그림(gi-arena)의 앞 실루엣과 안개에서 골랐다(known-issues 91번). 벽의 아치 창과 끝의 문은 뚫려 있고, 그 너머로
 * 결투장 그림을 흐리게 옮긴 먼 겹이 보인다.
 */

type Ctx = CanvasRenderingContext2D;

/** 벽 그림이 덮는 x의 범위. 가장 넓은 창(2.4:1)에서도 끝이 보이지 않는다 */
export const WALL_SPAN = { left: -240, right: 2420 };
const H = 720;

const COLORS = { black: '#030606', wall: '#0a1314', panel: '#0e1a1b', edge: '#1d3233', lit: '#35595a', seam: '#050a0b' };

/** 같은 씨앗이면 같은 그림이 나오는 난수 */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 위가 둥근 문의 길 */
function archPath(g: Ctx, x: number, width: number, top: number, bottom: number): void {
  const r = width / 2;
  g.beginPath();
  g.moveTo(x - r, bottom);
  g.lineTo(x - r, top + r);
  g.arc(x, top + r, r, Math.PI, 0);
  g.lineTo(x + r, bottom);
  g.closePath();
}

/** 늘어진 줄 하나 */
function cable(g: Ctx, x0: number, y0: number, x1: number, y1: number, sag: number, width: number): void {
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x0, y0);
  g.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + sag, x1, y1);
  g.stroke();
}

/** 벽과 바닥과 천장. 아치 창과 끝의 문은 뚫는다 */
export function paintWall(g: Ctx): void {
  const { floor, exit, arches, archWidth, lamps } = PASSAGE;
  const rnd = seeded(16);
  const { left, right } = WALL_SPAN;
  const width = right - left;
  g.save();
  g.translate(-left, 0);
  const base = g.createLinearGradient(0, 0, 0, floor);
  base.addColorStop(0, COLORS.black);
  base.addColorStop(0.35, COLORS.wall);
  base.addColorStop(1, '#0c1718');
  g.fillStyle = base;
  g.fillRect(left, 0, width, H);
  // 철판. 판마다 밝기가 조금씩 다르고 윗변에 가는 빛이 있다
  for (let x = left; x < right; x += 118) {
    for (const [y, h] of [[96, 150], [248, 168], [418, 170]] as const) {
      g.fillStyle = `rgba(${40 + rnd() * 30},${78 + rnd() * 34},${80 + rnd() * 34},${0.05 + rnd() * 0.13})`;
      g.fillRect(x + 2, y + 2, 114, h - 4);
      g.fillStyle = 'rgba(120,180,170,0.10)';
      g.fillRect(x + 2, y + 2, 114, 1.5);
      g.fillStyle = COLORS.seam;
      g.fillRect(x - 1, y, 3, h);
      g.fillRect(x, y + h - 2, 118, 3);
      g.fillStyle = 'rgba(130,180,170,0.16)';
      for (const [dx, dy] of [[9, 9], [107, 9], [9, h - 11], [107, h - 11]]) g.fillRect(x + dx, y + dy, 2.5, 2.5);
    }
  }
  // 녹물과 긁힌 자국
  for (let i = 0; i < 210; i += 1) {
    const x = left + rnd() * width;
    const y = 90 + rnd() * 400;
    g.fillStyle = rnd() < 0.3 ? `rgba(96,40,28,${0.08 + rnd() * 0.14})` : `rgba(2,6,6,${0.15 + rnd() * 0.3})`;
    g.fillRect(x, y, 1 + rnd() * 5, 20 + rnd() * 90);
  }
  // 아치 창: 두꺼운 테를 칠하고 뚫은 뒤 창살을 놓는다
  arches.forEach((x, i) => {
    const top = 214;
    const bottom = 478;
    archPath(g, x, archWidth + 46, top - 23, bottom + 14);
    g.fillStyle = COLORS.black;
    g.fill();
    g.strokeStyle = COLORS.edge;
    g.lineWidth = 3;
    g.stroke();
    g.save();
    g.globalCompositeOperation = 'destination-out';
    archPath(g, x, archWidth, top, bottom);
    g.fill();
    g.restore();
    g.save();
    archPath(g, x, archWidth, top, bottom);
    g.clip();
    g.fillStyle = COLORS.black;
    for (let bar = -2; bar <= 2; bar += 1) g.fillRect(x + (bar * archWidth) / 5 - 3.5, top, 7, bottom - top);
    g.fillRect(x - archWidth / 2, top + archWidth / 2, archWidth, 8);
    // 창마다 부서진 곳이 다르다
    g.strokeStyle = COLORS.black;
    cable(g, x - archWidth / 2, top + 60 + i * 20, x + archWidth / 2, top + 30, 70 + i * 22, 6);
    for (let k = 0; k < 14; k += 1) {
      const cx = x - archWidth / 2 + rnd() * archWidth;
      const size = 16 + rnd() * 34;
      g.beginPath();
      g.moveTo(cx - size, bottom);
      g.lineTo(cx - size * 0.4, bottom - size * (0.5 + rnd() * 0.5));
      g.lineTo(cx + size * 0.5, bottom - size * (0.3 + rnd() * 0.6));
      g.lineTo(cx + size, bottom);
      g.fill();
    }
    g.restore();
    // 안쪽 테의 빛과 창턱
    archPath(g, x, archWidth, top, bottom);
    g.strokeStyle = 'rgba(150,225,205,0.35)';
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = COLORS.black;
    g.fillRect(x - archWidth / 2 - 40, bottom, archWidth + 80, 22);
    g.fillStyle = COLORS.lit;
    g.fillRect(x - archWidth / 2 - 40, bottom, archWidth + 80, 2);
  });
  // 아치 사이의 기둥: 옆면과 앞면, 끝 쪽(오른쪽) 모서리의 빛
  for (const x of [-92, 310, 500, 880, 990, 1368]) {
    const column = g.createLinearGradient(x - 34, 0, x + 34, 0);
    column.addColorStop(0, '#020404');
    column.addColorStop(0.75, '#0d191a');
    column.addColorStop(1, '#213a3a');
    g.fillStyle = column;
    g.fillRect(x - 34, 60, 68, floor - 60);
    g.fillStyle = COLORS.black;
    g.fillRect(x - 46, 60, 92, 46);
    g.fillRect(x - 44, floor - 34, 88, 34);
    g.fillStyle = COLORS.lit;
    g.fillRect(x + 32, 106, 2, floor - 140);
    g.fillRect(x - 44, floor - 34, 88, 1.5);
    for (let y = 140; y < floor - 60; y += 62) {
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(x - 34, y, 68, 4);
    }
  }
  // 벽을 따라가는 관과 늘어진 줄
  for (const [y, r] of [[128, 11], [156, 6], [520, 9]] as const) {
    const pipe = g.createLinearGradient(0, y - r, 0, y + r);
    pipe.addColorStop(0, '#2c4a4a');
    pipe.addColorStop(0.35, '#101e1f');
    pipe.addColorStop(1, '#020404');
    g.fillStyle = pipe;
    g.fillRect(left, y - r, width, r * 2);
    g.fillStyle = COLORS.black;
    for (let x = left + 60; x < right; x += 205) g.fillRect(x, y - r - 3, 14, r * 2 + 6);
  }
  g.strokeStyle = COLORS.black;
  for (let x = left; x < right; x += 190 + rnd() * 120) cable(g, x, 70, x + 160 + rnd() * 160, 74, 70 + rnd() * 120, 3 + rnd() * 4);
  // 붉은 등의 갓
  for (const x of lamps) {
    g.fillStyle = COLORS.black;
    g.fillRect(x - 3, 60, 6, 124);
    g.beginPath();
    g.moveTo(x - 9, 178);
    g.lineTo(x + 9, 178);
    g.lineTo(x + 25, 204);
    g.lineTo(x - 25, 204);
    g.fill();
    g.fillStyle = '#ffd3c4';
    g.fillRect(x - 16, 203, 32, 4);
  }
  // 끝의 문: 결투장으로 나가는 큰 아치. 테가 두껍고 층이 져 있다
  for (const [grow, color] of [[120, '#020404'], [84, '#0b1617'], [50, '#030606']] as const) {
    archPath(g, exit.x, exit.width + grow, exit.top - grow / 2, floor);
    g.fillStyle = color;
    g.fill();
    g.strokeStyle = 'rgba(150,225,205,0.28)';
    g.lineWidth = 2;
    g.stroke();
  }
  g.save();
  g.globalCompositeOperation = 'destination-out';
  archPath(g, exit.x, exit.width, exit.top, floor);
  g.fill();
  g.restore();
  // 들어 올려진 쇠창살의 끝
  g.save();
  archPath(g, exit.x, exit.width, exit.top, floor);
  g.clip();
  g.fillStyle = COLORS.black;
  for (let bar = -3; bar <= 3; bar += 1) {
    const x = exit.x + bar * 44;
    g.fillRect(x - 5, exit.top, 10, 96);
    g.beginPath();
    g.moveTo(x - 9, exit.top + 96);
    g.lineTo(x + 9, exit.top + 96);
    g.lineTo(x, exit.top + 124);
    g.fill();
  }
  g.fillRect(exit.x - 200, exit.top + 62, 400, 12);
  g.restore();
  // 천장의 검은 보와 바닥
  const roof = g.createLinearGradient(0, 0, 0, 110);
  roof.addColorStop(0, '#000000');
  roof.addColorStop(0.7, '#020404');
  roof.addColorStop(1, 'rgba(2,4,4,0)');
  g.fillStyle = roof;
  g.fillRect(left, 0, width, 110);
  const ground = g.createLinearGradient(0, floor, 0, H);
  ground.addColorStop(0, '#15282a');
  ground.addColorStop(0.16, '#0b1617');
  ground.addColorStop(1, '#010202');
  g.fillStyle = ground;
  g.fillRect(left, floor, width, H - floor);
  g.fillStyle = 'rgba(150,215,200,0.4)';
  g.fillRect(left, floor, width, 1.5);
  // 바닥판의 이음매가 화면 앞으로 비스듬히 벌어진다
  g.strokeStyle = 'rgba(0,0,0,0.7)';
  for (let x = left; x < right; x += 96) {
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, floor);
    g.lineTo(x - 46, H);
    g.stroke();
  }
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(left, floor + 34, width, 3);
  g.restore();
}

/** 벽의 창 너머 먼 겹. 결투장 그림의 왼쪽 아래(아치와 붉은 등이 있는 칸)를 크게 옮기고 흐리게 한다. 그림이 없으면 안개만 칠한다 */
export function paintFar(g: Ctx, width: number, arena: CanvasImageSource | null): void {
  const fog = g.createLinearGradient(0, 0, 0, H);
  fog.addColorStop(0, '#0f2a2c');
  fog.addColorStop(0.6, '#2c6466');
  fog.addColorStop(1, '#153436');
  g.fillStyle = fog;
  g.fillRect(0, 0, width, H);
  if (arena) {
    g.save();
    g.filter = 'blur(4px)';
    g.globalAlpha = 0.9;
    // 결투장 그림에서 기울어진 철골과 먼 아치가 있는 칸(그림 px). 가운데의 밝은 창은 넣지 않는다(잇는 자리에 흰 세로줄이 보였다)
    const crop = { x: 610, y: 320, width: 430, height: 350 };
    const w = (crop.width / crop.height) * 560;
    for (let x = -120, i = 0; x < width; x += w, i += 1) {
      g.save();
      g.translate(x + (i % 2 ? w : 0), 60);
      g.scale(i % 2 ? -1 : 1, 1);
      g.drawImage(arena, crop.x, crop.y, crop.width, crop.height, 0, 0, w, 560);
      g.restore();
    }
    g.restore();
  }
  // 멀수록 어둡게 눌러 끝의 문보다 밝지 않게 한다
  g.fillStyle = 'rgba(4,18,20,0.34)';
  g.fillRect(0, 0, width, H);
}

/** 끝의 문 너머로 보이는 결투장. 밝게 번져 있다 */
export function paintBeyond(g: Ctx, width: number, height: number, arena: CanvasImageSource | null): void {
  g.fillStyle = '#bff5dc';
  g.fillRect(0, 0, width, height);
  if (arena) {
    g.save();
    g.filter = 'blur(2px) contrast(1.25) brightness(1.02)';
    // 결투장 그림 가운데의 거대한 기계와 그 아래 바닥(그림 px)
    const h = 820;
    const w = (width / height) * h;
    g.drawImage(arena, 1390 - w / 2, 50, w, h, 0, 0, width, height);
    g.restore();
  }
  const glare = g.createRadialGradient(width / 2, height * 0.42, 10, width / 2, height * 0.42, height * 0.7);
  glare.addColorStop(0, 'rgba(240,255,246,0.28)');
  glare.addColorStop(1, 'rgba(217,255,233,0.05)');
  g.fillStyle = glare;
  g.fillRect(0, 0, width, height);
}

export type FrontKind = 'pillar' | 'cables' | 'beam';
export const FRONT_SIZE: Record<FrontKind, { width: number; blur: number }> = {
  pillar: { width: 420, blur: 11 },
  cables: { width: 520, blur: 7 },
  beam: { width: 620, blur: 13 },
};

/** 화면 바로 앞을 스쳐 가는 검은 실루엣. 초점이 맞지 않아 번져 있다 */
export function paintFront(g: Ctx, kind: FrontKind): void {
  const { width, blur } = FRONT_SIZE[kind];
  const rnd = seeded(kind.length * 31);
  const pad = blur * 3;
  const height = H + 80;
  g.save();
  g.filter = `blur(${blur}px)`;
  g.fillStyle = '#010303';
  g.strokeStyle = '#010303';
  const middle = width / 2;
  if (kind === 'pillar') {
    g.fillRect(middle - 62, -60, 96, height + 120);
    g.fillRect(middle + 74, -60, 22, height + 120);
    for (let y = -20; y < height; y += 170) {
      g.lineWidth = 18;
      g.beginPath();
      g.moveTo(middle + 40, y);
      g.lineTo(middle + 88, y + 85);
      g.lineTo(middle + 40, y + 170);
      g.stroke();
    }
    g.fillRect(middle - 100, height - 110, 220, 200);
  } else if (kind === 'cables') {
    for (let i = 0; i < 6; i += 1) {
      const x = pad + rnd() * (width - pad * 2 - 160);
      cable(g, x, -50, x + 90 + rnd() * 120, -50, 360 + rnd() * 560, 7 + rnd() * 9);
    }
    g.lineWidth = 11;
    const x = middle + 60;
    g.beginPath();
    g.moveTo(x, -60);
    g.lineTo(x + 6, 300);
    g.stroke();
    g.beginPath();
    g.arc(x + 6, 326, 24, 0, Math.PI * 2);
    g.stroke();
  } else {
    g.save();
    g.translate(middle, height / 2);
    // 위아래 끝으로 빠져나가는 기울기. 더 눕히면 캔버스의 옆변에서 반듯하게 잘려 보인다
    g.rotate(-1.12);
    g.fillRect(-620, -46, 1240, 24);
    g.fillRect(-620, 34, 1240, 24);
    g.lineWidth = 15;
    for (let x = -600; x < 600; x += 90) {
      g.beginPath();
      g.moveTo(x, -34);
      g.lineTo(x + 45, 46);
      g.lineTo(x + 90, -34);
      g.stroke();
    }
    g.restore();
  }
  g.restore();
}

/** 위에서 아래로 떨어지는 빛줄기(흰색, 쓰는 쪽이 색을 입힌다). 아래로 갈수록 넓고 옅다 */
export function paintCone(g: Ctx, width: number, height: number): void {
  g.save();
  g.filter = 'blur(9px)';
  for (const [spread, alpha] of [[0.46, 0.34], [0.32, 0.4], [0.16, 0.45]] as const) {
    const fade = g.createLinearGradient(0, 0, 0, height);
    fade.addColorStop(0, `rgba(255,255,255,${alpha})`);
    fade.addColorStop(0.55, `rgba(255,255,255,${alpha * 0.42})`);
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fade;
    g.beginPath();
    g.moveTo(width / 2 - 13, 8);
    g.lineTo(width / 2 + 13, 8);
    g.lineTo(width / 2 + width * spread, height);
    g.lineTo(width / 2 - width * spread, height);
    g.fill();
  }
  g.restore();
}

/** 문에서 통로 쪽(왼쪽)으로 뻗는 빛줄기 여럿. 그림의 오른쪽 변이 문이다 */
export function paintShafts(g: Ctx, width: number, height: number): void {
  const rnd = seeded(7);
  g.save();
  g.filter = 'blur(12px)';
  for (let i = 0; i < 9; i += 1) {
    const y0 = height * (0.06 + (i / 9) * 0.62);
    const thick = height * (0.025 + rnd() * 0.05);
    const drop = height * (0.1 + (i / 9) * 0.34);
    const alpha = 0.16 + rnd() * 0.2;
    const fade = g.createLinearGradient(width, 0, 0, 0);
    fade.addColorStop(0, `rgba(255,255,255,${alpha})`);
    fade.addColorStop(0.5, `rgba(255,255,255,${alpha * 0.35})`);
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fade;
    g.beginPath();
    g.moveTo(width + 30, y0);
    g.lineTo(width + 30, y0 + thick);
    g.lineTo(0, y0 + drop + thick * 3.4);
    g.lineTo(0, y0 + drop);
    g.fill();
  }
  g.restore();
}

/** 가운데가 밝고 둘레로 옅어지는 빛(흰색) */
export function paintGlow(g: Ctx, size: number): void {
  const half = size / 2;
  const light = g.createRadialGradient(half, half, 0, half, half, half);
  for (const [at, alpha] of [[0, 1], [0.18, 0.62], [0.42, 0.22], [0.72, 0.05], [1, 0]] as const) light.addColorStop(at, `rgba(255,255,255,${alpha})`);
  g.fillStyle = light;
  g.fillRect(0, 0, size, size);
}

/** 화면 둘레를 어둡게 눌러 가운데를 보게 한다 */
export function paintVignette(g: Ctx, width: number, height: number): void {
  g.save();
  g.scale(width, height);
  const shade = g.createRadialGradient(0.54, 0.6, 0.24, 0.54, 0.56, 0.82);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(0.55, 'rgba(0,0,0,0.42)');
  shade.addColorStop(1, 'rgba(0,0,0,0.92)');
  g.fillStyle = shade;
  g.fillRect(0, 0, 1, 1);
  g.restore();
}

/**
 * 토리의 걷기 그림에서 빛을 받는 가장자리만 남긴다(흰색, 쓰는 쪽이 색을 입힌다). 빛이 오는 쪽으로 옮긴 그림을 빼면 그쪽 테만 남는다.
 * dx와 dy는 빛이 오는 반대쪽으로 그림을 옮기는 거리(그림 px)이고, cut의 왼쪽(잘린 꼬리)은 지운다.
 */
export function paintRim(g: Ctx, frame: CanvasImageSource, width: number, height: number, dx: number, dy: number, cut: number): void {
  g.drawImage(frame, 0, 0, width, height);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, width, height);
  g.globalCompositeOperation = 'destination-out';
  g.filter = 'blur(3px)';
  for (let i = 0; i < 3; i += 1) g.drawImage(frame, dx, dy, width, height);
  g.filter = 'none';
  if (cut > 0) g.clearRect(0, 0, cut, height);
  g.globalCompositeOperation = 'source-over';
}
