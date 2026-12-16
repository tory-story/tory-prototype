import type { GuardData } from '../src/rooms/rooms';

/**
 * 침 몬스터. 2026-12-16에 길(#4 고리)에서 뺐지만 동작과 그림은 남겨서, 있던 자리에 다시 세워 본다.
 * 방 데이터에는 없으므로 이 값은 테스트에서만 쓴다.
 */
export const SPITTER: GuardData = {
  id: 'test-spitter',
  kind: 'spitter',
  x: 4820 / 150,
  y: -1470 / 150,
  width: 0.5,
  height: 0.78,
  health: 2,
  facing: -1,
  zone: [4560 / 150, 4905 / 150],
};

/** 뛰어들기 몬스터. 같은 날 작은 몬스터를 돌진 하나로 통일하며 뺐다. 동작과 그림은 남아 있어 있던 자리에 다시 세워 본다. */
export const LEAPER: GuardData = {
  id: 'test-leaper',
  kind: 'leaper',
  x: 4480 / 150,
  y: -1470 / 150,
  width: 0.62,
  height: 0.6,
  health: 2,
  facing: -1,
  zone: [4150 / 150, 4560 / 150],
};
