import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { MAP_VIEW } from '../src/config/mapView';
import { parseShare, withAt, withoutAt } from '../src/config/share';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import {
  addressAt,
  cutLinks,
  formatAt,
  layoutSheet,
  mapIdAt,
  parseAt,
  roomAt,
  roomOfPicture,
  sheetBounds,
  spotOf,
  standBody,
  standDistance,
  standSpot,
  toSheet,
  verticalSpan,
} from '../src/rooms/mapSheet';
import { ROOMS, roomByNumber } from '../src/rooms/rooms';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import { WALL_WIDTH } from '../src/sim/duel';
import { Simulation } from '../src/sim/simulation';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

const BODY = standBody(DEFAULTS.torso, MAP_VIEW.stand, { width: WALL_WIDTH, height: DEFAULTS.duel.wallHeight });
const m = (px: number): number => px / 150;
const LAYOUT = layoutSheet([GI_SECTION, ...ROOMS.filter((r) => r !== GI_SECTION)], MAP_VIEW.roomGap);

describe('전체 맵의 배치', () => {
  it('방 5는 제자리에, 방 4는 그 아래에 왼쪽 끝을 맞춰 놓는다', () => {
    const [first, second] = LAYOUT;
    expect(first.room.number).toBe(5);
    expect(first.offset).toEqual({ x: 0, y: 0 });
    expect(second.room.number).toBe(4);
    expect(second.room.bounds.left + second.offset.x).toBeCloseTo(GI_SECTION.bounds.left);
    expect(second.room.bounds.top + second.offset.y).toBeCloseTo(GI_SECTION.bounds.bottom + MAP_VIEW.roomGap);
    const all = sheetBounds(LAYOUT);
    expect(all.bottom).toBeGreaterThan(GI_SECTION.bounds.bottom + MAP_VIEW.roomGap);
  });

  it('시트의 점이 어느 방의 어느 자리인지 찾고, 방 사이의 빈자리는 맵 밖이다', () => {
    const four = LAYOUT[1];
    const spawn4 = toSheet(four, four.room.spawn);
    expect(roomAt(LAYOUT, spawn4)?.entry.room.number).toBe(4);
    expect(roomAt(LAYOUT, spawn4)?.local).toEqual(four.room.spawn);
    expect(roomAt(LAYOUT, GI_SECTION.spawn)?.entry.room.number).toBe(5);
    expect(roomAt(LAYOUT, { x: 0, y: GI_SECTION.bounds.bottom + MAP_VIEW.roomGap / 2 })).toBeNull();
  });

  it('맵 식별자는 그림 파일 이름이고, 겹친 자리는 위에 그려진 그림, 그림 밖은 방 이름이다', () => {
    expect(mapIdAt(GI_SECTION, { x: m(-200), y: m(300) })).toBe('gi-hall-1');
    // 마을 둘째 장이 첫째 장의 오른쪽 47px을 덮는다
    expect(mapIdAt(GI_SECTION, { x: m(-4820), y: m(1500) })).toBe('gi-village-2');
    expect(mapIdAt(GI_SECTION, { x: m(4500), y: m(2000) })).toBe('방 5');
    expect(mapIdAt(roomByNumber(4), { x: 3, y: 5 })).toBe('방 4');
  });
});

describe('주소의 at', () => {
  // 등이 달린 방(gi-hall-3)의 오른쪽 끝. 그림의 왼쪽 위는 피그마 (5076, -473)이다
  const HALL_3_END: Point = { x: m(8400), y: m(738) };
  // 그림 사이의 빈자리. 어느 그림에도 들지 않는다
  const GAP: Point = { x: m(4500), y: m(2000) };
  const PAGE = 'https://example.test/tori/';

  it('"그림:x,y"와 "x,y"를 미터로 읽고, 모양이 맞지 않으면 버린다', () => {
    expect(parseAt('gi-hall-3:22.16,8.07')).toEqual({ picture: 'gi-hall-3', x: 22.16, y: 8.07 });
    expect(parseAt('12.5,-3.25')).toEqual({ x: 12.5, y: -3.25 });
    expect(parseAt(' -1 , 2 ')).toEqual({ x: -1, y: 2 });
    const bad = [null, '', 'abc', '1', '1,2,3', '1e3,2', 'NaN,1', '1,', ':1,2', 'gi hall:1,2', 'a:b:1,2', 'gi-hall-3:', 'gi-hall-3:1'];
    for (const text of bad) expect(parseAt(text), String(text)).toBeNull();
  });

  it('맵 그림 안의 자리는 그 그림의 이름과 왼쪽 위에서 잰 자리로 적고, 그림 밖은 방의 좌표로 적는다', () => {
    expect(formatAt(addressAt(GI_SECTION, HALL_3_END))).toBe('gi-hall-3:22.16,8.07');
    // 겹친 자리는 위에 그려진 그림에서 잰다(mapIdAt과 같다)
    expect(addressAt(GI_SECTION, { x: m(-4820), y: m(1500) }).picture).toBe('gi-village-2');
    expect(addressAt(GI_SECTION, GAP)).toEqual(GAP);
    expect(formatAt(addressAt(roomByNumber(4), { x: 3, y: 5 }))).toBe('3.00,5.00');
    expect(formatAt({ x: -0.001, y: 2 })).toBe('0.00,2.00');
  });

  it('그림 이름은 모든 방을 통틀어 하나씩만 있고, 이름으로 방을 찾는다', () => {
    const files = ROOMS.flatMap((r) => (r.backdrops ?? []).map((b) => b.file));
    expect(new Set(files).size).toBe(files.length);
    expect(roomOfPicture(ROOMS, 'gi-hall-3')).toBe(5);
    expect(roomOfPicture(ROOMS, 'gi-hall-9')).toBeNull();
  });

  it('적은 자리를 다시 읽으면 같은 방의 같은 자리다', () => {
    for (const spot of [HALL_3_END, { x: m(-7000), y: m(1813) }, GAP]) {
      const session = parseShare(new URL(withAt(PAGE, GI_SECTION, spot)).search, true);
      expect(session.room).toBe(5);
      const back = spotOf(roomByNumber(session.room), session.at!);
      expect(Math.abs(back!.x - spot.x)).toBeLessThanOrEqual(0.005 + 1e-9);
      expect(Math.abs(back!.y - spot.y)).toBeLessThanOrEqual(0.005 + 1e-9);
    }
    expect(spotOf(GI_SECTION, { picture: 'gi-hall-9', x: 1, y: 1 })).toBeNull();
  });

  it('그림을 통째로 옮겨도 그림 안의 같은 자리를 가리킨다', () => {
    const at = addressAt(GI_SECTION, HALL_3_END);
    const backdrops = GI_SECTION.backdrops?.map((b) => (b.file === 'gi-hall-3' ? { ...b, x: b.x + 10, y: b.y - 2 } : b));
    const moved: RoomData = { ...GI_SECTION, backdrops };
    expect(spotOf(moved, at)).toEqual({ x: expect.closeTo(HALL_3_END.x + 10), y: expect.closeTo(HALL_3_END.y - 2) });
  });

  it('그림 안의 자리는 room을 지우고 그림 이름으로 적으며, 다른 값과 쉼표, 쌍점은 그대로 둔다', () => {
    expect(withAt(`${PAGE}?debug=1&room=4&cfg=abc&at=1,1`, GI_SECTION, HALL_3_END)).toBe(`${PAGE}?debug=1&cfg=abc&at=gi-hall-3:22.16,8.07`);
    expect(withAt(`${PAGE}?debug=1`, roomByNumber(4), { x: 3, y: 5 })).toBe(`${PAGE}?debug=1&room=4&at=3.00,5.00`);
  });

  it('처음부터, 첫 화면으로, 방 이동에서는 at을 지우고, room은 방 5면 지우고 아니면 지금 방으로 적는다', () => {
    expect(withoutAt(`${PAGE}?debug=1&cfg=abc&at=gi-hall-3:22.16,8.07`, 5)).toBe(`${PAGE}?debug=1&cfg=abc`);
    expect(withoutAt(`${PAGE}?debug=1&room=5&at=1.00,2.00`, 5)).toBe(`${PAGE}?debug=1`);
    expect(withoutAt(`${PAGE}?debug=1&at=gi-hall-3:22.16,8.07`, 4)).toBe(`${PAGE}?debug=1&room=4`);
    expect(withoutAt(`${PAGE}?scheme=A&room=4`, 4)).toBe(`${PAGE}?scheme=A&room=4`);
    expect(withoutAt(PAGE, 5)).toBe(PAGE);
  });

  it('디버그 키가 켜져 있을 때만 at을 받고, 그림 이름이 있으면 그 그림이 놓인 방에서 시작한다', () => {
    expect(parseShare('?room=4&at=3,5', true)).toMatchObject({ room: 4, at: { x: 3, y: 5 } });
    expect(parseShare('?room=4&at=3,5', false).at).toBeUndefined();
    expect(parseShare('?debug=1&at=3,5', false).at).toEqual({ x: 3, y: 5 });
    expect(parseShare('?debug=1&at=oops', false).at).toBeUndefined();
    expect(parseShare('?debug=1&room=4&at=gi-hall-3:22.16,8.07', false)).toMatchObject({ room: 5, at: { picture: 'gi-hall-3', x: 22.16, y: 8.07 } });
    // 없는 그림이면 방은 주소의 room을 따르고, 시작할 때 알린다(RoomScene의 startAtAddress)
    expect(parseShare('?debug=1&room=4&at=gi-hall-9:1,1', false)).toMatchObject({ room: 4, at: { picture: 'gi-hall-9' } });
  });
});

describe('설 자리 찾기', () => {
  const FLAT: RoomData = room([ground(-1.5, 0, 12), ground(0, 20), ground(20, 22, 1.5, 1.5)]);

  it('누른 x의 위아래에서 가장 가까운 땅 윗면에 선다', () => {
    expect(standSpot(FLAT, { x: 10, y: -3 }, BODY)).toMatchObject({ x: 10, y: expect.closeTo(0) });
    // 땅속을 눌러도 그 땅의 윗면이다
    expect(standSpot(FLAT, { x: 10, y: 1 }, BODY)).toMatchObject({ x: 10, y: expect.closeTo(0) });
    expect(standSpot(FLAT, { x: 21, y: -5 }, BODY)?.y).toBeCloseTo(-1.5);
  });

  it('벽 옆을 누르면 몸이 들어가는 자리까지 옆으로 옮긴다', () => {
    const spot = standSpot(FLAT, { x: 0.05, y: -1 }, BODY);
    expect(spot).not.toBeNull();
    expect(spot!.x).toBeGreaterThanOrEqual(BODY.width / 2 - 1e-9);
    expect(spot!.y).toBeCloseTo(0);
  });

  it('낮은 천장 밑은 비켜서 서고, 그 밑에 자리가 없으면 위의 땅에 선다', () => {
    const low: RoomData = room([ground(0, 20), { points: [{ x: 4, y: -0.3 }, { x: 8, y: -0.3 }, { x: 8, y: -0.1 }, { x: 4, y: -0.1 }], surface: 'normal' }]);
    // 천장 판 밑(0.1m 위)에는 몸이 들어가지 않으므로 판 위에 선다
    expect(standSpot(low, { x: 6, y: -0.05 }, BODY)?.y).toBeCloseTo(-0.3);
  });

  it('방 밖이거나 세로줄에 땅이 없으면 null이다', () => {
    expect(standSpot(FLAT, { x: 50, y: -1 }, BODY)).toBeNull();
    expect(standSpot(FLAT, { x: -5, y: -1 }, BODY)).toBeNull();
    expect(standSpot(FLAT, { x: 10, y: -50 }, BODY)).toBeNull();
  });
});

/** 맵 그림마다 가로로 고르게 count군데, 세로로 세 높이(위 4분의 1, 가운데, 아래 4분의 1)를 누른 자리 */
function samples(data: RoomData, count = 10): { label: string; at: Point }[] {
  const rects = (data.backdrops ?? []).map(({ file, x, y, width, height }) => ({ file, x, y, width, height }));
  if (rects.length === 0) {
    const { left, right, top, bottom } = data.bounds;
    rects.push({ file: `방 ${data.number}`, x: left, y: top, width: right - left, height: bottom - top });
  }
  return rects.flatMap(({ file, x, y, width, height }) =>
    Array.from({ length: count }, (_, i) =>
      [0.25, 0.5, 0.75].map((v) => ({ label: `${file} ${i} ${v}`, at: { x: x + ((i + 0.5) / count) * width, y: y + height * v } })),
    ).flat(),
  );
}

describe('순간이동', () => {
  for (const data of ROOMS) {
    it(`방 ${data.number}: 맵마다 누른 자리에 서고, 1초 동안 가만히 두어도 그 자리에 서 있다`, () => {
      const config = cloneConfig(DEFAULTS);
      // 결투는 이긴 것으로, 경비 몬스터는 쓰러뜨린 것으로 두어 상대가 끼어들지 않게 한다. 결투장 벽은 standSpot이 비킨다(아래 테스트).
      // 경비 몬스터의 벽과 #3의 덩굴 벽은 방 데이터의 땅이 아니라서 standSpot이 비키지 않는다(묶음 거, 너). 덩굴 벽은 연 것으로 둔다.
      // 구덩이와 가시 띠(묶음 레)는 뺀다. 그 위를 누르면 마지막으로 디딘 자리로 돌아간다
      // 리프트(10절 5단계)도 뺀다. 판 위에 서면 0.4초 뒤에 반대쪽 끝으로 싣고 간다
      const plain: RoomData = { ...data, pits: [], lifts: [] };
      const sim = new Simulation(config, plain, 'B', {
        duelsWon: data.duels.map(({ id }) => id),
        guardsDown: (data.guards ?? []).map(({ id }) => id),
        wallsOpened: (data.vineWalls ?? []).map(({ id }) => id),
      });
      const input = createInputState();
      const lift = standDistance(config.torso);
      let placed = 0;
      const wrong: string[] = [];
      for (const { label, at } of samples(data)) {
        const spot = standSpot(data, at, BODY);
        if (!spot) continue;
        placed += 1;
        sim.enterRoom(plain, { x: spot.x, y: spot.y - lift });
        for (let i = 0; i < Math.round(1 / FIXED_DT); i += 1) sim.step(input);
        const { x, y } = sim.tori.position;
        const [dx, dy] = [x - spot.x, y - (spot.y - lift)];
        // 몸통 중심이 땅속에 있으면 낀 것이다
        const buried = data.terrain.some(({ points }) => {
          const span = verticalSpan(points, x);
          return span !== null && span[0] < y && span[1] > y;
        });
        // 폭 0.27~0.47m의 좁은 계단 칸과 44도 비탈에서는 몸(디디는 길이 0.7m)이 옆 칸이나 비탈 바깥으로 0.35m 안에서 밀려 선다(2026-12-05 측정)
        if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35 || !sim.tori.grounded || buried) {
          wrong.push(`${label} (${(spot.x * 150).toFixed(0)}, ${(spot.y * 150).toFixed(0)})px: dx ${dx.toFixed(2)}, dy ${dy.toFixed(2)}, ${sim.tori.grounded ? '섬' : '뜸'}${buried ? ', 땅속' : ''}`);
        }
      }
      expect(wrong).toEqual([]);
      expect(placed).toBeGreaterThanOrEqual(Math.min(4, samples(data).length));
    }, 120_000);
  }

  it('꼬리 상태와 체크포인트는 그대로다', () => {
    const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', { lights: 1 });
    const before = JSON.stringify(sim.checkpoint);
    const spot = standSpot(GI_SECTION, { x: m(-200), y: m(300) }, BODY)!;
    sim.enterRoom(GI_SECTION, { x: spot.x, y: spot.y - standDistance(DEFAULTS.torso) });
    expect(sim.state.lights).toBe(1);
    expect(JSON.stringify(sim.checkpoint)).toBe(before);
  });
});

describe('문과 결투장 벽', () => {
  it('인물의 문 자리를 누르면 문 옆으로 비켜 선다', () => {
    const data = roomByNumber(4);
    const { door } = data.talkers[0];
    const spot = standSpot(data, { x: door!.x, y: door!.y - 1 }, BODY)!;
    expect(Math.abs(spot.x - door!.x)).toBeGreaterThanOrEqual(door!.width / 2 + BODY.width / 2 - 1e-9);
  });

  it('결투장 벽 자리를 누르면 벽 안쪽으로 비켜 선다', () => {
    const [duel] = GI_SECTION.duels;
    const spot = standSpot(GI_SECTION, { x: duel.right - 0.05, y: duel.floorY - 1 }, BODY)!;
    expect(spot.x).toBeLessThanOrEqual(duel.right - WALL_WIDTH / 2 - BODY.width / 2 + 1e-9);
    expect(spot.y).toBeCloseTo(duel.floorY);
  });
});

describe('끊기는 선의 이어짐', () => {
  const { links, deadEnds } = cutLinks(GI_SECTION, BODY, MAP_VIEW.cutProbe);
  const at = (x: number) => (link: { cut: { x: number } }): boolean => Math.abs(link.cut.x - m(x)) < 1e-6;

  it('다리 그림의 양쪽 끝은 땅 높이에서 이어진다', () => {
    expect(links.filter(at(-1654))).toHaveLength(1);
    expect(links.filter(at(1242))).toHaveLength(1);
    expect(deadEnds.filter(at(-1654))).toEqual([]);
    expect(deadEnds.filter(at(1242))).toEqual([]);
  });

  it('위층 왼쪽 두 방은 지붕 높이의 비탈로만 이어지고, 왼쪽 방의 바닥은 막힌 끝이다', () => {
    const [roof] = links.filter(at(3110));
    expect(roof.from.y).toBeCloseTo(m(-3230), 0);
    const ends = deadEnds.filter(at(3110));
    expect(ends.map(({ side, at: p }) => [side, Math.round(p.y * 150)])).toEqual([[-1, -2215]]);
  });
});
