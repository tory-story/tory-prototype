import type {
  BackdropData,
  CameraAreaData,
  DuelData,
  ExitData,
  GuardData,
  KeyData,
  KeyDoorData,
  ForegroundData,
  Point,
  RoomData,
  SceneCutData,
  SceneData,
  TalkerData,
  TerrainData,
  TrapData,
  BoulderData,
  WeaponData,
  PitData,
  AreaData,
  LauncherData,
  VineWallData,
  CrateData,
  LessonsData,
} from './rooms';
import { surfacesAt } from './mapSheet';
import type { PacePoint } from './pace';
import { SPIKE_SINK } from './pits';

/**
 * 기 구간(방 5, PLAN 9.1, 10절 묶음 가-1, 가-2a, 가-2b 1부). 디자인 담당이 피그마에 그린 맵이고, 주소에 방이 없으면 여는 방이다.
 * 주 경로의 마을 2장, 가운데 복도 3장, 발판이 그려진 세로 통로 1장, 위층 복도 2장, 첫 결투장 1장과 곁방 2장을 피그마에 놓인 자리
 * 그대로 놓는다. 큰 기계가 있는 복도는 그 위의 그림(159:77)과 한 방인 큰 방이라(2026-12-05 사용자 확인) 윗부분 1장도 놓는다.
 * 윗부분만은 피그마의 자리가 아니라 복도 그림 바로 위에 붙여 놓았다(아래 BACKDROPS의 설명). 곁방 가운데 드나드는 길이 그려진 것은 세로 통로 왼쪽 위의 방(159:73) 하나다.
 * 위층 왼쪽 끝 방(159:75)은 그림에 길이 다 그려져 있지 않아 임시 발판으로 드나들게 했다(2026-12-02 사용자 결정).
 * 등이 달린 방 아래로 내려가는 그림(159:63)과 폐품 방(159:64)은 2026-12-12에 팀이 없애기로 해서 뺐고, 등이 달린 방 바닥의 구멍은 검은 바닥으로 메웠다.
 *
 * 이 파일의 숫자는 모두 피그마 좌표(px)이고, 방 좌표는 그것을 150으로 나눈 값이다(피그마 150px이 1m). 피그마도 물리도
 * y가 아래로 커지므로 부호는 그대로다. 바닥 선은 그림에서 잰 값이다(밝은 배경에서 어두운 땅으로 바뀌는 줄, 어긋남 15px 이하).
 * 세로 통로의 발판은 디자인 담당이 그린 둘(피그마 159:68, 159:67)을 쓰고 그 사이를 더 놓은 발판으로 잇는다(PLAN 9.1).
 * 더 놓은 발판은 디자인 담당의 답이 올 때까지 임시다(PLAN 9.3). 임시 발판은 2026-12-05에 간격을 넓혀 다시 놓았다(PLAN 9.2). 꼬리를 거는 걸이는 기획서에 없어서 두지 않는다.
 * 결투장 앞의 문과 결투 1은 묶음 가-2a에서 붙였고, 결투 1은 묶음 파에서 #8(위층 왼쪽 끝 방)로 옮겼다. 함께 붙인 결투 1의 대본 사건(구조물)은 묶음 타에서 지웠고, 첫 절단은 #2의 덫과
 * 바위(TRAPS, BOULDERS)가 맡는다. 2026-12-06에 기획 담당의 장면별 정리에 맞춰 장면 열 개(SCENES),
 * 저장 지점 셋(#2, #7, #9의 입구), 대화하는 인물 다섯 자리(TALKERS)를 넣었다(PLAN 2.8, 10절 묶음 카). 그 전에는 결투장 앞에
 * 말을 걸면 저장하는 기록관이 있었다.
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
 * 큰 기계가 있는 복도의 윗부분(159:77)만 자리가 피그마와 다르다(2026-12-05 사용자 지시). 피그마에서는 복도 그림보다 1094px 오른쪽에,
 * 107px 위로 띄워 놓여 있고(왼쪽 위 2336, -2262), 위층 왼쪽 끝 방(가로 774px, 세로 204px), 등이 달린 방(가로 316px, 세로 98px)과 겹친다.
 * 디자인 담당이 이 그림의 오른쪽 아래에 얹은 어두운 도형 다섯(159:79~159:83)은 검은 기둥, 틈, 청록 띠, 검은 벽이 차례로 놓인 모양이
 * 복도 그림 오른쪽 끝의 위쪽(기둥 3704~3772, 틈 3772~3818, 청록 띠 3818~3855, 벽 3855~4138)과 같고, 도형의 색도 복도의 벽, 청록 띠와 같다.
 * 도형의 틈과 청록 띠가 복도의 틈과 청록 띠 바로 위에 오도록 그림을 왼쪽으로 910px, 아래로 107px 옮겨 복도 그림의 위 끝(-268)에 붙였다.
 * 그 자리에서는 그림의 위쪽 97px이 위층 왼쪽 끝 방의 아래 끝(-2058)을 넘으므로 그만큼(어두운 천장)을 잘라 냈다. 이제 어느 그림과도 겹치지 않는다.
 * 도형은 대강 놓은 네모라 가로 치수가 복도와 다르다(기둥 86px과 68px, 틈 54px과 46px, 청록 띠와 벽 365px과 320px). 피그마에 보이는 대로
 * 칠해 넣었더니 기둥이 복도의 기둥보다 25px 왼쪽으로 나오고 벽이 복도 그림의 오른쪽 끝보다 46px 길어 이음매가 어긋났다(2026-12-05 밤 사용자 지적).
 * 그래서 도형의 짜임(기둥, 기둥에서 청록 띠까지 얹힌 가로대, 틈, 청록 띠, 벽, 벽의 어두운 윗단, 가로대와 윗단 사이의 11px 홈)과 높이(-451부터)는
 * 그대로 두고 가로 자리만 복도에 맞춰 다시 그렸다. 기둥, 청록 띠, 벽은 복도 그림의 맨 윗줄 색을 열마다 읽어 위로 뽑아 올린 것이라 세로 줄무늬까지
 * 이어진다. 복도 그림이 바뀌면 이 부분도 다시 그린다(PLAN 9.1). 같은 그림에 얹힌 연두색 기둥 도형 둘(159:84, 159:85)은 무엇인지 몰라
 * 넣지 않았다(PLAN 9.3).
 */
const BACKDROPS: readonly BackdropData[] = [
  picture('gi-village-1', -7939, 782, 3145, 1080),
  picture('gi-village-2', -4841, 78, 3187, 1784),
  picture('gi-hall-1', -1654, -268, 2896, 1241),
  picture('gi-hall-2', 1242, -268, 2896, 1241),
  // 큰 기계가 있는 복도의 윗부분(159:77). 복도 그림과 한 방인 큰 방이다. 복도 그림 바로 위에 붙였고, 왼쪽 끝은 복도보다 184px,
  // 오른쪽 끝은 344px 오른쪽에 있다. 높이 1790은 원본(3056x1887)에서 위쪽 97px을 잘라 낸 값이다.
  picture('gi-hall-2-upper', 1426, -2058, 3056, 1790),
  picture('gi-hall-3', 5076, -473, 3383, 1450),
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
 * 그림에는 길이 끊겨 있지만 팀이 이어 달라고 한 자리('black')는 그림의 땅과 같은 검정으로 칠한다(2026-12-12, #5 바닥의 구멍).
 */
type Drawn = 'picture' | 'added' | 'edge' | 'black';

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

const LOOKS: Record<Drawn, Pick<TerrainData, 'look'>> = { picture: { look: 'picture' }, added: { look: 'temporary' }, edge: {}, black: { look: 'black' } };
const look = (drawn: Drawn): Pick<TerrainData, 'look'> => LOOKS[drawn];

/**
 * 떠 있는 판(발판, 받침대)을 아래에서 뚫고 오르고 위에서 디디는 한쪽 발판으로 만든다(2026-12-14 팀 회의, TerrainData.oneWay).
 * 밑에서 뛰면 머리가 위 칸의 밑면에 걸리던 것(known-issues 39, 44, 66번)도 함께 없어진다. 바닥, 벽, 계단처럼 땅까지 찬 덩어리에는 쓰지 않는다.
 */
const platform = (piece: TerrainData): TerrainData => ({ ...piece, oneWay: true });

/** [왼쪽, 오른쪽, 위 끝](피그마 px)으로 적은 발판들. 아래 끝은 위 끝에서 thickness만큼이고, 모두 한쪽 발판이다. */
type Span = readonly [left: number, right: number, top: number];
const slabs = (spans: readonly Span[], thickness: number, drawn: Drawn): TerrainData[] =>
  spans.map(([left, right, top]) => platform(block(left, right, top, top + thickness, drawn)));

/**
 * 더 놓은 발판의 두께(피그마 px). 0.2m. 임시 발판의 치수는 2026-12-05에 다시 쟀다(PLAN 9.2, known-issues 66번).
 * 두 줄로 번갈아 오르는 발판은 두께 0.2m(30px), 가로 틈 1.4m(210px), 폭 2.4m(360px), 높이 차 1.0~1.2m(150~180px)로 놓는다.
 * 뛰면 몸의 윗면이 선 자리에서 1.71m까지 오르므로, 같은 줄의 두 칸 위 발판은 밑면이 그보다 높아야 걸리지 않는다. 높이 차 0.85m(127px)로
 * 놓았을 때는 두 칸 위 발판의 밑면이 1.5m 위라 몸이 걸려, 뛸 수 있는 자리의 폭이 1.35m였다. 1.0m 이상으로 띄우면 걸리지 않아 1.9~2.15m다.
 * 발판이 촘촘하면 오르기가 오히려 어렵다(2026-12-05 사용자 지적).
 */
const RUNG = 30;
/** 두 줄로 번갈아 놓는 발판의 한 줄(피그마 px) */
type Column = { left: number; right: number };
/** tops는 아래 칸부터 적는다. 0, 2, 4번째 칸은 first 줄에, 1, 3, 5번째 칸은 second 줄에 놓는다. */
const zigzag = (first: Column, second: Column, tops: readonly number[]): Span[] =>
  tops.map((top, i): Span => {
    const column = i % 2 === 0 ? first : second;
    return [column.left, column.right, top];
  });

/**
 * 큰 방(#4, 묶음 레-3, PLAN 2.10의 구조와 방마다 맡는 장치). 큰 기계가 있는 복도(gi-hall-2)와 그 윗부분(gi-hall-2-upper)이다.
 * 바닥에서 첫째 칸과 둘째 칸(TALK_RUNGS)에 오르면 둘째 칸에 보스와 같은 인물이 서 있고, 그 칸의 오른쪽 끝을 불로만 태우는 가시덤불(THORN_4)이
 * 막는다. 덤불 너머로 두 줄 발판(LOOP_RUNGS)이 윗부분의 오른쪽으로 올라가고, 그림 오른쪽 바깥의 검은 자리를 지나 위층 왼쪽 방(gi-west-1)
 * 바닥의 뚜껑(LID)을 아래에서 뚫고 올라선다. 이것이 큰 방의 고리다. 덤불은 #5에서 불 무기를 얻은 뒤 돌아와 태운다.
 * 바닥, 첫째 칸, 둘째 칸 어디에서도 대시 점프로 덤불 너머의 칸에 닿지 않는다(첫 고리 칸은 바닥에서 3.4m 위다).
 * 오른쪽 문(#4의 문, 4110)은 바닥 길만 막는다. 고리의 두 줄은 문 위를 건너지만, 고리에 오르려면 불이 있어야 하고 불은 문 너머(#5)에 있다.
 * 칸의 두께, 가로 틈(1.4m), 높이 차(약 1.16m)는 PLAN 9.2의 치수다. 그림의 3.1m 천장 띠(위 끝 -2058부터) 안에는 놓지 않는다.
 * 2026-12-14 전에는 2460~3390의 두 줄에 10칸을 놓고 맨 위 칸에 숨은 무기를 두었다.
 */
const HALL_FLOOR = 719;
export const THORN_4 = 'scene-4-thorn';
const TALK_RUNGS: readonly Span[] = [
  [2460, 2820, 547],
  [3030, 3390, 375],
];
/** 고리의 두 줄. 덤불 너머 첫 칸은 왼쪽 줄이고, 둘째 칸에서 1.4m 오른쪽이다. */
const LOOP_LEFT: Column = { left: 3600, right: 3960 };
const LOOP_RIGHT: Column = { left: 4170, right: 4480 };
/**
 * 그림 오른쪽 바깥(검은 자리)의 칸. 열셋째 칸(BRIDGE_COLUMN)은 계단 건물 밑에서 뚜껑 밑까지 이어진 긴 칸이고 0.73m만 높여 둔다.
 * 그 위 다섯 칸은 뚜껑 밑의 한 줄(CHUTE)에 0.84m씩 겹쳐 놓아, 긴 칸의 오른쪽 끝으로 걸어가 제자리에서 뛰며 한쪽 발판을 차례로 뚫고 오른다.
 * 점프를 짧게 눌러도(올라가는 높이 1.13m) 닿는 높이다. 한 줄 칸이 좁아(1.13m) 옆에서 뛰어 건너면 지나쳐 떨어져서, 밑을 긴 칸으로 받쳤다.
 * 위층 왼쪽 방의 계단 건물(4835 왼쪽) 밑에서는 머리가 걸려 그 오른쪽에 둔다. 뚜껑을 왼쪽으로 붙여, 뚜껑 오른쪽 바닥에
 * #7의 덫과 경비 몬스터 2가 설 자리(그림 끝 6002까지)를 남긴다.
 */
const CHUTE_RIGHT = 5080;
const BRIDGE_COLUMN: Column = { left: 4520, right: CHUTE_RIGHT };
const CHUTE: Column = { left: 4910, right: CHUTE_RIGHT };
/**
 * 위층 왼쪽 방 바닥의 뚜껑(2.10의 고리). 아래에서는 뚫고 오르고 위에서는 디디는 한쪽 발판이고, 그림이 올 때까지 임시 무늬로 칠한다.
 * 뚜껑 밑의 그림 속 땅(-2590~-2372)은 비워 검게 칠한다(HOLES). 계단 건물의 오른쪽 끝(4835)에서 덫 앞까지다.
 */
const LID = { left: 4835, right: 5100 };
/** 고리 칸의 위 끝. 그림 안의 두 줄 12칸은 첫 칸(203)에서 175px(1.17m)씩 오르고, 이어서 건물 밑 한 칸, 뚜껑까지 한 줄 다섯 칸이다. */
const HALL_STEP = 175;
/** 뚜껑의 위 끝. 위층 왼쪽 방의 아래층 바닥(WEST_FLOOR, 아래에서 정한다)과 같다. */
const LID_TOP = -2590;
const BRIDGE_RISE = 110;
const CHUTE_COUNT = 5;
const HALL_TOPS = Array.from({ length: 12 }, (_, i) => 203 - i * HALL_STEP);
const BRIDGE_TOP = HALL_TOPS[11] - BRIDGE_RISE;
const CHUTE_TOPS = Array.from({ length: CHUTE_COUNT }, (_, i) => Math.round(BRIDGE_TOP - ((i + 1) * (BRIDGE_TOP - LID_TOP)) / (CHUTE_COUNT + 1)));
const LOOP_RUNGS: readonly Span[] = [
  ...HALL_TOPS.map((top, i): Span => {
    const column = i % 2 === 0 ? LOOP_LEFT : LOOP_RIGHT;
    return [column.left, column.right, top];
  }),
  [BRIDGE_COLUMN.left, BRIDGE_COLUMN.right, BRIDGE_TOP],
  ...CHUTE_TOPS.map((top): Span => [CHUTE.left, CHUTE.right, top]),
];
/** 숨은 무기(독니)를 놓는 곁 발판. 고리의 아홉째 칸(왼쪽 줄)에서 왼쪽 위로 뛰어 오른다. 길에서 벗어난 자리다(2.10의 얻는 것의 자리). */
const FANG_LEDGE: Span = [2990, 3390, HALL_TOPS[8] - HALL_STEP];

/** 등이 달린 방의 긴 발판(그림). 바닥(738)에서 3.55m 위다. */
const LONG_PLATFORM = { left: 5686, right: 6926, top: 206, bottom: 236 };
/**
 * 긴 발판의 왼쪽 끝으로 오르는 임시 계단 둘. 왼쪽에서 오는 토리가 방향을 바꾸지 않고 세 번 뛰어 긴 발판에 오르고, 긴 발판을 걸어 오른쪽 끝의
 * 사다리로 간다. 왼쪽에서 오를 때의 높이 차는 셋 다 1.15~1.17m(172~176px)이고 가로 틈은 1.4m다. 등이 달린 방 바닥(738)에서 첫 칸으로
 * 뛰면 1.25m(187px)다. 첫 칸은 큰 기계가 있는 복도와 등이 달린 방 사이의 빈자리 위에 있다.
 * 처음(묶음 가-1, 가-2b 1부)에는 긴 발판의 오른쪽에서 올랐다. 구멍 위의 발판, 그 옆 기둥, 계단 둘, 바닥 오른쪽 끝의 턱까지 임시 조각 다섯이
 * 구멍 둘레에 몰려 있었고, 발판 밑으로 들어가 뛰면 머리가 걸렸다(known-issues 50번).
 */
const PLATFORM_STEPS: readonly Span[] = [
  [4546, 4906, 551],
  [5116, 5476, 379],
];

/**
 * 세로 통로의 사다리. 등이 달린 방의 긴 발판(위 끝 206)에서 디자인 담당의 통로 발판(159:68, 위 끝 -1460)까지 9칸을 두 줄로 번갈아 오른다.
 * 왼쪽 줄은 디자인 담당의 발판 밑(오른쪽 끝 6539)에, 오른쪽 줄은 긴 발판의 오른쪽 끝 위에 맞췄다. 그 위의 임시 발판 둘과 위층 복도 입구까지
 * 같은 두 줄이라 가로 틈이 모두 1.4m다. 높이 차는 1.1m(164~165px)이고 맨 위 두 번만 1.17m(175px)다. 왼쪽 줄의 맨 위 칸(-1110)을
 * 디자인 담당의 발판 밑면(-1373)에서 1.75m 아래에 두려는 것이다. 사다리에서 떨어지면 긴 발판이나 등이 달린 방 바닥에 내려선다.
 * 처음(2026-11-30)에는 12칸을 높이 차 0.85m로 긴 발판의 오른쪽 끝 위와 그 오른쪽(바닥의 구멍 위)에 놓았다.
 */
const SHAFT_LEFT: Column = { left: 6179, right: 6539 };
const SHAFT_RIGHT: Column = { left: 6749, right: 7109 };
/** 긴 발판에서 오른쪽 줄의 첫 칸으로 뛰어 오른다. 맨 위 칸(오른쪽 줄, -1285)에서 디자인 담당의 발판으로 뛴다. */
const LADDER_TOPS = [41, -123, -288, -452, -617, -781, -946, -1110, -1285];
/** 디자인 담당이 그린 통로 발판 둘. 159:68은 왼쪽, 159:67은 오른쪽 위에서 위층 복도 바닥으로 이어진다. */
const DESIGNER_LOW = { left: 6002, right: 6539, top: -1460, bottom: -1373 };
const DESIGNER_HIGH = { left: 6922, right: 7636, top: -1889, bottom: -1774 };
/** 위층 복도와 결투장 윗단의 바닥 선 */
const UPPER_FLOOR = -1889;
/** 결투장 바닥 판의 앞 끝(그림에서 잰 값) */
const ARENA_FLOOR = -1452;

const ladder = slabs(zigzag(SHAFT_RIGHT, SHAFT_LEFT, LADDER_TOPS), RUNG, 'added');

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
 * 아랫면을 입구 바닥에서 0.67m 위에 둔다(2026-12-05에 지운 구멍 위 임시 발판은 0.59m로도 밑을 걸어 지나갔다). 처음에는 윗면이 바닥 위 1.21m라 세로 통로를
 * 올라와 서는 자리에서 뛸 수 있는 폭이 0.55m였고, 0.88m로 낮춰 0.80m(첫 발판 왼쪽 끝 1.0~1.7m 앞), 복도 쪽에서 2.25m가 됐다(2026-12-03 측정).
 * 마지막 발판은 띠의 오른쪽 끝에 붙어 턱처럼 오른다.
 */
const WEST_RUNGS = [
  { left: 7297, right: 7636, top: -2020 },
  { left: 7297, right: 7636, top: -2313 },
  { left: 6672, right: 7087, top: -2451 },
];

/*
 * 곁방(묶음 가-2b 1부). 위층 왼쪽 끝 방(159:75)에는 드나드는 길이 다 그려져 있지 않다(PLAN 9.1). 2026-12-02에 사용자가 임시 발판으로
 * 드나들게 하기로 정했다. 임시 발판은 9.2의 치수(두께 0.2m, 가로 틈 1.4m, 높이 차 1.0~1.2m)로 놓고, 디자인 담당의 답이 오면 2부에서 고친다(PLAN 9.3).
 * 등이 달린 방 아래로 내려가는 그림(159:63)과 폐품 방(159:64)도 그렇게 드나들었는데, 2026-12-12에 기획 담당이 팀에서 아래쪽을 없애기로
 * 했다며 계단과 임시 발판을 다 지우고 바닥을 검게 이어 달라고 해서 뺐다(PLAN 11.10).
 */

/** 위층 왼쪽 끝 방의 바닥(그림 아래쪽의 젖은 바닥 앞 끝)과 그림의 아래 끝 */
const FAR_WEST_FLOOR = -2215;
const FAR_WEST_BOTTOM = -2058;
/** 위층 왼쪽 끝 방의 높은 받침대(그림). 왼쪽의 기둥과 아래의 철골은 부딪히지 않는 그림이다. */
const FAR_WEST_DECK = { left: 1550, right: 2450, top: -3160, bottom: -3110 };
/**
 * 위층 왼쪽 끝 방의 바닥에서 받침대로 돌아오는 임시 발판 5개. 받침대 왼쪽에 두 줄로 번갈아 놓았다. 높이 차는 1.05m(157~158px)이고,
 * 마지막 발판에서 받침대까지도 가로 틈이 1.4m다. 처음에는 6개를 높이 차 0.9m로 놓았다.
 * 세로 통로 왼쪽 위 방의 지붕 끝과 받침대 사이(4m, 그 사이는 어두운 건물)는 비탈(FAR_WEST_RAMP)로 잇는다.
 * 이 방은 첫 전투(#8)를 하는 곳이라, 이 발판 5개는 싸움이 시작되면 사라지고 이기면 다시 생긴다(PLAN 2.8, 10절 묶음 파, vanishWith).
 */
const FAR_WEST_RUNGS = zigzag({ left: 1000, right: 1340 }, { left: 430, right: 790 }, [-2372, -2530, -2687, -2845, -3002]);
/**
 * 받침대 오른쪽 끝에서 지붕 왼쪽 끝까지 걸어서 오르내리는 임시 비탈(약 7도). 처음에는 그 사이에 폭 1.4m 다리 발판을 두고 양쪽으로 뛰게 했는데,
 * 발판 끝 가까이에서 뛰는 사람 흉내로는 어느 자리에서도 건너지 못했다(2026-12-03).
 */
const FAR_WEST_RAMP: readonly (readonly [number, number])[] = [
  [FAR_WEST_DECK.right, FAR_WEST_DECK.top],
  [3050, -3238],
];

/** 첫 전투(#8)의 결투 이름. 상태의 duelsWon에 이 이름으로 적힌다. */
const DUEL_8 = 'scene-8-duel';

/**
 * #1의 뛰어넘는 턱(PLAN 2.10의 방마다 맡는 장치, 묶음 레-2). 시작 자리에서 1.7m 앞, 친구 인물 앞에 놓은 임시 블록이라
 * 걷기, 점프, 꼬리 공격(인물, 나무상자, 작은 경비 몬스터)의 차례가 된다. 높이 0.8m(120px)는
 * 걸어 오르는 턱(torso.stepHeight)보다 높고 보통 점프(1.33m)보다 0.2m 넘게 낮다. 폭은 1.2m다. 자리값이다.
 */
const VILLAGE_LEDGE = { left: -7380, right: -7200, height: 120 };
/** 마을 첫째 장의 바닥 선 */
const VILLAGE_FLOOR = 1813;

const TERRAIN: readonly TerrainData[] = [
  // 마을 첫째 장. 맨 아래 검은 띠의 윗변이다.
  ...floor([[-7939, VILLAGE_FLOOR], [-5150, VILLAGE_FLOOR]], 2013, 'picture'),
  block(VILLAGE_LEDGE.left, VILLAGE_LEDGE.right, VILLAGE_FLOOR - VILLAGE_LEDGE.height, VILLAGE_FLOOR, 'added'),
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
  // 큰 방(#4): 인물이 선 칸까지의 두 칸, 덤불 너머의 고리, 독니의 곁 발판, 위층 왼쪽 방 바닥의 뚜껑
  ...slabs(TALK_RUNGS, RUNG, 'added'),
  ...slabs(LOOP_RUNGS, RUNG, 'added'),
  ...slabs([FANG_LEDGE], RUNG, 'added'),
  platform(block(LID.left, LID.right, WEST_FLOOR, WEST_FLOOR + RUNG, 'added')),
  // 큰 기계가 있는 복도와 등이 달린 방 사이는 그림이 없어 검다
  ...floor([[4138, 719], [5076, 738]], 1000, 'added'),
  // 등이 달린 방. 그림에는 오른쪽 바닥에 아래로 내려가는 구멍(7226~7956)이 있지만, 2026-12-12에 기획 담당이 아래쪽을 없애기로 했다며
  // 검은 바닥으로 이어 달라고 해서 메웠다. 그림의 검은 바닥이 끊긴 폭(7200~8000)을 그림의 땅과 같은 검정으로 칠한다.
  ...floor([[5076, 738], [7200, 738]], 1000, 'picture'),
  ...floor([[7200, 738], [8000, 738]], 1000, 'black'),
  ...floor([[8000, 738], [8459, 738]], 1000, 'picture'),
  // 등이 달린 방의 긴 발판(그림)과 거기로 오르는 임시 계단
  platform(block(LONG_PLATFORM.left, LONG_PLATFORM.right, LONG_PLATFORM.top, LONG_PLATFORM.bottom, 'picture')),
  ...slabs(PLATFORM_STEPS, RUNG, 'added'),
  // 세로 통로
  ...ladder,
  platform(block(DESIGNER_LOW.left, DESIGNER_LOW.right, DESIGNER_LOW.top, DESIGNER_LOW.bottom, 'picture')),
  // 디자인 담당의 두 발판 사이를 잇는 임시 발판 둘과 입구를 늘린 조각. 높이 차는 0.93~0.99m(140~149px)로, 두 발판의 높이 차(2.86m)를
  // 세 번에 나눈 값이라 더 띄우지 못한다. 첫째는 2.0m에서 2.67m로 늘렸다. 왼쪽 아래 발판에서 뛰어 4m/s로 내려앉은 뒤 돌아서면 오른쪽 끝에서 떨어졌다(2026-12-03)
  platform(block(SHAFT_RIGHT.left, 7149, -1609, -1609 + RUNG, 'added')),
  platform(block(DESIGNER_LOW.left, DESIGNER_LOW.right, -1749, -1749 + RUNG, 'added')),
  // 위층 복도 입구 발판(159:67)의 왼쪽 끝을 같은 높이로 늘린다. 왼쪽 아래 발판에서 1.4m 틈을 두고 뛰어 오른다.
  platform(block(SHAFT_RIGHT.left, DESIGNER_HIGH.left, UPPER_FLOOR, UPPER_FLOOR + RUNG, 'added')),
  platform(block(DESIGNER_HIGH.left, DESIGNER_HIGH.right, DESIGNER_HIGH.top, DESIGNER_HIGH.bottom, 'picture')),
  // 그 위의 발판(159:69). 2026-12-14 전에는 복도 입구에서 뛰면 머리가 닿아 임시 발판을 거쳐 올라섰다. 한쪽 발판이라 밑에서 뚫고 오른다.
  platform(block(6550, 7087, -2174, -2087, 'picture')),
  ...WEST_RUNGS.map(({ left, right, top }) => platform(block(left, right, top, top + RUNG, 'added'))),
  // 세로 통로 왼쪽 위의 방. 바닥과 띠, 건물의 계단과 지붕.
  block(LID.right, 6672, WEST_FLOOR, WEST_BOTTOM, 'picture'),
  ...WEST_STEPS.map(([left, right, top]) => block(left, right, top, WEST_BOTTOM, 'picture')),
  // 위층 복도 두 장(그림 아래 끝 115px이 바닥 판이다)
  block(7636, 14407, UPPER_FLOOR, -1774, 'picture'),
  // 결투장 윗단. 복도에서 이어지고, 오른쪽 끝에서 결투장 바닥으로 2.9m 내려간다.
  block(14407, 15317, UPPER_FLOOR, ARENA_FLOOR, 'picture'),
  block(15317, 17779, ARENA_FLOOR, -1396, 'picture'),
  // 위층 왼쪽 끝 방. 바닥, 높은 받침대, 지붕으로 가는 비탈, 가는 임시 발판. 오른쪽 아래는 왼쪽 위 방의 건물 밑이라 벽으로 막는다.
  block(-808, 3110, FAR_WEST_FLOOR, FAR_WEST_BOTTOM, 'picture'),
  platform(block(FAR_WEST_DECK.left, FAR_WEST_DECK.right, FAR_WEST_DECK.top, FAR_WEST_DECK.bottom, 'picture')),
  ...floor(FAR_WEST_RAMP, FAR_WEST_DECK.bottom, 'added'),
  ...slabs(FAR_WEST_RUNGS, RUNG, 'added').map((piece) => ({ ...piece, vanishWith: DUEL_8 })),
  block(3060, 3110, WEST_BOTTOM, FAR_WEST_FLOOR, 'picture'),
  // 방의 테두리. 그림 바깥(검은 자리)에 세운다. 세로 통로의 왼쪽 벽은 왼쪽 위 방의 바닥 밑부터다.
  block(-7989, -7939, -3225, 2013, 'edge'),
  block(8459, 8509, -473, 1000, 'edge'),
  block(5952, 6002, WEST_BOTTOM, -473, 'edge'),
  block(7636, 7686, -1774, -473, 'edge'),
  block(17779, 17829, -3225, -1396, 'edge'),
  block(-858, -808, -3737, FAR_WEST_BOTTOM, 'edge'),
];

/** 결투장(#10, 보스전을 할 곳)의 왼쪽 끝과 오른쪽 끝(피그마 px). 결투장 윗단의 오른쪽 끝(15317)에서 150px(1m) 떨어져 시작한다. */
const ARENA_LEFT = 15467;
const ARENA_RIGHT = 17567;

/** 결투장(#10)의 자리. 너비 14m(2100px)이고 바닥 위 4.5m까지 비어 있다. 결투 1은 묶음 파에서 #8로 옮겼고, 묶음 하에서 보스전을 놓는다. */
export const GI_ARENA = { left: m(ARENA_LEFT), right: m(ARENA_RIGHT), floorY: m(ARENA_FLOOR) };

/** x에서 near에 가장 가까운 땅 윗면의 자리(발밑 가운데). x와 near는 피그마 px이고, 돌려주는 값은 방 좌표(m)다. */
function onGround(x: number, near: number): Point {
  const tops = surfacesAt(TERRAIN, m(x));
  const y = tops.sort((a, b) => Math.abs(a - m(near)) - Math.abs(b - m(near)))[0];
  if (y === undefined) throw new Error(`피그마 x ${x}에 땅이 없다`);
  return { x: m(x), y };
}

/**
 * 뛰어도 넘지 못하는 문의 폭과 높이(m). 보통 점프로는 머리가 약 2.2m까지 오르고(PLAN 9.2), 대시 점프(2.4m)로는 약 3.3m까지 오른다.
 * 그래서 묶음 타에서 2.8m를 4.2m로 올렸다(tests/hazards.test.ts). 체험판(방 4)의 문은 대시 점프가 없던 때의 2.8m 그대로다.
 */
const DOOR = { width: 0.3, height: 4.2 };
/** 인물에서 문까지(피그마 px). 1.2m라 문 앞에 선 토리가 인물에게 말을 걸 수 있다(talk.talkRange 1.4m). */
const DOOR_AHEAD = 180;

/**
 * 대화하는 인물 다섯 자리(PLAN 2.1, 2.8의 둘째 표, 10절 묶음 카). 자리는 기획 담당이 맵 화면 위에 얹은 표시에서 어림한 값이라
 * 오차가 1m쯤이고, 모두 자리값이다. 디자인 담당이 맵 그림을 고치면 다시 놓는다. 인물은 그림이 올 때까지 역할마다 색이 다른 도형이다.
 * 말을 걸어도 저장하지 않는다. #4와 #10에서는 말을 걸어야 문이 열린다. 이름과 대사는 config/dialogue.ts에 있다.
 *
 * #4의 인물은 2026-12-08에 기획 담당이 큰 방을 오르는 임시 발판(GIANT_ROOM_RUNGS)의 둘째 칸 위로 옮겼다(디자인 담당의 의견, PLAN 11.7).
 * 길 한가운데에 서 있으면 플레이어가 위로 올라가 보지 않는다는 것이 이유다. 정리의 표시는 둘째 칸(3030~3390, 바닥에서 2.3m)의
 * 오른쪽 3분의 1쯤(3270)이다. 복도 바닥이나 첫째 칸에서는 말을 걸 수 없고(talk.talkBelow, talkRange), 둘째 칸에 올라야 걸 수 있다.
 * 문은 예전 자리(4110) 그대로이고 큰 방의 위 끝(-2058)까지 막는다. 문 왼쪽에 임시 발판(꼭대기가 바닥에서 11.5m)이 있어,
 * 2.8m짜리 문은 발판에서 오른쪽으로 뛰어내리면 넘어간다. 문은 맵 그림 안(오른쪽 끝 4138)에 있어야 보인다. 그림의 오른쪽은
 * 그림이 없는 검은 자리라 어두운 문이 보이지 않는다.
 * #10의 인물과 문은 12월 5일까지 기록관과 문이 있던 자리 그대로다. 결투장 윗단에 서서, 결투장 바닥으로 내려서는 길을 문으로 막는다.
 * 인물은 결투장 왼쪽 끝에서 450px(3m), 문은 270px(1.8m) 앞이고, 문은 윗단의 오른쪽 끝에서 120px 앞이다.
 */
const FRIEND_X = -7030;
const BOSS_2_X = -4330;
const BOSS_4_X = 3130;
const DOOR_4_X = 4110;
const HOST_X = ARENA_LEFT - 450;
const TALKERS: readonly TalkerData[] = [
  { id: 'scene-1-friend', role: 'friend', ...onGround(FRIEND_X, 1813), lines: 'scene-1-friend', door: null },
  { id: 'scene-2-boss', role: 'boss', ...onGround(BOSS_2_X, 1600), lines: 'scene-2-boss', door: null },
  {
    id: 'scene-4-boss',
    role: 'boss',
    ...at(BOSS_4_X, TALK_RUNGS[1][2]),
    lines: 'scene-4-boss',
    // 바닥 길만 막는다(묶음 레-3). 위로는 고리의 두 줄이 문 위를 건넌다
    door: { ...at(DOOR_4_X, HALL_FLOOR), ...DOOR },
  },
  {
    id: 'scene-10-host',
    role: 'host',
    ...at(HOST_X, UPPER_FLOOR),
    lines: 'scene-10-host',
    door: { ...at(HOST_X + DOOR_AHEAD, UPPER_FLOOR), ...DOOR },
  },
];

/** 저장 지점의 네모. 입구의 땅(floor, 피그마 px)에서 위로 4m, 아래로 0.5m를 덮는 세로 띠다. left와 right도 피그마 px이다. */
function saveBand(left: number, right: number, floor: number): NonNullable<SceneData['save']> {
  return { x: m(left), y: m(floor) - 4, width: m(right - left), height: 4.5 };
}

/**
 * 장면 열 개(PLAN 2.8, 10절 묶음 카). 기획 담당의 장면별 정리의 #1~#10이고, 장면마다 맵 그림 한두 장에 대응한다.
 * 들어서는 자리(entry)는 그 장면의 그림에 걸어 들어온 쪽의 끝에서 1~3m 안쪽의 땅이고, 회귀와 디버그의 장면 건너뛰기가 여기에 세운다.
 * 끊기는 선 앞의 검은 구조물(FOREGROUNDS)에 가리지 않게 선에서 1m 넘게 띄웠다. 자리는 모두 자리값이다.
 * 저장 지점은 #2, #7, #9의 입구 셋이다(PLAN 2.2). 토리가 그 띠를 처음 지날 때 화면에 알리지 않고 저장한다.
 * - #2: 마을 둘째 그림의 왼쪽 끝, 이음매의 임시 오르막을 다 오른 자리다. 덫(-3120)과 인물(-4330)보다 왼쪽이다.
 * - #6: 세로 통로 그림 안의 첫 임시 발판(오른쪽 줄, 위 끝 -617) 위다. 다음 발판이 왼쪽 줄이라 왼쪽을 본다.
 * - #7: 오른쪽(세로 통로)에서 들어와 왼쪽으로 간다. #8에서 되돌아 나올 때 이 띠를 다시 지나지만 이미 저장한 지점이라 저장하지 않는다.
 * - #8: 세로 통로 왼쪽 위 방의 지붕에서 임시 비탈을 내려와 들어선다. 끊기는 선(3110)의 왼쪽이다.
 * - #9: 위층 복도의 입구(7636)에서 3m 안쪽이다. 세로 통로를 올라 #7로 가는 길에 입구 앞 발판(6922~7636)을 디디므로, 그때 저장되지 않게
 *   띠를 입구에서 2m 안쪽부터 둔다. 열쇠 문(KEY_DOORS, 묶음 파)은 입구와 이 띠 사이(7716)에 있어, 문을 지난 뒤에 저장한다.
 * arrivalRewinds는 걸어서 그 장면에 왔을 때의 회귀 횟수다. 정리에서 첫 절단은 #2에서 반드시 겪으므로 #3부터 1이다.
 * 첫 전투와 보스전에서 자르는 것은 플레이어가 고르므로 세지 않는다.
 */
const SCENES: readonly SceneData[] = [
  { number: 1, pictures: ['gi-village-1'], entry: { ...onGround(-7639, 1813), facing: 1 }, arrivalRewinds: 0 },
  {
    number: 2,
    pictures: ['gi-village-2'],
    entry: { ...onGround(-4700, 1670), facing: 1 },
    save: saveBand(-4741, -4441, 1678),
    arrivalRewinds: 0,
  },
  { number: 3, pictures: ['gi-hall-1'], entry: { ...onGround(-1400, 669), facing: 1 }, arrivalRewinds: 1 },
  { number: 4, pictures: ['gi-hall-2', 'gi-hall-2-upper'], entry: { ...onGround(1400, 719), facing: 1 }, arrivalRewinds: 1 },
  { number: 5, pictures: ['gi-hall-3'], entry: { ...onGround(5226, 738), facing: 1 }, arrivalRewinds: 1 },
  { number: 6, pictures: ['gi-shaft'], entry: { ...onGround(6929, -617), facing: -1 }, arrivalRewinds: 1 },
  {
    number: 7,
    pictures: ['gi-west-1'],
    entry: { ...onGround(5940, WEST_FLOOR), facing: -1 },
    // 오른쪽(세로 통로)에서 들어오는 입구와 큰 방의 고리로 뚜껑을 지나 들어오는 입구(묶음 레-3, PLAN 2.10)
    save: saveBand(5740, 6002, WEST_FLOOR),
    alsoSave: [saveBand(LID.left, LID.right, WEST_FLOOR)],
    arrivalRewinds: 1,
  },
  { number: 8, pictures: ['gi-west-2'], entry: { ...onGround(2900, -3218), facing: -1 }, arrivalRewinds: 1 },
  {
    number: 9,
    pictures: ['gi-upper-1', 'gi-upper-2'],
    entry: { ...onGround(8086, UPPER_FLOOR), facing: 1 },
    save: saveBand(7936, 8236, UPPER_FLOOR),
    arrivalRewinds: 1,
  },
  { number: 10, pictures: ['gi-arena'], entry: { ...onGround(14557, UPPER_FLOOR), facing: 1 }, arrivalRewinds: 1 },
];

/**
 * 첫 전투(#8, PLAN 2.1과 2.8, 10절 묶음 파). 12월 6일까지 결투장(#10)에 있던 결투 1을 위층 왼쪽 끝 방(gi-west-2)으로 옮겼다.
 * 토리는 오른쪽 위의 지붕에서 비탈과 받침대를 지나 임시 발판 5개(FAR_WEST_RUNGS)로 바닥에 내려선다. 바닥에 내려서서 상대 쪽으로 걸어가
 * 몸통 중심이 받침대 왼쪽 끝 아래(START_8)를 넘으면 발판이 사라지고 싸움이 시작된다. 받침대(바닥에서 6.3m)는 대시 점프로도 닿지 않아,
 * 싸우는 동안에는 돌아가지 못한다. 이기면 발판이 다시 생기고 열쇠(KEYS)가 나온다.
 * 싸우는 자리의 오른쪽 끝은 방의 벽(3060)이고, 왼쪽 끝은 결투가 시작될 때 닫히는 벽(ARENA_8_LEFT)이다. 방 전체(-808~3060)는 폭이 25.8m라
 * 대시로 돌진을 지나가면 상대가 토리 뒤로 15m 넘게 달려가 벽에 부딪혔고, 굳은 1.5초 안에 걸어서 닿지 못했다. 그래서 왼쪽에 벽을 세워
 * 예전 결투장과 비슷한 폭(14.4m)으로 좁혔다. 벽은 발판의 두 줄(430~790, 1000~1340) 사이에 서서 발판에 걸리지 않는다.
 * 상대는 기획 담당이 짚은 93%(2840)에 선다. 자리와 폭은 모두 자리값이다. 상대와 토리는 번호로만 부른다.
 */
const ARENA_8_LEFT = 895;
const START_8 = 1550;
/**
 * 보스전(#10, PLAN 2.1과 2.8, 10절 묶음 하). 경기 진행자에게 말을 걸어 문을 열고 윗단에서 결투장 바닥으로 내려서서, 몸통 중심이
 * 결투장 왼쪽 끝에서 2m 안쪽(START_10)을 넘으면 보스의 대사가 뜨고, 닫으면 양 끝에 벽이 서고 싸움이 시작된다. 왼쪽 벽은 윗단 끝에서
 * 1m 오른쪽이라 내려선 토리가 벽에 걸리지 않는다. 보스는 기획 담당이 짚은 79%(17070)에 선다. 이기거나 지면 엔딩의 선택지가 뜬다.
 * 전광판 번호의 셋은 자리표시다. 자리는 모두 자리값이다.
 */
const DUEL_10 = 'scene-10-boss';
const START_10 = ARENA_LEFT + 300;
const BOSS_10_X = 17070;
const DUELS: readonly DuelData[] = [
  {
    id: DUEL_8,
    left: m(ARENA_8_LEFT),
    right: m(3060),
    floorY: m(FAR_WEST_FLOOR),
    startX: m(START_8),
    // 바닥에서 2m 안이어야 시작한다. 받침대(6.3m)와 맨 아래 발판(1.05m) 위를 지날 때는 시작하지 않는다.
    startAbove: 2,
    opponent: 'opponent-1',
    opponentX: m(2840),
    numbers: ['번호 1', '번호 2'],
  },
  {
    id: DUEL_10,
    left: m(ARENA_LEFT),
    right: m(ARENA_RIGHT),
    floorY: m(ARENA_FLOOR),
    startX: m(START_10),
    // 윗단(바닥에서 2.9m)을 지날 때는 시작하지 않는다
    startAbove: 2,
    opponent: 'boss',
    opponentX: m(BOSS_10_X),
    numbers: ['번호 1', '번호 3'],
    finale: true,
    intro: 'scene-10-boss-before',
    rally: 'scene-10-boss-phase2',
    outro: 'scene-10-boss-won',
    speaker: 'boss',
  },
];

/**
 * 길에 놓인 무기 셋(PLAN 2.4, 2.8, 10절 묶음 거). 자리는 기획 담당이 맵 화면 위에 얹은 표시에서 어림한 값이고 모두 자리값이다.
 * - 숨은 무기(#4): 큰 방의 고리에서 벗어난 곁 발판(FANG_LEDGE) 가운데다(묶음 레-3, PLAN 2.10). 그 전에는 오르는 발판의 맨 위 칸이었다.
 * - 근접 강타 무기(#5, 불을 뿜는 스프레이): 긴 발판으로 오르는 임시 계단의 둘째 칸(PLATFORM_STEPS) 가운데다. 2026-12-12에 기획 담당이
 *   경비 몬스터 1을 만나기 전에 얻어 싸움에 쓰게 하자며 이 칸으로 옮겼다(피그마의 정리도 고쳤다고 했다). 그 전에는 바닥의 구멍 건너편(8200)에
 *   있어 대시 점프로 건너 얻었는데, 길에서 벗어난 자리라 굳이 가지 않을 것 같다고 했다.
 * - 빠른 무기(#7)는 2026-12-08에 기획 담당이 빼기로 해서 방에 놓지 않는다(PLAN 11.7). 세로 통로 왼쪽 위 방의 지붕, 그림의 22%(3700)에
 *   있었다. 무기의 값과 동작(config/weapons.ts, moves.ts)은 남겨 두어, 다시 넣으려면 아래에 { kind: 'quick', ...onGround(3700, -3238) }을 더한다.
 * - 덩굴을 끊는 무기(#9): 위층 복도의 가운데(CUTTER_X)다. 앞쪽 절반의 덩굴과 바위를 지난 뒤 얻고, 뒤쪽 절반의 장치를 멀리서 끊어 보게 한다
 *   (묶음 레-6, PLAN 2.10). 그 전에는 둘째 그림의 85%(13900)였다.
 */

const SPRAY_STEP = PLATFORM_STEPS[1];
/** 위층 복도(7716~14407)의 가운데. 자리값이다. */
const CUTTER_X = 11060;
const WEAPONS: readonly WeaponData[] = [
  { kind: 'hidden', ...at((FANG_LEDGE[0] + FANG_LEDGE[1]) / 2, FANG_LEDGE[2]) },
  { kind: 'heavy', ...at((SPRAY_STEP[0] + SPRAY_STEP[1]) / 2, SPRAY_STEP[2]) },
  { kind: 'cutter', ...onGround(CUTTER_X, UPPER_FLOOR) },
];

/**
 * 큰 경비 몬스터 둘(PLAN 2.1, 2.8, 10절 묶음 거). 덩치가 커서 몸이 1.18m × 1.8m다. 체력은 맨꼬리로 1은 6번, 2는 3번 맞으면 쓰러지는 값이다(11.5의 5번).
 * 정수(6, 3)로 두면 근접 강타 무기(1.4배)로도 2를 3번 쳐야 해서(3 ÷ 1.4 = 2.1) 무기를 단 맛이 없다. 그래서 끝을 조금 깎아 맨꼬리로는
 * 6번째와 3번째에 쓰러지고, 근접 강타 무기로는 4번과 2번, 숨은 무기(1.6배)로도 4번과 2번, 빠른 무기(0.8배)로는 7번과 4번에 쓰러지게 했다.
 * - 1(#5): 정리의 표시는 긴 발판의 오른쪽, 사다리 앞(6750~6926)인데, 거기에 서면 사다리 첫 칸(바로 위 1.1m) 밑에 들고, 몬스터 왼쪽에서
 *   대시 점프로 사다리의 왼쪽 줄(6179~6539, 긴 발판에서 2.2m 위)에 올라 몬스터를 건너뛴다. 그래서 세로 통로의 왼쪽 벽(6002)이 긴 발판에
 *   닿는 자리에 세워, 몬스터의 벽이 통로 왼쪽 벽과 이어져 사다리 전체를 막게 했다. 몸의 오른쪽 끝이 사다리 왼쪽 줄의 왼쪽 끝(6179)보다 안쪽이다.
 *   막는 높이는 긴 발판에서 등이 달린 방 그림의 위 끝(-473)까지다. 몬스터 앞(긴 발판의 왼쪽 끝까지)은 2.1m라 밀치기를 세게 하면 떨어진다.
 * - 2(#7): 세로 통로 왼쪽 위 방의 아래층, 덫과 #7의 입구 사이(GUARD_7_X)다. 오른쪽에서 오는 토리를 본다. 막는 높이는 문과 같은 4.2m다.
 */
const GUARD_SIZE = { width: 1.18, height: 1.8 };
/** 경비 몬스터 2의 자리. 묶음 레-3에서 뚜껑(LID)과 덫의 오른쪽으로 옮겼다. 뚜껑으로 들어오면 몬스터의 왼쪽에 선다(PLAN 2.10의 #7). 그 전에는 5120이었다. */
const GUARD_7_X = 5330;
/**
 * #4의 작은 경비 몬스터 셋(2026-12-08, PLAN 2.3과 11.7). 디자인 담당이 이쯤에 작은 몬스터 두세 마리가 나오면 좋겠다고 했고, 기획 담당이
 * 인물 위로 오르는 길에 경비 몬스터 3마리를 놓자고 했다. 정리의 작은 세모는 임시 발판(GIANT_ROOM_RUNGS)의 셋째, 여섯째, 아홉째 칸 위다.
 * 큰 것과 같은 그림을 0.61배로 그린다(키 1.1m, 폭 0.72m). 숨은 무기로 가는 길에만 있어서, 가야 하는 길은 막지 않는다.
 * - 칸의 먼 쪽 끝(토리가 올라오는 줄의 반대쪽)에서 0.1m 안쪽에 서서 올라오는 쪽을 본다. 세모는 칸의 가운데쯤(2682, 3233, 약 2752)인데,
 *   가운데에 세우면 올라서는 쪽에 0.84m만 남아 내려설 자리가 없다. 먼 쪽 끝에 세우면 1.58m가 남는다. 세모와 0.6~1.5m 다르다.
 * - 칸에 올라서면 예고를 시작하고(guard.noticeRange 1.6m), 밀치기에 맞으면 올라온 쪽으로 0.6m 밀려나 칸의 끝에 선다(2026-12-08에 잰 값).
 *   칸의 바깥쪽 끝 0.28m는 밀치기가 닿지 않는다. 길에 체력이 있으면(road.health) 맞을 때마다 한 칸 깎인다.
 * - 방어구가 없고(armor: false) 맨꼬리 한 번에 쓰러진다. 처음 만나는 적이라, 예고를 보고 치는 것만 익히면 되게 했다.
 * - 장면 번호를 적지 않아 밀치기에 맞아도 입구로 돌아가지 않는다.
 * - 막는 높이는 몸의 키라, 넘어가거나 머리 위에 설 수는 있다. 모두 자리값이다.
 */
const SMALL_GUARD = { width: 0.72, height: 1.1, blockHeight: 1.1, health: 1, armor: false };
/**
 * 고리 칸 위의 작은 경비 몬스터 하나(묶음 레-3). index는 LOOP_RUNGS의 몇째 칸인지(0부터)다. 칸의 먼 쪽 끝(토리가 올라오는 쪽의 반대)에서
 * 0.1m 안쪽에 서서 올라오는 쪽을 본다. 왼쪽 줄의 칸에는 오른쪽 아래 칸에서 올라오므로 왼쪽 끝에 서서 오른쪽을 본다.
 */
/** 작은 경비 몬스터가 서는 고리 칸(0부터). 넷째 칸마다 왼쪽 줄(2.4m 폭)에 선다. 오른쪽 줄은 2.07m라 올라설 자리(1.5m)가 남지 않는다. 자리값이다. */
const LOOP_GUARD_RUNGS = [2, 6, 10];
function loopGuard(index: number): GuardData {
  const [left, right, top] = LOOP_RUNGS[index];
  const fromRight = index % 2 === 0;
  const inset = (SMALL_GUARD.width / 2 + 0.1) * FIGMA_PER_M;
  return { id: `scene-4-guard-${index + 1}`, ...at(fromRight ? left + inset : right - inset, top), ...SMALL_GUARD, facing: fromRight ? 1 : -1 };
}
/** 땅 위(피그마 x, 바닥 높이 near 근처)에 선 작은 경비 몬스터. facing은 보는 쪽이다(오는 토리 쪽). 장면 번호를 적지 않아 밀려도 입구로 가지 않는다. */
function smallGuardOn(id: string, x: number, near: number, facing: 1 | -1): GuardData {
  return { id, ...onGround(x, near), ...SMALL_GUARD, facing };
}
/**
 * #1의 작은 경비 몬스터(PLAN 2.10, 묶음 레-2). 나무상자 다음, 마을 첫째 장의 오른쪽 끝 바닥에 서서 오는 토리를 본다. 맨꼬리 한 번에
 * 쓰러져, 친구 인물에게 배운 꼬리 공격을 상자 다음에 적에게 써 보게 한다. 자리값이다.
 */
const VILLAGE_GUARD_X = -5350;
const GUARDS: readonly GuardData[] = [
  smallGuardOn('scene-1-guard', VILLAGE_GUARD_X, VILLAGE_FLOOR, -1),
  ...LOOP_GUARD_RUNGS.map(loopGuard),
  // 위층 왼쪽 방의 지붕(묶음 레-5). 계단을 올라 지붕에 선 토리를 본다. #7과 #8 사이의 빈 걸음을 나눈다. 자리값이다
  smallGuardOn('scene-8-guard-roof', 3700, -3238, 1),
  {
    id: 'scene-5-guard',
    ...at(6002 + (GUARD_SIZE.width * FIGMA_PER_M) / 2, LONG_PLATFORM.top),
    ...GUARD_SIZE,
    blockHeight: m(LONG_PLATFORM.top + 473),
    health: 5.5,
    facing: -1,
    scene: 5,
  },
  { id: 'scene-7-guard', ...onGround(GUARD_7_X, WEST_FLOOR), ...GUARD_SIZE, blockHeight: DOOR.height, health: 2.7, facing: 1, scene: 7 },
];

/** #8의 첫 전투를 이기면 나오는 열쇠. 기획 담당이 짚은 gi-west-2의 73%(2050), 바닥 위다(PLAN 2.8). 자리값이다. */
const KEYS: readonly KeyData[] = [{ id: 'scene-8-key', ...onGround(2050, FAR_WEST_FLOOR), duel: DUEL_8 }];

/**
 * #9 입구의 열쇠 문(PLAN 2.4와 2.8의 [결정], 10절 묶음 파). 세로 통로를 오르면 #7로 들어가는 자리보다 아래에서 위층 복도가 먼저 열려 있어,
 * 막지 않으면 #7과 #8을 건너뛴다. 문은 복도 입구(7636)에서 80px(0.53m) 안쪽에 세워, 입구 앞 발판(6922~7636)과 #7로 오르는 임시 발판
 * 셋(WEST_RUNGS)을 막지 않는다. #9의 저장 띠(7936부터)보다 왼쪽이라 문을 지난 뒤에 저장한다.
 * 위 끝은 위층 복도 그림의 위 끝(-3225, 바닥에서 8.9m)이다. #7로 오르는 임시 발판(바닥에서 2.8m)이나 왼쪽 위 방의 바닥(4.7m)에서
 * 대시 점프로 오른쪽으로 뛰어도 머리가 약 3.3m 더 오를 뿐이라 넘지 못한다. 열쇠를 지닌 토리가 1.5m 안에 오면 열린다(config의 key.openRange).
 * 막는 방법(문, 덩굴, 생기는 발판)은 팀이 정하면 바꾼다(PLAN 11.5). 자리는 자리값이다.
 */
const KEY_DOOR_X = 7716;
const KEY_DOORS: readonly KeyDoorData[] = [
  { id: 'scene-9-door', key: 'scene-8-key', ...at(KEY_DOOR_X, UPPER_FLOOR), width: DOOR.width, height: m(UPPER_FLOOR - -3225) },
];


/** #2의 덩굴 덫이 선 자리(피그마 x). 기획 담당이 맵 위에 짚은 오르막 가운데다(PLAN 2.8의 셋째 표, 54%). */
const TRAP_2_X = -3120;
/**
 * 덫 식물 한 줄기의 걸리는 폭과 키(m). 눈에 보이는 식물은 이보다 조금 크다(art/plant.ts). 2026-12-07에 사용자가 "한 줄만 자라게"
 * 해 달라고 다시 말해, 3.3m 띠였던 덫을 한 자리에 선 식물로 바꿨다(known-issues 90번).
 * 키는 #2의 21도 오르막에서 보통 점프로는 넘지 못하고 대시 점프로는 넘는 값이라야 한다(PLAN 2.7). 그 오르막에서는 앞으로 뛰는 만큼
 * 땅이 올라와, 재 보니 보통 점프는 키 0.7m까지 넘고 0.8m부터 넘지 못했다. 0.9m로 두면 대시 점프는 줄기 1.75~4.15m 앞에서 뛰면 넘고,
 * 점프를 먼저 누르고 0.1초 뒤에 대시하면 1.05~3.85m 앞에서 넘는다. 자리값이다. tests/hazards.test.ts가 두 쪽을 다 잰다.
 */
const TRAP_PLANT = { width: 0.4, height: 0.9 };

/**
 * #7 덫의 자리(피그마 x). 묶음 레-3에서 계단 첫 턱 위(4810)에서 아래층 바닥으로 내려, 뚜껑(LID)과 경비 몬스터 2 사이에 세웠다.
 * 뚜껑으로 들어오면 덫과 몬스터의 왼쪽에 서야 해서다(PLAN 2.10의 #7). 오른쪽에서 오는 토리는 몬스터, 덫, 뚜껑, 계단 순으로 지난다.
 * 키 0.5m는 평지에서 보통 점프로 넘는다. 무엇으로 넘게 할지는 묶음 레-5에서 다시 정한다. 자리값이다.
 * 2026-12-07의 자리는 턱 끝에서 0.25m 안쪽이었고, 보통 점프로 턱에 오르면 줄기에 걸려 대시 점프로만 넘었다.
 */
const TRAP_7_X = 5135;
const TRAP_7_Y = WEST_FLOOR;
const TRAP_7_HEIGHT = 0.5;
/** 길에 더 놓은 덫(이름, 피그마 x, 땅 높이 근처). 세로 통로 왼쪽의 아래층 바닥, 위층 왼쪽 방의 지붕, 위층 왼쪽 끝 방의 받침대다. */
const ROAD_TRAPS: readonly (readonly [id: string, x: number, near: number])[] = [
  ['scene-6-trap', 6500, -2590],
  ['scene-8-trap-roof', 3500, -3238],
  ['scene-8-trap-ledge', 2000, -3160],
];

/**
 * 길의 덩굴 덫(PLAN 2.3). 한 자리에서 위로 말려 자란 식물 한 줄기다. 모든 덫은 처음부터 보인다. #2의 덫은 첫 방문(회귀 0번)에
 * 숨어 있다가 다가가면 끝이 나왔다 들어갔는데, 다른 덫은 처음부터 서 있어 따로 놀았다(2026-12-14 사용자 지시로 통일).
 * #2의 덫은 오르막에 서서 보통 점프로는 넘지 못하므로, 보여도 첫 방문에는 묶이고 첫 절단은 그대로 일어난다(firstCut, tests/hazards.test.ts).
 * 걸리면 2.5초 묶였다가 풀린다. 보스전의 덫은 결투가 맡는다. 덫은 그림이 올 때까지 코드로 그린 식물이다.
 */
const TRAPS: readonly TrapData[] = [
  { id: 'scene-2-trap', ...onGround(TRAP_2_X, 1329), ...TRAP_PLANT, firstCut: true },
  { id: 'scene-7-trap', ...onGround(TRAP_7_X, TRAP_7_Y), width: TRAP_PLANT.width, height: TRAP_7_HEIGHT },
  // 묶음 레-5에서 #6에서 #8까지의 길과 열쇠를 얻고 돌아가는 길에 더 놓은 덫(PLAN 2.10의 "덫은 길마다 더 놓는다"). 평지의 한 줄기라
  // 보통 점프로 넘는다. 오가는 길에 서 있어 돌아갈 때 다시 넘는다. 자리값이다
  ...ROAD_TRAPS.map(([id, x, near]) => ({ id, ...onGround(x, near), width: TRAP_PLANT.width, height: TRAP_7_HEIGHT })),
];

/**
 * 구르는 바위(PLAN 2.3, 10절 묶음 타). #2의 바위는 오른쪽 위에서 나와 오르막을 따라 왼쪽으로 굴러 내려온다.
 * 처음에는 토리가 덫에 묶이면 오고, 회귀한 뒤에는 덫에 걸리거나, 덫을 넘어 오른쪽 끝 너머에 내려서면 온다(PLAN 10절 묶음 타).
 * 회귀한 뒤에는 #2의 저장 띠 오른쪽 끝(-4441)에서 사라진다. 자리, 지름, 빠르기는 모두 자리값이다.
 * 2026-12-06에 재니 21도 오르막에서는 앞으로 뛰는 만큼 땅이 올라와, 대시 점프(2.4m)가 앞쪽 땅 위로 뜨는 높이가 1.4m 남짓이다.
 * 처음 둔 1.2m 바위는 그 높이와 거의 같아서, 대시와 점프를 같은 스텝에 누르지 않으면 넘는 때가 0.1초 안팎이었고 사용자가 키를 알고도
 * 넘지 못했다. 그래서 지름을 0.9m(135px), 빠르기를 3m/s로 줄이고, 덫을 넘는 동안이 아니라 내려선 뒤에 굴러오게 했다.
 * 지금은 내려선 뒤 오른쪽을 누른 채로 약 0.6초, 멈춰 서면 1.1초 넘게 대시 점프를 할 수 있다(어느 키를 먼저 눌러도, tests/hazards.test.ts).
 * 나오는 자리는 기획 담당이 짚은 84%(-2160)보다 2.2m 위(-1830)다. 정리의 자리에서는 내려선 토리와 바위 사이가 3.7m밖에 남지 않는다.
 *
 * #9의 바위 둘(묶음 너)은 위층 복도 바닥에 놓여 있다가, 토리가 8m 앞의 선을 땅에 디딘 채 넘으면 왼쪽으로 굴러온다. 맞으면 #9의 입구로
 * 돌아가고 꼬리는 그대로다. 계기 선은 #9의 그림 안에서만 본다(trigger.scene). 같은 x의 다른 층을 걸을 때 굴러오지 않게 한다(known-issues 80번).
 * 정리의 자리(68%의 9940, 29%의 12000)는 위쪽인데, 그 자리의 턱과 지붕은 뒤 그림이라 땅이 아니어서 바위를 바닥에 놓는다(PLAN 2.8).
 * 계기 선은 앞 장치(9060, 10750)를 막 지난 자리(9150, 10800)에 두어, 장치의 덩굴과 바위가 한꺼번에 오지 않게 했다.
 * 2026-12-07에 평지에서 재니 지름 1.5m(225px), 3m/s 바위는 보통 점프로는 한 번도 넘지 못하고, 계기 선과 8m 떨어져 있으면 대시 점프로
 * 오른쪽을 누른 채 0.7초, 멈춰 서서 1.7초 넘게 넘을 수 있었다(어느 키를 먼저 눌러도). 6m로 줄이면 오른쪽을 누른 채 0.5초다.
 * 그래서 첫째 바위는 정리의 자리보다 2.7m 오른쪽(10350)에 둔다. 저장 띠 오른쪽 끝(8236)에서 사라진다. 모두 자리값이다.
 */
const BOULDERS: readonly BoulderData[] = [
  {
    id: 'scene-2-boulder',
    ...onGround(-1830, 781),
    direction: -1,
    endX: m(-4441),
    diameter: 0.9,
    speed: 3,
    trigger: { trap: 'scene-2-trap', pastX: m(TRAP_2_X) + TRAP_PLANT.width / 2 },
    scene: 2,
    firstCut: true,
  },
  ...(
    [
      ['scene-9-boulder-1', 10350, 9150],
      ['scene-9-boulder-2', 12800, 11600],
    ] as const
  ).map(
    ([id, x, pastX]): BoulderData => ({
      id,
      ...onGround(x, UPPER_FLOOR),
      direction: -1,
      endX: m(8236),
      diameter: 1.5,
      speed: 3,
      trigger: { pastX: m(pastX), scene: 9 },
      scene: 9,
    }),
  ),
];

/**
 * 위층 복도 뒤쪽 절반의 덩굴 장치(묶음 레-6, PLAN 2.10). 가운데에서 얻은 표창으로 덩굴을 멀리서 끊으며 간다. 자리값이다.
 * 둘째 바위(12800)는 표창을 얻고 3.6m 더 간 자리(11600)를 넘으면 굴러와, 얻는 동안에는 오지 않는다.
 */
const BACK_LAUNCHERS = [13000, 13700];
/**
 * #9의 저절로 덩굴을 쏘는 장치 둘(PLAN 2.3, 2.8, 10절 묶음 너). 기획 담당이 짚은 위층 복도 첫 그림의 42%(9060)와 92%(10750)에
 * 서서, 오른쪽으로 오는 토리 쪽(왼쪽)으로 쏜다. 덩굴은 5m를 날아가 사라진다. 첫째의 덩굴은 #9의 저장 띠(8236까지)에 닿지 않고,
 * 둘째의 덩굴은 첫째 바위를 기다리는 토리(10000 왼쪽)에게 오지 않는다. 쏘는 간격과 예고는 config의 launcher에 있다. 자리와 거리는 자리값이다.
 */
const LAUNCHERS: readonly LauncherData[] = [9060, 10750, ...BACK_LAUNCHERS].map((x, i) => ({
  id: `scene-9-launcher-${i + 1}`,
  ...onGround(x, UPPER_FLOOR),
  direction: -1,
  range: 5,
  scene: 9,
}));

/**
 * #3의 덩굴 벽(PLAN 2.7, 2.8, 10절 묶음 너). 정리는 다리 오른쪽 끝, 장면 전환 선 앞(93%, 1040)이다. 그 자리는 토리 앞에 그리는
 * 검은 둔덕(766부터 오른쪽으로 솟는다)에 1.4m쯤 가려서, 둔덕이 막 솟기 시작하는 850으로 당겼다. 높이는 문과 같은 4.2m라 대시 점프로
 * 넘지 못하고, 맨꼬리로 네 번 치면 열린다(체력 4, 자리값). 연 것은 상태의 wallsOpened에 적고, 저장한 뒤에 열었으면 회귀하면 다시 닫힌다.
 * 폭 0.6m는 덤불 그림으로 쌓은 벽(view/bushWall.ts)에서 덤불이 빽빽한 가운데 폭(0.58m)이다. 가장자리의 가시 끝은 양쪽으로 0.15m쯤 더 나와
 * 토리가 가시에 닿은 채 멈춘다(2026-12-12에 코드로 그린 줄기의 0.5m에서 넓혔다).
 */
const VINE_WALLS: readonly VineWallData[] = [
  { id: 'scene-3-wall', ...onGround(850, 669), width: 0.6, height: DOOR.height, health: 4 },
  // 큰 방의 고리 입구(묶음 레-3). 둘째 칸의 오른쪽 끝에 서서 칸과 고리 첫 칸 사이를 막는다. 불 무기의 불길이 닿아야만 탄다(PLAN 2.10)
  { id: THORN_4, ...onGround(TALK_RUNGS[1][1] - 45, TALK_RUNGS[1][2]), width: 0.6, height: DOOR.height, health: 1, burnOnly: true },
];

/**
 * #1의 나무상자 둘(PLAN 2.7, 2.8, 10절 묶음 너). 정리는 마을 첫 그림의 65~84%와 오른쪽 끝이다. 오른쪽 끝(-4794)은 다음 그림으로
 * 오르는 비탈이라 평지 위에 둔다. 묶음 레-2에서 턱(VILLAGE_LEDGE)과 작은 경비 몬스터 사이로 당겨 -6100과 -5750에 둔다. 꼬리로 한 번 치면 부서지고, 길을 막지 않는다(토리가 지나간다).
 * 부서진 것은 저장하지 않아서, 회귀하거나 #2의 입구로 돌아가 방을 다시 만들면 제자리에 있다. 자리와 크기는 자리값이다.
 */
const CRATES: readonly CrateData[] = [
  { id: 'scene-1-crate-1', ...onGround(-6100, VILLAGE_FLOOR), size: 0.6 },
  { id: 'scene-1-crate-2', ...onGround(-5750, VILLAGE_FLOOR), size: 0.6 },
];

/**
 * 조작을 알려 주는 자리(PLAN 2.5, sim/hints.ts). #1에서는 친구 인물에게 말을 걸고 나면 그 인물과 나무상자 위에 꼬리 공격의 키 그림이 뜬다.
 * #2에서는 회귀한 뒤 덫 앞에서 토리가 잠깐 멈춰 서고 머리 위에 대시와 점프의 키 그림이 뜬다. 덫 다음에 굴러오는 바위까지 넘으면 더 띄우지 않는다.
 */
const LESSONS: LessonsData = {
  attack: { talker: 'scene-1-friend', crates: CRATES.map(({ id }) => id) },
  dash: { trap: 'scene-2-trap', boulder: 'scene-2-boulder', scene: 2, doneX: m(-1830) },
};

/**
 * #3의 가시 띠 둘(PLAN 2.10의 #3, 묶음 레-2). 다리 그림은 끊겨 있지 않아 그림에 없는 구멍을 내지 않고(known-issues 40번), 다리 위에
 * 구덩이와 같은 규칙의 가시 띠를 세운다. 걸어 들어가면 마지막으로 디딘 자리로 돌아가고 길의 체력이 한 칸 깎인다.
 * 첫째(1.6m)는 보통 점프로 넘고, 둘째(4.0m)는 보통 점프의 거리(3.4~3.7m)보다 넓고 대시 점프의 거리(5.6m)보다 좁아 대시 점프로만 넘는다.
 * 2026-12-14에 재니 둘째는 띠 앞 0.25~1.3m에서 대시 점프하면 넘고, 보통 점프로는 어디서 뛰어도 빠졌다. 4.4m로 두었을 때는 대시 점프로
 * 넘는 자리가 0.25~1.0m뿐이었다. 둘 사이의 디딜 자리는 3.0m다. 둘째 띠를 넘으면 덩굴 벽(850) 앞에 내려선다. 다리 가운데를 끊는 그림을 디자인 담당이 주면 진짜 구덩이로 바꾼다.
 * 네모의 위 끝은 바닥에서 0.7m 위라, 걷는 몸통 중심(바닥 위 약 0.5m)은 걸리고 뛰어 넘는 몸통은 걸리지 않는다. 자리는 자리값이다.
 */
const BRIDGE_FLOOR = 669;
const SPIKE_TOP = 0.7;
function spikeStrip(id: string, left: number, right: number, ground: number): PitData {
  return { id, x: m(left), y: m(ground) - SPIKE_TOP, width: m(right - left), height: SPIKE_TOP + SPIKE_SINK, spikes: true };
}
const BRIDGE_SPIKES = { short: [-880, -640], long: [-190, 410] } as const;
/** 뚜껑(LID) 밑의 그림 속 땅을 비운 자리. 부딪히지 않는 검은 네모로 칠해 뚫린 것이 보이게 한다. */
const HOLES: readonly AreaData[] = [{ x: m(LID.left), y: m(WEST_FLOOR + RUNG), width: m(LID.right - LID.left), height: m(WEST_BOTTOM - WEST_FLOOR - RUNG) }];
const PITS: readonly PitData[] = [
  spikeStrip('scene-3-spikes-1', ...BRIDGE_SPIKES.short, BRIDGE_FLOOR),
  spikeStrip('scene-3-spikes-2', ...BRIDGE_SPIKES.long, BRIDGE_FLOOR),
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
 * 그림은 없지만 토리가 지나가서 카메라가 보여 줄 수 있는 곳(rooms/viewAreas.ts).
 * 첫째는 큰 기계가 있는 복도(gi-hall-2)와 등이 달린 방(gi-hall-3) 사이의 빈자리(938px)로, 임시 땅이 있다. 높이는 두 그림이 함께 덮는 범위다.
 * 디자인 담당이 이 자리를 그려 주면 지운다.
 * 둘째는 큰 방의 잠금 구역이다. 윗부분(gi-hall-2-upper)은 큰 기계가 있는 복도 바로 위에 붙어 있지만 가로 범위(1426~4482)가
 * 복도(1242~4138)와 다르고, 위 끝(-2058)은 위층 왼쪽 끝 방 그림의 아래 끝과 맞닿아 있다. 그림만으로 가두면 오른쪽 줄의 아래 발판 둘에서
 * 오른쪽을 볼 때 윗부분의 오른쪽 바깥(4482보다 오른쪽, 그림이 없다)이 372px까지 화면에 들어오고, 맨 위 발판에서 뛰면 위층 왼쪽 끝 방의
 * 바닥 밑이 73px 비친다. 그래서 토리의 몸통이 윗부분의 가로 범위(1426~4482)에서 바닥 선보다 1m 넘게 위에 섰을 때(첫 임시
 * 발판부터)만 구역으로 세고(묶음 레-3에서 고리의 오른쪽 줄이 4170~4480에 서서 4138에서 넓혔다), 그동안은 화면의 가로를 윗부분의 가로 범위에 맞추며 위로는 윗부분의 위 끝까지만 따라가게 한다.
 * 복도 바닥에 서 있을 때는 구역 밖이라 그림만으로 가둔다. 두 그림이 붙어 있어서 바닥에서 뛰면 화면이 윗부분의 아래쪽 143px까지 따라 올라간다.
 * stand의 위 끝도 윗부분의 위 끝(-2058)이라, 위층 왼쪽 끝 방의 바닥을 걷는 토리(몸통 -2253)는 구역에 들지 않는다.
 * 2026-12-05에 윗부분을 피그마 자리(복도보다 1094px 오른쪽, 107px 위)에 놓았을 때는 두 그림 사이의 검은 띠와 윗부분의 왼쪽 바깥을
 * 비추지 않으려고 이 구역을 만들었다. 디자인 담당이 큰 방을 한 장으로 그려 주면 지운다.
 */
const GIANT_ROOM = { left: 1426, right: 4482, top: FAR_WEST_BOTTOM, bottom: 973 };
const CAMERA_AREAS: readonly CameraAreaData[] = [
  { x: m(4138), y: m(-268), width: m(5076 - 4138), height: m(973 + 268) },
  // 큰 방의 고리가 윗부분의 오른쪽 바깥(검은 자리)을 지나 뚜껑으로 오르는 곳(묶음 레-3). 위는 위층 왼쪽 방 그림의 아래 끝이다
  { x: m(4482), y: m(WEST_BOTTOM), width: m(LID.right + 600 - 4482), height: m(-1500 - WEST_BOTTOM) },
  {
    x: m(GIANT_ROOM.left),
    y: m(GIANT_ROOM.top),
    width: m(GIANT_ROOM.right - GIANT_ROOM.left),
    height: m(GIANT_ROOM.bottom - GIANT_ROOM.top),
    stand: { x: m(GIANT_ROOM.left), y: m(GIANT_ROOM.top), width: m(GIANT_ROOM.right - GIANT_ROOM.left), height: m(719 - GIANT_ROOM.top) - 1 },
  },
];

/** 구간 끝의 출구. 다음 구간(승)은 아직 없어서 들어서도 옮기지 않는다. 결투장에 내려서면 체험판이 끝나 지금은 여기까지 오지 않는다. */
const EXITS: readonly ExitData[] = [{ x: m(17704), y: m(ARENA_FLOOR), width: 1, height: 2, to: 6 }];

/**
 * 필수 길(#1~#10)을 발밑으로 잇는 꺾은선(PLAN 2.10의 숫자 규칙, rooms/pace.ts). 빈 걸음 재기가 이 선 위에 할 일을 내려 그 사이를 잰다.
 * 피그마 px로 적는다. act는 그 점에서 하는 일이다(gap: 뛰어넘는 틈, ledge: 뛰어 오르는 턱). 높이 오르는 구간은 저절로 오르기로 센다.
 * 길을 바꾸면 이 선도 함께 고친다. tests/pace.test.ts가 선이 땅 위를 지나는지 본다.
 */
const PATH_PX: readonly (readonly [x: number, y: number, scene: number, act?: string])[] = [
  [-7639, 1813, 1],
  [-7440, 1813, 1],
  [-7290, 1693, 1, 'ledge'],
  [-7140, 1813, 1],
  [-5150, 1813, 1],
  [-4741, 1678, 2],
  [-3091, 1318, 2],
  [-1830, 781, 2],
  [-1554, 669, 3],
  [696, 669, 3],
  [1342, 719, 4],
  [2460, 719, 4],
  [2640, 547, 4],
  [3130, 375, 4],
  [2950, 719, 4],
  [4138, 719, 4],
  [4546, 728, 5],
  [4726, 551, 5],
  [5296, 379, 5],
  [5686, 206, 5],
  [6926, 206, 5],
  [6929, -617, 6],
  [7297, -1889, 6],
  [7466, -2313, 7],
  [6880, -2451, 7],
  [6672, -2590, 7],
  [4835, -2590, 7],
  [4715, -2780, 7],
  [3975, -3238, 7],
  [3050, -3238, 8],
  [2450, -3160, 8],
  [1170, -2372, 8],
  [1550, -2215, 8],
  [2050, -2215, 8],
  // 열쇠를 얻고 #9의 열쇠 문까지 걸어 돌아가는 길(묶음 레-5). 장면 번호는 이야기 순서라 #8로 적는다
  [1550, -2215, 8, 'return'],
  [1170, -2372, 8],
  [1170, -3002, 8],
  [2000, -3160, 8],
  [3050, -3238, 8],
  [3975, -3238, 8],
  [4715, -2780, 8],
  [4835, -2590, 8],
  [6672, -2590, 8],
  [6880, -2451, 8],
  [7466, -2313, 8],
  [7297, -1889, 8],
  [7716, -1889, 9],
  [14407, -1889, 9],
  [15317, -1889, 10],
  [15467, -1452, 10],
  [17070, -1452, 10],
];
/** 큰 방 고리의 치수(피그마 px). 테스트가 칸과 뚜껑의 자리를 여기서 읽는다. */
export const GI_LOOP = {
  hallFloor: HALL_FLOOR,
  talkRungs: TALK_RUNGS,
  rungs: LOOP_RUNGS,
  guardRungs: LOOP_GUARD_RUNGS,
  lid: { ...LID, top: LID_TOP },
  fang: FANG_LEDGE,
  rungThickness: RUNG,
};
export const GI_PATH: readonly PacePoint[] = PATH_PX.map(([x, y, scene, act]) => ({ ...at(x, y), scene, ...(act ? { act } : {}) }));

export const GI_SECTION: RoomData = {
  number: 5,
  // 위는 곁방 그림의 위 끝(159:73)이고, 아래는 마을 땅의 아래 끝이다. 2026-12-12에 아래쪽 곁방 둘을 빼기 전에는 그 그림의 아래 끝(3990)이었다.
  // 카메라는 바닥 선이 화면 아래에서 1.0m 위에 오게 토리를 따라가므로(PLAN 9.1) 경계를 넓혀도 마을의 화면은 그대로다.
  bounds: { left: m(-7939), top: m(-3812), right: m(17779), bottom: m(2013) },
  spawn: at(-7639, 1813 - 75),
  terrain: TERRAIN,
  boxes: [],
  branches: [],
  talkers: TALKERS,
  duels: DUELS,
  events: [],
  traps: TRAPS,
  boulders: BOULDERS,
  launchers: LAUNCHERS,
  vineWalls: VINE_WALLS,
  crates: CRATES,
  pits: PITS,
  holes: HOLES,
  lessons: LESSONS,
  keys: KEYS,
  keyDoors: KEY_DOORS,
  weapons: WEAPONS,
  guards: GUARDS,
  npcs: [],
  decor: [],
  backdrops: BACKDROPS,
  exits: EXITS,
  scenes: SCENES,
  sceneCuts: SCENE_CUTS,
  foregrounds: FOREGROUNDS,
  cameraAreas: CAMERA_AREAS,
};
