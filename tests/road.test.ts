import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import { EARLY_ENDINGS } from '../src/config/dialogue';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { GuardData, RoomData } from '../src/rooms/rooms';
import { findScene } from '../src/rooms/scenes';
import { crisisStage } from '../src/sim/crisis';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { SimEvent } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';

beforeAll(() => initPhysics());

/**
 * 길의 체력과 위기 단계(PLAN 2.3, 2026-12-08). 경비 몬스터의 밀치기와 구르는 바위에 맞으면 한 칸씩 깎이고, 다 깎이면 쓰러져
 * 심판이 세는 동안 E 연타로 꼬리를 잘라 회귀하거나, 자르지 않고 탈락한다(빠른 엔딩).
 */
const FULL = DEFAULTS.tail.sections;
const HEALTH = DEFAULTS.road.health;
/** 첫 절단을 겪고 #2의 입구에서 저장한 상태 */
const AFTER_CUT: Partial<GameState> = { rewinds: 1, lights: FULL - 1, checkpoints: [2] };
/** 덫과 바위를 뺀 방. 고리의 몬스터가 앞의 몬스터를 기다리지 않고(after) 처음부터 토리를 알아보게 한다 */
const NO_HAZARDS: RoomData = { ...GI_SECTION, traps: [], boulders: [], guards: GI_SECTION.guards?.map((guard) => ({ ...guard, after: undefined })) };
const SMALL = guardData('scene-4-guard-1');
const BIG = guardData('scene-7-guard');
const COUNT_SECONDS = DEFAULTS.duel.countTo * DEFAULTS.duel.countSeconds;

function guardData(id: string): GuardData {
  const guard = GI_SECTION.guards?.find((each) => each.id === id);
  if (!guard) throw new Error(`${id}가 방 데이터에 없다`);
  return guard;
}

const frontOf = ({ x, width, facing }: GuardData): number => x + (facing * width) / 2;

/** 몬스터 앞 distance(m)에 선 토리. road와 guards는 config의 road와 guard에서 바꿀 값이다. */
function inFront(
  guard: GuardData,
  distance: number,
  initial: Partial<GameState> = AFTER_CUT,
  road: Partial<GameConfig['road']> = {},
  guards: Partial<GameConfig['guard']> = {},
): Simulation {
  const config = cloneConfig(DEFAULTS);
  Object.assign(config.road, road);
  Object.assign(config.guard, guards);
  const sim = new Simulation(config, NO_HAZARDS, 'B', initial);
  sim.enterRoom(NO_HAZARDS, { x: frontOf(guard) + guard.facing * distance, y: guard.y - 0.5 });
  return sim;
}

/** until이 참이 될 때까지 진행하며 일어난 일을 모은다. seconds 안에 되지 않으면 거기서 멈춘다. */
function run(sim: Simulation, seconds: number, set: (input: InputState, i: number) => void = () => undefined, until: () => boolean = () => false): SimEvent[] {
  const input = createInputState();
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
    input.pressed = createInputState().pressed;
    set(input, i);
    sim.step(input);
    events.push(...sim.drainEvents());
    if (until()) break;
  }
  return events;
}

const tally = (events: readonly SimEvent[], name: SimEvent): number => events.filter((event) => event === name).length;

/** E를 누른 채로 두고(PLAN 6.4의 꾹 누르기), 0.1초마다 누른 순간도 넣는다 */
const mashE = (input: InputState, i: number): void => {
  input.held.interact = true;
  input.pressed.interact = i % 6 === 0;
};

describe('길의 체력(2026-12-08)', () => {
  it('처음에는 꽉 차 있고, 경비 몬스터의 밀치기에 맞으면 밀려나며 한 칸 깎인다. 입구로 돌려보내기(guard.sendBack)를 켜도 깎인 채다', () => {
    for (const sendBack of [false, true]) {
      // #7의 입구(저장 지점)를 이미 지나온 상태다. 지나지 않았으면 입구로 돌아가며 저장해 다시 꽉 찬다
      const sim = inFront(BIG, 0.9, { ...AFTER_CUT, checkpoints: [2, 7] }, {}, { sendBack });
      expect(sim.roadHealth).toBe(HEALTH);
      const events = run(sim, 4);
      expect(tally(events, 'guard-shove')).toBe(1);
      expect(tally(events, 'road-hurt')).toBe(1);
      expect(tally(events, 'back-to-entry')).toBe(sendBack ? 1 : 0);
      expect(sim.roadHealth).toBe(HEALTH - 1);
      expect(sim.hazards.collapsed).toBe(false);
      expect(sim.eliminated).toBe(false);
    }
  });

  it('작은 경비 몬스터에게 걸어 들어가기만 하면 여덟 번째 밀치기에 쓰러진다. 쓰러지면 움직이지 못하고 심판이 센다', () => {
    const sim = inFront(SMALL, 1.45);
    const events = run(sim, 40, (input) => (input.moveX = -SMALL.facing), () => sim.hazards.collapsed);
    expect(tally(events, 'guard-shove')).toBe(HEALTH);
    expect(tally(events, 'road-hurt')).toBe(HEALTH);
    expect(tally(events, 'down')).toBe(1);
    expect(tally(events, 'back-to-entry')).toBe(0);
    expect(sim.roadHealth).toBe(0);
    expect(sim.tori.downed).toBe(true);
    expect(sim.hazards.mashing).toBe(true);
    expect(sim.hazards.count).toBe(1);
    // 밀려나던 몸이 멎은 뒤에는 방향 키를 눌러도 나아가지 못한다
    run(sim, 1);
    const before = sim.tori.position.x;
    run(sim, 1, (input) => (input.moveX = -SMALL.facing));
    expect(Math.abs(sim.tori.position.x - before)).toBeLessThan(0.05);
    expect(sim.hazards.count).toBeGreaterThan(1);
  });

  it('쓰러진 채 E를 연타하면 꼬리를 잘라 마지막 저장 지점으로 회귀하고, 길의 체력이 다시 꽉 찬다', () => {
    const sim = inFront(SMALL, 0.9);
    sim.roadHealth = 1;
    run(sim, 5, undefined, () => sim.hazards.collapsed);
    expect(sim.hazards.collapsed).toBe(true);
    const events = run(sim, COUNT_SECONDS, mashE, () => sim.rewinding);
    expect(events).toContain('cut');
    expect(sim.eliminated).toBe(false);
    const after = run(sim, DEFAULTS.cut.rewindSeconds + 0.5, undefined, () => !sim.rewinding);
    expect(after).toContain('rewind');
    expect(sim.state).toMatchObject({ rewinds: 2, lights: FULL - 2 });
    expect(sim.roadHealth).toBe(HEALTH);
    expect(sim.hazards.collapsed).toBe(false);
    expect(sim.tori.downed).toBe(false);
    // #2의 입구(마지막 저장 지점)에 선다
    const entry = findScene(GI_SECTION, 2)!.entry;
    expect(Math.abs(sim.tori.position.x - entry.x)).toBeLessThan(0.5);
  });

  it('쓰러진 채 심판이 다 세도록 자르지 않으면 탈락한다. 자를 가시가 없으면 연타해도 탈락한다', () => {
    const idle = inFront(SMALL, 0.9);
    idle.roadHealth = 1;
    run(idle, 5, undefined, () => idle.hazards.collapsed);
    run(idle, COUNT_SECONDS - 0.5);
    expect(idle.eliminated).toBe(false);
    expect(idle.eliminatedOn).toBeNull();
    run(idle, 1);
    expect(idle.eliminated).toBe(true);
    // 길에서 탈락하면 기획 담당이 적은 병원 엔딩의 글이 뜬다(config/dialogue.ts의 EARLY_ENDINGS.road)
    expect(idle.eliminatedOn).toBe('road');
    // 글은 줄이 꺾일 자리에서 나눠 적었고, 이어 붙이면 기획 담당이 2026-12-08에 적은 글자 그대로다
    expect(EARLY_ENDINGS.road.title).toBe('game over');
    expect(EARLY_ENDINGS.road.story.join(' ')).toBe(
      '토리는 중상을 입었지만, 그 뒤로 빠르게 회복되었고 비록 부상 때문에 드라코 게임은 참전하지 못하여 날개는 얻지 못했지만 지금 삶에 충분히 만족하고 행복을 느끼며 남은 생을 보냈다',
    );
    expect(EARLY_ENDINGS.road.note.join(' ')).toBe(
      "우린 매번 더 나은 선택을 할걸.. 하고 과거를 후회합니다. 하지만 지금도 충분히 괜찮은 삶이고, 여러분이 살고 있는 ‘지금'에 충실하세요!!",
    );
    // 첫 전투에서 탈락했을 때의 글은 정리에 없어 개발 쪽에서 채웠다. 자리표시가 화면에 뜨지 않는지만 본다
    expect(EARLY_ENDINGS.duel.story.join(' ')).not.toMatch(/글 \d/);
    expect(EARLY_ENDINGS.duel.note).toEqual(EARLY_ENDINGS.road.note);
    expect(idle.hazards.count).toBeNull();
    expect(idle.hazards.mashing).toBe(false);

    const spent = inFront(SMALL, 0.9, { rewinds: FULL, lights: 0, checkpoints: [2] });
    spent.roadHealth = 1;
    run(spent, 5, undefined, () => spent.hazards.collapsed);
    const events = run(spent, COUNT_SECONDS + 0.5, mashE);
    expect(events).not.toContain('cut');
    expect(spent.eliminated).toBe(true);
  });

  it('켜진 불빛이 남아도 꼬리 게이지가 덜 찬 채 쓰러지면 E를 눌러도 자르지 못하고 탈락한다(PLAN 6.2, 2026-12-15)', () => {
    const half = inFront(SMALL, 0.9, { ...AFTER_CUT, gauge: 0.5 });
    half.roadHealth = 1;
    run(half, 5, undefined, () => half.hazards.collapsed);
    expect(half.hazards.collapsed).toBe(true);
    const events = run(half, COUNT_SECONDS + 0.5, mashE);
    expect(events).not.toContain('cut');
    expect(half.eliminatedOn).toBe('road');
    expect(half.state).toMatchObject({ rewinds: 1, lights: FULL - 1 });
  });

  it('road.cutWhenDown을 끄면 쓰러지자마자 탈락한다', () => {
    const sim = inFront(SMALL, 0.9, AFTER_CUT, { cutWhenDown: false });
    sim.roadHealth = 1;
    run(sim, 5, undefined, () => sim.hazards.collapsed);
    expect(sim.hazards.collapsed).toBe(true);
    expect(sim.eliminated).toBe(true);
    expect(sim.hazards.count).toBeNull();
  });

  it('큰 경비 몬스터의 밀치기에 마지막 칸이 깎이면 입구로 돌려보내기(guard.sendBack)를 켜도 돌아가지 않고 그 자리에 쓰러진다', () => {
    const sim = inFront(BIG, 0.9, AFTER_CUT, {}, { sendBack: true });
    sim.roadHealth = 1;
    const events = run(sim, 5, undefined, () => sim.hazards.collapsed);
    expect(sim.hazards.collapsed).toBe(true);
    expect(sim.hazards.returnScene).toBeNull();
    events.push(...run(sim, 2));
    expect(tally(events, 'back-to-entry')).toBe(0);
  });

  it('road.health를 0으로 두면 길에 체력이 없어, 맞아도 깎이지 않고 쓰러지지 않는다', () => {
    const sim = inFront(SMALL, 1.45, AFTER_CUT, { health: 0 });
    const events = run(sim, 30, (input) => (input.moveX = -SMALL.facing));
    expect(tally(events, 'guard-shove')).toBeGreaterThan(HEALTH);
    expect(tally(events, 'road-hurt')).toBe(0);
    expect(sim.hazards.collapsed).toBe(false);
    expect(sim.danger).toBe(0);
  });

  it('회귀한 뒤 #2의 바위에 맞으면 체력의 30%가 깎이고 덫 앞의 안전한 자리에 다시 선다(새 계획 6.1). 남은 체력이 그보다 적으면 돌아가지 않고 쓰러진다', () => {
    const entry = findScene(GI_SECTION, 2)!.entry;
    const walkIn = (health: number): { sim: Simulation; events: SimEvent[] } => {
      const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', AFTER_CUT);
      sim.enterRoom(GI_SECTION, { x: entry.x, y: entry.y - 0.5 });
      sim.roadHealth = health;
      // 오른쪽 키만 누르고 걸어 덫에 묶이고 바위에 맞는다
      const events = run(sim, 30, (input) => (input.moveX = 1), () => sim.hazards.returnScene !== null || sim.hazards.collapsed);
      events.push(...run(sim, 2));
      return { sim, events };
    };
    const hit = walkIn(HEALTH);
    expect(tally(hit.events, 'boulder-hit')).toBe(1);
    expect(tally(hit.events, 'road-hurt')).toBe(1);
    expect(tally(hit.events, 'respawn')).toBe(1);
    expect(tally(hit.events, 'back-to-entry')).toBe(0);
    expect(hit.sim.roadHealth).toBeCloseTo(HEALTH * 0.7);
    expect(hit.sim.state).toMatchObject({ rewinds: 1, lights: FULL - 1 });

    const last = walkIn(1);
    expect(tally(last.events, 'boulder-hit')).toBe(1);
    expect(tally(last.events, 'down')).toBe(1);
    expect(tally(last.events, 'respawn')).toBe(0);
    expect(tally(last.events, 'back-to-entry')).toBe(0);
    expect(last.sim.hazards.collapsed).toBe(true);
    expect(last.sim.hazards.count).not.toBeNull();
  });

  it('road.boulderDamageShare를 1로 올리고 cutWhenDown을 끄면 회귀한 뒤 바위에 다시 맞자마자 탈락한다(기획 담당의 글대로)', () => {
    const entry = findScene(GI_SECTION, 2)!.entry;
    const config = cloneConfig(DEFAULTS);
    Object.assign(config.road, { boulderDamageShare: 1, cutWhenDown: false });
    const sim = new Simulation(config, GI_SECTION, 'B', AFTER_CUT);
    sim.enterRoom(GI_SECTION, { x: entry.x, y: entry.y - 0.5 });
    run(sim, 30, (input) => (input.moveX = 1), () => sim.eliminated);
    expect(sim.eliminated).toBe(true);
  });

  it('저장 지점을 처음 지나면 다시 꽉 찬다', () => {
    const save = findScene(GI_SECTION, 7)?.save;
    if (!save) throw new Error('#7의 저장 지점이 없다');
    const sim = new Simulation(cloneConfig(DEFAULTS), NO_HAZARDS, 'B', AFTER_CUT);
    sim.enterRoom(NO_HAZARDS, { x: save.x + save.width / 2, y: save.y + 4 - 0.5 });
    sim.roadHealth = 3;
    run(sim, 0.2);
    expect(sim.state.checkpoints).toEqual([2, 7]);
    expect(sim.roadHealth).toBe(HEALTH);
    // 이미 지난 저장 지점에 다시 서 있어도 차지 않는다
    sim.roadHealth = 3;
    run(sim, 0.2);
    expect(sim.roadHealth).toBe(3);
  });
});

describe('위기 단계(PLAN 2.3)', () => {
  it('비율이 첫 값 아래면 1, 둘째 값 아래면 2다. 딱 그 값이면 아직 아니다', () => {
    expect([1, 0.5, 0.49, 0.25, 0.24, 0].map((ratio) => crisisStage(ratio, 0.5, 0.25))).toEqual([0, 0, 1, 1, 2, 2]);
  });

  it('길에서는 길의 체력으로 정한다: 8칸 가운데 2칸부터 1단계, 1칸부터 2단계다(거의 다 깎였을 때만, PLAN 6.3). 끄면 늘 0이다', () => {
    const sim = inFront(SMALL, 1.45);
    const stages = [8, 5, 4, 3, 2, 1, 0].map((health) => {
      sim.roadHealth = health;
      return sim.danger;
    });
    expect(stages).toEqual([0, 0, 0, 0, 1, 2, 2]);
    const config = cloneConfig(DEFAULTS);
    config.crisis.enabled = false;
    const off = new Simulation(config, NO_HAZARDS, 'B', AFTER_CUT);
    off.roadHealth = 1;
    expect(off.danger).toBe(0);
  });
});
