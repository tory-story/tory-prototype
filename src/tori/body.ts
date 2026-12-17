import RAPIER from '@dimforge/rapier2d-compat';
import type { Abilities } from '../config/abilities';
import { DEG, FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { BARE } from '../config/weapons';
import type { WeaponStats } from '../config/weapons';
import { collisionGroups, ghostGroups, Group, groundProbeGroups } from '../physics/groups';
import { canDropThrough, oneWayFilter, restOnOneWay, setDropThrough, skipOneWay } from '../physics/world';
import type { PhysicsWorld } from '../physics/world';
import type { Point, Surface } from '../rooms/rooms';
import type { InputState } from '../sim/inputState';
import { clamp } from './follow';
import { TailGrab } from './grab';
import type { Grabbable } from './grab';
import { onSpine, spineAngle, torsoMid } from './look';
import { Locomotion } from './motion';
import { lerpLook, PoseRig, toPoseLocal } from './pose';
import type { ToriLook } from './pose';
import type { Tail, TailCommand } from './tail';

/** 디버그 그리기용 레이캐스트 한 줄 */
export interface ProbeLine {
  from: Point;
  to: Point;
  hit: boolean;
}

interface GroundHit extends Point {
  /** 몸통 중심에서 레이캐스트를 쏜 자리까지(가로) */
  offset: number;
  collider: RAPIER.Collider;
}

/** 토리가 방에 대해 아는 것 */
export interface Surroundings {
  surfaceOf(collider: RAPIER.Collider): Surface;
  grabbables: readonly Grabbable[];
}

const DOWN = { x: 0, y: 1 };
/** 캐릭터 컨트롤러가 지형과 띄워 두는 틈(m). 이만큼 콜라이더 아래를 줄여 몸통 높이가 그대로 되게 한다. */
const SKIN = 0.01;
/** 판정 상자의 모서리 둥글기(m). 턱 모서리에 걸리지 않고 미끄러진다. */
const ROUND = 0.05;
/** 턱 윗면의 높이를 잴 때 판정 상자를 앞으로 옮겨 보는 거리(m). 둥근 모서리가 아니라 평평한 바닥이 턱 위에 오게 한다. */
const STEP_PROBE = ROUND + 0.03;
/** 돌아갈 자리 아래의 바닥을 찾는 거리(m) */
const LANDING_REACH = 12;
/** 머리 앞이 벽이나 상대에 닿아 몸을 물리는 빠르기의 상한(m/s). 한 스텝에 튀지 않게 한다. */
const HEAD_BACKOFF_SPEED = 2;

/**
 * 토리의 몸(PLAN 7.2). 캐릭터의 움직임은 물리로 만들지 않는다(PLAN 2.9, CLAUDE.md 4번).
 * 몸은 키네마틱 바디 하나이고, 이동 규칙(motion.ts)이 정한 만큼 옮기되 지형, 닫히는 벽, 물건, 상대와 부딪히는 판정은
 * Rapier의 KinematicCharacterController가 한다(턱 오르기, 경사, 바닥에 붙기). 회전은 없다.
 * 그려지는 몸통, 머리, 꼬리는 자세(pose.ts)가 몸의 상태를 부드럽게 따라가며 만든다. 몸에 붙은 감지 영역 둘(몸통과 머리)은
 * 그려지는 자리를 따라가고, 결투에서 상대의 공격이 닿았는지를 본다.
 * 물리도 화면처럼 y가 아래로 커진다. 그래서 양의 각도는 화면에서 시계 방향이고, 위쪽 속도는 음수다.
 */
export class Tori {
  /** 몸의 키네마틱 바디. 자리는 몸통 가운데이고 돌지 않는다. */
  readonly torso: RAPIER.RigidBody;
  readonly grab = new TailGrab();
  motion: Locomotion;
  rig: PoseRig;
  /** 능력표의 balance. 1보다 작으면 기울기를 늦게 따라가 휘청인다. */
  balance = 1;
  /** 능력표의 canGrab */
  canGrab = true;
  /** 발밑 경사(라디안). 오른쪽이 낮으면 양수다. */
  slope = 0;
  surface: Surface = 'normal';
  probeLines: ProbeLine[] = [];
  /** 결투에서 쓰러져 있는지. 스스로 움직이지 않고 배를 위로 한 채 눕는다(PLAN 7.6). 방을 다시 만들면 풀린다. */
  downed = false;
  /** 대본 사건의 구조물이나 #2의 바위에 깔려 있는지(PLAN 7.8, 2.2). downed와 함께 켜지고, 배를 아래로 한 채 밑에 붙잡힌다. */
  pinned = false;
  /** 대시가 열렸는지(PLAN 2.7). 회귀 횟수가 dash.unlockRewinds 이상이면 Simulation이 켠다. 꺼져 있으면 대시 입력은 아무 일도 하지 않는다. */
  canDash = false;
  /** 꼬리 끝에 단 무기의 값(PLAN 2.4). Simulation이 상태의 weapon을 보고 스텝마다 맞춘다. 타격 판정과 공격 동작의 빠르기가 읽는다. */
  weapon: WeaponStats = { ...BARE, id: null };
  /**
   * 결투 상대를 지나가는 중인지(PLAN 2.7, 10절 묶음 파). dash.passFoes가 켜져 있으면 대시하는 동안, 그리고 대시가 끝났는데 아직 상대와
   * 겹쳐 있는 동안 켜진다. 켜져 있으면 몸이 상대와 부딪히지 않고 상대의 공격에도 맞지 않는다(sim/duel.ts).
   */
  ghost = false;

  private readonly config: GameConfig;
  /** 꼬리에 붙인 구간 수 */
  private readonly sections: number;
  private readonly world: RAPIER.World;
  private readonly surroundings: Surroundings;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly moveCollider: RAPIER.Collider;
  private readonly bodySensor: RAPIER.Collider;
  private readonly headSensor: RAPIER.Collider;
  /** 몸의 자리. 바디는 물리 스텝에서야 옮겨지므로 따로 들고 있는다. */
  private at: Point;
  /** 몸통 가운데 아래 바닥의 y */
  private groundY: number | null = null;
  /** 버둥거릴 때 꼬리를 흔드는 남은 시간과 방향 */
  private flail = 0;
  private flailSide = 1;
  /** 쓰러질 때 몸이 도는 쪽 */
  private downSide = 1;
  /** 이번 스텝에 밀려난 쪽(knockback). 밀려나지 않았으면 null이다. Simulation이 스텝마다 비우고, 맞은 토리가 젖혀질 쪽을 정할 때 본다 */
  pushedTo: 1 | -1 | null = null;
  /** 깔린 몸을 붙잡아 두는 x */
  private pinX = 0;
  private time = 0;
  /** 아래로 지나가는 중인 한쪽 발판과 남은 시간(초). 방을 바꿔도 지난 월드의 것을 풀도록 월드를 같이 적는다(2026-12-17 연출 담당) */
  private dropping: { world: RAPIER.World; handle: number; left: number } | null = null;
  /** 물리 스텝이 한 번 돌아 지형이 질의에 잡히는지 */
  private primed = false;
  private looks: { previous: ToriLook; current: ToriLook };

  /** sections는 꼬리에 붙일 구간 수(남은 구간)이고, facing은 처음 보는 쪽(오른쪽 1, 왼쪽 -1)이다 */
  constructor(
    physics: PhysicsWorld,
    config: GameConfig,
    spawn: Point,
    surroundings: Surroundings,
    sections = config.tail.sections,
    facing: 1 | -1 = 1,
  ) {
    this.config = config;
    this.sections = sections;
    this.world = physics.raw;
    this.surroundings = surroundings;
    this.motion = new Locomotion(config);
    this.motion.facing = facing;

    // 처음 자리 바로 아래에 바닥이 있으면 그 위에 세운다. 방을 다시 만들 때 떨어지며 시작하지 않게 한다.
    const under = this.floorBeforeFirstStep(spawn.x, spawn.y - 0.1, 1.5);
    const floor = under === null ? null : restOnOneWay(this.world, spawn.x, under, this.footReach);
    this.at = floor === null ? { ...spawn } : { x: spawn.x, y: floor - this.standDistance };
    this.motion.grounded = floor !== null;
    this.groundY = floor;

    this.torso = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.at.x, this.at.y));
    const { torso, head } = config;
    const bottom = this.standDistance - SKIN;
    const top = torso.thickness / 2;
    const halfHeight = (bottom + top) / 2;
    const halfWidth = Math.max(torso.footprint / 2, ROUND * 2);
    this.moveCollider = this.world.createCollider(
      RAPIER.ColliderDesc.roundCuboid(halfWidth - ROUND, Math.max(halfHeight - ROUND, 0.01), ROUND)
        .setTranslation(0, (bottom - top) / 2)
        .setFriction(0)
        .setCollisionGroups(collisionGroups('Body')),
      this.torso,
    );
    const radius = torso.thickness / 2;
    this.bodySensor = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(Math.max(0.01, torso.length / 2 - radius), radius)
        .setRotation(Math.PI / 2)
        .setSensor(true)
        .setCollisionGroups(collisionGroups('Body')),
      this.torso,
    );
    this.headSensor = this.world.createCollider(
      RAPIER.ColliderDesc.ball(head.radius).setSensor(true).setCollisionGroups(collisionGroups('Body')),
      this.torso,
    );

    this.controller = this.world.createCharacterController(SKIN);
    this.controller.setUp({ x: 0, y: -1 });
    this.controller.setSlideEnabled(true);
    // 컨트롤러가 주는 충격량은 막힌 이동에 비례해, 막혀서 속도를 줄이면 무거운 물건을 밀지 못한다. 미는 힘은 blocked가 준다.
    this.controller.setApplyImpulsesToDynamicBodies(false);
    this.applyConfig();

    physics.track(this.torso);
    this.rig = new PoseRig(config, this.at, this.motion.facing, sections, floor);
    this.placeSensors();
    const look = this.rig.look();
    this.looks = { previous: look, current: look };
  }

  get tail(): Tail {
    return this.rig.tail;
  }

  /** 바라보는 쪽. 오른쪽 1, 왼쪽 -1 */
  get facing(): 1 | -1 {
    return this.motion.facing;
  }

  /** 방향 전환의 진행. -1(왼쪽)과 1(오른쪽) 사이를 move.turnSeconds에 걸쳐 움직인다. */
  get turn(): number {
    return this.rig.turn;
  }

  /** 방향 전환이 바뀌는 빠르기(1초에). 돌아서는 중에 휘두르면 공격 동작이 이 빠르기를 이어받는다(moves.ts). */
  get turnRate(): number {
    return this.rig.turnRate;
  }

  get grounded(): boolean {
    return this.motion.grounded;
  }

  /** 대시하는 중인지 */
  get dashing(): boolean {
    return this.motion.dashing;
  }

  /** 몸의 속도(m/s) */
  get velocity(): Point {
    return this.motion.velocity;
  }

  /** 몸의 자리(몸통 가운데) */
  get position(): Point {
    return { ...this.at };
  }

  /** 그려지는 몸통의 기울기(라디안) */
  get tilt(): number {
    return this.rig.torso.angle;
  }

  /** 그려지는 머리의 자세 */
  get headPose(): { x: number; y: number; angle: number } {
    return { ...this.rig.head };
  }

  /** 가지에 매달려 발이 떨어져 있는지 */
  get hanging(): boolean {
    return this.grab.hooked && !this.grounded;
  }

  /** 서 있을 때 몸통 가운데에서 바닥까지 */
  get standDistance(): number {
    return this.config.torso.thickness / 2 + this.config.torso.clearance;
  }

  /** 몸통 가운데에서 판정 상자의 둥근 모서리가 바닥에 닿는 자리까지의 가로 거리. 비탈인 한쪽 발판은 이 자리의 윗면으로 잰다 */
  private get footReach(): number {
    return Math.max(this.config.torso.footprint / 2, ROUND * 2) - ROUND;
  }

  /** 몸통과 머리의 감지 영역. 결투에서 상대의 공격이 여기에 닿으면 맞은 것이다. 꼬리는 넣지 않는다(PLAN 7.6). */
  get colliders(): readonly RAPIER.Collider[] {
    return [this.bodySensor, this.headSensor];
  }

  /** 그릴 자세. alpha는 직전 스텝(0)과 이번 스텝(1) 사이의 자리다. */
  look(alpha = 1): ToriLook {
    return lerpLook(this.looks.previous, this.looks.current, alpha);
  }

  /** 능력표 한 줄에서 이미 자리가 있는 값을 반영한다(PLAN 7.5) */
  applyAbilities({ balance, canGrab }: Abilities): void {
    this.balance = balance;
    this.canGrab = canGrab;
  }

  /** 실행 중에 바뀐 값 가운데 매 스텝 읽지 않는 것을 반영한다 */
  applyConfig(): void {
    const { torso, pose } = this.config;
    const slope = clamp(pose.maxSlopeDeg, 5, 85) * DEG;
    this.controller.setMaxSlopeClimbAngle(slope);
    this.controller.setMinSlopeSlideAngle(slope);
    // 턱 오르기는 stepUp이 직접 하고, 내려갈 때 바닥에 붙는 것은 컨트롤러에 맡긴다
    this.controller.disableAutostep();
    if (torso.stepHeight > 0) this.controller.enableSnapToGround(torso.stepHeight);
    else this.controller.disableSnapToGround();
    this.controller.setCharacterMass(torso.mass);
  }

  /** 방을 지우기 전에 부른다 */
  free(): void {
    this.world.removeCharacterController(this.controller);
  }

  /**
   * 디딘 리프트가 이번 스텝에 dy(m, 아래가 +)만큼 움직였다. 몸을 같은 만큼 옮긴다(sim/lifts.ts). step 뒤, 물리 스텝 전에 부른다.
   * dx는 리프트가 위의 좁은 구멍에 맞추려고 옆으로 옮기는 거리다(LiftData.mouth).
   * 판과 몸이 같은 물리 스텝에 함께 옮겨져, 다음 스텝의 질의에서도 몸이 판 위에 선 채로 있다.
   */
  carry(dy: number, dx = 0): void {
    if (dy === 0 && dx === 0) return;
    this.at = { x: this.at.x + dx, y: this.at.y + dy };
    this.torso.setNextKinematicTranslation(this.at);
    if (this.groundY !== null) this.groundY += dy;
    this.rig.carry(dy, dx);
    this.placeSensors();
    this.looks.current = this.rig.look();
  }

  /**
   * at(몸통 가운데)에 섰을 때의 몸통 가운데. 아래 바닥까지 떨어진 자리다. 디딜 바닥이 없으면 그대로 준다.
   * 돌아갈 자리의 발판이 그사이 사라졌을 수 있어서(보스의 위쪽 발판) 회귀가 먼저 묻는다(sim/recall.ts).
   */
  landing(at: Point): Point {
    const under = this.castDown(at.x, at.y, LANDING_REACH, true);
    const floor = under === null ? null : restOnOneWay(this.world, at.x, under, this.footReach);
    return floor === null ? { ...at } : { x: at.x, y: floor - this.standDistance };
  }

  /**
   * at(몸통 가운데)에 바로 다시 선다(회귀, sim/recall.ts). 몸과 감지 영역은 그대로 쓰고 자리, 보는 쪽, 속도, 자세, 꼬리만 막 선 것으로 맞춘다.
   * 몸을 새로 만들지 않는 것은 물리 세계가 옛 몸을 계속 좇다가 멈추기 때문이다. 상대와 겹친 자리면 빠져나올 때까지 지나가게 둔다(updateGhost).
   * 콜라이더는 다음 물리 스텝에야 따라오므로, 방을 만든 직후처럼 첫 스텝은 움직이지 않는다(primed).
   */
  warp(at: Point, facing: 1 | -1): void {
    this.downed = false;
    this.pinned = false;
    this.flail = 0;
    this.slope = 0;
    this.motion = new Locomotion(this.config);
    this.motion.facing = facing;
    const under = this.castDown(at.x, at.y, this.standDistance + this.config.torso.probeReach, true);
    const floor = under === null ? null : restOnOneWay(this.world, at.x, under, this.footReach);
    this.at = floor === null ? { ...at } : { x: at.x, y: floor - this.standDistance };
    this.motion.grounded = floor !== null;
    this.groundY = floor;
    this.torso.setTranslation(this.at, true);
    this.torso.setNextKinematicTranslation(this.at);
    this.primed = false;
    this.ghost = this.config.dash.passFoes;
    this.moveCollider.setCollisionGroups(this.ghost ? ghostGroups() : collisionGroups('Body'));
    this.rig = new PoseRig(this.config, this.at, facing, this.sections, floor);
    this.placeSensors();
    const look = this.rig.look();
    this.looks = { previous: look, current: look };
  }

  /** 맞아서 밀려난다. 몸 전체를 적어도 speed로 direction 쪽으로, lift로 위로 움직이게 한다. */
  knockback(direction: number, speed: number, lift: number): void {
    this.pushedTo = direction >= 0 ? 1 : -1;
    this.motion.push(direction, speed, lift);
  }

  /** 결투에서 쓰러진다. direction은 밀려난 쪽이고, 그쪽으로 몸이 돌아 배가 위로 간다. */
  knockDown(direction: number): void {
    this.downed = true;
    this.downSide = direction >= 0 ? 1 : -1;
  }

  /** 대본 사건의 구조물에 깔린다(PLAN 7.8). 뒤집히지 않고 배를 아래로 한 채 x 자리에 붙잡힌다. */
  pinDown(x: number): void {
    this.downed = true;
    this.pinned = true;
    this.pinX = x;
  }

  /**
   * 버둥거린다. 몸을 side 쪽으로 조금 비틀고 꼬리를 흔든다. 입력마다 눈에 보이게 반응한다(PLAN 7.6).
   * 쓰러졌을 때와 깔렸을 때 부른다(sim/duel.ts, sim/hazards.ts).
   */
  struggle(side: number): void {
    const { duel } = this.config;
    this.rig.twist(side, duel.struggleTwistDeg);
    this.flail = duel.struggleWiggleSeconds;
    this.flailSide = side;
  }

  /** 물리 스텝 직전에 한 번 부른다 */
  step(input: InputState, command: TailCommand): void {
    const dt = FIXED_DT;
    this.time += dt;
    if (this.dropping) {
      this.dropping.left -= dt;
      if (this.dropping.left <= 0) {
        setDropThrough(this.dropping.world, this.dropping.handle, false);
        this.dropping = null;
      }
    }
    this.readGround(this.probeGround());

    let desired: Point;
    if (this.downed) {
      desired = this.motion.planIdle(dt);
      if (this.pinned) {
        const { pinSeconds } = this.config.scripted;
        desired.x = (this.pinX - this.at.x) * Math.min(1, dt / Math.max(pinSeconds, dt));
        this.motion.velocity.x = 0;
      }
    } else {
      // 공격 동작 중에는 이동을 조금만 받고, 칠 쪽의 반대로는 걷지도 돌아서지도 않는다. 동작이 정한 순간에 칠 쪽으로 내민다.
      // 대시는 막지 않은 이동 키(dashX)를 따른다. 막은 값을 주었더니 뒤를 누르고 대시해도 보던 쪽, 곧 상대 쪽으로 2.4m 나갔다(2026-12-15).
      const attack = command.body;
      let moveX = input.moveX;
      if (attack) {
        moveX = moveX * attack.side < 0 ? 0 : moveX * attack.steer;
        // 대시하는 동안에는 내밀지 않는다. 뒤로 가는 몸을 한 스텝 앞으로 민다
        if (attack.push > 0 && !this.motion.dashing) this.motion.push(attack.side, attack.push, 0);
      }
      const dash = this.canDash && input.pressed.dash;
      // 아래 방향키와 점프를 함께 누르면 뛰지 않고 딛고 선 한쪽 발판 아래로 내려간다(2026-12-17 연출 담당). 못 내려가는 발판이면 그냥 뛴다
      const jump = input.pressed.jump && !(input.down === true && this.motion.grounded && this.startDrop());
      desired = this.motion.plan({ moveX, jump, dash, dashX: input.moveX }, this.surface, dt);
      this.updateGhost();
      this.keepHeadClear(desired, dt);
    }

    const primed = this.primed;
    const moved = this.moveBody(desired);
    let { blockedX, blockedUp } = this.blocked(desired);
    let touching = primed ? this.controller.computedGrounded() : this.motion.grounded;
    if (blockedX && this.motion.grounded && !this.downed) {
      const step = this.stepUp(moved, Math.sign(desired.x));
      if (step) {
        moved.x += step.x;
        moved.y += step.y;
        blockedX = false;
        blockedUp = false;
        touching = true;
      }
    }
    this.motion.settle(moved, touching, blockedX, blockedUp, dt);
    this.at = { x: this.at.x + moved.x, y: this.at.y + moved.y };
    this.torso.setNextKinematicTranslation(this.at);
    if (this.motion.grounded && primed) this.groundY = this.castDown(this.at.x, this.at.y, this.standDistance + this.config.torso.probeReach, true, this.standable);

    this.rig.step(dt, this.bodyState(), this.downed ? this.limp() : command, (x, y, max) => this.castDown(x, y, max, false));
    this.placeSensors();
    this.looks = { previous: this.looks.current, current: this.rig.look() };
  }

  // ---- 이동 ----

  /** 몸이 막히는 것을 재는 질의의 충돌 그룹. 상대를 지나가는 동안(ghost)은 결투 상대를 빼고 잰다. */
  private solidGroups(mask: number): number {
    return ((Group.Body << 16) | mask | (this.ghost ? 0 : Group.Enemy)) >>> 0;
  }

  /**
   * 대시하는 동안 상대를 지나가게 한다(dash.passFoes). 대시가 끝나도 상대와 겹쳐 있으면 빠져나올 때까지 지나가는 채로 둔다.
   * 판정 상자의 충돌 그룹에서 상대를 빼야 상대(물리 상자)도 토리에 막히지 않고 제 길을 간다.
   */
  private updateGhost(): void {
    // 막 옮긴 스텝에는 판정 상자가 아직 예전 자리에 있다(warp). 다음 스텝에 잰다
    const ghost = this.config.dash.passFoes && (this.motion.dashing || (this.ghost && (!this.primed || this.insideFoe())));
    if (ghost === this.ghost) return;
    this.ghost = ghost;
    this.moveCollider.setCollisionGroups(ghost ? ghostGroups() : collisionGroups('Body'));
  }

  /** 판정 상자가 결투 상대와 겹쳐 있는지 */
  private insideFoe(): boolean {
    const filter = ((Group.Body << 16) | Group.Enemy) >>> 0;
    const at = this.moveCollider.translation();
    return this.world.intersectionWithShape(at, this.moveCollider.rotation(), this.moveCollider.shape, undefined, filter, this.moveCollider) !== null;
  }

  /**
   * 지금 디딜 수 있는 한쪽 발판만 남기는 거르개. 한쪽 발판은 발이 윗면 위에 있을 때만 막는다. 밑에서 뛰어오르거나 옆에서 걸어 들어오면
   * 지나간다(TerrainData.oneWay). 몸이 막히는 것과 그림이 재는 바닥이 같은 것을 써야, 승강기에 실려 바닥의 뚜껑을 지나는 동안 그림만
   * 뚜껑 위로 먼저 튀어 오르지 않는다(known-issues 208번).
   */
  get standable(): ReturnType<typeof oneWayFilter> {
    return oneWayFilter(this.world, { x: this.at.x, y: this.at.y + this.standDistance }, this.footReach);
  }

  /** 발 밑의 한쪽 발판을 잠시 지나가게 한다. 발 밑이 한쪽 발판이 아니거나 내려가지 못하는 발판(TerrainData.noDrop)이면 false다 */
  private startDrop(): boolean {
    const { x, y } = this.at;
    const reach = this.standDistance + this.config.torso.probeReach;
    const hit = this.world.castRay(new RAPIER.Ray({ x, y }, DOWN), reach, true, undefined, groundProbeGroups(), undefined, undefined, this.standable);
    if (!hit || !canDropThrough(this.world, hit.collider.handle)) return false;
    if (this.dropping) setDropThrough(this.dropping.world, this.dropping.handle, false);
    setDropThrough(this.world, hit.collider.handle, true);
    this.dropping = { world: this.world, handle: hit.collider.handle, left: this.config.torso.dropSeconds };
    return true;
  }

  private moveBody(desired: Point): Point {
    // 방을 만든 뒤 첫 스텝에는 아직 지형이 질의에 잡히지 않는다(물리 스텝이 한 번 돌아야 한다). 그 스텝은 움직이지 않는다.
    if (!this.primed) {
      this.primed = true;
      return { x: 0, y: 0 };
    }
    const groups = this.solidGroups(Group.Terrain | Group.Prop);
    this.controller.computeColliderMovement(this.moveCollider, desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups, this.standable);
    const { x, y } = this.controller.computedMovement();
    return { x, y };
  }

  /**
   * 낮은 턱(torso.stepHeight 이하)에 막혔으면 그 위로 올라선다. 올라서는 만큼의 이동을 주고, 오를 수 없으면 null이다.
   * 캐릭터 컨트롤러의 autostep은 벽면에 offset만큼 붙은 채로 위를 재서, 위로 쓸고 올라가는 것도 부딪힘으로 잡아 오르지 못했다.
   * 그래서 같은 판정 상자로 직접 잰다. 위가 비었는지, 올라선 높이에서 앞이 비었는지, 턱 윗면이 어디인지 순서다.
   * 몸이 한 번에 올라가는 것은 보이는 몸통이 받아 두었다가 부드럽게 따라간다(pose.ts의 lift).
   */
  private stepUp(moved: Point, direction: number): Point | null {
    const height = this.config.torso.stepHeight;
    if (height <= 0 || direction === 0) return null;
    const shape = this.moveCollider.shape;
    const rotation = this.moveCollider.rotation();
    const now = this.moveCollider.translation();
    const at = { x: now.x + moved.x, y: now.y + moved.y };
    const raise = height + SKIN;
    const flags = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS | RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC;
    const groups = this.solidGroups(Group.Terrain | Group.Prop);
    // 발보다 위에 윗면이 있는 한쪽 발판은 옆에서 지나가므로 턱으로 보지 않는다
    const platforms = oneWayFilter(this.world, { x: at.x, y: at.y + this.standDistance }, this.footReach);
    const free = (point: Point): boolean =>
      this.world.intersectionWithShape(point, rotation, shape, flags, groups, this.moveCollider, undefined, platforms) === null;
    const up = { x: at.x, y: at.y - raise };
    const ahead = { x: up.x + direction * STEP_PROBE, y: up.y };
    if (!free(up) || !free(ahead)) return null;
    const hit = this.world.castShape(ahead, rotation, DOWN, shape, 0, raise, true, flags, groups, this.moveCollider, undefined, platforms);
    if (!hit) return null;
    const rise = raise - hit.time_of_impact - SKIN;
    if (rise <= 0.001) return null;
    // 가로로는 옮기지 않는다. 다음 스텝에 컨트롤러가 턱 모서리 위로 지나간다.
    return { x: 0, y: -rise };
  }

  /**
   * 이번 이동에서 벽(가는 쪽을 막는 면)이나 천장에 부딪혔는지. 바닥에 닿은 것은 치지 않는다.
   * 가는 쪽을 막은 것이 움직이는 물체(물건, 상대)면 다리 힘(torso.mass × move.accel)으로 민다. 예전 물리 몸이 밀던 힘과 같다.
   * 무거운 물건은 마찰을 겨우 넘겨 천천히 밀리고, 토리는 밀리는 빠르기로 따라간다.
   */
  private blocked(desired: Point): { blockedX: boolean; blockedUp: boolean } {
    let blockedX = false;
    let blockedUp = false;
    const pushed = new Set<number>();
    const count = this.primed ? this.controller.numComputedCollisions() : 0;
    for (let i = 0; i < count; i += 1) {
      const hit = this.controller.computedCollision(i);
      if (!hit) continue;
      // normal1은 부딪힌 면이 토리 쪽으로 향하는 방향이다(y는 아래가 양수)
      const { x, y } = hit.normal1;
      if (y > 0.7) blockedUp = true;
      if (Math.abs(x) <= 0.7 || x * desired.x >= 0) continue;
      blockedX = true;
      const body = hit.collider?.parent();
      if (!body || !body.isDynamic() || pushed.has(body.handle)) continue;
      pushed.add(body.handle);
      const { torso, move } = this.config;
      body.applyImpulse({ x: Math.sign(desired.x) * torso.mass * move.accel * FIXED_DT, y: 0 }, true);
    }
    return { blockedX, blockedUp };
  }

  /**
   * 머리 앞이 벽이나 상대에 들어가지 않게 한다. 판정 상자는 발 디딘 폭만 덮으므로, 머리 높이에서 앞을 재서
   * 주둥이(head.reach)가 닿을 만큼만 나아간다. 돌아서는 동안에는 머리가 넘어온 만큼만 잰다.
   * 물건은 재지 않는다(몸으로 밀고, 디디고 올라선다).
   */
  private keepHeadClear(desired: Point, dt: number): void {
    const { head } = this.config;
    const facing = this.facing;
    const reach = head.reach * clamp(this.turn * facing, 0, 1);
    if (reach <= 0) return;
    const from = { x: this.at.x, y: this.at.y - head.neckY - head.up };
    const ahead = Math.max(0, desired.x * facing);
    const groups = this.solidGroups(Group.Terrain);
    const hit = this.world.castRay(
      new RAPIER.Ray(from, { x: facing, y: 0 }),
      reach + ahead,
      true,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      groups,
      undefined,
      undefined,
      skipOneWay(this.world),
    );
    if (!hit) return;
    const allowed = Math.max(hit.timeOfImpact - reach, -HEAD_BACKOFF_SPEED * dt);
    if (allowed >= desired.x * facing) return;
    desired.x = allowed * facing;
    this.motion.velocity.x = desired.x / dt;
  }

  private bodyState() {
    const { motion } = this;
    return {
      position: this.at,
      velocity: motion.velocity,
      accelX: motion.accelX,
      feltSpeed: motion.feltSpeed,
      facing: motion.facing,
      grounded: motion.grounded,
      groundY: this.groundY,
      slope: this.slope,
      landingSpeed: motion.landingSpeed,
      downed: this.downed,
      pinned: this.pinned,
      downSide: this.downSide,
      balance: this.balance,
      dashing: motion.dashing,
    };
  }

  /**
   * 쓰러져 있을 때의 꼬리. 무게를 버티지 않고 늘어지며(쉬는 자세의 밑동만 남기고 펴진다),
   * 버둥거리면 잠깐 흔든다.
   */
  private limp(): TailCommand {
    const bend = this.wiggle();
    const rest = this.tail.restPose(this.turn);
    return { pose: rest.map((angle, i) => (i === 0 ? angle : 0) + bend), strength: 1, grab: false, idle: false };
  }

  /** 버둥거릴 때 꼬리 관절마다 얹는 각(라디안). 한 번 버둥거리면 struggleWiggleSeconds 동안 한쪽으로 휘었다 돌아온다. */
  private wiggle(): number {
    this.flail = Math.max(0, this.flail - FIXED_DT);
    const { duel } = this.config;
    const span = Math.max(duel.struggleWiggleSeconds, FIXED_DT);
    const wave = this.flail > 0 ? Math.sin((Math.PI * this.flail) / span) : 0;
    return this.flailSide * duel.struggleWiggleDeg * DEG * wave;
  }

  /**
   * 감지 영역을 그려지는 몸통과 머리 자리에 둔다. 몸통 캡슐은 몸 가운데가 아니라 어깨와 엉덩이의 가운데(torsoMid)에 놓는다.
   * 걷기 프레임의 몸 가운데(frames.centerX)는 뒷다리 바로 앞이라, 몸통이 그보다 앞에 있다(2026-12-02).
   */
  private placeSensors(): void {
    const body = { x: this.at.x, y: this.at.y, angle: 0 };
    const { torso, arch, turn } = this.rig;
    const mid = torsoMid(this.config);
    const angle = spineAngle(torso, arch, turn, mid);
    this.bodySensor.setTranslationWrtParent(toPoseLocal(body, onSpine(torso, arch, turn, { x: mid, y: 0 })));
    this.bodySensor.setRotationWrtParent(Math.PI / 2 + angle);
    this.headSensor.setTranslationWrtParent(toPoseLocal(body, this.rig.head));
  }

  // ---- 바닥 ----

  /** 몸통 가운데와 그 앞뒤에서 아래로 쏜다. 화면 왼쪽 것이 먼저 오게 돌려준다. */
  private probeGround(): GroundHit[] {
    const { probeSpread, probeReach } = this.config.torso;
    const length = this.standDistance + probeReach;
    const groups = groundProbeGroups();
    const platforms = this.standable;
    const hits: GroundHit[] = [];
    this.probeLines = [];
    for (const offset of [-probeSpread, 0, probeSpread]) {
      const from = { x: this.at.x + offset, y: this.at.y };
      const hit = this.world.castRay(new RAPIER.Ray(from, DOWN), length, true, undefined, groups, undefined, undefined, platforms);
      const distance = hit?.timeOfImpact ?? length;
      this.probeLines.push({ from, to: { x: from.x, y: from.y + distance }, hit: hit !== null });
      if (hit) hits.push({ x: from.x, y: from.y + distance, offset, collider: hit.collider });
    }
    return hits.sort((a, b) => a.x - b.x);
  }

  private readGround(hits: GroundHit[]): void {
    const { maxSlopeDeg, slopeSmoothSeconds } = this.config.pose;
    let slope = 0;
    if (hits.length >= 2 && this.motion.grounded) {
      const [left, right] = [hits[0], hits[hits.length - 1]];
      const measured = Math.atan2(right.y - left.y, right.x - left.x);
      if (Math.abs(measured) <= maxSlopeDeg * DEG) slope = measured;
    }
    // 계단에서 앞뒤 레이캐스트가 모서리를 걸쳐 재면 값이 튀므로 고른다
    this.slope += (slope - this.slope) * (1 - Math.exp(-FIXED_DT / Math.max(slopeSmoothSeconds, 1e-3)));
    const under = hits.find((hit) => hit.offset === 0) ?? hits[0];
    if (under) this.surface = this.surroundings.surfaceOf(under.collider);
  }

  /**
   * 방을 만든 직후의 바닥 찾기. 월드의 질의는 물리 스텝이 한 번 돌아야 새 콜라이더를 잡으므로, 지형과 물건의 콜라이더마다 직접 쏜다.
   */
  private floorBeforeFirstStep(x: number, y: number, maxDistance: number): number | null {
    const ray = new RAPIER.Ray({ x, y }, DOWN);
    let best = Infinity;
    this.world.forEachCollider((collider) => {
      if (((collider.collisionGroups() >>> 16) & (Group.Terrain | Group.Prop)) === 0) return;
      const toi = collider.castRay(ray, maxDistance, true);
      if (toi >= 0) best = Math.min(best, toi);
    });
    return Number.isFinite(best) ? y + best : null;
  }

  /**
   * (x, y)에서 아래로 maxDistance까지 디딜 바닥을 찾아 그 y를 준다. solid가 false면 지형 안에서 쏜 빛은 바깥 면까지 지나간다.
   * 한쪽 발판은 쏘는 자리보다 낮은 것만 본다. 선 몸의 바닥을 찾을 때는 platforms에 standable을 준다.
   */
  private castDown(x: number, y: number, maxDistance: number, solid: boolean, platforms = oneWayFilter(this.world, { x, y })): number | null {
    const hit = this.world.castRay(new RAPIER.Ray({ x, y }, DOWN), maxDistance, solid, undefined, groundProbeGroups(), undefined, undefined, platforms);
    return hit ? y + hit.timeOfImpact : null;
  }
}
