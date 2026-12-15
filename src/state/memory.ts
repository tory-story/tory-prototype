/**
 * 상태의 memory에 적는 이름(state/schema.ts). memory는 회귀해도 남는다.
 * 배운 조작을 적어 두고, 한 번 해낸 조작은 다시 알려 주지 않는다(sim/hints.ts, PLAN 2.5).
 */
export const LEARNED = { attack: 'learned-attack', dashJump: 'learned-dash-jump', swap: 'learned-swap' } as const;
/** 결투장에 들어서는 장면을 끝까지 봤는지. 다시 들어설 때는 짧게 한다(sim/arenaEntrance.ts) */
export const SEEN_ENTRANCE = 'seen-arena-entrance';
/** 들은 대화의 이름 앞에 붙인다(config/dialogue.ts의 DialogueKey). 한 번 들은 대화는 회귀해도 처음부터 다시 띄우지 않는다(sim/simulation.ts의 fresh) */
export const HEARD = 'heard-';
/** 보스전에서 결투장의 기계가 깨어나는 모습을 봤다(sim/arenaDevices.ts) */
export const SEEN_MACHINE = 'seen-arena-machine';
/** 애벌레가 처음 붙어 대시로 떨치라는 안내를 봤다(sim/caterpillars.ts, 2026-12-16) */
export const SEEN_CATERPILLAR = 'seen-caterpillar';
