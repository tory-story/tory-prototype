import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { BUSH_SHAPES } from '../src/config/caterpillars';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { ParamValue } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import { Caterpillar } from '../src/sim/caterpillars';
import type { Bush, Caterpillars } from '../src/sim/caterpillars';
import { LEARNED } from '../src/state/memory';
import type { GameState } from '../src/state/gameState';
import { Duelist, mashE, OLD_REWIND, PASSIVE } from './duelist';

beforeAll(() => initPhysics());

/**
 * 첫 전투의 천장 덤불과 애벌레(sim/caterpillars.ts). 연출 담당의 설계 문서(2026-12-16)가 적은 완료 기준을 하나씩 본다.
 * 그림으로 보이는 것(얼굴, 연기, 눈을 가리는 큰 그림)은 배포한 화면에서 눈으로 본다.
 */
const [DUEL] = GI_SECTION.duels;
const AT_8: RoomData = { ...GI_SECTION, spawn: { x: DUEL.startX + 0.5, y: DUEL.floorY - 0.5 } };
const ARRIVED: Partial<GameState> = { checkpoints: [2, 7], talkedTo: ['scene-4-boss'], rewinds: 1, lights: DEFAULTS.tail.sections - 1 };
const { caterpillar, cling, move } = DEFAULTS;

/** 덤불에서 저절로 떨어지지 않게 하는 설정. 애벌레를 손으로 놓는 테스트에 쓴다 */
const QUIET = { ...PASSIVE, 'caterpillar.dropChance': 0 };
const ONLY = (site: 'eyes' | 'legs' | 'body'): Record<string, ParamValue> => ({
  'cling.eyes': site === 'eyes' ? 1 : 0,
  'cling.legs': site === 'legs' ? 1 : 0,
  'cling.body': site === 'body' ? 1 : 0,
});

/** 첫 전투가 시작된 때 */
function fighting(config: Record<string, ParamValue> = QUIET, state: Partial<GameState> = {}): Duelist {
  const run = new Duelist('B', AT_8, config, { ...ARRIVED, ...state });
  run.closeIntro();
  run.until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
  expect(run.duel.phase).toBe('fighting');
  run.events.length = 0;
  return run;
}

const worms = (run: Duelist): Caterpillars => run.duel.caterpillars!;

/** 토리에게서 dx만큼 떨어진 바닥에 기어가는 애벌레를 놓는다 */
function put(run: Duelist, dx: number): Caterpillar {
  const worm = new Caterpillar(100 + worms(run).list.length, run.center.x + dx, DUEL.floorY, dx < 0 ? 1 : -1);
  worm.enter('crawling');
  worms(run).list.push(worm);
  return worm;
}

/** 덤불 하나에 불을 댄다. 불이 붙는 첫 네모의 한가운데다 */
function torch(target: Caterpillars, index: number): void {
  const { data, shape } = target.bushes[index];
  const [left, top, right, bottom] = shape.tinder[0];
  const [x, y] = [data.left + (left + right) / 2, data.top + (top + bottom) / 2];
  target.strike({ flame: { left: x - 0.1, right: x + 0.1, top: y - 0.1, bottom: y + 0.1 }, bite: null, lash: () => false });
}

/** 애벌레를 토리에게 붙인다 */
function clung(run: Duelist): Caterpillar {
  const worm = put(run, 0);
  run.seconds(FIXED_DT);
  expect(worm.phase).toBe('clinging');
  return worm;
}

describe('덤불에서 나오는 애벌레', () => {
  it('덤불마다 들쭉날쭉한 사이로 얼굴을 내밀었다 숨고, 그 가운데 일부만 덤불이 흔들린 뒤 떨어진다', () => {
    const run = fighting({ ...PASSIVE, 'foe1.measureMinSeconds': 1000, 'foe1.measureMaxSeconds': 1000, 'duel.toriHealth': 9999 });
    const { bushes } = worms(run);
    const peeks: number[] = [];
    const gaps: number[] = [];
    let drops = 0;
    const was = new Map<Bush, string>();
    const hiddenSince = new Map<Bush, number>();
    const seen = new Set<number>();
    run.seconds(150, (time) => {
      for (const bush of bushes) {
        const before = was.get(bush) ?? 'hidden';
        if (bush.phase === 'peek' && before !== 'peek') {
          peeks.push(bush.seconds);
          const since = hiddenSince.get(bush);
          if (since !== undefined) gaps.push(time - since);
        }
        if (bush.phase === 'loose' && before === 'peek') {
          // 떨어지기 직전에 그 덤불이 흔들린다
          expect(bush.shake?.kind).toBe('rustle');
          drops += 1;
        }
        if (bush.phase === 'hidden' && before !== 'hidden') hiddenSince.set(bush, time);
        was.set(bush, bush.phase);
      }
      for (const { id, phase } of worms(run).list) if (phase === 'falling') seen.add(id);
      // 붙거나 쌓여 상한에 걸리지 않게 치운다
      worms(run).list = worms(run).list.filter(({ phase }) => phase === 'falling');
    });
    expect(peeks.length).toBeGreaterThan(40);
    expect(Math.min(...peeks)).toBeGreaterThanOrEqual(caterpillar.peekMinSeconds);
    expect(Math.max(...peeks)).toBeLessThanOrEqual(caterpillar.peekMaxSeconds);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(caterpillar.hideMinSeconds - 0.05);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(caterpillar.hideMaxSeconds + 0.05);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(1);
    // 다섯에 하나쯤 떨어진다
    expect(drops / peeks.length).toBeGreaterThan(0.05);
    expect(drops / peeks.length).toBeLessThan(0.4);
    expect(seen.size).toBe(drops);
  });

  it('상대가 내려앉으면 덤불이 모두 흔들리고, 얼굴을 내밀고 있던 덤불에서만 떨어진다', () => {
    const run = fighting();
    const [ceiling, hanging] = worms(run).bushes;
    ceiling.enter('peek', 30);
    // 토리가 선 자리(왼쪽 끝 근처)에서 먼 얼굴이다
    ceiling.face = 3;
    hanging.enter('hidden', 30);
    worms(run).quake();
    run.seconds(FIXED_DT);
    expect(run.events).toContain('bush-rustle');
    expect(ceiling.shake?.kind).toBe('quake');
    expect(hanging.shake?.kind).toBe('quake');
    run.seconds(caterpillar.quakeSeconds - 0.1);
    expect(worms(run).list).toHaveLength(0);
    run.seconds(0.2);
    expect(worms(run).list.map(({ phase }) => phase)).toEqual(['falling']);
    expect(worms(run).list[0].x).toBeCloseTo(ceiling.data.left + ceiling.shape.faces[3][0], 5);
    run.until(() => run.events.includes('caterpillar-land'), 1.5);
    expect(run.events).toContain('caterpillar-land');
    expect(worms(run).list[0].y).toBeCloseTo(DUEL.floorY, 5);
  });

  it('상대가 실제로 뛰어 내려찍으면 덤불이 흔들린다', () => {
    const run = fighting({ 'foe1Shove.weight': 0, 'foe1Dash.weight': 0, 'foe1Hop.weight': 0, 'duel.toriHealth': 9999 });
    run.until(() => run.events.includes('foe-slam'), 12);
    expect(run.events).toContain('foe-slam');
    run.seconds(FIXED_DT);
    expect(run.events).toContain('bush-rustle');
    expect(worms(run).bushes[0].shake?.kind).toBe('quake');
  });

  it('바닥에 상한만큼 있으면 더 떨어지지 않는다', () => {
    const run = fighting();
    const [ceiling] = worms(run).bushes;
    run.sim.tori.motion.pace = 1;
    for (let i = 0; i < caterpillar.maxCrawling; i += 1) put(run, 5 + i * 0.3);
    ceiling.enter('peek', 30);
    worms(run).quake();
    run.seconds(caterpillar.quakeSeconds + 0.2);
    expect(worms(run).crawling).toBe(caterpillar.maxCrawling);
    expect(ceiling.phase).toBe('hidden');
  });

  it('싸움이 시작되기 전에는 나오지 않고, 이기면 남은 애벌레가 사라진다', () => {
    const run = new Duelist('B', AT_8, PASSIVE, ARRIVED);
    expect(worms(run).bushes.every(({ showing }) => !showing)).toBe(true);
    run.closeIntro();
    run.until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
    put(run, 4);
    clung(run);
    run.foe.hurt(99999, 0, run.center.x);
    run.foe.health = 0;
    run.until(() => run.duel.phase === 'won', 1);
    expect(run.duel.phase).toBe('won');
    run.seconds(0.6);
    expect(worms(run).list).toHaveLength(0);
    expect(worms(run).toriPace).toBe(1);
  });
});

describe('기어와서 붙는 애벌레', () => {
  it('토리가 걷는 속도의 40%로 토리 쪽으로 기어와 닿으면 붙는다', () => {
    const run = fighting({ ...QUIET, ...ONLY('body') });
    const worm = put(run, 3);
    const from = worm.x;
    run.seconds(1);
    expect(from - worm.x).toBeCloseTo(move.maxSpeed * caterpillar.crawlShare, 1);
    run.until(() => worm.phase === 'clinging', 3);
    expect(worm.phase).toBe('clinging');
    expect(run.events).toContain('caterpillar-cling');
  });

  it('한 번에 한 마리만 붙고, 털면 1초 동안 다시 붙지 않는다', () => {
    const run = fighting({ ...QUIET, ...ONLY('body') });
    clung(run);
    const other = put(run, 0);
    run.seconds(1);
    expect(other.phase).toBe('crawling');
    expect(worms(run).list.filter(({ phase }) => phase === 'clinging')).toHaveLength(1);
    run.input.pressed.dash = true;
    run.seconds(FIXED_DT);
    expect(worms(run).clinging).toBeNull();
    expect(run.events).toContain('caterpillar-off');
    for (let i = 0; i < 9; i += 1) {
      run.seconds(0.1);
      other.x = run.center.x;
      expect(other.phase).toBe('crawling');
    }
    run.seconds(0.3, () => {
      if (other.phase === 'crawling') other.x = run.center.x;
    });
    expect(other.phase).toBe('clinging');
  });

  it('눈에 붙으면 앞을 가리고, 대시를 시작한 바로 그 스텝에 걷힌다', () => {
    const run = fighting({ ...QUIET, ...ONLY('eyes') });
    clung(run);
    expect(worms(run).blinding).toBe(true);
    run.input.pressed.dash = true;
    run.seconds(FIXED_DT);
    expect(run.sim.tori.dashing).toBe(true);
    expect(worms(run).blinding).toBe(false);
  });

  it('눈을 가린 애벌레는 털지 않아도 정해 둔 시간이 지나면 떨어지고, 터는 법을 배운 것으로 치지 않는다', () => {
    const run = fighting({ ...QUIET, ...ONLY('eyes') });
    clung(run);
    run.seconds(cling.blindSeconds - 0.1);
    expect(worms(run).blinding).toBe(true);
    run.seconds(0.2);
    expect(worms(run).blinding).toBe(false);
    expect(run.sim.state.memory[LEARNED.shakeOff]).toBeFalsy();
  });

  it('다리에 붙으면 걷는 속도가 절반이 되고, 털면 원래대로 돌아온다', () => {
    const run = fighting({ ...QUIET, ...ONLY('legs') });
    clung(run);
    // 왼쪽 벽과 상대에게 닿지 않게 한 번은 왼쪽, 한 번은 오른쪽으로 걷는다
    const walk = (side: 1 | -1): number => {
      run.input.moveX = side;
      run.seconds(0.2);
      const from = run.center.x;
      run.seconds(0.3);
      return Math.abs(run.center.x - from) / 0.3;
    };
    expect(walk(-1)).toBeCloseTo(move.maxSpeed * cling.legSpeed, 1);
    run.input.pressed.dash = true;
    run.seconds(DEFAULTS.dash.seconds + 0.05);
    expect(walk(1)).toBeCloseTo(move.maxSpeed, 1);
  });

  it('독은 0.5초마다 2씩 모두 8까지만 깎고, 효과는 털 때까지 남는다', () => {
    const run = fighting({ ...QUIET, ...ONLY('legs') });
    const full = run.duel.toriHealth;
    clung(run);
    run.seconds(cling.poisonSeconds - 0.05);
    expect(run.duel.toriHealth).toBe(full);
    run.seconds(0.1);
    expect(run.duel.toriHealth).toBe(full - cling.poisonDamage);
    run.seconds(5);
    expect(run.duel.toriHealth).toBe(full - cling.poisonMax);
    expect(run.events.filter((event) => event === 'caterpillar-poison')).toHaveLength(cling.poisonMax / cling.poisonDamage);
    expect(worms(run).toriPace).toBe(cling.legSpeed);
  });

  it('독은 맞은 것으로 치지 않아 세상이 멈추거나 토리가 젖혀지지 않는다', () => {
    const run = fighting({ ...QUIET, ...ONLY('body') });
    clung(run);
    const full = run.duel.toriHealth;
    run.seconds(cling.poisonSeconds * 2.5, () => {
      expect(run.sim.stopped).toBe(false);
      expect(run.sim.hurtLook).toBeNull();
    });
    expect(run.duel.toriHealth).toBeLessThan(full);
  });

  it('독만으로는 쓰러지지 않는다', () => {
    const run = fighting({ ...QUIET, ...ONLY('body') });
    run.duel.toriHealth = 3;
    clung(run);
    run.seconds(4);
    expect(run.duel.toriHealth).toBe(1);
    expect(run.duel.phase).toBe('fighting');
  });

  it('예전 회귀: 눈이 가려진 채 쓰러져도 앞이 바로 보이고, 회귀하면 덤불과 걸음이 처음으로 돌아온다', () => {
    const run = fighting({ ...OLD_REWIND, 'duel.toriHealth': 1, 'caterpillar.dropChance': 0, 'cling.blindSeconds': 0, ...ONLY('eyes') });
    const before = worms(run);
    torch(before, 0);
    clung(run);
    let blind = false;
    run.until(() => {
      if (run.duel.phase === 'fighting') blind = before.blinding;
      return run.duel.phase === 'downed';
    }, 30);
    expect(run.duel.phase).toBe('downed');
    expect(blind).toBe(true);
    // 맞은 순간 세상이 멈추는 동안(hurt.freezeBig)만 남는다
    run.seconds(DEFAULTS.hurt.freezeBig + FIXED_DT * 2);
    expect(before.blinding).toBe(false);
    run.seconds(2.5, mashE(run));
    run.until(() => !run.sim.rewinding && !run.sim.waking, 10);
    expect(run.sim.state.rewinds).toBe(2);
    expect(worms(run)).not.toBe(before);
    expect(worms(run).list).toHaveLength(0);
    expect(worms(run).toriPace).toBe(1);
    expect(worms(run).bushes.map(({ grown, burning }) => ({ grown, burning }))).toEqual(worms(run).bushes.map(() => ({ grown: 0, burning: null })));
  });

  it('눈이 가려진 채 위기를 맞아 잔상을 고르면 애벌레가 떨어져 나가고, 덤불과 상대는 지금 그대로다', () => {
    const run = fighting({ 'caterpillar.dropChance': 0, 'cling.blindSeconds': 0, 'duel.toriHealth': 9999, ...ONLY('eyes') });
    const before = worms(run);
    clung(run);
    expect(before.blinding).toBe(true);
    run.duel.toriHealth = 1;
    run.until(() => run.sim.recall.active, 30);
    expect(run.sim.recall.phase).toBe('choosing');
    expect(before.blinding).toBe(true);
    const foe = run.foe.health;
    run.seconds(DEFAULTS.recall.lockSeconds + FIXED_DT);
    run.pressE();
    run.until(() => !run.sim.recall.active, 5);
    expect(run.events).toContain('recall-arrive');
    expect(worms(run)).toBe(before);
    expect(before.blinding).toBe(false);
    expect(before.toriPace).toBe(1);
    expect(run.foe.health).toBe(foe);
    // 돌아온 자리에 기어가는 애벌레가 있어도 보호받는 동안에는 붙지 않는다
    before.list.length = 0;
    before.list.push(new Caterpillar(901, run.center.x, DUEL.floorY, 1));
    before.list[0].enter('crawling');
    run.seconds(DEFAULTS.recall.safeSeconds - 0.1);
    expect(before.clinging).toBeNull();
  });

  it('눈이 가려진 동안에는 상대가 몸통 박치기를 새로 시작하지 않는다', () => {
    const fast = { 'foe1.measureMinSeconds': 0.1, 'foe1.measureMaxSeconds': 0.1, 'caterpillar.dropChance': 0, 'duel.toriHealth': 9999, ...ONLY('eyes') };
    const dashes = (blind: boolean): number => {
      const run = fighting(fast);
      let count = 0;
      let was = run.foe.phase;
      run.seconds(12, () => {
        if (blind && !worms(run).clinging) {
          const worm = put(run, 0);
          worm.attach('eyes', 1);
        }
        const { phase, attack } = run.foe;
        if (phase === 'windup' && was !== 'windup' && attack?.group === 'foe1Dash') count += 1;
        was = phase;
      });
      return count;
    };
    expect(dashes(false)).toBeGreaterThan(0);
    expect(dashes(true)).toBe(0);
  });

  it('처음 붙으면 대시 키를 띄우고, 한 번 턴 뒤에는 한동안 못 털 때만 다시 띄운다', () => {
    const run = fighting({ ...QUIET, ...ONLY('body') });
    const shows = (): boolean => run.sim.hintMarks.some(({ keys }) => keys[0] === 'dash');
    expect(shows()).toBe(false);
    clung(run);
    expect(shows()).toBe(true);
    run.input.pressed.dash = true;
    run.seconds(0.5);
    expect(run.sim.state.memory[LEARNED.shakeOff]).toBe(true);
    run.seconds(1);
    clung(run);
    expect(shows()).toBe(false);
    run.seconds(cling.hintSeconds + 0.05);
    expect(shows()).toBe(true);
  });
});

describe('애벌레와 무기', () => {
  /** 앞(오른쪽)을 보고 한 번 친다 */
  function swing(run: Duelist, seconds = 0.9): void {
    run.input.pressed.attack = true;
    run.seconds(seconds);
  }

  it('불은 앞에서 기어오는 여러 마리를 한 번에 태우고, 붙은 것은 태우지 못한다', () => {
    const run = fighting({ ...QUIET, ...ONLY('body'), 'foe1.walkSpeed': 0 }, { weapon: 'heavy', weaponsHeld: ['heavy'] });
    run.foe.body.setTranslation({ x: DUEL.right - 1.2, y: run.foe.body.translation().y }, true);
    const held = clung(run);
    const crowd = [1.5, 1.9, 2.2].map((dx) => put(run, dx));
    swing(run);
    expect(crowd.map(({ phase }) => phase).every((phase) => phase === 'burnt')).toBe(true);
    expect(run.events).toContain('caterpillar-burn');
    expect(held.phase).toBe('clinging');
  });

  it('독니는 한 번 물 때 한 마리만 없앤다', () => {
    const run = fighting({ ...QUIET, ...ONLY('body') }, { weapon: 'hidden', weaponsHeld: ['hidden'] });
    const places = [0.8, 0.95];
    const crowd = places.map((dx) => put(run, dx));
    run.input.pressed.attack = true;
    run.seconds(0.9, () => crowd.forEach((worm, i) => (worm.x = run.center.x + places[i])));
    const bitten = run.events.filter((event) => event === 'caterpillar-bitten');
    expect(bitten).toHaveLength(1);
    expect(worms(run).list.filter(({ ending }) => !ending)).toHaveLength(1);
  });

  it('꼬리로 치면 눌렸다 펴질 뿐 없어지지 않는다', () => {
    const run = fighting({ ...QUIET, ...ONLY('body') });
    // 꼬리가 닿는 거리면 이미 토리에게 붙는 거리라, 한 마리를 먼저 붙여 두고 다른 한 마리를 친다
    clung(run);
    const worm = put(run, 0.75);
    let squashed = false;
    run.input.pressed.attack = true;
    run.seconds(0.6, () => {
      worm.x = run.center.x + 0.75;
      squashed ||= worm.squash > 0;
    });
    expect(squashed).toBe(true);
    expect(worm.phase).toBe('crawling');
  });

  it('뛰면서 불을 뿜으면 늘어진 덤불에 불이 붙고, 다 탄 덤불에서는 더 떨어지지 않는다', () => {
    const run = fighting({ ...QUIET, 'foe1.walkSpeed': 0 }, { weapon: 'heavy', weaponsHeld: ['heavy'] });
    const hanging = worms(run).bushes[1];
    // 늘어진 줄기 끝의 왼쪽에서 오른쪽을 본다
    run.input.moveX = 1;
    run.until(() => run.center.x >= hanging.data.left + 2.05 - 1.7, 6);
    run.input.moveX = 0;
    run.input.held.jump = run.input.pressed.jump = true;
    run.input.pressed.attack = true;
    run.seconds(1);
    expect(hanging.burning).not.toBeNull();
    expect(run.events).toContain('bush-burn');
    run.seconds(caterpillar.burnSeconds);
    expect(hanging.burnt).toBe(true);
    worms(run).quake();
    run.seconds(2);
    expect(hanging.showing).toBe(false);
    expect(worms(run).bushes[0].burning).toBeNull();
  });

  it('덤불은 싸움이 시작되면 growSeconds 동안 자라 내려오고, 다 자라기 전에는 불이 붙지 않는다', () => {
    const run = new Duelist('B', AT_8, QUIET, ARRIVED);
    const [bush] = worms(run).bushes;
    run.seconds(0.2);
    expect(run.duel.phase).toBe('waiting');
    expect(bush.grown).toBe(0);
    torch(worms(run), 0);
    expect(bush.burning).toBeNull();
    run.closeIntro();
    run.until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
    expect(run.duel.phase).toBe('fighting');
    run.seconds(caterpillar.growSeconds / 2);
    expect(bush.grown).toBeGreaterThan(0.4);
    expect(bush.grown).toBeLessThan(0.6);
    expect(bush.showing).toBe(false);
    torch(worms(run), 0);
    expect(bush.burning).toBeNull();
    run.seconds(caterpillar.growSeconds / 2 + 0.05);
    expect(bush.grown).toBe(1);
    torch(worms(run), 0);
    expect(bush.burning).not.toBeNull();
  });
});

describe('이긴 뒤의 덤불', () => {
  it('첫 전투를 이긴 뒤에 방을 다시 만들어도 덤불은 남아 있고, 애벌레는 나오지 않으며, 불에는 탄다', () => {
    const run = new Duelist('B', AT_8, PASSIVE, { ...ARRIVED, duelsWon: [DUEL.id] });
    expect(run.sim.duels.some(({ data }) => data.id === DUEL.id)).toBe(false);
    const [left] = run.sim.caterpillars;
    expect(left.bushes.map(({ data }) => data.id)).toEqual(DUEL.bushes!.map(({ id }) => id));
    expect(left.bushes.every(({ grown }) => grown === 1)).toBe(true);
    run.seconds(12, () => expect(left.bushes.some(({ showing }) => showing)).toBe(false));
    torch(left, 1);
    run.until(() => left.bushes[1].burnt, 4);
    expect(left.bushes[1].burnt).toBe(true);
    expect(run.events).toContain('bush-burn');
    expect(left.bushes[0].burning).toBeNull();
  });
});

describe('덤불 그림과 자리', () => {
  const size = (name: string): { width: number; height: number } => {
    const data = readFileSync(fileURLToPath(new URL(`../src/assets/caterpillar/bush-${name}.png`, import.meta.url)));
    return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  };

  it('그림 파일의 크기가 config의 크기(1m가 200px)와 같고, 얼굴과 불이 붙는 자리가 그림 안에 있다', () => {
    for (const [name, shape] of Object.entries(BUSH_SHAPES)) {
      const { width, height } = size(name);
      expect(Math.abs(width / 200 - shape.width), name).toBeLessThan(0.01);
      expect(Math.abs(height / 200 - shape.height), name).toBeLessThan(0.01);
      for (const [x, y] of shape.faces) {
        expect(x).toBeGreaterThan(0.3);
        expect(x).toBeLessThan(shape.width - 0.3);
        expect(y).toBeLessThan(shape.height);
      }
      for (const [l, t, r, b] of shape.tinder) {
        expect(l).toBeLessThan(r);
        expect(t).toBeLessThan(b);
        expect(Math.min(l, t)).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThanOrEqual(shape.width);
        expect(b).toBeLessThanOrEqual(shape.height);
      }
    }
  });

  it('천장의 덤불은 결투장 안에 걸리고, 얼굴을 내미는 자리는 모두 벽 사이에 있다', () => {
    for (const { art, left, top } of DUEL.bushes!) {
      for (const [x, y] of BUSH_SHAPES[art].faces) {
        expect(left + x).toBeGreaterThan(DUEL.left + 0.5);
        expect(left + x).toBeLessThan(DUEL.right - 0.5);
        // 서 있는 토리와 상대의 머리보다 한참 위다
        expect(DUEL.floorY - (top + y)).toBeGreaterThan(3);
      }
    }
  });
});
