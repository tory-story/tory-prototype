/**
 * 대화하는 인물의 이름과 대사, 엔딩의 글. 화면에 나오는 이야기의 글은 이 파일과 오프닝(config/opening.ts의 lines)에만 둔다.
 *
 * 2026-12-16에 개발 담당의 지시로 모두 다시 썼다. 그 전에는 기획 담당이 2026-12-06에 피그마의 장면별 정리에 적은 글을 고치지 않고 옮겼는데,
 * 한 상자에 많게는 115자가 한꺼번에 떠서 읽기 벅찼고, 정리에 적힌 연출 지시("씁쓸한 여운을 남김", "반전 엔딩")가 엔딩 화면에 그대로 나왔다.
 * 원문은 피그마의 정리와 이 파일의 커밋 기록에 있다. 이야기의 사실(덩굴을 깐 것은 나루다, 날개를 얻는 것은 하나뿐이다)은 원문 그대로이고 말만 바꿨다.
 *
 * 분량(tests/dialogue.test.ts가 센다)
 * - 한 상자에 두 문장까지, 한글 한 글자를 1, 빈칸과 문장부호를 0.5로 세어 32까지다. 넷플릭스의 한국어 자막 규칙(한 줄 16자, 두 줄)을 따랐다.
 * - 한 번의 대화는 네 상자까지, 싸우는 도중에는 한 상자다. 더 할 말이 있으면 다음에 만날 때나 그 사이의 동작 뒤로 미룬다(진행자의 말이 그렇다).
 * - 한 번 들은 대화는 회귀해도 처음부터 다시 띄우지 않는다(sim/simulation.ts의 fresh).
 *
 * 말투
 * - 소리 내 읽어 보고 사람이 그 자리에서 할 말만 남긴다. 화면이 보여 준 일, 조작법, 주제("우정이냐 날개냐")를 인물이 풀어 설명하지 않는다.
 * - 나루와 토리는 친구끼리의 반말이고 부를 때는 "토리야, 나루야"다. 말끝에 이름을 붙이는 번역투("미안해, 토리.")를 쓰지 않는다.
 * - 진행자는 공식 행사를 진행하는 사람이라 합쇼체와 존칭을 쓴다("토리 선수", "두 분", "드라코 님들께서"). 얄미운 소리도 같은 말투로 하고,
 *   해요체나 혼잣말("어쩌나")을 섞지 않는다(2026-12-16 개발 담당).
 * - 인물의 말투는 그 사람이 누구이고 어떤 자리에서 누구에게 말하는지를 보고 정한다. 이름을 가려도 누구의 말인지 알 수 있어야 한다.
 * - 글에서만 쓰는 낱말(비록, 존중할게, 단 하나뿐인)과 웃음이나 기침을 적은 글(후후, 쿨럭), 느낌표 겹치기, 말줄임표로 뜸 들이기를 쓰지 않는다.
 *
 * 코드의 식별자에서는 인물을 이름 대신 역할로 부른다(PLAN 2.1). 이 파일은 데이터만 담고 아무것도 import하지 않는다.
 */

/**
 * 대화하는 인물의 역할(PLAN 2.1). boss는 보스와 같은 인물(#2와 #4), host는 경기 진행자(#10)다.
 * #3의 가족 인물(2026-12-10 사용자)과 #1의 친구 인물(2026-12-15 팀 대화방)은 팀이 빼기로 해서 없앴다.
 */
export type TalkerRole = 'boss' | 'host';

export const TALKER_ROLES: readonly TalkerRole[] = ['boss', 'host'];

/** 대화 상자의 이름 칸에 띄우는 이름 */
export const TALKER_NAMES: Record<TalkerRole, string> = {
  boss: '나루',
  host: '경기 진행자',
};

/** 대화 상자에 한 번에 띄우는 한 줄. Space나 Enter를 누르면 다음 줄로 넘어간다. */
export interface DialogueLine {
  text: string;
  /** 이름 칸에 띄울 이름. 없으면 말을 건 인물의 이름이고, null이면 이름 칸을 비운다. */
  speaker?: string | null;
  /** 같은 상자의 끝에 작게 붙는 속마음. 줄이 뜨고 조금 뒤에 흐린 작은 글씨로 나타난다(ui/hud.ts). */
  aside?: string;
}

/**
 * 오프닝 뒤 첫 판이 열릴 때 화면 아래 대사창에 뜨는 토리의 속말(2026-12-15 연출 담당, ui/introCaption.ts).
 */
export const INTRO_MONOLOGUE = '이 기억은 뭐지? 어디선가 겪은 적 있는 것 같은데...';

/**
 * 첫 속말 뒤에 토리가 앞으로 갈수록 하나씩 뜨는 속말(2026-12-16 연출 담당이 준 글 그대로). 둘째 줄은 화면이 넓어지고 나루가 보일 때 뜬다
 * (ui/introCaption.ts)
 */
/**
 * 첫 회귀 뒤 눈을 뜨기 전 검은 화면 가운데에 차례로 뜨는 글(2026-12-16 연출 담당이 준 글 그대로, ui/rewindCaption.ts).
 * 둘째 줄이 남은 기회를 2번으로 말하므로 꼬리 불빛이 둘 남았을 때만 띄운다
 */
export const REWIND_LINES = ['대가를 치렀어. 대신 너에게 시간을 돌리는 힘을 줄게.', '기회는 2번 남았어.'] as const;

/**
 * 잔상을 골라 돌아가는 회귀(sim/recall.ts)의 맨 처음 위기에 REWIND_LINES의 첫 줄 다음에 뜨는 글. 켜진 꼬리 불빛 수로 고른다. 둘과 하나의 글은 연출
 * 담당이 준 것이고(REWIND_LINES, LAST_CHANCE_LINES), 셋의 글은 그 말투에 맞춰 개발 담당 쪽에서 썼다. 예전에는 자르고 난 뒤에만 떠서 셋일 때가 없었다.
 * 하나의 글은 처음이 아닌 위기에서도 불빛이 하나 남았으면 화면 위쪽에 뜬다
 */
export const CHANCE_LINES: Readonly<Record<number, string>> = { 3: '기회는 3번이야.', 2: REWIND_LINES[1], 1: '마지막 기회야. 신중해야해.' };

/** 독니로 여는 줄기 벽(중간보스로 가는 길의 문) 앞에 처음 왔을 때 차례로 뜨는 토리의 속말(2026-12-16 연출 담당이 준 글 그대로) */
export const FANG_GATE_LINES = ['이 덩쿨은 색이 특이하네.', '독을 묻힌 공격 수단이 있으면 사라질 것 같아.'] as const;

/**
 * 위의 둘째 속말과 함께 카메라가 바닥의 뚜껑 밑에 놓인 독니를 비추고 돌아온 뒤 뜨는 속말(2026-12-16). 큰 방의 나루가 덤불 너머에 있을 것 같다고 한
 * 것이 그 독니임을 잇고, 아래에서 올라오는 길이라는 것을 알린다
 */
export const FANG_LOOK_LINE = '나루가 말한 게 저건가? 아래에서 올라와야겠네.';
/**
 * 밑에 독니가 놓인 격자 뚜껑 위에 멈춰 섰을 때 뜨는 토리의 속말(2026-12-16). 뚜껑은 위에서 열리지 않는다.
 * first는 독니를 비춘 적이 없을 때, again은 덤불 앞에서 이미 비춘 뒤다
 */
export const LID_LINES = { first: '밑에 뭔가 있어. 여기서는 안 열리네.', again: '여기서는 안 열리네. 아래로 돌아가야겠어.' } as const;

/** #9 입구의 잠긴 문 앞에 카드키 없이 처음 왔을 때 차례로 뜨는 토리의 속말(2026-12-16 연출 담당이 준 글 그대로) */
export const LOCKED_DOOR_LINES = ['굳게 잠겨있어.', '누가 일부러 잠근 것 같은데...'] as const;

/** 세 번째 회귀 뒤 눈을 뜨기 전 검은 화면 가운데에 뜨는 글(2026-12-16 연출 담당이 준 글 그대로, ui/rewindCaption.ts) */
export const LAST_CHANCE_LINES = ['마지막 기회야. 신중해야해.'] as const;

/** #3(다리)에 처음 들어설 때 뜨는 토리의 속말(2026-12-16 연출 담당이 준 글 그대로). 카메라가 부서진 다리를 비췄다가 토리로 돌아온다 */
export const BRIDGE_MONOLOGUE = '좀 전의 지진으로 다리가 부서진 모양이야.';

/** #2의 첫 덩굴에 처음 걸렸을 때 차례로 뜨는 토리의 속말(2026-12-16 연출 담당이 준 글 그대로, ui/trapScene.ts) */
export const TRAP_LINES = ['으어어 왜 이런 곳에 덩쿨이 설치되어 있는거야', '지.. 지진인가?!'] as const;

/**
 * 구역에 들어서면 화면 위쪽에 뜨는 이름(ui/areaTitle.ts). 폐품공장은 연출 담당이 준 글이고(2026-12-16), 나머지 둘은 그 꼴에 맞췄다(2026-12-17 개발 담당).
 * 마을은 이름이 정해지지 않았다. 결투장은 게임에 나오는 글이 모두 경기장이라고 불러(엔딩 글, 경기 진행자) 그 말을 쓴다
 */
export const AREA_TITLES = { village: '-마을-', factory: '-폐품공장-', arena: '-경기장-' } as const;
export type AreaId = keyof typeof AREA_TITLES;

/** 폐품공장의 이름이 사라진 뒤 대사창에 뜨는 토리의 속말(2026-12-16 연출 담당이 준 글 그대로) */
export const FACTORY_MONOLOGUE = '엘리베이터 구조물을 활용하고, 아이템을 찾아보자.';

export const INTRO_FOLLOW_LINES = ['꼬리가 뻐근하네.. 오늘따라 기분도 이상해', '나루다!', '나루와 여길 함께 왔었지.'] as const;

/**
 * 자리마다의 대사. 방 데이터의 인물(TalkerData)과 결투(DuelData)가 이름으로 가리킨다.
 * 이름이 -again으로 끝나는 것은 한 번 들은 뒤에 다시 말을 걸었을 때의 짧은 말이다.
 */
export const DIALOGUES = {
  // #2 언덕 앞. 연출 담당이 준 두 줄이다(2026-12-15 밤, 2026-12-16에 개발 쪽의 새 글과 겹쳐 연출 담당이 이쪽을 골랐다)
  'scene-2-boss': [{ text: '한 번의 실수가 돌이킬 수 없는 결과를 불러오기도 해.' }, { text: "참, 이 앞은 소문의 '그곳'인 것 같아." }],
  'scene-2-boss-again': [{ text: "참, 이 앞은 소문의 '그곳'인 것 같아." }],
  // #4 큰 방의 둘째 칸. 나루 바로 옆이 불로만 타는 가시덤불이고, 그 너머로 오르면 위층 왼쪽 방의 뚜껑 밑에 독니가 있다. 말을 걸면 오른쪽 문이 열린다.
  // 드라코 게임에서 우승하면 날개를 받는다는 말은 첫 전투 전에 여기서만 나온다(#2의 글에는 없다). 줄일 때 이 말은 남긴다
  'scene-4-boss': [
    { text: '저 위에 쓸 만한 게 있을 것 같은데, 덤불이 막고 있네.' },
    { text: '저 문만 지나면 드라코 게임이야. 우승하면 날개를 준대.' },
    { text: '내가 열어 줄게. 우리 꼭 살아서 보자.', aside: '...미안.' },
  ],
  'scene-4-boss-again': [{ text: '먼저 가 있어. 난 좀 이따 갈게.' }],
  // #8 첫 전투 상대. 결투장의 시작 자리를 넘으면 싸움이 시작되기 전에 뜬다. 게임에 이름이 나온 적이 없어 이름 칸을 비운다
  'scene-8-opponent-before': [{ text: '날개는 하나뿐이야. 비켜!', speaker: null }],
  // #10 경기 진행자(보스전 접수). 말을 걸면 상대가 나루라는 것과 무기를 맡기는 법만 말하고,
  'scene-10-host': [
    { text: '토리 선수, 결승 진출을 축하드립니다. 상대는 나루 선수입니다.' },
    { text: '사용하실 무기를 하나만 걸어 주십시오. 안에서 돌려드립니다.' },
  ],
  'scene-10-host-again': [{ text: '사용하실 무기를 하나만 걸어 주십시오. 안에서 돌려드립니다.' }],
  // 무기를 다 맡은 뒤에 나머지를 말한다. 닫으면 결투장 문이 올라가고 관중 소리가 새어 나온다
  'scene-10-host-door': [
    { text: '두 분이 친구시라고 들었습니다. 아쉽게도 날개는 하나뿐입니다.' },
    { text: '드라코 님들께서 이런 대진을 특히 좋아하십니다.' },
  ],
  'scene-10-host-open': [{ text: '토리 선수, 입장해 주십시오. 다들 기다리고 계십니다.' }],
  // #10 보스. 결투장에 들어서면 싸움이 시작되기 전에 뜬다
  'scene-10-boss-before': [
    { text: '진짜 여기까지 왔네.' },
    { text: '언덕에 덩굴 깔아 둔 거, 나야. 미안.' },
    { text: '근데 날개는 양보 못 해. 너도 봐주지 마.' },
  ],
  // #10 보스. 싸우다가 2페이즈로 넘어갈 때 뜬다. 닫으면 보스가 천장 덩굴을 타고 올라간다
  'scene-10-boss-phase2': [{ text: '너 원래 이렇게 셌어? 그래도 안 져.' }],
  // #10 보스. 토리가 이기면 선택지가 뜨기 전에 뜬다. 선택지 둘이 마지막 말에 답한다. 지면 대사 없이 곧바로 선택지가 뜬다
  'scene-10-boss-won': [{ text: '내가 졌네. 너라서 억울하진 않아.' }, { text: '날개 가져가. 이제 네 거야.' }],
} as const satisfies Record<string, readonly DialogueLine[]>;

export type DialogueKey = keyof typeof DIALOGUES;

/** 그 이름의 대사 줄들 */
export function dialogueLines(key: DialogueKey): readonly DialogueLine[] {
  return DIALOGUES[key];
}

/** 엔딩이 갈리는 쪽. 보스를 이기면 won, 쓰러진 뒤 꼬리를 자르지 않거나 자를 수 없어 지면 lost다(PLAN 2.1). */
export type EndingSide = 'won' | 'lost';

/**
 * 엔딩 하나(PLAN 2.1, #11). choice는 플레이어가 고르는 토리의 말이고 선택지 버튼에 뜬다. reply는 나루의 대답이다.
 * scene은 그 뒤의 일을 적은 글이고, 한 줄씩 차례로 나타난다(ui/hud.ts의 showEndingText).
 */
export interface EndingData {
  id: 'A' | 'B' | 'C' | 'D';
  side: EndingSide;
  title: string;
  choice: string;
  reply: string;
  scene: readonly string[];
}

/** 엔딩 넷. 같은 쪽의 둘은 적은 순서대로 선택지 버튼에 놓인다. */
export const ENDINGS: readonly EndingData[] = [
  {
    id: 'A',
    side: 'won',
    title: '외로운 비상',
    choice: '미안해, 나루야. 나는 날고 싶어.',
    reply: '알아. 뒤돌아보지 말고 가.',
    scene: ['토리는 날개를 달고 드라코의 도시로 올라갔다.', '드라코들은 토리를 흘끔대며 수군거렸다.', '경기장 바닥에는 나루 혼자 남았다.'],
  },
  {
    // 정리의 제목은 "꼬리 없는 도주"였다. 회귀해도 꼬리가 짧아지지 않게 바뀌어(PLAN 6.2) 두고 온 것을 날개로 바꿨다
    id: 'B',
    side: 'won',
    title: '날개 없는 도주',
    choice: '안 가져. 같이 도망가자.',
    reply: '바보야, 다 이겨 놓고... 그래, 가자.',
    scene: ['토리가 날개 제단을 부수자 사이렌이 울렸다.', '둘은 환풍구로 뛰어내려 나란히 황야를 달렸다.'],
  },
  {
    id: 'C',
    side: 'lost',
    title: '디딤돌',
    choice: '괜찮아, 나루야. 내 몫까지 날아.',
    reply: '그렇게 말하면 내가 널 어떻게 두고 가.',
    scene: ['나루는 날개를 달고 위로 올라갔다.', '바닥에 누운 토리 위로 깃털 하나가 내려앉았다.'],
  },
  {
    id: 'D',
    side: 'lost',
    title: '부러진 날개',
    choice: '덩굴까지 깔고 얻은 날개, 좋아?',
    reply: '아니. 쟤네 웃는 것 좀 봐.',
    scene: ['나루는 박수 치는 드라코들을 한참 올려다봤다.', '그러다 받은 날개를 꺾어 버렸다.', '나루는 토리를 업고 경기장을 걸어 나왔다.'],
  },
];

/**
 * 엔딩을 고른 뒤의 장면에 차례로 뜨는 글(2026-12-16 연출 담당이 준 글 그대로, ui/endingScene.ts). 첫 글 뒤에 언덕 그림, 둘째 글 뒤에
 * 하늘을 나는 도마뱀 그림과 셋째 글이 나온다. 예전의 엔딩 글(제목, 나루의 대답, 그 뒤의 일)은 이 장면으로 바꿨다
 */
export const ENDING_SCENE_LINES = ['토리야, 그거 알아?', '우리도', '하늘을 나는 도마뱀이 될 수 있어!'] as const;
/** 엔딩 장면의 끝에 하얀 화면에 검은 글씨로 차례로 뜨는 글(2026-12-16 연출 담당이 준 글 그대로) */
export const ENDING_SCENE_LAST_LINES = ['저 공장과 감시구역을 넘어서', '드라코가 주최하는 경기장까지 도착하면..!'] as const;

/** 엔딩 장면을 건너뛰는 안내 글. 오프닝의 안내 글(config/opening.ts의 holdSkip.text)과 같은 꼴이다 */
export const ENDING_SCENE_SKIP = '스페이스 키를 꾹 눌러 엔딩 스킵';
/** 엔딩 장면이 끝난 검은 화면의 안내 글. 누르면 첫 화면으로 간다(ui/endingExit.ts) */
export const ENDING_SCENE_EXIT = '아무 키나 눌러 주세요.';

/** 그 쪽의 엔딩 둘 */
export function endingsFor(side: EndingSide): readonly EndingData[] {
  return ENDINGS.filter((ending) => ending.side === side);
}

/** 탈락한 자리. 길(덫, 바위, 경비 몬스터)에서 쓰러져 자르지 않았으면 road, 첫 전투에서 그랬으면 duel이다(PLAN 2.2). */
export type EarlyEndingKind = 'road' | 'duel';

/**
 * 탈락했을 때의 빠른 엔딩 하나(PLAN 2.2). title이 큰 글씨로 깜빡인 뒤 화면이 어두워지고, story가 뜨고, 그 뒤에 note가 흰 글씨로 뜬다.
 * note가 비어 있으면 띄우지 않는다. story와 note는 줄이 꺾여도 되는 자리(구와 절의 경계)에서 나눠 적은 묶음들이고, 빈칸 하나로 이어 붙이면
 * 글이 된다. 화면은 묶음 사이에서만 줄을 바꾼다. 묶음 하나는 폭 320px의 화면(글 폭 280px)에서 한 줄에 들어가는 길이다.
 */
export interface EarlyEndingData {
  title: string;
  story: readonly string[];
  note: readonly string[];
}

/** 빠른 엔딩의 끝에 흰 글씨로 뜨는 글. 어느 자리에서 탈락해도 같다 */
const EARLY_NOTE: readonly string[] = ['우리는 자꾸', '지난 일을 후회합니다.', '지금도 꽤 괜찮은데 말입니다.'];

/** 빠른 엔딩의 글. 제목은 소문자로 적고 화면에서 스타일로 대문자로 띄운다. */
export const EARLY_ENDINGS: Record<EarlyEndingKind, EarlyEndingData> = {
  road: {
    title: 'game over',
    story: ['토리는 크게 다쳐', '드라코 게임에 나가지 못했다.', '그래도 날개 없이', '그럭저럭 잘 살았다.'],
    note: EARLY_NOTE,
  },
  duel: {
    title: 'game over',
    story: ['토리는 첫 경기에서 졌다.', '그래도 날개 없이', '그럭저럭 잘 살았다.'],
    note: EARLY_NOTE,
  },
};
