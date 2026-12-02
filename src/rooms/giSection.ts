import type { BackdropData, DuelData, ExitData, Point, RecorderData, RoomData, ScriptedEventData, TerrainData } from './rooms';

/**
 * 기 구간(방 5, PLAN 9.1, 10절 묶음 가-1, 가-2a, 가-2b 1부). 디자인 담당이 피그마에 그린 맵이고, 주소에 방이 없으면 여는 방이다.
 * 주 경로의 마을 2장, 가운데 복도 3장, 발판이 그려진 세로 통로 1장, 위층 복도 2장, 첫 결투장 1장과 곁방 4장을 피그마에 놓인 자리
 * 그대로 놓는다. 곁방 가운데 드나드는 길이 그려진 것은 세로 통로 왼쪽 위의 방(159:73) 하나다. 등이 달린 방 아래로 내려가는
 * 그림(159:63)과 폐품 방(159:64), 위층 왼쪽 끝 방(159:75)은 그림에 길이 없어 놓기만 하고, 디자인 담당의 답을 받아 2부에서 잇는다.
 *
 * 이 파일의 숫자는 모두 피그마 좌표(px)이고, 방 좌표는 그것을 150으로 나눈 값이다(피그마 150px이 1m). 피그마도 물리도
 * y가 아래로 커지므로 부호는 그대로다. 바닥 선은 그림에서 잰 값이다(밝은 배경에서 어두운 땅으로 바뀌는 줄, 어긋남 15px 이하).
 * 세로 통로의 발판은 디자인 담당이 그린 둘(피그마 159:68, 159:67)을 쓰고 그 사이를 더 놓은 발판으로 잇는다(PLAN 9.1).
 * 더 놓은 발판은 디자인 담당의 답이 올 때까지 임시다(PLAN 9.3). 꼬리를 거는 걸이는 기획서에 없어서 두지 않는다.
 * 결투장 앞의 기록관과 문, 결투 1과 대본 사건은 묶음 가-2a에서 붙였다. 친구 NPC, 폐품과 높은 턱, 열매, 자리 번호, 남은 곁방 셋의
 * 길은 기획 담당의 자리표와 디자인 담당의 답을 받은 뒤 묶음 가-2b에서 붙인다.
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
  // 곁방(묶음 가-2b 1부). 등이 달린 방 아래로 내려가는 세로 그림(159:63)이 등이 달린 방의 아래 끝 4px을 덮는다.
  picture('gi-lower-shaft', 6768, 973, 1691, 3017),
  picture('gi-junk', 3715, 2682, 3053, 1308),
  picture('gi-shaft', 6002, -3225, 1634, 2752),
  picture('gi-upper-1', 7636, -3225, 3386, 1451),
  picture('gi-upper-2', 11022, -3225, 3385, 1451),
  picture('gi-arena', 14407, -2841, 3372, 1445),
  // 곁방. 세로 통로 왼쪽 위의 방(159:73)과 그 왼쪽 방(159:75). 왼쪽 방이 오른쪽 방의 왼쪽 끝 60px을 덮는다.
  picture('gi-west-1', 3050, -3812, 2952, 1440),
  picture('gi-west-2', -808, -3737, 3918, 1679),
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

/**
 * 세로 통로 왼쪽 위의 방(159:73, 묶음 가-2b 1부). 바닥(위 끝 -2590)은 디자인 담당이 통로 안으로 붙인 띠(159:74)의 끝(6672)까지
 * 이어진다. 띠 밑에 깔린 통로 발판(159:70)은 띠에 가려 보이지 않고 위 끝이 바닥과 같아서 따로 적지 않는다. 방 왼쪽 건물에 그려진
 * 계단으로 지붕(-3238)까지 오른다. 계단의 위 끝은 그림에서 잰 값이고, 아래는 그림의 아래 끝(-2372)까지 채운다.
 */
const WEST_FLOOR = -2590;
const WEST_BOTTOM = -2372;
const WEST_STEPS: readonly (readonly [left: number, right: number, top: number])[] = [
  [3050, 3975, -3238], // 지붕. 위에 그려진 사람과 기계는 부딪히지 않는 그림이다
  [3975, 4090, -3130],
  [4090, 4215, -3088],
  [4215, 4340, -3030],
  [4340, 4465, -2974],
  [4465, 4525, -2894],
  [4525, 4715, -2848],
  // 바닥에서 오르는 첫 턱. 그림은 1.35m(202px)라 겨우 오르므로 0.1m 안에서 낮춰 1.27m(-2780)로 둔다(PLAN 9.2).
  [4715, 4835, -2780],
];

/**
 * 세로 통로 위쪽의 임시 발판 셋(묶음 가-2b 1부). 위층 복도 입구(159:67)에서 디자인 담당의 발판 159:69를 거쳐 왼쪽 위 방의 바닥으로
 * 오른다. 디자인 담당이 그린 간격(285px, 416px)은 점프 높이(200px)로 오를 수 없어서 더 놓았고, 답이 오면 2부에서 고친다(PLAN 9.3).
 * 159:69는 입구 왼쪽 위를 덮고 있어 그 밑에서는 뛰지 못하므로 첫 발판은 입구 오른쪽 위에 두고, 밑으로 걸어 지나갈 수 있게
 * 아랫면을 입구 바닥에서 1.0m 위에 둔다. 입구 바닥에서 첫 발판의 끝 1.2~1.6m 앞에서 뛰면 오른다(2026-12-02 측정).
 * 마지막 발판은 띠의 오른쪽 끝에 붙어 턱처럼 오른다.
 */
const WEST_RUNGS = [
  { left: 7297, right: 7636, top: -2070 },
  { left: 7297, right: 7636, top: -2313 },
  { left: 6672, right: 7087, top: -2451 },
];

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
  // 등이 달린 방. 오른쪽 바닥의 구멍은 아래로 내려가는 그림으로 이어지지만, 그 그림에 다시 올라오는 길이 그려져 있지 않아
  // 열면 갇힌다. 디자인 담당의 답이 올 때까지 덮어 둔다(PLAN 9.3).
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
  // 그 위의 발판(159:69). 복도 입구에서 뛰면 머리가 닿으므로 아래까지 막고, 임시 발판을 거쳐 올라선다.
  block(6550, 7087, -2174, -2087, 'picture'),
  ...WEST_RUNGS.map(({ left, right, top }) => block(left, right, top, top + RUNG, 'added')),
  // 세로 통로 왼쪽 위의 방. 바닥과 띠, 건물의 계단과 지붕.
  block(4835, 6672, WEST_FLOOR, WEST_BOTTOM, 'picture'),
  ...WEST_STEPS.map(([left, right, top]) => block(left, right, top, WEST_BOTTOM, 'picture')),
  // 위층 복도 두 장(그림 아래 끝 115px이 바닥 판이다)
  block(7636, 14407, UPPER_FLOOR, -1774, 'picture'),
  // 결투장 윗단. 복도에서 이어지고, 오른쪽 끝에서 결투장 바닥으로 2.9m 내려간다.
  block(14407, 15317, UPPER_FLOOR, ARENA_FLOOR, 'picture'),
  block(15317, 17779, ARENA_FLOOR, -1396, 'picture'),
  // 방의 테두리. 그림 바깥(검은 자리)에 세운다. 세로 통로의 왼쪽 벽은 왼쪽 위 방의 바닥 밑부터다.
  block(-7989, -7939, -3225, 2013, 'added'),
  block(8459, 8509, -473, 1000, 'added'),
  block(5952, 6002, WEST_BOTTOM, -473, 'added'),
  block(7636, 7686, -1774, -473, 'added'),
  block(17779, 17829, -3225, -1396, 'added'),
  // 왼쪽 위 방의 지붕 왼쪽 끝. 왼쪽 방(159:75)의 건물 벽이 그려져 있고, 두 방 사이에 그려진 길이 없다(PLAN 9.3).
  block(3060, 3110, -3812, -3238, 'picture'),
];

/** 결투 1의 결투장 왼쪽 끝과 오른쪽 끝(피그마 px). 결투장 윗단의 오른쪽 끝(15317)에서 150px(1m) 떨어져 시작한다. */
const ARENA_LEFT = 15467;
const ARENA_RIGHT = 17567;

/** 결투 1의 결투장 자리. 너비 14m(2100px)이고 바닥 위 4.5m까지 비어 있다. */
export const GI_ARENA = { left: m(ARENA_LEFT), right: m(ARENA_RIGHT), floorY: m(ARENA_FLOOR) };

/**
 * 결투장 앞의 기록관(PLAN 7.8, 10절 묶음 가-2a). 결투장 윗단에 서서, 결투장 바닥으로 내려서는 길을 문으로 막는다.
 * 자리는 기획 담당의 자리표가 오기 전까지 임시다. 체험판(방 4)의 간격을 그대로 옮겨, 기록관은 결투장 왼쪽 끝에서 450px(3m),
 * 문은 270px(1.8m) 앞에 두고, 토리는 기록관의 165px(1.1m) 왼쪽에 오른쪽을 보고 선다. 문은 윗단의 오른쪽 끝에서 120px 앞이다.
 * 말을 건 순간이 회귀 지점이라, 회귀하면 이 자리로 돌아와 결투장에 다시 내려간다. 글은 모두 자리표시다.
 */
const RECORDER_X = ARENA_LEFT - 450;
const DOOR_X = ARENA_LEFT - 270;
const RECORDERS: readonly RecorderData[] = [
  {
    id: 'gi-section-1',
    ...at(RECORDER_X, UPPER_FLOOR),
    stand: { x: m(RECORDER_X - 165), y: m(UPPER_FLOOR) - 0.5 },
    line: '기록관 대사 1',
    number: '번호 1',
    time: '시각 1',
    // 체험판의 문과 같은 크기다. 높이 2.8m는 뛰어도 넘지 못한다(뛰면 머리가 약 2.2m까지 오른다, PLAN 9.2).
    door: { ...at(DOOR_X, UPPER_FLOOR), width: 0.3, height: 2.8 },
  },
];

/**
 * 결투 1(PLAN 7.6). 체험판(방 4)의 결투 1과 같다. 토리의 몸통 중심이 결투장 왼쪽 끝에서 3m를 넘으면 시작하고, 상대는 오른쪽 끝에서
 * 3m 안쪽에 선다. 결투장은 2.9m 높은 윗단에서 내려서는 자리라, 결투가 끝나도 왼쪽으로는 돌아가지 못한다(PLAN 9.1).
 * 이기면 "체험판 끝" 화면이다(PLAN 7.9). 상대와 토리는 번호로만 부른다.
 */
const DUELS: readonly DuelData[] = [
  {
    id: 'gi-section-duel-1',
    ...GI_ARENA,
    startX: GI_ARENA.left + 3,
    opponent: 'opponent-1',
    opponentX: GI_ARENA.right - 3,
    numbers: ['번호 1', '번호 2'],
    endsDemo: true,
  },
];

/**
 * 결투 1 도중 위쪽 인물이 구조물을 떨어뜨리는 대본 사건(PLAN 7.8). 체험판(방 4)의 사건과 계기, 높이, 크기가 같다.
 * 싸움을 시작하고 8초 뒤나 토리의 체력이 절반 밑으로 내려가면 온다. 인물이 서는 발판은 결투장 바닥 위 3.9m에 그리기만 하고,
 * 구조물은 결투장 가운데의 바닥 위 3.2m에 매달려 있다.
 */
const EVENTS: readonly ScriptedEventData[] = [
  {
    id: 'gi-section-drop-1',
    duel: 'gi-section-duel-1',
    trigger: { fightSeconds: 8, toriHealthBelow: 0.5 },
    drop: { x: (GI_ARENA.left + GI_ARENA.right) / 2, y: GI_ARENA.floorY - 3.2, width: 1.4, height: 0.4 },
    ledge: { left: GI_ARENA.left, right: GI_ARENA.right, y: GI_ARENA.floorY - 3.9 },
  },
];

/** 구간 끝의 출구. 다음 구간(승)은 아직 없어서 들어서도 옮기지 않는다. 결투 1을 이기면 체험판이 끝나 지금은 여기까지 오지 않는다. */
const EXITS: readonly ExitData[] = [{ x: m(17704), y: m(ARENA_FLOOR), width: 1, height: 2, to: 6 }];

export const GI_SECTION: RoomData = {
  number: 5,
  // 위와 아래는 곁방 그림의 끝(159:73의 위 끝, 159:63과 159:64의 아래 끝)이다. 카메라는 바닥 선이 화면 아래에서 1.0m 위에
  // 오게 토리를 따라가므로(PLAN 9.1) 경계를 넓혀도 마을의 화면은 그대로다.
  bounds: { left: m(-7939), top: m(-3812), right: m(17779), bottom: m(3990) },
  spawn: at(-7639, 1813 - 75),
  terrain: TERRAIN,
  boxes: [],
  branches: [],
  recorders: RECORDERS,
  duels: DUELS,
  events: EVENTS,
  npcs: [],
  decor: [],
  backdrops: BACKDROPS,
  exits: EXITS,
};
