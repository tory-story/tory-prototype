import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import { hostOf, laidOutWeapons } from '../src/sim/weapons';
import { Duelist } from './duelist';
import { ARRIVED, AT_10, BOSS, fighting, pilot } from './bossRun';

beforeAll(() => initPhysics());

/**
 * 보스전에 가져갈 무기 고르기(2026-12-15 팀 회의, 새 계획 8.2의 #10). 경기 진행자에게 말을 걸면 지닌 무기를 윗단에 내려놓고,
 * 둘을 E로 골라 집으면 문이 열린다. 보스전이 시작되면 고른 둘이 위에서 떨어져 꼬리에 붙고, 바꾸기 키로 둘 사이를 바꾼다.
 */
const HOST = hostOf(GI_SECTION)!;
const ALL = ['hidden', 'heavy', 'cutter'];
/** #10 입구에 온 상태에서 진행자에게 아직 말을 걸지 않았다 */
const BEFORE_HOST = { ...ARRIVED, talkedTo: ['scene-4-boss'], weaponsHeld: ALL, weapon: 'cutter' };

function atHost(held = ALL): Duelist {
  const run = new Duelist('B', { ...GI_SECTION, spawn: { x: HOST.x - 0.6, y: HOST.y - 0.5 } }, {}, { ...BEFORE_HOST, weaponsHeld: held });
  run.seconds(0.3);
  return run;
}

/** 진행자에게 말을 걸고 대사를 닫는다 */
function greet(run: Duelist): Duelist {
  run.pressE();
  expect(run.sim.dialogue).not.toBeNull();
  return run.closeLines();
}

/** 내려놓은 무기 앞으로 옮겨 E로 집는다 */
function pick(run: Duelist, kind: string): void {
  const item = laidOutWeapons(run.sim.roomData, run.sim.state, DEFAULTS).find((each) => each.kind === kind);
  if (!item) throw new Error(`${kind}가 놓여 있지 않다`);
  run.sim.enterRoom(run.sim.roomData, { x: item.x, y: item.y - 0.5 });
  run.seconds(0.3);
  expect(run.sim.nearWeapon?.kind).toBe(kind);
  run.pressE();
}

describe('보스전에 가져갈 무기 고르기', () => {
  it('진행자에게 말을 걸면 지닌 셋을 내려놓아 맨꼬리가 되고, 둘을 고를 때까지 문이 닫혀 있다', () => {
    const run = greet(atHost());
    expect(run.sim.state.weapon).toBeNull();
    expect(run.sim.tori.weapon.id).toBeNull();
    expect(laidOutWeapons(run.sim.roomData, run.sim.state, DEFAULTS).map(({ kind }) => kind)).toEqual(ALL);
    const door = run.sim.talkers.find(({ id }) => id === HOST.id)!;
    expect(door.doorClosed).toBe(true);
    // 내려놓은 동안에는 바꾸기 키가 듣지 않고 키 그림도 뜨지 않는다
    expect(run.sim.canSwap).toBe(false);
    run.input.pressed.swap = true;
    run.seconds(0.1);
    expect(run.sim.state.weapon).toBeNull();
    pick(run, 'heavy');
    expect(run.sim.state.bossPicks).toEqual(['heavy']);
    expect(run.sim.talkers.find(({ id }) => id === HOST.id)!.doorClosed).toBe(true);
    pick(run, 'cutter');
    expect(run.sim.state.bossPicks).toEqual(['heavy', 'cutter']);
    expect(run.sim.talkers.find(({ id }) => id === HOST.id)!.doorClosed).toBe(false);
    // 다 고르면 늘어놓은 무기가 사라진다
    expect(laidOutWeapons(run.sim.roomData, run.sim.state, DEFAULTS)).toEqual([]);
  });

  it('지닌 무기가 둘 이하이면 고르지 않고 모두 가져가며 문이 바로 열린다', () => {
    const run = greet(atHost(['hidden', 'cutter']));
    expect(run.sim.state.bossPicks).toEqual(['hidden', 'cutter']);
    expect(run.sim.talkers.find(({ id }) => id === HOST.id)!.doorClosed).toBe(false);
  });

  it('보스전이 시작되면 고른 둘이 떨어져 붙고, 바꾸기 키로 둘 사이만 바꾼다', () => {
    const room = { ...GI_SECTION, duels: [BOSS], spawn: { x: BOSS.startX + 0.5, y: BOSS.floorY - 0.5 } };
    const run = new Duelist('B', room, {}, { ...ARRIVED, weaponsHeld: ALL, weapon: null, bossPicks: ['hidden', 'heavy'] });
    run.seconds(DEFAULTS.duel.startSeconds / 2);
    run.closeIntro().until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
    // 떨어지는 동안은 맨꼬리이고 바꿀 수 없다
    expect(run.sim.droppingWeapons.length + (run.sim.state.weapon === null ? 0 : 1)).toBeGreaterThan(0);
    run.until(() => run.sim.state.weapon !== null, DEFAULTS.weapon.dropSeconds + 2);
    expect(run.sim.state.weapon).toBe('hidden');
    expect(run.events).toContain('weapon-drop');
    expect(run.sim.canSwap).toBe(true);
    const order: (string | null)[] = [];
    for (let i = 0; i < 3; i += 1) {
      run.input.pressed.swap = true;
      run.seconds(0.05);
      order.push(run.sim.state.weapon);
    }
    // 고르지 않은 덩굴을 끊는 무기는 들지 않는다
    expect(order).toEqual(['heavy', 'hidden', 'heavy']);
  });
});

/** 고른 둘을 지니고 보스전을 시작해, 떨어진 무기가 붙을 때까지 기다린다 */
function armed(picks: string[]): Duelist {
  const run = fighting(new Duelist('B', AT_10, {}, { ...ARRIVED, weaponsHeld: ALL, weapon: null, bossPicks: picks }));
  run.until(() => run.sim.state.weapon !== null, DEFAULTS.weapon.dropSeconds + 1);
  return run;
}

/**
 * 무기 둘의 조합마다 잰 보스전(2026-12-15, 시드 다섯): 숨은 무기와 근접 강타 무기 48~53초, 숨은 무기와 덩굴을 끊는 무기 29~35초,
 * 근접 강타 무기와 덩굴을 끊는 무기 33~38초, 맨꼬리 37~47초. 떨어진 보스가 깎이는 체력에 상한(boss2.fallDamage)을 두기 전에는
 * 숨은 무기를 든 조합이 16~27초에 이기고 근접 강타 무기는 네 번 넘게 떨어뜨렸다. 근접 강타 무기 하나로는 52~63초이고 시드 하나에서 졌다.
 */
describe('보스전의 무기 조합 밸런스', () => {
  it('정해 둔 입력은 줄을 끊을 때 덩굴을 끊는 무기나 불을, 떨어진 보스에는 다른 하나를 들고 조합마다 25~60초에 세 번 떨어뜨려 이긴다', () => {
    for (const picks of [['hidden', 'heavy'], ['hidden', 'cutter'], ['heavy', 'cutter']]) {
      const run = armed(picks);
      const fly = pilot(run);
      const rope = ['cutter', 'heavy'].find((k) => picks.includes(k)) as string;
      const ground = picks.find((k) => k !== 'cutter') as string;
      let time = 0;
      run.until(() => {
        const up = run.foe.second && (run.foe.phase === 'hang' || run.foe.phase === 'ride');
        const want = up ? rope : ground;
        if (run.sim.state.weapon !== want && run.sim.canSwap && Math.round(time / FIXED_DT) % 10 === 0) run.input.pressed.swap = true;
        fly(time);
        time += FIXED_DT;
        return run.duel.phase !== 'fighting';
      }, 90);
      expect(run.duel.phase, picks.join('+')).toBe('won');
      expect(time, picks.join('+')).toBeGreaterThan(25);
      expect(time, picks.join('+')).toBeLessThan(60);
      expect(run.events.filter((e) => e === 'rope-cut').length, picks.join('+')).toBe(3);
    }
  });

  // 2026-12-07에 사용자가 짚은 "붙어서 J만 누르면 이긴다"에 무기 바꾸기를 더한 입력이다
  it('보스 쪽으로 걸으며 J만 누르고 2초마다 무기를 바꿔도 보스의 체력을 절반 밑으로 깎지 못한다', () => {
    for (const picks of [['hidden', 'heavy'], ['hidden', 'cutter'], ['heavy', 'cutter']]) {
      const run = armed(picks);
      let last = -1;
      let swapped = 0;
      run.seconds(60, (time) => {
        run.input.moveX = 0;
        if (run.sim.dialogue) {
          if (Math.round(time / FIXED_DT) % 20 === 0) run.input.pressed.nextLine = true;
          return;
        }
        if (run.duel.phase !== 'fighting') return;
        run.input.moveX = Math.sign(run.foe.x - run.center.x);
        if (time - swapped >= 2) {
          run.input.pressed.swap = true;
          swapped = time;
        }
        if (time - last >= 0.3) {
          run.input.pressed.attack = true;
          last = time;
        }
      });
      expect(run.duel.phase, picks.join('+')).not.toBe('won');
      expect(run.foe.health, picks.join('+')).toBeGreaterThanOrEqual(run.foe.maxHealth * DEFAULTS.boss2.atHealth - 1e-6);
    }
  });
});
