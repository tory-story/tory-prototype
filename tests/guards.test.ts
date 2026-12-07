import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { WEAPON_IDS, weaponStats } from '../src/config/weapons';
import type { WeaponId } from '../src/config/weapons';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { GuardData, RoomData } from '../src/rooms/rooms';
import { arrivalState } from '../src/rooms/scenes';
import type { Guard } from '../src/sim/guards';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { hitSegments } from '../src/sim/strike';
import { Simulation } from '../src/sim/simulation';
import { AutoTail } from '../src/tori/controllers/autoTail';
import { groundWeapons } from '../src/sim/weapons';
import type { GameState } from '../src/state/gameState';

beforeAll(() => initPhysics());

/** 경비 몬스터 둘과 무기 넷(PLAN 10절 묶음 거). 좌표는 피그마 px을 150으로 나눈 미터다. */
const m = (px: number): number => px / 150;
const FULL = DEFAULTS.tail.sections;
/** 첫 절단을 겪고 대시가 열린 상태(#3부터) */
const AFTER_CUT: Partial<GameState> = { rewinds: 1, sectionsLeft: FULL - 1 };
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

/** 몬스터 앞 distance(m)에 선 토리. 몸통 중심이 땅 위 0.5m다. */
function inFront(guard: GuardData, distance: number, initial: Partial<GameState> = AFTER_CUT, room: RoomData = GI_SECTION): Simulation {
  const sim = new Simulation(cloneConfig(DEFAULTS), room, 'B', initial);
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

/**
 * 몬스터를 친다. 몸통 중심이 앞면에서 reach보다 멀면 다가가고, 가까우면 서서 0.25초마다 공격을 누른다(1타와 2타가 이어진다).
 * 밀쳐 나면 다시 다가간다. 쓰러지거나, stop이 참이 되거나, seconds가 지나면 멈춘다. 맞힌 횟수를 준다.
 */
function fight(sim: Simulation, guard: GuardData, seconds = 40, stop: () => boolean = () => false, reach = 0.75): number {
  const input = createInputState();
  let hits = 0;
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
    const near = gap(sim, guard) <= reach;
    input.moveX = near ? 0 : -guard.facing;
    input.pressed.attack = near && i % 15 === 0;
    sim.step(input);
    hits += sim.drainEvents().filter((event) => event === 'guard-hit').length;
    if (sim.state.guardsDown.includes(guard.id) || stop()) break;
  }
  return hits;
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

    it(`${guard.id}: 맨꼬리로 정한 횟수만큼 치면 쓰러지고 길이 열린다`, () => {
      // 2의 뒤(왼쪽)에는 #7의 덩굴 덫이 깔려 있어(묶음 너) 걸어 지나가면 묶인다. 길이 열렸는지만 보려고 덫과 바위를 뺀 방에서 잰다.
      const sim = inFront(guard, 2, AFTER_CUT, { ...GI_SECTION, traps: [], boulders: [] });
      const hits = fight(sim, guard);
      expect({ hits, down: sim.state.guardsDown }).toEqual({ hits: guard.id === GUARD_1.id ? 6 : 3, down: [guard.id] });
      expect(guardIn(sim, guard.id).blocking).toBe(false);
      // 쓰러진 자리를 걸어서 지나간다
      hold(sim, Math.round(2.5 / FIXED_DT), (input) => {
        input.moveX = -guard.facing;
      });
      expect((sim.tori.position.x - guard.x) * -guard.facing).toBeGreaterThan(guard.width / 2 + 0.3);
    });
  }

  it('몬스터에게 밀려나도 쓰러지지 않고 체력도 깎이지 않으며, 1은 긴 발판에서 떨어뜨리지 않는다', () => {
    for (const guard of [GUARD_1, GUARD_2]) {
      const sim = inFront(guard, 0.5);
      const events: string[] = [];
      hold(sim, Math.round(2 / FIXED_DT), () => events.push(...sim.drainEvents()));
      expect(events).toContain('guard-shove');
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
    const sim = inFront(GUARD_2, 0.5);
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
    expect(fight(inFront(GUARD_2, 2, { ...AFTER_CUT, weapon: 'heavy' }), GUARD_2)).toBe(2);
    expect(fight(inFront(GUARD_2, 2, { ...AFTER_CUT, weapon: 'quick' }), GUARD_2)).toBe(4);
  });

  it('꼬리를 세 번 자른 뒤(밑동만 남아도) 무기를 달고 쳐서 쓰러뜨린다', () => {
    const sim = inFront(GUARD_2, 2, { rewinds: FULL, sectionsLeft: 0, weapon: 'heavy' });
    expect(fight(sim, GUARD_2)).toBe(2);
    expect(sim.state.guardsDown).toEqual([GUARD_2.id]);
  });
});

describe('무기(묶음 거)', () => {
  const weaponAt = (kind: WeaponId) => {
    const weapon = GI_SECTION.weapons?.find((each) => each.kind === kind);
    if (!weapon) throw new Error(`${kind}가 방 데이터에 없다`);
    return weapon;
  };

  it('무기 넷이 정리의 장면(#4, #5, #7, #9)에 하나씩 있고 땅 위에 놓인다', () => {
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', AFTER_CUT);
    hold(sim, 1, () => undefined);
    const scenes = WEAPON_IDS.map((kind) => {
      const { x, y } = weaponAt(kind);
      expect(sim.groundBelow(x, y - 0.05, 0.2)).not.toBeNull();
      return [4, 5, 6, 7, 8, 9, 10].find((scene) => arrivalState(GI_SECTION, scene + 1, FULL)?.weapon === kind);
    });
    expect(scenes).toEqual([4, 5, 7, 9]);
    // #6에 오면 근접 강타 무기를 달고, 숨은 무기는 근접 강타 무기의 자리에 놓고 왔다
    const heavy = weaponAt('heavy');
    expect(arrivalState(GI_SECTION, 6, FULL)).toMatchObject({ weapon: 'heavy', weaponSpots: { hidden: { room: 5, x: heavy.x, y: heavy.y } } });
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
      quick: [0.8, 0.3, 1.3],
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
    // 동작 길이: 공격을 한 번 눌러 동작이 끝날 때까지의 시간이 빠르기 배율로 나눈 값이다
    const duration = (weapon: WeaponId | null): number => {
      const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', { ...AFTER_CUT, weapon });
      sim.enterRoom(GI_SECTION, { x: m(5400), y: m(738) - 0.5 });
      hold(sim, 30, () => undefined);
      let steps = 0;
      hold(sim, 120, (input, i) => {
        input.pressed.attack = i === 0;
        if (i > 0 && (sim.controller as AutoTail).move !== null) steps = i;
      });
      return steps * FIXED_DT;
    };
    const bare = duration(null);
    expect(bare).toBeGreaterThan(0.5);
    for (const kind of ['heavy', 'quick'] as const) {
      expect(duration(kind)).toBeCloseTo(bare / weaponStats(config, kind).speed, 1);
    }
    // 피해: 경비 몬스터의 체력이 한 번에 피해 배율만큼 준다
    for (const kind of WEAPON_IDS) {
      const sim = inFront(GUARD_1, 2, { ...AFTER_CUT, weapon: kind });
      const guard = guardIn(sim, GUARD_1.id);
      expect(fight(sim, GUARD_1, 10, () => guard.health < GUARD_1.health)).toBe(1);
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
    const quick = weaponAt('quick');
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B');
    expect(sim.skipToScene(7)).toBe(true);
    expect(sim.state.weapon).toBe('heavy');
    // #7을 지나 빠른 무기를 집고 2를 쓰러뜨린 것으로 둔다
    sim.state.guardsDown.push(GUARD_2.id);
    sim.enterRoom(GI_SECTION, { x: quick.x + 0.3, y: quick.y - 0.5 });
    hold(sim, 30, () => undefined);
    hold(sim, 2, (input, i) => (input.pressed.interact = i === 0));
    expect(sim.state.weapon).toBe('quick');
    expect(sim.cutTail()).toBe(true);
    hold(sim, Math.round((DEFAULTS.cut.rewindSeconds + 0.2) / FIXED_DT), () => undefined);
    expect(sim.rewinding).toBe(false);
    expect(sim.state.weapon).toBe('heavy');
    expect(sim.tori.weapon.id).toBe('heavy');
    expect(groundWeapons(GI_SECTION, sim.state)).toContainEqual({ kind: 'quick', x: quick.x, y: quick.y });
    expect(sim.state.guardsDown).not.toContain(GUARD_2.id);
    expect(sim.guards.list.map(({ data }) => data.id)).toContain(GUARD_2.id);
  });
});
