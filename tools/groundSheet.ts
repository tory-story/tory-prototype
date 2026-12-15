import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GI_SECTION } from '../src/rooms/giSection';
import type { BackdropData, TerrainData } from '../src/rooms/rooms';
import { DEFAULTS } from '../src/config/defaults';

/*
 * 기 구간의 배경 그림 위에 충돌 선을 겹쳐 그리고, 그려진 땅(look: 'picture')의 윗변이 그림의 땅 윗변에서 얼마나 벗어났는지 잰다
 * (PLAN 10절 묶음 자, `npm run ground`). 그림마다 HTML 한 장을 만들고, 그 안의 스크립트가 그림 픽셀을 읽어 땅 윗변을 찾는다.
 * 재는 법: 충돌 선 위의 점마다(그림 6px 간격) 그 세로줄의 위아래 50px(피그마 75px, 0.5m) 안에서, 위 6px보다 아래 6px이 가장 크게
 * 어두워지는 줄을 그림의 땅 윗변으로 본다(땅은 배경보다 어둡게 그려져 있다). 밝기 차가 8보다 작으면 윗변을 찾지 못한 것으로 친다.
 * 땅 위의 바위, 풀, 폐품도 배경보다 어두워서 그 윗변을 잡기도 한다. 그래서 숫자는 가운데값으로 보고, 그림에서 하늘색 점과 빨간 선을 함께 본다.
 * 숫자는 피그마 px이고(그림은 피그마의 3분의 2 크기다), 차이가 +면 그림의 땅이 충돌 선보다 아래에 있어 토리가 떠 보인다.
 * 임시 무늬의 땅(look: 'temporary')은 주황 점선, 방의 테두리와 그림의 끊긴 길을 검게 이은 땅(look: 'black')은 회색으로 그리기만 하고 재지 않는다.
 */

const FIGMA_PER_M = 150;
/** 화면에 찍는 그림의 긴 변(px) */
const SHOT = 1600;

export interface GroundSheet {
  name: string;
  file: string;
  width: number;
  height: number;
}

interface Segment {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** 몇 번째 지형인지(GI_SECTION.terrain의 순서) */
  terrain: number;
  kind: 'picture' | 'temporary' | 'black' | 'grate' | 'stonewall' | 'rock' | 'edge';
}

/** 지형의 윗변들(피그마 px). 지형은 왼쪽 위, 오른쪽 위, 오른쪽 아래, 왼쪽 아래 순서로 적혀 있어 x가 커지는 변이 윗변이다. */
function topEdges(terrain: readonly TerrainData[]): Segment[] {
  return terrain.flatMap((t, index) =>
    t.points.flatMap((p, i) => {
      const q = t.points[(i + 1) % t.points.length];
      if (q.x <= p.x) return [];
      const kind = t.look ?? 'edge';
      return [{ x0: p.x * FIGMA_PER_M, y0: p.y * FIGMA_PER_M, x1: q.x * FIGMA_PER_M, y1: q.y * FIGMA_PER_M, terrain: index, kind }];
    }),
  );
}

/** 그림의 자리(피그마 px)에 걸치는 선을 그림 px로 옮긴다 */
function inPicture(segments: readonly Segment[], art: BackdropData, size: { width: number; height: number }): Segment[] {
  const [left, top] = [art.x * FIGMA_PER_M, art.y * FIGMA_PER_M];
  const [right, bottom] = [left + art.width * FIGMA_PER_M, top + art.height * FIGMA_PER_M];
  const scale = size.width / (art.width * FIGMA_PER_M);
  return segments.flatMap((s) => {
    const x0 = Math.max(s.x0, left);
    const x1 = Math.min(s.x1, right);
    if (x1 <= x0) return [];
    const yAt = (x: number) => s.y0 + ((s.y1 - s.y0) * (x - s.x0)) / (s.x1 - s.x0);
    const [y0, y1] = [yAt(x0), yAt(x1)];
    if (Math.max(y0, y1) < top - 1 || Math.min(y0, y1) > bottom + 1) return [];
    return [{ ...s, x0: (x0 - left) * scale, y0: (y0 - top) * scale, x1: (x1 - left) * scale, y1: (y1 - top) * scale }];
  });
}

/** JPG의 가로세로(px). SOF 표지에서 읽는다. */
function jpegSize(bytes: Buffer): { width: number; height: number } {
  let i = 2;
  while (i < bytes.length) {
    const marker = bytes[i + 1];
    const length = bytes.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: bytes.readUInt16BE(i + 5), width: bytes.readUInt16BE(i + 7) };
    }
    i += 2 + length;
  }
  throw new Error('JPG 크기를 읽지 못했다');
}

/** WebP 그림의 크기(VP8X, VP8, VP8L 머리) */
function webpSize(bytes: Buffer): { width: number; height: number } {
  const kind = bytes.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
  if (kind === 'VP8 ') return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
  }
  throw new Error('WebP 크기를 읽지 못했다');
}

/** 배경 그림 파일. JPG가 없으면 WebP를 읽는다(2026-12-15부터 마을 그림은 패럴랙스의 가까운 층이라 투명한 WebP다) */
function backdropFile(root: string, file: string): { bytes: Buffer; mime: string; size: { width: number; height: number } } {
  const jpg = resolve(root, 'src/assets/backdrops', `${file}.jpg`);
  if (existsSync(jpg)) {
    const bytes = readFileSync(jpg);
    return { bytes, mime: 'image/jpeg', size: jpegSize(bytes) };
  }
  const bytes = readFileSync(resolve(root, 'src/assets/backdrops', `${file}.webp`));
  return { bytes, mime: 'image/webp', size: webpSize(bytes) };
}

/** 그림 안에서 돌아가는 재기와 그리기. 결과는 <pre id="out">에 JSON으로 쓴다(--dump-dom으로 읽는다). */
const PAGE_SCRIPT = `
const art = document.getElementById('art');
const run = () => {
  const W = art.naturalWidth, H = art.naturalHeight;
  const work = document.createElement('canvas');
  work.width = W; work.height = H;
  const wctx = work.getContext('2d');
  wctx.drawImage(art, 0, 0);
  const px = wctx.getImageData(0, 0, W, H).data;
  const lum = (x, y) => { const i = (y * W + x) * 4; return 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; };
  const column = (x, y) => { let s = 0, n = 0; for (let k = -2; k <= 2; k++) { const xx = x + k; if (xx >= 0 && xx < W) { s += lum(xx, y); n++; } } return s / n; };
  const results = [];
  for (const seg of SEGMENTS) {
    if (seg.kind !== 'picture') continue;
    const samples = [];
    for (let x = Math.ceil(seg.x0 + 2); x <= seg.x1 - 2; x += 6) {
      if (x < 3 || x > W - 4) continue;
      const yc = seg.y0 + (seg.y1 - seg.y0) * (x - seg.x0) / (seg.x1 - seg.x0);
      let best = 0, bestY = null;
      for (let y = Math.round(yc) - 50; y <= Math.round(yc) + 50; y++) {
        if (y < 7 || y > H - 7) continue;
        let above = 0, below = 0;
        for (let k = 1; k <= 6; k++) { above += column(x, y - k); below += column(x, y + k - 1); }
        const score = (above - below) / 6;
        if (score > best) { best = score; bestY = y; }
      }
      samples.push({ x, yc, edge: best >= 8 ? bestY : null, contrast: Math.round(best) });
    }
    results.push({ terrain: seg.terrain, x0: seg.x0, x1: seg.x1, samples });
  }
  // 찍을 그림: 배경 위에 충돌 선(빨강: 그려진 땅, 주황 점선: 임시 무늬, 회색: 테두리)과 찾은 땅 윗변(하늘색 점)
  const shot = document.getElementById('shot');
  const k = shot.width / W;
  const ctx = shot.getContext('2d');
  ctx.drawImage(art, 0, 0, shot.width, shot.height);
  ctx.lineWidth = 2;
  for (const seg of SEGMENTS) {
    ctx.strokeStyle = seg.kind === 'picture' ? '#ff2a2a' : seg.kind === 'temporary' ? '#ff9a1f' : '#9a9a9a';
    ctx.setLineDash(seg.kind === 'temporary' ? [8, 6] : []);
    ctx.beginPath(); ctx.moveTo(seg.x0 * k, seg.y0 * k); ctx.lineTo(seg.x1 * k, seg.y1 * k); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = '#28e8ff';
  for (const r of results) for (const s of r.samples) if (s.edge !== null) ctx.fillRect(s.x * k - 1.5, s.edge * k - 1.5, 3, 3);
  ctx.font = '600 16px Malgun Gothic, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 3;
  for (const r of results) {
    const found = r.samples.filter((s) => s.edge !== null).map((s) => (s.edge - s.yc) * FIGMA_SCALE);
    if (found.length === 0) continue;
    const sorted = [...found].sort((a, b) => a - b);
    const label = '#' + r.terrain + ' ' + Math.round(sorted[Math.floor(sorted.length / 2)]) + 'px';
    const s0 = r.samples[0];
    ctx.strokeText(label, s0.x * k + 4, s0.yc * k - 8);
    ctx.fillText(label, s0.x * k + 4, s0.yc * k - 8);
  }
  document.getElementById('out').textContent = JSON.stringify(results);
};
if (art.complete) run(); else art.addEventListener('load', run);
`;

/** 그림마다 HTML을 outDir에 쓴다. root는 저장소 폴더다. only가 비어 있지 않으면 그 이름(파일 이름)의 그림만 만든다. */
export function makeGroundSheets(root: string, outDir: string, only: readonly string[]): GroundSheet[] {
  mkdirSync(outDir, { recursive: true });
  const edges = topEdges(GI_SECTION.terrain);
  const sheets: GroundSheet[] = [];
  for (const art of GI_SECTION.backdrops ?? []) {
    if (only.length > 0 && !only.includes(art.file)) continue;
    const { bytes, mime, size } = backdropFile(root, art.file);
    const segments = inPicture(edges, art, size);
    const k = SHOT / Math.max(size.width, size.height);
    const [width, height] = [Math.round(size.width * k), Math.round(size.height * k)];
    const html =
      `<!DOCTYPE html><html><body style="margin:0;background:#000">` +
      `<img id="art" style="display:none" src="data:${mime};base64,${bytes.toString('base64')}">` +
      `<canvas id="shot" width="${width}" height="${height}" style="display:block"></canvas><pre id="out" style="display:none"></pre>` +
      `<script>const SEGMENTS = ${JSON.stringify(segments)}; const FIGMA_SCALE = ${(art.width * FIGMA_PER_M) / size.width};${PAGE_SCRIPT}</script>` +
      `</body></html>`;
    const file = resolve(outDir, `ground-${art.file}.html`);
    writeFileSync(file, html);
    sheets.push({ name: art.file, file, width, height });
  }
  return sheets;
}

interface Measured {
  terrain: number;
  x0: number;
  x1: number;
  samples: { x: number; yc: number; edge: number | null; contrast: number }[];
}

/** 그림 한 장의 재기 결과를 글로 낸다. 차이는 피그마 px이고, +면 그림의 땅이 충돌 선보다 아래다. */
export function report(name: string, measured: readonly Measured[], figmaPerImagePx: number, limit = 8): string {
  const lines = [`## ${name}`];
  if (measured.length === 0) lines.push('그려진 땅 없음');
  for (const r of measured) {
    const found = r.samples.filter((s) => s.edge !== null).map((s) => ({ x: s.x, d: (s.edge! - s.yc) * figmaPerImagePx }));
    if (found.length === 0) {
      lines.push(`#${r.terrain}: 땅 윗변을 찾지 못함(점 ${r.samples.length}개)`);
      continue;
    }
    const sorted = found.map((f) => f.d).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const over = found.filter((f) => Math.abs(f.d) > limit).length;
    lines.push(
      `#${r.terrain} (그림 x ${Math.round(r.x0)}~${Math.round(r.x1)}): 가운데값 ${median.toFixed(1)}px, ` +
        `범위 ${sorted[0].toFixed(1)}~${sorted[sorted.length - 1].toFixed(1)}px, ${limit}px 넘음 ${over}/${found.length}점` +
        (found.length < r.samples.length ? `, 못 찾음 ${r.samples.length - found.length}점` : ''),
    );
  }
  return lines.join('\n');
}

export function figmaScale(root: string, name: string): number {
  const art = (GI_SECTION.backdrops ?? []).find((b) => b.file === name);
  if (!art) throw new Error(name);
  const { size } = backdropFile(root, art.file);
  return (art.width * FIGMA_PER_M) / size.width;
}

/** 점마다 찾은 땅 윗변과 충돌 선의 높이를 피그마 좌표로 낸다(지형 번호별). 땅 선을 고칠 때 꼭짓점을 고르는 데 쓴다. */
export function edgePoints(root: string, name: string, measured: readonly Measured[]): Record<string, [number, number, number | null][]> {
  const art = (GI_SECTION.backdrops ?? []).find((b) => b.file === name);
  if (!art) throw new Error(name);
  const k = figmaScale(root, name);
  const [left, top] = [art.x * FIGMA_PER_M, art.y * FIGMA_PER_M];
  return Object.fromEntries(
    measured.map((r) => [
      `#${r.terrain}`,
      r.samples.map((s) => [Math.round(left + s.x * k), Math.round(top + s.yc * k), s.edge === null ? null : Math.round(top + s.edge * k)]),
    ]),
  );
}

/**
 * 피그마 좌표의 네모 하나를 크게 찍는 확인 그림(`npm run ground -- --zoom 왼쪽 위 오른쪽 아래`). 그 자리에 걸친 배경 그림을 모두
 * 피그마 자리대로 겹쳐 그리고(그림이 이어지는 곳을 볼 때 쓴다), 충돌 선과 50px 눈금을 얹는다. 숫자는 재지 않는다.
 */
export function makeZoomSheet(root: string, outDir: string, rect: { left: number; top: number; right: number; bottom: number }, width = 1500): GroundSheet {
  mkdirSync(outDir, { recursive: true });
  const k = width / (rect.right - rect.left);
  const height = Math.round((rect.bottom - rect.top) * k);
  const arts = (GI_SECTION.backdrops ?? []).filter((art) => {
    const [l, t] = [art.x * FIGMA_PER_M, art.y * FIGMA_PER_M];
    return l < rect.right && l + art.width * FIGMA_PER_M > rect.left && t < rect.bottom && t + art.height * FIGMA_PER_M > rect.top;
  });
  const images = arts.map((art) => ({
    src: ((file) => `data:${file.mime};base64,${file.bytes.toString('base64')}`)(backdropFile(root, art.file)),
    x: (art.x * FIGMA_PER_M - rect.left) * k,
    y: (art.y * FIGMA_PER_M - rect.top) * k,
    w: art.width * FIGMA_PER_M * k,
    h: art.height * FIGMA_PER_M * k,
  }));
  const segments = topEdges(GI_SECTION.terrain).map((s) => ({ ...s, x0: (s.x0 - rect.left) * k, y0: (s.y0 - rect.top) * k, x1: (s.x1 - rect.left) * k, y1: (s.y1 - rect.top) * k }));
  const script = `
const IMAGES = ${JSON.stringify(images)};
const SEGMENTS = ${JSON.stringify(segments)};
const RECT = ${JSON.stringify(rect)}, K = ${k};
const ctx = document.getElementById('shot').getContext('2d');
ctx.imageSmoothingEnabled = false;
Promise.all(IMAGES.map((i) => new Promise((done) => { const img = new Image(); img.onload = () => done({ img, ...i }); img.src = i.src; }))).then((loaded) => {
  for (const i of loaded) ctx.drawImage(i.img, i.x, i.y, i.w, i.h);
  ctx.lineWidth = 2;
  for (const s of SEGMENTS) {
    ctx.strokeStyle = s.kind === 'picture' ? '#ff2a2a' : s.kind === 'temporary' ? '#ff9a1f' : '#9a9a9a';
    ctx.setLineDash(s.kind === 'temporary' ? [8, 6] : []);
    ctx.beginPath(); ctx.moveTo(s.x0, s.y0); ctx.lineTo(s.x1, s.y1); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.font = '12px Arial'; ctx.fillStyle = '#ffeb3b'; ctx.strokeStyle = 'rgba(255,235,59,0.35)'; ctx.lineWidth = 1;
  for (let x = Math.ceil(RECT.left / 50) * 50; x <= RECT.right; x += 50) { const X = (x - RECT.left) * K; ctx.beginPath(); ctx.moveTo(X, 0); ctx.lineTo(X, ${height}); ctx.stroke(); ctx.fillText(String(x), X + 2, 12); }
  for (let y = Math.ceil(RECT.top / 50) * 50; y <= RECT.bottom; y += 50) { const Y = (y - RECT.top) * K; ctx.beginPath(); ctx.moveTo(0, Y); ctx.lineTo(${width}, Y); ctx.stroke(); ctx.fillText(String(y), 2, Y - 2); }
  document.getElementById('out').textContent = 'done';
});`;
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#000"><canvas id="shot" width="${width}" height="${height}" style="display:block"></canvas><pre id="out" style="display:none"></pre><script>${script}</script></body></html>`;
  const name = `zoom_${rect.left}_${rect.top}_${rect.right}_${rect.bottom}`;
  const file = resolve(outDir, `ground-${name}.html`);
  writeFileSync(file, html);
  return { name, file, width, height };
}

/**
 * 걷기 프레임을 비탈에 붙이는 두 방법을 나란히 찍는다(`npm run ground -- --slope`). 돌리기(게임에서 쓰는 방법)는 그림을 땅의 기울기만큼
 * 돌리고, 비틀기(전단)는 세로선을 세운 채 발 선만 비탈을 따르게 한다. 10, 22, 29도 비탈에서 오르막 쪽과 내리막 쪽을 본다.
 * 그림은 1번 장이고, 숙이는 각과 발 줄은 설정값(DEFAULTS.frames)을 쓴다. 게임 안에서는 비틀기를 고를 수 없다(Phaser 그림은 비틀 수 없다).
 */
export function makeSlopeSheet(root: string, outDir: string): GroundSheet {
  mkdirSync(outDir, { recursive: true });
  const png = readFileSync(resolve(root, 'src/assets/tori/walk-01.png')).toString('base64');
  const { frames } = DEFAULTS;
  const cell = { w: 360, h: 240 };
  const [width, height] = [cell.w * 4, 30 + cell.h * 3];
  const script = `
const F = ${JSON.stringify({ levelDeg: frames.levelDeg, centerX: frames.centerX, footY: frames.footY1, width: frames.width })};
const PX_PER_M = 150;
const img = new Image();
img.onload = () => {
  const ctx = document.getElementById('shot').getContext('2d');
  ctx.fillStyle = '#20262a'; ctx.fillRect(0, 0, ${width}, ${height});
  ctx.font = '600 15px Malgun Gothic, sans-serif'; ctx.fillStyle = '#fff';
  ['오르막 쪽, 돌리기', '오르막 쪽, 비틀기', '내리막 쪽, 돌리기', '내리막 쪽, 비틀기'].forEach((t, i) => ctx.fillText(t, i * ${cell.w} + 10, 20));
  const scale = (F.width / img.width) * PX_PER_M;
  [10, 22, 29].forEach((deg, row) => {
    for (let col = 0; col < 4; col++) {
      const ox = col * ${cell.w}, oy = 30 + row * ${cell.h};
      ctx.save();
      ctx.beginPath(); ctx.rect(ox, oy, ${cell.w}, ${cell.h}); ctx.clip();
      // 땅: 가운데(ox + w/2, oy + h*0.7)를 지나 오른쪽이 올라가는 비탈
      const t = Math.tan(deg * Math.PI / 180), cx = ox + ${cell.w} / 2, cy = oy + ${cell.h} * 0.7;
      ctx.fillStyle = '#5b5560';
      ctx.beginPath(); ctx.moveTo(ox, cy + t * ${cell.w} / 2); ctx.lineTo(ox + ${cell.w}, cy - t * ${cell.w} / 2); ctx.lineTo(ox + ${cell.w}, oy + ${cell.h}); ctx.lineTo(ox, oy + ${cell.h}); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(deg + '도', ox + 10, oy + 20);
      const facing = col < 2 ? 1 : -1, shear = col % 2 === 1;
      const ground = -Math.atan(t);
      ctx.translate(cx, cy);
      if (shear) ctx.transform(1, Math.tan(ground), 0, 1, 0, 0); else ctx.rotate(ground);
      ctx.rotate(F.levelDeg * Math.PI / 180 * facing);
      ctx.scale(scale * facing, scale);
      ctx.drawImage(img, -F.centerX, -F.footY);
      ctx.restore();
    }
  });
  document.getElementById('out').textContent = 'done';
};
img.src = 'data:image/png;base64,${png}';`;
  const html = `<!DOCTYPE html><html><body style="margin:0"><canvas id="shot" width="${width}" height="${height}" style="display:block"></canvas><pre id="out" style="display:none"></pre><script>${script}</script></body></html>`;
  const file = resolve(outDir, 'ground-slope.html');
  writeFileSync(file, html);
  return { name: 'slope', file, width, height };
}
