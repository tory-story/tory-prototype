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
  AreaData,
  BrokenSpanData,
  LauncherData,
  RockDropData,
  VineWallData,
  CrateData,
  LessonsData,
  LidLightData,
  LiftData,
  ScarecrowData,
  PitData,
  ViewFloorData,
} from './rooms';
import { surfacesAt } from './mapSheet';
import type { PacePoint } from './pace';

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
 * 세로 통로는 리프트 하나로 디자인 담당이 그린 발판 159:67(위층 복도 입구 층)까지 오른다(새 계획 7.4, 2026-12-14 전에는 더 놓은 발판의 지그재그였다).
 * 더 놓은 발판은 디자인 담당의 답이 올 때까지 임시다(PLAN 9.3). 임시 발판은 2026-12-05에 간격을 넓혀 다시 놓았다(PLAN 9.2). 꼬리를 거는 걸이는 기획서에 없어서 두지 않는다.
 * 결투장 앞의 문과 결투 1은 묶음 가-2a에서 붙였고, 결투 1은 묶음 파에서 #8(위층 왼쪽 끝 방)로 옮겼다. 함께 붙인 결투 1의 대본 사건(구조물)은 묶음 타에서 지웠고, #2의 덫은
 * TRAPS에, 구르는 바위는 BOULDERS에 있다(첫 절단은 2026-12-14에 없앴다). 2026-12-06에 기획 담당의 장면별 정리에 맞춰 장면 열 개(SCENES),
 * 저장 지점 셋(#2, #7, #9의 입구), 대화하는 인물 다섯 자리(TALKERS)를 넣었다(PLAN 2.8, 10절 묶음 카). 그 전에는 결투장 앞에
 * 말을 걸면 저장하는 기록관이 있었다.
 */

/** 피그마 150px이 1m다 */
const FIGMA_PER_M = 150;
const m = (px: number): number => px / FIGMA_PER_M;
const at = (x: number, y: number): Point => ({ x: m(x), y: m(y) });

/** 마을 그림(두 장)의 위 끝과 높이(피그마 px) */
const VILLAGE_TOP = -39;
const VILLAGE_HEIGHT = 2001;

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
  // 그림 사이의 검은 자리를 채우는 연출 담당의 그림 둘(2026-12-16). 다른 그림보다 먼저 깔아 맞닿은 그림 뒤에 들어가게 한다.
  // 맞닿은 끝은 검게 눌러 이어 보이게 한다(config/edgeProps.ts의 SEAM_SHADES).
  // 첫째는 #4(gi-hall-2) 오른쪽 끝의 기둥 다음, #5(gi-hall-3) 사이의 길목이다. 어두운 통로 그림의 초록 바닥 선(위에서 80.8%)이
  // 그 자리의 땅(718)에 온다. 폭은 길목(938)보다 조금 넓다.
  picture('gi-gap-1', 4107, -568, 1000, 1592),
  // 둘째는 #4 윗부분(gi-hall-2-upper) 오른쪽의 지름길이다. 흐린 통로 그림의 폭을 윗부분 오른쪽 끝(4482)에서 세로 통로(6002)까지에 맞췄고,
  // 그림 속 바닥(위에서 80%)이 지름길의 임시 땅(LOOP_TOP, -1470)에 온다. 위쪽 490px은 위층 그림(gi-west-1)과 겹치는데, 그 그림이 층을 나눈
  // 판으로 바뀐 뒤로 바닥 위가 투명해 검은 네모로 비쳐 보였다(known-issues 209번). 불투명한 위층 바닥(-2590~-2372)의 가운데부터만 그린다.
  { ...picture('gi-gap-2', 4482, -2862, 1520, 1740), from: m(-2480) },
  // 마을 두 장은 2026-12-15에 연출 담당이 준 패럴랙스 네 층의 가장 가까운 층(토리가 걷는 땅)을 한 줄로 놓고 둘로 자른 것이다.
  // 원본(5103x1276)을 예전 두 장의 폭(6285px)에 맞춰 1.23배 키웠다(연출 담당 결정). 평지는 예전 바닥 선(1813)을 그대로 쓰고
  // 비탈은 그림의 비탈을 따른다(연출 담당 결정). 그림의 평평한 길에서 비탈 끝까지의 높이가 예전 땅(1813에서 다리 그림의 690까지)보다
  // 낮아서, 세로만 1.27배 더 늘려(높이 2001) 그림의 평평한 길이 1813에, 비탈 끝이 690에 오게 했다.
  // 자르는 자리는 예전 둘째 장의 왼쪽 끝(-4841) 근처다. 먼 세 층은 config/parallax.ts가 같은 자리 뒤에 깐다.
  picture('gi-village-1', -7939, VILLAGE_TOP, 3097.5, VILLAGE_HEIGHT),
  picture('gi-village-2', -4841.5, VILLAGE_TOP, 3187.5, VILLAGE_HEIGHT),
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
 * #7 바닥의 뚜껑('grate')은 쇠 격자로 그린다(새 계획 5절과 8.2의 #7). #1의 턱('stonewall')은 판돌을 쌓은 돌담으로 그린다(2026-12-15).
 */
type Drawn = 'picture' | 'added' | 'edge' | 'black' | 'grate' | 'stonewall';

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

const LOOKS: Record<Drawn, Pick<TerrainData, 'look'>> = {
  picture: { look: 'picture' },
  added: { look: 'temporary' },
  edge: {},
  black: { look: 'black' },
  grate: { look: 'grate' },
  stonewall: { look: 'stonewall' },
};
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
/** 가로 자리(피그마 px) */
type Column = { left: number; right: number };

/**
 * 큰 방(#4, 묶음 레-3, PLAN 2.10의 구조와 방마다 맡는 장치). 큰 기계가 있는 복도(gi-hall-2)와 그 윗부분(gi-hall-2-upper)이다.
 * 바닥에서 첫째 칸과 둘째 칸(TALK_RUNGS)에 오르면 둘째 칸에 보스와 같은 인물이 서 있고, 그 칸의 오른쪽 끝을 불로만 태우는 가시덤불(THORN_4)이
 * 막는다. 덤불은 #5에서 불 무기를 얻은 뒤 돌아와 태운다. 덤불 너머가 큰 방의 고리다(새 계획 7.1과 7.4, 10절 6단계).
 * 덤불 바로 뒤의 작은 승강장(LOOP_LANDING)에서 리프트(LOOP_LIFT)를 타고 윗부분의 비계 아래쪽 가로대 높이(LOOP_TOP)까지 오른다. 리프트는 그림에서
 * 천장 트러스에서 바닥까지 늘어진 줄 두 가닥(3645~3741) 자리를 지난다. 꼭대기에서 오른쪽의 긴 판(LOOP_DECK)으로 건너는데, 판의 앞쪽은 그림의
 * 비계(4150~4300)의 가로대에 맞췄고 뒤쪽은 그림 오른쪽 바깥(검은 자리)을 지나 위층 왼쪽 방(gi-west-1) 바닥의 뚜껑(LID) 밑까지 간다.
 * 긴 판 위에 작은 경비 몬스터 둘이 서고, 긴 판의 오른쪽 끝에서 쇠밧줄에 매달린 화물 승강기(LID_LIFT)를 탄다. 승강기는 구멍 벽의 선반에 놓인
 * 숨은 무기(독니, FANG_SHELF) 앞을 지나 뚜껑을 밀어 열고 #7의 바닥까지 오른다. 독니는 지붕의 줄기 벽(FANG_GATE)을 여는 무기라 고리는 필수 길이다.
 * 독니의 자리는 2026-12-16에 두 번 옮겼다. 처음에는 리프트 꼭대기 왼쪽의 곁 발판이었는데, 플레이테스트에서 벽에 막힌 사람들이 어디로 가야 할지
 * 몰라 가장 많이 헤맸다. 그날 저녁에 벽과 한 화면에 보이는 #7의 쇠 다리(CATWALK)로 옮겼더니 고리를 지날 까닭이 없어져서, 위에서도 보이고
 * 아래에서만 닿는 뚜껑 밑으로 다시 옮겼다(개발 담당 제안).
 * 승강장과 리프트의 아래 끝은 바닥에서 2.86m 위라 점프(1.33m)로 닿지 않고, 둘째 칸에서는 덤불(4.2m)을 넘지 못한다.
 * 오른쪽 문(#4의 문, 4110)은 바닥 길만 막는다. 고리의 판은 문 위를 건너지만, 고리에 오르려면 불이 있어야 하고 불은 문 너머(#5)에 있다.
 * 2026-12-14 전에는 덤불 너머에 두 줄로 번갈아 놓은 임시 발판 12칸과 그 위 긴 칸 하나, 뚜껑 밑의 겹친 칸 다섯이 있었다(지그재그 18칸).
 */
const HALL_FLOOR = 719;
export const THORN_4 = 'scene-4-thorn';
/** 독니로만 여는 #7 지붕의 줄기 벽과 표창으로만 여는 #9 끝의 밧줄 발(2026-12-15) */
export const FANG_GATE = 'scene-7-fang-gate';
export const STAR_GATE = 'scene-9-star-gate';
const TALK_RUNGS: readonly Span[] = [
  [2460, 2820, 547],
  [3030, 3390, 375],
];
/**
 * 덤불 너머의 승강장. 둘째 칸보다 0.57m 높아 둘째 칸 끝에서 뛰어 오른다. 리프트가 꼭대기에 있으면 여기 서서 부른다(lift.callReach 안).
 * 둘째 칸 높이(375)에 두면 바닥에서 2.29m라 그때의 대시 점프(2.4m, 2026-12-15에 없앴다)로 덤불을 건너뛰고 리프트에 오를 수 있어서 높였다.
 */
const LOOP_LANDING: Span = [3400, 3520, 290];
/**
 * 고리의 리프트. 폭 2.4m. 아래 끝은 승강장과 같은 높이이고, 위 끝은 그림의 비계 아래쪽 가로대 높이다(오르는 높이 11.7m, 3m/s로 약 4초).
 * 위 끝을 천장 트러스 바로 밑(-1722)에 두었더니 곁 발판으로 대시 점프한 토리의 머리가 위층 왼쪽 끝 방 바닥의 밑면(-2058, 3110 왼쪽)에 걸려
 * 멈췄다. 그때의 대시 점프 꼭대기(2.4m)에서도 머리가 그 밑면보다 0.6m 넘게 낮도록 1.68m 내렸다.
 */
const LOOP_LIFT: Column = { left: 3520, right: 3880 };
const LOOP_TOP = -1470;
/** 리프트의 줄을 매는 천장 트러스의 밑면 */
const LOOP_ROPE_TOP = -1740;
/**
 * 리프트 꼭대기 오른쪽의 긴 판. 리프트에서 0.4m 띄웠고, 판의 왼쪽 끝 0.6m가 리프트의 승강장(lift.callReach 안)이라 내려간 리프트를 부를 수 있다.
 * 계단 건물(4835 왼쪽) 밑은 머리 위가 6m 비어 있다.
 */
const LOOP_DECK: Span = [3940, 5190, LOOP_TOP];
/**
 * 위층 왼쪽 방 바닥의 뚜껑(2.10의 고리). 아래에서는 뚫고 오르고 위에서는 디디는 한쪽 발판이고, 쇠 격자 뚜껑으로 그린다(새 계획 5절, art/grate.ts).
 * 뚜껑 밑의 그림 속 땅(-2590~-2372)은 비워 검게 칠한다(HOLES). 계단 건물의 오른쪽 끝(4835)에서 1.77m다.
 * 뚜껑을 왼쪽으로 붙여, 뚜껑 오른쪽 바닥에 경비 몬스터 2가 설 자리(그림 끝 6002까지)를 남긴다.
 */
const LID = { left: 4835, right: 5100 };
/** 뚜껑의 위 끝. 위층 왼쪽 방의 아래층 바닥(WEST_FLOOR, 아래에서 정한다)과 같다. */
const LID_TOP = -2590;
/**
 * 뚜껑 밑 구멍의 안쪽 벽에 붙은 선반의 윗면. 가운데에 독니가 놓여 있다. 그림뿐이라 부딪히지 않고, 그 앞으로 승강기의 칸이 지나간다.
 * 위층 바닥에서 1m 밑까지 보이는 화면(camera.offsetY)에 윗면이 걸치는 깊이라, 화면을 조금만 내려도(VIEW_FLOORS) 독니가 다 보인다.
 */
const FANG_SHELF = LID_TOP + 142;
/**
 * 긴 판의 오른쪽 끝에서 위층 바닥까지 오르는 화물 승강기(폭 1.6m, 오르는 높이 7.5m, 약 3초). 아래 끝에서는 긴 판 위에 겹쳐 멈춰 걸어 오면 그대로
 * 올라선다. 오르면서 뚜껑을 밀어 열고(view/hoistArt.ts) 위층 바닥과 같은 높이에 서므로, 뛰지 않고 걸어 나간다. 폭은 구멍(1.77m) 안에 들어간다.
 * 위로만 나른다(upOnly). 위층에서 부를 수 있으면 뚜껑이 아래에서만 열리는 뜻이 없고, 고리를 돌지 않고 독니에 닿는다.
 * 본보기는 보도 밑에서 철문을 밀고 올라오는 화물 승강기다. 문은 칸 위의 쇠 활이 밀어 열고, 칸이 내려가면 제 무게로 닫힌다.
 * 2026-12-16 낮까지는 같은 자리에 0.93m씩 겹친 판 일곱이 있어 제자리에서 여덟 번 뛰어야 했고, 저녁에는 뚜껑 밑에서 멈추는 엘리베이터였다.
 * 철골 탑이 천장에서 잘려 부서진 것처럼 보이고, 왜 거기 서는지 알 수 없다는 지적을 받았다(known-issues 206번).
 */
const LID_LIFT: Column = { left: 4848, right: 5088 };
/** 승강기의 밧줄을 감는 윈치를 매단 높이(피그마 y). 뚜껑 바로 위, 쇠 다리(CATWALK) 상판의 밑이다. */
const LID_LIFT_ROPE = -3090;
/** 등이 달린 방의 긴 발판(그림). 바닥(738)에서 3.55m 위다. */
const LONG_PLATFORM = { left: 5686, right: 6926, top: 206, bottom: 236 };
/**
 * 긴 발판의 왼쪽 끝으로 오르는 임시 계단 둘. 왼쪽에서 오는 토리가 방향을 바꾸지 않고 세 번 뛰어 긴 발판에 오르고, 긴 발판을 걸어 오른쪽 끝의
 * 리프트로 간다. 왼쪽에서 오를 때의 높이 차는 셋 다 1.15~1.17m(172~176px)이고 가로 틈은 1.4m다. 등이 달린 방 바닥(738)에서 첫 칸으로
 * 뛰면 1.25m(187px)다. 첫 칸은 큰 기계가 있는 복도와 등이 달린 방 사이의 빈자리 위에 있다.
 * 처음(묶음 가-1, 가-2b 1부)에는 긴 발판의 오른쪽에서 올랐다. 구멍 위의 발판, 그 옆 기둥, 계단 둘, 바닥 오른쪽 끝의 턱까지 임시 조각 다섯이
 * 구멍 둘레에 몰려 있었고, 발판 밑으로 들어가 뛰면 머리가 걸렸다(known-issues 50번).
 */
const PLATFORM_STEPS: readonly Span[] = [
  [4546, 4906, 551],
  [5116, 5476, 379],
];

/**
 * 세로 통로의 리프트(새 계획 7.4, 10절 5단계). 등이 달린 방의 긴 발판 높이(206)에서 위층 복도 입구 층(159:67, -1889)까지 13.97m를 오른다
 * (3m/s로 약 4.7초). 판은 디자인 담당의 두 발판 사이(159:68의 오른쪽 끝 6539와 159:67의 왼쪽 끝 6922)에 양쪽으로 17px씩 띄워 넣었다.
 * 위 끝에서는 159:67과 같은 높이에 멈춰 걸어서 내린다. 아래 끝에서는 긴 발판(5686~6926)의 오른쪽 끝 위에 겹쳐 멈춰, 긴 발판을 걸어 오면
 * 그대로 올라선다. 경비 몬스터 1은 긴 발판의 왼쪽 끝에서 그 앞을 막는다. 줄은 리프트 위를 덮는 디자인 담당의 발판 159:69의 밑면에 맨다.
 * 2026-12-14 전에는 이 자리에 사다리 9칸(긴 발판 위 1.1m부터 두 줄로 번갈아 놓은 임시 발판)과 그 위 임시 발판 둘, 입구를 늘린 조각이 있었다.
 */
const SHAFT_LIFT = { left: 6556, right: 6905 };
/** 디자인 담당이 그린 통로 발판 둘. 159:68은 왼쪽, 159:67은 오른쪽 위에서 위층 복도 바닥으로 이어진다. 리프트는 둘 사이를 지난다. */
const DESIGNER_LOW = { left: 6002, right: 6539, top: -1460, bottom: -1373 };
const DESIGNER_HIGH = { left: 6922, right: 7636, top: -1889, bottom: -1774 };
/** 입구 층 위의 디자인 담당의 발판(159:69). 리프트의 줄을 이 밑면에 맨다. */
const DESIGNER_TOP = { left: 6550, right: 7087, top: -2174, bottom: -2087 };
/** 위층 복도와 결투장 윗단의 바닥 선 */
const UPPER_FLOOR = -1889;
/** 결투장 바닥 판의 앞 끝(그림에서 잰 값) */
const ARENA_FLOOR = -1452;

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
 * 위층 왼쪽 방(#7)의 쇠 다리(그림). 계단 건물에 붙은 계단참, 오른쪽 위로 오르는 계단, 방을 가로지르는 긴 판이다. 자리는 그림에서 쟀다.
 * 2026-12-16까지는 그림에만 있고 밟히지 않는 가짜 발판이었다. 같은 날 밟히게 만들고 몇 시간 동안 독니를 등불 옆에 두었다가, 바로 밑의 뚜껑
 * 아래(FANG_SHELF)로 옮겼다(known-issues 191번). 지금은 지붕에서 바닥으로 내려오는 길이다.
 * - 계단참은 건물 계단의 -2974 칸과 높이가 같아 걸어서 이어진다. 한쪽 발판이라, 그 아래 칸에서 뛰면 뚫고 올라선다.
 * - 계단(29.9도)은 디딤판의 끝을 잇는 비탈 하나로 적는다(TerrainData.oneWay). 속이 찬 땅이면 그 밑의 칸에서 뛰는 머리에 걸린다.
 * - 긴 판은 바닥에서 3.74m 위라 바닥에서는 닿지 않는다. 오른쪽 끝(end)은 부서져 끊겼고, 거기서 걸어 나가면 바닥에 내려선다.
 *   계단참이 건물 계단과 이어져 있어 지붕에서 오른쪽으로 걸으면 늘 다리로 올라선다. 아래로 뚫고 내려가는 키가 없으므로, 다리 끝이 막혀 있으면
 *   첫 전투를 이기고 돌아오는 길이 여기서 끊긴다. 받은 그림에서는 다리가 천장에서 내려온 건물 덩어리(CATWALK_CHUNK)에 닿아 있었다.
 */
const CATWALK = { left: 4465, stairFoot: 4560, stairTop: 4868, end: 5304, landing: -2974, deck: -3151 };
/** 끊긴 다리 건너편, 천장에서 내려온 건물 덩어리. 다리 끝에서 뛰면 여기에 부딪혀 바닥으로 떨어진다 */
const CATWALK_CHUNK = { left: 5545, right: 5620, bottom: -3010 };

/**
 * 세로 통로 위쪽에서 위층 왼쪽 방(#7)의 바닥으로 오르는 임시 판 셋(새 계획 7.4). 위층 복도 입구 층(-1889)에서 왼쪽 방의 바닥(-2590)까지
 * 4.67m를, 오른쪽 판(7297~7636), 디자인 담당의 발판 159:69, 오른쪽 판, 왼쪽 판의 차례로 번갈아 디뎌 한 번에 0.87~1.03m씩 보통 점프로 오른다.
 * 왼쪽 판의 왼쪽 끝은 바닥(띠 159:74)의 오른쪽 끝에 붙여, 거기서 바닥까지 0.93m 턱을 뛰어 오른다.
 * 2026-12-14에는 159:69(입구 층에서 1.9m 위)와 판 하나(그 위 1.85m)를 대시 점프로 딛게 줄였다. 2026-12-15에 대시 점프를 1.5m로 낮춰
 * 높이 대신 거리를 가게 하면서(10절 8단계) 둘 다 닿지 않게 되어, 그 전에 쓰던 판 셋으로 되돌렸다.
 * 판에서 오른쪽으로 걸어 나가면 입구 층(159:67)에 내려선다(새 계획 7.3의 돌아가는 길).
 */
const WEST_RUNGS: readonly Span[] = [
  [7297, 7636, -2020],
  [7297, 7636, -2313],
  [6672, 7087, -2451],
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
 * 위층 왼쪽 끝 방의 받침대와 바닥 사이의 리프트(새 계획 7.3과 7.4, 10절 6단계). 받침대의 왼쪽 끝(1550)에 10px 띄워 붙인 2.33m 판이 받침대 높이에서
 * 바닥까지 6.3m를 오르내린다. 처음에는 받침대 높이에 있어, 지붕에서 비탈과 받침대를 걸어 오면 그대로 올라선다. 바닥에 내려서 오른쪽으로 걸어
 * 첫 전투가 시작되면 받침대로 올라가 싸우는 동안 붙들려 있고(돌아갈 수 없다), 이기면 바닥으로 내려온다(LiftData.duel).
 * 싸우는 동안에는 받침대 높이에서 1m 남짓 더 올라가 화면 밖에 선다(heldAt). 받침대 높이에 서면 판의 아랫부분이 화면 위 끝에 걸려
 * 맞을 때마다 흔들리는 화면과 함께 움찔거렸다(2026-12-15 사용자 지적, known-issues 131번).
 * 판 가운데쯤에 그림의 가로등 기둥(1412)이 서 있고, 줄은 받침대 왼쪽 위의 어두운 기계 덩어리에 맨다.
 * 2026-12-14 전에는 받침대 왼쪽에 두 줄로 번갈아 놓은 임시 발판 5개(430~1340, 높이 차 1.05m)가 싸우는 동안 사라졌다가 이기면 다시 생겼다.
 */
const FAR_WEST_LIFT = { left: 1190, right: 1540, ropeTop: -3400, heldAt: -3300 };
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
 * #1의 뛰어넘는 턱(PLAN 2.10의 방마다 맡는 장치, 묶음 레-2). 시작 자리에서 1.7m 앞에 놓은 임시 블록이다. 높이 0.8m(120px)는
 * 걸어 오르는 턱(torso.stepHeight)보다 높고 보통 점프(1.33m)보다 0.2m 넘게 낮다. 폭은 1.2m다. 자리값이다.
 * 처음에는 임시 땅의 주황 빗금으로 칠했는데, 오프닝 씬이 들어온 뒤 첫 화면에서 가장 눈에 띄는 임시 무늬라 판돌을 쌓은 돌담으로 그린다
 * (2026-12-15, art/stoneWall.ts). 충돌 상자는 그대로다.
 */
const VILLAGE_LEDGE = { left: -7404, right: -7198, height: 120 };
/**
 * 2026-12-16 연출 담당: #1의 턱을 이끼 낀 바위 그림(assets/traps/ledge-rock.png)으로 바꿨다. 바위의 꼭대기가 턱의 높이(120px)에 오게 그리고,
 * 충돌 선은 바위 윗변을 따른다. 왼쪽의 낮은 돌 무더기(-7534~-7404)는 그림에만 있고, 바위가 0.53m(79px)로 높아지는 자리에서 곧게 서서
 * 걸어 오를 수 없는 턱(torso.stepHeight 0.25m보다 높다)이 된다. [피그마 x, 바닥에서의 높이(px)]이고 바위 그림에서 잰 자리값이다.
 */
const VILLAGE_ROCK_TOP: readonly [number, number][] = [
  [-7404, 79], [-7386, 86], [-7368, 87], [-7349, 99], [-7331, 108], [-7312, 108],
  [-7294, 112], [-7275, 119], [-7257, 113], [-7239, 88], [-7220, 51], [-7202, 26],
];
/** 마을 첫째 장의 바닥 선 */
const VILLAGE_FLOOR = 1813;
/**
 * #3 다리의 끊긴 자리(2026-12-15 개발 담당 결정, 새 계획 8.2의 #3). 다리 그림(gi-hall-1, 왼쪽 끝 -1654)의 왼쪽 끝에서 1100px~1700px,
 * 폭 600px(4m)이고 가운데가 아치의 꼭대기(1400px)다. 끊긴 다리 그림을 그리는 팀원에게 전하는 숫자라, 바꾸면 다시 알린다.
 * 처음에는 1025~1775px(5m)였다. 7m를 날아가던 대시 점프를 없애면서(known-issues 155번) 같은 날 좁혔다.
 * 보통 점프(평지에서 3m)는 끝을 0.5m 지나 떨어지기 직전에 뛰어야만 겨우 닿고, 점프에 대시를 붙이면(4.4m) 끝의 0.95m 앞부터
 * 끝을 지난 직후까지 어디서 뛰어도 넘는다(걸어서 0.47초, tests/bridge.test.ts).
 */
const BRIDGE_GAP = { left: -554, right: 46, deck: 669 };

const TERRAIN: readonly TerrainData[] = [
  // 마을 첫째 장. 맨 아래 검은 띠의 윗변이다.
  // 2026-12-15에 마을 그림을 바꾼 뒤 평지는 예전 바닥 선 그대로이고, 새 그림의 길이 평평한 -5094까지 이어진다(연출 담당 결정)
  ...floor([[-7939, VILLAGE_FLOOR], [-5094, VILLAGE_FLOOR]], 2013, 'picture'),
  {
    points: [at(VILLAGE_LEDGE.left, VILLAGE_FLOOR), ...VILLAGE_ROCK_TOP.map(([x, h]) => at(x, VILLAGE_FLOOR - h)), at(VILLAGE_LEDGE.right, VILLAGE_FLOOR)],
    surface: 'normal',
    look: 'rock',
  },
  // 마을 비탈. 2026-12-15에 새 마을 그림의 비탈 윗변에 맞춰 다시 그었다(연출 담당 결정, 그 전에는 -5150의 이음매 오르막과 -4741부터의
  // 10~35도 오르막이었다). 큰 나무 밑에서 완만하게 오르기 시작해 다리 그림의 땅(690)까지 3~38도로 오른다. 돌부리는 건너뛴 매끈한 선이다.
  // 큰 나무와 비탈 사이(나루가 서는 자리)는 2026-12-15 밤에 연출 담당의 말대로 0.1m쯤 낮췄다. 더 낮추면 덩굴 덫을 대시 점프로 넘는 시험(hazards)이 어긋난다.
  // 위 끝은 다리 그림의 땅과 만나며 꺾이는 각을 줄이려고 27도로 눕혔다. 그래서 끝의 3m는 그림의 비탈보다 최대 0.2m 위를 지난다.
  ...floor(
    [
      [-5094, VILLAGE_FLOOR], [-4829, 1798], [-4152, 1730], [-3875, 1706], [-3776, 1695], [-3653, 1676], [-3524, 1649],
      [-3259, 1575], [-3080, 1511], [-2895, 1434], [-2705, 1344], [-2514, 1243], [-2310, 1126], [-2101, 990], [-1950, 872],
      [-1800, 765], [-1654, 690],
    ],
    2013,
    'picture',
  ),
  // 다리가 있는 복도와 큰 기계가 있는 복도. 다리 오른쪽 바위는 앞쪽 그림이라 그 앞을 지나간다.
  // 다리 가운데는 끊겨 있다(BRIDGE_GAP). 끊긴 자리 밑에는 아무것도 없다
  ...floor([[-1654, 690], [-1554, 669], [BRIDGE_GAP.left, BRIDGE_GAP.deck]], 1000, 'picture'),
  ...floor([[BRIDGE_GAP.right, BRIDGE_GAP.deck], [696, 669], [1342, 719], [4138, 719]], 1000, 'picture'),
  // 큰 방(#4): 인물이 선 칸까지의 두 칸, 덤불 너머 고리의 승강장과 긴 판, 위층 왼쪽 방 바닥의 뚜껑
  ...slabs(TALK_RUNGS, RUNG, 'added'),
  ...slabs([LOOP_LANDING, LOOP_DECK], RUNG, 'added'),
  { ...platform(block(LID.left, LID.right, WEST_FLOOR, WEST_FLOOR + RUNG, 'grate')), noDrop: true },
  // 큰 기계가 있는 복도와 등이 달린 방 사이. 2026-12-16에 연출 담당의 길목 그림(gi-gap-1)을 깔아 그림 속 바닥을 밟는다
  ...floor([[4138, 719], [5076, 738]], 1000, 'picture'),
  // 등이 달린 방. 그림에는 오른쪽 바닥에 아래로 내려가는 구멍(7226~7956)이 있지만, 2026-12-12에 기획 담당이 아래쪽을 없애기로 했다며
  // 검은 바닥으로 이어 달라고 해서 메웠다. 그림의 검은 바닥이 끊긴 폭(7200~8000)을 그림의 땅과 같은 검정으로 칠한다.
  ...floor([[5076, 738], [7200, 738]], 1000, 'picture'),
  ...floor([[7200, 738], [8000, 738]], 1000, 'black'),
  ...floor([[8000, 738], [8459, 738]], 1000, 'picture'),
  // 등이 달린 방의 긴 발판(그림)과 거기로 오르는 임시 계단
  platform(block(LONG_PLATFORM.left, LONG_PLATFORM.right, LONG_PLATFORM.top, LONG_PLATFORM.bottom, 'picture')),
  ...slabs(PLATFORM_STEPS, RUNG, 'added'),
  // 세로 통로. 디자인 담당의 발판 셋(159:68, 159:67, 159:69)과 #7로 오르는 임시 판 셋이다. 사이는 리프트(SHAFT_LIFT)가 오르내린다.
  platform(block(DESIGNER_LOW.left, DESIGNER_LOW.right, DESIGNER_LOW.top, DESIGNER_LOW.bottom, 'picture')),
  platform(block(DESIGNER_HIGH.left, DESIGNER_HIGH.right, DESIGNER_HIGH.top, DESIGNER_HIGH.bottom, 'picture')),
  // 입구 층 위의 발판(159:69). 한쪽 발판이라 밑에서 뚫고 오른다. 입구 층 위의 오른쪽 판에서 1.03m 위다.
  platform(block(DESIGNER_TOP.left, DESIGNER_TOP.right, DESIGNER_TOP.top, DESIGNER_TOP.bottom, 'picture')),
  ...slabs(WEST_RUNGS, RUNG, 'added'),
  // 세로 통로 왼쪽 위의 방. 바닥과 띠, 건물의 계단과 지붕.
  block(LID.right, 6672, WEST_FLOOR, WEST_BOTTOM, 'picture'),
  ...WEST_STEPS.map(([left, right, top]) => block(left, right, top, WEST_BOTTOM, 'picture')),
  // 그 방의 쇠 다리. 계단참, 비탈로 적은 계단, 긴 판, 판의 오른쪽 끝을 막는 건물의 면
  platform(block(CATWALK.left, CATWALK.stairFoot, CATWALK.landing, CATWALK.landing + RUNG, 'picture')),
  platform({
    points: [
      at(CATWALK.stairFoot, CATWALK.landing),
      at(CATWALK.stairTop, CATWALK.deck),
      at(CATWALK.stairTop, CATWALK.deck + RUNG),
      at(CATWALK.stairFoot, CATWALK.landing + RUNG),
    ],
    surface: 'normal',
    ...look('picture'),
  }),
  platform(block(CATWALK.stairTop, CATWALK.end, CATWALK.deck, CATWALK.deck + RUNG, 'picture')),
  block(CATWALK_CHUNK.left, CATWALK_CHUNK.right, -3812, CATWALK_CHUNK.bottom, 'picture'),
  // 위층 복도 두 장(그림 아래 끝 115px이 바닥 판이다)
  block(7636, 14407, UPPER_FLOOR, -1774, 'picture'),
  // 결투장 윗단. 복도에서 이어지고, 오른쪽 끝에서 결투장 바닥으로 2.9m 내려간다.
  block(14407, 15317, UPPER_FLOOR, ARENA_FLOOR, 'picture'),
  block(15317, 17779, ARENA_FLOOR, -1396, 'picture'),
  // 위층 왼쪽 끝 방. 바닥, 높은 받침대, 지붕으로 가는 비탈, 가는 임시 발판. 오른쪽 아래는 왼쪽 위 방의 건물 밑이라 벽으로 막는다.
  block(-808, 3110, FAR_WEST_FLOOR, FAR_WEST_BOTTOM, 'picture'),
  platform(block(FAR_WEST_DECK.left, FAR_WEST_DECK.right, FAR_WEST_DECK.top, FAR_WEST_DECK.bottom, 'picture')),
  ...floor(FAR_WEST_RAMP, FAR_WEST_DECK.bottom, 'added'),
  block(3060, 3110, WEST_BOTTOM, FAR_WEST_FLOOR, 'picture'),
  // 방의 테두리. 그림 바깥(검은 자리)에 세운다. 세로 통로의 왼쪽 벽은 왼쪽 위 방의 바닥 밑부터다.
  block(-7989, -7939, -3225, 2013, 'edge'),
  block(8459, 8509, -473, 1000, 'edge'),
  // 세로 통로의 양쪽 벽. 그림의 바위와 검은 이음매(SEAM_SHADES) 위에 네모로 칠하면 세로 띠로 떠 보여서 칠하지 않는다(2026-12-16)
  block(5952, 6002, WEST_BOTTOM, -473, 'picture'),
  block(7636, 7686, -1774, -473, 'picture'),
  block(17779, 17829, -3225, -1396, 'edge'),
  block(-858, -808, -3737, FAR_WEST_BOTTOM, 'edge'),
  // 위층 복도 바닥 밑의 빈자리. 결투장 그림의 아래 끝까지 깔린 먼 층(config/parallax.ts의 gi-upper)이 통로에서 밝은 띠로 비쳐 검게 덮는다(2026-12-16)
  block(7636, 14407, -1774, -1396, 'black'),
  // 방 끝에 세운 바위(config/edgeProps.ts의 rock-edge)의 면에 맞춘 막음(2026-12-16). 차례로 등이 달린 방의 오른쪽 끝, 위층 왼쪽 끝 방의 왼쪽 끝이다
  block(8352, 8459, -473, 738, 'picture'),
  block(-808, -702, -3737, FAR_WEST_FLOOR, 'picture'),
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
 * 뛰어도 넘지 못하는 문의 폭과 높이(m). 보통 점프로는 머리가 약 2.2m까지 오르고(PLAN 9.2), 2026-12-14까지의 대시 점프(2.4m)로는 약 3.3m까지
 * 올랐다. 그래서 묶음 타에서 2.8m를 4.2m로 올렸다(tests/hazards.test.ts). 2026-12-15에 대시 점프가 보통 점프 높이가 된 뒤에도 그대로 둔다. 체험판(방 4)의 문은 대시 점프가 없던 때의 2.8m 그대로다.
 */
const DOOR = { width: 0.3, height: 4.2 };
/** 인물에서 문까지(피그마 px). 1.2m라 문 앞에 선 토리가 인물에게 말을 걸 수 있다(talk.talkRange 1.4m). */
const DOOR_AHEAD = 180;

/**
 * 대화하는 인물 세 자리(PLAN 2.1, 2.8의 둘째 표, 10절 묶음 카). 자리는 기획 담당이 맵 화면 위에 얹은 표시에서 어림한 값이라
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
const BOSS_2_X = -4330;
const BOSS_4_X = 3130;
const DOOR_4_X = 4110;
const HOST_X = ARENA_LEFT - 450;
const TALKERS: readonly TalkerData[] = [
  { id: 'scene-2-boss', role: 'boss', ...onGround(BOSS_2_X, 1600), lines: 'scene-2-boss', again: 'scene-2-boss-again', door: null },
  {
    id: 'scene-4-boss',
    role: 'boss',
    ...at(BOSS_4_X, TALK_RUNGS[1][2]),
    lines: 'scene-4-boss',
    again: 'scene-4-boss-again',
    // 바닥 길만 막는다(묶음 레-3). 위로는 고리의 두 줄이 문 위를 건넌다
    door: { ...at(DOOR_4_X, HALL_FLOOR), ...DOOR },
  },
  {
    id: 'scene-10-host',
    role: 'host',
    ...at(HOST_X, UPPER_FLOOR),
    lines: 'scene-10-host',
    again: 'scene-10-host-again',
    door: { ...at(HOST_X + DOOR_AHEAD, UPPER_FLOOR), ...DOOR },
    doorLines: 'scene-10-host-door',
    openLines: 'scene-10-host-open',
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
 * - #6: 세로 통로 그림 안, 리프트가 닿는 위층 복도 입구 층(159:67)이다. 이 자리 위의 임시 판(WEST_RUNGS)으로 뛰어 #7로 오른다.
 * - #7: 오른쪽(세로 통로)에서 들어와 왼쪽으로 간다. #8에서 되돌아 나올 때 이 띠를 다시 지나지만 이미 저장한 지점이라 저장하지 않는다.
 * - #8: 세로 통로 왼쪽 위 방의 지붕에서 임시 비탈을 내려와 들어선다. 끊기는 선(3110)의 왼쪽이다.
 * - #9: 위층 복도의 입구(7636)에서 3m 안쪽이다. 세로 통로를 올라 #7로 가는 길에 입구 앞 발판(6922~7636)을 디디므로, 그때 저장되지 않게
 *   띠를 입구에서 2m 안쪽부터 둔다. 열쇠 문(KEY_DOORS, 묶음 파)은 입구와 이 띠 사이(7716)에 있어, 문을 지난 뒤에 저장한다.
 * arrivalRewinds는 걸어서 그 장면에 왔을 때의 회귀 횟수다. 정리에서 첫 절단은 #2에서 반드시 겪으므로 #3부터 1이다.
 * 첫 전투와 보스전에서 자르는 것은 플레이어가 고르므로 세지 않는다.
 */
const SCENES: readonly SceneData[] = [
  // 2026-12-15에 -7639에서 0.4m 뒤로 물렸다. 돌담까지 걸어 볼 자리가 2.1m 남는다
  { number: 1, pictures: ['gi-village-1'], entry: { ...onGround(-7700, 1813), facing: 1 }, arrivalRewinds: 0 },
  {
    number: 2,
    pictures: ['gi-village-2'],
    entry: { ...onGround(-4700, 1670), facing: 1 },
    save: saveBand(-4741, -4441, 1779),
    arrivalRewinds: 0,
  },
  { number: 3, pictures: ['gi-hall-1'], entry: { ...onGround(-1400, 669), facing: 1 }, arrivalRewinds: 1 },
  { number: 4, pictures: ['gi-hall-2', 'gi-hall-2-upper'], entry: { ...onGround(1400, 719), facing: 1 }, arrivalRewinds: 1 },
  { number: 5, pictures: ['gi-hall-3'], entry: { ...onGround(5226, 738), facing: 1 }, arrivalRewinds: 1 },
  { number: 6, pictures: ['gi-shaft'], entry: { ...onGround(7300, -1889), facing: -1 }, arrivalRewinds: 1 },
  {
    number: 7,
    pictures: ['gi-west-1'],
    entry: { ...onGround(5940, WEST_FLOOR), facing: -1 },
    // 오른쪽(세로 통로)에서 들어오는 입구와 큰 방의 고리로 뚜껑을 지나 들어오는 입구(묶음 레-3, PLAN 2.10)
    save: saveBand(5740, 6002, WEST_FLOOR),
    // 세로 통로에서 막 올라선 바닥 끝에서도 저장한다. 방패가 6300까지 나와 있어 쓰러뜨리기 전에는 위의 띠에 닿지 못한다(2026-12-16)
    alsoSave: [saveBand(LID.left, LID.right, WEST_FLOOR), saveBand(6400, 6672, WEST_FLOOR)],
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
 * 토리는 오른쪽 위의 지붕에서 비탈과 받침대를 지나 리프트(FAR_WEST_LIFT)로 바닥에 내려선다. 바닥에서 상대 쪽으로 걸어가
 * 몸통 중심이 받침대 왼쪽 끝 아래(START_8)를 넘으면 싸움이 시작되고 리프트가 받침대로 올라간다. 받침대(바닥에서 6.3m)는 대시 점프로도 닿지 않아,
 * 싸우는 동안에는 돌아가지 못한다. 이기면 리프트가 내려오고 열쇠(KEYS)가 나온다(새 계획 7.3).
 * 싸우는 자리의 오른쪽 끝은 방의 벽(3060)이고, 왼쪽 끝은 결투가 시작될 때 닫히는 벽(ARENA_8_LEFT)이다. 방 전체(-808~3060)는 폭이 25.8m라
 * 대시로 돌진을 지나가면 상대가 토리 뒤로 15m 넘게 달려가 벽에 부딪혔고, 굳은 1.5초 안에 걸어서 닿지 못했다. 그래서 왼쪽에 벽을 세워
 * 예전 결투장과 비슷한 폭(14.4m)으로 좁혔다. 벽은 리프트(1190~1540)의 왼쪽에 선다.
 * 상대는 기획 담당이 짚은 93%(2840)에 선다. 자리와 폭은 모두 자리값이다. 상대와 토리는 번호로만 부른다.
 */
const ARENA_8_LEFT = 895;
const START_8 = 1550;

/**
 * 방의 리프트. 세로 통로의 것은 아래 끝(긴 발판)에서, 위층 왼쪽 끝 방의 것은 위 끝(받침대)에서, 큰 방 고리의 둘은 아래 끝(덤불 너머 승강장, 긴 판)에서
 * 시작한다. 방을 다시 만들면(회귀, 장면 건너뛰기) 처음 자리로 돌아간다. 세로 통로의 리프트가 첫째다(테스트가 그 순서로 읽는다).
 */
const LIFTS: readonly LiftData[] = [
  {
    id: 'scene-6-lift',
    left: m(SHAFT_LIFT.left),
    right: m(SHAFT_LIFT.right),
    low: m(LONG_PLATFORM.top),
    high: m(-1889),
    thickness: m(RUNG),
    ropeTop: m(-2087),
    start: 'low',
  },
  {
    id: 'scene-8-lift',
    left: m(FAR_WEST_LIFT.left),
    right: m(FAR_WEST_LIFT.right),
    low: m(FAR_WEST_FLOOR),
    high: m(FAR_WEST_DECK.top),
    thickness: m(RUNG),
    ropeTop: m(FAR_WEST_LIFT.ropeTop),
    heldAt: m(FAR_WEST_LIFT.heldAt),
    start: 'high',
    duel: DUEL_8,
  },
  {
    id: 'scene-4-lift',
    left: m(LOOP_LIFT.left),
    right: m(LOOP_LIFT.right),
    low: m(LOOP_LANDING[2]),
    high: m(LOOP_TOP),
    thickness: m(RUNG),
    ropeTop: m(LOOP_ROPE_TOP),
    start: 'low',
  },
  {
    id: 'scene-4-lid-lift',
    left: m(LID_LIFT.left),
    right: m(LID_LIFT.right),
    low: m(LOOP_TOP),
    high: m(LID_TOP),
    thickness: m(RUNG),
    ropeTop: m(LID_LIFT_ROPE),
    start: 'low',
    mouth: { left: m(LID.left), right: m(LID.right), y: m(WEST_BOTTOM) },
    upOnly: true,
  },
];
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
    // 꼬리 끝이 오른쪽 벽에 닿는 자리다. 네모일 때는 2840이었다(2026-12-16)
    opponentX: m(2740),
    numbers: ['번호 1', '번호 2'],
    // 시작 자리를 넘으면 싸움 전에 첫 전투 상대의 한 줄이 뜬다(2026-12-15, config/dialogue.ts). 이름 칸은 줄에서 비운다
    intro: 'scene-8-opponent-before',
    // 피그마에 놓인 자리다(2026-12-16). 연출 담당이 같은 날 아침 같은 그림을 같은 자리에 덫으로 놓은 것(scene-8-vine-hang-1, 2)과 두 겹이
    // 되어 하나로 합쳤다. 싸움이 시작될 때 자라 내려오는 연출은 그 덫의 것이다
    bushes: [
      { id: 'bush-8-ceiling', art: 'wide', left: m(1525), top: m(FAR_WEST_FLOOR) - 5.8 },
      { id: 'bush-8-hanging', art: 'hang', left: m(2299), top: m(FAR_WEST_FLOOR) - 5.9 },
    ],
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
    // 진행자의 문을 지나면(문 바로 오른쪽에서 결투장 왼쪽 끝까지, 윗단 위 4m에서 윗단 아래 0.6m까지. 결투장 바닥은 넣지 않는다) 장면을 끊고 결투장의 옆문으로 들어선다.
    // 윗단에서 결투장 바닥으로 뛰어내려 들어가던 흐름을 대신한다(2026-12-15 개발 담당). 옆문은 윗단 벽 바로 오른쪽이다
    entrance: {
      from: { left: m(HOST_X + DOOR_AHEAD) + DOOR.width / 2 + 0.05, right: m(ARENA_LEFT), top: m(UPPER_FLOOR) - 4, bottom: m(UPPER_FLOOR) + 0.6 },
      x: m(15317) + 0.45,
    },
    intro: 'scene-10-boss-before',
    rally: 'scene-10-boss-phase2',
    outro: 'scene-10-boss-won',
    speaker: 'boss',
  },
];

/**
 * 길에 놓인 무기 셋(PLAN 2.4, 2.8, 10절 묶음 거). 자리는 기획 담당이 맵 화면 위에 얹은 표시에서 어림한 값이고 모두 자리값이다.
 * - 숨은 무기(#7): 위층 왼쪽 방 바닥의 격자 뚜껑 밑, 구멍 벽의 선반(FANG_SHELF) 가운데다. 위층 바닥과 지붕의 줄기 벽 앞에서 모두 보이지만
 *   (VIEW_FLOORS), 뚜껑은 아래에서만 열려 큰 방의 고리로 올라와야 닿는다. 승강기(LID_LIFT)를 타고 앞을 지나면 E를 누르지 않아도 집는다(onTouch).
 *   모르고 지나치면 고리를 처음부터 다시 돌아야 하고, 독니는 늘 지니는 무기라 집지 않을 까닭이 없다.
 * - 근접 강타 무기(#5, 불을 뿜는 스프레이): 긴 발판으로 오르는 임시 계단의 둘째 칸(PLATFORM_STEPS) 가운데다. 2026-12-12에 기획 담당이
 *   경비 몬스터 1을 만나기 전에 얻어 싸움에 쓰게 하자며 이 칸으로 옮겼다(피그마의 정리도 고쳤다고 했다). 그 전에는 바닥의 구멍 건너편(8200)에
 *   있어 대시 점프로 건너 얻었는데, 길에서 벗어난 자리라 굳이 가지 않을 것 같다고 했다.
 * - 빠른 무기(#7)는 2026-12-08에 기획 담당이 빼기로 해서 방에 놓지 않는다(PLAN 11.7). 세로 통로 왼쪽 위 방의 지붕, 그림의 22%(3700)에
 *   있었다. 무기의 값과 동작(config/weapons.ts, moves.ts)은 남겨 두어, 다시 넣으려면 아래에 { kind: 'quick', ...onGround(3700, -3238) }을 더한다.
 * - 덩굴을 끊는 무기(#9, 표창): 위층 복도 둘째 그림의 85%(13900), 복도 끝이다. 정리대로 덩굴 장치와 바위를 지난 끝에서 얻는다(새 계획 8.2의 #9).
 *   묶음 레-6(커밋 8b080fc)에서 복도 가운데(11060)로 당기고 뒤쪽 절반에 장치 둘을 더했다가, 10절 1단계에서 장치와 함께 되돌렸다.
 */

const SPRAY_STEP = PLATFORM_STEPS[1];
/** 표창이 놓인 자리(피그마 x). 자리값이다. */
const CUTTER_X = 13900;
const WEAPONS: readonly WeaponData[] = [
  { kind: 'hidden', ...at((LID.left + LID.right) / 2, FANG_SHELF), onTouch: true },
  { kind: 'heavy', ...at((SPRAY_STEP[0] + SPRAY_STEP[1]) / 2, SPRAY_STEP[2]) },
  { kind: 'cutter', ...onGround(CUTTER_X, UPPER_FLOOR) },
];

/**
 * 길의 경비 몬스터(새 계획 5절과 8.2). 2026-12-15에 개발 담당이 "모두 한 패턴만 반복하고, 그 과정이 길어 지루하다, 한 몬스터의 체력을
 * 키우는 대신 여러 몬스터가 나오게 하자, 제자리에 서서 모션만 반복하는 것도 이상하다"고 해서 다시 짰다(sim/guards.ts).
 * 할로우 나이트의 길의 적처럼 몬스터마다 하는 일이 하나이고 체력이 낮으며, 역할이 다른 것을 섞어 놓는다. 모두 자기 구역(zone) 안에서 오간다.
 * 구역은 땅 한 토막 안쪽으로 잡아 몬스터가 땅 끝에서 떨어지지 않는다. 모두 자리값이다.
 * - #4 큰 방의 아래층: 돌진 몬스터 하나. 다리를 건넌 토리가 나루를 다시 만나러 가는 평지이고, 길에서 처음 만나는 적이라 1 대 1이다(2026-12-15
 *   개발 담당). 그 전에는 처음 만나는 적이 #5의 방패였고, 작은 몬스터 셋은 고리에서 한꺼번에 처음 만났다. 할로우 나이트의 첫 지역도 기어다니는
 *   적 하나를 먼저 만나게 한 뒤 다른 적과 섞는다. 들어서는 자리(1400)에서 4.5m 앞(2080)까지 다가가기 전에는 토리를 알아보지 못하고 거기서
 *   끝까지만 오간다(after). 알아본 뒤에는 잠깐 쉬었다가 예고하고, 물러나면 들어선 자리의 2.3m 앞에서 돌진이 멈춘다. 처음에는 들어서자마자 5.5m
 *   앞에서 알아보고 달려들어 당황스럽다는 지적을 받았다(2026-12-15 저녁). 오른쪽 끝은 인물에게 오르는 첫 칸(TALK_RUNGS, 2460) 앞이다. 첫 칸은 바닥에서 1.15m라 밑에 두면 칸에 올라선 토리가 치지 못한다(143번).
 * - #4 큰 방 고리의 긴 판(LOOP_DECK): 돌진 둘이 함께 덤빈다(2026-12-16 개발 담당). 둘의 구역이 같아 먼저 달려든 것을 넘으면 뒤의 것이 온다.
 *   전날에는 앞의 것을 쓰러뜨려야 안쪽의 것이 알아보게(after) 했는데, 하나씩 덤벼 위협이 되지 않았다. 앞의 것은 뛰어들기였고 침도 있었는데,
 *   길에서 여기에만 나와 작은 몬스터를 돌진 하나로 통일했다. 리프트에서 건너오는 토리(왼쪽)를 본다. 구역은 판의 왼쪽 끝에서 1.4m 안쪽에서
 *   끝나, 건너온 자리에 서 있으면 공격이 코앞에서 멈춘다(예고와 쉬는 틈을 다치지 않고 본다). 위층으로 오르는 승강기(LID_LIFT)의 가운데에 선
 *   토리에게 닿지 않는다.
 * - #5 등이 달린 방(경비 몬스터 1): 방패 몬스터 하나. 긴 발판 위 세로 통로 입구(6002)에서 리프트 앞(6520)까지를 오가고, 토리를 보면 통로 입구에
 *   선다. 몸의 벽이 통로 왼쪽 벽과 이어져 리프트를 막으므로, 쓰러뜨려야 세로 통로로 간다(8.2). 앞은 긴 발판 끝까지 2.1m라 더 나오지 않는다.
 *   불 무기(근접 강타 무기)를 막 얻은 자리라, 불이 목도리를 뚫는 것을 익힌다.
 * - #7 위층 왼쪽 방(경비 몬스터 2): 방패 몬스터와 돌진 몬스터. 오른쪽에서 오는 토리를 본다. 방패는 뚜껑(LID)의 오른쪽부터 6300까지, 돌진은
 *   같은 자리부터 바닥 끝(6672) 앞까지 오가서 둘을 함께 상대한다(2026-12-16 개발 담당). 그 전에는 방패가 6050까지만 나오고 돌진이 그 앞만 오가,
 *   돌진을 뛰어넘은 뒤 방패를 따로 만났고 방패에게는 다칠 일이 없었다. 세로 통로에서 올라선 자리(6640)는 방패가 알아채 밀치는 거리(guard.noticeRange) 밖이다.
 *   고리로 뚜껑에서 올라오면 방패의 왼쪽에 선다. 독니는 목도리를 뚫는다(weaponHidden.piercesArmor).
 * - #1의 작은 경비 몬스터는 다른 세션이 허수아비로 바꾸므로 2026-12-14까지의 제자리 몬스터(post) 그대로 둔다.
 */
const SHIELD = { kind: 'shield' as const, width: 1.18, height: 1.8 };
/** 돌진 몬스터. 낮고 긴 몸이라 보통 점프로 넘는다. 맨꼬리 두 번에 쓰러진다. */
const CHARGER = { kind: 'charger' as const, width: 0.95, height: 0.5, health: 2 };
/**
 * #7의 방패와 돌진의 처음 자리. 회귀하면 서는 자리(#7의 entry, 5940)의 앞쪽에 둘을 함께 둔다. 방패가 앞에서 다가오고 돌진이 그 뒤에서 달려 나온다.
 * 돌진이 회귀 자리의 뒤(6300)에 있었을 때는 되살아난 지 0.7초에 등 뒤에서 받혔고, 지금은 피하지 않고 서 있어도 1초 뒤에 처음 맞는다(2026-12-16 측정).
 */
const GUARD_7_X = 5400;
const CHARGER_7_X = 5250;
/** 피그마 x 둘로 적은 구역을 미터로 */
const zone = (left: number, right: number): readonly [number, number] => [m(left), m(right)];
/**
 * 고리의 긴 판에서 돌진이 가는 오른쪽 끝. 몸(0.95m)이 리프트의 왼쪽 0.4m에 걸치고 가운데에는 닿지 않는다.
 * 리프트 앞(4843)에서 끝냈더니 토리와 벌릴 거리(foeCharge.minRange)가 0.4m 더 모자라, 4547 오른쪽에 선 토리를 보고도 달려들지 못하고 서 있었다(2026-12-16).
 */
const DECK_FOES_RIGHT = 4905;
/** 고리의 긴 판에서 돌진 둘이 함께 쓰는 구역 */
const DECK_ZONE = zone(4150, DECK_FOES_RIGHT);
/** 위층 왼쪽 방에서 둘의 구역이 시작하는 왼쪽 끝(뚜껑의 오른쪽) */
const WEST_FOES_LEFT = 5115;
/*
 * #1에는 허수아비만 세우고 몬스터를 놓지 않는다. 적은 다리를 건너 나루를 다시 만나는 #4에서 처음 나온다(2026-12-15 개발 담당
 * "초반에는 허수아비만 나오고 적은 그 다리 건너 npc 있는 곳에서 처음으로 나오게 해줘"). 그 전에는 같은 날 팀 회의 목록의
 * "첫 npc 있는 곳에 몬스터 두마리"에 따라 허수아비 너머에 돌진 몬스터와 침 몬스터를 놓았다.
 */
const GUARDS: readonly GuardData[] = [
  // 큰 방의 아래층. 길에서 처음 만나는 적이다
  { id: 'scene-4-guard-first', ...onGround(2250, HALL_FLOOR), ...CHARGER, facing: -1, zone: zone(1750, 2440), after: { zone: zone(2080, 2440) } },
  // 고리의 긴 판(3940~5190). 안쪽의 돌진과 앞의 돌진이 함께 덤빈다. 앞의 것은 뛰어들기였고 안쪽에는 침 몬스터(scene-4-guard-3)도 있었는데, 길에서 여기에만 나와
  // 2026-12-16에 개발 담당이 둘 다 뺐다. 동작과 값은 남겼다(sim/guards.ts의 leaper와 spitter)
  { id: 'scene-4-guard-1', ...at(4780, LOOP_DECK[2]), ...CHARGER, facing: -1, zone: DECK_ZONE },
  { id: 'scene-4-guard-2', ...at(4480, LOOP_DECK[2]), ...CHARGER, facing: -1, zone: DECK_ZONE },
  // 위층 왼쪽 방의 지붕에 묶음 레-5에서 세웠던 작은 경비 몬스터(scene-8-guard-roof)는 밀도 규칙을 채우려고 놓은 것이라
  // 새 계획 3.2와 10절 1단계에서 뺐다(known-issues 119번)
  {
    id: 'scene-5-guard',
    ...at(6002 + (SHIELD.width * FIGMA_PER_M) / 2, LONG_PLATFORM.top),
    ...SHIELD,
    blockHeight: m(LONG_PLATFORM.top + 473),
    health: 3,
    facing: -1,
    zone: zone(6002, 6520),
    scene: 5,
  },
  // 벽의 높이는 몸의 키 그대로다(blockHeight 없음). 점프로는 발이 1.33m까지만 올라 1.8m인 몸을 넘지 못한다. 2026-12-16까지는 문과 같은 4.2m라,
  // 머리 위로 지나는 쇠 다리(바닥에서 3.74m)까지 보이지 않는 벽이 솟았다
  { id: 'scene-7-guard', ...onGround(GUARD_7_X, WEST_FLOOR), ...SHIELD, health: 3, facing: 1, zone: zone(WEST_FOES_LEFT, 6300), scene: 7 },
  { id: 'scene-7-guard-2', ...onGround(CHARGER_7_X, WEST_FLOOR), ...CHARGER, facing: 1, zone: zone(WEST_FOES_LEFT, 6655), scene: 7 },
];

/** #8의 첫 전투를 이기면 나오는 열쇠. 기획 담당이 짚은 gi-west-2의 73%(2050), 바닥 위다(PLAN 2.8). 자리값이다. */
const KEYS: readonly KeyData[] = [{ id: 'scene-8-key', ...onGround(2050, FAR_WEST_FLOOR), duel: DUEL_8 }];

/**
 * #9 입구의 열쇠 문(PLAN 2.4와 2.8의 [결정], 10절 묶음 파). 세로 통로를 오르면 #7로 들어가는 자리보다 아래에서 위층 복도가 먼저 열려 있어,
 * 막지 않으면 #7과 #8을 건너뛴다. 문은 복도 입구(7636)에서 80px(0.53m) 안쪽에 세워, 입구 앞 발판(6922~7636)과 #7로 오르는 임시 판
 * 셋(WEST_RUNGS)을 막지 않는다. #9의 저장 띠(7936부터)보다 왼쪽이라 문을 지난 뒤에 저장한다.
 * 위 끝은 위층 복도 그림의 위 끝(-3225, 바닥에서 8.9m)이다. #7로 오르는 임시 발판(바닥에서 2.8m)이나 왼쪽 위 방의 바닥(4.7m)에서
 * 오른쪽으로 뛰어도 머리가 약 2.2m 더 오를 뿐이라 넘지 못한다. 열쇠를 지닌 토리가 1.5m 안에 오면 열린다(config의 key.openRange).
 * 막는 방법(문, 덩굴, 생기는 발판)은 팀이 정하면 바꾼다(PLAN 11.5). 자리는 자리값이다.
 */
const KEY_DOOR_X = 7716;
const KEY_DOORS: readonly KeyDoorData[] = [
  { id: 'scene-9-door', key: 'scene-8-key', ...at(KEY_DOOR_X, UPPER_FLOOR), width: DOOR.width, height: m(UPPER_FLOOR - -3225) },
];


/** #2의 덩굴 덫이 선 자리(피그마 x). 기획 담당이 맵 위에 짚은 오르막 가운데다(PLAN 2.8의 셋째 표, 54%). */
/**
 * #2의 눕은 덩굴. 가운데(피그마 px)와 폭(m). 비탈의 완만한 아랫부분(9~15도)에 놓아 대시 점프를 익히는 자리로 삼는다(2026-12-15 팀 회의 뒤
 * 개발 담당 결정). 보통 점프는 이 비탈에서 왼쪽 끝을 2.8m 넘게 지나지 못해 어디서 뛰어도 걸리고, 점프에 대시를 붙이면 3.95m까지 가서
 * 왼쪽 끝의 1.3m 앞부터 끝까지 어디서 뛰어도 넘는다(걸어서 0.36초, tests/hazards.test.ts). 걷는 속도나 대시 거리를 바꾸면 이 폭과
 * 다리의 끊긴 자리(BRIDGE_GAP), 멈추는 자리(hint.dashStopAhead)를 다시 잰다(known-issues 155번). 7m를 가던 대시 점프가 있던 때는 3.1m였다.
 * 왼쪽 끝(-3903)은 #2의 인물(BOSS_2_X) 2.85m 뒤다. 인물 앞에 E가 뜬 채 지나와 멈춰 서므로, 말을 걸기 전에 덩굴을 뛰어넘지 않는다. 오르막의 대시 점프는 보통 점프보다 덜 떠서 줄기 하나의 키로는 가를 수 없고 폭으로 가른다(known-issues 75번).
 * 12-07에 사용자가 "한 줄만 자라게" 해 달라고 한 것(90번)과 부딪혀, 여러 줄기 대신 바닥을 기는 줄기 한 가닥으로 그린다. 자리값이다.
 */
const TRAP_2_X = -3689;
const TRAP_2_Y = 1690;
// 2026-12-16 연출 담당: 덩굴 그림 한 덩이(폭 1.5m, 키 0.57m)에 맞춰 2.85m에서 줄였다
const TRAP_2_WIDTH = 1.5;
/**
 * 바위에 맞아 다시 서는 자리(피그마 x, PLAN 6.1). 덩굴 왼쪽 끝의 3m 앞, #2의 인물 바로 앞이라, 그대로 오른쪽으로 걸으면 키 그림이 뜨고
 * 1.1m 앞(hint.dashStopAhead)에 멈춰 섰다가 다시 걷는다. 자리값이다.
 */
const BOULDER_2_SAFE_X = TRAP_2_X - (TRAP_2_WIDTH / 2 + 3) * FIGMA_PER_M;
/**
 * 서 있는 덫 식물 한 줄기(#9)의 걸리는 폭과 키(m). 눈에 보이는 식물은 이보다 조금 크다(art/plant.ts). 2026-12-07에 사용자가 "한 줄만 자라게"
 * 해 달라고 다시 말해, 3.3m 띠였던 덫을 한 자리에 선 식물로 바꿨다(known-issues 90번).
 * 2026-12-15까지는 #2의 덫도 이 줄기였다. 키는 2026-12-14까지 0.9m였고, 대시 점프를 낮춘 뒤(10절 8단계) 0.3m로 낮췄다.
 * #2의 덫은 그날 팀 회의 뒤 눕은 덩굴(TRAP_2_WIDTH)로 바꿨다. #7의 계단에 서 있던 줄기는 2026-12-16에 뺐다. 자리값이다.
 */
const TRAP_PLANT = { width: 0.4, height: 0.3 };

/**
 * 보스 앞 위층 복도의 덫(피그마 x, 새 계획 8.2의 #9). 둘째 장치(10750)가 쏘는 범위 안, 장치 3.3m 앞에 선 줄기다. 첫째 장치에서는 덩굴만 만나고
 * 여기서는 덩굴과 바닥의 덫을 함께 만난다. 보스 1페이즈가 둘을 섞어 쓰는 것을 미리 겪게 하려고 놓았다. 줄기에 묶인 동안 날아온 덩굴을 맞으면 다친다
 * (새 위험을 혼자 만나게 한 뒤 조건을 하나 더하는 Yacht Club Games의 배치, 2026-12-15).
 * 장치의 몸이 토리를 묶게 된 뒤로(2026-12-16) 10500(장치 1.7m 앞)에서는 줄기를 넘은 점프가 장치 위로 떨어져 묶였다. 줄기를 넘어 내려선 뒤
 * 장치를 칠 자리가 남게 옮겼다. 화면 없이 무기 다섯 가지(맨꼬리 포함)와 떠나는 때, 뛰는 자리를 바꿔 75번 해 보면 10000~10400에서는 장치에 묶인 적이 없고,
 * 날아온 덩굴에 묶인 것은 10000에서 56번, 10250에서 21번, 10400에서 14번이었다(피하지 않고 다가가 치기만 했을 때).
 * 10300부터는 줄기에 바짝 붙어 뛰면 장치 코앞에 내려서서 치다가 묶인다. 자리값이다(tests/upperHall.test.ts).
 */
const TRAP_9_X = 10250;

/**
 * 길의 덩굴 덫(PLAN 2.3). #9는 위로 말려 자란 식물 한 줄기이고, #2는 비탈을 기는 줄기 한 가닥이다. 모든 덫은 처음부터 보인다. #2의 덫은 첫 방문(회귀 0번)에
 * 숨어 있다가 다가가면 끝이 나왔다 들어갔는데, 다른 덫은 처음부터 서 있어 따로 놀았다(2026-12-14 사용자 지시로 통일).
 * #2의 덫은 처음부터 열린 대시 점프로만 넘는다(PLAN 8.2).
 * 걸리면 2.5초 묶였다가 풀린다. 보스전의 덫은 결투가 맡는다. 덫은 그림이 올 때까지 코드로 그린 식물이다.
 * 덫은 묶기만 하고 다치게 하지 않으므로, 묶인 틈을 노리는 것(구르는 바위, 몬스터, 날아오는 덩굴)이 곁에 있는 자리에만 놓는다. #7의 계단 둘째 칸에
 * 서 있던 줄기는 5m 안에 아무것도 없어 걸려도 2.5초를 기다릴 뿐이었고, "아무 의미도 없는 거 같다"는 지적에 뺐다(2026-12-16, known-issues 207번).
 */
const TRAPS: readonly TrapData[] = [
  { id: 'scene-2-trap', ...onGround(TRAP_2_X, TRAP_2_Y), width: TRAP_2_WIDTH },
  { id: 'scene-9-trap', ...onGround(TRAP_9_X, UPPER_FLOOR), ...TRAP_PLANT },
  // 묶음 레-5에서 세로 통로 왼쪽의 아래층 바닥, 위층 왼쪽 방의 지붕, 위층 왼쪽 끝 방의 받침대에 더 놓았던 덫 셋은 밀도 규칙을 채우려고
  // 놓은 것이라 새 계획 3.2와 10절 1단계에서 뺐다(known-issues 119번)
  // 2026-12-16 연출 담당의 배치도: #8 방의 왼쪽 바닥에 가로로 넓은 덩굴. 자리와 폭은 배치도에서 잰 자리값이다.
  // 배치도의 나머지 둘(중간보스가 나타나면 받침대 아래로 늘어지는 덩굴)은 첫 전투의 덤불(DUELS의 bushes)이 되었다. 애벌레가 그 덤불에 산다
  { id: 'scene-8-vine-ground', ...onGround(137, FAR_WEST_FLOOR), width: m(1050), artWidth: m(1160), art: 'ground-wide' },
];

/**
 * 구르는 바위(PLAN 8.2의 #2). 덩굴 너머의 비탈에 처음부터 서 있다가, 눕은 덩굴에 걸리거나 덩굴을 넘어 그 너머에 내려서면
 * 왼쪽으로 굴러 내려온다. #2의 저장 띠 오른쪽 끝(-4441)에서 사라진다. 맞으면 비탈 바로 앞(BOULDER_2_SAFE_X)에 다시 선다(PLAN 6.1).
 * 지름 0.65m는 토리의 키(약 0.45m)보다 커서 맞으면 다칠 바위로 보이게 한 값이다. 0.3m였을 때는 돌멩이로 보였다(known-issues 130번).
 * 맞는 원은 그 0.55배(hazard.boulderHitShare)다. 덩굴을 넘어 내려선 뒤 바위가 구르기 시작하면, 걸어 올라가면서는 0.5초쯤 안에 보통 점프를
 * 하면 넘고, 서서 기다리면 보통 점프는 1.4초, 대시를 붙인 점프는 0.9초가 넘는 여유가 있다(tests/hazards.test.ts). 걸어 올라가며 대시를 함께
 * 누르면 20도가 넘는 비탈이라 발밑의 땅이 빨리 올라와 넘지 못한다. 그래서 덩굴을 넘은 뒤의 키 그림은 점프 하나다(sim/hints.ts).
 * 덩굴에 걸려도 풀린 뒤(2.5초)에 바위가 닿아 넘을 수 있다. 자리, 지름, 빠르기는 자리값이다.
 */
const BOULDERS: readonly BoulderData[] = [
  {
    id: 'scene-2-boulder',
    // 2026-12-15에 마을 비탈을 새 그림에 맞추며 -2300에서 -2825로 옮기고 빠르기를 2.75에서 2.0으로 낮췄다. 같은 날 걷는 속도와 대시를
    // 줄이며 -2500으로 올렸다. -2825에서는 내려서서 그대로 걸으면 바위가 구르기 시작할 때 코앞이라 뛸 여유가 0.1초였다
    ...onGround(-2500, 1235),
    direction: -1,
    endX: m(-4441),
    diameter: 0.65,
    speed: 2.0,
    trigger: { trap: 'scene-2-trap', pastX: m(TRAP_2_X + TRAP_2_WIDTH * FIGMA_PER_M / 2) },
    scene: 2,
    safe: onGround(BOULDER_2_SAFE_X, 1607),
  },
];

/**
 * #9의 저절로 덩굴을 쏘는 장치 둘(PLAN 2.3, 2.8, 10절 묶음 너). 기획 담당이 짚은 위층 복도 첫 그림의 42%(9060)와 92%(10750)에
 * 서서, 오른쪽으로 오는 토리 쪽(왼쪽)으로 쏜다. 덩굴은 5m를 날아가 사라진다. 첫째의 덩굴은 #9의 저장 띠(8236까지)에 닿지 않는다.
 * 쏘는 간격과 예고는 config의 launcher에 있다. 자리와 거리는 자리값이다.
 * 2026-12-14 낮에 뒤쪽 절반에 더했던 둘(13000, 13700)은 새 계획 3.2와 10절 1단계에서 뺐다. 정리의 둘만 남는다.
 */
const LAUNCHERS: readonly LauncherData[] = [9060, 10750].map((x, i) => ({
  id: `scene-9-launcher-${i + 1}`,
  ...onGround(x, UPPER_FLOOR),
  direction: -1,
  range: 5,
  scene: 9,
}));

/**
 * 보스 앞 위층 복도의 떨어지는 바위 조각 둘(새 계획 8.2의 #9, 10절 7단계). 정리가 바위를 표시한 자리인 첫 그림의 68%와 둘째 그림의 29%다.
 * 첫째는 두 장치 사이에서, 둘째는 장치를 다 지난 뒤에 혼자 만난다. 첫째의 자리(9938)는 둘째 장치의 덩굴이 사라지는 곳(10000) 바로 왼쪽이라
 * 덩굴과 겹치지 않는다. 떨어지기 시작하는 거리는 hazard.rockAhead다. 자리값이다.
 */
const ROCK_DROPS: readonly RockDropData[] = [7636 + 0.68 * 3386, 11022 + 0.29 * 3385].map((x, i) => ({
  id: `scene-9-rock-${i + 1}`,
  ...onGround(x, UPPER_FLOOR),
  scene: 9,
}));

/**
 * #3 끝의 나무상자 더미(새 계획 8.2, 2026-12-14 결정). 정리는 꼬리로 쳐서 여는 덩굴 벽이었는데, 초록 덩굴은 묶는 덫의 모습이라
 * 나무상자 더미로 바꿨다(새 계획 5절, known-issues 120번). 정리의 자리는 다리 오른쪽 끝, 장면 전환 선 앞(93%, 1040)이다. 그 자리는 토리 앞에 그리는
 * 검은 둔덕(766부터 오른쪽으로 솟는다)에 1.4m쯤 가려서, 둔덕이 막 솟기 시작하는 850으로 당겼다. 높이는 문과 같은 4.2m라 대시 점프로
 * 넘지 못하고, 맨꼬리로 네 번 치면 열린다(체력 4, 자리값). 연 것은 상태의 wallsOpened에 적고, 저장한 뒤에 열었으면 회귀하면 다시 닫힌다.
 * 판정의 폭은 0.6m이고, 상자 더미는 왼쪽 면을 판정의 왼쪽 끝에 맞춰 오른쪽(열기 전에는 가지 못하는 쪽)으로 넓게 쌓는다(art/crate.ts).
 */
const VINE_WALLS: readonly VineWallData[] = [
  // 2026-12-16 연출 담당: 나무상자 더미 대신 폐품공장 입구의 철문 그림(view/factoryGateView.ts)으로 그린다. 치는 횟수는 그대로다
  { id: 'scene-3-wall', ...onGround(850, 669), width: 0.6, height: DOOR.height, health: 4, look: 'gate' },
  // 큰 방의 고리 입구의 갈색 가시덤불(묶음 레-3). 둘째 칸의 오른쪽 끝에 서서 칸과 고리 첫 칸 사이를 막는다. 불 무기의 불길이 닿아야만 탄다(PLAN 2.10)
  { id: THORN_4, ...onGround(TALK_RUNGS[1][1] - 45, TALK_RUNGS[1][2]), width: 0.6, height: DOOR.height, health: 1, burnOnly: true },
  // 위층 왼쪽 방(#7)의 지붕에서 #8로 가는 길을 막는 줄기 벽(2026-12-15 팀 회의의 "독니가 필요한 구간", 새 계획 7.2). 독니로 물어야 시든다.
  // 여기서 막히면 화면 오른쪽 아래의 뚜껑 밑에서 독니가 빛나는 것이 보인다(VIEW_FLOORS). 큰 방의 갈색 가시덤불을 태우고 고리로 올라와 얻는다(2026-12-16).
  // 지붕(3050~3975)의 가운데쯤이라 계단을 다 오른 토리가 벽 앞에 선다. 높이는 문과 같다. 자리값이다
  { id: FANG_GATE, ...onGround(3600, WEST_STEPS[0][2]), width: 0.6, height: DOOR.height, health: 1, opensWith: 'hidden', look: 'bulb' },
  // 위층 복도 끝(#9)에서 결투장 윗단으로 가는 길을 막는 밧줄 발(2026-12-15 팀 회의의 "표창이 필요한 구간"). 표창이 닿아야 끊긴다.
  // 표창(13900) 바로 뒤라, 복도 끝에서 밧줄 발과 그 앞에 놓인 표창을 함께 보고 집어 끊는다. 보스가 2페이즈에 매달리는 덩굴 줄을 표창으로
  // 끊는 것을 미리 겪는다(새 계획 4절 5번). 장면 #10의 그림(14407)보다 왼쪽이다. 자리값이다
  { id: STAR_GATE, ...onGround(14200, UPPER_FLOOR), width: 0.6, height: DOOR.height, health: 1, opensWith: 'cutter', look: 'ropes' },
];

/**
 * #1의 나무상자 둘(PLAN 2.7, 2.8, 10절 묶음 너). 돌담을 넘은 토리가 꼬리 공격을 처음 해 보는 자리다(VILLAGE_BASICS).
 * 꼬리로 한 번 치면 부서지고, 길을 막지 않는다(토리가 지나간다).
 * 부서진 것은 저장하지 않아서, 회귀하거나 #2의 입구로 돌아가 방을 다시 만들면 제자리에 있다. 자리와 크기는 자리값이다.
 */
const CRATES: readonly CrateData[] = [
  { id: 'scene-1-crate-1', ...onGround(-6900, VILLAGE_FLOOR), size: 0.6 },
  { id: 'scene-1-crate-2', ...onGround(-6640, VILLAGE_FLOOR), size: 0.6 },
];

/**
 * #1의 허수아비(2026-12-15). 둘째 나무상자(-6640)에서 2.6m 오른쪽이다.
 * 키 1.1m(165px)와 폭 0.5m는 연출 팀원에게 부탁한 그림의 크기다. 자리값이다.
 */
const SCARECROWS: readonly ScarecrowData[] = [{ id: 'scene-1-scarecrow', ...onGround(-6250, VILLAGE_FLOOR), height: 1.1, width: 0.5 }];

/**
 * 조작을 알려 주는 자리(PLAN 2.5, sim/hints.ts). #1에서는 나무상자 둘이나 허수아비에 다가가면 그 위에 J 키 그림이 뜨고,
 * 한 번 쳐 보면 더 뜨지 않는다. 처음 자리나 돌담 앞에서 한동안 머물면 걷기와 점프의 키 그림이 토리 위에 뜬다.
 * #2에서는 덫 앞에서 토리가 잠깐 멈춰 서고 머리 위에 대시와 점프의 키 그림이 뜬다(대시는 처음부터 열려 있다, PLAN 8.2). 덫을 넘어 땅에 서면 더 띄우지 않는다.
 */
const VILLAGE_BASICS: LessonsData['basics'] = {
  scene: 1,
  wallLeft: m(VILLAGE_LEDGE.left),
  crates: ['scene-1-crate-1', 'scene-1-crate-2'],
  scarecrow: 'scene-1-scarecrow',
};
const LESSONS: LessonsData = {
  basics: VILLAGE_BASICS,
  dash: { trap: 'scene-2-trap', boulder: 'scene-2-boulder', scene: 2, doneX: m(-1830) },
};

/*
 * #3 다리 위에는 2026-12-14 낮까지 가시 띠 둘(scene-3-spikes-1, -2)이 있었다. 끊기지 않은 다리 그림 위에 밀도 규칙을 채우려고 세운 것이라
 * 새 계획 3.2와 10절 1단계에서 뺐다(known-issues 119번).
 *
 * 2026-12-15 팀 회의 뒤 다리 가운데를 처음부터 끊었다(BRIDGE_GAP). 몸통 중심이 상판보다 0.6m 내려가면 빠진 것이고, 남은 다리가 무너지는
 * 장면 뒤에 꼬리 게이지가 차 있으면 불빛 하나를 써서 다리 앞(#3의 들어서는 자리)에 다시 서고, 덜 찼으면 탈락한다(새 계획 6.1).
 */
const PITS: readonly PitData[] = [
  {
    id: 'scene-3-bridge-gap',
    x: m(BRIDGE_GAP.left),
    y: m(BRIDGE_GAP.deck) + 0.6,
    width: m(BRIDGE_GAP.right - BRIDGE_GAP.left),
    height: 12,
    collapse: { back: onGround(-1400, BRIDGE_GAP.deck), facing: 1 },
  },
];

/**
 * 다리 그림에서 끊긴 자리의 다리를 지운다(src/art/bridgeGap.ts). 상판 윗면 70px 위부터 아치 밑까지다. 기획 담당의 끊긴 다리 그림이 오면 지운다.
 */
const BROKEN_SPANS: readonly BrokenSpanData[] = [
  { file: 'gi-hall-1', left: m(BRIDGE_GAP.left), right: m(BRIDGE_GAP.right), top: m(BRIDGE_GAP.deck - 70), bottom: m(BRIDGE_GAP.deck + 230), deck: m(BRIDGE_GAP.deck) },
];
/** 뚜껑(LID) 밑의 그림 속 땅을 비운 자리. 부딪히지 않는 검은 네모로 칠해 뚫린 것이 보이게 한다. */
const LID_HOLE: AreaData = { x: m(LID.left), y: m(WEST_FLOOR + RUNG), width: m(LID.right - LID.left), height: m(WEST_BOTTOM - WEST_FLOOR - RUNG) };
const HOLES: readonly AreaData[] = [LID_HOLE];
/** 뚜껑 밑의 독니가 구멍 속과 뚜껑 위로 내는 빛(view/lidLightView.ts). 지붕의 줄기 벽 앞에서도 눈에 띈다 */
const LID_LIGHTS: readonly LidLightData[] = [{ ...LID_HOLE, weapon: 'hidden', lidTop: m(LID_TOP), shelf: m(FANG_SHELF) }];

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
  { x: m(-1654), top: m(-268), bottom: m(VILLAGE_TOP + VILLAGE_HEIGHT) },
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
  // 마을 둘째 그림 오른쪽 끝의 검은 바위 더미는 2026-12-15에 마을 그림을 새 그림으로 바꾸며 뺐다. 새 그림에는 그 자리에 바위 더미가 없다.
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
/**
 * 고리의 긴 판 위에서 화면이 갈 수 있는 오른쪽 끝(피그마 x). 판 끝(5190)의 0.3m 너머다. 판(8.3m)이 화면(12.8m)에 다 들어와, 싸우는 동안 화면이
 * 옆으로 움직이지 않는다. 600 너머까지 열었더니 화면의 절반이 그림 없는 검은 자리였다(2026-12-16).
 */
const DECK_VIEW_RIGHT = LOOP_DECK[1] + 40;
/**
 * 위층 왼쪽 방의 지붕에서 줄기 벽(FANG_GATE)이 닫혀 있는 동안 화면이 갈 수 있는 왼쪽 끝(피그마 x). 벽(3555~3645)의 1.4m 왼쪽이다.
 * 벽을 보고 서면 화면이 장면이 끊기는 선(3110)까지 왼쪽으로 가서, 바닥의 뚜껑(4835~5100)이 화면의 오른쪽 끝에 걸렸다. 여기서 멈추면 벽은
 * 1280px 화면의 137~197px에, 뚜껑은 990~1167px에 와서 한눈에 함께 보인다(2026-12-16 플레이테스트).
 */
const GATE_VIEW_LEFT = 3350;
/**
 * 위층 왼쪽 방에서 뚜껑 밑의 독니가 놓여 있는 동안 화면의 아래 끝이 더 올라가지 않는 높이(피그마 y). 바닥과 계단과 쇠 다리에서는 바닥의 1.33m 밑이라
 * 독니와 단이 다 보인다(바닥에서 화면이 0.33m 내려간다). 지붕에서는 바닥의 0.53m 밑이라 뚜껑과 그 위로 오르는 빛줄기가 보인다. 지붕에서도 독니까지
 * 보이게 낮췄더니, 화면 왼쪽 위의 꼬리와 체력 표시가 토리와 보라 줄기 벽을 덮었다(2026-12-16). 그 대신 벽에 막히면 카메라가 독니를 비춘다(fangLook).
 * 높은 데서 뛰면 화면이 따라 올라간다(camera.airTopMargin).
 */
const LID_VIEW_BOTTOM = WEST_FLOOR + 200;
const ROOF_VIEW_BOTTOM = WEST_FLOOR + 80;
/** 지붕(-3238)에 선 몸통과 바로 아래 계단(-3158)에 선 몸통 사이 */
const ROOF_STAND = -3230;
const VIEW_FLOORS: readonly ViewFloorData[] = [
  { x: m(3110), y: m(-3812), width: m(5950 - 3110), height: m(ROOF_STAND + 3812), bottom: m(ROOF_VIEW_BOTTOM), weapon: 'hidden' },
  { x: m(3110), y: m(ROOF_STAND), width: m(5950 - 3110), height: m(WEST_FLOOR - ROOF_STAND), bottom: m(LID_VIEW_BOTTOM), weapon: 'hidden' },
];
/** 왼쪽을 보고 걸을 때 화면의 왼쪽 끝이 몸통에서 떨어진 거리(피그마 px). 화면의 앵커(camera.anchorX)와 앞을 더 보는 거리에서 온다 */
const VIEW_BEHIND = 696;
const CAMERA_AREAS: readonly CameraAreaData[] = [
  { x: m(4138), y: m(-268), width: m(5076 - 4138), height: m(973 + 268) },
  // 큰 방 고리의 긴 판이 윗부분의 오른쪽 바깥(검은 자리)을 지나 위층으로 가는 승강기로 오르는 곳(10절 6단계). 위는 위층 왼쪽 방 그림의 아래 끝이고,
  // 아래는 긴 판(LOOP_TOP)보다 1.13m 아래다
  { x: m(4482), y: m(WEST_BOTTOM), width: m(LID.right + 600 - 4482), height: m(LOOP_TOP + 170 - WEST_BOTTOM) },
  {
    x: m(GIANT_ROOM.left),
    y: m(GIANT_ROOM.top),
    width: m(GIANT_ROOM.right - GIANT_ROOM.left),
    height: m(GIANT_ROOM.bottom - GIANT_ROOM.top),
    // 오른쪽 끝은 긴 판의 왼쪽 끝이다. 긴 판은 바로 아래의 구역이 맡는다
    stand: { x: m(GIANT_ROOM.left), y: m(GIANT_ROOM.top), width: m(LOOP_DECK[0] - GIANT_ROOM.left), height: m(719 - GIANT_ROOM.top) - 1 },
    // 리프트가 꼭대기에 닿기 전 4m(약 1.3초) 동안 화면의 오른쪽이 긴 판 끝까지 열린다
    opens: { right: m(DECK_VIEW_RIGHT), fromY: m(LOOP_TOP) + 3.7, toY: m(LOOP_TOP) - 0.3 },
  },
  // 고리의 긴 판. 2026-12-16까지는 판의 왼쪽 2.4m에 선 동안 화면이 그림 끝(4482)에서 멈춰, 그 오른쪽(4560~4905)의 몬스터가 화면 밖에서
  // 공격했다("적이 안 보여서 너무 불편하고 불쾌하다"). 판 위에서는 검은 자리가 비치더라도 판 전체와 몬스터를 보여 준다. 위 끝은 큰 방과 같아
  // 리프트에서 건너올 때 화면 높이가 바뀌지 않는다. 위층으로 가는 승강기가 0.9m 오르면 아래의 구역으로 바뀌어 위로 따라 올라간다
  {
    x: m(GIANT_ROOM.left),
    y: m(GIANT_ROOM.top),
    width: m(DECK_VIEW_RIGHT - GIANT_ROOM.left),
    height: m(GIANT_ROOM.bottom - GIANT_ROOM.top),
    stand: { x: m(LOOP_DECK[0]), y: m(LOOP_TOP) - 0.9, width: m(LOOP_DECK[1] - LOOP_DECK[0]) + 0.5, height: 0.9 },
  },
  // 긴 판의 끝에서 위층 바닥까지 오르는 승강기(LID_LIFT). 오르는 동안 화면의 오른쪽 끝이 긴 판의 것에서 위층 왼쪽 방의 끝까지 고르게 열려,
  // 화면이 옆으로 한꺼번에 밀리지 않고 위층에 섰을 때의 자리 가까이로 옮겨 간다
  {
    x: m(GIANT_ROOM.left),
    y: m(-3812),
    width: m(DECK_VIEW_RIGHT - GIANT_ROOM.left),
    height: m(GIANT_ROOM.bottom + 3812),
    stand: { x: m(LID.left), y: m(LID_TOP) - 0.2, width: m(LID.right - LID.left), height: m(LOOP_TOP - LID_TOP) - 0.7 },
    opens: { right: m(6002), fromY: m(LOOP_TOP) - 0.9, toY: m(LID_TOP) - 0.25 },
  },
  // 위층 왼쪽 방의 지붕, 닫힌 줄기 벽의 오른쪽. 지붕과 그 아래 첫 칸에 선 동안이고, 오른쪽 끝은 왼쪽을 보고 걷던 화면이 이 구역의 왼쪽 끝에 막
  // 닿는 자리라 들어설 때 화면이 튀지 않는다. 벽을 열면 세지 않아 왼쪽으로 나가는 길이 앞까지 보인다
  {
    x: m(GATE_VIEW_LEFT),
    y: m(-3812),
    width: m(6002 - GATE_VIEW_LEFT),
    height: m(WEST_BOTTOM + 3812),
    stand: { x: m(3600), y: m(WEST_STEPS[0][2]) - 1, width: m(GATE_VIEW_LEFT + VIEW_BEHIND - 3600), height: 1 + m(WEST_STEPS[1][2] - WEST_STEPS[0][2]) },
    wall: FANG_GATE,
  },
];

/** 구간 끝의 출구. 다음 구간(승)은 아직 없어서 들어서도 옮기지 않는다. 결투장에 내려서면 체험판이 끝나 지금은 여기까지 오지 않는다. */
const EXITS: readonly ExitData[] = [{ x: m(17704), y: m(ARENA_FLOOR), width: 1, height: 2, to: 6 }];

/**
 * 필수 길(#1~#10)을 발밑으로 잇는 꺾은선(PLAN 2.10의 숫자 규칙, rooms/pace.ts). 빈 걸음 재기가 이 선 위에 할 일을 내려 그 사이를 잰다.
 * 피그마 px로 적는다. act는 그 점에서 하는 일이다(gap: 뛰어넘는 틈, ledge: 뛰어 오르는 턱). 높이 오르는 구간은 저절로 오르기로 센다.
 * 길을 바꾸면 이 선도 함께 고친다. tests/pace.test.ts가 점마다 땅 위에 있는지 본다. 턱의 끝처럼 땅이 두 높이로 갈리는 x에는 점을 두지 않는다.
 * 할 일 사이의 간격은 표로만 찍는다(새 계획 4절 7번에서 밀도 규칙을 버렸다).
 */
const PATH_PX: readonly (readonly [x: number, y: number, scene: number, act?: string])[] = [
  [-7700, 1813, 1],
  [-7440, 1813, 1],
  [-7290, 1693, 1, 'ledge'],
  [-7140, 1813, 1],
  [-5094, 1813, 1],
  [-4741, 1781, 2],
  [-3091, 1515, 2],
  [-1830, 786, 2],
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
  // 긴 발판의 오른쪽 끝에 멈춘 리프트에 올라 입구 층(159:67)까지 오르고, 임시 판과 159:69를 번갈아 딛는다(새 계획 7.4)
  [6730, 206, 5],
  [7300, -1889, 6],
  [7466, -2020, 6],
  [6800, -2174, 6],
  [7466, -2313, 7],
  [6880, -2451, 7],
  [6672, -2590, 7],
  [4850, -2590, 7],
  [4730, -2780, 7],
  [3975, -3238, 7],
  // 지붕의 줄기 벽은 뚜껑 밑의 독니로만 열린다. 쇠 다리로 내려와 세로 통로의 리프트로 되돌아가, 큰 방의 가시덤불을 태우고 고리로 뚜껑 밑에 오른다
  // (2026-12-16). 장면 번호는 이야기 순서라 #7로 적는다. 벽에 막히기 전에 불을 얻자마자 고리로 가면 이 앞의 #6을 지나지 않는다
  [4400, -2974, 7],
  [4550, -2974, 7],
  [4880, -3151, 7],
  [5290, -3151, 7],
  [5420, -2590, 7],
  [6672, -2590, 7],
  [6880, -2451, 7],
  [7466, -2313, 7],
  [7300, -1889, 7],
  [6730, 206, 7],
  [5686, 206, 7],
  [4546, 728, 7],
  [4138, 719, 7],
  [2950, 719, 7],
  [2640, 547, 7],
  [3130, 375, 7],
  [3460, 290, 7],
  [4000, LOOP_TOP, 7],
  [4967, LOOP_TOP, 7],
  [4967, LID_TOP, 7],
  [4730, -2780, 7],
  [3975, -3238, 7],
  [3050, -3238, 8],
  [2450, -3160, 8],
  // 받침대 왼쪽 끝에 멈춘 리프트로 바닥에 내려간다(새 계획 7.4)
  [1600, -3160, 8],
  [1600, -2215, 8],
  [2050, -2215, 8],
  // 열쇠를 얻고 #9의 열쇠 문까지 걸어 돌아가는 길(묶음 레-5). 장면 번호는 이야기 순서라 #8로 적는다
  [1600, -2215, 8, 'return'],
  [1600, -3160, 8],
  [2000, -3160, 8],
  [3050, -3238, 8],
  [3975, -3238, 8],
  // 돌아올 때도 계단참에서 다리로 올라서고, 부서진 끝에서 바닥으로 내려선다
  [4400, -2974, 8],
  [4550, -2974, 8],
  [4880, -3151, 8],
  [5290, -3151, 8],
  [5420, -2590, 8],
  [6672, -2590, 8],
  [6880, -2451, 8],
  [7466, -2313, 8],
  [7350, -1889, 8],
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
  landing: LOOP_LANDING,
  lift: { ...LOOP_LIFT, low: LOOP_LANDING[2], high: LOOP_TOP },
  deck: LOOP_DECK,
  lidLift: { ...LID_LIFT, low: LOOP_TOP, high: LID_TOP },
  fangShelf: FANG_SHELF,
  lid: { ...LID, top: LID_TOP },
  viewBottom: { floor: LID_VIEW_BOTTOM, roof: ROOF_VIEW_BOTTOM },
  rungThickness: RUNG,
};
/** #7의 쇠 다리(피그마 px). 테스트가 읽는다. */
export const GI_CATWALK = CATWALK;
/** #3 다리의 끊긴 자리(피그마 px). 테스트가 읽는다. */
export const GI_BRIDGE_GAP = BRIDGE_GAP;
export const GI_PATH: readonly PacePoint[] = PATH_PX.map(([x, y, scene, act]) => ({ ...at(x, y), scene, ...(act ? { act } : {}) }));

export const GI_SECTION: RoomData = {
  number: 5,
  // 위는 곁방 그림의 위 끝(159:73)이고, 아래는 마을 땅의 아래 끝이다. 2026-12-12에 아래쪽 곁방 둘을 빼기 전에는 그 그림의 아래 끝(3990)이었다.
  // 카메라는 바닥 선이 화면 아래에서 1.0m 위에 오게 토리를 따라가므로(PLAN 9.1) 경계를 넓혀도 마을의 화면은 그대로다.
  bounds: { left: m(-7939), top: m(-3812), right: m(17779), bottom: m(2013) },
  spawn: at(-7700, 1813 - 75),
  terrain: TERRAIN,
  boxes: [],
  branches: [],
  talkers: TALKERS,
  duels: DUELS,
  events: [],
  traps: TRAPS,
  boulders: BOULDERS,
  launchers: LAUNCHERS,
  rockDrops: ROCK_DROPS,
  vineWalls: VINE_WALLS,
  crates: CRATES,
  scarecrows: SCARECROWS,
  holes: HOLES,
  lidLights: LID_LIGHTS,
  pits: PITS,
  lessons: LESSONS,
  keys: KEYS,
  keyDoors: KEY_DOORS,
  lifts: LIFTS,
  weapons: WEAPONS,
  guards: GUARDS,
  npcs: [],
  decor: [],
  backdrops: BACKDROPS,
  exits: EXITS,
  scenes: SCENES,
  sceneCuts: SCENE_CUTS,
  foregrounds: FOREGROUNDS,
  brokenSpans: BROKEN_SPANS,
  cameraAreas: CAMERA_AREAS,
  viewFloors: VIEW_FLOORS,
};
