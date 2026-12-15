import { beforeAll, describe, expect, it } from 'vitest';
import { surveyLink } from '../src/config/demo';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { Scheme } from '../src/config/presets';
import { DEFAULT_ROOM, parseShare } from '../src/config/share';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import { roomByNumber } from '../src/rooms/rooms';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { wakeTotal } from '../src/state/rewind';

beforeAll(() => initPhysics());

/** 방 4(등록장 길). 바닥 윗면이 y = 6이다. */
const GI = roomByNumber(4);
const FLOOR_Y = 6;
const LEDGE = { left: 16.5, right: 20.5, top: FLOOR_Y - 1.8 };
const at = (x: number): Point => ({ x, y: FLOOR_Y - 0.5 });

class Walker {
  readonly sim: Simulation;
  readonly input: InputState = createInputState();

  constructor(scheme: Scheme, roomData: RoomData = GI, initial: Partial<GameState> = {}) {
    this.sim = new Simulation(cloneConfig(DEFAULTS), roomData, scheme, initial);
  }

  seconds(seconds: number, each?: (time: number) => void): this {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
      each?.(i * FIXED_DT);
      this.sim.step(this.input);
    }
    return this;
  }

  get center(): Point {
    return this.sim.tori.torso.translation();
  }

  get junk() {
    const junk = this.sim.objects.find(({ data }) => data.look === 'junk');
    if (!junk) throw new Error('폐품이 없다');
    return junk.body.translation();
  }
}

describe('등록장 길(방 4)', () => {
  it('주소에 방이 없으면 디자인 담당의 맵(방 5)에서 시작하고, 등록장 길은 방 번호를 붙여야 열린다', () => {
    expect(DEFAULT_ROOM).toBe(5);
    expect(parseShare('').room).toBe(5);
    expect(parseShare('?room=4').room).toBe(4);
    expect(GI.talkers[0].door).not.toBeNull();
  });

  it('열매는 토리가 다가가기 전에는 매달려 있고, 지나가면 차례로 떨어진다', () => {
    const run = new Walker('B');
    const fruits = run.sim.objects.filter(({ data }) => data.look === 'fruit');
    expect(fruits.length).toBe(3);
    const start = fruits.map(({ body }) => body.translation().y);
    run.seconds(1);
    expect(fruits.map(({ body }) => body.translation().y)).toEqual(start);
    const untilX = fruits[0].data.hang?.untilX as number;
    run.input.moveX = 1;
    let firstFell: number | null = null;
    run.seconds(3, (time) => {
      if (firstFell === null && run.center.x > untilX) firstFell = time;
    });
    expect(firstFell).not.toBeNull();
    // 떨어진 열매는 바닥이나 토리의 등과 꼬리 위에 얹힌다
    fruits.forEach(({ body }, i) => {
      expect(body.isDynamic(), `열매 ${i + 1}`).toBe(true);
      expect(body.translation().y, `열매 ${i + 1}`).toBeGreaterThan(start[i] + 0.3);
    });
  });

  for (const scheme of ['A', 'B'] as const) {
    it(`${scheme} 방식: 턱은 뛰어서 오르지 못하고, 폐품을 디디고 뛰면 오른다`, () => {
      // 폐품이 없는 방에서는 턱 앞에서 아무리 뛰어도 오르지 못한다
      const bare: RoomData = { ...GI, boxes: [], spawn: at(14.5) };
      const blocked = new Walker(scheme, bare);
      blocked.input.moveX = 1;
      blocked.seconds(4, (time) => {
        blocked.input.pressed.jump = time % 0.8 < FIXED_DT;
      });
      expect(blocked.center.x).toBeLessThan(LEDGE.left);

      // 폐품은 무거워 몸으로는 조금만 밀린다. 처음 자리에서 달려가 폐품을 디디고 0.7초마다 뛰면 턱에 오른다.
      const run = new Walker(scheme);
      run.input.moveX = 1;
      // 오른 뒤에도 계속 걸어 턱 반대편으로 내려가므로, 턱 위에 선 적이 있는지를 본다
      let climbed = false;
      let junkTop = run.junk.y;
      let lastJump = -Infinity;
      run.seconds(8, (time) => {
        if (run.center.x > 14.5 && time - lastJump > 0.7) {
          run.input.pressed.jump = true;
          lastJump = time;
        }
        climbed ||= run.center.x > LEDGE.left + 0.3 && run.center.x < LEDGE.right && run.center.y < LEDGE.top;
        junkTop = Math.min(junkTop, run.junk.y);
      });
      expect(climbed).toBe(true);
      // 폐품 옆에서 뛰어도 폐품은 튕겨 오르지 않고 턱 밑에 남는다(known-issues 24번)
      expect(junkTop).toBeGreaterThan(FLOOR_Y - 1);
      expect(run.junk.x).toBeLessThan(LEDGE.left);
    });
  }

  it('B 방식: K를 누르고 걸으면 꼬리로 폐품을 끌고 간다', () => {
    const run = new Walker('B', { ...GI, spawn: at(14.6) });
    run.seconds(0.5);
    const before = run.junk.x;
    run.input.held.grab = true;
    run.input.pressed.grab = true;
    run.seconds(0.8);
    run.input.moveX = 1;
    run.seconds(1);
    run.input.moveX = 0;
    run.input.held.grab = false;
    run.seconds(1);
    expect(run.junk.x - before).toBeGreaterThan(0.5);
  });

  it('A 방식: 커서로 폐품을 가리키고 누른 채 걸으면 꼬리로 끌고 간다', () => {
    const run = new Walker('A', { ...GI, spawn: at(14.6) });
    run.seconds(0.3);
    const before = run.junk.x;
    run.input.pointerActive = true;
    run.input.pointer = { x: before, y: run.junk.y };
    run.seconds(0.8);
    run.input.held.pointerGrab = true;
    run.input.pressed.pointerGrab = true;
    run.seconds(0.3);
    run.input.moveX = 1;
    run.seconds(1, () => {
      run.input.pointer = { x: run.center.x - 1, y: run.center.y };
    });
    run.input.moveX = 0;
    run.input.held.pointerGrab = false;
    run.seconds(1);
    expect(run.junk.x - before).toBeGreaterThan(0.5);
  });

  it('친구 NPC 자리는 회귀 횟수 범위를 벗어나면 생기지 않는다', () => {
    const [first, second] = GI.npcs;
    const roomData: RoomData = { ...GI, npcs: [{ ...first, maxRewinds: 0 }, second] };
    expect(new Simulation(cloneConfig(DEFAULTS), roomData, 'B').npcs.length).toBe(2);
    expect(new Simulation(cloneConfig(DEFAULTS), roomData, 'B', { rewinds: 1 }).npcs.map(({ id }) => id)).toEqual([second.id]);
  });
});

/**
 * 체험판의 흐름(문을 여는 인물, 결투 1, 대본 사건, 버둥거려 자르기, 회귀, 재도전, 이기면 "체험판 끝")이 되는 방.
 * 방 5는 주소에 방이 없으면 여는 방이고(PLAN 10절 묶음 가-2a), 방 4는 12월 2일 수업에 낸 체험판의 방이다.
 */
const DEMO_ROOMS = [
  ['등록장 길(방 4)', GI],
  ['기 구간(방 5)', GI_SECTION],
] as const;

/**
 * 결투장의 구조물 사건이 남은 방. 기 구간(방 5)의 사건은 묶음 타에서 지웠고, 첫 절단은 #2의 덫과 바위로 옮겼다(tests/hazards.test.ts).
 */
const DROP_ROOMS = DEMO_ROOMS.filter(([, room]) => room.events.length > 0);

describe('체험판의 흐름', () => {
  for (const [name, room] of DROP_ROOMS) for (const scheme of ['A', 'B'] as const) {
    it(`${name}, ${scheme} 방식: 인물에게 말을 걸고 결투 1에 들어가면 구조물에 깔리고, 버둥거리면 처음 자리로 돌아와 다시 말을 걸고 들어갈 수 있다`, () => {
      // 결투장 앞의 인물(방의 마지막 인물) 앞에서 시작한다. 이 자리는 저장 지점(#9의 입구)을 지난 뒤라 회귀하면 처음 자리로 돌아온다.
      const host = room.talkers[room.talkers.length - 1];
      const stand = { x: host.x - 1.1, y: host.y - 0.5 };
      const run = new Walker(scheme, { ...room, spawn: stand });
      const talk = (): void => {
        run.input.pressed.interact = true;
        run.seconds(FIXED_DT);
      };
      // 대사는 Space나 Enter로 넘긴다. 줄이 뜨고 talk.lineHoldSeconds가 지나야 넘어간다
      const nextLine = (): void => {
        for (let i = 0; i < 120 && run.sim.dialogue && !run.sim.lineReady; i += 1) run.seconds(FIXED_DT);
        run.input.pressed.nextLine = true;
        run.seconds(FIXED_DT);
      };
      const door = () => run.sim.talkers.find(({ id }) => id === host.id)!;
      talk();
      nextLine();
      nextLine();
      nextLine();
      expect(run.sim.dialogue).toBeNull();
      expect(door().doorClosed).toBe(false);
      run.input.moveX = 1;
      run.seconds(3);
      run.input.moveX = 0;
      const [duel] = run.sim.duels;
      expect(duel.phase).not.toBe('waiting');
      for (let i = 0; i < 20 * 60 && !duel.pinned; i += 1) run.seconds(FIXED_DT);
      expect(duel.pinned).toBe(true);
      // 깔린 채 E를 0.1초마다 눌러 연타한다. A 방식에서도 E 연타가 듣는다
      run.seconds(2.5, (time) => {
        run.input.held.interact = true;
        if (Math.round(time / FIXED_DT) % 6 === 0) run.input.pressed.interact = true;
      });
      run.seconds(DEFAULTS.cut.rewindSeconds + wakeTotal(DEFAULTS.cut) + 0.2);
      expect(run.sim.state).toMatchObject({ rewinds: 1, lights: DEFAULTS.tail.sections - 1, checkpoints: [], talkedTo: [] });
      expect(Math.abs(run.center.x - stand.x)).toBeLessThan(0.5);
      // 방 5에서는 결투장 바닥보다 2.9m 높은 윗단의 인물 앞이다
      expect(Math.abs(run.center.y - stand.y)).toBeLessThan(0.5);
      // 눈을 떠도 대사는 뜨지 않는다. 말을 걸기 전으로 돌아와 문이 다시 닫혀 있고, 다시 말을 걸면 열린다.
      expect(run.sim.dialogue).toBeNull();
      expect(door().doorClosed).toBe(true);
      talk();
      expect(run.sim.dialogue?.talker).toBe(host.id);
      nextLine();
      nextLine();
      nextLine();
      run.input.moveX = 1;
      run.seconds(3);
      expect(run.sim.duels[0].phase).not.toBe('waiting');
      expect(run.sim.scripted[0].first).toBe(false);
    });
  }

  for (const [name, room] of DEMO_ROOMS.filter(([, each]) => each.duels[0]?.finale)) {
    it(`${name}: 결투 1을 이기면 이긴 쪽 엔딩의 선택지가 뜬다`, () => {
      const arena = room.duels[0];
      const spawn = { x: arena.startX + 0.5, y: arena.floorY - 0.5 };
      const run = new Walker('B', { ...room, spawn }, { rewinds: 1, lights: 2 });
      run.seconds(DEFAULTS.duel.startSeconds + 0.2);
      const [duel] = run.sim.duels;
      expect(duel.phase).toBe('fighting');
      expect(run.sim.ending).toBeNull();
      duel.opponent.hurt(1000, 0, run.center.x);
      run.seconds(FIXED_DT * 2);
      expect(duel.phase).toBe('won');
      expect(run.sim.ending).toBe('won');
    });
  }
});

describe('기 구간(방 5)의 엔딩', () => {
  it('#8의 첫 전투를 이겨도 엔딩이 아니다(엔딩은 보스전에서 갈린다)', () => {
    const arena = GI_SECTION.duels[0];
    const spawn = { x: arena.startX + 0.5, y: arena.floorY - 0.5 };
    const run = new Walker('B', { ...GI_SECTION, spawn }, { rewinds: 1, lights: 2 });
    // 싸움 전에 첫 전투 상대의 한 줄이 뜬다(2026-12-15). 넘길 수 있을 때 닫아야 싸움이 시작된다
    run.seconds(DEFAULTS.talk.lineHoldSeconds + 0.1);
    expect(run.sim.dialogue).not.toBeNull();
    run.input.pressed.nextLine = true;
    run.seconds(DEFAULTS.duel.startSeconds + 0.2);
    const [duel] = run.sim.duels;
    expect(duel.phase).toBe('fighting');
    duel.opponent.hurt(1000, 0, run.center.x);
    run.seconds(FIXED_DT * 2);
    expect(duel.phase).toBe('won');
    run.seconds(2);
    expect(run.sim.ending).toBeNull();
    expect(run.sim.eliminated).toBe(false);
  });
});

describe('엔딩 화면의 설문 링크', () => {
  it('주소가 비었거나 http, https가 아니면 단추를 숨긴다', () => {
    expect(surveyLink('')).toBeNull();
    expect(surveyLink('   ')).toBeNull();
    expect(surveyLink('javascript:alert(1)')).toBeNull();
    expect(surveyLink('설문')).toBeNull();
  });

  it('누르기 전에 보여 줄 짧은 주소는 호스트와 경로다', () => {
    expect(surveyLink('https://forms.example.test/survey/1?from=demo')).toEqual({
      href: 'https://forms.example.test/survey/1?from=demo',
      shown: 'forms.example.test/survey/1',
    });
  });
});
