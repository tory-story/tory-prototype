/**
 * 대화하는 인물의 이름과 대사(PLAN 2.5, 10절 묶음 카). 화면에 나오는 인물의 글은 이 파일 하나에 모은다.
 * 기획 담당이 2026-12-06에 팀 피그마의 장면별 정리에 적은 글을 고치지 않고 그대로 옮겼다. 띄어쓰기와 문장 부호도 원문 그대로다.
 * 글이 없거나 끊긴 자리는 자리표시(placeholder)로 두고, 기획 담당의 글이 오면 그 줄만 바꾼다.
 * 개발 쪽에서 대사를 짓거나 다듬지 않는다(CLAUDE.md 반드시 지킬 것 1번).
 * 코드의 식별자에서는 인물을 이름 대신 역할로 부른다(PLAN 2.1). 이 파일은 데이터만 담고 아무것도 import하지 않는다.
 */

/**
 * 대화하는 인물의 역할(PLAN 2.1). friend는 친구 인물(#1), boss는 보스와 같은 인물(#2와 #4), family는 가족 인물(#3),
 * host는 경기 진행자(#10)다.
 */
export type TalkerRole = 'friend' | 'boss' | 'family' | 'host';

export const TALKER_ROLES: readonly TalkerRole[] = ['friend', 'boss', 'family', 'host'];

/** 대화 상자의 이름 칸에 띄우는 이름. 정리에 적힌 그대로다. */
export const TALKER_NAMES: Record<TalkerRole, string> = {
  friend: '고리',
  boss: '나루',
  family: '토리 할매',
  host: '경기 staff',
};

/** 대화 상자에 한 번에 띄우는 한 줄. E를 누르면 다음 줄로 넘어간다. */
export interface DialogueLine {
  text: string;
  /** 이름 칸에 띄울 이름. 없으면 말을 건 인물의 이름이고, null이면 이름 칸을 비운다. */
  speaker?: string | null;
  /** 기획 담당의 글이 없거나 끊겨서 둔 자리표시면 참 */
  placeholder?: true;
}

/**
 * 인물이 서는 자리마다의 대사. 방 데이터의 인물(TalkerData.lines)이 이름으로 가리킨다.
 * 정리에서 따옴표로 묶인 글 하나가 한 줄이다. 긴 글도 나누지 않는다.
 */
export const DIALOGUES = {
  // #1 친구 인물. 정리의 대사가 "토리야 우리 "에서 끊겨 있어 자리표시로 둔다(PLAN 11.5의 8번)
  'scene-1-friend': [{ text: '인물 대사 1', placeholder: true }],
  // #2 보스와 같은 인물. 첫 줄은 이 인물을 부르는 말이라 누가 하는 말인지 팀에 물었다(PLAN 11.5의 8번).
  // 답이 올 때까지 적힌 순서대로 옮기고, 첫 줄은 이름 칸을 비운다.
  'scene-2-boss': [
    { text: '나루야, 너 그거 들었어?', speaker: null },
    { text: '드라코 게임에서 우승하면 우리도 날개를 얻어서 행복해질 수 있대! 우리 같이 나갈까?' },
  ],
  // #3 가족 인물. 정리에는 들려주는 이야기의 줄거리만 있고 대사가 없다
  'scene-3-family': [{ text: '인물 대사 2', placeholder: true }],
  // #4 보스와 같은 인물. 말을 걸어야 다음 장면으로 가는 길이 열린다
  'scene-4-boss': [{ text: '토리야 넌 할 수 있을거야. 우리 꼭 살아서 보자!!' }],
  // #10 경기 진행자. 말을 걸어야 결투장으로 내려가는 문이 열린다
  'scene-10-host': [
    {
      text: "자, 마지막 문을 열어주지. 아, 저기 서 있는 게 누구니? 네 둘도 없는 친구 '나루' 아니야? 날개는 단 한 쌍뿐인데... 우정과 날개 중 뭘 고를지 위층의 드라코 님들이 아주 기대하고 계신단다. 후후.",
    },
  ],
  // #10 보스. 결투장에 내려서면 싸움이 시작되기 전에 뜬다(PLAN 10절 묶음 하)
  'scene-10-boss-before': [
    {
      text: '미안해, 토리. 경기 초반에 네 발목을 묶었던 덩굴 덫... 눈치챘지? 나도 밑바닥에서 기어 올라오려면 어쩔 수 없었어. 이번엔 봐주지 않을 거야.',
    },
  ],
  // #10 보스. 토리가 이기면 엔딩의 선택지가 뜨기 전에 뜬다. 지면 정리에 보스의 대사가 없어 곧바로 선택지가 뜬다
  'scene-10-boss-won': [
    {
      text: '쿨럭... 네가 이겨서... 차라리 다행이야. 적어도 날개를 다는 게 너라면, 억울하진 않으니까. ...우리, 그래도 친구였잖아. 그렇지?',
    },
  ],
} as const satisfies Record<string, readonly DialogueLine[]>;

export type DialogueKey = keyof typeof DIALOGUES;

/** 그 이름의 대사 줄들 */
export function dialogueLines(key: DialogueKey): readonly DialogueLine[] {
  return DIALOGUES[key];
}

/** 엔딩이 갈리는 쪽. 보스를 이기면 won, 쓰러진 뒤 꼬리를 자르지 않거나 자를 수 없어 지면 lost다(PLAN 2.1). */
export type EndingSide = 'won' | 'lost';

/**
 * 엔딩 하나(PLAN 2.1, #11). 기획 담당이 장면별 정리에 적은 글을 그대로 옮겼다. choice는 플레이어가 고르는 토리의 말이고 선택지 단추에 뜬다.
 * reply는 보스의 반응, scene은 정리에 적힌 연출이다. 엔딩 그림과 움직이는 연출이 올 때까지 연출의 글을 화면에 띄운다(PLAN 2.5).
 * 정리의 엔딩 제목 뒤에 붙은 설명은 옮기지 않았다.
 */
export interface EndingData {
  id: 'A' | 'B' | 'C' | 'D';
  side: EndingSide;
  title: string;
  choice: string;
  reply: string;
  scene: string;
}

/** 엔딩 넷. 같은 쪽의 둘은 적은 순서대로 선택지 단추에 놓인다. */
export const ENDINGS: readonly EndingData[] = [
  {
    id: 'A',
    side: 'won',
    title: '외로운 비상',
    choice: '미안해, 나루. 꼬리까지 잘라가며 여기까지 왔어. 난 이 날개를 얻어서, 드라코들처럼 하늘을 날고 싶어.',
    reply: '...그래. 네 선택이라면 존중할게. 올라가, 토리. 뒤돌아보지 말고.',
    scene:
      '토리가 경기장의 상징인 날개를 수여받고 상층부(드라코의 도시)로 날아오름. 화려한 하늘에 닿았지만, 토리의 짧아진 꼬리를 보며 수군거리는 드라코들의 시선과 어두운 경기장 바닥에 홀로 남은 나루의 모습이 교차하며 씁쓸한 여운을 남김',
  },
  {
    id: 'B',
    side: 'won',
    title: '꼬리 없는 도주',
    choice: '날개 따위 필요 없어. 너 없이 혼자 올라가는 하늘이 무슨 의미가 있어? 같이 도망치자, 나루. 저들의 장난감으로 살지 말자.',
    reply: '바보 같은 녀석... 다 이겨놓고 그걸 버린다고? ...좋아. 끝까지 같이 가자.',
    scene:
      '토리가 날개 제단을 꼬리로 부수고 나루를 부축합니다. 경기 Staff의 경고 사이렌이 울리는 가운데, 두 사람은 상층부로 가는 문 대신 경기장 외벽의 환풍구(지하 수로)로 함께 뛰어내림. 날개도 없고 꼬리도 짧아졌지만, 구속에서 벗어나 황야를 함께 달리는 해방감 있는 진엔딩.',
  },
  {
    id: 'C',
    side: 'lost',
    title: '친구라는 이름의 디딤돌',
    choice: '괜찮아, 나루... 내 몫까지 꼭 날아줘. 넌... 내 최고의 친구니까.',
    reply: '비록 내가 이겼지만, 넌 내 최고의 친구였어. 네가 내어준 이 길... 절대 잊지 않을게.',
    scene:
      '나루는 눈물을 삼키며 날개를 받아 들고 상층부로 날아오름. 어두운 경기장 바닥에 쓰러진 토리의 시야 위로, 나루의 새 날개에서 떨어진 깃털 하나가 천천히 내려앉으며 화면이 암전.',
  },
  {
    id: 'D',
    side: 'lost',
    title: '부러진 날개, 남겨진 진실',
    choice: '처음부터... 덩굴 덫을 놓은 건 너였지. 그렇게까지 해서 얻는 날개가... 정말 행복할 것 같아?',
    reply: '......! 그 말... 하지 마. 나도 알고 있으니까... 위에서 우리를 보며 웃고 있는 저들이 제일 역겹다는 걸.',
    scene:
      '나루가 날개 제단 앞에서 멈춰 섬. 관중석에서 박수치며 환호하는 드라코들을 노려보던 나루는, 수여받은 날개를 스스로 꺾어버림. 승자도, 날개도 사라진 아수라장 속에서 나루가 쓰러진 토리를 등에 업고 걸어 나오는 반전 엔딩',
  },
];

/** 그 쪽의 엔딩 둘 */
export function endingsFor(side: EndingSide): readonly EndingData[] {
  return ENDINGS.filter((ending) => ending.side === side);
}

/** 탈락한 자리. 길(덫, 바위, 경비 몬스터)에서 쓰러져 자르지 않았으면 road, 첫 전투에서 그랬으면 duel이다(PLAN 2.2). */
export type EarlyEndingKind = 'road' | 'duel';

/**
 * 탈락했을 때의 빠른 엔딩 하나(PLAN 2.2). title이 큰 글씨로 깜빡인 뒤 화면이 어두워지고, story가 뜨고, 그 뒤에 note가 흰 글씨로 뜬다.
 * note가 비어 있으면 띄우지 않는다. story와 note는 줄이 꺾여도 되는 자리(구와 절의 경계)에서 나눠 적은 묶음들이고, 빈칸 하나로 이어 붙이면
 * 원래의 글이다. 화면은 묶음 사이에서만 줄을 바꾼다. 묶음 하나는 폭 320px의 화면(글 폭 280px)에서 한 줄에 들어가는 길이다.
 */
export interface EarlyEndingData {
  title: string;
  story: readonly string[];
  note: readonly string[];
}

/**
 * 빠른 엔딩의 글. 기획 담당이 2026-12-08에 피그마의 답글(#2와 전체)에 적은 글을 그대로 옮겼다. "약간 이런 느낌 어떤가요"라고 물으며 적은
 * 초안이라, 글이 정해지면 이 줄만 바꾼다. 제목은 답글에 소문자로 적혀 있고, 화면에서는 스타일로 대문자로 띄운다.
 * 답글에 있는 사이렌 소리와 흐린 병원 장면은 소리와 그림이 올 때까지 없다.
 * 첫 전투에서 쓰러진 뒤 자르지 않았을 때의 글은 정리에 없다. 길의 글은 "참전하지 못하여"라 그 자리에 맞지 않아서 자리표시로 둔다
 * (CLAUDE.md의 반드시 지킬 것 1번).
 */
export const EARLY_ENDINGS: Record<EarlyEndingKind, EarlyEndingData> = {
  road: {
    title: 'game over',
    story: [
      '토리는 중상을 입었지만,',
      '그 뒤로 빠르게 회복되었고',
      '비록 부상 때문에',
      '드라코 게임은 참전하지 못하여',
      '날개는 얻지 못했지만',
      '지금 삶에 충분히 만족하고',
      '행복을 느끼며',
      '남은 생을 보냈다',
    ],
    note: [
      '우린 매번 더 나은 선택을 할걸..',
      '하고 과거를 후회합니다.',
      '하지만 지금도',
      '충분히 괜찮은 삶이고,',
      '여러분이 살고 있는',
      "‘지금'에 충실하세요!!",
    ],
  },
  duel: { title: 'game over', story: ['배드엔딩 글 1'], note: [] },
};
