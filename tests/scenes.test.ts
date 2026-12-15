import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { DIALOGUES, dialogueLines, TALKER_NAMES, TALKER_ROLES } from '../src/config/dialogue';
import type { DialogueLine } from '../src/config/dialogue';
import { parseShare, withAt, withoutAt, withScene } from '../src/config/share';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import { standDistance } from '../src/rooms/mapSheet';
import { ROOMS, roomByNumber } from '../src/rooms/rooms';
import type { Point, SceneData } from '../src/rooms/rooms';
import { arrivalState, findScene, inSaveArea, savedArrival, sceneAt } from '../src/rooms/scenes';
import { LEARNED, PLAYED } from '../src/state/memory';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import { parseCheckpoint, serializeCheckpoint, takeCheckpoint } from '../src/state/checkpoints';
import { wakeTotal } from '../src/state/rewind';

beforeAll(() => initPhysics());

// 장면 틀(PLAN 2.8, 10절 묶음 카). 장면 열 개는 방 5(기 구간)의 방 데이터에 적혀 있다.
const SCENES = GI_SECTION.scenes ?? [];
const FULL = DEFAULTS.tail.sections;
const PAGE = 'https://example.test/tory/';
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
/** 장면의 들어서는 자리(발밑)에 섰을 때의 몸통 중심 */
const torsoAt = ({ entry }: SceneData): Point => ({ x: entry.x, y: entry.y - standDistance(DEFAULTS.torso) });
const scene = (number: number): SceneData => {
  const found = findScene(GI_SECTION, number);
  if (!found) throw new Error(`장면 ${number}이 없다`);
  return found;
};

describe('장면 목록(방 5)', () => {
  it('장면이 #1부터 #10까지 차례로 있고, 들어서는 자리가 그 장면의 맵 그림 안에 있다', () => {
    expect(SCENES.map(({ number }) => number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const files = (GI_SECTION.backdrops ?? []).map(({ file }) => file);
    for (const each of SCENES) {
      expect(each.pictures.length).toBeGreaterThan(0);
      for (const picture of each.pictures) expect(files).toContain(picture);
      expect({ number: each.number, at: sceneAt(GI_SECTION, torsoAt(each))?.number }).toEqual({ number: each.number, at: each.number });
    }
    // 한 그림은 한 장면에만 든다
    const pictures = SCENES.flatMap((each) => each.pictures);
    expect(new Set(pictures).size).toBe(pictures.length);
  });

  it('저장 지점은 #2, #7, #9의 입구이고, 들어서는 자리가 저장하는 띠 안에 있다', () => {
    expect(SCENES.filter(({ save }) => save).map(({ number }) => number)).toEqual([2, 7, 9]);
    for (const each of SCENES.filter(({ save }) => save)) expect({ number: each.number, inside: inSaveArea(each, torsoAt(each)) }).toEqual({ number: each.number, inside: true });
    // 게임의 시작 자리는 어느 저장 지점에도 들지 않는다
    expect(SCENES.some((each) => inSaveArea(each, GI_SECTION.spawn))).toBe(false);
    // 방 4(12월 2일의 체험판 방)에는 장면이 없다
    expect(roomByNumber(4).scenes).toBeUndefined();
  });

  it('대화하는 인물은 #1, #2, #4, #10에 한 명씩 있고, 역할이 정리의 차례와 같다', () => {
    const where = GI_SECTION.talkers.map(({ x, y, role }) => [sceneAt(GI_SECTION, { x, y: y - 0.5 })?.number, role]);
    expect(where).toEqual([[1, 'friend'], [2, 'boss'], [4, 'boss'], [10, 'host']]);
    // 인물의 식별자는 방마다 겹치지 않는다(talkedTo에 적는 이름이다)
    for (const room of ROOMS) expect(new Set(room.talkers.map(({ id }) => id)).size).toBe(room.talkers.length);
  });

  it('걸어서 장면에 왔을 때의 상태: 지난 저장 지점, 앞 장면에서 연 문, 회귀 횟수', () => {
    const empty = { weapon: null, weaponsHeld: [], guardsDown: [], wallsOpened: [] };
    // 앞 장면에서 알려 주는 조작은 배운 것으로 적는다(#1의 꼬리 공격, #2의 대시 점프, sim/hints.ts)
    // #1의 친구 인물과 놀며 꼬리 공격을 배웠고, 친구는 #2 쪽으로 떠났다(sim/friendPlay.ts)
    const attack = { [LEARNED.attack]: true, [PLAYED.friendLeft]: true };
    const both = { ...attack, [LEARNED.dashJump]: true };
    expect(arrivalState(GI_SECTION, 1, FULL)).toEqual({ room: 5, checkpoints: [], talkedTo: [], duelsWon: [], keys: [], ...empty, rewinds: 0, lights: FULL, memory: {} });
    // #1부터 #3까지는 몬스터가 없다(2026-12-15). 적은 #4에서 처음 나온다
    const pastOne: string[] = [];
    expect(arrivalState(GI_SECTION, 2, FULL)).toEqual({ room: 5, checkpoints: [2], talkedTo: [], duelsWon: [], keys: [], ...empty, guardsDown: pastOne, rewinds: 0, lights: FULL, memory: attack });
    // #2의 끝에서 첫 절단으로 한 번 회귀한 뒤 #3에 온다(PLAN 2.8). #4의 문은 #4에 들어설 때는 아직 닫혀 있다. #3의 덩굴 벽은 열고 왔다(묶음 너).
    expect(arrivalState(GI_SECTION, 3, FULL)).toMatchObject({ wallsOpened: [] });
    expect(arrivalState(GI_SECTION, 4, FULL)).toEqual({
      room: 5,
      checkpoints: [2],
      talkedTo: [],
      duelsWon: [],
      keys: [],
      ...empty,
      guardsDown: pastOne,
      wallsOpened: ['scene-3-wall'],
      rewinds: 1,
      lights: FULL - 1,
      memory: both,
    });
    expect(arrivalState(GI_SECTION, 5, FULL)).toMatchObject({ checkpoints: [2], talkedTo: ['scene-4-boss'] });
    expect(arrivalState(GI_SECTION, 8, FULL)).toMatchObject({ checkpoints: [2, 7], talkedTo: ['scene-4-boss'], duelsWon: [], keys: [] });
    // #9에 오기 전에 #8의 첫 전투를 이기고 열쇠를 주웠다(묶음 파)
    expect(arrivalState(GI_SECTION, 9, FULL)).toMatchObject({ duelsWon: ['scene-8-duel'], keys: ['scene-8-key'] });
    expect(arrivalState(GI_SECTION, 10, FULL)).toMatchObject({ checkpoints: [2, 7, 9], talkedTo: ['scene-4-boss'], duelsWon: ['scene-8-duel'], keys: ['scene-8-key'], rewinds: 1 });
    expect(arrivalState(GI_SECTION, 11, FULL)).toBeNull();
    // 회귀 지점은 그 장면까지 오며 마지막으로 지난 저장 지점이다
    expect(savedArrival(GI_SECTION, 1, FULL)).toBeNull();
    expect(savedArrival(GI_SECTION, 6, FULL)).toEqual(arrivalState(GI_SECTION, 2, FULL));
    expect(savedArrival(GI_SECTION, 8, FULL)).toEqual(arrivalState(GI_SECTION, 7, FULL));
    expect(savedArrival(GI_SECTION, 9, FULL)).toEqual(arrivalState(GI_SECTION, 9, FULL));
    // 꼬리 구간이 모자라면 회귀 횟수는 구간 수를 넘지 않는다
    expect(arrivalState(GI_SECTION, 10, 0)).toMatchObject({ rewinds: 0, lights: 0 });
  });
});

describe('대사 데이터', () => {
  const lines = Object.entries(DIALOGUES) as [string, readonly DialogueLine[]][];

  it('빈 대사와 빈 줄이 없고, 방 데이터의 인물이 가리키는 대사가 모두 있다', () => {
    for (const [key, each] of lines) {
      expect({ key, lines: each.length > 0 }).toEqual({ key, lines: true });
      for (const { text, speaker } of each) {
        expect({ key, empty: text.trim() === '' }).toEqual({ key, empty: false });
        expect(text).toBe(text.trim());
        if (typeof speaker === 'string') expect(speaker.trim()).not.toBe('');
      }
    }
    for (const room of ROOMS) for (const talker of room.talkers) {
      expect(Object.keys(DIALOGUES)).toContain(talker.lines);
      expect(dialogueLines(talker.lines).length).toBeGreaterThan(0);
    }
    for (const role of TALKER_ROLES) expect(TALKER_NAMES[role].trim()).not.toBe('');
  });

  it('글이 없거나 끊긴 자리는 자리표시("인물 대사 1")이고, 옮긴 줄은 자리표시 꼴이 아니다', () => {
    const all = lines.flatMap(([, each]) => each);
    const placeholders = all.filter(({ placeholder }) => placeholder);
    for (const { text } of placeholders) expect(text).toMatch(/^인물 대사 \d+$/);
    for (const { text } of all.filter(({ placeholder }) => !placeholder)) expect(text).not.toMatch(/^인물 대사/);
    expect(new Set(placeholders.map(({ text }) => text)).size).toBe(placeholders.length);
    // 2026-12-06의 정리에서 옮긴 인물의 줄은 넷이고, 묶음 하에서 보스전 앞뒤의 보스 대사 둘을, 묶음 더에서 2페이즈로 넘어갈 때의 대사 하나를 더했다.
    // 2026-12-15에 오프닝에 맞춰 #2의 두 줄을 기획 담당의 새 글 한 줄로 바꾸고, #4의 힌트와 #8 첫 전투 상대의 줄을 더했다(속마음 둘은 줄의 aside다).
    // 정리에 글이 없거나 끊긴 자리는 #1 하나다(#3의 가족 인물은 2026-12-10에 팀이 빼기로 했다). 2026-12-15 팀 회의에서 #10의 경기 진행자가
    // 무기 둘을 쓸 수 있다고 말하기로 해서 그 줄을 자리표시로 더했다. 글이 오면 이 수와 함께 고친다.
    expect([all.length - placeholders.length, placeholders.length]).toEqual([8, 3]);
  });

  it('화면에는 em dash가 든 글을 띄우지 않는다', () => {
    for (const [, each] of lines) for (const line of each) expect(`${line.text}${'aside' in line ? line.aside : ''}`).not.toContain(String.fromCharCode(0x2014));
  });
});

describe('장면으로 건너뛰기(디버그)', () => {
  it('어느 장면으로 건너뛰어도 그 입구의 땅 위에 서고, 상태가 걸어서 왔을 때와 같으며, 직렬화했다가 복원하면 같다', () => {
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B');
    const input = createInputState();
    for (const each of SCENES) {
      expect(sim.skipToScene(each.number)).toBe(true);
      for (let i = 0; i < 30; i += 1) sim.step(input);
      const report = {
        number: each.number,
        off: distance(sim.tori.torso.translation(), torsoAt(each)) < 0.3,
        grounded: sim.tori.grounded,
        facing: sim.tori.facing,
      };
      expect(report).toEqual({ number: each.number, off: true, grounded: true, facing: each.entry.facing });
      expect(sim.state).toMatchObject(arrivalState(GI_SECTION, each.number, FULL)!);
      expect(sim.savedScene).toBe(savedArrival(GI_SECTION, each.number, FULL)?.checkpoints.at(-1) ?? null);
      expect(parseCheckpoint(serializeCheckpoint(sim.checkpoint))).toEqual(sim.checkpoint);
      const now = takeCheckpoint(sim.state);
      expect(parseCheckpoint(serializeCheckpoint(now))).toEqual(now);
      // 앞 장면에서 말을 걸어 연 문만 열려 있다
      expect(sim.talkers.filter(({ data, doorClosed }) => data.door && !doorClosed).map(({ id }) => id)).toEqual(sim.state.talkedTo);
    }
    expect(sim.skipToScene(11)).toBe(false);
    sim.free();
  }, 30_000);

  it('#8로 건너뛴 뒤 꼬리를 자르면 #7의 입구에서 눈을 뜨고, #1로 건너뛴 뒤 자르면 게임의 시작 자리다', () => {
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B');
    const input = createInputState();
    const cutAndWake = (): void => {
      for (let i = 0; i < 30; i += 1) sim.step(input);
      expect(sim.cutTail()).toBe(true);
      for (let i = 0; i < Math.round((DEFAULTS.cut.rewindSeconds + wakeTotal(DEFAULTS.cut) + 0.2) / FIXED_DT); i += 1) sim.step(input);
    };
    sim.skipToScene(8);
    cutAndWake();
    expect(distance(sim.tori.torso.translation(), torsoAt(scene(7)))).toBeLessThan(0.3);
    expect(sim.tori.facing).toBe(-1);
    expect(sim.state).toMatchObject({ checkpoints: [2, 7], rewinds: 2, lights: FULL - 2 });

    sim.skipToScene(1);
    cutAndWake();
    expect(distance(sim.tori.torso.translation(), GI_SECTION.spawn)).toBeLessThan(0.3);
    expect(sim.state).toMatchObject({ checkpoints: [], rewinds: 1 });
    sim.free();
  }, 30_000);

  it('주소의 scene은 디버그 키가 켜져 있을 때만 읽고, 그 장면이 있는 방에서 시작한다', () => {
    expect(parseShare('?debug=1&scene=7', false)).toMatchObject({ room: 5, scene: 7 });
    expect(parseShare('?scene=7', true)).toMatchObject({ room: 5, scene: 7 });
    expect(parseShare('?scene=7', false).scene).toBeUndefined();
    expect(parseShare('?debug=0&scene=7', true).scene).toBeUndefined();
    // 방 4에는 장면이 없어, 주소의 방보다 장면이 있는 방이 앞선다
    expect(parseShare('?debug=1&room=4&scene=2', false)).toMatchObject({ room: 5, scene: 2 });
    for (const broken of ['0', '11', '2.5', 'seven', '']) {
      const session = parseShare(`?debug=1&room=4&scene=${broken}`, false);
      expect({ broken, room: session.room, scene: session.scene }).toEqual({ broken, room: 4, scene: undefined });
    }
  });

  it('건너뛴 장면을 주소에 적으면 room과 at이 지워지고, 처음부터 하면 scene도 지워진다', () => {
    expect(withScene(`${PAGE}?debug=1&room=4&cfg=abc&at=gi-hall-3:22.16,8.07`, 7)).toBe(`${PAGE}?debug=1&cfg=abc&scene=7`);
    expect(withScene(`${PAGE}?debug=1&scene=2`, 9)).toBe(`${PAGE}?debug=1&scene=9`);
    expect(withoutAt(`${PAGE}?debug=1&scene=7&at=gi-west-1:1.00,2.00`, 5)).toBe(`${PAGE}?debug=1`);
    // 장면을 건너뛴 뒤 순간이동하면 scene이 남아, 새로고침해도 건너뛴 상태로 그 자리에 선다
    const moved = withAt(`${PAGE}?debug=1&scene=7`, GI_SECTION, torsoAt(scene(8)));
    expect(parseShare(new URL(moved).search, false)).toMatchObject({ room: 5, scene: 7, at: { picture: 'gi-west-2' } });
  });
});
