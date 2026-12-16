import type Phaser from 'phaser';
import { FRONT_SIZE, paintCone, paintFront, paintGlow, paintRim, paintVignette, seeded } from '../art/passage';
import type { FrontKind } from '../art/passage';
import { CHAIN_PICTURE, GATE_PICTURE } from '../art/propPictures';
import { isMuted } from '../audio/mute';
import { PASSAGE, WHITE_OUT } from '../config/entranceLook';
import { gainOf, userSettings } from '../config/userSettings';
import { frameKeys } from './toriFrames';

/**
 * 보스전 결투장에 들어서는 통로 연출(2026-12-15, 2026-12-16에 그림으로 다시 만듦, sim/arenaEntrance.ts). 쇠창살 창과 붉은 등이 늘어선
 * 통로를 토리가 왼쪽에서 오른쪽으로 걸어, 빛이 쏟아지는 문 앞에 검게 선다. 벽은 개발 담당이 제미나이로 뽑은 그림 한 장이고, 카메라가 옮겨 가면
 * 그림의 원근대로 천장과 바닥이 벽보다 빨리 움직인다. 창밖의 빛이 창을 차례로 훑고, 붉은 등이 떨고, 화면 앞으로 사슬과 쇠기둥이 스쳐 간다.
 * 끝에는 문의 빛이 커져 화면을 하얗게 덮고, 덮인 동안 장면이 바뀐 뒤 빛이 걷히며 결투장이 보인다.
 * 얹는 빛은 art/passage.ts, 자리와 빠르기는 config/entranceLook.ts에 있다. 빛의 그림은 접수에 있는 동안 나눠 칠하고 장면을 닫을 때 지운다.
 * 관중 소리는 RoomScene이 되풀이하는 소리(crowd)로 내고, 발소리는 footfalls를 읽어 낸다.
 *
 * 연출 담당이 장면을 영상으로 만들어 오면 src/assets/arena-entrance/에 passage.mp4(또는 .webm)로 넣는다. 그러면 이 그림 대신
 * 그 영상을 화면 가득 튼다(오프닝 영상과 같은 방법, ui/opening.ts). 영상의 길이에 맞추려면 튜닝 패널의 보스전 들어서기 > 통로를 걷는 시간을 바꾼다.
 */
const FILES = import.meta.glob<string>('../assets/arena-entrance/*.{mp4,webm}', { eager: true, query: '?url&no-inline', import: 'default' });
const VIDEO = Object.values(FILES)[0] ?? null;
const WALL = import.meta.glob<string>('../assets/arena-entrance/wall.jpg', { eager: true, query: '?url&no-inline', import: 'default' });
/** 영상이 처음과 끝에 검은 화면에서 떠오르고 가라앉는 시간(통로 비율) */
const VIDEO_EDGE = 0.12;

/** 오프닝과 회귀 연출(view/wakeView.ts, 2001)보다 위에 그린다 */
const DEPTH = 2002;
const KEY = 'passage-';
const H = 720;
const CONE = { width: 420, height: 400 };
const GLOW = 256;
/** 미리 칠해 둘 그림 */
const WARM = ['dot', 'glow', 'vignette', 'cone', 'front-pillar', 'front-chains'];

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => clamp01(t) ** 2 * (3 - 2 * clamp01(t));

interface Speck {
  x: number;
  y: number;
  depth: number;
  phase: number;
}

/** 벽 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts). 영상이 있으면 쓰지 않는다 */
export function queuePassageArt(scene: Phaser.Scene): void {
  const url = Object.values(WALL)[0];
  if (url && !VIDEO && !scene.textures.exists(PASSAGE.wall.key)) scene.load.image(PASSAGE.wall.key, url);
}

/** 카메라가 벽에 대해 1만큼 옮길 때 그 줄이 얼마나 더 움직이는지. 벽은 0이고, 천장과 바닥은 화면 쪽일수록 크다 */
function nearness(y: number): number {
  const { ceiling, floor, top, bottom } = PASSAGE.room;
  if (y < ceiling) return ((top - 1) * (ceiling - y)) / ceiling;
  return y > floor ? ((bottom - 1) * (y - floor)) / (H - floor) : 0;
}

/** 화면에 놓을 때의 기준. 통로의 자리(x, y)를 화면 px로 바꾼다 */
interface Frame {
  scale: number;
  /** 화면 왼쪽 끝과 가운데에 오는 벽의 x */
  camera: number;
  center: number;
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
  /** 벽 그림을 입힌 그물. 줄 넷(위 끝, 천장 이음, 바닥 이음, 아래 끝)마다 옆으로 다르게 밀어 원근을 낸다 */
  private wall: Phaser.GameObjects.Mesh2D | null = null;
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
    const { walk, zoom, exit, lamps, windows, room, wall, widest } = PASSAGE;
    const scale = Math.max((height / H) * lerp(zoom.from, zoom.to, passage ** 2), width / widest);
    const viewWidth = width / scale;
    const toriX = lerp(walk.from, walk.to, passage);
    // 천장과 바닥이 벽보다 더 밀리므로, 화면 모서리에서도 그림이 남는 데까지만 카메라를 옮긴다
    const lean = Math.max(room.top, room.bottom) - 1;
    const slack = lean * (room.center - viewWidth / 2);
    const goal = toriX - lerp(walk.screenFrom, walk.screenTo, passage) * viewWidth;
    const camera = Math.max(slack / (1 + lean), Math.min(goal, (wall.width - viewWidth + slack) / (1 + lean)));
    const frame: Frame = { scale, camera, center: camera + viewWidth / 2, width, height };
    const near = smooth((passage - 0.35) / 0.65);
    // 검은 바탕. 벽 그림을 불러오지 못했어도 게임 화면이 비치지 않는다
    this.put('black', 'dot', { x: width / 2, y: height / 2, w: width, h: height, tint: 0x020505 });
    this.drawWall(frame);
    // 어두운 둘레는 빛보다 먼저 깔아, 등과 문의 빛을 흐리지 않는다
    this.put('vignette', 'vignette', { x: width / 2, y: height / 2, w: width, h: height, alpha: 0.85 });
    // 창밖으로 거대한 것이 지나간다. 창이 차례로 어두워졌다가, 가렸던 빛이 쏟아져 들어와 바닥까지 밝힌다
    windows.x.forEach((x, i) => {
      const pulse = (at: number): number => Math.exp(-(((passage - at) / windows.width) ** 2));
      const sweep = pulse(windows.at[i] + windows.lag);
      // 빛 그림은 가운데만 짙으므로, 창보다 훨씬 크게 놓아 창과 그 아래 바닥이 고르게 어두워지게 한다
      this.place(`hidden${i}`, 'glow', frame, { x: x - 10, y: windows.y + 40, w: 760, h: 1080, tint: 0x06100f, alpha: 0.82 * pulse(windows.at[i]) });
      const breath = 0.1 + 0.03 * Math.sin(this.time * 1.9 + i * 2.1);
      this.place(`haze${i}`, 'glow', frame, { x, y: windows.y, w: 430, h: 470, tint: 0x8fe8cf, alpha: breath + 0.55 * sweep, add: true });
      this.place(`patch${i}`, 'glow', frame, { x: this.onFloor(frame, x - 40, 646), y: 646, w: 400, h: 74, tint: PASSAGE.light, alpha: 0.42 * sweep, add: true });
    });
    // 붉은 등. 그려진 빛줄기 위에 같은 모양의 빛을 얹고, 꺼질 듯 떨 때는 같은 모양의 어둠을 얹는다. 가운데 등이 가장 낡았다
    let red = 0;
    lamps.x.forEach((x, i) => {
      const fails = Math.sin(this.time * 31 + i) + Math.sin(this.time * 47) > (i === 1 ? 1.1 : 1.8);
      const level = fails ? 0.35 : 0.92 + 0.08 * Math.sin(this.time * 9 + i * 2);
      const pool = this.onFloor(frame, x, lamps.pool);
      red = Math.max(red, smooth(1 - Math.abs(toriX + 50 - x) / 150) * level);
      const cone = { x, y: lamps.y + 236, w: 250, h: 490 };
      if (fails) {
        this.place(`dark${i}`, 'cone', frame, { ...cone, w: 330, tint: 0x081012, alpha: 0.85 });
        this.place(`dim${i}`, 'glow', frame, { x: pool, y: lamps.pool, w: 420, h: 100, tint: 0x081012, alpha: 0.7 });
      }
      this.place(`cone${i}`, 'cone', frame, { ...cone, tint: PASSAGE.red, alpha: 0.18 * level, add: true });
      this.place(`bulb${i}`, 'glow', frame, { x, y: lamps.y, w: 150, h: 110, tint: 0xff8a70, alpha: 0.75 * level, add: true });
      this.place(`pool${i}`, 'glow', frame, { x: pool, y: lamps.pool, w: 250, h: 50, tint: PASSAGE.red, alpha: 0.28 * level, add: true });
    });
    // 문에서 쏟아지는 빛: 둘레의 번짐과 바닥의 긴 빛
    const pulse = 1 + 0.02 * Math.sin(this.time * 2.3);
    const bloom = lerp(560, 1250, near) * pulse;
    this.place('street', 'glow', frame, { x: this.onFloor(frame, exit.x, 648), y: 648, w: lerp(520, 1150, near), h: 110, tint: PASSAGE.light, alpha: lerp(0.3, 0.75, near), add: true });
    this.place('bloom', 'glow', frame, { x: exit.x, y: exit.y, w: bloom, h: bloom * 0.96, tint: PASSAGE.light, alpha: lerp(0.3, 0.85, near ** 2), add: true });
    this.drawDust(frame, near);
    // 끝으로 갈수록 커지는 빛. 토리 뒤에 깔아 토리가 빛 앞에 검게 선다
    const white = clamp01((passage - PASSAGE.whiteFrom) / (1 - PASSAGE.whiteFrom));
    if (white > 0) {
      const grow = lerp(420, 4200, white ** 1.8);
      this.place('burst', 'glow', frame, { x: exit.x, y: exit.y, w: grow, h: grow, tint: 0xf4fff9, alpha: clamp01(white * 1.3), add: true });
    }
    this.drawTori(frame, toriX, passage, seconds, cut, red, near);
    PASSAGE.front.forEach(({ kind, at, speed }, i) => {
      const { width: w, height: h, grow } = FRONT_SIZE[kind];
      this.place(`front${i}`, `front-${kind}`, frame, { x: frame.center + (at - passage) * speed, y: h * grow * 0.5 - 60, w: w * grow, h: h * grow });
    });
    // 빛이 화면을 다 덮는 순간 결투장으로 바뀐다
    this.drawWhite(smooth((white - 0.5) / 0.5));
    const dark = 1 - smooth(passage / PASSAGE.riseBy);
    if (dark > 0) this.put('rise', 'dot', { x: width / 2, y: height / 2, w: width, h: height, tint: 0x000000, alpha: dark });
  }

  /** 벽에서 잰 x에 있던 바닥(또는 천장)의 점이 지금 보이는 자리 */
  private onFloor(frame: Frame, x: number, y: number): number {
    return x - nearness(y) * (frame.center - PASSAGE.room.center);
  }

  /** 벽 그림을 카메라에 맞춰 놓는다 */
  private drawWall(frame: Frame): void {
    const { wall, room } = PASSAGE;
    if (!this.scene.textures.exists(wall.key)) return;
    const rows = [0, room.ceiling, room.floor, H];
    if (!this.wall) {
      // 점마다 x, y, 그림의 가로와 세로 비율이다. Mesh2D는 그림의 세로를 아래에서 위로 읽는다(known-issues 157번)
      const vertices = rows.flatMap((y) => [0, 1].flatMap((u) => [0, 0, u, 1 - y / H]));
      const indices = [0, 1, 2].flatMap((r) => [r * 2, r * 2 + 1, r * 2 + 2, 0, r * 2 + 1, r * 2 + 2, r * 2 + 3, 0]);
      this.wall = this.scene.add.mesh2d(0, 0, wall.key, vertices, indices).setScrollFactor(0);
      this.wall.indicesOrdered = indices;
      this.wall.useOrderedIndices = true;
    }
    rows.forEach((y, r) => {
      for (const u of [0, 1]) {
        const at = this.toScreen(frame, this.onFloor(frame, u * wall.width, y), y);
        const i = (r * 2 + u) * 4;
        this.wall!.vertices[i] = at.x;
        this.wall!.vertices[i + 1] = at.y;
      }
    });
    this.order += 1;
    this.wall.setDepth(DEPTH + this.order * 1e-3).setVisible(true);
  }

  /** 걷는 토리. 역광이라 몸은 어둡고, 문 쪽 가장자리에 밝은 테가, 붉은 등 밑을 지날 때는 위쪽에 붉은 테가 선다 */
  private drawTori(frame: Frame, x: number, passage: number, seconds: number, cut: number, red: number, near: number): void {
    const { tori, ground } = PASSAGE;
    const foot = this.onFloor(frame, x, ground);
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
    const at = { x: foot, y: ground - (tori.feet[index % tori.feet.length] - 0.5) * h, w: tori.width, h, turn: 0.1, crop: cut / source.width };
    this.place('shadow', 'glow', frame, { x: foot - lerp(16, 60, near), y: ground + 3, w: lerp(290, 440, near), h: 40, tint: 0x000000, alpha: 0.95 });
    this.place('tori', key, frame, { ...at, raw: true, tint: mix(mix(0x31494a, 0x9c4a40, red * 0.7), 0x0b1513, near * 0.9) });
    const part = index % keys.length;
    this.place('rim-red', `rim-top-${part}`, frame, { ...at, tint: 0xff7a62, alpha: red * 0.9, add: true });
    this.place('rim-light', `rim-side-${part}`, frame, { ...at, tint: PASSAGE.light, alpha: lerp(0.35, 1, near), add: true });
  }

  /** 빛 속에 떠다니는 먼지. 가까운 것은 크고 빠르게 지나가고, 문과 등에 가까울수록 밝다 */
  private drawDust(frame: Frame, near: number): void {
    const { dust, exit, lamps, windows } = PASSAGE;
    const viewWidth = frame.width / frame.scale;
    this.specks.forEach((speck, i) => {
      const speed = lerp(0.6, 2.2, speck.depth);
      const span = viewWidth + 80;
      const drift = this.time * dust.drift * (0.4 + speck.depth) + Math.sin(this.time * 0.7 + speck.phase) * 12;
      const local = ((((speck.x * span - frame.camera * speed - drift) % span) + span) % span) - 40;
      const y = 120 + speck.y * 470 + Math.sin(this.time * 0.9 + speck.phase) * 14;
      const x = frame.camera + local;
      const lamp = Math.max(...lamps.x.map((each) => smooth(1 - Math.abs(x - each) / (26 + (y - lamps.y) * 0.24)) * smooth((y - lamps.y) / 60)));
      // 창에서 왼쪽 아래로 비껴드는 빛과 문의 빛
      const beam = Math.max(...windows.x.map((each) => smooth(1 - Math.abs(x - each + (y - windows.y) * 0.4) / 110)));
      const door = Math.max(0.35 * beam, smooth(1 - Math.abs(x - exit.x) / 420) * lerp(0.5, 1, near));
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
    this.wall?.setVisible(false);
  }

  private end(): void {
    for (const [name, image] of this.images) if (!this.shown.has(name)) image.setVisible(false);
  }

  /** 통로의 자리(높이 720px 기준)를 화면 px로 바꾼다. 다가가는 동안 토리가 디디는 줄이 화면에서 움직이지 않게 그 줄을 축으로 키운다 */
  private toScreen(frame: Frame, x: number, y: number): { x: number; y: number } {
    const { ground } = PASSAGE;
    return { x: (x - frame.camera) * frame.scale, y: (ground * frame.height) / H + (y - ground) * frame.scale };
  }

  /** 통로의 자리에 놓는다 */
  private place(name: string, texture: string, frame: Frame, spot: Spot): void {
    this.put(name, texture, { ...spot, ...this.toScreen(frame, spot.x, spot.y), w: spot.w * frame.scale, h: spot.h * frame.scale });
  }

  /**
   * 화면 px의 자리에 놓는다. 화면에 붙은 그림(scrollFactor 0)도 카메라 배율이 1이 아니면 화면 가운데를 중심으로 커지거나 작아지므로, 그만큼
   * 되돌려 놓는다. 빛이 걷히는 동안에는 결투장의 고정 시야(view/arenaCamera.ts)라 배율이 1보다 작다.
   */
  private put(name: string, texture: string, { x, y, w, h, tint = 0xffffff, alpha = 1, add = false, turn = 0, crop = 0, raw = false }: Spot): void {
    const key = raw ? texture : this.texture(texture);
    const { zoom, width, height } = this.scene.cameras.main;
    let image = this.images.get(name);
    if (!image) {
      image = this.scene.add.image(0, 0, key).setScrollFactor(0);
      this.images.set(name, image);
    }
    if (image.texture.key !== key) image.setTexture(key);
    this.order += 1;
    image
      .setPosition(width / 2 + (x - width / 2) / zoom, height / 2 + (y - height / 2) / zoom)
      .setDisplaySize(w / zoom, h / zoom)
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
    switch (name) {
      case 'dot':
        return paint(4, 4, (g) => {
          g.fillStyle = '#ffffff';
          g.fillRect(0, 0, 4, 4);
        });
      case 'cone':
        return paint(CONE.width, CONE.height, (g) => paintCone(g, CONE.width, CONE.height));
      case 'vignette':
        return paint(320, 180, (g) => paintVignette(g, 320, 180));
      case 'front-pillar':
      case 'front-chains': {
        const kind = name.slice('front-'.length) as FrontKind;
        const picture = kind === 'pillar' ? GATE_PICTURE : CHAIN_PICTURE;
        const { width, height } = FRONT_SIZE[kind];
        return paint(width, height, (g) => {
          if (this.scene.textures.exists(picture.key)) paintFront(g, kind, this.scene.textures.get(picture.key).getSourceImage() as HTMLImageElement);
        });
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
    this.wall?.setVisible(false);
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
    this.wall?.destroy();
    this.wall = null;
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
