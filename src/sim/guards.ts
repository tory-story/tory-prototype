import RAPIER from '@dimforge/rapier2d-compat';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { NO_RULES } from '../config/weapons';
import type { HitRules } from '../config/weapons';
import { collisionGroups } from '../physics/groups';
import type { PhysicsWorld } from '../physics/world';
import type { GuardData, GuardKind, Point } from '../rooms/rooms';
import type { GameState } from '../state/gameState';
import type { Tori } from '../tori/body';
import type { Box } from './opponent';
import { boxOverlaps } from './opponent';

/**
 * 그리기 쪽과 소리가 받을 일. guard-windup은 예고를 시작한 순간, guard-lunge는 예고가 끝나 공격이 나가는 순간(밀치기, 돌진, 뛰어들기)이다.
 * guard-shove는 몬스터의 공격이 토리에 맞은 것이고, guard-spit은 침을 뱉은 순간, guard-land는 뛰어든 몬스터가 땅에 내린 순간,
 * guard-break는 방패 몬스터의 목도리(갑옷)가 깨진 순간, spit-pop은 꼬리로 침을 터뜨린 순간이다.
 */
export type GuardEvent =
  | 'guard-hit'
  | 'guard-block'
  | 'guard-shove'
  | 'guard-down'
  | 'guard-windup'
  | 'guard-lunge'
  | 'guard-spit'
  | 'guard-land'
  | 'guard-break'
  | 'spit-pop';

/** 꼬리 타격 한 번의 결과. 맞았다, 방어구에 튕겼다. 치지 않았으면 null이다. */
export type GuardStrike = 'hit' | 'blocked' | null;

/** 이번 스텝에 토리가 맞은 공격. side는 토리가 밀려난 쪽이고, back은 돌아갈 장면 번호다(없으면 밀려나기만 한다). */
export interface GuardShove {
  side: 1 | -1;
  back: number | null;
}

/**
 * 기다림(걷거나 서 있다) → 예고 → 공격 → 쉬기 → 기다림으로 돈다. 체력이 다하면 쓰러진다.
 * 공격(attack)은 몸이 움직이는 공격(돌진, 뛰어들기)에만 있다. 밀치기와 침은 예고가 끝나는 순간에 나가고 바로 쉬기로 간다.
 */
export type GuardPhase = 'idle' | 'windup' | 'attack' | 'recover' | 'down';

/** 몸이 큰 몬스터인지. 꼬리 게이지가 차는 양(config의 tailGauge)과 머리 위 체력바의 모양이 다르다. */
export function isBigGuard(data: Pick<GuardData, 'kind' | 'armor'>): boolean {
  return data.kind === 'shield' || ((data.kind ?? 'post') === 'post' && data.armor !== false);
}

/**
 * 침 한 방울(침 뱉는 몬스터). 몬스터의 입 높이에서 곧게 날아가 토리의 몸에 닿으면 맞는다. 꼬리로 치면 터진다.
 * 캐릭터가 아니라 코드가 옮기는 날아가는 것이다(CLAUDE.md 반드시 지킬 것 4번).
 */
export class Spit {
  x: number;
  readonly y: number;
  readonly direction: 1 | -1;
  /** 날아간 거리(m) */
  traveled = 0;
  gone = false;
  /** 날아간 시간(초). 그리기 쪽이 흔들림에 쓴다. */
  age = 0;

  constructor(x: number, y: number, direction: 1 | -1) {
    this.x = x;
    this.y = y;
    this.direction = direction;
  }

  box(radius: number): Box {
    return { left: this.x - radius, right: this.x + radius, top: this.y - radius, bottom: this.y + radius };
  }
}

/**
 * 경비 몬스터 하나(새 계획 5절, 8.2). 2026-12-15에 개발 담당이 "모두가 한 패턴만 반복하고 제자리에 서서 모션만 반복한다"고 해서
 * 종류마다 하는 일을 하나씩 나눠 섞어 놓고, 모두 자기 구역(GuardData.zone) 안에서 움직이게 다시 짰다. 종류는 다섯이다.
 * - 제자리(post): 2026-12-14까지의 경비 몬스터. 서서 예고하고 밀쳐 낸 뒤 쉰다. #1에만 있다가 2026-12-15에 허수아비로 바꿔 지금 길에는 없다.
 * - 돌진(charger): 낮고 긴 몸으로 걸어 다니다 토리를 보면 땅을 긁으며 예고하고 일직선으로 달려든다. 뛰어넘거나 대시로 지나간다.
 * - 뛰어들기(leaper): 거리를 재다가 웅크려 예고하고, 예고가 끝날 때 토리가 선 자리로 뛰어든다. 물러서거나 비켜서 피하고 내린 뒤에 친다.
 * - 침(spitter): 다가가면 물러서며 멀리서 목주머니를 부풀려 예고하고 낮게 침을 뱉는다. 뛰어넘거나 꼬리로 터뜨리고 다가가 친다.
 * - 방패(shield): 큰 목도리도마뱀. 펼친 목도리가 앞을 막아 앞에서 친 꼬리는 튕기고 목도리만 깎인다. 다 깎이면 깨져 어디서든 맞는다.
 *   밀친 뒤 쉬는 틈, 뒤에서 친 꼬리, 불(갑옷을 뚫는 무기)은 바로 들어간다. 몸 자리에 지형 그룹의 고정 벽을 세워 길을 막고 벽도 함께 움직인다.
 * 캐릭터의 움직임은 물리로 만들지 않는다(반드시 지킬 것 4번). 걷기, 돌진, 뛰어들기는 모두 코드가 자리를 옮긴다.
 * 작은 몬스터(돌진, 뛰어들기, 침)는 길을 막지 않고, 공격할 때만 몸이나 침이 토리에 닿으면 다친다. 대시하는 동안에는 지나간다(날아오는 덩굴과 같다).
 */
export class Guard {
  readonly data: GuardData;
  readonly kind: GuardKind;
  health: number;
  /** 방패 몬스터의 목도리(갑옷)가 남은 칸. 0이면 깨졌다. 다른 종류는 0이다. */
  armor: number;
  phase: GuardPhase = 'idle';
  /** 지금 단계에 들어선 뒤 지난 시간(초) */
  elapsed = 0;
  /** 맞아서 번쩍이는 남은 시간(초) */
  flash = 0;
  /** 꼬리가 방어구에 튕겨 회색으로 번쩍이는 남은 시간(초) */
  blocked = 0;
  /** 몸 가운데의 x(m). 움직이는 몬스터는 걷고 달려들며 바뀐다. */
  x: number;
  /** 보는 쪽 */
  facing: 1 | -1;
  /** 발이 땅에서 뜬 높이(m). 뛰어든 몬스터만 뜬다. */
  lift = 0;
  /** 이번 스텝에 걸은 빠르기(m/s, 보는 쪽이 +). 그리기 쪽이 걷는 다리에 쓴다. */
  pace = 0;
  /** 걸은 거리의 합(m). 그리기 쪽이 다리를 움직이는 박자로 쓴다. */
  stride = 0;
  /** 토리를 알아볼 수 있는지. 먼저 만날 몬스터가 있으면(GuardData.after) 그 몬스터가 쓰러질 때까지 거짓이다. */
  awake: boolean;
  /** 예고가 아닌 공격의 쉬는 시간(초). 쉬기에서 나와 이 시간이 지나야 다시 예고한다. */
  private cooldown = 0;
  /** 걸어 다닐 때 가는 쪽과, 구역 끝에서 멈춰 쉬는 남은 시간 */
  private patrol: 1 | -1;
  private pause = 0;
  /** 토리를 보고 있는 동안 몸을 돌리기까지 남은 시간(방패 몬스터) */
  private turning = 0;
  /** 맞아서 뒤로 더 밀려날 거리(m, 방 좌표의 x 쪽 부호) */
  private recoil = 0;
  /** 돌진과 뛰어들기가 시작된 x와 가는 x. 돌진은 to까지 가거나 구역 끝에서 멈춘다. */
  private from = 0;
  private to = 0;
  /** 이번 공격이 토리에 이미 맞았는지 */
  private landed = false;
  /** 쉬는 시간의 길이(초). 맞아서 예고가 끊겼으면 짧다. */
  private rest = 0;
  private readonly world: RAPIER.World;
  private body: RAPIER.RigidBody | null = null;
  private collider: RAPIER.Collider | null = null;
  /** 이번 휘두르기에서 아직 치지 않았는지. 꼬리를 쉬면(칠 수 있는 구간이 끝나면) 다시 열린다. */
  private open = true;
  /** 다시 칠 수 있을 때까지(초). A 방식처럼 칠 수 있는 구간이 길 때 한 번 휘두르기를 여러 번으로 세지 않게 한다. */
  private wait = 0;
  /**
   * 불에 타는 남은 시간(초)과 1초에 깎는 체력. 근접 강타 무기의 불에 맞으면 결투 상대처럼 탄다(config/weapons.ts의 burnSeconds, burnDamage,
   * 2026-12-15 밤 연출 담당). 다시 맞으면 처음부터 다시 탄다. 그리기 쪽은 이 동안 붉게 번쩍이고 깎인 체력을 숫자로 띄운다.
   */
  burning = 0;
  private burnRate = 0;
  /** 타서 깎였지만 아직 꼬리 게이지로 세지 않은 체력(takeBurned) */
  private charred = 0;

  constructor(physics: PhysicsWorld, data: GuardData, armorPoints = 0) {
    this.data = data;
    this.kind = data.kind ?? 'post';
    this.health = data.health;
    this.armor = this.kind === 'shield' && data.armor !== false ? armorPoints : 0;
    this.awake = data.after === undefined;
    this.x = data.x;
    this.facing = data.facing;
    this.patrol = data.facing;
    this.world = physics.raw;
    // 길을 막는 것은 제자리와 방패 몬스터뿐이다. 벽의 높이는 blockHeight(없으면 몸의 키)다.
    if (this.kind !== 'post' && this.kind !== 'shield') return;
    const blockHeight = data.blockHeight ?? data.height;
    this.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(data.x, data.y - blockHeight / 2));
    const desc = RAPIER.ColliderDesc.cuboid(data.width / 2, blockHeight / 2).setCollisionGroups(collisionGroups('Terrain'));
    this.collider = this.world.createCollider(desc, this.body);
  }

  /** 지금 단계가 지나간 정도(0~1). 그리기 쪽이 자세를 고르는 데 쓴다. 쉬기는 이번 쉬는 시간(맞아서 짧아졌으면 그 길이)으로 잰다. */
  progress(config: GameConfig): number {
    const values = this.kind === 'charger' ? config.foeCharge : this.kind === 'leaper' ? config.foeLeap : this.kind === 'spitter' ? config.foeSpit : null;
    let seconds = 1;
    if (this.phase === 'windup') seconds = values ? values.windupSeconds : config.guard.windupSeconds;
    else if (this.phase === 'recover') seconds = this.rest > 0 ? this.rest : (values?.recoverSeconds ?? config.guard.recoverSeconds);
    else if (this.phase === 'attack') seconds = this.kind === 'leaper' ? config.foeLeap.airSeconds : config.foeCharge.chargeDistance / Math.max(config.foeCharge.chargeSpeed, 1e-3);
    return Math.min(1, this.elapsed / Math.max(seconds, 1e-3));
  }

  /** 몸의 네모. 꼬리가 여기에 닿으면 맞는다. */
  get box(): Box {
    const { y, width, height } = this.data;
    const bottom = y - this.lift;
    return { left: this.x - width / 2, right: this.x + width / 2, top: bottom - height, bottom };
  }

  /** 토리 쪽을 보는 앞면의 x */
  get front(): number {
    return this.x + (this.facing * this.data.width) / 2;
  }

  /** 길을 막고 있는지. 쓰러지면 벽이 사라진다. 막지 않는 작은 몬스터는 쓰러지기 전까지 true다. */
  get blocking(): boolean {
    return this.collider !== null || (this.body === null && this.phase !== 'down');
  }

  /** 지금 예고하거나 공격하는 중인지(맞으면 다치는 때) */
  get threatening(): boolean {
    return this.phase === 'windup' || this.phase === 'attack';
  }

  /** 오가는 구역 안에서 몸 가운데가 머물 수 있는 x의 범위. 구역이 없으면 처음 자리에 묶인다. 토리를 알아보기 전에는 좁은 구역이다. */
  get range(): readonly [number, number] {
    const zone = this.awake ? this.data.zone : (this.data.after?.zone ?? this.data.zone);
    if (!zone) return [this.data.x, this.data.x];
    const half = this.data.width / 2;
    return [Math.min(zone[0] + half, this.data.x), Math.max(zone[1] - half, this.data.x)];
  }

  /** 토리의 몸통 중심이 앞면에서 range 안의 앞쪽에 있는지. 높이가 몸의 키 범위를 벗어나면 아니다. */
  ahead({ x, y }: Point, range: number): boolean {
    const distance = (x - this.front) * this.facing;
    return distance > -0.3 && distance <= range && this.level(y);
  }

  /** 토리의 몸통 중심의 높이가 이 몬스터가 선 땅에서 싸울 만한 높이인지 */
  private level(y: number): boolean {
    return y > this.data.y - this.data.height - 1 && y < this.data.y + 0.5;
  }

  /**
   * 토리가 보이는지. 같은 땅 높이에 있고, 몸 가운데에서 sight 안이며, 구역에서 sight보다 멀지 않다.
   */
  private sees({ x, y }: Point, sight: number): boolean {
    if (!this.awake || !this.level(y) || Math.abs(x - this.x) > sight) return false;
    const [left, right] = this.data.zone ?? [this.data.x, this.data.x];
    return x > left - sight && x < right + sight;
  }

  /**
   * 먼저 만날 몬스터가 쓰러졌거나(leaderDown) 토리가 기다리는 구역의 앞쪽 끝(처음 보는 쪽)을 넘어왔으면 토리를 알아본다. 뒤에서 온 토리는
   * 구역 뒤 WAKE_BEHIND 안에서 알아본다(고리의 뚜껑 밑으로 내려온 때). 앞의 몬스터가 쓰러져 알아본 때에는 곧바로 공격하지 않고
   * guard.wakeSeconds 동안 쉰다. 이긴 토리가 다음 상대를 보고 자리를 잡을 틈이다.
   */
  notice({ x, y }: Point, leaderDown: boolean, { guard }: GameConfig): void {
    if (this.awake || !this.data.after) return;
    const [left, right] = this.data.after.zone;
    const [front, behind] = this.data.facing < 0 ? [left, right + WAKE_BEHIND] : [left - WAKE_BEHIND, right];
    const crossed = this.level(y) && x > front && x < behind;
    if (!leaderDown && !crossed) return;
    this.awake = true;
    if (leaderDown || this.data.after.id === undefined) this.cooldown = Math.max(this.cooldown, guard.wakeSeconds);
  }

  /** 행동을 한 스텝 진행한다. 이번 스텝에 공격이 토리에 맞았으면 토리가 밀려날 쪽을 준다. */
  act(tori: Tori, config: GameConfig, spits: Spit[], emit: (event: GuardEvent) => void, mercy: boolean): 1 | -1 | null {
    this.elapsed += FIXED_DT;
    this.flash = Math.max(0, this.flash - FIXED_DT);
    this.blocked = Math.max(0, this.blocked - FIXED_DT);
    this.wait = Math.max(0, this.wait - FIXED_DT);
    this.cooldown = Math.max(0, this.cooldown - FIXED_DT);
    this.pace = 0;
    if (this.phase === 'down') return null;
    this.applyRecoil(config);
    switch (this.kind) {
      case 'charger':
        return this.actCharger(tori, config, emit, mercy);
      case 'leaper':
        return this.actLeaper(tori, config, emit, mercy);
      case 'spitter':
        this.actSpitter(tori, config, spits, emit);
        return null;
      case 'shield':
        return this.actShield(tori, config, emit, mercy);
      default:
        return this.actPost(tori, config, emit, mercy);
    }
  }

  // ---- 종류마다의 행동 ----

  /** 제자리(2026-12-14까지의 경비 몬스터): 앞에 오면 예고하고, 예고가 끝날 때 아직 가까이 있으면 밀쳐 낸다 */
  private actPost(tori: Tori, config: GameConfig, emit: (event: GuardEvent) => void, mercy: boolean): 1 | -1 | null {
    return this.shoveCycle(tori, config, emit, mercy, () => !tori.downed && this.ahead(tori.position, config.guard.noticeRange));
  }

  /** 예고 → 밀치기 → 쉬기. start가 참이면 기다림에서 예고로 간다. 제자리와 방패 몬스터가 쓴다. */
  private shoveCycle(tori: Tori, { guard }: GameConfig, emit: (event: GuardEvent) => void, mercy: boolean, start: () => boolean): 1 | -1 | null {
    switch (this.phase) {
      case 'idle':
        if (start()) {
          this.enter('windup');
          emit('guard-windup');
        }
        return null;
      case 'windup':
        if (this.elapsed + 1e-9 < guard.windupSeconds) return null;
        this.rest = guard.recoverSeconds;
        this.enter('recover');
        emit('guard-lunge');
        if (tori.downed || !mercy || !this.ahead(tori.position, guard.shoveReach)) return null;
        tori.knockback(this.facing, guard.shovePush, guard.shoveLift);
        tori.motion.stopDash();
        return this.facing;
      case 'recover':
        if (this.elapsed + 1e-9 >= this.rest) this.enter('idle');
        return null;
      default:
        return null;
    }
  }

  /** 방패: 걸어 다니다 토리를 보면 돌아서서 다가가고, 앞에 오면 밀쳐 낸다 */
  private actShield(tori: Tori, config: GameConfig, emit: (event: GuardEvent) => void, mercy: boolean): 1 | -1 | null {
    const values = config.foeShield;
    const at = tori.position;
    if (this.phase === 'idle') {
      if (!tori.downed && this.sees(at, values.sight)) {
        this.faceToward(at.x, values.turnSeconds);
        const gap = (at.x - this.front) * this.facing;
        // 앞면이 토리에서 keepGap만큼 떨어진 자리까지 다가간다. 몸이 토리를 밀고 들어가지 않게 토리 몸의 반폭보다 가까이 가지 않는다
        if (this.turning <= 0 && gap > values.keepGap) this.walk(this.x + this.facing * (gap - values.keepGap), values.chaseSpeed, at.x);
      } else this.wander(values.walkSpeed, values.pauseSeconds, at.x);
    }
    const resting = this.phase === 'recover';
    const ready = (): boolean => !tori.downed && this.cooldown <= 0 && this.turning <= 0 && this.ahead(at, config.guard.noticeRange);
    const hit = this.shoveCycle(tori, config, emit, mercy, ready);
    // 쉬기가 끝나도 foeShield.cooldownSeconds 동안은 예고하지 않는다(목도리를 칠 틈)
    if (resting && this.phase === 'idle') this.cooldown = values.cooldownSeconds;
    this.moveWall();
    return hit;
  }

  /** 돌진: 걸어 다니다 토리가 앞에 보이면 땅을 긁으며 예고하고, 보는 쪽으로 곧게 달려든다 */
  private actCharger(tori: Tori, config: GameConfig, emit: (event: GuardEvent) => void, mercy: boolean): 1 | -1 | null {
    const values = config.foeCharge;
    const at = tori.position;
    switch (this.phase) {
      case 'idle': {
        if (tori.downed || !this.sees(at, values.sight)) {
          this.wander(values.walkSpeed, values.pauseSeconds, null);
          return null;
        }
        this.faceToward(at.x, 0);
        const distance = Math.abs(at.x - this.x);
        // 너무 가까우면 달려들 거리가 없어 돌아서서 걸어 물러난다. 이때 등을 친다
        if (distance < values.minRange) this.walk(this.x - this.facing * values.minRange, values.walkSpeed, null);
        else if (this.cooldown <= 0 && distance <= values.chargeRange) {
          this.enter('windup');
          emit('guard-windup');
        } else if (distance > values.chargeRange) this.walk(at.x, values.walkSpeed, null);
        return null;
      }
      case 'windup':
        if (this.elapsed + 1e-9 < values.windupSeconds) return null;
        this.from = this.x;
        this.to = this.x + this.facing * values.chargeDistance;
        this.landed = false;
        this.enter('attack');
        emit('guard-lunge');
        return null;
      case 'attack': {
        const before = this.x;
        this.walk(this.to, values.chargeSpeed, null);
        let hit: 1 | -1 | null = null;
        if (this.touch(tori, mercy)) {
          hit = this.facing;
          tori.knockback(this.facing, values.push, values.lift);
          tori.motion.stopDash();
          this.landed = true;
        }
        // 갈 자리에 닿았거나 구역 끝에 막혔거나 토리에 부딪혔으면 멈춰 헐떡인다
        const stopped = Math.abs(this.x - before) < 1e-6 || Math.abs(this.x - this.to) < 1e-6;
        if (hit !== null || stopped) {
          this.rest = values.recoverSeconds;
          this.cooldown = values.cooldownSeconds;
          this.enter('recover');
        }
        return hit;
      }
      case 'recover':
        if (this.elapsed + 1e-9 >= this.rest) this.enter('idle');
        return null;
      default:
        return null;
    }
  }

  /** 뛰어들기: 토리와 거리를 재다가 웅크려 예고하고, 예고가 끝날 때 토리가 선 자리로 뛰어든다 */
  private actLeaper(tori: Tori, config: GameConfig, emit: (event: GuardEvent) => void, mercy: boolean): 1 | -1 | null {
    const values = config.foeLeap;
    const at = tori.position;
    switch (this.phase) {
      case 'idle': {
        if (tori.downed || !this.sees(at, values.sight)) {
          this.wander(values.walkSpeed, values.pauseSeconds, null);
          return null;
        }
        this.faceToward(at.x, 0);
        const distance = Math.abs(at.x - this.x);
        if (this.cooldown <= 0 && distance >= values.nearDistance && distance <= values.farDistance) {
          this.enter('windup');
          emit('guard-windup');
        } else if (distance < values.nearDistance) this.walk(this.x - this.facing * values.nearDistance, values.walkSpeed, null, -1);
        else if (distance > values.farDistance) this.walk(at.x, values.walkSpeed, null);
        return null;
      }
      case 'windup': {
        // 예고하는 동안 토리를 따라 돈다. 끝나는 순간에 선 자리로 뛴다
        this.faceToward(at.x, 0);
        if (this.elapsed + 1e-9 < values.windupSeconds) return null;
        const [low, high] = this.range;
        const reach = Math.min(values.maxLeap, Math.abs(at.x - this.x));
        this.from = this.x;
        this.to = Math.min(high, Math.max(low, this.x + this.facing * reach));
        this.landed = false;
        this.enter('attack');
        emit('guard-lunge');
        return null;
      }
      case 'attack': {
        const t = Math.min(1, this.elapsed / Math.max(values.airSeconds, 1e-3));
        const before = this.x;
        this.x = this.from + (this.to - this.from) * t;
        this.pace = ((this.x - before) / FIXED_DT) * this.facing;
        this.lift = 4 * values.leapHeight * t * (1 - t);
        // 뛰어오르는 첫 부분은 아직 몸이 높이 뜨지 않아 붙어 선 토리를 치게 되므로 떨어지는 동안에만 다치게 한다
        let hit: 1 | -1 | null = null;
        if (t >= values.hurtFrom && !this.landed && this.touch(tori, mercy)) {
          hit = at.x >= this.x ? 1 : -1;
          tori.knockback(hit, values.push, values.lift);
          tori.motion.stopDash();
          this.landed = true;
        }
        if (t >= 1) {
          this.lift = 0;
          this.rest = values.recoverSeconds;
          this.cooldown = values.cooldownSeconds;
          this.enter('recover');
          emit('guard-land');
        }
        return hit;
      }
      case 'recover':
        if (this.elapsed + 1e-9 >= this.rest) this.enter('idle');
        return null;
      default:
        return null;
    }
  }

  /** 침: 다가오면 물러서고, 멀리서 목주머니를 부풀려 예고한 뒤 낮게 침을 뱉는다 */
  private actSpitter(tori: Tori, config: GameConfig, spits: Spit[], emit: (event: GuardEvent) => void): void {
    const values = config.foeSpit;
    const at = tori.position;
    switch (this.phase) {
      case 'idle': {
        if (tori.downed || !this.sees(at, values.sight)) {
          this.wander(values.walkSpeed, values.pauseSeconds, null);
          return;
        }
        this.faceToward(at.x, 0);
        const distance = Math.abs(at.x - this.x);
        if (distance < values.nearDistance) {
          // 뒷걸음질한다. 구역 끝에 몰리면 더 물러나지 못한다
          const before = this.x;
          this.walk(this.x - this.facing * values.nearDistance, values.backSpeed, null, -1);
          const cornered = Math.abs(this.x - before) < 1e-6;
          if (cornered && this.cooldown <= 0) {
            this.enter('windup');
            emit('guard-windup');
          }
        } else if (distance > values.farDistance) this.walk(at.x, values.walkSpeed, null);
        else if (this.cooldown <= 0) {
          this.enter('windup');
          emit('guard-windup');
        }
        return;
      }
      case 'windup':
        this.faceToward(at.x, 0);
        if (this.elapsed + 1e-9 < values.windupSeconds) return;
        spits.push(new Spit(this.x + this.facing * (this.data.width / 2 + values.spitRadius), this.data.y - values.spitHeight, this.facing));
        this.rest = values.recoverSeconds;
        this.cooldown = values.cooldownSeconds;
        this.enter('recover');
        emit('guard-spit');
        return;
      case 'recover':
        if (this.elapsed + 1e-9 >= this.rest) this.enter('idle');
        return;
      default:
        return;
    }
  }

  // ---- 움직임 ----

  /** 토리 쪽으로 몸을 돌린다. delay가 있으면(방패) 토리가 뒤에 있는 채로 그 시간이 지나야 돈다. */
  private faceToward(x: number, delay: number): void {
    const want: 1 | -1 = x >= this.x ? 1 : -1;
    if (want === this.facing) {
      this.turning = 0;
      return;
    }
    if (delay <= 0) {
      this.facing = want;
      this.turning = 0;
      return;
    }
    if (this.turning <= 0) this.turning = delay;
    this.turning -= FIXED_DT;
    if (this.turning <= 1e-9) {
      this.facing = want;
      this.turning = 0;
    }
  }

  /**
   * target 쪽으로 speed만큼 걷는다. 구역 밖으로는 나가지 않는다. keepFrom이 있으면(벽을 세운 방패) 토리의 몸통 중심에 몸이
   * 파고들지 않게 그 앞에서 멈춘다. heading이 -1이면 보는 쪽을 그대로 두고 뒷걸음질한다.
   */
  private walk(target: number, speed: number, keepFrom: number | null, heading: 1 | -1 = 1): void {
    const [low, high] = this.range;
    let goal = Math.min(high, Math.max(low, target));
    if (keepFrom !== null) {
      const room = this.data.width / 2 + TORI_HALF_WIDTH;
      goal = keepFrom >= this.x ? Math.min(goal, Math.max(this.x, keepFrom - room)) : Math.max(goal, Math.min(this.x, keepFrom + room));
    }
    const step = Math.max(-speed * FIXED_DT, Math.min(speed * FIXED_DT, goal - this.x));
    if (Math.abs(step) < 1e-9) return;
    this.x += step;
    if (heading === 1 && this.phase === 'idle') this.facing = step > 0 ? 1 : -1;
    this.pace = (step / FIXED_DT) * this.facing;
    this.stride += Math.abs(step);
  }

  /** 토리를 보지 못하는 동안 구역을 오간다. 끝에 닿으면 잠깐 서서 돌아선다. */
  private wander(speed: number, pause: number, keepFrom: number | null): void {
    if (this.pause > 0) {
      this.pause -= FIXED_DT;
      return;
    }
    const [low, high] = this.range;
    if (high - low < 1e-3) return;
    const goal = this.patrol > 0 ? high : low;
    if (Math.abs(this.x - goal) < 1e-3) {
      this.patrol = this.patrol > 0 ? -1 : 1;
      this.pause = pause;
      return;
    }
    this.walk(goal, speed, keepFrom);
  }

  /** 맞아서 뒤로 밀려난다. 구역 밖으로는 밀리지 않는다. */
  private applyRecoil({ guard }: GameConfig): void {
    if (this.recoil === 0) return;
    const speed = guard.recoilDistance / Math.max(guard.recoilSeconds, 1e-3);
    const step = Math.sign(this.recoil) * Math.min(Math.abs(this.recoil), speed * FIXED_DT);
    const [low, high] = this.range;
    this.x = Math.min(high, Math.max(low, this.x + step));
    this.recoil -= step;
    if (Math.abs(this.recoil) < 1e-6) this.recoil = 0;
  }

  /** 세운 벽을 몸 자리로 옮긴다(방패) */
  private moveWall(): void {
    if (!this.body) return;
    const blockHeight = this.data.blockHeight ?? this.data.height;
    const now = this.body.translation();
    if (Math.abs(now.x - this.x) < 1e-6) return;
    this.body.setTranslation({ x: this.x, y: this.data.y - blockHeight / 2 }, true);
  }

  /** 몸이 토리의 몸통이나 머리에 닿았는지. 대시하는 동안과 쓰러진 동안, 다친 뒤 잠깐(mercy가 거짓)은 닿지 않는다. */
  private touch(tori: Tori, mercy: boolean): boolean {
    if (!mercy || this.landed || tori.dashing || tori.downed) return false;
    const box = this.box;
    return tori.colliders.some((collider) => boxOverlaps(collider, box));
  }

  // ---- 맞기 ----

  /** 방어구를 둘렀는지. 설정(config의 guard.armor)이 켜져 있어도 방 데이터가 끈 몬스터(armor: false)는 두르지 않는다. */
  armored({ guard }: GameConfig): boolean {
    if (!guard.armor || this.data.armor === false) return false;
    if (this.kind === 'shield') return this.armor > 0;
    return this.kind === 'post';
  }

  /** 꼬리가 들어가는지. 제자리는 밀친 뒤 쉬는 동안만, 방패는 그때와 목도리가 깨진 뒤, 그리고 뒤에서 칠 때다. */
  exposed(config: GameConfig, from?: Point): boolean {
    if (!this.armored(config) || this.phase === 'recover') return true;
    return this.kind === 'shield' && from !== undefined && (from.x - this.x) * this.facing < 0;
  }

  /**
   * 꼬리 타격을 본다. touching은 꼬리를 휘둘러 몸의 네모에 닿았는지, swinging은 꼬리로 칠 수 있는 구간인지, from은 토리의 몸통 중심이다.
   * 한 번 휘두를 때 한 번만 친다. 꼬리가 들어가면(exposed) damage만큼 체력이 줄고, 아니면 방어구에 튕긴다.
   * rules는 꼬리 끝에 단 무기의 규칙이다(config/weapons.ts). 방어구를 뚫는 무기는 언제나 들어가고, 예고를 끊는 무기에 예고 중에 맞으면
   * 공격하지 않고 쉬는 틈으로 간다(근접 강타 무기).
   */
  strike(
    touching: boolean,
    swinging: boolean,
    damage: number,
    config: GameConfig,
    rules: HitRules = NO_RULES,
    from?: Point,
    emit?: (event: GuardEvent) => void,
  ): GuardStrike {
    if (this.phase === 'down') return null;
    if (!swinging) this.open = true;
    if (!swinging || !this.open || this.wait > 0 || !touching) return null;
    this.open = false;
    return this.take(damage, config, rules, from, emit);
  }

  /**
   * 날아온 표창에 맞았다(sim/shuriken.ts). 휘두름과 상관없이 맞고, 되때리기 간격은 꼬리와 함께 써서 붙어서 휘두를 때
   * 꼬리와 표창이 두 번 치지 않는다. 쓰러졌거나 간격 안이면 null이다.
   */
  shot(damage: number, config: GameConfig, rules: HitRules = NO_RULES, from?: Point, emit?: (event: GuardEvent) => void): GuardStrike {
    if (this.phase === 'down' || this.wait > 0) return null;
    return this.take(damage, config, rules, from, emit);
  }

  private take(damage: number, config: GameConfig, rules: HitRules, from: Point | undefined, emit?: (event: GuardEvent) => void): GuardStrike {
    this.wait = config.duel.strikeCooldownSeconds;
    this.awake = true;
    if (!this.exposed(config, from) && !rules.piercesArmor) {
      this.blocked = config.guard.blockFlashSeconds;
      // 방패의 목도리는 튕길 때마다 한 칸씩 깎이고, 다 깎이면 깨진다(하데스의 갑옷 막대)
      if (this.kind === 'shield' && this.armor > 0) {
        this.armor -= 1;
        if (this.armor <= 0) emit?.('guard-break');
      }
      return 'blocked';
    }
    this.health -= damage;
    this.flash = config.guard.flashSeconds;
    const burn = rules as HitRules & { burns?: boolean };
    if (burn.burns && rules.poisonSeconds > 0 && rules.poisonDamage > 0) {
      this.burning = rules.poisonSeconds;
      this.burnRate = rules.poisonDamage;
    }
    if (this.health <= 1e-6) {
      this.fall();
      return 'hit';
    }
    const small = this.kind === 'charger' || this.kind === 'leaper' || this.kind === 'spitter';
    if (small) {
      // 작은 몬스터는 맞으면 뒤로 조금 밀리고, 예고하던 중이면 예고가 끊긴다(먼저 치면 공격이 나가지 않는다)
      const away = from === undefined ? -this.facing : from.x <= this.x ? 1 : -1;
      this.recoil = away * config.guard.recoilDistance;
      if (this.phase === 'windup' || this.phase === 'idle') {
        this.rest = config.guard.staggerSeconds;
        this.enter('recover');
      }
    } else if (rules.breaksWindup && this.phase === 'windup') {
      this.rest = config.guard.recoverSeconds;
      this.enter('recover');
    }
    return 'hit';
  }

  /** 불에 타는 한 스텝. 이번 스텝에 타서 쓰러졌으면 true다 */
  burn(): boolean {
    if (this.phase === 'down' || this.burning <= 0) return false;
    const seconds = Math.min(FIXED_DT, this.burning);
    this.burning = Math.max(0, this.burning - FIXED_DT);
    this.charred += Math.min(this.health, this.burnRate * seconds);
    this.health -= this.burnRate * seconds;
    if (this.health > 1e-6) return false;
    this.burning = 0;
    this.fall();
    return true;
  }

  /**
   * 타서 깎인 체력을 한 칸씩 꺼낸다. 꼬리 게이지는 맞힐 때마다 차므로, 타서 깎인 한 칸을 한 번 맞힌 것으로 센다. 세지 않던 때는 불을 든 사람이
   * 길의 몬스터를 다 잡아도 게이지를 0.72밖에 모으지 못했다(맨꼬리 1.46, 2026-12-16)
   */
  takeBurned(): number {
    const whole = Math.floor(this.charred + (this.phase === 'down' ? 0.5 : 1e-6));
    this.charred -= whole;
    return whole;
  }

  /** 쓰러진다. 벽이 사라져 길이 열린다. 뛰어오른 채 쓰러지면 땅에 내려놓는다. */
  private fall(): void {
    this.health = 0;
    this.lift = 0;
    this.recoil = 0;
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

/** 먼저 만날 몬스터를 기다리는 몬스터(GuardData.after)가, 구역의 뒤쪽에서 온 토리를 알아보는 거리(m) */
const WAKE_BEHIND = 2;

/** 토리 몸통의 반폭(m, config의 torso.footprint 0.7의 반). 벽을 세운 몬스터가 걸어서 토리에 파고들지 않게 이만큼 떨어져 선다. */
const TORI_HALF_WIDTH = 0.38;

/** 몬스터 하나가 남긴 것. 방을 다시 만들어도 깎인 체력과 목도리를 이어 가려고 Simulation이 받아 둔다. */
export interface GuardWear {
  health: number;
  armor: number;
}

/**
 * 방의 경비 몬스터들. 쓰러뜨린 것(상태의 guardsDown)은 만들지 않는다. 쓰러뜨리면 guardsDown에 적는다.
 * 날아가는 침도 여기서 옮긴다. Phaser 없이 테스트한다.
 */
export class Guards {
  readonly list: readonly Guard[];
  /** 날아가는 침 */
  spits: Spit[] = [];
  private readonly emit: (event: GuardEvent) => void;
  /** 지난번에 꺼낸 뒤 맞은 몬스터. 한 번 맞을 때마다 하나씩 들어간다. 꼬리 게이지를 채우려고 Simulation이 꺼낸다(takeHits, PLAN 6.2). */
  private hits: GuardData[] = [];
  /** 토리가 다친 뒤 다시 다칠 수 있을 때까지(초). 여럿이 한꺼번에 치면 한 번만 다친다(config의 guard.mercySeconds). */
  private mercy = 0;

  constructor(physics: PhysicsWorld, data: readonly GuardData[], state: GameState, emit: (event: GuardEvent) => void, armorPoints = 0) {
    this.list = data.filter(({ id }) => !state.guardsDown.includes(id)).map((guard) => new Guard(physics, guard, armorPoints));
    this.emit = emit;
  }

  /** 토리가 다친 뒤 다시 다칠 수 있을 때까지 남은 시간(초) */
  get mercyLeft(): number {
    return this.mercy;
  }

  /** 지난번에 꺼낸 뒤 맞은 몬스터를 맞은 횟수만큼 꺼낸다. 방어구에 튕긴 것은 들어가지 않는다 */
  takeHits(): GuardData[] {
    return this.hits.splice(0);
  }

  /**
   * 물리 스텝 직전. 몬스터마다 움직이고 예고하고 공격한다. 공격이 토리에 맞았으면 토리가 밀려난 쪽과, 장면 입구로 돌아가야 하면
   * (config의 guard.sendBack) 그 장면 번호를 준다. 길의 체력을 깎는 것과 돌려보내는 것(Hazards.sendBack)은 Simulation이 한다.
   */
  act(tori: Tori, config: GameConfig): GuardShove | null {
    this.mercy = Math.max(0, this.mercy - FIXED_DT);
    let side: 1 | -1 | null = null;
    let back: number | null = null;
    const hurt = (guard: Guard, at: 1 | -1): void => {
      side = at;
      this.mercy = config.guard.mercySeconds;
      this.emit('guard-shove');
      if (config.guard.sendBack && guard.data.scene !== undefined) back = guard.data.scene;
    };
    for (const guard of this.list) {
      const { after } = guard.data;
      // 쓰러뜨린 뒤 다시 만든 방에는 앞의 몬스터가 목록에 없다
      if (after) guard.notice(tori.position, after.id !== undefined && !this.list.some(({ data, phase }) => data.id === after.id && phase !== 'down'), config);
      const hit = guard.act(tori, config, this.spits, this.emit, this.mercy <= 0 && side === null);
      if (hit !== null) hurt(guard, hit);
    }
    this.flySpits(tori, config, (direction) => {
      side = direction;
      this.mercy = config.guard.mercySeconds;
      this.emit('guard-shove');
    });
    return side === null ? null : { side, back };
  }

  /** 침을 옮긴다. 토리의 몸에 닿으면 터지며 밀어낸다(대시하는 동안에는 지나간다). 날아갈 거리를 다 가면 사라진다. */
  private flySpits(tori: Tori, { foeSpit }: GameConfig, hurt: (direction: 1 | -1) => void): void {
    for (const spit of this.spits) {
      const step = foeSpit.spitSpeed * FIXED_DT;
      spit.x += spit.direction * step;
      spit.traveled += step;
      spit.age += FIXED_DT;
      if (spit.traveled >= foeSpit.spitRange) spit.gone = true;
      if (spit.gone || tori.dashing || tori.downed || this.mercy > 0) continue;
      const box = spit.box(foeSpit.spitRadius);
      if (!tori.colliders.some((collider) => boxOverlaps(collider, box))) continue;
      spit.gone = true;
      tori.knockback(spit.direction, foeSpit.push, foeSpit.lift);
      tori.motion.stopDash();
      hurt(spit.direction);
    }
    this.spits = this.spits.filter(({ gone }) => !gone);
  }

  /** 몬스터마다 남은 체력과 목도리. 방을 다시 만들어도 깎인 체력을 이어 가려고 Simulation이 쓴다(config의 guard.healOnReturn). */
  healths(): Map<string, GuardWear> {
    return new Map(this.list.map((guard) => [guard.data.id, { health: guard.health, armor: guard.armor }]));
  }

  /** healths()로 받아 둔 체력을 다시 넣는다. 쓰러진 몬스터는 다시 만들지 않으므로 목록에 없다. */
  restore(healths: ReadonlyMap<string, GuardWear>): void {
    for (const guard of this.list) {
      const wear = healths.get(guard.data.id);
      if (!wear || wear.health <= 0) continue;
      guard.health = wear.health;
      guard.armor = wear.armor;
    }
  }

  /**
   * 꼬리 타격을 본 뒤(Strikes.after 뒤). touches는 꼬리를 휘둘러 그 네모에 닿았는지를 본다(sim/strike.ts의 Strikes.touches).
   * damage는 한 번에 깎는 체력(무기의 피해 배율 × 능력표의 whipPower)이다. hit은 친 자리, 결과(맞음, 튕김), 토리를 밀어낼 쪽을 받는다
   * (타격 자국, 히트스톱, 튕길 때 토리를 밀어내기). rules는 꼬리 끝에 단 무기의 규칙이고, from은 토리의 몸통 중심이다.
   * 날아가는 침도 꼬리를 휘둘러 닿으면 터진다.
   */
  strike(
    touches: (box: Box) => boolean,
    swinging: boolean,
    damage: number,
    state: GameState,
    config: GameConfig,
    hit: (at: Point, outcome: 'hit' | 'blocked', facing: number) => void,
    rules: HitRules = NO_RULES,
    from?: Point,
  ): void {
    // 불에 타는 몬스터는 스텝마다 체력이 깎이고, 다 깎이면 맞아서 쓰러질 때처럼 기록한다
    for (const guard of this.list) {
      const fell = guard.burn();
      for (let i = guard.takeBurned(); i > 0; i -= 1) this.hits.push(guard.data);
      if (!fell) continue;
      if (!state.guardsDown.includes(guard.data.id)) state.guardsDown.push(guard.data.id);
      this.emit('guard-down');
    }
    for (const guard of this.list) {
      if (guard.phase === 'down') continue;
      const touching = swinging && touches(guard.box);
      this.land(guard, guard.strike(touching, swinging, damage, config, rules, from, this.emit), state, hit, from);
    }
    if (!swinging) return;
    for (const spit of this.spits) {
      if (spit.gone || !touches(spit.box(config.foeSpit.spitRadius))) continue;
      spit.gone = true;
      this.emit('spit-pop');
    }
    this.spits = this.spits.filter(({ gone }) => !gone);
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
    const from = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    this.land(guard, guard.shot(damage, config, rules, from, this.emit), state, hit, from);
    return true;
  }

  private land(
    guard: Guard,
    outcome: GuardStrike,
    state: GameState,
    hit: (at: Point, outcome: 'hit' | 'blocked', facing: number) => void,
    from?: Point,
  ): void {
    if (!outcome) return;
    const { left, right, top, bottom } = guard.box;
    // 친 자리는 토리 쪽 몸의 끝이고, 튕길 때는 토리를 몬스터 반대쪽으로 민다
    const side: 1 | -1 = from === undefined ? guard.facing : from.x >= guard.x ? 1 : -1;
    hit({ x: side > 0 ? right : left, y: (top + bottom) / 2 }, outcome, side);
    if (outcome === 'blocked') {
      this.emit('guard-block');
      return;
    }
    this.emit('guard-hit');
    this.hits.push(guard.data);
    if (guard.phase !== 'down') return;
    if (!state.guardsDown.includes(guard.data.id)) state.guardsDown.push(guard.data.id);
    this.emit('guard-down');
  }
}

/** 두 네모(방 좌표)가 겹치는지 */
function boxesMeet(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}
