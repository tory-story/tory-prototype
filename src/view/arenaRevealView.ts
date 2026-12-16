import type Phaser from 'phaser';
import { paintCone, paintGlow, seeded } from '../art/passage';
import { ARENA_ART as ART } from '../config/arenaLook';
import { REVEAL } from '../config/entranceLook';
import { PPM } from '../config/defaults';
import { toPx } from '../physics/world';

/**
 * 결투장이 드러나는 순간(2026-12-16, sim/arenaEntrance.ts의 in과 walk). 통로 끝의 빛이 걷히면 불이 꺼진 결투장의 거대한 기계가 보이고,
 * 배경의 등이 하나씩 켜지며 카메라가 물러나 싸우는 화면(보스전의 고정 시야, view/arenaCamera.ts)이 된다. 토리가 걸어 나오면 보스에게 조명이 떨어지고, 싸움이 시작되면 둘레가 밝아진다.
 * 한 번 본 뒤의 짧은 들어서기에서는 카메라를 옮기지 않고 등이 켜진 채 열린다. 숫자는 config/entranceLook.ts의 REVEAL에 있다.
 *
 * 어둠은 결투장 그림을 덮는 작은 캔버스다. 등이 켜지면 그 자리를 뚫어, 그림에 그려진 등과 빛줄기가 그대로 드러난다.
 */
export interface RevealInput {
  /** 드러난 비율(0~1). 드러나는 때가 아니면 null이다 */
  reveal: number | null;
  /** 옆문에서 걸어 나온 시간(초). 걸어 나오는 때가 아니면 null이다 */
  walked: number | null;
  /** 한 번 본 뒤의 짧은 들어서기인지 */
  quick: boolean;
  /** 싸움이 시작됐거나 결투장을 떠났는지. 조명과 어둠이 걷힌다 */
  over: boolean;
  /** 방을 다시 만든 횟수. 회귀하면 바로 지운다 */
  generation: number;
  tori: { x: number; y: number };
  /** 보스의 몸 가운데 x와 결투장 바닥(m). 이 방에 없으면 null이다 */
  boss: { x: number; floorY: number } | null;
  /** 결투장 그림의 왼쪽 위와 크기(m). 그림을 껐으면 null이다 */
  picture: { x: number; y: number; width: number; height: number } | null;
}

const KEY = 'reveal-';
const DEPTH = { scraps: [-5, 25, 62], dark: 58, light: 59 } as const;
/** 어둠 캔버스의 한 칸이 그림의 몇 px인지, 그림 밖으로 더 덮는 폭(그림 px) */
const CELL = 8;
const MARGIN = 240;
const CONE = { width: 420, height: 640 };
const GLOW = 256;

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => clamp01(t) ** 2 * (3 - 2 * clamp01(t));
/** 등이 켜지는 밝기. 번쩍 켜졌다가 한 번 꺼질 듯 흔들린 뒤 자리 잡는다. since는 켜진 뒤 지난 시간(초)이다 */
const strike = (since: number): number => (since <= 0 ? 0 : since < 0.05 ? 1 : since < 0.11 ? 0.25 : Math.min(1, 0.7 + (since - 0.11) * 1.5));

export class ArenaRevealView {
  /** 이번 프레임에 켜진 등의 수. RoomScene이 "텅" 소리를 내고 화면을 짧게 흔든다 */
  thumps = 0;
  private readonly scene: Phaser.Scene;
  private readonly images = new Map<string, Phaser.GameObjects.Image>();
  private darkness: Phaser.Textures.CanvasTexture | null = null;
  private shown = new Set<string>();
  /** 켜진 등마다 지난 시간(초) */
  private lit: number[] = REVEAL.lamps.map(() => -1);
  private spot = -1;
  private generation = -1;
  /** 장면이 보이는 정도(0~1). 싸움이 시작되면 0으로 간다 */
  private level = 0;
  private time = 0;
  /** 카메라가 기계 쪽에 있는 정도(0~1) */
  private pull = 0;
  /** RoomScene이 놓은 화면의 배율. 기계 쪽에서 물러나 이 배율로 간다 */
  private base = 1;
  private readonly scraps: { layer: number; x: number; y: number; phase: number }[];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const rnd = seeded(77);
    this.scraps = REVEAL.scraps.flatMap(({ count }, layer) => Array.from({ length: count }, () => ({ layer, x: rnd(), y: rnd(), phase: rnd() * Math.PI * 2 })));
  }

  /** RoomScene이 카메라를 놓은 다음에 부른다. 드러나는 동안에는 카메라를 기계 쪽으로 옮긴다 */
  update(input: RevealInput, dt: number): void {
    this.thumps = 0;
    const { reveal, walked, quick } = input;
    if (reveal !== null && this.generation !== input.generation) {
      this.generation = input.generation;
      this.lit = REVEAL.lamps.map(() => (quick ? 9 : -1));
      this.spot = -1;
      this.level = 1;
      this.pull = quick ? 0 : 1;
    }
    if (this.level <= 0) return;
    if (input.generation !== this.generation || input.picture === null) {
      this.level = 0;
      this.hide();
      return;
    }
    this.time += dt;
    if (input.over) this.level = Math.max(0, this.level - dt / REVEAL.spot.fade);
    // 드러나는 장면을 넘겼으면 남은 등을 모두 켠다
    REVEAL.lamps.forEach(({ at }, i) => {
      if (this.lit[i] >= 0) this.lit[i] += dt;
      else if (reveal === null || reveal >= at) {
        this.lit[i] = 1e-4;
        if (reveal !== null) this.thumps += 1;
      }
    });
    if (this.spot >= 0) this.spot += dt;
    else if (reveal === null && (walked === null || walked >= REVEAL.spot.delay * (quick ? 0.6 : 1))) {
      this.spot = 1e-4;
      this.thumps += 1;
    }
    const { holdUntil, arriveAt } = REVEAL.camera;
    const goal = reveal === null ? 0 : quick ? 0 : 1 - smooth((reveal - holdUntil) / (arriveAt - holdUntil));
    // 넘기면 카메라가 툭 끊기지 않고 빠르게 따라간다
    this.pull = reveal === null ? this.pull * Math.exp(-dt * 9) : goal;
    if (this.pull < 1e-3) this.pull = 0;
    const camera = this.scene.cameras.main;
    this.base = camera.zoom;
    if (this.level > 0) this.moveCamera(camera, input.picture);
    this.shown.clear();
    if (this.level > 0) {
      this.drawDark(input, input.picture);
      this.drawLights(input.picture);
      this.drawSpot(input, input.picture);
      this.drawScraps(camera, dt);
    }
    for (const [name, image] of this.images) if (!this.shown.has(name)) image.setVisible(false);
  }

  /** 카메라를 기계 쪽으로 옮긴다. RoomScene이 프레임마다 놓는 자리와 배율에서 잰다 */
  private moveCamera(camera: Phaser.Cameras.Scene2D.Camera, picture: NonNullable<RevealInput['picture']>): void {
    if (this.pull <= 0) return;
    const { x, y, zoom } = REVEAL.camera;
    const from = { x: camera.scrollX + camera.width / 2, y: camera.scrollY + camera.height / 2 };
    const scale = (picture.width * PPM) / ART.width;
    const to = { x: toPx(picture.x) + x * scale, y: toPx(picture.y) + y * scale };
    const now = lerp(this.base, zoom, this.pull);
    // 그림 위쪽의 빈 곳이 보이지 않게 한다
    const top = toPx(picture.y) + camera.height / 2 / now;
    camera.setZoom(now);
    camera.setScroll(lerp(from.x, to.x, this.pull) - camera.width / 2, Math.max(top, lerp(from.y, to.y, this.pull)) - camera.height / 2);
  }

  /** 불이 꺼진 결투장. 켜진 등의 자리를 뚫고, 다 켜지면 걷힌다. 대사 동안에는 토리와 보스의 둘레만 조금 어둡게 남긴다 */
  private drawDark({ reveal, tori, boss, quick }: RevealInput, picture: NonNullable<RevealInput['picture']>): void {
    const { dark, lamps, spot } = REVEAL;
    const texture = this.darkTexture();
    if (!texture) return;
    const g = texture.getContext();
    const [w, h] = [texture.width, texture.height];
    const lift = reveal === null ? 1 : smooth((reveal - dark.liftFrom) / (1 - dark.liftFrom));
    const focus = this.spot >= 0 ? strike(this.spot) : 0;
    const rest = quick && reveal !== null ? spot.dim * 0.6 : lerp(dark.alpha, spot.dim, lift);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    g.fillStyle = `rgba(${(dark.color >> 16) & 255},${(dark.color >> 8) & 255},${dark.color & 255},${rest * this.level})`;
    g.fillRect(0, 0, w, h);
    const hole = (x: number, y: number, rx: number, ry: number, power: number): void => {
      if (power <= 0.01) return;
      g.save();
      g.translate((x + MARGIN) / CELL, (y + MARGIN) / CELL);
      g.scale(rx / CELL, ry / CELL);
      const light = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      light.addColorStop(0, `rgba(0,0,0,${0.96 * power})`);
      light.addColorStop(0.5, `rgba(0,0,0,${0.7 * power})`);
      light.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = light;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    };
    const toArt = (at: { x: number; y: number }): { x: number; y: number } => ({
      x: ((at.x - picture.x) / picture.width) * ART.width,
      y: ((at.y - picture.y) / picture.height) * ART.height,
    });
    g.globalCompositeOperation = 'destination-out';
    // 조명이 떨어지면 배경의 등은 물러나고 둘에게 눈이 간다
    lamps.forEach(({ holes }, i) => {
      const power = strike(this.lit[i]) * (1 - 0.55 * focus);
      for (const [x, y, rx, ry] of holes) hole(x, y, rx, ry, power);
    });
    const at = toArt(tori);
    hole(at.x, at.y, 250, 210, lift);
    if (boss) {
      const foe = toArt({ x: boss.x, y: boss.floorY - 0.9 });
      hole(foe.x, foe.y, 330, 280, focus);
      hole(foe.x, foe.y - 330, 170, 330, focus * 0.6);
      hole((at.x + foe.x) / 2, foe.y + 60, Math.abs(foe.x - at.x) / 2 + 200, 120, focus * 0.6);
    }
    texture.refresh();
    const scale = picture.width / ART.width;
    this.put('dark', `${KEY}dark`, {
      x: picture.x + picture.width / 2,
      y: picture.y + picture.height / 2,
      w: (ART.width + MARGIN * 2) * scale,
      h: (ART.height + MARGIN * 2) * scale,
      depth: DEPTH.dark,
    });
  }

  /** 등이 켜지는 순간의 번쩍임. 크게 번졌다가 은은하게 남고, 결투장이 다 밝으면 사라진다 */
  private drawLights(picture: NonNullable<RevealInput['picture']>): void {
    const scale = picture.width / ART.width;
    REVEAL.lamps.forEach(({ lens, color }, i) => {
      const since = this.lit[i];
      if (since < 0 || since > 3) return;
      const burst = Math.exp(-since * 5);
      const glow = strike(since) * (0.3 * Math.exp(-since * 1.1) + 0.7 * burst);
      lens.forEach(([x, y, size], k) => {
        const at = { x: picture.x + x * scale, y: picture.y + y * scale };
        const r = size * (1.6 + 1.5 * burst);
        this.put(`lens${i}-${k}`, this.glow(), { ...at, w: r * 2, h: r * 2, tint: color, alpha: glow * this.level, add: true, depth: DEPTH.light });
        // 가로로 가늘게 번지는 빛
        this.put(`flare${i}-${k}`, this.glow(), { ...at, w: 8 + size * 3, h: 0.34, tint: color, alpha: 0.75 * burst * strike(since) * this.level, add: true, depth: DEPTH.light });
      });
    });
  }

  /** 보스에게 떨어지는 조명. 결투장 위에서 바닥까지 내려오고 바닥에 둥글게 고인다 */
  private drawSpot({ boss }: RevealInput, picture: NonNullable<RevealInput['picture']>): void {
    if (!boss || this.spot < 0) return;
    const { spot } = REVEAL;
    const on = strike(this.spot) * this.level;
    const height = boss.floorY - picture.y + 0.2;
    this.put('spot', this.cone(), { x: boss.x, y: boss.floorY - height / 2 + 0.1, w: spot.width * 1.15, h: height * 1.12, tint: spot.color, alpha: 0.62 * on, add: true, depth: DEPTH.light });
    this.put('spot-floor', this.glow(), { x: boss.x, y: boss.floorY, w: spot.width * 1.5, h: 0.62, tint: spot.color, alpha: 0.75 * on, add: true, depth: DEPTH.light });
    const burst = Math.exp(-this.spot * 6);
    if (burst > 0.02) this.put('spot-burst', this.glow(), { x: boss.x, y: boss.floorY - 0.9, w: 7, h: 5, tint: spot.color, alpha: 0.7 * burst * on, add: true, depth: DEPTH.light });
  }

  /** 흩날리는 종이 조각 세 겹. 뒤집히며 떨어지고, 가장 가까운 겹은 크고 흐린 검은 실루엣이다 */
  private drawScraps(camera: Phaser.Cameras.Scene2D.Camera, dt: number): void {
    // 카메라가 물러나는 동안에도 조각이 이어져 보이게, 다 물러난 화면의 크기로 흩는다
    const view = { w: camera.width / this.base / PPM + 2, h: camera.height / this.base / PPM + 2 };
    const [cx, cy] = [(camera.scrollX + camera.width / 2) / PPM - view.w / 2 + 1, (camera.scrollY + camera.height / 2) / PPM - view.h / 2 + 1];
    this.scraps.forEach((scrap, i) => {
      const layer = REVEAL.scraps[scrap.layer];
      scrap.y += (layer.fall * dt * (0.8 + 0.3 * Math.sin(scrap.phase))) / view.h;
      const sway = Math.sin(this.time * 1.4 + scrap.phase) * 0.35 * (1 + scrap.layer * 0.5);
      const wrap = (value: number, span: number): number => ((value % span) + span) % span;
      const x = cx - 1 + wrap(scrap.x * view.w * 3 + sway + this.time * 0.25 * (scrap.layer + 1) - cx * layer.parallax, view.w);
      const y = cy - 1 + wrap(scrap.y * view.h - cy * layer.parallax, view.h);
      const flip = Math.cos(this.time * (1.8 + (i % 5) * 0.4) + scrap.phase);
      this.put(`scrap${i}`, this.scrap(scrap.layer === 2), {
        x,
        y,
        w: layer.size * Math.max(0.18, Math.abs(flip)),
        h: layer.size * 0.72,
        tint: i % 7 === 3 && scrap.layer < 2 ? 0xd46a55 : layer.tint,
        alpha: layer.alpha * this.level * (scrap.layer === 2 ? 1 : 0.55 + 0.45 * Math.abs(flip)),
        turn: this.time * (0.5 + (i % 3) * 0.35) + scrap.phase,
        depth: DEPTH.scraps[scrap.layer],
      });
    });
  }

  /** 드러나는 장면의 그림 가운데 아직 없는 것을 하나만 칠한다(EntranceView.warm 다음에 부른다) */
  warm(): void {
    if (!this.darkness) this.darkTexture();
    else if (!this.scene.textures.exists(`${KEY}glow`)) this.glow();
    else if (!this.scene.textures.exists(`${KEY}cone`)) this.cone();
    else if (!this.scene.textures.exists(`${KEY}scrap`)) this.scrap(false);
    else if (!this.scene.textures.exists(`${KEY}scrap-near`)) this.scrap(true);
  }

  // ---- 그림 놓기 ----

  /** 방의 자리와 크기(m)로 놓는다 */
  private put(name: string, texture: string, spot: { x: number; y: number; w: number; h: number; depth: number; tint?: number; alpha?: number; add?: boolean; turn?: number }): void {
    const { x, y, w, h, depth, tint = 0xffffff, alpha = 1, add = false, turn = 0 } = spot;
    let image = this.images.get(name);
    if (!image) {
      image = this.scene.add.image(0, 0, texture).setDepth(depth).setBlendMode(add ? 'ADD' : 'NORMAL');
      this.images.set(name, image);
    }
    image.setPosition(toPx(x), toPx(y)).setDisplaySize(toPx(w), toPx(h)).setRotation(turn).setTint(tint).setAlpha(alpha).setVisible(alpha > 0.004);
    this.shown.add(name);
  }

  private hide(): void {
    for (const image of this.images.values()) image.setVisible(false);
  }

  private paint(name: string, width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): string {
    const key = KEY + name;
    if (this.scene.textures.exists(key)) return key;
    const made = this.scene.textures.createCanvas(key, width, height);
    if (made) {
      draw(made.getContext());
      made.refresh();
    }
    return key;
  }

  private darkTexture(): Phaser.Textures.CanvasTexture | null {
    this.darkness ??= this.scene.textures.createCanvas(`${KEY}dark`, Math.ceil((ART.width + MARGIN * 2) / CELL), Math.ceil((ART.height + MARGIN * 2) / CELL));
    return this.darkness;
  }

  private glow(): string {
    return this.paint('glow', GLOW, GLOW, (g) => paintGlow(g, GLOW));
  }

  private cone(): string {
    return this.paint('cone', CONE.width, CONE.height, (g) => paintCone(g, CONE.width, CONE.height));
  }

  /** 찢긴 종이 조각(흰색). near는 초점이 맞지 않아 번진 것이다 */
  private scrap(near: boolean): string {
    return this.paint(near ? 'scrap-near' : 'scrap', 64, 64, (g) => {
      if (near) g.filter = 'blur(4px)';
      g.fillStyle = '#ffffff';
      g.beginPath();
      for (const [i, [x, y]] of [[16, 20], [44, 14], [50, 40], [36, 50], [14, 44]].entries()) i === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
      g.fill();
    });
  }

  destroy(): void {
    for (const image of this.images.values()) image.destroy();
    this.images.clear();
    this.darkness = null;
    for (const key of this.scene.textures.getTextureKeys()) if (key.startsWith(KEY)) this.scene.textures.remove(key);
  }
}
