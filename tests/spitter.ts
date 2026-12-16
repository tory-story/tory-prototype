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
