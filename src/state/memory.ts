/**
 * 상태의 memory에 적는 이름(state/schema.ts). memory는 회귀해도 남는다.
 * 배운 조작을 적어 두고, 한 번 해낸 조작은 다시 알려 주지 않는다(sim/hints.ts, PLAN 2.5).
 */
export const LEARNED = { attack: 'learned-attack', dashJump: 'learned-dash-jump', swap: 'learned-swap' } as const;

/** 놀이에서 지난 일. 친구 인물(#1)이 #2 쪽으로 떠났으면 다시 나오지 않는다(sim/friendPlay.ts). */
export const PLAYED = { friendLeft: 'friend-left' } as const;
