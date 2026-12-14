import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import { attackMove, MOVES } from '../src/config/moves';
import { playSeconds } from '../src/tori/moves';
import { WEAPON_IDS, weaponStats } from '../src/config/weapons';
import type { WeaponId } from '../src/config/weapons';
import { initPhysics } from '../src/physics/world';
import { GI_LOOP, GI_SECTION } from '../src/rooms/giSection';
import type { GuardData, RoomData } from '../src/rooms/rooms';
import { arrivalState, findScene } from '../src/rooms/scenes';
import type { Guard } from '../src/sim/guards';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { hitSegments } from '../src/sim/strike';
import { Simulation } from '../src/sim/simulation';
import type { SimEvent } from '../src/sim/simulation';
import { AutoTail } from '../src/tori/controllers/autoTail';
import { groundWeapons } from '../src/sim/weapons';
import type { GameState } from '../src/state/gameState';

beforeAll(() => initPhysics());

/** 경비 몬스터 둘과 무기 넷(PLAN 10절 묶음 거). 좌표는 피그마 px을 150으로 나눈 미터다. */
const m = (px: number): number => px / 150;
const FULL = DEFAULTS.tail.sections;
/** 첫 절단을 겪고 대시가 열린 상태(#3부터) */
const AFTER_CUT: Partial<GameState> = { rewinds: 1, lights: FULL - 1 };
const GUARD_1 = guardData('scene-5-guard');
const GUARD_2 = guardData('scene-7-guard');
/** 등이 달린 방의 긴 발판(왼쪽 끝과 윗면) */
const LONG_PLATFORM = { left: m(5686), top: m(206) };

function guardData(id: string): GuardData {
  const guard = GI_SECTION.guards?.find((each) => each.id === id);
  if (!guard) throw new Error(`${id}가 방 데이터에 없다`);
  return guard;
}

/** 몬스터 앞면(토리 쪽)의 x */
const frontOf = ({ x, width, facing }: GuardData): number => x + (facing * width) / 2;

/** 덫과 바위를 뺀 방. 2의 뒤(왼쪽)에는 #7의 덩굴 덫이 깔려 있어(묶음 너) 걸어 지나가면 묶인다. */
const NO_HAZARDS: RoomData = { ...GI_SECTION, traps: [], boulders: [] };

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

/** 몸통 중심이 몬스터의 앞면에서 몬스터 쪽으로 얼마나 떨어져 있는지(m). 음수면 앞면을 넘었다. */
const gap = (sim: Simulation, guard: GuardData): number => (sim.tori.position.x - frontOf(guard)) * guard.facing;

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

/**
 * 걸어가 공격만 연타한다. 몸통 중심이 앞면에서 0.75m 안이면 서서 0.1초마다 공격을 누른다.
 * 처음 밀쳐 나거나, 장면 입구로 돌아가거나(guard.sendBack을 켰을 때), seconds가 지나면 멈춘다.
 */
function mash(sim: Simulation, guard: GuardData, seconds = 10): Tally {
  const input = createInputState();
  const tally = { hits: 0, blocks: 0, shoves: 0, backs: 0 };
  for (let i = 0; i < Math.round(seconds / FIXED_DT) && tally.backs === 0 && tally.shoves === 0; i += 1) {
    const near = gap(sim, guard) <= 0.75;
    input.moveX = near ? 0 : -guard.facing;
    input.pressed.attack = near && i % 6 === 0;
    sim.step(input);
    count(sim, tally);
  }
  return tally;
}

/** 경비 몬스터가 선 장면의 들어서는 자리 */
function entryOf(guard: GuardData): { x: number; y: number } {
  const scene = findScene(GI_SECTION, guard.scene ?? -1);
  if (!scene) throw new Error(`${guard.id}의 장면이 방 데이터에 없다`);
  return scene.entry;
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

describe('경비 몬스터(묶음 거)', () => {
  it('두 몬스터가 정리의 장면(#5, #7)에 있고 땅 위에 선다', () => {
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', AFTER_CUT);
    // 월드 질의는 물리 스텝이 한 번 돌아야 콜라이더를 잡는다(known-issues 32번)
    hold(sim, 1, () => undefined);
    for (const [guard, scene] of [[GUARD_1, 5], [GUARD_2, 7]] as const) {
      expect(arrivalState(GI_SECTION, scene + 1, FULL)?.guardsDown).toContain(guard.id);
      expect(arrivalState(GI_SECTION, scene, FULL)?.guardsDown).not.toContain(guard.id);
      const ground = sim.groundBelow(guard.x, guard.y - 0.05, 0.2);
      expect(ground).not.toBeNull();
    }
  });

  for (const guard of [GUARD_1, GUARD_2]) {
    it(`${guard.id}: 쓰러뜨리기 전에는 걸어서도, 대시와 대시 점프로도 지나가지 못한다`, () => {
      const sim = inFront(guard, 3);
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
      expect(sim.state.guardsDown).toEqual([]);
      expect(closest).toBeGreaterThan(0);
    });

    if (guard === GUARD_1)
      // PLAN 10절 8단계: #5에서는 몬스터 1을 쓰러뜨려야 #6(세로 통로)의 리프트로 가는 길이 열린다. 긴 발판 위는 위의 테스트가 보고,
      // 여기서는 밀려 떨어지거나 걸어 내려간 긴 발판 밑의 바닥에서 몬스터의 오른쪽 긴 발판(리프트가 서는 자리)으로 오를 길이 없는지 본다.
      // 큰 방 고리(#4에서 #7로)로 돌아가는 길은 사용자가 정한 이음이라 여기서 보지 않는다.
      it(`${guard.id}: 긴 발판 밑의 바닥에서는 뛰거나 대시 점프해도 몬스터 오른쪽의 긴 발판에 오르지 못한다`, () => {
        const right = guard.x + guard.width / 2;
        for (const start of [5300, 5900, 6600]) {
          const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', AFTER_CUT);
          sim.enterRoom(GI_SECTION, { x: m(start), y: m(738) - 0.5 });
          let highest = Infinity;
          hold(sim, Math.round(6 / FIXED_DT), (input, i) => {
            const beat = i % 50;
            input.moveX = i < Math.round(3 / FIXED_DT) ? 1 : -1;
            input.pressed.dash = beat === 0;
            input.pressed.jump = beat === 2 || beat === 25;
            input.held.jump = beat >= 2 && beat < 20;
            if (sim.tori.position.x > right) highest = Math.min(highest, sim.tori.position.y + sim.tori.standDistance);
          });
          expect({ start, onPlatform: highest <= LONG_PLATFORM.top + 0.05 }).toEqual({ start, onPlatform: false });
        }
      });

    it(`${guard.id}: 예고를 끌어내 피하고 쉬는 틈에 맨꼬리로 정한 횟수만큼 치면, 밀쳐 나지 않고 쓰러뜨려 길이 열린다`, () => {
      // 길이 열렸는지만 보려고 덫과 바위를 뺀 방에서 잰다
      const sim = inFront(guard, 2, AFTER_CUT, NO_HAZARDS);
      const { hits, shoves } = fight(sim, guard);
      expect({ hits, shoves, down: sim.state.guardsDown }).toEqual({ hits: guard.id === GUARD_1.id ? 6 : 3, shoves: 0, down: [guard.id] });
      expect(guardIn(sim, guard.id).blocking).toBe(false);
      // 꼬리 게이지는 맞힐 때마다 찬다(PLAN 6.2, 2026-12-15). 방어구에 튕긴 타는 세지 않는다
      expect(sim.state.gauge).toBeCloseTo(hits * DEFAULTS.tailGauge.bigGuard, 6);
      // 쓰러진 자리를 걸어서 지나간다
      hold(sim, Math.round(2.5 / FIXED_DT), (input) => {
        input.moveX = -guard.facing;
      });
      expect((sim.tori.position.x - guard.x) * -guard.facing).toBeGreaterThan(guard.width / 2 + 0.3);
    });
  }

  // known-issues 81번. 방어구를 뚫는 근접 강타 무기는 이 무기가 맞는 자리라 따로 본다(아래)
  for (const guard of [GUARD_1, GUARD_2])
    for (const weapon of [null, ...WEAPON_IDS].filter((kind) => !weaponStats(DEFAULTS, kind).piercesArmor)) {
      it(`${guard.id}: ${weapon ?? '맨꼬리'}로 다가가 공격만 연타하면 꼬리가 튕겨 체력이 그대로이고, 밀치기에 맞으면 밀려나며 길의 체력이 깎인다`, () => {
        // 덩굴을 끊는 무기는 날아간 표창이 밀친 뒤 쉬는 몬스터를 맞힐 수 있어서(sim/shuriken.ts), 꼬리만 보려고 표창을 끄고 잰다.
        // 표창을 켠 연타는 아래 "표창을 날려도" 테스트가 본다
        const sim = inFront(guard, 2, { ...AFTER_CUT, weapon }, NO_HAZARDS, {}, { throwStar: false });
        const tally = mash(sim, guard);
        expect(tally).toMatchObject({ hits: 0, shoves: 1, backs: 0 });
        expect(tally.blocks).toBeGreaterThan(0);
        expect(guardIn(sim, guard.id).health).toBe(guard.health);
        expect(sim.roadHealth).toBe(DEFAULTS.road.health - DEFAULTS.road.guardDamage);
        // 장면 입구로 돌아가지 않고 몬스터 앞에 남는다(known-issues 109번)
        const events: string[] = [];
        hold(sim, Math.round(2 / FIXED_DT), () => events.push(...sim.drainEvents()));
        expect(events).not.toContain('back-to-entry');
        // #7의 몬스터 앞 2.4m 남짓에 입구가 있다. 2026-12-14부터 꼬리가 짧아지지 않아 방어구에 튕기는 만큼 입구 쪽으로 1.9m까지 밀린다
        expect(Math.abs(sim.tori.position.x - entryOf(guard).x)).toBeGreaterThan(1.5);
        // 방어구를 끄면 연타가 들어간다
        if (weapon === null) expect(mash(inFront(guard, 2, AFTER_CUT, NO_HAZARDS, { armor: false }), guard).hits).toBeGreaterThan(0);
      });
    }

  // known-issues 83번과 109번. 밀치기가 입구로 돌려보내지 않으니 맞으면서 치는 대가는 길의 체력이다. 끝까지 연타하면 쓰러뜨리기는 하지만,
  // 예고를 보고 물러났다가 쉬는 틈에 치는 것보다 느리고 길의 체력을 두 칸 넘게 잃는다(2026-12-12 측정, 1은 연타 8.6~13.1초와 피하기 6.3~8.7초)
  for (const guard of [GUARD_1, GUARD_2])
    for (const weapon of [null, ...WEAPON_IDS].filter((kind) => !weaponStats(DEFAULTS, kind).piercesArmor)) {
      it(`${guard.id}: ${weapon ?? '맨꼬리'}로 끝까지 연타하면 피하고 치는 것보다 느리고 길의 체력을 두 칸 넘게 잃는다`, () => {
        const mashed = inFront(guard, 2, { ...AFTER_CUT, weapon }, NO_HAZARDS, {}, { throwStar: false });
        const input = createInputState();
        let mashSeconds = 0;
        for (let i = 0; i < Math.round(30 / FIXED_DT) && !mashed.state.guardsDown.includes(guard.id); i += 1) {
          const near = gap(mashed, guard) <= 0.75;
          input.moveX = near ? 0 : -guard.facing;
          input.pressed = createInputState().pressed;
          input.pressed.attack = near && i % 6 === 0;
          mashed.step(input);
          mashed.drainEvents();
          mashSeconds += FIXED_DT;
        }
        expect(mashed.state.guardsDown).toEqual([guard.id]);
        expect(mashed.roadHealth).toBeLessThanOrEqual(DEFAULTS.road.health - 2 * DEFAULTS.road.guardDamage);
        const fought = inFront(guard, 2, { ...AFTER_CUT, weapon }, NO_HAZARDS, {}, { throwStar: false });
        let fightSeconds = 0;
        fight(fought, guard, 40, () => {
          fightSeconds += FIXED_DT;
          return false;
        });
        expect(fought.state.guardsDown).toEqual([guard.id]);
        expect(mashSeconds).toBeGreaterThan(fightSeconds);
      });
    }

  // 2026-12-12 측정: 표창을 켜면 밀치기 직전에 날린 표창이 쉬는 몬스터를 한 번 맞히지만, 연타만으로는 쓰러뜨리기 전에 밀쳐 난다
  it('덩굴을 끊는 무기로 표창을 날려도 다가가 공격만 연타해서는 쓰러뜨리지 못하고 밀쳐 난다', () => {
    for (const guard of [GUARD_1, GUARD_2]) {
      const sim = inFront(guard, 2, { ...AFTER_CUT, weapon: 'cutter' }, NO_HAZARDS);
      const tally = mash(sim, guard);
      expect(tally).toMatchObject({ shoves: 1, backs: 0 });
      expect(tally.hits).toBeLessThanOrEqual(1);
      expect(sim.state.guardsDown).toEqual([]);
    }
  });

  it('근접 강타 무기는 방어구를 뚫어 연타가 튕기지 않고 들어가고, 2는 밀쳐 나지 않고 쓰러진다(weaponHeavy.piercesArmor를 끄면 튕긴다)', () => {
    for (const guard of [GUARD_1, GUARD_2]) {
      const sim = inFront(guard, 2, { ...AFTER_CUT, weapon: 'heavy' }, NO_HAZARDS);
      const tally = mash(sim, guard);
      expect(tally.blocks).toBe(0);
      expect(tally.hits).toBeGreaterThan(0);
      expect(guardIn(sim, guard.id).health).toBeLessThan(guard.health);
      if (guard === GUARD_2) {
        expect(tally.shoves).toBe(0);
        expect(sim.state.guardsDown).toEqual([guard.id]);
      }
    }
    const config = cloneConfig(DEFAULTS);
    config.weaponHeavy.piercesArmor = false;
    const sim = new Simulation(config, NO_HAZARDS, 'B', { ...AFTER_CUT, weapon: 'heavy' });
    sim.enterRoom(NO_HAZARDS, { x: frontOf(GUARD_2) + GUARD_2.facing * 2, y: GUARD_2.y - 0.5 });
    expect(mash(sim, GUARD_2)).toMatchObject({ hits: 0, shoves: 1, backs: 0 });
  });

  it('꼬리가 튕기면 토리가 몬스터 반대쪽으로 조금 밀려난다', () => {
    // 밀치기에 밀려난 거리가 섞이지 않게 예고를 길게 둔다
    const sim = inFront(GUARD_2, 0.5, AFTER_CUT, NO_HAZARDS, { windupSeconds: 3 });
    const tally = { hits: 0, blocks: 0, shoves: 0, backs: 0 };
    let start = 0;
    let blockedAt = -1;
    let farthest = 0;
    // 몬스터 쪽을 본 뒤 공격을 누르고, 튕긴 뒤로는 키를 놓고 0.4초 본다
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

  it('입구로 돌려보내기(guard.sendBack)를 켜면 밀치기에 맞아 입구로 돌아가고, 몬스터가 입은 피해는 남는다(guard.healOnReturn을 켜면 다시 꽉 찬다)', () => {
    for (const healOnReturn of [false, true]) {
      const sim = inFront(GUARD_2, 2, AFTER_CUT, NO_HAZARDS, { healOnReturn, sendBack: true });
      expect(fight(sim, GUARD_2, 10, () => guardIn(sim, GUARD_2.id).health < GUARD_2.health).hits).toBe(1);
      let left = guardIn(sim, GUARD_2.id).health;
      // 키를 놓고 서 있으면 쉬는 틈이 끝난 뒤 예고하고 밀친다. 그 전에 누른 2타가 쉬는 틈 안에 한 번 더 맞을 수 있어,
      // 밀쳐 나기 직전의 체력과 견준다
      const tally = { hits: 0, blocks: 0, shoves: 0, backs: 0 };
      for (let i = 0; i < Math.round(4 / FIXED_DT) && tally.backs === 0; i += 1) {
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
      const sim = inFront(guard, 0.5, AFTER_CUT, GI_SECTION);
      const events: string[] = [];
      hold(sim, Math.round(2 / FIXED_DT), () => events.push(...sim.drainEvents()));
      expect(events).toContain('guard-shove');
      expect(events).not.toContain('back-to-entry');
      expect(events).not.toContain('tori-hurt');
      expect(sim.tori.downed).toBe(false);
      expect(sim.duel).toBeNull();
      // 밀려난 뒤 몬스터 앞에 서 있다
      expect(gap(sim, guard)).toBeGreaterThan(0.8);
      expect(sim.tori.grounded).toBe(true);
      if (guard === GUARD_1) {
        expect(sim.tori.position.x).toBeGreaterThan(LONG_PLATFORM.left + 0.3);
        expect(sim.tori.position.y).toBeLessThan(LONG_PLATFORM.top);
      }
    }
  });

  it('밀치기는 예고(guard.windupSeconds)가 끝난 뒤에만 온다', () => {
    const sim = inFront(GUARD_2, 0.5, AFTER_CUT, GI_SECTION, { sendBack: false });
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

  it('무기를 달면 2를 더 빨리 쓰러뜨린다: 근접 강타 무기로 2번, 빠른 무기로 4번', () => {
    expect(fight(inFront(GUARD_2, 2, { ...AFTER_CUT, weapon: 'heavy' }, NO_HAZARDS), GUARD_2).hits).toBe(2);
    expect(fight(inFront(GUARD_2, 2, { ...AFTER_CUT, weapon: 'quick' }, NO_HAZARDS), GUARD_2).hits).toBe(4);
  });

  it('꼬리를 세 번 자른 뒤(밑동만 남아도) 무기를 달고 쳐서 쓰러뜨린다', () => {
    const sim = inFront(GUARD_2, 2, { rewinds: FULL, lights: 0, weapon: 'heavy' }, NO_HAZARDS);
    expect(fight(sim, GUARD_2).hits).toBe(2);
    expect(sim.state.guardsDown).toEqual([GUARD_2.id]);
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
    // 쉬는 틈에 친 타. 한 타를 다 맞히면 무기마다 정한 시간(weaponX.hitStop, 맨꼬리는 auto.hitStopSeconds)만큼 멈춘다
    const seconds: Record<string, number> = {};
    for (const weapon of [null, 'hidden', 'heavy', 'quick'] as const) {
      const sim = inFront(GUARD_2, 2, { ...AFTER_CUT, weapon }, NO_HAZARDS);
      fight(sim, GUARD_2, 10, () => guardIn(sim, GUARD_2.id).phase === 'recover');
      const steps = frozenAfter(sim, 'guard-hit', (i) => gap(sim, GUARD_2) <= 0.75 && i % 15 === 0);
      expect(steps).toBe(stopSteps(weaponStats(DEFAULTS, weapon).hitStop));
      seconds[weapon ?? 'bare'] = steps * FIXED_DT;
    }
    expect(seconds.heavy).toBeGreaterThan(seconds.hidden);
    expect(seconds.hidden).toBeGreaterThan(seconds.bare);
    expect(seconds.bare).toBeGreaterThan(seconds.quick);
    // 방어구에 튕긴 타
    const sim = inFront(GUARD_2, 0.5, AFTER_CUT, NO_HAZARDS);
    const blocked = stopSteps(hitStopSeconds * DEFAULTS.guard.blockStrength);
    expect(frozenAfter(sim, 'guard-block', (i) => i > 3 && i % 6 === 0)).toBe(blocked);
    expect(blocked).toBeLessThan(stopSteps(hitStopSeconds));
  });
});

describe('#4의 작은 경비 몬스터 셋(2026-12-08, 10절 6단계에서 큰 방 고리의 긴 판으로 옮김)', () => {
  /** 셋이 서는 긴 판(왼쪽 끝, 오른쪽 끝, 윗면의 피그마 px)과 뚜껑 밑의 겹친 판이 시작하는 x */
  const [left, right, top] = GI_LOOP.deck;
  const chuteLeft = GI_LOOP.chute[0][0];
  const small = GI_LOOP.guardX.map((_, i) => guardData(`scene-4-guard-${i + 1}`));
  /** 한 몬스터만 보는 테스트는 나머지 둘을 쓰러뜨린 것으로 둔다(셋이 0.9m씩 떨어져 한 줄로 서 있다) */
  const alone = (guard: GuardData): Partial<GameState> => ({ ...AFTER_CUT, guardsDown: small.filter(({ id }) => id !== guard.id).map(({ id }) => id) });

  it('셋이 긴 판 위에 한 줄로 서서 리프트에서 건너오는 쪽(왼쪽)을 본다. 방어구가 없고 장면 입구로 돌려보내지 않는다', () => {
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', AFTER_CUT);
    hold(sim, 1, () => undefined);
    for (const [i, guard] of small.entries()) {
      expect(guard.y).toBeCloseTo(m(top), 6);
      expect(sim.groundBelow(guard.x, guard.y - 0.05, 0.2)).not.toBeNull();
      // 몸이 판 안에 들고, 뚜껑 밑의 겹친 판 밑에는 서지 않는다
      expect(guard.x - guard.width / 2).toBeGreaterThanOrEqual(m(left));
      expect(guard.x + guard.width / 2).toBeLessThan(m(chuteLeft));
      expect(guard.facing).toBe(-1);
      // 첫째 앞에는 건너온 토리가 설 자리가 1.5m 넘게 남고, 사이는 0.8m 넘게 뜬다
      const before = i === 0 ? m(left) : small[i - 1].x + small[i - 1].width / 2;
      expect(frontOf(guard) - before).toBeGreaterThan(i === 0 ? 1.5 : 0.8);
      expect(guard).toMatchObject({ width: 0.72, height: 1.1, blockHeight: 1.1, health: 1, armor: false });
      expect(m(right)).toBeGreaterThan(guard.x);
      expect(guard.scene).toBeUndefined();
      expect(guardIn(sim, guard.id).armored(DEFAULTS)).toBe(false);
    }
    expect(guardIn(sim, GUARD_1.id).armored(DEFAULTS)).toBe(true);
    // 장면 건너뛰기로 #5부터 오면 #1의 몬스터는 쓰러뜨린 것으로 본다. 고리의 셋은 불을 얻은 뒤에 가는 길이라 #5에 올 때 쓰러뜨리지 않았을 수 있고,
    // 그림 오른쪽 바깥(검은 자리)에 선 둘은 어느 장면에도 들지 않는다(rooms/scenes.ts의 sceneAt)
    expect(arrivalState(GI_SECTION, 5, FULL)?.guardsDown).toContain('scene-1-guard');
    expect(arrivalState(GI_SECTION, 4, FULL)?.guardsDown).toEqual(['scene-1-guard']);
  });

  for (const guard of small) {
    it(`${guard.id}: 1.45m 앞에 서 있으면 밀치기가 닿지 않고, 한 걸음 들어가 서 있으면 밀려나도 판에서 떨어지지 않는다`, () => {
      const edge = inFront(guard, 1.45, alone(guard), NO_HAZARDS);
      const calm = { hits: 0, blocks: 0, shoves: 0, backs: 0 };
      hold(edge, Math.round(5 / FIXED_DT), () => count(edge, calm));
      expect(calm).toEqual({ hits: 0, blocks: 0, shoves: 0, backs: 0 });
      expect(edge.tori.position.y).toBeLessThan(guard.y);
      const near = inFront(guard, 0.9, alone(guard), NO_HAZARDS);
      const tally = { hits: 0, blocks: 0, shoves: 0, backs: 0 };
      hold(near, Math.round(3 / FIXED_DT), () => count(near, tally));
      // 0.6m 밀려나 밀치기가 닿지 않는 자리에 선다. 판에서 떨어지지 않고, 장면 입구로 돌아가지도 않는다(guard.sendBack이 켜져 있어도 장면 번호가 없다)
      expect(tally).toEqual({ hits: 0, blocks: 0, shoves: 1, backs: 0 });
      expect(gap(near, guard)).toBeGreaterThan(DEFAULTS.guard.shoveReach + 0.1);
      expect(near.tori.position.y).toBeLessThan(guard.y);
      expect(near.state.guardsDown).not.toContain(guard.id);
    });

    it(`${guard.id}: 다가가 맨꼬리로 한 번 치면 밀치기 전에 쓰러진다`, () => {
      const sim = inFront(guard, 1.45, alone(guard), NO_HAZARDS);
      expect(mash(sim, guard, 3)).toEqual({ hits: 1, blocks: 0, shoves: 0, backs: 0 });
      expect(sim.state.guardsDown).toContain(guard.id);
      expect(guardIn(sim, guard.id).blocking).toBe(false);
    });
  }
});

describe('무기(묶음 거)', () => {
  const weaponAt = (kind: WeaponId) => {
    const weapon = GI_SECTION.weapons?.find((each) => each.kind === kind);
    if (!weapon) throw new Error(`${kind}가 방 데이터에 없다`);
    return weapon;
  };

  it('무기 셋이 정리의 장면(#4, #5, #9)에 하나씩 있고 땅 위에 놓인다. #7의 빠른 무기는 2026-12-08에 뺐다', () => {
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', AFTER_CUT);
    hold(sim, 1, () => undefined);
    const kinds = (GI_SECTION.weapons ?? []).map(({ kind }) => kind);
    expect(kinds).toEqual(['hidden', 'heavy', 'cutter']);
    const scenes = kinds.map((kind) => {
      const { x, y } = weaponAt(kind);
      expect(sim.groundBelow(x, y - 0.05, 0.2)).not.toBeNull();
      return [4, 5, 6, 7, 8, 9, 10].find((scene) => arrivalState(GI_SECTION, scene + 1, FULL)?.weapon === kind);
    });
    expect(scenes).toEqual([4, 5, 9]);
    // #8의 첫 전투에는 근접 강타 무기를 달고 간다
    expect(arrivalState(GI_SECTION, 8, FULL)?.weapon).toBe('heavy');
    // #6에 오면 근접 강타 무기를 달고, 숨은 무기는 근접 강타 무기의 자리에 놓고 왔다
    const heavy = weaponAt('heavy');
    expect(arrivalState(GI_SECTION, 6, FULL)).toMatchObject({ weapon: 'heavy', weaponSpots: { hidden: { room: 5, x: heavy.x, y: heavy.y } } });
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

  it('무기 앞에서 E를 누르면 달고, 달고 있던 것이 그 자리에 놓인다. 놓인 것을 다시 집으면 바꿔 단다', () => {
    const heavy = weaponAt('heavy');
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', { ...AFTER_CUT, weapon: 'hidden' });
    sim.enterRoom(GI_SECTION, { x: heavy.x - 0.3, y: heavy.y - 0.5 });
    hold(sim, 30, () => undefined);
    expect(sim.nearWeapon?.kind).toBe('heavy');
    hold(sim, 2, (input, i) => (input.pressed.interact = i === 0));
    expect(sim.state.weapon).toBe('heavy');
    expect(sim.tori.weapon.id).toBe('heavy');
    expect(groundWeapons(GI_SECTION, sim.state)).toContainEqual({ kind: 'hidden', x: heavy.x, y: heavy.y });
    expect(groundWeapons(GI_SECTION, sim.state).map(({ kind }) => kind)).not.toContain('heavy');
    hold(sim, 2, (input, i) => (input.pressed.interact = i === 0));
    expect(sim.state.weapon).toBe('hidden');
    expect(groundWeapons(GI_SECTION, sim.state)).toContainEqual({ kind: 'heavy', x: heavy.x, y: heavy.y });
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

  it('회귀하면 저장한 때의 무기를 달고 있고, 저장한 뒤에 얻은 무기와 쓰러뜨린 몬스터는 처음 자리로 돌아온다', () => {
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
    expect(sim.state.weapon).toBe('heavy');
    expect(sim.tori.weapon.id).toBe('heavy');
    expect(groundWeapons(room, sim.state)).toContainEqual({ kind: 'quick', x: quick.x, y: quick.y });
    expect(sim.state.guardsDown).not.toContain(GUARD_2.id);
    expect(sim.guards.list.map(({ data }) => data.id)).toContain(GUARD_2.id);
  });
});
