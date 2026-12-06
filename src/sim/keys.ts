import RAPIER from '@dimforge/rapier2d-compat';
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
 * 방의 열쇠와 열쇠 문(PLAN 2.4, 10절 묶음 파). 열쇠는 그 결투를 이기면 나오고, 토리의 몸통 중심이 key.pickupRange 안에 오면 얻는다.
 * 얻은 열쇠는 상태의 keys(timeline)에 적힌다. 열쇠를 지닌 토리의 몸통 중심이 문에서 key.openRange 안에 오면 문이 열린다.
 * 물리로 움직이는 것이 없어 판정만 한다. Phaser 없이 테스트한다.
 */
export class Keys {
  readonly items: readonly KeyData[];
  readonly doors: readonly KeyDoor[];
  private readonly emit: (event: KeyEvent) => void;

  constructor(physics: PhysicsWorld, items: readonly KeyData[], doors: readonly KeyDoorData[], emit: (event: KeyEvent) => void) {
    this.items = items;
    this.doors = doors.map((door) => new KeyDoor(physics, door));
    this.emit = emit;
  }

  /** 지금 땅에 놓여 있는 열쇠. 결투를 이겼고 아직 얻지 않은 것이다. */
  shown(state: GameState): KeyData[] {
    return this.items.filter(({ id, duel }) => state.duelsWon.includes(duel) && !state.keys.includes(id));
  }

  /** 물리 스텝 직후. center는 토리의 몸통 중심이다. */
  step(center: Point, state: GameState, { key }: GameConfig): void {
    for (const item of this.shown(state)) {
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
}
