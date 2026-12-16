import Phaser from 'phaser';
import { FACTORY_GATE as LOOK } from '../config/factoryGateLook';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { VineWallData } from '../rooms/rooms';
import type { Simulation } from '../sim/simulation';
import { keyOf } from './edgePropsView';
import { fallingLeaf, mixStep, settle, standingLeaf, stepAt } from './factoryGatePose';
import type { GateStep, LeafPose } from './factoryGatePose';

/**
 * 폐품공장 입구의 철문 하나(#3). 문틀은 그대로 서 있고, 두 문짝과 빗장은 맞을 때마다 밀리고 기울다가 마지막 타에 쓰러진다.
 * 조각 그림은 연출 담당의 문짝 그림에서 나눈 것이다(tools/factory-gate-art.py). 튀는 조각은 그리는 쪽에서만 움직이는 장식이다.
 * 이미 부서진 문은 시뮬레이션에 없으므로(sim/breakables.ts) 방 데이터로 놓고, 찾지 못하면 쓰러진 모습으로 둔다.
 */

const DEPTH = { frame: 10.98, light: 10.982, leaf: 10.984, spill: 10.986, bar: 10.99, bits: 23 };
/** 쓰러진 뒤 시간을 더 세지 않는 때(초) */
const DONE = 10;
const PICTURES = ['factory-gate', 'factory-gate-leaf-left', 'factory-gate-leaf-right', 'factory-gate-bar', 'factory-gate-lock-off'];

interface Bit {
  kind: 'spark' | 'flake' | 'dust';
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  size: number;
  color: number;
  age: number;
  seconds: number;
}

const between = (from: number, to: number): number => from + Math.random() * (to - from);

export class FactoryGateView {
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly data: VineWallData;
  /** 그림 1px이 화면에서 몇 px인지 */
  private readonly scale: number;
  private readonly leaves: readonly [Phaser.GameObjects.Image, Phaser.GameObjects.Image];
  private readonly bar: Phaser.GameObjects.Image;
  private readonly light: Phaser.GameObjects.Graphics;
  private readonly spill: Phaser.GameObjects.Graphics;
  private readonly bits: Phaser.GameObjects.Graphics;
  private readonly still: readonly Phaser.GameObjects.Image[];
  private flying: Bit[] = [];
  private time = 0;
  /** 지난 프레임의 깎인 체력. 1이면 부서졌다 */
  private damage: number;
  private from: GateStep;
  /** 마지막으로 맞은 뒤와 부서진 뒤 지난 시간(초) */
  private sinceHit = DONE;
  private sinceBreak = 0;
  private landed = false;
  /** 튕겨 나간 빗장의 자리(m)와 빠르기 */
  private readonly loose = { x: 0, y: 0, vx: 0, vy: 0, angle: 0, spin: 0 };

  static ready(scene: Phaser.Scene): boolean {
    return PICTURES.every((file) => scene.textures.exists(keyOf(file)));
  }

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig, data: VineWallData) {
    this.sim = sim;
    this.config = config;
    this.data = data;
    this.scale = toPx(data.height) / LOOK.size.height;
    const { opening, lockOff } = LOOK;
    const put = (file: string, x: number, y: number, depth: number): Phaser.GameObjects.Image =>
      scene.add.image(this.px(x), this.py(y), keyOf(file)).setScale(this.scale).setDepth(depth);
    this.still = [
      put('factory-gate', 0, 0, DEPTH.frame).setOrigin(0, 0),
      put('factory-gate-lock-off', lockOff.x, lockOff.y, DEPTH.light).setOrigin(0, 0),
    ];
    this.leaves = [
      put('factory-gate-leaf-left', opening.left, opening.bottom, DEPTH.leaf).setOrigin(0, 1),
      put('factory-gate-leaf-right', opening.right, opening.bottom, DEPTH.leaf).setOrigin(1, 1),
    ];
    this.bar = put('factory-gate-bar', LOOK.bar.x, LOOK.bar.y, DEPTH.bar);
    this.light = scene.add.graphics().setDepth(DEPTH.light).setBlendMode(Phaser.BlendModes.ADD);
    this.spill = scene.add.graphics().setDepth(DEPTH.spill).setBlendMode(Phaser.BlendModes.ADD);
    this.bits = scene.add.graphics().setDepth(DEPTH.bits);
    this.damage = this.damageNow();
    this.from = stepAt(this.damage);
    if (this.damage >= 1) {
      this.sinceBreak = DONE;
      this.landed = true;
      Object.assign(this.loose, { x: data.x + 1.15, y: data.y - this.metres(LOOK.bar.half), angle: 0.04 });
    }
  }

  destroy(): void {
    for (const thing of [...this.still, ...this.leaves, this.bar, this.light, this.spill, this.bits]) thing.destroy();
  }

  update(dt: number): void {
    this.time += dt;
    const damage = this.damageNow();
    if (damage > this.damage + 1e-6) this.struck(damage);
    const broken = this.damage >= 1;
    this.sinceHit = Math.min(DONE, this.sinceHit + dt);
    if (broken) this.sinceBreak = Math.min(DONE, this.sinceBreak + dt);

    const step = mixStep(this.from, stepAt(this.damage), settle(this.sinceHit / LOOK.settleSeconds, LOOK.overshoot));
    const hit = broken ? 0 : Math.max(0, 1 - this.sinceHit / Math.max(this.config.breakable.flashSeconds, 1e-3));
    const shake = toPx(LOOK.shake * hit * Math.sin(this.time * 70));
    this.leaves.forEach((image, i) => {
      const right = i === 1;
      this.place(image, broken ? fallingLeaf(this.sinceBreak, right) : standingLeaf(step, right), right, shake, hit);
    });
    if (broken) this.throwBar(dt);
    else {
      this.bar.setPosition(this.px(LOOK.bar.x) + shake * 1.4, this.py(LOOK.bar.y + step.drop)).setRotation((step.tilt * Math.PI) / 180);
      this.flash(this.bar, hit, 1);
    }
    if (broken && !this.landed && this.sinceBreak >= LOOK.fall.lag + LOOK.fall.seconds) {
      this.landed = true;
      this.raiseDust();
    }
    this.drawLight(step.open, broken);
    this.drawBits(dt);
  }

  // ---- 자리 ----

  private metres(v: number): number {
    return (v * this.data.height) / LOOK.size.height;
  }

  /** 문틀 그림의 px을 세계의 화면 px로. 문틀은 벽의 발밑 가운데에 선다 */
  private px(x: number): number {
    return toPx(this.data.x) + (x - LOOK.size.width / 2) * this.scale;
  }

  private py(y: number): number {
    return toPx(this.data.y) + (y - LOOK.size.height) * this.scale;
  }

  private damageNow(): number {
    const wall = this.sim.breakables.walls.find(({ data }) => data.id === this.data.id);
    return wall?.closed ? 1 - wall.health / wall.data.health : 1;
  }

  private place(image: Phaser.GameObjects.Image, { scaleX, scaleY, lean, shade }: LeafPose, right: boolean, shake: number, hit: number): void {
    const { opening } = LOOK;
    image
      .setPosition(this.px(right ? opening.right : opening.left) + shake, this.py(opening.bottom))
      .setScale(this.scale * scaleX, this.scale * scaleY)
      .setRotation(right ? -lean : lean);
    this.flash(image, hit, shade);
  }

  private flash(image: Phaser.GameObjects.Image, hit: number, shade: number): void {
    const bright = Math.round(LOOK.flash * hit);
    if (bright > 0) image.setTint(bright * 0x010101).setTintMode(Phaser.TintModes.ADD);
    else image.setTint(Math.round(255 * Math.min(1, shade)) * 0x010101).setTintMode(Phaser.TintModes.MULTIPLY);
  }

  // ---- 맞은 순간 ----

  private struck(damage: number): void {
    this.from = stepAt(this.damage);
    this.damage = damage;
    this.sinceHit = 0;
    const broken = damage >= 1;
    const x = this.data.x;
    const y = this.data.y - this.metres(LOOK.size.height - LOOK.bar.y);
    // 맞은 쪽(토리 쪽)으로 불꽃이 더 많이 튄다
    const back = this.sim.tori.position.x < x ? -1 : 1;
    const { sparks, flakes } = LOOK;
    for (let i = 0; i < (broken ? sparks.broken : sparks.hit); i += 1) {
      const angle = between(-1.25, 0.5);
      const speed = between(2.5, broken ? 9 : 6.5);
      const side = Math.random() < 0.7 ? back : -back;
      this.add('spark', x + between(-0.2, 0.2), y + between(-0.15, 0.15), side * Math.cos(angle) * speed, Math.sin(angle) * speed, between(0.012, 0.024), sparks.color, sparks.seconds * between(0.5, 1));
    }
    for (let i = 0; i < (broken ? flakes.broken : flakes.hit); i += 1)
      this.add('flake', x + between(-0.3, 0.3), y + between(-0.3, broken ? 0.6 : 0.3), back * between(-1.4, 2.4), between(-4, -1.2), between(0.05, broken ? 0.15 : 0.09), flakes.colors[i % flakes.colors.length], flakes.seconds * between(0.8, 1));
    if (!broken) return;
    const { vx, vy, spin } = LOOK.barFly;
    Object.assign(this.loose, { x, y, vx: -back * vx, vy, angle: this.bar.rotation, spin: -back * spin });
  }

  private add(kind: Bit['kind'], x: number, y: number, vx: number, vy: number, size: number, color: number, seconds: number): void {
    this.flying.push({ kind, x, y, vx, vy, size, color, seconds, age: 0, angle: between(0, Math.PI), spin: between(-12, 12) });
  }

  private raiseDust(): void {
    const { count, seconds, color } = LOOK.dust;
    const half = this.metres((LOOK.opening.right - LOOK.opening.left) / 2);
    for (let i = 0; i < count; i += 1) {
      const t = (i / (count - 1)) * 2 - 1;
      this.add('dust', this.data.x + t * half, this.data.y - between(0.05, 0.25), t * 1.1, between(-0.5, -0.15), between(0.14, 0.28), color, seconds * between(0.7, 1));
    }
  }

  /** 튕겨 나간 빗장. 바닥에서 튀다가 누우면 그대로 둔다 */
  private throwBar(dt: number): void {
    const { gravity, bounce } = LOOK.barFly;
    const b = this.loose;
    const floor = this.data.y - this.metres(LOOK.bar.half);
    b.vy += gravity * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += b.spin * dt;
    if (b.y >= floor) {
      b.y = floor;
      b.vy = b.vy > 1 ? -b.vy * bounce : 0;
      b.vx *= 0.6;
      b.spin *= 0.4;
      // 바닥에 닿아 있으면 가장 가까운 눕는 각으로 기운다
      const flat = Math.round(b.angle / Math.PI) * Math.PI + 0.04;
      b.angle += (flat - b.angle) * (1 - Math.exp(-dt * 18));
    }
    this.bar.setPosition(toPx(b.x), toPx(b.y)).setRotation(b.angle);
    this.flash(this.bar, 0, 0.85);
  }

  // ---- 빛과 조각 ----

  private drawLight(open: number, broken: boolean): void {
    const { light, opening, bar } = LOOK;
    for (const g of [this.light, this.spill]) g.clear();
    const fade = broken ? Math.max(0, 1 - this.sinceBreak / light.faded) : 1;
    const inside = light.alpha * fade;
    if (inside <= 0) return;
    this.beam(this.light, bar.x, light.half, opening.top, opening.bottom, inside, light.color);
    const spill = broken ? light.spill * fade : light.spill * (0.5 + open * 3.5);
    this.beam(this.spill, bar.x, light.spillHalf * (1 + open * 3), opening.top + 20, opening.bottom, spill, light.color);
  }

  /** 가운데가 가장 밝고 좌우로 옅어지는 세로 빛. 위쪽은 안개에 묻혀 조금 어둡다 */
  private beam(g: Phaser.GameObjects.Graphics, x: number, half: number, top: number, bottom: number, alpha: number, color: number): void {
    const [left, mid, right] = [this.px(x - half), this.px(x), this.px(x + half)];
    const [y, height] = [this.py(top), this.py(bottom) - this.py(top)];
    const upper = alpha * LOOK.light.upper;
    g.fillGradientStyle(color, color, color, color, 0, upper, 0, alpha).fillRect(left, y, mid - left, height);
    g.fillGradientStyle(color, color, color, color, upper, 0, alpha, 0).fillRect(mid, y, right - mid, height);
  }

  private drawBits(dt: number): void {
    const g = this.bits.clear();
    const floor = this.data.y;
    for (const bit of this.flying) {
      bit.age += dt;
      const left = Math.max(0, 1 - bit.age / bit.seconds);
      if (bit.kind === 'dust') {
        bit.vx *= Math.exp(-dt * 2.5);
        bit.x += bit.vx * dt;
        bit.y += bit.vy * dt;
        g.fillStyle(bit.color, LOOK.dust.alpha * left).fillCircle(toPx(bit.x), toPx(bit.y), toPx(bit.size * (1.6 - 0.8 * left)));
        continue;
      }
      bit.vy += 11 * dt;
      bit.x += bit.vx * dt;
      bit.y += bit.vy * dt;
      if (bit.y > floor - bit.size / 2) {
        bit.y = floor - bit.size / 2;
        bit.vy = bit.vy > 1 ? -bit.vy * 0.35 : 0;
        bit.vx *= 0.6;
        bit.spin *= 0.5;
      }
      if (bit.kind === 'spark') {
        g.lineStyle(toPx(bit.size) * (0.5 + left), bit.color, Math.min(1, left * 1.6));
        g.lineBetween(toPx(bit.x), toPx(bit.y), toPx(bit.x - bit.vx * 0.028), toPx(bit.y - bit.vy * 0.028));
        continue;
      }
      bit.angle += bit.spin * dt;
      const [c, s] = [Math.cos(bit.angle) * bit.size, Math.sin(bit.angle) * bit.size];
      const at = (u: number, v: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(toPx(bit.x + u * c - v * s), toPx(bit.y + u * s + v * c));
      // 찢긴 쇳조각은 네모가 아니라 한쪽이 뾰족하다
      g.fillStyle(bit.color, Math.min(1, left * 3)).fillPoints([at(-0.6, -0.2), at(0.5, -0.32), at(0.75, 0.1), at(-0.3, 0.3)], true);
    }
    this.flying = this.flying.filter(({ age, seconds }) => age < seconds);
  }
}
