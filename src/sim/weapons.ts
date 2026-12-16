import type { GameConfig } from '../config/defaults';
import { BITE_WEAPON, tailWeapons } from '../config/weapons';
import type { WeaponId } from '../config/weapons';
import type { Point, RoomData, TalkerData } from '../rooms/rooms';
import type { GameState } from '../state/gameState';

/**
 * 땅에 놓인 무기와 줍기, 지닌 무기 바꾸기(새 계획 5절과 9절). 2026-12-15 팀 회의에서 무기를 여럿 지니기로 했다. 길에서 집은 무기는
 * 모두 지니고 다니고(상태의 weaponsHeld), 꼬리에 다는 것 가운데 하나를 든다(weapon). 바꾸기 키(V)를 누르면 다음 무기를 든다.
 * 독니(BITE_WEAPON)는 2026-12-16 플레이테스트에서 나온 말대로 한 번 집으면 늘 입에 끼우고 깨물기 키(C)로 문다. 그래서 든 무기가 되지 않고,
 * 바꾸기 키의 차례와 보스전 접수에서 빠진다. 보스전에는 경기 진행자에게 맡긴 꼬리 무기 하나(bossPicks)를 결투장에서 다시 집어 싸운다.
 * 물리로 움직이는 것이 없어 판정만 한다. Phaser 없이 테스트한다.
 */

/** 땅에 놓인 무기 하나. (x, y)는 발밑 가운데(땅 윗면)다. */
export interface GroundWeapon {
  kind: WeaponId;
  x: number;
  y: number;
  /** 앞에 서기만 해도 집는지(rooms.ts의 WeaponData) */
  onTouch?: boolean;
}

/** 지금 방의 땅에 놓인 무기. 방 데이터의 무기 가운데 지니지 않은 것이다. 지닌 무기는 회귀해도 남으므로 한 번 집은 것은 다시 놓이지 않는다. */
export function groundWeapons(room: RoomData, state: GameState): GroundWeapon[] {
  return (room.weapons ?? []).filter(({ kind }) => !state.weaponsHeld.includes(kind)).map(({ kind, x, y, onTouch }) => ({ kind, x, y, onTouch }));
}

// ---- 보스전 접수: 진행자에게 무기 맡기기(2026-12-15 개발 담당, 새 계획 8.2의 #10) ----
// 할로우 나이트의 투기장 접수와 킹덤 하츠 1의 콜로세움 접수처럼, 결투장 앞의 진행자에게 말을 걸어 싸움을 접수한다.
// 진행자 옆의 무기 거치대에는 빈칸이 하나 있고, 든 무기를 E로 건네면 꼬리에서 빠져 거치대에 걸린다. 빈칸 수가 "하나만"을 글 없이 알린다.
// 2026-12-16까지는 둘을 맡겼는데, 독니를 늘 지니게 되며 꼬리 무기 하나만 맡긴다. 독니는 내놓지 않아 싸움 내내 깨물 수 있다.
// 맡긴 무기는 싸움이 시작될 때 위에서 토리 앞 바닥에 떨어진다(sim/simulation.ts의 stepBossDrop).
// 2026-12-15 개발 담당이 "셋을 들고 둘을 맡기면 손에 남은 하나가 사라진다"고 짚어, 지닌 무기를 모두 내놓게 바꿨다. 젤다의 전설 브레스 오브 더 와일드의
// 시련의 섬과 검의 시련처럼 들어갈 때 장비를 모두 내놓고 싸울 것은 안에서 받는다. 결투장 칸이 다 차면 진행자가 남은 무기를 토리에게서 받아
// 거치대 옆의 보관 걸이에 걸고(stored), 토리는 맨꼬리로 통로를 지난다. 회귀하면 맡긴 것과 보관한 것을 모두 돌려받고 접수를 다시 한다.

/** 경기 진행자(보스전 앞의 인물). 없으면 null이다. */
export function hostOf(room: RoomData): TalkerData | null {
  return room.talkers.find(({ role }) => role === 'host') ?? null;
}

/** 거치대의 칸 수(설정의 weapon.bossPicks) */
export function rackSize({ weapon }: GameConfig): number {
  return Math.max(1, Math.round(weapon.bossPicks));
}

/** 보스전에 맡길 무기 수. 지닌 꼬리 무기가 칸 수보다 적으면 지닌 것 모두다. 독니는 맡기지 않는다. */
export function picksNeeded(state: GameState, config: GameConfig): number {
  return Math.min(rackSize(config), tailWeapons(state.weaponsHeld).length);
}

/** 맡길 무기를 다 맡겼는지. 진행자의 문은 다 맡긴 뒤에 열린다. 지닌 꼬리 무기가 없으면 처음부터 다 맡긴 것이다. */
export function picksDone(state: GameState, config: GameConfig): boolean {
  return state.bossPicks.length >= picksNeeded(state, config);
}

/** 접수를 마쳐 결투장 칸에 무기를 맡겼는지. 그 뒤로 길에서는 무기를 바꿔 들지 않는다(남은 무기는 보관 걸이에 있다). */
export function received(state: GameState, config: GameConfig): boolean {
  return state.bossPicks.length > 0 && picksDone(state, config);
}

/** 보관 걸이에 걸린 무기. 접수를 마친 뒤 결투장 칸에 맡기지 않은 지닌 꼬리 무기다. 접수 전이면 빈 목록이다. */
export function storedWeapons(state: GameState, config: GameConfig): string[] {
  return received(state, config) ? tailWeapons(state.weaponsHeld).filter((kind) => !state.bossPicks.includes(kind)) : [];
}

/** 진행자에게 말을 건 뒤 아직 맡기는 중인지 */
export function handing(room: RoomData, state: GameState, config: GameConfig): boolean {
  const host = hostOf(room);
  return host !== null && state.talkedTo.includes(host.id) && !picksDone(state, config);
}

/**
 * 거치대는 진행자에게서 토리가 오는 쪽(왼쪽)으로 이만큼 떨어져 선다(m, 음수가 왼쪽). 진행자 오른쪽 1.2m에 문이 있어 그쪽은 비운다.
 * 칸 사이는 gap이고, height는 쇠갈고리가 달린 높이다. gap과 height는 거치대 그림(art/propPictures.ts의 RACK_PICTURE)에서 잰 값이다
 */
export const RACK = { ahead: -1.2, gap: 0.504, height: 1.208 };
/**
 * 보관 걸이. 거치대보다 더 왼쪽에 천장에서 사슬로 내려온 나무 판이고, 판 하나에 쇠갈고리가 하나 달렸다. 판의 수는 길의 꼬리 무기 둘(독니는 뺀다)에서
 * 결투장 칸 수를 뺀 것이다(적어도 하나). height는 쇠갈고리가 달린 높이다.
 * hand는 진행자가 무기를 받아 드는 손의 자리(진행자 발밑에서 m)다. 자리값이다.
 */
export const STORE = { ahead: -2.5, gap: 0.68, height: 1.62, roadWeapons: 2, hand: { x: -0.25, y: 0.95 } };

/** 보관 걸이의 고리마다 자리(고리 가운데 아래의 x와 걸리는 높이의 y)와 걸린 무기. 진행자가 없으면 빈 목록이다. */
export function storeSlots(room: RoomData, state: GameState, config: GameConfig, hide: readonly string[] = []): { kind: string | null; x: number; y: number }[] {
  const host = hostOf(room);
  if (!host) return [];
  const kept = storedWeapons(state, config).filter((kind) => !hide.includes(kind));
  const size = Math.max(1, STORE.roadWeapons - rackSize(config), kept.length);
  const center = host.x + STORE.ahead;
  return Array.from({ length: size }, (_, i) => ({
    kind: kept[i] ?? null,
    x: center - (i - (size - 1) / 2) * STORE.gap,
    y: host.y - STORE.height,
  }));
}

/** 거치대의 칸마다 자리(칸 가운데의 x와 걸리는 높이의 y)와 걸린 무기. 진행자가 없으면 빈 목록이다. */
export function rackSlots(room: RoomData, state: GameState, config: GameConfig): { kind: string | null; x: number; y: number }[] {
  const host = hostOf(room);
  if (!host) return [];
  const size = rackSize(config);
  const center = host.x + RACK.ahead;
  return Array.from({ length: size }, (_, i) => ({
    kind: state.bossPicks[i] ?? null,
    x: center + (i - (size - 1) / 2) * RACK.gap,
    y: host.y - RACK.height,
  }));
}

/**
 * 든 무기를 진행자에게 맡긴다. 맡긴 무기는 거치대의 다음 빈칸에 걸리고, 토리는 아직 맡기지 않은 지닌 무기 가운데 첫 것을 든다(없으면 맨꼬리).
 * 맡길 수 없으면(맡기는 중이 아니거나, 든 무기가 없거나 이미 맡긴 것) false다.
 */
export function handOver(room: RoomData, state: GameState, config: GameConfig): boolean {
  const kind = state.weapon;
  if (!handing(room, state, config) || kind === null || state.bossPicks.includes(kind)) return false;
  state.bossPicks = [...state.bossPicks, kind];
  state.weapon = tailWeapons(state.weaponsHeld).find((each) => !state.bossPicks.includes(each)) ?? null;
  return true;
}

/**
 * 앞에 서기만 해도 집는 무기(onTouch)는 같은 바닥에 선 토리만 집는다. 몸통 중심에서 무기가 놓인 바닥까지의 거리(m)이고, 같은 바닥에 서면 0.26이다.
 * weapon.height(1.2)로 재면 격자 뚜껑 위(1.2017)에서 2mm만 낮아져도 뚜껑 밑의 독니가 집혔다(2026-12-16)
 */
const TOUCH_HEIGHT = 0.6;

/** 토리의 몸통 중심에서 주울 수 있는 가장 가까운 길의 무기. 없으면 null이다. */
export function reachableWeapon(room: RoomData, state: GameState, center: Point, config: GameConfig): GroundWeapon | null {
  const { weapon } = config;
  let best: GroundWeapon | null = null;
  for (const item of groundWeapons(room, state)) {
    const dx = Math.abs(center.x - item.x);
    if (dx > weapon.range || center.y > item.y + 0.3 || item.y - center.y > (item.onTouch ? TOUCH_HEIGHT : weapon.height)) continue;
    if (!best || dx < Math.abs(center.x - best.x)) best = item;
  }
  return best;
}

/** 무기를 집어 지닌 무기에 더하고 꼬리에 단다. 독니는 입에 끼우므로 꼬리에 든 것은 그대로다. */
export function takeWeapon(state: GameState, kind: string): void {
  if (!state.weaponsHeld.includes(kind)) state.weaponsHeld = [...state.weaponsHeld, kind];
  if (kind !== BITE_WEAPON) state.weapon = kind;
}

/** 독니를 집었는지. 집은 뒤로는 꼬리에 무엇을 달았든, 접수에서 무기를 맡긴 뒤에도 깨물 수 있다. */
export const ownsBite = (state: Pick<GameState, 'weaponsHeld'>): boolean => state.weaponsHeld.includes(BITE_WEAPON);

/**
 * 바꿔 들 수 있는 무기의 차례. 보스전 동안(bossFight)에는 맡겼던 무기 가운데 결투장에서 다시 집은 것(collected)이고,
 * 그 밖에는 지닌 꼬리 무기 가운데 진행자에게 맡기지 않은 것이다. 접수를 마친 뒤(handedIn)에는 남은 무기도 보관 걸이에 있어 없다. 독니는 늘 빠진다.
 */
export function swappable(state: GameState, bossFight: boolean, collected: readonly string[] = [], handedIn = false): string[] {
  if (bossFight) return state.bossPicks.filter((kind) => state.weaponsHeld.includes(kind) && collected.includes(kind));
  if (handedIn) return [];
  return tailWeapons(state.weaponsHeld).filter((kind) => !state.bossPicks.includes(kind));
}

/** 차례에서 지금 든 무기의 다음 것을 든다. 든 것이 차례에 없으면 첫 것을 든다. 바꿨으면 true다. */
export function cycleWeapon(state: GameState, order: readonly string[]): boolean {
  const at = state.weapon === null ? -1 : order.indexOf(state.weapon);
  const next = order.length === 0 ? null : order[(at + 1) % order.length];
  if (next === null || next === state.weapon) return false;
  state.weapon = next;
  return true;
}
