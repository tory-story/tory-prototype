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
} as const satisfies Record<string, readonly DialogueLine[]>;

export type DialogueKey = keyof typeof DIALOGUES;

/** 그 이름의 대사 줄들 */
export function dialogueLines(key: DialogueKey): readonly DialogueLine[] {
  return DIALOGUES[key];
}
