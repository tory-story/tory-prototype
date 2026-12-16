import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_BRIDGE_GAP, GI_SECTION } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import { PlayLog, taintOf } from '../src/records/playLog';
import { PlayRecorder, causeOf } from '../src/records/playRecord';
import type { GameRecord, Snapshot } from '../src/records/playRecord';
import { countable, describeDown, dwellByMap, formatDuration, mapTable, median, placeLabel } from '../src/records/recordStats';
import { loadRecords, MAX_RECORDS, RECORDS_KEY, saveRecord, upsert } from '../src/records/recordStore';
import type { StorageLike } from '../src/records/recordStore';
import { snapshotOf } from '../src/records/snapshot';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { SimEvent } from '../src/sim/simulation';

// 플레이테스트 기록(2026-12-15 개발 담당 결정). 기록을 쌓고 합치는 셈은 Phaser 없이 돈다.

beforeAll(async () => {
  await initPhysics();
});

function snap(over: Partial<Snapshot> = {}): Snapshot {
  return {
    spot: { map: 'gi-a', x: 1, y: 2 },
    lights: 3,
    weaponsHeld: [],
    bossPicks: [],
    duels: [],
    eliminated: null,
    finale: null,
    ...over,
  };
}

function fakeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

describe('판 기록 쌓기', () => {
  it('맵에 들어간 때를 적고, 같은 맵 안에서는 다시 적지 않는다', () => {
    const rec = new PlayRecorder(1000, []);
    rec.observe(snap(), []);
    rec.advance(500);
    rec.observe(snap({ spot: { map: 'gi-a', x: 5, y: 2 } }), []);
    rec.advance(500);
    rec.observe(snap({ spot: { map: 'gi-b', x: 0, y: 0 } }), []);
    expect(rec.record.visits).toEqual([
      { map: 'gi-a', t: 0 },
      { map: 'gi-b', t: 1000 },
    ]);
    rec.advance(2000);
    rec.finish({ kind: 'closed' }, 9000);
    expect([...dwellByMap(rec.record)]).toEqual([
      ['gi-a', 1000],
      ['gi-b', 2000],
    ]);
  });

  it('그림 밖을 지나는 동안은 방금 있던 맵에 머문 것으로 본다', () => {
    const rec = new PlayRecorder(0, []);
    rec.observe(snap(), []);
    rec.advance(1000);
    rec.observe(snap({ spot: { map: '방 5', x: 5, y: 9, outside: true } }), []);
    rec.advance(1000);
    rec.observe(snap(), []);
    expect(rec.record.visits).toEqual([{ map: 'gi-a', t: 0 }]);
  });

  it('쓰러진 때와 자리와 원인을 적고, 회귀한 뒤 남은 불빛 수를 채운다', () => {
    const rec = new PlayRecorder(0, []);
    rec.observe(snap(), []);
    rec.advance(3000);
    rec.observe(snap({ spot: { map: 'gi-a', x: 22.1649, y: 8.071 } }), ['boulder-hit', 'down']);
    expect(rec.record.downs).toEqual([{ t: 3000, map: 'gi-a', x: 22.16, y: 8.07, cause: 'boulder', lightsLeft: null, eliminated: false }]);
    rec.advance(2000);
    rec.observe(snap({ lights: 2 }), ['cut', 'rewind']);
    expect(rec.record.downs[0].lightsLeft).toBe(2);
  });

  it('같은 쓰러짐을 두 번 세지 않고, 싸우는 중이면 싸움을 원인으로 적는다', () => {
    const rec = new PlayRecorder(0, []);
    const fighting = snap({ duels: [{ id: 'scene-8-duel', phase: 'downed' }] });
    rec.observe(fighting, []);
    rec.advance(100);
    rec.observe(fighting, ['down', 'down']);
    expect(rec.record.downs).toHaveLength(1);
    expect(rec.record.downs[0].cause).toBe('duel:scene-8-duel');
    expect(causeOf(null, { cause: 'trap', t: 0 }, 5000)).toBe('unknown');
    expect(causeOf(null, { cause: 'trap', t: 0 }, 3000)).toBe('trap');
  });

  it('잔상을 골라 돌아가면 쓰러진 것으로 적고, 몇 초 전의 잔상이었는지를 함께 적는다', () => {
    const rec = new PlayRecorder(0, []);
    const fighting = snap({ duels: [{ id: 'scene-8-duel', phase: 'fighting' }] });
    rec.observe(fighting, []);
    rec.advance(9000);
    rec.observe(fighting, ['recall-open']);
    rec.advance(2000);
    rec.observe({ ...fighting, lights: 2, echo: 20 }, ['recall-go']);
    rec.observe({ ...fighting, lights: 2, echo: 20 }, ['recall-arrive', 'rewind']);
    expect(rec.record.downs).toEqual([{ t: 9000, map: 'gi-a', x: 1, y: 2, cause: 'duel:scene-8-duel', lightsLeft: 2, eliminated: false, echo: 20 }]);
    expect(describeDown(rec.record.downs[0])).toMatch(/, 20초 전으로 돌아감$/);
  });

  it('잔상을 고르지 않고 흘려보냈으면 그 타에 정말 쓰러졌을 때만 적는다', () => {
    const rec = new PlayRecorder(0, []);
    const fighting = snap({ duels: [{ id: 'scene-8-duel', phase: 'fighting' }] });
    rec.observe(fighting, []);
    rec.observe(fighting, ['recall-open']);
    rec.advance(5000);
    rec.observe(fighting, ['recall-lapse']);
    expect(rec.record.downs).toHaveLength(0);
    rec.advance(50);
    rec.observe(fighting, ['down']);
    rec.advance(2000);
    rec.observe({ ...fighting, eliminated: 'duel' }, []);
    expect(rec.record.downs).toHaveLength(1);
    expect(rec.record.downs[0]).toMatchObject({ t: 5050, lightsLeft: null, eliminated: true });
  });

  it('끊긴 다리에서 빠진 것은 쓰러짐과 따로 센다', () => {
    const rec = new PlayRecorder(0, []);
    rec.observe(snap(), ['bridge-fall']);
    rec.observe(snap({ lights: 2 }), ['rewind']);
    expect(rec.record.bridgeFalls).toHaveLength(1);
    expect(rec.record.downs).toHaveLength(0);
  });

  it('무기를 얻은 때를 적되 처음부터 지닌 것은 적지 않는다', () => {
    const rec = new PlayRecorder(0, []);
    rec.observe(snap({ weaponsHeld: ['hidden'] }), []);
    rec.advance(4000);
    rec.observe(snap({ weaponsHeld: ['hidden', 'cutter'] }), ['weapon-taken']);
    expect(rec.record.weapons).toEqual([{ t: 4000, kind: 'cutter' }]);
  });

  it('보스전 접수에서 맡긴 무기를 결투장에 들어설 때 적는다', () => {
    const rec = new PlayRecorder(0, []);
    rec.observe(snap({ bossPicks: ['heavy', 'cutter'] }), ['arena-entrance']);
    expect(rec.record.picks).toEqual({ t: 0, kinds: ['heavy', 'cutter'] });
  });

  it('싸움의 시작과 끝, 이겼는지, 다친 수를 적는다', () => {
    const rec = new PlayRecorder(0, []);
    rec.observe(snap({ duels: [{ id: 'd', phase: 'waiting' }] }), []);
    rec.advance(1000);
    rec.observe(snap({ duels: [{ id: 'd', phase: 'fighting' }] }), ['duel-start']);
    rec.advance(1000);
    rec.observe(snap({ duels: [{ id: 'd', phase: 'fighting' }] }), ['tori-hurt', 'tori-hurt']);
    rec.advance(1000);
    rec.observe(snap({ duels: [{ id: 'd', phase: 'won' }] }), ['won']);
    expect(rec.record.duels).toEqual([{ id: 'd', startT: 1000, endT: 3000, result: 'won', hurt: 2 }]);
  });

  it('싸우다 쓰러져 회귀하면 그 시도를 끝내고, 다시 싸우면 새로 적는다', () => {
    const rec = new PlayRecorder(0, []);
    const phase = (p: string): Snapshot => snap({ duels: [{ id: 'd', phase: p }] });
    rec.observe(phase('fighting'), []);
    rec.advance(500);
    rec.observe(phase('downed'), ['down']);
    rec.advance(500);
    rec.observe(phase('cut'), ['cut']);
    rec.observe(phase('waiting'), ['rewind']);
    rec.advance(500);
    rec.observe(phase('fighting'), []);
    expect(rec.record.duels.map((d) => d.result)).toEqual(['cut', null]);
  });

  it('탈락하면 빠른 엔딩으로 끝내고 마지막 쓰러짐에 탈락을 적는다', () => {
    const rec = new PlayRecorder(0, []);
    rec.observe(snap(), ['down']);
    rec.observe(snap({ eliminated: 'road' }), []);
    expect(rec.record.end).toEqual({ kind: 'early', where: 'road' });
    expect(rec.record.downs[0].eliminated).toBe(true);
    // 끝난 판은 더 쌓이지 않는다
    rec.advance(1000);
    rec.observe(snap({ spot: { map: 'x', x: 0, y: 0 } }), ['down']);
    expect(rec.record.downs).toHaveLength(1);
    expect(rec.record.playMs).toBe(0);
  });

  it('엔딩을 고르면 그 엔딩으로 끝내고, 고르기 전에 닫으면 선택지가 떴던 쪽을 남긴다', () => {
    const picked = new PlayRecorder(0, []);
    picked.observe(snap({ finale: 'won' }), []);
    picked.chooseEnding('B');
    expect(picked.record.end).toEqual({ kind: 'ending', id: 'B' });
    picked.finish({ kind: 'closed' });
    expect(picked.record.end).toEqual({ kind: 'ending', id: 'B' });

    const closed = new PlayRecorder(0, []);
    closed.observe(snap({ finale: 'lost' }), []);
    closed.finish({ kind: 'closed' }, 5);
    expect(closed.record.end).toEqual({ kind: 'closed' });
    expect(closed.record.finale).toBe('lost');
    expect(closed.record.endedAt).toBe(5);
  });
});

describe('저장', () => {
  it('판마다 한 항목으로 두고 최근 50판만 남긴다', () => {
    const storage = fakeStorage();
    for (let i = 0; i < MAX_RECORDS + 5; i += 1) saveRecord(new PlayRecorder(i, [], `g${i}`).record, storage);
    const records = loadRecords(storage);
    expect(records).toHaveLength(MAX_RECORDS);
    expect(records[0].id).toBe('g5');
    expect(records.at(-1)?.id).toBe(`g${MAX_RECORDS + 4}`);
  });

  it('같은 판을 다시 저장하면 그 항목을 바꾼다', () => {
    const rec = new PlayRecorder(1, [], 'same');
    const first = upsert([], rec.record);
    rec.advance(1000);
    const second = upsert(first, { ...rec.record });
    expect(second).toHaveLength(1);
    expect(second[0].playMs).toBe(1000);
  });

  it('저장소를 못 쓰거나 값이 깨져 있어도 던지지 않는다', () => {
    expect(loadRecords(null)).toEqual([]);
    expect(saveRecord(new PlayRecorder(0, []).record, null)).toBe(false);
    const broken = fakeStorage();
    broken.data.set(RECORDS_KEY, '{깨짐');
    expect(loadRecords(broken)).toEqual([]);
    broken.data.set(RECORDS_KEY, JSON.stringify([{ nope: 1 }, 5]));
    expect(loadRecords(broken)).toEqual([]);
    const full: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    };
    expect(saveRecord(new PlayRecorder(0, []).record, full)).toBe(false);
    const log = new PlayLog([], full);
    log.observe(snap(), ['down']);
    log.leave({ kind: 'closed' });
  });

  it('PlayLog는 창을 닫을 때까지의 기록을 남긴다', () => {
    const storage = fakeStorage();
    const log = new PlayLog([], storage, () => 42);
    log.advance(1000);
    log.advance(1000);
    log.advance(5000);
    log.observe(snap(), ['down']);
    log.leave({ kind: 'closed' });
    const [record] = loadRecords(storage);
    expect(record.end).toEqual({ kind: 'closed' });
    expect(record.endedAt).toBe(42);
    // 한 프레임에 1초까지만 더한다(탭을 떠났다 돌아온 프레임이 시간을 부풀리지 않게)
    expect(record.playMs).toBe(3000);
    expect(record.downs).toHaveLength(1);
  });

  it('처음부터 다시 하면 이전 판을 끝내고 새 판을 적는다', () => {
    const storage = fakeStorage();
    const log = new PlayLog([], storage);
    log.begin();
    const records = loadRecords(storage);
    expect(records).toHaveLength(2);
    expect(records[0].end).toEqual({ kind: 'restart' });
    expect(records[1].end).toBeNull();
  });

  it('디버그와 주소 값으로 연 판은 표시하고 합친 표에서 뺀다', () => {
    expect(taintOf(new URLSearchParams(''), { debug: false })).toEqual([]);
    expect(taintOf(new URLSearchParams('debug=1&at=a:1,2&cfg=x'), { debug: true, at: { x: 1, y: 2 }, scene: 4 })).toEqual(['debug', 'at', 'scene', 'cfg']);
    const a = new PlayRecorder(0, []).record;
    const b = new PlayRecorder(1, ['debug']).record;
    expect(countable([a, b])).toEqual([a]);
  });
});

describe('합치기', () => {
  function game(visits: [string, number][], downs: [string, number][], playMs: number): GameRecord {
    const rec = new PlayRecorder(0, []);
    for (const [map, t] of visits) {
      rec.advance(t - rec.record.playMs);
      rec.observe(snap({ spot: { map, x: 0, y: 0 } }), []);
    }
    void downs;
    return { ...rec.record, playMs, downs: downs.map(([map, t]) => ({ t, map, x: 1, y: 1, cause: 'trap', lightsLeft: 2, eliminated: false })) };
  }

  it('맵마다 머문 시간의 가운데 값과 쓰러진 수를 센다', () => {
    const games = [
      { ...game([['a', 0], ['b', 1000]], [['b', 1500]], 4000) },
      { ...game([['a', 0], ['b', 3000]], [['b', 3100], ['a', 100]], 7000) },
      { ...game([['a', 0]], [], 2000) },
    ];
    const rows = mapTable(games);
    const b = rows.find((row) => row.map === 'b')!;
    expect(b.games).toBe(2);
    expect(b.downs).toBe(2);
    expect(b.medianDwellMs).toBe(3500);
    const a = rows.find((row) => row.map === 'a')!;
    expect(a.downs).toBe(1);
    expect(a.medianDwellMs).toBe(2000);
    expect(rows[0].map).toBe('b');
  });

  it('가운데 값과 시간 표기', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(formatDuration(125_000)).toBe('2분 05초');
    expect(formatDuration(9000)).toBe('9초');
  });
});

describe('시뮬레이션에서 읽기', () => {
  const m = (px: number): number => px / 150;
  const LEFT = m(GI_BRIDGE_GAP.left);
  const DECK = m(GI_BRIDGE_GAP.deck);
  const BRIDGE: RoomData = { ...GI_SECTION, guards: [], traps: [], boulders: [], spawn: { x: LEFT - 6, y: DECK - 0.6 } };

  it('끊긴 다리에 걸어 빠지면 빠진 수와 회귀 뒤 불빛이 기록에 남는다', () => {
    const config = cloneConfig(DEFAULTS);
    const sim = new Simulation(config, BRIDGE, 'B', { checkpoints: [2] });
    const input = createInputState();
    const rec = new PlayRecorder(0, []);
    const events: SimEvent[] = [];
    input.moveX = 1;
    for (let i = 0; i < 60 / FIXED_DT; i += 1) {
      sim.step(input);
      rec.advance(FIXED_DT * 1000);
      const drained = sim.drainEvents();
      events.push(...drained);
      rec.observe(snapshotOf(sim, config), drained);
      if (events.includes('rewind') || rec.ended) break;
    }
    expect(events).toContain('bridge-fall');
    expect(rec.record.bridgeFalls).toHaveLength(1);
    expect(rec.record.bridgeFalls[0].map).toBe('gi-hall-1');
    // 떨어지는 동안 어느 그림에도 들지 않지만 "방 5"에 들른 것으로 적지 않는다
    expect(rec.record.visits.map(({ map }) => map)).toEqual(['gi-hall-1']);
  });
});

describe('기록 보기', () => {
  it('클래스 이름이 모두 records로 시작해 게임의 style.css가 걸리지 않는다(known-issues 144번)', () => {
    const source = readFileSync(new URL('../src/ui/recordsView.ts', import.meta.url), 'utf8');
    const names = [...source.matchAll(/(?:element|button)\(\s*'[^']*',\s*'([^']+)'/g)].flatMap((match) => match[1].split(' '));
    expect(names).toContain('records-clear');
    expect(names.filter((name) => !name.startsWith('records'))).toEqual([]);
  });

  it('화면 전체를 덮는 게임 상자를 이 화면에서는 치운다(known-issues 144번)', () => {
    const css = readFileSync(new URL('../src/ui/recordsView.css', import.meta.url), 'utf8');
    expect(css).toMatch(/html\.records-page #game,\s*html\.records-page #hud \{\s*display: none;/);
  });

  it('맵 그림마다 부르는 이름이 있고, 쓰러진 자리는 주소의 at에 넣을 수 있게 적는다', () => {
    const unnamed = (GI_SECTION.backdrops ?? []).map(({ file }) => file).filter((file) => placeLabel(file) === file);
    expect(unnamed).toEqual([]);
    const down = { t: 0, map: 'gi-hall-1', x: 22.16, y: 8.07, cause: 'guard' as const, lightsLeft: 1, eliminated: false };
    expect(describeDown(down)).toBe('끊긴 다리에서 경비 몬스터 (gi-hall-1:22.2,8.1)');
  });
});
