import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION, THORN_4 } from '../src/rooms/giSection';
import { Simulation } from '../src/sim/simulation';
import { Playthrough } from './playthrough';
import type { PlayOptions } from './playthrough';

beforeAll(() => initPhysics());

/**
 * 길이 이어져 있는지를 보는 테스트라, 몬스터와 싸움의 세기를 바꿔도 흔들리지 않게 토리의 체력을 넉넉히 준다. 쓰러지는 것은 downAt으로만 만든다.
 * 얼마나 어려운지(한 판에 회귀를 몇 번 하는지)는 여기서 보지 않는다.
 */
function sturdy(): GameConfig {
  const config = cloneConfig(DEFAULTS);
  config.road.health *= 10;
  config.duel.toriHealth *= 10;
  return config;
}

/**
 * 봇이 엔딩에 닿거나 막힐 때까지 돌린다(막히면 Stuck을 던진다). downAt이 참을 주는 첫 순간에 한 번 회귀하게 만든다. 길에서는 체력을 다 깎아
 * 쓰러뜨리고, 싸움에서는 체력을 1만 남겨 다음에 맞을 때 위기가 열리게 한다(sim/recall.ts). 꼬리 게이지는 채워 두어 회귀하게 한다.
 */
function playAll(options: PlayOptions = {}, downAt?: (play: Playthrough) => boolean): { sim: Simulation; play: Playthrough } {
  const sim = new Simulation(sturdy(), GI_SECTION, 'B');
  const play = new Playthrough(() => sim, options);
  const walk = play.run();
  let downed = false;
  while (!walk.next().done) {
    if (downAt && !downed && !sim.dialogue && sim.entrancePassage === null && downAt(play)) {
      const duel = sim.duels.find(({ active }) => active);
      if (!duel || duel.phase === 'fighting') {
        downed = true;
        sim.state.gauge = 1;
        if (duel) duel.toriHealth = 1;
        else (sim as unknown as { hurtOnRoad(amount: number, side: number): void }).hurtOnRoad(Infinity, 1);
      }
    }
    sim.step(play.out);
  }
  return { sim, play };
}

const at = (goal: string, after: number) => (play: Playthrough): boolean => {
  const now = play.log.at(-1);
  return now?.goal === goal && play.time - now.at > after;
};

describe('처음부터 엔딩까지(새 계획 10절 9단계)', () => {
  it('#1의 처음 자리에서 문, 덫, 몬스터, 첫 전투, 열쇠, 보스전을 빼지 않고 이어 이긴 쪽 엔딩에 닿는다', () => {
    const { sim } = playAll();
    expect(sim.ending).toBe('won');
    expect(sim.state.weaponsHeld).toEqual(['heavy', 'hidden', 'cutter']);
  }, 120_000);

  it('독니를 지나쳐 줄기 벽에 먼저 막혀도, 쇠 다리로 되돌아가거나 불을 집으러 내려갔다 큰 방의 위쪽으로 다시 올라 엔딩에 닿는다', () => {
    for (const detour of ['wall', 'loop'] as const) {
      const { sim, play } = playAll({ detour });
      expect({ detour, turnedBack: play.turnedBack, ending: sim.ending }).toEqual({ detour, turnedBack: true, ending: 'won' });
      // 큰 방의 위쪽은 불로 갈색 덤불을 태운 사람만 지나는 지름길이다
      expect(sim.state.wallsOpened.includes(THORN_4)).toBe(detour === 'loop');
    }
  }, 120_000);

  it('불 무기를 끝까지 집지 않아도 엔딩에 닿는다', () => {
    const { sim } = playAll({ detour: 'fire' });
    expect(sim.ending).toBe('won');
    expect(sim.state.weaponsHeld).toEqual(['hidden', 'cutter']);
  }, 120_000);

  it('길과 싸움의 어디에서 쓰러져 회귀해도 갇히지 않고 엔딩에 닿는다', () => {
    const places: [string, number][] = [
      ['#3 나무상자 더미 부수기', 1],
      ['#5에서 세로 통로를 지나 #7로 오르기', 12],
      ['#7 쇠 다리에서 독니 얻기', 2],
      ['#7 지붕의 줄기 벽을 독니로 열기', 1.5],
      ['#8 첫 전투', 12],
      ['#7의 몬스터를 지나 세로 통로로', 2],
      ['#9 복도를 지나 표창 얻기', 5],
      ['#10 보스전', 18],
    ];
    for (const [goal, after] of places) {
      const { sim } = playAll({}, at(goal, after));
      expect({ goal, rewinds: sim.state.rewinds, ending: sim.ending }).toEqual({ goal, rewinds: 1, ending: 'won' });
    }
  }, 120_000);

  it('#7의 줄기 벽에 먼저 막힌 채 쓰러져도, 독니를 얻고 엔딩에 닿는다', () => {
    for (const detour of ['wall', 'loop'] as const) {
      const { sim } = playAll({ detour }, (play) => play.turnedBack);
      expect({ detour, ending: sim.ending }).toEqual({ detour, ending: 'won' });
    }
  }, 120_000);
});
