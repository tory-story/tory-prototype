import { beforeAll, describe, expect, it } from 'vitest';
import { initPhysics } from '../src/physics/world';
import { playOne } from './balanceRun';
import { Human } from './humanPlayer';

beforeAll(() => initPhysics());

/**
 * 한 판의 회귀 횟수를 재는 봇(npm run balance, 새 계획 6.5)이 길을 잃지 않고 끝까지 가는지만 본다. 회귀 횟수의 분포는 판이 많아야 보이므로
 * 여기서 재지 않는다. 길이나 싸움을 고쳐 이 테스트가 실패하면 tests/playthrough.ts와 tests/humanPlayer.ts를 먼저 고친 뒤 잰다.
 */
describe('사람처럼 늦고 틀리는 플레이어', () => {
  it('처음부터 엔딩이나 탈락까지 길을 잃지 않는다', { timeout: 120000 }, () => {
    for (const [skill, seed] of [[0.2, 3], [0.8, 4]]) {
      const { end, rewinds, why } = playOne(skill, seed);
      expect(end, why).not.toBe('stuck');
      expect(rewinds).toBeLessThanOrEqual(3);
    }
  });

  it('실력이 높을수록 빨리 알아보고, 처음 보는 공격에도 맞는 대응을 더 자주 한다', () => {
    const share = (skill: number, what: (human: Human) => number): number => {
      let sum = 0;
      for (let seed = 1; seed <= 400; seed += 1) sum += what(new Human(skill, seed * 17));
      return sum / 400;
    };
    expect(share(1, (human) => human.react())).toBeLessThan(share(0, (human) => human.react()) - 0.1);
    expect(share(1, (human) => Number(human.answers('foe1Dash')))).toBeGreaterThan(share(0, (human) => Number(human.answers('foe1Dash'))) + 0.2);
  });
});
