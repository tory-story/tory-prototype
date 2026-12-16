import Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Crate, VineWall } from '../sim/breakables';
import type { Simulation } from '../sim/simulation';
import { cratePaints, crateStackLayout, stackDamage, type StackedCrate, WOOD } from '../art/crate';
import { ROPE_CURTAIN_PICTURE, ropeCurtainPlaces, STEM_WALL_PICTURE, stemWallPlace } from '../art/propPictures';
import type { PropPicture } from '../art/propPictures';
import type { BushWallPiece } from './bushWall';
import { windAt } from './vineSway';
import { mix, px, thorns, vine, VINE } from './hazardView';
import { makePicture, pictureReady, showPicture } from './propPictures';
import { PropSurface } from './propSurface';
import { artReady, VINE_COLUMN_ART } from './weaponArt';
import { keyOf } from './edgePropsView';

/** 폐품공장 입구 철문 그림의 크기와 문짝의 왼쪽 위(그림 px, 문틀 그림 기준) */
const GATE = { width: 470, height: 823, door: { x: 144, y: 216 } };

/**
 * 꼬리나 불로 부수거나 여는 것을 그린다(PLAN 5절). #1의 나무상자, #3의 나무상자 더미, #4의 갈색 가시덤불, 무기로만 여는 문 둘이다.
 * 나무상자는 src/art/crate.ts의 도형 목록으로 그리고(npm run props로 본다), 가시덤불은 기획 담당의 갈색 덤불 그림으로 쌓는다.
 * #7 지붕의 줄기 벽과 #9 끝의 밧줄 발은 개발 담당이 나노바나나3로 만든 그림으로 그린다(art/propPictures.ts).
 * 부서진 조각과 무너지는 덤불은 그리는 쪽에서만 움직이는 장식이다. 방을 다시 만들면 새로 만든다.
 */

/** 나무상자는 길을 막지 않아 토리가 그 앞을 지나간다. 상자 더미와 가시덤불도 토리 뒤에 서고, 부서진 조각만 토리 앞으로 튄다. */
const DEPTH = { crate: 8, wall: 11, chips: 23 };
/** 판자 조각의 굵기(상자 한 변에 대한 비) */
const FRAME = 0.13;
/**
 * 나무상자 더미(#3). 맞으면 shake(m)만큼 흔들리고 금이 간 상자에서 판자 조각 hitChips개가 튄다. 열리면 상자마다 openChips개씩 튀며 무너진다.
 */
const STACK = { shake: 0.035, hitChips: 3, openChips: 4 };
/** 조각이 날아가는 시간(초)과 사라지기 시작하는 때, 땅에 튈 때 남는 빠르기 */
const CHIP = { seconds: 1.4, fade: 0.9, bounce: 0.35, gravity: 9.81 };
/**
 * 덩굴 벽. 굵은 줄기 strands개가 서로 엇갈려 땅에서 위로 오르고, weave(m)마다 가로로 감긴 덩굴이 줄기를 묶는다.
 * 맞으면 shake(m)만큼 흔들리고, 체력이 줄어든 만큼 줄기가 끊겨 위에서 늘어진다. 열리면 collapse초 동안 땅으로 주저앉는다.
 */
const WALL = { strands: 5, sway: 0.09, weave: 0.55, shake: 0.06, collapse: 0.6, scale: 1.7 };
/**
 * 덤불 그림으로 그린 가시덤불(view/bushWall.ts). 기획 담당의 갈색 덤불 그림만 쌓는다(PLAN 5절, 초록 덤불은 덩굴 덫에만 쓴다).
 * 뒷줄 덤불은 backShade를 곱해 어둡게 해 앞줄과 겹이 나뉘게 한다. 맞은 동안 모든 덤불에 flash(색의 한 채널, 0~255)를 더해 밝힌다.
 * 떨어지는 앞줄 덤불은 drop초 동안 토리 반대쪽으로 drift(m/s)만큼 밀리며 떨어지고 spin(라디안/초)으로 돌며 흐려진다.
 * 열리면 키가 squash만큼 눌리며 주저앉고, 그동안 burnt(타는 불빛)를 더한다. 그림이 올 때까지의 자리값이다.
 */
const BUSH_LOOK = {
  backShade: 0x9a8a84,
  flash: 0x50,
  drop: 0.7,
  gravity: 9.81,
  drift: 0.8,
  spin: 2.5,
  squash: 0.3,
  burnt: 0xb04010,
};

/** 나무상자 더미 하나 */
interface StackLook {
  crates: readonly StackedCrate[];
  surface: PropSurface;
  /** 캔버스의 가운데(벽의 발밑에서 잰 것)와 한 변(m) */
  center: Point;
  /** 지난 프레임의 상자마다의 금. 금이 늘어난 상자에서 조각을 튀긴다 */
  damage: number[];
  /** 무너져 조각을 튀겼는지 */
  scattered: boolean;
}

/** 덤불 그림으로 그리는 가시덤불 하나 */
interface BushWallLook {
  pieces: readonly BushWallPiece[];
  /** pieces와 같은 차례의 그림 */
  images: Phaser.GameObjects.Image[];
  /** 떨어지기 시작한 때(이 화면의 시간, 초). 덤불의 drop 차례로 찾는다 */
  dropped: Map<number, number>;
  /** 떨어지는 쪽. 처음 떨어질 때 토리의 반대쪽으로 정한다(+1이면 오른쪽) */
  away: number;
}

interface Chip {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  width: number;
  height: number;
  floor: number;
  age: number;
}

export class BreakableView {
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  /** 나무상자마다의 캔버스. 처음 그릴 때 만든다 */
  private readonly crateSurfaces = new Map<Crate, PropSurface>();
  /** 나무상자 더미. 처음 그릴 때 만든다 */
  private readonly stacks = new Map<VineWall, StackLook>();
  private readonly wall: Phaser.GameObjects.Graphics;
  private readonly chips: Phaser.GameObjects.Graphics;
  private time = 0;
  private flying: Chip[] = [];
  /** 지난 프레임에 부서져 있던 상자 */
  private readonly broken = new Set<Crate>();
  /** 열려서 주저앉는 중인 벽과 지난 시간(초) */
  private readonly falling = new Map<VineWall, number>();
  private readonly scene: Phaser.Scene;
  /** 덤불 그림으로 그리는 덩굴 벽. 처음 그릴 때 만든다 */
  private readonly bushWalls = new Map<VineWall, BushWallLook>();
  /** 그림 파일로 그리는 문(줄기 벽은 한 장, 밧줄 발은 매듭 위와 아래 두 장). 처음 그릴 때 만든다 */
  private readonly pictures = new Map<VineWall, Phaser.GameObjects.Image[]>();
  /** 맞아 번쩍이는 중인 철문. 맞은 순간에 한 번만 조각을 튀기려고 둔다 */
  private readonly gateHit = new Set<VineWall>();

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.scene = scene;
    this.sim = sim;
    this.config = config;
    this.wall = scene.add.graphics().setDepth(DEPTH.wall);
    this.chips = scene.add.graphics().setDepth(DEPTH.chips);
    // 처음부터 부서져 있거나 열려 있는 것은 조각을 튀기지 않는다
    for (const crate of sim.breakables.crates) if (crate.broken) this.broken.add(crate);
    for (const wall of sim.breakables.walls) if (!wall.closed) this.falling.set(wall, WALL.collapse);
  }

  update(dt: number): void {
    this.time += dt;
    for (const g of [this.wall, this.chips]) g.clear();
    const { crates, walls } = this.sim.breakables;
    // 방을 다시 만들어 없어진 상자와 벽의 그림은 지운다
    for (const [crate, surface] of this.crateSurfaces) {
      if (crates.includes(crate)) continue;
      surface.destroy();
      this.crateSurfaces.delete(crate);
    }
    for (const crate of crates) {
      if (crate.broken && !this.broken.has(crate)) {
        this.broken.add(crate);
        const { x, y, size } = crate.data;
        this.shatter(x, y - size / 2, size, y, 7);
      }
      this.drawCrate(crate);
    }
    for (const [wall, look] of this.bushWalls) {
      if (walls.includes(wall)) continue;
      for (const image of look.images) image.destroy();
      this.bushWalls.delete(wall);
    }
    for (const [wall, look] of this.stacks) {
      if (walls.includes(wall)) continue;
      look.surface.destroy();
      this.stacks.delete(wall);
    }
    for (const [wall, images] of this.pictures) {
      if (walls.includes(wall)) continue;
      for (const image of images) image.destroy();
      this.pictures.delete(wall);
    }
    for (const wall of walls) {
      if (!wall.closed && !this.falling.has(wall)) this.falling.set(wall, 0);
      const fall = this.falling.get(wall);
      if (fall !== undefined) this.falling.set(wall, Math.min(WALL.collapse, fall + dt));
      const shown = fall === undefined ? 0 : Math.min(1, fall / WALL.collapse);
      if (wall.data.look === 'crates') this.drawStack(wall, shown);
      else if (wall.data.look === 'bulb') this.drawFangGate(wall, shown);
      else if (wall.data.look === 'ropes') this.drawRopeGate(wall, shown);
      else if (wall.data.look === 'gate') this.drawGate(wall, shown);
      else if (!this.drawBushWall(wall, shown)) this.drawWall(wall, shown);
    }
    this.drawChips(dt);
  }

  destroy(): void {
    for (const g of [this.wall, this.chips]) g.destroy();
    for (const surface of this.crateSurfaces.values()) surface.destroy();
    this.crateSurfaces.clear();
    for (const look of this.stacks.values()) look.surface.destroy();
    this.stacks.clear();
    for (const look of this.bushWalls.values()) for (const image of look.images) image.destroy();
    this.bushWalls.clear();
    for (const images of this.pictures.values()) for (const image of images) image.destroy();
    this.pictures.clear();
  }

  // ---- 나무상자 ----

  /** 판자를 댄 나무상자(art/crate.ts). 가만히 있으므로 한 번 칠한 뒤 다시 칠하지 않는다. 부서지면 숨긴다. */
  private drawCrate(crate: Crate): void {
    let surface = this.crateSurfaces.get(crate);
    if (crate.broken) {
      surface?.hide();
      return;
    }
    const { x, y, size, id } = crate.data;
    if (!surface) {
      surface = new PropSurface(this.scene, size * 1.5, DEPTH.crate);
      this.crateSurfaces.set(crate, surface);
    }
    const seed = id.length * 31 + Math.round(x * 10);
    surface.show({ x, y: y - size / 2 }, () => cratePaints({ x, y: y - size / 2, size, angle: 0, damage: 0, seed, shadow: true }), this.config.look.detail, 1, 'crate');
  }

  /** (x, y)를 가운데로 한 변이 size인 상자에서 판자 조각 count개를 위와 옆으로 튀긴다. 조각은 floor(땅)에서 튀고 서서히 사라진다. */
  private shatter(x: number, y: number, size: number, floor: number, count: number): void {
    const from = this.sim.tori.position.x < x ? 1 : -1;
    const base = this.flying.length;
    for (let i = 0; i < count; i += 1) {
      const t = count > 1 ? i / (count - 1) : 0.5;
      const spread = t * 2 - 1;
      const k = base + i;
      this.flying.push({
        x: x + spread * size * 0.35,
        y: y + size * (0.2 - 0.4 * ((k * 3) % 7) / 6),
        vx: from * (1.2 + 1.6 * ((k * 5) % 7) / 6) + spread * 0.8,
        vy: -(2.2 + 1.8 * ((k * 4) % 7) / 6),
        angle: spread,
        spin: (i % 2 === 0 ? 1 : -1) * (6 + 4 * t),
        width: size * (i % 3 === 0 ? 0.62 : 0.38),
        height: size * FRAME * (i % 2 === 0 ? 1 : 0.75),
        floor,
        age: 0,
      });
    }
  }

  private drawChips(dt: number): void {
    const g = this.chips;
    for (const chip of this.flying) {
      chip.age += dt;
      chip.vy += CHIP.gravity * dt;
      chip.x += chip.vx * dt;
      chip.y += chip.vy * dt;
      chip.angle += chip.spin * dt;
      // 땅에 닿으면 조금 튀고 미끄러지다 멈춘다
      const bottom = chip.floor - chip.height / 2;
      if (chip.y > bottom) {
        chip.y = bottom;
        chip.vy = chip.vy > 1 ? -chip.vy * CHIP.bounce : 0;
        chip.vx *= 0.6;
        chip.spin *= 0.5;
      }
      const alpha = chip.age < CHIP.fade ? 1 : Math.max(0, 1 - (chip.age - CHIP.fade) / (CHIP.seconds - CHIP.fade));
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([sx, sy]) => {
        const [lx, ly] = [(sx * chip.width) / 2, (sy * chip.height) / 2];
        const [c, s] = [Math.cos(chip.angle), Math.sin(chip.angle)];
        return px({ x: chip.x + lx * c - ly * s, y: chip.y + lx * s + ly * c });
      });
      g.fillStyle(WOOD.edge, alpha);
      quad(g, corners);
      const center = px({ x: chip.x, y: chip.y });
      g.fillStyle(WOOD.body, alpha);
      quad(
        g,
        corners.map(({ x, y }) => ({ x: x + (center.x - x) * 0.25, y: y + (center.y - y) * 0.25 })),
      );
    }
    this.flying = this.flying.filter(({ age }) => age < CHIP.seconds);
  }

  // ---- 나무상자 더미 ----

  /**
   * #3의 나무상자 더미(art/crate.ts, PLAN 8.2). 맞을 때마다 흔들리며 밝아지고, 깎인 체력만큼 꼬리가 닿는 높이의 앞줄 상자부터 금이 가고
   * 판자가 빠진다. 금이 늘어난 상자에서는 판자 조각이 튄다. 열리면(fall이 0보다 크면) 모든 상자가 조각으로 흩어지고 더미는 사라진다.
   */
  private drawStack(wall: VineWall, fall: number): void {
    let look = this.stacks.get(wall);
    const { x, y, width, height, health: full } = wall.data;
    if (!look) {
      const crates = crateStackLayout(wall.data.id, width, height);
      const lefts = crates.map((c) => c.x - c.size * 0.75);
      const rights = crates.map((c) => c.x + c.size * 0.75);
      const [left, right] = [Math.min(...lefts), Math.max(...rights)];
      const top = Math.min(...crates.map((c) => c.y - c.size * 0.75));
      const side = Math.max(right - left, -top + 0.2);
      look = {
        crates,
        surface: new PropSurface(this.scene, side, DEPTH.wall),
        center: { x: (left + right) / 2, y: top / 2 },
        damage: crates.map(() => 0),
        // 처음부터 열려 있던 더미는 조각을 튀기지 않는다
        scattered: fall >= 1,
      };
      this.stacks.set(wall, look);
    }
    if (fall > 0) {
      if (!look.scattered) {
        look.scattered = true;
        for (const crate of look.crates) this.shatter(x + crate.x, y + crate.y, crate.size, y, STACK.openChips);
      }
      look.surface.hide();
      return;
    }
    const damage = stackDamage(look.crates, wall.health, full);
    damage.forEach((level, i) => {
      if (level <= look.damage[i]) return;
      const crate = look.crates[i];
      this.shatter(x + crate.x, y + crate.y, crate.size * 0.6, y, STACK.hitChips);
    });
    look.damage = damage;
    const hit = wall.flash > 0 ? wall.flash / Math.max(this.config.breakable.flashSeconds, 1e-3) : 0;
    const shake = STACK.shake * hit * Math.sin(this.time * 70);
    const stamp = hit > 0 ? null : `stack-${damage.join('')}`;
    const crates = look.crates;
    look.surface.show(
      { x: x + look.center.x, y: y + look.center.y },
      () => crates.flatMap((crate, i) => cratePaints({ x: x + crate.x + shake, y: y + crate.y, size: crate.size, angle: crate.angle, damage: damage[i], seed: crate.seed, flash: hit, shadow: i === 0 })),
      this.config.look.detail,
      1,
      stamp,
    );
  }

  // ---- 가시덤불(예전의 덩굴 벽) ----

  /**
   * 덩굴 벽. 줄기는 땅에서 위 끝까지 물결치며 오르고, 가로 덩굴이 줄기 사이를 엇갈려 묶는다. 깎인 체력만큼 줄기가 끊겨 위에서 늘어지고
   * 밑동만 남는다. 맞은 동안 흔들리며 밝아진다. 열리면(fall 0~1) 줄기가 아래로 주저앉으며 흐려진다.
   */
  // ---- 무기로만 여는 문(2026-12-15) ----

  /**
   * 독니로 무는 줄기 벽(rooms.ts의 opensWith 'hidden'). 땅에서 솟은 살진 자줏빛 줄기 넷에 숨은 무기의 분홍(weaponHidden.color) 꽃망울이 맺혀,
   * 독니의 색과 짝을 이룬다(슈퍼 메트로이드의 문 색과 무기 색처럼, 새 계획 4절 1번). 줄기는 어두운 바탕, 가운데 색, 왼쪽 위의 밝은 줄을 겹쳐
   * 둥글게 보이게 하고, 꽃망울도 테두리, 바탕, 밝은 면, 반짝임을 겹친다. 물리면 회갈색으로 시들며 위에서부터 주저앉는다.
   * 2026-12-15 오후부터는 같은 색의 줄기 그림(art/propPictures.ts)으로 그리고, 위의 도형은 그림을 불러오지 못했을 때만 쓴다.
   */
  private drawFangGate(wall: VineWall, wither: number): void {
    if (wither >= 1) {
      this.hidePictures(wall);
      return;
    }
    const g = this.wall;
    const { x, y, height } = wall.data;
    const pink = this.config.weaponHidden.color;
    const hit = wall.flash > 0 ? wall.flash / Math.max(this.config.breakable.flashSeconds, 1e-3) : 0;
    const shake = WALL.shake * hit * Math.sin(this.time * 70);
    if (pictureReady(this.scene, STEM_WALL_PICTURE)) {
      const [image] = this.picturesOf(wall, STEM_WALL_PICTURE, 1);
      showPicture(image, stemWallPlace(wall.data, wither, hit, shake, this.wind(x) / height));
      return;
    }
    const alpha = 1 - wither * wither;
    const dead = 0x4a4038;
    const tone = (color: number): number => mix(mix(color, dead, wither), 0xffffff, 0.45 * hit);
    const top = y - height * (1 - 0.85 * wither);
    const STEMS = [
      { dx: -0.32, bend: 0.1, width: 0.15, reach: 0.93 },
      { dx: -0.1, bend: -0.08, width: 0.19, reach: 1 },
      { dx: 0.13, bend: 0.07, width: 0.17, reach: 0.97 },
      { dx: 0.33, bend: -0.1, width: 0.14, reach: 0.9 },
    ];
    const pointsOf = (stem: (typeof STEMS)[number], k: number): Point[] => {
      const out: Point[] = [];
      const sway = 0.03 * Math.sin(this.time * 1.3 + k * 1.7);
      for (let i = 0; i <= 12; i += 1) {
        const t = i / 12;
        const bend = stem.bend * Math.sin(t * Math.PI) + sway * t * t;
        out.push({ x: toPx(x + stem.dx + bend + shake), y: toPx(y - (y - top) * stem.reach * t) });
      }
      return out;
    };
    const stroke = (points: readonly Point[], width: number, color: number, shift = 0): void => {
      g.lineStyle(toPx(width), color, alpha);
      g.beginPath();
      points.forEach((p, i) => (i === 0 ? g.moveTo(p.x + shift, p.y) : g.lineTo(p.x + shift, p.y)));
      g.strokePath();
    };
    STEMS.forEach((stem, k) => {
      const points = pointsOf(stem, k);
      stroke(points, stem.width, tone(0x2b1124));
      stroke(points, stem.width * 0.68, tone(0x5e2550));
      stroke(points, stem.width * 0.22, tone(0x9a4b80), -toPx(stem.width * 0.18));
      // 마디. 줄기를 가로지르는 짧은 어두운 줄
      for (let i = 2; i < points.length - 1; i += 3) {
        const p = points[i];
        g.lineStyle(toPx(0.02), tone(0x220d1c), alpha);
        g.lineBetween(p.x - toPx(stem.width * 0.4), p.y, p.x + toPx(stem.width * 0.4), p.y - toPx(0.02));
      }
    });
    // 꽃망울. 줄기마다 둘씩, 높이를 엇갈려 맺힌다
    const BULBS = [
      [0, 0.28, 0.12], [0, 0.71, 0.1], [1, 0.47, 0.14], [1, 0.9, 0.12], [2, 0.18, 0.11], [2, 0.62, 0.13], [3, 0.38, 0.11], [3, 0.82, 0.1],
    ] as const;
    for (const [k, along, radius] of BULBS) {
      const points = pointsOf(STEMS[k], k);
      const p = points[Math.round(along * 12)];
      const r = toPx(radius * (1 - 0.5 * wither));
      const swell = 1 + 0.04 * Math.sin(this.time * 2.2 + k + along * 5);
      g.fillStyle(tone(0x3d1030), alpha).fillCircle(p.x, p.y, r * 1.18 * swell);
      g.fillStyle(tone(mix(pink, 0x000000, 0.35)), alpha).fillCircle(p.x, p.y, r * swell);
      g.fillStyle(tone(pink), alpha).fillCircle(p.x - r * 0.12, p.y - r * 0.14, r * 0.78 * swell);
      g.fillStyle(tone(mix(pink, 0xffffff, 0.5)), alpha).fillCircle(p.x - r * 0.32, p.y - r * 0.36, r * 0.3);
      g.fillStyle(0xffffff, alpha * 0.8 * (1 - wither)).fillCircle(p.x - r * 0.42, p.y - r * 0.46, r * 0.1);
    }
  }

  /**
   * 표창으로 끊는 밧줄 발(rooms.ts의 opensWith 'cutter'). 화면 위 밖에서 내려온 굵은 밧줄 다섯 가닥이 땅까지 늘어지고, 표창이 날아오는 높이에
   * 덩굴을 끊는 무기의 하늘색(weaponCutter.color)으로 감은 매듭이 있다. 밧줄은 꼰 무늬(어두운 빗금)와 밝은 줄로 둥글게 보이게 한다.
   * 끊기면 매듭 위는 위로 감겨 올라가고 아래는 땅으로 흘러내린다.
   * 2026-12-15 오후부터는 하늘색 매듭이 있는 밧줄 그림(art/propPictures.ts)으로 그리고, 위의 도형은 그림을 불러오지 못했을 때만 쓴다.
   * 그림은 매듭 띠의 가운데에서 위아래 두 장으로 잘라 놓아, 끊기면 그 자리에서 갈라진다.
   */
  /**
   * 폐품공장 입구의 철문(2026-12-16 연출 담당, assets/props/factory-gate*.png). 문틀은 그대로 서 있고, 문짝은 맞으면 흔들리며 밝아지고
   * 금 간 조각을 튀긴다. 열리면(open 0~1) 문짝이 위로 말려 올라가며 흐려지고 어두운 입구가 드러난다. 그림이 없으면 나무상자 더미로 그린다.
   * 그림은 문의 키(height)에 맞춰 놓는다. 문짝의 자리는 그림에서 잰 값(GATE)이다
   */
  private drawGate(wall: VineWall, open: number): void {
    if (!this.scene.textures.exists(keyOf('factory-gate')) || !this.scene.textures.exists(keyOf('factory-gate-door'))) {
      this.drawStack(wall, open);
      return;
    }
    const { x, y, height } = wall.data;
    let images = this.pictures.get(wall);
    if (!images) {
      images = [
        this.scene.add.image(0, 0, keyOf('factory-gate')).setOrigin(0.5, 1).setDepth(DEPTH.wall - 0.02),
        this.scene.add.image(0, 0, keyOf('factory-gate-door')).setOrigin(0, 0).setDepth(DEPTH.wall - 0.01),
      ];
      this.pictures.set(wall, images);
    }
    const [frame, door] = images;
    const scale = toPx(height) / GATE.height;
    const hit = wall.flash > 0 ? wall.flash / Math.max(this.config.breakable.flashSeconds, 1e-3) : 0;
    const shake = WALL.shake * hit * Math.sin(this.time * 70);
    if (hit > 0 && !this.gateHit.has(wall)) this.shatter(x, y - height * 0.45, 0.5, y, STACK.hitChips);
    if (hit > 0) this.gateHit.add(wall);
    else this.gateHit.delete(wall);
    frame.setPosition(toPx(x), toPx(y)).setScale(scale).setVisible(true);
    const left = toPx(x) - (GATE.width / 2) * scale + GATE.door.x * scale;
    const top = toPx(y) - GATE.height * scale + GATE.door.y * scale;
    // 열리면 문짝이 위로 말려 올라가며(세로로 줄며) 흐려진다
    const lift = open * open;
    door
      .setPosition(left + toPx(shake), top)
      .setScale(scale, scale * (1 - lift))
      .setAlpha(1 - lift)
      .setVisible(open < 1);
    const bright = Math.round(BUSH_LOOK.flash * hit) * 0x010101;
    if (bright > 0) door.setTint(bright).setTintMode(Phaser.TintModes.ADD);
    else door.clearTint();
  }

  private drawRopeGate(wall: VineWall, cut: number): void {
    if (cut >= 1) {
      this.hidePictures(wall);
      return;
    }
    const g = this.wall;
    const { x, y } = wall.data;
    const cyan = this.config.weaponCutter.color;
    const hit = wall.flash > 0 ? wall.flash / Math.max(this.config.breakable.flashSeconds, 1e-3) : 0;
    const shake = WALL.shake * hit * Math.sin(this.time * 70);
    if (pictureReady(this.scene, ROPE_CURTAIN_PICTURE)) {
      const images = this.picturesOf(wall, ROPE_CURTAIN_PICTURE, 2);
      ropeCurtainPlaces(wall.data, cut, hit, shake).forEach((place, i) => showPicture(images[i], place));
      return;
    }
    const alpha = 1 - cut * cut;
    const tone = (color: number): number => mix(color, 0xffffff, 0.4 * hit);
    // 매듭의 높이(땅에서 m). 표창은 꼬리 끝 관절 높이(땅에서 0.3~0.6m)로 날아간다
    const KNOT = { low: 0.25, high: 0.75 };
    const ROPES = [-0.36, -0.18, 0, 0.18, 0.36];
    const rise = 5 * cut * cut;
    const slump = cut;
    const rope = (rx: number, from: number, to: number, k: number): void => {
      if (to <= from) return;
      const sway = 0.025 * Math.sin(this.time * 0.9 + k * 1.3);
      const sx = toPx(rx + sway + shake);
      const [top, bottom] = [toPx(y - to), toPx(y - from)];
      g.fillStyle(tone(0x3e2c18), alpha).fillRect(sx - toPx(0.05), top, toPx(0.1), bottom - top);
      g.fillStyle(tone(0x86653c), alpha).fillRect(sx - toPx(0.036), top, toPx(0.072), bottom - top);
      g.fillStyle(tone(0xc2a06c), alpha).fillRect(sx - toPx(0.026), top, toPx(0.016), bottom - top);
      // 꼰 무늬
      g.lineStyle(toPx(0.014), tone(0x2e2012), alpha);
      const step = toPx(0.11);
      for (let py = bottom - step * 0.5; py > top; py -= step) g.lineBetween(sx - toPx(0.036), py + toPx(0.03), sx + toPx(0.036), py - toPx(0.03));
    };
    ROPES.forEach((dx, k) => {
      // 매듭 위의 밧줄(화면 위 밖 9m까지). 끊기면 위로 감겨 올라간다
      rope(x + dx, KNOT.high + rise, 9 + rise, k);
      // 매듭 아래. 끊기면 땅으로 흘러내려 짧아진다
      rope(x + dx * (1 + slump), 0, KNOT.low * (1 - slump), k);
    });
    if (cut > 0) return;
    // 하늘색 매듭. 다섯 가닥을 한데 감아 맨 띠이고, 위아래 테두리와 감은 줄로 입체를 낸다
    const left = toPx(x - 0.46 + shake);
    const right = toPx(x + 0.46 + shake);
    const [top, bottom] = [toPx(y - KNOT.high), toPx(y - KNOT.low)];
    g.fillStyle(tone(mix(cyan, 0x000000, 0.55)), 1).fillRect(left - toPx(0.02), top - toPx(0.02), right - left + toPx(0.04), bottom - top + toPx(0.04));
    g.fillStyle(tone(mix(cyan, 0x000000, 0.25)), 1).fillRect(left, top, right - left, bottom - top);
    g.fillStyle(tone(cyan), 1).fillRect(left, top + toPx(0.04), right - left, (bottom - top) * 0.45);
    g.lineStyle(toPx(0.018), tone(mix(cyan, 0x000000, 0.5)), 1);
    for (let i = 1; i < 6; i += 1) {
      const t = top + ((bottom - top) * i) / 6;
      g.lineBetween(left, t, right, t - toPx(0.03));
    }
    g.fillStyle(tone(mix(cyan, 0xffffff, 0.6)), 0.9).fillRect(left + toPx(0.05), top + toPx(0.05), toPx(0.18), toPx(0.03));
  }

  /** 자리 x(m)의 덩굴 꼭대기가 바람에 밀린 거리(m). 길의 덫과 같은 바람이다(view/vineSway.ts) */
  private wind(x: number): number {
    const { vineSway, vineSwayHz } = this.config.hazard;
    return vineSway * windAt(this.time, x, vineSwayHz);
  }

  /** 문 하나의 그림 count장. 처음 부를 때 만든다 */
  private picturesOf(wall: VineWall, picture: PropPicture, count: number): Phaser.GameObjects.Image[] {
    let images = this.pictures.get(wall);
    if (!images) {
      images = Array.from({ length: count }, () => makePicture(this.scene, picture, DEPTH.wall));
      this.pictures.set(wall, images);
    }
    return images;
  }

  private hidePictures(wall: VineWall): void {
    for (const image of this.pictures.get(wall) ?? []) image.setVisible(false);
  }

  private drawWall(wall: VineWall, fall: number): void {
    if (fall >= 1) return;
    const g = this.wall;
    const { x, y, width, height, health: full } = wall.data;
    const hit = wall.flash > 0 ? wall.flash / Math.max(this.config.breakable.flashSeconds, 1e-3) : 0;
    const shake = WALL.shake * hit * Math.sin(this.time * 70);
    const alpha = 1 - fall;
    // 주저앉을 때는 위가 먼저 내려온다
    const top = y - height * (1 - fall * fall);
    const cut = Math.round((1 - wall.health / Math.max(full, 1e-6)) * WALL.strands);
    // 끊는 순서: 가운데에서 바깥으로
    const order = [2, 1, 3, 0, 4];
    const strandX = (k: number): number => x - width / 2 + (width * k) / (WALL.strands - 1);
    const strand = (k: number, from: number, to: number): Point[] => {
      const points: Point[] = [];
      const steps = Math.max(4, Math.round(((from - to) / height) * 24));
      for (let i = 0; i <= steps; i += 1) {
        const yy = from + ((to - from) * i) / steps;
        const phase = k * 1.7 + (yy - y) * 2.3;
        points.push({ x: strandX(k) + WALL.sway * Math.sin(phase) + shake, y: yy });
      }
      return points;
    };
    for (let k = 0; k < WALL.strands; k += 1) {
      const broken = order.indexOf(k) < cut;
      if (!broken) {
        const points = strand(k, y + 0.05, top);
        vine(g, points, alpha, WALL.scale);
        thorns(g, points, alpha);
        continue;
      }
      // 끊긴 줄기: 위에서 늘어진 쪽과 땅의 밑동, 끊긴 자리는 밝은 속이 보인다
      const hang = strand(k, top, top + (y - top) * 0.45);
      const stub = strand(k, y + 0.05, y - Math.min(0.35, (y - top) * 0.2));
      for (const part of [hang, stub]) {
        vine(g, part, alpha, WALL.scale);
        const end = part[part.length - 1];
        g.fillStyle(VINE.light, alpha);
        g.fillCircle(toPx(end.x), toPx(end.y), toPx(0.05));
      }
    }
    // 가로로 감긴 덩굴. 왼쪽 아래에서 오른쪽 위로, 그다음 줄은 거꾸로 엇갈린다.
    for (let row = 0, yy = y - WALL.weave * 0.6; yy > top + 0.2; row += 1, yy -= WALL.weave) {
      const tilt = (row % 2 === 0 ? 1 : -1) * 0.18;
      const points: Point[] = [];
      for (let i = 0; i <= 8; i += 1) {
        const t = i / 8;
        points.push({
          x: x - width / 2 - 0.08 + (width + 0.16) * t + shake,
          y: yy + tilt * (t - 0.5) + 0.05 * Math.sin(t * Math.PI * 3 + row),
        });
      }
      vine(g, points, alpha, 0.85);
    }
    // 맞은 동안 밝아진다
    if (hit > 0) {
      g.fillStyle(mix(VINE.light, 0xffffff, 0.4), 0.35 * hit * alpha);
      g.fillRect(toPx(x - width / 2 - 0.12 + shake), toPx(top), toPx(width + 0.24), toPx(y - top));
    }
  }

  /**
   * 가시덤불을 기획 담당의 갈색 덤불 그림으로 그린다(view/bushWall.ts, 2026-12-12). 설정의 frames.wallBushArt를 껐거나 그림을 아직
   * 불러오지 못했으면 false를 내, 예전처럼 코드로 그리게 한다. 맞은 동안 흔들리며 밝아지고, 깎인 체력만큼 앞줄 덤불이 떨어진다.
   * 열리면(fall 0~1) 위가 먼저 내려오며 주저앉고 흐려진다.
   */
  private drawBushWall(wall: VineWall, fall: number): boolean {
    let look = this.bushWalls.get(wall);
    if (!this.config.frames.wallBushArt || !artReady(this.scene, [VINE_COLUMN_ART])) {
      for (const image of look?.images ?? []) image.setVisible(false);
      return false;
    }
    if (fall >= 1) {
      for (const image of look?.images ?? []) image.setVisible(false);
      return true;
    }
    look ??= this.makeBushWall(wall);
    // 2026-12-16 연출 담당: 덤불을 쌓는 대신 세로 덩굴 한 장(VINE_COLUMN_ART)을 벽의 키에 맞춰 세운다. 맞으면 흔들리며 밝아지고,
    // 열리면(fall 0~1) 위가 먼저 내려오며 주저앉고 흐려진다
    const { x, y, height } = wall.data;
    const hit = wall.flash > 0 ? wall.flash / Math.max(this.config.breakable.flashSeconds, 1e-3) : 0;
    const shake = WALL.shake * hit * Math.sin(this.time * 70);
    const scale = toPx(height) / VINE_COLUMN_ART.height;
    const bright = Math.round(BUSH_LOOK.flash * hit) * 0x010101;
    const image = look.images[0];
    image
      .setPosition(toPx(x + shake), toPx(y))
      .setScale(scale, scale * (1 - fall * fall) * (1 - BUSH_LOOK.squash * fall))
      .setAlpha(1 - fall)
      .setVisible(true);
    if (wall.data.burnOnly === true && fall > 0) image.setTint(BUSH_LOOK.burnt).setTintMode(Phaser.TintModes.ADD);
    else if (bright > 0) image.setTint(bright).setTintMode(Phaser.TintModes.ADD);
    else image.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    return true;
  }

  /** 덤불 벽의 그림(세로 덩굴 한 장)을 만든다 */
  private makeBushWall(wall: VineWall): BushWallLook {
    const image = this.scene.add
      .image(0, 0, VINE_COLUMN_ART.key)
      .setOrigin(VINE_COLUMN_ART.hold.x / VINE_COLUMN_ART.width, VINE_COLUMN_ART.hold.y / VINE_COLUMN_ART.height)
      .setDepth(DEPTH.wall)
      .setVisible(false);
    const look: BushWallLook = { pieces: [], images: [image], dropped: new Map(), away: 1 };
    this.bushWalls.set(wall, look);
    return look;
  }
}
/** 화면 px의 네 점으로 된 사각형을 칠한다 */
function quad(g: Phaser.GameObjects.Graphics, [a, b, c, d]: readonly Point[]): void {
  g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
  g.fillTriangle(a.x, a.y, c.x, c.y, d.x, d.y);
}
