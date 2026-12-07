import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { boulderPaints, dustPaints } from '../src/art/boulder';
import { guardPaints } from '../src/art/guard';
import type { GuardPose } from '../src/art/guard';
import { creeperPaints, dartPaints, plantPaints, podPaints, wrapPaints } from '../src/art/plant';
import type { PlantPose } from '../src/art/plant';
import { PPM } from '../src/config/defaults';
import { GI_SECTION } from '../src/rooms/giSection';
import type { Point } from '../src/rooms/rooms';
import type { Paint, Stop } from '../src/tori/paint';

/**
 * 코드로 그린 길의 물건을 배경 그림 위에 게임 화면과 같은 크기로 찍는다(npm run props). 그림을 고치면 이 시트를 직접 본다.
 * 칸마다 방 좌표의 한 자리를 가운데에 두고 배경 그림을 깐 뒤 도형 목록을 얹는다. zoom이 1이면 게임 화면과 같은 크기(1m가 100px)다.
 */

interface Cell {
  title: string;
  /** 칸의 가운데(방 좌표, m) */
  center: Point;
  /** 칸의 크기(m) */
  size: readonly [number, number];
  zoom: number;
  /** 토리 대신 세워 둘 몸통의 자리(있으면 초록 몸을 그린다). 감긴 줄기의 앞뒤를 볼 때 쓴다. */
  tori?: Point;
  /** 토리보다 먼저 그릴 것과 나중에 그릴 것 */
  back?: readonly Paint[];
  front?: readonly Paint[];
}

interface Sheet {
  name: string;
  cells: Cell[];
  columns: number;
}

const m = (px: number): number => px / 150;

let gradientId = 0;

/** 칠할 도형 목록을 SVG 글로 옮긴다. src/view/paintSurface.ts가 캔버스에 하는 일과 같다. */
function toSvg(paints: readonly Paint[], S: number): string {
  let defs = '';
  const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
  const points = (list: readonly Point[]): string => list.map((p) => `${(p.x * S).toFixed(2)},${(p.y * S).toFixed(2)}`).join(' ');
  const stops = (list: readonly Stop[]): string =>
    list.map(([offset, color, alpha]) => `<stop offset="${offset}" stop-color="${hex(color)}" stop-opacity="${alpha ?? 1}"/>`).join('');
  const render = (list: readonly Paint[]): string =>
    list
      .map((paint) => {
        if (paint.kind === 'poly') {
          if (paint.points.length < 3) return '';
          let fill = '';
          if (typeof paint.fill === 'number') fill = hex(paint.fill);
          else {
            const id = `g${(gradientId += 1)}`;
            const { from, to } = paint.fill;
            defs += `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${from.x * S}" y1="${from.y * S}" x2="${to.x * S}" y2="${to.y * S}">${stops(paint.fill.stops)}</linearGradient>`;
            fill = `url(#${id})`;
          }
          return `<polygon points="${points(paint.points)}" fill="${fill}" fill-opacity="${paint.alpha ?? 1}"/>`;
        }
        if (paint.kind === 'ellipse') {
          if (!(paint.rx > 0 && paint.ry > 0)) return '';
          let fill = '';
          if (typeof paint.fill === 'number') fill = hex(paint.fill);
          else {
            const id = `g${(gradientId += 1)}`;
            defs += `<radialGradient id="${id}">${stops(paint.fill)}</radialGradient>`;
            fill = `url(#${id})`;
          }
          const turn = ((paint.angle ?? 0) * 180) / Math.PI;
          const [cx, cy] = [paint.x * S, paint.y * S];
          return `<ellipse cx="${cx}" cy="${cy}" rx="${paint.rx * S}" ry="${paint.ry * S}" transform="rotate(${turn} ${cx} ${cy})" fill="${fill}" fill-opacity="${paint.alpha ?? 1}"/>`;
        }
        if (paint.kind === 'line') {
          if (paint.points.length < 2) return '';
          const tag = paint.closed ? 'polygon' : 'polyline';
          return `<${tag} points="${points(paint.points)}" fill="none" stroke="${hex(paint.color)}" stroke-opacity="${paint.alpha ?? 1}" stroke-width="${paint.width * S}" stroke-linejoin="round" stroke-linecap="round"/>`;
        }
        if (paint.points.length < 3) return '';
        const id = `c${(gradientId += 1)}`;
        defs += `<clipPath id="${id}"><polygon points="${points(paint.points)}"/></clipPath>`;
        return `<g clip-path="url(#${id})">${render(paint.paints)}</g>`;
      })
      .join('');
  const body = render(paints);
  return `<defs>${defs}</defs>${body}`;
}

/** 토리 대신 세워 두는 몸. 디자인 담당의 그림과 같은 초록이고 크기만 맞춘 것이다. */
function standIn(at: Point): Paint[] {
  const green = 0x1f9d4d;
  return [
    { kind: 'line', points: [{ x: at.x - 0.3, y: at.y + 0.02 }, { x: at.x - 0.75, y: at.y + 0.1 }, { x: at.x - 1.1, y: at.y + 0.2 }], width: 0.09, color: green },
    { kind: 'ellipse', x: at.x, y: at.y, rx: 0.36, ry: 0.125, fill: green },
    { kind: 'ellipse', x: at.x + 0.42, y: at.y - 0.06, rx: 0.15, ry: 0.11, fill: green },
    { kind: 'ellipse', x: at.x + 0.46, y: at.y - 0.11, rx: 0.045, ry: 0.055, fill: 0xffffff },
    { kind: 'line', points: [{ x: at.x + 0.2, y: at.y + 0.08 }, { x: at.x + 0.26, y: at.y + 0.25 }], width: 0.06, color: green },
    { kind: 'line', points: [{ x: at.x - 0.2, y: at.y + 0.08 }, { x: at.x - 0.26, y: at.y + 0.25 }], width: 0.06, color: green },
  ];
}

function cellSvg(cell: Cell): { svg: string; width: number; height: number } {
  const S = PPM * cell.zoom;
  const [w, h] = [cell.size[0] * S, cell.size[1] * S];
  const [left, top] = [cell.center.x - cell.size[0] / 2, cell.center.y - cell.size[1] / 2];
  const images = (GI_SECTION.backdrops ?? [])
    .filter((b) => b.x < left + cell.size[0] && b.x + b.width > left && b.y < top + cell.size[1] && b.y + b.height > top)
    .map((b) => `<image href="../src/assets/backdrops/${b.file}.jpg" x="${b.x * S}" y="${b.y * S}" width="${b.width * S}" height="${b.height * S}" preserveAspectRatio="none"/>`)
    .join('');
  const layers = [cell.back ?? [], cell.tori ? standIn(cell.tori) : [], cell.front ?? []].map((paints) => toSvg(paints, S)).join('');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${left * S} ${top * S} ${w} ${h}" style="background:#000">` +
    `${images}${layers}</svg>`;
  return { svg, width: w, height: h };
}

function page(sheet: Sheet): { html: string; width: number; height: number } {
  const cells = sheet.cells.map((cell) => ({ cell, ...cellSvg(cell) }));
  const rows: (typeof cells)[] = [];
  for (let i = 0; i < cells.length; i += sheet.columns) rows.push(cells.slice(i, i + sheet.columns));
  const gap = 12;
  const label = 22;
  const width = Math.max(...rows.map((row) => row.reduce((sum, each) => sum + each.width + gap, gap)));
  const height = rows.reduce((sum, row) => sum + Math.max(...row.map((each) => each.height)) + label + gap, gap);
  const body = rows
    .map(
      (row) =>
        `<div class="row">${row
          .map(({ cell, svg, width: w }) => `<figure style="width:${w}px"><figcaption>${cell.title}</figcaption>${svg}</figure>`)
          .join('')}</div>`,
    )
    .join('');
  const html =
    `<!doctype html><meta charset="utf-8"><title>${sheet.name}</title><style>` +
    `body{margin:0;padding:${gap}px 0 0 ${gap}px;background:#1b1d1f;font:13px/1.2 'Malgun Gothic',sans-serif;color:#d7dbdf}` +
    `.row{display:flex;gap:${gap}px;margin-bottom:${gap}px}figure{margin:0}figcaption{height:${label}px;white-space:nowrap;overflow:hidden}svg{display:block}` +
    `</style>${body}`;
  return { html, width: Math.ceil(width), height: Math.ceil(height) };
}

// ---- 자리 ----

/** #2의 덫 식물이 선 오르막 */
const TRAP_2 = GI_SECTION.traps![0];
const TRAP_7 = GI_SECTION.traps![1];
const SLOPE_2 = -Math.atan(0.384);
/** 위층 복도 바닥(#9)과 등이 달린 방의 긴 발판(#5), 세로 통로 왼쪽 위 방의 바닥(#7) */
const UPPER = { x: m(10350), y: m(-1889) };
const GUARD_1 = GI_SECTION.guards![0];
const GUARD_2 = GI_SECTION.guards![1];
const ARENA = GI_SECTION.duels?.find((duel) => duel.finale) ?? GI_SECTION.duels?.[0];

const plant = (root: Point, height: number, over: Partial<PlantPose> = {}): PlantPose => ({
  root,
  height,
  curl: 1,
  grow: 1,
  coil: 1,
  lean: 0,
  glow: 0.8,
  droop: 0,
  time: 1.3,
  slope: 0,
  ...over,
});

const guard = (data: { x: number; y: number; width: number; height: number; facing: number }, over: Partial<GuardPose> = {}): GuardPose => ({
  x: data.x,
  y: data.y,
  width: data.width,
  height: data.height,
  facing: data.facing >= 0 ? 1 : -1,
  phase: 'idle',
  progress: 0,
  hurt: 0,
  blocked: 0,
  time: 0.8,
  fall: 0,
  ...over,
});

function plantSheet(): Sheet {
  const root2 = { x: TRAP_2.x, y: TRAP_2.y };
  const visible2 = (TRAP_2.height ?? 0.9) + 0.1;
  const root7 = { x: TRAP_7.x, y: TRAP_7.y };
  const visible7 = (TRAP_7.height ?? 0.5) + 0.1;
  const view2 = { center: { x: root2.x + 0.2, y: root2.y - 0.75 }, size: [4.2, 3] as const };
  const held = { x: root2.x + 0.05, y: root2.y - 0.255 };
  const wrap = (grow: number, squeeze = 0): { back: Paint[]; front: Paint[] } =>
    wrapPaints({ root: root2, body: held, tilt: SLOPE_2 * 0.7, radius: 0.125, from: -0.24, to: 0.2, height: visible2, grow, squeeze, glow: 1, time: 0.4 });
  const cells: Cell[] = [
    { title: '#2 기다림 (2배)', ...view2, zoom: 2, back: plantPaints(plant(root2, visible2, { slope: SLOPE_2 })) },
    { title: '#2 토리가 다가옴: 기울고 밝아짐 (2배)', ...view2, zoom: 2, tori: { x: root2.x - 1.3, y: root2.y + 0.5 - 0.255 }, back: plantPaints(plant(root2, visible2, { slope: SLOPE_2, lean: -0.1, glow: 1, coil: 1.08 })) },
    { title: '#2 솟는 중 (2배)', ...view2, zoom: 2, back: plantPaints(plant(root2, visible2, { slope: SLOPE_2, grow: 0.5, coil: 0.7 })) },
    { title: '#2 묶음: 감아 오르는 중 (2배)', ...view2, zoom: 2, tori: held, ...wrap(0.55, 1) },
    { title: '#2 묶음 (2배)', ...view2, zoom: 2, tori: held, ...wrap(1) },
    { title: '#2 풀린 뒤 늘어짐 (2배)', ...view2, zoom: 2, back: plantPaints(plant(root2, visible2, { slope: SLOPE_2, droop: 1, glow: 0.15 })) },
    { title: '#2 게임 화면 크기', center: { x: root2.x + 1, y: root2.y - 1.6 }, size: [12.8, 7.2], zoom: 1, tori: { x: root2.x - 3, y: root2.y + 1.15 - 0.255 }, back: plantPaints(plant(root2, visible2, { slope: SLOPE_2 })) },
    { title: '#7 계단 첫 턱 (2배)', center: { x: root7.x + 0.3, y: root7.y - 0.6 }, size: [4.2, 3], zoom: 2, back: plantPaints(plant(root7, visible7, { curl: -1 })) },
    { title: '#7 게임 화면 크기', center: { x: root7.x + 2.5, y: root7.y - 1.2 }, size: [12.8, 7.2], zoom: 1, tori: { x: root7.x + 4, y: m(-2590) - 0.255 }, back: plantPaints(plant(root7, visible7, { curl: -1 })) },
  ];
  if (ARENA) {
    const y = ARENA.floorY;
    const x = (ARENA.left + ARENA.right) / 2;
    const ground = Array.from({ length: 9 }, (_, i) => ({ x: x - 0.9 + (1.8 * i) / 8, y }));
    cells.push({ title: '보스가 깐 덫 (2배)', center: { x, y: y - 0.6 }, size: [4.2, 3], zoom: 2, back: creeperPaints({ ground, grow: 1, glow: 0.8, droop: 0, time: 0.5 }) });
    cells.push({
      title: '날아가는 덩굴 (2배)',
      center: { x, y: y - 0.6 },
      size: [4.2, 3],
      zoom: 2,
      front: dartPaints({ x: x - 0.6, y: y - 0.45 }, { x: x + 0.5, y: y - 0.45 }, 0.14, 0.2),
    });
    for (const [title, warning] of [['덩굴을 쏘는 꼬투리: 기다림 (2배)', 0], ['덩굴을 쏘는 꼬투리: 예고 (2배)', 0.8]] as const) {
      cells.push({
        title,
        center: { x, y: y - 0.6 },
        size: [4.2, 3],
        zoom: 2,
        back: podPaints({ x: x + 0.8, y, direction: -1, mouth: 0.3, warning, time: 0.3 }),
      });
    }
  }
  return { name: 'plant', cells, columns: 3 };
}

function rockSheet(): Sheet {
  const cells: Cell[] = [];
  const rock2 = GI_SECTION.boulders![0];
  for (const [i, angle] of [0, -0.9, -1.8, -2.9].entries()) {
    const at = { x: UPPER.x - 2 + i * 0.4, y: UPPER.y - 0.75 };
    cells.push({
      title: `#9 지름 1.5m, 굴러감 ${angle} rad (2배)`,
      center: { x: at.x, y: UPPER.y - 0.9 },
      size: [3.2, 2.6],
      zoom: 2,
      back: [...dustPaints(at.x + 0.55, UPPER.y, 0.75, i === 0 ? 0 : 1, i * 0.37), ...boulderPaints({ x: at.x, y: at.y, radius: 0.75, angle, seed: 9 })],
    });
  }
  const slope = { x: rock2.x - 4.5, y: rock2.y + 4.5 * 0.384 };
  cells.push({
    title: '#2 지름 0.9m, 오르막 (2배)',
    center: { x: slope.x, y: slope.y - 0.8 },
    size: [4.2, 3],
    zoom: 2,
    back: [...dustPaints(slope.x + 0.4, slope.y - 0.1, 0.45, 1, 0.5), ...boulderPaints({ x: slope.x, y: slope.y - 0.45, radius: 0.45, angle: -1.2, seed: 2 })],
  });
  cells.push({
    title: '#9 게임 화면 크기',
    center: { x: UPPER.x - 3, y: UPPER.y - 2.6 },
    size: [12.8, 7.2],
    zoom: 1,
    tori: { x: UPPER.x - 7, y: UPPER.y - 0.255 },
    back: [...dustPaints(UPPER.x - 2.4, UPPER.y, 0.75, 1, 0.2), ...boulderPaints({ x: UPPER.x - 3, y: UPPER.y - 0.75, radius: 0.75, angle: -2.2, seed: 9 })],
  });
  return { name: 'rock', cells, columns: 4 };
}

function guardSheet(): Sheet {
  const view = (data: { x: number; y: number }): Pick<Cell, 'center' | 'size' | 'zoom'> => ({ center: { x: data.x - 0.3, y: data.y - 1.05 }, size: [3.6, 2.8], zoom: 2 });
  const poses: [string, Partial<GuardPose>][] = [
    ['기다림', {}],
    ['예고 0.3', { phase: 'windup', progress: 0.3 }],
    ['예고 끝', { phase: 'windup', progress: 1 }],
    ['밀침', { phase: 'recover', progress: 0.04 }],
    ['쉬는 틈(칠 때)', { phase: 'recover', progress: 0.5, time: 1.4 }],
    ['맞음', { phase: 'recover', progress: 0.5, hurt: 1 }],
    ['튕김', { phase: 'idle', blocked: 1 }],
    ['쓰러지는 중', { phase: 'down', fall: 0.6 }],
  ];
  const cells: Cell[] = poses.map(([title, over]) => ({ title: `경비 1: ${title} (2배)`, ...view(GUARD_1), back: guardPaints(guard(GUARD_1, over)) }));
  cells.push({
    title: '경비 1 게임 화면 크기',
    center: { x: GUARD_1.x - 2.5, y: GUARD_1.y - 1.8 },
    size: [12.8, 7.2],
    zoom: 1,
    tori: { x: GUARD_1.x - 3.2, y: GUARD_1.y - 0.255 },
    back: guardPaints(guard(GUARD_1)),
  });
  cells.push({
    title: '경비 2 게임 화면 크기',
    center: { x: GUARD_2.x + 1.5, y: GUARD_2.y - 2.2 },
    size: [12.8, 7.2],
    zoom: 1,
    tori: { x: GUARD_2.x + 3.2, y: GUARD_2.y - 0.255 },
    back: [...guardPaints(guard(GUARD_2)), ...plantPaints(plant({ x: TRAP_7.x, y: TRAP_7.y }, (TRAP_7.height ?? 0.5) + 0.1, { curl: -1 }))],
  });
  return { name: 'guard', cells, columns: 4 };
}

export const SHEETS: Record<string, () => Sheet> = { plant: plantSheet, rock: rockSheet, guard: guardSheet };

export async function makeSheets(outDir: string, only: readonly string[]): Promise<{ name: string; file: string; width: number; height: number }[]> {
  mkdirSync(outDir, { recursive: true });
  const names = Object.keys(SHEETS).filter((name) => only.length === 0 || only.includes(name));
  return names.map((name) => {
    const { html, width, height } = page(SHEETS[name]());
    const file = resolve(outDir, `props-${name}.html`);
    writeFileSync(file, html);
    return { name: `props-${name}`, file, width, height };
  });
}
