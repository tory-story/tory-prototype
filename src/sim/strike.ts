import RAPIER from '@dimforge/rapier2d-compat';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { collisionGroups } from '../physics/groups';
import type { Point } from '../rooms/rooms';
import type { Tori } from '../tori/body';
import type { Box, Opponent } from './opponent';
import type { SimObject } from './roomBuilder';

/** 내려치는 방향이 이 배수의 역수(30도)를 넘으면 완전히 바깥쪽으로 돌린다 */
const DOWN_TURN = 2;

/** 타격 하나. 그리기 쪽에서 자국을 보여 준다. */
export interface Strike extends Point {
  /** 물건이나 상대에 대한 마디의 속도(m/s) */
  speed: number;
  /** 몇 번째 스텝에서 쳤는지 */
  step: number;
  /** 상대에게 준 피해. 물건을 쳤으면 0이다. */
  damage: number;
  /**
   * 한 타의 세기. 결투 상대는 준 피해를 피해 상한(duel.maxDamage)으로 나눈 값, 경비 몬스터와 덩굴 벽, 나무상자는 깎은 체력(맨꼬리 1)이다.
   * 물건을 쳤으면 0이라 멈추지 않는다. 히트스톱은 세기를 무기의 피해 배율로 나눈 값에 무기의 히트스톱을 곱한다(Simulation.hitStop).
   * 튕긴 타는 피해가 0이고 세기가 guard.blockStrength다.
   */
  strength: number;
}

/**
 * 휘둘러 치기(PLAN 7.3, 7.6). 꼬리 마디가 기준 속도(hit.minSpeed)를 넘어 물건에 닿으면 물건을 튕겨 내고,
 * 결투 상대에 닿으면 피해를 주고 밀어낸다. 조작 방식 A와 B가 같은 판정을 쓴다.
 */
export class Strikes {
  /** 가장 최근의 타격 몇 개 */
  readonly recent: Strike[] = [];
  private readonly cooldown = new Map<SimObject | Opponent, number>();
  private readonly flying = new Set<SimObject>();
  /** 이번에 무는 동안 이미 문 결투 상대. 무는 구간이 끝나면 비운다. */
  private readonly bitten = new Set<Opponent>();
  private torsoVelocity: Point = { x: 0, y: 0 };
  private objectVelocity: Point[] = [];
  private foeVelocity: Point[] = [];

  /**
   * 물리 스텝 직전(토리의 자세가 이번 스텝으로 옮겨진 뒤). 부딪힌 뒤에는 속도가 서로 섞이므로 부딪히기 전 속도를 적어 둔다.
   * 꼬리 마디의 속도는 자세의 차분이다(꼬리는 물리 바디가 아니다, PLAN 2.9).
   */
  before(tori: Tori, objects: readonly SimObject[], foes: readonly Opponent[] = []): void {
    this.torsoVelocity = { ...tori.velocity };
    this.objectVelocity = objects.map(({ body }) => body.linvel());
    this.foeVelocity = foes.map(({ body }) => body.linvel());
  }

  /**
   * 물리 스텝 직후. foes는 지금 칠 수 있는 결투 상대이고 before에 준 것과 같아야 한다.
   * whipPower는 능력표의 값으로, 상대에게 주는 피해에 곱한다(PLAN 7.5).
   * active는 조작 방식이 꼬리를 움직이고 있는지다. 꼬리가 쉬고 있으면(걸음의 물결, 살랑임, 몸에 끌린 뒤따름) 치지 않는다.
   */
  after(
    _world: RAPIER.World,
    tori: Tori,
    objects: readonly SimObject[],
    config: GameConfig,
    step: number,
    foes: readonly Opponent[] = [],
    whipPower = 1,
    active = true,
  ): void {
    const links = active ? linkShapes(tori, config) : [];
    this.hitObjects(tori, objects, config, step, links);
    this.hitFoes(tori, foes, config, step, whipPower, links);
  }

  private hitObjects(tori: Tori, objects: readonly SimObject[], { hit }: GameConfig, step: number, links: LinkShape[]): void {
    objects.forEach((object, o) => {
      const wait = Math.max(0, (this.cooldown.get(object) ?? 0) - FIXED_DT);
      this.cooldown.set(object, wait);
      if (wait > 0 || tori.grab.owns(object.body)) return;
      if (this.flying.delete(object)) object.collider.setCollisionGroups(collisionGroups('Prop'));

      let fastest: { velocity: Point; speed: number; link: number } | null = null;
      links.forEach((shape, i) => {
        const link = shape.velocity;
        const velocity = { x: link.x - this.objectVelocity[o].x, y: link.y - this.objectVelocity[o].y };
        const speed = Math.hypot(velocity.x, velocity.y);
        if (speed < hit.minSpeed || speed <= (fastest?.speed ?? 0)) return;
        // 물건을 치는 것은 꼬리를 휘두를 때다. 몸째 뛰거나 달려서 꼬리가 함께 움직인 것은 치지 않는다.
        // 몸통에 대한 속도를 보지 않으면, 폐품 옆에서 뛰기만 해도 폐품이 5m 넘게 튕겨 올랐다(known-issues 24번).
        const swing = Math.hypot(link.x - this.torsoVelocity.x, link.y - this.torsoVelocity.y);
        if (swing < hit.minSpeed) return;
        if (overlapping(shape, object.collider)) fastest = { velocity, speed, link: i };
      });
      if (!fastest) return;
      const { velocity, speed, link } = fastest as { velocity: Point; speed: number; link: number };
      launch(object, velocity, speed, tori, hit);
      this.cooldown.set(object, hit.cooldownSeconds);
      // 튕겨 나가는 동안 토리의 몸에 다시 걸리지 않게 잠깐 지나가게 한다
      object.collider.setCollisionGroups(collisionGroups('Held'));
      this.flying.add(object);
      this.remember({ ...links[link].center, speed, step, damage: 0, strength: 0 });
    });
  }

  /**
   * 결투 상대. 피해는 마디 속도에 비례하고 상한이 있다(PLAN 7.6). 한 번 휘두를 때 여러 마디가 닿아도
   * duel.strikeCooldownSeconds 동안은 다시 치지 않는다.
   */
  private hitFoes(
    tori: Tori,
    foes: readonly Opponent[],
    { hit, duel }: GameConfig,
    step: number,
    whipPower: number,
    links: LinkShape[],
  ): void {
    foes.forEach((foe, f) => {
      const wait = Math.max(0, (this.cooldown.get(foe) ?? 0) - FIXED_DT);
      this.cooldown.set(foe, wait);
      if (wait > 0 || foe.defeated) return;
      const before = this.foeVelocity[f] ?? foe.body.linvel();
      let fastest: { speed: number; link: number } | null = null;
      links.forEach((shape, i) => {
        const speed = Math.hypot(shape.velocity.x - before.x, shape.velocity.y - before.y);
        if (speed < hit.minSpeed || speed <= (fastest?.speed ?? 0)) return;
        if (overlapping(shape, foe.collider)) fastest = { speed, link: i };
      });
      if (!fastest) return;
      const { speed, link } = fastest as { speed: number; link: number };
      const damage = Math.min(duel.maxDamage, duel.damagePerSpeed * speed) * whipPower;
      const push = Math.min(duel.maxPush, duel.strikePush * speed);
      // 꼬리 끝에 단 무기의 규칙(빈틈 피해, 예고 끊기, 밀어내기, 독)을 상대가 읽는다(config/weapons.ts)
      const dealt = foe.hurt(damage, push, tori.position.x, tori.weapon);
      this.cooldown.set(foe, duel.strikeCooldownSeconds);
      this.remember({ ...links[link].center, speed, step, damage: dealt, strength: dealt / duel.maxDamage });
    });
  }

  /**
   * 입으로 무는 공격(config/moves.ts의 fang). box는 지금 무는 판정의 사각형(fangBox)이고, 물 수 있는 구간이 아니면 null이다.
   * 한 번 무는 동안 한 상대는 한 번만 문다. 피해는 꼬리로 친 한 타의 상한(duel.maxDamage)에 fang.strength와 whipPower를 곱한 것이고,
   * 무기의 규칙(빈틈 피해, 독)은 꼬리로 칠 때처럼 상대가 읽는다. 문 뒤에는 꼬리의 타와 같은 되때리기 간격(duel.strikeCooldownSeconds)을 건다.
   */
  bite(tori: Tori, config: GameConfig, step: number, foes: readonly Opponent[], whipPower: number, box: Box | null): void {
    if (!box) {
      this.bitten.clear();
      return;
    }
    const { duel, fang, hit } = config;
    for (const foe of foes) {
      if (foe.defeated || this.bitten.has(foe) || !boxTouches(box, foe.collider)) continue;
      this.bitten.add(foe);
      const dealt = foe.hurt(duel.maxDamage * fang.strength * whipPower, duel.maxPush * fang.push, tori.position.x, tori.weapon);
      this.cooldown.set(foe, duel.strikeCooldownSeconds);
      // 자국은 판정 사각형에서 상대의 가운데에 가장 가까운 점에 남긴다
      const at = foe.body.translation();
      const mark = { x: Math.min(box.right, Math.max(box.left, at.x)), y: Math.min(box.bottom, Math.max(box.top, at.y)) };
      this.remember({ ...mark, speed: hit.minSpeed, step, damage: dealt, strength: dealt / duel.maxDamage });
    }
  }

  /**
   * 날아간 표창이 결투 상대에 닿았다(sim/shuriken.ts). 꼬리의 타와 되때리기 간격(duel.strikeCooldownSeconds)을 함께 써서,
   * 붙어서 휘두를 때 꼬리와 표창이 한 번씩 두 번 치지 않는다. 간격 안이면 치지 않고 false다. 무기의 규칙(덩굴 줄 끊기 등)은 상대가 읽는다.
   * fromX는 미는 쪽의 반대편이라, 표창이 날아가는 쪽으로 민다.
   */
  shoot(tori: Tori, foe: Opponent, damage: number, push: number, fromX: number, at: Point, step: number, { duel, hit }: GameConfig): boolean {
    if ((this.cooldown.get(foe) ?? 0) > 0 || foe.defeated) return false;
    const dealt = foe.hurt(damage, push, fromX, tori.weapon);
    this.cooldown.set(foe, duel.strikeCooldownSeconds);
    this.remember({ ...at, speed: hit.minSpeed, step, damage: dealt, strength: dealt / duel.maxDamage });
    return true;
  }

  /** 꼬리가 물건이나 상대 밖의 것(경비 몬스터)을 맞혔다. 타격 자국과 히트스톱이 이것을 본다. */
  mark(strike: Strike): void {
    this.remember(strike);
  }

  /**
   * 꼬리를 휘둘러 방 좌표의 사각형에 닿았는지. 보스의 덩굴을 끊는 판정이다(PLAN 2.1의 보스전). 물건을 칠 때처럼 마디가 몸통에 대해
   * 기준 속도(hit.minSpeed)를 넘어야 하고, 꼬리가 쉬고 있으면(active가 거짓) 닿지 않는다. before를 이번 스텝에 부른 뒤에 쓴다.
   */
  touches(tori: Tori, config: GameConfig, { left, right, top, bottom }: Box, active: boolean): boolean {
    if (!active) return false;
    const box = new RAPIER.Cuboid((right - left) / 2, (bottom - top) / 2);
    const center = { x: (left + right) / 2, y: (top + bottom) / 2 };
    return linkShapes(tori, config).some(({ shape, center: at, angle, velocity }) => {
      const swing = Math.hypot(velocity.x - this.torsoVelocity.x, velocity.y - this.torsoVelocity.y);
      return swing >= config.hit.minSpeed && box.intersectsShape(center, 0, shape, at, angle);
    });
  }

  private remember(strike: Strike): void {
    this.recent.push(strike);
    if (this.recent.length > 8) this.recent.shift();
  }
}

/** 꼬리 마디 하나의 판정 모양. 자세의 마디 선분을 둘러싼 캡슐이다. */
interface LinkShape {
  shape: RAPIER.Capsule;
  center: Point;
  angle: number;
  /** 판정 선분 가운데의 속도(m/s). 타격의 기준 속도와 세기는 이것으로 잰다 */
  velocity: Point;
}

/** 판정 선분 하나. 마디의 몸 쪽 끝에서 먼 끝까지이고, radius는 그 둘레의 굵기다. */
export interface HitSegment {
  from: Point;
  to: Point;
  radius: number;
}

/**
 * 꼬리 마디마다 판정 선분(joints는 몸 쪽부터의 관절, radii는 마디마다 굵기).
 * 꼬리 전체가 minLength보다 짧으면 맨 끝 마디를 그 마디 방향으로 모자란 만큼 늘인다. 가장 짧은 꼬리로도 1타가 코끝 앞까지 닿게 하는
 * 하한이다(hit.minTailLength, PLAN 3.1). 그림의 꼬리는 늘이지 않는다. reach는 꼬리 끝에 단 무기가 더 닿는 거리(m)로, 그 뒤에 더 늘인다(PLAN 7.9).
 */
export function hitSegments(
  joints: readonly Point[],
  radii: readonly number[],
  linkLength: number,
  minLength: number,
  reach = 0,
): HitSegment[] {
  const segments = radii.map((radius, i) => ({ from: joints[i], to: joints[i + 1], radius }));
  const extra = Math.max(0, minLength - radii.length * linkLength) + reach;
  const last = segments[segments.length - 1];
  if (!last || extra <= 0) return segments;
  const [dx, dy] = [last.to.x - last.from.x, last.to.y - last.from.y];
  const length = Math.hypot(dx, dy);
  if (length < 1e-6) return segments;
  const scale = (length + extra) / length;
  segments[segments.length - 1] = { ...last, to: { x: last.from.x + dx * scale, y: last.from.y + dy * scale } };
  return segments;
}

/** 꼬리 마디마다 판정 캡슐. 굵기는 그림의 꼬리 굵기다. stretch를 끄면 그림의 꼬리 길이 그대로 잰다(무기도 빼고 잰다). */
function linkShapes(tori: Tori, config: GameConfig, stretch = true): LinkShape[] {
  const radii = tori.tail.links.map(({ radius }) => radius);
  const minLength = stretch ? config.hit.minTailLength : 0;
  const reach = stretch ? tori.weapon.reach : 0;
  const { joints, previousJoints } = tori.tail;
  const now = hitSegments(joints, radii, config.tail.linkLength, minLength, reach);
  // 속도는 같은 판정 선분을 한 스텝 앞의 관절로 다시 만들어 가운데가 움직인 거리로 잰다. 늘이지 않은 마디는
  // 마디 가운데의 속도(tail.velocityOf)와 같고, 늘인 맨 끝 마디는 마디 끝에 붙은 막대처럼 더 빨리 돈다.
  // 마디의 속도로 재면 늘인 판정이 상대에 닿는 순간 기준 속도에 못 미쳐 자른 꼬리의 1타가 맞지 않았다(known-issues 59번)
  const before = hitSegments(joints.map((p, i) => previousJoints[i] ?? p), radii, config.tail.linkLength, minLength, reach);
  return now.map(({ from, to, radius }, i) => {
    const half = Math.hypot(to.x - from.x, to.y - from.y) / 2;
    const last = before[i];
    return {
      shape: new RAPIER.Capsule(Math.max(half - radius, 0.001), Math.max(radius, 0.01)),
      center: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
      angle: Math.atan2(to.x - from.x, from.y - to.y),
      velocity: {
        x: (from.x + to.x - last.from.x - last.to.x) / 2 / FIXED_DT,
        y: (from.y + to.y - last.from.y - last.to.y) / 2 / FIXED_DT,
      },
    };
  });
}

/** 그림의 꼬리(늘이지 않은 마디)가 collider와 겹치는지. 테스트와 그리기에서 쓴다. */
export function tailOverlaps(tori: Tori, config: GameConfig, collider: RAPIER.Collider): boolean {
  return linkShapes(tori, config, false).some((shape) => overlapping(shape, collider));
}

/** 꼬리는 물리 바디가 아니므로(PLAN 2.9) 접촉 대신 두 도형이 겹치는지를 본다 */
function overlapping({ shape, center, angle }: LinkShape, other: RAPIER.Collider): boolean {
  return other.intersectsShape(shape, center, angle);
}

/** 방 좌표의 사각형이 콜라이더에 닿았는지 */
function boxTouches({ left, right, top, bottom }: Box, other: RAPIER.Collider): boolean {
  const shape = new RAPIER.Cuboid((right - left) / 2, (bottom - top) / 2);
  return other.intersectsShape(shape, { x: (left + right) / 2, y: (top + bottom) / 2 }, 0);
}

/** 두 사각형(방 좌표)이 겹치는지 */
export function boxesOverlap(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * 입으로 무는 판정의 사각형(방 좌표, config/moves.ts의 fang). 몸통 가운데에서 무는 쪽(side)으로 fang.back~fang.front,
 * 발(몸통 가운데에서 standDistance 아래)에서 fang.bottom~fang.top 위다. 그림은 무는 동안 무는 쪽을 보고 돌지 않으므로, 무는 중에
 * 뒤로 대시해 보는 쪽이 바뀌어도 판정은 무는 쪽에 남긴다.
 */
export function fangBox(tori: Tori, { fang }: GameConfig, side: number = tori.facing): Box {
  const { x, y } = tori.position;
  const feet = y + tori.standDistance;
  const [near, far] = [x + side * fang.back, x + side * fang.front];
  return { left: Math.min(near, far), right: Math.max(near, far), top: feet - fang.top, bottom: feet - fang.bottom };
}

function launch(object: SimObject, velocity: Point, speed: number, tori: Tori, hit: GameConfig['hit']): void {
  const { body } = object;
  const outward = Math.sign(body.translation().x - tori.position.x) || 1;
  // 바닥에 있는 물건을 아래로 내려치면 튕길 곳이 없으므로, 내려칠수록 토리 바깥쪽으로 돌린다
  const down = Math.max(0, velocity.y) / speed;
  const along = velocity.x / speed;
  const turnOut = Math.min(1, down * DOWN_TURN);
  const x = along + (outward * Math.max(Math.abs(along), down) - along) * turnOut;
  const y = Math.min(0, velocity.y / speed) - hit.lift;
  const size = Math.hypot(x, y) || 1;
  const direction = { x: x / size, y: y / size };

  const mass = body.mass();
  const factor = Math.min(1, hit.pushMass / Math.max(mass, 1e-3));
  const goal = Math.min(hit.maxLaunch, hit.power * speed) * factor;
  const now = body.linvel();
  const missing = goal - (now.x * direction.x + now.y * direction.y);
  if (missing <= 0) return;
  body.applyImpulse({ x: direction.x * missing * mass, y: direction.y * missing * mass }, true);
}
