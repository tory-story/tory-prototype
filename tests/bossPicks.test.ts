import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import { hostOf, rackSlots } from '../src/sim/weapons';
import { Duelist } from './duelist';
import { ARRIVED, AT_10, BOSS, fighting, pilot } from './bossRun';

beforeAll(() => initPhysics());

/**
 * 보스전 접수와 들어서기(2026-12-15 개발 담당, 새 계획 8.2의 #10). 경기 진행자에게 말을 건 뒤 든 무기를 E로 건네면 옆 거치대에 걸린다.
 * 다 맡기면 문이 열리고, 문을 지나면 화면이 어두워져 통로를 걷고 결투장의 옆문에서 걸어 나온다. 심판 카운트가 끝나면 맡긴 무기가
 * 위에서 토리 앞 바닥에 떨어지고, 토리가 닿으면 집는다. 바꾸기 키는 집은 것 사이를 바꾼다.
 */
const HOST = hostOf(GI_SECTION)!;
const ALL = ['hidden', 'heavy', 'cutter'];
const { entrance } = DEFAULTS;
/** #10 입구에 온 상태에서 진행자에게 아직 말을 걸지 않았다 */
const BEFORE_HOST = { ...ARRIVED, talkedTo: ['scene-4-boss'], weaponsHeld: ALL, weapon: 'cutter' };

function atHost(held = ALL): Duelist {
  const run = new Duelist('B', { ...GI_SECTION, spawn: { x: HOST.x - 0.6, y: HOST.y - 0.5 } }, {}, { ...BEFORE_HOST, weaponsHeld: held, weapon: held.at(-1) ?? null });
  run.seconds(0.3);
  return run;
}

/** 진행자에게 말을 걸고 대사를 닫는다 */
function greet(run: Duelist): Duelist {
  run.pressE();
  expect(run.sim.dialogue).not.toBeNull();
  return run.closeLines();
}

const doorClosed = (run: Duelist): boolean => run.sim.talkers.find(({ id }) => id === HOST.id)!.doorClosed;
const hung = (run: Duelist): (string | null)[] => rackSlots(run.sim.roomData, run.sim.state, DEFAULTS).map(({ kind }) => kind);

describe('보스전 접수: 진행자에게 무기 맡기기', () => {
  it('말을 건 뒤 E로 든 무기를 건네면 거치대에 걸리고, 남은 무기를 들며, 둘을 맡겨야 문이 열린다', () => {
    const run = greet(atHost());
    // 말만 걸어서는 아무것도 맡기지 않는다. 거치대는 빈칸 둘이다
    expect(run.sim.state.weapon).toBe('cutter');
    expect(hung(run)).toEqual([null, null]);
    expect(doorClosed(run)).toBe(true);
    run.pressE();
    expect(run.sim.dialogue).toBeNull();
    expect(hung(run)).toEqual(['cutter', null]);
    expect(run.events).toContain('weapon-handed');
    // 맡기지 않은 것 가운데 첫 것을 들고, 바꾸기 키로 맡기지 않은 둘 사이를 바꾼다
    expect(run.sim.state.weapon).toBe('hidden');
    expect(run.sim.tori.weapon.id).toBe('hidden');
    expect(doorClosed(run)).toBe(true);
    run.input.pressed.swap = true;
    run.seconds(0.05);
    expect(run.sim.state.weapon).toBe('heavy');
    run.input.pressed.swap = true;
    run.seconds(0.05);
    expect(run.sim.state.weapon).toBe('hidden');
    run.input.pressed.swap = true;
    run.seconds(0.05);
    run.pressE();
    expect(hung(run)).toEqual(['cutter', 'heavy']);
    expect(run.sim.state.weapon).toBe('hidden');
    expect(doorClosed(run)).toBe(false);
    // 다 맡긴 뒤의 E는 다시 말을 건다
    run.pressE();
    expect(run.sim.dialogue).not.toBeNull();
    expect(hung(run)).toEqual(['cutter', 'heavy']);
  });

  it('지닌 무기가 하나면 그것을 맡기면 문이 열리고, 하나도 없으면 말을 건 것으로 열린다', () => {
    const one = greet(atHost(['hidden']));
    expect(doorClosed(one)).toBe(true);
    one.pressE();
    expect(hung(one)).toEqual(['hidden', null]);
    expect(one.sim.state.weapon).toBeNull();
    expect(doorClosed(one)).toBe(false);
    const none = greet(atHost([]));
    expect(doorClosed(none)).toBe(false);
  });

  it('말을 걸기 전에는 E가 무기를 건네지 않고 말을 건다', () => {
    const run = atHost();
    run.pressE();
    expect(run.sim.dialogue).not.toBeNull();
    expect(hung(run)).toEqual([null, null]);
  });
});

/** 다 맡기고 문 너머 윗단에 선다 */
function pastDoor(): Duelist {
  const run = greet(atHost());
  run.pressE();
  run.input.pressed.swap = true;
  run.seconds(0.05);
  run.pressE();
  expect(doorClosed(run)).toBe(false);
  run.input.moveX = 1;
  run.until(() => run.sim.blackout.darkness > 0, 4);
  run.input.moveX = 0;
  return run;
}

describe('보스전 들어서기', () => {
  it('문을 지나면 어두워지고 통로를 걸은 뒤 결투장 옆문에서 맨꼬리로 걸어 나와, 싸움이 시작되는 자리를 넘어 보스의 대사가 뜬다', () => {
    const run = pastDoor();
    expect(run.events).toContain('arena-entrance');
    const data = BOSS.entrance!;
    // 어두워지는 동안과 통로에서는 조작이 듣지 않는다
    run.until(() => run.sim.entrancePassage !== null, entrance.fadeOutSeconds + 0.1);
    expect(run.sim.blackout.darkness).toBeCloseTo(1, 5);
    expect(run.center.x).toBeCloseTo(data.x, 0);
    expect(run.center.y).toBeGreaterThan(BOSS.floorY - 1);
    expect(run.sim.state.weapon).toBeNull();
    expect(run.sim.crowdLevel).toBeGreaterThan(0);
    const x = run.center.x;
    run.input.moveX = -1;
    run.seconds(entrance.passageSeconds / 2);
    run.input.moveX = 0;
    expect(run.center.x).toBeCloseTo(x, 1);
    expect(run.duel.phase).toBe('waiting');
    // 밝아진 뒤 저절로 걸어 나와 보스의 대사가 뜬다
    run.until(() => run.sim.dialogue !== null, entrance.passageSeconds + entrance.fadeInSeconds + entrance.walkSeconds + 1);
    expect(run.sim.dialogue).not.toBeNull();
    expect(run.sim.blackout.darkness).toBe(0);
    expect(run.center.x).toBeGreaterThan(BOSS.startX);
  });

  it('카운트가 끝나면 맡긴 둘이 토리 앞 바닥에 떨어지고, 닿으면 집으며, 바꾸기 키는 집은 것 사이를 바꾼다', () => {
    const run = pastDoor();
    run.until(() => run.sim.dialogue !== null, 10);
    run.closeLines();
    run.until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
    expect(run.duel.phase).toBe('fighting');
    run.seconds(FIXED_DT * 2);
    expect(run.events).toContain('weapon-drop');
    const drops = run.sim.droppingWeapons;
    expect(drops.map(({ kind }) => kind)).toEqual(['cutter', 'heavy']);
    // 결투장 가운데 쪽(오른쪽), 토리 앞에 떨어진다
    expect(drops[0].x).toBeGreaterThan(run.center.x + 0.5);
    expect(drops[1].x).toBeGreaterThan(drops[0].x);
    expect(run.sim.state.weapon).toBeNull();
    // 바닥에 닿기 전에는 집지 못한다
    run.seconds(DEFAULTS.weapon.dropSeconds / 2);
    expect(run.sim.droppingWeapons).toHaveLength(2);
    run.seconds(DEFAULTS.weapon.dropSeconds);
    expect(run.sim.droppingWeapons.every(({ progress }) => progress === 1)).toBe(true);
    expect(run.sim.canSwap).toBe(false);
    run.input.moveX = 1;
    run.until(() => run.sim.state.weapon !== null, 3);
    expect(run.sim.state.weapon).toBe('cutter');
    run.until(() => run.sim.droppingWeapons.length === 0, 3);
    run.input.moveX = 0;
    expect(run.sim.droppingWeapons).toHaveLength(0);
    expect(run.sim.canSwap).toBe(true);
    const order: (string | null)[] = [];
    for (let i = 0; i < 3; i += 1) {
      run.input.pressed.swap = true;
      run.seconds(0.05);
      order.push(run.sim.state.weapon);
    }
    // 맡기지 않은 숨은 무기는 들지 않는다
    expect(order).toEqual(['heavy', 'cutter', 'heavy']);
  });
});

/** 고른 둘을 맡기고 보스전을 시작해, 떨어진 무기를 걸어가 집는다 */
function armed(picks: string[]): Duelist {
  const run = fighting(new Duelist('B', AT_10, {}, { ...ARRIVED, weaponsHeld: ALL, weapon: null, bossPicks: picks }));
  // 떨어지는 동안 달려가면 지나쳐 버리므로 바닥에 놓일 때까지 기다렸다가 걸어간다
  run.seconds(DEFAULTS.weapon.dropSeconds + FIXED_DT * 2);
  run.input.moveX = 1;
  run.until(() => run.sim.droppingWeapons.length === 0 && run.sim.state.weapon !== null, DEFAULTS.weapon.dropSeconds + 3);
  run.input.moveX = 0;
  expect(run.sim.state.weapon).toBe(picks[0]);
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
