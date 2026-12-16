import { beforeAll, describe, expect, it } from 'vitest';
import { getParam, paramPaths, PARAM_META } from '../src/config/defaults';
import { easyValues } from '../src/config/easyMode';
import { presetConfig, switchEasy } from '../src/config/presets';
import { buildShareUrl, chooseEasy, parseShare } from '../src/config/share';
import { initPhysics } from '../src/physics/world';
import { taintOf } from '../src/records/playLog';
import { GI_SECTION } from '../src/rooms/giSection';
import { Simulation } from '../src/sim/simulation';

beforeAll(() => initPhysics());

describe('이지 모드', () => {
  const normal = presetConfig('B');
  const easy = presetConfig('B', true);

  it('토리의 체력은 2배, 첫 전투 상대와 보스의 체력은 60%다', () => {
    expect(easy.duel.toriHealth).toBe(normal.duel.toriHealth * 2);
    expect(easy.road.health).toBe(normal.road.health * 2);
    expect(easy.foe1.maxHealth).toBeCloseTo(normal.foe1.maxHealth * 0.6);
    expect(easy.boss.maxHealth).toBeCloseTo(normal.boss.maxHealth * 0.6);
  });

  it('공격은 70%의 빠르기라 시간은 늘고, 나가는 거리는 그대로다', () => {
    for (const attack of ['foe1Dash', 'foe1Shove', 'bossClaw'] as const) {
      expect(easy[attack].windupSeconds).toBeCloseTo(normal[attack].windupSeconds / 0.7);
      expect(easy[attack].lungeSpeed * easy[attack].activeSeconds).toBeCloseTo(normal[attack].lungeSpeed * normal[attack].activeSeconds);
    }
    expect(easy.bossVine.speed).toBeCloseTo(normal.bossVine.speed * 0.7);
    const fall = ({ bossRock }: typeof normal): number => Math.sqrt((2 * bossRock.dropHeight) / bossRock.gravity);
    expect(fall(easy)).toBeCloseTo(fall(normal) / 0.7);
  });

  it('바꾼 값이 튜닝 패널의 범위 안이고, 적은 항목 말고는 보통과 같다', () => {
    const changed = easyValues(normal);
    for (const path of paramPaths()) {
      const value = getParam(easy, path);
      if (!(path in changed)) expect(value, path).toBe(getParam(normal, path));
      else if (typeof value === 'number') {
        expect(value, path).toBeGreaterThanOrEqual(PARAM_META[path].min as number);
        expect(value, path).toBeLessThanOrEqual(PARAM_META[path].max as number);
      }
    }
  });

  it('#2의 구르는 바위가 없고, 보통에는 있다', () => {
    expect(new Simulation(presetConfig('B'), GI_SECTION, 'B').hazards.boulders).toHaveLength(1);
    expect(new Simulation(presetConfig('B', true), GI_SECTION, 'B').hazards.boulders).toHaveLength(0);
  });

  it('켰다 끄면 보통으로 돌아오고, 사람이 바꾼 값은 남는다', () => {
    const config = presetConfig('B');
    config.boss.maxHealth = 111;
    switchEasy(config, 'B', true);
    expect(config.duel.toriHealth).toBe(200);
    expect(config.boss.maxHealth).toBe(111);
    switchEasy(config, 'B', false);
    expect(config).toEqual({ ...presetConfig('B'), boss: { ...normal.boss, maxHealth: 111 } });
  });

  it('주소의 easy=1로 켜지고, 나눈 링크에도 남고, 판의 기록은 합친 표에서 빠진다', () => {
    const session = parseShare('?easy=1', false);
    expect(session.config).toEqual(easy);
    const url = new URL(buildShareUrl('https://example.test/tori/', session));
    expect(url.searchParams.get('easy')).toBe('1');
    expect(url.searchParams.has('cfg')).toBe(false);
    expect(taintOf(url.searchParams, session)).toEqual(['easy']);
    chooseEasy(session, false);
    expect(session).toEqual(parseShare('', false));
  });
});
