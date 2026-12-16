import type Phaser from 'phaser';
import { drawThorn, THORN } from '../art/thorn';
import { ARENA_ART, MACHINE_LAMPS, onMachine } from '../config/arenaLook';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { BackdropData, Point } from '../rooms/rooms';
import { WAKE_LAMPS } from '../sim/arenaDevices';
import type { Beam, BossPart, ThornBed } from '../sim/arenaDevices';
import type { Duel } from '../sim/duel';
import type { Box } from '../sim/opponent';
import type { Simulation } from '../sim/simulation';
import { BACKDROP_DEPTH } from './backdrops';
import { PlatformPool, platformArtReady } from './platformArt';
import { drawTemporary } from './roomView';

/**
 * 보스전 결투장의 장치(sim/arenaDevices.ts)와 분위기를 그린다(2026-12-16).
 * 뒤의 거대한 기계에 달린 큰 등이 바닥을 은은하게 비추고, 비춘 자리에서 가시가 솟는다. 싸움의 부분이 넘어갈수록 배경이 어두워지고 등이 밝아진다.
 * 빛은 기계의 등과 같은 연둣빛 하양이다. 무기 상성의 색(빨강, 분홍, 하늘색)과 보스의 예고(노랑)와 겹치지 않는다.
 *
 * 빛은 다치지 않는 예고라서 무대 조명처럼 옅게 그린다. 처음에는 바닥을 태우는 굵은 빛줄기로 그렸는데, 개발 담당이 "강렬한 레이저가 갑자기
 * 튀어나왔다"고 짚었다. 다치는 것은 가시뿐이고, 가시가 솟을 바닥에는 솟기 전에 빨간 장판이 깔린다(MARK).
 */
const LIGHT = { core: 0xf6ffe0, body: 0xc9ff8f, deep: 0x7fe06a };
const DEPTH = { mist: BACKDROP_DEPTH - 5, shade: BACKDROP_DEPTH + 0.3, lamp: BACKDROP_DEPTH + 0.4, beam: -7, floor: 9, thorn: 12, spark: 22, mote: 23 };
/** 부분마다 배경을 어둡게 덮는 정도와, 기계가 깨어난 뒤 등이 켜져 있는 정도 */
const MOOD = { shade: [0, 0.22, 0.46], lamp: [0.26, 0.38, 0.55], asleep: 0.03, ease: 1.6, color: 0x04110f };
const KEYS = { glow: 'arena-glow', thorn: 'arena-thorn' };
/**
 * 등에서 바닥으로 내리는 조명. 사다리꼴을 layers겹 겹쳐 가운데가 조금 밝고 가장자리가 번지며, 등 가까이가 조금 더 밝다.
 * half는 훑는 빛이 바닥에 닿는 자리의 반너비(m), alpha는 가운데의 밝기, fadeIn은 켜지는 시간(초)이다
 */
const SHAFT = { layers: 18, half: 0.95, alpha: 0.2, near: 0.13, pool: 0.42, fadeIn: 0.45 };
/** 번지는 가시가 솟고 들어가는 시간(초)과 사이의 거리(m) */
const SPROUT = { rise: 0.07, stay: 0.12, sink: 0.26, every: 0.27 };
/**
 * 가시가 솟을 바닥에 까는 빨간 장판(2026-12-17). 그 전에는 솟을 가시의 모습을 빛으로 비추고 바닥에서 끝을 조금 내밀어 보여 줬는데, 예고를 진짜 가시로
 * 보고 그때 뛰는 사람이 많았다(플레이테스트). 그래서 솟기 전에는 가시를 하나도 그리지 않고, 맞을 자리와 때만 바닥에 칠한다.
 * 솟을 때가 가까울수록 진해진다(far에서 near로). up과 down은 바닥 윗면에서 위아래로 칠하는 두께, glow는 그 위로 번지는 붉은빛의 높이(m)다.
 * 빨강은 불(config/weapons.ts의 0xff4a26)보다 붉어서, 불이 통하는 때라는 뜻으로 읽히지 않는다.
 */
const MARK = { color: 0xff1a36, hot: 0xff8d92, up: 0.04, down: 0.1, glow: 0.42, far: 0.3, near: 1, step: 0.125 };
/** 빛이 지나간 길을 따라 솟는 가시. early는 닿으면 다치는 자리보다 먼저 솟기 시작하는 시간(초)이다 */
const RUN = { every: 0.25, early: 0.07, sink: 0.24, wide: 0.5 };
/**
 * 기계가 깨어나는 장면의 카메라와 부스러기. 기계의 가운데 등에서 down(m)만큼 아래를 zoom배로 비춘다. 큰 등 둘이 함께 들어오는 배율이다.
 * 장면이 지난 몫으로 rise까지 다가가고 fall부터 싸우던 화면으로 돌아온다. dustHalf는 부스러기가 떨어지는 자리의 반너비(m)다.
 */
const WAKE = { down: 0.72, zoom: 1.35, rise: 0.2, fall: 0.72, shade: 0.66, dust: 60, dustHalf: 4.5 };
const FALL = { seconds: 1.1, gravity: 16 };
/**
 * 기계의 발치에 흐르는 안개(2026-12-17). 화면을 고정하면 배경이 멈춘 그림으로 보여, 기계(먼 층)와 앞의 검은 구조물 사이로 느리게 흘려 보낸다.
 * y는 결투장 그림의 px이고 drift는 흐르는 빠르기(m/s), wide와 tall은 한 덩이의 크기(m), reach는 흐르는 구간의 반너비(m)다. 다치는 빛(등의 연둣빛)과
 * 헷갈리지 않게 푸르고 옅다.
 */
const MIST = { color: 0x8fd6d8, alpha: 0.2, reach: 11, banks: [
  { y: 560, drift: 0.22, wide: 13, tall: 2.6 },
  { y: 610, drift: -0.15, wide: 16, tall: 3 },
  { y: 660, drift: 0.34, wide: 10, tall: 2.2 },
  { y: 520, drift: -0.28, wide: 9, tall: 1.8 },
] } as const;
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
  /** 그린 높이와 폭(m), 다 솟아 있는 시간과 들어가는 시간(초) */
  tall: number;
  wide: number;
  stay: number;
  sink: number;
}

/** 등이 켜지는 밝기. 번쩍 켜졌다가 한 번 꺼질 듯 흔들린 뒤 자리 잡는다(view/arenaRevealView.ts와 같은 모양). since는 켜진 뒤 지난 시간(초) */
const strike = (since: number): number => (since <= 0 ? 0 : since < 0.05 ? 1 : since < 0.11 ? 0.25 : Math.min(0.85, 0.6 + (since - 0.11) * 1.2));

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
  private readonly mist: Pool;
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
  private sprouts: Sprout[] = [];
  private sprouted = new WeakMap<object, number>();
  private falling: { box: Box; spin: number }[] = [];
  private fallen = 0;
  private known: Box[] = [];

  private readonly scene: Phaser.Scene;
  /** 떨어지는 위쪽 발판의 쇠 발판 그림 */
  private readonly slabs: PlatformPool;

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
    this.mist = new Pool(scene, DEPTH.mist, 'ADD');
    this.lamps = new Pool(scene, DEPTH.lamp, 'ADD');
    this.beams = scene.add.graphics().setDepth(DEPTH.beam).setBlendMode('ADD');
    this.thorns = new Pool(scene, DEPTH.thorn, 'NORMAL');
    this.glows = new Pool(scene, DEPTH.mote, 'ADD');
    this.perches = scene.add.graphics().setDepth(DEPTH.floor);
    this.scene = scene;
    this.slabs = new PlatformPool(scene, DEPTH.floor + 0.1);
    this.floor = scene.add.graphics().setDepth(DEPTH.floor);
    this.sparks = scene.add.graphics().setDepth(DEPTH.spark).setBlendMode('ADD');
  }

  destroy(): void {
    for (const object of [this.shade, this.mist, this.lamps, this.beams, this.thorns, this.glows, this.perches, this.floor, this.sparks, this.slabs]) object?.destroy();
  }

  update(realDt: number): void {
    const { duel } = this;
    if (!duel?.devices) return;
    const dt = realDt * this.sim.timeScale;
    this.time += dt;
    for (const pool of [this.mist, this.lamps, this.thorns, this.glows]) pool.begin();
    for (const g of [this.beams, this.floor, this.sparks, this.perches]) g.clear();
    const { beams, beds, waking } = duel.devices;
    const part = duel.phase === 'won' ? 1 : duel.opponent.part;
    this.drawMist(duel);
    this.drawMood(part, beams, dt);
    if (waking !== null) this.drawDust(waking);
    for (const beam of beams) this.drawBeam(beam, duel.data.floorY);
    for (const bed of beds) this.drawBed(bed, duel.data.floorY);
    this.drawSprouts(duel);
    this.drawFalling(duel, dt);
    if (part > 1 && duel.phase === 'fighting') this.drawMotes(duel, part);
    for (const pool of [this.mist, this.lamps, this.thorns, this.glows]) pool.end();
  }

  /** 기계의 발치에 흐르는 안개. 싸움터를 벗어나기 전에 옅어졌다가 반대쪽에서 다시 나타난다 */
  private drawMist({ data: { left, right } }: Duel): void {
    const { picture } = this;
    if (!picture) return;
    const middle = (left + right) / 2;
    MIST.banks.forEach(({ y, drift, wide, tall }, i) => {
      const span = MIST.reach * 2;
      const at = (((hash(i + 600) * span + this.time * drift) % span) + span) % span - MIST.reach;
      const fade = smooth((1 - Math.abs(at) / MIST.reach) * 2);
      const breath = 0.85 + 0.15 * Math.sin(this.time * 0.4 + i * 2);
      this.mist
        .next(KEYS.glow)
        .setPosition(toPx(middle + at), toPx(picture.y + (y / ARENA_ART.height) * picture.height))
        .setDisplaySize(toPx(wide), toPx(tall))
        .setTint(MIST.color)
        .setAlpha(MIST.alpha * fade * breath);
    });
  }

  /** 결투장 그림의 자리(px)를 방의 자리(m)로 바꾼다. 그림을 껐으면 null이다 */
  private onPicture({ x, y }: Point): Point | null {
    const { picture } = this;
    return picture ? { x: picture.x + (x / ARENA_ART.width) * picture.width, y: picture.y + (y / ARENA_ART.height) * picture.height } : null;
  }

  /** 등의 자리(m) */
  private lampAt(i: number): Point | null {
    return this.onPicture(MACHINE_LAMPS[i]);
  }

  /**
   * 기계가 깨어나는 동안 카메라를 기계 쪽으로 당겼다가 싸우던 화면으로 돌려놓는다. RoomScene이 카메라를 놓은 다음에 부르고, 그때의 자리와 배율
   * (보스전의 고정 시야, view/arenaCamera.ts)에서 떠나 그리로 돌아온다.
   */
  moveCamera(camera: Phaser.Cameras.Scene2D.Camera): void {
    const { picture } = this;
    const waking = this.duel?.waking ?? null;
    if (!picture || waking === null) return;
    const pull = smooth(waking / WAKE.rise) * (1 - smooth((waking - WAKE.fall) / (1 - WAKE.fall)));
    if (pull <= 0) return;
    const now = camera.zoom + (WAKE.zoom - camera.zoom) * pull;
    const [halfX, halfY] = [camera.width / 2, camera.height / 2];
    const from = { x: camera.scrollX + halfX, y: camera.scrollY + halfY };
    const machine = this.onPicture(onMachine('middle')) ?? picture;
    const to = { x: toPx(machine.x), y: toPx(machine.y + WAKE.down) };
    // 그림 위쪽의 빈 곳이 보이지 않게 한다
    const top = toPx(picture.y) + halfY / now;
    camera.setZoom(now);
    camera.setScroll(from.x + (to.x - from.x) * pull - halfX, Math.max(top, from.y + (to.y - from.y) * pull) - halfY);
  }

  private drawMood(part: BossPart, beams: readonly Beam[], dt: number): void {
    const { duel } = this;
    const ease = 1 - Math.exp(-dt * MOOD.ease);
    const fighting = duel?.phase === 'fighting' || duel?.phase === 'downed';
    const waking = duel?.waking ?? null;
    const awake = duel?.devices?.awake ?? false;
    const beds = duel?.devices?.beds ?? [];
    const calling = beams.length > 0 || beds.some(({ grown }) => grown === 0);
    // 등이 비추는 동안 둘레가 조금 어두워져 빛이 어디서 오는지 눈에 띈다
    const goal = waking !== null ? WAKE.shade : (fighting ? MOOD.shade[part - 1] : 0) + (calling ? 0.14 : 0);
    this.dark += (goal - this.dark) * (waking !== null ? 1 - Math.exp(-dt * 6) : calling ? 1 - Math.exp(-dt * 3) : ease);
    this.shade?.setAlpha(Math.min(0.7, this.dark));
    MACHINE_LAMPS.forEach(({ size }, i) => {
      const at = this.lampAt(i);
      if (!at) return;
      const on = this.light(i, { waking, idle: fighting ? (awake ? MOOD.lamp[part - 1] : MOOD.asleep) : 0, beams, bed: calling && beds.length > 0 }, dt);
      if (on < 0.02) return;
      const flicker = 0.95 + 0.05 * Math.sin(this.time * 2.3 + i);
      const halo = toPx((1.5 + 1.7 * on) * size);
      this.lamps.next(KEYS.glow).setPosition(toPx(at.x), toPx(at.y)).setDisplaySize(halo, halo).setTint(LIGHT.body).setAlpha(0.5 * on * flicker);
      const core = toPx((0.6 + 0.35 * on) * size);
      this.lamps.next(KEYS.glow).setPosition(toPx(at.x), toPx(at.y)).setDisplaySize(core, core).setTint(LIGHT.core).setAlpha(0.85 * on * flicker);
    });
  }

  /** 등 하나가 켜진 정도를 맞춘다. 깨어나는 장면에서는 가운데, 왼쪽, 오른쪽 차례로 번쩍 켜지고, 바닥을 비추는 등은 조금 더 밝다 */
  private light(i: number, { waking, idle, beams, bed }: { waking: number | null; idle: number; beams: readonly Beam[]; bed: boolean }, dt: number): number {
    if (waking !== null) {
      const at = WAKE_LAMPS[i > 1 ? 0 : i + 1];
      this.lit[i] = Math.max(MOOD.asleep, strike((waking - at) * this.config.bossStage.wakeSeconds));
      return this.lit[i];
    }
    const shining = bed ? i < 2 : beams.some(({ lamp, elapsed }) => lamp === i && elapsed >= 0);
    const target = shining ? 0.8 : idle;
    this.lit[i] += (target - this.lit[i]) * (1 - Math.exp(-dt * (shining ? 7 : 3)));
    return this.lit[i];
  }

  /** 기계가 깨어나며 떨어지는 부스러기 */
  private drawDust(waking: number): void {
    const { picture } = this;
    const machine = this.onPicture(onMachine('middle'));
    if (!picture || !machine) return;
    const seconds = waking * this.config.bossStage.wakeSeconds;
    for (let i = 0; i < WAKE.dust; i += 1) {
      const age = seconds - hash(i + 400) * 1.5 - 0.1;
      if (age <= 0) continue;
      const x = machine.x + WAKE.dustHalf * (2 * hash(i + 410) - 1) + 0.08 * Math.sin(age * 5 + i);
      const y = picture.y + picture.height * 0.3 * hash(i + 420) + 0.5 * age + 2.6 * age * age;
      const alpha = 0.5 * Math.min(1, age / 0.15) * Math.max(0, 1 - age / 1.5);
      if (alpha <= 0) continue;
      const size = 0.015 + 0.035 * hash(i + 430);
      this.sparks.fillStyle(0xb9d3b4, alpha).fillCircle(toPx(x), toPx(y), toPx(size));
    }
  }

  /** 등에서 바닥으로 내리는 은은한 조명. half는 바닥에 닿는 자리의 반너비(m)다 */
  private drawShaft(lamp: Point, x: number, half: number, strength: number, floorY: number): void {
    if (strength <= 0.01) return;
    const foot = floorY + 0.04;
    const ray = (wide: number, reach: number, tint: number, alpha: number): void => {
      const end = { x: lamp.x + (x - lamp.x) * reach, y: lamp.y + (foot - lamp.y) * reach };
      const throat = Math.min(0.3, half * 0.3);
      const [near, far] = [throat * wide, (throat + (half - throat) * reach) * wide];
      this.beams.fillStyle(tint, alpha);
      this.beams.beginPath();
      this.beams.moveTo(toPx(lamp.x - near), toPx(lamp.y));
      this.beams.lineTo(toPx(lamp.x + near), toPx(lamp.y));
      this.beams.lineTo(toPx(end.x + far), toPx(end.y));
      this.beams.lineTo(toPx(end.x - far), toPx(end.y));
      this.beams.closePath().fillPath();
    };
    for (let i = 0; i < SHAFT.layers; i += 1) {
      const t = i / SHAFT.layers;
      ray(1 - 0.85 * t, 1, t < 0.5 ? LIGHT.deep : LIGHT.body, (SHAFT.alpha * strength) / SHAFT.layers);
      ray(0.75 - 0.5 * t, 0.12 + 0.75 * (1 - t), LIGHT.body, (SHAFT.near * strength) / SHAFT.layers);
    }
    const pool = toPx(half * 2.6);
    this.glows.next(KEYS.glow).setPosition(toPx(x), toPx(floorY - 0.02)).setDisplaySize(pool, Math.min(pool * 0.34, toPx(0.9))).setTint(LIGHT.body).setAlpha(SHAFT.pool * strength);
  }

  /** 가시가 솟을 바닥에 빨간 장판을 깐다. heat는 그 자리에서 솟을 때가 얼마나 가까운지(0~1)다 */
  private mark(left: number, right: number, floorY: number, heat: (x: number) => number): void {
    const g = this.floor;
    const count = Math.max(1, Math.ceil((right - left) / MARK.step));
    const wide = toPx((right - left) / count);
    const [top, thick] = [toPx(floorY - MARK.up), toPx(MARK.up + MARK.down)];
    for (let i = 0; i < count; i += 1) {
      const x = toPx(left) + wide * i;
      const near = heat(left + ((right - left) * (i + 0.5)) / count);
      const alpha = MARK.far + (MARK.near - MARK.far) * near;
      // 바닥에서 위로 번지며 옅어지는 붉은빛. 위로 갈수록 옅어 가시로 보이지 않는다
      for (let k = 0; k < 4; k += 1) {
        const tall = toPx((MARK.glow * (k + 1)) / 4);
        g.fillStyle(MARK.color, 0.1 * alpha).fillRect(x, top - tall, wide, tall);
      }
      g.fillStyle(MARK.color, alpha).fillRect(x, top, wide, thick);
      if (near > 0.5) g.fillStyle(MARK.hot, (near - 0.5) * 1.4).fillRect(x, top, wide, toPx(0.03));
    }
  }

  /** 훑는 빛과 그 뒤를 따라 솟는 가시. 빛이 지나간 바닥에 빨간 장판이 깔리고, 가시가 올 때가 가까울수록 진해지다가 그 자리에서 솟는다 */
  private drawBeam(beam: Beam, floorY: number): void {
    if (beam.elapsed < 0) return;
    const { width, height, speed, leadSeconds, chargeSeconds } = this.config.bossBeam;
    const lamp = this.lampAt(beam.lamp) ?? { x: beam.x, y: floorY - 6 };
    const { direction, light } = beam;
    // 끝까지 훑은 빛은 가시가 따라오는 동안 옅어진다
    const since = Math.max(0, beam.elapsed - chargeSeconds + leadSeconds - Math.abs(beam.to - beam.from) / speed);
    this.drawShaft(lamp, light, SHAFT.half, smooth(beam.elapsed / SHAFT.fadeIn) * (1 - smooth(since / leadSeconds)), floorY);

    const start = beam.from - (direction * width) / 2;
    const count = Math.floor((Math.abs(beam.to - beam.from) + width) / RUN.every);
    // 닿으면 다치는 자리의 앞 끝이 start에서 나아간 거리. 예고하는 동안에는 시작할 자리로 다가오는 중이다
    const front = width + (beam.elapsed - chargeSeconds + RUN.early) * speed;
    const lit = (light - start) * direction + SHAFT.half * 0.4;
    const lead = leadSeconds * speed;
    let next = this.sprouted.get(beam) ?? 0;
    for (; next < count && (next + 0.5) * RUN.every <= front; next += 1) {
      const x = start + direction * (next + 0.5) * RUN.every;
      const seed = Math.round(x * 100);
      this.sprouts.push({ x, born: this.time, variant: seed, tall: height * (1.1 + 0.4 * hash(seed)), wide: RUN.wide, stay: RUN.early + width / speed, sink: RUN.sink });
    }
    this.sprouted.set(beam, next);
    const [a, b] = [start + direction * Math.max(0, front), start + direction * Math.min(lit, count * RUN.every)];
    if ((b - a) * direction > 0) this.mark(Math.min(a, b), Math.max(a, b), floorY, (x) => smooth(1 - ((x - start) * direction - front) / lead));
  }

  private thorn(x: number, floorY: number, height: number, wide: number, variant: number, lean: number, flip: boolean): void {
    if (height <= 0.01) return;
    this.thorns
      .next(`${KEYS.thorn}-${variant % THORN.variants}`)
      .setOrigin(0.5, 1)
      .setPosition(toPx(x), toPx(floorY + 0.03))
      .setDisplaySize(toPx(wide), toPx(height))
      .setRotation(lean)
      .setFlipX(flip);
  }

  /**
   * 가시 바닥. 두 등이 구역을 비추는 동안 구역 전체에 빨간 장판이 깔리고, 가운데부터 양 끝으로 진하게 차올라 다 차면 가시가 한꺼번에 솟는다.
   * 솟아 있는 동안에도 장판이 남아 어디까지가 다치는 자리인지 보인다.
   */
  private drawBed(bed: ThornBed, floorY: number): void {
    const { height } = this.config.bossBed;
    const width = bed.right - bed.left;
    const middle = (bed.left + bed.right) / 2;
    const waiting = bed.grown === 0 && bed.warning < 1;
    const shine = waiting ? smooth(bed.elapsed / SHAFT.fadeIn) : bed.grown;
    for (const lamp of [this.lampAt(0), this.lampAt(1)]) if (lamp) this.drawShaft(lamp, middle, width / 2, 0.6 * shine, floorY);
    const filled = (width / 2) * bed.warning;
    if (waiting) this.mark(bed.left, bed.right, floorY, (x) => (Math.abs(x - middle) <= filled ? 1 : 0));
    else if (bed.grown > 0) this.mark(bed.left, bed.right, floorY, () => bed.grown);
    if (waiting) return;
    const count = Math.max(4, Math.round(width / 0.58));
    for (let i = 0; i < count; i += 1) {
      const seed = i + Math.round(bed.left * 10);
      const x = bed.left + ((i + 0.5) / count) * width + (hash(seed) - 0.5) * 0.12;
      const tall = height * (0.82 + 0.36 * hash(seed + 4));
      // 가운데에서 바깥으로 조금씩 늦게 솟는다
      const late = Math.abs((i + 0.5) / count - 0.5) * 0.35;
      const grown = pop(Math.min(1, bed.grown * (1 + late) - late));
      this.thorn(x, floorY, Math.max(0, tall * grown), 0.74, seed, (hash(seed + 7) - 0.5) * 0.24, hash(seed + 2) > 0.5);
    }
  }

  /** 솟았다 들어가는 가시. 보스가 덮친 자리에서 번지는 것은 여기서 심고, 빛을 따라 솟는 것은 drawBeam이 심는다 */
  private drawSprouts(duel: Duel): void {
    const { width, height } = duel.opponent.data.wave;
    for (const wave of duel.waves) {
      const front = wave.x + (wave.direction * width) / 2;
      const last = this.sprouted.get(wave) ?? wave.x - wave.direction * SPROUT.every * 2;
      if (Math.abs(front - last) < SPROUT.every) continue;
      this.sprouted.set(wave, front);
      const tall = height * 1.25 * (0.85 + 0.35 * hash(front + 1));
      this.sprouts.push({ x: front - wave.direction * 0.1, born: this.time, variant: Math.round(hash(front) * 99), tall, wide: 0.5, stay: SPROUT.stay, sink: SPROUT.sink });
    }
    this.sprouts = this.sprouts.filter(({ born, stay, sink }) => this.time - born < SPROUT.rise + stay + sink);
    for (const { x, born, variant, tall, wide, stay, sink } of this.sprouts) {
      const t = this.time - born;
      const grown = t < SPROUT.rise ? pop(t / SPROUT.rise) : 1 - smooth((t - SPROUT.rise - stay) / sink);
      this.thorn(x, duel.data.floorY, tall * grown, wide, variant, (hash(variant) - 0.5) * 0.3, variant % 2 === 0);
      const puff = 0.2 * (1 - t / 0.4);
      if (puff > 0) this.floor.fillStyle(0xb7c9bd, puff).fillCircle(toPx(x), toPx(duel.data.floorY - 0.07), toPx(0.1 + 0.28 * t));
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
    this.slabs.begin();
    if (this.falling.length === 0) {
      this.slabs.end();
      return;
    }
    this.fallen += dt;
    if (this.fallen > FALL.seconds) {
      this.falling = [];
      this.slabs.end();
      return;
    }
    const slab = platformArtReady(this.scene, this.config);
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
      // 쇠 발판 그림으로 그리면(view/platformArt.ts, 2026-12-16) 윗면 가운데를 축으로 같이 돈다
      if (slab) this.slabs.place(corner(0, -hh), hw * 2, this.config, turn, alpha);
      else drawTemporary(g, [corner(-hw, -hh), corner(hw, -hh), corner(hw, hh), corner(-hw, hh)]);
      if (landed) {
        for (let i = 0; i < 6; i += 1) {
          const out = (i / 5 - 0.5) * (hw * 2 + since * 4);
          this.floor.fillStyle(0xaab9ae, 0.3 * alpha).fillCircle(toPx(center.x + out), toPx(duel.data.floorY - 0.1 - since * 0.8 * hash(i)), toPx(0.12 + since * 0.5));
        }
      }
    }
    this.slabs.end();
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
