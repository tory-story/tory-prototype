import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import type { WeaponId } from '../config/weapons';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Guard } from '../sim/guards';
import type { Simulation } from '../sim/simulation';
import { groundWeapons } from '../sim/weapons';

/**
 * 경비 몬스터와 무기를 그린다(PLAN 10절 묶음 거). 디자인 담당의 그림이 올 때까지의 자리표시 도형이다.
 * 몬스터는 결투 상대처럼 상자 몸에 어두운 테를 두르고, 예고는 주황 깜빡임과 뒤로 젖히는 자세로, 밀친 뒤 쉬는 동안(칠 때)은 흐린 색으로 보여 준다.
 * 무기는 땅에 놓인 모습과 꼬리 끝에 단 모습을 같은 도형으로 그린다. 종류마다 모양과 색이 달라 글 없이 구분된다(무기의 이름은 화면에 띄우지 않는다).
 * 방을 다시 만들면 새로 만든다.
 */

/** 몬스터 색. 결투 상대(보라)와 보스(하늘색), 인물들과 겹치지 않는 벽돌색이다. */
const GUARD_COLORS = {
  body: 0xc77b58,
  armor: 0x8c4a33,
  warn: 0xff8a3d,
  open: 0xe8c3ae,
  hurt: 0xffffff,
  /** 꼬리가 방어구에 튕겼을 때. 하얀 번쩍임(맞음)과 구분되는 회색이다. */
  block: 0x8d9399,
  fallen: 0x6e4a3c,
  eye: 0x20262d,
  edge: 0x14110f,
};
const EDGE = 0.035;
/** 예고 중 색이 바뀌는 빠르기(1초에 몇 번). 결투 상대와 같다. */
const WARN_HZ = 8;
/** 예고 끝에 젖히는 거리와 웅크리는 높이, 밀칠 때 앞으로 숙이는 거리(m), 밀치는 자세를 보여 주는 시간(초) */
const POSE = { windupLean: 0.2, windupCrouch: 0.16, shoveLean: 0.25, shoveSeconds: 0.25, hitLean: 0.12 };
/** 밀치는 팔의 굵기, 붙는 높이(몸 높이에 대한 비율), 뻗는 길이(m) */
const ARM = { thickness: 0.24, height: 0.55, reach: 0.7 };
/** 쓰러져 넘어가는 시간과 그 뒤 흐려져 사라지는 시간(초) */
const FALL = { topple: 0.5, fade: 1 };
/**
 * 무기 도형. 길이는 꼬리 끝에서 앞으로 나간 거리(무기의 reach, 최소 min)이고 width는 가장 넓은 곳의 폭이다(m).
 * 땅에 놓이면 lift만큼 떠서 bob만큼 hz로 오르내리고, 주울 수 있으면 둘레에 고리를 띄운다.
 */
const WEAPON_LOOK = { min: 0.14, width: 0.12, edge: 0x14110f, edgeWidth: 0.025, lift: 0.22, bob: 0.04, hz: 0.8, ring: 0.3, groundLength: 0.4 };
const DEPTH = { guard: 15, ground: 16, tip: 21 };

export class GuardView {
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly guards: Phaser.GameObjects.Graphics;
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly tip: Phaser.GameObjects.Graphics;
  private time = 0;
  /** 걷기 프레임 속 꼬리 끝(ToriView.frameTailTip). 프레임이 숨어 있으면 null을 돌려준다. */
  private readonly frameTip: () => { tip: Point; back: Point } | null;

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig, frameTip: () => { tip: Point; back: Point } | null = () => null) {
    this.sim = sim;
    this.config = config;
    this.frameTip = frameTip;
    this.guards = scene.add.graphics().setDepth(DEPTH.guard);
    this.ground = scene.add.graphics().setDepth(DEPTH.ground);
    this.tip = scene.add.graphics().setDepth(DEPTH.tip);
  }

  update(dt: number): void {
    this.time += dt;
    for (const g of [this.guards, this.ground, this.tip]) g.clear();
    for (const guard of this.sim.guards.list) this.drawGuard(guard);
    this.drawGroundWeapons();
    this.drawTipWeapon();
  }

  destroy(): void {
    for (const g of [this.guards, this.ground, this.tip]) g.destroy();
  }

  // ---- 경비 몬스터 ----

  private drawGuard(guard: Guard): void {
    const { data, phase, elapsed } = guard;
    const { width: w, height: h, facing } = data;
    const { lean, crouch, color, arm } = this.look(guard);
    let alpha = 1;
    let fall = 0;
    if (phase === 'down') {
      fall = smooth(elapsed / FALL.topple);
      alpha = 1 - Math.min(1, Math.max(0, (elapsed - FALL.topple) / FALL.fade));
      if (alpha <= 0) return;
    }
    const place = placer(data.x, data.y, w, h, facing, lean, crouch, fall);
    const g = this.guards;
    g.fillStyle(GUARD_COLORS.edge, alpha);
    fillPolygon(g, [place(-w / 2 - EDGE, -EDGE), place(w / 2 + EDGE, -EDGE), place(w / 2 + EDGE, h + EDGE), place(-w / 2 - EDGE, h + EDGE)]);
    g.fillStyle(color, alpha);
    fillPolygon(g, [place(-w / 2, 0), place(w / 2, 0), place(w / 2, h), place(-w / 2, h)]);
    // 어깨를 덮은 갑옷과 허리띠. 쓰러지면 벗겨진 것처럼 뺀다
    if (phase !== 'down') {
      g.fillStyle(GUARD_COLORS.armor, alpha);
      fillPolygon(g, [place(-w / 2, h * 0.62), place(w / 2, h * 0.62), place(w / 2, h * 0.86), place(-w / 2, h * 0.86)]);
      fillPolygon(g, [place(-w / 2, h * 0.3), place(w / 2, h * 0.3), place(w / 2, h * 0.36), place(-w / 2, h * 0.36)]);
    }
    // 토리 쪽을 보는 눈 둘
    g.fillStyle(GUARD_COLORS.eye, alpha);
    for (const dx of [0.18, 0.36]) {
      const eye = place(facing * w * dx, h * 0.93);
      g.fillCircle(eye.x, eye.y, toPx(0.045));
    }
    if (arm !== 0) {
      const front = (facing * w) / 2;
      const y = h * ARM.height;
      const half = ARM.thickness / 2;
      const tip = front + facing * arm;
      const back = front - facing * w * 0.45;
      g.fillStyle(GUARD_COLORS.edge, alpha);
      fillPolygon(g, [place(back, y - half - EDGE), place(tip + facing * EDGE, y - half - EDGE), place(tip + facing * EDGE, y + half + EDGE), place(back, y + half + EDGE)]);
      g.fillStyle(GUARD_COLORS.armor, alpha);
      fillPolygon(g, [place(back, y - half), place(tip, y - half), place(tip, y + half), place(back, y + half)]);
    }
  }

  /**
   * 단계마다의 자세와 색. 예고 동안 깜빡이며 젖히고, 밀칠 때 팔을 뻗고, 쉬는 동안은 흐린 색이다. 방어구(config의 guard.armor)를
   * 두르면 흐린 색일 때만 꼬리가 들어간다. 맞으면 하얗게 번쩍이며 조금 젖히고, 꼬리가 튕기면 회색으로 번쩍이고 꿈쩍하지 않는다.
   */
  private look(guard: Guard): { lean: number; crouch: number; color: number; arm: number } {
    const { phase, elapsed, flash, blocked, data } = guard;
    const { guard: values } = this.config;
    const hurt = flash > 0;
    // 맞은 순간 뒤로 젖혔다가 번쩍임이 끝나며 돌아온다
    const recoil = hurt ? -data.facing * POSE.hitLean * (flash / Math.max(values.flashSeconds, 1e-3)) : 0;
    const tint = (color: number): number => (hurt ? GUARD_COLORS.hurt : blocked > 0 ? GUARD_COLORS.block : color);
    switch (phase) {
      case 'windup': {
        const t = smooth(elapsed / Math.max(values.windupSeconds, 1e-3));
        const on = Math.floor(elapsed * WARN_HZ * 2) % 2 === 0;
        const color = tint(on ? GUARD_COLORS.warn : GUARD_COLORS.body);
        return { lean: -data.facing * POSE.windupLean * t + recoil, crouch: POSE.windupCrouch * t, color, arm: -0.1 * t };
      }
      case 'recover': {
        // 밀친 직후에는 앞으로 숙이며 팔을 뻗고, 그 뒤로는 쉰다. 쉬는 동안 내내 흐린 색이라 그때 치면 된다는 것이 보인다
        const t = 1 - smooth(elapsed / POSE.shoveSeconds);
        return { lean: data.facing * POSE.shoveLean * t + recoil, crouch: 0, color: tint(GUARD_COLORS.open), arm: ARM.reach * t };
      }
      case 'down':
        return { lean: 0, crouch: 0, color: GUARD_COLORS.fallen, arm: 0 };
      default:
        return { lean: recoil, crouch: 0, color: tint(GUARD_COLORS.body), arm: 0 };
    }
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

  /** 꼬리 끝에 단 무기. 꼬리 끝 마디의 방향으로 무기의 닿는 거리만큼 뻗는다(판정과 같은 길이, sim/strike.ts). */
  private drawTipWeapon(): void {
    const { weapon } = this.sim.tori;
    if (!weapon.id || this.sim.tori.tail.links.length === 0) return;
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

/**
 * 몬스터 몸 안의 점(가로는 몸 가운데에서, 세로는 발밑에서 위로 잰 m)을 그릴 자리(px)로 옮기는 함수.
 * 발밑은 그대로 두고 위로 갈수록 lean만큼 옆으로 밀고 crouch만큼 낮춘다. fall(0~1)만큼 등 쪽 발밑 모서리를 축으로 뒤로 넘어간다.
 */
function placer(
  x: number,
  y: number,
  width: number,
  height: number,
  facing: number,
  lean: number,
  crouch: number,
  fall: number,
): (px: number, py: number) => Point {
  const angle = facing * (Math.PI / 2) * fall;
  const pivot = { x: (-facing * width) / 2, y: 0 };
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return (px, py) => {
    const up = py / height;
    const lx = px + lean * up - pivot.x;
    const ly = py * (1 - crouch / height) - pivot.y;
    // 위가 +인 몸 좌표를 돌린 뒤, 아래가 +인 방 좌표로 옮긴다
    const rx = lx * cos - ly * sin + pivot.x;
    const ry = lx * sin + ly * cos + pivot.y;
    return { x: toPx(x + rx), y: toPx(y - ry) };
  };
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

/** 0~1을 처음과 끝이 느리게 잇는다 */
function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}
