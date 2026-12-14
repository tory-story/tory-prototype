import Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Crate, VineWall } from '../sim/breakables';
import type { Simulation } from '../sim/simulation';
import { BUSH_WALL, bushWallLayout, type BushWallPiece, droppedCount } from './bushWall';
import { mix, px, strokeLine, thorns, vine, VINE } from './hazardView';
import { ART_PX_PER_M, artReady, BUSH_ART } from './weaponArt';

/**
 * 꼬리로 쳐서 부수거나 여는 것을 그린다(PLAN 2.7, 10절 묶음 너). #1의 나무상자와 #3의 덩굴 벽이다.
 * 디자인 담당의 그림이 올 때까지 코드로 그린 자리표시이고, 색 띠 대신 겹친 면과 선으로 그늘과 결을 낸다.
 * 부서진 조각과 무너지는 덩굴은 그리는 쪽에서만 움직이는 장식이다. 방을 다시 만들면 새로 만든다.
 */

/** 나무상자는 길을 막지 않아 토리가 그 앞을 지나간다. 덩굴 벽도 토리 뒤에 서고, 부서진 조각만 토리 앞으로 튄다. */
const DEPTH = { crate: 8, wall: 11, chips: 23 };
/**
 * 나무 색. 빛은 왼쪽 위에서 온다. 배경의 녹슨 면(#8d4931, #9b614c)보다 어둡게 잡아, 검은 앞 실루엣 사이에 놓인 낡은 상자로 보이게 한다.
 * 예전의 밝은 나무색(#8a5a33, #c79260)은 배경과 따로 놀았다(known-issues 91번).
 */
const WOOD = { dark: 0x160e08, body: 0x39251a, light: 0x6b4d33, edge: 0x060403, nail: 0x0a0806 };
/** 판자의 굵기(상자 한 변에 대한 비) */
const FRAME = 0.13;
/** 조각이 날아가는 시간(초)과 사라지기 시작하는 때, 땅에 튈 때 남는 빠르기 */
const CHIP = { seconds: 1.4, fade: 0.9, bounce: 0.35, gravity: 9.81 };
/**
 * 덩굴 벽. 굵은 줄기 strands개가 서로 엇갈려 땅에서 위로 오르고, weave(m)마다 가로로 감긴 덩굴이 줄기를 묶는다.
 * 맞으면 shake(m)만큼 흔들리고, 체력이 줄어든 만큼 줄기가 끊겨 위에서 늘어진다. 열리면 collapse초 동안 땅으로 주저앉는다.
 */
const WALL = { strands: 5, sway: 0.09, weave: 0.55, shake: 0.06, collapse: 0.6, scale: 1.7 };
/**
 * 덤불 그림으로 그린 덩굴 벽(view/bushWall.ts). 뒤의 갈색 덤불은 backShade를 곱해 어둡게 해 앞의 초록 덤불과 겹이 나뉘게 한다.
 * 맞은 동안 모든 덤불에 flash(색의 한 채널, 0~255)를 더해 밝힌다. 떨어지는 초록 덤불은 drop초 동안 토리 반대쪽으로
 * drift(m/s)만큼 밀리며 떨어지고 spin(라디안/초)으로 돌며 흐려진다. 열리면 키가 squash만큼 눌리며 주저앉는다.
 */
/**
 * thornShade와 thornBackShade는 불로만 태우는 가시덤불(PLAN 2.10)을 덩굴 벽과 가르는 곱하기 색이다. 마른 가시처럼 붉은 갈색으로 눌러,
 * 꼬리로 여는 초록 덩굴 벽과 다른 것으로 보이게 한다. burnt는 타서 주저앉는 동안 더하는 불빛이다. 그림이 올 때까지의 자리값이다.
 */
const BUSH_LOOK = {
  backShade: 0xb3b3b3,
  flash: 0x50,
  drop: 0.7,
  gravity: 9.81,
  drift: 0.8,
  spin: 2.5,
  squash: 0.3,
  thornShade: 0xc9785a,
  thornBackShade: 0x8a4d3c,
  burnt: 0xb04010,
};

/** 덤불 그림으로 그리는 덩굴 벽 하나 */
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
  private readonly crate: Phaser.GameObjects.Graphics;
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

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.scene = scene;
    this.sim = sim;
    this.config = config;
    this.crate = scene.add.graphics().setDepth(DEPTH.crate);
    this.wall = scene.add.graphics().setDepth(DEPTH.wall);
    this.chips = scene.add.graphics().setDepth(DEPTH.chips);
    // 처음부터 부서져 있거나 열려 있는 것은 조각을 튀기지 않는다
    for (const crate of sim.breakables.crates) if (crate.broken) this.broken.add(crate);
    for (const wall of sim.breakables.walls) if (!wall.closed) this.falling.set(wall, WALL.collapse);
  }

  update(dt: number): void {
    this.time += dt;
    for (const g of [this.crate, this.wall, this.chips]) g.clear();
    const { crates, walls } = this.sim.breakables;
    for (const crate of crates) {
      if (crate.broken && !this.broken.has(crate)) {
        this.broken.add(crate);
        this.shatter(crate);
      }
      if (!crate.broken) this.drawCrate(crate);
    }
    // 방을 다시 만들어 없어진 벽의 덤불 그림은 지운다
    for (const [wall, look] of this.bushWalls) {
      if (walls.includes(wall)) continue;
      for (const image of look.images) image.destroy();
      this.bushWalls.delete(wall);
    }
    for (const wall of walls) {
      if (!wall.closed && !this.falling.has(wall)) this.falling.set(wall, 0);
      const fall = this.falling.get(wall);
      if (fall !== undefined) this.falling.set(wall, Math.min(WALL.collapse, fall + dt));
      const shown = fall === undefined ? 0 : Math.min(1, fall / WALL.collapse);
      if (!this.drawBushWall(wall, shown)) this.drawWall(wall, shown);
    }
    this.drawChips(dt);
  }

  destroy(): void {
    for (const g of [this.crate, this.wall, this.chips]) g.destroy();
    for (const look of this.bushWalls.values()) for (const image of look.images) image.destroy();
    this.bushWalls.clear();
  }

  // ---- 나무상자 ----

  /** 판자를 댄 나무상자. 가장자리 틀과 대각선 버팀대, 모서리의 못을 그린다. 윗면과 왼쪽은 밝고 아래와 오른쪽은 어둡다. */
  private drawCrate(crate: Crate): void {
    const g = this.crate;
    const { x, y, size } = crate.data;
    const [left, top] = [x - size / 2, y - size];
    const frame = size * FRAME;
    g.fillStyle(0x000000, 0.28);
    g.fillEllipse(toPx(x), toPx(y - 0.01), toPx(size * 1.15), toPx(0.1));
    g.fillStyle(WOOD.edge, 1);
    g.fillRect(toPx(left - 0.02), toPx(top - 0.02), toPx(size + 0.04), toPx(size + 0.04));
    // 안쪽 판자 셋. 위에서 아래로 조금씩 어둡다.
    const inner = size - frame * 2;
    for (let i = 0; i < 3; i += 1) {
      const plankTop = top + frame + (inner * i) / 3;
      g.fillStyle(mix(WOOD.body, WOOD.dark, 0.15 + 0.15 * i), 1);
      g.fillRect(toPx(left + frame), toPx(plankTop), toPx(inner), toPx(inner / 3));
      // 판자 사이의 틈과 위쪽의 밝은 결
      g.fillStyle(WOOD.edge, 0.8);
      g.fillRect(toPx(left + frame), toPx(plankTop), toPx(inner), toPx(0.012));
      g.fillStyle(WOOD.light, 0.35);
      g.fillRect(toPx(left + frame), toPx(plankTop + 0.014), toPx(inner), toPx(0.012));
    }
    // 대각선 버팀대(왼쪽 아래에서 오른쪽 위로)
    g.lineStyle(toPx(frame * 0.95), WOOD.dark, 1);
    strokeLine(g, [px({ x: left + frame, y: top + size - frame }), px({ x: left + size - frame, y: top + frame })]);
    g.lineStyle(toPx(frame * 0.6), WOOD.body, 1);
    strokeLine(g, [px({ x: left + frame, y: top + size - frame }), px({ x: left + size - frame, y: top + frame })]);
    // 틀: 위와 왼쪽은 빛을 받고, 아래와 오른쪽은 그늘이다
    g.fillStyle(WOOD.light, 1);
    g.fillRect(toPx(left), toPx(top), toPx(size), toPx(frame));
    g.fillStyle(mix(WOOD.light, WOOD.body, 0.4), 1);
    g.fillRect(toPx(left), toPx(top), toPx(frame), toPx(size));
    g.fillStyle(WOOD.dark, 1);
    g.fillRect(toPx(left), toPx(top + size - frame), toPx(size), toPx(frame));
    g.fillStyle(mix(WOOD.dark, WOOD.body, 0.35), 1);
    g.fillRect(toPx(left + size - frame), toPx(top), toPx(frame), toPx(size));
    // 틀의 바깥 모서리에 얹은 밝은 줄
    g.fillStyle(0xc2e6b6, 0.3);
    g.fillRect(toPx(left), toPx(top), toPx(size), toPx(0.015));
    // 모서리의 못
    g.fillStyle(WOOD.nail, 1);
    for (const [fx, fy] of [
      [0.5, 0.5],
      [size / frame - 0.5, 0.5],
      [0.5, size / frame - 0.5],
      [size / frame - 0.5, size / frame - 0.5],
    ]) {
      g.fillCircle(toPx(left + fx * frame), toPx(top + fy * frame), toPx(frame * 0.17));
    }
  }

  /** 상자가 부서지면 판자 조각을 위와 옆으로 튀긴다. 조각은 상자가 놓인 땅에서 튀고 서서히 사라진다. */
  private shatter(crate: Crate): void {
    const { x, y, size } = crate.data;
    const from = this.sim.tori.position.x < x ? 1 : -1;
    for (let i = 0; i < 7; i += 1) {
      const t = i / 6;
      const spread = t * 2 - 1;
      this.flying.push({
        x: x + spread * size * 0.35,
        y: y - size * (0.3 + 0.4 * ((i * 3) % 7) / 6),
        vx: from * (1.2 + 1.6 * ((i * 5) % 7) / 6) + spread * 0.8,
        vy: -(2.2 + 1.8 * ((i * 4) % 7) / 6),
        angle: spread,
        spin: (i % 2 === 0 ? 1 : -1) * (6 + 4 * t),
        width: size * (i % 3 === 0 ? 0.62 : 0.38),
        height: size * FRAME * (i % 2 === 0 ? 1 : 0.75),
        floor: y,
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

  // ---- 덩굴 벽 ----

  /**
   * 덩굴 벽. 줄기는 땅에서 위 끝까지 물결치며 오르고, 가로 덩굴이 줄기 사이를 엇갈려 묶는다. 깎인 체력만큼 줄기가 끊겨 위에서 늘어지고
   * 밑동만 남는다. 맞은 동안 흔들리며 밝아진다. 열리면(fall 0~1) 줄기가 아래로 주저앉으며 흐려진다.
   */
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
   * 덩굴 벽을 기획 담당의 덤불 그림으로 그린다(view/bushWall.ts, 2026-12-12). 설정의 frames.wallBushArt를 껐거나 그림을 아직
   * 불러오지 못했으면 false를 내, 예전처럼 코드로 그리게 한다. 맞은 동안 흔들리며 밝아지고, 깎인 체력만큼 앞의 초록 덤불이 떨어진다.
   * 열리면(fall 0~1) 위가 먼저 내려오며 주저앉고 흐려진다.
   */
  private drawBushWall(wall: VineWall, fall: number): boolean {
    let look = this.bushWalls.get(wall);
    if (!this.config.frames.wallBushArt || !artReady(this.scene, BUSH_ART)) {
      for (const image of look?.images ?? []) image.setVisible(false);
      return false;
    }
    if (fall >= 1) {
      for (const image of look?.images ?? []) image.setVisible(false);
      return true;
    }
    look ??= this.makeBushWall(wall);
    const { x, y, health: full } = wall.data;
    const hit = wall.flash > 0 ? wall.flash / Math.max(this.config.breakable.flashSeconds, 1e-3) : 0;
    const shake = WALL.shake * hit * Math.sin(this.time * 70);
    const gone = droppedCount(look.pieces, wall.health, full);
    const scale = (toPx(1) / ART_PX_PER_M) * BUSH_WALL.scale;
    const bright = Math.round(BUSH_LOOK.flash * hit) * 0x010101;
    for (let i = 0; i < look.pieces.length; i += 1) {
      const piece = look.pieces[i];
      const image = look.images[i];
      let px = x + piece.x + shake;
      let py = y + piece.y;
      let angle = piece.angle;
      let alpha = 1 - fall;
      if (piece.drop >= 0 && piece.drop < gone) {
        if (!look.dropped.has(piece.drop)) {
          if (look.dropped.size === 0) look.away = Math.sign(x - this.sim.toriLook().torso.x) || 1;
          look.dropped.set(piece.drop, this.time);
        }
        const t = this.time - (look.dropped.get(piece.drop) ?? this.time);
        if (t >= BUSH_LOOK.drop) {
          image.setVisible(false);
          continue;
        }
        px += look.away * BUSH_LOOK.drift * t;
        py += 0.5 * BUSH_LOOK.gravity * t * t;
        angle += look.away * BUSH_LOOK.spin * t;
        alpha *= 1 - t / BUSH_LOOK.drop;
      }
      // 주저앉을 때는 위가 먼저 내려온다(예전 코드 그림과 같다)
      py = y + (py - y) * (1 - fall * fall);
      image
        .setPosition(toPx(px), toPx(py))
        .setRotation(angle)
        .setScale(scale, scale * (1 - BUSH_LOOK.squash * fall))
        .setAlpha(alpha)
        .setVisible(true);
      const thorn = wall.data.burnOnly === true;
      if (thorn && fall > 0) image.setTint(BUSH_LOOK.burnt).setTintMode(Phaser.TintModes.ADD);
      else if (bright > 0) image.setTint(bright).setTintMode(Phaser.TintModes.ADD);
      else if (thorn) image.setTint(piece.art === 1 ? BUSH_LOOK.thornBackShade : BUSH_LOOK.thornShade).setTintMode(Phaser.TintModes.MULTIPLY);
      else if (piece.art === 1) image.setTint(BUSH_LOOK.backShade).setTintMode(Phaser.TintModes.MULTIPLY);
      else image.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    }
    return true;
  }

  /** 덤불 벽의 그림을 만든다. 같은 깊이에서는 만든 차례로 그려지므로, 배치의 차례(갈색 덤불 먼저)대로 만들어 초록 덤불이 앞에 온다. */
  private makeBushWall(wall: VineWall): BushWallLook {
    const pieces = bushWallLayout(wall.data.id, wall.data.height);
    const images = pieces.map((piece) =>
      this.scene.add.image(0, 0, BUSH_ART[piece.art].key).setDepth(DEPTH.wall).setFlipX(piece.flip).setVisible(false),
    );
    const look: BushWallLook = { pieces, images, dropped: new Map(), away: 1 };
    this.bushWalls.set(wall, look);
    return look;
  }
}

/** 화면 px의 네 점으로 된 사각형을 칠한다 */
function quad(g: Phaser.GameObjects.Graphics, [a, b, c, d]: readonly Point[]): void {
  g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
  g.fillTriangle(a.x, a.y, c.x, c.y, d.x, d.y);
}
