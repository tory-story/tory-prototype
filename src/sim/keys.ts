import RAPIER from '@dimforge/rapier2d-compat';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { collisionGroups } from '../physics/groups';
import type { PhysicsWorld } from '../physics/world';
import type { KeyData, KeyDoorData, Point } from '../rooms/rooms';
import type { GameState } from '../state/gameState';

/** 그리기 쪽이 연출을 붙일 일. 열쇠를 얻었거나 열쇠 문이 열렸다. */
export type KeyEvent = 'key-taken' | 'key-door-open';

/**
 * 열쇠가 있어야 열리는 문 하나(PLAN 2.4). 열쇠가 없으면 지형처럼 몸, 꼬리, 물건을 모두 막는다.
 * 열려 있는지는 상태의 keys가 정한다. 열쇠를 지닌 토리가 가까이 오면 열리고, 회귀로 방을 다시 만들면 다시 닫힌 채 만든다.
 */
export class KeyDoor {
  readonly data: KeyDoorData;
  private readonly world: RAPIER.World;
  private collider: RAPIER.Collider | null;

  constructor(physics: PhysicsWorld, data: KeyDoorData) {
    this.data = data;
    this.world = physics.raw;
    const { x, y, width, height } = data;
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y - height / 2));
    const desc = RAPIER.ColliderDesc.cuboid(width / 2, height / 2).setCollisionGroups(collisionGroups('Terrain'));
    this.collider = this.world.createCollider(desc, body);
  }

  get closed(): boolean {
    return this.collider !== null;
  }

  open(): void {
    if (!this.collider) return;
    this.world.removeCollider(this.collider, true);
    this.collider = null;
  }
}

/**
 * 나왔지만 아직 얻지 않은 열쇠의 지금 모습. (x, y)는 발밑 가운데(m)다. 튀어나와 떨어지는 동안에는 turn(rad)만큼 돌아가 있고,
 * 바닥에 놓이면(landed) turn이 0이고 다시 움직이지 않는다.
 */
export interface LooseKey extends KeyData {
  turn: number;
  landed: boolean;
}

/** 상대의 몸에서 튀어나온 열쇠 하나. from은 튀어나온 자리, side는 토리가 있던 쪽(-1이나 1), seconds는 그 뒤로 지난 시간이다 */
interface Drop {
  from: Point;
  side: number;
  seconds: number;
  now: LooseKey;
}

/**
 * 튀어나온 지 seconds초 된 열쇠. 위로 조금 튀어 올랐다가 바닥(item.y)에 떨어지고, 한 번 작게 되튄 뒤 놓인다.
 * 물리 엔진이 굴리지 않고 정해 둔 곡선을 따라가므로 늘 같은 자리에 놓인다(CLAUDE.md의 반드시 지킬 것 4번).
 */
function fallen(item: KeyData, { from, side, seconds }: Omit<Drop, 'now'>, { dropUp, dropGravity, dropBounce, dropSide }: GameConfig['key']): LooseKey {
  const g = Math.max(dropGravity, 1e-3);
  const height = Math.max(0, item.y - from.y);
  const hit = Math.sqrt(dropUp * dropUp + 2 * g * height);
  const air = (dropUp + hit) / g;
  const back = hit * dropBounce;
  const total = air + (2 * back) / g;
  const t = Math.min(seconds, total);
  const part = total > 0 ? t / total : 1;
  const up = t < air ? height + dropUp * t - (g * t * t) / 2 : back * (t - air) - (g * (t - air) ** 2) / 2;
  const landed = seconds >= total;
  return {
    ...item,
    x: from.x + side * dropSide * part,
    y: landed ? item.y : item.y - Math.max(0, up),
    turn: landed ? 0 : side * 2 * Math.PI * (part - 1),
    landed,
  };
}

/**
 * 방의 열쇠와 열쇠 문(PLAN 2.4, 10절 묶음 파). 열쇠는 그 결투를 이기면 쓰러진 상대의 몸에서 튀어나와 바닥에 떨어지고(2026-12-16 개발 담당),
 * 놓인 뒤에 토리의 몸통 중심이 key.pickupRange 안에 오면 얻는다. 그 전에는 정해진 한 자리의 공중에 떠서 오르내렸다.
 * 얻은 열쇠는 상태의 keys(timeline)에 적힌다. 열쇠를 지닌 토리의 몸통 중심이 문에서 key.openRange 안에 오면 문이 열린다.
 * 물리로 움직이는 것이 없어 판정만 한다. Phaser 없이 테스트한다.
 */
export class Keys {
  readonly items: readonly KeyData[];
  readonly doors: readonly KeyDoor[];
  private readonly emit: (event: KeyEvent) => void;
  /** 이 방에서 이겨 튀어나온 열쇠. 이긴 뒤에 다시 만든 방에는 상대가 없어, 열쇠가 방 데이터의 자리에 놓여 있다. */
  private readonly drops = new Map<string, Drop>();

  constructor(physics: PhysicsWorld, items: readonly KeyData[], doors: readonly KeyDoorData[], emit: (event: KeyEvent) => void) {
    this.items = items;
    this.doors = doors.map((door) => new KeyDoor(physics, door));
    this.emit = emit;
  }

  /** 나와 있는 열쇠. 결투를 이겼고 아직 얻지 않은 것이고, 떨어지는 중인 것도 든다. */
  shown(state: GameState): LooseKey[] {
    return this.items
      .filter(({ id, duel }) => state.duelsWon.includes(duel) && !state.keys.includes(id))
      .map((item) => this.drops.get(item.id)?.now ?? { ...item, turn: 0, landed: true });
  }

  /** 물리 스텝 직후. center는 토리의 몸통 중심이고, foeAt은 그 결투(DuelData.id)의 상대가 있는 자리(몸 가운데)다. 방에 없으면 null이다. */
  step(center: Point, state: GameState, { key }: GameConfig, foeAt: (duel: string) => Point | null): void {
    for (const item of this.items) if (state.duelsWon.includes(item.duel) && !state.keys.includes(item.id)) this.drop(item, center, key, foeAt);
    for (const item of this.shown(state)) {
      if (!item.landed) continue;
      if (Math.abs(center.x - item.x) > key.pickupRange || Math.abs(center.y - item.y) > key.pickupHeight) continue;
      state.keys.push(item.id);
      this.emit('key-taken');
    }
    for (const door of this.doors) {
      if (!door.closed || !state.keys.includes(door.data.key)) continue;
      const { x, y, height } = door.data;
      if (Math.abs(center.x - x) > key.openRange || center.y < y - height || center.y > y) continue;
      door.open();
      this.emit('key-door-open');
    }
  }

  /** 처음이면 상대의 몸에서 튀어나오게 하고, 그 뒤로는 한 스텝만큼 떨어뜨린다 */
  private drop(item: KeyData, center: Point, key: GameConfig['key'], foeAt: (duel: string) => Point | null): void {
    const last = this.drops.get(item.id);
    if (last?.now.landed) return;
    const from = last?.from ?? foeAt(item.duel);
    if (!from) return;
    const next = { from: { x: from.x, y: from.y }, side: last?.side ?? (center.x < from.x ? -1 : 1), seconds: last ? last.seconds + FIXED_DT : 0 };
    this.drops.set(item.id, { ...next, now: fallen(item, next, key) });
  }
}
