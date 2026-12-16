import Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Bush, Caterpillar } from '../sim/caterpillars';
import type { Simulation } from '../sim/simulation';
import { bushKey, caterpillarReady, coverKey, crawlKey } from './caterpillarArt';
import { BURN, BUSH_INDICES, bushShift, bushVertices, clingPose, COVER_ART, embersOf, PEEK_RATE, peekPose, WORM_ART, wormPose } from './caterpillarPose';
import type { Ember, WormPose } from './caterpillarPose';
import { mix } from './hazardView';
import { ART_PX_PER_M, FLAME_ART } from './weaponArt';

/**
 * 첫 전투의 천장 덤불과 애벌레(sim/caterpillars.ts)를 그린다. 모습의 셈은 view/caterpillarPose.ts에 있고, 여기는 그 셈대로 그림을 놓는다.
 * 덤불은 배경 바로 앞, 얼굴을 내민 애벌레는 덤불 뒤, 기어다니는 애벌레는 토리 뒤, 붙은 애벌레는 토리 앞이다.
 * 눈에 붙으면 큰 애벌레가 토리 둘레의 화면을 덮는다. 화면을 어둡게 하지는 않는다. 어두워지는 화면은 쓰러졌을 때만 쓴다(PLAN 6.1).
 */
const DEPTH = { peek: -9, bush: -8, fire: -7, crawl: 15, smoke: 16, leaf: 14, cling: 21.5, cover: 47 };
/** 떨어지는 애벌레가 이만큼(m) 내려오면 덤불 앞으로 나온다 */
const CLEAR_OF_LEAVES = 0.9;

type TintedMesh = Phaser.GameObjects.Mesh2D & { setTint(color: number): TintedMesh; setTintMode(mode: number): TintedMesh };

/** 흔들릴 때 떨어지는 잎. 색은 덤불 그림에서 골랐다(올리브, 자주, 밝은 줄기색) */
const LEAF = { colors: [0x8d7f47, 0x6f3036, 0x9a8a55, 0x7a3a3c], size: 0.1, fall: 1.1, rustle: 5, quake: 9 };
interface Leaf {
  x: number;
  y: number;
  age: number;
  life: number;
  drift: number;
  spin: number;
  size: number;
  color: number;
}

/** 연기 한 덩이의 그림. 가운데가 짙고 둘레가 옅다 */
const PUFF = { key: 'caterpillar-puff', px: 64, color: 0xb9b2a8 };
/** 피어오르는 연기. 반지름이 from에서 to까지(m) 커지며 rise만큼(m) 오른다. seconds는 한 덩이가 떠 있는 시간이다 */
interface Smoke {
  from: number;
  to: number;
  rise: number;
  alpha: number;
}
/** 애벌레가 타며 나는 연기와, 타는 덤불에서 나는 연기 */
const WORM_SMOKE: Smoke & { count: number; seconds: number } = { count: 8, seconds: 0.75, from: 0.14, to: 0.36, rise: 1.0, alpha: 1 };
const BUSH_SMOKE: Smoke = { from: 0.3, to: 0.75, rise: 1.1, alpha: 0.85 };

interface BushLook {
  mesh: TintedMesh | null;
  peek: Phaser.GameObjects.Image | null;
  /** 얼굴이 나온 정도(0~1) */
  out: number;
  drops: number;
  shake: Bush['shake'];
  embers: Ember[] | null;
  fires: Phaser.GameObjects.Image[];
  smokes: Phaser.GameObjects.Image[];
}

interface WormLook {
  image: Phaser.GameObjects.Image;
  smokes: Phaser.GameObjects.Image[];
  from: number;
}

/** 눈을 가리는 큰 그림의 지금 */
interface Cover {
  x: number;
  y: number;
  /** 덮은 정도(0~1) */
  on: number;
  facing: number;
  /** 털린 뒤 지난 시간(초). 붙어 있으면 null이다 */
  off: number | null;
  /** 털려 날아가는 쪽 */
  side: number;
}

export class CaterpillarView {
  private readonly scene: Phaser.Scene;
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly ready: boolean;
  private readonly bushes = new Map<Bush, BushLook>();
  private readonly worms = new Map<Caterpillar, WormLook>();
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly cover: Phaser.GameObjects.Image | null;
  private covering: Cover | null = null;
  private leaves: Leaf[] = [];
  private time = 0;

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.scene = scene;
    this.sim = sim;
    this.config = config;
    this.ready = caterpillarReady(scene);
    this.graphics = scene.add.graphics().setDepth(DEPTH.leaf);
    const any = sim.caterpillars.length > 0;
    this.cover = this.ready && any ? scene.add.image(0, 0, coverKey(1)).setDepth(DEPTH.cover).setVisible(false) : null;
    if (any) puffTexture(scene);
  }

  destroy(): void {
    this.graphics.destroy();
    this.cover?.destroy();
    for (const { mesh, peek, fires, smokes } of this.bushes.values()) for (const object of [mesh, peek, ...fires, ...smokes]) object?.destroy();
    for (const { image, smokes } of this.worms.values()) for (const object of [image, ...smokes]) object.destroy();
    this.bushes.clear();
    this.worms.clear();
  }

  /** dt는 세상의 시간이고, real은 실제 시간이다. 잔상을 고르는 위기에는 세상이 거의 멈추지만 눈을 가린 그림은 제때 걷힌다 */
  update(dt: number, real = dt): void {
    this.time += dt;
    const g = this.graphics.clear();
    const seen = new Set<Caterpillar>();
    for (const caterpillars of this.sim.caterpillars) {
      for (const bush of caterpillars.bushes) this.drawBush(bush, dt);
      for (const worm of caterpillars.list) {
        seen.add(worm);
        this.drawWorm(worm, caterpillars.floorY);
      }
    }
    // 눈이 가려진 채 위기를 맞으면 큰 그림이 잔상을 덮으므로, 고르고 돌아가는 동안에는 날려 보낸다
    const { recall } = this.sim;
    this.drawCover(!recall.active && this.sim.caterpillars.some(({ blinding }) => blinding), recall.active ? real : dt);
    for (const [worm, { image, smokes }] of this.worms) {
      if (seen.has(worm)) continue;
      for (const object of [image, ...smokes]) object.destroy();
      this.worms.delete(worm);
    }
    this.drawLeaves(g, dt);
  }

  // ---- 덤불 ----

  private lookOf(bush: Bush): BushLook {
    let look = this.bushes.get(bush);
    if (!look) {
      const mesh = this.ready
        ? (this.scene.add
            .mesh2d(toPx(bush.data.left), toPx(bush.data.top), bushKey(bush.data.art), bushVertices(bush, 0, toPx(1)), [...BUSH_INDICES], true)
            .setDepth(DEPTH.bush) as TintedMesh)
        : null;
      if (mesh) mesh.useOrderedIndices = true;
      const peek = this.ready ? this.scene.add.image(0, 0, crawlKey(1)).setDepth(DEPTH.peek).setVisible(false) : null;
      look = { mesh, peek, out: 0, drops: bush.drops, shake: null, embers: null, fires: [], smokes: [] };
      this.bushes.set(bush, look);
    }
    return look;
  }

  private drawBush(bush: Bush, dt: number): void {
    const look = this.lookOf(bush);
    const { mesh, peek } = look;
    if (bush.shake && bush.shake !== look.shake) this.shed(bush, bush.shake.kind === 'quake' ? LEAF.quake : LEAF.rustle);
    look.shake = bush.shake;
    // 떨어진 얼굴은 덤불에 남지 않는다
    if (bush.drops !== look.drops) look.out = 0;
    look.drops = bush.drops;
    const goal = bush.showing ? 1 : 0;
    look.out += (goal - look.out) * (1 - Math.exp(-dt * (goal ? PEEK_RATE.out : PEEK_RATE.in)));

    if (mesh) {
      const shown = bush.grown > 0 && !bush.burnt;
      mesh.setVisible(shown);
      if (shown) mesh.vertices = bushVertices(bush, this.time, toPx(1));
      if (bush.grown < 1) mesh.setAlpha(Math.min(1, bush.grown * 1.5));
      else if (!bush.burning) mesh.setAlpha(1);
    }
    if (peek) {
      const shown = look.out > 0.02 && !bush.burnt;
      peek.setVisible(shown);
      if (shown) {
        const { spot, data, shape } = bush;
        const at = { x: (spot.x - data.left) / shape.width, y: (spot.y - data.top) / shape.height };
        const shift = bushShift(bush.shake, at.x, at.y, this.time, data.left);
        this.place(peek, peekPose(bush, { x: spot.x + shift.x, y: spot.y + shift.y }, look.out, this.time));
      }
    }
    if (bush.burning) this.drawBurning(bush, look);
  }

  /** 불이 붙은 덤불. 불이 닿은 자리에서 불꽃이 번져 나가고, 덤불은 검게 그을리다 사라진다 */
  private drawBurning(bush: Bush, look: BushLook): void {
    const { burning, data, shape } = bush;
    if (!burning) return;
    look.embers ??= embersOf(shape, data.left, data.top, burning.at);
    const { share } = burning;
    if (look.mesh) {
      look.mesh.setTint(mix(0xffffff, 0x2a1a12, Math.min(1, share * 1.5))).setAlpha(1 - Math.max(0, (share - 0.6) / 0.4) ** 1.5);
    }
    const flames = this.scene.textures.exists(FLAME_ART[0].key);
    look.embers.forEach((ember, i) => {
      const age = (share - ember.lit) / BURN.life;
      const alive = age > 0 && age < 1 && share < 1;
      const grown = Math.sin(Math.PI * Math.min(1, Math.max(0, age))) ** 0.6;
      if (flames) {
        const frame = FLAME_ART[1 + (Math.floor(this.time * 14 + ember.seed) % 2)];
        const image = (look.fires[i] ??= this.scene.add.image(0, 0, frame.key).setDepth(DEPTH.fire));
        image.setVisible(alive);
        if (alive) {
          if (image.texture.key !== frame.key) image.setTexture(frame.key);
          const size = (1.5 * ember.size * grown * toPx(1)) / ART_PX_PER_M;
          image
            .setOrigin(frame.hold.x / frame.width, 0.5)
            .setPosition(toPx(ember.x), toPx(ember.y + 0.15))
            .setRotation(-Math.PI / 2 + 0.22 * Math.sin(this.time * 8 + ember.seed))
            .setScale((size * FLAME_ART[2].width) / frame.width, size * 1.2);
        }
      }
      // 연기는 두 자리에 하나씩, 불꽃보다 조금 늦게 피어오른다
      if (i % 2 === 1) return;
      const t = (share - ember.lit - 0.12) / 0.5;
      const smoke = (look.smokes[i / 2] ??= this.puff(DEPTH.fire + 0.5));
      this.drawPuff(smoke, ember.x + 0.15 * Math.sin(ember.seed), ember.y - 0.3, t, BUSH_SMOKE);
    });
    if (share < 1) return;
    for (const object of [...look.fires, ...look.smokes]) object.setVisible(false);
  }

  /** 흔들린 덤불에서 잎을 떨어뜨린다. 얼굴을 내민 자리 둘레에서 더 떨어진다 */
  private shed(bush: Bush, count: number): void {
    const { faces, width } = bush.shape;
    const { left, top } = bush.data;
    for (let i = 0; i < count; i += 1) {
      const near = bush.showing && i % 2 === 0 ? bush.face : Math.floor(Math.random() * faces.length);
      const [x, y] = faces[near] ?? [Math.random() * width, 0.5];
      this.leaves.push({
        x: left + Math.min(width - 0.2, Math.max(0.2, x + (Math.random() - 0.5) * 1.3)),
        y: top + y - Math.random() * 0.4,
        age: -Math.random() * 0.35,
        life: 1.3 + Math.random() * 0.8,
        drift: (Math.random() - 0.5) * 0.7,
        spin: (Math.random() - 0.5) * 7,
        size: LEAF.size * (0.75 + Math.random() * 0.6),
        color: LEAF.colors[Math.floor(Math.random() * LEAF.colors.length)],
      });
    }
  }

  private drawLeaves(g: Phaser.GameObjects.Graphics, dt: number): void {
    for (const leaf of this.leaves) leaf.age += dt;
    this.leaves = this.leaves.filter(({ age, life }) => age < life);
    for (const { x, y, age, life, drift, spin, size, color } of this.leaves) {
      if (age < 0) continue;
      const alpha = Math.min(1, (life - age) / 0.4);
      // 좌우로 하늘거리며 내려온다
      const at = { x: x + drift * age + 0.14 * Math.sin(age * 5 + spin), y: y + LEAF.fall * age + 0.5 * age * age };
      const angle = spin * age;
      const squash = 0.45 + 0.55 * Math.abs(Math.cos(age * 4 + spin));
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const points = LEAF_SHAPE.map(([px, py]) => {
        const [lx, ly] = [px * size, py * size * squash];
        return new Phaser.Math.Vector2(toPx(at.x + lx * cos - ly * sin), toPx(at.y + lx * sin + ly * cos));
      });
      g.fillStyle(color, alpha).fillPoints(points, true);
      g.lineStyle(toPx(0.012), mix(color, 0x1c1410, 0.55), alpha).strokePoints(points, true);
    }
  }

  // ---- 애벌레 ----

  private drawWorm(worm: Caterpillar, floorY: number): void {
    let look = this.worms.get(worm);
    if (!look) {
      look = { image: this.scene.add.image(0, 0, this.ready ? crawlKey(1) : PUFF.key), smokes: [], from: worm.y };
      this.worms.set(worm, look);
    }
    const { image } = look;
    if (worm.phase === 'clinging') {
      const { tori } = this.sim;
      const { torso, head } = this.sim.toriLook();
      image.setDepth(DEPTH.cling);
      this.place(image, clingPose(worm, torso, head, tori.facing, tori.position.y + tori.standDistance, this.time));
      return;
    }
    image.setDepth(worm.phase === 'falling' && worm.y - look.from < CLEAR_OF_LEAVES ? DEPTH.peek : worm.phase === 'shaken' ? DEPTH.cling : DEPTH.crawl);
    this.place(image, wormPose(worm, floorY, look.from));
    if (worm.phase !== 'burnt') return;
    for (let i = 0; i < WORM_SMOKE.count; i += 1) {
      const smoke = (look.smokes[i] ??= this.puff(DEPTH.smoke));
      const t = (worm.elapsed - i * 0.045) / WORM_SMOKE.seconds;
      this.drawPuff(smoke, worm.x + 0.3 * Math.sin(i * 2.4), worm.y - 0.15 - 0.03 * i, t, WORM_SMOKE);
    }
  }

  private place(image: Phaser.GameObjects.Image, pose: WormPose): void {
    const scale = toPx(1) / ART_PX_PER_M;
    if (this.ready) image.setTexture(crawlKey(pose.frame));
    image
      .setOrigin((pose.flip ? WORM_ART.width - WORM_ART.middle.x : WORM_ART.middle.x) / WORM_ART.width, WORM_ART.middle.y / WORM_ART.height)
      .setFlipX(pose.flip)
      .setPosition(toPx(pose.x), toPx(pose.y))
      .setRotation(pose.angle)
      .setScale(pose.sx * scale, pose.sy * scale)
      .setAlpha(pose.alpha)
      .setTint(mix(0xffffff, 0x1d1512, pose.char))
      .setVisible(pose.alpha > 0);
  }

  // ---- 눈을 가리는 큰 그림 ----

  /** 토리의 눈에 붙은 동안 큰 애벌레가 토리 둘레를 덮는다. 토리의 머리에서 튀어나오듯 커지고, 대시하면 반대쪽으로 날아간다 */
  private drawCover(blinding: boolean, dt: number): void {
    const image = this.cover;
    if (!image) return;
    const { cling } = this.config;
    const { torso, head } = this.sim.toriLook();
    const { facing } = this.sim.tori;
    const goal = { x: torso.x, y: torso.y - 0.5 };
    if (blinding) {
      if (!this.covering || this.covering.off !== null) this.covering = { x: head.x, y: head.y, on: 0, facing, off: null, side: -facing };
      this.covering.on = Math.min(1, this.covering.on + dt / 0.15);
      this.covering.side = -facing;
      const ease = 1 - Math.exp(-dt * 9);
      this.covering.x += (goal.x - this.covering.x) * ease;
      this.covering.y += (goal.y - this.covering.y) * ease;
    } else if (this.covering) {
      this.covering.off = (this.covering.off ?? 0) + dt;
      if (this.covering.off >= cling.coverSeconds) this.covering = null;
    }
    image.setVisible(this.covering !== null);
    if (!this.covering) return;
    const { x, y, on, off, side, facing: looking } = this.covering;
    const gone = off === null ? 0 : off / Math.max(cling.coverSeconds, 1e-3);
    const frame = Math.floor(this.time * 3.2) % 2 === 0 ? 1 : 2;
    const { width, height, body, middle } = COVER_ART;
    const view = this.scene.cameras.main.width;
    // 나타날 때 조금 커졌다 제 크기가 된다
    const pop = on < 1 ? 0.25 + 0.95 * Math.sin((Math.PI / 2) * on) : 1 + 0.02 * Math.sin(this.time * 9);
    const scale = ((cling.coverWidth * view) / body) * pop;
    const flip = looking > 0;
    image
      .setTexture(coverKey(frame))
      .setFlipX(flip)
      .setOrigin((flip ? width - middle.x : middle.x) / width, middle.y / height)
      .setPosition(toPx(x) + side * gone * view * 0.7, toPx(y) - gone * view * 0.12)
      .setRotation(0.05 * Math.sin(this.time * 4) + side * gone * 0.9)
      .setScale(scale)
      .setAlpha(cling.coverAlpha * Math.min(1, on * 2) * (1 - gone ** 2));
  }

  // ---- 연기 ----

  private puff(depth: number): Phaser.GameObjects.Image {
    return this.scene.add.image(0, 0, PUFF.key).setDepth(depth).setTint(PUFF.color).setVisible(false);
  }

  /** 연기 한 덩이. t(0~1) 동안 위로 오르며 커지고 옅어진다 */
  private drawPuff(image: Phaser.GameObjects.Image, x: number, y: number, t: number, { from, to, rise, alpha }: Smoke): void {
    const alive = t > 0 && t < 1;
    image.setVisible(alive);
    if (!alive) return;
    const radius = from + (to - from) * t;
    image
      .setPosition(toPx(x + 0.08 * Math.sin(t * 4 + x * 7)), toPx(y - rise * t))
      .setScale(toPx(radius * 2) / PUFF.px)
      .setAlpha(alpha * Math.min(1, t * 8) * (1 - t) ** 1.2);
  }
}

/** 잎 하나의 윤곽(-1~1). 덤불 그림의 잎처럼 끝이 세 갈래로 뾰족하고, 왼쪽의 오목한 곳이 잎자루가 붙던 자리다 */
const LEAF_SHAPE: readonly (readonly [number, number])[] = [
  [-0.55, 0],
  [-0.95, -0.5],
  [-0.4, -0.48],
  [-0.05, -0.98],
  [0.2, -0.38],
  [1.1, 0],
  [0.2, 0.38],
  [-0.05, 0.98],
  [-0.4, 0.48],
  [-0.95, 0.5],
];

/** 가운데가 짙고 둘레가 옅은 연기 한 덩이의 그림. 처음 쓸 때 한 번 만든다 */
function puffTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(PUFF.key)) return;
  const texture = scene.textures.createCanvas(PUFF.key, PUFF.px, PUFF.px);
  const context = texture?.getContext();
  if (!texture || !context) return;
  const half = PUFF.px / 2;
  const cloud = context.createRadialGradient(half, half, 0, half, half, half);
  for (const [at, alpha] of [[0, 0.9], [0.45, 0.55], [0.8, 0.14], [1, 0]] as const) cloud.addColorStop(at, `rgba(255,255,255,${alpha})`);
  context.fillStyle = cloud;
  context.fillRect(0, 0, PUFF.px, PUFF.px);
  texture.refresh();
}
