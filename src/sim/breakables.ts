import RAPIER from '@dimforge/rapier2d-compat';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { collisionGroups } from '../physics/groups';
import type { PhysicsWorld } from '../physics/world';
import type { CrateData, Point, RoomData, VineWallData } from '../rooms/rooms';
import type { GameState } from '../state/gameState';
import type { Box } from './opponent';

/**
 * 꼬리로 쳐서 부수거나 여는 것(PLAN 2.7, 2.8, 10절 묶음 너). #1의 나무상자와 #3의 덩굴 벽이다.
 * 둘 다 캐릭터가 아니라 물리로 움직이지 않는다. 덩굴 벽은 경비 몬스터(sim/guards.ts)처럼 지형 그룹의 고정 상자를 세워 길을 막고,
 * 체력이 다하면 상자를 지운다. 나무상자는 부딪히지 않고 한 번 맞으면 부서진다. Phaser 없이 테스트한다.
 */

/** 그리기 쪽이 연출을 붙일 일. 상자가 부서졌다, 덩굴 벽이 맞았다, 덩굴 벽이 열렸다. */
export type BreakableEvent = 'crate-break' | 'wall-hit' | 'wall-open' | 'thorn-blocked';

/**
 * 한 번 휘두를 때 한 번만 맞게 하는 문. 꼬리를 쉬면(칠 수 있는 구간이 끝나면) 다시 열린다. A 방식처럼 칠 수 있는 구간이 길어도
 * 다시 맞으려면 duel.strikeCooldownSeconds를 기다린다. 경비 몬스터(Guard.strike)와 같은 규칙이다.
 */
class SwingGate {
  private open = true;
  private wait = 0;

  tick(): void {
    this.wait = Math.max(0, this.wait - FIXED_DT);
  }

  /** 이번 스텝에 맞았는지. 맞았으면 다음 휘두르기까지 닫는다. */
  take(touching: boolean, swinging: boolean, cooldown: number): boolean {
    if (!swinging) this.open = true;
    if (!swinging || !this.open || this.wait > 0 || !touching) return false;
    this.open = false;
    this.wait = cooldown;
    return true;
  }
}

/** 덩굴 벽 하나. 열면 길을 막던 상자가 사라진다. */
export class VineWall {
  readonly data: VineWallData;
  health: number;
  /** 맞아서 흔들리는 남은 시간(초) */
  flash = 0;
  private readonly gate = new SwingGate();
  private readonly world: RAPIER.World;
  private collider: RAPIER.Collider | null;

  constructor(physics: PhysicsWorld, data: VineWallData) {
    this.data = data;
    this.health = data.health;
    this.world = physics.raw;
    const { x, y, width, height } = data;
    // 비탈진 땅에서도 밑이 뜨지 않게 땅 밑으로 0.2m 더 묻는다
    const sunk = height + 0.2;
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y - height + sunk / 2));
    const desc = RAPIER.ColliderDesc.cuboid(width / 2, sunk / 2).setCollisionGroups(collisionGroups('Terrain'));
    this.collider = this.world.createCollider(desc, body);
  }

  /** 꼬리가 닿으면 맞는 네모. 벽 전체다. */
  get box(): Box {
    const { x, y, width, height } = this.data;
    return { left: x - width / 2, right: x + width / 2, top: y - height, bottom: y };
  }

  /** 아직 길을 막고 있는지 */
  get closed(): boolean {
    return this.collider !== null;
  }

  tick(): void {
    this.gate.tick();
    this.flash = Math.max(0, this.flash - FIXED_DT);
  }

  /** 꼬리 타격을 본다. 맞으면 damage만큼 체력이 준다. 맞았으면 true다. */
  strike(touching: boolean, swinging: boolean, damage: number, { duel, breakable }: GameConfig): boolean {
    if (!this.closed || !this.gate.take(touching, swinging, duel.strikeCooldownSeconds)) return false;
    this.health = Math.max(0, this.health - damage);
    this.flash = breakable.flashSeconds;
    if (this.health <= 1e-6) this.openUp();
    return true;
  }

  /** 가시덤불을 불이 아닌 것으로 쳤는지. 맞은 것처럼 흔들리기만 하고 체력은 그대로다. */
  bounce(touching: boolean, swinging: boolean, { duel, breakable }: GameConfig): boolean {
    if (!this.closed || !this.gate.take(touching, swinging, duel.strikeCooldownSeconds)) return false;
    this.flash = breakable.flashSeconds;
    return true;
  }

  /** 표창이 밧줄을 끊었다. 맞은 것처럼 흔들리고 바로 열린다. */
  cut(): void {
    this.flash = 0.2;
    this.openUp();
  }

  private openUp(): void {
    this.health = 0;
    if (!this.collider) return;
    this.world.removeCollider(this.collider, true);
    this.collider = null;
  }
}

/** 나무상자 하나. 길을 막지 않고, 한 번 맞으면 부서진다. */
export class Crate {
  readonly data: CrateData;
  broken = false;
  private readonly gate = new SwingGate();

  constructor(data: CrateData) {
    this.data = data;
  }

  get box(): Box {
    const { x, y, size } = this.data;
    return { left: x - size / 2, right: x + size / 2, top: y - size, bottom: y };
  }

  /** 꼬리가 닿으면 부서지는 네모. 상자보다 좌우와 위로 reach만큼 넓다(breakable.crateReach). */
  hitBox(reach: number): Box {
    const { left, right, top, bottom } = this.box;
    return { left: left - reach, right: right + reach, top: top - reach, bottom };
  }

  tick(): void {
    this.gate.tick();
  }

  strike(touching: boolean, swinging: boolean, { duel }: GameConfig): boolean {
    if (this.broken || !this.gate.take(touching, swinging, duel.strikeCooldownSeconds)) return false;
    this.broken = true;
    return true;
  }
}

/**
 * 방의 나무상자와 덩굴 벽. 연 덩굴 벽(상태의 wallsOpened)은 만들지 않는다. 열면 wallsOpened에 적는다.
 * 부순 나무상자는 적지 않아 방을 다시 만들면 다시 놓인다.
 */
export class Breakables {
  readonly walls: readonly VineWall[];
  readonly crates: readonly Crate[];
  private readonly emit: (event: BreakableEvent) => void;
  /**
   * 지난번에 꺼낸 뒤 부서진 나무상자의 가운데와 나무상자 더미를 맞힌 자리. 그 자리에서 영혼 빛을 내려고 Simulation이 꺼낸다
   * (takeBroken, PLAN 6.2). 나무상자는 한 번에 부서지고, 더미는 여러 번 맞아야 열린다.
   */
  private broken: Point[] = [];

  constructor(physics: PhysicsWorld, room: RoomData, state: GameState, emit: (event: BreakableEvent) => void) {
    this.walls = (room.vineWalls ?? []).filter(({ id }) => !state.wallsOpened.includes(id)).map((wall) => new VineWall(physics, wall));
    this.crates = (room.crates ?? []).map((crate) => new Crate(crate));
    this.emit = emit;
  }

  /** 지난번에 꺼낸 뒤 부서진 나무상자의 가운데와 나무상자 더미를 맞힌 자리를 꺼낸다 */
  takeBroken(): Point[] {
    return this.broken.splice(0);
  }

  /**
   * 꼬리가 아닌 것이 나무상자를 깬다. #1의 친구 인물이 쳐 보일 때다(sim/friendPlay.ts). 토리가 깬 것처럼 부서지고 영혼 빛도 나온다.
   * 깼으면 true다.
   */
  breakCrate(id: string): boolean {
    const crate = this.crates.find(({ data }) => data.id === id);
    if (!crate || crate.broken) return false;
    crate.broken = true;
    this.broken.push({ x: crate.data.x, y: crate.data.y - crate.data.size / 2 });
    this.emit('crate-break');
    return true;
  }

  /** 스텝마다 부른다 */
  tick(): void {
    for (const wall of this.walls) wall.tick();
    for (const crate of this.crates) crate.tick();
  }

  /**
   * 꼬리 타격을 본 뒤(Strikes.after 뒤). touches는 꼬리를 휘둘러 그 네모에 닿았는지를 본다(sim/strike.ts의 Strikes.touches).
   * damage는 한 번에 깎는 체력(무기의 피해 배율 × 능력표의 whipPower)이다. hit은 맞힌 자리를 받는다(타격 자국과 히트스톱).
   * burns는 근접 강타 무기의 불이 그 네모에 닿았는지를 본다. 불로만 태우는 가시덤불(burnOnly)은 불이 닿아야 깎이고,
   * 꼬리나 다른 무기로 치면 blocked가 그 자리와 튕겨 나갈 쪽을 받는다(방어구에 튕긴 경비 몬스터와 같은 손맛, PLAN 2.10).
   */
  strike(
    touches: (box: Box) => boolean,
    swinging: boolean,
    damage: number,
    state: GameState,
    config: GameConfig,
    hit: (at: Point) => void,
    burns: (box: Box) => boolean = () => false,
    blocked: (at: Point) => void = () => undefined,
    weapon: string | null = null,
  ): void {
    for (const wall of this.walls) {
      if (!wall.closed) continue;
      const at = { x: wall.data.x, y: wall.data.y - Math.min(wall.data.height, 1) / 2 };
      const { opensWith } = wall.data;
      if (opensWith === 'cutter') {
        // 표창으로만 끊는 밧줄 발. 꼬리로 치면 튕긴다(shoot이 표창을 본다)
        if (wall.bounce(swinging && touches(wall.box), swinging, config)) {
          blocked(at);
          this.emit('thorn-blocked');
        }
        continue;
      }
      if (opensWith === 'hidden') {
        // 독니로 물어야 시드는 줄기 벽. 다른 무기나 꼬리로 치면 튕긴다
        const biting = weapon === 'hidden' && swinging && touches(wall.box);
        if (!biting && wall.bounce(swinging && touches(wall.box), swinging, config)) {
          blocked(at);
          this.emit('thorn-blocked');
          continue;
        }
        if (!wall.strike(biting, swinging, wall.data.health, config)) continue;
      } else if (wall.data.burnOnly) {
        const burning = swinging && burns(wall.box);
        // 불이 아닌 것으로 쳤다. 한 번 휘두를 때 한 번만 튕긴다(SwingGate)
        if (!burning && wall.bounce(swinging && touches(wall.box), swinging, config)) {
          blocked(at);
          this.emit('thorn-blocked');
          continue;
        }
        if (!wall.strike(burning, swinging, wall.data.health, config)) continue;
      } else if (!wall.strike(swinging && touches(wall.box), swinging, damage, config)) continue;
      hit(at);
      // 나무상자 더미(#3)는 칠 때마다 나무상자를 친 것과 같이 영혼 빛을 낸다(PLAN 6.2)
      if (wall.data.look === 'crates') this.broken.push(at);
      this.emit('wall-hit');
      if (wall.closed) continue;
      if (!state.wallsOpened.includes(wall.data.id)) state.wallsOpened.push(wall.data.id);
      this.emit('wall-open');
    }
    this.strikeCrates(touches, swinging, config, hit);
  }

  /**
   * 날아가는 표창이 이번 스텝에 지나가는 네모(sweep)가 표창으로만 끊는 밧줄 발에 닿으면 끊는다(opensWith 'cutter'). 끊었으면 true다.
   * 밧줄 발은 지형이라 표창이 거기서 멈추므로, 표창의 레이캐스트보다 먼저 본다(sim/simulation.ts의 starHits).
   */
  shoot(sweep: Box, state: GameState, hit: (at: Point) => void): boolean {
    for (const wall of this.walls) {
      if (!wall.closed || wall.data.opensWith !== 'cutter') continue;
      const box = wall.box;
      if (sweep.right < box.left || sweep.left > box.right || sweep.bottom < box.top || sweep.top > box.bottom) continue;
      wall.cut();
      hit({ x: wall.data.x, y: (sweep.top + sweep.bottom) / 2 });
      this.emit('wall-hit');
      if (!state.wallsOpened.includes(wall.data.id)) state.wallsOpened.push(wall.data.id);
      this.emit('wall-open');
      return true;
    }
    return false;
  }

  private strikeCrates(touches: (box: Box) => boolean, swinging: boolean, config: GameConfig, hit: (at: Point) => void): void {
    for (const crate of this.crates) {
      if (crate.broken) continue;
      if (!crate.strike(swinging && touches(crate.hitBox(config.breakable.crateReach)), swinging, config)) continue;
      const { left, right, top, bottom } = crate.box;
      const center = { x: (left + right) / 2, y: (top + bottom) / 2 };
      hit(center);
      this.broken.push(center);
      this.emit('crate-break');
    }
  }
}
