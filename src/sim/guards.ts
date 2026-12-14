import RAPIER from '@dimforge/rapier2d-compat';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { NO_RULES } from '../config/weapons';
import type { HitRules } from '../config/weapons';
import { collisionGroups } from '../physics/groups';
import type { PhysicsWorld } from '../physics/world';
import type { GuardData, Point } from '../rooms/rooms';
import type { GameState } from '../state/gameState';
import type { Tori } from '../tori/body';
import type { Box } from './opponent';

/** 그리기 쪽이 연출을 붙일 일. 꼬리에 맞았다, 꼬리가 방어구에 튕겼다, 토리를 밀쳐 냈다, 쓰러졌다. */
/**
 * guard-windup은 밀칠 예고를 시작한 순간, guard-lunge는 예고가 끝나 밀쳐 내는 순간이다(맞든 안 맞든). guard-shove는 밀치기가 토리에 맞은 것이다.
 */
export type GuardEvent = 'guard-hit' | 'guard-block' | 'guard-shove' | 'guard-down' | 'guard-windup' | 'guard-lunge';

/** 꼬리 타격 한 번의 결과. 맞았다, 방어구에 튕겼다. 치지 않았으면 null이다. */
export type GuardStrike = 'hit' | 'blocked' | null;

/** 이번 스텝에 맞은 밀치기. side는 토리가 밀려난 쪽이고, back은 돌아갈 장면 번호다(없으면 밀려나기만 한다). */
export interface GuardShove {
  side: 1 | -1;
  back: number | null;
}

/** 서 있기 → 밀칠 예고 → 밀친 뒤 쉬기 → 서 있기로 돈다. 체력이 다하면 쓰러진다. */
export type GuardPhase = 'idle' | 'windup' | 'recover' | 'down';

/**
 * 경비 몬스터 하나(PLAN 2.1, 2.3, 10절 묶음 거). 제자리에 서서 길을 막는다. 몸 자리에 지형 그룹의 고정 벽(폭은 몸의 폭, 높이는 blockHeight)을
 * 세워 몸, 대시, 대시 점프를 모두 막는다. 캐릭터의 움직임은 물리로 만들지 않으므로(CLAUDE.md 반드시 지킬 것 4번) 몸은 움직이지 않고,
 * 밀치기는 토리를 넉백으로 밀어낸다. 피해는 없다. 꼬리 판정은 벽이 아니라 몸의 네모(box)로 본다.
 */
export class Guard {
  readonly data: GuardData;
  health: number;
  phase: GuardPhase = 'idle';
  /** 지금 단계에 들어선 뒤 지난 시간(초) */
  elapsed = 0;
  /** 맞아서 번쩍이는 남은 시간(초) */
  flash = 0;
  /** 꼬리가 방어구에 튕겨 회색으로 번쩍이는 남은 시간(초) */
  blocked = 0;
  private readonly world: RAPIER.World;
  private collider: RAPIER.Collider | null;
  /** 이번 휘두르기에서 아직 치지 않았는지. 꼬리를 쉬면(칠 수 있는 구간이 끝나면) 다시 열린다. 1타와 2타는 따로 센다. */
  private open = true;
  /** 다시 칠 수 있을 때까지(초). A 방식처럼 칠 수 있는 구간이 길 때 한 번 휘두르기를 여러 번으로 세지 않게 한다. */
  private wait = 0;

  constructor(physics: PhysicsWorld, data: GuardData) {
    this.data = data;
    this.health = data.health;
    this.world = physics.raw;
    const { x, y, width, blockHeight } = data;
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y - blockHeight / 2));
    const desc = RAPIER.ColliderDesc.cuboid(width / 2, blockHeight / 2).setCollisionGroups(collisionGroups('Terrain'));
    this.collider = this.world.createCollider(desc, body);
  }

  /** 몸의 네모. 꼬리가 여기에 닿으면 맞는다. */
  get box(): Box {
    const { x, y, width, height } = this.data;
    return { left: x - width / 2, right: x + width / 2, top: y - height, bottom: y };
  }

  /** 토리 쪽을 보는 앞면의 x */
  get front(): number {
    return this.data.x + (this.data.facing * this.data.width) / 2;
  }

  /** 길을 막고 있는지. 쓰러지면 벽이 사라진다. */
  get blocking(): boolean {
    return this.collider !== null;
  }

  /** 토리의 몸통 중심이 앞면에서 range 안의 앞쪽에 있는지. 높이가 몸의 키 범위를 벗어나면 아니다. */
  ahead({ x, y }: Point, range: number): boolean {
    const distance = (x - this.front) * this.data.facing;
    return distance > -0.3 && distance <= range && y > this.data.y - this.data.height - 1 && y < this.data.y + 0.5;
  }

  /** 행동을 한 스텝 진행한다. 예고가 끝날 때 토리가 가까이 있으면 밀쳐 내고 true를 준다. */
  act(tori: Tori, { guard }: GameConfig): boolean {
    this.elapsed += FIXED_DT;
    this.flash = Math.max(0, this.flash - FIXED_DT);
    this.blocked = Math.max(0, this.blocked - FIXED_DT);
    this.wait = Math.max(0, this.wait - FIXED_DT);
    const center = tori.position;
    switch (this.phase) {
      case 'idle':
        if (!tori.downed && this.ahead(center, guard.noticeRange)) this.enter('windup');
        return false;
      case 'windup':
        if (this.elapsed + 1e-9 < guard.windupSeconds) return false;
        this.enter('recover');
        if (tori.downed || !this.ahead(center, guard.shoveReach)) return false;
        tori.knockback(this.data.facing, guard.shovePush, guard.shoveLift);
        tori.motion.stopDash();
        return true;
      case 'recover':
        if (this.elapsed + 1e-9 >= guard.recoverSeconds) this.enter('idle');
        return false;
      default:
        return false;
    }
  }

  /** 방어구를 둘렀는지. 설정(config의 guard.armor)이 켜져 있어도 방 데이터가 끈 몬스터(#4의 작은 경비 몬스터)는 두르지 않는다. */
  armored({ guard }: GameConfig): boolean {
    return guard.armor && this.data.armor !== false;
  }

  /** 꼬리가 들어가는지. 방어구를 두르면 밀친 뒤 쉬는 동안만이다. 그리기 쪽은 이때 흐린 색으로 칠한다. */
  exposed(config: GameConfig): boolean {
    return !this.armored(config) || this.phase === 'recover';
  }

  /**
   * 꼬리 타격을 본다. touching은 꼬리를 휘둘러 몸의 네모에 닿았는지, swinging은 꼬리로 칠 수 있는 구간인지다.
   * 한 번 휘두를 때 한 번만 친다. 꼬리가 들어가면(exposed) damage만큼 체력이 줄고, 아니면 방어구에 튕긴다.
   * rules는 꼬리 끝에 단 무기의 규칙이다(config/weapons.ts). 방어구를 뚫는 무기는 언제나 들어가고, 예고를 끊는 무기에 예고 중에 맞으면
   * 밀치지 않고 쉬는 틈으로 간다(근접 강타 무기, PLAN 10절 "싸움의 압박과 손맛" 2단계).
   */
  strike(touching: boolean, swinging: boolean, damage: number, config: GameConfig, rules: HitRules = NO_RULES): GuardStrike {
    if (this.phase === 'down') return null;
    if (!swinging) this.open = true;
    if (!swinging || !this.open || this.wait > 0 || !touching) return null;
    this.open = false;
    return this.take(damage, config, rules);
  }

  /**
   * 날아온 표창에 맞았다(sim/shuriken.ts). 휘두름과 상관없이 맞고, 되때리기 간격은 꼬리와 함께 써서 붙어서 휘두를 때
   * 꼬리와 표창이 두 번 치지 않는다. 쓰러졌거나 간격 안이면 null이다.
   */
  shot(damage: number, config: GameConfig, rules: HitRules = NO_RULES): GuardStrike {
    if (this.phase === 'down' || this.wait > 0) return null;
    return this.take(damage, config, rules);
  }

  private take(damage: number, config: GameConfig, rules: HitRules): GuardStrike {
    this.wait = config.duel.strikeCooldownSeconds;
    if (!this.exposed(config) && !rules.piercesArmor) {
      this.blocked = config.guard.blockFlashSeconds;
      return 'blocked';
    }
    this.health -= damage;
    this.flash = config.guard.flashSeconds;
    if (this.health <= 1e-6) this.fall();
    else if (rules.breaksWindup && this.phase === 'windup') this.enter('recover');
    return 'hit';
  }

  /** 쓰러진다. 벽이 사라져 길이 열린다. */
  private fall(): void {
    this.health = 0;
    this.enter('down');
    if (!this.collider) return;
    this.world.removeCollider(this.collider, true);
    this.collider = null;
  }

  private enter(phase: GuardPhase): void {
    this.phase = phase;
    this.elapsed = 0;
  }
}

/**
 * 방의 경비 몬스터들. 쓰러뜨린 것(상태의 guardsDown)은 만들지 않는다. 쓰러뜨리면 guardsDown에 적는다.
 * Phaser 없이 테스트한다.
 */
export class Guards {
  readonly list: readonly Guard[];
  private readonly emit: (event: GuardEvent) => void;
  /** 지난번에 꺼낸 뒤 맞은 몬스터. 한 번 맞을 때마다 하나씩 들어간다. 꼬리 게이지를 채우려고 Simulation이 꺼낸다(takeHits, PLAN 6.2). */
  private hits: GuardData[] = [];

  constructor(physics: PhysicsWorld, data: readonly GuardData[], state: GameState, emit: (event: GuardEvent) => void) {
    this.list = data.filter(({ id }) => !state.guardsDown.includes(id)).map((guard) => new Guard(physics, guard));
    this.emit = emit;
  }

  /** 지난번에 꺼낸 뒤 맞은 몬스터를 맞은 횟수만큼 꺼낸다. 방어구에 튕긴 것은 들어가지 않는다 */
  takeHits(): GuardData[] {
    return this.hits.splice(0);
  }

  /**
   * 물리 스텝 직전. 몬스터마다 밀칠 예고를 하고 밀쳐 낸다. 밀치기가 맞았으면 토리가 밀려난 쪽과, 장면 입구로 돌아가야 하면
   * (config의 guard.sendBack) 그 장면 번호를 준다. 길의 체력을 깎는 것과 돌려보내는 것(바위와 같은 길인 Hazards.sendBack)은
   * Simulation이 한다.
   */
  act(tori: Tori, config: GameConfig): GuardShove | null {
    let side: 1 | -1 | null = null;
    let back: number | null = null;
    for (const guard of this.list) {
      const was = guard.phase;
      const shoved = guard.act(tori, config);
      if (was === 'idle' && guard.phase === 'windup') this.emit('guard-windup');
      else if (was === 'windup' && guard.phase === 'recover') this.emit('guard-lunge');
      if (!shoved) continue;
      this.emit('guard-shove');
      side = guard.data.facing;
      if (config.guard.sendBack && guard.data.scene !== undefined) back = guard.data.scene;
    }
    return side === null ? null : { side, back };
  }

  /** 몬스터마다 남은 체력. 방을 다시 만들어도 깎인 체력을 이어 가려고 Simulation이 쓴다(config의 guard.healOnReturn). */
  healths(): Map<string, number> {
    return new Map(this.list.map((guard) => [guard.data.id, guard.health]));
  }

  /** healths()로 받아 둔 체력을 다시 넣는다. 쓰러진 몬스터는 다시 만들지 않으므로 목록에 없다. */
  restore(healths: ReadonlyMap<string, number>): void {
    for (const guard of this.list) {
      const health = healths.get(guard.data.id);
      if (health !== undefined && health > 0) guard.health = health;
    }
  }

  /**
   * 꼬리 타격을 본 뒤(Strikes.after 뒤). touches는 꼬리를 휘둘러 그 네모에 닿았는지를 본다(sim/strike.ts의 Strikes.touches).
   * damage는 한 번에 깎는 체력(무기의 피해 배율 × 능력표의 whipPower)이다. hit은 친 자리, 결과(맞음, 튕김), 몬스터가 보는 쪽을 받는다
   * (타격 자국, 히트스톱, 튕길 때 토리를 밀어내기). rules는 꼬리 끝에 단 무기의 규칙이다.
   */
  strike(
    touches: (box: Box) => boolean,
    swinging: boolean,
    damage: number,
    state: GameState,
    config: GameConfig,
    hit: (at: Point, outcome: 'hit' | 'blocked', facing: number) => void,
    rules: HitRules = NO_RULES,
  ): void {
    for (const guard of this.list) {
      if (guard.phase === 'down') continue;
      const touching = swinging && touches(guard.box);
      this.land(guard, guard.strike(touching, swinging, damage, config, rules), state, hit);
    }
  }

  /**
   * 날아가는 표창의 판정 네모(sim/shuriken.ts)가 서 있는 몬스터에 닿았는지 보고, 닿았으면 맞힌다. 닿은 몬스터가 있으면 true이고
   * 표창은 거기서 멈춘다. 되때리기 간격 안이라 맞지 않아도 몸에 닿았으면 멈춘다. hit은 strike와 같다.
   */
  shoot(
    box: Box,
    damage: number,
    state: GameState,
    config: GameConfig,
    hit: (at: Point, outcome: 'hit' | 'blocked', facing: number) => void,
    rules: HitRules = NO_RULES,
  ): boolean {
    const guard = this.list.find((one) => one.phase !== 'down' && boxesMeet(one.box, box));
    if (!guard) return false;
    this.land(guard, guard.shot(damage, config, rules), state, hit);
    return true;
  }

  private land(guard: Guard, outcome: GuardStrike, state: GameState, hit: (at: Point, outcome: 'hit' | 'blocked', facing: number) => void): void {
    if (!outcome) return;
    const { left, right, top, bottom } = guard.box;
    hit({ x: guard.data.facing > 0 ? right : left, y: (top + bottom) / 2 }, outcome, guard.data.facing);
    if (outcome === 'blocked') {
      this.emit('guard-block');
      return;
    }
    this.emit('guard-hit');
    this.hits.push(guard.data);
    // 쓰러지면 벽이 사라진다
    if (guard.blocking) return;
    if (!state.guardsDown.includes(guard.data.id)) state.guardsDown.push(guard.data.id);
    this.emit('guard-down');
  }
}

/** 두 네모(방 좌표)가 겹치는지 */
function boxesMeet(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}
