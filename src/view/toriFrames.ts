import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { MOVES } from '../config/moves';
import type { MoveName } from '../config/moves';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import { Follow, Glide } from '../tori/follow';
import { cutAway } from './frameCut';
import type { CutArea, CutLine } from './frameCut';

/**
 * 디자인 담당이 그린 토리의 움직임 프레임을 화면에 올린다(docs/art-spec.md의 "캐릭터 움직임 프레임").
 * src/assets/tori/에 `walk-01.png`처럼 "움직임 이름-번호"로 넣은 그림을 번호 순서대로 돌린다. 지금 읽는 움직임은 걷기(walk), 꼬리 공격 1타(attack1),
 * 숨은 무기의 독니 공격(fang)이다.
 * 그림은 고치지 않는다. 어느 움직임을 프레임으로 그릴지, 몇 장을 1초에 넘길지, 어디에 얼마나 크게 놓을지는 모두 설정값(config.frames)이고,
 * 프레임이 없는 움직임은 지금처럼 코드로 그린다(view/toriView.ts).
 */

// 빌드할 때 있는 파일만 목록에 들어온다. 없는 파일을 불러 404를 내지 않기 위해서다(backdrops.ts와 같은 방식).
const FILES = import.meta.glob<string>(['../assets/tori/walk-*.png', '../assets/tori/attack1-*.png', '../assets/tori/fang-*.png'], {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.'));

/**
 * 한 움직임의 프레임 파일을 번호 순서로 고른다. 이름이 "움직임-번호"가 아닌 파일은 넣지 않는다.
 * 번호는 숫자로 견주어서 `walk-2`가 `walk-10`보다 앞에 온다.
 */
export function orderFrames(paths: readonly string[], motion: string): string[] {
  const numbered = paths.flatMap((path) => {
    const name = baseName(path);
    const number = name.startsWith(`${motion}-`) ? name.slice(motion.length + 1) : '';
    return /^\d+$/.test(number) ? [{ path, order: Number(number) }] : [];
  });
  return numbered.sort((a, b) => a.order - b.order || a.path.localeCompare(b.path)).map(({ path }) => path);
}

/** 프레임을 읽는 움직임. 파일 이름의 앞부분이다. */
export type FrameSet = 'walk' | 'attack1' | 'fang';

/** 움직임마다 프레임의 텍스처 키와 주소(번호 순서) */
const SETS: Record<FrameSet, { key: string; url: string }[]> = {
  walk: frameFiles('walk'),
  attack1: frameFiles('attack1'),
  fang: frameFiles('fang'),
};

function frameFiles(motion: FrameSet): { key: string; url: string }[] {
  return orderFrames(Object.keys(FILES), motion).map((path) => ({ key: `tori-${baseName(path)}`, url: FILES[path] }));
}

/** 움직임의 프레임 텍스처 키(번호 순서). */
export function frameKeys(set: FrameSet): string[] {
  return SETS[set].map(({ key }) => key);
}

/** 프레임을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts). */
export function queueToriFrames(scene: Phaser.Scene): void {
  for (const { key, url } of [...SETS.walk, ...SETS.attack1, ...SETS.fang]) if (!scene.textures.exists(key)) scene.load.image(key, url);
}

// ---- 꼬리 공격 1타의 프레임 ----

/**
 * 1타 프레임을 쓰는 동작. 2026-12-09에 받은 여섯 장은 몸을 돌려 꼬리로 후려치는 1타다(config/moves.ts).
 * 맨꼬리와 덩굴을 끊는 무기가 이 동작으로 친다. 다른 꼬리 동작은 따로 받은 그림이 없어 이 여섯 장으로 그린다(STRIKE_TRACKS).
 */
export const STRIKE_MOVE: MoveName = 'spinLash';

/**
 * 1타 그림으로 그리는 꼬리 동작과 그림을 넘기는 방식(2026-12-12). 받은 꼬리 공격 그림은 1타 여섯 장뿐인데, 무기의 동작을
 * 코드로 그렸더니 #5의 스프레이 공격이 옛 그림으로 나왔다(known-issues 106번).
 * spin은 1타처럼 웅크렸다가 돌아 치는 동작이라 여섯 장을 차례로 넘긴다. 판정이 시작되는 5번 장이 그 동작의 칠 수 있는 때에 오도록
 * 앞의 네 장을 고르게 늘이거나 줄인다. 등을 돌린 채 치던 2타(turned)는 2026-12-15에 뺐다.
 * 독니 공격(fang)은 따로 받은 그림으로 그린다.
 */
export type StrikeTrack = 'spin';
export const STRIKE_TRACKS: Readonly<Record<Exclude<MoveName, 'fang'>, StrikeTrack>> = {
  spinLash: 'spin',
  heavyChop: 'spin',
  quickFlick: 'spin',
};

/** 1타 그림에서 판정이 시작되는 장(0부터). 그림을 그린 팀원이 5번 장부터로 정했다(2026-12-09). */
export const STRIKE_HIT_INDEX = 4;

/** name 동작을 1타 그림으로 그릴 때 그림을 넘기는 방식. 1타가 아닌 동작은 frames.attack1AllMoves를 켰을 때만 그린다. 그리지 않으면 null이다. */
export function strikeTrack(frames: GameConfig['frames'], name: MoveName): StrikeTrack | null {
  if (name === 'fang') return null;
  if (name !== STRIKE_MOVE && !frames.attack1AllMoves) return null;
  return STRIKE_TRACKS[name];
}

/** 동작이 칠 수 있게 되는 때(동작이 시작된 뒤 지난 시간, 초). 멈추는 자세(Move.hold) 뒤라면 멈추는 시간(auto.lashHoldSeconds)을 더한다(tori/moves.ts). */
export function strikeStartOf(name: MoveName, config: GameConfig): number {
  const move = MOVES[name];
  const [start] = move.strike;
  return move.hold !== undefined && start > move.hold ? start + Math.max(0, config.auto.lashHoldSeconds) : start;
}

/**
 * 1타 프레임 속 꼬리 끝과, 그 끝에서 꼬리를 따라 40px쯤 들어간 점(그림 px, 오른쪽을 칠 때의 그림). 꼬리 끝에 단 무기를 이 자리에 그린다(guardView.ts).
 * 걷기 프레임은 꼬리 끝이 그림의 가장 왼쪽이라 코드가 재지만(tailTipOf), 1타의 꼬리는 장마다 다른 쪽으로 휘어 있어 장마다 재 두었다(2026-12-09).
 * 1번 장은 몸 아래로 감아 앞으로 뻗은 꼬리의 끝, 2번 장은 칠 쪽 위로 비스듬히 뻗은 끝, 3번 장은 칠 쪽 위로 휘두르며 말려 올라간 끝,
 * 4~6번 장은 칠 쪽 위로 곧게 뻗은 끝이다(세 장의 꼬리는 같은 그림이다).
 * 그림을 다시 받으면 이 자리도 다시 잰다.
 */
export const ATTACK1_TIPS: readonly FrameTailTip[] = [
  { tip: { x: 560, y: 371 }, back: { x: 520, y: 385 } },
  { tip: { x: 833, y: 262 }, back: { x: 793, y: 289 } },
  { tip: { x: 796, y: 104 }, back: { x: 826, y: 128 } },
  { tip: { x: 956, y: 15 }, back: { x: 916, y: 43 } },
  { tip: { x: 956, y: 15 }, back: { x: 916, y: 43 } },
  { tip: { x: 956, y: 15 }, back: { x: 916, y: 43 } },
];

type Pair = readonly [number, number];

/** 그림 속 꼬리 가시 하나의 가운데와 반지름(그림 px) */
export interface FrameSpine {
  x: number;
  y: number;
  r: number;
}

const spines = (...list: readonly (readonly [number, number, number])[]): FrameSpine[] => list.map(([x, y, r]) => ({ x, y, r }));
const WALK_1 = spines([293, 220, 19], [197, 220, 16.6], [111, 162, 15.2]);
const ATTACK_TURNED = spines([578, 160, 17.2], [652, 138, 16.4], [720, 113, 11.4]);
const FANG_BITE = spines([296, 610, 25.9], [205, 570, 20.9], [164, 502, 16.9]);

/**
 * 프레임 속 꼬리 가시 셋(그림 px, 오른쪽을 볼 때의 그림). 장마다 몸 쪽부터 꼬리 끝 쪽 차례다. 꼬리 불빛을 이 자리에 그린다(PLAN 6.2).
 * 2026-12-14에 그림마다 청록 덩어리를 찾아 잰 가운데이고, 반지름은 덩어리 넓이와 같은 원의 1.1배다. 그림을 다시 받으면 다시 잰다.
 * 1타 2번 장은 몸에 청록 점이 하나 더 있어(엉덩이의 둥근 점) 꼬리를 따라 놓인 셋만 적었다. 독니 8번 장은 가시가 보이지 않아 비워 둔다.
 */
export const FRAME_SPINES: Record<FrameSet, readonly (readonly FrameSpine[])[]> = {
  walk: [
    WALK_1,
    spines([289, 221, 19], [195, 244, 14.3], [83, 215, 12.7]),
    spines([284, 187, 18.9], [179, 187, 17], [87, 241, 17.3]),
    spines([286, 183, 17.2], [187, 174, 9.5], [71, 213, 9.8]),
  ],
  attack1: [
    spines([297, 231, 23.9], [251, 285, 21], [310, 336, 15]),
    spines([316, 238, 17.5], [504, 363, 16.2], [575, 360, 14.7]),
    spines([551, 233, 14.2], [644, 230, 12.8], [703, 211, 11.8]),
    ATTACK_TURNED,
    ATTACK_TURNED,
    ATTACK_TURNED,
  ],
  fang: [
    WALK_1.map(({ x, y, r }) => ({ x, y: y + 398, r })),
    spines([292, 629, 26.7], [181, 608, 22.4], [121, 543, 16.1]),
    spines([291, 619, 22.5], [188, 595, 18.4], [155, 532, 10.9]),
    spines([292, 615, 22.4], [206, 576, 15.2], [159, 506, 11.5]),
    FANG_BITE,
    FANG_BITE,
    FANG_BITE,
    [],
  ],
};

function areaCut(area: readonly Pair[], tip: Pair, back: Pair): AreaCut {
  return { area: area.map(([x, y]) => ({ x, y })), tip: { tip: { x: tip[0], y: tip[1] }, back: { x: back[0], y: back[1] } } };
}

/** 4~6번 장의 끊는 자리. 세 장은 몸과 꼬리가 같은 그림이다. 세 번째 자리는 가까운 뒷다리 위를 돌아간다. */
const TURNED_CUTS: readonly AreaCut[] = [
  areaCut([[718, 210], [672, 89], [630, 70], [630, 0], [1030, 0], [1030, 300], [740, 300]], [700, 166], [662, 180]),
  areaCut([[644, 224], [597, 103], [575, 60], [575, 0], [1030, 0], [1030, 300], [660, 300]], [629, 190], [592, 205]),
  areaCut([[570, 228], [530, 125], [515, 60], [515, 0], [1030, 0], [1030, 300], [660, 300], [640, 262], [590, 255]], [557, 200], [520, 214]),
];

/** 1번 장의 몸 아래로 뻗은 꼬리(첫 번째 자리). 뒷발이 꼬리에 닿아 있어 뒷발 아래를 지나지 않게 그렸다. */
const TUCKED_BAND: readonly Pair[] = [[305, 328], [370, 328], [382, 350], [420, 352], [500, 358], [560, 362], [580, 372], [565, 395], [450, 418], [350, 422], [250, 422]];

/** 2번 장의 칠 쪽 위로 뻗은 꼬리 */
const RAISED_BAND: readonly Pair[] = [[540, 336], [590, 330], [650, 315], [700, 302], [750, 287], [800, 269], [840, 252], [875, 250], [875, 425]];

/**
 * 꼬리를 자른 뒤의 1타 프레임(2026-12-12). 장마다, 자른 횟수(1~3)마다 떨어져 나갈 자리(다각형, 그림 px)와 끊긴 꼬리 끝을 재 두었다.
 * 걷기 프레임처럼 한 번 자를 때마다 꼬리 끝 쪽의 가시가 하나씩 함께 떨어진다. 다각형의 첫 변이 끊는 자리이고, 꼬리와 함께 떨어질
 * 휘두른 자국까지 감싼다. 1~3번 장은 꼬리가 몸을 감거나 휘말려 있어 선 하나로는 몸을 남기고 꼬리만 끊을 수 없다(frameCut.ts의 CutArea).
 * 끊긴 끝은 무기를 다는 자리이고, 끝에서 꼬리를 따라 40px 들어간 점과 짝이다. 그림을 다시 받으면 이 자리도 다시 잰다.
 */
export const ATTACK1_CUTS: readonly (readonly AreaCut[])[] = [
  [
    areaCut([[175, 395], [250, 330], ...TUCKED_BAND], [229, 346], [203, 316]),
    areaCut([[160, 245], [232, 245], [268, 262], [272, 300], [250, 330], ...TUCKED_BAND, [175, 395], [150, 330]], [208, 244], [208, 204]),
    areaCut([[305, 328], [342, 175], [342, 130], [110, 130], [110, 422], ...[...TUCKED_BAND].reverse().slice(0, -1)], [321, 268], [360, 278]),
  ],
  [
    areaCut([[540, 425], ...RAISED_BAND], [538, 368], [498, 368]),
    areaCut([[452, 405], [482, 333], ...RAISED_BAND, [452, 425]], [466, 369], [429, 353]),
    areaCut([[370, 330], [395, 270], [440, 280], [470, 300], [482, 333], ...RAISED_BAND, [380, 425]], [381, 300], [344, 284]),
  ],
  [
    areaCut([[706, 304], [660, 177], [668, 80], [885, 80], [885, 330], [720, 330]], [683, 246], [646, 260]),
    areaCut([[602, 330], [597, 208], [660, 208], [668, 80], [885, 80], [885, 330]], [598, 269], [558, 271]),
    areaCut([[525, 330], [522, 212], [660, 208], [668, 80], [885, 80], [885, 330]], [522, 271], [482, 272]),
  ],
  TURNED_CUTS,
  TURNED_CUTS,
  TURNED_CUTS,
];

/** 꼬리를 끊은 뒤에도 남길 몸 안의 한 점(그림 px). 장마다 몸통 가운데쯤이다. */
const ATTACK1_SEEDS: readonly Point[] = [
  { x: 430, y: 300 },
  { x: 560, y: 230 },
  { x: 420, y: 270 },
  { x: 400, y: 250 },
  { x: 400, y: 250 },
  { x: 400, y: 250 },
];

/** cuts번 자른 꼬리를 index번째 1타 프레임에서 끊는 자리. 자르지 않았으면 0이고, 그 횟수의 자리가 없으면 null이다. */
export function strikeCut(index: number, cuts: number): FrameCut | null {
  if (cuts <= 0) return 0;
  return ATTACK1_CUTS[index]?.[cuts - 1] ?? null;
}

/** index번째 1타 프레임에서 꼬리를 끊은 뒤에도 남길 몸 안의 점(그림 px) */
export function strikeSeed(index: number): Point {
  return ATTACK1_SEEDS[index] ?? ATTACK1_SEEDS[0];
}

/**
 * 1타 프레임 가운데 지금 보일 장(0부터). 동작이 시작된 뒤 지난 시간(elapsed, 초)으로 1초에 fps장씩 넘긴다.
 * 마지막 장까지 넘긴 뒤에는 몸이 칠 쪽을 등지고 있는 동안(backTurned) 마지막 장에 머물고, 다 넘겼고 몸이 되돌아섰으면 null이다.
 * null이면 남은 동작 동안은 평소의 프레임(서 있기, 걷기, 공중)으로 그린다. 그림이 칠 쪽을 등진 채로 동작이 끝날 때까지 남지 않게 하려는 것이다.
 * elapsed가 음수(돌아서는 중에 쳐서 칠 쪽으로 먼저 돌아서는 동안)이면 첫 장이다.
 */
export function strikeIndex(elapsed: number, fps: number, count: number, backTurned: boolean): number | null {
  if (count <= 0) return null;
  const index = Math.floor(Math.max(0, elapsed) * Math.max(0, fps));
  if (index < count) return index;
  return backTurned ? count - 1 : null;
}

/**
 * 1타 그림으로 그리는 동작에서 지금 보일 장(0부터). strikeIndex처럼 다 넘긴 뒤에는 몸이 칠 쪽을 등진 동안만 마지막 장에 머물고, 아니면 null이다.
 * elapsed는 동작이 시작된 뒤 지난 시간, strikeAt은 그 동작이 칠 수 있게 되는 때(strikeStartOf)다.
 * spin은 판정이 시작되는 장(STRIKE_HIT_INDEX)이 strikeAt에 오도록 그 앞의 장들을 고르게 늘이거나 줄이고, 그 뒤로는 1초에 fps장씩 넘긴다.
 * 1타는 그 장이 원래 strikeAt에 와서 strikeIndex와 같다.
 */
export function strikeShown(_track: StrikeTrack, elapsed: number, strikeAt: number, fps: number, count: number, backTurned: boolean): number | null {
  const rate = Math.max(0, fps);
  if (count <= 0 || rate === 0) return strikeIndex(elapsed, rate, count, backTurned);
  const hit = Math.min(STRIKE_HIT_INDEX, count - 1);
  const lead = hit / rate;
  const time = elapsed >= strikeAt || strikeAt <= 0 ? lead + (elapsed - strikeAt) : (Math.max(0, elapsed) / strikeAt) * lead;
  return strikeIndex(time, rate, count, backTurned);
}

/**
 * 1타 그림으로 그릴지. 아니면 동작이 끝날 때까지 코드로 그린다. 꼬리를 잘랐으면 frames.cutTail이 켜져 있고
 * 그 횟수의 끊는 자리(ATTACK1_CUTS)가 있을 때만 그림에서 꼬리를 끊어 그린다(2026-12-12). 전에는 자른 꼬리를 코드로 그려서,
 * #2에서 꼬리를 자른 뒤로는 1타도 옛 그림으로 나왔다.
 */
export function drawsStrike(frames: GameConfig['frames'], { manualTail, cuts }: FrameUse): boolean {
  if (!frames.enabled || !frames.attack1 || manualTail) return false;
  return cuts === 0 || (frames.cutTail && cuts <= ATTACK1_CUTS[0].length);
}

/**
 * 1타 프레임을 놓는 자리. 걷기 프레임과 같은 축척(걷기 캔버스의 가로 walkWidth px가 frames.width m)으로 놓고,
 * attack1FootY 줄이 땅에, attack1CenterX 줄이 몸통 가운데에 온다. 1타 그림은 자세가 기울어 있는 것이라 숙이지 않고(levelDeg를 쓰지 않는다)
 * 땅의 기울기만큼만 돌린다. side는 칠 쪽이고, 그림은 오른쪽을 칠 때의 모습이라 왼쪽을 치면 뒤집는다.
 */
export function placeStrike(
  frames: GameConfig['frames'],
  canvas: { width: number; height: number },
  walkWidth: number,
  body: Point,
  standDistance: number,
  side: number,
  settle: Settle = LEVEL,
): FramePlace {
  const perPx = frames.width / walkWidth;
  return {
    x: body.x,
    y: body.y + standDistance + settle.offset,
    originX: frames.attack1CenterX / canvas.width,
    originY: frames.attack1FootY / canvas.height,
    width: canvas.width * perPx,
    height: canvas.height * perPx,
    flip: side,
    rotation: settle.angle,
  };
}

// ---- 숨은 무기의 독니 공격 프레임 ----

/**
 * 독니 공격 프레임을 쓰는 동작(config/moves.ts의 fang). 2026-12-10 오후에 받은 일곱 장(fang-01~07.png)은 토리가 몸을 세우며 입을 크게 벌리는 그림이고,
 * 디자인 담당은 "독니 기술"이라고 했다. 2026-12-14에 입을 다물며 몸을 내리는 마지막 장(fang-08.png)을 더 받았다. 사용자가 숨은 무기를 무는 공격으로 정해(2026-12-10) 숨은 무기가 이 동작으로 문다.
 * 캔버스(1030×823px)는 걷기 캔버스를 위로 398px, 오른쪽으로 162px 넓힌 것이고 축척이 같다. 1번 장은 걷기 1번 장과 같은 그림이다.
 */
export const FANG_MOVE: MoveName = 'fang';

/** 걷기 캔버스 위에 더한 높이(그림 px). 1번 장의 발 줄은 걷기 1번 장의 발 줄(frames.footY1)에 이만큼 더한 것이다. */
const FANG_PAD_TOP = 398;

/**
 * 독니 공격에서 장을 보여 주는 차례(0부터, 1초에 frames.fangFps장). 1번 장에서 2~4번 장을 거치며 몸을 세워 입을 벌리고,
 * 5번 장에서 입을 벌린 채 잠깐 멈춘 뒤 8번 장에서 입을 다물며 몸을 내리고, 다문 채 0.3초 머문다. 그다음 2번 장을 거쳐 서 있기로 돌아온다.
 * 디자인 담당이 8번 장을 마지막 장이라고 했고 돌아오는 장은 그리지 않았다(2026-12-14). 동작의 길이(config/moves.ts의 fang, 0.9초)가 이 차례의 길이다.
 * 5~7번 장은 같은 그림이라 6, 7번 장은 쓰지 않는다. 입을 다무는 8번 장에서 물게 하면서(2026-12-14 사용자 결정) 벌린 채 버티는 시간을 0.3초에서 0.1초로 줄였다.
 * 0.3초로 두면 무는 때가 0.7초로 늦어져, #5의 경비 몬스터를 연타만으로 피하며 치는 것보다 빨리 쓰러뜨렸다(known-issues 83번, tests/guards.test.ts).
 * 다문 장은 0.1초로는 너무 짧다는 사용자 지적으로 0.3초 보여 준다(2026-12-14). 물고 난 뒤라 길게 두어도 연타의 균형은 그대로였다.
 */
export const FANG_ORDER: readonly number[] = [0, 1, 2, 3, 4, 7, 7, 7, 1];

/** 몸 안의 한 점(그림 px). 여덟 장 모두 이 점이 불투명한 몸통 안이다. 꼬리를 끊은 뒤에 남길 쪽을 정한다. */
const FANG_SEED: Point = { x: 434, y: 674 };

/** 독니 공격 프레임 한 장을 놓고 꼬리를 끊는 데 쓰는, 그림에서 잰 값(그림 px). 그림을 다시 받으면 다시 잰다(2026-12-10). */
interface FangFrame {
  /** 디딘 발이 닿는 줄. null이면 걷기 1번 장의 발 줄을 옮긴 것이다. 뒷발 맨 아래에 걷기 1번 장과 같은 여유(5px)를 더했다. */
  footY: number | null;
  /**
   * 걷기 프레임을 수평에 맞추는 각(frames.levelDeg)에 더할 각(도). 뒷발과 앞발 맨 아래를 잇는 선이 걷기 1번 장(5.2도)보다
   * 덜 기운 만큼 뺀다. 몸을 세울수록 그림이 수평에 가깝게 그려져 있다.
   */
  level: number;
  /**
   * 꼬리를 한 번, 두 번, 세 번 자른 뒤에 끊는 선. null이면 걷기 프레임의 선(frames.cutX1~3)을 쓴다.
   * 걷기 프레임처럼 첫째 선은 꼬리 끝 가시와 둘째 가시 사이, 둘째 선은 둘째와 셋째 가시 사이, 셋째 선은 셋째 가시 바로 뒤에 둔다.
   * 몸을 세운 장은 꼬리가 둘째 가시 앞에서 위로 휘어 올라가서, 첫째 선을 꼬리 방향에 맞춰 돌렸다. 세로로 끊으면 끝이 걷기 그림의 1.6배 두께로 남았다.
   */
  cuts: readonly [CutLine, CutLine, CutLine] | null;
}

/** 3번 장과 5~7번 장에서 꼬리 끝 옆에 떨어져 그린 획(휘두른 자국). 꼬리를 자르면 함께 지운다. */
const FANG_STRAYS = {
  rear: [{ left: 140, top: 297, right: 185, bottom: 350 }],
  open: [{ left: 278, top: 120, right: 339, bottom: 172 }],
} as const;

const FANG_OPEN: FangFrame = {
  footY: 792,
  level: -3.5,
  cuts: [
    { x: 184, y: 536, deg: 45, strays: FANG_STRAYS.open },
    { x: 244, strays: FANG_STRAYS.open },
    { x: 335, strays: FANG_STRAYS.open },
  ],
};

/** 장마다 잰 값. 5~7번 장은 같은 그림이다. */
export const FANG_FRAMES: readonly FangFrame[] = [
  { footY: null, level: 0, cuts: null },
  { footY: 780, level: -0.73, cuts: [{ x: 151, y: 576, deg: 30 }, { x: 233 }, { x: 324 }] },
  {
    footY: 786,
    level: -1.79,
    cuts: [
      { x: 171, y: 564, deg: 45, strays: FANG_STRAYS.rear },
      { x: 232, strays: FANG_STRAYS.rear },
      { x: 324, strays: FANG_STRAYS.rear },
    ],
  },
  { footY: 788, level: -1.96, cuts: [{ x: 182, y: 541, deg: 42 }, { x: 242 }, { x: 325 }] },
  FANG_OPEN,
  FANG_OPEN,
  FANG_OPEN,
  // 8번 장(입을 다문 장)은 꼬리 끝 가시를 그리지 않았지만, 윗변의 홈이 5번 장의 가시 자리와 같아 5번 장의 선을 그대로 쓴다. 떨어진 획은 머리 위에만 있다.
  { footY: 795, level: -0.56, cuts: [{ x: 184, y: 536, deg: 45 }, { x: 244 }, { x: 335 }] },
];

/**
 * 독니 공격 프레임 속 꼬리 끝과 그 끝에서 꼬리를 따라 40px쯤 들어간 점(그림 px, 2026-12-16). 독니는 늘 쓰는 공격이라 무는 동안에도 꼬리 끝에
 * 단 무기가 보인다(guardView.ts의 drawTipWeapon). 3번 장부터는 꼬리를 위로 치켜들어, 가장 왼쪽 세로줄을 재면(tailTipOf) 꼬리의 굽은
 * 가운데가 잡힌다. 1, 2번 장은 걷기 프레임과 자리가 이어지게 null로 두고 걷기처럼 잰다. 꼬리를 끊은 그림도 걷기처럼 끊긴 자리를 잰다.
 */
export const FANG_TIPS: readonly (FrameTailTip | null)[] = [
  null,
  null,
  { tip: { x: 137, y: 360 }, back: { x: 117, y: 400 } },
  { tip: { x: 212, y: 217 }, back: { x: 180, y: 255 } },
  { tip: { x: 260, y: 172 }, back: { x: 227, y: 195 } },
  { tip: { x: 300, y: 143 }, back: { x: 265, y: 165 } },
  { tip: { x: 260, y: 172 }, back: { x: 227, y: 195 } },
  { tip: { x: 170, y: 285 }, back: { x: 144, y: 320 } },
];

/**
 * 독니 공격 프레임 가운데 지금 보일 장(0부터). 동작이 시작된 뒤 지난 시간(elapsed, 초)으로 1초에 fps장씩 FANG_ORDER를 넘긴다.
 * 차례를 다 넘겼거나 여덟 장이 다 있지 않으면 null이고, 그때는 평소의 프레임으로 그린다. elapsed가 음수(칠 쪽으로 먼저 돌아서는 동안)이면 첫 장이다.
 */
export function fangIndex(elapsed: number, fps: number, count: number): number | null {
  if (count < FANG_FRAMES.length) return null;
  const step = Math.floor(Math.max(0, elapsed) * Math.max(0, fps));
  return step < FANG_ORDER.length ? FANG_ORDER[step] : null;
}

/** 독니 공격을 프레임으로 그릴지. 꼬리를 잘랐으면 걷기 프레임처럼 frames.cutTail이 켜져 있고 그 횟수의 자르는 선이 있을 때만 그린다. */
export function drawsFang(frames: GameConfig['frames'], { manualTail, cuts }: FrameUse): boolean {
  if (!frames.enabled || !frames.fang || manualTail) return false;
  return cuts === 0 || (frames.cutTail && cutLine(frames, cuts) !== null);
}

/** index번째 독니 공격 프레임에서 cuts번 자른 꼬리를 끊는 선. 자르지 않았으면 0이고, 그 횟수의 선이 없으면 null이다. */
export function fangCut(frames: GameConfig['frames'], index: number, cuts: number): FrameCut | null {
  if (cuts <= 0) return 0;
  const { cuts: lines } = fangFrame(index);
  if (!lines) return cutLine(frames, cuts);
  return cuts <= lines.length ? lines[cuts - 1] : null;
}

/** 독니 공격 프레임의 몸 안의 한 점(그림 px). 꼬리를 끊은 뒤에 남길 쪽이다. */
export function fangSeed(): Point {
  return { ...FANG_SEED };
}

function fangFrame(index: number): FangFrame {
  return FANG_FRAMES[Math.min(Math.max(0, index), FANG_FRAMES.length - 1)];
}

/**
 * 독니 공격 프레임을 놓는 자리. 걷기 프레임과 같은 축척(걷기 캔버스의 가로 walkWidth px가 frames.width m)으로 놓고,
 * 장마다 잰 발 줄이 땅에, frames.centerX 줄이 몸통 가운데에 온다. 걷기 프레임처럼 숙여 앞발과 뒷발을 같은 높이에 맞추되,
 * 숙이는 각은 장마다 다르다(FANG_FRAMES의 level). side는 무는 쪽이고, 그림은 오른쪽을 물 때의 모습이라 왼쪽을 물면 뒤집는다.
 */
export function placeFang(
  frames: GameConfig['frames'],
  canvas: { width: number; height: number },
  walkWidth: number,
  body: Point,
  standDistance: number,
  side: number,
  index: number,
  settle: Settle = LEVEL,
): FramePlace {
  const perPx = frames.width / walkWidth;
  const frame = fangFrame(index);
  const footY = frame.footY ?? frames.footY1 + FANG_PAD_TOP;
  const level = (frames.levelDeg + frame.level) * DEG * (side < 0 ? -1 : 1);
  return {
    x: body.x,
    y: body.y + standDistance + settle.offset,
    originX: frames.centerX / canvas.width,
    originY: footY / canvas.height,
    width: canvas.width * perPx,
    height: canvas.height * perPx,
    flip: side,
    rotation: level + settle.angle,
  };
}

// ---- 어느 움직임인지와, 그 움직임을 프레임으로 그릴지 ----

/** 그리는 쪽이 가르는 토리의 움직임. 설정값(config.frames)의 같은 이름이 그 움직임을 프레임으로 그릴지를 정한다. */
export type ToriMotion = 'pinned' | 'downed' | 'attack' | 'air' | 'walk' | 'idle';

export interface MotionInput {
  pinned: boolean;
  downed: boolean;
  /** 꼬리가 일하는 중인지(공격 동작, 노리기, 잡기, 자르려고 누르고 있기). 프레임에 그려진 꼬리로는 보여 줄 수 없는 때다. */
  tailBusy: boolean;
  grounded: boolean;
  /** 가로 빠르기(m/s). 방향은 보지 않는다. */
  speed: number;
}

/** 지금 토리의 움직임. 위에 적힌 것이 먼저다(깔린 채로는 걷지 않는다). */
export function motionOf({ pinned, downed, tailBusy, grounded, speed }: MotionInput, walkSpeed: number): ToriMotion {
  if (pinned) return 'pinned';
  if (downed) return 'downed';
  if (tailBusy) return 'attack';
  if (!grounded) return 'air';
  return speed > walkSpeed ? 'walk' : 'idle';
}

export interface FrameUse {
  /** 조작 방식이 꼬리를 직접 움직이는지(A 방식). 그 꼬리가 보여야 하므로 프레임을 쓰지 않는다. */
  manualTail: boolean;
  /** 잘라 낸 구간 수. 0이면 자르지 않은 꼬리다. */
  cuts: number;
}

/**
 * 이 움직임을 프레임으로 그릴지. 아니면 코드로 그린다. 꼬리를 잘랐으면 frames.cutTail이 켜져 있고
 * 그 횟수의 자르는 자리(frames.cutX1~3)가 있을 때만 프레임으로 그린다.
 */
export function drawsFrame(frames: GameConfig['frames'], motion: ToriMotion, { manualTail, cuts }: FrameUse): boolean {
  if (!frames.enabled || manualTail) return false;
  if (cuts > 0 && (!frames.cutTail || cutLine(frames, cuts) === null)) return false;
  return frames[motion];
}

/**
 * cuts번 자른 꼬리를 프레임에서 끊는 세로선(그림 px). 오른쪽을 보는 그림에서 이 선의 왼쪽(꼬리 끝 쪽)을 지운다.
 * 자르지 않았으면 0이고, 그 횟수의 자리가 없으면 null이다.
 */
export function cutLine(frames: GameConfig['frames'], cuts: number): number | null {
  if (cuts <= 0) return 0;
  const lines = [frames.cutX1, frames.cutX2, frames.cutX3];
  return cuts <= lines.length ? lines[cuts - 1] : null;
}

// ---- 몇 번째 장인지 ----

/** 걷는 동안에만 시간으로 넘어가는 프레임 번호. 멈추면 마지막에 보인 장에 머물고, 다시 걸으면 그 장에서 잇는다. */
export class FrameClock {
  /** 지금까지 넘긴 장 수(소수) */
  private progress = 0;

  /** dt초가 지났다. running일 때만 1초에 fps장씩 넘긴다. 걷는 빠르기는 보지 않는다(디자인 담당 지정). */
  advance(dt: number, running: boolean, fps: number): void {
    if (running) this.progress += Math.max(0, dt) * Math.max(0, fps);
  }

  /** count장 가운데 지금 보일 장(0부터) */
  index(count: number): number {
    return count > 0 ? Math.floor(this.progress) % count : 0;
  }
}

// ---- 어디에 얼마나 크게 놓는지 ----

/** 프레임 한 장을 놓는 자리와 크기. 길이는 m다. */
export interface FramePlace {
  /** 그림의 기준점이 놓이는 방 좌표. 기준점은 몸통 가운데 바로 아래의 땅이다. */
  x: number;
  y: number;
  /** 기준점이 그림 안에서 있는 자리(0~1) */
  originX: number;
  originY: number;
  /** 뒤집지 않은 그림의 크기 */
  width: number;
  height: number;
  /** 가로 배율. 1이면 그린 대로 오른쪽을 보고, -1이면 기준점을 축으로 뒤집혀 왼쪽을 본다. frames.fold를 켜면 돌아서는 동안 그 사이 값이 된다. */
  flip: number;
  /** 기준점을 축으로 돌리는 각(라디안). 화면에서 시계 방향(오른쪽이 내려가는 쪽)이 +다. 그림을 수평에 맞추는 각과 땅의 기울기를 더한 값이다. */
  rotation: number;
}

/** 땅에 붙이려고 판정 몸의 자리에서 더 옮기는 양. offset은 아래로 m, angle은 땅의 기울기(라디안, 오른쪽이 내려가면 +)다. */
export interface Settle {
  offset: number;
  angle: number;
}

const LEVEL: Settle = { offset: 0, angle: 0 };
const DEG = Math.PI / 180;

/** index번째 장의 발이 닿는 줄(그림 px). 다섯째 장부터는 넷째 장의 줄을 쓴다. */
export function footLine(frames: GameConfig['frames'], index: number): number {
  const lines = [frames.footY1, frames.footY2, frames.footY3, frames.footY4];
  return lines[Math.min(Math.max(0, index), lines.length - 1)];
}

/**
 * 프레임을 놓는 자리. index번째 장의 발 줄이 몸통 가운데에서 standDistance 아래(서 있을 때의 땅)에 오고, centerX 줄이 몸통 가운데에 온다.
 * 그림은 frames.levelDeg만큼 숙여 디딘 앞발과 뒷발이 같은 높이에 오게 하고, settle이 있으면 땅의 기울기만큼 더 돌리고 땅까지 옮긴다.
 * body는 판정하는 몸의 자리다. 보이는 몸통(걸음에 맞춰 오르내리고 착지하면 눌린다)을 따르지 않는 것은,
 * 그 움직임이 프레임에 이미 그려져 있고 발이 땅에서 떨어지지 않아야 해서다. 공중에서는 settle이 0이 되어 몸을 따라간다.
 */
export function placeFrame(
  frames: GameConfig['frames'],
  canvas: { width: number; height: number },
  body: Point,
  standDistance: number,
  flip: number,
  index = 0,
  settle: Settle = LEVEL,
): FramePlace {
  const perPx = frames.width / canvas.width;
  // 뒤집힌 그림은 숙이는 쪽도 반대다(코가 왼쪽에 있다)
  const level = frames.levelDeg * DEG * (flip < 0 ? -1 : 1);
  return {
    x: body.x,
    y: body.y + standDistance + settle.offset,
    originX: frames.centerX / canvas.width,
    originY: footLine(frames, index) / canvas.height,
    width: frames.width,
    height: canvas.height * perPx,
    flip,
    rotation: level + settle.angle,
  };
}

/** 땅 아래로 쏘는 레이. (x, y)에서 아래로 maxDistance 안의 땅의 y를 돌려주고, 없으면 null이다(Simulation.groundUnderTori). */
export type GroundProbe = (x: number, y: number, maxDistance: number) => number | null;

/** 몸통 가운데 x에서 프레임의 발 선이 놓일 땅의 높이(y, m)와 기울기(angle, 라디안, 오른쪽이 내려가면 +) */
export interface Footing {
  y: number;
  angle: number;
}

/** 땅을 재는 레이를 몸통 가운데보다 이만큼(m) 위에서 쏜다. 오르막 쪽 발 아래의 땅이 몸통 가운데보다 높을 수 있어서다. */
const PROBE_ABOVE = 0.15;
/** 서 있을 때의 땅보다 이만큼(m) 아래까지 잰다. 50도 내리막에서 앞발 자리(0.34m 앞) 아래의 땅까지 닿는 길이다. */
const PROBE_BELOW = 0.45;

/**
 * 뒷발, 몸통 가운데, 앞발 자리 아래의 땅을 재서 프레임의 발 선을 정한다. 발 선은 뒷발과 앞발 아래의 땅을 잇는 선이고,
 * 볼록한 꼭짓점(언덕 마루)에서 그 선이 몸통 가운데 아래의 땅보다 낮으면 땅 위로 올린다. 그림이 땅에 파묻히지 않게 하려는 것이다.
 * 재진 땅이 maxSlopeDeg보다 가파르게 기울면 턱이나 낭떠러지로 보고 그 자리를 빼고 잰다. 아무 땅도 없으면 null이다.
 * facing이 음수면 그림이 왼쪽을 봐서 앞발 자리도 왼쪽이다.
 */
export function measureFooting(
  frames: GameConfig['frames'],
  canvas: { width: number; height: number },
  body: Point,
  standDistance: number,
  facing: number,
  probe: GroundProbe,
): Footing | null {
  const perPx = frames.width / canvas.width;
  const side = facing < 0 ? -1 : 1;
  const top = body.y - PROBE_ABOVE;
  const reach = PROBE_ABOVE + standDistance + PROBE_BELOW;
  const at = (px: number): Point | null => {
    const x = body.x + side * (px - frames.centerX) * perPx;
    const y = probe(x, top, reach);
    // 레이가 땅 속에서 시작하면 거리 0으로 맞는다. 머리 위의 판 속이라 발 아래의 땅이 아니다.
    return y === null || y <= top + 1e-6 ? null : { x, y };
  };
  const center = at(frames.centerX);
  const steep = Math.tan(Math.min(89, Math.max(0, frames.maxSlopeDeg)) * DEG);
  const reference = center?.y ?? body.y + standDistance;
  const near = (point: Point | null): Point | null =>
    point && Math.abs(point.y - reference) <= Math.abs(point.x - body.x) * steep + 0.02 ? point : null;
  const feet = [near(at(frames.backFootX)), near(at(frames.frontFootX))].filter((point): point is Point => point !== null);
  const line = feet.length === 2 ? feet : center && feet.length === 1 ? [feet[0], center] : null;
  if (!line || Math.abs(line[1].x - line[0].x) < 1e-6) return center ? { y: center.y, angle: 0 } : null;
  const [a, b] = line[0].x < line[1].x ? line : [line[1], line[0]];
  const slope = (b.y - a.y) / (b.x - a.x);
  const y = a.y + (body.x - a.x) * slope;
  return { y: center ? Math.min(y, center.y) : y, angle: Math.atan(slope) };
}

/**
 * 땅에 붙이는 양(Settle)을 부드럽게 옮긴다. 기울기는 2차 추종(slopeHz)으로 따라가 꺾은선의 꼭짓점에서 튀지 않는다.
 * 땅에 있는지 공중인지가 바뀌면 땅까지 옮기는 높이는 landSeconds, 기울기는 tiltSeconds 동안 최소 저크 곡선으로 옮겨 가,
 * 뛰고 내려앉는 순간에도 그림이 튀지 않는다(known-issues 33번). 높이는 공중에서 판정 몸을 따르고, 땅에서는 따라가지 않고 그대로 쓴다.
 * 비탈을 걷는 동안 높이를 늦게 따라가면 발이 뜨거나 땅에 묻힌다.
 */
export class FrameSettle {
  private readonly angle = new Follow();
  private readonly lift = new Glide(0);
  private readonly tilt = new Glide(0);
  private offset = 0;
  private started = false;

  /**
   * dt초가 지났다. footing은 지금 잰 땅이고(없으면 null), grounded는 판정 몸이 땅에 있는지다.
   * bodyGround는 판정 몸을 따를 때의 발 선 높이(body.y + standDistance)다.
   */
  update(dt: number, frames: GameConfig['frames'], footing: Footing | null, grounded: boolean, bodyGround: number): Settle {
    const on = frames.slope && grounded && footing !== null;
    // 높이와 기울기는 땅에 있을 때만 새로 잰다. 뛰어오른 뒤에는 마지막 값을 줄여 가며 판정 몸을 따른다.
    if (on) this.offset = footing.y - bodyGround;
    if (!this.started) {
      this.started = true;
      this.angle.reset(on ? footing.angle : 0);
      this.lift.reset(on ? 1 : 0);
      this.tilt.reset(on ? 1 : 0);
    } else if (dt > 0) {
      // 공중에서 다 수평이 된 뒤 내려앉으면 그 땅의 기울기에서 시작한다. 예전 땅의 기울기에서 출발하지 않게 한다.
      if (on && this.tilt.value <= 0) this.angle.reset(footing.angle);
      else if (on) this.angle.update(dt, footing.angle, { hz: frames.slopeHz, damping: 1, response: 0 });
      this.lift.update(dt, on ? 1 : 0, frames.landSeconds);
      this.tilt.update(dt, on ? 1 : 0, frames.tiltSeconds);
    }
    const weight = (glide: Glide) => Math.min(1, Math.max(0, glide.value));
    return { offset: weight(this.lift) * this.offset, angle: weight(this.tilt) * this.angle.value };
  }
}

// ---- 화면에 올리기 ----

/** 원본 키와 자른 자리 → 지금 쓰는 줄인 사본의 키. 사본은 방을 옮겨도 다시 만들지 않는다. */
const COPIES = new Map<string, string>();

/**
 * 원본을 width×height로 줄여 그린다. 한 번에 절반 넘게 줄이면 브라우저의 보간이 원본 픽셀을 건너뛰어 윤곽이 거칠어지므로,
 * 절반씩 줄여 가다가 마지막에 남은 만큼만 줄인다.
 */
function drawReduced(ctx: CanvasRenderingContext2D, source: HTMLImageElement | HTMLCanvasElement, width: number, height: number): void {
  let current: HTMLImageElement | HTMLCanvasElement = source;
  let [cw, ch] = [source.width, source.height];
  while (cw >= width * 2 && ch >= height * 2) {
    const half = document.createElement('canvas');
    half.width = Math.ceil(cw / 2);
    half.height = Math.ceil(ch / 2);
    const halfCtx = half.getContext('2d');
    if (!halfCtx) break;
    halfCtx.imageSmoothingEnabled = true;
    halfCtx.imageSmoothingQuality = 'high';
    halfCtx.drawImage(current, 0, 0, cw, ch, 0, 0, half.width, half.height);
    current = half;
    [cw, ch] = [half.width, half.height];
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(current, 0, 0, cw, ch, 0, 0, width, height);
}

/** 불러온 그림의 원본. 불러오지 못했으면 null이다. */
function sourceOf(scene: Phaser.Scene, key: string): HTMLImageElement | HTMLCanvasElement | null {
  if (!scene.textures.exists(key)) return null;
  const source = scene.textures.get(key).getSourceImage();
  return source instanceof HTMLImageElement || source instanceof HTMLCanvasElement ? source : null;
}

/** 다각형으로 끊는 자리(frameCut.ts의 CutArea)와 끊은 뒤의 꼬리 끝. 1타 프레임이 쓴다(ATTACK1_CUTS). */
export interface AreaCut extends CutArea {
  tip: FrameTailTip;
}

/**
 * 프레임에서 꼬리를 끊는 자리. 숫자는 세로선의 x(그림 px)이고 0이면 끊지 않는다. 독니 공격 프레임은 돌린 선을 쓰고(frameCut.ts의 CutLine),
 * 1타 프레임은 다각형을 쓴다(AreaCut).
 */
export type FrameCut = number | CutLine | AreaCut;

/** 끊는 자리를 사본의 이름에 붙일 글. 끊지 않으면 null이다. */
function cutKey(cut: FrameCut): string | null {
  if (typeof cut === 'number') return cut > 0 ? `${cut}` : null;
  if ('area' in cut) return `area:${cut.area.map(({ x, y }) => `${x},${y}`).join(';')}`;
  return `${cut.x},${cut.y ?? 0},${cut.deg ?? 0}`;
}

/** 원본에서 끊는 선의 꼬리 끝 쪽으로 떨어져 나간 꼬리를 지운 그림. 원본 키와 선마다 한 번만 만든다. */
const CUT_SOURCES = new Map<string, HTMLCanvasElement | null>();

function cutSource(source: HTMLImageElement | HTMLCanvasElement, key: string, cut: FrameCut, seed: Point): HTMLCanvasElement | null {
  const cacheKey = `${key}#${cutKey(cut)}`;
  if (CUT_SOURCES.has(cacheKey)) return CUT_SOURCES.get(cacheKey) ?? null;
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let result: HTMLCanvasElement | null = null;
  if (ctx) {
    ctx.drawImage(source, 0, 0);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const alpha = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0; i < alpha.length; i += 1) alpha[i] = image.data[i * 4 + 3];
    const erase = cutAway(alpha, canvas.width, canvas.height, cut, seed);
    for (let i = 0; i < erase.length; i += 1) if (erase[i]) image.data[i * 4 + 3] = 0;
    ctx.putImageData(image, 0, 0);
    // 읽어 둔 픽셀로 끊긴 꼬리 끝까지 함께 잰다. 그림을 다시 읽지 않는다
    TIPS.set(cacheKey, tipIn(image));
    result = canvas;
  }
  CUT_SOURCES.set(cacheKey, result);
  return result;
}

/** 그림 속 꼬리 끝과, 그 끝에서 꼬리를 따라 조금 들어간 점(그림 px). 끝의 방향을 잰다. */
export interface FrameTailTip {
  tip: Point;
  back: Point;
}

/** 꼬리 끝에서 방향을 잴 점까지의 가로 거리(그림 px). 원본 868px에서 꼬리 끝의 굽은 부분(약 40px)이 들어가는 폭이다. */
const TIP_BACK_PX = 40;
const TIPS = new Map<string, FrameTailTip | null>();

/**
 * 그림 속 꼬리 끝. 걷기 프레임은 오른쪽을 보고 꼬리가 왼쪽 끝까지 뻗어 있어서, 불투명한 가장 왼쪽 세로줄의 가운데가 꼬리 끝이다.
 * 꼬리를 끊은 그림이면 끊긴 자리가 가장 왼쪽이 된다. 원본 키와 끊은 자리마다 한 번만 잰다.
 */
function tailTipOf(source: HTMLImageElement | HTMLCanvasElement, cacheKey: string): FrameTailTip | null {
  if (TIPS.has(cacheKey)) return TIPS.get(cacheKey) ?? null;
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let result: FrameTailTip | null = null;
  if (ctx) {
    ctx.drawImage(source, 0, 0);
    result = tipIn(ctx.getImageData(0, 0, canvas.width, canvas.height));
  }
  TIPS.set(cacheKey, result);
  return result;
}

/** 그림의 픽셀에서 가장 왼쪽에 있는 불투명한 세로줄의 가운데(꼬리 끝)와, 거기서 조금 들어간 점 */
function tipIn({ data, width, height }: ImageData): FrameTailTip | null {
  const middle = (x: number): number | null => {
    let sum = 0;
    let count = 0;
    for (let y = 0; y < height; y += 1) {
      if (data[(y * width + x) * 4 + 3] > 128) {
        sum += y;
        count += 1;
      }
    }
    return count > 0 ? sum / count : null;
  };
  for (let x = 0; x < width; x += 1) {
    const y = middle(x);
    if (y === null) continue;
    const backX = Math.min(width - 1, x + TIP_BACK_PX);
    return { tip: { x, y }, back: { x: backX, y: middle(backX) ?? y } };
  }
  return null;
}

/**
 * key 그림을 width×height로 줄인 사본의 키. cut이 0보다 크면 그 세로선에서 꼬리를 끊은 그림을 줄인다.
 * 같은 사본이 있으면 그것을 쓰고, 크기나 자른 자리가 바뀌었으면 예전 사본을 지운다.
 */
function reducedCopy(scene: Phaser.Scene, key: string, width: number, height: number, cut: FrameCut, seed: Point): string | null {
  const cutName = cutKey(cut);
  const copyKey = cutName ? `${key}#${cutName}@${width}x${height}` : `${key}@${width}x${height}`;
  if (scene.textures.exists(copyKey)) return copyKey;
  const original = sourceOf(scene, key);
  const source = original && cutName ? cutSource(original, key, cut, seed) : original;
  const texture = source ? scene.textures.createCanvas(copyKey, width, height) : null;
  if (!source || !texture) return null;
  drawReduced(texture.context, source, width, height);
  texture.refresh();
  const slot = `${key}#${cutName ?? 0}`;
  const old = COPIES.get(slot);
  if (old && old !== copyKey && scene.textures.exists(old)) scene.textures.remove(old);
  COPIES.set(slot, copyKey);
  return copyKey;
}

/** 화면에 놓일 크기(m)의 detail배로 줄인 사본의 크기(px). 사본은 원본보다 크게 만들지 않는다 */
function copySize(source: { width: number; height: number }, place: { width: number; height: number }, detail: number): [number, number] {
  const fit = (most: number, meters: number): number => Math.max(1, Math.min(most, Math.round(toPx(meters) * Math.max(1, detail))));
  return [fit(source.width, place.width), fit(source.height, place.height)];
}

/** 화면에 놓인 그림 한 장. 잔상이 같은 장을 다시 놓을 때 쓴다(view/toriFilm.ts) */
export interface FrameShot {
  /** 원본 프레임의 키와, 꼬리를 끊은 자리, 끊은 뒤에 남길 몸 안의 한 점 */
  key: string;
  cut: FrameCut;
  seed: Point;
  place: FramePlace;
}

/**
 * 잔상이 쓰는 줄인 사본의 키. 프레임마다 처음 놓인 크기로 한 번만 만들어 남겨 둔다. reducedCopy의 사본은 대시로 늘어난 크기가 나올 때마다
 * 앞의 것을 지우므로(COPIES) 잔상이 같이 쓰면 그림이 사라진다. 원본이 없으면 null이다.
 */
export function shotTexture(scene: Phaser.Scene, { key, cut, seed, place }: FrameShot, detail: number): string | null {
  const cutName = cutKey(cut);
  const copyKey = `shot:${key}#${cutName ?? 0}`;
  if (scene.textures.exists(copyKey)) return copyKey;
  const original = sourceOf(scene, key);
  const source = original && cutName ? cutSource(original, key, cut, seed) : original;
  if (!source) return null;
  const [width, height] = copySize(source, place, detail);
  const texture = scene.textures.createCanvas(copyKey, width, height);
  if (!texture) return null;
  drawReduced(texture.context, source, width, height);
  texture.refresh();
  return copyKey;
}

/**
 * 한 움직임(걷기나 1타)의 프레임을 보여 주는 그림 하나. 원본(걷기 868×425px)은 화면에 놓이는 크기(약 157×77px)보다 다섯 배쯤 커서,
 * 그대로 줄여 그리면 손그림의 결이 자글거린다. 그래서 원본은 그대로 두고, 화면에 놓일 크기의 detail배로 줄인 사본을 만들어 그 사본을 그린다.
 * detail은 코드로 그리는 토리의 캔버스와 같은 값(look.detail)이다.
 */
export class FrameSprite {
  private readonly scene: Phaser.Scene;
  private readonly depth: number;
  /** 불러온 프레임의 키(번호 순서). 불러오지 못한 장은 빠진다. */
  private readonly keys: readonly string[];
  /** 장마다 재 둔 꼬리 끝(1타). 없으면 그림에서 잰다(걷기, tailTipOf). */
  private readonly tips: readonly FrameTailTip[] | null;
  /** 끊지 않은 그림에서만 쓰는 재 둔 꼬리 끝(독니 공격, FANG_TIPS). null인 장은 그림에서 잰다. */
  private readonly wholeTips: readonly (FrameTailTip | null)[];
  private image: Phaser.GameObjects.Image | null = null;
  /** 장마다 잰 꼬리 가시(FRAME_SPINES) */
  private readonly spineSet: readonly (readonly FrameSpine[])[];
  /** 마지막으로 놓은 장의 꼬리 끝(그림 px)과 놓은 자리. 숨기면 null이다. */
  private shown: { tip: FrameTailTip; place: FramePlace; canvas: { width: number; height: number } } | null = null;
  /** 마지막으로 놓은 장의 번호와 놓은 자리. 숨기면 null이다. */
  private placed: { index: number; place: FramePlace; canvas: { width: number; height: number } } | null = null;
  /** 지금 화면에 놓인 그림. 숨기면 null이다 */
  shot: FrameShot | null = null;

  constructor(scene: Phaser.Scene, depth: number, set: FrameSet = 'walk') {
    this.scene = scene;
    this.depth = depth;
    // 불러오지 못한 장이 있으면 남은 장의 번호와 재 둔 꼬리 끝이나 자르는 선이 어긋나므로, 1타와 독니 공격은 장이 다 있을 때만 쓴다
    const all = SETS[set].map(({ key }) => key);
    const loaded = all.filter((key) => sourceOf(scene, key) !== null);
    this.tips = set === 'attack1' ? ATTACK1_TIPS : null;
    this.wholeTips = set === 'fang' ? FANG_TIPS : [];
    this.spineSet = FRAME_SPINES[set];
    this.keys = set !== 'walk' && loaded.length < all.length ? [] : loaded;
  }

  /** 프레임의 장 수. 0이면 프레임 없이 코드로 그린다. */
  get count(): number {
    return this.keys.length;
  }

  /** 캔버스의 크기(그림 px). 첫 장의 것이고, 한 움직임의 프레임은 모두 같은 크기로 본다. 프레임이 없으면 null이다. */
  get canvas(): { width: number; height: number } | null {
    const source = this.keys.length > 0 ? sourceOf(this.scene, this.keys[0]) : null;
    return source ? { width: source.width, height: source.height } : null;
  }

  /**
   * index번째 장을 place에 놓는다. cut이 0이 아니면 그 자리(그림 px)에서 꼬리를 끊은 그림을 쓴다(cutLine, fangCut, strikeCut).
   * seed는 끊은 뒤에도 남길 몸 안의 한 점(그림 px)이다.
   */
  draw(index: number, place: FramePlace, detail: number, cut: FrameCut = 0, seed: Point = { x: 0, y: 0 }): void {
    const key = this.keys[index % Math.max(1, this.keys.length)];
    const source = key ? sourceOf(this.scene, key) : null;
    if (!key || !source) {
      this.hide();
      return;
    }
    const whole = cutKey(cut) === null ? (this.wholeTips[index] ?? null) : null;
    const tip = this.tips ? this.fixedTip(index, cut) : (whole ?? this.measuredTip(source, key, cut, seed));
    this.shown = tip ? { tip, place, canvas: { width: source.width, height: source.height } } : null;
    this.placed = { index: index % Math.max(1, this.keys.length), place, canvas: { width: source.width, height: source.height } };
    // 돌아서며 접히는 동안에도 크기는 같다(flip은 화면에 놓을 때만 곱한다).
    const [width, height] = copySize(source, place, detail);
    const copy = reducedCopy(this.scene, key, width, height, cut, seed);
    if (!copy) {
      this.hide();
      return;
    }
    if (!this.image) this.image = this.scene.add.image(0, 0, copy).setDepth(this.depth);
    else if (this.image.texture.key !== copy) this.image.setTexture(copy);
    // 가로 배율이 음수면 기준점을 축으로 뒤집힌다(setFlipX는 그림의 가운데를 축으로 뒤집어 기준점이 옮겨진다)
    this.image
      .setOrigin(place.originX, place.originY)
      .setPosition(toPx(place.x), toPx(place.y))
      .setScale((toPx(place.width) / width) * place.flip, toPx(place.height) / height)
      .setRotation(place.rotation)
      .setVisible(true);
    this.shot = { key, cut, seed, place };
  }

  /**
   * index번째 장에서 꼬리를 끊은 그림과, 그것을 화면에 놓일 크기로 줄인 사본을 미리 만들어 둔다. perPx는 그림 1px의 크기(m)다.
   * 만들었으면 true, 이미 있거나 만들 것이 없으면 false다. 한 프레임(16ms)보다 오래 걸려서 게임이 흐르는 동안 만들면 화면이 끊긴다(ToriView.prepareCuts).
   */
  prepare(index: number, cut: FrameCut | null, seed: Point, perPx: number, detail: number): boolean {
    const name = cut === null ? null : cutKey(cut);
    const key = this.keys[index];
    const source = name && key ? sourceOf(this.scene, key) : null;
    if (cut === null || !source || CUT_SOURCES.has(`${key}#${name}`)) return false;
    const [width, height] = copySize(source, { width: source.width * perPx, height: source.height * perPx }, detail);
    reducedCopy(this.scene, key, width, height, cut, seed);
    return true;
  }

  hide(): void {
    this.image?.setVisible(false);
    this.shown = null;
    this.placed = null;
    this.shot = null;
  }

  /**
   * 화면에 놓인 장의 꼬리 가시 셋(방 좌표와 반지름, m). 몸 쪽부터 꼬리 끝 쪽 차례다. 그림이 숨어 있으면 null이고, 가시가 보이지 않는 장이면 빈 목록이다.
   */
  spines(): { x: number; y: number; r: number }[] | null {
    if (!this.placed) return null;
    const { index, place, canvas } = this.placed;
    const toRoom = frameToRoom(place, canvas);
    const perPx = place.width / canvas.width;
    return (this.spineSet[index] ?? []).map((spine) => ({ ...toRoom(spine), r: spine.r * perPx }));
  }

  /**
   * 하얗게 칠하거나(on) 칠을 지운다. fill과 normal은 Phaser.TintModes의 채우기와 곱하기 값이다.
   * 땅의 위험에 맞아 다시 선 토리를 번쩍일 때 쓴다(새 계획 6.1, view/toriView.ts).
   */
  whiten(on: boolean, fill: number, normal: number): void {
    if (!this.image) return;
    if (on) this.image.setTint(0xffffff).setTintMode(fill);
    else this.image.clearTint().setTintMode(normal);
  }

  /** 그림 전체의 투명도(0~1). 맞은 뒤 다시 맞지 않는 동안 깜빡일 때 쓴다(sim/hurt.ts) */
  setAlpha(alpha: number): void {
    this.image?.setAlpha(alpha);
  }

  /** 재 둔 꼬리 끝(1타). 다각형으로 끊었으면 끊긴 끝이다(ATTACK1_CUTS). 없으면 무기는 계산한 꼬리 끝에 붙는다(guardView.ts). */
  private fixedTip(index: number, cut: FrameCut): FrameTailTip | null {
    if (!this.tips) return null;
    if (cutKey(cut) === null) return this.tips[index % Math.max(1, this.keys.length)] ?? null;
    return typeof cut === 'object' && 'area' in cut ? cut.tip : null;
  }

  /** 그림에서 잰 꼬리 끝(걷기). 꼬리를 끊은 그림이면 끊긴 자리다. */
  private measuredTip(source: HTMLImageElement | HTMLCanvasElement, key: string, cut: FrameCut, seed: Point): FrameTailTip | null {
    const cutName = cutKey(cut);
    const tipSource = cutName ? cutSource(source, key, cut, seed) : source;
    return tipSource ? tailTipOf(tipSource, `${key}#${cutName ?? 0}`) : null;
  }

  /**
   * 화면에 놓인 장의 꼬리 끝과 그 끝에서 꼬리를 따라 들어간 점(방 좌표, m). 그림이 숨어 있으면 null이다.
   * 그림 px를 기준점에서 잰 거리로 바꾸고, 뒤집기(flip)와 돌림(rotation)을 draw와 같은 순서로 곱한다.
   */
  tailTip(): { tip: Point; back: Point } | null {
    if (!this.shown) return null;
    const { tip, place, canvas } = this.shown;
    const toRoom = frameToRoom(place, canvas);
    return { tip: toRoom(tip.tip), back: toRoom(tip.back) };
  }

  /** 줄인 사본은 남겨 둔다. 방을 옮겨 그림을 다시 만들 때 그대로 쓴다. */
  destroy(): void {
    this.image?.destroy();
    this.image = null;
  }
}

/** 놓인 자리(place)에서 그림 px를 방 좌표로 바꾸는 함수. 기준점에서 잰 거리에 뒤집기(flip)와 돌림(rotation)을 FrameSprite.draw와 같은 순서로 곱한다. */
function frameToRoom(place: FramePlace, canvas: { width: number; height: number }): (point: Point) => Point {
  const [cos, sin] = [Math.cos(place.rotation), Math.sin(place.rotation)];
  return ({ x, y }) => {
    const dx = (x / canvas.width - place.originX) * place.width * place.flip;
    const dy = (y / canvas.height - place.originY) * place.height;
    return { x: place.x + dx * cos - dy * sin, y: place.y + dx * sin + dy * cos };
  };
}
