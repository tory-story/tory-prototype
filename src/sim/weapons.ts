import type { GameConfig } from '../config/defaults';
import { isWeaponId } from '../config/weapons';
import type { WeaponId } from '../config/weapons';
import type { Point, RoomData, TalkerData } from '../rooms/rooms';
import type { GameState } from '../state/gameState';

/**
 * 땅에 놓인 무기와 줍기, 지닌 무기 바꾸기(새 계획 5절과 9절). 2026-12-15 팀 회의에서 무기를 여럿 지니기로 했다. 길에서 집은 무기는
 * 모두 지니고 다니고(상태의 weaponsHeld), 그 가운데 하나를 든다(weapon). 바꾸기 키(K, V)를 누르면 다음 무기를 든다.
 * 보스전에서는 경기 진행자 앞에서 고른 둘(bossPicks) 사이에서만 바꾼다. 그 전에는 꼬리 끝에 하나만 달고, 다른 무기를 집으면 달고 있던 것을
 * 그 자리에 내려놓았다. 물리로 움직이는 것이 없어 판정만 한다. Phaser 없이 테스트한다.
 */

/**
 * 땅에 놓인 무기 하나. (x, y)는 발밑 가운데(땅 윗면)다. lost는 회귀해서 잃은 무기에만 붙고, 흐리게 그리고 집지 못한다(PLAN 11.10).
 * laid는 보스전 앞에서 경기 진행자에게 내려놓은 지닌 무기다. 집으면 보스전에 가져갈 무기로 고른다.
 */
export interface GroundWeapon {
  kind: WeaponId;
  x: number;
  y: number;
  lost?: true;
  laid?: true;
}

/** 지금 방의 땅에 놓인 무기. 방 데이터의 무기 가운데 지니지 않은 것이다. 잃은 무기는 흐리게(lost) 남는다. */
export function groundWeapons(room: RoomData, state: GameState): GroundWeapon[] {
  return (room.weapons ?? [])
    .filter(({ kind }) => !state.weaponsHeld.includes(kind))
    .map(({ kind, x, y }) => (state.weaponsLost.includes(kind) ? { kind, x, y, lost: true as const } : { kind, x, y }));
}

// ---- 보스전에 가져갈 무기 고르기(2026-12-15 팀 회의, 새 계획 8.2의 #10) ----

/** 경기 진행자(보스전 앞의 인물). 없으면 null이다. */
export function hostOf(room: RoomData): TalkerData | null {
  return room.talkers.find(({ role }) => role === 'host') ?? null;
}

/** 보스전에 가져갈 무기 수. 지닌 무기가 설정의 weapon.bossPicks 이하이면 지닌 것 모두다. */
export function picksNeeded(state: GameState, { weapon }: GameConfig): number {
  return Math.min(Math.max(1, Math.round(weapon.bossPicks)), state.weaponsHeld.length);
}

/** 보스전에 가져갈 무기를 다 골랐는지. 진행자의 문은 다 고른 뒤에 열린다. */
export function picksDone(state: GameState, config: GameConfig): boolean {
  return state.bossPicks.length >= picksNeeded(state, config);
}

/**
 * 진행자에게 말을 건다. 고를 것이 없으면(지닌 무기가 가져갈 수 이하) 모두 가져가기로 하고, 고를 것이 있으면 든 무기를 내려놓는다.
 * 내려놓은 무기는 진행자 왼쪽 윗단에 늘어선다(laidOutWeapons). 이미 다 골랐으면 아무 일도 하지 않는다.
 */
export function greetHost(state: GameState, config: GameConfig): void {
  if (picksDone(state, config) && state.bossPicks.length > 0) return;
  if (state.weaponsHeld.length <= picksNeeded(state, config)) {
    state.bossPicks = [...state.weaponsHeld];
    return;
  }
  state.weapon = null;
}

/** 진행자에게 말을 건 뒤 고르는 중인지 */
export function choosingPicks(room: RoomData, state: GameState, config: GameConfig): boolean {
  const host = hostOf(room);
  return host !== null && state.talkedTo.includes(host.id) && !picksDone(state, config);
}

/** 진행자 왼쪽 윗단에 늘어놓은 무기 사이의 간격과 진행자에서 첫 무기까지(m). 말을 걸 수 있는 거리(talk.talkRange 1.4m) 밖이다. */
const LAYOUT = { first: 2.1, gap: 0.85 };

/** 고르는 중에 진행자 앞에 늘어놓은 무기. 고른 것은 빠진다. 자리는 지닌 차례대로 진행자 쪽부터 왼쪽으로 놓는다. */
export function laidOutWeapons(room: RoomData, state: GameState, config: GameConfig): GroundWeapon[] {
  const host = hostOf(room);
  if (!host || !choosingPicks(room, state, config)) return [];
  return state.weaponsHeld.flatMap((kind, i) =>
    state.bossPicks.includes(kind) || !isWeaponId(kind) ? [] : [{ kind, x: host.x - LAYOUT.first - LAYOUT.gap * i, y: host.y, laid: true as const }],
  );
}

/** 늘어놓은 무기 하나를 골라 집는다. 다 골랐으면 true다(진행자의 문을 연다). */
export function pickForBoss(state: GameState, kind: string, config: GameConfig): boolean {
  if (!state.bossPicks.includes(kind)) state.bossPicks = [...state.bossPicks, kind];
  return picksDone(state, config);
}

/** 토리의 몸통 중심에서 주울 수 있는 가장 가까운 무기(길에 놓인 것과 진행자 앞에 늘어놓은 것). 없으면 null이다. */
export function reachableWeapon(room: RoomData, state: GameState, center: Point, config: GameConfig): GroundWeapon | null {
  const { weapon } = config;
  let best: GroundWeapon | null = null;
  for (const item of [...groundWeapons(room, state), ...laidOutWeapons(room, state, config)]) {
    if (item.lost) continue;
    const dx = Math.abs(center.x - item.x);
    if (dx > weapon.range || center.y > item.y + 0.3 || item.y - center.y > weapon.height) continue;
    if (!best || dx < Math.abs(center.x - best.x)) best = item;
  }
  return best;
}

/** 무기를 집어 지닌 무기에 더하고 든다 */
export function takeWeapon(state: GameState, kind: string): void {
  if (!state.weaponsHeld.includes(kind)) state.weaponsHeld = [...state.weaponsHeld, kind];
  state.weapon = kind;
}

/**
 * 바꿔 들 수 있는 무기의 차례. 보스전 동안(bossFight)에는 고른 무기 가운데 지닌 것, 그 밖에는 지닌 무기 전부다.
 * 보스전에 고른 무기가 아직 떨어지지 않았으면(armed가 거짓) 바꿀 무기가 없다.
 */
export function swappable(state: GameState, bossFight: boolean, armed = true): string[] {
  if (!bossFight) return state.weaponsHeld;
  return armed ? state.bossPicks.filter((kind) => state.weaponsHeld.includes(kind)) : [];
}

/** 차례에서 지금 든 무기의 다음 것을 든다. 둘 이상이어야 바꾼다. 바꿨으면 true다. */
export function cycleWeapon(state: GameState, order: readonly string[]): boolean {
  if (order.length < 2) return false;
  const at = state.weapon === null ? -1 : order.indexOf(state.weapon);
  state.weapon = order[(at + 1) % order.length];
  return true;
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
