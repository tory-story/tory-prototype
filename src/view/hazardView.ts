import type Phaser from 'phaser';
import { boulderPaints, dustPaints } from '../art/boulder';
import { clamp01, INK } from '../art/ink';
import { creeperPaints, dartPaints, plantPaints, podPaints, wrapPaints } from '../art/plant';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Duel } from '../sim/duel';
import type { Boulder, Launcher, Trap } from '../sim/hazards';
import type { Vine } from '../sim/vines';
import type { Simulation } from '../sim/simulation';
import type { Paint } from '../tori/paint';
import { PropSurface } from './propSurface';

/**
 * 길의 위험을 그린다(PLAN 10절 묶음 타, 너). 덩굴 덫, 구르는 바위, #9의 덩굴을 쏘는 장치, 깔렸을 때 꼬리 위의 연타 표시다.
 * 디자인 담당의 그림이 올 때까지 코드로 그린 자리표시다. 덫 식물, 감긴 줄기, 바위, 날아가는 덩굴의 그림은 src/art/가 도형 목록으로
 * 만들고(배경 그림의 검은 실루엣과 가장자리의 가는 빛을 따른다, known-issues 91번), 여기서는 단계마다의 움직임을 정해 캔버스에 올린다.
 * 장치의 꼬투리, 예고 표시, 연타 표시는 Graphics로 그린다. 방을 다시 만들면 새로 만든다.
 */

/**
 * 서 있는 식물은 토리 뒤에 선다. 묶은 줄기는 몸통 뒤로 돌아가는 부분을 토리 뒤에, 앞으로 넘어오는 부분을 토리 앞에 그려 감긴 것으로
 * 보이게 한다(토리는 20). 바위와 날아가는 덩굴은 토리 앞에 온다. 연타 표시는 결투의 게이지와 같은 높이다.
 */
const DEPTH = { trap: 10, plant: 11, wrapBack: 19, wrap: 22, boulder: 24, mash: 48 };
/**
 * 덩굴 색. 배경의 앞 실루엣처럼 검은 몸에 안개 색의 밝은 줄을 얹는다. 장치의 뿌리와 덩굴 벽(breakableView)이 이 색으로 그린다.
 * 예전의 밝은 초록(#34501f, #7f9d43)은 배경과 따로 놀았다(known-issues 91번).
 */
export const VINE = { edge: INK.black, body: 0x16261a, light: 0x5d8468, thorn: INK.haze };
/** 덩굴 굵기(m). 테, 몸, 밝은 줄 */
const VINE_WIDTH = { edge: 0.11, body: 0.07, light: 0.022 };
/**
 * 덫 식물의 움직임. grow는 드러난 뒤 솟는 시간, wrap은 묶을 때 감아 오르는 시간, droop은 풀린 뒤 늘어지는 시간, rise는 다시 일어서는 시간(초)이다.
 * 토리가 notice(m) 안으로 오면 그쪽으로 기울며 빛이 세지고, near(m)에서 가장 세다. lean은 그때 꼭대기가 기우는 거리(m),
 * above는 걸리는 높이(TrapData.height) 위로 말린 끝이 더 솟은 높이(m)다.
 */
const PLANT = { grow: 0.3, wrap: 0.3, droop: 0.35, rise: 0.7, notice: 2.6, near: 0.8, lean: 0.14, above: 0.1 };
/** 캔버스 한 변(m). 식물, 감긴 줄기, 보스가 깐 덫, 날아가는 덩굴, 장치의 꼬투리 */
const SURFACE = { plant: 2.6, wrap: 2.6, creeper: 3.2, dart: 2.4, pod: 2.4 };
/**
 * 가만히 기다리는 식물과 꼬투리를 1초에 다시 칠하는 번수. 흔들림이 느려(2~4초에 한 번) 이만큼이면 끊겨 보이지 않는다.
 * 토리가 다가오거나 예고가 시작되면 프레임마다 칠한다.
 */
const IDLE_HZ = 15;
/** 바위의 캔버스 한 변과 먼지가 이는 자리(바위 반지름에 대한 비). 구르기 시작해 먼지가 다 이는 데 걸리는 시간(초) */
const ROCK = { surface: 5.4, behind: 0.55, dustSeconds: 0.25 };
/** 연타 표시. 고리는 결투의 버둥거림 게이지와 같고, 그 위에 키 그림 둘을 띄운다(m). */
const GAUGE = { radius: 0.2, width: 0.07, lift: 0.5, back: 0x20262d, fill: 0xf2c14e, empty: 0x6a7480 };
const KEY = { size: 0.26, gap: 0.08, lift: 0.95, depth: 0.05, top: 0xe9e3d6, side: 0x6b6358, edge: 0x1b1916, mark: 0x2a2622 };
/** 키 그림 둘이 번갈아 눌리는 빠르기(초마다 바뀌는 번수) */
const KEY_HZ = 4;
/** 버둥거릴 때 고리가 커졌다 돌아오는 시간(초) */
const PULSE_SECONDS = 0.15;
/**
 * 보스의 예고 표시(묶음 하). 상대의 예고 깜빡임과 같은 주황이다. 덫 깔기는 땅에 깜빡이는 띠와 위로 솟는 가시를, 덩굴 쏘기는
 * 덩굴이 날아갈 높이에 점선을 띄운다. 끝으로 갈수록 진해진다. dash와 gap은 점선 한 칸과 빈칸(m), reach는 점선의 길이(m)다.
 */
const WARN = { color: INK.ember, hz: 8, band: 0.07, spike: 0.22, dash: 0.3, gap: 0.2, reach: 4.5, line: 0.035 };
/** 덫 하나의 그림 상태 */
interface PlantLook {
  stand: PropSurface;
  back: PropSurface;
  front: PropSurface;
  /** 솟은 정도, 늘어진 정도, 토리를 알아챈 정도(0~1) */
  grown: number;
  droop: number;
  alert: number;
  /** 묶은 뒤 지난 시간(초)과 조이는 정도(0~1) */
  held: number;
  squeeze: number;
  /** 지난 프레임의 남은 묶임 시간과 묶고 있었는지 */
  remaining: number;
  holding: boolean;
  /** 말리는 쪽. 처음 보일 때 토리가 있는 쪽으로 정한다(0은 아직 정하지 않음). */
  curl: 1 | -1 | 0;
  /** 이번 프레임에 그렸는지. 보스가 깐 덫은 사라지므로, 그리지 않은 것은 치운다. */
  seen: boolean;
}

/** 바위 하나의 그림 상태 */
interface RockLook {
  surface: PropSurface;
  dust: number;
  seed: number;
}

export class HazardView {
  private readonly scene: Phaser.Scene;
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly trap: Phaser.GameObjects.Graphics;
  private readonly wrap: Phaser.GameObjects.Graphics;
  private readonly mash: Phaser.GameObjects.Graphics;
  private time = 0;
  private pulse = 0;
  private pulses = 0;
  private readonly plants = new Map<Trap, PlantLook>();
  private readonly rocks = new Map<Boulder, RockLook>();
  private readonly pods = new Map<Launcher, PropSurface>();
  /** 날아가는 덩굴의 캔버스. 덩굴 수만큼 늘린다. */
  private readonly darts: PropSurface[] = [];
  private dartCount = 0;
  /** 날아온 덩굴에 묶였을 때 감긴 줄기 */
  private readonly bound: { back: PropSurface; front: PropSurface };
  private boundFor = 0;

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.scene = scene;
    this.sim = sim;
    this.config = config;
    this.trap = scene.add.graphics().setDepth(DEPTH.trap);
    this.wrap = scene.add.graphics().setDepth(DEPTH.wrap);
    this.mash = scene.add.graphics().setDepth(DEPTH.mash);
    this.bound = { back: new PropSurface(scene, SURFACE.wrap, DEPTH.wrapBack), front: new PropSurface(scene, SURFACE.wrap, DEPTH.wrap) };
  }

  update(dt: number): void {
    this.time += dt;
    for (const g of [this.trap, this.wrap, this.mash]) g.clear();
    const { hazards } = this.sim;
    for (const look of this.plants.values()) look.seen = false;
    this.dartCount = 0;
    for (const trap of hazards.traps) this.drawTrap(trap, dt);
    for (const launcher of hazards.launchers) this.drawLauncher(launcher);
    for (const flying of hazards.vines) this.drawVine(flying, this.config.launcher);
    // 날아온 덩굴에 묶였을 때도 덫과 같게 감아 오른다. 덫에도 묶여 있으면 덫이 그린다.
    this.drawBound(hazards.vineBind > 0 && !hazards.traps.some(({ phase }) => phase === 'holding'), dt);
    for (const boulder of hazards.boulders) this.drawBoulder(boulder, dt);
    for (const duel of this.sim.duels) this.drawBossVines(duel, dt);
    this.drawMash(dt);
    // 이번 프레임에 없던 덫(보스의 덫이 사라졌다)과 남는 덩굴 캔버스를 치운다
    for (const [trap, look] of this.plants) {
      if (look.seen) continue;
      for (const surface of [look.stand, look.back, look.front]) surface.destroy();
      this.plants.delete(trap);
    }
    for (let i = this.dartCount; i < this.darts.length; i += 1) this.darts[i].hide();
  }

  // ---- 보스의 덩굴과 덫(묶음 하) ----

  /** 보스가 깐 덫은 바닥을 기는 줄기 하나로 그린다(걸리는 폭이 넓어 선 식물로는 그 폭을 보여 줄 수 없다). 날아가는 덩굴과 두 예고 표시를 더한다. */
  private drawBossVines(duel: Duel, dt: number): void {
    for (const snare of duel.snares) this.drawTrap(snare.trap, dt);
    for (const flying of duel.vines) this.drawVine(flying);
    const on = Math.floor(this.time * WARN.hz * 2) % 2 === 0;
    const snare = duel.snareWarning;
    if (snare) {
      const alpha = (0.35 + 0.55 * Math.min(1, snare.progress)) * (on ? 1 : 0.55);
      const y = duel.data.floorY;
      const left = snare.x - snare.width / 2;
      this.trap.fillStyle(WARN.color, alpha);
      this.trap.fillRect(toPx(left), toPx(y - WARN.band), toPx(snare.width), toPx(WARN.band));
      const spikes = Math.max(3, Math.round(snare.width / 0.3));
      const height = WARN.spike * Math.min(1, snare.progress);
      this.trap.lineStyle(toPx(WARN.line), WARN.color, alpha);
      for (let i = 0; i < spikes; i += 1) {
        const x = left + ((i + 0.5) / spikes) * snare.width;
        strokeLine(this.trap, [px({ x, y }), px({ x, y: y - height })]);
      }
    }
    const shot = duel.shotWarning;
    if (shot) {
      const alpha = (0.3 + 0.6 * Math.min(1, shot.progress)) * (on ? 1 : 0.5);
      this.wrap.lineStyle(toPx(WARN.line), WARN.color, alpha);
      for (let d = 0; d < WARN.reach; d += WARN.dash + WARN.gap) {
        const from = shot.x + shot.direction * d;
        const to = shot.x + shot.direction * Math.min(WARN.reach, d + WARN.dash);
        strokeLine(this.wrap, [px({ x: from, y: shot.y }), px({ x: to, y: shot.y })]);
      }
    }
  }

  /** 날아가는 덩굴. 꼬리가 물결치고 머리가 뾰족하다. 토리 앞에 그린다. 크기는 보스의 것이나 #9 장치의 것이다. */
  private drawVine(flying: Vine, size: { length: number; thickness: number } = this.config.bossVine): void {
    const box = flying.box(size);
    const { direction } = flying;
    const [tail, head] = direction > 0 ? [box.left, box.right] : [box.right, box.left];
    if (this.dartCount >= this.darts.length) this.darts.push(new PropSurface(this.scene, SURFACE.dart, DEPTH.wrap));
    const surface = this.darts[this.dartCount];
    this.dartCount += 1;
    const center = { x: (box.left + box.right) / 2, y: flying.y };
    surface.show(center, () => dartPaints({ x: tail, y: flying.y }, { x: head, y: flying.y }, size.thickness, this.time), this.config.look.detail);
  }

  destroy(): void {
    for (const g of [this.trap, this.wrap, this.mash]) g.destroy();
    for (const look of this.plants.values()) for (const surface of [look.stand, look.back, look.front]) surface.destroy();
    for (const look of this.rocks.values()) look.surface.destroy();
    for (const surface of [...this.darts, ...this.pods.values(), this.bound.back, this.bound.front]) surface.destroy();
    this.plants.clear();
    this.rocks.clear();
  }

  // ---- #9의 덩굴을 쏘는 장치(묶음 너) ----

  /**
   * 땅에 뿌리를 내린 덩굴 꼬투리(그림은 art/plant.ts의 podPaints). 예고하는 동안 부풀며 입 안이 주황으로 달아오르고,
   * 덩굴이 날아갈 높이에 날아갈 거리만큼 점선을 띄운다(보스의 덩굴 쏘기와 같은 표시).
   */
  private drawLauncher(launcher: Launcher): void {
    const { x, y, direction, range } = launcher.data;
    const warning = launcher.warning(this.config);
    const muzzle = launcher.muzzle(this.config);
    let surface = this.pods.get(launcher);
    if (!surface) {
      surface = new PropSurface(this.scene, SURFACE.pod, DEPTH.plant);
      this.pods.set(launcher, surface);
    }
    surface.show(
      { x, y: y - 0.45 },
      () => podPaints({ x, y, direction, mouth: y - muzzle.y, warning: warning ?? 0, time: this.time }),
      this.config.look.detail,
      1,
      warning === null ? Math.floor(this.time * IDLE_HZ) : null,
    );
    if (warning === null) return;
    // 예고: 덩굴이 날아갈 줄에 점선이 뜬다. 끝으로 갈수록 진해진다.
    const on = Math.floor(this.time * WARN.hz * 2) % 2 === 0;
    const alpha = (0.3 + 0.6 * warning) * (on ? 1 : 0.5);
    this.wrap.lineStyle(toPx(WARN.line), WARN.color, alpha);
    const from = x + direction * 0.4;
    for (let d = 0; d < range; d += WARN.dash + WARN.gap) {
      const a = from + direction * d;
      const b = from + direction * Math.min(range, d + WARN.dash);
      strokeLine(this.wrap, [px({ x: a, y: muzzle.y }), px({ x: b, y: muzzle.y })]);
    }
  }

  // ---- 덫 ----

  private plantOf(trap: Trap): PlantLook {
    let look = this.plants.get(trap);
    if (!look) {
      const { scene } = this;
      look = {
        stand: new PropSurface(scene, trap.standing ? SURFACE.plant : SURFACE.creeper, DEPTH.plant),
        back: new PropSurface(scene, SURFACE.wrap, DEPTH.wrapBack),
        front: new PropSurface(scene, SURFACE.wrap, DEPTH.wrap),
        grown: 0,
        droop: 0,
        alert: 0,
        held: 0,
        squeeze: 0,
        remaining: 0,
        holding: false,
        curl: 0,
        seen: false,
      };
      this.plants.set(trap, look);
    }
    return look;
  }

  /**
   * 덫 하나. 길의 덫은 한 자리에 선 식물이고(TrapData.height), 보스가 깐 덫은 바닥을 기는 줄기다. 숨어 있던 덫은 드러날 때 솟아오른다.
   * 기다리는 동안에는 숨 쉬듯 흔들리다가 토리가 다가오면 그쪽으로 기울며 싹의 빛이 세진다. 걸리면 줄기가 토리의 몸통을 감아 오르고,
   * 풀리면 늘어져 빛이 꺼졌다가 토리가 벗어나면 다시 일어선다.
   */
  private drawTrap(trap: Trap, dt: number): void {
    const look = this.plantOf(trap);
    look.seen = true;
    if (!trap.revealed) {
      for (const surface of [look.stand, look.back, look.front]) surface.hide();
      return;
    }
    const { tori } = this.sim;
    const { detail } = this.config.look;
    const holding = trap.phase === 'holding';
    const spent = trap.phase === 'spent';
    look.grown = Math.min(1, look.grown + dt / PLANT.grow);
    // 풀리는 순간에는 감겨 있던 줄기가 반쯤 늘어진 데서 시작한다
    if (look.holding && !holding) look.droop = Math.max(look.droop, 0.4);
    look.droop = approach(look.droop, spent ? 1 : 0, dt / (spent ? PLANT.droop : PLANT.rise));
    // 막 묶었을 때와, 꼬리 공격으로 묶인 시간이 깎일 때 한 번 조인다
    if (holding && (!look.holding || look.remaining - trap.remaining > 0.1)) look.squeeze = 1;
    look.squeeze = Math.max(0, look.squeeze - dt / 0.25);
    look.held = holding ? look.held + dt : 0;
    look.remaining = trap.remaining;
    look.holding = holding;
    const root = trap.root;
    const away = tori.position.x - root.x;
    if (look.curl === 0) look.curl = away <= 0 ? -1 : 1;
    const near = clamp01(1 - (Math.abs(away) - PLANT.near) / (PLANT.notice - PLANT.near));
    look.alert = approach(look.alert, holding || spent ? 0 : near, dt / 0.3);
    const time = this.time + root.x;
    const glow = spent ? 0.12 + 0.5 * (1 - look.droop) : 0.62 + 0.38 * look.alert;

    if (!trap.standing) {
      const [first, last] = [trap.ground[0], trap.ground[trap.ground.length - 1]];
      const center = { x: (first.x + last.x) / 2, y: root.y - 0.5 };
      look.stand.show(center, () => creeperPaints({ ground: trap.ground, grow: look.grown, glow: holding ? 1 : glow, droop: look.droop, time }), detail);
      if (holding) this.showWrap(look, { x: tori.position.x - tori.facing * 0.2, y: root.y }, false, 0.6);
      else for (const surface of [look.back, look.front]) surface.hide();
      return;
    }
    const height = (trap.data.height ?? 0.6) + PLANT.above;
    if (holding) {
      look.stand.hide();
      this.showWrap(look, root, true, height);
      return;
    }
    for (const surface of [look.back, look.front]) surface.hide();
    const [first, last] = [trap.ground[0], trap.ground[trap.ground.length - 1]];
    const slope = Math.atan2(last.y - first.y, last.x - first.x);
    const toward = Math.sign(away) || 1;
    const lean = 0.03 * Math.sin(time * 1.7) + toward * PLANT.lean * look.alert;
    const coil = 1 - 0.22 * look.alert + 0.03 * Math.sin(time * 2.3);
    const curl = look.curl || 1;
    // 다 자라 가만히 기다리는 동안에는 드문드문 칠한다
    const idle = look.grown >= 1 && look.droop <= 0 && look.alert <= 0.001;
    look.stand.show(
      { x: root.x, y: root.y - 0.75 },
      () => plantPaints({ root, height, curl, grow: look.grown, coil, lean, glow, droop: look.droop, time, slope }),
      detail,
      1,
      idle ? Math.floor(this.time * IDLE_HZ) : null,
    );
  }

  /** 묶인 토리의 몸통을 감은 줄기. root는 줄기가 올라오는 자리(없으면 null), mound는 뿌리에 밑동을 그릴지다. */
  private showWrap(look: { back: PropSurface; front: PropSurface; held: number; squeeze: number }, root: Point | null, mound: boolean, height: number): void {
    const { torso } = this.sim.toriLook();
    const { detail } = this.config.look;
    const radius = this.config.torso.thickness / 2;
    let made: { back: Paint[]; front: Paint[] } | null = null;
    const make = (): { back: Paint[]; front: Paint[] } =>
      (made ??= wrapPaints({
        root,
        mound,
        body: { x: torso.x, y: torso.y },
        tilt: torso.angle,
        radius,
        from: -0.22,
        to: 0.22,
        height,
        grow: look.held / PLANT.wrap,
        squeeze: look.squeeze,
        glow: 1,
        time: this.time,
      }));
    const center = { x: torso.x, y: torso.y - 0.2 };
    look.back.show(center, () => make().back, detail);
    look.front.show(center, () => make().front, detail);
  }

  /** 날아온 덩굴에 묶인 동안. 땅에서 올라온 줄기 없이 몸통만 감는다. */
  private drawBound(on: boolean, dt: number): void {
    if (!on) {
      this.boundFor = 0;
      for (const surface of [this.bound.back, this.bound.front]) surface.hide();
      return;
    }
    const squeeze = Math.max(0, 1 - this.boundFor / 0.25);
    this.boundFor += dt;
    this.showWrap({ ...this.bound, held: this.boundFor, squeeze }, null, false, 0.7);
  }

  // ---- 바위 ----

  /**
   * 구르는 바위. 깎인 면이 구르는 각에 따라 빛을 받고, 구르는 동안 땅에 닿은 자리 뒤로 먼지와 돌 조각이 인다.
   * 토리를 깔고 멈추면 먼지가 가라앉는다.
   */
  private drawBoulder(boulder: Boulder, dt: number): void {
    let look = this.rocks.get(boulder);
    if (!look) {
      look = { surface: new PropSurface(this.scene, ROCK.surface * boulder.radius, DEPTH.boulder), dust: 0, seed: this.rocks.size * 7 + 2 };
      this.rocks.set(boulder, look);
    }
    if (boulder.phase === 'gone') {
      look.surface.hide();
      return;
    }
    const rock = look;
    rock.dust = approach(rock.dust, boulder.phase === 'rolling' ? 1 : 0, dt / ROCK.dustSeconds);
    const r = boulder.radius;
    const back = boulder.data.direction > 0 ? -1 : 1;
    const ground = boulder.y + r;
    // 구르지 않고 먼지도 가라앉은 바위는 자리와 각이 그대로인 동안 다시 칠하지 않는다
    const still = boulder.phase !== 'rolling' && rock.dust <= 0;
    const stamp = still ? `${boulder.x.toFixed(3)},${boulder.y.toFixed(3)},${boulder.angle.toFixed(3)}` : null;
    rock.surface.show(
      { x: boulder.x + back * r * 0.9, y: boulder.y - r * 0.15 },
      () => [
        // 땅에 닿은 자리의 그늘
        { kind: 'ellipse', x: boulder.x, y: ground - 0.01, rx: r * 0.95, ry: r * 0.14, fill: [[0, 0x000000, 0.5], [1, 0x000000, 0]] },
        ...dustPaints(boulder.x + back * r * ROCK.behind, ground, r, rock.dust, this.time, back),
        ...boulderPaints({ x: boulder.x, y: boulder.y, radius: r, angle: boulder.angle, seed: rock.seed }),
      ],
      this.config.look.detail,
      1,
      stamp,
    );
  }

  // ---- 연타 표시 ----

  /** 깔린 동안 꼬리의 잘릴 자리 위에 고리 게이지와 키 그림(← →, 키 하나 연타로 바꾸면 E)을 띄운다. 글은 쓰지 않는다(PLAN 2.5). */
  private drawMash(dt: number): void {
    const { hazards, tori } = this.sim;
    if (!hazards.pinnedBy) {
      this.pulses = hazards.gauge.count;
      return;
    }
    if (hazards.gauge.count !== this.pulses) this.pulse = PULSE_SECONDS;
    this.pulses = hazards.gauge.count;
    this.pulse = Math.max(0, this.pulse - dt);
    const anchor = tori.tail.cutPoint;
    const at = anchor ?? tori.tail.tip;
    const value = hazards.cut ? 1 : hazards.gauge.value;
    const g = this.mash;
    const radius = toPx(GAUGE.radius * (1 + 0.3 * (this.pulse / PULSE_SECONDS)));
    const [x, y] = [toPx(at.x), toPx(at.y - GAUGE.lift)];
    g.lineStyle(toPx(GAUGE.width), GAUGE.back, 0.75);
    g.strokeCircle(x, y, radius);
    if (!anchor || value <= 0) {
      g.lineStyle(toPx(GAUGE.width) * 0.4, GAUGE.empty, 0.9);
      g.strokeCircle(x, y, radius);
    } else {
      g.lineStyle(toPx(GAUGE.width), GAUGE.fill, 1);
      g.beginPath();
      g.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + value * Math.PI * 2, false);
      g.strokePath();
    }
    if (hazards.cut) return;
    const beat = Math.floor(this.time * KEY_HZ) % 2;
    const keyY = at.y - KEY.lift;
    if (this.config.duel.struggleOneKey) {
      keyCap(g, { x: at.x, y: keyY }, beat === 0, 'e');
      return;
    }
    const offset = (KEY.size + KEY.gap) / 2;
    keyCap(g, { x: at.x - offset, y: keyY }, beat === 0, 'left');
    keyCap(g, { x: at.x + offset, y: keyY }, beat === 1, 'right');
  }
}

/** 값을 목표로 step만큼 옮긴다 */
function approach(value: number, target: number, step: number): number {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}

/** 방 좌표의 점을 화면 px로 */
export function px({ x, y }: Point): Point {
  return { x: toPx(x), y: toPx(y) };
}

/** 화면 px의 꺾은선을 지금 선 모양으로 긋는다 */
export function strokeLine(g: Phaser.GameObjects.Graphics, points: readonly Point[]): void {
  g.beginPath();
  g.moveTo(points[0].x, points[0].y);
  for (const { x, y } of points.slice(1)) g.lineTo(x, y);
  g.strokePath();
}

/** 덩굴 한 줄기. 어두운 테 위에 몸을 칠하고, 빛이 오는 왼쪽 위에 밝은 줄을 얹는다. scale은 굵기의 배수다. */
export function vine(g: Phaser.GameObjects.Graphics, points: readonly Point[], alpha: number, scale = 1): void {
  if (points.length < 2) return;
  const screen = points.map(px);
  g.lineStyle(toPx(VINE_WIDTH.edge * scale), VINE.edge, alpha);
  strokeLine(g, screen);
  g.lineStyle(toPx(VINE_WIDTH.body * scale), VINE.body, alpha);
  strokeLine(g, screen);
  g.lineStyle(toPx(VINE_WIDTH.light * scale), VINE.light, alpha * 0.9);
  const shift = VINE_WIDTH.body * scale * 0.18;
  strokeLine(
    g,
    points.map(({ x, y }) => px({ x: x - shift, y: y - shift })),
  );
}

/** 덩굴의 가시. 마디마다 바깥쪽으로 작은 세모를 세운다. */
export function thorns(g: Phaser.GameObjects.Graphics, points: readonly Point[], alpha: number): void {
  g.fillStyle(VINE.thorn, alpha);
  for (let i = 1; i < points.length - 1; i += 2) {
    const [a, b] = [points[i - 1], points[i + 1]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const length = Math.hypot(dx, dy) || 1;
    const [nx, ny] = [-dy / length, dx / length];
    const p = points[i];
    const side = i % 4 === 1 ? 1 : -1;
    const base = 0.025;
    const tip = 0.07;
    g.fillTriangle(
      toPx(p.x - (dx / length) * base),
      toPx(p.y - (dy / length) * base),
      toPx(p.x + (dx / length) * base),
      toPx(p.y + (dy / length) * base),
      toPx(p.x + nx * side * tip),
      toPx(p.y + ny * side * tip),
    );
  }
}

/** 두 색 사이 */
export function mix(a: number, b: number, t: number): number {
  const channel = (shift: number): number => {
    const [ca, cb] = [(a >> shift) & 0xff, (b >> shift) & 0xff];
    return Math.round(ca + (cb - ca) * t) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

/** 키 그림 하나. 눌리면 윗면이 옆면 쪽으로 내려앉는다. mark는 윗면의 표시(화살표나 E)다. */
function keyCap(g: Phaser.GameObjects.Graphics, center: Point, pressed: boolean, mark: 'left' | 'right' | 'e'): void {
  const size = toPx(KEY.size);
  const depth = toPx(KEY.depth);
  const sink = pressed ? depth * 0.7 : 0;
  const [left, top] = [toPx(center.x) - size / 2, toPx(center.y) - size / 2];
  const corner = size * 0.18;
  g.fillStyle(KEY.edge, 0.85);
  g.fillRoundedRect(left - 2, top - 2, size + 4, size + depth + 4, corner);
  g.fillStyle(KEY.side, 1);
  g.fillRoundedRect(left, top + depth * 0.4, size, size + depth * 0.6, corner);
  g.fillStyle(KEY.top, 1);
  g.fillRoundedRect(left, top + sink, size, size, corner);
  // 윗면 위쪽의 밝은 띠로 둥근 맛을 낸다
  g.fillStyle(0xffffff, 0.35);
  g.fillRoundedRect(left + size * 0.12, top + sink + size * 0.08, size * 0.76, size * 0.16, corner * 0.5);
  const [cx, cy] = [left + size / 2, top + sink + size / 2];
  g.fillStyle(KEY.mark, 1);
  if (mark === 'e') {
    const [w, h, t] = [size * 0.34, size * 0.46, size * 0.09];
    g.fillRect(cx - w / 2, cy - h / 2, t, h);
    for (const y of [cy - h / 2, cy - t / 2, cy + h / 2 - t]) g.fillRect(cx - w / 2, y, w, t);
    return;
  }
  const dir = mark === 'left' ? -1 : 1;
  const [head, stem, thick] = [size * 0.2, size * 0.2, size * 0.1];
  g.fillTriangle(cx + dir * head, cy, cx - dir * head * 0.1, cy - head, cx - dir * head * 0.1, cy + head);
  g.fillRect(dir > 0 ? cx - head * 0.1 - stem : cx + head * 0.1, cy - thick / 2, stem, thick);
}
