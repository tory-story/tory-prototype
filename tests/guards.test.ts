import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import { attackMove, MOVES } from '../src/config/moves';
import { playSeconds } from '../src/tori/moves';
import { WEAPON_IDS, weaponStats } from '../src/config/weapons';
import type { WeaponId } from '../src/config/weapons';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { GuardData, Point, RoomData } from '../src/rooms/rooms';
import type { Guard } from '../src/sim/guards';
import { NO_RULES } from '../src/config/weapons';
import { clearGroup } from './foeBot';
import { LEAPER, SPITTER } from './spitter';
import { arrivalState } from '../src/rooms/scenes';
import { LEARNED } from '../src/state/memory';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { hitSegments } from '../src/sim/strike';
import { Simulation } from '../src/sim/simulation';
import type { SimEvent } from '../src/sim/simulation';
import { AutoTail } from '../src/tori/controllers/autoTail';
import { groundWeapons } from '../src/sim/weapons';
import type { GameState } from '../src/state/gameState';

beforeAll(() => initPhysics());

/** 경비 몬스터와 무기(새 계획 5절, 8.2). 좌표는 피그마 px을 150으로 나눈 미터다. */
const m = (px: number): number => px / 150;
const FULL = DEFAULTS.tail.sections;
/** 첫 절단을 겪고 대시가 열린 상태(#3부터) */
const AFTER_CUT: Partial<GameState> = { rewinds: 1, lights: FULL - 1 };
/** #5와 #7의 방패 몬스터(경비 몬스터 1과 2) */
const GUARD_1 = guardData('scene-5-guard');
const GUARD_2 = guardData('scene-7-guard');
/** 경비 몬스터 2만 보려고 그 앞의 돌진 몬스터를 쓰러뜨린 것으로 둔 상태 */
const SOLO_2: Partial<GameState> = { ...AFTER_CUT, guardsDown: ['scene-7-guard-2'] };
/** 등이 달린 방의 긴 발판(왼쪽 끝과 윗면) */
const LONG_PLATFORM = { left: m(5686), top: m(206) };

function guardData(id: string): GuardData {
  const guard = [...(GI_SECTION.guards ?? []), LEAPER, SPITTER].find((each) => each.id === id);
  if (!guard) throw new Error(`${id}가 방 데이터에 없다`);
  return guard;
}

/** 몬스터 앞면(토리 쪽)의 x */
const frontOf = ({ x, width, facing }: GuardData): number => x + (facing * width) / 2;

/** 덫과 바위를 뺀 방. 2의 뒤(왼쪽)에는 #7의 덩굴 덫이 깔려 있어(묶음 너) 걸어 지나가면 묶인다. */
const NO_HAZARDS: RoomData = { ...GI_SECTION, traps: [], boulders: [] };
/** 길에서 뺀 뛰어들기와 침 몬스터를 있던 자리에 다시 세운 방 */
const WITH_RETIRED: RoomData = { ...NO_HAZARDS, guards: [...(GI_SECTION.guards ?? []), LEAPER, SPITTER] };

/** 몬스터 앞 distance(m)에 선 토리. 몸통 중심이 땅 위 0.5m다. guard는 config의 guard에서 바꿀 값이다. */
function inFront(
  guard: GuardData,
  distance: number,
  initial: Partial<GameState> = AFTER_CUT,
  room: RoomData = GI_SECTION,
  values: Partial<GameConfig['guard']> = {},
  cutter: Partial<GameConfig['weaponCutter']> = {},
): Simulation {
  const config = cloneConfig(DEFAULTS);
  Object.assign(config.guard, values);
  Object.assign(config.weaponCutter, cutter);
  const sim = new Simulation(config, room, 'B', initial);
  sim.enterRoom(room, { x: frontOf(guard) + guard.facing * distance, y: guard.y - 0.5 });
  return sim;
}

function guardIn(sim: Simulation, id: string): Guard {
  const guard = sim.guards.list.find(({ data }) => data.id === id);
  if (!guard) throw new Error(`${id}가 방에 없다`);
  return guard;
}

/** 몸통 중심이 몬스터의 앞면에서 몬스터 쪽으로 얼마나 떨어져 있는지(m). 음수면 앞면을 넘었다. 몬스터는 움직이므로 지금 자리로 잰다. */
const gap = (sim: Simulation, guard: GuardData): number => {
  const live = sim.guards.list.find(({ data }) => data.id === guard.id);
  return live ? (sim.tori.position.x - live.front) * live.facing : (sim.tori.position.x - frontOf(guard)) * guard.facing;
};

/** 몬스터를 상대한 결과: 맞힌 수, 꼬리가 튕긴 수, 밀쳐 난 수, 장면 입구로 돌아간 수 */
interface Tally {
  hits: number;
  blocks: number;
  shoves: number;
  backs: number;
}

/** 이번 스텝의 사건을 센다 */
function count(sim: Simulation, tally: Tally): void {
  for (const event of sim.drainEvents()) {
    if (event === 'guard-hit') tally.hits += 1;
    else if (event === 'guard-block') tally.blocks += 1;
    else if (event === 'guard-shove') tally.shoves += 1;
    else if (event === 'back-to-entry') tally.backs += 1;
  }
}

/**
 * 몬스터를 예고로 끌어내고 쉬는 틈에 친다(config의 guard.armor). 예고를 시작하는 거리 안으로 들어가 서고, 예고를 보면 밀치기가 닿지 않는
 * 거리까지 물러난다. 밀친 뒤 쉬는 동안에는 다가가, 몸통 중심이 앞면에서 reach 안이면 서서 0.25초마다 공격을 누른다(1타와 2타가 이어진다).
 * 쓰러지거나, stop이 참이 되거나, seconds가 지나면 멈춘다.
 */
function fight(sim: Simulation, guard: GuardData, seconds = 40, stop: () => boolean = () => false, reach = 0.75): Tally {
  const { noticeRange, shoveReach } = DEFAULTS.guard;
  const toward = -guard.facing;
  const input = createInputState();
  const tally = { hits: 0, blocks: 0, shoves: 0, backs: 0 };
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
    const distance = gap(sim, guard);
    const { phase } = guardIn(sim, guard.id);
    input.pressed = createInputState().pressed;
    if (phase === 'recover') {
      const near = distance <= reach;
      input.moveX = near ? 0 : toward;
      input.pressed.attack = near && i % 15 === 0;
    } else if (phase === 'windup') input.moveX = distance < shoveReach + 0.3 ? -toward : 0;
    else input.moveX = distance > noticeRange - 0.2 ? toward : 0;
    sim.step(input);
    count(sim, tally);
    if (sim.state.guardsDown.includes(guard.id) || stop()) break;
  }
  return tally;
}

/** 키를 누른 채 steps 스텝 진행한다. press는 그 스텝에 누른 순간으로 칠 키다. */
function hold(sim: Simulation, steps: number, set: (input: InputState, i: number) => void): void {
  const input = createInputState();
  for (let i = 0; i < steps; i += 1) {
    input.pressed = createInputState().pressed;
    set(input, i);
    sim.step(input);
  }
}

/** 무리(2026-12-15). 토리가 들어서는 자리와 딛는 땅 한 토막(m) */
const GROUPS = [
  { name: '큰 방 아래층(#4)', ids: ['scene-4-guard-first'], at: { x: m(1400), y: m(719) - 0.5 }, ground: [m(1342), m(2460)] as const },
  { name: '큰 방 고리(#4)', ids: ['scene-4-guard-1', 'scene-4-guard-2'], at: { x: m(4020), y: m(-1470) - 0.5 }, ground: [m(3940), m(5080)] as const },
  { name: '등이 달린 방(#5)', ids: ['scene-5-guard'], at: { x: m(5760), y: m(206) - 0.5 }, ground: [m(5686), m(6926)] as const },
  { name: '위층 왼쪽 방(#7)', ids: ['scene-7-guard', 'scene-7-guard-2'], at: { x: m(6640), y: m(-2590) - 0.5 }, ground: [m(4835), m(6672)] as const },
];
const ALL = GI_SECTION.guards ?? [];
/** 움직이는 몬스터(#1의 제자리 몬스터를 뺀 것) */
const MOVERS = ALL.filter(({ kind }) => kind !== undefined && kind !== 'post');

/** 몬스터 하나만 남기고 나머지를 쓰러뜨린 것으로 둔 상태 */
const only = (id: string): Partial<GameState> => ({ ...AFTER_CUT, guardsDown: [...ALL, LEAPER, SPITTER].filter((each) => each.id !== id).map((each) => each.id) });

/** 몬스터 하나와 토리를 그 앞 distance(m)에 둔다. 토리는 몬스터가 보는 쪽에 선다. */
function facing(id: string, distance: number, values: Partial<GameConfig['guard']> = {}): { sim: Simulation; guard: Guard } {
  const data = guardData(id);
  const config = cloneConfig(DEFAULTS);
  Object.assign(config.guard, values);
  const sim = new Simulation(config, WITH_RETIRED, 'B', only(id));
  sim.enterRoom(WITH_RETIRED, { x: data.x + data.facing * distance, y: data.y - 0.5 });
  return { sim, guard: guardIn(sim, id) };
}

describe('길의 경비 몬스터(2026-12-15 다시 짬)', () => {
  it('무리마다 역할이 다른 몬스터를 섞고, 움직이는 몬스터는 모두 딛는 땅 위에 오가는 구역이 있다', () => {
    const kinds = (ids: readonly string[]): string[] => ids.map((id) => guardData(id).kind ?? 'post');
    expect(kinds(GROUPS[0].ids)).toEqual(['charger']);
    expect(kinds(GROUPS[1].ids)).toEqual(['charger', 'charger']);
    expect(kinds(GROUPS[2].ids)).toEqual(['shield']);
    expect(kinds(GROUPS[3].ids).sort()).toEqual(['charger', 'shield']);
    // #1에는 서서 밀쳐 내는 몬스터 대신 허수아비만 서고, 적은 다리를 건넌 #4에서 처음 나온다(2026-12-15)
    expect(ALL.some(({ kind }) => (kind ?? 'post') === 'post')).toBe(false);
    expect(ALL.filter(({ id }) => /^scene-[123]-/.test(id))).toEqual([]);
    // 방패가 세운 벽에 땅 재는 선이 걸리지 않게 모두 쓰러뜨린 방에서 잰다
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', { ...AFTER_CUT, guardsDown: ALL.map(({ id }) => id) });
    hold(sim, 1, () => undefined);
    for (const guard of MOVERS) {
      const zone = guard.zone;
      if (!zone) throw new Error(`${guard.id}에 구역이 없다`);
      expect(guard.x - guard.width / 2).toBeGreaterThanOrEqual(zone[0] - 1e-6);
      expect(guard.x + guard.width / 2).toBeLessThanOrEqual(zone[1] + 1e-6);
      // 구역의 양 끝과 가운데 밑에 땅이 있다(구역 안에서는 땅 끝에서 떨어지지 않는다)
      for (const x of [zone[0] + 0.05, (zone[0] + zone[1]) / 2, zone[1] - 0.05]) {
        const ground = sim.groundBelow(x, guard.y - 0.05, 0.2);
        expect({ id: guard.id, x, ground: ground !== null && Math.abs(ground - guard.y) < 0.05 }).toEqual({ id: guard.id, x, ground: true });
      }
    }
    // 맨꼬리로 작은 몬스터는 1~2번, 방패는 목도리 칸과 체력을 더해 7번 안이다
    for (const guard of MOVERS) {
      if (guard.kind === 'shield') expect(guard.health + DEFAULTS.foeShield.armorPoints).toBeLessThanOrEqual(7);
      else expect(guard.health).toBeLessThanOrEqual(2);
    }
  });

  it('길에서 처음 만나는 적은 큰 방 아래층의 돌진 하나다. 다가가기 전에는 토리를 알아보지 못하고, 알아본 뒤에도 들어선 자리로 물러나면 돌진이 닿지 않는다', () => {
    const first = guardData('scene-4-guard-first');
    // 아래층에는 이 몬스터뿐이고, 다리를 건너 들어서는 자리보다 오른쪽에 선다
    const entry = GI_SECTION.scenes?.find(({ number }) => number === 4)?.entry;
    if (!entry) throw new Error('#4의 들어서는 자리가 없다');
    expect(ALL.filter((each) => each.id !== first.id && Math.abs(each.y - first.y) < 2 && each.x < m(4138))).toEqual([]);
    expect(first.x).toBeGreaterThan(entry.x);
    const sim = new Simulation(cloneConfig(DEFAULTS), NO_HAZARDS, 'B', AFTER_CUT);
    sim.enterRoom(NO_HAZARDS, { x: entry.x, y: entry.y });
    let charges = 0;
    let hurts = 0;
    /** goal까지 걸어가서 선다 */
    const stay = (seconds: number, goal: number): void =>
      hold(sim, Math.round(seconds / FIXED_DT), (input) => {
        const gap = goal - sim.tori.position.x;
        input.moveX = Math.abs(gap) > 0.1 ? Math.sign(gap) : 0;
        for (const event of sim.drainEvents()) {
          if (event === 'guard-lunge') charges += 1;
          if (event === 'guard-shove') hurts += 1;
        }
      });
    // 들어서서 3m를 걸어 들어가 10초를 지켜봐도 달려들지 않는다
    stay(10, entry.x + 3);
    expect({ charges, awake: guardIn(sim, first.id).awake }).toEqual({ charges: 0, awake: false });
    // 더 다가가면 알아보되, 곧바로 달려들지 않고 쉬었다가(guard.wakeSeconds) 예고한다
    for (let i = 0; i < 60 && !guardIn(sim, first.id).awake; i += 1) stay(FIXED_DT, entry.x + 5);
    expect(guardIn(sim, first.id).awake).toBe(true);
    stay(DEFAULTS.guard.wakeSeconds + DEFAULTS.foeCharge.windupSeconds - 0.1, entry.x);
    expect(charges).toBe(0);
    stay(15, entry.x);
    expect(charges).toBeGreaterThan(1);
    expect(hurts).toBe(0);
  });

  /** 고리의 긴 판에 선 토리. 앞의 돌진과 안쪽의 돌진이 서 있다 */
  const onDeck = (x = m(4020), room: RoomData = NO_HAZARDS): { sim: Simulation; ahead: Guard; inner: Guard } => {
    const sim = new Simulation(cloneConfig(DEFAULTS), room, 'B', AFTER_CUT);
    sim.enterRoom(room, { x, y: m(-1470) - 0.5 });
    return { sim, ahead: guardIn(sim, 'scene-4-guard-2'), inner: guardIn(sim, 'scene-4-guard-1') };
  };

  it('고리의 긴 판에서는 돌진 둘이 함께 덤빈다. 건너온 자리에 서 있으면 어느 쪽의 돌진도 닿지 않는다(2026-12-16)', () => {
    const { sim, ahead, inner } = onDeck();
    const lunged = new Set<string>();
    const events: SimEvent[] = [];
    hold(sim, Math.round(12 / FIXED_DT), () => {
      for (const guard of [ahead, inner]) if (guard.phase === 'attack') lunged.add(guard.data.id);
      events.push(...sim.drainEvents());
    });
    expect([...lunged].sort()).toEqual(['scene-4-guard-1', 'scene-4-guard-2']);
    expect(events).not.toContain('guard-shove');
  });

  /** 앞의 것을 쓰러뜨려야 안쪽의 것이 알아보게(GuardData.after) 한 방. 지금 길에는 이렇게 놓은 몬스터가 없지만 규칙은 남아 있다 */
  const ONE_BY_ONE: RoomData = {
    ...NO_HAZARDS,
    guards: ALL.map((each) => (each.id === 'scene-4-guard-1' ? { ...each, x: m(4780), after: { id: 'scene-4-guard-2', zone: [m(4660), m(4905)] as const } } : each)),
  };

  it('먼저 만날 몬스터가 있으면(after) 그것이 쓰러질 때까지 토리를 알아보지 못하고 좁은 구역만 오간다. 쓰러지면 잠깐 쉬었다가 공격한다', () => {
    const { sim, ahead, inner } = onDeck(m(4020), ONE_BY_ONE);
    hold(sim, Math.round(12 / FIXED_DT), () => {
      const [left, right] = inner.data.after?.zone ?? [0, 0];
      expect(inner.phase).toBe('idle');
      expect(inner.x - inner.data.width / 2).toBeGreaterThanOrEqual(left - 1e-6);
      expect(inner.x + inner.data.width / 2).toBeLessThanOrEqual(right + 1e-6);
    });
    ahead.health = 0;
    ahead.phase = 'down';
    let first = Infinity;
    hold(sim, Math.round(6 / FIXED_DT), (_input, i) => {
      if (inner.phase === 'windup') first = Math.min(first, i * FIXED_DT);
    });
    expect(first).toBeLessThan(6);
    expect(first).toBeGreaterThanOrEqual(DEFAULTS.guard.wakeSeconds - 2 * FIXED_DT);
  });

  it('after가 있어도 좁은 구역에 들어서거나 그 몬스터를 치면 그때부터 알아본다. 앞의 것을 쓰러뜨리고 다시 만든 방에서도 알아본다', () => {
    // 앞에서 들어선 때와, 뒤에서 온 때
    for (const x of [m(4700), m(5000)]) {
      const { sim, inner } = onDeck(x, ONE_BY_ONE);
      hold(sim, 2, () => undefined);
      expect(inner.awake).toBe(true);
    }
    const struck = onDeck(m(4020), ONE_BY_ONE);
    struck.inner.strike(true, true, 1, DEFAULTS, NO_RULES, struck.sim.tori.position);
    expect(struck.inner.awake).toBe(true);
    const again = new Simulation(cloneConfig(DEFAULTS), ONE_BY_ONE, 'B', { ...AFTER_CUT, guardsDown: ['scene-4-guard-2'] });
    again.enterRoom(ONE_BY_ONE, { x: m(4020), y: m(-1470) - 0.5 });
    hold(again, 2, () => undefined);
    expect(guardIn(again, 'scene-4-guard-1').awake).toBe(true);
  });

  it('토리가 보이지 않으면 모두 구역을 오가고, 구역 밖으로 나가지 않는다', () => {
    // 토리는 #1에 둔다
    const sim = new Simulation(cloneConfig(DEFAULTS), NO_HAZARDS, 'B', AFTER_CUT);
    const span = new Map<string, [number, number]>();
    hold(sim, Math.round(15 / FIXED_DT), () => {
      for (const guard of sim.guards.list) {
        const [low, high] = span.get(guard.data.id) ?? [guard.x, guard.x];
        span.set(guard.data.id, [Math.min(low, guard.x), Math.max(high, guard.x)]);
      }
    });
    for (const guard of MOVERS) {
      const [low, high] = span.get(guard.id) ?? [0, 0];
      const zone = guard.zone ?? [0, 0];
      expect({ id: guard.id, moved: high - low > 0.4 }).toEqual({ id: guard.id, moved: true });
      expect(low - guard.width / 2).toBeGreaterThanOrEqual(zone[0] - 1e-6);
      expect(high + guard.width / 2).toBeLessThanOrEqual(zone[1] + 1e-6);
    }
  });

  for (const group of GROUPS)
    it(`${group.name}: 보통 실력 흉내로 예고를 보고 피하며 치면 맨꼬리와 무기 셋 모두 25초 안에 끝나고 세 번 넘게 다치지 않는다`, () => {
      for (const weapon of [null, 'hidden', 'heavy', 'cutter'] as const) {
        const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', { ...AFTER_CUT, weapon });
        sim.enterRoom(GI_SECTION, group.at);
        const lows = new Map<string, number>();
        const highs = new Map<string, number>();
        const result = clearGroup(sim, group.ids, {
          ground: group.ground,
          onStep: () => {
            for (const guard of sim.guards.list) {
              if (!group.ids.includes(guard.data.id)) continue;
              lows.set(guard.data.id, Math.min(lows.get(guard.data.id) ?? Infinity, guard.x - guard.data.width / 2));
              highs.set(guard.data.id, Math.max(highs.get(guard.data.id) ?? -Infinity, guard.x + guard.data.width / 2));
              // 뛰어든 몬스터도 땅 밑으로 내려가지 않는다
              expect(guard.lift).toBeGreaterThanOrEqual(0);
            }
          },
        });
        expect({ weapon, done: result.seconds < 25, hurts: result.hurts <= 3 }).toEqual({ weapon, done: true, hurts: true });
        // 토리를 쫓거나 피해도 구역 밖으로 나가지 않는다
        for (const id of group.ids) {
          const zone = guardData(id).zone ?? [0, 0];
          expect(lows.get(id) ?? Infinity).toBeGreaterThanOrEqual(zone[0] - 1e-6);
          expect(highs.get(id) ?? -Infinity).toBeLessThanOrEqual(zone[1] + 1e-6);
        }
      }
    });

  /** 몬스터 하나만 세운 방. 토리는 그 무리의 들어서는 자리에 선다 */
  const soloRun = (id: string, weapon: WeaponId | null, profile: Parameters<typeof clearGroup>[2] = {}) => {
    const group = GROUPS.find(({ ids }) => ids.includes(id)) ?? GROUPS[0];
    const sim = new Simulation(cloneConfig(DEFAULTS), NO_HAZARDS, 'B', { ...only(id), weapon, weaponsHeld: weapon ? [weapon] : [] });
    sim.enterRoom(NO_HAZARDS, group.at);
    return clearGroup(sim, [id], { ground: group.ground, seconds: 30, ...profile });
  };
  const KINDS = [
    { id: 'scene-4-guard-1', big: false },
    { id: 'scene-4-guard-2', big: false },
    { id: 'scene-5-guard', big: true },
  ];

  it('몬스터 사이의 밸런스: 작은 몬스터는 어느 무기로든 2타에 5초 안, 방패는 5타 안에 6초 안에 쓰러지고, 예고를 보고 피하면 작은 몬스터에는 한 번, 방패에는 두 번 넘게 다치지 않는다(2026-12-15)', () => {
    // 할로우 나이트의 길 몬스터는 역할(돌진, 원거리)과 상관없이 처음 못으로 2~3번에 쓰러진다. 큰 몬스터도 그 두 배 안팎이다
    for (const { id, big } of KINDS)
      for (const weapon of [null, 'hidden', 'heavy', 'cutter'] as const) {
        const result = soloRun(id, weapon);
        const strikes = result.hits + result.blocks;
        expect({ id, weapon, seconds: result.seconds <= (big ? 6 : 5), strikes: strikes <= (big ? 5 : 2), hurts: result.hurts <= (big ? 2 : 1) }).toEqual({
          id,
          weapon,
          seconds: true,
          strikes: true,
          hurts: true,
        });
      }
  });

  it('사람처럼 늦게 반응하고 예고를 넷에 하나 놓치는 입력도 몬스터 하나에 두 번 넘게 다치지 않고 10초 안에 끝낸다', () => {
    const human = { reaction: 0.45, attackEvery: 0.35, jitter: 0.25, miss: 0.25, timing: 0.45 };
    for (const { id } of KINDS)
      for (const weapon of [null, 'heavy'] as const)
        for (const seed of [1, 2, 3]) {
          const result = soloRun(id, weapon, { ...human, seed });
          expect({ id, weapon, seed, done: result.seconds <= 10, hurts: result.hurts <= 2 }).toEqual({ id, weapon, seed, done: true, hurts: true });
        }
  });

  it('불(근접 강타 무기)은 키 0.5m인 돌진 몬스터도 불이 닿는 거리(꼬리 밖 1.6m)에서 맞힌다(weaponHeavy.flameReachDown)', () => {
    for (const id of ['scene-4-guard-1', 'scene-4-guard-2']) {
      const data = guardData(id);
      const config = cloneConfig(DEFAULTS);
      for (const values of [config.foeCharge, config.foeLeap, config.foeSpit]) Object.assign(values, { sight: 0, walkSpeed: 0 });
      const sim = new Simulation(config, NO_HAZARDS, 'B', { ...only(id), weapon: 'heavy', weaponsHeld: ['heavy'] });
      sim.enterRoom(NO_HAZARDS, { x: frontOf(data) + data.facing * 1.6, y: data.y - 0.5 });
      hold(sim, 30, () => undefined);
      hold(sim, 1, (input) => (input.moveX = -data.facing));
      let hit = false;
      hold(sim, Math.round(1.4 / FIXED_DT), (input, i) => {
        input.pressed.attack = i === 0;
        if (sim.drainEvents().includes('guard-hit')) hit = true;
      });
      expect({ id, hit }).toEqual({ id, hit: true });
    }
  });

  it('예고를 보지 않고 다가가 공격만 연타하면, 예고를 보고 피할 때보다 많이 다친다', () => {
    // 같은 싸움을 씨앗 넷으로 되풀이한다. 하나로만 재면 한두 번 차이로 뒤집힌다
    let careful = 0;
    let careless = 0;
    for (const group of GROUPS)
      for (const seed of [1, 2, 3, 4])
        for (const dodge of [true, false]) {
          const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', AFTER_CUT);
          sim.enterRoom(GI_SECTION, group.at);
          const { hurts } = clearGroup(sim, group.ids, { ground: group.ground, dodge, seconds: 30, jitter: 0.2, timing: 0.1, seed });
          if (dodge) careful += hurts;
          else careless += hurts;
        }
    expect(careless).toBeGreaterThan(careful * 1.5);
  });

  it('돌진: 예고(주황)가 끝나면 일직선으로 달려든다. 서 있으면 부딪혀 밀려나고, 다가올 때 뛰면 넘어간다', () => {
    const run = (jumpAt: number | null): { hurt: boolean } => {
      // 고리의 돌진 몬스터. 토리는 구역 안, 몬스터의 왼쪽에 선다
      const { sim, guard } = facing('scene-4-guard-1', 2.4);
      let jumped = false;
      let hurt = false;
      hold(sim, Math.round(3 / FIXED_DT), (input) => {
        const near = Math.abs(guard.x - sim.tori.position.x);
        if (jumpAt !== null && guard.phase === 'attack' && near < jumpAt && !jumped) {
          input.pressed.jump = true;
          jumped = true;
        }
        input.held.jump = jumped;
        if (sim.drainEvents().includes('guard-shove')) hurt = true;
      });
      return { hurt };
    };
    expect(run(null).hurt).toBe(true);
    for (const at of [1.6, 2, 2.6]) expect({ at, ...run(at) }).toEqual({ at, hurt: false });
  });

  it('돌진: 토리가 바로 앞(foeCharge.minRange 안)에 있으면 달려들지 않고 돌아서서 물러나 등을 보인다', () => {
    const { sim, guard } = facing('scene-4-guard-2', 0.9);
    const start = guard.x;
    let windups = 0;
    hold(sim, Math.round(0.5 / FIXED_DT), () => {
      if (sim.drainEvents().includes('guard-windup')) windups += 1;
    });
    expect(windups).toBe(0);
    expect(Math.abs(guard.x - start)).toBeGreaterThan(0.3);
    expect((sim.tori.position.x - guard.x) * guard.facing).toBeLessThan(0);
  });

  it('뛰어들기: 예고가 끝날 때 토리가 선 자리로 뛰어든다. 서 있으면 다치고, 예고를 보고 물러서면 빈 땅에 내려 굳는다', () => {
    const run = (stepAway: boolean): { hurt: boolean; landed: boolean } => {
      // 고리의 뛰어들기는 구역이 판의 왼쪽 절반이라, 토리가 그 안에 서야 뛰어든 몸이 닿는다
      const { sim, guard } = facing(LEAPER.id, 1.8);
      let hurt = false;
      let landed = false;
      hold(sim, Math.round(2.5 / FIXED_DT), (input) => {
        if (stepAway && (guard.phase === 'windup' || guard.phase === 'attack')) input.moveX = sim.tori.position.x > guard.x ? 1 : -1;
        const events = sim.drainEvents();
        if (events.includes('guard-shove')) hurt = true;
        if (events.includes('guard-land')) landed = true;
      });
      return { hurt, landed };
    };
    expect(run(false)).toEqual({ hurt: true, landed: true });
    expect(run(true)).toEqual({ hurt: false, landed: true });
  });

  it('침: 목주머니를 부풀린 뒤 낮게 뱉는다. 서 있으면 맞고, 뛰면 넘고, 꼬리로 치면 터진다', () => {
    const run = (answer: 'stand' | 'jump' | 'swing'): string[] => {
      const { sim } = facing(SPITTER.id, 4);
      const seen: string[] = [];
      let acted = false;
      hold(sim, Math.round(2.5 / FIXED_DT), (input) => {
        const spit = sim.guards.spits[0];
        const near = spit ? Math.abs(spit.x - sim.tori.position.x) : Infinity;
        if (answer === 'jump' && near < 1.5 && !acted) {
          input.pressed.jump = true;
          acted = true;
        }
        if (answer === 'jump') input.held.jump = acted;
        if (answer === 'swing' && near < 2.3 && !acted) {
          input.pressed.attack = true;
          acted = true;
        }
        for (const event of sim.drainEvents()) if (['guard-spit', 'guard-shove', 'spit-pop'].includes(event)) seen.push(event);
      });
      return seen.filter((event, i) => seen.indexOf(event) === i);
    };
    expect(run('stand')).toEqual(['guard-spit', 'guard-shove']);
    expect(run('jump')).toEqual(['guard-spit']);
    expect(run('swing')).toEqual(['guard-spit', 'spit-pop']);
  });

  it('침: 다가가면 뒷걸음질하고, 구역 끝에 몰리면 그 자리에서 뱉는다', () => {
    const { sim, guard } = facing(SPITTER.id, 1.5);
    const zone = SPITTER.zone ?? [0, 0];
    let spat = false;
    hold(sim, Math.round(2 / FIXED_DT), () => {
      if (sim.drainEvents().includes('guard-spit')) spat = true;
    });
    expect(guard.x + guard.data.width / 2).toBeCloseTo(zone[1], 3);
    expect(spat).toBe(true);
  });

  it('작은 몬스터는 예고하는 동안 맞으면 뒤로 밀리고 예고가 끊긴다(먼저 치면 공격이 나가지 않는다)', () => {
    // 저마다 예고를 시작하는 거리에 세운다. 침은 2.8m 안이면 구역 끝까지 뒷걸음질한 뒤에 예고한다
    for (const [id, distance] of [['scene-4-guard-1', 2.6], [LEAPER.id, 2.6], [SPITTER.id, 3.6]] as const) {
      const { sim, guard } = facing(id, distance);
      hold(sim, Math.round(1.5 / FIXED_DT), () => undefined);
      // 구역의 뒤쪽 끝에서는 밀릴 자리가 없으므로, 0.3m 넘게 남은 자리에서 예고할 때를 기다린다
      const room = (): number => (guard.x > sim.tori.position.x ? guard.range[1] - guard.x : guard.x - guard.range[0]);
      for (let i = 0; i < 1200 && (guard.phase !== 'windup' || room() < 0.3); i += 1) hold(sim, 1, () => undefined);
      expect(guard.phase).toBe('windup');
      const before = guard.x;
      expect(guard.strike(true, true, 1, DEFAULTS, NO_RULES, sim.tori.position)).toBe('hit');
      expect(guard.phase).toBe(guard.health > 0 ? 'recover' : 'down');
      if (guard.health <= 0) continue;
      hold(sim, Math.round(DEFAULTS.guard.recoilSeconds / FIXED_DT) + 2, () => undefined);
      expect((guard.x - before) * Math.sign(guard.x - sim.tori.position.x)).toBeGreaterThan(0.2);
    }
  });

  /** 한 번 휘둘러 친다. 되때리기 간격을 넘기려고 친 뒤에 시간을 흘린다 */
  const swing = (sim: Simulation, guard: Guard, from: Point, damage = 1, rules = NO_RULES): string | null => {
    guard.strike(true, false, damage, DEFAULTS);
    const outcome = guard.strike(true, true, damage, DEFAULTS, rules, from);
    hold(sim, Math.round(DEFAULTS.duel.strikeCooldownSeconds / FIXED_DT) + 1, () => undefined);
    return outcome;
  };

  it('방패: 앞에서 친 맨꼬리는 튕기며 목도리를 한 칸씩 깎고, 다 깎이면 깨져 들어간다. 앞에서만 쳐도 목도리 칸과 체력을 더한 번에 쓰러진다', () => {
    for (const data of [GUARD_1, GUARD_2]) {
      // 예고와 밀치기가 섞이지 않게 예고를 길게 둔다
      const { sim, guard } = facing(data.id, 1.2, { windupSeconds: 99 });
      const outcomes: (string | null)[] = [];
      while (guard.phase !== 'down' && outcomes.length < 20) outcomes.push(swing(sim, guard, sim.tori.position));
      const armor = DEFAULTS.foeShield.armorPoints;
      expect(outcomes).toEqual([...Array(armor).fill('blocked'), ...Array(Math.ceil(data.health)).fill('hit')]);
      expect(guard.armor).toBe(0);
    }
  });

  it('방패: 등 뒤에서 친 꼬리, 밀친 뒤 쉬는 틈에 친 꼬리, 불(근접 강타 무기)과 독니는 목도리에 막히지 않는다', () => {
    const { sim, guard } = facing(GUARD_1.id, 1.2, { windupSeconds: 99 });
    const front = sim.tori.position;
    const behind = { x: guard.x - (front.x - guard.x), y: front.y };
    expect(swing(sim, guard, front)).toBe('blocked');
    expect(swing(sim, guard, behind)).toBe('hit');
    for (const id of ['heavy', 'hidden'] as const) {
      const piercing = weaponStats(DEFAULTS, id);
      expect(piercing.piercesArmor).toBe(true);
      expect(swing(sim, guard, front, 0.5, piercing)).toBe('hit');
    }
    // 목도리는 튕긴 한 번만 깎였다
    expect(guard.armor).toBe(DEFAULTS.foeShield.armorPoints - 1);
    // 쉬는 틈에 앞에서 친 꼬리
    const rest = facing(GUARD_1.id, 1.2);
    for (let i = 0; i < 600 && rest.guard.phase !== 'recover'; i += 1) hold(rest.sim, 1, () => undefined);
    expect(swing(rest.sim, rest.guard, rest.sim.tori.position)).toBe('hit');
  });

  it('방패: 토리를 보면 돌아서서 다가와 앞에 서고, 등 뒤로 간 토리에게는 foeShield.turnSeconds 뒤에 돌아선다', () => {
    // 경비 몬스터 2는 오른쪽을 본다. 토리를 왼쪽(등 뒤)에 둔다
    const { sim, guard } = facing(GUARD_2.id, -2.2);
    hold(sim, Math.round((DEFAULTS.foeShield.turnSeconds - 0.15) / FIXED_DT), () => undefined);
    expect(guard.facing).toBe(1);
    hold(sim, Math.round(0.3 / FIXED_DT), () => undefined);
    expect(guard.facing).toBe(-1);
    // 다가와 앞면이 토리에서 keepGap 안에 서지만 몸으로 토리를 밀고 들어가지 않는다
    let closest = Infinity;
    hold(sim, Math.round(3 / FIXED_DT), () => {
      closest = Math.min(closest, (sim.tori.position.x - guard.front) * guard.facing);
    });
    expect(closest).toBeLessThan(DEFAULTS.guard.noticeRange);
    expect(closest).toBeGreaterThan(0.3);
  });

  for (const guard of [GUARD_1, GUARD_2]) {
    it(`${guard.id}: 쓰러뜨리기 전에는 걸어서도, 대시와 대시 점프로도 지나가지 못한다`, () => {
      const sim = inFront(guard, 3, guard === GUARD_2 ? SOLO_2 : AFTER_CUT);
      let closest = Infinity;
      // 몬스터 쪽으로 누른 채 0.7초마다 대시 점프, 그 사이에 대시를 섞는다
      hold(sim, Math.round(8 / FIXED_DT), (input, i) => {
        input.moveX = -guard.facing;
        const beat = i % 42;
        input.pressed.dash = beat === 0 || beat === 30;
        input.pressed.jump = beat === 3;
        input.held.jump = beat >= 3 && beat < 30;
        // 몬스터가 선 땅 높이에서만 잰다. 1은 긴 발판 위라, 밀려 떨어지면 아래 바닥에서 몬스터 밑을 지나간다
        if (sim.tori.position.y < guard.y) closest = Math.min(closest, gap(sim, guard));
      });
      expect(sim.state.guardsDown).toEqual(guard === GUARD_2 ? ['scene-7-guard-2'] : []);
      expect(closest).toBeGreaterThan(0);
    });

    it(`${guard.id}: 쓰러뜨리면 벽이 사라져 지나간다. 꼬리 게이지는 맞힐 때마다 큰 몬스터의 양만큼 찬다`, () => {
      const sim = inFront(guard, 2, { ...(guard === GUARD_2 ? SOLO_2 : AFTER_CUT), gauge: 0 }, NO_HAZARDS);
      const { hits } = fight(sim, guard);
      // 영혼 빛이 토리에 닿을 때까지 기다린다
      hold(sim, Math.round(1.5 / FIXED_DT), () => {});
      expect(sim.state.guardsDown).toContain(guard.id);
      expect(guardIn(sim, guard.id).blocking).toBe(false);
      expect(sim.state.gauge).toBeCloseTo(hits * DEFAULTS.tailGauge.bigGuard, 6);
      hold(sim, Math.round(3 / FIXED_DT), (input) => {
        input.moveX = -guard.facing;
      });
      expect((sim.tori.position.x - guardIn(sim, guard.id).x) * -guard.facing).toBeGreaterThan(guard.width / 2 + 0.3);
    });
  }

  it('작은 몬스터에 맞히면 작은 몬스터의 양만큼 꼬리 게이지가 찬다', () => {
    const { sim, guard } = facing('scene-4-guard-1', 2);
    sim.state.gauge = 0;
    const result = clearGroup(sim, [guard.data.id], { ground: GROUPS[0].ground });
    expect(result.seconds).toBeLessThan(15);
    hold(sim, Math.round(1.5 / FIXED_DT), () => {});
    expect(sim.state.gauge).toBeCloseTo(result.hits * DEFAULTS.tailGauge.smallGuard, 6);
  });

  it('토리가 맞은 뒤 guard.mercySeconds 동안은 다른 몬스터에게 또 맞지 않는다', () => {
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', AFTER_CUT);
    sim.enterRoom(GI_SECTION, GROUPS[1].at);
    const times: number[] = [];
    // 두 몬스터의 구역이 겹치는 자리까지 걸어 들어가 서 있는다
    hold(sim, Math.round(12 / FIXED_DT), (input, i) => {
      input.moveX = sim.tori.position.x < m(4480) ? 1 : 0;
      if (sim.drainEvents().includes('guard-shove')) times.push(i * FIXED_DT);
    });
    expect(times.length).toBeGreaterThan(1);
    for (let i = 1; i < times.length; i += 1) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(DEFAULTS.guard.mercySeconds - FIXED_DT);
  });

  it('꼬리가 튕기면 토리가 몬스터 반대쪽으로 조금 밀려난다', () => {
    // 밀치기에 밀려난 거리가 섞이지 않게 예고를 길게 둔다
    const sim = inFront(GUARD_2, 0.5, SOLO_2, NO_HAZARDS, { windupSeconds: 3 });
    const tally = { hits: 0, blocks: 0, shoves: 0, backs: 0 };
    let start = 0;
    let blockedAt = -1;
    let farthest = 0;
    for (let i = 0; i < 120 && (blockedAt < 0 || i - blockedAt < 24); i += 1) {
      hold(sim, 1, (input) => {
        input.moveX = i < 3 ? -GUARD_2.facing : 0;
        input.pressed.attack = blockedAt < 0 && i > 3 && i % 6 === 0;
      });
      count(sim, tally);
      if (blockedAt < 0 && tally.blocks > 0) {
        blockedAt = i;
        start = gap(sim, GUARD_2);
      }
      if (blockedAt >= 0) farthest = Math.max(farthest, gap(sim, GUARD_2) - start);
    }
    expect(tally).toMatchObject({ blocks: 1, shoves: 0 });
    expect(farthest).toBeGreaterThan(0.2);
    expect(farthest).toBeLessThan(0.8);
  });

  it('입구로 돌려보내기(guard.sendBack)를 켜면 공격에 맞아 입구로 돌아가고, 몬스터가 입은 피해는 남는다(guard.healOnReturn을 켜면 다시 꽉 찬다)', () => {
    for (const healOnReturn of [false, true]) {
      const sim = inFront(GUARD_2, 2, SOLO_2, NO_HAZARDS, { healOnReturn, sendBack: true });
      expect(fight(sim, GUARD_2, 10, () => guardIn(sim, GUARD_2.id).health < GUARD_2.health).hits).toBe(1);
      let left = guardIn(sim, GUARD_2.id).health;
      const tally = { hits: 0, blocks: 0, shoves: 0, backs: 0 };
      for (let i = 0; i < Math.round(5 / FIXED_DT) && tally.backs === 0; i += 1) {
        hold(sim, 1, () => undefined);
        count(sim, tally);
        if (tally.shoves === 0) left = guardIn(sim, GUARD_2.id).health;
      }
      expect(tally).toMatchObject({ shoves: 1, backs: 1 });
      expect(guardIn(sim, GUARD_2.id).health).toBe(healOnReturn ? GUARD_2.health : left);
    }
  });

  it('밀치기에 맞으면 밀려나기만 하고(guard.sendBack의 기본값), 쓰러지지 않고 싸움의 체력도 깎이지 않으며, 1은 긴 발판에서 떨어뜨리지 않는다', () => {
    for (const guard of [GUARD_1, GUARD_2]) {
      const sim = inFront(guard, 0.5, guard === GUARD_2 ? SOLO_2 : AFTER_CUT, GI_SECTION);
      const events: string[] = [];
      hold(sim, Math.round(2 / FIXED_DT), () => events.push(...sim.drainEvents()));
      expect(events).toContain('guard-shove');
      expect(events).not.toContain('back-to-entry');
      expect(events).not.toContain('tori-hurt');
      expect(sim.tori.downed).toBe(false);
      expect(sim.duel).toBeNull();
      expect(sim.tori.grounded).toBe(true);
      if (guard === GUARD_1) {
        expect(sim.tori.position.x).toBeGreaterThan(LONG_PLATFORM.left + 0.3);
        expect(sim.tori.position.y).toBeLessThan(LONG_PLATFORM.top);
      }
    }
  });

  it('밀치기는 예고(guard.windupSeconds)가 끝난 뒤에만 온다', () => {
    const sim = inFront(GUARD_2, 0.5, SOLO_2, GI_SECTION, { sendBack: false });
    const guard = guardIn(sim, GUARD_2.id);
    let windup = 0;
    const shoves: number[] = [];
    hold(sim, Math.round(4 / FIXED_DT), () => {
      if (sim.drainEvents().includes('guard-shove')) shoves.push(windup);
      windup = guard.phase === 'windup' ? windup + FIXED_DT : 0;
    });
    expect(shoves.length).toBeGreaterThan(0);
    for (const seconds of shoves) expect(seconds).toBeGreaterThanOrEqual(DEFAULTS.guard.windupSeconds - FIXED_DT * 1.5);
  });

  it('꼬리 불빛을 다 쓴 뒤에도 무기를 달고 쳐서 쓰러뜨린다', () => {
    const sim = inFront(GUARD_2, 2, { ...SOLO_2, rewinds: FULL, lights: 0, weapon: 'heavy' }, NO_HAZARDS);
    fight(sim, GUARD_2);
    expect(sim.state.guardsDown).toContain(GUARD_2.id);
  });

  it('센 타일수록 오래 멈춘다(히트스톱): 맨꼬리 0.05초, 숨은 무기 0.08초, 근접 강타 무기 0.12초, 빠른 무기 0.03초, 튕긴 꼬리는 맨꼬리보다 짧게', () => {
    const { hitStopSeconds, hitStopMin, hitStopMax } = DEFAULTS.auto;
    const stopSteps = (seconds: number): number => Math.round(Math.min(hitStopMax, Math.max(hitStopMin, seconds)) / FIXED_DT);
    /** 맞힌(튕긴) 스텝 뒤로 시뮬레이션이 멈춘 스텝 수 */
    const frozenAfter = (sim: Simulation, event: SimEvent, attack: (i: number) => boolean): number => {
      for (let i = 0; i < 600; i += 1) {
        hold(sim, 1, (input) => {
          input.moveX = i < 3 || gap(sim, GUARD_2) > 0.75 ? -GUARD_2.facing : 0;
          input.pressed.attack = attack(i);
        });
        if (!sim.drainEvents().includes(event)) continue;
        let still = 0;
        for (let at = sim.stepCount; still < 30; still += 1) {
          hold(sim, 1, () => undefined);
          if (sim.stepCount !== at) break;
          at = sim.stepCount;
        }
        return still;
      }
      throw new Error(`${event}가 오지 않았다`);
    };
    const seconds: Record<string, number> = {};
    for (const weapon of [null, 'hidden', 'heavy', 'quick'] as const) {
      const sim = inFront(GUARD_2, 2, { ...SOLO_2, weapon }, NO_HAZARDS);
      fight(sim, GUARD_2, 10, () => guardIn(sim, GUARD_2.id).phase === 'recover');
      const steps = frozenAfter(sim, 'guard-hit', (i) => gap(sim, GUARD_2) <= 0.75 && i % 15 === 0);
      expect(steps).toBe(stopSteps(weaponStats(DEFAULTS, weapon).hitStop));
      seconds[weapon ?? 'bare'] = steps * FIXED_DT;
    }
    expect(seconds.heavy).toBeGreaterThan(seconds.hidden);
    expect(seconds.hidden).toBeGreaterThan(seconds.bare);
    expect(seconds.bare).toBeGreaterThan(seconds.quick);
    // 방어구에 튕긴 타
    const sim = inFront(GUARD_2, 0.5, SOLO_2, NO_HAZARDS);
    const blocked = stopSteps(hitStopSeconds * DEFAULTS.guard.blockStrength);
    expect(frozenAfter(sim, 'guard-block', (i) => i > 3 && i % 6 === 0)).toBe(blocked);
    expect(blocked).toBeLessThan(stopSteps(hitStopSeconds));
  });
});

describe('무기(묶음 거)', () => {
  const weaponAt = (kind: WeaponId) => {
    const weapon = GI_SECTION.weapons?.find((each) => each.kind === kind);
    if (!weapon) throw new Error(`${kind}가 방 데이터에 없다`);
    return weapon;
  };

  it('무기 셋이 #5, #7, #9에 하나씩 있고 땅 위에 놓인다. 독니는 2026-12-16에 #4에서 #7로 오르는 승강기의 길목으로 옮겼다', () => {
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', AFTER_CUT);
    hold(sim, 1, () => undefined);
    const kinds = (GI_SECTION.weapons ?? []).map(({ kind }) => kind);
    expect(kinds).toEqual(['hidden', 'heavy', 'cutter']);
    const scenes = kinds.map((kind) => {
      const { x, y, onTouch } = weaponAt(kind);
      // 승강기가 지나며 집는 독니(onTouch)는 구멍 안벽의 선반에 놓인 그림이라 발판이 없다. 그 밑은 승강기가 다니는 빈자리다
      if (!onTouch) expect(sim.groundBelow(x, y - 0.05, 0.2)).not.toBeNull();
      return [4, 5, 6, 7, 8, 9, 10].find((scene) => arrivalState(GI_SECTION, scene + 1, FULL)?.weaponsHeld.includes(kind));
    });
    expect(scenes).toEqual([7, 5, 9]);
    expect(arrivalState(GI_SECTION, 5, FULL)).toMatchObject({ weapon: null, weaponsHeld: [] });
    // #7에 오면 근접 강타 무기만 지녔다. 독니는 그 방으로 오르는 승강기에서 얻는다
    expect(arrivalState(GI_SECTION, 7, FULL)).toMatchObject({ weapon: 'heavy', weaponsHeld: ['heavy'] });
    // #8의 첫 전투에는 근접 강타 무기를 달고 간다. 나중에 집은 독니는 꼬리에 들지 않고 깨물기 키로 쓴다(2026-12-16)
    expect(arrivalState(GI_SECTION, 8, FULL)).toMatchObject({ weapon: 'heavy', weaponsHeld: ['heavy', 'hidden'] });
    expect(arrivalState(GI_SECTION, 10, FULL)).toMatchObject({ weapon: 'cutter', weaponsHeld: ['heavy', 'hidden', 'cutter'] });
  });

  it('#5의 근접 강타 무기는 긴 발판으로 오르는 둘째 임시 계단 위에 있어, 왼쪽에서 오는 토리가 경비 몬스터 1보다 먼저 닿는다(2026-12-12)', () => {
    const heavy = weaponAt('heavy');
    const guard = (GI_SECTION.guards ?? []).find(({ id }) => id === 'scene-5-guard');
    if (!guard) throw new Error('경비 몬스터 1이 없다');
    expect(heavy.x).toBeLessThan(guard.x - guard.width / 2);
    // 등이 달린 방 바닥(738)보다 위이고 몬스터가 선 긴 발판(206)보다 아래인 칸이다
    expect(heavy.y).toBeLessThan(738 / 150);
    expect(heavy.y).toBeGreaterThan(206 / 150);
  });

  it('무기 앞에서 E를 누르면 지닌 무기에 더해 들고, 바꾸기 키로 지닌 무기를 차례로 든다', () => {
    const heavy = weaponAt('heavy');
    const before = ['hidden', 'cutter'];
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', { ...AFTER_CUT, weapon: 'cutter', weaponsHeld: before, memory: { [LEARNED.bite]: true } });
    sim.enterRoom(GI_SECTION, { x: heavy.x - 0.3, y: heavy.y - 0.5 });
    hold(sim, 30, () => undefined);
    expect(sim.nearWeapon?.kind).toBe('heavy');
    // 독니는 바꿔 드는 무기에 들지 않아, 꼬리에 달 무기가 하나뿐이면 바꿀 것이 없다(2026-12-16)
    expect(sim.canSwap).toBe(false);
    hold(sim, 2, (input, i) => (input.pressed.interact = i === 0));
    expect(sim.state).toMatchObject({ weapon: 'heavy', weaponsHeld: [...before, 'heavy'] });
    expect(sim.tori.weapon.id).toBe('heavy');
    // 집은 무기는 땅에서 사라지고, 들고 있던 것은 내려놓지 않는다
    for (const kind of ['heavy', ...before]) expect(groundWeapons(GI_SECTION, sim.state).map((each) => each.kind)).not.toContain(kind);
    expect(sim.canSwap).toBe(true);
    // 한 번도 바꾸지 않았으면 토리 위에 바꾸기 키를 띄운다
    expect(sim.hintMarks.some(({ keys }) => keys.includes('swap'))).toBe(true);
    hold(sim, 2, (input, i) => (input.pressed.swap = i === 0));
    expect(sim.state.weapon).toBe('cutter');
    expect(sim.tori.weapon.id).toBe('cutter');
    expect(sim.hintMarks.some(({ keys }) => keys.includes('swap'))).toBe(false);
    hold(sim, 2, (input, i) => (input.pressed.swap = i === 0));
    expect(sim.state.weapon).toBe('heavy');
  });

  it('무기마다 피해, 닿는 거리, 동작 길이가 표의 배율이다', () => {
    const config = cloneConfig(DEFAULTS);
    const table: Record<WeaponId, [damage: number, reach: number, speed: number]> = {
      hidden: [1.6, 0.2, 1],
      heavy: [1.4, 0.1, 0.9],
      quick: [0.7, 0.6, 1.3],
      cutter: [1.2, 0.2, 1],
    };
    for (const kind of WEAPON_IDS) {
      const { damage, reach, speed } = weaponStats(config, kind);
      expect([damage, reach, speed]).toEqual(table[kind]);
    }
    expect(weaponStats(config, null)).toMatchObject({ damage: 1, reach: 0, speed: 1, cutsVines: false });
    expect(weaponStats(config, 'cutter').cutsVines).toBe(true);
    // 닿는 거리: 꼬리 끝 판정이 무기의 길이만큼 늘어난다
    const straight = [0, 1, 2].map((i) => ({ x: -i * 0.083, y: 0 }));
    expect(hitSegments(straight, [0.05, 0.04], 0.083, 0, 0.3)[1].to.x).toBeCloseTo(-0.166 - 0.3, 6);
    // 동작 길이: 공격을 한 번 눌러 동작이 끝날 때까지의 시간이 그 무기 동작(config/moves.ts의 WEAPON_MOVES)의 길이를 빠르기 배율로 나눈 값이다.
    // weapon.ownMoves를 끄면 넷 모두 맨꼬리의 동작을 빠르기 배율로 나눈 값이다
    const duration = (weapon: WeaponId | null, ownMoves = true): number => {
      const settings = cloneConfig(DEFAULTS);
      settings.weapon.ownMoves = ownMoves;
      const sim = new Simulation(settings, GI_SECTION, 'B', { ...AFTER_CUT, weapon });
      sim.enterRoom(GI_SECTION, { x: m(5400), y: m(738) - 0.5 });
      hold(sim, 30, () => undefined);
      let steps = 0;
      hold(sim, 120, (input, i) => {
        input.pressed.attack = i === 0;
        if (i > 0 && (sim.controller as AutoTail).move !== null) steps = i;
      });
      return steps * FIXED_DT;
    };
    const length = (weapon: WeaponId | null): number => playSeconds(MOVES[attackMove(weapon, true)], config);
    const bare = duration(null);
    expect(bare).toBeCloseTo(length(null), 1);
    for (const kind of ['heavy', 'quick'] as const) {
      const { speed } = weaponStats(config, kind);
      expect(duration(kind)).toBeCloseTo(length(kind) / speed, 1);
      expect(duration(kind, false)).toBeCloseTo(bare / speed, 1);
    }
    expect(duration('heavy')).toBeGreaterThan(bare);
    expect(duration('quick')).toBeLessThan(bare);
    // 피해: 경비 몬스터의 체력이 한 번에 피해 배율만큼 준다
    for (const kind of WEAPON_IDS) {
      const sim = inFront(GUARD_1, 2, { ...AFTER_CUT, weapon: kind });
      const guard = guardIn(sim, GUARD_1.id);
      expect(fight(sim, GUARD_1, 10, () => guard.health < GUARD_1.health).hits).toBe(1);
      expect(GUARD_1.health - guard.health).toBeCloseTo(table[kind][0], 6);
    }
  });

  it('덩굴을 끊는 무기로는 덫에 묶였을 때 꼬리 공격 한 번에 풀리고, 맨꼬리로는 풀리지 않는다', () => {
    const trap = GI_SECTION.traps?.[0];
    if (!trap) throw new Error('#2의 덫이 없다');
    const room: RoomData = { ...GI_SECTION, boulders: [] };
    const bound = (weapon: WeaponId | null): boolean => {
      const sim = new Simulation(cloneConfig(DEFAULTS), room, 'B', { ...AFTER_CUT, weapon });
      sim.enterRoom(room, { x: trap.x - 1.5, y: trap.y - 0.6 });
      for (let i = 0; i < 240 && !sim.hazards.bound; i += 1) hold(sim, 1, (input) => (input.moveX = 1));
      expect(sim.hazards.bound).toBe(true);
      hold(sim, 3, (input, i) => (input.pressed.attack = i === 0));
      return sim.hazards.bound;
    };
    expect(bound('cutter')).toBe(false);
    expect(bound(null)).toBe(true);
  });

  it('회귀해도 저장한 뒤에 얻은 무기는 지닌 채이고, 쓰러뜨린 몬스터는 처음 자리로 돌아온다(2026-12-15부터 무기는 회귀해도 남는다)', () => {
    // 빠른 무기는 방에서 뺐지만(2026-12-08) 값과 동작은 남아 있어, #7의 지붕에 다시 놓은 방으로 본다
    const quick = { kind: 'quick', x: m(3700), y: m(-3238) } as const;
    const room: RoomData = { ...GI_SECTION, weapons: [...(GI_SECTION.weapons ?? []), quick] };
    const sim = new Simulation(cloneConfig(DEFAULTS), room, 'B');
    expect(sim.skipToScene(7)).toBe(true);
    expect(sim.state.weapon).toBe('heavy');
    // #7을 지나 빠른 무기를 집고 2를 쓰러뜨린 것으로 둔다
    sim.state.guardsDown.push(GUARD_2.id);
    sim.enterRoom(room, { x: quick.x + 0.3, y: quick.y - 0.5 });
    hold(sim, 30, () => undefined);
    hold(sim, 2, (input, i) => (input.pressed.interact = i === 0));
    expect(sim.state.weapon).toBe('quick');
    expect(sim.cutTail()).toBe(true);
    hold(sim, Math.round((DEFAULTS.cut.rewindSeconds + 0.2) / FIXED_DT), () => undefined);
    expect(sim.rewinding).toBe(false);
    expect(sim.state.weapon).toBe('quick');
    expect(sim.tori.weapon.id).toBe('quick');
    expect(sim.state.weaponsHeld).toContain('quick');
    expect(groundWeapons(room, sim.state).map(({ kind }) => kind)).not.toContain('quick');
    expect(sim.state.guardsDown).not.toContain(GUARD_2.id);
    expect(sim.guards.list.map(({ data }) => data.id)).toContain(GUARD_2.id);
  });
});
