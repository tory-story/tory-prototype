import type Phaser from 'phaser';
import { ease } from '../art/ink';
import { guardPaints } from '../art/guard';
import type { GameConfig } from '../config/defaults';
import { bitesWith } from '../config/moves';
import type { WeaponId } from '../config/weapons';
import { toPx } from '../physics/world';
import type { GuardData, Point } from '../rooms/rooms';
import type { Guard } from '../sim/guards';
import type { Simulation } from '../sim/simulation';
import { groundWeapons } from '../sim/weapons';
import { PropSurface } from './propSurface';

/**
 * 경비 몬스터와 무기를 그린다(PLAN 10절 묶음 거). 디자인 담당의 그림이 올 때까지의 자리표시다.
 * 몬스터의 그림은 src/art/guard.ts가 도형 목록으로 만든다. 뒷다리로 선 큰 도마뱀이고, 예고하는 동안에는 입과 목도리를 벌려
 * 주황으로 깜빡이다가 달려들고, 밀친 뒤 쉬는 동안(꼬리가 들어가는 때)에는 머리를 떨구고 몸의 색이 바랜다.
 * 무기는 땅에 놓인 모습과 꼬리 끝에 단 모습을 같은 도형으로 그린다. 종류마다 모양과 색이 달라 글 없이 구분된다(무기의 이름은 화면에 띄우지 않는다).
 * 방을 다시 만들면 새로 만든다.
 */

/** 쓰러져 넘어가는 시간과 그 뒤 흐려져 사라지는 시간(초) */
export const GUARD_FALL = { topple: 0.5, fade: 1 };
/**
 * 몬스터의 캔버스 한 변(m)과 그 가운데의 자리. 몸 가운데에서 앞으로 ahead만큼, 발밑에서 위로 키의 up배만큼 옮긴 곳이 가운데이고,
 * 뒤로 넘어가면 가운데도 뒤로 back만큼 따라간다. 그림은 뒤로 꼬리 끝까지 1.5m, 앞으로 달려든 주둥이와 그 앞의 결까지 1.9m,
 * 위로 펼친 목도리의 빛까지 2.7m를 쓰고(키 1.8m일 때), 누우면 머리가 뒤로 1.8m까지 간다. 모든 단계를 잘게 훑어 재면
 * 어느 쪽이든 캔버스의 가장자리까지 0.2m 넘게 남는다(2026-12-07). 자세나 목도리의 크기를 고쳐 그림이 캔버스를 벗어나면 테스트가 잡는다.
 */
export const GUARD_CANVAS = { size: 3.8, ahead: 0.2, up: 0.58, back: 0.3 };

/** 몬스터의 캔버스가 놓이는 가운데(m). fall은 뒤로 넘어간 정도(0~1)다. 그림이 캔버스를 벗어나지 않는지도 이 자리로 잰다(tests/guardArt.test.ts). */
export function guardCanvasCenter(data: Pick<GuardData, 'x' | 'y' | 'height' | 'facing'>, fall: number): Point {
  return { x: data.x + data.facing * (GUARD_CANVAS.ahead - GUARD_CANVAS.back * ease(fall)), y: data.y - data.height * GUARD_CANVAS.up };
}

/** 가만히 서서 숨 쉬는 동안 1초에 다시 칠하는 번수. 예고, 밀치기, 맞은 번쩍임, 쓰러지는 동안은 프레임마다 칠한다. */
const IDLE_HZ = 20;
/**
 * 무기 도형. 길이는 꼬리 끝에서 앞으로 나간 거리(무기의 reach, 최소 min)이고 width는 가장 넓은 곳의 폭이다(m).
 * 땅에 놓이면 lift만큼 떠서 bob만큼 hz로 오르내리고, 주울 수 있으면 둘레에 고리를 띄운다.
 */
const WEAPON_LOOK = { min: 0.14, width: 0.12, edge: 0x14110f, edgeWidth: 0.025, lift: 0.22, bob: 0.04, hz: 0.8, ring: 0.3, groundLength: 0.4 };
const DEPTH = { guard: 15, ground: 16, tip: 21 };

export class GuardView {
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly scene: Phaser.Scene;
  private readonly bodies = new Map<Guard, PropSurface>();
  /** 몬스터마다 쓰러지기 전에 마지막으로 본 단계와 그 단계가 지나간 정도. 쓰러지는 그림이 그 자세에서 이어진다. */
  private readonly before = new Map<Guard, { phase: 'idle' | 'windup' | 'recover'; progress: number }>();
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly tip: Phaser.GameObjects.Graphics;
  private time = 0;
  /** 걷기 프레임 속 꼬리 끝(ToriView.frameTailTip). 프레임이 숨어 있으면 null을 돌려준다. */
  private readonly frameTip: () => { tip: Point; back: Point } | null;

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig, frameTip: () => { tip: Point; back: Point } | null = () => null) {
    this.sim = sim;
    this.config = config;
    this.frameTip = frameTip;
    this.scene = scene;
    this.ground = scene.add.graphics().setDepth(DEPTH.ground);
    this.tip = scene.add.graphics().setDepth(DEPTH.tip);
  }

  update(dt: number): void {
    this.time += dt;
    for (const g of [this.ground, this.tip]) g.clear();
    this.sim.guards.list.forEach((guard, index) => this.drawGuard(guard, index));
    this.drawGroundWeapons();
    this.drawTipWeapon();
  }

  destroy(): void {
    for (const g of [this.ground, this.tip]) g.destroy();
    for (const surface of this.bodies.values()) surface.destroy();
    this.bodies.clear();
    this.before.clear();
  }

  // ---- 경비 몬스터 ----

  /** 몬스터 하나. 단계가 지나간 정도와 번쩍임을 0~1로 바꿔 그림에 넘긴다. 쓰러지면 뒤로 넘어간 뒤 흐려져 사라진다. */
  private drawGuard(guard: Guard, index: number): void {
    const { data, phase, elapsed } = guard;
    const { guard: values, look } = this.config;
    let surface = this.bodies.get(guard);
    if (!surface) {
      surface = new PropSurface(this.scene, GUARD_CANVAS.size, DEPTH.guard);
      this.bodies.set(guard, surface);
    }
    const down = phase === 'down';
    const fall = down ? Math.min(1, elapsed / GUARD_FALL.topple) : 0;
    const alpha = down ? 1 - Math.min(1, Math.max(0, (elapsed - GUARD_FALL.topple) / GUARD_FALL.fade)) : 1;
    const seconds = phase === 'windup' ? values.windupSeconds : phase === 'recover' ? values.recoverSeconds : 1;
    const progress = Math.min(1, elapsed / Math.max(seconds, 1e-3));
    if (phase !== 'down') this.before.set(guard, { phase, progress });
    surface.show(
      guardCanvasCenter(data, fall),
      () =>
        guardPaints({
          x: data.x,
          y: data.y,
          width: data.width,
          height: data.height,
          facing: data.facing,
          phase,
          progress,
          hurt: guard.flash / Math.max(values.flashSeconds, 1e-3),
          blocked: guard.blocked / Math.max(values.blockFlashSeconds, 1e-3),
          // 몬스터마다 숨 쉬는 박자가 어긋나게 한다
          time: this.time + index * 1.7,
          fall,
          armored: guard.armored(this.config),
          from: this.before.get(guard),
        }),
      look.detail,
      alpha,
      // 다 누운 뒤에는 흐려지기만 하고 그림은 그대로다
      guard.flash > 0 || guard.blocked > 0 ? null : phase === 'idle' ? Math.floor(this.time * IDLE_HZ) : fall >= 1 ? 'laid' : null,
    );
  }

  // ---- 무기 ----

  /** 땅에 놓인 무기. 꼬리 끝에 달 때와 같은 도형을 눕혀 띄우고, 주울 수 있으면 고리를 둘러 E를 누르면 된다는 것을 글 없이 알린다. */
  private drawGroundWeapons(): void {
    const { sim, config } = this;
    const near = sim.nearWeapon;
    const g = this.ground;
    for (const item of groundWeapons(sim.roomData, sim.state)) {
      const { color } = config[weaponGroup(item.kind)];
      const y = item.y - WEAPON_LOOK.lift - WEAPON_LOOK.bob * Math.sin(this.time * WEAPON_LOOK.hz * Math.PI * 2);
      const half = WEAPON_LOOK.groundLength / 2;
      const from = { x: item.x - half, y: y + 0.05 };
      if (near && near.kind === item.kind) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 4 * Math.PI);
        g.lineStyle(toPx(0.03), color, 0.5 + 0.4 * pulse);
        g.strokeCircle(toPx(item.x), toPx(y), toPx(WEAPON_LOOK.ring * (1 + 0.08 * pulse)));
      }
      drawWeapon(g, item.kind, from, { x: 1, y: -0.12 }, WEAPON_LOOK.groundLength, color);
    }
  }

  /**
   * 꼬리 끝에 단 무기. 꼬리 끝 마디의 방향으로 무기의 닿는 거리만큼 뻗는다(판정과 같은 길이, sim/strike.ts).
   * 입으로 무는 무기(숨은 무기의 독니)는 꼬리 끝에 그리지 않는다. 독니는 아직 그림이 없다(2026-12-10 디자인 담당).
   */
  private drawTipWeapon(): void {
    const { weapon } = this.sim.tori;
    if (!weapon.id || this.sim.tori.tail.links.length === 0 || bitesWith(weapon.id, this.config.weapon.ownMoves)) return;
    // 걷기 프레임이 보이는 동안에는 그림 속 꼬리 끝에 단다. 계산한 꼬리는 그때 숨어 있고 그림의 꼬리와 자리가 다르다
    const tail = this.sim.toriLook().tail;
    const framed = this.frameTip();
    const tip = framed?.tip ?? tail[tail.length - 1];
    const before = framed?.back ?? tail[tail.length - 2] ?? tip;
    drawWeapon(this.tip, weapon.id, tip, { x: tip.x - before.x, y: tip.y - before.y }, Math.max(weapon.reach, WEAPON_LOOK.min), weapon.color);
  }
}

function weaponGroup(kind: WeaponId): 'weaponHidden' | 'weaponHeavy' | 'weaponQuick' | 'weaponCutter' {
  return ({ hidden: 'weaponHidden', heavy: 'weaponHeavy', quick: 'weaponQuick', cutter: 'weaponCutter' } as const)[kind];
}

/**
 * 무기 도형 하나. from에서 direction 쪽으로 length만큼 뻗는다. 숨은 무기는 마름모 날, 근접 강타 무기는 넓은 도끼날,
 * 빠른 무기는 가는 침, 덩굴을 끊는 무기는 벌어진 가위 날 둘이다.
 */
function drawWeapon(g: Phaser.GameObjects.Graphics, kind: WeaponId, from: Point, direction: Point, length: number, color: number): void {
  const size = Math.hypot(direction.x, direction.y) || 1;
  const [ux, uy] = [direction.x / size, direction.y / size];
  const at = (along: number, side: number): Point => ({ x: toPx(from.x + ux * along - uy * side), y: toPx(from.y + uy * along + ux * side) });
  const w = WEAPON_LOOK.width;
  const shapes: Point[][] = {
    hidden: [[at(0, 0), at(length * 0.45, w * 0.55), at(length, 0), at(length * 0.45, -w * 0.55)]],
    heavy: [[at(0, w * 0.2), at(length * 0.35, w * 0.25), at(length, w * 0.75), at(length, -w * 0.75), at(length * 0.35, -w * 0.25), at(0, -w * 0.2)]],
    quick: [[at(0, w * 0.2), at(length * 0.25, w * 0.28), at(length, 0), at(length * 0.25, -w * 0.28), at(0, -w * 0.2)]],
    cutter: [
      [at(0, 0.02), at(length, w * 0.65), at(length * 0.85, w * 0.15)],
      [at(0, -0.02), at(length, -w * 0.65), at(length * 0.85, -w * 0.15)],
    ],
  }[kind];
  g.lineStyle(toPx(WEAPON_LOOK.edgeWidth), WEAPON_LOOK.edge, 1);
  for (const shape of shapes) {
    g.fillStyle(color, 1);
    fillPolygon(g, shape);
    strokePolygon(g, shape);
  }
  // 꼬리 끝에 묶은 매듭
  const knot = at(0, 0);
  g.fillStyle(WEAPON_LOOK.edge, 1).fillCircle(knot.x, knot.y, toPx(0.035));
}

function fillPolygon(g: Phaser.GameObjects.Graphics, points: readonly Point[]): void {
  tracePath(g, points);
  g.fillPath();
}

function strokePolygon(g: Phaser.GameObjects.Graphics, points: readonly Point[]): void {
  tracePath(g, points);
  g.strokePath();
}

function tracePath(g: Phaser.GameObjects.Graphics, points: readonly Point[]): void {
  g.beginPath();
  points.forEach(({ x, y }, i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
  g.closePath();
}
