import RAPIER from '@dimforge/rapier2d-compat';
import type { Abilities } from '../config/abilities';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { collisionGroups } from '../physics/groups';
import { markOneWay } from '../physics/world';
import type { OneWayTop, PhysicsWorld } from '../physics/world';
import type { Grabbable } from '../tori/grab';
import { appears } from '../rooms/rooms';
import type { BoxData, BranchData, NpcData, Point, RoomData, Surface, TerrainData } from '../rooms/rooms';
import type { GameState } from '../state/gameState';
import { SEEN_MACHINE } from '../state/memory';
import { Caterpillars } from './caterpillars';
import { Duel } from './duel';
import type { DuelEvent } from './duel';
import { Talker } from './talker';
import { picksDone } from './weapons';
import { Hazards } from './hazards';
import type { HazardEvent } from './hazards';
import { Keys } from './keys';
import { Lifts } from './lifts';
import type { KeyEvent } from './keys';
import { Guards } from './guards';
import type { GuardEvent } from './guards';
import { Breakables } from './breakables';
import { Scarecrow } from './scarecrow';
import type { BreakableEvent } from './breakables';
import type { ScriptedEvent } from './scripted';

/** 움직이는 물건. 크기는 미터다. */
export interface SimObject {
  kind: 'box';
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  width: number;
  height: number;
  /** 이 물건을 만든 방 데이터 */
  data: BoxData;
}

/** 방 데이터로 만든 바디와 콜라이더. 방에 놓는 것은 회귀 횟수로 거른다(PLAN 7.4). */
export class Room {
  readonly data: RoomData;
  readonly objects: readonly SimObject[];
  /** 꼬리 끝으로 잡을 수 있는 물건과 가지 */
  readonly grabbables: readonly Grabbable[];
  /** 대화하는 인물과 그 문 */
  readonly talkers: readonly Talker[];
  /** 결투장. 이긴 결투는 만들지 않는다. */
  readonly duels: readonly Duel[];
  /** 이긴 결투장에 남은 덤불. 애벌레는 나오지 않고, 불에는 그대로 탄다(sim/caterpillars.ts) */
  readonly thickets: readonly Caterpillars[];
  /** 대본 사건. 저마다 딸린 결투가 진행한다. 이긴 결투의 사건은 만들지 않는다. */
  readonly events: readonly ScriptedEvent[];
  /** 친구 NPC 자리. 회귀 횟수로 거른다. */
  readonly npcs: readonly NpcData[];
  /** 덩굴 덫과 덩굴 장치(PLAN 2.3). 덫은 회귀 횟수로 거른다. */
  readonly hazards: Hazards;
  /** 결투를 이기면 나오는 열쇠와 열쇠 문(PLAN 2.4) */
  readonly keys: Keys;
  /** 리프트(새 계획 7.4). 방을 다시 만들면 처음 자리(LiftData.start)에서 시작한다. */
  readonly lifts: Lifts;
  /** 길을 막는 경비 몬스터(PLAN 2.1). 쓰러뜨린 것(state.guardsDown)은 만들지 않는다. */
  readonly guards: Guards;
  /** 꼬리로 쳐서 부수는 나무상자와 여는 덩굴 벽(PLAN 2.7). 연 벽(state.wallsOpened)은 만들지 않는다. */
  readonly breakables: Breakables;
  /** 치면 휘청이는 허수아비(#1) */
  readonly scarecrows: readonly Scarecrow[];
  /** 매달린 물건과, 떨어질 때까지 남은 시간. 토리가 지나가기 전에는 null이다. */
  private readonly hanging: { object: SimObject; wait: number | null }[];
  private readonly terrain: readonly RAPIER.Collider[];
  private readonly surfaces = new Map<number, Surface>();

  /**
   * state의 회귀 횟수로 놓을 것을 거르고, 말을 건 인물의 문은 열어 둔다. 이긴 결투(state.duelsWon)와 그 사건은 만들지 않는다.
   * abilities는 남은 구간의 능력표 줄이고 결투가 토리의 체력 상한과 넉백에 쓴다. emit은 결투가 알리는 일을 받는다.
   */
  constructor(
    physics: PhysicsWorld,
    data: RoomData,
    config: GameConfig,
    state: GameState,
    abilities: Abilities,
    emit: (event: DuelEvent | HazardEvent | KeyEvent | GuardEvent | BreakableEvent) => void,
  ) {
    this.data = data;
    const ground = physics.raw.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.terrain = data.terrain.map((piece) => this.addTerrain(physics.raw, ground, piece));
    this.objects = data.boxes.filter((box) => appears(box, state.rewinds)).map((box) => addBox(physics, box));
    this.hanging = this.objects.filter(({ data: box }) => box.hang).map((object) => ({ object, wait: null }));
    this.npcs = data.npcs.filter((npc) => appears(npc, state.rewinds));
    this.grabbables = [
      ...this.objects.filter(({ data: box }) => box.grabbable).map(({ body, collider }) => ({ body, collider, fixed: false })),
      ...data.branches.map((branch) => addBranch(physics, branch)),
    ];
    this.talkers = data.talkers
      .filter((talker) => appears(talker, state.rewinds))
      // 경기 진행자의 문은 말을 건 뒤 보스전에 가져갈 무기를 다 골라야 열린다(sim/weapons.ts)
      .map((talker) => new Talker(physics, talker, state.talkedTo.includes(talker.id) && (talker.role !== 'host' || picksDone(state, config))));
    this.duels = data.duels
      .filter((duel) => appears(duel, state.rewinds) && !state.duelsWon.includes(duel.id))
      .map((duel) => new Duel(physics, duel, config, abilities, emit, state.rewinds));
    this.thickets = data.duels.flatMap((duel) =>
      duel.bushes && appears(duel, state.rewinds) && state.duelsWon.includes(duel.id) ? [new Caterpillars(config, duel.bushes, duel.floorY, duel.left, duel.right, 0, true)] : [],
    );
    // 싸우는 동안 사라지는 땅을 그 결투에 넘긴다. 이긴 결투의 땅은 늘 있다.
    for (const duel of this.duels) {
      duel.devices?.recall(state.memory[SEEN_MACHINE] === true);
      duel.attachVanishing(data.terrain.flatMap((piece, i) => (piece.vanishWith === duel.data.id ? [this.terrain[i]] : [])));
    }
    this.events = data.events
      .filter((event) => appears(event, state.rewinds))
      .flatMap((event) => {
        if (!data.duels.some(({ id }) => id === event.duel)) throw new Error(`대본 사건 ${event.id}의 결투 ${event.duel}가 방에 없다`);
        const duel = this.duels.find(({ data: { id } }) => id === event.duel);
        return duel ? [duel.addEvent(event)] : [];
      });
    this.keys = new Keys(physics, data.keys ?? [], data.keyDoors ?? [], emit);
    this.lifts = new Lifts(physics, data.lifts ?? [], this.duels);
    this.guards = new Guards(physics, data.guards ?? [], state, emit, config.foeShield.armorPoints);
    this.hazards = new Hazards(data, config, state.rewinds, state.launchersDown, emit);
    this.breakables = new Breakables(physics, data, state, emit);
    this.scarecrows = (data.scarecrows ?? []).map((scarecrow) => new Scarecrow(scarecrow));
    this.applyMaterials(config);
  }

  surfaceOf(collider: RAPIER.Collider): Surface {
    return this.surfaces.get(collider.handle) ?? 'normal';
  }

  /** 토리의 몸통 중심이 지나간 자리에 매달린 물건을 정한 시간 뒤에 떨어뜨린다. 스텝마다 부른다. */
  releaseHanging(toriX: number): void {
    for (const hold of this.hanging) {
      const { body, data } = hold.object;
      if (!data.hang || body.isDynamic()) continue;
      if (hold.wait === null && toriX > data.hang.untilX) hold.wait = data.hang.delaySeconds;
      if (hold.wait === null) continue;
      if (hold.wait <= 1e-9) body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      hold.wait -= FIXED_DT;
    }
  }

  /** 실행 중에 바뀐 설정을 반영한다 */
  applyMaterials({ ground, props }: GameConfig): void {
    for (const collider of this.terrain) collider.setFriction(ground.friction);
    for (const { collider, data } of this.objects) {
      collider.setFriction(props.friction);
      collider.setRestitution(props.restitution);
      collider.setDensity(data.density ?? props.density);
    }
  }

  private addTerrain(world: RAPIER.World, body: RAPIER.RigidBody, { points, surface, oneWay, noDrop }: TerrainData): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(points.flatMap(({ x, y }) => [x, y])));
    if (!desc) throw new Error('지형 다각형의 점이 한 직선 위에 있다');
    const collider = world.createCollider(desc.setCollisionGroups(collisionGroups('Terrain')), body);
    this.surfaces.set(collider.handle, surface);
    if (oneWay) markOneWay(world, collider, topEdge(points), noDrop === true);
    return collider;
  }
}

/** 한쪽 발판의 윗면. 왼쪽 끝과 오른쪽 끝의 가장 위 점을 잇는다. 두 점의 높이가 같으면 평평한 판이다 */
function topEdge(points: readonly Point[]): OneWayTop {
  const end = (x: number): Point => points.filter((p) => Math.abs(p.x - x) < 1e-6).reduce((top, p) => (p.y < top.y ? p : top));
  const left = end(Math.min(...points.map(({ x }) => x)));
  const right = end(Math.max(...points.map(({ x }) => x)));
  return left.y === right.y ? left.y : { left, right };
}

function addBranch(physics: PhysicsWorld, { x, y, length, thickness }: BranchData): Grabbable {
  const body = physics.raw.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y));
  const desc = RAPIER.ColliderDesc.cuboid(length / 2, thickness / 2).setCollisionGroups(collisionGroups('Branch'));
  return { body, collider: physics.raw.createCollider(desc, body), fixed: true };
}

/** 매달린 물건(열매)은 떨어질 때까지 움직이지 않는 바디로 만든다 */
function addBox(physics: PhysicsWorld, data: BoxData): SimObject {
  const { x, y, width, height, angle } = data;
  const bodyDesc = data.hang ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic();
  const body = physics.raw.createRigidBody(bodyDesc.setTranslation(x, y).setRotation(angle));
  const desc = RAPIER.ColliderDesc.cuboid(width / 2, height / 2).setCollisionGroups(collisionGroups('Prop'));
  const collider = physics.raw.createCollider(desc, body);
  physics.track(body);
  return { kind: 'box', body, collider, width, height, data };
}
