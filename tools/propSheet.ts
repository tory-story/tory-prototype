import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { boulderPaints, dustPaints } from '../src/art/boulder';
import { cratePaints, crateStackLayout, stackDamage } from '../src/art/crate';
import { grateLidPaints } from '../src/art/grate';
import { stoneWallPaints } from '../src/art/stoneWall';
import { guardPaints } from '../src/art/guard';
import type { GuardPose } from '../src/art/guard';
import { critterPaints, spitPaints } from '../src/art/critter';
import type { CritterKind, CritterPose } from '../src/art/critter';
import { BUSH_WALL, bushWallLayout } from '../src/view/bushWall';
import { ART_PX_PER_M, BUSH_ART } from '../src/view/weaponArt';
import { creeperPaints, plantPaints, wrapPaints } from '../src/art/plant';
import { vineCoilPaints } from '../src/art/vineCoil';
import type { CoilPose } from '../src/art/vineCoil';
import { vineShotPaints } from '../src/art/vineShot';
import { PICTURE_PX_PER_M, ropeBandHeight, ropeCurtainPlaces, scarecrowPlace, stemWallPlace } from '../src/art/propPictures';
import type { PicturePlace } from '../src/art/propPictures';
import type { PlantPose } from '../src/art/plant';
import { DEFAULTS, PPM } from '../src/config/defaults';
import { GI_SECTION } from '../src/rooms/giSection';
import { surfacesAt } from '../src/rooms/mapSheet';
import type { Point } from '../src/rooms/rooms';
import type { Paint, Stop } from '../src/tori/paint';

/**
 * 코드로 그린 길의 물건을 배경 그림 위에 게임 화면과 같은 크기로 찍는다(npm run props). 그림을 고치면 이 시트를 직접 본다.
 * 칸마다 방 좌표의 한 자리를 가운데에 두고 배경 그림을 깐 뒤 도형 목록을 얹는다. zoom이 1이면 게임 화면과 같은 크기(1m가 100px)다.
 * 그림 파일로 그리는 물건(src/art/propPictures.ts)은 게임과 같은 놓는 셈으로 그림을 얹는다(art 장).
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
  /** 디자인 담당이 그린 토리의 걷기 그림을 세울 자리(발밑)와 보는 쪽. 코드로 그린 것의 크기와 그림체를 토리 옆에서 볼 때 쓴다. */
  frame?: { foot: Point; facing: 1 | -1 };
  /** 토리보다 먼저 그릴 것과 나중에 그릴 것 */
  back?: readonly Paint[];
  front?: readonly Paint[];
  /** 도형 목록(back) 다음, 토리보다 먼저 얹을 그림 파일 */
  pictures?: readonly PicturePlace[];
  /** 맨 앞에 얹을 그림 파일(src/assets 아래의 경로)과 그 가운데(방 좌표, m)와 크기(m) */
  sprites?: readonly Sprite[];
}

/** 그림 파일 하나. angle은 돌린 각(라디안), flip은 좌우 뒤집기, shade는 어둡게 하는 곱(0~1)이다. */
interface Sprite {
  href: string;
  center: Point;
  width: number;
  height: number;
  angle?: number;
  flip?: boolean;
  shade?: number;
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

/**
 * 그림 파일 한 장을 게임과 같은 셈으로 놓는다(src/view/propPictures.ts의 showPicture). 쓰는 줄만 잘라 보이고, 색은 feColorMatrix로
 * c × multiply + (1 - c) × lift가 되게 바꾼다(Phaser의 TintModes.MULTIPLY_TWO와 같은 셈).
 */
function pictureSvg(place: PicturePlace, S: number): string {
  const { picture, rows, at, pivot, scaleX, scaleY, rotation, alpha, tint } = place;
  const k = S / PICTURE_PX_PER_M;
  const id = `p${(gradientId += 1)}`;
  const channel = (color: number, shift: number): number => ((color >> shift) & 255) / 255;
  const matrix = [16, 8, 0]
    .map((shift, i) => {
      const [m, l] = [channel(tint.multiply, shift), channel(tint.lift, shift)];
      const row = [0, 0, 0, 0, l];
      row[i] = m - l;
      return row.join(' ');
    })
    .concat('0 0 0 1 0')
    .join(' ');
  return (
    `<g transform="translate(${at.x * S} ${at.y * S}) rotate(${(rotation * 180) / Math.PI}) scale(${k * scaleX} ${k * scaleY}) translate(${-pivot.x} ${-pivot.y})" opacity="${alpha}">` +
    `<clipPath id="${id}c"><rect x="0" y="${rows[0]}" width="${picture.width}" height="${rows[1] - rows[0]}"/></clipPath>` +
    `<filter id="${id}f" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${matrix}"/></filter>` +
    `<image href="../src/assets/${picture.key}" width="${picture.width}" height="${picture.height}" clip-path="url(#${id}c)" filter="url(#${id}f)"/></g>`
  );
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

/** 걷기 그림 첫 장의 크기(px). src/assets/tori/walk-01.png */
const WALK_FRAME = { width: 868, height: 425 };

/** 토리의 걷기 그림 첫 장을 게임과 같은 크기와 기울기로 놓는다(src/view/toriFrames.ts의 placeFrame과 같은 셈) */
function frameSvg({ foot, facing }: { foot: Point; facing: 1 | -1 }, S: number): string {
  const { width, centerX, footY1, levelDeg } = DEFAULTS.frames;
  const [w, h] = [width * S, ((width * WALK_FRAME.height) / WALK_FRAME.width) * S];
  const [ox, oy] = [(centerX / WALK_FRAME.width) * w, (footY1 / WALK_FRAME.height) * h];
  return `<image href="../src/assets/tori/walk-01.png" x="${-ox}" y="${-oy}" width="${w}" height="${h}" transform="translate(${foot.x * S} ${foot.y * S}) rotate(${levelDeg * facing}) scale(${facing} 1)"/>`;
}

function cellSvg(cell: Cell): { svg: string; width: number; height: number } {
  const S = PPM * cell.zoom;
  const [w, h] = [cell.size[0] * S, cell.size[1] * S];
  const [left, top] = [cell.center.x - cell.size[0] / 2, cell.center.y - cell.size[1] / 2];
  const images = (GI_SECTION.backdrops ?? [])
    .filter((b) => b.x < left + cell.size[0] && b.x + b.width > left && b.y < top + cell.size[1] && b.y + b.height > top)
    .map((b) => `<image href="../src/assets/backdrops/${b.file}.jpg" x="${b.x * S}" y="${b.y * S}" width="${b.width * S}" height="${b.height * S}" preserveAspectRatio="none"/>`)
    .join('');
  const pictures = (cell.pictures ?? []).map((place) => pictureSvg(place, S)).join('');
  const sprites = (cell.sprites ?? [])
    .map(
      ({ href, center, width, height, angle = 0, flip = false, shade = 1 }) =>
        `<g transform="translate(${center.x * S} ${center.y * S}) rotate(${(angle * 180) / Math.PI}) scale(${flip ? -1 : 1} 1)" style="filter:brightness(${shade})">` +
        `<image href="../src/assets/${href}" x="${(-width / 2) * S}" y="${(-height / 2) * S}" width="${width * S}" height="${height * S}"/></g>`,
    )
    .join('');
  const layers = [toSvg(cell.back ?? [], S), pictures, toSvg(cell.tori ? standIn(cell.tori) : [], S), cell.frame ? frameSvg(cell.frame, S) : '', toSvg(cell.front ?? [], S), sprites].join('');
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

/** #2의 눕은 덩굴. 서 있는 줄기의 칸들도 이 자리의 오르막에 세워 본다 */
const TRAP_2 = GI_SECTION.traps![0];
const TRAP_7 = GI_SECTION.traps![1];
const SLOPE_2 = -Math.atan(0.384);
const guardOf = (id: string) => GI_SECTION.guards!.find((guard) => guard.id === id)!;
/** 등이 달린 방의 목도리 방패(#5)와 위층 왼쪽 방의 목도리 방패(#7). 둘 다 큰 몬스터다. */
const GUARD_1 = guardOf('scene-5-guard');
const GUARD_2 = guardOf('scene-7-guard');
/** 큰 방 고리의 작은 몬스터 셋(#4) */
const CRITTERS = (['scene-4-guard-1', 'scene-4-guard-2', 'scene-4-guard-3'] as const).map(guardOf);
/** 위층 복도 바닥(#9) */
const UPPER = { x: m(10350), y: m(-1889) };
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

const guard = (data: { x: number; y: number; width: number; height: number; facing: number; kind?: string }, over: Partial<GuardPose> = {}): GuardPose => ({
  shield: data.kind === 'shield' ? 1 : undefined,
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
    wrapPaints({ root: root2, body: held, tilt: SLOPE_2 * 0.7, radius: 0.125, from: -0.24, to: 0.2, height: visible2, grow, squeeze, time: 0.4 });
  // #2의 눕은 덩굴. 덮은 땅의 점은 시뮬레이션(Trap)처럼 폭을 고르게 나눠 땅 윗면에서 잡는다
  const band = GI_SECTION.traps![0];
  const groundUnder = (x: number, near: number): number => [...surfacesAt(GI_SECTION.terrain, x)].sort((p, q) => Math.abs(p - near) - Math.abs(q - near))[0];
  const bandGround = Array.from({ length: 9 }, (_, i) => {
    const x = band.x - band.width / 2 + (band.width * i) / 8;
    return { x, y: groundUnder(x, band.y) };
  });
  const cells: Cell[] = [
    { title: '서 있는 줄기 기다림 (2배)', ...view2, zoom: 2, back: plantPaints(plant(root2, visible2, { slope: SLOPE_2 })) },
    { title: '서 있는 줄기 솟는 중 (2배)', ...view2, zoom: 2, back: plantPaints(plant(root2, visible2, { slope: SLOPE_2, grow: 0.5, coil: 0.7 })) },
    { title: '서 있는 줄기 묶음: 감아 오르는 중 (2배)', ...view2, zoom: 2, tori: held, ...wrap(0.55, 1) },
    { title: '서 있는 줄기 묶음 (2배)', ...view2, zoom: 2, tori: held, ...wrap(1) },
    { title: '서 있는 줄기 풀린 뒤 늘어짐 (2배)', ...view2, zoom: 2, back: plantPaints(plant(root2, visible2, { slope: SLOPE_2, droop: 1, glow: 0.15 })) },
    { title: '#2 눕은 덩굴, 게임 화면 크기', center: { x: band.x, y: band.y - 1.6 }, size: [12.8, 7.2], zoom: 1, tori: { x: band.x - band.width / 2 - 1, y: groundUnder(band.x - band.width / 2 - 1, band.y) - 0.255 }, back: creeperPaints({ ground: bandGround, grow: 1, glow: 0.8, droop: 0, time: 0.5 }) },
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
      front: vineShotPaints({ x: x - 0.6, y: y - 0.45 }, { x: x + 0.5, y: y - 0.45 }, 0.14, 0.2),
    });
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
  // #2의 바위를 실제 크기로, 내려오는 오르막의 토리 옆에 놓는다. 점선은 맞는 원(hazard.boulderHitShare)이다
  const radius2 = rock2.diameter / 2;
  const hit = radius2 * DEFAULTS.hazard.boulderHitShare;
  const beside = rock2.x - 1.4;
  const groundAt = (x: number): number => [...surfacesAt(GI_SECTION.terrain, x)].sort((p, q) => Math.abs(p - rock2.y) - Math.abs(q - rock2.y))[0];
  cells.push({
    title: `#2 지름 ${rock2.diameter}m, 토리와 견줌 (2배)`,
    center: { x: rock2.x - 0.6, y: rock2.y - 0.5 },
    size: [4.2, 3],
    zoom: 2,
    frame: { foot: { x: beside, y: groundAt(beside) }, facing: 1 },
    back: [
      ...boulderPaints({ x: rock2.x, y: rock2.y - radius2, radius: radius2, angle: -1.2, seed: 2 }),
      { kind: 'ellipse', x: rock2.x, y: rock2.y - hit, rx: hit, ry: hit, fill: [[0, 0xffffff, 0.14], [1, 0xffffff, 0.14]] },
    ],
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

/** 경비 몬스터 칸의 보이는 범위. 꼬리 끝(뒤로 1.45m)과 달려든 머리(앞으로 1.3m), 펼친 목도리(위로 2.2m)가 다 들어온다. */
const guardView = (data: { x: number; y: number; facing: number }, zoom: number): Pick<Cell, 'center' | 'size' | 'zoom'> => ({
  center: { x: data.x + data.facing * 0.5, y: data.y - 1.2 },
  size: [4.8, 3.2],
  zoom,
});
/** 경비 몬스터 앞에 선 토리. 몸통 가운데가 앞면에서 1.1m다(밀치기가 닿는 1.3m 안). */
const facingTori = (data: { x: number; y: number; facing: number }, away = 1.7): Cell['frame'] => ({ foot: { x: data.x + data.facing * away, y: data.y }, facing: data.facing >= 0 ? -1 : 1 });

/** 판정 상자(꼬리가 닿으면 맞는 네모)와 밀치기가 닿는 거리(앞면에서 shoveReach)를 가는 선으로 그린다 */
function guardBox(data: { x: number; y: number; width: number; height: number; facing: number }): Paint[] {
  const [left, right, top] = [data.x - data.width / 2, data.x + data.width / 2, data.y - data.height];
  const reach = data.x + data.facing * (data.width / 2 + DEFAULTS.guard.shoveReach);
  return [
    { kind: 'line', points: [{ x: left, y: data.y }, { x: left, y: top }, { x: right, y: top }, { x: right, y: data.y }], width: 0.012, color: 0xffffff, alpha: 0.7 },
    { kind: 'line', points: [{ x: reach, y: data.y }, { x: reach, y: data.y - 0.5 }], width: 0.012, color: 0xff5050, alpha: 0.8 },
  ];
}

function guardSheet(): Sheet {
  const poses: [string, Partial<GuardPose>][] = [
    ['기다림', {}],
    ['예고 0.3: 입과 목도리를 벌림', { phase: 'windup', progress: 0.3, time: 0.82 }],
    ['예고 0.8: 몸을 세움', { phase: 'windup', progress: 0.8, time: 0.82 }],
    ['예고 끝: 달려듦', { phase: 'windup', progress: 1, time: 0.82 }],
    ['쉬는 틈(칠 때)', { phase: 'recover', progress: 0.5, time: 1.4 }],
    ['맞음', { phase: 'recover', progress: 0.5, hurt: 1 }],
    ['튕김', { phase: 'idle', blocked: 1 }],
    ['쓰러짐', { phase: 'down', fall: 1 }],
    ['걷기', { pace: 0.6, stride: 0.2 }],
    ['갑옷 2/3', { shield: 2 / 3 }],
    ['갑옷 1/3', { shield: 1 / 3, blocked: 0.6 }],
    ['갑옷 깨짐', { shield: 0 }],
  ];
  const cells: Cell[] = poses.map(([title, over]) => ({ title: `경비 1: ${title} (2배)`, ...guardView(GUARD_1, 2), frame: facingTori(GUARD_1), back: guardPaints(guard(GUARD_1, over)) }));
  // 판정 상자와 그림이 맞는지: 흰 선이 상자, 빨간 선이 밀치기가 닿는 끝(토리의 몸통 가운데 기준)
  for (const [title, over] of [poses[0], poses[3], poses[4]]) {
    cells.push({ title: `경비 1: ${title}, 판정 상자 (2배)`, ...guardView(GUARD_1, 2), frame: facingTori(GUARD_1), back: guardPaints(guard(GUARD_1, over)), front: guardBox(GUARD_1) });
  }
  cells.push({
    title: '경비 1 게임 화면 크기',
    center: { x: GUARD_1.x - 2.5, y: GUARD_1.y - 1.8 },
    size: [12.8, 7.2],
    zoom: 1,
    frame: facingTori(GUARD_1, 3.2),
    back: guardPaints(guard(GUARD_1)),
  });
  cells.push({
    title: '경비 1 게임 화면 크기: 예고',
    center: { x: GUARD_1.x - 2.5, y: GUARD_1.y - 1.8 },
    size: [12.8, 7.2],
    zoom: 1,
    frame: facingTori(GUARD_1, 2),
    back: guardPaints(guard(GUARD_1, { phase: 'windup', progress: 0.7, time: 0.82 })),
  });
  cells.push({
    title: '경비 2 게임 화면 크기',
    center: { x: GUARD_2.x + 1.5, y: GUARD_2.y - 2.2 },
    size: [12.8, 7.2],
    zoom: 1,
    frame: facingTori(GUARD_2, 3.2),
    back: [...guardPaints(guard(GUARD_2)), ...plantPaints(plant({ x: TRAP_7.x, y: TRAP_7.y }, (TRAP_7.height ?? 0.5) + 0.1, { curl: -1 }))],
  });
  cells.push({
    title: '경비 2 게임 화면 크기: 쉬는 틈',
    center: { x: GUARD_2.x + 1.5, y: GUARD_2.y - 2.2 },
    size: [12.8, 7.2],
    zoom: 1,
    frame: facingTori(GUARD_2, 1.7),
    back: [...guardPaints(guard(GUARD_2, { phase: 'recover', progress: 0.5, time: 1.4 })), ...plantPaints(plant({ x: TRAP_7.x, y: TRAP_7.y }, (TRAP_7.height ?? 0.5) + 0.1, { curl: -1 }))],
  });
  return { name: 'guard', cells, columns: 3 };
}

/** 경비 몬스터의 움직임을 시간 순서로 늘어놓는다. 단계가 바뀌는 자리(예고 1.0과 쉬는 틈 0.0)에서 자세가 이어지는지 본다. */
function guardMotionSheet(): Sheet {
  const frames: [string, Partial<GuardPose>][] = [
    ...[0, 0.1, 0.2, 0.3, 0.5, 0.7, 0.88, 0.94, 1].map((progress): [string, Partial<GuardPose>] => [`예고 ${progress}`, { phase: 'windup', progress, time: 0.3 + progress * 0.8 }]),
    ...[0, 0.05, 0.1, 0.16, 0.26, 0.5, 0.9, 0.95, 1].map((progress): [string, Partial<GuardPose>] => [`쉬는 틈 ${progress}`, { phase: 'recover', progress, time: 1.1 + progress * 1.2 }]),
    ...[0, 0.2, 0.4, 0.6, 0.8, 1].map((fall): [string, Partial<GuardPose>] => [`쓰러짐 ${fall}`, { phase: 'down', fall, hurt: Math.max(0, 1 - fall * 3.3) }]),
    // 달려든 자세에서 맞아 쓰러질 때. 쓰러지기 바로 전의 자세에서 이어지는지 본다(번쩍임 없이)
    ...[0, 0.2, 0.4, 0.6, 0.8, 1].map((fall): [string, Partial<GuardPose>] => [`달려든 채 쓰러짐 ${fall}`, { phase: 'down', fall, from: { phase: 'recover', progress: 0.03 } }]),
  ];
  const cells: Cell[] = frames.map(([title, over]) => ({ title, ...guardView(GUARD_2, 1.2), frame: facingTori(GUARD_2), back: guardPaints(guard(GUARD_2, over)) }));
  return { name: 'guard-motion', cells, columns: 6 };
}

/** 나무상자(#1), 나무상자 더미(#3), 격자 뚜껑(#7). 상자 더미는 맞은 만큼 금이 간 모습을 차례로 늘어놓는다. */
function woodSheet(): Sheet {
  const cells: Cell[] = [];
  const wall = (GI_SECTION.vineWalls ?? []).find(({ look }) => look === 'crates');
  if (wall) {
    const crates = crateStackLayout(wall.id, wall.width, wall.height);
    const stack = (health: number): Paint[] => {
      const damage = stackDamage(crates, health, wall.health);
      return crates.flatMap((crate, i) =>
        cratePaints({ x: wall.x + crate.x, y: wall.y + crate.y, size: crate.size, angle: crate.angle, damage: damage[i], seed: crate.seed, shadow: i === 0 }),
      );
    };
    const tori: Cell['frame'] = { foot: { x: wall.x - wall.width / 2 - 0.85, y: wall.y }, facing: 1 };
    // 판정의 벽(흰 선)과 그림이 맞는지
    const box: Paint = {
      kind: 'line',
      points: [
        { x: wall.x - wall.width / 2, y: wall.y },
        { x: wall.x - wall.width / 2, y: wall.y - wall.height },
        { x: wall.x + wall.width / 2, y: wall.y - wall.height },
        { x: wall.x + wall.width / 2, y: wall.y },
      ],
      width: 0.012,
      color: 0xffffff,
      alpha: 0.7,
    };
    const view = { center: { x: wall.x + 0.3, y: wall.y - wall.height / 2 - 0.1 }, size: [4.4, 4.8] as const, zoom: 1.2 };
    cells.push({ title: '#3 상자 더미 게임 화면 크기', center: { x: wall.x - 2.5, y: wall.y - 2.6 }, size: [12.8, 7.2], zoom: 1, frame: tori, back: stack(wall.health) });
    for (const health of [wall.health, wall.health * 0.75, wall.health * 0.5, wall.health * 0.25]) {
      cells.push({ title: `#3 상자 더미, 체력 ${health}/${wall.health} (1.2배)`, ...view, frame: tori, back: stack(health) });
    }
    cells.push({ title: '#3 상자 더미와 판정 (1.2배)', ...view, frame: tori, back: stack(wall.health), front: [box] });
  }
  const crate = GI_SECTION.crates?.[0];
  if (crate) {
    const at = { x: crate.x, y: crate.y - crate.size / 2 };
    cells.push({
      title: '#1 나무상자 (2배)',
      center: { x: crate.x - 0.5, y: crate.y - 0.6 },
      size: [3.2, 2],
      zoom: 2,
      frame: { foot: { x: crate.x - 1.2, y: crate.y }, facing: 1 },
      back: cratePaints({ ...at, size: crate.size, angle: 0, damage: 0, seed: 3, shadow: true }),
    });
  }
  // #1의 턱. 2배 칸에는 토리를 윗면에 세워 발이 뜨거나 묻히지 않는지 보고, 게임 화면 크기 칸에는 턱 앞에 세운다
  const ledge = GI_SECTION.terrain.find(({ look }) => look === 'stonewall');
  if (ledge) {
    const xs = ledge.points.map(({ x }) => x);
    const ys = ledge.points.map(({ y }) => y);
    const [left, top] = [Math.min(...xs), Math.min(...ys)];
    const box = { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
    cells.push({
      title: '#1 돌담 (2배)',
      center: { x: left + box.width / 2, y: top + box.height / 2 - 0.15 },
      size: [3.2, 1.8],
      zoom: 2,
      frame: { foot: { x: left + 0.45, y: top }, facing: 1 },
      back: stoneWallPaints(box),
    });
    cells.push({
      title: '#1 돌담 게임 화면 크기',
      center: { x: left + box.width / 2 + 1, y: top - 2.4 },
      size: [12.8, 7.2],
      zoom: 1,
      frame: { foot: { x: left - 1.1, y: top + box.height }, facing: 1 },
      back: stoneWallPaints(box),
    });
  }
  const grate = GI_SECTION.terrain.find(({ look }) => look === 'grate');
  if (grate) {
    const xs = grate.points.map(({ x }) => x);
    const ys = grate.points.map(({ y }) => y);
    const [left, top] = [Math.min(...xs), Math.min(...ys)];
    const lid = { left, top, width: Math.max(...xs) - left, thick: Math.max(...ys) - top };
    const hole = (GI_SECTION.holes ?? []).map((h): Paint => ({ kind: 'poly', points: [{ x: h.x, y: h.y }, { x: h.x + h.width, y: h.y }, { x: h.x + h.width, y: h.y + h.height }, { x: h.x, y: h.y + h.height }], fill: 0x07080a }));
    cells.push({ title: '#7 격자 뚜껑 (2배)', center: { x: left + lid.width / 2, y: top + 0.2 }, size: [3.2, 1.6], zoom: 2, back: [...hole, ...grateLidPaints(lid)] });
    cells.push({
      title: '#7 격자 뚜껑 게임 화면 크기',
      center: { x: left + lid.width / 2 + 1, y: top - 1.5 },
      size: [12.8, 7.2],
      zoom: 1,
      frame: { foot: { x: left + lid.width + 1.2, y: top }, facing: -1 },
      back: [...hole, ...grateLidPaints(lid)],
    });
  }
  return { name: 'wood', cells, columns: 3 };
}

const critter = (data: { x: number; y: number; height: number; facing: number; kind?: string }, over: Partial<CritterPose> = {}): CritterPose => ({
  kind: data.kind as CritterKind,
  x: data.x,
  y: data.y,
  height: data.height,
  facing: data.facing >= 0 ? 1 : -1,
  phase: 'idle',
  progress: 0,
  stride: 0,
  pace: 0,
  hurt: 0,
  time: 0.8,
  fall: 0,
  ...over,
});
const critterView = (data: { x: number; y: number; facing: number }, zoom: number): Pick<Cell, 'center' | 'size' | 'zoom'> => ({
  center: { x: data.x + data.facing * 0.6, y: data.y - 0.7 },
  size: [3.6, 2],
  zoom,
});

/** 작은 몬스터 셋을 토리 옆에 세우고 단계마다 한 칸씩 찍는다(2배). 마지막 줄은 게임 화면 크기로 셋이 함께 선 모습이다. */
function critterSheet(): Sheet {
  const poses: [string, Partial<CritterPose>][] = [
    ['기다림', {}],
    ['걷기', { pace: 0.9, stride: 0.15 }],
    ['예고 0.5', { phase: 'windup', progress: 0.5, time: 0.83 }],
    ['예고 끝', { phase: 'windup', progress: 1, time: 0.81 }],
    ['공격 0.4', { phase: 'attack', progress: 0.4, time: 1.1 }],
    ['쉬는 틈 0.4', { phase: 'recover', progress: 0.4, time: 1.4 }],
    ['맞음', { phase: 'recover', progress: 0.2, hurt: 1 }],
    ['쓰러짐', { phase: 'down', fall: 1 }],
  ];
  const cells: Cell[] = [];
  for (const data of CRITTERS) {
    for (const [title, over] of poses) {
      const lift = data.kind === 'leaper' && over.phase === 'attack' ? 0.9 : 0;
      cells.push({
        title: `${data.kind}: ${title} (2배)`,
        ...critterView(data, 2),
        frame: { foot: { x: data.x + data.facing * 1.5, y: data.y }, facing: data.facing >= 0 ? -1 : 1 },
        back: critterPaints(critter(data, { ...over, y: data.y - lift })),
        front: data.kind === 'spitter' && over.phase === 'attack' ? spitPaints(data.x + data.facing * 0.7, data.y - 0.35, DEFAULTS.foeSpit.spitRadius, data.facing >= 0 ? 1 : -1, 0.2) : undefined,
      });
    }
  }
  const [first] = CRITTERS;
  cells.push({
    title: '큰 방 고리 게임 화면 크기',
    center: { x: first.x + 0.8, y: first.y - 1.8 },
    size: [12.8, 7.2],
    zoom: 1,
    frame: { foot: { x: first.x - 3, y: first.y }, facing: 1 },
    back: CRITTERS.flatMap((data) => critterPaints(critter(data))),
  });
  return { name: 'critter', cells, columns: 8 };
}

/** 네모의 테두리를 가는 흰 선으로 그린다(판정 상자) */
function outline(left: number, top: number, right: number, bottom: number): Paint {
  return {
    kind: 'line',
    points: [
      { x: left, y: bottom },
      { x: left, y: top },
      { x: right, y: top },
      { x: right, y: bottom },
    ],
    width: 0.012,
    color: 0xffffff,
    alpha: 0.7,
  };
}

/**
 * 그림 파일로 그리는 물건(2026-12-15, src/art/propPictures.ts). #1의 허수아비, #7 지붕의 줄기 벽, #9 끝의 밧줄 발을 게임 화면 크기와 확대한 칸에
 * 토리의 걷기 그림과 함께 놓고, 판정 상자(흰 선)와 맞았을 때, 시들거나 끊기는 중간 모습을 늘어놓는다. 밧줄 발 칸에는 표창 그림을
 * 날아가는 높이(땅에서 0.58m)에 놓아 매듭 띠와 맞는지 본다.
 */
function artSheet(): Sheet {
  const cells: Cell[] = [];
  const scarecrow = GI_SECTION.scarecrows?.[0];
  if (scarecrow) {
    const { x, y, height, width } = scarecrow;
    const pose = (angle: number, flash: number) => scarecrowPlace({ x, y, height, angle, flash });
    const reach = DEFAULTS.scarecrow.reach;
    const box = outline(x - width / 2 - reach, y - height - reach, x + width / 2 + reach, y);
    const tori: Cell['frame'] = { foot: { x: x - 1.3, y }, facing: 1 };
    cells.push({ title: '#1 허수아비 게임 화면 크기', center: { x: x - 1.5, y: y - 2.6 }, size: [12.8, 7.2], zoom: 1, frame: tori, pictures: [pose(0, 0)] });
    const view = { center: { x: x - 0.4, y: y - 0.7 }, size: [3.2, 2] as const, zoom: 2 };
    cells.push({ title: '#1 허수아비와 판정 (2배)', ...view, frame: tori, pictures: [pose(0, 0)], front: [box] });
    cells.push({ title: '#1 허수아비 맞음: 20도 기울고 번쩍임 (2배)', ...view, frame: tori, pictures: [pose(0.35, 1)] });
  }
  const walls = GI_SECTION.vineWalls ?? [];
  const stem = walls.find(({ look }) => look === 'bulb');
  if (stem) {
    const { x, y, width, height } = stem;
    const box = outline(x - width / 2, y - height, x + width / 2, y);
    // 계단을 오른 토리가 오른쪽에서 왼쪽을 보고 선다
    const tori: Cell['frame'] = { foot: { x: x + width / 2 + 0.85, y }, facing: -1 };
    cells.push({ title: '#7 줄기 벽 게임 화면 크기', center: { x: x + 2, y: y - 2.6 }, size: [12.8, 7.2], zoom: 1, frame: tori, pictures: [stemWallPlace(stem, 0, 0, 0)] });
    const view = { center: { x: x + 0.6, y: y - 2.1 }, size: [3.2, 4.6] as const, zoom: 1.2 };
    cells.push({ title: '#7 줄기 벽과 판정 (1.2배)', ...view, frame: tori, pictures: [stemWallPlace(stem, 0, 0, 0)], front: [box] });
    cells.push({ title: '#7 줄기 벽 맞음: 번쩍임 (1.2배)', ...view, frame: tori, pictures: [stemWallPlace(stem, 0, 1, 0.04)] });
    for (const wither of [0.3, 0.6]) cells.push({ title: `#7 줄기 벽 시드는 중 ${wither} (1.2배)`, ...view, frame: tori, pictures: [stemWallPlace(stem, wither, 0, 0)] });
  }
  const rope = walls.find(({ look }) => look === 'ropes');
  if (rope) {
    const { x, y, width, height } = rope;
    const box = outline(x - width / 2, y - height, x + width / 2, y);
    const tori: Cell['frame'] = { foot: { x: x - width / 2 - 1.2, y }, facing: 1 };
    // 표창은 땅에서 0.58m 높이로 날아간다(src/art/propPictures.ts). 그림은 긴 변 0.3m다(src/view/weaponArt.ts)
    const star = { href: 'weapons/shuriken.png', center: { x: x - width / 2 - 0.25, y: y - 0.58 }, width: 51 / 200, height: 60 / 200 };
    const [low, high] = ropeBandHeight();
    const band: Paint = { kind: 'line', points: [{ x: x - 0.45, y: y - low }, { x: x - 0.35, y: y - low }, { x: x - 0.35, y: y - high }, { x: x - 0.45, y: y - high }], width: 0.012, color: 0x9fe0ff, alpha: 0.9 };
    cells.push({ title: '#9 밧줄 발 게임 화면 크기', center: { x: x - 2.5, y: y - 2.6 }, size: [12.8, 7.2], zoom: 1, frame: tori, pictures: ropeCurtainPlaces(rope, 0, 0, 0), sprites: [star] });
    const view = { center: { x: x - 0.5, y: y - 0.75 }, size: [3.2, 2] as const, zoom: 2 };
    cells.push({ title: '#9 밧줄 발, 판정과 표창 높이 (2배)', ...view, frame: tori, pictures: ropeCurtainPlaces(rope, 0, 0, 0), front: [box, band], sprites: [star] });
    const tall = { center: { x: x - 0.5, y: y - 3.3 }, size: [3.2, 7.2] as const, zoom: 1 };
    cells.push({ title: '#9 밧줄 발 위쪽 이음매 (1배)', ...tall, pictures: ropeCurtainPlaces(rope, 0, 0, 0) });
    for (const cut of [0.25, 0.5, 0.75]) cells.push({ title: `#9 밧줄 발 끊긴 뒤 ${cut} (1배)`, ...tall, pictures: ropeCurtainPlaces(rope, cut, cut < 0.4 ? 1 : 0, 0) });
  }
  return { name: 'art', cells, columns: 4 };
}

/** 초록 덤불 무더기 하나(길의 덫). 배치와 배율은 게임과 같다(src/view/bushWall.ts). */
function bushSprites(id: string, root: Point, height: number): Sprite[] {
  return bushWallLayout(id, height, 0).map((piece) => {
    const { key, width, height: tall } = BUSH_ART[piece.art];
    const scale = BUSH_WALL.scale / ART_PX_PER_M;
    return { href: key, center: { x: root.x + piece.x, y: root.y + piece.y }, width: width * scale, height: tall * scale, angle: piece.angle, flip: piece.flip, shade: piece.back ? 0.7 : 1 };
  });
}

/**
 * 보스 앞 위층 복도(새 계획 8.2의 #9). 덩굴을 쏘는 장치와 덫의 덤불, 날아오는 덩굴, 떨어지는 바위 조각을 실제 자리와 크기로 놓고 토리와 견준다.
 * 예고의 깜빡임과 점선은 게임에서 본다.
 */
function hallSheet(): Sheet {
  const cells: Cell[] = [];
  const shooters = GI_SECTION.launchers ?? [];
  const traps = (GI_SECTION.traps ?? []).filter(({ id }) => id.startsWith('scene-9'));
  const bushes = traps.flatMap(({ id, x, y, height }) => bushSprites(id, { x, y }, (height ?? 0.6) + 0.1));
  const { bossVine, bossRock, launcher } = DEFAULTS;
  const coil = ({ x, y, direction }: { x: number; y: number; direction: 1 | -1 }, pose: Partial<CoilPose> = {}): Paint[] =>
    vineCoilPaints({ x, y, direction, mouth: bossVine.height, layers: launcher.health, charge: 0, hurt: 0, burst: 1, wilt: 0, sway: 0, time: 0.3, ...pose });
  const dart = (tip: Point): Paint[] => vineShotPaints({ x: tip.x + bossVine.length, y: tip.y }, tip, bossVine.thickness, 0.2);
  const chips = (GI_SECTION.rockDrops ?? []).flatMap(({ x, y }, i) => boulderPaints({ x, y: y - 1.6, radius: bossRock.size / 2, angle: 0.4, seed: i + 1 }));
  for (const { x, y } of shooters) {
    cells.push({
      title: '덩굴을 쏘는 장치 (2배)',
      center: { x: x - 0.8, y: y - 0.8 },
      size: [4.2, 2.6],
      zoom: 2,
      frame: { foot: { x: x - 1.9, y }, facing: 1 },
      sprites: bushes,
      front: [...coil(shooters.find((each) => each.x === x)!), ...dart({ x: x - 0.9, y: y - bossVine.height })],
    });
  }
  // 장치의 때. 기다림, 예고, 맞은 순간, 한 층과 두 층이 풀린 뒤, 시드는 중과 시든 뒤
  const states: [string, Partial<CoilPose>][] = [
    ['기다림', {}], ['예고 절반', { charge: 0.5 }], ['예고 끝', { charge: 1 }],
    ['맞은 순간', { layers: 2, hurt: 0.8, burst: 0.25 }], ['두 층 남음', { layers: 2 }], ['한 층 남음', { layers: 1 }],
    ['시드는 중', { layers: 0, hurt: 0.3, burst: 0.4, wilt: 0.4 }], ['시든 뒤', { layers: 0, wilt: 1 }],
  ];
  for (const [title, pose] of states) {
    const { x, y } = shooters[0];
    cells.push({ title: `장치 ${title} (4배)`, center: { x, y: y - 0.55 }, size: [2.1, 1.5], zoom: 4, front: coil(shooters[0], pose) });
  }
  for (const { x, y } of traps) {
    cells.push({ title: '둘째 장치 앞의 덫 (2배)', center: { x: x + 0.6, y: y - 0.8 }, size: [4.2, 2.6], zoom: 2, frame: { foot: { x: x - 1, y }, facing: 1 }, sprites: bushes });
  }
  for (const x of [shooters[0].x, shooters[1].x - 1.5, (GI_SECTION.rockDrops ?? [])[1].x]) {
    const { y } = shooters[0];
    cells.push({ title: '게임 화면 크기', center: { x, y: y - 2.6 }, size: [12.8, 7.2], zoom: 1, frame: { foot: { x: x - 3, y }, facing: 1 }, sprites: bushes, front: [...shooters.flatMap((each) => coil(each)), ...chips] });
  }
  // 날아가는 덩굴을 때를 바꿔 가며. 앞의 셋은 길의 장치, 뒤의 둘은 보스의 연사(분홍)와 막 나온 순간이다
  const { x: flyX, y: flyY } = shooters[1];
  const flights: [string, number, number | undefined, number][] = [['0초', 0, undefined, 1], ['0.1초', 0.1, undefined, 1], ['0.2초', 0.2, undefined, 1], ['보스의 색', 0.1, DEFAULTS.weaponHidden.color, 1], ['막 나온 순간', 0.1, undefined, 0.3]];
  for (const [title, time, light, part] of flights) {
    const tip = { x: flyX - 1.6, y: flyY - bossVine.height };
    cells.push({
      title: `날아가는 덩굴 ${title} (4배)`,
      center: { x: tip.x + 0.5, y: tip.y },
      size: [2.1, 1.1],
      zoom: 4,
      front: vineShotPaints({ x: tip.x + bossVine.length * part, y: tip.y }, tip, bossVine.thickness, time, light),
    });
  }
  return { name: 'hall', cells, columns: 3 };
}

export const SHEETS: Record<string, () => Sheet> = {
  hall: hallSheet,
  plant: plantSheet, rock: rockSheet, guard: guardSheet, 'guard-motion': guardMotionSheet, critter: critterSheet, wood: woodSheet, art: artSheet };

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
