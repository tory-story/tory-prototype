import type Phaser from 'phaser';
import { drawThorn, THORN } from '../art/thorn';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { BackdropData, Point } from '../rooms/rooms';
import type { Beam, BossPart, ThornBed } from '../sim/arenaDevices';
import type { Duel } from '../sim/duel';
import type { Box } from '../sim/opponent';
import type { Simulation } from '../sim/simulation';
import { BACKDROP_DEPTH } from './backdrops';
import { drawTemporary } from './roomView';

/**
 * 보스전 결투장의 장치(sim/arenaDevices.ts)와 분위기를 그린다(2026-12-16).
 * 뒤의 거대한 기계에 달린 큰 등 둘이 켜져 바닥을 빛으로 쓸고, 바닥에서 가시가 솟는다. 싸움의 부분이 넘어갈수록 배경이 어두워지고 등이 밝아진다.
 * 빛은 기계의 등과 같은 연둣빛 하양이다. 무기 상성의 색(빨강, 분홍, 하늘색)과 보스의 예고(노랑)와 겹치지 않는다.
 */
const LIGHT = { core: 0xf6ffe0, body: 0xc9ff8f, deep: 0x7fe06a };
/** 배경 그림(gi-arena)에서 등의 자리와 크기(그림 폭과 높이에 대한 비율). 앞의 둘이 바닥을 쓰는 큰 등이고 나머지는 함께 밝아진다 */
const LAMPS: readonly { x: number; y: number; size: number }[] = [
  { x: 0.489, y: 0.365, size: 1 },
  { x: 0.747, y: 0.365, size: 1 },
  { x: 0.618, y: 0.18, size: 0.62 },
  { x: 0.618, y: 0.275, size: 0.62 },
];
const DEPTH = { shade: BACKDROP_DEPTH + 0.3, lamp: BACKDROP_DEPTH + 0.4, beam: -7, floor: 9, thorn: 12, spark: 22, mote: 23 };
/** 부분마다 배경을 어둡게 덮는 정도와 등이 켜진 정도 */
const MOOD = { shade: [0, 0.22, 0.46], lamp: [0.12, 0.3, 0.55], ease: 1.6, color: 0x04110f };
const KEYS = { glow: 'arena-glow', thorn: 'arena-thorn' };
/** 빛기둥을 가로로 나눠 그리는 조각 수. 가운데가 밝고 가장자리로 갈수록 번지게 한다 */
const RAY_SLICES = 26;
/** 바닥에 닿은 빛의 자리 */
const SPOT = { shards: 6, scorch: 1.1 };
/** 번지는 가시가 솟고 들어가는 시간(초)과 사이의 거리(m) */
const SPROUT = { rise: 0.07, stay: 0.12, sink: 0.26, every: 0.27 };
const FALL = { seconds: 1.1, gravity: 16 };
/** Phaser.TintModes의 MULTIPLY와 FILL. 테스트가 이 파일을 불러도 Phaser를 실행하지 않게 값으로 적는다 */
const TINT_MULTIPLY = 0;
const TINT_FILL = 1;
const MOTES = 26;

const smooth = (t: number): number => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};
/** 끝에서 조금 넘쳤다 돌아오는 곡선. 가시가 튀어나오는 느낌을 낸다 */
const pop = (t: number): number => {
  const u = Math.min(1, Math.max(0, t)) - 1;
  return 1 + 2.4 * u * u * u + 1.4 * u * u;
};

interface Sprout {
  x: number;
  born: number;
  variant: number;
  size: number;
}

/** 쓰고 되돌려 놓는 그림들. 프레임마다 begin으로 처음부터 다시 쓴다 */
class Pool {
  private used = 0;
  private readonly images: Phaser.GameObjects.Image[] = [];
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly depth: number,
    private readonly blend: 'ADD' | 'NORMAL',
  ) {}

  begin(): void {
    this.used = 0;
  }

  next(key: string): Phaser.GameObjects.Image {
    let image = this.images[this.used];
    if (!image) {
      image = this.scene.add.image(0, 0, key).setDepth(this.depth);
      if (this.blend === 'ADD') image.setBlendMode('ADD');
      this.images.push(image);
    }
    this.used += 1;
    return image.setTexture(key).setVisible(true).setRotation(0).setAlpha(1).setFlipX(false).clearTint();
  }

  end(): void {
    for (let i = this.used; i < this.images.length; i += 1) this.images[i].setVisible(false);
  }

  destroy(): void {
    for (const image of this.images) image.destroy();
  }
}

function makeTextures(scene: Phaser.Scene): void {
  const paint = (key: string, width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): void => {
    if (scene.textures.exists(key)) return;
    const texture = scene.textures.createCanvas(key, width, height);
    if (!texture) return;
    draw(texture.getContext());
    texture.refresh();
  };
  paint(KEYS.glow, 256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.72)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });
  for (let i = 0; i < THORN.variants; i += 1) paint(`${KEYS.thorn}-${i}`, THORN.width, THORN.height, (ctx) => drawThorn(ctx, i));
}

/** 자리마다 늘 같은 값이 나오는 난수(0~1) */
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

export class ArenaView {
  private readonly shade: Phaser.GameObjects.Rectangle | null = null;
  private readonly lamps: Pool;
  private readonly beams: Phaser.GameObjects.Graphics;
  private readonly thorns: Pool;
  private readonly glows: Pool;
  private readonly floor: Phaser.GameObjects.Graphics;
  private readonly sparks: Phaser.GameObjects.Graphics;
  private readonly perches: Phaser.GameObjects.Graphics;
  private readonly picture: BackdropData | undefined;
  private readonly duel: Duel | undefined;
  private time = 0;
  /** 배경이 어두운 정도와 등이 켜진 정도 */
  private dark = 0;
  private readonly lit = [0, 0, 0, 0];
  /** 빛이 지나간 자국. x와 지난 시간(초) */
  private scorch: { x: number; age: number }[] = [];
  private sprouts: Sprout[] = [];
  private sprouted = new WeakMap<object, number>();
  private falling: { box: Box; spin: number }[] = [];
  private fallen = 0;
  private known: Box[] = [];

  constructor(
    scene: Phaser.Scene,
    private readonly sim: Simulation,
    private readonly config: GameConfig,
    backdrop: boolean,
  ) {
    makeTextures(scene);
    this.duel = sim.duels.find(({ devices }) => devices !== null);
    this.picture = backdrop && this.duel ? (sim.roomData.backdrops ?? []).find(({ file }) => file === 'gi-arena') : undefined;
    if (this.picture) {
      const { x, y, width, height } = this.picture;
      this.shade = scene.add
        .rectangle(toPx(x), toPx(y), toPx(width), toPx(height), MOOD.color)
        .setOrigin(0, 0)
        .setDepth(DEPTH.shade)
        .setAlpha(0);
    }
    this.lamps = new Pool(scene, DEPTH.lamp, 'ADD');
    this.beams = scene.add.graphics().setDepth(DEPTH.beam).setBlendMode('ADD');
    this.thorns = new Pool(scene, DEPTH.thorn, 'NORMAL');
    this.glows = new Pool(scene, DEPTH.mote, 'ADD');
    this.perches = scene.add.graphics().setDepth(DEPTH.floor);
    this.floor = scene.add.graphics().setDepth(DEPTH.floor);
    this.sparks = scene.add.graphics().setDepth(DEPTH.spark).setBlendMode('ADD');
  }

  destroy(): void {
    for (const object of [this.shade, this.lamps, this.beams, this.thorns, this.glows, this.perches, this.floor, this.sparks]) object?.destroy();
  }

  update(realDt: number): void {
    const { duel } = this;
    if (!duel?.devices) return;
    const dt = realDt * this.sim.timeScale;
    this.time += dt;
    for (const pool of [this.lamps, this.thorns, this.glows]) pool.begin();
    for (const g of [this.beams, this.floor, this.sparks, this.perches]) g.clear();
    const { beams, beds } = duel.devices;
    const part = duel.phase === 'won' ? 1 : duel.opponent.part;
    this.drawMood(part, beams, dt);
    this.scorch = this.scorch.map(({ x, age }) => ({ x, age: age + dt })).filter(({ age }) => age < SPOT.scorch);
    for (const beam of beams) this.drawBeam(beam, duel.data.floorY);
    this.drawScorch(duel.data.floorY);
    for (const bed of beds) this.drawBed(bed, duel.data.floorY);
    this.drawSprouts(duel);
    this.drawFalling(duel, dt);
    if (part > 1 && duel.phase === 'fighting') this.drawMotes(duel, part);
    for (const pool of [this.lamps, this.thorns, this.glows]) pool.end();
  }

  /** 등의 자리(m) */
  private lampAt(i: number): Point | null {
    const { picture } = this;
    return picture ? { x: picture.x + LAMPS[i].x * picture.width, y: picture.y + LAMPS[i].y * picture.height } : null;
  }

  private drawMood(part: BossPart, beams: readonly Beam[], dt: number): void {
    const ease = 1 - Math.exp(-dt * MOOD.ease);
    const fighting = this.duel?.phase === 'fighting' || this.duel?.phase === 'downed';
    const charging = beams.length > 0 ? Math.max(...beams.map(({ charge }) => charge)) : 0;
    // 등이 차오르는 동안 둘레가 어두워져 빛이 어디서 오는지 눈에 띈다
    this.dark += ((fighting ? MOOD.shade[part - 1] : 0) + 0.2 * charging - this.dark) * Math.max(ease, beams.length > 0 ? 1 - Math.exp(-dt * 4) : 0);
    this.shade?.setAlpha(Math.min(0.7, this.dark));
    LAMPS.forEach(({ size }, i) => {
      const at = this.lampAt(i);
      if (!at) return;
      const beam = beams.find(({ lamp }) => lamp === i);
      const idle = fighting ? MOOD.lamp[part - 1] : 0;
      const target = beam ? 0.35 + 0.65 * beam.charge : idle;
      this.lit[i] += (target - this.lit[i]) * (1 - Math.exp(-dt * (beam ? 9 : 3)));
      const on = this.lit[i];
      if (on < 0.02) return;
      const flicker = beam && beam.charge < 1 ? 0.82 + 0.18 * Math.sin(this.time * (14 + 30 * beam.charge)) : 0.95 + 0.05 * Math.sin(this.time * 2.3 + i);
      const halo = toPx((1.5 + 2.2 * on) * size);
      this.lamps.next(KEYS.glow).setPosition(toPx(at.x), toPx(at.y)).setDisplaySize(halo, halo).setTint(LIGHT.body).setAlpha(0.75 * on * flicker);
      const core = toPx((0.7 + 0.5 * on) * size);
      this.lamps.next(KEYS.glow).setPosition(toPx(at.x), toPx(at.y)).setDisplaySize(core, core).setTint(LIGHT.core).setAlpha(on * flicker);
      // 차오르는 동안 등으로 모여드는 고리
      if (beam && beam.charge < 1) {
        const ring = (beam.charge * 3) % 1;
        const r = toPx((1.5 - 1.15 * ring) * size);
        this.sparks.lineStyle(toPx(0.05), LIGHT.body, 0.5 * ring * beam.charge).strokeCircle(toPx(at.x), toPx(at.y), r);
      }
    });
  }

  /** 등에서 바닥으로 내리꽂는 빛. 차오르는 동안은 가늘게 떨며 시작할 자리를 짚고, 쓸 때 굵어진다 */
  private drawBeam(beam: Beam, floorY: number): void {
    const { width, height } = this.config.bossBeam;
    const lamp = this.lampAt(beam.lamp) ?? { x: beam.x, y: floorY - 6 };
    const on = beam.sweeping;
    const charge = smooth(beam.charge);
    const power = on ? 1 : 0.16 + 0.34 * charge * (0.6 + 0.4 * Math.sin(this.time * 34));
    const foot = { x: beam.x, y: floorY + 0.04 };
    // 아래 끝이 바닥 선에 딱 맞게 조각마다 등에서 바닥까지 세모로 긋는다
    const ray = (wide: number, tint: number, alpha: number, sharp: number): void => {
      for (let i = 0; i < RAY_SLICES; i += 1) {
        const [a, b] = [(i / RAY_SLICES) * 2 - 1, ((i + 1) / RAY_SLICES) * 2 - 1];
        const soft = Math.max(0, 1 - Math.abs((a + b) / 2)) ** sharp;
        const streak = 0.85 + 0.15 * Math.sin(i * 2.7 + this.time * 9);
        this.beams.fillStyle(tint, Math.min(1, alpha * soft * streak));
        this.beams.beginPath();
        this.beams.moveTo(toPx(lamp.x + a * wide * 0.2), toPx(lamp.y));
        this.beams.lineTo(toPx(lamp.x + b * wide * 0.2), toPx(lamp.y));
        this.beams.lineTo(toPx(foot.x + b * wide), toPx(foot.y));
        this.beams.lineTo(toPx(foot.x + a * wide), toPx(foot.y));
        this.beams.closePath().fillPath();
      }
    };
    const half = on ? width * 0.95 : width * (0.2 + 0.35 * charge);
    ray(half * 1.5, LIGHT.deep, 0.34 * power, 1.3);
    ray(half, LIGHT.body, 0.62 * power, 1.6);
    if (on) ray(half * 0.42, LIGHT.core, 0.95, 0.7);

    // 바닥에 닿은 자리. 쓰는 동안에는 닿으면 다치는 폭과 높이만큼 빛이 타오른다
    const glow = toPx(on ? width * 2.6 : width * (0.8 + charge));
    this.glows.next(KEYS.glow).setPosition(toPx(foot.x), toPx(floorY - 0.06)).setDisplaySize(glow, glow * 0.42).setTint(LIGHT.body).setAlpha(0.85 * power);
    if (!on) {
      // 쓸고 갈 쪽을 가리키는 화살 셋이 바닥을 흐른다
      for (let i = 0; i < 3; i += 1) {
        const t = (this.time * 1.4 + i / 3) % 1;
        const x = foot.x + beam.direction * (0.5 + t * 1.5);
        const alpha = charge * Math.sin(Math.PI * t) * 0.9;
        this.sparks.lineStyle(toPx(0.055), LIGHT.body, alpha);
        this.sparks.beginPath();
        this.sparks.moveTo(toPx(x - beam.direction * 0.12), toPx(floorY - 0.26));
        this.sparks.lineTo(toPx(x), toPx(floorY - 0.14));
        this.sparks.lineTo(toPx(x - beam.direction * 0.12), toPx(floorY - 0.02));
        this.sparks.strokePath();
      }
      return;
    }
    this.scorch.push({ x: beam.x, age: 0 });
    for (let i = 0; i < SPOT.shards; i += 1) {
      const share = (i + 0.5) / SPOT.shards;
      const x = foot.x + (share - 0.5) * width;
      const lick = 0.62 + 0.38 * Math.sin(this.time * 31 + i * 2.4);
      const top = floorY - height * (1 - Math.abs(share - 0.5) * 0.9) * lick;
      const lean = -beam.direction * 0.14 * lick;
      const half = (width / SPOT.shards) * 0.9;
      this.sparks.fillStyle(LIGHT.deep, 0.5).fillTriangle(toPx(x - half), toPx(floorY), toPx(x + half), toPx(floorY), toPx(x + lean), toPx(top - 0.05));
      this.sparks.fillStyle(LIGHT.core, 0.9).fillTriangle(toPx(x - half * 0.5), toPx(floorY), toPx(x + half * 0.5), toPx(floorY), toPx(x + lean), toPx(top + 0.1));
    }
    for (let i = 0; i < 7; i += 1) {
      const t = (this.time * (2.2 + hash(i)) + hash(i + 9)) % 1;
      const x = foot.x - beam.direction * (0.2 + t * (0.6 + hash(i + 3) * 0.7));
      const y = floorY - 0.1 - Math.sin(Math.PI * t) * (0.4 + 0.6 * hash(i + 5));
      this.sparks.fillStyle(LIGHT.core, 1 - t).fillCircle(toPx(x), toPx(y), toPx(0.035 * (1 - t) + 0.01));
    }
  }

  /** 빛이 지나간 바닥에 남아 식어 가는 자국 */
  private drawScorch(floorY: number): void {
    for (const { x, age } of this.scorch) {
      const left = 1 - age / SPOT.scorch;
      this.sparks.fillStyle(LIGHT.deep, 0.3 * left * left).fillRect(toPx(x - 0.06), toPx(floorY - 0.05), toPx(0.12), toPx(0.06));
    }
  }

  private thorn(x: number, floorY: number, height: number, wide: number, variant: number, lean: number, flip: boolean, ghost = 0): void {
    if (height <= 0.01) return;
    const image = this.thorns.next(`${KEYS.thorn}-${variant % THORN.variants}`);
    // 솟기 전에는 솟을 자리와 키를 빛으로만 비친다
    if (ghost > 0) image.setTint(LIGHT.body).setTintMode(TINT_FILL).setAlpha(ghost);
    else image.setTintMode(TINT_MULTIPLY);
    image
      .setOrigin(0.5, 1)
      .setPosition(toPx(x), toPx(floorY + 0.03))
      .setDisplaySize(toPx(wide), toPx(height))
      .setRotation(lean)
      .setFlipX(flip);
  }

  /** 가시 바닥. 예고 동안 구역의 바닥이 들썩이고 가시 끝이 비어져 나와 떨다가, 한꺼번에 솟는다 */
  private drawBed(bed: ThornBed, floorY: number): void {
    const { height } = this.config.bossBed;
    const g = this.floor;
    const width = bed.right - bed.left;
    const warn = smooth(bed.warning);
    const waiting = bed.grown === 0 && bed.warning < 1;
    const blink = 0.6 + 0.4 * Math.sin(this.time * (10 + 22 * warn));
    const alpha = waiting ? (0.35 + 0.6 * warn) * blink : 0.75 * bed.grown;
    // 구역의 폭을 바닥에서 위로 번지며 옅어지는 빛과 바닥의 띠로 보인다
    for (let i = 0; i < 8; i += 1) {
      g.fillStyle(LIGHT.deep, 0.26 * alpha * (1 - i / 8) ** 1.6).fillRect(toPx(bed.left), toPx(floorY - (height * (i + 1)) / 8), toPx(width), toPx(height / 8));
    }
    g.fillStyle(LIGHT.body, alpha).fillRect(toPx(bed.left), toPx(floorY - 0.08), toPx(width), toPx(0.1));
    const count = Math.max(4, Math.round(width / 0.58));
    for (let i = 0; i < count; i += 1) {
      const seed = i + Math.round(bed.left * 10);
      const x = bed.left + ((i + 0.5) / count) * width + (hash(seed) - 0.5) * 0.12;
      const tall = height * (0.82 + 0.36 * hash(seed + 4));
      const peek = 0.22 * warn * (0.75 + 0.25 * Math.sin(this.time * 24 + i * 1.7));
      // 가운데에서 바깥으로 조금씩 늦게 솟는다
      const late = Math.abs((i + 0.5) / count - 0.5) * 0.35;
      const grown = waiting ? 0 : pop(Math.min(1, bed.grown * (1 + late) - late));
      const jitter = waiting ? Math.sin(this.time * 40 + i * 2.9) * 0.012 * warn : 0;
      const [lean, flip] = [(hash(seed + 7) - 0.5) * 0.24, hash(seed + 2) > 0.5];
      if (waiting) this.thorn(x, floorY, tall, 0.74, seed, lean, flip, (0.1 + 0.28 * warn) * blink);
      this.thorn(x + jitter, floorY, waiting ? peek : Math.max(0, tall * grown), 0.74, seed, lean, flip);
      if (waiting && hash(i + Math.floor(this.time * 9) * 13) > 0.72) {
        g.fillStyle(0x1b2b27, 0.8).fillCircle(toPx(x + (hash(i + 31) - 0.5) * 0.3), toPx(floorY - 0.08 - 0.16 * hash(i + Math.floor(this.time * 9))), toPx(0.03));
      }
    }
  }

  /** 보스가 덮친 자리에서 번지는 가시. 맞는 자리가 지나가는 곳마다 가시가 솟았다 바로 들어간다 */
  private drawSprouts(duel: Duel): void {
    const { width, height } = duel.opponent.data.wave;
    for (const wave of duel.waves) {
      const front = wave.x + (wave.direction * width) / 2;
      const last = this.sprouted.get(wave) ?? wave.x - wave.direction * SPROUT.every * 2;
      if (Math.abs(front - last) < SPROUT.every) continue;
      this.sprouted.set(wave, front);
      this.sprouts.push({ x: front - wave.direction * 0.1, born: this.time, variant: Math.round(hash(front) * 99), size: 0.85 + 0.35 * hash(front + 1) });
    }
    this.sprouts = this.sprouts.filter(({ born }) => this.time - born < SPROUT.rise + SPROUT.stay + SPROUT.sink);
    for (const { x, born, variant, size } of this.sprouts) {
      const t = this.time - born;
      const grown = t < SPROUT.rise ? pop(t / SPROUT.rise) : 1 - smooth((t - SPROUT.rise - SPROUT.stay) / SPROUT.sink);
      this.thorn(x, duel.data.floorY, height * 1.25 * size * grown, 0.5, variant, (hash(variant) - 0.5) * 0.3, variant % 2 === 0);
      this.floor.fillStyle(0xb7c9bd, 0.28 * (1 - t / 0.45)).fillCircle(toPx(x), toPx(duel.data.floorY - 0.07), toPx(0.12 + 0.3 * t));
    }
  }

  /** 매달리는 부분이 끝나면 발판이 덩굴에서 떨어져 바닥에 부딪혀 흩어진다 */
  private drawFalling(duel: Duel, dt: number): void {
    const now = [...duel.perches, ...duel.steps].map(({ box }) => box);
    if (now.length === 0 && this.known.length > 0 && duel.opponent.finale) {
      this.falling = this.known.map((box, i) => ({ box, spin: (hash(i + 3) - 0.5) * 1.4 }));
      this.fallen = 0;
    }
    this.known = now;
    if (this.falling.length === 0) return;
    this.fallen += dt;
    if (this.fallen > FALL.seconds) {
      this.falling = [];
      return;
    }
    const g = this.perches;
    for (const { box, spin } of this.falling) {
      const drop = 0.5 * FALL.gravity * this.fallen ** 2;
      const room = duel.data.floorY - box.bottom;
      const landed = drop >= room;
      const landAt = Math.sqrt((2 * room) / FALL.gravity);
      const since = Math.max(0, this.fallen - landAt);
      const alpha = landed ? Math.max(0, 1 - since / 0.35) : 1;
      if (alpha <= 0) continue;
      const turn = spin * Math.min(this.fallen, landAt) * 0.35;
      const center = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 + Math.min(drop, room) };
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      const [hw, hh] = [(box.right - box.left) / 2, (box.bottom - box.top) / 2];
      const corner = (x: number, y: number): Point => ({ x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos });
      g.setAlpha(alpha);
      drawTemporary(g, [corner(-hw, -hh), corner(hw, -hh), corner(hw, hh), corner(-hw, hh)]);
      if (landed) {
        for (let i = 0; i < 6; i += 1) {
          const out = (i / 5 - 0.5) * (hw * 2 + since * 4);
          this.floor.fillStyle(0xaab9ae, 0.3 * alpha).fillCircle(toPx(center.x + out), toPx(duel.data.floorY - 0.1 - since * 0.8 * hash(i)), toPx(0.12 + since * 0.5));
        }
      }
    }
  }

  /** 싸움이 깊어지면 바람을 타고 흐르는 빛 알갱이. 끝 부분에서는 더 많고 빠르다 */
  private drawMotes(duel: Duel, part: BossPart): void {
    const { left, right, floorY } = duel.data;
    const count = part === 3 ? MOTES : MOTES / 2;
    const speed = part === 3 ? 1.5 : 0.5;
    for (let i = 0; i < count; i += 1) {
      const span = right - left;
      const x = left + ((hash(i) * span + this.time * speed * (0.5 + hash(i + 50))) % span);
      const rise = (hash(i + 20) * 5 + this.time * (0.15 + 0.3 * hash(i + 70))) % 5;
      const y = floorY - 0.2 - rise + 0.14 * Math.sin(this.time * 1.3 + i);
      const edge = Math.min(1, (x - left) / 0.8, (right - x) / 0.8, rise / 0.6, (5 - rise) / 1.2);
      const size = toPx(0.07 + 0.12 * hash(i + 90));
      this.glows.next(KEYS.glow).setPosition(toPx(x), toPx(y)).setDisplaySize(size, size).setTint(LIGHT.body).setAlpha(0.55 * Math.max(0, edge) * (0.6 + 0.4 * Math.sin(this.time * 2 + i * 1.9)));
    }
  }
}
