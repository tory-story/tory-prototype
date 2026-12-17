import RAPIER from '@dimforge/rapier2d-compat';
import { FIXED_DT, PPM } from '../config/defaults';
import type { GameConfig } from '../config/defaults';

let ready: Promise<void> | undefined;

/** Rapier를 쓰기 전에 한 번 기다린다. 여러 번 불러도 한 번만 초기화한다. */
export function initPhysics(): Promise<void> {
  ready ??= RAPIER.init();
  return ready;
}

export const toPx = (meters: number): number => meters * PPM;
export const toMeters = (px: number): number => px / PPM;

/**
 * 아래에서 뚫고 오르는 발판(TerrainData.oneWay, 2026-12-14 팀 회의)의 윗면. 평평한 판이면 y 하나이고, 계단이면 왼쪽 끝과 오른쪽 끝을
 * 잇는 비탈이다(2026-12-16, 위층 왼쪽 방의 철교 계단).
 */
export type OneWayTop = number | { readonly left: { x: number; y: number }; readonly right: { x: number; y: number } };

/**
 * 한쪽 발판의 윗면. 월드마다 콜라이더 핸들로 적는다.
 * 방을 다시 만들면 월드도 새로 만들어서(known-issues 17번) 지난 방의 핸들이 남지 않는다.
 */
const oneWayTops = new WeakMap<RAPIER.World, Map<number, OneWayTop>>();
/**
 * 발이 발판 윗면보다 이만큼(m) 아래까지는 윗면 위에 있는 것으로 본다. 서 있을 때 발은 윗면에 닿아 있고, 내려앉는 스텝의 셈 오차를 받는다.
 * 이보다 깊이 들어간 발판은 뚫고 오르는 중이라 막지 않는다.
 */
export const ONE_WAY_SLACK = 0.02;

/** 콜라이더를 아래에서 뚫고 오르는 발판으로 적는다. top은 윗면이다(y는 아래로 커진다). */
export function markOneWay(world: RAPIER.World, collider: RAPIER.Collider, top: OneWayTop, noDrop = false): void {
  let tops = oneWayTops.get(world);
  if (!tops) oneWayTops.set(world, (tops = new Map()));
  tops.set(collider.handle, top);
  if (noDrop) {
    let fixed = noDropHandles.get(world);
    if (!fixed) noDropHandles.set(world, (fixed = new Set()));
    fixed.add(collider.handle);
  }
}

/** 아래로 내려가지 못하는 한쪽 발판(TerrainData.noDrop) */
const noDropHandles = new WeakMap<RAPIER.World, Set<number>>();
/** 지금 아래로 지나가는 중인 한쪽 발판. 이 동안은 위에서도 막지 않는다(2026-12-17 연출 담당, 아래 방향키와 점프) */
const droppedHandles = new WeakMap<RAPIER.World, Set<number>>();

/** 이 콜라이더가 아래로 내려갈 수 있는 한쪽 발판인지 */
export function canDropThrough(world: RAPIER.World, handle: number): boolean {
  return (oneWayTops.get(world)?.has(handle) ?? false) && !(noDropHandles.get(world)?.has(handle) ?? false);
}

/** 한쪽 발판을 지나 내려가기 시작하거나(on) 다시 디딜 수 있게 한다(off) */
export function setDropThrough(world: RAPIER.World, handle: number, on: boolean): void {
  let dropped = droppedHandles.get(world);
  if (!dropped) droppedHandles.set(world, (dropped = new Set()));
  if (on) dropped.add(handle);
  else dropped.delete(handle);
}

/** x에서 잰 윗면의 y. 비탈의 끝 바깥에서는 그 끝의 높이다 */
function topAt(top: OneWayTop, x: number): number {
  if (typeof top === 'number') return top;
  const { left, right } = top;
  const along = Math.min(1, Math.max(0, (x - left.x) / Math.max(right.x - left.x, 1e-6)));
  return left.y + (right.y - left.y) * along;
}

/**
 * 토리의 질의(이동, 턱 오르기, 바닥 찾기)가 쓰는 거르개. 기준점(발이나 빛을 쏘는 자리)이 발판 윗면 위에 있을 때만 발판을 잡는다.
 * 그래서 발판은 위에서 내려앉으면 막고, 아래나 옆에서는 지나간다(플랫포머의 한쪽 발판). 발판이 없는 월드면 undefined라 거르지 않는다.
 * reach는 기준점에서 몸이 닿는 자리까지의 가로 거리다. 비탈에 선 몸은 기울지 않는 네모라 높은 쪽 모서리로 닿으므로, 두 끝 가운데 윗면이 높은
 * 쪽과 비교한다. 가운데에서 재면 뚫고 오르는 도중에 모서리가 비탈에 박힌 채로 막는다.
 */
export function oneWayFilter(world: RAPIER.World, { x, y }: { x: number; y: number }, reach = 0): ((collider: RAPIER.Collider) => boolean) | undefined {
  const tops = oneWayTops.get(world);
  if (!tops || tops.size === 0) return undefined;
  const dropped = droppedHandles.get(world);
  return (collider) => {
    const top = tops.get(collider.handle);
    if (top !== undefined && dropped?.has(collider.handle)) return false;
    return top === undefined || y <= Math.min(topAt(top, x - reach), topAt(top, x + reach)) + ONE_WAY_SLACK;
  };
}

/**
 * 토리를 처음 놓을 때 쓰는 바닥의 높이. 바닥(floor)이 비탈인 한쪽 발판이면 몸의 높은 쪽 모서리가 닿는 높이로 올린다(oneWayFilter의 reach와 같은 셈).
 * 가운데의 높이에 그대로 놓으면 모서리가 비탈에 박혀, 뚫고 오르는 중으로 보여 그대로 떨어진다.
 */
export function restOnOneWay(world: RAPIER.World, x: number, floor: number, reach: number): number {
  let rest = floor;
  for (const top of oneWayTops.get(world)?.values() ?? []) {
    // 평평한 판은 바닥의 높이 그대로다. 비탈도 x가 그 위에 있을 때만 센다(세지 않으면 멀리 있는 비슷한 높이의 판에 맞춰 놓는다)
    if (typeof top === 'number' || x < top.left.x || x > top.right.x) continue;
    if (Math.abs(topAt(top, x) - floor) <= ONE_WAY_SLACK) rest = Math.min(rest, topAt(top, x - reach), topAt(top, x + reach));
  }
  return rest;
}

/** 한쪽 발판을 모두 빼는 거르개. 머리 높이에서 앞을 잴 때 쓴다(머리는 발판의 옆과 밑을 지나간다). */
export function skipOneWay(world: RAPIER.World): ((collider: RAPIER.Collider) => boolean) | undefined {
  const tops = oneWayTops.get(world);
  if (!tops || tops.size === 0) return undefined;
  return (collider) => !tops.has(collider.handle);
}

/** 위치(미터)와 각도(라디안) */
export interface Pose {
  x: number;
  y: number;
  angle: number;
}

/** 각도를 -π와 π 사이로 접는다 */
export function wrapAngle(angle: number): number {
  const turn = Math.PI * 2;
  return ((((angle + Math.PI) % turn) + turn) % turn) - Math.PI;
}

/** from에서 to까지 짧은 쪽으로 도는 각 */
export function angleDiff(to: number, from: number): number {
  return wrapAngle(to - from);
}

/** 두 각도 사이를 짧은 쪽으로 잇는다. Rapier의 각도는 -π와 π 사이라 그냥 이으면 한 바퀴 돈다. */
export function lerpAngle(from: number, to: number, t: number): number {
  return from + angleDiff(to, from) * t;
}

/** 바디 안의 점을 방 좌표로 */
export function toWorld(body: RAPIER.RigidBody, local: { x: number; y: number }): { x: number; y: number } {
  const { x, y } = body.translation();
  const [cos, sin] = [Math.cos(body.rotation()), Math.sin(body.rotation())];
  return { x: x + local.x * cos - local.y * sin, y: y + local.x * sin + local.y * cos };
}

/** 방 좌표의 점을 바디 안의 점으로 */
export function toLocal(body: RAPIER.RigidBody, point: { x: number; y: number }): { x: number; y: number } {
  const { x, y } = body.translation();
  const [cos, sin] = [Math.cos(body.rotation()), Math.sin(body.rotation())];
  return { x: (point.x - x) * cos + (point.y - y) * sin, y: -(point.x - x) * sin + (point.y - y) * cos };
}

export function lerpPose(from: Pose, to: Pose, t: number): Pose {
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    angle: lerpAngle(from.angle, to.angle, t),
  };
}

/** 프레임 시간을 모아 고정 스텝으로 나눈다 */
export class FixedStepper {
  private accumulator = 0;

  /**
   * 프레임 시간만큼 step을 부르고, 실제로 돌린 스텝 수를 돌려준다.
   * maxSteps보다 밀린 시간은 버린다(탭을 떠났다 돌아왔을 때 몰아서 돌지 않게).
   */
  advance(frameSeconds: number, maxSteps: number, step: () => void): number {
    this.accumulator += Math.max(0, frameSeconds);
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < maxSteps) {
      step();
      this.accumulator -= FIXED_DT;
      steps += 1;
    }
    if (this.accumulator >= FIXED_DT) this.accumulator %= FIXED_DT;
    return steps;
  }

  /** 직전 스텝(0)과 현재 스텝(1) 사이에서 지금 그릴 자리 */
  get alpha(): number {
    return this.accumulator / FIXED_DT;
  }

  reset(): void {
    this.accumulator = 0;
  }
}

/** Rapier 월드와, 보간에 쓸 직전 스텝의 자세를 들고 있는다 */
export class PhysicsWorld {
  readonly raw: RAPIER.World;
  private readonly tracked = new Map<RAPIER.RigidBody, { previous: Pose; current: Pose }>();

  constructor(config: GameConfig) {
    this.raw = new RAPIER.World({ x: 0, y: 0 });
    this.raw.timestep = FIXED_DT;
    this.applyConfig(config);
  }

  /** 실행 중에 바뀐 설정을 반영한다 */
  applyConfig(config: GameConfig): void {
    // 물리도 화면처럼 y가 아래로 커지므로 중력은 양수다
    this.raw.gravity = { x: 0, y: config.physics.gravity };
    this.raw.numSolverIterations = config.physics.solverIterations;
    // 잠든 물체는 중력이 바뀌어도 스스로 깨지 않는다
    this.raw.forEachRigidBody((body) => body.wakeUp());
  }

  /** 움직이는 물체를 보간 대상으로 등록한다 */
  track(body: RAPIER.RigidBody): void {
    const pose = readPose(body);
    this.tracked.set(body, { previous: pose, current: pose });
  }

  step(): void {
    this.raw.step();
    for (const [body, poses] of this.tracked) {
      poses.previous = poses.current;
      poses.current = readPose(body);
    }
  }

  /** 그릴 자세. 등록하지 않은 물체(움직이지 않는 지형)는 지금 자세를 그대로 준다. */
  poseOf(body: RAPIER.RigidBody, alpha: number): Pose {
    const poses = this.tracked.get(body);
    return poses ? lerpPose(poses.previous, poses.current, alpha) : readPose(body);
  }

  free(): void {
    this.tracked.clear();
    this.raw.free();
  }
}

function readPose(body: RAPIER.RigidBody): Pose {
  const { x, y } = body.translation();
  return { x, y, angle: body.rotation() };
}
