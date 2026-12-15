import type Phaser from 'phaser';
import { FRONT_SIZE, paintBeyond, paintCone, paintFar, paintFront, paintGlow, paintRim, paintShafts, paintVignette, paintWall, seeded, WALL_SPAN } from '../art/passage';
import { isMuted } from '../audio/mute';
import { PASSAGE, WHITE_OUT } from '../config/entranceLook';
import { gainOf, userSettings } from '../config/userSettings';
import { textureKey } from './backdrops';
import { frameKeys } from './toriFrames';

/**
 * 보스전 결투장에 들어서는 통로 연출(2026-12-15, 2026-12-16에 실루엣 장면으로 다시 만듦, sim/arenaEntrance.ts). 옆에서 본 어두운 통로를
 * 토리가 왼쪽에서 오른쪽으로 걷는다. 뒤로는 창 너머의 먼 겹과 벽의 붉은 등이, 앞으로는 크고 흐린 검은 기둥과 줄이 지나가고, 끝의 문 너머로
 * 결투장이 밝게 번져 보인다. 가까워질수록 빛이 커져 화면을 하얗게 덮고, 덮인 동안 장면이 바뀐 뒤 빛이 걷히며 결투장이 보인다.
 * 겹의 그림은 art/passage.ts, 자리와 빠르기는 config/entranceLook.ts에 있다. 그림은 처음 걸을 때 만들고 장면을 닫을 때 지운다.
 * 관중 소리는 RoomScene이 되풀이하는 소리(crowd)로 내고, 발소리는 footfalls를 읽어 낸다.
 *
 * 연출 담당이 장면을 영상으로 만들어 오면 src/assets/arena-entrance/에 passage.mp4(또는 .webm)로 넣는다. 그러면 이 그림 대신
 * 그 영상을 화면 가득 튼다(오프닝 영상과 같은 방법, ui/opening.ts). 영상의 길이에 맞추려면 튜닝 패널의 보스전 들어서기 > 통로를 걷는 시간을 바꾼다.
 */
const FILES = import.meta.glob<string>('../assets/arena-entrance/*.{mp4,webm}', { eager: true, query: '?url&no-inline', import: 'default' });
const VIDEO = Object.values(FILES)[0] ?? null;
/** 영상이 처음과 끝에 검은 화면에서 떠오르고 가라앉는 시간(통로 비율) */
const VIDEO_EDGE = 0.12;

/** 오프닝과 회귀 연출(view/wakeView.ts, 2001)보다 위에 그린다 */
const DEPTH = 2002;
const KEY = 'passage-';
const H = 720;
const CONE = { width: 420, height: 400 };
const GLOW = 256;
const BEYOND = { width: 460, height: 620 };
const SHAFTS = { width: 900, height: 520 };
const FAR_WIDTH = 2600;
/** 미리 칠해 둘 그림 */
const WARM = ['dot', 'glow', 'vignette', 'cone', 'shafts', 'far', 'beyond', 'wall', 'front-pillar', 'front-cables', 'front-beam'];

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => clamp01(t) ** 2 * (3 - 2 * clamp01(t));

interface Speck {
  x: number;
  y: number;
  depth: number;
  phase: number;
}

/** 화면에 놓을 때의 기준. 통로의 자리(x, y)를 화면 px로 바꾼다 */
interface Frame {
  scale: number;
  camera: number;
  width: number;
  height: number;
}

export interface EntranceLook {
  /** 통로를 걸은 비율(0~1). 통로가 아니면 null이다 */
  passage: number | null;
  /** 빛이 덮은 화면이 걷힌 비율(0~1). 걷히는 때가 아니면 null이다 */
  clearing: number | null;
  /** 한 번 본 뒤의 짧은 들어서기인지 */
  quick: boolean;
  /** 통로가 실제로 걸리는 시간(초). 걸음 수를 이만큼으로 맞춘다 */
  seconds: number;
  /** 꼬리를 자른 자리(걷기 그림 px, toriFrames.ts의 cutLine). 자르지 않았으면 0이다 */
  cut: number;
}

export class EntranceView {
  /** 이번 프레임에 발이 땅을 디딘 수. RoomScene이 발소리를 낸다 */
  footfalls = 0;
  private readonly scene: Phaser.Scene;
  private readonly images = new Map<string, Phaser.GameObjects.Image>();
  private readonly specks: Speck[];
  private video: HTMLVideoElement | null = null;
  private time = 0;
  private step = 0;
  /** 토리의 테 그림을 만든 때의 자른 자리 */
  private rimCut = -1;
  private readonly rims = new Set<string>();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const rnd = seeded(1216);
    this.specks = Array.from({ length: PASSAGE.dust.count }, () => ({ x: rnd(), y: rnd(), depth: rnd(), phase: rnd() * Math.PI * 2 })).sort((a, b) => a.depth - b.depth);
  }

  update({ passage, clearing, quick, seconds, cut }: EntranceLook, dt: number): void {
    this.time += dt;
    this.footfalls = 0;
    if (passage === null && clearing === null) {
      this.stopVideo();
      this.hideAll();
      return;
    }
    if (passage !== null && VIDEO) {
      this.playVideo(passage);
      return;
    }
    this.stopVideo();
    this.begin();
    if (passage !== null) this.drawPassage(passage, seconds, cut);
    if (clearing !== null) this.drawAfterglow(1 - clamp01(clearing / (quick ? WHITE_OUT.quickClearBy : WHITE_OUT.clearBy)));
    this.end();
  }

  /**
   * 통로의 그림 가운데 아직 없는 것을 하나만 칠한다. 칠했으면 true다. 접수에 있는 동안 프레임마다 불러 나눠 칠한다.
   * 통로가 시작될 때 한꺼번에 칠하면 배포된 주소에서 화면이 1.1초 멈췄다(2026-12-16).
   */
  warm(cut: number): boolean {
    if (VIDEO) return false;
    const missing = WARM.find((name) => !this.scene.textures.exists(KEY + name));
    if (missing) {
      this.texture(missing);
      return true;
    }
    return this.makeRims(frameKeys('walk').filter((key) => this.scene.textures.exists(key)), cut, 1);
  }

  // ---- 통로 ----

  private drawPassage(passage: number, seconds: number, cut: number): void {
    const { width, height } = this.scene.scale;
    const { walk, parallax, zoom, exit, lamps, floor } = PASSAGE;
    const scale = (height / H) * lerp(zoom.from, zoom.to, passage * passage);
    const viewWidth = width / scale;
    const toriX = lerp(walk.from, walk.to, passage);
    const camera = toriX - lerp(walk.screenFrom, walk.screenTo, smooth(passage)) * viewWidth;
    const frame: Frame = { scale, camera, width, height };
    const near = smooth((passage - 0.35) / 0.65);
    // 검은 바탕. 겹 사이의 빈 곳으로 게임 화면이 비치지 않는다
    this.put('black', 'dot', { x: width / 2, y: height / 2, w: width, h: height, tint: 0x020505 });
    // 창 너머의 먼 겹과 끝의 문 너머의 결투장
    this.layer('far', frame, 260 + FAR_WIDTH / 2 - 500, H / 2, FAR_WIDTH, H, parallax.far);
    const beyondX = exit.x + (1 - parallax.beyond) * (camera + viewWidth / 2 - exit.x);
    this.place('beyond', 'beyond', frame, { x: beyondX, y: floor - BEYOND.height / 2 + 30, w: BEYOND.width, h: BEYOND.height });
    this.place('wall', 'wall', frame, { x: (WALL_SPAN.left + WALL_SPAN.right) / 2, y: H / 2, w: WALL_SPAN.right - WALL_SPAN.left, h: H });
    // 어두운 둘레는 빛보다 먼저 깔아, 등과 문의 빛을 흐리지 않는다
    this.put('vignette', 'vignette', { x: width / 2, y: height / 2, w: width, h: height, alpha: 0.9 });
    // 창으로 새어 드는 빛
    for (const [i, x] of PASSAGE.arches.entries()) this.place(`haze${i}`, 'glow', frame, { x, y: 380, w: 620, h: 520, tint: 0x3f9a92, alpha: 0.26, add: true });
    // 붉은 등과 빛줄기, 바닥에 번진 빛. 하나가 가끔 꺼질 듯 떤다
    let red = 0;
    for (const [i, x] of lamps.entries()) {
      const flicker = i === 1 && Math.sin(this.time * 31) + Math.sin(this.time * 47) > 1.15 ? 0.45 : 0.92 + 0.08 * Math.sin(this.time * 9 + i * 2);
      const away = Math.abs(toriX + 40 - x);
      red = Math.max(red, smooth(1 - away / 190) * flicker);
      this.place(`cone${i}`, 'cone', frame, { x, y: 200 + CONE.height / 2, w: CONE.width, h: CONE.height, tint: PASSAGE.red, alpha: 0.62 * flicker, add: true });
      this.place(`bulb${i}`, 'glow', frame, { x, y: 208, w: 190, h: 150, tint: 0xff8a70, alpha: 0.85 * flicker, add: true });
      this.place(`pool${i}`, 'glow', frame, { x, y: floor + 14, w: 420, h: 74, tint: PASSAGE.red, alpha: 0.5 * flicker, add: true });
    }
    // 끝의 문에서 쏟아지는 빛: 둘레의 번짐, 통로로 뻗는 줄기, 바닥의 긴 빛
    const pulse = 1 + 0.02 * Math.sin(this.time * 2.3);
    this.place('shafts', 'shafts', frame, { x: exit.x - exit.width / 2 - SHAFTS.width / 2 + 90, y: exit.top + SHAFTS.height / 2 + 6, w: SHAFTS.width, h: SHAFTS.height, tint: PASSAGE.light, alpha: lerp(0.35, 0.95, near), add: true });
    this.place('street', 'glow', frame, { x: exit.x - 260, y: floor + 22, w: lerp(900, 1700, near), h: 96, tint: PASSAGE.light, alpha: lerp(0.45, 0.9, near), add: true });
    const bloom = lerp(760, 1500, near) * pulse;
    this.place('bloom', 'glow', frame, { x: exit.x, y: 340, w: bloom, h: bloom * 0.94, tint: PASSAGE.light, alpha: lerp(0.28, 0.85, near ** 2), add: true });
    this.drawDust(frame, near);
    this.drawTori(frame, toriX, passage, seconds, cut, red, near);
    // 화면 앞을 스쳐 가는 실루엣. 카메라가 at에 왔을 때 화면 가운데를 지난다
    for (const [i, { kind, at }] of PASSAGE.front.entries()) {
      const w = FRONT_SIZE[kind].width;
      const x = camera + viewWidth / 2 + (at - camera) * parallax.front;
      this.place(`front${i}`, `front-${kind}`, frame, { x, y: H / 2, w, h: H + 80 });
    }
    // 빛이 커져 화면을 덮는다. 그 순간 결투장으로 바뀐다
    const white = clamp01((passage - PASSAGE.whiteFrom) / (1 - PASSAGE.whiteFrom));
    if (white > 0) {
      const grow = lerp(600, 4200, white ** 1.6);
      this.place('burst', 'glow', frame, { x: exit.x, y: 350, w: grow, h: grow, tint: 0xf4fff9, alpha: clamp01(white * 1.4), add: true });
      this.drawWhite(smooth((white - 0.45) / 0.55));
    }
    const dark = 1 - smooth(passage / PASSAGE.riseBy);
    if (dark > 0) this.put('rise', 'dot', { x: width / 2, y: height / 2, w: width, h: height, tint: 0x000000, alpha: dark });
  }

  /** 걷는 토리. 역광이라 몸은 어둡고, 문 쪽 가장자리에 밝은 테가, 붉은 등 밑을 지날 때는 위쪽에 붉은 테가 선다 */
  private drawTori(frame: Frame, x: number, passage: number, seconds: number, cut: number, red: number, near: number): void {
    const { tori, floor } = PASSAGE;
    const keys = frameKeys('walk').filter((key) => this.scene.textures.exists(key));
    if (keys.length === 0) return;
    this.makeRims(keys, cut);
    const cycles = Math.max(1, Math.round((seconds * tori.fps) / keys.length));
    const count = passage * cycles * keys.length;
    const index = Math.min(Math.floor(count), cycles * keys.length - 1);
    if (index < this.step) this.step = 0;
    // 네 장이 한 바퀴이고 두 장마다 한 발을 디딘다
    if (Math.floor(index / 2) > Math.floor(this.step / 2)) this.footfalls = 1;
    this.step = index;
    const key = keys[index % keys.length];
    const source = this.scene.textures.get(key).getSourceImage() as { width: number; height: number };
    const h = (tori.width * source.height) / source.width;
    const bob = Math.abs(Math.sin((count / keys.length) * Math.PI * 2)) * 3;
    const at = { x, y: floor - h / 2 + h * 0.085 - bob, w: tori.width, h, turn: 0.1, crop: (cut / source.width) };
    this.place('shadow', 'glow', frame, { x: x - lerp(20, 190, near), y: floor + 12, w: lerp(330, 760, near), h: 46, tint: 0x000000, alpha: 0.85 });
    this.place('tori', key, frame, { ...at, raw: true, tint: mix(mix(0x31494a, 0x9c4a40, red * 0.7), 0x1c302c, near * 0.75) });
    const part = index % keys.length;
    this.place('rim-red', `rim-top-${part}`, frame, { ...at, tint: 0xff7a62, alpha: red * 0.9, add: true });
    this.place('rim-light', `rim-side-${part}`, frame, { ...at, tint: PASSAGE.light, alpha: lerp(0.35, 1, near), add: true });
  }

  /** 빛 속에 떠다니는 먼지. 가까운 것은 크고 빠르게 지나가고, 문과 등에 가까울수록 밝다 */
  private drawDust(frame: Frame, near: number): void {
    const { dust, exit, lamps } = PASSAGE;
    const viewWidth = frame.width / frame.scale;
    this.specks.forEach((speck, i) => {
      const speed = lerp(0.6, 2.2, speck.depth);
      const span = viewWidth + 80;
      const drift = this.time * dust.drift * (0.4 + speck.depth) + Math.sin(this.time * 0.7 + speck.phase) * 12;
      const local = ((((speck.x * span - frame.camera * speed - drift) % span) + span) % span) - 40;
      const y = 120 + speck.y * 470 + Math.sin(this.time * 0.9 + speck.phase) * 14;
      const x = frame.camera + local;
      const lamp = Math.max(...lamps.map((each) => smooth(1 - Math.abs(x - each) / (40 + (y - 200) * 0.45)) * smooth((y - 190) / 60)));
      const door = smooth(1 - Math.abs(x - exit.x + 160) / 760) * lerp(0.5, 1, near);
      const size = lerp(dust.size[0], dust.size[1], speck.depth ** 2) * 2.4;
      const alpha = clamp01(0.06 + lamp * 0.75 + door * 0.8) * (0.6 + 0.4 * Math.sin(this.time * 1.7 + speck.phase));
      this.place(`dust${i}`, 'glow', frame, { x, y, w: size, h: size, tint: lamp > door ? 0xffb09a : PASSAGE.light, alpha, add: true });
    });
  }

  private drawWhite(alpha: number): void {
    if (alpha <= 0) return;
    const { width, height } = this.scene.scale;
    this.put('white', 'dot', { x: width / 2, y: height / 2, w: width, h: height, tint: 0xf6fffa, alpha: Math.min(1, alpha) });
  }

  /** 빛이 걷힌다. 하얀 판을 옅게 하면 뿌연 회색이 되므로, 빛으로 더해 두고 붉은 기부터 빠지며 초록 잔광으로 꺼지게 한다 */
  private drawAfterglow(left: number): void {
    if (left <= 0) return;
    const { width, height } = this.scene.scale;
    const at = (power: number): number => Math.round(255 * left ** power);
    this.put('after', 'dot', { x: width / 2, y: height / 2, w: width, h: height, tint: (at(2.4) << 16) | (at(1.6) << 8) | at(1.8), add: true });
  }

  // ---- 그림 놓기 ----

  private shown = new Set<string>();
  private order = 0;

  private begin(): void {
    this.shown.clear();
    this.order = 0;
  }

  private end(): void {
    for (const [name, image] of this.images) if (!this.shown.has(name)) image.setVisible(false);
  }

  /** 카메라에 대한 빠르기가 speed인 겹. x는 카메라가 0일 때 화면 왼쪽에서 잰 자리다 */
  private layer(name: string, frame: Frame, x: number, y: number, w: number, h: number, speed: number): void {
    this.place(name, name, frame, { x: x + frame.camera * (1 - speed), y, w, h });
  }

  /** 통로의 자리(높이 720px 기준)에 놓는다. 다가가는 동안 바닥 선이 화면에서 움직이지 않게 바닥을 축으로 키운다 */
  private place(name: string, texture: string, frame: Frame, spot: Spot): void {
    const base = frame.height / H;
    const pivot = PASSAGE.floor;
    this.put(name, texture, {
      ...spot,
      x: (spot.x - frame.camera) * frame.scale,
      y: pivot * base + (spot.y - pivot) * frame.scale,
      w: spot.w * frame.scale,
      h: spot.h * frame.scale,
    });
  }

  private put(name: string, texture: string, { x, y, w, h, tint = 0xffffff, alpha = 1, add = false, turn = 0, crop = 0, raw = false }: Spot): void {
    const key = raw ? texture : this.texture(texture);
    let image = this.images.get(name);
    if (!image) {
      image = this.scene.add.image(0, 0, key).setScrollFactor(0);
      this.images.set(name, image);
    }
    if (image.texture.key !== key) image.setTexture(key);
    this.order += 1;
    image
      .setPosition(x, y)
      .setDisplaySize(w, h)
      .setRotation(turn)
      .setTint(tint)
      .setAlpha(alpha)
      .setBlendMode(add ? 'ADD' : 'NORMAL')
      .setDepth(DEPTH + this.order * 1e-3)
      .setVisible(alpha > 0.002);
    if (crop > 0) image.setCrop(image.width * crop, 0, image.width * (1 - crop), image.height);
    else if (image.isCropped) image.setCrop();
    this.shown.add(name);
  }

  // ---- 텍스처 ----

  /** 이름의 텍스처를 처음 쓸 때 칠한다 */
  private texture(name: string): string {
    const key = KEY + name;
    if (this.scene.textures.exists(key)) return key;
    const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): string => {
      const made = this.scene.textures.createCanvas(key, w, h);
      if (made) {
        draw(made.getContext());
        made.refresh();
      }
      return key;
    };
    const arenaKey = textureKey('gi-arena');
    const arena = this.scene.textures.exists(arenaKey) ? (this.scene.textures.get(arenaKey).getSourceImage() as HTMLImageElement) : null;
    switch (name) {
      case 'dot':
        return paint(4, 4, (g) => {
          g.fillStyle = '#ffffff';
          g.fillRect(0, 0, 4, 4);
        });
      case 'far':
        return paint(FAR_WIDTH / 2, H / 2, (g) => {
          g.scale(0.5, 0.5);
          paintFar(g, FAR_WIDTH, arena);
        });
      case 'beyond':
        return paint(BEYOND.width, BEYOND.height, (g) => paintBeyond(g, BEYOND.width, BEYOND.height, arena));
      case 'wall':
        return paint(WALL_SPAN.right - WALL_SPAN.left, H, paintWall);
      case 'cone':
        return paint(CONE.width, CONE.height, (g) => paintCone(g, CONE.width, CONE.height));
      case 'shafts':
        return paint(SHAFTS.width, SHAFTS.height, (g) => paintShafts(g, SHAFTS.width, SHAFTS.height));
      case 'vignette':
        return paint(320, 180, (g) => paintVignette(g, 320, 180));
      case 'front-pillar':
      case 'front-cables':
      case 'front-beam': {
        const kind = name.slice('front-'.length) as keyof typeof FRONT_SIZE;
        return paint(FRONT_SIZE[kind].width, H + 80, (g) => paintFront(g, kind));
      }
      default:
        return name.startsWith('rim-') ? key : paint(GLOW, GLOW, (g) => paintGlow(g, GLOW));
    }
  }

  /** 걷기 그림마다 문 쪽(오른쪽 위)과 등 쪽(위)의 테를 많아야 limit장 만든다. 만든 것이 있으면 true다. 꼬리를 자른 자리가 바뀌면 다시 만든다 */
  private makeRims(keys: readonly string[], cut: number, limit = Infinity): boolean {
    if (this.rimCut !== cut) {
      this.rimCut = cut;
      this.rims.clear();
    }
    let made = 0;
    for (const [i, key] of keys.entries()) {
      for (const [side, dx, dy] of [['side', -13, 8], ['top', 2, 15]] as const) {
        const name = `${KEY}rim-${side}-${i}`;
        if (this.rims.has(name)) continue;
        if (made >= limit) return true;
        const source = this.scene.textures.get(key).getSourceImage() as HTMLImageElement;
        for (const [image, shown] of this.images) if (shown.texture.key === name) this.drop(image);
        if (this.scene.textures.exists(name)) this.scene.textures.remove(name);
        const canvas = this.scene.textures.createCanvas(name, source.width, source.height);
        this.rims.add(name);
        made += 1;
        if (!canvas) continue;
        paintRim(canvas.getContext(), source, source.width, source.height, dx, dy, cut);
        canvas.refresh();
      }
    }
    return made > 0;
  }

  private drop(name: string): void {
    this.images.get(name)?.destroy();
    this.images.delete(name);
  }

  private hideAll(): void {
    for (const image of this.images.values()) image.setVisible(false);
  }

  // ---- 영상 ----

  /** 연출 담당의 통로 영상을 화면 가득 튼다. 통로가 시작될 때 처음부터 튼다. */
  private playVideo(passage: number): void {
    if (!this.video && VIDEO) {
      const video = document.createElement('video');
      video.src = VIDEO;
      video.muted = isMuted();
      video.volume = gainOf(userSettings().master);
      video.playsInline = true;
      Object.assign(video.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', objectFit: 'cover', background: '#000', zIndex: '50', pointerEvents: 'none' });
      document.body.appendChild(video);
      void video.play().catch(() => undefined);
      this.video = video;
    }
    if (this.video) this.video.style.opacity = String(Math.min(1, passage / VIDEO_EDGE, (1 - passage) / VIDEO_EDGE));
  }

  private stopVideo(): void {
    this.video?.remove();
    this.video = null;
  }

  destroy(): void {
    this.stopVideo();
    for (const name of [...this.images.keys()]) this.drop(name);
    for (const key of this.scene.textures.getTextureKeys()) if (key.startsWith(KEY)) this.scene.textures.remove(key);
  }
}

interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
  tint?: number;
  alpha?: number;
  add?: boolean;
  turn?: number;
  /** 왼쪽에서 이만큼(비율)을 그리지 않는다 */
  crop?: number;
  /** texture가 이미 있는 텍스처의 이름이다 */
  raw?: boolean;
}

/** 두 색을 t만큼 섞는다 */
function mix(a: number, b: number, t: number): number {
  const at = (shift: number): number => Math.round(lerp((a >> shift) & 0xff, (b >> shift) & 0xff, clamp01(t))) << shift;
  return at(16) | at(8) | at(0);
}
