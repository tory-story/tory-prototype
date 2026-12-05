import type {
  AreaData,
  BackdropData,
  DuelData,
  ExitData,
  ForegroundData,
  Point,
  RecorderData,
  RoomData,
  SceneCutData,
  ScriptedEventData,
  TerrainData,
} from './rooms';

/**
 * 기 구간(방 5, PLAN 9.1, 10절 묶음 가-1, 가-2a, 가-2b 1부). 디자인 담당이 피그마에 그린 맵이고, 주소에 방이 없으면 여는 방이다.
 * 주 경로의 마을 2장, 가운데 복도 3장, 발판이 그려진 세로 통로 1장, 위층 복도 2장, 첫 결투장 1장과 곁방 4장을 피그마에 놓인 자리
 * 그대로 놓는다. 곁방 가운데 드나드는 길이 그려진 것은 세로 통로 왼쪽 위의 방(159:73) 하나다. 등이 달린 방 아래로 내려가는
 * 그림(159:63)과 폐품 방(159:64), 위층 왼쪽 끝 방(159:75)은 그림에 길이 다 그려져 있지 않아 임시 발판으로 드나들게 했고
 * (2026-12-02 사용자 결정), 디자인 담당의 답을 받아 2부에서 고친다.
 *
 * 이 파일의 숫자는 모두 피그마 좌표(px)이고, 방 좌표는 그것을 150으로 나눈 값이다(피그마 150px이 1m). 피그마도 물리도
 * y가 아래로 커지므로 부호는 그대로다. 바닥 선은 그림에서 잰 값이다(밝은 배경에서 어두운 땅으로 바뀌는 줄, 어긋남 15px 이하).
 * 세로 통로의 발판은 디자인 담당이 그린 둘(피그마 159:68, 159:67)을 쓰고 그 사이를 더 놓은 발판으로 잇는다(PLAN 9.1).
 * 더 놓은 발판은 디자인 담당의 답이 올 때까지 임시다(PLAN 9.3). 꼬리를 거는 걸이는 기획서에 없어서 두지 않는다.
 * 결투장 앞의 기록관과 문, 결투 1과 대본 사건은 묶음 가-2a에서 붙였다. 친구 NPC, 폐품과 높은 턱, 열매, 자리 번호는
 * 기획 담당의 자리표와 디자인 담당의 답을 받은 뒤 묶음 가-2b에서 붙인다.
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

/**
 * 땅이 그림에 그려져 있는지. 그려진 땅('picture')은 배경 그림을 깔 때 따로 칠하지 않는다. 그림에 길이 없어 개발 쪽이 놓은 땅('added')은
 * 임시 무늬로 칠해 검은 자리에서도 보이고 임시라는 것이 드러나게 한다(2026-12-03 사용자 지시, known-issues 53번).
 * 그림 바깥(검은 자리)에 세운 방의 테두리('edge')만 배경에 맞춘 어두운 색으로 칠한다.
 */
type Drawn = 'picture' | 'added' | 'edge';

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

const LOOKS: Record<Drawn, Pick<TerrainData, 'look'>> = { picture: { look: 'picture' }, added: { look: 'temporary' }, edge: {} };
const look = (drawn: Drawn): Pick<TerrainData, 'look'> => LOOKS[drawn];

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
 * 아랫면을 입구 바닥에서 0.67m 위에 둔다(구멍 위 임시 발판은 0.59m로도 밑을 걸어 지나간다). 처음에는 윗면이 바닥 위 1.21m라 세로 통로를
 * 올라와 서는 자리에서 뛸 수 있는 폭이 0.55m였고, 0.88m로 낮춰 0.80m(첫 발판 왼쪽 끝 1.0~1.7m 앞), 복도 쪽에서 2.25m가 됐다(2026-12-03 측정).
 * 마지막 발판은 띠의 오른쪽 끝에 붙어 턱처럼 오른다.
 */
const WEST_RUNGS = [
  { left: 7297, right: 7636, top: -2020 },
  { left: 7297, right: 7636, top: -2313 },
  { left: 6672, right: 7087, top: -2451 },
];

/** [왼쪽, 오른쪽, 위 끝](피그마 px)으로 적은 네모들. 아래 끝은 위 끝에서 thickness만큼이다. */
type Span = readonly [left: number, right: number, top: number];
const slabs = (spans: readonly Span[], thickness: number, drawn: Drawn): TerrainData[] =>
  spans.map(([left, right, top]) => block(left, right, top, top + thickness, drawn));

/*
 * 곁방 셋(묶음 가-2b 1부). 등이 달린 방 아래로 내려가는 그림(159:63), 폐품 방(159:64), 위층 왼쪽 끝 방(159:75)에는 드나드는 길이
 * 다 그려져 있지 않다(PLAN 9.1). 2026-12-02에 사용자가 임시 발판으로 드나들게 하기로 정했다. 임시 발판은 9.2의 치수(두께 0.2m,
 * 가로 틈 1.4m, 높이 차 0.85~1.0m)로 놓고, 디자인 담당의 답이 오면 2부에서 고친다(PLAN 9.3).
 */

/** 아래로 내려가는 그림의 바닥, 폐품 방의 바닥, 두 그림의 아래 끝 */
const LOWER_GROUND = 3698;
const JUNK_FLOOR = 3825;
const LOWER_BOTTOM = 3990;
/**
 * 아래 그림의 계단(그림). 오른쪽 위에서 왼쪽 아래의 턱으로 내려온다. 위 끝은 그림에서 잰 값이다. 계단은 얇은 판으로 그려져 있지만
 * 칸 사이가 좁아 위 칸의 밑면에 머리가 걸리므로(known-issues 44번), 칸마다 한 칸 아래 칸(맨 아래 칸은 턱)의 윗면보다 RUNG만큼
 * 아래까지 채운다. 오르내리는 칸의 앞면은 아래 칸의 윗면부터 막혀 있고, 계단 밑은 그림처럼 트여 아래 그림의 바닥을 오른쪽 벽까지
 * 걸어 들어간다. 처음(묶음 가-2b 1부)에는 칸마다 아래 바닥까지 채워 계단 밑이 보이지 않는 벽이었다(2026-12-03 사용자 지적, known-issues 54번).
 * 계단 밑의 기계와 그 받침대는 부딪히지 않는 그림이다.
 */
const LOWER_STAIRS: readonly Span[] = [
  [8410, 8459, 1958], [8360, 8410, 2050], [8295, 8355, 2104], [8220, 8290, 2155], [8115, 8215, 2215],
  [8025, 8110, 2284], [7935, 8020, 2370], [7875, 7930, 2420], [7800, 7870, 2467], [7740, 7795, 2510],
  [7620, 7735, 2560], [7575, 7615, 2607], [7470, 7570, 2665],
];
/** 계단 아래 끝의 턱(그림). 턱 위의 탑과 아래로 늘어진 뿌리, 바닥의 기계와 다리, 폐품 방의 기계와 철망은 부딪히지 않는 그림이다. */
const LOWER_LEDGE = { left: 6768, right: 7470, top: 2700, bottom: 2900 };
/**
 * 주 경로: 등이 달린 방 바닥의 왼쪽 끝에서 구멍 위로 뛰어 둘째 계단(474)으로 오르는 임시 발판. 바닥에서 0.79m 위, 바닥 끝에서 1m 떨어져 있다.
 * 바닥에서는 1.7m 폭 안 어디서 뛰어도 오르고, 이 발판의 왼쪽 0.6m에서 뛰면 계단에 오른다(2026-12-02 측정).
 */
const HOLE_STEP: Span = [7376, 7556, 620];
/**
 * 둘째 계단(474)의 왼쪽 끝 밑을 구멍 위 발판의 높이까지 채운 기둥. 계단은 얇은 판이라, 기둥이 없으면 구멍 위 발판에서 계단 밑으로
 * 걸어 들어가 뛰다가 머리가 판 밑면에 걸려 구멍으로 떨어진다. 바닥에서 뛰어 이 발판에 내려앉으면 방향 키를 누른 채 계단 밑까지
 * 미끄러지므로, 기본 가속(9m/s²)으로는 발판 가운데에서 뛸 수 있는 폭이 0.10m였다(2026-12-03 측정, known-issues 50번).
 * 기둥이 있으면 머리가 기둥에 막혀 발판 위에 서고, 거기서 뛰면 턱을 오르듯 계단에 오른다. 기둥 밑은 구멍으로 떨어지는 길보다 높다.
 */
const HOLE_STEP_PILLAR = { left: 7616, right: 7716, top: 474 + RUNG, bottom: 640 };
/**
 * 아래 그림의 바닥에서 턱으로 오르는 임시 발판 7개. 계단이 턱의 오른쪽 위를 덮고 있어 오른쪽에서는 오르지 못하므로,
 * 폐품 방의 오른쪽 위에서 두 줄로 번갈아 올라 턱의 왼쪽 끝으로 올라선다. 첫 발판은 아래 그림의 바닥과 거의 같은 높이라 걸어서 오른다.
 * 번갈아 뛰는 발판은 세로 통로의 사다리처럼 폭을 2.4m(360px)로 둔다. 1.6~1.8m일 때는 방향 키를 놓지 않고 4m/s로 내려앉은 뒤 돌아서면
 * 감속(7m/s²) 때문에 1.1m 넘게 미끄러져 발판 끝에서 떨어졌다(2026-12-03, known-issues 50번). 첫 발판과 턱 옆의 마지막 발판은 벽에 막혀 그대로 둔다.
 */
const LOWER_RUNGS_UP_TO_LEDGE: readonly Span[] = [
  [6510, 6748, 3684], [5940, 6300, 3544], [6510, 6870, 3403], [5940, 6300, 3263],
  [6510, 6870, 3122], [5940, 6300, 2981], [6510, 6748, 2841],
];
/**
 * 첫 발판 밑을 폐품 방 바닥까지 채운 덩어리. 얇은 판 그대로면 폐품 방 바닥에서 오른쪽으로 걷다가 판 밑으로 들어가 아래 그림의 바닥 턱(0.85m)에
 * 막히고, 거기서 뛰면 머리가 판 밑면에 걸려 오르지 못한다(2026-12-03 측정, known-issues 50번). 채우면 폐품 방 바닥에서 0.94m 턱이 되어
 * 벽 앞에서 뛰어도 오른다. 아래 그림의 바닥 쪽에서 걸어 오르는 것은 그대로다.
 */
const LOWER_FIRST_RUNG_FILL = { left: 6510, right: 6768, top: 3684, bottom: JUNK_FLOOR };
/**
 * 계단의 윗부분(8115~8215)에서 구멍 안을 두 줄로 번갈아 올라 등이 달린 방 바닥의 오른쪽(7956~)으로 돌아오는 임시 발판 9개. 높이 차 148px.
 * 바닥 오른쪽에서는 가-1에서 놓은 턱과 계단으로 주 경로에 다시 오른다. 맨 위 발판을 왼쪽 줄에 두면 구멍 위 임시 발판이 바로 위를 덮어
 * 바닥으로 뛸 때 몸 뒤쪽이 걸리므로, 오른쪽 줄에서 끝낸다.
 * 첫 발판만 오른쪽으로 44px(0.29m) 늘렸다. 계단의 위쪽 칸은 몸보다 좁아 칸 끝 0.1m 앞에서 이미 땅에서 떨어지므로, 계단 위에서 뛰는 폭이
 * 0.35m였다. 늘리면 0.70m다(2026-12-03 측정). 늘린 끝 밑의 계단까지는 1.8m라 계단을 오를 때 머리가 닿지 않는다.
 * 번갈아 뛰는 발판은 폐품 방 쪽과 같은 까닭으로 폭을 2.4m로 늘렸다. 왼쪽 줄은 왼쪽으로, 오른쪽 줄은 오른쪽으로 늘렸고, 등이 달린 방 바닥
 * 밑에 닿는 아래에서 둘째 발판과 바닥 옆의 맨 위 발판은 그대로 둔다.
 */
const LOWER_RUNGS_UP_TO_HOLE: readonly Span[] = [
  [7716, 7990, 2067], [7146, 7506, 1920], [7716, 8076, 1772], [7146, 7506, 1624], [7716, 8076, 1477],
  [7146, 7506, 1329], [7716, 8076, 1181], [7236, 7506, 1034], [7716, 7946, 886],
];

/** 위층 왼쪽 끝 방의 바닥(그림 아래쪽의 젖은 바닥 앞 끝)과 그림의 아래 끝 */
const FAR_WEST_FLOOR = -2215;
const FAR_WEST_BOTTOM = -2058;
/** 위층 왼쪽 끝 방의 높은 받침대(그림). 왼쪽의 기둥과 아래의 철골은 부딪히지 않는 그림이다. */
const FAR_WEST_DECK = { left: 1550, right: 2450, top: -3160, bottom: -3110 };
/**
 * 위층 왼쪽 끝 방으로 가는 임시 발판 6개. 받침대 왼쪽에서 바닥까지 두 줄로 번갈아 놓아, 바닥에서 받침대로 돌아오게 한다.
 * 세로 통로 왼쪽 위 방의 지붕 끝과 받침대 사이(4m, 그 사이는 어두운 건물)는 비탈(FAR_WEST_RAMP)로 잇는다.
 */
const FAR_WEST_RUNGS: readonly Span[] = [
  [1000, 1340, -3025], [430, 790, -2890], [1000, 1340, -2755], [430, 790, -2620], [1000, 1340, -2485], [430, 790, -2350],
];
/**
 * 받침대 오른쪽 끝에서 지붕 왼쪽 끝까지 걸어서 오르내리는 임시 비탈(약 7도). 처음에는 그 사이에 폭 1.4m 다리 발판을 두고 양쪽으로 뛰게 했는데,
 * 발판 끝 가까이에서 뛰는 사람 흉내로는 어느 자리에서도 건너지 못했다(2026-12-03).
 */
const FAR_WEST_RAMP: readonly (readonly [number, number])[] = [
  [FAR_WEST_DECK.right, FAR_WEST_DECK.top],
  [3050, -3238],
];

const TERRAIN: readonly TerrainData[] = [
  // 마을 첫째 장. 맨 아래 검은 띠의 윗변이다.
  ...floor([[-7939, 1813], [-5150, 1813]], 2013, 'picture'),
  // 마을 두 장은 바닥 선이 0.87m 어긋나게 그려져 있어 이음매에 걸어서 오르는 짧은 오르막(약 18도)을 놓는다
  ...floor([[-5150, 1813], [-4741, 1678]], 2013, 'added'),
  // 마을 둘째 장의 오르막(10~35도). 보랏빛 길의 윗변이다. -2341부터 오른쪽은 2026-12-04에 배경 위에 충돌 선을 겹쳐 찍어(npm run ground)
  // 다시 쟀다. 그 전의 점 셋(-2191, -1941, -1654)은 길보다 13~25px(9~17cm) 위를 지나 토리가 떠 보였다(PLAN 10절 묶음 자).
  // 위 끝은 복도 첫 장의 땅(이음매에서 690)에 맞춰 낮췄다. 35도로 681까지 오르게 하면 꼭대기에서 기울기가 28도 꺾여 걷기 프레임이 한 스텝에 2.8도 돌았다.
  ...floor(
    [
      [-4741, 1678], [-4441, 1623], [-4141, 1575], [-3841, 1528], [-3591, 1483], [-3341, 1416], [-3091, 1318],
      [-2841, 1216], [-2591, 1118], [-2341, 983], [-2210, 940], [-2020, 867], [-1830, 781], [-1654, 690],
    ],
    2013,
    'picture',
  ),
  // 다리가 있는 복도와 큰 기계가 있는 복도. 다리 오른쪽 바위는 앞쪽 그림이라 그 앞을 지나간다.
  ...floor([[-1654, 690], [-1554, 669], [696, 669], [1342, 719], [4138, 719]], 1000, 'picture'),
  // 큰 기계가 있는 복도와 등이 달린 방 사이는 그림이 없어 검다
  ...floor([[4138, 719], [5076, 738]], 1000, 'added'),
  // 등이 달린 방. 오른쪽 바닥의 구멍(7226~7956)은 아래로 내려가는 그림으로 이어진다(묶음 가-2b 1부에서 열었다).
  // 구멍 위의 임시 발판으로 뛰어 둘째 계단으로 오르고, 그냥 걸어가면 그 발판 밑을 지나 구멍으로 떨어져 아래 그림의 계단에 내려선다.
  ...floor([[5076, 738], [7226, 738]], 1000, 'picture'),
  ...floor([[7956, 738], [8459, 738]], 1000, 'picture'),
  ...slabs([HOLE_STEP], RUNG, 'added'),
  // 등이 달린 방의 긴 발판(그림)
  block(5686, 6926, 206, 236, 'picture'),
  // 긴 발판으로 오르는 계단 셋. 오른쪽 끝의 턱(바닥에서 0.88m)에 올라 왼쪽으로 뛰어 오른다. 틈은 모두 사다리와 같은 1.4m다.
  // 턱 앞에서 뛸 때 몸 뒤쪽이 둘째 계단에 걸리지 않게, 둘째 계단은 턱에서 1.4m 떨어뜨린다.
  block(8126, 8459, 606, 738, 'added'),
  block(7616, 7916, 474, 474 + RUNG, 'added'),
  block(HOLE_STEP_PILLAR.left, HOLE_STEP_PILLAR.right, HOLE_STEP_PILLAR.top, HOLE_STEP_PILLAR.bottom, 'added'),
  block(R.left, 7406, 342, 342 + RUNG, 'added'),
  // 세로 통로
  ...ladder,
  block(DESIGNER_LOW.left, DESIGNER_LOW.right, DESIGNER_LOW.top, DESIGNER_LOW.bottom, 'picture'),
  // 2.0m에서 2.67m로 늘렸다. 왼쪽 아래 발판에서 뛰어 4m/s로 내려앉은 뒤 돌아서면 오른쪽 끝에서 떨어졌다(2026-12-03)
  block(6749, 7149, -1609, -1609 + RUNG, 'added'),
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
  // 등이 달린 방 아래로 내려가는 그림. 바닥, 계단 아래 끝의 턱, 그림의 계단, 돌아오는 임시 발판.
  block(6768, 8459, LOWER_GROUND, LOWER_BOTTOM, 'picture'),
  block(LOWER_LEDGE.left, LOWER_LEDGE.right, LOWER_LEDGE.top, LOWER_LEDGE.bottom, 'picture'),
  ...LOWER_STAIRS.map(([left, right, top], i) => block(left, right, top, (LOWER_STAIRS[i + 1]?.[2] ?? LOWER_LEDGE.top) + RUNG, 'picture')),
  ...slabs(LOWER_RUNGS_UP_TO_LEDGE, RUNG, 'added'),
  block(LOWER_FIRST_RUNG_FILL.left, LOWER_FIRST_RUNG_FILL.right, LOWER_FIRST_RUNG_FILL.top + RUNG, LOWER_FIRST_RUNG_FILL.bottom, 'added'),
  ...slabs(LOWER_RUNGS_UP_TO_HOLE, RUNG, 'added'),
  // 폐품 방. 바닥은 아래 그림의 바닥보다 0.85m 낮다. 왼쪽의 폐품 더미는 약 44도로 오르다가 천장까지 막힌다.
  ...floor([[4480, 3440], [4880, JUNK_FLOOR], [6768, JUNK_FLOOR]], LOWER_BOTTOM, 'picture'),
  block(3715, 4480, 2682, LOWER_BOTTOM, 'picture'),
  // 위층 왼쪽 끝 방. 바닥, 높은 받침대, 지붕으로 가는 비탈, 가는 임시 발판. 오른쪽 아래는 왼쪽 위 방의 건물 밑이라 벽으로 막는다.
  block(-808, 3110, FAR_WEST_FLOOR, FAR_WEST_BOTTOM, 'picture'),
  block(FAR_WEST_DECK.left, FAR_WEST_DECK.right, FAR_WEST_DECK.top, FAR_WEST_DECK.bottom, 'picture'),
  ...floor(FAR_WEST_RAMP, FAR_WEST_DECK.bottom, 'added'),
  ...slabs(FAR_WEST_RUNGS, RUNG, 'added'),
  block(3060, 3110, WEST_BOTTOM, FAR_WEST_FLOOR, 'picture'),
  // 방의 테두리. 그림 바깥(검은 자리)에 세운다. 세로 통로의 왼쪽 벽은 왼쪽 위 방의 바닥 밑부터다.
  block(-7989, -7939, -3225, 2013, 'edge'),
  block(8459, 8509, -473, LOWER_BOTTOM, 'edge'),
  block(5952, 6002, WEST_BOTTOM, -473, 'edge'),
  block(7636, 7686, -1774, -473, 'edge'),
  block(17779, 17829, -3225, -1396, 'edge'),
  block(-858, -808, -3737, FAR_WEST_BOTTOM, 'edge'),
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

/**
 * 장면이 끊기는 선(PLAN 10절 묶음 차, 2.9). 디자인 담당이 짚은 자리는 다리 그림(gi-hall-1)의 양쪽 끝이다. 왼쪽 끝은 마을 둘째 그림과
 * 만나는 곳으로, 기획 담당이 사진으로 짚고 디자인 담당이 장면 전환이 필요하다고 했다. 높이 범위는 맞닿은 두 그림의 위와 아래 끝이라,
 * 같은 x를 지나는 위층 왼쪽 끝 방에서는 끊기지 않는다. 다리 위에 있는 동안 화면은 두 선 사이(19.3m, 화면은 19.2m)에 머문다.
 * 셋째 선은 위층 왼쪽 끝 방(gi-west-2)과 세로 통로 왼쪽 위 방(gi-west-1)의 경계(왼쪽 방의 오른쪽 끝, x 3110)다. 기획 담당이 2026-12-05
 * 대화방에서, 왼쪽 방 바닥에서는 오른쪽 방이 보이기만 하고 넘어가지 못한다고 짚었다. 두 방은 지붕 높이의 임시 비탈로만 이어지고
 * 바닥 높이에서는 오른쪽 방의 건물 밑이라 막혀 있다. 높이 범위는 두 그림을 함께 덮는다(위 끝 -3812, 아래 끝 -2058).
 * 나머지 그림 경계는 디자인 담당이 맵 그림을 고칠 때(12월 7일 주) 받아 여기에 더한다.
 */
const SCENE_CUTS: readonly SceneCutData[] = [
  { x: m(-1654), top: m(-268), bottom: m(1862) },
  { x: m(1242), top: m(-268), bottom: m(973) },
  { x: m(3110), top: m(-3812), bottom: m(-2058) },
];

/**
 * 끊기는 선 앞에서 토리 앞에 한 번 더 그리는 맵 끝의 검은 구조물. 윤곽은 `npm run ground -- --zoom`으로 그림의 검은 덩어리 둘레를
 * 따라 적었다(피그마 px). 위로 삐져나온 가는 풀잎은 넣지 않았다. 땅 선 아래는 토리가 가지 않으므로 넉넉히 덮는다.
 * 디자인 담당이 구조물만 따로 그린 그림을 주면 그것으로 바꾼다.
 */
const FOREGROUNDS: readonly ForegroundData[] = [
  // 왼쪽 끝의 선(-1654)에 선 구조물 둘. `npm run ground -- --zoom -2100 150 -1300 850`으로 땄다. 디자인 담당이 이 자리에 대해 한 말은
  // 검은 부분이 있어야 한다는 것이고, 토리 앞에 그리는 것은 오른쪽 끝에 대해 한 말을 옮긴 것이라 다르다고 하면 조각마다 뺀다.
  {
    // 마을 둘째 그림 오른쪽 끝, 오르막 꼭대기의 검은 바위 더미(선에서 왼쪽으로 1.0m, 땅에서 1.8m)
    file: 'gi-village-2',
    outline: (
      [
        [-1828, 1862], [-1828, 779], [-1844, 742], [-1865, 699], [-1833, 651], [-1817, 630], [-1812, 609],
        [-1801, 566], [-1804, 497], [-1796, 486], [-1780, 454], [-1769, 427], [-1705, 425], [-1689, 438],
        [-1684, 475], [-1673, 513], [-1673, 537], [-1654, 539], [-1654, 1862],
      ] as const
    ).map(([x, y]) => at(x, y)),
  },
  {
    // 다리 그림 왼쪽 끝에서 오른쪽 위로 비스듬히 솟은 검은 바위(땅 높이에서 선의 오른쪽으로 0.7m). 토리가 닿지 않는 y 150 위는 따지 않았다.
    file: 'gi-hall-1',
    outline: (
      [
        [-1654, 150], [-1375, 150], [-1385, 203], [-1428, 310], [-1460, 390], [-1497, 497], [-1535, 619],
        [-1545, 651], [-1551, 670], [-1551, 760], [-1654, 760],
      ] as const
    ).map(([x, y]) => at(x, y)),
  },
  // 오른쪽 끝의 선(1242). 다리 오른쪽 끝의 바위(디자인 담당이 흰 선으로 두른 구조물). `npm run ground -- --zoom 650 250 1250 760`으로 땄다.
  {
    file: 'gi-hall-1',
    outline: (
      [
        [766, 973], [766, 726], [826, 654], [858, 644], [874, 628], [906, 612], [926, 586], [946, 560],
        [970, 546], [970, 526], [978, 506], [990, 490], [1002, 478], [1022, 474], [1050, 458], [1090, 448],
        [1146, 442], [1150, 422], [1154, 402], [1166, 326], [1202, 298], [1218, 278], [1226, 262], [1242, 262],
        [1242, 973],
      ] as const
    ).map(([x, y]) => at(x, y)),
  },
];

/**
 * 그림은 없지만 토리가 지나가서 카메라가 보여 줄 수 있는 곳(rooms/viewAreas.ts). 큰 기계가 있는 복도(gi-hall-2)와 등이 달린 방(gi-hall-3) 사이의
 * 빈자리(938px)에 임시 땅이 있다. 높이는 두 그림이 함께 덮는 범위다. 디자인 담당이 이 자리를 그려 주면 지운다.
 */
const CAMERA_AREAS: readonly AreaData[] = [{ x: m(4138), y: m(-268), width: m(5076 - 4138), height: m(973 + 268) }];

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
  sceneCuts: SCENE_CUTS,
  foregrounds: FOREGROUNDS,
  cameraAreas: CAMERA_AREAS,
};
