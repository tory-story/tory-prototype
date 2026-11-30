import { mkdirSync, writeFileSync } from 'node:fs';
import { cloneConfig, DEFAULTS, DEG } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import type { Pose } from '../src/physics/world';
import type { Point } from '../src/rooms/rooms';
import { toriPaint } from '../src/tori/drawing';
import { onSpine, spineAngle } from '../src/tori/look';
import { onPose } from '../src/tori/pose';
import { LegRig } from '../src/view/legs';
import { toSvg } from './motionSheet';

/**
 * 움직임을 고르기 전에 핵심 자세를 그려 보는 판. 시뮬레이션을 돌리지 않고, 자세 값(몸통 높이, 기울기, 등뼈 휨, 머리 각, 꼬리 각)을
 * 바로 넣어 게임과 같은 그림(toriPaint)으로 그린다. 제안서에 적은 숫자가 그대로 그림이 된다.
 */

const S = 750;
const CELL_W = 3.0;
const UP = 1.45;
const DOWN = 0.2;

/** 자세 하나. 각은 도, 길이는 m. 기울기와 머리는 코가 위로 가면 +, 휨은 등이 솟으면 +다. */
export interface Key {
  label: string;
  note: string;
  /** 몸통 가운데가 처음 자리에서 앞으로 간 거리 */
  dx?: number;
  /** 몸통 가운데가 내려간 거리 */
  dy?: number;
  pitch?: number;
  arch?: number;
  head?: number;
  /** 오른쪽을 보면 1, 왼쪽을 보면 -1, 돌아서는 중에는 그 사이 */
  flip?: number;
  /** 꼬리 밑동이 등 뒤쪽 수평에서 든 각(아래로 처지면 -). 쉬는 자세는 -18 */
  root?: number;
  /** 관절마다 말리는 각(+면 등 쪽으로 말린다). 수 하나면 모든 관절에 같다 */
  curl?: number | number[];
  /** 처음 몸통 가운데에서 앞으로 이만큼 간 자리에 표시를 한다(닿는 거리) */
  mark?: number;
}

export interface Board {
  name: string;
  title: string;
  keys: Key[];
}

const REST: Required<Pick<Key, 'dy' | 'pitch' | 'arch' | 'head' | 'root' | 'curl'>> = { dy: 0, pitch: 0, arch: 0, head: 0, root: -18, curl: 2 };

function build(config: GameConfig, key: Key): { torso: Pose; head: Pose; arch: number; flip: number; tail: Point[] } {
  const k = { ...REST, ...key };
  const flip = key.flip ?? 1;
  const side = flip >= 0 ? 1 : -1;
  const arch = k.arch * DEG;
  const standY = -(config.torso.clearance + config.torso.thickness / 2);
  const torso: Pose = { x: (key.dx ?? 0), y: standY + k.dy, angle: -side * k.pitch * DEG };
  const { neckX, neckY, forward, up } = config.head;
  const neck = onSpine(torso, arch, flip, { x: neckX, y: -neckY });
  const headAngle = spineAngle(torso, arch, flip, neckX) - side * k.head * DEG;
  const center = onPose({ ...neck, angle: headAngle }, { x: forward * flip, y: -up });
  const head: Pose = { x: center.x, y: center.y, angle: headAngle };
  const { hipX, hipY, linkLength, baseLinks, sections, linksPerSection } = config.tail;
  const count = baseLinks + sections * linksPerSection;
  const hip = onSpine(torso, arch, flip, { x: -hipX, y: -hipY });
  const pelvis = spineAngle(torso, arch, flip, -hipX);
  const tail: Point[] = [hip];
  let angle = pelvis + side * (-90 + k.root) * DEG;
  let at = hip;
  for (let i = 0; i < count; i += 1) {
    if (i > 0) angle += side * (Array.isArray(k.curl) ? (k.curl[i] ?? k.curl[k.curl.length - 1]) : k.curl) * DEG;
    at = { x: at.x + Math.sin(angle) * linkLength, y: at.y - Math.cos(angle) * linkLength };
    tail.push(at);
  }
  return { torso, head, arch, flip, tail };
}

function cell(config: GameConfig, key: Key, px: number): string {
  const posed = build(config, key);
  const rig = new LegRig();
  const flip = posed.flip;
  for (let i = 0; i < 40; i += 1) {
    rig.update(1 / 60, config, {
      pose: posed.torso,
      arch: posed.arch,
      velocityX: 0,
      turn: flip,
      grounded: true,
      groundBelow: (_x, y, max) => (y <= 0 && -y <= max ? 0 : null),
    });
  }
  const side = flip >= 0 ? 1 : -1;
  const paints = toriPaint(config, {
    torso: posed.torso,
    head: posed.head,
    arch: posed.arch,
    flip: side * Math.max(0.2, Math.abs(flip)),
    tailJoints: posed.tail,
    tailFirst: 0,
    pointed: true,
    legs: rig.legs,
    ground: 0,
  });
  const left = (-CELL_W / 2 + 0.2) * S;
  const top = -UP * S;
  const ground = `<rect x="${left}" y="0" width="${CELL_W * S}" height="${DOWN * S}" fill="#1d2a23"/>`;
  const start = `<line x1="0" y1="0" x2="0" y2="${0.1 * S}" stroke="#9fb3a6" stroke-width="5"/>`;
  const nose = config.head.reach;
  let marks = `<line x1="${nose * S}" y1="${0.02 * S}" x2="${nose * S}" y2="${0.12 * S}" stroke="#9fb3a6" stroke-width="4" stroke-dasharray="10 8"/>`;
  if (key.mark !== undefined) {
    marks += `<line x1="${key.mark * S}" y1="${-1.2 * S}" x2="${key.mark * S}" y2="${0.15 * S}" stroke="#ffd34d" stroke-width="6" stroke-dasharray="18 12"/>`;
  }
  const tip = posed.tail[posed.tail.length - 1];
  const reach = `<circle cx="${tip.x * S}" cy="${tip.y * S}" r="16" fill="none" stroke="#ffd34d" stroke-width="6"/>`;
  return (
    `<div style="position:relative"><svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${CELL_W * S} ${(UP + DOWN) * S}" width="${px}" height="${Math.round((px * (UP + DOWN)) / CELL_W)}" style="background:#3a5145;display:block">` +
    `${ground}${start}${marks}${toSvg(paints)}${reach}</svg>` +
    `<div style="position:absolute;left:6px;top:4px;color:#fff;font:700 15px 'Malgun Gothic',sans-serif">${key.label}</div>` +
    `<div style="color:#e8f0ea;font:13px/1.45 'Malgun Gothic',sans-serif;padding:4px 6px 8px;background:#16201b;min-height:58px">${key.note}<br><span style="color:#ffd34d">꼬리 끝: 몸통 처음 자리 앞 ${tip.x.toFixed(2)}m, 바닥 위 ${(-tip.y).toFixed(2)}m</span></div></div>`
  );
}

/** 걷기 판. 다리는 게임의 걸음 계산(LegRig)이 옮기고, 몸통과 머리와 꼬리는 걸음 박자에 맞춘 식으로 움직인다. */
export interface WalkBoard {
  name: string;
  title: string;
  walk: {
    speed: number;
    stride: number;
    /** 몸통 높이의 폭(m, 위아래 합). 디딜 때마다(한 걸음에 두 번) 내려간다 */
    bob: number;
    /** 몸통 기울기의 폭(도, 한쪽). 한 걸음에 한 번 */
    rock: number;
    /** 등뼈 휨의 폭(도, 한쪽). 한 걸음에 한 번 */
    arch: number;
    /** 머리가 몸통 기울기를 되돌리는 비율(1이면 눈높이를 지킨다) */
    headKeep: number;
    /** 꼬리 관절마다 흔드는 폭(도)과 관절마다 늦어지는 각(라디안) */
    tailWave: number;
    tailLag: number;
    frames: number;
  };
}

function walkCells(config: GameConfig, board: WalkBoard, px: number): string[] {
  const w = board.walk;
  const local = cloneConfig(config);
  local.legs.stride = w.stride;
  const rig = new LegRig();
  const cells: string[] = [];
  const dt = 1 / 60;
  let x = 0;
  const duty = local.legs.dutyFast;
  for (let i = 0; i < 120; i += 1) {
    x += w.speed * dt;
    const g = (rig as unknown as { phase: number }).phase ?? 0;
    const mid = g - duty / 2;
    const key: Key = {
      label: '',
      note: '',
      dx: x,
      dy: (w.bob / 2) * Math.cos(4 * Math.PI * mid),
      pitch: w.rock * Math.sin(2 * Math.PI * mid),
      arch: w.arch * Math.cos(2 * Math.PI * g),
      head: -w.headKeep * w.rock * Math.sin(2 * Math.PI * mid),
      root: -8,
      curl: Array.from({ length: 10 }, (_, j) => 2 + w.tailWave * Math.sin(2 * Math.PI * g - j * w.tailLag)),
    };
    const posed = build(local, key);
    rig.update(dt, local, {
      pose: posed.torso,
      arch: posed.arch,
      velocityX: w.speed,
      turn: 1,
      grounded: true,
      groundBelow: (_x, y, max) => (y <= 0 && -y <= max ? 0 : null),
    });
    const rate = (duty * w.speed) / (2 * w.stride);
    const every = Math.max(1, Math.round(60 / rate / w.frames));
    if (i < 60 || (i - 60) % every !== 0 || cells.length >= w.frames) continue;
    key.label = `${((i - 60) / 60).toFixed(2)}초`;
    key.note = `박자 ${g.toFixed(2)} (1초에 ${rate.toFixed(1)}걸음)<br>몸통 ${(key.dy! * 100).toFixed(1)}cm, 기울기 ${key.pitch!.toFixed(1)}°, 등 ${key.arch!.toFixed(1)}°`;
    const paints = toriPaint(local, {
      torso: posed.torso,
      head: posed.head,
      arch: posed.arch,
      flip: 1,
      tailJoints: posed.tail,
      tailFirst: 0,
      pointed: true,
      legs: rig.legs,
      ground: 0,
    });
    const left = (x - CELL_W / 2 + 0.2) * S;
    cells.push(
      `<div style="position:relative"><svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${-UP * S} ${CELL_W * S} ${(UP + DOWN) * S}" width="${px}" height="${Math.round((px * (UP + DOWN)) / CELL_W)}" style="background:#3a5145;display:block">` +
        `<rect x="${left}" y="0" width="${CELL_W * S}" height="${DOWN * S}" fill="#1d2a23"/><line x1="${left}" y1="${(-0.3 - w.bob / 2) * S}" x2="${left + CELL_W * S}" y2="${(-0.3 - w.bob / 2) * S}" stroke="#9fb3a6" stroke-width="2" stroke-dasharray="8 8"/>${toSvg(paints)}</svg>` +
        `<div style="position:absolute;left:6px;top:4px;color:#fff;font:700 15px 'Malgun Gothic',sans-serif">${key.label}</div>` +
        `<div style="color:#e8f0ea;font:13px/1.45 'Malgun Gothic',sans-serif;padding:4px 6px 8px;background:#16201b;min-height:40px">${key.note}</div></div>`,
    );
  }
  return cells;
}

export interface BoardSheet {
  name: string;
  file: string;
  width: number;
  height: number;
}

export function makeBoards(outDir: string, boards: readonly (Board | WalkBoard)[], px: number, cols: number): BoardSheet[] {
  mkdirSync(outDir, { recursive: true });
  const config = cloneConfig(DEFAULTS);
  return boards.map((board) => {
    const cells = 'walk' in board ? walkCells(config, board, px) : board.keys.map((key) => cell(config, key, px));
    const width = px * cols + (cols - 1) * 4;
    const rows = Math.ceil(cells.length / cols);
    const cellHeight = Math.round((px * (UP + DOWN)) / CELL_W) + 86;
    const html =
      `<body style="margin:0;background:#16201b;width:${width}px">` +
      `<div style="color:#fff;font:700 17px 'Malgun Gothic',sans-serif;height:34px;line-height:34px;padding-left:8px">${board.title}</div>` +
      `<div style="display:grid;grid-template-columns:repeat(${cols},${px}px);gap:4px">${cells.join('')}</div></body>`;
    const file = `${outDir}/${board.name}.html`;
    writeFileSync(file, html);
    return { name: board.name, file, width, height: 34 + rows * cellHeight + (rows - 1) * 4 + 10 };
  });
}
