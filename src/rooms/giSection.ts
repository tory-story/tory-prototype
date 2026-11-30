import type { BackdropData, ExitData, Point, RoomData, TerrainData } from './rooms';

/**
 * 기 구간(방 5, PLAN 9.1, 10절 묶음 가-1). 디자인 담당이 피그마에 그린 맵의 주 경로다. 마을 2장, 가운데 복도 3장,
 * 발판이 그려진 세로 통로 1장, 위층 복도 2장, 첫 결투장 1장을 피그마에 놓인 자리 그대로 놓는다.
 *
 * 이 파일의 숫자는 모두 피그마 좌표(px)이고, 방 좌표는 그것을 150으로 나눈 값이다(피그마 150px이 1m). 피그마도 물리도
 * y가 아래로 커지므로 부호는 그대로다. 바닥 선은 그림에서 잰 값이다(밝은 배경에서 어두운 땅으로 바뀌는 줄, 어긋남 15px 이하).
 * 세로 통로의 발판은 디자인 담당이 그린 둘(피그마 159:68, 159:67)을 쓰고 그 사이를 더 놓은 발판으로 잇는다(PLAN 9.1).
 * 꼬리를 거는 걸이는 기획서에 없어서 두지 않는다. 결투, 기록관, 친구 NPC, 자리 번호는 묶음 가-2에서 붙인다.
 */

/** 피그마 150px이 1m다 */
const FIGMA_PER_M = 150;
const m = (px: number): number => px / FIGMA_PER_M;
const at = (x: number, y: number): Point => ({ x: m(x), y: m(y) });

/** 그림을 피그마 자리 그대로 놓는다. file은 src/assets/backdrops/의 파일 이름(확장자 뺌)이다. */
function picture(file: string, x: number, y: number, width: number, height: number): BackdropData {
  return { file, x: m(x), y: m(y), width: m(width), height: m(height) };
}

/**
 * 그림의 순서는 피그마의 층 순서다. 뒤에 적은 그림이 위에 그려진다(마을 둘째 장이 첫째 장의 오른쪽 47px을 덮는다).
 * 세로 통로 그림에는 디자인 담당이 통로 위에 따로 얹은 발판 그림 넷(159:67~159:70)과 위층 왼쪽 방의 턱 조각(159:74)을 겹쳐 넣었다.
 */
const BACKDROPS: readonly BackdropData[] = [
  picture('gi-village-1', -7939, 782, 3145, 1080),
  picture('gi-village-2', -4841, 78, 3187, 1784),
  picture('gi-hall-1', -1654, -268, 2896, 1241),
  picture('gi-hall-2', 1242, -268, 2896, 1241),
  picture('gi-hall-3', 5076, -473, 3383, 1450),
  picture('gi-shaft', 6002, -3225, 1634, 2752),
  picture('gi-upper-1', 7636, -3225, 3386, 1451),
  picture('gi-upper-2', 11022, -3225, 3385, 1451),
  picture('gi-arena', 14407, -2841, 3372, 1445),
];

/** 땅이 그림에 그려져 있는지. 그려진 땅은 배경 그림을 깔 때 따로 칠하지 않는다. */
type Drawn = 'picture' | 'added';

/** 꺾은선 바닥. 이웃한 두 점마다 아래로 bottom까지 채운 볼록 사각형 하나를 만든다. */
function floor(points: readonly (readonly [number, number])[], bottom: number, drawn: Drawn): TerrainData[] {
  return points.slice(1).map(([x1, y1], i) => {
    const [x0, y0] = points[i];
    return { points: [at(x0, y0), at(x1, y1), at(x1, bottom), at(x0, bottom)], surface: 'normal', ...look(drawn) };
  });
}

/** 네모 하나. 발판, 벽, 블록에 쓴다. */
function block(left: number, right: number, top: number, bottom: number, drawn: Drawn): TerrainData {
  return { points: [at(left, top), at(right, top), at(right, bottom), at(left, bottom)], surface: 'normal', ...look(drawn) };
}

const look = (drawn: Drawn): Pick<TerrainData, 'look'> => (drawn === 'picture' ? { look: 'picture' } : {});

/** 더 놓은 발판의 두께(피그마 px). 0.2m. 두꺼우면 바로 위 발판까지의 머리 위 여유가 줄어 뛰는 자리의 폭이 좁아진다. */
const RUNG = 30;

/**
 * 세로 통로의 사다리. 두 줄(왼쪽 L, 오른쪽 R)을 번갈아 오른다. 가로 틈은 210px(1.4m), 높이 차는 127~149px(0.85~0.99m)다.
 * 새 몸으로 재 보니 이 치수에서 도약 자리를 1.0m 폭 안 어디서 뛰어도 오르고, 두 칸 위 발판에 머리가 걸리지 않는다
 * (2026-11-30 측정, PLAN 9.2). 등이 달린 방의 긴 발판(그림, 위 끝 206)이 L 줄의 첫 칸이다.
 */
const L = { left: 6566, right: 6926 };
const R = { left: 7136, right: 7496 };
/** 긴 발판(그림)에서 L12까지 12칸을 같은 높이 차로 나눈 위 끝 */
const LADDER_TOPS = [79, -48, -176, -303, -430, -557, -684, -812, -939, -1066, -1193, -1320];
/** 디자인 담당이 그린 통로 발판 둘. 159:68은 왼쪽, 159:67은 오른쪽 위에서 위층 복도 바닥으로 이어진다. */
const DESIGNER_LOW = { left: 6002, right: 6539, top: -1460, bottom: -1373 };
const DESIGNER_HIGH = { left: 6922, right: 7636, top: -1889, bottom: -1774 };
/** 위층 복도와 결투장 윗단의 바닥 선 */
const UPPER_FLOOR = -1889;
/** 결투장 바닥 판의 앞 끝(그림에서 잰 값) */
const ARENA_FLOOR = -1452;

const ladder: TerrainData[] = LADDER_TOPS.map((top, i) => {
  const column = i % 2 === 0 ? R : L;
  return block(column.left, column.right, top, top + RUNG, 'added');
});

const TERRAIN: readonly TerrainData[] = [
  // 마을 첫째 장. 맨 아래 검은 띠의 윗변이다.
  ...floor([[-7939, 1813], [-5150, 1813]], 2013, 'picture'),
  // 마을 두 장은 바닥 선이 0.87m 어긋나게 그려져 있어 이음매에 걸어서 오르는 짧은 오르막(약 18도)을 놓는다
  ...floor([[-5150, 1813], [-4741, 1678]], 2013, 'added'),
  // 마을 둘째 장의 오르막(10~28도). 보랏빛 길의 윗변이다.
  ...floor(
    [
      [-4741, 1678], [-4441, 1623], [-4141, 1575], [-3841, 1528], [-3591, 1483], [-3341, 1416], [-3091, 1318],
      [-2841, 1216], [-2591, 1118], [-2341, 981], [-2191, 928], [-1941, 816], [-1654, 681],
    ],
    2013,
    'picture',
  ),
  // 다리가 있는 복도와 큰 기계가 있는 복도. 다리 오른쪽 바위는 앞쪽 그림이라 그 앞을 지나간다.
  ...floor([[-1654, 681], [-1554, 669], [696, 669], [1342, 719], [4138, 719]], 1000, 'picture'),
  // 큰 기계가 있는 복도와 등이 달린 방 사이는 그림이 없어 검다
  ...floor([[4138, 719], [5076, 738]], 1000, 'added'),
  // 등이 달린 방. 오른쪽 바닥의 구멍(아래 곁방으로 내려가는 길)은 곁방을 만들 때까지 덮어 둔다.
  ...floor([[5076, 738], [7226, 738]], 1000, 'picture'),
  ...floor([[7226, 738], [7956, 738]], 1000, 'added'),
  ...floor([[7956, 738], [8459, 738]], 1000, 'picture'),
  // 등이 달린 방의 긴 발판(그림)
  block(5686, 6926, 206, 236, 'picture'),
  // 긴 발판으로 오르는 계단 셋. 오른쪽 끝의 턱(바닥에서 0.88m)에 올라 왼쪽으로 뛰어 오른다. 틈은 모두 사다리와 같은 1.4m다.
  // 턱 앞에서 뛸 때 몸 뒤쪽이 둘째 계단에 걸리지 않게, 둘째 계단은 턱에서 1.4m 떨어뜨린다.
  block(8126, 8459, 606, 738, 'added'),
  block(7616, 7916, 474, 474 + RUNG, 'added'),
  block(R.left, 7406, 342, 342 + RUNG, 'added'),
  // 세로 통로
  ...ladder,
  block(DESIGNER_LOW.left, DESIGNER_LOW.right, DESIGNER_LOW.top, DESIGNER_LOW.bottom, 'picture'),
  block(6749, 7049, -1609, -1609 + RUNG, 'added'),
  block(DESIGNER_LOW.left, DESIGNER_LOW.right, -1749, -1749 + RUNG, 'added'),
  // 위층 복도 입구 발판(159:67)의 왼쪽 끝을 같은 높이로 늘린다. 왼쪽 아래 발판에서 1.4m 틈을 두고 뛰어 오른다.
  block(6749, DESIGNER_HIGH.left, UPPER_FLOOR, UPPER_FLOOR + RUNG, 'added'),
  block(DESIGNER_HIGH.left, DESIGNER_HIGH.right, DESIGNER_HIGH.top, DESIGNER_HIGH.bottom, 'picture'),
  // 그 위의 발판(159:69)은 뛰어도 닿지 않지만, 복도 입구에서 뛰면 머리가 그림 속 발판에 닿으므로 막아 둔다
  block(6550, 7087, -2174, -2087, 'picture'),
  // 위층 복도 두 장(그림 아래 끝 115px이 바닥 판이다)
  block(7636, 14407, UPPER_FLOOR, -1774, 'picture'),
  // 결투장 윗단. 복도에서 이어지고, 오른쪽 끝에서 결투장 바닥으로 2.9m 내려간다.
  block(14407, 15317, UPPER_FLOOR, ARENA_FLOOR, 'picture'),
  block(15317, 17779, ARENA_FLOOR, -1396, 'picture'),
  // 방의 테두리. 그림 바깥(검은 자리)에 세운다.
  block(-7989, -7939, -3225, 2013, 'added'),
  block(8459, 8509, -473, 1000, 'added'),
  block(5952, 6002, -3225, -473, 'added'),
  block(7636, 7686, -1774, -473, 'added'),
  block(17779, 17829, -3225, -1396, 'added'),
];

/**
 * 결투 1의 결투장 자리(묶음 가-2에서 결투를 붙인다). 너비 14m(2100px)이고 바닥 위 4.5m까지 비어 있다.
 * 결투장 윗단의 오른쪽 끝(15317)에서 1m 떨어져 시작한다.
 */
export const GI_ARENA = { left: m(15467), right: m(17567), floorY: m(ARENA_FLOOR) };

/** 구간 끝의 출구. 다음 구간(승)은 아직 없어서 들어서도 옮기지 않는다. */
const EXITS: readonly ExitData[] = [{ x: m(17704), y: m(ARENA_FLOOR), width: 1, height: 2, to: 6 }];

export const GI_SECTION: RoomData = {
  number: 5,
  // 마을 바닥(1813)이 화면 아래에서 1.0m 위에 오게 아래 경계를 그림보다 150px 아래(1963)에 둔다(PLAN 9.1)
  bounds: { left: m(-7939), top: m(-3225), right: m(17779), bottom: m(1963) },
  spawn: at(-7639, 1813 - 75),
  terrain: TERRAIN,
  boxes: [],
  branches: [],
  recorders: [],
  duels: [],
  events: [],
  npcs: [],
  decor: [],
  backdrops: BACKDROPS,
  exits: EXITS,
};
