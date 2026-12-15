import { paintShafts, seeded } from './passage';

/**
 * 접수의 거치대, 보관 걸이, 결투장 문을 캔버스에 칠한다(2026-12-16). 결투장 배경 그림의 가까운 물건처럼 거의 검은 실루엣에
 * 등 쪽 가장자리의 빛만 남긴다. 개발 담당이 그림을 뽑아 오면 이 파일 대신 그 그림을 쓴다.
 * 크기는 m로 받고 그림의 1m는 ART_PX다.
 */
type Ctx = CanvasRenderingContext2D;
export const ART_PX = 200;
const C = { body: '#15110e', dark: '#070605', rim: 'rgba(255,186,120,0.75)', soft: 'rgba(196,122,72,0.35)', iron: '#5d5348', mint: 'rgba(200,255,226,0.7)' };

/** 나뭇결과 긁힌 자국. 이미 칠한 곳에만 얹는다 */
function grain(g: Ctx, w: number, h: number, seed: number, upright: boolean): void {
  const rnd = seeded(seed);
  g.save();
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < (w * h) / 260; i += 1) {
    const long = 10 + rnd() * 46;
    g.fillStyle = rnd() < 0.45 ? `rgba(150,96,60,${0.05 + rnd() * 0.13})` : `rgba(0,0,0,${0.1 + rnd() * 0.3})`;
    g.fillRect(rnd() * w, rnd() * h, upright ? 1 + rnd() * 2 : long, upright ? long : 1 + rnd() * 2);
  }
  g.restore();
}

/** 손으로 깎은 듯 가장자리가 조금 어긋난 각재 */
function timber(g: Ctx, x: number, y: number, w: number, h: number, seed: number): void {
  const rnd = seeded(seed);
  const j = (): number => (rnd() - 0.5) * 4;
  g.beginPath();
  g.moveTo(x + j(), y + j());
  g.lineTo(x + w / 2, y + j());
  g.lineTo(x + w + j(), y + j());
  g.lineTo(x + w + j(), y + h / 2);
  g.lineTo(x + w + j(), y + h + j());
  g.lineTo(x + j(), y + h + j());
  g.closePath();
  g.fillStyle = C.body;
  g.fill();
}

function ring(g: Ctx, x: number, y: number, r: number): void {
  g.lineWidth = 6;
  g.strokeStyle = C.dark;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = C.iron;
  g.stroke();
  g.lineWidth = 2;
  g.strokeStyle = C.rim;
  g.beginPath();
  g.arc(x, y, r, Math.PI * 1.1, Math.PI * 1.8);
  g.stroke();
}

/** 거치대. 왼쪽 위가 (0, 0)이고 slots는 칸 가운데의 x(m), beam은 가로대 윗변의 y(m)다 */
export function paintRack(g: Ctx, width: number, height: number, beam: number, post: number, slots: readonly number[]): void {
  const s = ART_PX;
  const [w, h, p, top] = [width * s, height * s, post * s, beam * s];
  const inset = p * 0.6;
  timber(g, inset, top, p, h - top, 1);
  timber(g, w - inset - p, top, p, h - top, 2);
  timber(g, inset * 0.2, h - 12, p * 1.9, 12, 3);
  timber(g, w - inset * 0.2 - p * 1.9, h - 12, p * 1.9, 12, 4);
  timber(g, inset, h - 0.3 * s, w - inset * 2, p * 0.6, 5);
  // 가로대를 받치는 빗살
  g.strokeStyle = C.body;
  g.lineWidth = p * 0.5;
  for (const [x, dir] of [[inset + p / 2, 1], [w - inset - p / 2, -1]] as const) {
    g.beginPath();
    g.moveTo(x, top + 0.3 * s);
    g.lineTo(x + dir * 0.2 * s, top + p * 0.5);
    g.stroke();
  }
  timber(g, 2, top, w - 4, p * 0.95, 6);
  // 칸마다 등을 얹는 작은 받침
  for (const x of slots) timber(g, x * s - 8, top - 14, 16, 16, 7);
  grain(g, w, h, 11, true);
  // 등이 위에서 비추므로 윗변이 밝다
  g.fillStyle = C.rim;
  g.fillRect(4, top, w - 8, 2.5);
  g.fillStyle = C.soft;
  g.fillRect(4, top + 2.5, w - 8, 5);
  g.fillRect(inset, h - 0.3 * s, w - inset * 2, 2);
  g.fillRect(inset + p - 3, top + p, 3, h - top - p - 14);
  g.fillRect(w - inset - p, top + p, 3, h - top - p - 14);
  for (const x of slots) ring(g, x * s, top + p * 0.95 + 9, 10);
}

/** 벽에 박은 보관 걸이 */
export function paintStore(g: Ctx, width: number, board: number, pegs: readonly number[]): void {
  const s = ART_PX;
  const [w, h] = [width * s, board * s];
  timber(g, 2, 2, w - 4, h, 21);
  grain(g, w, h, 23, false);
  g.fillStyle = C.rim;
  g.fillRect(5, 3, w - 10, 2.5);
  g.fillStyle = C.soft;
  g.fillRect(5, 5.5, w - 10, 5);
  for (const x of [16, w - 16]) {
    g.fillStyle = C.iron;
    g.beginPath();
    g.arc(x, h / 2 + 2, 4.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = C.rim;
    g.fillRect(x - 2, h / 2 - 2, 4, 1.5);
  }
  for (const x of pegs) ring(g, x * s, h + 9, 10);
}

/** 옆에서 본 무거운 철문. 철판을 겹쳐 박았고, 결투장 쪽(오른쪽)과 아래 끝에 옅은 빛이 걸린다 */
export function paintGate(g: Ctx, width: number, height: number): void {
  const s = ART_PX;
  const [w, h] = [width * s, height * s];
  const rnd = seeded(41);
  const body = g.createLinearGradient(0, 0, w, 0);
  body.addColorStop(0, '#1c2423');
  body.addColorStop(0.25, '#111816');
  body.addColorStop(0.8, '#0b1110');
  body.addColorStop(1, '#22342f');
  g.fillStyle = body;
  g.fillRect(8, 0, w - 16, h);
  for (let y = 0; y < h; y += 96) {
    g.fillStyle = `rgba(120,160,150,${0.03 + rnd() * 0.07})`;
    g.fillRect(10, y, w - 20, 94);
    g.fillStyle = 'rgba(0,0,0,0.8)';
    g.fillRect(8, y + 93, w - 16, 3);
  }
  for (let i = 0; i < 150; i += 1) {
    g.fillStyle = rnd() < 0.5 ? `rgba(112,52,30,${0.08 + rnd() * 0.2})` : `rgba(0,0,0,${0.15 + rnd() * 0.3})`;
    g.fillRect(10 + rnd() * (w - 24), rnd() * h, 1 + rnd() * 4, 14 + rnd() * 80);
  }
  // 가로 보강대와 굵은 못
  for (let k = 0; k < 6; k += 1) {
    const y = h - 62 - k * ((h - 120) / 5.2);
    g.fillStyle = '#0c1110';
    g.fillRect(0, y, w, 46);
    g.fillStyle = 'rgba(160,205,190,0.28)';
    g.fillRect(0, y, w, 2);
    g.fillStyle = 'rgba(0,0,0,0.7)';
    g.fillRect(0, y + 43, w, 4);
    for (const x of [14, w / 2, w - 14]) {
      g.fillStyle = '#27332f';
      g.beginPath();
      g.arc(x, y + 23, 6, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(190,230,214,0.4)';
      g.fillRect(x - 3, y + 18, 5, 2);
    }
  }
  g.fillStyle = C.mint;
  g.fillRect(w - 10, 0, 2, h);
  g.fillRect(8, h - 2.5, w - 16, 2.5);
  g.fillStyle = C.soft;
  g.fillRect(8, 0, 2.5, h);
}

/** 문을 매단 쇠사슬 */
export function paintChain(g: Ctx, height: number): void {
  for (let y = -6, i = 0; y < height; y += 17, i += 1) {
    g.strokeStyle = '#0b0f0e';
    g.lineWidth = 5;
    g.beginPath();
    g.ellipse(8, y + 10, i % 2 ? 1.5 : 5, 11, 0, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(150,190,176,0.35)';
    g.lineWidth = 1;
    g.stroke();
  }
}

/** 천장 등의 갓(64×32px) */
export function paintShade(g: Ctx): void {
  g.fillStyle = '#0a0807';
  g.beginPath();
  g.moveTo(26, 0);
  g.lineTo(38, 0);
  g.quadraticCurveTo(44, 14, 62, 24);
  g.lineTo(2, 24);
  g.quadraticCurveTo(20, 14, 26, 0);
  g.fill();
  g.fillStyle = '#ffe9c8';
  g.fillRect(8, 24, 48, 3);
}

/** 접수 둘레의 어둠. 등 아래는 남기고 둘레로 짙어졌다가, 캔버스의 가장자리에서는 다시 사라져 네모난 끝이 보이지 않는다 */
export function paintDim(g: Ctx, width: number, height: number): void {
  g.save();
  g.translate(width / 2, height / 2);
  g.scale(width / 2, height / 2);
  const light = g.createRadialGradient(0, 0.1, 0.12, 0, 0, 1);
  light.addColorStop(0, 'rgba(2,6,8,0)');
  light.addColorStop(0.35, 'rgba(2,6,8,0.7)');
  light.addColorStop(0.6, 'rgba(2,6,8,1)');
  light.addColorStop(1, 'rgba(2,6,8,0)');
  g.fillStyle = light;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

/** 문 너머를 덮는 어둠. 문 쪽 끝에서 조금씩 짙어진다 */
export function paintBeyondDark(g: Ctx, width: number, height: number): void {
  const side = g.createLinearGradient(0, 0, width, 0);
  side.addColorStop(0, 'rgba(1,4,5,0)');
  side.addColorStop(0.08, 'rgba(1,4,5,1)');
  side.addColorStop(1, 'rgba(1,4,5,1)');
  g.fillStyle = side;
  g.fillRect(0, 0, width, height);
}

/** 문에서 왼쪽으로 쏟아지는 빛줄기. 오른쪽 끝은 문 너머로 번지며 사라져 세로로 잘려 보이지 않는다 */
export function paintGateLight(g: Ctx, width: number, height: number): void {
  paintShafts(g, width, height);
  const fade = g.createLinearGradient(0, 0, width, 0);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(0.72, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = fade;
  g.fillRect(0, 0, width, height);
  g.globalCompositeOperation = 'source-over';
}
