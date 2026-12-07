import { mkdirSync, writeFileSync } from 'node:fs';
import { cloneConfig, DEFAULTS } from '../src/config/defaults';
import type { Scheme } from '../src/config/presets';
import { initPhysics } from '../src/physics/world';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { toriPaint } from '../src/tori/drawing';
import { firstLinkIndex } from '../src/tori/look';
import type { Paint, Stop } from '../src/tori/paint';
import { LegRig } from '../src/view/legs';
import { ground, room } from '../tests/testRooms';

/**
 * 움직임을 프레임마다 그린 그림(HTML)과 움직인 폭을 잰 숫자를 만든다. `npm run sheet`가 부르고, 화면도 Phaser도 쓰지 않는다.
 *
 * 게임과 같은 시뮬레이션(Simulation), 같은 걸음 계산(LegRig), 같은 그림(toriPaint)을 써서, 입력 열마다 정해 둔 프레임의 토리를 칸에 그린다.
 * 움직임이 끊기지 않는지는 tests/motion.test.ts가 재지만, 뻣뻣한지와 자세가 어색한지는 눈으로 봐야 알 수 있다(known-issues 34번).
 * 움직임을 고친 세션은 이 그림을 직접 보고, 고치기 전과 뒤의 숫자를 견준다.
 */

/** 그림 좌표의 배율. 1m를 이만큼의 SVG 단위로 그린다. */
const S = 750;
const DT = 1 / 60;
/** 칸에 담는 가로 폭(m)과 바닥 아래로 보이는 깊이(m) */
const CELL_W = 2.7;
const DOWN = 0.25;
const COLOR = { page: '#16201b', cell: '#3a5145', ground: '#1d2a23', mark: '#9fb3a6', text: '#e8f0ea', pointer: '#ffd34d' };

type Script = (frame: number, input: InputState, at: Point, facing: number) => void;

interface Strip {
  name: string;
  title: string;
  scheme: Scheme;
  /** 그릴 프레임 번호. 0은 입력 열을 시작한 프레임이다. */
  frames: number[];
  script: Script;
  /** 칸이 바닥 위로 담는 높이(m) */
  up: number;
  room?: RoomData;
  /** 처음 상태. 대시는 첫 회귀 뒤에 열리므로 대시 칸은 회귀 1번으로 시작한다. */
  initial?: Partial<GameState>;
}

/** 첫 회귀를 마친 상태(대시가 열림) */
const DASH_OPEN: Partial<GameState> = { rewinds: 1, sectionsLeft: DEFAULTS.tail.sections - 1 };

const FLAT: RoomData = { ...room([ground(0, 60)]), spawn: { x: 30, y: -0.5 } };
/** 0.2m 턱을 오르고, 0.2m 계단을 내려온다 */
const STEPS: RoomData = {
  ...room([ground(0, 32), ground(32, 36, 0.2), ground(36, 36.5, 0.2), ground(36.5, 37, 0), ground(37, 60, -0.2)]),
  spawn: { x: 30, y: -0.5 },
};

const range = (from: number, step: number, count: number): number[] => Array.from({ length: count }, (_, i) => from + i * step);
const walkRight: Script = (_, input) => {
  input.moveX = 1;
};
const jumpAt = (frame: number): Script => (i, input) => {
  input.pressed.jump = i === frame;
};

/** 커서가 몸통 위 반원(반지름 0.9m)을 뒤에서 앞으로 0.4초에 돈다 */
const aimOver: Script = (i, input, at, facing) => {
  const t = Math.min(1, Math.max(0, (i - 6) / 24));
  const angle = Math.PI * (1 - t);
  input.pointerActive = true;
  input.pointer = { x: at.x + facing * Math.cos(angle) * 0.9, y: at.y - 0.1 - Math.sin(angle) * 0.9 };
};

export const STRIPS: Strip[] = [
  { name: 'idle', title: '서 있기 (B), 0.25초마다', scheme: 'B', frames: range(0, 15, 12), script: () => {}, up: 1.25 },
  { name: 'start', title: '출발 (B), 0프레임에 오른쪽 누름, 2프레임마다', scheme: 'B', frames: range(0, 2, 12), script: walkRight, up: 1.25 },
  { name: 'walk', title: '걷기 (B), 정속 구간, 2프레임마다', scheme: 'B', frames: range(50, 2, 12), script: walkRight, up: 1.25 },
  { name: 'walkA', title: '걷기 (A, 커서를 움직이지 않음), 2프레임마다', scheme: 'A', frames: range(50, 2, 12), script: walkRight, up: 1.25 },
  {
    name: 'stop',
    title: '걷다 멈추기 (B), 70프레임에 뗌, 4프레임마다',
    scheme: 'B',
    frames: range(66, 4, 12),
    script: (i, input) => {
      input.moveX = i < 70 ? 1 : 0;
    },
    up: 1.25,
  },
  {
    name: 'turnstand',
    title: '제자리에서 돌아서기 (B), 0프레임에 왼쪽 누름, 2프레임마다',
    scheme: 'B',
    frames: range(0, 2, 12),
    script: (i, input) => {
      input.moveX = i < 3 ? -1 : 0;
    },
    up: 1.6,
  },
  {
    name: 'turnwalk',
    title: '걷다 돌아서기 (B), 50프레임에 반대로, 2프레임마다',
    scheme: 'B',
    frames: range(48, 2, 12),
    script: (i, input) => {
      input.moveX = i < 50 ? 1 : -1;
    },
    up: 1.6,
  },
  { name: 'jump', title: '제자리 점프와 착지 (B), 5프레임에 점프, 6프레임마다', scheme: 'B', frames: range(3, 6, 12), script: jumpAt(5), up: 2.55 },
  { name: 'land', title: '착지 무렵 (B), 5프레임에 점프, 1프레임마다', scheme: 'B', frames: range(52, 1, 12), script: jumpAt(5), up: 1.25 },
  {
    name: 'runjump',
    title: '달리며 뛰기 (B), 40프레임에 점프, 6프레임마다',
    scheme: 'B',
    frames: range(38, 6, 12),
    script: (i, input) => {
      input.moveX = 1;
      input.pressed.jump = i === 40;
    },
    up: 2.55,
  },
  {
    name: 'dash',
    title: '걷다 대시 (B, 회귀 1번), 10프레임에 대시, 2프레임마다',
    scheme: 'B',
    frames: range(8, 2, 12),
    script: (i, input) => {
      input.moveX = 1;
      input.pressed.dash = i === 10;
    },
    up: 1.25,
    initial: DASH_OPEN,
  },
  {
    name: 'dashjump',
    title: '대시 점프 (B, 회귀 1번), 10프레임에 대시, 13프레임에 점프, 6프레임마다',
    scheme: 'B',
    frames: range(8, 6, 12),
    script: (i, input) => {
      input.moveX = 1;
      input.pressed.dash = i === 10;
      input.pressed.jump = i === 13;
    },
    up: 3.6,
    initial: DASH_OPEN,
  },
  {
    name: 'jumpdash',
    title: '점프 먼저 누른 대시 점프 (B, 회귀 1번), 10프레임에 점프, 22프레임에 대시, 6프레임마다',
    scheme: 'B',
    frames: range(8, 6, 12),
    script: (i, input) => {
      input.moveX = 1;
      input.pressed.jump = i === 10;
      input.pressed.dash = i === 22;
    },
    up: 3.6,
    initial: DASH_OPEN,
  },
  { name: 'steps', title: '턱을 오르고 계단을 내려오기 (B), 5프레임마다', scheme: 'B', frames: range(22, 5, 12), script: walkRight, up: 1.6, room: STEPS },
  {
    name: 'attackB',
    title: 'B 공격 1타(몸 돌려 후려치기), 10프레임에 J',
    scheme: 'B',
    frames: [8, 12, 14, 16, 18, 20, 22, 24, 28, 34, 42, 56],
    script: (i, input) => {
      input.pressed.attack = i === 10;
    },
    up: 1.6,
  },
  {
    name: 'comboB',
    title: 'B 공격 2타 콤보, 10과 28프레임에 J. 2타(엉덩이 들어 내려찍기)는 35프레임부터',
    scheme: 'B',
    frames: [24, 32, 36, 40, 44, 48, 50, 52, 54, 58, 66, 80],
    script: (i, input) => {
      input.pressed.attack = i === 10 || i === 28;
    },
    up: 1.6,
  },
  {
    name: 'heavyB',
    title: '근접 강타 무기 공격(느린 내리치기 한 번), 10프레임에 J. 43프레임에 내려찍음',
    scheme: 'B',
    frames: [12, 18, 24, 28, 32, 36, 39, 41, 43, 47, 57, 71],
    script: (i, input) => {
      input.pressed.attack = i === 10;
    },
    up: 1.6,
    initial: { weapon: 'heavy' },
  },
  {
    name: 'quickB',
    title: '빠른 무기 공격(짧고 빠른 여러 번 치기), 10, 22, 40프레임에 J. 이어 치기는 29, 47프레임부터',
    scheme: 'B',
    frames: [12, 16, 20, 24, 28, 31, 34, 38, 44, 49, 52, 58],
    script: (i, input) => {
      input.pressed.attack = i === 10 || i === 22 || i === 40;
    },
    up: 1.6,
    initial: { weapon: 'quick' },
  },
  { name: 'aimA', title: 'A 조준: 커서가 몸 위 반원을 뒤에서 앞으로 0.4초에 돎, 3프레임마다', scheme: 'A', frames: range(0, 3, 12), script: aimOver, up: 1.6 },
];

let gradientId = 0;

/** 칠할 도형 목록을 SVG 글로 옮긴다. src/view/paintSurface.ts가 캔버스에 하는 일과 같다. */
export function toSvg(paints: readonly Paint[]): string {
  let defs = '';
  const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
  const points = (list: readonly Point[]): string => list.map((p) => `${(p.x * S).toFixed(1)},${(p.y * S).toFixed(1)}`).join(' ');
  const stops = (list: readonly Stop[]): string =>
    list.map(([offset, color, alpha]) => `<stop offset="${offset}" stop-color="${hex(color)}" stop-opacity="${alpha ?? 1}"/>`).join('');
  const render = (list: readonly Paint[]): string =>
    list
      .map((paint) => {
        if (paint.kind === 'poly') {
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
          const tag = paint.closed ? 'polygon' : 'polyline';
          return `<${tag} points="${points(paint.points)}" fill="none" stroke="${hex(paint.color)}" stroke-opacity="${paint.alpha ?? 1}" stroke-width="${paint.width * S}" stroke-linejoin="round" stroke-linecap="round"/>`;
        }
        const id = `c${(gradientId += 1)}`;
        defs += `<clipPath id="${id}"><polygon points="${points(paint.points)}"/></clipPath>`;
        return `<g clip-path="url(#${id})">${render(paint.paints)}</g>`;
      })
      .join('');
  const body = render(paints);
  return `<defs>${defs}</defs>${body}`;
}

/** 한 프레임에서 잰 것. 거리는 미터, 각은 도다. */
interface Sample {
  frame: number;
  torsoY: number;
  tilt: number;
  /** 머리 가운데의 자리(몸통 가운데 기준, 앞이 +)와 머리의 각 */
  headX: number;
  headY: number;
  headDeg: number;
  /** 꼬리 밑동에서 끝까지 그은 곧은 선의 각. 뒤쪽 수평이 0이고 아래로 처지면 +다. */
  tailDeg: number;
  /** 꼬리 관절이 그 곧은 선에서 가장 멀리 벗어난 거리를 꼬리 길이로 나눈 값(%). 0이면 막대처럼 곧다. */
  tailBend: number;
  /** 가까운 앞발과 뒷발의 자리(몸통 가운데 기준, 앞이 +) */
  feet: Point[];
  grounded: boolean;
}

interface Frame {
  index: number;
  sample: Sample;
  paints: Paint[];
  torso: Point;
  pointer: Point | null;
}

/** 입력 열 하나를 돌려 프레임마다 잰 것과 그릴 도형을 낸다. 처음 60프레임은 가만히 세워 자세를 가라앉힌다. */
function play(
  scheme: Scheme,
  roomData: RoomData,
  last: number,
  script: Script,
  draw: (frame: number) => boolean,
  initial: Partial<GameState> = {},
): Frame[] {
  const config = cloneConfig(DEFAULTS);
  const sim = new Simulation(config, roomData, scheme, initial);
  const rig = new LegRig();
  const input = createInputState();
  const out: Frame[] = [];
  for (let i = -60; i <= last; i += 1) {
    if (i >= 0) script(i, input, sim.tori.position, sim.tori.facing);
    sim.step(input);
    const { tori } = sim;
    const look = sim.toriLook();
    const torso = look.torso;
    rig.update(DT, config, {
      pose: torso,
      arch: look.arch,
      gait: look.gait,
      velocityX: tori.velocity.x,
      turn: look.turn,
      grounded: tori.grounded && !tori.downed,
      downed: tori.downed,
      pinned: tori.pinned,
      groundBelow: (x, y, maxDistance) => sim.groundBelow(x, y, maxDistance),
    });
    if (i < 0) continue;
    const side = look.turn >= 0 ? 1 : -1;
    const root = look.tail[0];
    const tip = look.tail[look.tail.length - 1];
    const chord = Math.max(Math.hypot(tip.x - root.x, tip.y - root.y), 1e-6);
    const off = look.tail.map((p) => Math.abs((tip.x - root.x) * (p.y - root.y) - (tip.y - root.y) * (p.x - root.x)) / chord);
    const sample: Sample = {
      frame: i,
      torsoY: torso.y,
      tilt: (torso.angle * 180) / Math.PI,
      headX: (look.head.x - torso.x) * side,
      headY: look.head.y - torso.y,
      headDeg: (look.head.angle * 180) / Math.PI,
      tailDeg: (Math.atan2(tip.y - root.y, -(tip.x - root.x) * side) * 180) / Math.PI,
      tailBend: (Math.max(...off) / (config.tail.linkLength * (look.tail.length - 1))) * 100,
      feet: rig.legs.filter((leg) => leg.near).map((leg) => ({ x: (leg.foot.x - torso.x) * side, y: leg.foot.y - torso.y })),
      grounded: tori.grounded,
    };
    let paints: Paint[] = [];
    if (draw(i)) {
      const { links } = tori.tail;
      paints = toriPaint(config, {
        torso,
        head: look.head,
        arch: look.arch,
        flip: side * Math.max(0.2, Math.abs(look.turn)),
        tailJoints: look.tail,
        tailFirst: firstLinkIndex(config, links[0].section),
        pointed: links[links.length - 1].section === config.tail.sections,
        legs: rig.legs,
        ground: sim.groundBelow(torso.x, torso.y, 1.3),
      });
    }
    out.push({ index: i, sample, paints, torso: { x: torso.x, y: torso.y }, pointer: input.pointerActive ? { ...input.pointer } : null });
  }
  sim.free();
  return out;
}

function cell(strip: Strip, frame: Frame, px: number): string {
  const roomData = strip.room ?? FLAT;
  const [left, top] = [(frame.torso.x - CELL_W / 2) * S, -strip.up * S];
  const height = strip.up + DOWN;
  const terrain = roomData.terrain.map((piece) => `<polygon points="${piece.points.map((p) => `${p.x * S},${p.y * S}`).join(' ')}" fill="${COLOR.ground}"/>`).join('');
  // 바닥의 눈금은 0.5m마다, 1m마다 길게. 칸이 토리를 따라가므로 눈금이 밀리는 만큼이 토리가 간 거리다.
  let marks = '';
  for (let k = Math.ceil((frame.torso.x - CELL_W / 2) * 2); k <= Math.floor((frame.torso.x + CELL_W / 2) * 2); k += 1) {
    const x = (k / 2) * S;
    marks += `<line x1="${x}" y1="${0.19 * S}" x2="${x}" y2="${(k % 2 === 0 ? 0.25 : 0.22) * S}" stroke="${COLOR.mark}" stroke-width="5"/>`;
  }
  const pointer = frame.pointer ? `<circle cx="${frame.pointer.x * S}" cy="${frame.pointer.y * S}" r="14" fill="none" stroke="${COLOR.pointer}" stroke-width="6"/>` : '';
  const label = `${frame.index}f ${(frame.index / 60).toFixed(2)}s`;
  return (
    `<div style="position:relative"><svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${CELL_W * S} ${height * S}" width="${px}" height="${Math.round((px * height) / CELL_W)}" style="background:${COLOR.cell};display:block">` +
    `${terrain}${marks}${toSvg(frame.paints)}${pointer}</svg>` +
    `<span style="position:absolute;left:4px;top:2px;color:${COLOR.text};font:12px monospace">${label}</span></div>`
  );
}

export interface Sheet {
  name: string;
  file: string;
  width: number;
  height: number;
}

/** 이름으로 고른 입력 열(비우면 전부)을 칸 그림으로 만들어 outDir에 HTML로 쓴다. px는 칸의 가로 크기, cols는 한 줄의 칸 수다. */
export async function makeSheets(outDir: string, only: readonly string[], px: number, cols: number): Promise<Sheet[]> {
  await initPhysics();
  mkdirSync(outDir, { recursive: true });
  const sheets: Sheet[] = [];
  for (const strip of STRIPS) {
    if (only.length > 0 && !only.includes(strip.name)) continue;
    const frames = play(strip.scheme, strip.room ?? FLAT, Math.max(...strip.frames), strip.script, (i) => strip.frames.includes(i), strip.initial);
    const cells = frames.filter((frame) => strip.frames.includes(frame.index)).map((frame) => cell(strip, frame, px));
    const width = px * cols + (cols - 1) * 2;
    const cellHeight = Math.round((px * (strip.up + DOWN)) / CELL_W);
    const rows = Math.ceil(cells.length / cols);
    const html =
      `<body style="margin:0;background:${COLOR.page};width:${width}px">` +
      `<div style="color:#fff;font:600 15px 'Malgun Gothic',sans-serif;height:28px;line-height:28px;padding-left:6px">${strip.title}</div>` +
      `<div style="display:grid;grid-template-columns:repeat(${cols},${px}px);gap:2px">${cells.join('')}</div></body>`;
    const file = `${outDir}/${strip.name}.html`;
    writeFileSync(file, html);
    sheets.push({ name: strip.name, file, width, height: 28 + rows * cellHeight + (rows - 1) * 2 });
  }
  return sheets;
}

const spanOf = (values: readonly number[]): string => {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return `${low.toFixed(3)} ~ ${high.toFixed(3)} (폭 ${(high - low).toFixed(3)})`;
};

/**
 * 서 있기와 걷기에서 몸통, 머리, 꼬리가 움직인 폭을 글로 낸다. 폭이 0에 가까우면 그 부위는 굳어 있는 것이다.
 * 점프는 프레임마다 몸의 기울기, 꼬리의 각과 휨, 발의 자리를 낸다. 공중에서 발의 자리가 서 있을 때와 같으면 다리가 굳어 있는 것이다.
 */
export async function measure(): Promise<string> {
  await initPhysics();
  const lines: string[] = [];
  const spans = (title: string, samples: readonly Sample[]): void => {
    lines.push(`## ${title}`);
    const pick = (label: string, read: (sample: Sample) => number): void => {
      lines.push(`  ${label}: ${spanOf(samples.map(read))}`);
    };
    pick('몸통 높이 (m)', (s) => s.torsoY);
    pick('몸통 기울기 (도)', (s) => s.tilt);
    pick('머리 앞뒤 (m)', (s) => s.headX);
    pick('머리 위아래 (m)', (s) => s.headY);
    pick('머리 각 (도)', (s) => s.headDeg);
    pick('꼬리 각 (도)', (s) => s.tailDeg);
    pick('꼬리 휨 (%)', (s) => s.tailBend);
  };
  const never = (): boolean => false;
  for (const scheme of ['A', 'B'] as const) {
    spans(`서 있기 4초 (${scheme})`, play(scheme, FLAT, 239, () => {}, never).map((frame) => frame.sample));
    spans(`걷기 정속 3초 (${scheme})`, play(scheme, FLAT, 239, walkRight, never).slice(60).map((frame) => frame.sample));
  }
  lines.push('## 제자리 점프 (B, 5프레임에 누름)', '프레임\t몸통 높이\t기울기\t머리 각\t꼬리 각\t꼬리 휨\t바닥\t앞발\t뒷발');
  for (const { sample } of play('B', FLAT, 75, jumpAt(5), never)) {
    if (sample.frame < 3 || sample.frame % 4 !== 0) continue;
    const feet = sample.feet.map((foot) => `${foot.x.toFixed(2)},${foot.y.toFixed(2)}`);
    lines.push(
      [sample.frame, sample.torsoY.toFixed(3), sample.tilt.toFixed(1), sample.headDeg.toFixed(1), sample.tailDeg.toFixed(1), sample.tailBend.toFixed(1), sample.grounded ? '닿음' : '공중', ...feet].join('\t'),
    );
  }
  return lines.join('\n');
}
