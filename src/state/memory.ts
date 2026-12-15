/**
 * 상태의 memory에 적는 이름(state/schema.ts). memory는 회귀해도 남는다.
 * 배운 조작을 적어 두고, 한 번 해낸 조작은 다시 알려 주지 않는다(sim/hints.ts, PLAN 2.5).
 */
export const LEARNED = { attack: 'learned-attack', dashJump: 'learned-dash-jump', swap: 'learned-swap' } as const;

/** 알려 준 인물 앞에서 한 번 눌러 본 조작. 눌러 봤으면 그 인물 위의 키 그림은 내리고, 해 볼 물건 위의 것만 남긴다. */
export const TRIED = { attack: 'tried-attack' } as const;
