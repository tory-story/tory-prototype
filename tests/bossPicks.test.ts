import { ArenaEntrance } from '../src/sim/arenaEntrance';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { DIALOGUES } from '../src/config/dialogue';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import { findScene } from '../src/rooms/scenes';
import { hostOf, rackSlots, storeSlots } from '../src/sim/weapons';
import { Duelist, mashE } from './duelist';
import { ARRIVED, AT_10, BOSS, collect, fighting, wantWeapon } from './bossRun';
import { Flawless, humanBoss } from './humanPlayer';

beforeAll(() => initPhysics());

/**
 * 보스전 접수와 들어서기(2026-12-15 개발 담당, 새 계획 8.2의 #10). 경기 진행자에게 말을 건 뒤 든 무기를 E로 건네면 옆 거치대에 걸린다.
 * 다 맡기면 문이 열리고, 문을 지나면 화면이 어두워져 통로를 걷고 결투장의 옆문에서 걸어 나온다. 싸움이 시작되면 맡긴 무기가
 * 위에서 토리 앞 바닥에 떨어지고, 토리가 닿으면 집는다. 바꾸기 키는 집은 것 사이를 바꾼다.
 * 결투장 칸이 다 차면 진행자가 남은 무기를 토리에게서 받아 보관 걸이에 걸고(weapon.stowSeconds), 남은 말을 마친 뒤에 문이 열린다. 토리는 맨꼬리가 된다.
 * 한 번 들은 대사는 회귀해서 다시 왔을 때 띄우지 않는다(2026-12-16).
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
const stored = (run: Duelist): (string | null)[] => storeSlots(run.sim.roomData, run.sim.state, DEFAULTS).map(({ kind }) => kind);

describe('보스전 접수: 진행자에게 무기 맡기기', () => {
  it('말을 건 뒤 E로 든 무기를 건네면 거치대에 걸리고, 둘을 맡기면 진행자가 남은 무기를 보관 걸이에 건 뒤 문이 열린다', () => {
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
    expect(stored(run)).toEqual([null]);
    run.pressE();
    expect(hung(run)).toEqual(['cutter', 'heavy']);
    // 손에 남은 숨은 무기는 토리에게서 빠져 진행자의 손을 거쳐 보관 걸이로 간다. 그동안 문은 닫혀 있다
    expect(run.sim.state.weapon).toBeNull();
    expect(run.sim.tori.weapon.id).toBeNull();
    expect(run.sim.stowing).toBe(true);
    expect(run.sim.stowingWeapons.map(({ kind }) => kind)).toEqual(['hidden']);
    expect(doorClosed(run)).toBe(true);
    // 옮기는 동안의 E는 말을 걸지 않는다
    run.pressE();
    expect(run.sim.dialogue).toBeNull();
    run.seconds(DEFAULTS.weapon.stowSeconds);
    expect(run.sim.stowing).toBe(false);
    expect(stored(run)).toEqual(['hidden']);
    // 다 걸고 나서 남은 말을 하고, 그 말을 닫으면 문이 열린다
    expect(run.sim.dialogue).toMatchObject({ talker: HOST.id, text: DIALOGUES['scene-10-host-door'][0].text });
    expect(doorClosed(run)).toBe(true);
    run.closeLines().seconds(FIXED_DT);
    expect(doorClosed(run)).toBe(false);
    // 보관한 무기는 바꾸기 키로 다시 들지 못한다
    expect(run.sim.canSwap).toBe(false);
    run.input.pressed.swap = true;
    run.seconds(0.05);
    expect(run.sim.state.weapon).toBeNull();
    // 다 맡긴 뒤의 E는 다시 말을 건다
    run.pressE();
    expect(run.sim.dialogue?.text).toBe(DIALOGUES['scene-10-host-open'][0].text);
    expect(hung(run)).toEqual(['cutter', 'heavy']);
  });

  it('지닌 무기가 하나면 그것을 맡기면 문이 열리고, 하나도 없으면 말을 건 것으로 열린다', () => {
    const one = greet(atHost(['hidden']));
    expect(doorClosed(one)).toBe(true);
    one.pressE();
    expect(hung(one)).toEqual(['hidden', null]);
    expect(one.sim.state.weapon).toBeNull();
    // 남은 무기가 없으면 보관 걸이는 비어 있고 바로 남은 말을 한다
    expect(one.sim.stowing).toBe(false);
    expect(stored(one)).toEqual([null]);
    one.closeLines().seconds(FIXED_DT);
    expect(doorClosed(one)).toBe(false);
    const none = greet(atHost([])).seconds(FIXED_DT);
    expect(doorClosed(none)).toBe(false);
  });

  it('문을 열기 전의 말을 Esc로 닫아도 문이 열린다', () => {
    const run = greet(atHost(['hidden']));
    run.pressE();
    expect(doorClosed(run)).toBe(true);
    expect(run.sim.closeDialogue()).toBe(true);
    run.seconds(FIXED_DT);
    expect(doorClosed(run)).toBe(false);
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
  run.seconds(DEFAULTS.weapon.stowSeconds);
  run.closeLines().seconds(FIXED_DT);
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

  it('한 번 본 뒤의 들어서기는 짧고, 스페이스를 누르면 통로가 끝의 빛으로 넘어간다', () => {
    const { quickOutSeconds, quickPassageSeconds, quickInSeconds, skipSeconds } = entrance;
    expect(quickOutSeconds + quickPassageSeconds + quickInSeconds).toBeLessThanOrEqual(1.6);
    expect(entrance.passageSeconds + entrance.fadeInSeconds).toBeLessThanOrEqual(7);
    const run = pastDoor();
    run.until(() => run.sim.entrancePassage !== null, 1);
    run.input.pressed.jump = true;
    run.seconds(FIXED_DT);
    run.until(() => run.sim.entranceReveal.reveal !== null, skipSeconds + 0.1);
    expect(run.sim.entranceReveal.reveal).not.toBeNull();
    const again = new ArenaEntrance();
    again.start(true);
    let seconds = 0;
    while (again.blocking && seconds < 10) {
      again.step(FIXED_DT, DEFAULTS, false);
      seconds += FIXED_DT;
    }
    expect(seconds).toBeLessThanOrEqual(1.6);
  });

  it('싸움이 시작되면 맡긴 둘이 토리 앞 바닥에 떨어지고, 닿으면 집으며, 바꾸기 키는 집은 것 사이를 바꾼다', () => {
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
    // 보관 걸이의 숨은 무기는 들지 않는다
    expect(order).toEqual(['heavy', 'cutter', 'heavy']);
    expect(stored(run)).toEqual(['hidden']);
  });

  it('떨어진 무기를 다 집을 때까지 보스는 공격하지 않고 기다리고, 먼저 치거나 dropWaitSeconds가 지나면 싸운다', () => {
    const { dropSeconds, dropWaitSeconds } = DEFAULTS.weapon;
    const start = (): Duelist => fighting(new Duelist('B', AT_10, {}, { ...ARRIVED, weaponsHeld: ALL, weapon: null, bossPicks: ['cutter', 'heavy'] }));
    // 집으러 가지 않고 서 있으면 기다리다가 싸우기 시작한다
    const idle = start();
    idle.seconds(dropSeconds + dropWaitSeconds - 0.2);
    expect(idle.foe.phase).toBe('idle');
    idle.until(() => idle.foe.phase === 'windup', 3);
    expect(idle.foe.phase).toBe('windup');
    // 다 집으면 바로 싸운다
    const taken = collect(start());
    expect(taken.foe.phase).not.toBe('windup');
    taken.until(() => taken.foe.phase === 'windup', 3);
    expect(taken.foe.phase).toBe('windup');
    // 집지 않고 보스부터 치면 기다리지 않는다
    const rush = start();
    rush.foe.hurt(5, 0, rush.center.x);
    rush.seconds(0.1);
    expect(rush.foe.phase).not.toBe('idle');
  });

  it('보스전에서 쓰러져 회귀하면 #9의 입구에서 맡긴 것과 보관한 것을 모두 지니고, 진행자에게 다시 맡긴다', () => {
    const run = pastDoor();
    run.until(() => run.sim.dialogue !== null, 10);
    run.closeLines();
    run.until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
    run.duel.toriHealth = 1;
    run.until(() => run.duel.phase === 'downed', 40);
    run.seconds(2.5, mashE(run));
    expect(run.events).toContain('cut');
    run.until(() => !run.sim.rewinding && !run.sim.waking, 10);
    const entry = findScene(GI_SECTION, 9)!.entry;
    expect(Math.abs(run.center.x - entry.x)).toBeLessThan(0.5);
    // 접수 전으로 돌아가 결투장 칸도 보관 걸이도 비고, 셋을 모두 지녀 바꿔 들 수 있다. 떨어진 무기를 집기 전에 쓰러졌어도 빈 꼬리로 일어나지 않는다
    expect(run.sim.state.bossPicks).toEqual([]);
    expect(hung(run)).toEqual([null, null]);
    expect(stored(run)).toEqual([null]);
    expect(run.sim.state.talkedTo).not.toContain(HOST.id);
    expect(run.sim.state.weaponsHeld.slice().sort()).toEqual(ALL.slice().sort());
    expect(ALL).toContain(run.sim.state.weapon);
    expect(run.sim.tori.weapon.id).toBe(run.sim.state.weapon);
    expect(run.sim.canSwap).toBe(true);
  });

  it('한 번 들은 대사는 회귀해서 다시 왔을 때 띄우지 않는다. 진행자는 맡기는 법만 짧게 말하고, 다 맡기면 바로 문이 열리고, 보스전은 대사 없이 시작된다', () => {
    const run = pastDoor();
    run.until(() => run.sim.dialogue !== null, 10);
    expect(run.sim.dialogue?.text).toBe(DIALOGUES['scene-10-boss-before'][0].text);
    run.closeLines();
    // 들은 것은 회귀해도 남는다(state/memory.ts의 HEARD)
    const { memory } = run.sim.state;
    const again = new Duelist('B', { ...GI_SECTION, spawn: { x: HOST.x - 0.6, y: HOST.y - 0.5 } }, {}, { ...BEFORE_HOST, weaponsHeld: ['hidden'], weapon: 'hidden', memory: { ...memory } });
    again.seconds(0.3).pressE();
    expect(again.sim.dialogue?.text).toBe(DIALOGUES['scene-10-host-again'][0].text);
    again.closeLines().pressE();
    expect(again.sim.dialogue).toBeNull();
    expect(doorClosed(again)).toBe(false);
    const fight = (settings: Record<string, boolean>): Duelist => new Duelist('B', AT_10, settings, { ...ARRIVED, memory: { ...memory } }).seconds(0.1);
    expect(fight({}).sim.dialogue).toBeNull();
    expect(fight({}).duel.phase).toBe('starting');
    // 튜닝 패널에서 켜면 다시 띄운다
    expect(fight({ 'talk.repeatLines': true }).sim.dialogue).not.toBeNull();
  });
});

/** 고른 둘을 맡기고 보스전을 시작해, 떨어진 무기를 걸어가 집는다 */
function armed(picks: string[]): Duelist {
  // 떨어지는 동안 달려가면 지나쳐 버리므로 바닥에 놓일 때까지 기다렸다가 걸어간다(tests/bossRun.ts의 collect)
  const run = collect(fighting(new Duelist('B', AT_10, {}, { ...ARRIVED, weaponsHeld: ALL, weapon: null, bossPicks: picks })));
  expect(run.sim.state.weapon).toBe(picks[0]);
  return run;
}

/**
 * 실수하지 않는 플레이어(tests/humanPlayer.ts의 Flawless)로 무기 둘의 조합마다 치르는 보스전. 보스의 패턴에 맞는 무기를 집었으면 그것으로
 * 바꿔 치고(가시덤불 갑옷에 불, 꽃망울 줄기에 독니, 매듭 밧줄에 표창), 그 밖에는 독니, 표창, 불 차례로 든다(tests/bossRun.ts의 wantWeapon).
 * 보스의 공격을 모두 피할 수 있는지와 어느 조합으로도 이길 수 있는지만 본다. 사람이 얼마나 지는지는 npm run balance로 잰다(새 계획 6.5).
 */
describe('보스전의 무기 조합 밸런스', () => {
  // 2026-12-16에 공격을 일곱으로 늘리고 장치와 끝 부분을 더한 뒤 60~105초다. 그 전에는 23~46초였다
  it('실수하지 않으면 어느 무기 둘로도 40~150초에 체력을 남기고 이긴다', () => {
    for (const picks of [['hidden', 'heavy'], ['hidden', 'cutter'], ['heavy', 'cutter']]) {
      const run = armed(picks);
      const { fly, weakness } = humanBoss(run, new Flawless());
      const name = picks.join('+');
      let time = 0;
      run.until(() => {
        const want = wantWeapon({ foe: { weakness: weakness() } } as Duelist, picks);
        if (want && run.sim.state.weapon !== want && run.sim.canSwap && Math.round(time / FIXED_DT) % 10 === 0) run.input.pressed.swap = true;
        fly(time);
        time += FIXED_DT;
        return run.duel.phase !== 'fighting';
      }, 150);
      expect(run.duel.phase, name).toBe('won');
      expect(time, name).toBeGreaterThan(40);
    }
  }, 120_000);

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
