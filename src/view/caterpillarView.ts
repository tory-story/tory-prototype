import Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { CATERPILLAR_LINE } from '../config/dialogue';
import { toPx } from '../physics/world';
import type { Caterpillar, CaterpillarPart } from '../sim/caterpillars';
import type { Simulation } from '../sim/simulation';
import { element } from '../ui/dom';
import { keyCap } from './keyCap';

/**
 * 덩굴에서 나오는 애벌레(sim/caterpillars.ts, 2026-12-16 연출 담당)를 그린다. 기는 그림 여섯 장과, 덩굴 끝에 매달렸다 떨어져 일어나는 그림 열두 장이다.
 * 그림은 왼쪽을 본다. 토리에게 붙으면 그 부위에 가만히 있는 그림을 붙이고, 화면 가장자리가 붉게 반짝인다. 눈에 붙으면 토리 둘레의 둥근 자리만 보인다.
 * 대시로 떨친 뒤 다시 붙지 않는 동안 토리 둘레에 하얀 원이 감싼다. 처음 붙으면 머리 위에 SHIFT 그림, 화면 아래에 토리의 속말을 띄운다.
 */
const FILES = import.meta.glob<string>('../assets/caterpillar/*.png', { eager: true, query: '?url&no-inline', import: 'default' });
const CRAWL = Array.from({ length: 6 }, (_, i) => `caterpillar-crawl-${i + 1}`);
const DROP = Array.from({ length: 12 }, (_, i) => `caterpillar-drop-${i + 1}`);
/** 기는 그림의 크기와 발밑(그림 px). 몸 길이 253px이 설정의 caterpillar.length(m)다 */
const CRAWL_SIZE = { width: 258, height: 123, feet: 122, body: 253 };
/** 떨어지는 그림의 크기(그림 px)와 장마다 몸 아래 끝의 가운데(그림 px) */
const DROP_SIZE = { width: 220, height: 229 };
const DROP_ANCHORS: readonly (readonly [number, number])[] = [
  [112, 163.1],
  [110.9, 164.5],
  [107.8, 169.4],
  [101.1, 168.7],
  [101.1, 154],
  [97.6, 178.5],
  [102.5, 216.3],
  [92, 227.5],
  [92.4, 218.4],
  [100.8, 215.6],
  [99.4, 210],
  [112.7, 208.6],
];
const CRAWL_SECONDS = 0.1;
const FALL_SECONDS = 0.12;
const DEPTH = { crawler: 29, attached: 31, sight: 880, flash: 890, guard: 30, hint: 46 };

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts) */
export function queueCaterpillarArt(scene: Phaser.Scene): void {
  const load = (key: string, file: string): void => {
    const url = FILES[`../assets/caterpillar/${file}`];
    if (url && !scene.textures.exists(key)) scene.load.image(key, url);
  };
  CRAWL.forEach((key, i) => load(key, `crawl-${String(i + 1).padStart(2, '0')}.png`));
  DROP.forEach((key, i) => load(key, `drop-${String(i + 1).padStart(2, '0')}.png`));
}

/** 가운데가 비고 바깥이 칠해진 둥근 그라데이션 그림을 만든다. hole은 비는 반지름, edge는 다 칠해지는 반지름(그림 폭에 대한 비율)이다 */
function makeRing(scene: Phaser.Scene, key: string, color: string, hole: number, edge: number): void {
  if (scene.textures.exists(key)) return;
  const size = 512;
  const canvas = scene.textures.createCanvas(key, size, size);
  if (!canvas) return;
  const ctx = canvas.getContext();
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'destination-out';
  const gradient = ctx.createRadialGradient(size / 2, size / 2, size * hole, size / 2, size / 2, size * edge);
  gradient.addColorStop(0, 'rgba(0,0,0,1)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  canvas.refresh();
}

/** 눈에 붙었을 때의 어둠에서 비는 둥근 자리의 반지름(그림 폭에 대한 비율). 그림이 커야 화면을 다 덮는다 */
const SIGHT_HOLE = 0.06;

export class CaterpillarView {
  private readonly images: Phaser.GameObjects.Image[] = [];
  private readonly stuck: Phaser.GameObjects.Image;
  private readonly flash: Phaser.GameObjects.Image;
  private readonly sight: Phaser.GameObjects.Image;
  private readonly guard: Phaser.GameObjects.Graphics;
  private readonly hint: Phaser.GameObjects.Graphics;
  private caption: HTMLElement | null = null;
  private time = 0;
  private wasHint = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly sim: Simulation,
  ) {
    makeRing(scene, 'caterpillar-flash', 'rgb(200,20,30)', 0.18, 0.5);
    makeRing(scene, 'caterpillar-sight', 'rgb(0,0,0)', SIGHT_HOLE * 0.55, SIGHT_HOLE);
    this.stuck = scene.add.image(0, 0, CRAWL[0]).setDepth(DEPTH.attached).setVisible(false);
    this.flash = scene.add.image(0, 0, 'caterpillar-flash').setScrollFactor(0).setDepth(DEPTH.flash).setVisible(false);
    this.sight = scene.add.image(0, 0, 'caterpillar-sight').setDepth(DEPTH.sight).setVisible(false);
    this.guard = scene.add.graphics().setDepth(DEPTH.guard);
    this.hint = scene.add.graphics().setDepth(DEPTH.hint);
  }

  update(dt: number, config: GameConfig): void {
    this.time += dt;
    const cats = this.sim.caterpillars;
    const ready = this.scene.textures.exists(CRAWL[0]) && this.scene.textures.exists(DROP[0]);
    const scale = toPx(config.caterpillar.length) / CRAWL_SIZE.body;
    let used = 0;
    for (const one of ready ? cats.crawlers : []) {
      if (used >= this.images.length) this.images.push(this.scene.add.image(0, 0, CRAWL[0]).setDepth(DEPTH.crawler));
      this.place(this.images[used], one, scale, config);
      used += 1;
    }
    for (let i = used; i < this.images.length; i += 1) this.images[i].setVisible(false);
    this.drawAttached(ready, scale, config);
    this.drawGuard(cats.guard, config);
    this.drawHint(config);
  }

  /** 애벌레 한 마리를 단계에 맞는 그림으로 놓는다 */
  private place(image: Phaser.GameObjects.Image, one: Caterpillar, scale: number, config: GameConfig): void {
    const c = config.caterpillar;
    let key = CRAWL[Math.floor(this.time / CRAWL_SECONDS + one.x * 3) % CRAWL.length];
    let origin: readonly [number, number] = [0.5, CRAWL_SIZE.feet / CRAWL_SIZE.height];
    let at = { x: one.x, y: one.y };
    let rotation = 0;
    const drop = (frame: number): void => {
      key = DROP[frame];
      const [ax, ay] = DROP_ANCHORS[frame];
      origin = [ax / DROP_SIZE.width, ay / DROP_SIZE.height];
    };
    if (one.phase === 'hang') drop(Math.min(3, Math.floor((one.elapsed / Math.max(c.hangSeconds, 1e-3)) * 4)));
    else if (one.phase === 'fall') drop(4 + (Math.floor(one.elapsed / FALL_SECONDS) % 4));
    else if (one.phase === 'land') drop(8 + Math.min(3, Math.floor((one.elapsed / Math.max(c.landSeconds, 1e-3)) * 4)));
    else if (one.phase === 'off') {
      drop(5);
      at = this.sim.caterpillars.offset(one);
      rotation = one.dir * one.elapsed * 6;
    }
    // 그림은 왼쪽을 본다. 오른쪽으로 기면 뒤집는다
    const flip = one.dir > 0;
    image
      .setTexture(key)
      .setFlipX(flip)
      .setOrigin(flip ? 1 - origin[0] : origin[0], origin[1])
      .setPosition(toPx(at.x), toPx(at.y))
      .setRotation(rotation)
      .setScale(scale)
      .setAlpha(this.sim.caterpillars.fade(one, config))
      .setVisible(true);
  }

  /** 붙은 애벌레와 화면의 붉은 반짝임, 눈에 붙었을 때의 어둠 */
  private drawAttached(ready: boolean, scale: number, config: GameConfig): void {
    const attached = this.sim.caterpillars.attached;
    const camera = this.scene.cameras.main;
    if (!attached || !ready) {
      this.stuck.setVisible(false);
      this.flash.setVisible(false);
      this.sight.setVisible(false);
      return;
    }
    const look = this.sim.toriLook();
    const facing = this.sim.tori.facing;
    const spot = partSpot(attached.part, look, facing);
    // 붙은 애벌레는 조금 작게, 부위에 맞춰 기울여 붙인다
    this.stuck
      .setTexture(CRAWL[Math.floor(this.time / (CRAWL_SECONDS * 2)) % 2])
      .setFlipX(facing > 0)
      .setOrigin(0.5, 0.7)
      .setPosition(toPx(spot.x), toPx(spot.y))
      .setRotation(spot.angle)
      .setScale(scale)
      .setVisible(true);
    // 화면 가장자리가 붉게 반짝인다. 화면에 붙은 그림도 카메라를 당기면 커지므로 배율을 되돌린다
    const zoom = camera.zoom || 1;
    const pulse = 0.35 + 0.35 * (0.5 + 0.5 * Math.sin(this.time * Math.PI * 2 * 2.2));
    this.flash
      .setPosition(camera.width / 2, camera.height / 2)
      .setDisplaySize((camera.width * 1.15) / zoom, (camera.height * 1.6) / zoom)
      .setAlpha(pulse)
      .setVisible(true);
    // 눈에 붙으면 토리 둘레의 둥근 자리만 보이고 나머지는 어둡다
    if (attached.part === 'eye') {
      const size = toPx((config.caterpillar.sightRadius * 2) / (SIGHT_HOLE * 2));
      this.sight.setPosition(toPx(look.torso.x), toPx(look.torso.y)).setDisplaySize(size, size).setVisible(true);
    } else this.sight.setVisible(false);
  }

  /** 대시로 떨친 뒤 다시 붙지 않는 동안 토리를 감싸는 하얀 원 */
  private drawGuard(guard: number, config: GameConfig): void {
    this.guard.clear();
    if (guard <= 0) return;
    const { torso } = this.sim.toriLook();
    const left = guard / Math.max(config.caterpillar.guardSeconds, 1e-3);
    const alpha = Math.min(1, left * 2) * (0.55 + 0.25 * Math.sin(this.time * 12));
    const radius = toPx(0.85);
    this.guard.fillStyle(0xffffff, 0.12 * alpha).fillCircle(toPx(torso.x), toPx(torso.y), radius);
    this.guard.lineStyle(3, 0xffffff, alpha).strokeCircle(toPx(torso.x), toPx(torso.y), radius);
  }

  /** 처음 붙었을 때 머리 위의 SHIFT 그림과 화면 아래의 속말 */
  private drawHint(config: GameConfig): void {
    const left = this.sim.caterpillarHint;
    this.hint.clear();
    if (left > 0 && this.wasHint <= 0) this.showCaption();
    if (left <= 0 && this.caption) this.hideCaption();
    this.wasHint = left;
    if (left <= 0) return;
    const { head } = this.sim.toriLook();
    const alpha = Math.min(1, left / 0.4, (config.caterpillar.hintSeconds - left) / 0.2 + 0.2);
    keyCap(this.hint, { x: head.x, y: head.y - 0.7 }, Math.sin(this.time * 8) > 0.3, 'SHIFT', alpha);
  }

  private showCaption(): void {
    this.hideCaption();
    // 인물의 대사창(style.css의 .dialogue)과 같은 창과 글자로 띄운다
    const bar = element('div', 'dialogue intro-caption');
    const text = element('p', 'dialogue-line');
    text.textContent = CATERPILLAR_LINE;
    bar.append(text);
    Object.assign(bar.style, { zIndex: '5', opacity: '1' });
    document.body.append(bar);
    this.caption = bar;
  }

  private hideCaption(): void {
    this.caption?.remove();
    this.caption = null;
  }

  destroy(): void {
    for (const image of this.images) image.destroy();
    for (const object of [this.stuck, this.flash, this.sight, this.guard, this.hint]) object.destroy();
    this.hideCaption();
  }
}

/** 붙는 부위의 자리(m)와 기울기(라디안) */
function partSpot(
  part: CaterpillarPart,
  look: { head: { x: number; y: number }; torso: { x: number; y: number }; tail: readonly { x: number; y: number }[] },
  facing: number,
): { x: number; y: number; angle: number } {
  if (part === 'eye') return { x: look.head.x + facing * 0.05, y: look.head.y - 0.05, angle: facing * 0.3 };
  if (part === 'leg') return { x: look.torso.x - facing * 0.05, y: look.torso.y + 0.28, angle: 0 };
  const tip = look.tail.at(-1) ?? look.torso;
  return { x: tip.x, y: tip.y, angle: facing * -0.5 };
}
