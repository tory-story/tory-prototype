import { DEG } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import type { Pose } from '../physics/world';
import type { Point } from '../rooms/rooms';
import { clamp, Follow, Glide, softLimit } from './follow';
import { onSpine, SPINE_SPAN, spineAngle } from './look';
import { Tail } from './tail';
import type { TailCommand } from './tail';

/** 땅에서 몸통 높이가 경사로 설명되는 것보다 이만큼(m) 넘게 한 스텝에 바뀌면 끊긴 것(턱, 계단)으로 보고 받아 둔다 */
const STEP_TOLERANCE = 0.03;
/** 뛰는 순간 보이는 몸통이 첫 스텝에 따라 오르는 비율. 나머지는 lift가 받아 두었다가 푼다. */
const TAKEOFF_SHARE = 0.5;

/** 자세가 스텝마다 몸에서 받는 것 */
export interface BodyState {
  /** 몸(키네마틱 바디)의 자리. 몸통 가운데다. */
  position: Point;
  velocity: Point;
  /** 가로 가속(m/s²) */
  accelX: number;
  /** 걸음 흔들림의 박자 비율과 폭이 보는 가로 빠르기(m/s). 가감속 없이 움직이면 실제 속도를 예전의 가감속으로 따라간 값이다(motion.ts). */
  feltSpeed: number;
  facing: 1 | -1;
  grounded: boolean;
  /** 몸통 가운데 아래 바닥의 y. 없으면 null */
  groundY: number | null;
  /** 발밑 경사(라디안). 오른쪽이 낮으면 양수 */
  slope: number;
  /** 이번 스텝에 땅에 닿았으면 그 직전의 아래쪽 속도 */
  landingSpeed: number;
  downed: boolean;
  pinned: boolean;
  /** 쓰러질 때 몸이 도는 쪽(1이면 시계 방향) */
  downSide: number;
  /** 능력표의 balance. 1보다 작으면 몸이 기울기를 늦게 따라가 휘청인다. */
  balance: number;
  /** 대시하는 중인지(PLAN 2.7). 그동안 걸음 박자는 최고 걷기 속도보다 빨리 돌지 않는다. */
  dashing?: boolean;
}

/** 그릴 자세 한 벌. 보간은 lerpLook으로 한다. */
export interface ToriLook {
  /** 그려지는 몸통과 머리의 자세 */
  torso: Pose;
  head: Pose;
  /** 등뼈가 어깨와 엉덩이 사이에서 휜 각(라디안, look.ts의 bendLocal). 양수면 등이 솟는다. */
  arch: number;
  /** 방향 전환의 진행(-1~1) */
  turn: number;
  /** 걸음의 박자(0~1). 다리 그림(view/legs.ts)이 이 박자로 발을 옮겨, 몸통의 오르내림과 발 디딤이 맞는다. */
  gait: number;
  /** 꼬리 관절 자리(밑동 관절부터 끝까지) */
  tail: Point[];
}

/** 걸음 박자에 맞춘 몸의 움직임. bob은 몸통이 내려간 거리(m), rock은 코가 들린 각(라디안), arch는 등뼈가 솟은 각(라디안)이다. */
interface Stride {
  bob: number;
  rock: number;
  arch: number;
}

/**
 * 토리의 보이는 자세를 몸의 상태에서 만든다(PLAN 7.2). Phaser도 Rapier도 쓰지 않는다.
 * 몸(키네마틱 바디)은 판정만 하고, 그려지는 몸통, 머리, 꼬리는 여기서 정해 둔 목표를 2차 추종(follow.ts)으로 따라간다.
 * 그래서 목표가 한 스텝에 바뀌어도(출발, 멈춤, 착지, 돌아서기) 그림은 끊기지 않는다.
 *
 * - 돌아서기: 보는 쪽이 바뀌면 turn이 -1과 1 사이를 move.turnSeconds 동안 천천히 출발해 천천히 멈추며 넘어간다(최소 저크 곡선).
 * - 몸통 기울기: 경사를 pose.slopeFollow만큼 따르고, 땅에서는 가속에 따라 머리를 들거나 숙이고(출발과 멈춤), 공중에서는 오를 때 들고 내려올 때 숙인다.
 * - 몸통 높이: 땅에서는 몸통 가운데 아래 바닥에서 정해진 높이에 둔다. 턱과 계단에서 몸이 한 번에 옮겨진 높이는 받아 두었다가
 *   pose.stepHz로 풀어서, 오르내림이 이어진다. 착지하면 착지 속도만큼 눌렸다가 튀어 돌아온다.
 * - 머리: 목에서 돌고, 걸을 때 끄덕이고, 공중에서는 가는 쪽(위나 아래)을 보고, 착지하면 숙였다가 돌아온다.
 * - 꼬리: tail.ts. 밑동은 엉덩이에 붙어 몸통과 함께 돌고 움직인다.
 */
export class PoseRig {
  readonly tail: Tail;
  /** 방향 전환의 진행. 오른쪽 1, 왼쪽 -1 */
  turn: number;
  /** turn이 바뀌는 빠르기(1초에) */
  turnRate = 0;
  torso: Pose;
  head: Pose;
  /** 등뼈의 휨(라디안). 몸통, 목, 꼬리 밑동, 다리 붙는 자리가 모두 이 휨을 따른다. */
  arch = 0;
  /** 걸음의 박자(0~1). 다리 그림(view/legs.ts)과 같은 빠르기로 돈다. */
  gait = 0;

  private readonly config: GameConfig;
  private readonly turnGlide: Glide;
  private readonly tilt = new Follow();
  /** 착지할 때 눌리는 높이(아래가 양수) */
  private readonly squash = new Follow();
  /** 쓰러지거나 깔렸을 때 바닥으로 내려가는 높이 */
  private readonly lower = new Follow();
  /** 턱과 계단에서 한 번에 옮겨진 높이를 받아 두었다가 푸는 값 */
  private readonly lift = new Follow();
  /** 머리를 드는 각(라디안, 코가 위로 가면 양수) */
  private readonly nod = new Follow();
  /** 걸음의 움직임을 얼마나 낼지(0~1). 뛰어오르거나 멈추면 부드럽게 0으로 간다. */
  private readonly strideLevel = new Follow();
  /** 공격 동작이 시킨 몸통 낮춤(m), 코 들기, 등 휨, 머리 들기(도). 동작이 끝나면 0으로 돌아온다. */
  private readonly attack = { dy: new Follow(), pitch: new Follow(), arch: new Follow(), head: new Follow() };
  private base: number;
  private last: Point;
  private wasGrounded: boolean;
  private previousHip: Point;

  constructor(config: GameConfig, position: Point, facing: 1 | -1, sections: number, groundY: number | null) {
    this.config = config;
    this.turn = facing;
    this.turnGlide = new Glide(facing);
    this.wasGrounded = groundY !== null;
    this.base = this.baseY(position, groundY !== null, groundY);
    this.last = { ...position };
    this.torso = { x: position.x, y: this.base, angle: 0 };
    this.head = this.headPose(this.torso, 0);
    this.previousHip = this.hipPoint(this.torso);
    this.tail = new Tail(config, sections, this.previousHip, 0, this.turn);
  }

  /** 지금 그릴 자세 */
  look(): ToriLook {
    return {
      torso: { ...this.torso },
      head: { ...this.head },
      arch: this.arch,
      turn: this.turn,
      gait: this.gait,
      tail: this.tail.joints.map((p) => ({ ...p })),
    };
  }

  /**
   * 리프트가 몸을 (dx, dy)만큼 옮겼다(sim/lifts.ts). 보이는 몸통, 머리, 꼬리를 같은 만큼 옮기고, 땅 높이가 바뀌거나 걸은 것으로 보지 않는다.
   * 옮기지 않으면 판이 오르는 만큼을 턱을 오른 것처럼 lift가 받아 두어 보이는 몸통이 판보다 늦게 따라간다.
   */
  carry(dy: number, dx = 0): void {
    this.base += dy;
    this.last = { x: this.last.x + dx, y: this.last.y + dy };
    this.previousHip = { x: this.previousHip.x + dx, y: this.previousHip.y + dy };
    this.torso = { ...this.torso, x: this.torso.x + dx, y: this.torso.y + dy };
    this.head = { ...this.head, x: this.head.x + dx, y: this.head.y + dy };
    this.tail.carry(dy, dx);
  }

  /** 버둥거릴 때 몸을 side 쪽으로 툭 비튼다 */
  twist(side: number, degrees: number): void {
    this.tilt.kick(side * degrees * DEG * 2 * Math.PI * Math.max(this.config.pose.tiltHz, 0.1));
  }

  /** 고정 스텝 하나. command는 꼬리의 목표 자세이고, groundBelow는 꼬리를 바닥에 눕힐 때 쓴다. */
  step(
    dt: number,
    state: BodyState,
    command: TailCommand,
    groundBelow: (x: number, y: number, maxDistance: number) => number | null,
  ): void {
    const { pose, move, torso: body } = this.config;
    // 공격 동작은 몸을 직접 돌린다. 끝나면 그 자리에서 평소의 돌아서기가 이어받는다.
    const moving = command.body;
    const turned = this.turn;
    if (moving) {
      this.turn = clamp(moving.turn, -1, 1);
      // 되돌아서는 도중에 끊기면 돌던 빠르기를 이어받는다. 0에서 다시 시작하면 머리가 한 프레임에 0.19m 꺾인다(tests/motion.test.ts)
      this.turnGlide.reset(this.turn, (this.turn - turned) / dt);
    } else this.turn = clamp(this.turnGlide.update(dt, state.facing, move.turnSeconds), -1, 1);
    this.turnRate = (this.turn - turned) / dt;
    // 동작이 끝까지 갔으면 시킨 자세가 이미 쉬는 자세다. 도중에 끊겼으면 남은 만큼을 천천히 푼다
    const attackSpec = { hz: moving ? pose.attackHz : pose.attackReleaseHz, damping: pose.attackDamping, response: 0 };
    const attackDy = this.attack.dy.update(dt, moving?.dy ?? 0, attackSpec);
    const attackPitch = this.attack.pitch.update(dt, moving?.pitch ?? 0, attackSpec) * DEG;
    const attackArch = this.attack.arch.update(dt, moving?.arch ?? 0, attackSpec) * DEG;
    const attackHead = this.attack.head.update(dt, moving?.head ?? 0, attackSpec) * DEG;
    const walk = this.advanceGait(dt, state);

    // 몸통 높이: 땅 높이의 끊긴 변화는 받아 두었다가 풀고, 착지와 쓰러짐은 따로 더한다
    const base = this.baseY(state.position, state.grounded, state.groundY);
    this.absorbJump(base, state);
    const lift = this.lift.update(dt, 0, { hz: pose.stepHz, damping: 1, response: 0 });
    const squash = this.squash.update(dt, 0, { hz: pose.dipHz, damping: pose.dipDamping, response: 0 });
    // 착지한 스텝에는 몸이 이미 떨어진 만큼 움직였으므로, 눌림은 다음 스텝부터 그 속도를 이어받는다
    if (state.landingSpeed > 0) this.squash.kick(state.landingSpeed * pose.landDip);
    const lower = this.lower.update(dt, state.downed ? body.clearance : 0, { hz: pose.dipHz * 0.5, damping: 0.8, response: 0 });
    const stride = this.strideMotion(dt, state);
    const y = base + lift + lower + softLimit(squash, body.clearance * 0.6, body.clearance) + stride.bob + attackDy;

    const tiltSpec = { hz: pose.tiltHz * clamp(state.balance, 0.2, 2), damping: pose.tiltDamping, response: 0 };
    const angle = this.tilt.update(dt, this.tiltTarget(state), tiltSpec) - this.turn * (stride.rock + attackPitch);
    this.torso = { x: state.position.x, y, angle };
    this.arch = stride.arch + attackArch;

    const pitch =
      this.nod.update(dt, this.noseTarget(state, walk) * DEG, {
        hz: pose.headHz,
        damping: pose.headDamping,
        response: pose.headResponse,
      }) + attackHead;
    if (state.landingSpeed > 0) this.nod.kick(-state.landingSpeed * pose.headLandDeg * DEG);
    this.head = this.headPose(this.torso, pitch, stride);

    const hip = this.hipPoint(this.torso);
    const hipVelocity = { x: (hip.x - this.previousHip.x) / dt, y: (hip.y - this.previousHip.y) / dt };
    this.previousHip = hip;
    // 꼬리 밑동은 휜 등뼈의 엉덩이 방향에 붙는다
    const pelvis = spineAngle(this.torso, this.arch, this.turn, -this.config.tail.hipX);
    this.tail.update(dt, { hip, hipVelocity, torsoAngle: pelvis, turn: this.turn, command, walk, gait: this.gait, groundBelow });
  }

  // ---- 몸통 ----

  /** 몸통 가운데가 있을 높이. 땅에서는 바닥에서 정해진 높이이고, 공중에서는 몸의 자리다. */
  private baseY(position: Point, grounded: boolean, groundY: number | null): number {
    const { clearance, thickness } = this.config.torso;
    return grounded && groundY !== null ? groundY - clearance - thickness / 2 : position.y;
  }

  /**
   * 땅 높이가 한 스텝에 끊겨 바뀐 만큼(턱을 오르거나, 계단을 내려가거나, 착지하며 경사 위로 옮겨진 만큼)을 lift가 받아 둔다.
   * 경사를 따라 오르내리는 만큼은 그대로 지나가게 둔다.
   */
  private absorbJump(base: number, state: BodyState): void {
    const change = base - this.base;
    const moved = { x: state.position.x - this.last.x, y: state.position.y - this.last.y };
    let expected: number;
    if (state.grounded && this.wasGrounded) {
      // 지금 잰 경사를 따라 오르내린 만큼은 그대로 지나가게 두고, 그보다 크게 끊긴 것(턱, 계단 모서리)만 받아 둔다
      const along = moved.x * Math.tan(state.slope);
      expected = Math.abs(change - along) > STEP_TOLERANCE + Math.abs(moved.x) * 0.1 ? along : change;
    } else if (!state.grounded && !this.wasGrounded) {
      expected = change;
    } else if (this.wasGrounded) {
      // 뛰는 순간: 보이는 몸통은 첫 스텝에 몸이 오른 만큼의 일부만 따라 올라 속도가 두세 스텝에 걸쳐 붙는다
      expected = moved.y * TAKEOFF_SHARE;
    } else {
      expected = moved.y;
    }
    this.lift.value -= change - expected;
    this.base = base;
    this.last = { ...state.position };
    this.wasGrounded = state.grounded;
  }

  private tiltTarget(state: BodyState): number {
    const { pose, duel } = this.config;
    if (state.downed) return state.pinned ? 0 : state.downSide * duel.downRollDeg * DEG;
    const max = pose.leanMaxDeg;
    // 코가 위로 가는 각(도). 가는 쪽으로 빨라지면 들고, 느려지면 숙인다. 공중에서는 오를 때 들고 내려올 때 숙인다.
    const lean = state.grounded ? clamp(state.accelX * state.facing * pose.leanDegPerAccel, -max, max) : 0;
    const air = state.grounded ? 0 : clamp(-state.velocity.y * pose.airPitchDeg, -max, max);
    return state.slope * pose.slopeFollow - this.turn * (lean + air) * DEG;
  }

  // ---- 머리 ----

  /** 머리를 드는 목표 각(도) */
  private noseTarget(state: BodyState, walk: number): number {
    const { pose } = this.config;
    if (state.downed) return 0;
    const nod = walk * pose.nodDeg * Math.sin(4 * Math.PI * this.gait);
    const max = pose.headMaxDeg;
    const air = state.grounded ? 0 : clamp(-state.velocity.y * pose.headAirDeg, -max, max);
    return nod + air;
  }

  /**
   * 목은 휜 등뼈의 가슴 쪽에 붙어 있고, 머리는 목에서 pitch만큼 돈다.
   * 걸을 때는 몸통의 흔들림과 등의 휨이 목을 돌린 만큼 되돌리고 오르내림을 덜어 내서 머리가 눈높이를 지킨다(pose.headKeep).
   */
  private headPose(torso: Pose, pitch: number, stride: Stride = { bob: 0, rock: 0, arch: 0 }): Pose {
    const { head, pose } = this.config;
    const { neckX, neckY, forward, up } = head;
    const t = this.turn;
    const neck = onSpine(torso, this.arch, t, { x: neckX, y: -neckY });
    const swayed = -t * stride.rock + t * (stride.arch / SPINE_SPAN) * neckX;
    const angle = spineAngle(torso, this.arch, t, neckX) - t * pitch - pose.headKeep * swayed;
    const center = onPose({ ...neck, angle }, { x: forward * t, y: -up });
    // 걸음이 목을 올리고 내린 높이(오르내림, 흔들림, 등의 휨을 모두 뺀 목과 견준 것)를 덜어 낸다
    const still = { x: torso.x, y: torso.y - stride.bob, angle: torso.angle + t * stride.rock };
    const calmNeck = onSpine(still, this.arch - stride.arch, t, { x: neckX, y: -neckY });
    return { x: center.x, y: center.y - pose.headKeepY * (neck.y - calmNeck.y), angle };
  }

  /**
   * 걸음 박자에 맞춘 몸의 움직임(PLAN 7.2의 무겁게 기는 걸음). 앞뒤 짝이 디딘 가운데마다 몸통이 내려가고(한 걸음에 두 번),
   * 몸통은 앞뒤로 한 번 흔들리며, 등뼈가 한 번 솟았다 꺼진다. 실제 도마뱀은 어깨와 골반을 마디로 등뼈가 물결치는데,
   * 그 물결은 옆으로 휘는 것이라 옆모습에서는 보이지 않는다. 그래서 위아래의 휨으로 옮겨 그린다.
   * 폭은 최고 속도의 pose.walkFull배까지 속도에 비례해 늘고, 공중이나 쓰러졌을 때는 부드럽게 0으로 간다.
   */
  private strideMotion(dt: number, state: BodyState): Stride {
    const { pose, move, legs } = this.config;
    const speed = Math.abs(state.velocity.x);
    const target = state.grounded && !state.downed ? clamp(speed / Math.max(move.maxSpeed * pose.walkFull, 1e-3), 0, 1) : 0;
    const level = Math.max(0, this.strideLevel.update(dt, target, { hz: 3, damping: 1, response: 0 }));
    // 박자 비율(duty)과 폭을 줄이는 몫(calm)은 feltSpeed로 정한다. 실제 속도로 정하면 가감속 없이 멈추는 스텝에 둘이 한꺼번에 바뀌어
    // 흔들림의 위상과 폭이 한 프레임에 꺾였다(몸 기울기의 2차 차분 1.7도, tests/motion.test.ts).
    const felt = state.feltSpeed;
    const fast = clamp(felt / Math.max(move.maxSpeed, 1e-3), 0, 1);
    const duty = legs.dutySlow + (legs.dutyFast - legs.dutySlow) * fast;
    // 그보다 빠르면 걸음이 잦아지는 만큼 폭을 줄여 흔들리는 빠르기를 지킨다. 줄이지 않으면 최고 속도(1초에 5.2걸음)에서 몸이 떨려 보이고,
    // 계단을 내려올 때 기울기가 한 프레임에 3도 넘게 바뀌었다(tests/motion.test.ts).
    const full = move.maxSpeed * pose.walkFull;
    const fullDuty = legs.dutySlow + (legs.dutyFast - legs.dutySlow) * clamp(pose.walkFull, 0, 1);
    const calm = Math.min(1, (fullDuty * full) / Math.max(duty * felt, 1e-6));
    const amount = level * calm;
    // 첫째 짝이 디딘 가운데. 다리 그림은 박자가 duty보다 작을 때 디디고 있다(view/legs.ts).
    const mid = 2 * Math.PI * (this.gait - duty / 2);
    return {
      bob: amount * (pose.walkBob / 2) * Math.cos(2 * mid),
      rock: amount * pose.walkRockDeg * DEG * Math.sin(mid),
      arch: amount * pose.walkArchDeg * DEG * Math.cos(2 * Math.PI * this.gait),
    };
  }

  // ---- 꼬리 ----

  private hipPoint(torso: Pose): Point {
    const { hipX, hipY } = this.config.tail;
    return onSpine(torso, this.arch, this.turn, { x: -hipX, y: -hipY });
  }

  /** 걸음의 박자를 돌리고, 걷는 빠르기(0~1)를 준다. 다리 그림과 같은 빠르기다. */
  private advanceGait(dt: number, state: BodyState): number {
    const { legs, move } = this.config;
    if (!state.grounded || state.downed) return 0;
    // 대시는 걷기의 네 배쯤 빨라서 박자를 속도대로 돌리면 다리와 꼬리의 물결이 한 프레임에 크게 넘어간다(tests/motion.test.ts).
    // 대시하는 동안은 몸이 미끄러지듯 나아가고 박자는 최고 걷기 속도의 빠르기로 돈다.
    const speed = Math.min(Math.abs(state.velocity.x), state.dashing ? move.maxSpeed : Infinity);
    const fast = clamp(speed / Math.max(move.maxSpeed, 1e-3), 0, 1);
    const duty = legs.dutySlow + (legs.dutyFast - legs.dutySlow) * fast;
    if (speed > 0.15) this.gait = (this.gait + ((duty * speed) / (2 * Math.max(legs.stride, 1e-3))) * dt) % 1;
    return fast;
  }
}

/** 자세 안의 점을 방 좌표로 */
export function onPose(pose: Pose, local: Point): Point {
  const [cos, sin] = [Math.cos(pose.angle), Math.sin(pose.angle)];
  return { x: pose.x + local.x * cos - local.y * sin, y: pose.y + local.x * sin + local.y * cos };
}

/** 방 좌표의 점을 자세 안의 점으로 */
export function toPoseLocal(pose: Pose, point: Point): Point {
  const [cos, sin] = [Math.cos(pose.angle), Math.sin(pose.angle)];
  const [dx, dy] = [point.x - pose.x, point.y - pose.y];
  return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
}

/** 두 스텝의 자세 사이를 잇는다. 각도는 추종 값이라 끊기지 않으므로 그대로 잇는다. */
export function lerpLook(from: ToriLook, to: ToriLook, t: number): ToriLook {
  const mix = (a: number, b: number): number => a + (b - a) * t;
  const pose = (a: Pose, b: Pose): Pose => ({ x: mix(a.x, b.x), y: mix(a.y, b.y), angle: mix(a.angle, b.angle) });
  const tail = to.tail.map((p, i) => {
    const q = from.tail[i] ?? p;
    return { x: mix(q.x, p.x), y: mix(q.y, p.y) };
  });
  // 박자는 1에서 0으로 넘어가므로 짧은 쪽으로 잇는다
  let step = to.gait - from.gait;
  if (step > 0.5) step -= 1;
  if (step < -0.5) step += 1;
  const gait = (((from.gait + step * t) % 1) + 1) % 1;
  return { torso: pose(from.torso, to.torso), head: pose(from.head, to.head), arch: mix(from.arch, to.arch), turn: mix(from.turn, to.turn), gait, tail };
}
