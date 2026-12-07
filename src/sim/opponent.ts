import RAPIER from '@dimforge/rapier2d-compat';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { readOpponent } from '../config/opponents';
import type { Attack, OpponentData, OpponentKind } from '../config/opponents';
import { NO_RULES } from '../config/weapons';
import type { HitRules } from '../config/weapons';
import { collisionGroups, Group } from '../physics/groups';
import type { PhysicsWorld } from '../physics/world';
import { seededRandom } from './random';

/**
 * 결투 상대의 단계(PLAN 7.7). 서 있기(결투 전) → 거리 재기 → 예고 → 공격 → 빈틈 → 거리 재기로 돈다.
 * 여러 번 치는 공격(세 번 베기)은 공격이 끝날 때마다 예고로 돌아가 다시 친다. 돌진이 토리를 맞히지 못한 채 벽에 부딪히면
 * 빈틈 대신 굳음(stunned)으로 간다(PLAN 2.1의 첫 전투). 맞으면 경직됐다가 거리 재기로 돌아온다. 토리가 쓰러지면 물러나고, 체력이 0이 되면 쓰러진다.
 * 거리를 벌리는 상대(보스)는 벽에 몰린 채 cornerSeconds가 지나면 웅크려 예고(crouch)한 뒤 토리를 뛰어넘어(leap) 빠져나온다.
 */
export type FoePhase =
  | 'idle'
  | 'measure'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'stunned'
  | 'stagger'
  | 'retreat'
  | 'crouch'
  | 'leap'
  | 'defeated';

/** 결투가 상대에게 시키는 일. wait는 결투 전과 시작할 때, retreat는 토리가 쓰러졌을 때와 대본 사건이 예고하고 떨어지는 동안이다. */
export type FoeOrder = 'wait' | 'fight' | 'retreat';

/** 방 좌표의 사각형 */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** 콜라이더가 방 좌표의 사각형과 겹치는지. 상대의 공격과 대본 사건의 구조물이 토리에 닿는지 볼 때 쓴다. */
export function boxOverlaps(collider: RAPIER.Collider, { left, right, top, bottom }: Box): boolean {
  const shape = new RAPIER.Cuboid((right - left) / 2, (bottom - top) / 2);
  return collider.intersectsShape(shape, { x: (left + right) / 2, y: (top + bottom) / 2 }, 0);
}

/** 돌진하다 이보다 느려지면 벽이나 토리에 막힌 것으로 본다(공격 속도에 대한 비율) */
const BLOCKED_RATIO = 0.3;
/** 공격을 시작하고 이 시간이 지나야 막힘을 본다(초). 막 출발했을 때는 아직 느리다. */
const BLOCKED_AFTER = 0.15;
/** 공격 판정 범위를 몸 앞쪽 끝에서 안쪽으로 이만큼 넓힌다(m). 몸이 토리에 붙어 있어도 맞게 한다. */
const HIT_INSET = 0.1;
/** 공격할 때 이 시간 안에 공격 속도에 닿게 가속한다(초) */
const LUNGE_RISE = 0.1;
/** 쓰러질 때 넘어지는 회전 속도(rad/s) */
const TOPPLE_SPIN = 2.5;
/** 쓰러진 몸이 미끄러지지 않고 모서리로 넘어가게 하는 마찰 */
const FALLEN_FRICTION = 0.8;
/** 몸 앞쪽 끝에서 이만큼 안에 지형이 있으면 벽에 닿은 것으로 본다(m) */
const WALL_PROBE = 0.15;
/**
 * 등 뒤의 벽이 몸 끝에서 이만큼 안에 있으면 몰린 것으로 본다(m). 벽에 닿았는지 보는 WALL_PROBE보다 넉넉하다.
 * 맞아 밀린 몸이 벽에서 0.15m 넘게 떠 몰림이 0.3초쯤 풀렸다 다시 걸리곤 했다(2026-12-07 측정).
 */
const CORNER_PROBE = 0.3;
/** 뛰어 내려설 때 반대쪽 벽과 몸 사이에 남기는 간격(m) */
const LAND_MARGIN = 0.3;
/** 내려설 자리의 몸 끝이 토리 몸통 끝에서 적어도 이만큼 떨어져야 뛴다(m). 토리 위에 내려서지 않게 한다. */
const LAND_CLEAR = 0.5;
/** 벽을 찾는 가로 레이의 길이(m). 이 안에 벽이 없으면 이 거리에 벽이 있는 것으로 본다. */
const FAR = 60;

/** 밀려나는 곡선. away는 밀려나는 쪽(1 오른쪽, -1 왼쪽), speed는 처음 빠르기(m/s), decel은 감속(m/s²), elapsed는 지난 시간(초)이다. */
interface Shove {
  away: number;
  speed: number;
  decel: number;
  elapsed: number;
}

/**
 * 결투 상대 하나. 회전을 잠근 상자 바디(충돌 그룹 Enemy)에 상대 전용 이동과 공격을 붙였다(PLAN 7.7의 가).
 * 값은 설정에서 스텝마다 읽어서 튜닝 패널에서 바꾼 것이 바로 반영된다. 크기와 질량만 방을 다시 만들 때 반영된다.
 * 공격은 예고를 거쳐야만 시작된다. 예고 단계가 끝나는 곳 말고는 공격 단계로 넘어가는 길이 없다.
 */
export class Opponent {
  readonly kind: OpponentKind;
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly width: number;
  readonly height: number;
  readonly maxHealth: number;
  health: number;
  /** 바라보는 쪽. 오른쪽 1, 왼쪽 -1 */
  facing: 1 | -1 = -1;
  phase: FoePhase = 'idle';
  /** 지금 단계에 들어온 뒤 지난 시간 */
  elapsed = 0;
  /** 예고하거나 치거나 빈틈을 보이는 공격. 다른 단계에서는 null이다. */
  attack: Attack | null = null;
  /** 이번 타로 토리를 맞혔는지. 여러 번 치는 공격은 타마다 다시 맞힐 수 있다. */
  landed = false;
  /** 이번 공격의 어느 타로든 토리를 맞혔는지. 세 번 베기는 첫 타에 맞은 토리가 잠깐 무적이라 뒤의 타가 빗나가므로, 피했는지는 이 값으로 본다. */
  landedAny = false;
  /** 이번 공격에서 몇 번째 타인지(0부터) */
  strike = 0;
  /** 체력이 이 밑으로 내려가지 않는다. 처음 한 번의 대본 사건이 일어나기 전에 1이 된다(PLAN 7.8). */
  minHealth = 0;
  /** 덫 깔기(trap)의 예고가 시작될 때 토리가 있던 x. 예고 동안 이 자리의 땅에 표시가 뜨고, 예고가 끝나면 여기에 덫이 생긴다. */
  aimX = 0;
  /**
   * 거리를 벌리는 상대(keepAwayGap)가 토리에게 가까이 붙었는데 등 뒤가 벽이라 물러나지 못하는지. 이때는 빈틈으로 보고 피해를 다 받는다
   * (PLAN 10절 묶음 하의 보스).
   */
  cornered = false;
  /** 독이 남은 시간(초). 빠른 무기에 맞으면 생긴다(config/weapons.ts의 poisonSeconds). 그리기 쪽은 이 동안 초록으로 번쩍인다. */
  poisoned = 0;
  /** 꼬리에 맞아 체력이 준 횟수. 그리기 쪽은 이 값이 바뀌면 하얗게 번쩍인다. 독으로 준 체력은 세지 않는다. */
  struck = 0;
  /** 이번 스텝에 시작한 쏘기나 덫 깔기. 결투(sim/duel.ts)가 takeFired로 꺼내 덩굴이나 덫을 만든다. */
  private fired: Attack | null = null;
  /** 독이 1초에 깎는 체력 */
  private poisonRate = 0;
  /** 근접 강타 무기에 밀려나는 곡선(PLAN 10절 "싸움의 압박과 손맛" 2단계). 밀려나지 않을 때는 null이다. */
  private shove: Shove | null = null;

  private readonly config: GameConfig;
  private readonly world: RAPIER.World;
  private readonly random: () => number;
  private measureFor = 0;
  /** 다시 경직될 수 있을 때까지 남은 시간 */
  private staggerWait = 0;
  /** 예고를 끊는 무기에 예고가 다시 끊길 수 있을 때까지 남은 시간 */
  private breakWait = 0;
  /** 벽에 몰린 채 지난 시간. 몰리지 않으면 0으로 돌아간다. cornerSeconds에 닿으면 뛰어 빠져나온다. */
  private cornerTime = 0;
  /** 뛴 자리(몸 가운데)와 내려설 x. 뛰는 동안만 쓴다. */
  private leapFrom = { x: 0, y: 0 };
  private leapTo = 0;

  /** x는 발밑 가운데, floorY는 바닥 윗면이다. 설정을 읽어 공격의 예고 시간이 0이면 오류를 낸다. */
  constructor(physics: PhysicsWorld, kind: OpponentKind, x: number, floorY: number, config: GameConfig) {
    this.kind = kind;
    this.config = config;
    const { body } = readOpponent(config, kind);
    this.width = body.width;
    this.height = body.height;
    this.maxHealth = body.maxHealth;
    this.health = body.maxHealth;
    this.random = seededRandom(body.seed);

    const world = physics.raw;
    this.world = world;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, floorY - body.height / 2)
      .lockRotations()
      .setCanSleep(false);
    this.body = world.createRigidBody(desc);
    // 마찰 없이 미끄러지게 두고, 움직임은 아래의 drive가 모두 정한다
    const shape = RAPIER.ColliderDesc.cuboid(body.width / 2, body.height / 2)
      .setMass(body.mass)
      .setFriction(0)
      .setCollisionGroups(collisionGroups('Enemy'));
    this.collider = world.createCollider(shape, this.body);
    physics.track(this.body);
  }

  get data(): OpponentData {
    return readOpponent(this.config, this.kind);
  }

  get x(): number {
    return this.body.translation().x;
  }

  get defeated(): boolean {
    return this.phase === 'defeated';
  }

  /** 뛰는 동안 내려설 x(몸 가운데). 뛰는 중이 아니면 없다. */
  get landingX(): number | null {
    return this.phase === 'leap' ? this.leapTo : null;
  }

  /**
   * 공격 뒤의 빈틈, 벽에 부딪혀 굳음, 경직 중(staggerOpens일 때만). 이때 말고는 방어구가 피해를 줄인다(guardDamage).
   * 그리기 쪽(view/duelView.ts)은 경직을 이 값으로 칠해서, 상대가 흐린 색일 때가 피해가 다 들어가는 때다.
   */
  get opening(): boolean {
    const staggered = this.phase === 'stagger' && this.data.body.staggerOpens;
    return this.phase === 'recover' || this.phase === 'stunned' || staggered || this.cornered;
  }

  /** 이번 스텝에 시작한 쏘기나 덫 깔기를 꺼낸다. 한 번만 준다. */
  takeFired(): Attack | null {
    const fired = this.fired;
    this.fired = null;
    return fired;
  }

  /** 지금 예고의 길이. 여러 번 치는 공격은 둘째 타부터 strikeWindupSeconds다. */
  get windupSeconds(): number {
    if (!this.attack) return 0;
    return this.strike === 0 ? this.attack.windupSeconds : this.attack.strikeWindupSeconds;
  }

  /** 공격 판정 범위. 공격 중에만 있다. */
  get hitBox(): Box | null {
    // 덩굴 쏘기와 덫 깔기는 몸에 판정이 없다. 덩굴과 덫이 따로 판정한다.
    if (this.phase !== 'attack' || !this.attack || this.attack.kind !== 'body') return null;
    const { x, y } = this.body.translation();
    const front = x + (this.facing * this.width) / 2;
    const inner = front - this.facing * HIT_INSET;
    const outer = front + this.facing * this.attack.reach;
    const feet = y + this.height / 2;
    return {
      left: Math.min(inner, outer),
      right: Math.max(inner, outer),
      top: feet - this.attack.hitTop,
      bottom: feet - this.attack.hitBottom,
    };
  }

  /** 몸 앞쪽 끝에서 토리 몸통 끝까지의 간격. 겹치면 0이다. */
  gapTo(toriX: number, toriHalf: number): number {
    return Math.max(0, Math.abs(toriX - this.x) - this.width / 2 - toriHalf);
  }

  /** 물리 스텝 직전에 한 번 부른다. toriHalf는 토리 몸통 길이의 절반이다. */
  step(order: FoeOrder, toriX: number, toriHalf: number): void {
    const { body, attacks } = this.data;
    this.elapsed += FIXED_DT;
    this.staggerWait = Math.max(0, this.staggerWait - (this.phase === 'stagger' ? 0 : FIXED_DT));
    this.breakWait = Math.max(0, this.breakWait - FIXED_DT);
    const gap = this.gapTo(toriX, toriHalf);
    const toward = Math.sign(toriX - this.x) || this.facing;

    if (this.phase === 'defeated') return;
    // 뛰는 동안은 물러나라는 지시도 받지 않고 내려설 때까지 곡선을 따라간다. 독도 내려설 때까지 멈춘다
    if (this.phase === 'leap') {
      this.flyLeap();
      return;
    }
    if (this.poisoned > 0 && this.takePoison(toward)) return;
    const away = -toward;
    const crowded = order === 'fight' && body.keepAwayGap > 0 && gap < body.keepAwayGap;
    this.cornered = crowded && this.wallAt(away, CORNER_PROBE);
    // 잠깐 풀린 몰림에 몰린 시간이 처음부터 다시 세어지지 않게, 풀린 동안은 쌓인 시간을 같은 빠르기로 줄인다
    this.cornerTime = this.cornered ? this.cornerTime + FIXED_DT : Math.max(0, this.cornerTime - FIXED_DT);
    if (order === 'retreat' && this.phase !== 'stagger' && this.phase !== 'retreat') this.enter('retreat');
    if (order === 'fight' && (this.phase === 'idle' || this.phase === 'retreat')) this.enterMeasure();

    switch (this.phase) {
      case 'idle':
        this.face(toward);
        this.drive(0, body.accel);
        break;
      case 'measure': {
        this.face(toward);
        // 몰린 채 cornerSeconds가 지났으면 공격 대신 웅크려 뛸 준비를 한다
        if (body.cornerSeconds > 0 && this.cornerTime + 1e-9 >= body.cornerSeconds) {
          this.enter('crouch');
          this.drive(0, body.accel);
          break;
        }
        // 거리를 벌리는 상대는 토리가 가까이 오면 공격하지 않고 뒤로 물러난다. 등 뒤가 벽이면 그 자리에서 공격한다.
        if (crowded && !this.cornered) {
          this.drive(away * body.backSpeed, body.accel);
          break;
        }
        const choices = attacks.filter(({ minRange, maxRange }) => gap >= minRange && gap <= maxRange);
        // 어느 공격의 거리도 아니면 다가간다
        this.drive(choices.length === 0 ? toward * body.walkSpeed : 0, body.accel);
        if (choices.length > 0 && this.elapsed >= this.measureFor) {
          this.attack = choices[Math.floor(this.random() * choices.length)];
          this.strike = 0;
          this.landedAny = false;
          this.aimX = toriX;
          this.enter('windup');
        }
        break;
      }
      case 'windup':
        this.drive(0, body.accel);
        // 공격 단계로 넘어가는 곳은 여기 하나다
        if (this.attack && this.elapsed + 1e-9 >= this.windupSeconds) this.startAttack();
        break;
      case 'attack':
        this.lunge();
        break;
      case 'recover':
        this.drive(0, body.accel);
        if (this.elapsed + 1e-9 >= (this.attack?.recoverSeconds ?? 0)) this.enterMeasure();
        break;
      case 'stunned':
        this.drive(0, body.slideDecel);
        if (this.elapsed + 1e-9 >= (this.attack?.wallStunSeconds ?? 0)) this.enterMeasure();
        break;
      case 'stagger':
        this.drive(0, body.slideDecel);
        if (this.elapsed + 1e-9 >= body.staggerSeconds) {
          this.staggerWait = body.staggerCooldownSeconds;
          this.enterMeasure(body.measureMinSeconds);
        }
        break;
      case 'retreat':
        this.face(toward);
        this.drive(gap < body.retreatGap ? -toward * body.walkSpeed : 0, body.accel);
        break;
      // 뛰기 예고. 예고가 시작되면 토리가 물러나도 뛴다(예고는 약속이다).
      case 'crouch':
        this.face(toward);
        this.drive(0, body.accel);
        if (this.elapsed + 1e-9 >= body.leapWindupSeconds && !this.startLeap(toriX, toriHalf)) this.enterMeasure();
        break;
    }
    if (this.shove) this.slide();
  }

  /**
   * 꼬리에 맞았다. 피해를 받고 토리 반대쪽으로 밀려나고, 경직될 수 있으면 경직된다. 실제로 받은 피해를 준다.
   * push는 밀려나는 속도(m/s)이고 넉백 배율(knockbackTaken)을 여기서 곱한다. rules는 꼬리 끝에 단 무기의 규칙이다(config/weapons.ts).
   */
  hurt(damage: number, push: number, fromX: number, rules: HitRules = NO_RULES): number {
    // 뛰는 동안은 맞지 않는다. 몰린 자리에서 빠져나오는 움직임이다.
    if (this.phase === 'defeated' || this.phase === 'leap') return 0;
    const { body } = this.data;
    // 빈틈(공격 뒤, 굳음, 몰림)에는 무기의 빈틈 피해 배율(숨은 무기 2)을 더 곱한다. openingNeedsMiss가 켜진 무기는 토리를 맞힌 공격 뒤의 빈틈에는 곱하지 않는다
    const missed = !(this.phase === 'recover' && this.landedAny);
    const bonus = this.opening && (missed || !rules.openingNeedsMiss) ? rules.openingDamage : 1;
    const scale = (this.phase === 'stunned' ? body.stunDamage : this.opening ? 1 : body.guardDamage) * bonus;
    const dealt = Math.max(0, Math.min(this.health - this.minHealth, damage * scale));
    this.health -= dealt;
    if (dealt > 0) this.struck += 1;
    const away = Math.sign(this.x - fromX) || -this.facing;
    if (rules.poisonSeconds > 0 && rules.poisonDamage > 0) {
      // 독도 타처럼 빈틈 밖에서는 guardDamage배만 든다. 그러지 않으면 독이 보스의 방어를 넘어 연타만 해도 이겼다(2026-12-07).
      // 다시 맞히면 남은 시간이 처음으로 돌아가고, 겹쳐 쌓이지 않는다. 빈틈에 맞혀 든 센 독이 남아 있으면 빈틈 밖의 약한 독이 덮어쓰지 않는다.
      const rate = rules.poisonDamage * (this.opening ? 1 : body.guardDamage);
      if (this.poisoned <= 0 || rate >= this.poisonRate) {
        this.poisoned = rules.poisonSeconds;
        this.poisonRate = rate;
      }
    }
    if (rules.pushDistance > 0) this.startShove(away, rules.pushDistance);
    else {
      const speed = push * body.knockbackTaken;
      const { x: vx } = this.body.linvel();
      if (away * vx < speed) this.body.applyImpulse({ x: (away * speed - vx) * this.body.mass(), y: 0 }, true);
    }

    if (this.health <= 0) this.fall(away);
    else {
      const how = this.staggerBy(rules.breaksWindup);
      if (how === 'break') this.breakWait = body.windupBreakCooldownSeconds;
      if (how) this.enter('stagger');
    }
    return dealt;
  }

  /**
   * 맞아서 경직되는지. 방어구가 막는 예고를 예고를 끊는 무기(근접 강타, breaksWindup)가 끊었으면 'break'다.
   * 경직이 풀린 뒤 staggerCooldownSeconds 동안은 무엇에 맞아도 다시 경직되지 않고, 예고를 끊은 뒤 windupBreakCooldownSeconds 동안은 예고가 다시 끊기지 않는다.
   * 둘 다 연타로 상대를 묶어 두지 못하게 하는 것이다(Dead Cells의 기절 면역과 같은 까닭).
   */
  private staggerBy(breaksWindup: boolean): 'stagger' | 'break' | null {
    const { armor, windupBreakable } = this.data.body;
    // 벽에 부딪혀 굳은 동안은 맞아도 굳음이 풀리지 않는다. 뛰기 예고도 맞아서 끊기지 않는다.
    if (this.phase === 'stagger' || this.phase === 'stunned' || this.phase === 'crouch') return null;
    if (this.staggerWait > 0) return null;
    if (!(armor && (this.phase === 'windup' || this.phase === 'attack'))) return 'stagger';
    if (this.phase === 'windup' && breaksWindup && windupBreakable && this.breakWait <= 0) return 'break';
    return null;
  }

  /**
   * 독(빠른 무기). 스텝마다 1초에 poisonRate씩 체력을 깎는다. 경직되거나 밀리지 않고, 히트스톱도 없다. 대본 사건 전의 바닥(minHealth)은 지킨다.
   * 독으로 쓰러지면 true를 준다. toward는 토리가 있는 쪽이다.
   */
  private takePoison(toward: number): boolean {
    const seconds = Math.min(FIXED_DT, this.poisoned);
    this.poisoned = Math.max(0, this.poisoned - FIXED_DT);
    this.health -= Math.max(0, Math.min(this.health - this.minHealth, this.poisonRate * seconds));
    if (this.health > 1e-9) return false;
    this.health = 0;
    this.fall(-toward);
    return true;
  }

  /**
   * 근접 강타 무기에 맞아 distance(m)만큼 밀려나기 시작한다. 캐릭터의 움직임은 물리로 만들지 않으므로(CLAUDE.md 반드시 지킬 것 4번)
   * 밀려날 때 감속(slideDecel)으로 고르게 느려지는 곡선을 정해 두고 따라간다. 공격하는 상대는 밀리지 않는다(돌진과 베기는 방어구로 버틴다).
   */
  private startShove(away: number, distance: number): void {
    if (this.phase === 'attack') return;
    const decel = Math.max(this.data.body.slideDecel, 0.1);
    this.shove = { away, speed: Math.sqrt(2 * decel * distance), decel, elapsed: 0 };
  }

  /**
   * 밀려나는 곡선을 한 스텝 따라간다. 이번 스텝에 곡선이 가는 거리만큼 가로 속도를 정해, 걷기나 거리 재기의 가속을 덮는다.
   * 벽에 막히면 그 자리에 선다(따라잡으려고 빨라지지 않는다). 공격을 시작하거나 뛰면 그만 밀린다.
   */
  private slide(): void {
    const shove = this.shove;
    if (!shove) return;
    if (this.phase === 'attack' || this.phase === 'leap' || this.phase === 'defeated') {
      this.shove = null;
      return;
    }
    const end = shove.speed / shove.decel;
    const [t0, t1] = [shove.elapsed, Math.min(end, shove.elapsed + FIXED_DT)];
    const moved = shove.speed * (t1 - t0) - (shove.decel * (t1 * t1 - t0 * t0)) / 2;
    shove.elapsed = t1;
    this.body.setLinvel({ x: (shove.away * moved) / FIXED_DT, y: this.body.linvel().y }, true);
    if (t1 >= end - 1e-9) this.shove = null;
  }

  /** 근접 강타 무기에 밀려나는 중인지 */
  get sliding(): boolean {
    return this.shove !== null;
  }

  private enter(phase: FoePhase): void {
    this.phase = phase;
    this.elapsed = 0;
    if (phase !== 'windup' && phase !== 'attack' && phase !== 'recover' && phase !== 'stunned') this.attack = null;
  }

  private enterMeasure(seconds?: number): void {
    const { measureMinSeconds, measureMaxSeconds } = this.data.body;
    const span = Math.max(0, measureMaxSeconds - measureMinSeconds);
    this.measureFor = seconds ?? measureMinSeconds + span * this.random();
    this.enter('measure');
  }

  private startAttack(): void {
    this.landed = false;
    this.enter('attack');
    if (this.attack && this.attack.kind !== 'body') this.fired = this.attack;
  }

  /**
   * 공격하는 동안 앞으로 나간다. 시간이 다 되거나, 맞히고 멈추는 공격이 맞혔거나, 막히면 이 타가 끝난다.
   * 칠 타가 남았으면 다시 예고하고, 아니면 빈틈으로 간다. 토리를 맞히지 못한 채 벽에 막혔고 굳는 공격이면 굳는다.
   */
  private lunge(): void {
    const attack = this.attack as Attack;
    const speed = attack.lungeSpeed;
    this.drive(this.facing * speed, speed / LUNGE_RISE);
    const blocked = speed > 0 && this.elapsed > BLOCKED_AFTER && this.facing * this.body.linvel().x < speed * BLOCKED_RATIO;
    if (this.elapsed + 1e-9 < attack.activeSeconds && !(attack.stopOnHit && this.landed) && !blocked) return;
    if (blocked && !this.landed && attack.wallStunSeconds > 0 && this.againstWall()) {
      this.enter('stunned');
    } else if (this.strike + 1 < attack.strikes) {
      this.strike += 1;
      this.enter('windup');
    } else {
      this.enter('recover');
    }
  }

  /** 바라보는 쪽 몸 앞쪽 끝 가까이에 지형(방의 벽, 결투장 벽)이 있는지 */
  private againstWall(): boolean {
    return this.wallAt(this.facing);
  }

  /** direction 쪽(1 오른쪽, -1 왼쪽) 몸 끝에서 probe(m) 안에 지형이 있는지 */
  private wallAt(direction: number, probe = WALL_PROBE): boolean {
    const { x, y } = this.body.translation();
    const filter = ((Group.Enemy << 16) | Group.Terrain) >>> 0;
    const ray = new RAPIER.Ray({ x, y }, { x: direction, y: 0 });
    return this.world.castRay(ray, this.width / 2 + probe, true, undefined, filter) !== null;
  }

  /** direction 쪽으로 몸 가운데에서 지형(방의 벽, 결투장 벽)까지의 거리(m). 없으면 FAR다. */
  private wallDistance(direction: number): number {
    const { x, y } = this.body.translation();
    const filter = ((Group.Enemy << 16) | Group.Terrain) >>> 0;
    const hit = this.world.castRay(new RAPIER.Ray({ x, y }, { x: direction, y: 0 }), FAR, true, undefined, filter);
    return hit ? hit.timeOfImpact : FAR;
  }

  /**
   * 토리 너머 leapGap에 내려설 자리를 정하고 뛴다. 반대쪽 벽이 더 가까우면 벽 앞에 내려선다.
   * 그래도 토리를 넘어 내려설 자리가 없으면 뛰지 않고 false를 준다(몰린 시간을 다시 센다).
   * 뛰는 동안은 중력을 끄고 지형하고만 부딪힌다(토리를 넘어가는 몸이 토리에 걸리지 않게).
   */
  private startLeap(toriX: number, toriHalf: number): boolean {
    const { leapGap } = this.data.body;
    const from = this.body.translation();
    const direction = Math.sign(toriX - from.x) || this.facing;
    const half = this.width / 2;
    const wanted = toriX + direction * (toriHalf + leapGap + half);
    const farthest = from.x + direction * Math.max(0, this.wallDistance(direction) - half - LAND_MARGIN);
    const to = direction > 0 ? Math.min(wanted, farthest) : Math.max(wanted, farthest);
    this.cornerTime = 0;
    if (direction * (to - toriX) < toriHalf + half + LAND_CLEAR) return false;
    this.leapFrom = { x: from.x, y: from.y };
    this.leapTo = to;
    this.cornered = false;
    this.face(direction);
    this.body.setGravityScale(0, true);
    this.collider.setCollisionGroups(collisionGroups('Fallen'));
    this.enter('leap');
    this.steerLeap();
    return true;
  }

  /**
   * 뛰는 곡선 위의 자리(몸 가운데). s는 0(뛴 자리)에서 1(내려설 자리)까지다. 세로는 포물선이고, 가로는 천천히 떠나 천천히 내려선다.
   * 붙어 있던 토리를 넘으므로 처음에는 거의 곧게 떠올라야 몸이 토리를 스치지 않는다(가로를 고르게 옮기면 0.4m 높이에서 토리 몸통에 겹쳤다).
   */
  private leapPoint(s: number): { x: number; y: number } {
    const t = Math.min(1, Math.max(0, s));
    return {
      x: this.leapFrom.x + (this.leapTo - this.leapFrom.x) * t * t * (3 - 2 * t),
      y: this.leapFrom.y - this.data.body.leapHeight * 4 * t * (1 - t),
    };
  }

  /** 다음 스텝에 곡선 위의 다음 자리에 닿게 속도를 정한다. 곡선에서 벗어났으면 그만큼 되돌아온다. */
  private steerLeap(): void {
    const seconds = Math.max(this.data.body.leapSeconds, FIXED_DT);
    const next = this.leapPoint((this.elapsed + FIXED_DT) / seconds);
    const now = this.body.translation();
    this.body.setLinvel({ x: (next.x - now.x) / FIXED_DT, y: (next.y - now.y) / FIXED_DT }, true);
  }

  /** 뛰는 중. 시간이 다 되면 내려선다. 중력과 충돌 그룹을 되돌리고 거리 재기로 간다. */
  private flyLeap(): void {
    if (this.elapsed + 1e-9 < this.data.body.leapSeconds) {
      this.steerLeap();
      return;
    }
    this.body.setGravityScale(1, true);
    this.collider.setCollisionGroups(collisionGroups('Enemy'));
    this.body.setLinvel({ x: 0, y: 0 }, true);
    this.enterMeasure();
  }

  /** 체력이 0이 되면 토리 반대쪽으로 넘어진다. 바닥에만 닿아서 토리가 넘어 지나갈 수 있다. */
  private fall(away: number): void {
    this.enter('defeated');
    this.shove = null;
    this.poisoned = 0;
    this.body.setGravityScale(1, true);
    this.body.lockRotations(false, true);
    this.body.setAngvel(away * TOPPLE_SPIN, true);
    this.collider.setFriction(FALLEN_FRICTION);
    this.collider.setCollisionGroups(collisionGroups('Fallen'));
  }

  private face(direction: number): void {
    if (direction !== 0) this.facing = direction > 0 ? 1 : -1;
  }

  /** 가로 속도를 accel(m/s²)을 넘지 않게 target으로 옮긴다 */
  private drive(target: number, accel: number): void {
    const { x: vx } = this.body.linvel();
    const limit = accel * FIXED_DT;
    const change = Math.min(limit, Math.max(-limit, target - vx));
    this.body.applyImpulse({ x: change * this.body.mass(), y: 0 }, true);
  }
}
