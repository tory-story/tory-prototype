import type { GameConfig } from '../config/defaults';
import type { Point, Surface } from '../rooms/rooms';

/** 이동이 받는 입력. 막힌 입력(대화 중 등)은 이미 지운 것이 온다. */
export interface MoveIntent {
  /** 왼쪽 -1, 오른쪽 1 */
  moveX: number;
  /** 이번 스텝에 점프 키를 눌렀는지 */
  jump: boolean;
}

/**
 * 토리 몸의 이동 규칙. 자리는 모르고 속도와 땅 상태만 다룬다. 지형과 부딪히는 판정은 Tori가 Rapier의
 * KinematicCharacterController로 하고, 그 결과를 settle로 돌려받는다. Phaser도 Rapier도 쓰지 않아 Node에서 그대로 돈다.
 *
 * 가로는 기본(move.instant)으로 목표 속도가 곧 그 스텝의 속도다. 이동 키를 누르면 그 스텝에 최고 속도가 되고, 떼면 그 스텝에 서고,
 * 공중에서도 같다(PLAN 10절의 묶음 아). 맞거나 공격으로 내밀린 속도만 감속 값으로 줄어들고, 미끄러운 바닥은 그대로 미끄러진다.
 * 지난 스텝에 벽이나 모서리에 막힌 쪽으로 계속 누를 때도 가속 값으로 따라간다(nextVelocityX의 주석). 막힘이 풀리면 그 스텝에 최고 속도다.
 * move.instant를 끄면 예전처럼 목표 속도를 가속과 감속 값으로 따라간다(늘어날 때와 줄어들 때를 따로). 세로는 디자인 담당이 정한 점프 높이(jump.height)와
 * 꼭대기까지의 시간(jump.riseSeconds)에서 오를 때의 중력과 처음 속도를 계산하고, 내려올 때는 중력에 jump.fallGravity를 곱한다.
 * 그래서 높이는 늘 jump.height이고, 시간만 바꿀 수 있다. 발판 끝에서 떨어진 직후의 점프(코요테 시간)와 착지 직전에 누른 점프
 * (미리 누르기)를 받아 준다(Celeste의 방식, PLAN 7.2).
 * 한 스텝의 이동 거리는 처음과 끝 속도의 평균으로 계산한다. 가속이 일정하면 정확해서 점프 높이가 스텝 길이에 휘둘리지 않는다.
 */
export class Locomotion {
  readonly velocity: Point = { x: 0, y: 0 };
  /** 바라보는 쪽. 오른쪽 1, 왼쪽 -1. 이동 키를 누르면 바로 바뀌고, 그림이 돌아서는 것은 자세(pose.ts)가 따라간다. */
  facing: 1 | -1 = 1;
  grounded = false;
  /** 이번 스텝의 가로 가속(m/s²). 출발과 멈춤의 쏠림이 이 값을 본다. 바로 움직이는 설정에서는 feel이 정한다. */
  accelX = 0;
  /** 이번 스텝에 땅에 닿았으면 그 직전의 아래쪽 속도(m/s). 아니면 0 */
  landingSpeed = 0;
  /** 이번 스텝에 뛰었는지 */
  jumped = false;

  private readonly config: GameConfig;
  /** 발판을 벗어난 뒤 점프를 받아 주는 남은 시간 */
  private coyote = 0;
  /** 미리 누른 점프를 기억하는 남은 시간 */
  private buffer = 0;
  /** 뛴 직후 땅에 닿은 것으로 보지 않는 남은 시간 */
  private lock = 0;
  /** 맞거나 공격으로 내밀린 속도가 남아 있는지. 바로 움직이는 설정에서도 이 동안은 감속 값으로 목표 속도에 다가간다. */
  private pushed = false;
  /** 바로 움직이는 설정에서 출발과 멈춤의 쏠림이 보는 가로 속도. 실제 속도를 예전의 가속과 감속 값으로 따라간다(feel). */
  private feltX = 0;
  /** 지난 스텝에 벽이나 모서리에 막힌 쪽. 오른쪽 1, 왼쪽 -1, 막히지 않았으면 0 */
  private blockedSide = 0;

  constructor(config: GameConfig) {
    this.config = config;
  }

  /** 오를 때의 중력(m/s², 아래쪽) */
  get riseGravity(): number {
    const { height, riseSeconds } = this.config.jump;
    return (2 * Math.max(height, 0)) / Math.max(riseSeconds, 0.05) ** 2;
  }

  /** 내려올 때의 중력. 땅에서 떨어질 때도 이 값이다. */
  get fallGravity(): number {
    return this.riseGravity * Math.max(this.config.jump.fallGravity, 0.1);
  }

  /** 뛰는 순간의 위쪽 속도. 이 속도로 오르면 꼭대기가 jump.height다. */
  get jumpSpeed(): number {
    const { height, riseSeconds } = this.config.jump;
    return (2 * Math.max(height, 0)) / Math.max(riseSeconds, 0.05);
  }

  /**
   * 자세(pose.ts)의 걸음 흔들림이 보는 가로 빠르기(m/s, 0 이상). 바로 움직이는 설정에서는 feltX이고, 아니면 실제 속도다.
   * 실제 속도는 한 스텝에 0과 최고 속도 사이를 오가서, 흔들림의 박자 비율과 폭이 그 스텝에 한꺼번에 바뀐다.
   */
  get feltSpeed(): number {
    return Math.abs(this.config.move.instant ? this.feltX : this.velocity.x);
  }

  /** 이동 키만 읽어 보는 쪽을 정한다. 막힌 입력에서도 부른다(대화 중에는 moveX가 0이다). */
  face(moveX: number): void {
    if (moveX !== 0) this.facing = moveX > 0 ? 1 : -1;
  }

  /**
   * 입력을 읽어 속도를 고치고, 이번 스텝에 옮기려는 거리를 준다. surface는 발밑 바닥의 재질이다.
   * 고정 스텝 하나마다 한 번 부르고, 실제로 옮긴 거리는 settle로 알려 준다.
   */
  plan(intent: MoveIntent, surface: Surface, dt: number): Point {
    const { jump } = this.config;
    this.jumped = false;
    this.face(intent.moveX);

    this.buffer = intent.jump ? Math.max(jump.bufferSeconds, dt) : Math.max(0, this.buffer - dt);
    if (this.buffer > 0 && (this.grounded || this.coyote > 0)) this.launch();

    const vx0 = this.velocity.x;
    const vy0 = this.velocity.y;
    this.velocity.x = this.nextVelocityX(intent.moveX, surface, dt);
    if (!this.config.move.instant) this.accelX = (this.velocity.x - vx0) / dt;
    const dx = ((vx0 + this.velocity.x) / 2) * dt;
    // 땅에 서 있으면 아래로 밀지 않는다. 바닥에 붙는 것은 캐릭터 컨트롤러의 snap이 한다.
    // 바닥에 닿은 채 아래로 밀면 컨트롤러가 가로 이동을 가끔 잘라 먹어 걸음이 끊겼다(known-issues 30번).
    if (this.grounded) return { x: dx, y: 0 };
    const gravity = vy0 < 0 ? this.riseGravity : this.fallGravity;
    this.velocity.y = Math.min(vy0 + gravity * dt, Math.max(jump.maxFallSpeed, 0.5));
    return { x: dx, y: ((vy0 + this.velocity.y) / 2) * dt };
  }

  /**
   * 지형에 막히고 남은 이동(moved)과 땅에 닿았는지(touching)로 속도와 땅 상태를 고친다.
   * blockedX와 blockedUp은 이번 이동에서 벽이나 천장에 부딪혔는지다. 막힌 쪽의 속도는 실제로 움직인 만큼으로 줄여,
   * 벽을 밀며 속도가 쌓이거나 천장에 붙지 않게 한다.
   */
  settle(moved: Point, touching: boolean, blockedX: boolean, blockedUp: boolean, dt: number): void {
    const { jump } = this.config;
    this.lock = Math.max(0, this.lock - dt);
    this.landingSpeed = 0;
    const wasGrounded = this.grounded;
    this.grounded = touching && this.lock === 0 && this.velocity.y >= 0;
    if (this.grounded) {
      if (!wasGrounded) this.landingSpeed = Math.max(0, this.velocity.y);
      this.velocity.y = 0;
    } else if (blockedUp) {
      this.velocity.y = Math.max(this.velocity.y, 0);
    }
    this.blockedSide = blockedX ? Math.sign(this.velocity.x) : 0;
    if (blockedX && Math.abs(moved.x) < Math.abs(this.velocity.x * dt)) this.velocity.x = moved.x / dt;
    this.coyote = this.grounded ? jump.coyoteSeconds : Math.max(0, this.coyote - dt);
    if (this.config.move.instant) this.feel(dt);
  }

  /**
   * 바로 움직이는 설정에서 출발과 멈춤의 쏠림(pose.ts)이 보는 가속을 정한다. 몸은 그 스텝에 출발하고 서지만, 쏠림은 실제 속도를
   * 예전의 가속과 감속 값으로 따라가는 빠르기(feltX)에서 재서 예전처럼 이어진다. 한 스텝의 속도 변화로 재면 쏠림이 그 스텝에만
   * 상한까지 튀어 몸 기울기가 한 프레임에 꺾였다(tests/motion.test.ts). 벽에 막혀 줄어든 속도를 따라가므로 벽을 미는 동안에는 쏠리지 않는다.
   */
  private feel(dt: number): void {
    const { move } = this.config;
    const vx = this.velocity.x;
    const speedingUp = vx * this.feltX >= 0 && Math.abs(vx) > Math.abs(this.feltX);
    let rate = speedingUp ? move.accel : move.decel;
    if (!this.grounded) rate *= move.airControl;
    const change = Math.min(Math.max(vx - this.feltX, -rate * dt), rate * dt);
    this.feltX += change;
    this.accelX = change / dt;
  }

  /** 맞아서 밀려난다. 몸 전체를 적어도 speed로 direction 쪽으로, lift로 위로 움직이게 한다. */
  push(direction: number, speed: number, lift: number): void {
    const before = this.velocity.x;
    this.velocity.x = direction * Math.max(direction * this.velocity.x, speed);
    if (this.velocity.x !== before) this.pushed = true;
    this.velocity.y = Math.min(this.velocity.y, -lift);
    if (lift > 0) {
      this.grounded = false;
      this.coyote = 0;
      this.lock = Math.max(this.lock, this.config.jump.groundLockSeconds);
    }
  }

  /** 쓰러지거나 깔렸을 때. 스스로는 움직이지 않는다. 밀려난 속도는 감속 값으로 줄어들고, 바로 움직이는 설정이면 나머지는 그 스텝에 선다. */
  planIdle(dt: number): Point {
    return this.plan({ moveX: 0, jump: false }, 'normal', dt);
  }

  private launch(): void {
    this.velocity.y = -this.jumpSpeed;
    this.grounded = false;
    this.buffer = 0;
    this.coyote = 0;
    this.lock = this.config.jump.groundLockSeconds;
    this.jumped = true;
  }

  /**
   * 이번 스텝의 가로 속도. 바로 움직이는 설정(move.instant)이면 목표 속도를 그대로 준다. 내밀린 속도가 남았거나, 미끄러운 바닥이거나,
   * 지난 스텝에 막힌 쪽으로 누르면 예전처럼 가속과 감속 값으로 다가가고, 목표에 닿으면 내밀린 속도가 다 줄어든 것으로 본다.
   */
  private nextVelocityX(moveX: number, surface: Surface, dt: number): number {
    const { move, ground } = this.config;
    const vx = this.velocity.x;
    const target = moveX * move.maxSpeed;
    // 가는 쪽으로 더 빨라질 때만 가속 값을 쓰고, 느려지거나 되돌아설 때는 감속 값을 쓴다
    const speedingUp = moveX !== 0 && vx * moveX >= 0 && Math.abs(target) > Math.abs(vx);
    const slippery = this.grounded && surface === 'slippery';
    // 지난 스텝에 막힌 쪽으로 계속 누르면 그쪽 속도는 예전처럼 가속 값으로 다시 붙인다. 막힌 다음 스텝마다 최고 속도로 다시 밀면
    // 캐릭터 컨트롤러가 둥근 몸이 닿은 발판 모서리를 오를 수 있는 경사로 보고 타고 올라, 떨어지던 몸이 모서리에 0.2초 넘게 걸려 있었다
    // (2026-12-03, 등이 달린 방 바닥의 구멍 안 발판). 내밀린 속도보다 더 빨리 가려고 누르면 그때부터 바로 움직인다.
    const intoWall = moveX * this.blockedSide > 0;
    if (move.instant && !slippery && !intoWall && (speedingUp || !this.pushed)) {
      this.pushed = false;
      return target;
    }
    let rate = speedingUp ? move.accel : move.decel;
    if (!this.grounded) rate *= move.airControl;
    else if (slippery) rate *= speedingUp ? ground.slipperyAccel : ground.slipperyDecel;
    const change = Math.min(Math.max(target - vx, -rate * dt), rate * dt);
    if (change === target - vx) this.pushed = false;
    return vx + change;
  }
}
