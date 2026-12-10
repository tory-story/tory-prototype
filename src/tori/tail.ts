import RAPIER from '@dimforge/rapier2d-compat';
import { DEG, FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { collisionGroups } from '../physics/groups';
import type { PhysicsWorld } from '../physics/world';
import type { Point } from '../rooms/rooms';
import { clamp, Follow, nearAngle, softLimit } from './follow';
import type { Grabbable } from './grab';
import type { BodyMove } from './moves';
import { firstLinkIndex, tailWidth } from './look';
import { linkCount, sectionOfLink } from './sections';

/**
 * 꼬리 마디 하나. 살아 있는 꼬리는 물리 바디가 아니라 자세(관절 각)로 움직인다.
 * 각도는 화면처럼 시계 방향이 양수이고, 각도 θ인 마디는 (sin θ, -cos θ) 쪽으로 뻗는다. 0이면 위를, -90도면 왼쪽을 본다.
 */
export interface TailLink {
  /** 밑동은 0, 자를 수 있는 구간은 몸에서 가까운 쪽부터 1, 2, 3 */
  readonly section: number;
  /** 바닥에 눕힐 때 쓰는 반지름(그림의 꼬리 굵기의 절반) */
  readonly radius: number;
}

/** 조작 방식(컨트롤러)이 스텝마다 정하는 것. 목표 자세만 다르고 그 뒤는 같다. */
export interface TailCommand {
  /** 관절 목표 각(라디안). 0번은 몸통 기준, 나머지는 앞 마디 기준이다. */
  pose: number[];
  /** 따라가는 빠르기 배율. B 방식이 칠 때 크게 둔다. */
  strength: number;
  /** 잡기 입력을 누르고 있는지 */
  grab: boolean;
  /** 조작 방식이 꼬리를 쉬게 두는지. 쉬면 걸음의 물결과 살랑임을 다 얹고, 무언가를 노리면 tail.loose만큼만 얹는다. */
  idle: boolean;
  /** 꼬리로 칠 수 있는지. 없으면 쉬지 않을 때 친다. B 방식의 공격 동작은 정해 둔 구간에서만 친다(src/config/moves.ts). */
  strike?: boolean;
  /** 입으로 무는 동작인지. 그러면 strike 구간에 꼬리가 아니라 몸 앞의 사각형이 친다(sim/strike.ts의 fangBox). */
  mouth?: boolean;
  /** 공격 동작이 몸에 시키는 것(몸을 돌리고, 낮추고, 휘고, 내민다). 없으면 몸은 평소대로 움직인다. */
  body?: BodyMove;
}

/** 꼬리가 스텝마다 몸에서 받는 것 */
export interface TailDrive {
  /** 밑동 관절의 자리와 그 속도 */
  hip: Point;
  hipVelocity: Point;
  /** 그려지는 몸통의 각도 */
  torsoAngle: number;
  /** 방향 전환의 진행(-1~1) */
  turn: number;
  command: TailCommand;
  /** 걷는 빠르기(0~1, 공중이면 0)와 걸음의 박자(0~1) */
  walk: number;
  gait: number;
  /** (x, y)에서 아래로 바닥을 찾아 그 y를 준다. 없으면 null */
  groundBelow(x: number, y: number, maxDistance: number): number | null;
}

/** 떼어 낸 꼬리 조각의 모양. 잘린 순간의 관절 자리와 마디의 속도다. */
export interface TailPiece {
  links: TailLink[];
  joints: Point[];
  velocities: Point[];
}

/** 바닥을 찾을 때 마디 끝보다 이만큼 위에서 쏜다(m) */
const GROUND_LOOK_UP = 0.6;
/** 그만큼 아래까지 찾는다(m) */
const GROUND_LOOK_DOWN = 1.6;
/** 따라가는 빠르기 배율이 바뀔 때 새 값으로 옮겨 가는 시간(초). 한 스텝에 1배에서 3.5배로 바뀌면 꼬리 끝이 튀었다. */
const STRENGTH_SECONDS = 0.08;
/** 밑동이 몸통에 대해 도는 단단한 한계. 좌우 어느 쪽을 보든 같다(돌아설 때 꼬리를 때려 넘기지 않게) */
const ROOT_HARD_LIMIT = 150 * DEG;

/**
 * 살아 있는 꼬리. 관절 각의 사슬이고, 자리는 밑동에서 차례로 계산한다(PLAN 7.3).
 * 목표 각은 조작 방식이 정하고(TailCommand), 여기서 걸음의 물결, 쉬는 살랑임, 움직이는 몸에 끌리는 뒤따름을 더한다.
 * 관절마다 세계 각을 2차 추종(follow.ts)으로 따라가고, 끝으로 갈수록 느리게(tail.rootHz → tail.tipHz) 따라가서 채찍처럼 뒤따른다.
 * 관절이 꺾이는 한계는 부드럽게 누르고, 바닥 아래로 내려가는 마디는 각을 들어 바닥에 눕힌다.
 * 물리 바디는 없다. 잘라 낸 조각만 SeveredTail이 Rapier 바디로 만든다(캐릭터가 아니므로).
 */
export class Tail {
  /** 디버그 그리기용. 조작 방식이 준 목표 자세(관절 제한으로 자른 것)다. */
  targetPose: number[] = [];
  private readonly config: GameConfig;
  private readonly chain: TailLink[];
  /** 마디마다 세계 각을 따라가는 추종 */
  private readonly follows: Follow[];
  /** 그리는 세계 각(제한과 바닥을 반영한 것) */
  private angles: number[];
  /** 관절 자리. 밑동 관절부터 마디마다 먼 끝까지(마디 수 + 1개) */
  private points: Point[];
  private previous: Point[];
  private torsoAngle: number;
  /** 마디마다 바닥에 눕힐 때 마지막으로 고른 쪽(1이면 오른쪽, -1이면 왼쪽). 곧게 아래를 볼 때 쪽이 뒤집히지 않게 한다. */
  private readonly liftSide: number[] = [];
  private time = 0;
  /** 걸음 물결을 얼마나 얹을지(0~1). 뛰거나 멈추거나 무언가를 노리면 부드럽게 줄어든다. */
  private readonly waveLevel = new Follow();
  /** 걸음 물결의 위상(라디안). 걸음 박자가 움직인 만큼 쌓는다. */
  private wavePhase = 0;
  private lastGait: number | null = null;
  /** 지난 스텝에 얹은 물결(관절마다 세계 각) */
  private lastWave: number[] = [];
  /** 따라가는 빠르기 배율. 조작 방식이 준 값으로 STRENGTH_SECONDS에 걸쳐 옮겨 가서, 공격을 시작할 때 꼬리 끝이 튀지 않는다. */
  private strength = 1;

  /** sections는 밑동 뒤에 붙일 구간 수(남은 구간)다. 처음에는 쉬는 자세로 놓인다. */
  constructor(config: GameConfig, sections: number, hip: Point, torsoAngle: number, turn: number) {
    this.config = config;
    const { tail } = config;
    this.chain = Array.from({ length: linkCount(tail, sections) }, (_, i) => ({
      section: sectionOfLink(tail, i),
      radius: tailWidth(config, i + 0.5, true) / 2,
    }));
    this.torsoAngle = torsoAngle;
    const rest = this.restPose(turn);
    let angle = torsoAngle;
    this.angles = rest.map((relative) => (angle += relative));
    this.follows = this.angles.map((value) => new Follow(value));
    this.points = this.place(hip, this.angles);
    this.previous = this.points.map((p) => ({ ...p }));
  }

  /** 밑동부터 끝까지의 마디 */
  get links(): readonly TailLink[] {
    return this.chain;
  }

  /** 관절 자리. 밑동 관절부터 마디마다 먼 끝까지(마디 수 + 1개) */
  get joints(): readonly Point[] {
    return this.points;
  }

  /** 한 스텝 앞의 관절 자리(joints와 같은 순서). 자른 뒤에는 남은 관절만 있다 */
  get previousJoints(): readonly Point[] {
    return this.previous;
  }

  /** 마디마다의 세계 각 */
  get worldAngles(): readonly number[] {
    return this.angles;
  }

  /** 붙어 있는 구간 수. 밑동만 남으면 0이다. */
  get sectionCount(): number {
    return this.tipLink.section;
  }

  get tipLink(): TailLink {
    return this.chain[this.chain.length - 1];
  }

  /** 끝 구간이 붙은 관절의 자리. 자를 구간이 없으면 null이다. */
  get cutPoint(): Point | null {
    const first = this.firstOfTipSection();
    return first === null ? null : { ...this.points[first] };
  }

  get length(): number {
    return this.chain.length * this.config.tail.linkLength;
  }

  /** 꼬리 끝의 자리 */
  get tip(): Point {
    return { ...this.points[this.points.length - 1] };
  }

  /** 밑동 관절의 자리 */
  get hip(): Point {
    return { ...this.points[0] };
  }

  /** 마디 가운데의 이번 스텝 속도(m/s). 타격 판정이 쓴다. */
  velocityOf(index: number): Point {
    const [a, b] = [this.points[index], this.points[index + 1]];
    const [c, d] = [this.previous[index] ?? a, this.previous[index + 1] ?? b];
    return { x: ((a.x + b.x - c.x - d.x) / 2) / FIXED_DT, y: ((a.y + b.y - c.y - d.y) / 2) / FIXED_DT };
  }

  /** 지금 관절 각. 0번은 몸통 기준이고 나머지는 앞 마디 기준이다. */
  jointAngle(index: number): number {
    const parent = index === 0 ? this.torsoAngle : this.angles[index - 1];
    return this.angles[index] - parent;
  }

  /** 밑동이 돌 수 있는 범위(몸통 기준). 돌아서면 좌우가 뒤집힌다. */
  rootRange(turn: number): { min: number; max: number } {
    const { rootUpDeg, rootDownDeg } = this.config.tail;
    const right = { min: -90 - rootDownDeg, max: -90 + rootUpDeg };
    const t = (1 - turn) / 2;
    return {
      min: (right.min + (-right.max - right.min) * t) * DEG,
      max: (right.max + (-right.min - right.max) * t) * DEG,
    };
  }

  /**
   * 그림의 쉬는 자세(PLAN 2.9). 밑동이 뒤쪽 수평에서 tail.restDownDeg만큼 내려가고, 관절마다 tail.restCurlDeg만큼 위로 말려
   * 꼬리가 바닥에 닿기 전에 수평으로 펴지고 끝이 살짝 들린다. 왼쪽을 보면 부호가 뒤집히고, 돌아서는 동안에는 위를 지나 반대쪽으로 넘어간다.
   */
  restPose(turn: number): number[] {
    const { restDownDeg, restCurlDeg } = this.config.tail;
    return this.chain.map((_, i) => turn * (i === 0 ? -restDownDeg - 90 : restCurlDeg) * DEG);
  }

  /** 고정 스텝 하나 */
  update(dt: number, drive: TailDrive): void {
    this.time += dt;
    this.torsoAngle = drive.torsoAngle;
    this.previous = this.points;
    const targets = this.targets(drive);
    // 목표 각은 몸통 각에 관절 각을 차례로 더한 것이라 시간에 따라 이어진다. 한 바퀴 넘게 말린 목표도 접지 않고 그대로 쫓는다.
    const spin = Math.max(this.config.tail.maxSpinDeg, 1) * DEG;
    this.strength += (drive.command.strength - this.strength) * (1 - Math.exp(-dt / STRENGTH_SECONDS));
    const followed = this.follows.map((follow, i) => {
      const value = follow.update(dt, targets[i], this.followSpec(i, this.strength));
      // 꼬리가 도는 빠르기에는 몸이 낼 수 있는 상한이 있다
      follow.velocity = clamp(follow.velocity, -spin, spin);
      return value;
    });
    // 걸음 물결은 추종을 거치지 않고 얹는다. 걸음 박자(1초에 5번쯤)는 끝으로 갈수록 느린 추종이 걸러 내 꼬리가 막대처럼 보였다.
    const wave = this.wave(dt, drive);
    const shown = followed.map((angle, i) => angle + wave[i]);
    const before = this.angles;
    const waveBefore = this.lastWave;
    this.lastWave = wave;
    this.angles = this.limit(shown, drive.torsoAngle);
    this.points = this.place(drive.hip, this.angles, drive);
    // 관절 제한과 바닥이 고친 각을 추종에도 돌려 쓴다(얹은 물결은 빼고). 고친 자세에서 다음 스텝이 이어져야 되튀지 않는다.
    this.angles.forEach((angle, i) => {
      if (Math.abs(nearAngle(angle, shown[i]) - shown[i]) < 1e-9) return;
      const last = before[i] ?? angle;
      const waveStep = wave[i] - (waveBefore[i] ?? wave[i]);
      this.follows[i].correct(nearAngle(angle, shown[i]) - wave[i], (nearAngle(angle, last) - last - waveStep) / dt);
    });
  }

  /**
   * 걸을 때 꼬리에 얹는 S자 물결(관절마다의 세계 각). 관절 하나마다 tail.walkWaveLag만큼 늦게 흔들려 물결이 밑동에서 끝으로 간다.
   * 폭은 걷는 빠르기에 따르고, 무언가를 노리면 tail.loose만큼만 얹는다. 폭과 위상이 모두 이어지게 바뀐다.
   */
  private wave(dt: number, { command, turn, walk, gait }: TailDrive): number[] {
    const { tail } = this.config;
    const loose = command.idle ? 1 : clamp(tail.loose, 0, 1);
    const level = this.waveLevel.update(dt, walk * loose, { hz: 3, damping: 1, response: 0 });
    let step = this.lastGait === null ? 0 : gait - this.lastGait;
    if (step > 0.5) step -= 1;
    if (step < -0.5) step += 1;
    this.lastGait = gait;
    this.wavePhase += step * 2 * Math.PI * tail.walkWaveRate;
    let sum = 0;
    return this.chain.map((_, i) => {
      if (i > 0) sum += turn * tail.walkWaveDeg * DEG * level * Math.sin(this.wavePhase - i * tail.walkWaveLag);
      return sum;
    });
  }

  /** 마디마다의 세계 각을 바로 놓는다. 추종은 그 자리에 멈춘 채로 다시 시작한다. 테스트가 시작 자세를 만들 때 쓴다. */
  setPose(worldAngles: readonly number[]): void {
    this.angles = this.chain.map((_, i) => worldAngles[i] ?? worldAngles[worldAngles.length - 1] ?? 0);
    this.angles.forEach((angle, i) => this.follows[i].reset(angle));
    this.points = this.place(this.points[0], this.angles);
    this.previous = this.points.map((p) => ({ ...p }));
  }

  /**
   * 끝 구간을 떼어 낸다. 떼어 낸 마디들의 모양(관절 자리와 속도)을 주고, 남은 꼬리는 그만큼 짧아진다.
   * 자를 구간이 없으면 null이다.
   */
  sever(): TailPiece | null {
    const first = this.firstOfTipSection();
    if (first === null) return null;
    const velocities = this.chain.slice(first).map((_, k) => this.velocityOf(first + k));
    const links = this.chain.splice(first);
    const joints = this.points.slice(first).map((p) => ({ ...p }));
    this.follows.splice(first);
    this.angles = this.angles.slice(0, first);
    this.points = this.points.slice(0, first + 1);
    this.previous = this.previous.slice(0, first + 1);
    this.targetPose = this.targetPose.slice(0, first);
    return { links, joints, velocities };
  }

  // ---- 목표 ----

  /** 관절마다의 세계 목표 각 */
  private targets({ command, turn, walk, hipVelocity, torsoAngle }: TailDrive): number[] {
    const { tail } = this.config;
    const limit = tail.jointLimitDeg * DEG;
    const root = this.rootRange(turn);
    this.targetPose = this.chain.map((_, i) =>
      i === 0 ? clamp(command.pose[0] ?? 0, root.min, root.max) : clamp(command.pose[i] ?? 0, -limit, limit),
    );
    // 쉬고 있으면 걸음과 살랑임을 다 얹고, 무언가를 노리면 조금만 얹는다
    const loose = command.idle ? 1 : clamp(tail.loose, 0, 1);
    const count = this.chain.length;
    const swayPhase = this.time * tail.swayHz * 2 * Math.PI;
    const targets: number[] = [];
    let angle = torsoAngle;
    for (let i = 0; i < count; i += 1) {
      let relative = this.targetPose[i];
      if (i === 0) relative += turn * tail.walkRaiseDeg * DEG * walk * loose;
      else {
        // 걸음 물결은 추종 뒤에 얹는다(wave)
        const sway = tail.swayDeg * (1 - walk) * Math.sin(swayPhase - i * tail.swayLag);
        relative += turn * sway * DEG * loose;
      }
      // 움직이는 몸에 끌려 뒤따른다. 마디의 방향에 수직인 속도만큼 반대쪽으로 휜다. 끝으로 갈수록 많이 휜다.
      const current = this.angles[i] ?? angle;
      const normal = { x: Math.cos(current), y: Math.sin(current) };
      const along = -(hipVelocity.x * normal.x + hipVelocity.y * normal.y);
      const share = (i + 1) / count;
      const bend = tail.bendMaxDeg * DEG;
      relative += softLimit(along * tail.dragDeg * DEG * share * (0.5 + 0.5 * loose), bend * 0.6, bend);
      angle += relative;
      targets.push(angle);
    }
    return targets;
  }

  /** 끝으로 갈수록 느리게 따라간다. 밑동과 끝 사이는 곱으로 잇는다. */
  private followSpec(index: number, strength: number): { hz: number; damping: number; response: number } {
    const { rootHz, tipHz, followDamping, followResponse } = this.config.tail;
    const t = this.chain.length <= 1 ? 0 : index / (this.chain.length - 1);
    const hz = Math.max(rootHz, 0.05) * (Math.max(tipHz, 0.05) / Math.max(rootHz, 0.05)) ** t;
    return { hz: hz * Math.max(strength, 0.05), damping: followDamping, response: followResponse };
  }

  /** 관절이 꺾이는 한계를 부드럽게 누른다. 밑동은 몸통에 대해, 나머지는 앞 마디에 대해 잰다. */
  private limit(followed: number[], torsoAngle: number): number[] {
    const limit = this.config.tail.jointLimitDeg * DEG;
    const out: number[] = [];
    let parent = torsoAngle;
    followed.forEach((angle, i) => {
      // 추종 값은 시간에 따라 이어지므로 상대 각을 짧은 쪽으로 접지 않는다. 접으면 180도 근처에서 쪽이 바뀌어 마디가 반대편으로 넘어간다.
      const relative = angle - parent;
      const bound = i === 0 ? ROOT_HARD_LIMIT : limit;
      const kept = parent + softLimit(relative, bound * 0.75, bound);
      out.push(kept);
      parent = kept;
    });
    return out;
  }

  // ---- 자리 ----

  /** 밑동에서 차례로 관절 자리를 낸다. drive가 있으면 바닥 아래로 내려가는 마디를 들어 바닥에 눕힌다. */
  private place(hip: Point, angles: number[], drive?: TailDrive): Point[] {
    const length = this.config.tail.linkLength;
    const points: Point[] = [{ ...hip }];
    let at = hip;
    angles.forEach((angle, i) => {
      let next = { x: at.x + Math.sin(angle) * length, y: at.y - Math.cos(angle) * length };
      if (drive) {
        const floor = drive.groundBelow(next.x, Math.min(at.y, next.y) - GROUND_LOOK_UP, GROUND_LOOK_DOWN);
        const lowest = floor === null ? Infinity : floor - this.chain[i].radius;
        if (next.y > lowest) {
          // 끝이 바닥에 닿는 각으로 든다(시작점부터 바닥 아래면 수평까지만). 두 쪽 가운데 지금 각에 가까운 쪽으로 들고,
          // 거의 같으면 지난번에 든 쪽을 쓴다.
          const reach = Math.acos(clamp((at.y - lowest) / length, 0, 1));
          const right = nearAngle(reach, angle);
          const left = nearAngle(-reach, angle);
          const gap = Math.abs(right - angle) - Math.abs(left - angle);
          const side = Math.abs(gap) < 0.3 && this.liftSide[i] ? this.liftSide[i] : gap <= 0 ? 1 : -1;
          this.liftSide[i] = side;
          const lifted = side > 0 ? right : left;
          angles[i] = lifted;
          next = { x: at.x + Math.sin(lifted) * length, y: at.y - Math.cos(lifted) * length };
          // 뒤 마디는 함께 돌리지 않는다. 마디마다 세계 각을 따로 따라가므로 저마다 바닥을 잰다.
          // 함께 돌리면 왼쪽과 오른쪽으로 눕히기를 오가며 꼬리 전체가 뒤집혔다(known-issues 31번).
        }
      }
      points.push(next);
      at = next;
    });
    return points;
  }

  /** 끝 구간의 첫 마디 번호. 밑동만 남았으면 null이다. */
  private firstOfTipSection(): number | null {
    const section = this.sectionCount;
    return section === 0 ? null : this.chain.findIndex((link) => link.section === section);
  }
}

/** 잘린 꼬리의 마디 하나. 물리 바디다. */
export interface SeveredLink extends TailLink {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  /** 앞 마디와 잇는 관절. 첫 마디는 없다. */
  readonly joint: RAPIER.RevoluteImpulseJoint | null;
}

/**
 * 떼어 낸 꼬리 구간. 잘린 순간의 자세 그대로 Rapier 바디 사슬로 만들어 떨어뜨리고, 관절 모터에 사인파 목표를 넣어 꿈틀거린다(PLAN 7.3).
 * 캐릭터가 아니므로 물리로 둔다(PLAN 2.9). 충돌 그룹은 꼬리라 토리의 몸과는 부딪히지 않는다. 회귀하며 방을 다시 만들 때 함께 사라진다.
 */
export class SeveredTail {
  readonly links: readonly SeveredLink[];
  /** 잘린 순간 토리가 보던 쪽(오른쪽 1, 왼쪽 -1). 그림을 뒤집는 데 쓴다. */
  readonly side: 1 | -1;
  /** 꼬리 끝에 들고 있다가 함께 떨어지는 물건 */
  readonly carried: Grabbable | null;
  private readonly config: GameConfig;
  private time = 0;

  constructor(physics: PhysicsWorld, config: GameConfig, piece: TailPiece, side: 1 | -1, carried: Grabbable | null) {
    this.config = config;
    this.side = side;
    this.carried = carried;
    this.links = buildSevered(physics, config, piece);
  }

  /** 꼬리 전체에서 첫 마디의 번호(그림의 굵기와 비늘 자리) */
  get first(): number {
    return firstLinkIndex(this.config, this.links[0].section);
  }

  /** 물리 스텝 직전에 한 번 부른다 */
  drive(): void {
    const { wriggleDeg, wriggleHz, wriggleLag, wriggleStiffness, wriggleDampingSeconds, wriggleTorque } = this.config.cut;
    this.time += FIXED_DT;
    const phase = this.time * wriggleHz * 2 * Math.PI;
    for (let i = 1; i < this.links.length; i += 1) {
      const { joint } = this.links[i];
      if (!joint) continue;
      const target = wriggleDeg * DEG * Math.sin(phase - i * wriggleLag);
      joint.configureMotorPosition(target, wriggleStiffness, wriggleStiffness * wriggleDampingSeconds);
      joint.setMotorMaxForce(wriggleTorque);
    }
  }
}

function buildSevered(physics: PhysicsWorld, config: GameConfig, { links, joints, velocities }: TailPiece): SeveredLink[] {
  const world = physics.raw;
  const { tail, cut } = config;
  const half = tail.linkLength / 2;
  const built: SeveredLink[] = [];
  links.forEach((link, i) => {
    const [from, to] = [joints[i], joints[i + 1]];
    const angle = Math.atan2(to.x - from.x, from.y - to.y);
    const radius = sectionThickness(config, link.section) / 2;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation((from.x + to.x) / 2, (from.y + to.y) / 2)
        .setRotation(angle)
        .setLinvel(velocities[i]?.x ?? 0, velocities[i]?.y ?? 0)
        .setAdditionalMassProperties(0, { x: 0, y: 0 }, cut.armature)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.capsule(Math.max(half - radius, 0.001), radius)
        .setMass(cut.linkMass)
        .setFriction(cut.friction)
        .setCollisionGroups(collisionGroups('Tail')),
      body,
    );
    let joint: RAPIER.RevoluteImpulseJoint | null = null;
    if (i > 0) {
      const data = RAPIER.JointData.revolute({ x: 0, y: -half }, { x: 0, y: half });
      // multibody 관절은 끝을 걸었을 때 폭주한다(known-issues 2번)
      joint = world.createImpulseJoint(data, built[i - 1].body, body, true) as RAPIER.RevoluteImpulseJoint;
      joint.setContactsEnabled(false);
      joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
      const limit = tail.jointLimitDeg * DEG;
      joint.setLimits(-limit, limit);
    }
    physics.track(body);
    built.push({ ...link, body, collider, joint });
  });
  return built;
}

/** 구간의 굵기. 밑동에서 끝으로 갈수록 가늘어진다. 잘린 조각의 충돌 굵기에 쓴다. */
export function sectionThickness({ tail }: GameConfig, section: number): number {
  const t = tail.sections === 0 ? 0 : section / tail.sections;
  return tail.baseThickness + (tail.tipThickness - tail.baseThickness) * t;
}
