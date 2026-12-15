import { FIXED_DT as FIXED_STEP } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import type { Point, Surface } from '../rooms/rooms';

/** 이동이 받는 입력. 막힌 입력(대화 중 등)은 이미 지운 것이 온다. */
export interface MoveIntent {
  /** 왼쪽 -1, 오른쪽 1 */
  moveX: number;
  /** 이번 스텝에 점프 키를 눌렀는지 */
  jump: boolean;
  /** 이번 스텝에 대시 키를 눌렀는지. 대시가 열리지 않았으면 Tori가 지워서 넘긴다. */
  dash?: boolean;
  /** 대시할 쪽. 없으면 moveX를 따른다. 휘두르는 동안 moveX는 막히지만 대시는 누르고 있는 쪽으로 나간다(body.ts). */
  dashX?: number;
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
 *
 * 대시(PLAN 2.7, 10절 묶음 타): 대시 키를 누르면 누르고 있는 쪽(없으면 보는 쪽)으로 dash.seconds 동안 dash.distance만큼 나아간다.
 * 속도는 정해 둔 곡선(dashShape)을 따라 붙었다가 잦아든다. 공중에서 시작한 대시는 가로만 바꾸고 세로는 뛰던 곡선 그대로라,
 * 점프한 뒤 대시하면 꼭대기는 보통 점프 높이 그대로이고 옆으로만 더 간다(dash.airArc, 2026-12-14 팀 회의). 땅에서 시작한 대시 중이나 끝난 뒤
 * dash.jumpGraceSeconds 안에 점프를 누르면 대시 점프다. dash.jumpFirstSeconds를 0보다 크게 두면 예전처럼 보통 점프로 뛴 뒤
 * 그 시간 안에 누른 대시를 대시 점프로 바꾸고, 꼭대기는 뛴 자리에서 dash.jumpHeight다(2026-12-14에 껐다). 대시 점프는 높이(dash.jumpHeight)와 평지 거리(dash.jumpDistance)에서
 * 처음 속도, 중력, 가로 속도를 계산하고, 내려앉을 때까지 가로 속도를 이어 간다. 반대쪽을 누르면 이어 가던 속도를 놓고 보통 공중 조작으로 돌아온다.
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
  /** 대시를 시작한 뒤 지난 시간. 대시 중이 아니면 null이다. */
  private dashElapsed: number | null = null;
  /** 대시하는 쪽 */
  private dashSide: 1 | -1 = 1;
  /** 지금 대시를 땅에서 시작했는지. 대시 점프는 땅에서 시작한 대시에서만 된다. */
  private dashFromGround = false;
  /** 대시가 끝난 뒤 지난 시간. 대시 점프를 받아 주는 데 쓴다. */
  private sinceDash = Infinity;
  /** 다시 대시할 수 있을 때까지 남은 시간 */
  private dashCooldown = 0;
  /** 땅에 닿기 전에 남은 공중 대시 수 */
  private airDashesLeft = 0;
  /** 대시 점프로 뛰어 아직 내려앉지 않았는지. 그동안은 대시 점프의 중력과 가로 속도를 쓴다. */
  private dashJumping = false;
  /** 대시 점프가 이어 가는 가로 속도의 쪽. 0이면 이어 가지 않는다. */
  private carrySide = 0;
  /** 대시 점프가 이어 가는 가로 속도(m/s)와, 뛴 순간의 가로 속도. 뛴 뒤 CARRY_BLEND초 동안 앞의 값에서 뒤의 값으로 옮겨 간다. */
  private carrySpeed = 0;
  private carryFrom = 0;
  /** 대시 점프로 뛴 뒤 지난 시간 */
  private carryElapsed = 0;
  /** 땅에서 보통 점프로 뛴 뒤 지난 시간. 뛰지 않았거나 땅에 닿았으면 Infinity다. 점프를 먼저 누르고 대시하면 대시 점프로 바꾸는 데 쓴다. */
  private sinceLaunch = Infinity;
  /** 땅에서 뛴 자리보다 지금 몇 m 위에 있는지. 실제로 움직인 거리(settle)로 쌓으므로 천장에 막힌 것도 들어간다. */
  private risenSinceLaunch = 0;

  constructor(config: GameConfig) {
    this.config = config;
  }

  /** 오를 때의 중력(m/s², 아래쪽). 대시 점프 중이면 대시 점프의 값이다. */
  get riseGravity(): number {
    const { height, riseSeconds } = this.arc;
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

  /** 대시 점프로 뛰는 순간의 위쪽 속도. 이 속도로 오르면 꼭대기가 dash.jumpHeight다. */
  get dashJumpSpeed(): number {
    const { jumpHeight, jumpRiseSeconds } = this.config.dash;
    return (2 * Math.max(jumpHeight, 0)) / Math.max(jumpRiseSeconds, 0.05);
  }

  /**
   * 대시 점프가 이어 가는 가로 속도(m/s). 평지에서 떠 있는 시간(오르는 시간과 같은 높이로 내려오는 시간)에 dash.jumpDistance를 가게 한다.
   * 내려올 때의 중력은 오를 때의 jump.fallGravity배라서, 내려오는 시간은 오르는 시간을 그 제곱근으로 나눈 값이다.
   */
  get dashCarrySpeed(): number {
    const { jumpDistance, jumpRiseSeconds } = this.config.dash;
    const rise = Math.max(jumpRiseSeconds, 0.05);
    const airborne = rise * (1 + 1 / Math.sqrt(Math.max(this.config.jump.fallGravity, 0.1)));
    return Math.max(jumpDistance, 0) / airborne;
  }

  /** 대시하는 중인지 */
  get dashing(): boolean {
    return this.dashElapsed !== null;
  }

  /** 대시 점프로 떠 있는지 */
  get inDashJump(): boolean {
    return this.dashJumping;
  }

  /** 대시의 진행(0~1). 대시 중이 아니면 0이다. 그리는 쪽이 늘이고 숙이는 정도를 정한다. */
  get dashProgress(): number {
    if (this.dashElapsed === null) return 0;
    return Math.min(1, this.dashElapsed / Math.max(this.config.dash.seconds, FIXED_STEP));
  }

  /** 지금 쓰는 점프의 높이와 오르는 시간 */
  private get arc(): { height: number; riseSeconds: number } {
    const { jump, dash } = this.config;
    return this.dashJumping ? { height: dash.jumpHeight, riseSeconds: dash.jumpRiseSeconds } : jump;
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
    this.sinceLaunch += dt;
    this.face(intent.moveX);

    this.buffer = intent.jump ? Math.max(jump.bufferSeconds, dt) : Math.max(0, this.buffer - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (intent.dash) this.startDash(intent.dashX ?? intent.moveX);
    const onGround = this.grounded || this.coyote > 0;
    if (this.buffer > 0 && onGround && this.dashJumpReady) this.launchDashJump();
    else if (this.buffer > 0 && onGround) this.launch();

    const vx0 = this.velocity.x;
    const vy0 = this.velocity.y;
    const dashSpeed = this.stepDash(dt);
    if (dashSpeed !== null) {
      // 대시하는 쪽을 누르고 있으면 잦아드는 속도가 걷는 속도 밑으로 내려가지 않고 걷기로 이어진다. 0까지 줄었다가 다음 스텝에
      // 걷는 속도로 붙으면 출발의 쏠림이 다시 생겨 몸 기울기가 꺾였다(tests/motion.test.ts의 걷다 대시).
      const walk = Math.max(0, intent.moveX * this.dashSide) * this.config.move.maxSpeed;
      this.velocity.x = this.dashSide * Math.max(dashSpeed, walk);
      this.pushed = false;
      if (!this.config.move.instant) this.accelX = (this.velocity.x - vx0) / dt;
      const dashX = ((vx0 + this.velocity.x) / 2) * dt;
      // 공중에서 시작한 대시는 가로만 바꾸고 세로는 뛰던 곡선 그대로 오르내린다(dash.airArc, 2026-12-14 팀 회의).
      // 점프는 위로, 대시는 옆으로 따로 더해진다. 끄면 예전처럼 대시하는 동안 떨어지지 않는다(할로우 나이트, 셀레스트)
      if (!this.dashFromGround && this.config.dash.airArc && !this.grounded) {
        const gravity = vy0 < 0 ? this.riseGravity : this.fallGravity;
        this.velocity.y = Math.min(vy0 + gravity * dt, Math.max(jump.maxFallSpeed, 0.5));
        return { x: dashX, y: ((vy0 + this.velocity.y) / 2) * dt };
      }
      this.velocity.y = 0;
      return { x: dashX, y: 0 };
    }
    this.velocity.x = this.carriedVelocityX(intent.moveX) ?? this.nextVelocityX(intent.moveX, surface, dt);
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
    this.risenSinceLaunch -= moved.y;
    if (this.grounded) {
      this.sinceLaunch = Infinity;
      if (!wasGrounded) this.landingSpeed = Math.max(0, this.velocity.y);
      this.velocity.y = 0;
      this.dashJumping = false;
      this.carrySide = 0;
      this.airDashesLeft = Math.max(0, Math.round(this.config.dash.airDashes));
    } else if (blockedUp) {
      this.velocity.y = Math.max(this.velocity.y, 0);
    }
    this.blockedSide = blockedX ? Math.sign(this.velocity.x) : 0;
    if (blockedX && Math.abs(moved.x) < Math.abs(this.velocity.x * dt)) this.velocity.x = moved.x / dt;
    // 대시 점프로 이어 가던 쪽이 벽에 막히면 놓는다. 막힌 쪽으로 다시 밀지 않는다.
    if (blockedX && this.carrySide * this.blockedSide > 0) this.carrySide = 0;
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
    // 대시와 대시 점프는 출발과 멈춤의 쏠림을 일으키지 않는다. 실제 속도(가장 빠를 때 18m/s)를 예전 가속 값으로 따라가면 쏠림이 상한에
    // 붙었다가 뜨는 스텝에 공중 자세로 바뀌며 몸 기울기가 한 프레임에 꺾였고(tests/motion.test.ts), 대시가 끝난 뒤에도 한참 숙였다.
    if (this.dashElapsed !== null || this.carrySide !== 0) {
      this.feltX = vx;
      this.accelX = 0;
      return;
    }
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
    this.stopDash();
    return this.plan({ moveX: 0, jump: false }, 'normal', dt);
  }

  /** 하던 대시와 대시 점프의 가로 속도를 멈춘다. 덫에 묶이거나 깔렸을 때 부른다. */
  stopDash(): void {
    if (this.dashElapsed !== null) this.sinceDash = 0;
    this.dashElapsed = null;
    this.carrySide = 0;
  }

  // ---- 대시 ----

  /** 대시를 시작한다. 다시 쓸 시간이 안 됐거나, 공중에서 남은 대시가 없거나, 이미 대시 중이면 아무 일도 없다. */
  private startDash(moveX: number): void {
    if (this.dashElapsed !== null || this.dashCooldown > 0) return;
    const fromGround = this.grounded || this.coyote > 0;
    if (!fromGround) {
      if (this.airDashesLeft <= 0) return;
      this.airDashesLeft -= 1;
      if (this.jumpFirstReady) {
        this.face(moveX);
        this.upgradeToDashJump();
        return;
      }
    }
    this.face(moveX);
    this.dashSide = this.facing;
    this.dashFromGround = fromGround;
    this.dashElapsed = 0;
    this.dashCooldown = this.config.dash.cooldownSeconds;
    this.dashJumping = false;
    this.carrySide = 0;
  }

  /** 땅에서 보통 점프로 뛴 직후라, 공중에서 누른 대시를 대시 점프로 바꾸는지(dash.jumpFirstSeconds) */
  private get jumpFirstReady(): boolean {
    return !this.dashJumping && this.sinceLaunch <= this.config.dash.jumpFirstSeconds + 1e-9;
  }

  /**
   * 보통 점프로 뛴 직후에 대시를 눌렀다. 뛴 자리에서 잰 꼭대기가 dash.jumpHeight가 되게 위쪽 속도를 다시 주고, 가로는 대시 점프처럼
   * 이어 간다. 그래서 꼭대기 높이는 대시를 먼저 누른 대시 점프와 같다(문과 벽의 높이는 그대로 막는다). 할로우 나이트와 셀레스트처럼
   * 점프를 먼저 누르고 대시하는 사람이 대시 점프를 못 하던 것을 고쳤다(2026-12-06 사용자 지적, PLAN 2.7).
   */
  private upgradeToDashJump(): void {
    const side = this.facing;
    this.dashJumping = true;
    // arc가 대시 점프로 바뀐 뒤라 대시 점프의 오를 때 중력이다
    const gravity = this.riseGravity;
    const speed = this.dashJumpSpeed;
    const risen = Math.max(0, this.risenSinceLaunch);
    this.velocity.y = -Math.sqrt(Math.max(speed * speed - 2 * gravity * risen, 0));
    this.dashSide = side;
    this.dashFromGround = false;
    this.sinceDash = Infinity;
    this.sinceLaunch = Infinity;
    this.dashCooldown = this.config.dash.cooldownSeconds;
    this.carrySide = side;
    this.carryFrom = Math.max(0, this.velocity.x * side);
    this.carryElapsed = 0;
    this.carrySpeed = this.dashCarrySpeed;
  }

  /** 땅에서 시작한 대시 중이거나 그 대시가 끝난 직후라 점프가 대시 점프가 되는지 */
  private get dashJumpReady(): boolean {
    if (!this.dashFromGround) return false;
    return this.dashElapsed !== null || this.sinceDash <= this.config.dash.jumpGraceSeconds + 1e-9;
  }

  /** 대시의 이번 스텝 속도(m/s, 0 이상). 대시 중이 아니면 null이다. 시간이 다 되면 대시를 끝낸다. */
  private stepDash(dt: number): number | null {
    if (this.dashElapsed === null) {
      this.sinceDash += dt;
      return null;
    }
    const { seconds, distance } = this.config.dash;
    const total = Math.max(seconds, dt);
    this.dashElapsed += dt;
    const t = this.dashElapsed / total;
    if (t > 1 + 1e-9) {
      this.dashElapsed = null;
      this.sinceDash = 0;
      return null;
    }
    return (distance / total / dashShapeArea(this.config)) * dashShape(t, this.config);
  }

  /**
   * 대시 점프로 뛴다. 하던 대시는 끝내고 그 쪽으로 가로 속도를 이어 간다. 대시의 가장 빠른 속도(18m/s)에서 이어 가는 속도(약 5m/s)로
   * 한 스텝에 바꾸면 머리가 한 프레임에 꺾여서(tests/motion.test.ts), 뛴 순간의 속도에서 CARRY_BLEND초 동안 옮겨 간다.
   * 그 동안 더 가거나 덜 가는 거리를 빼서 이어 가는 속도를 정하므로, 평지 거리는 뛴 순간의 속도와 상관없이 dash.jumpDistance다.
   */
  private launchDashJump(): void {
    const side = this.dashSide;
    const from = Math.max(0, this.velocity.x * side);
    this.dashElapsed = null;
    this.sinceDash = Infinity;
    this.dashFromGround = false;
    this.dashJumping = true;
    this.carrySide = side;
    this.carryFrom = from;
    this.carryElapsed = 0;
    // 떠 있는 시간 T에 가는 거리 = 이어 가는 속도 × T + (뛴 순간의 속도 - 이어 가는 속도) × CARRY_BLEND / 2
    const airborne = Math.max(this.config.dash.jumpDistance, 0) / Math.max(this.dashCarrySpeed, 1e-6);
    const blend = Math.min(CARRY_BLEND, airborne / 2);
    this.carrySpeed = Math.max(0, (Math.max(this.config.dash.jumpDistance, 0) - (from * blend) / 2) / (airborne - blend / 2));
    this.launch();
    this.velocity.y = -this.dashJumpSpeed;
  }

  /** 대시 점프로 이어 가는 가로 속도. 이어 가지 않거나 반대쪽을 누르면 null이고, 그때는 보통 조작이다. */
  private carriedVelocityX(moveX: number): number | null {
    if (this.carrySide === 0 || this.grounded) return null;
    if (moveX * this.carrySide < 0) {
      this.carrySide = 0;
      return null;
    }
    this.carryElapsed += FIXED_STEP;
    const t = Math.min(1, this.carryElapsed / CARRY_BLEND);
    return this.carrySide * (this.carryFrom + (this.carrySpeed - this.carryFrom) * t);
  }

  private launch(): void {
    if (this.dashElapsed !== null) {
      this.dashElapsed = null;
      this.sinceDash = Infinity;
    }
    this.velocity.y = -this.jumpSpeed;
    this.grounded = false;
    this.sinceLaunch = 0;
    this.risenSinceLaunch = 0;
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

/** 대시 점프로 뛴 뒤 가로 속도가 이어 가는 속도로 옮겨 가는 시간(초). 이보다 짧으면 머리가 한 프레임에 꺾인다. */
const CARRY_BLEND = 0.1;

/**
 * 대시의 속도 곡선(0~1). t는 대시의 진행(0~1)이다. 처음 dash.riseShare 동안 부드럽게 붙고, 마지막 dash.fallShare 동안 부드럽게 잦아든다.
 * 한 스텝에 최고 속도가 되면 몸이 튀어 보인다(tests/motion.test.ts, known-issues 33번).
 */
export function dashShape(t: number, { dash }: GameConfig): number {
  const rise = Math.min(Math.max(dash.riseShare, 0), 0.5);
  const fall = Math.min(Math.max(dash.fallShare, 0), 0.5);
  if (t < rise) return smoothstep(t / rise);
  if (t > 1 - fall) return smoothstep((1 - t) / fall);
  return 1;
}

/** 대시 곡선 아래의 넓이. 최고 속도를 이것으로 나눠 대시 거리가 dash.distance가 되게 한다. smoothstep의 넓이는 그 구간의 절반이다. */
export function dashShapeArea({ dash }: GameConfig): number {
  const rise = Math.min(Math.max(dash.riseShare, 0), 0.5);
  const fall = Math.min(Math.max(dash.fallShare, 0), 0.5);
  return Math.max(1 - (rise + fall) / 2, 0.05);
}

function smoothstep(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}
