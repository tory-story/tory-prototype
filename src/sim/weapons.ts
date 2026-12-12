import type { GameConfig } from '../config/defaults';
import { isWeaponId } from '../config/weapons';
import type { WeaponId } from '../config/weapons';
import type { Point, RoomData } from '../rooms/rooms';
import type { GameState } from '../state/gameState';

/**
 * 땅에 놓인 무기와 줍기(PLAN 2.4, 10절 묶음 거). 무기는 꼬리 끝에 하나만 단다. 무기 앞에서 E를 누르면 달고, 달고 있던 것은
 * 집은 무기의 자리에 놓인다. 무기가 어디 있는지는 상태(timeline)의 weapon과 weaponSpots가 정하므로, 회귀하면 저장한 때로 돌아간다.
 * 물리로 움직이는 것이 없어 판정만 한다. Phaser 없이 테스트한다.
 */

/** 땅에 놓인 무기 하나. (x, y)는 발밑 가운데(땅 윗면)다. lost는 회귀해서 잃은 무기에만 붙고, 흐리게 그리고 집지 못한다(PLAN 11.10). */
export interface GroundWeapon {
  kind: WeaponId;
  x: number;
  y: number;
  lost?: true;
}

/**
 * 지금 방의 땅에 놓인 무기. 달고 있는 것은 없고, 옮겨진 것(weaponSpots)은 옮겨진 자리에, 나머지는 방 데이터의 처음 자리에 있다.
 * 다른 방에 놓고 온 무기는 이 방에 없다.
 */
export function groundWeapons(room: RoomData, state: GameState): GroundWeapon[] {
  const moved = state.weaponSpots;
  const original = (room.weapons ?? []).filter(({ kind }) => kind !== state.weapon && !(kind in moved));
  const dropped = Object.entries(moved).flatMap(([kind, spot]) =>
    isWeaponId(kind) && kind !== state.weapon && spot.room === room.number ? [{ kind, x: spot.x, y: spot.y }] : [],
  );
  const all: GroundWeapon[] = [...original.map(({ kind, x, y }) => ({ kind, x, y })), ...dropped];
  return all.map((item) => (state.weaponsLost.includes(item.kind) ? { ...item, lost: true } : item));
}

/** 토리의 몸통 중심에서 주울 수 있는 가장 가까운 무기. 없으면 null이다. */
export function reachableWeapon(room: RoomData, state: GameState, center: Point, { weapon }: GameConfig): GroundWeapon | null {
  let best: GroundWeapon | null = null;
  for (const item of groundWeapons(room, state)) {
    if (item.lost) continue;
    const dx = Math.abs(center.x - item.x);
    if (dx > weapon.range || center.y > item.y + 0.3 || item.y - center.y > weapon.height) continue;
    if (!best || dx < Math.abs(center.x - best.x)) best = item;
  }
  return best;
}

/** 무기를 집어 꼬리 끝에 단다. 달고 있던 것은 집은 무기의 자리에 놓는다. */
export function takeWeapon(room: RoomData, state: GameState, item: GroundWeapon): void {
  const spots = { ...state.weaponSpots };
  delete spots[item.kind];
  if (state.weapon !== null) spots[state.weapon] = { room: room.number, x: item.x, y: item.y };
  state.weaponSpots = spots;
  state.weapon = item.kind;
}

/**
 * 첫 전투와 보스전에서 상대를 맞힌 횟수를 센다(PLAN 11.10, 상태의 weaponHits). weapon이 null(맨꼬리)이면 세지 않는다.
 * 다른 싸움에서 맞히기 시작하면 앞의 싸움에서 센 것을 비우고 처음부터 센다. 회귀하면 이 횟수로 잃을 무기를 고른다(state/rewind.ts).
 */
export function countWeaponHits(state: GameState, duel: string, weapon: string | null, hits: number): void {
  if (weapon === null || hits <= 0) return;
  const counted = state.weaponHits.duel === duel ? state.weaponHits.hits : {};
  state.weaponHits = { duel, hits: { ...counted, [weapon]: (counted[weapon] ?? 0) + hits }, last: weapon };
}
