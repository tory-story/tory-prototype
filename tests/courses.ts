import type { DuelData, Point, RoomData, SceneData, Surface, TalkerData, TerrainData } from '../src/rooms/rooms';

/**
 * 예전 시험용 방 1과 3의 땅을 테스트에만 남긴 것. 게임의 방 1~3은 2026-12-05에 사용자가 지우기로 했고(물리 엔진을 시험하던 방),
 * 지금도 쓰는 동작(걷기, 대화하는 인물과 문, 저장 지점과 회귀)을 그 방에서 검사하던 테스트가 이 땅으로 옮겨 왔다. 좌표는 그 방 그대로라 바닥 윗면이 y = 6이다.
 * 가지, 상자, 물건은 기획서에 없는 기능(매달리기, 들기)의 것이라 옮기지 않았다.
 */

const FLOOR_Y = 6;
const FLOOR_BOTTOM_Y = 7;
const WALL_HEIGHT = 12;

const at = (x: number, h: number): Point => ({ x, y: FLOOR_Y - h });

function ground(x0: number, x1: number, h0 = 0, h1 = h0, surface: Surface = 'normal'): TerrainData {
  return { points: [at(x0, h0), at(x1, h1), { x: x1, y: FLOOR_BOTTOM_Y }, { x: x0, y: FLOOR_BOTTOM_Y }], surface };
}

function platform(x0: number, x1: number, h: number, thickness: number): TerrainData {
  return { points: [at(x0, h), at(x1, h), at(x1, h - thickness), at(x0, h - thickness)], surface: 'normal' };
}

function stairs(x0: number, h0: number, count: number, run: number, rise: number): TerrainData[] {
  return Array.from({ length: count }, (_, i) => ground(x0 + i * run, x0 + (i + 1) * run, h0 + i * rise));
}

const wall = (x0: number, x1: number): TerrainData => ground(x0, x1, WALL_HEIGHT);

const EMPTY = { boxes: [], branches: [], talkers: [], duels: [], events: [], npcs: [], decor: [] };

/** 예전 방 1: 왼쪽부터 평지, 오르막과 내리막, 낮은 턱, 계단, 좁은 발판, 미끄러운 바닥, 끝 벽 순서다. */
export const MOVE_COURSE: RoomData = {
  ...EMPTY,
  number: 1,
  bounds: { left: -0.5, top: -3, right: 57.5, bottom: FLOOR_BOTTOM_Y },
  spawn: at(2, 0.5),
  terrain: [
    wall(-1.5, 0),
    ground(0, 11),
    ground(11, 15, 0, 1.2),
    ground(15, 17, 1.2),
    ground(17, 20, 1.2, 0),
    ground(20, 23),
    ground(23, 25, 0.2),
    ground(25, 28),
    ...stairs(28, 0.2, 6, 0.4, 0.2),
    ground(30.4, 32.4, 1.2),
    ...stairs(32.4, 1, 5, 0.48, -0.2),
    ground(34.8, 46),
    platform(37, 37.8, 1.1, 0.15),
    platform(39.2, 39.8, 1.4, 0.15),
    platform(41.2, 41.7, 1.4, 0.15),
    platform(43.1, 43.9, 1.1, 0.15),
    ground(46, 54, 0, 0, 'slippery'),
    ground(54, 57),
    wall(57, 58.5),
  ],
};

/** 예전 방 3의 기록관 자리에 선 대화하는 인물과 문. 말을 걸어야 문이 열리고, 말을 걸어도 저장하지 않는다. 대사는 두 줄짜리(#2의 것)를 빌려 쓴다. */
const TALKER: TalkerData = {
  id: 'gate-1',
  role: 'boss',
  ...at(5.5, 0),
  lines: 'scene-2-boss',
  door: { ...at(6.7, 0), width: 0.3, height: 2.8 },
};

/** 인물의 1.1m 왼쪽. 여기에 서면 말을 걸 수 있다(몸통 중심). */
export const NEAR_TALKER: Point = at(4.4, 0.5);

/**
 * 장면 셋. #1은 처음 자리이고 저장하지 않는다. #2와 #3은 문 오른쪽의 저장 지점이다. 저장하는 띠는 바닥에서 위로 4m다.
 * #3은 왼쪽을 보고 서게 해, 회귀한 뒤 보는 쪽이 장면을 따르는지 본다.
 */
const SCENES: readonly SceneData[] = [
  { number: 1, pictures: [], entry: { ...at(2, 0), facing: 1 }, arrivalRewinds: 0 },
  { number: 2, pictures: [], entry: { ...at(8.75, 0), facing: 1 }, save: { ...at(8, 4), width: 1.5, height: 4.5 }, arrivalRewinds: 0 },
  { number: 3, pictures: [], entry: { ...at(11.25, 0), facing: -1 }, save: { ...at(10.5, 4), width: 1.5, height: 4.5 }, arrivalRewinds: 1 },
];

const DUEL: DuelData = {
  id: 'duel-1',
  left: 19,
  right: 32,
  floorY: FLOOR_Y,
  startX: 22,
  opponent: 'opponent-1',
  opponentX: 29,
  numbers: ['번호 1', '번호 2'],
};

/** 예전 방 3: 왼쪽부터 대화하는 인물과 문, 저장 지점 둘, 짧은 길, 결투장 순서다. 방 번호도 그대로 3이다. */
export const TALKER_COURSE: RoomData = {
  ...EMPTY,
  number: 3,
  bounds: { left: -0.5, top: -3, right: 33.5, bottom: FLOOR_BOTTOM_Y },
  spawn: at(2, 0.5),
  terrain: [wall(-1.5, 0), ground(0, 13), ground(13, 15.6, -0.5), ground(15.6, 33), wall(33, 34.5)],
  talkers: [TALKER],
  duels: [DUEL],
  scenes: SCENES,
};
