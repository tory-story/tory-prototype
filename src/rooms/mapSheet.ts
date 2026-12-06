import type { BackdropData, Point, RoomData, SceneCutData, TerrainData } from './rooms';

/**
 * 개발자용 전체 맵 보기의 자리 계산(2026-12-05 사용자 요청). 그리기와 마우스는 view/mapScene.ts가 맡고, 여기는 Phaser 없이
 * Node에서 테스트한다(CLAUDE.md 반드시 지킬 것 5번). 길이는 미터이고 y는 아래로 커진다.
 *
 * 방마다 좌표계가 따로라서, 모든 방을 한 장(sheet)에 나란히 놓는다. 첫 방(기 구간, 방 5)은 제자리에 두고, 나머지 방은 그 아래에
 * 왼쪽 끝을 맞춰 차례로 놓는다. 시트 좌표 = 방 좌표 + offset이다. 방 5 안의 맵 그림들은 이미 한 좌표계에 놓여 있다.
 */

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SheetRoom {
  room: RoomData;
  offset: Point;
}

/** 방들을 한 장에 놓는다. 첫 방이 제자리이고, 나머지는 바로 앞 방의 아래 끝에서 gap만큼 아래에 왼쪽 끝을 맞춰 놓는다. */
export function layoutSheet(rooms: readonly RoomData[], gap: number): SheetRoom[] {
  const placed: SheetRoom[] = [];
  for (const room of rooms) {
    const previous = placed.at(-1);
    if (!previous) {
      placed.push({ room, offset: { x: 0, y: 0 } });
      continue;
    }
    const first = placed[0];
    const left = first.room.bounds.left + first.offset.x;
    const top = previous.room.bounds.bottom + previous.offset.y + gap;
    placed.push({ room, offset: { x: left - room.bounds.left, y: top - room.bounds.top } });
  }
  return placed;
}

/** 방의 범위를 시트 좌표로 */
export function sheetRect({ room, offset }: SheetRoom): Rect {
  const { left, top, right, bottom } = room.bounds;
  return { left: left + offset.x, top: top + offset.y, right: right + offset.x, bottom: bottom + offset.y };
}

/** 모든 방을 덮는 범위(시트 좌표) */
export function sheetBounds(layout: readonly SheetRoom[]): Rect {
  const rects = layout.map(sheetRect);
  return {
    left: Math.min(...rects.map((r) => r.left)),
    top: Math.min(...rects.map((r) => r.top)),
    right: Math.max(...rects.map((r) => r.right)),
    bottom: Math.max(...rects.map((r) => r.bottom)),
  };
}

export const toSheet = ({ offset }: SheetRoom, p: Point): Point => ({ x: p.x + offset.x, y: p.y + offset.y });
export const toLocal = ({ offset }: SheetRoom, p: Point): Point => ({ x: p.x - offset.x, y: p.y - offset.y });

const inside = (r: Rect, { x, y }: Point): boolean => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

/** 시트의 한 점이 들어 있는 방과 그 방의 좌표. 어느 방의 범위에도 없으면 null(맵 밖)이다. */
export function roomAt(layout: readonly SheetRoom[], p: Point): { entry: SheetRoom; local: Point } | null {
  const entry = layout.find((e) => inside(sheetRect(e), p));
  return entry ? { entry, local: toLocal(entry, p) } : null;
}

/**
 * 방 좌표의 한 점이 들어 있는 맵 그림의 식별자(src/assets/backdrops/의 파일 이름). 겹친 자리는 위에 그려진(뒤에 적힌) 그림이다.
 * 그림 밖이면 방 이름("방 5")을 준다. 이름은 새로 짓지 않고 코드의 식별자를 그대로 쓴다.
 */
export function mapIdAt(room: RoomData, p: Point): string {
  return backdropAt(room, p)?.file ?? roomName(room);
}

/** 방 좌표의 한 점이 들어 있는 맵 그림. 겹친 자리는 위에 그려진(뒤에 적힌) 그림이고, 그림 밖이면 null이다. */
export function backdropAt(room: RoomData, p: Point): BackdropData | null {
  const backdrops = room.backdrops ?? [];
  for (let i = backdrops.length - 1; i >= 0; i -= 1) {
    const { x, y, width, height } = backdrops[i];
    if (p.x >= x && p.x <= x + width && p.y >= y && p.y <= y + height) return backdrops[i];
  }
  return null;
}

export const roomName = (room: RoomData): string => `방 ${room.number}`;

// ---- 설 자리 ----

/** 설 자리를 찾는 몸. config/mapView.ts의 stand와 토리의 치수에서 만든다(standBody). */
export interface StandBody {
  /** 몸이 차지하는 폭(m) */
  width: number;
  /** 발밑에서 위로 비어 있어야 하는 높이(m) */
  height: number;
  /** 발밑 가운데보다 이만큼 높은 땅이 몸 아래에 있어도 된다(걸어 오르는 턱, m) */
  step: number;
  /** 몸 가운데에서 옆으로 1m마다 발밑이 이만큼 더 높아도 된다(비탈) */
  slopeTan: number;
  /** 몸이 들어가지 않으면 옆으로 옮겨 보는 최대 거리(m)와 간격 */
  nudge: number;
  nudgeStep: number;
  /** 옆으로 옮길 때 같은 땅으로 보는 높이 차(m) */
  sameGround: number;
  /** 결투장 벽의 두께와 높이(m). 결투가 시작되면 닫히는 벽이라, 열려 있어도 그 자리에는 서지 않는다(대화하는 인물의 문도 같다). */
  duelWall: { width: number; height: number };
}

interface TorsoSize {
  footprint: number;
  thickness: number;
  clearance: number;
  stepHeight: number;
}

/** 토리가 서 있을 때 땅 윗면에서 몸통 중심까지(m). tori/body.ts의 standDistance와 같다. */
export const standDistance = ({ thickness, clearance }: Pick<TorsoSize, 'thickness' | 'clearance'>): number => thickness / 2 + clearance;

export function standBody(
  torso: TorsoSize,
  stand: { headroom: number; slopeTan: number; nudge: number; nudgeStep: number; sameGround: number },
  duelWall: { width: number; height: number },
): StandBody {
  return {
    duelWall,
    width: torso.footprint,
    height: standDistance(torso) + torso.thickness / 2 + stand.headroom,
    step: torso.stepHeight,
    slopeTan: stand.slopeTan,
    nudge: stand.nudge,
    nudgeStep: stand.nudgeStep,
    sameGround: stand.sameGround,
  };
}

/** 볼록 다각형이 세로선 x와 겹치는 구간 [위, 아래]. 겹치지 않으면 null이다. */
export function verticalSpan(points: readonly Point[], x: number): [top: number, bottom: number] | null {
  let top = Infinity;
  let bottom = -Infinity;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    const [lo, hi] = p.x <= q.x ? [p.x, q.x] : [q.x, p.x];
    if (x < lo || x > hi) return;
    const ys = hi === lo ? [p.y, q.y] : [p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x)];
    for (const y of ys) {
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  });
  return top <= bottom ? [top, bottom] : null;
}

/** 덮인 땅을 거를 때 윗면에서 위로 띄우는 거리(m) */
const ABOVE = 0.005;

/** 세로선 x 위의 땅 윗면들(y). 다른 땅에 덮인 윗면은 뺀다. 위에서 아래 순서다. */
export function surfacesAt(terrain: readonly TerrainData[], x: number): number[] {
  const spans = terrain.map(({ points }) => verticalSpan(points, x)).filter((s): s is [number, number] => s !== null);
  const covered = (y: number): boolean => spans.some(([top, bottom]) => top < y && bottom > y);
  return spans
    .map(([top]) => top)
    .filter((top) => !covered(top - ABOVE))
    .sort((a, b) => a - b)
    .filter((y, i, all) => i === 0 || y - all[i - 1] > ABOVE);
}

/**
 * 발밑 가운데가 (x, y)일 때 몸이 땅에 끼지 않는지. 몸의 폭을 다섯 줄로 나눠, 줄마다 발밑 위의 띠에 땅이 없는지 본다.
 * 띠의 아래 끝은 걸어 오르는 턱과 비탈만큼 위다. 줄 간격(폭 0.7m면 0.175m)은 가장 가는 땅(0.2m 발판, 0.33m 벽)보다 좁다.
 */
export function bodyFits(terrain: readonly TerrainData[], x: number, y: number, body: StandBody): boolean {
  for (let k = -2; k <= 2; k += 1) {
    const dx = (k * body.width) / 4;
    const bandTop = y - body.height;
    const bandBottom = y - body.step - Math.abs(dx) * body.slopeTan;
    for (const { points } of terrain) {
      const span = verticalSpan(points, x + dx);
      if (span && span[0] < bandBottom && span[1] > bandTop) return false;
    }
  }
  return true;
}

const box = (left: number, right: number, top: number, bottom: number): TerrainData => ({
  points: [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }],
  surface: 'normal',
});

/**
 * 땅과, 땅처럼 막는 것. 대화하는 인물의 문과 결투장의 양쪽 벽은 열리거나 닫히지만, 열려 있어도 그 자리에는 서지 않는다.
 * 2026-12-05에 방 4의 문 자리를 눌렀더니 토리가 문에 밀려 0.86m 옆에 섰다.
 */
function solids(room: RoomData, { duelWall }: StandBody): TerrainData[] {
  const doors = room.talkers.flatMap(({ door }) => (door ? [box(door.x - door.width / 2, door.x + door.width / 2, door.y - door.height, door.y)] : []));
  const walls = room.duels.flatMap(({ left, right, floorY }) =>
    [left, right].map((x) => box(x - duelWall.width / 2, x + duelWall.width / 2, floorY - duelWall.height, floorY)),
  );
  // 열쇠 문(묶음 파)도 막는 것으로 친다. 열쇠를 지녀도 문이 열리는 것은 가까이 간 뒤라서다.
  const keyDoors = (room.keyDoors ?? []).map((door) => box(door.x - door.width / 2, door.x + door.width / 2, door.y - door.height, door.y));
  return [...room.terrain, ...doors, ...keyDoors, ...walls];
}

/** 가운데에서 바깥으로 번갈아 옮겨 볼 거리: 0, +s, -s, +2s, -2s, ... */
function nudges({ nudge, nudgeStep }: StandBody): number[] {
  const out = [0];
  for (let d = nudgeStep; d <= nudge + 1e-9; d += nudgeStep) out.push(d, -d);
  return out;
}

/**
 * 방 좌표의 한 점을 눌렀을 때 토리가 설 자리(발밑 가운데, 땅 윗면 위). 누른 x의 위아래에서 가장 가까운 땅 윗면부터 보고,
 * 몸이 들어가지 않으면(벽 옆, 낮은 천장) 같은 땅을 따라 옆으로 조금씩 옮겨 본다. 방의 범위 밖이거나 설 땅이 없으면 null이다.
 */
export function standSpot(room: RoomData, p: Point, body: StandBody): Point | null {
  const { left, right, top, bottom } = room.bounds;
  if (p.x < left || p.x > right || p.y < top || p.y > bottom) return null;
  const inRoom = (x: number, y: number): boolean => x >= left && x <= right && y - body.height >= top && y <= bottom;
  const solid = solids(room, body);
  const near = surfacesAt(room.terrain, p.x).sort((a, b) => Math.abs(a - p.y) - Math.abs(b - p.y));
  for (const ground of near) {
    for (const d of nudges(body)) {
      const x = p.x + d;
      const candidates = surfacesAt(room.terrain, x).filter((y) => Math.abs(y - ground) <= body.sameGround);
      const y = candidates.sort((a, b) => Math.abs(a - ground) - Math.abs(b - ground))[0];
      if (y !== undefined && inRoom(x, y) && bodyFits(solid, x, y, body)) return { x, y };
    }
  }
  return null;
}

// ---- 끊기는 선 ----

/** 끊기는 선을 넘어 이어지는 두 자리(방 좌표, 땅 윗면). from이 선의 왼쪽이다. */
export interface CutLink {
  cut: SceneCutData;
  from: Point;
  to: Point;
}

/** 끊기는 선 앞까지 땅이 이어지는데 선 너머에 이어지는 땅이 없는 자리. side는 선의 왼쪽(-1)과 오른쪽(1)이다. */
export interface DeadEnd {
  cut: SceneCutData;
  at: Point;
  side: -1 | 1;
}

/**
 * 끊기는 선마다 양쪽으로 probe만큼 떨어진 세로줄에서, 선의 높이 범위 안에 토리가 설 수 있는 땅을 찾는다.
 * 양쪽 땅의 높이 차가 걸어서 지나갈 만하면(probe만큼 비탈을 오르고 턱 하나를 더 오르는 높이) 이어진 곳이고,
 * 짝이 없는 땅은 막힌 끝이다. 예를 들어 위층 왼쪽 끝 방의 바닥은 선 너머가 건물 밑이라 막힌 끝으로 나온다.
 */
export function cutLinks(room: RoomData, body: StandBody, probe: number): { links: CutLink[]; deadEnds: DeadEnd[] } {
  const links: CutLink[] = [];
  const deadEnds: DeadEnd[] = [];
  const reach = probe * body.slopeTan + body.step;
  for (const cut of room.sceneCuts ?? []) {
    const grounds = (x: number): Point[] =>
      surfacesAt(room.terrain, x)
        .filter((y) => y >= cut.top && y <= cut.bottom && bodyFits(room.terrain, x, y, body))
        .map((y) => ({ x, y }));
    const left = grounds(cut.x - probe);
    const right = grounds(cut.x + probe);
    const matched = new Set<Point>();
    for (const from of left) {
      const to = right
        .filter((r) => Math.abs(r.y - from.y) <= reach)
        .sort((a, b) => Math.abs(a.y - from.y) - Math.abs(b.y - from.y))[0];
      if (to) {
        links.push({ cut, from, to });
        matched.add(to);
      } else {
        deadEnds.push({ cut, at: from, side: -1 });
      }
    }
    for (const at of right) if (!matched.has(at)) deadEnds.push({ cut, at, side: 1 });
  }
  return { links, deadEnds };
}

// ---- 주소의 at ----

/**
 * 주소의 at(디버그 키가 켜져 있을 때 순간이동한 자리). 주소에 적고 읽는 일은 config/share.ts가 맡는다.
 * 2026-12-05 사용자 지시로 맵 그림의 이름과 그 그림 안의 자리로 적게 바꿨다. 방 전체의 좌표만 적으면 어느 그림의 어디인지 읽히지 않고,
 * 디자인 담당이 그림을 통째로 옮기면 그 전에 만든 링크가 엉뚱한 곳을 가리킨다.
 * picture가 있으면 x, y는 그 그림의 왼쪽 위에서 오른쪽과 아래로 잰 거리(m)이고, 없으면 방의 좌표(m)다.
 * 그림 밖의 자리(그림 사이의 임시 땅, 그림이 없는 방 4)만 방의 좌표로 적는다.
 */
export interface AddressAt {
  picture?: string;
  x: number;
  y: number;
}

const NUMBER = /^-?\d+(\.\d+)?$/;
/** 맵 그림의 식별자. src/assets/backdrops/의 파일 이름(확장자 뺌)이다 */
const PICTURE = /^[\w-]+$/;

/** 주소의 at 값("그림:x,y"나 "x,y", 미터)을 읽는다. 모양이 맞지 않으면 null이다. 그 그림이 있는지는 spotOf가 본다. */
export function parseAt(text: string | null): AddressAt | null {
  if (!text) return null;
  const colon = text.indexOf(':');
  const picture = colon < 0 ? undefined : text.slice(0, colon).trim();
  if (picture !== undefined && !PICTURE.test(picture)) return null;
  const parts = text.slice(colon + 1).split(',').map((part) => part.trim());
  if (parts.length !== 2 || !parts.every((part) => NUMBER.test(part))) return null;
  const [x, y] = parts.map(Number);
  return picture === undefined ? { x, y } : { picture, x, y };
}

/** 소수 둘째 자리까지. -0.00은 0.00으로 쓴다. */
export const fixed2 = (value: number): string => (Math.abs(value) < 0.005 ? 0 : value).toFixed(2);

export const formatAt = ({ picture, x, y }: AddressAt): string => `${picture === undefined ? '' : `${picture}:`}${fixed2(x)},${fixed2(y)}`;

/** 방의 한 자리를 주소의 at으로 적는다. 자리가 든 맵 그림(겹치면 위에 그려진 그림, mapIdAt과 같다)이 있으면 그 그림에서 잰다. */
export function addressAt(room: RoomData, spot: Point): AddressAt {
  const picture = backdropAt(room, spot);
  return picture ? { picture: picture.file, x: spot.x - picture.x, y: spot.y - picture.y } : { x: spot.x, y: spot.y };
}

/** 주소의 at이 가리키는 방의 자리. 그 그림이 이 방에 없으면 null이다. */
export function spotOf(room: RoomData, at: AddressAt): Point | null {
  if (at.picture === undefined) return { x: at.x, y: at.y };
  const picture = room.backdrops?.find((backdrop) => backdrop.file === at.picture);
  return picture ? { x: picture.x + at.x, y: picture.y + at.y } : null;
}

/** 그 맵 그림이 놓인 방의 번호. 어느 방에도 없으면 null이다. */
export function roomOfPicture(rooms: readonly RoomData[], picture: string): number | null {
  return rooms.find((room) => room.backdrops?.some((backdrop) => backdrop.file === picture))?.number ?? null;
}
