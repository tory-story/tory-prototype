import type { Point, RoomData } from './rooms';

/**
 * 필수 길의 빈 걸음 재기(PLAN 2.10의 숫자 규칙). 필수 길을 발밑을 잇는 꺾은선(PacePoint)으로 적고, 방에 놓인 할 일(넘을 것, 적, 덫,
 * 얻을 것)을 그 선 위에 내려 이웃한 할 일 사이의 길이를 잰다. 예전에는 한 화면(12.8m)마다 할 일 하나를 목표로 했는데,
 * 새 계획 4절 7번에서 그 밀도 규칙을 버려 지금은 표로 찍어 보기만 한다(tests/pace.test.ts).
 * 오르내리는 길이도 걸음으로 센다. 이 폴더는 Phaser와 물리를 쓰지 않는다.
 */

/** 필수 길의 한 점. 발밑(땅 윗면) 자리와 그 점이 속한 장면 번호다. act가 있으면 그 점에서 할 일(뛰어넘는 틈, 오르는 턱)이 있다. */
export interface PacePoint extends Point {
  scene: number;
  act?: string;
}

/** 길 위에 내려놓은 할 일 하나. along은 길의 처음에서 잰 길이(m)다. */
export interface Beat {
  kind: string;
  id: string;
  along: number;
  scene: number;
}

/** 할 일이 없는 구간. 앞뒤 할 일과 그 사이 길이(m)다. */
export interface Stretch {
  from: Beat;
  to: Beat;
  length: number;
}

/** 길에서 이만큼(m) 안에 있는 것만 길의 할 일로 센다. 곁 발판처럼 길에서 벗어난 것은 세지 않는다. */
export const PACE_REACH = 3;
/** 길의 한 구간이 이만큼(m) 넘게 오르면 오르기를 할 일로 센다(뛰어야 오르는 높이) */
export const PACE_CLIMB = 0.9;

interface Thing {
  kind: string;
  id: string;
  at: Point;
}

/** 방에 놓인 할 일. 자리는 모두 발밑이나 아랫변 가까이다. */
export function thingsIn(room: RoomData): Thing[] {
  const list: Thing[] = [];
  const add = (kind: string, id: string, at: Point): void => void list.push({ kind, id, at });
  room.talkers.forEach(({ id, x, y, door }) => add(door ? 'door' : 'talker', id, door ?? { x, y }));
  room.duels.forEach(({ id, startX, floorY }) => add('duel', id, { x: startX, y: floorY }));
  (room.traps ?? []).forEach(({ id, x, y }) => add('trap', id, { x, y }));
  (room.boulders ?? []).forEach(({ id, x, y }) => add('boulder', id, { x, y }));
  (room.launchers ?? []).forEach(({ id, x, y }) => add('launcher', id, { x, y }));
  (room.rockDrops ?? []).forEach(({ id, x, y }) => add('rock', id, { x, y }));
  (room.guards ?? []).forEach(({ id, x, y }) => add('guard', id, { x, y }));
  (room.vineWalls ?? []).forEach(({ id, x, y, burnOnly, opensWith }) => add(burnOnly ? 'thorn' : opensWith ? `gate-${opensWith}` : 'wall', id, { x, y }));
  (room.crates ?? []).forEach(({ id, x, y }) => add('crate', id, { x, y }));
  (room.keys ?? []).forEach(({ id, x, y }) => add('key', id, { x, y }));
  (room.keyDoors ?? []).forEach(({ id, x, y }) => add('key-door', id, { x, y }));
  (room.weapons ?? []).forEach(({ kind, x, y }) => add('weapon', kind, { x, y }));
  (room.pits ?? []).forEach(({ id, x, y, width }) => add('pit', id, { x: x + width / 2, y }));
  return list;
}

/** 점 p를 꺾은선 path에 내린 자리. along은 처음에서 잰 길이, gap은 p에서 그 자리까지의 거리, index는 구간 번호다. */
function project(path: readonly PacePoint[], p: Point): { along: number; gap: number; index: number } {
  let best = { along: 0, gap: Infinity, index: 0 };
  let walked = 0;
  for (let i = 0; i + 1 < path.length; i += 1) {
    const [a, b] = [path[i], path[i + 1]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const length = Math.hypot(dx, dy);
    const t = length < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (length * length)));
    const gap = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
    if (gap < best.gap) best = { along: walked + length * t, gap, index: i };
    walked += length;
  }
  return best;
}

/**
 * 점 p가 길에서 reach 안에 드는 지나감마다 가장 가까운 자리. 길이 같은 곳을 두 번 지나면(열쇠를 얻고 돌아가는 길) 둘이다.
 * 이어진 구간이 모두 reach 안이면 한 번의 지나감으로 본다.
 */
function passes(path: readonly PacePoint[], p: Point, reach: number): { along: number; index: number }[] {
  const found: { along: number; index: number; gap: number }[] = [];
  let walked = 0;
  let inside = false;
  for (let i = 0; i + 1 < path.length; i += 1) {
    const [a, b] = [path[i], path[i + 1]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const length = Math.hypot(dx, dy);
    const t = length < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (length * length)));
    const gap = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
    if (gap <= reach) {
      const last = found[found.length - 1];
      if (!inside) found.push({ along: walked + length * t, index: i, gap });
      else if (gap < last.gap) found[found.length - 1] = { along: walked + length * t, index: i, gap };
    }
    inside = gap <= reach;
    walked += length;
  }
  return found.map(({ along, index }) => ({ along, index }));
}

/** 지날 때마다 다시 할 일이 되는 것. 쓰러뜨리거나 얻으면 없어지는 것(적, 상자, 무기, 열쇠)과 한 번 여는 것(문, 벽)은 처음 지날 때만 센다. */
const STAYS = new Set(['trap', 'launcher', 'rock', 'pit']);

/** 꺾은선의 처음에서 i번째 점까지의 길이 */
function lengthTo(path: readonly PacePoint[], i: number): number {
  let walked = 0;
  for (let k = 0; k < i; k += 1) walked += Math.hypot(path[k + 1].x - path[k].x, path[k + 1].y - path[k].y);
  return walked;
}

/**
 * 길 위의 할 일을 길의 차례로 늘어놓는다. 방의 것 가운데 길에서 PACE_REACH 안에 있는 것, 길의 점에 적힌 act, PACE_CLIMB보다 높이 오르는 구간이다.
 * 길의 처음과 끝도 넣어, 처음과 끝의 빈 걸음도 잰다.
 */
export function beatsAlong(room: RoomData, path: readonly PacePoint[]): Beat[] {
  const beats: Beat[] = [];
  for (const thing of thingsIn(room)) {
    if (STAYS.has(thing.kind)) {
      for (const { along, index } of passes(path, thing.at, PACE_REACH)) beats.push({ kind: thing.kind, id: thing.id, along, scene: path[index].scene });
      continue;
    }
    const { along, gap, index } = project(path, thing.at);
    if (gap <= PACE_REACH) beats.push({ kind: thing.kind, id: thing.id, along, scene: path[index].scene });
  }
  path.forEach((point, i) => {
    const along = lengthTo(path, i);
    if (point.act) beats.push({ kind: point.act, id: `path-${i}`, along, scene: point.scene });
    const next = path[i + 1];
    if (next && point.y - next.y > PACE_CLIMB) beats.push({ kind: 'climb', id: `path-${i}`, along, scene: point.scene });
  });
  beats.push({ kind: 'start', id: 'start', along: 0, scene: path[0].scene });
  beats.push({ kind: 'end', id: 'end', along: lengthTo(path, path.length - 1), scene: path[path.length - 1].scene });
  return beats.sort((a, b) => a.along - b.along);
}

/** 이웃한 할 일 사이가 limit(m)보다 긴 구간. 길이가 긴 차례다. */
export function emptyStretches(room: RoomData, path: readonly PacePoint[], limit: number): Stretch[] {
  const beats = beatsAlong(room, path);
  const stretches: Stretch[] = [];
  for (let i = 0; i + 1 < beats.length; i += 1) {
    const length = beats[i + 1].along - beats[i].along;
    if (length > limit) stretches.push({ from: beats[i], to: beats[i + 1], length });
  }
  return stretches.sort((a, b) => b.length - a.length);
}
