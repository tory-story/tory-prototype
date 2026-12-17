import type { DialogueKey, TalkerRole } from '../config/dialogue';
import type { BushArt } from '../config/caterpillars';
import type { OpponentKind } from '../config/opponents';
import type { WeaponId } from '../config/weapons';
import { GI_SECTION } from './giSection';

/**
 * 테스트 방 데이터. 길이는 미터이고 y는 아래로 커진다. 배치와 치수는 전부 자리값이다.
 * 이 파일은 데이터만 담는다. 바디와 콜라이더는 sim/roomBuilder.ts가 만든다.
 */

export interface Point {
  x: number;
  y: number;
}

/** 바닥 재질. 재질마다의 가속, 감속 배율은 config의 ground에 있다. */
export type Surface = 'normal' | 'slippery';

/** 볼록 다각형 하나. 오목한 지형은 여러 개로 나눠 적는다. */
export interface TerrainData {
  points: readonly Point[];
  surface: Surface;
  /**
   * 'picture'면 배경 그림에 그려진 땅이라 그림을 깔 때 따로 칠하지 않는다. 'temporary'면 그림에 길이 없어 개발 쪽이 임시로 놓은 땅이라
   * 그림을 깔든 말든 임시 무늬로 칠한다(roomView의 TEMPORARY). 'black'이면 그림에는 길이 끊겨 있지만 팀이 이어 달라고 한 땅이라
   * 그림을 깔 때 그림의 땅과 같은 검정으로 칠한다(2026-12-12, #5 바닥의 구멍). 'grate'면 아래에서 밀고 올라오는 격자 뚜껑이라
   * 쇠 격자로 그린다(PLAN 5절, art/grate.ts). 'stonewall'이면 판돌을 쌓은 낮은 돌담으로 그린다(2026-12-15, art/stoneWall.ts).
   * 'rock'이면 연출 담당의 바위 그림(ROCK_ART)을 땅의 오른쪽 아래 끝에 맞춰 그린다(2026-12-16, #1의 턱).
   * 없으면 늘 칠한다.
   */
  look?: 'picture' | 'temporary' | 'black' | 'grate' | 'stonewall' | 'rock';
  /**
   * 이 결투(DuelData.id)가 시작되면 사라졌다가 이기면 다시 생기는 땅. 이긴 결투는 방에 만들지 않으므로 늘 있다.
   * #8의 임시 발판 5개가 이랬는데, 10절 6단계에서 리프트(LiftData.duel)로 바꿔 지금은 쓰는 방이 없다.
   */
  vanishWith?: string;
  /**
   * 아래에서는 뚫고 오르고 위에서는 디디는 발판(2026-12-14 팀 회의, 플랫포머의 한쪽 발판). 토리의 발이 윗면보다 위에 있을 때만 막고,
   * 밑에서 뛰어오르거나 옆에서 걸어 들어오면 지나간다. 윗면은 왼쪽 끝과 오른쪽 끝의 가장 위 점을 잇는 선이라, 계단은 비탈로 적으면
   * 걸어 오르내린다(2026-12-16). 떠 있는 것(발판, 받침대, 철교)에만 쓴다.
   */
  oneWay?: boolean;
  /** 한쪽 발판이어도 아래 방향키와 점프로 내려가지 못한다. 독니로 가는 고리를 건너뛰지 않게 위층 왼쪽 방의 뚜껑에 쓴다(2026-12-17 연출 담당) */
  noDrop?: boolean;
}

/**
 * 구간 끝의 출구(PLAN 9절). 아랫변 가운데 (x, y)가 땅 위에 있는 네모이고, 토리의 몸통 중심이 이 안에 들어오면 to 방으로 옮겨
 * arrive 자리에 선다. arrive가 없으면 그 방의 처음 자리(spawn)다. 아직 없는 방이면 옮기지 않는다.
 */
export interface ExitData {
  x: number;
  y: number;
  width: number;
  height: number;
  /** 다음 방 번호 */
  to: number;
  /** 다음 방에서 설 자리(몸통 중심) */
  arrive?: Point;
}

/**
 * 방에 놓는 것(NPC, 물건, 결투 상대, 대본 사건)이 나타나는 회귀 횟수 범위(PLAN 7.4). 둘 다 없으면 늘 나타난다.
 * 방을 다시 만들 때 회귀 횟수로 거른다. 회귀할수록 친구 NPC가 줄어드는 기획을 데이터로 받는 자리다.
 */
export interface Appearance {
  /** 회귀를 이만큼 한 뒤부터 나타난다 */
  minRewinds?: number;
  /** 회귀를 이만큼 한 때까지만 나타난다 */
  maxRewinds?: number;
}

/** 회귀 횟수가 rewinds일 때 나타나는지 */
export function appears({ minRewinds = 0, maxRewinds = Infinity }: Appearance, rewinds: number): boolean {
  return rewinds >= minRewinds && rewinds <= maxRewinds;
}

export interface BoxData extends Appearance {
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  /** 꼬리 끝으로 들 수 있는지 */
  grabbable: boolean;
  /** 밀도(kg/m²). 없으면 설정의 props.density를 쓴다. */
  density?: number;
  /** 그림. 없으면 상자다. 모양만 바뀌고 물리는 같다. */
  look?: 'fruit' | 'junk';
  /**
   * 매달려 있다가 떨어지는 물건(열매). 토리의 몸통 중심이 untilX를 넘고 delaySeconds가 지나면 떨어진다.
   * 그 전에는 움직이지 않는다.
   */
  hang?: { untilX: number; delaySeconds: number };
}

/**
 * 친구 NPC가 서는 자리(PLAN 2.6). 지금은 말을 걸 수 없는 자리표시 그림이다.
 * 회귀할수록 사라지는 것은 Appearance의 회귀 횟수 범위로 적는다. 누가 언제 사라지는지는 기획이 정한다.
 */
export interface NpcData extends Appearance {
  id: string;
  /** 발밑 가운데 */
  x: number;
  y: number;
}

/** 부딪히지 않는 그림(자리표시). 길에 놓인 나무의 모양만 보여 준다. (x, y)는 밑동이다. */
export interface DecorData {
  kind: 'tree';
  x: number;
  y: number;
  /** 밑동에서 잎 가운데까지 */
  height: number;
  /** 잎의 반지름 */
  radius: number;
}

/** 말을 걸기 전까지 앞길을 막는 문. 아랫변 가운데가 (x, y)다. */
export interface DoorData {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 대화하는 인물(PLAN 2.1, 7.8). 감지 영역에 들어가 E를 누르면 말을 걸고, E를 누를 때마다 다음 줄로 넘어간다.
 * 말을 걸어도 저장하지 않는다. 회귀 지점은 장면의 입구다(SceneData). 2026-12-06 전에는 말을 걸 때 저장하는 기록관이었다.
 * 이름과 대사는 config/dialogue.ts에 있고, 기획 담당의 글 그대로다.
 */
export interface TalkerData extends Appearance {
  /** 상태(talkedTo)에 이 이름으로 적힌다. 방이 달라도 겹치면 안 된다. */
  id: string;
  /** 역할. 대화 상자의 이름과 자리표시 도형의 색을 정한다. */
  role: TalkerRole;
  /** 발밑 가운데 */
  x: number;
  y: number;
  /** 처음 말을 걸었을 때의 대사(config/dialogue.ts의 DIALOGUES) */
  lines: DialogueKey;
  /** lines를 한 번 들은 뒤에 다시 말을 걸면 하는 짧은 말. 들은 것은 회귀해도 남는다. 없으면 늘 lines다 */
  again?: DialogueKey;
  /** 말을 걸어야 지나갈 수 있는 인물이면 앞길을 막는 문 */
  door: DoorData | null;
  /** 경기 진행자만. 무기를 다 맡은 뒤 문을 열기 전에 하는 말이다. 닫으면 문이 열리고, 한 번 들었으면 하지 않고 바로 연다 */
  doorLines?: DialogueKey;
  /** 경기 진행자만. 문이 열린 뒤에 말을 걸면 하는 말 */
  openLines?: DialogueKey;
}

/**
 * 장면(PLAN 2.8, 10절 묶음 카). 기획 담당의 장면별 정리의 #1~#10이고, 저장과 배치와 디버그의 단위다.
 * 방 데이터는 장면마다 쪼개지 않는다. 장면은 맵 그림 한두 장에 대응하고, 화면이 끊기는 자리는 sceneCuts가 따로 정한다.
 */
export interface SceneData {
  /** 장면 번호. 길을 가는 순서와 같다(#8 뒤에 #7을 되돌아 나와 #9로 간다). */
  number: number;
  /** 이 장면의 맵 그림(backdrops의 file) */
  pictures: readonly string[];
  /** 들어서는 자리. (x, y)는 발밑 가운데(땅 윗면)이고, facing은 보는 쪽(오른쪽 1, 왼쪽 -1)이다. 회귀와 장면 건너뛰기가 여기에 세운다. */
  entry: { x: number; y: number; facing: 1 | -1 };
  /**
   * 저장 지점이면 그 네모. 토리의 몸통 중심이 이 안에 처음 들어설 때 저장하고 화면에는 알리지 않는다(PLAN 2.2).
   * 한 타임라인에서 한 번만 저장하므로, 되돌아 지나가도 회귀 지점이 뒤로 가지 않는다.
   */
  save?: AreaData;
  /**
   * 같은 저장 지점의 다른 입구(PLAN 2.10). 이 네모에 들어서도 save에 들어선 것과 같이 이 장면을 저장한다. 큰 방의 고리로 뚜껑을 지나
   * #7에 들어오는 길이 그렇다. save가 있을 때만 쓴다.
   */
  alsoSave?: readonly AreaData[];
  /** 걸어서 이 장면에 왔을 때의 회귀 횟수. 디버그의 장면 건너뛰기가 이 값으로 상태를 맞춘다(rooms/scenes.ts). */
  arrivalRewinds: number;
}

/** 꼬리를 걸고 매달리는 가지. 몸이나 물건과는 부딪히지 않는다. */
export interface BranchData {
  x: number;
  y: number;
  length: number;
  thickness: number;
}

/** 갈색 덤불 하나(첫 전투, sim/caterpillars.ts). 그림마다의 크기와 얼굴을 내미는 자리는 config/caterpillars.ts의 BUSH_SHAPES에 있다. */
export interface BushData {
  id: string;
  art: BushArt;
  /** 그림의 왼쪽 위(m) */
  left: number;
  top: number;
}

/**
 * 결투장과 그 상대(PLAN 7.6). 토리의 몸통 중심이 startX를 넘어 들어서면 left와 right에 벽이 닫히고 결투가 시작된다.
 * 벽은 결투가 끝나면 열린다. 이긴 결투는 상태의 duelsWon에 id로 적히고, 방을 다시 만들어도 다시 생기지 않는다.
 */
export interface DuelData extends Appearance {
  /** 상태에 이 이름으로 적힌다. 방이 달라도 겹치면 안 된다. */
  id: string;
  /** 결투장 왼쪽 끝과 오른쪽 끝의 x. 벽의 가운데가 여기에 선다. */
  left: number;
  right: number;
  /** 결투장 바닥 윗면의 y */
  floorY: number;
  /** 토리의 몸통 중심이 이 x를 넘으면 결투가 시작된다 */
  startX: number;
  /** 상대 종류(config/opponents.ts) */
  opponent: OpponentKind;
  /** 상대가 처음 서는 자리(발밑 가운데의 x). 토리 쪽(왼쪽)을 보고 선다. */
  opponentX: number;
  /** 결투장 천장의 덤불. 싸움이 시작되면 자라 내려오고, 싸우는 동안 애벌레가 얼굴을 내밀고 떨어진다(2026-12-16) */
  bushes?: readonly BushData[];
  /** 전광판에 나오는 번호. 자리표시다. 앞이 토리, 뒤가 상대다. */
  numbers: readonly [string, string];
  /**
   * 있으면 토리의 몸통 중심이 바닥 위 이 높이(m) 안에 있어야 시작한다. #8처럼 높은 받침대에서 발판으로 바닥에 내려서는 결투장에서,
   * 받침대 위를 지날 때 시작하지 않게 한다.
   */
  startAbove?: number;
  /**
   * 엔딩이 갈리는 결투(PLAN 2.1의 #11, 10절 묶음 하). 이기면 이긴 쪽 엔딩의 선택지가, 쓰러진 채 시간이 다 되면 진 쪽 엔딩의 선택지가 뜬다.
   * 방 5의 보스전과 12월 2일 체험판(방 4)의 결투 1이다. 아니면 지는 것은 배드엔딩 자리표시 글 뒤에 처음부터다.
   */
  finale?: true;
  /**
   * 결투장에 들어서는 연출(sim/arenaEntrance.ts, 2026-12-15). 토리의 몸통 중심이 from 네모에 들어서면 화면이 어두워지고 통로를 걷는 연출 뒤
   * 결투장 바닥의 x(옆문)에서 밝아지며 걸어 나온다. 경기 진행자에게 무기를 다 맡겨야 문이 열려 이 네모에 닿는다.
   */
  entrance?: { from: { left: number; right: number; top: number; bottom: number }; x: number };
  /** 결투장에 들어서면 싸움이 시작되기 전에 띄우는 대사(config/dialogue.ts). 닫으면 싸움이 시작된다. */
  intro?: DialogueKey;
  /** 이기면 엔딩의 선택지가 뜨기 전에 띄우는 대사 */
  outro?: DialogueKey;
  /**
   * 상대가 2페이즈로 넘어갈 때 싸움 도중에 띄우는 대사(config/opponents.ts의 SecondPhaseConfig). 닫을 때까지 상대는 서서 기다리고 맞지 않는다.
   * 없으면 대사 없이 잠깐 서 있다가 넘어간다.
   */
  rally?: DialogueKey;
  /** intro, rally, outro의 이름 칸에 쓰는 역할 */
  speaker?: TalkerRole;
}

/**
 * 결투를 이기면 나오는 열쇠(PLAN 2.4, 10절 묶음 파). 결투(duel)를 이기기 전에는 없고, 이긴 뒤 토리의 몸통이 닿으면 얻는다.
 * 얻은 열쇠는 상태의 keys에 id로 적힌다(timeline). (x, y)는 발밑 가운데(땅 윗면)다. 이긴 순간에는 쓰러진 상대의 몸에서 튀어나와 그 앞의
 * 바닥(y)에 떨어지므로(sim/keys.ts), x는 이긴 뒤에 다시 만든 방에서 열쇠가 놓여 있을 자리다.
 */
export interface KeyData {
  id: string;
  x: number;
  y: number;
  /** 이 결투(DuelData.id)를 이기면 나온다 */
  duel: string;
}

/**
 * 열쇠가 있어야 열리는 문(PLAN 2.4의 [결정]). 아랫변 가운데가 (x, y)다. 열쇠(KeyData.id)를 지닌 토리가 가까이 오면 열린다.
 * 열쇠가 없으면 문은 몸, 꼬리, 물건을 모두 막는다. 대시 점프로도 넘지 못하게 높게 세운다.
 */
export interface KeyDoorData extends DoorData {
  id: string;
  key: string;
}

/**
 * 리프트(새 계획 7.4). 줄 둘에 매달린 철판이고, 두 멈추는 자리(low, high) 사이를 오르내린다. 판은 한쪽 발판이라 밑에서 뚫고 지나가고
 * 토리를 누르지 않는다. 코드가 옮기고(CLAUDE.md 반드시 지킬 것 4번), 위에 선 토리를 판이 움직인 만큼 함께 옮긴다(sim/lifts.ts).
 * 길이는 m이고 y는 아래로 커진다. 빠르기와 기다리는 시간은 config의 lift에 있다.
 */
export interface LiftData {
  id: string;
  /** 판의 왼쪽과 오른쪽 끝 */
  left: number;
  right: number;
  /** 아래 끝에 멈췄을 때 판 윗면의 y */
  low: number;
  /** 위 끝에 멈췄을 때 판 윗면의 y */
  high: number;
  /** 판의 두께 */
  thickness: number;
  /** 줄을 매단 높이(y). 그리기만 하고 부딪히지 않는다 */
  ropeTop: number;
  /** 방을 만들 때 판이 있는 쪽 */
  start: 'low' | 'high';
  /**
   * 오르는 길에 지나는 천장의 좁은 구멍. 왼쪽과 오른쪽 끝, 그리고 구멍이 시작하는 천장의 밑면(y)이다(m). 판 위의 토리를 구멍에 들기 전에
   * 안쪽으로 천천히 옮기고, 구멍 안에서는 벽처럼 막아 둘레의 천장에 걸리지 않게 한다(2026-12-16). 없으면 옮기지 않는다.
   */
  mouth?: { left: number; right: number; y: number };
  /**
   * 토리를 위로만 나르는지(2026-12-16). 참이면 위 끝에 선 뒤에는 다시 올라서도 떠나지 않고, 아래에 있을 때 위에서 부르지도 못한다.
   * 아래 끝의 승강장에서는 부를 수 있다. 바닥의 뚜껑을 밀고 올라오는 승강기에 쓴다. 위에서 내려갈 수 있으면 뚜껑이 아래에서만 열리는 뜻이 없다.
   */
  upOnly?: boolean;
  /**
   * 결투가 붙드는 동안 판이 서는 높이(판 윗면의 y). 없으면 위 끝(high)이다. 위 끝이 결투 화면의 위 끝에 걸치면 판의 아랫부분이
   * 싸우는 내내 보이며 화면과 함께 흔들리므로(known-issues 131번), 그보다 높이 둔다.
   */
  heldAt?: number;
  /**
   * 이 결투(DuelData.id)가 시작되면 리프트가 위로(heldAt, 없으면 high) 올라가 싸우는 동안 붙들려 있고, 이기면 아래 끝(low)으로 내려온다(새 계획 7.3과 7.4의 #8).
   * 올라가는 동안은 토리를 싣지 않고 밑에서 뚫고 올라서지도 못한다. 이긴 결투는 방에 만들지 않으므로 그때는 여느 리프트다.
   */
  duel?: string;
}

/**
 * 땅에 놓인 무기(PLAN 2.4, 10절 묶음 거). 무기 앞에서 E를 누르면 꼬리 끝에 달고, 달고 있던 것은 그 자리에 놓인다.
 * 무기는 종류마다 하나뿐이라 종류(kind)가 이름이다. (x, y)는 처음 놓인 자리의 발밑 가운데(땅 윗면)이고 자리값이다.
 */
export interface WeaponData {
  kind: WeaponId;
  x: number;
  y: number;
  /** 참이면 앞을 지나기만 해도 집는다(2026-12-16). 다시 돌아오기 먼 자리의 무기를 모르고 지나치지 않게 한다. 늘 지니는 독니에만 쓴다. */
  onTouch?: boolean;
}

/**
 * 경비 몬스터(PLAN 2.1, 2.3, 10절 묶음 거). 제자리에 서서 길을 막고 돌아다니지 않는다. 토리가 앞에 오면 예고 뒤 밀쳐 낸다(피해 없음).
 * 몸 앞뒤로 높이 blockHeight의 벽이 서서 대시와 대시 점프로도 지나가지 못한다. 꼬리로 쳐서 체력을 다 깎으면 쓰러지고 벽이 사라진다.
 * 쓰러뜨린 것은 상태의 guardsDown(timeline)에 id로 적힌다. 행동의 값은 config의 guard에 있고, 여기 값은 모두 자리값이다.
 */
/**
 * 경비 몬스터의 종류(sim/guards.ts). 종류마다 하는 일이 하나다(2026-12-15). 없으면 제자리(post)다.
 * post는 서서 밀쳐 내고, charger는 일직선으로 달려들고, leaper는 토리가 선 자리로 뛰어들고, spitter는 멀리서 침을 뱉고,
 * shield는 펼친 목도리로 앞을 막고 밀쳐 낸다.
 */
export type GuardKind = 'post' | 'charger' | 'leaper' | 'spitter' | 'shield';

export interface GuardData {
  id: string;
  kind?: GuardKind;
  /** 처음 선 몸의 가운데 x와 발밑(땅 윗면)의 y */
  x: number;
  y: number;
  /** 몸의 폭과 키(m). 꼬리가 닿는 네모다. 제자리와 방패는 몸의 폭이 길을 막는 폭이다. */
  width: number;
  height: number;
  /**
   * 발밑에서 위로 막는 높이(m). 길을 막는 몬스터(제자리, 방패)만 적는다. 그 자리의 가장 높은 발판에서 대시 점프로 뛰어도 넘지 못하는 값이다.
   * 없으면 몸의 키만큼 막는다. 작은 몬스터(돌진, 뛰어들기, 침)는 막지 않는다.
   */
  blockHeight?: number;
  /** 체력. 맨꼬리의 한 번이 1이고, 무기를 달면 무기의 피해 배율만큼 깎인다(config/weapons.ts). */
  health: number;
  /** 처음 보는 쪽. 토리가 오는 쪽이다. 움직이는 몬스터는 걷는 쪽과 토리 쪽으로 돈다. */
  facing: 1 | -1;
  /**
   * 오가는 구역(m). 몸의 양 끝이 이 x 범위 밖으로 나가지 않는다. 땅 한 토막의 왼쪽 끝과 오른쪽 끝 안쪽으로 잡는다.
   * 없으면 제자리에서 움직이지 않는다.
   */
  zone?: readonly [number, number];
  /**
   * 먼저 만날 몬스터(id). 그 몬스터가 쓰러지기 전에는 토리를 알아보지 못하고 여기 적은 좁은 구역(m)만 오간다. 그 전이라도 토리가 이 구역에
   * 들어오거나 이 몬스터를 치면 알아보고, 그때부터 위의 zone 전체를 쓴다. 한 판에 여럿을 놓고 하나를 먼저 만나게 할 때 적는다(#4 고리의 긴 판).
   * id를 적지 않으면 토리가 이 구역에 들어올 때까지 알아보지 못하는 것만 남는다. 지켜보다가 다가갈지 고르게 할 때 적는다(#4 아래층).
   */
  after?: { id?: string; zone: readonly [number, number] };
  /** 공격에 맞으면 돌아갈 장면 번호(config의 guard.sendBack). 없으면 밀려나기만 한다. */
  scene?: number;
  /** false면 설정(guard.armor)이 켜져 있어도 방어구를 두르지 않아 언제든 꼬리가 들어간다. */
  armor?: boolean;
}

/**
 * 대본 사건의 계기(PLAN 7.8). 적은 것 가운데 하나라도 맞으면 온다.
 * 시간과 체력 비율은 사건이 딸린 결투가 싸움 중일 때만 본다.
 */
export interface EventTrigger {
  /** 싸움이 시작된 뒤 지난 시간(초) */
  fightSeconds?: number;
  /** 상대의 체력이 이 비율보다 낮아지면 */
  foeHealthBelow?: number;
  /** 토리의 체력이 이 비율보다 낮아지면. 쓰러지기 전에 사건이 먼저 오게 하는 자리다(PLAN 7.8). */
  toriHealthBelow?: number;
  /** 토리의 몸통 중심이 이 x를 넘으면 */
  toriPastX?: number;
}

/**
 * 대본 사건(PLAN 7.8). 계기가 오면 위쪽 인물이 예고 동작을 하고, 예고가 끝나면 매달린 구조물을 떨어뜨린다.
 * 구조물에 깔린 토리는 결투에서 쓰러졌을 때와 같은 버둥거림으로 꼬리를 자른다(PLAN 7.6).
 * 회귀하면 방을 다시 만들면서 사건도 처음으로 돌아가므로, 같은 계기에 같은 일이 다시 일어난다.
 * 예고 시간, 떨어지는 빠르기, 처음 한 번의 규칙은 config의 scripted에 있다. 배치와 치수는 자리값이다.
 */
export interface ScriptedEventData extends Appearance {
  /** 방이 달라도 겹치면 안 된다 */
  id: string;
  /** 이 사건이 일어나는 결투(DuelData.id). 사건은 그 결투가 시작된 뒤에만 일어난다. */
  duel: string;
  trigger: EventTrigger;
  /** 매달린 구조물. 처음에는 가운데가 x에 있고, 아랫면이 y에 있다. */
  drop: { x: number; y: number; width: number; height: number };
  /** 떨어뜨리는 인물이 서 있는 높은 발판(그림만 있고 부딪히지 않는다). y는 윗면이다. */
  ledge: { left: number; right: number; y: number };
}

/**
 * 덩굴 덫(PLAN 2.3, 10절 묶음 타). 길의 덫은 한 자리에서 위로 말려 자란 식물 한 줄기다(height). 토리의 몸통 가운데가 줄기의 폭 안으로
 * 들어오고 발이 줄기의 위 끝보다 낮으면 묶여 움직이지 못한다. 대시로 지나가도 걸리고, 줄기보다 높이 뛰어넘으면 걸리지 않는다.
 * height가 없는 덫은 땅에 깔린 띠이고, 땅에 디딘 채 그 위에 오면 걸린다(보스가 까는 덫, sim/vines.ts의 Snare).
 * 묶이는 시간과 공격으로 줄어드는 시간은 config의 hazard에 있다. 자리, 폭, 높이는 자리값이다.
 */
export interface TrapData extends Appearance {
  /** 방이 달라도 겹치면 안 된다. 바위의 계기(BoulderTrigger.trap)와 조작 안내(DashLessonData.trap)가 이 이름을 가리킨다. */
  id: string;
  /** 가운데의 x와 그 자리 땅 윗면의 y */
  x: number;
  y: number;
  /** 가로 폭(m). 서 있는 식물이면 걸리는 줄기의 폭이다. */
  width: number;
  /**
   * 서 있는 식물의 키(m, 뿌리의 땅에서 걸리는 범위의 위 끝까지). 있으면 한 줄기 식물이고, 땅에 디뎠는지와 상관없이 줄기에 들어서면 걸린다.
   * 2026-12-06에 사용자가 "깔려 있는 게 아니고 위로 말려 있는 식물처럼" 해 달라고 했는데 줄기 모양만 바꾸고 3.3m 띠로 남겨 두어
   * 다시 지적받았다(2026-12-07, known-issues 90번).
   */
  height?: number;
  /**
   * 위에서 늘어진 덩굴(2026-12-16 연출 담당). 있으면 y는 늘어진 아래 끝이고, 이 y(m)부터 아래 끝까지 덩굴이 걸린다. 토리의 몸이
   * 이 사이에 들어오면(뛰어오르다 닿으면) 걸린다. height는 쓰지 않는다
   */
  hangTop?: number;
  /** 이 결투(DuelData.id)가 벌어지는 동안에만 나타나고 걸린다(2026-12-16 연출 담당, 중간보스가 나타날 때 깔리는 덩굴) */
  duel?: string;
  /** 덩굴 그림(view/hazardView.ts). 없으면 예전 덩굴 그림이다 */
  art?: 'ground-wide' | 'hang-wide' | 'hang-corner';
  /** 덩굴 그림의 폭(m). 걸리는 폭(width)보다 넓게 그려 끝의 가는 덩굴이 걸리지 않게 한다. 없으면 width다 */
  artWidth?: number;
  /** 회귀를 이만큼 한 뒤부터 밟기 전에도 보인다. 그 전에는 숨어 있다가 걸리면 보인다(#2의 덫은 1). 없으면 늘 보인다. */
  visibleFrom?: number;
}

/** 구르는 바위가 굴러오기 시작하는 계기. 적은 것 가운데 하나라도 맞으면 온다. */
export interface BoulderTrigger {
  /** 이 덫에 토리가 걸리면(TrapData.id) */
  trap?: string;
  /** 토리의 몸통 중심이 왼쪽에서 이 x를 넘은 뒤 땅에 내려서면. 뛰어서 넘는 동안에는 기다린다. */
  pastX?: number;
  /**
   * 토리가 이 장면의 맵 그림 안에 있을 때만 pastX를 본다. 방 5는 그림이 위아래로 쌓인 한 방이라, 가로 자리만 보면 같은 x의 다른 층을
   * 걸어도 굴러온다(known-issues 80번). 없으면 가로 자리만 본다.
   */
  scene?: number;
}

/**
 * 구르는 바위(PLAN 2.3, 10절 묶음 타). 물리로 굴리지 않고 코드가 땅의 윗면을 따라 옮긴다(CLAUDE.md 반드시 지킬 것 4번).
 * 계기가 오기 전에는 나오는 자리에 멈춰 있다. 토리가 맞으면 밀려나 safe(없으면 scene 장면의 들어서는 자리)로 돌아간다.
 * 자리, 지름, 빠르기는 자리값이다.
 */
export interface BoulderData extends Appearance {
  id: string;
  /** 처음 자리의 가운데 x. 그 자리의 땅 위에 놓인다. y는 땅을 찾을 높이(그 근처의 땅 윗면)다. */
  x: number;
  y: number;
  /** 굴러가는 쪽. 왼쪽 -1, 오른쪽 1 */
  direction: 1 | -1;
  /** 여기까지 굴러가면 사라진다 */
  endX: number;
  diameter: number;
  /** 가로로 가는 빠르기(m/s) */
  speed: number;
  trigger: BoulderTrigger;
  /** 이 바위가 있는 장면(SceneData.number). 맞은 토리를 다시 세울 자리(safe)가 없으면 이 장면의 입구로 돌려보낸다. */
  scene: number;
  /** 맞은 토리를 다시 세울 자리(발밑). 그 위험 앞의 안전한 땅이다(PLAN 6.1). 토리는 바위가 오는 쪽을 보고 선다. 자리값이다. */
  safe?: Point;
}

/**
 * 떨어지는 바위 조각(새 계획 8.2의 #9). 토리가 hazard.rockAhead 안으로 다가오면 보스 2페이즈처럼 x에 표시가 깜빡인 뒤 위에서 조각 하나가
 * 떨어진다. 조각의 크기, 예고 시간, 떨어지는 빠르기는 보스의 것(config의 bossRock)을 그대로 쓴다. 맞으면 길의 체력이 깎이고
 * 마지막으로 디딘 안전한 자리에 다시 선다(새 계획 6.1). 토리가 멀어졌다가 다시 오면 또 떨어진다.
 */
export interface RockDropData {
  id: string;
  /** 떨어질 자리의 가운데 x와 닿을 땅 윗면의 y */
  x: number;
  y: number;
  /** 토리가 이 장면의 맵 그림 안에 있을 때만 떨어진다(known-issues 80번) */
  scene: number;
}

/**
 * 저절로 덩굴을 쏘는 장치(PLAN 2.3, 2.8의 #9, 10절 묶음 너). 토리가 scene 장면의 맵 그림 안에 있는 동안 일정한 간격으로 예고한 뒤
 * 덩굴 하나를 곧게 쏜다. 덩굴은 보스의 덩굴과 같은 코드(sim/vines.ts의 Vine)로 날아가고, 맞으면 길의 체력이 깎이고 잠깐 묶인다. 꼬리로 쳐서 끊거나
 * 대시로 지나간다. 장치의 몸은 길을 막지 않지만 닿으면 묶고, 꼬리로 여러 번 치면 시든다(2026-12-16). 간격, 예고, 묶이는 시간은 config의 launcher에, 덩굴의 빠르기와 크기는 bossVine에 있고,
 * 자리와 쏘는 쪽, 날아가는 거리는 자리값이다.
 */
export interface LauncherData {
  id: string;
  /** 장치의 가운데 x와 발밑(땅 윗면)의 y */
  x: number;
  y: number;
  /** 쏘는 쪽. 토리가 오는 쪽이다. 왼쪽 -1, 오른쪽 1 */
  direction: 1 | -1;
  /** 덩굴이 쏜 자리에서 이만큼(m) 날아가면 사라진다. 앞의 장치나 문을 지나지 않게 정한다. */
  range: number;
  /** 토리가 이 장면의 맵 그림 안에 있을 때만 쏜다(known-issues 80번) */
  scene: number;
}

/**
 * 덩굴 벽(PLAN 2.7, 2.8의 #3, 10절 묶음 너). 길을 막고 서 있다가 꼬리로 여러 번 치면 열린다. 정리의 꼬리 당기기를 꼬리 공격으로 대신한 것이다.
 * 지형 그룹의 고정 상자라 걷기, 대시, 대시 점프 모두 막는다. 연 벽은 상태의 wallsOpened(timeline)에 id로 적힌다. 자리, 크기, 체력은 자리값이다.
 */
export interface VineWallData {
  id: string;
  /** 가운데 x와 발밑(땅 윗면)의 y */
  x: number;
  y: number;
  /** 폭과 높이(m). 높이는 그 자리에서 대시 점프로 뛰어도 넘지 못하는 값이다. */
  width: number;
  height: number;
  /** 체력. 맨꼬리의 한 번이 1이고, 무기를 달면 무기의 피해 배율만큼 깎인다(config/weapons.ts). */
  health: number;
  /**
   * 불로만 태우는 가시덤불인지(PLAN 2.10). 켜면 근접 강타 무기의 불이 닿아야 체력이 깎이고, 꼬리와 다른 무기로 치면 튕긴다.
   * 고리와 곁길에만 두고 필수 길에는 두지 않는다(무기는 하나만 지니므로).
   */
  burnOnly?: boolean;
  /**
   * 이 무기로만 여는 문(2026-12-15 팀 회의의 "표창이 필요한 구간, 독니가 필요한 구간", 새 계획 5절과 7.2). 'hidden'은 숨은 무기(독니)로 물어야
   * 시들고, 'cutter'는 덩굴을 끊는 무기의 표창이 닿아야 끊긴다. 다른 것으로 치면 가시덤불처럼 튕긴다. 모습은 무기마다 따로다(look).
   */
  opensWith?: 'hidden' | 'cutter';
  /**
   * 모습. 'crates'면 나무상자 더미로 그린다(PLAN 5절과 8.2의 #3, 2026-12-14 결정). 'bulb'는 분홍 꽃망울이 맺힌 살진 줄기 벽(독니로 연다),
   * 'ropes'는 천장에서 늘어진 굵은 밧줄 발에 하늘색 매듭을 지은 것(표창으로 연다)이다. 없으면 burnOnly에 따라 갈색 가시덤불로 그린다.
   */
  look?: 'crates' | 'bulb' | 'ropes' | 'gate';
}

/** 그 문을 여는 무기. 가시덤불은 불 무기(근접 강타 무기), 무기로만 여는 문은 opensWith다. 아무것으로나 치면 열리는 문이면 null이다. */
export function wallKey({ burnOnly, opensWith }: Pick<VineWallData, 'burnOnly' | 'opensWith'>): 'heavy' | 'hidden' | 'cutter' | null {
  if (burnOnly) return 'heavy';
  return opensWith ?? null;
}

/**
 * 구덩이(PLAN 2.10). 토리의 몸통 중심이 이 네모에 들어가면 마지막으로 디딘 자리로 돌아가고 길의 체력이 config의 road.pitDamage만큼 깎인다.
 * 할로우 나이트의 가시와 같은 규칙이다. 네모는 땅의 틈 밑에 둔다. 자리와 크기는 자리값이다.
 */
export interface PitData extends AreaData {
  id: string;
  /**
   * 땅 위에 세운 가시 띠인지. 그림에 없는 구멍을 낼 수 없는 자리(#3의 다리, known-issues 40번)에서 틈 대신 쓴다. 켜면 네모의 아래 끝을
   * 땅 윗면 조금 밑에 두고 위 끝을 걷는 몸통보다 높게 잡아, 뛰어 넘지 않고 걸어 들어가면 빠진 것과 같다. 그림은 검게 칠하지 않고 가시만 세운다.
   */
  spikes?: boolean;
  /**
   * 무너지는 다리의 끊긴 자리인지(2026-12-15 개발 담당, 새 계획 6.1과 8.2의 #3). 있으면 빠져도 디딘 자리로 돌아가지 않고, 남은 다리가
   * 무너지는 장면(sim/bridgeFall.ts) 뒤에 꼬리 게이지가 차 있으면 불빛 하나를 써서 back에 다시 서고, 덜 찼으면 탈락한다.
   * back은 다시 설 자리의 발밑(땅 윗면)이다. 그림은 검게 칠하지 않는다(그림 속 다리를 지우는 것은 RoomData.brokenSpans).
   */
  collapse?: { back: Point; facing: 1 | -1 };
}

/**
 * 배경 그림 속 다리를 지운 자리(2026-12-15, 새 계획 8.2의 #3). 디자인 담당의 끊긴 다리 그림이 오기 전까지, 그림의 검은 다리 부재를
 * 위아래 배경색으로 메워 지우고 끊긴 끝을 들쭉날쭉하게 남긴다(src/art/bridgeGap.ts). 끊긴 다리를 그린 그림이 오면 이 항목을 지운다.
 * left, right는 끊긴 자리의 양 끝, top, bottom은 지울 띠(상판 윗면 위에서 아치 밑까지)이고 모두 방 좌표의 미터다.
 */
export interface BrokenSpanData {
  file: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** 상판 윗면의 높이. 상판은 아치보다 길게 삐져나오게 부러뜨린다 */
  deck: number;
}

/**
 * 나무상자(PLAN 2.8의 #1, 10절 묶음 너). 꼬리로 치면 부서진다. 부딪히지 않아 길을 막지 않는다. 부순 것은 상태에 적지 않아,
 * 방을 다시 만들면 다시 놓인다. (x, y)는 발밑 가운데(땅 윗면)이고 자리와 크기는 자리값이다.
 */
export interface CrateData {
  id: string;
  x: number;
  y: number;
  /** 한 변의 길이(m) */
  size: number;
}

/**
 * #1에서 걷기, 점프, 꼬리 공격을 익히는 자리(PLAN 2.5). 무엇을 언제 띄울지는 sim/hints.ts가 정한다.
 * 2026-12-15 하루 동안 주황빛 친구 인물이 먼저 해 보이는 놀이였다가, 같은 날 팀이 그 인물을 빼기로 해서 키 그림만 남았다.
 */
export interface BasicsLessonData {
  /** 토리가 이 장면의 맵 그림 안에 있을 때만 알려 준다(known-issues 80번) */
  scene: number;
  /** 뛰어넘을 돌담의 왼쪽 끝(x) */
  wallLeft: number;
  /** 쳐 볼 나무상자(CrateData.id)와 허수아비(ScarecrowData.id) */
  crates: readonly string[];
  scarecrow: string;
}

/**
 * 허수아비(2026-12-15 개발 담당 "첫 맵에는 허수아비를 세워놔"). 공격하지 않는 연습 상대라 길을 막지 않고 쓰러지지도 않는다.
 * 맞으면 크게 휘청이고 영혼 빛을 낸다(sim/scarecrow.ts). 하데스의 연습용 해골과 언더테일의 연습용 인형을 본떴다.
 */
export interface ScarecrowData {
  id: string;
  /** 기둥이 박힌 땅의 x, y */
  x: number;
  y: number;
  /** 땅에서 머리 위 끝까지(m). 맞는 네모의 키다. */
  height: number;
  /** 맞는 네모의 폭(m) */
  width: number;
}

/**
 * 대시 점프를 알려 주는 자리(PLAN 2.2, 2.5). 정리는 회귀한 뒤 토리가 "덫의 기능을 기억해서 경사로 중앙에 멈춰서" 대시와 점프가 열린다고 적었다.
 * 대시가 열린 뒤 scene 장면에서 trap의 앞에 오면 토리가 잠깐 멈춰 서고 머리 위에 점프와 대시의 키 그림이 뜬다. 바위가 굴러오면 점프만 뜬다.
 * 몸통 중심이 doneX를 넘어 땅에 서면 배운 것으로 치고 더 띄우지 않는다(sim/hints.ts). 멈추는 자리와 시간은 config의 hint에 있다.
 */
export interface DashLessonData {
  /** 넘어야 하는 덫(TrapData.id) */
  trap: string;
  /** 덫을 넘으면 굴러오는 바위(BoulderData.id). 있으면 이 바위까지 넘어야 다 넘은 것이다. */
  boulder?: string;
  /** 토리가 이 장면의 맵 그림 안에 있을 때만 알려 준다(known-issues 80번) */
  scene: number;
  /** 몸통 중심이 이 x를 넘어 땅에 서면 바위를 보지 않고도 다 넘은 것으로 친다 */
  doneX: number;
}

/** 조작을 알려 주는 자리. 무엇을 띄울지는 sim/hints.ts가 정한다. */
export interface LessonsData {
  basics?: BasicsLessonData;
  dash?: DashLessonData;
}

export interface RoomData {
  /** 방 번호. 숫자 키와 주소의 ?room=, 상태의 room이 이 번호를 쓴다. 테스트용 방은 0이다. */
  number: number;
  /** 카메라가 벗어나지 않는 범위 */
  bounds: { left: number; top: number; right: number; bottom: number };
  /** 처음 설 자리. 몸통 중심이다. */
  spawn: Point;
  terrain: readonly TerrainData[];
  boxes: readonly BoxData[];
  branches: readonly BranchData[];
  /** 대화하는 인물 */
  talkers: readonly TalkerData[];
  duels: readonly DuelData[];
  events: readonly ScriptedEventData[];
  /** 덩굴 덫. 없으면 덫이 없는 방이다. */
  traps?: readonly TrapData[];
  /** 구르는 바위. 없으면 바위가 없는 방이다. */
  boulders?: readonly BoulderData[];
  /** 결투를 이기면 나오는 열쇠 */
  keys?: readonly KeyData[];
  /** 열쇠가 있어야 열리는 문 */
  keyDoors?: readonly KeyDoorData[];
  /** 리프트(새 계획 7.4). 없으면 리프트가 없는 방이다. */
  lifts?: readonly LiftData[];
  /** 땅에 놓인 무기(PLAN 2.4). 없으면 무기가 없는 방이다. */
  weapons?: readonly WeaponData[];
  /** 길을 막는 경비 몬스터(PLAN 2.1). 없으면 몬스터가 없는 방이다. */
  guards?: readonly GuardData[];
  /** 저절로 덩굴을 쏘는 장치(PLAN 2.3). 없으면 장치가 없는 방이다. */
  launchers?: readonly LauncherData[];
  /** 떨어지는 바위 조각(새 계획 8.2의 #9). 없으면 조각이 떨어지지 않는 방이다. */
  rockDrops?: readonly RockDropData[];
  /** 꼬리로 여러 번 쳐서 여는 덩굴 벽(PLAN 2.7). 없으면 벽이 없는 방이다. */
  vineWalls?: readonly VineWallData[];
  /** 꼬리로 치면 부서지는 나무상자(PLAN 2.8의 #1). 없으면 상자가 없는 방이다. */
  crates?: readonly CrateData[];
  /** 치면 휘청이는 허수아비(#1). 없으면 허수아비가 없는 방이다. */
  scarecrows?: readonly ScarecrowData[];
  /** 그림 속 땅을 비운 자리(뚜껑 밑, PLAN 2.10). 부딪히지 않고 검게 칠하기만 한다. */
  holes?: readonly AreaData[];
  /** 뚜껑 밑에 놓인 무기가 구멍 속과 뚜껑 위로 내는 빛. 그 무기를 집으면 꺼진다. */
  lidLights?: readonly LidLightData[];
  /** 떨어지면 마지막으로 디딘 자리로 돌아가는 구덩이(PLAN 2.10). 없으면 구덩이가 없는 방이다. */
  pits?: readonly PitData[];
  /** 조작을 알려 주는 자리(PLAN 2.5). 없으면 인물과 무기 앞의 상호작용 키만 뜬다. */
  lessons?: LessonsData;
  npcs: readonly NpcData[];
  decor: readonly DecorData[];
  /** 뒤에 까는 그림(PLAN 9.1). 없거나 그림 파일이 없으면 도형만 그린다. */
  backdrops?: readonly BackdropData[];
  /** 다음 방으로 가는 출구 */
  exits?: readonly ExitData[];
  /** 장면 목록(PLAN 2.8). 없으면 저장 지점이 없는 방이고, 회귀하면 처음 자리로 돌아간다. */
  scenes?: readonly SceneData[];
  /** 장면이 끊기는 선(PLAN 10절 묶음 차). 방 데이터는 나누지 않고, 화면만 선에서 끊는다. */
  sceneCuts?: readonly SceneCutData[];
  /** 배경 그림 가운데 토리 앞에 한 번 더 그리는 부분(맵 끝의 검은 구조물) */
  foregrounds?: readonly ForegroundData[];
  /** 배경 그림 속 다리를 지운 자리(끊긴 다리). 없으면 그림을 그대로 깐다. */
  brokenSpans?: readonly BrokenSpanData[];
  /**
   * 그림은 없지만 토리가 지나가서 카메라가 보여 줄 수 있는 곳(rooms/viewAreas.ts). 카메라는 맵 그림과 이 네모 밖을 따라가지 않는다.
   * 그림 사이의 빈자리에 임시 땅을 놓은 곳에 적는다. 디자인 담당이 그 자리를 그려 주면 지운다.
   */
  cameraAreas?: readonly CameraAreaData[];
  /** 바닥 밑의 물건을 보여 주려고 화면의 아래 끝을 붙잡아 두는 자리(rooms/viewAreas.ts의 viewFloorAt) */
  viewFloors?: readonly ViewFloorData[];
}

/** 방 좌표의 네모. (x, y)는 왼쪽 위이고 크기와 함께 미터다. */
export interface AreaData {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 뚜껑 밑 구멍(네모, 뚜껑의 밑면에서 땅의 밑면까지)의 선반에 놓인 무기의 빛(view/lidLightView.ts). 무기의 색으로 구멍 속을 밝히고, 뚜껑의 살 사이로
 * 빛줄기를 올린다. lidTop은 뚜껑의 윗면, shelf는 무기가 놓인 선반의 윗면이다(y, 미터).
 */
export interface LidLightData extends AreaData {
  weapon: WeaponId;
  lidTop: number;
  shelf: number;
}

/**
 * 화면의 아래 끝을 붙잡아 두는 자리(2026-12-16). 토리의 몸통 x와 마지막으로 땅에 섰던 몸통 y가 네모 안이고 weapon이 아직 길에 놓여 있는 동안,
 * 화면의 아래 끝이 bottom(y, 미터)보다 위로 올라가지 않는다. 바닥 밑에 놓인 것을 위에서 먼저 보게 하는 자리에 쓴다.
 * 높은 데 올라도 화면이 따라 올라가지 않아, 위의 막힌 길과 바닥 밑의 무기가 한 화면에 들어온다.
 */
export interface ViewFloorData extends AreaData {
  bottom: number;
  weapon: WeaponId;
}

/**
 * 카메라가 보여 줄 수 있는 빈자리. stand가 있으면 카메라 잠금 구역이다. 본보기는 할로우 나이트의 카메라 잠금 구역으로,
 * 주인공이 구역 안에 있는 동안만 그 구역에 정해 둔 범위로 카메라를 가둔다.
 * 토리의 몸통 x와 마지막으로 땅에 섰던 몸통 y가 stand 안일 때만 세고, 그동안은 맵 그림과 다른 빈자리를 보지 않고 이 네모 하나로 가둔다.
 * 화면의 가로를 이 네모의 가로 범위에 맞추고, 화면의 위 끝이 이 네모의 위 끝을 넘지 않게 한다.
 * 위아래로 놓인 두 그림이 가로로 어긋나 있거나 그 사이가 비어 있을 때 쓴다. 아래 그림의 바닥에서는 구역 밖이라 빈자리가 화면에 들어오지 않고,
 * 오르는 발판에 올라서면 화면이 위 그림의 가로 범위 안에서 따라 올라간다.
 * opens가 있으면 몸통이 fromY에서 toY로 오르는 동안 네모의 오른쪽 끝이 right까지 고르게 넓어진다. 다 오른 뒤에 갈 곳을 오르는 동안 미리 보여
 * 주고, 다음 구역으로 건너갈 때 화면이 한꺼번에 옆으로 밀리지 않게 한다.
 * wall이 있으면 그 이름의 줄기 벽(VineWallData)이 닫혀 있는 동안에만 센다. 벽과 그것을 여는 물건을 한 화면에 보여 주는 자리에 쓴다.
 */
export interface CameraAreaData extends AreaData {
  stand?: AreaData;
  opens?: { right: number; fromY: number; toY: number };
  wall?: string;
}

/**
 * 장면이 끊기는 세로 선(PLAN 10절 묶음 차, 2.9). 토리의 몸통 중심이 top~bottom 사이에서 선을 넘으면 화면이 어두워졌다 밝아지고,
 * 카메라는 선을 걸치지 않아 넘어온 쪽의 그림이 보이지 않는다. 높이 범위 밖에서 같은 x를 지나면 아무 일도 없다. 미터다.
 */
export interface SceneCutData {
  x: number;
  top: number;
  bottom: number;
}

/**
 * 배경 그림 한 장의 일부를 토리 앞에 한 번 더 그린다(PLAN 10절 묶음 차). 맵 끝의 검은 구조물 뒤로 토리가 사라지게 하려는 것이다.
 * file은 같은 방 backdrops의 file이고, outline은 그 부분의 윤곽(방 좌표, 미터)이다. 그림 파일은 고치지 않는다.
 */
export interface ForegroundData {
  file: string;
  outline: readonly Point[];
}

/**
 * 방 뒤에 까는 디자인 담당의 그림 한 장(PLAN 9.1). 부딪히지 않는다. 방에 들어갈 때 그 방의 그림만 불러온다.
 * file은 src/assets/backdrops/의 파일 이름(확장자 뺌)이다. (x, y)는 왼쪽 위이고 크기와 함께 미터다.
 * 피그마 px을 미터로 바꾸는 축척은 방 파일마다 적는다(방 5부터 150px이 1m).
 */
export interface BackdropData extends AreaData {
  file: string;
  /** 이 높이(y, m)보다 위는 그리지 않는다. 위층 방의 그림과 겹치는 부분을 그대로 두면 그 그림의 투명한 곳으로 비쳐 보인다(known-issues 209번). */
  from?: number;
}

/** 바닥 윗면의 y. 아래 도우미는 이 높이에서 위로 잰 값(h)을 받는다. */
const FLOOR_Y = 6;
/** 바닥 아랫면의 y. 화면 아래 끝이다. 바닥 선이 화면 아래에서 1.0m에 오게 바닥의 1.0m 아래에 둔다(PLAN 9.1, camera.offsetY와 함께 맞춘다). */
const FLOOR_BOTTOM_Y = 7;

const at = (x: number, h: number): Point => ({ x, y: FLOOR_Y - h });

/** x0에서 x1까지, 높이가 h0에서 h1로 변하는 땅. 화면 아래 끝까지 채운다. */
function ground(x0: number, x1: number, h0 = 0, h1 = h0, surface: Surface = 'normal'): TerrainData {
  const points = [at(x0, h0), at(x1, h1), { x: x1, y: FLOOR_BOTTOM_Y }, { x: x0, y: FLOOR_BOTTOM_Y }];
  return { points, surface };
}

const WALL_HEIGHT = 12;

function wall(x0: number, x1: number): TerrainData {
  return ground(x0, x1, WALL_HEIGHT);
}

/** 바닥이나 다른 상자 위에 놓인 상자. h는 아랫면의 높이다. */
function box(x: number, width: number, height = width, h = 0, grabbable = false): BoxData {
  return { x, y: FLOOR_Y - h - height / 2, width, height, angle: 0, grabbable };
}

/**
 * 대화하는 인물. gateX를 주면 그 자리에 문을 세워, 말을 걸기 전까지 지나가지 못한다.
 * 방 4는 장면이 없는 시험용 방이라 인물과 대사는 방 5의 경기 진행자 것을 빌려 쓴다.
 */
function talker(id: string, x: number, gateX: number | null): TalkerData {
  return {
    id,
    role: 'host',
    ...at(x, 0),
    lines: 'scene-10-host',
    // 높이 2.8m는 뛰어도 넘지 못한다(점프로 몸통 위가 바닥에서 약 2.1m까지 오른다)
    door: gateX === null ? null : { ...at(gateX, 0), width: 0.3, height: 2.8 },
  };
}

/**
 * 결투장 하나. 시작하는 자리는 왼쪽 벽에서 3m 안쪽이다. 꼬리를 뒤로 뻗어도(약 1.9m) 닫히는 벽에 걸리지 않는다.
 */
function arena(id: string, left: number, right: number, numbers: readonly [string, string]): DuelData {
  return { id, left, right, floorY: FLOOR_Y, startX: left + 3, opponent: 'opponent-1', opponentX: right - 3, numbers };
}

/** 나무에 매달린 열매. 토리가 untilX를 넘고 delaySeconds 뒤에 떨어진다. h는 아랫면의 높이다. */
function fruit(x: number, h: number, untilX: number, delaySeconds: number): BoxData {
  return { ...box(x, 0.2, 0.2, h), look: 'fruit', hang: { untilX, delaySeconds } };
}

function npc(id: string, x: number, appearance: Appearance = {}): NpcData {
  return { id, ...at(x, 0), ...appearance };
}

function tree(x: number, height: number, radius: number): DecorData {
  return { kind: 'tree', ...at(x, 0), height, radius };
}

/** 등록장 길의 턱 높이. 뛰어서는 오르지 못하고(몸통 아랫면이 약 1.63m까지 뜬다), 폐품을 디디면 오른다. */
const LEDGE_H = 1.8;
/** 폐품 한 변. 디디고 뛰면 몸통 아랫면이 약 2.3m까지 뜬다. */
const JUNK_SIZE = 0.7;

/**
 * 방 4: 기 구간의 앞부분인 등록장 길(12월 2일 수업에 낸 체험판, PLAN 9절과 10절의 2단계). 왼쪽부터 친구 NPC 자리, 열매가 떨어지는 나무,
 * 폐품과 높은 턱, 친구 NPC 자리, 대화하는 인물과 문, 결투 1의 결투장 순서다. 글로 가르치지 않고 배치로 해 보게 한다(PLAN 2.5).
 * 열매는 다가가면 머리 위로 떨어져 꼬리로 쳐 보게 하고, 폐품은 꼬리로 끌어 옮기거나 디디고 뛰어 턱에 오르게 한다.
 * 결투 도중 위쪽 인물이 구조물을 떨어뜨린다(대본 사건, PLAN 7.8). 결투 1을 이기면 "체험판 끝" 화면이다(PLAN 7.9).
 * 두 번째 친구 NPC는 문 앞의 인물 가까이에 있다. 장면 목록이 없는 방이라 저장 지점이 없고, 회귀하면 처음 자리로 돌아간다(2026-12-06).
 * 배치와 치수는 모두 자리값이다.
 * 12월 2일부터는 디버그 키(4)로 가는 시험용 방이다(PLAN 10절 묶음 가-2a). 주소에 방이 없으면 디자인 담당의 맵(방 5)에서 시작하고,
 * 이 방의 내용은 묶음 가-2b에서 방 5의 자리로 옮긴다. 깔았던 마을 그림 2장은 디자인 담당이 피그마에서 지운 예전 그림이라 뺐다.
 */
const GI_ROOM: RoomData = {
  number: 4,
  bounds: { left: -0.5, top: -3, right: 44.5, bottom: FLOOR_BOTTOM_Y },
  spawn: at(2, 0.5),
  terrain: [wall(-1.5, 0), ground(0, 16.5), ground(16.5, 20.5, LEDGE_H), ground(20.5, 43), wall(43, 44.5)],
  boxes: [
    fruit(8.3, 2.5, 6.8, 0),
    fruit(9.1, 2.7, 6.8, 0.45),
    fruit(9.9, 2.45, 6.8, 0.9),
    // 가벼우면(밀도 1.5, 4) 밀면서 뛸 때 몸에 쳐 올려져 턱 위로 튀거나 문 앞의 인물까지 딸려 갔다. 6이면 바닥에 남고 꼬리로 끌 수 있다.
    { ...box(13.4, JUNK_SIZE, JUNK_SIZE, 0, true), look: 'junk', density: 6 },
  ],
  branches: [],
  talkers: [talker('gi-1', 24.5, 25.7)],
  duels: [{ ...arena('gi-duel-1', 27.5, 41.5, ['번호 1', '번호 2']), finale: true }],
  events: [
    {
      id: 'gi-drop-1',
      duel: 'gi-duel-1',
      // 싸움을 시작하고 8초 뒤나, 토리의 체력이 절반 밑으로 내려가면 온다
      trigger: { fightSeconds: 8, toriHealthBelow: 0.5 },
      // 발판 위 인물의 머리가 화면 위쪽의 전광판에 가리지 않는 높이다
      drop: { ...at(34.5, 3.2), width: 1.4, height: 0.4 },
      ledge: { left: 27.5, right: 41.5, y: at(0, 3.9).y },
    },
  ],
  npcs: [npc('gi-friend-1', 4.4), npc('gi-friend-2', 21.9)],
  decor: [tree(9.1, 3.2, 1.3)],
};

/**
 * 게임에 있는 방. 주소에 방이 없으면 방 5(기 구간, rooms/giSection.ts)에서 시작한다(config/share.ts의 DEFAULT_ROOM).
 * 방 4는 디버그 키로 가는 체험판 방이다. 물리 엔진을 시험하던 방 1~3은 2026-12-05에 사용자가 지우기로 했다.
 * 그 방에서 돌던 걷기와 회귀 테스트는 tests/courses.ts의 땅으로 옮겼다. 방 번호는 그대로 두어 4와 5다.
 */
export const ROOMS: readonly RoomData[] = [GI_ROOM, GI_SECTION];

/** 번호의 방. 아직 없는 번호면 undefined다. */
export function findRoom(room: number): RoomData | undefined {
  return ROOMS.find(({ number }) => number === room);
}

export function hasRoom(room: number): boolean {
  return findRoom(room) !== undefined;
}

/** 아직 없는 번호면 처음 여는 방(방 5, 기 구간)을 준다 */
export function roomByNumber(room: number): RoomData {
  return findRoom(room) ?? GI_SECTION;
}
