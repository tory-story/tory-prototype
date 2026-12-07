import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Duel } from '../sim/duel';
import type { Boulder, Launcher, Trap } from '../sim/hazards';
import type { Vine } from '../sim/vines';
import type { Simulation } from '../sim/simulation';

/**
 * 길의 위험을 그린다(PLAN 10절 묶음 타, 너). 덩굴 덫, 구르는 바위, #9의 덩굴을 쏘는 장치, 깔렸을 때 꼬리 위의 연타 표시다.
 * 디자인 담당의 그림이 올 때까지 코드로 그린 자리표시이고, 색 띠 대신 겹친 선과 원으로 둥근 면과 그늘을 낸다.
 * 방을 다시 만들면 새로 만든다.
 */

/**
 * 덫의 줄기는 대부분 토리 뒤에 서고 셋에 하나는 토리 앞에 서서, 토리가 덤불 속에 든 것처럼 가린다. 묶을 때 감아 오르는 덩굴과 바위는
 * 토리 앞에 온다. 연타 표시는 결투의 게이지와 같은 높이다.
 */
const DEPTH = { trap: 10, wrap: 22, boulder: 24, mash: 48 };
/** 덩굴 색. 바탕 그림의 초록 안개 위에서 보이게 어두운 테를 두르고 위쪽에 밝은 줄을 얹는다. 덩굴 벽(breakableView)도 같은 색이다. */
export const VINE = { edge: 0x141a0c, body: 0x34501f, light: 0x7f9d43, thorn: 0xc9b98a };
/** 덩굴 굵기(m). 테, 몸, 밝은 줄 */
const VINE_WIDTH = { edge: 0.11, body: 0.07, light: 0.025 };
/**
 * 덫의 줄기(m). 땅에 깔린 덩굴 대신 위로 자라 끝이 고사리 순처럼 말린 식물로 그린다(2026-12-06 사용자 지시). 양 끝이 낮고 가운데가
 * 높아서, 덫 앞에서 뛴 대시 점프가 줄기 끝을 스치지 않는다. 숨어 있던 덫은 드러날 때 grow초 동안 솟아오른다.
 */
const PLANT = { low: 0.22, high: 0.85, spacing: 0.4, grow: 0.25 };
/** 줄기에서 말린 끝 앞까지의 점 수 */
const STEM_POINTS = 8;
/** 바위 색. 어두운 그늘에서 밝은 윗면으로 옮겨 가는 두 끝과 금, 테 */
const ROCK = { dark: 0x3b332c, light: 0xa39079, crack: 0x221c17, edge: 0x15110e, shadow: 0x000000 };
/** 바위의 둥근 면을 낼 때 겹치는 원의 수 */
const ROCK_LAYERS = 9;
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
const WARN = { color: 0xff8a3d, hz: 8, band: 0.07, spike: 0.22, dash: 0.3, gap: 0.2, reach: 4.5, line: 0.035 };
/**
 * #9의 덩굴을 쏘는 장치(묶음 너). 디자인 담당의 그림이 올 때까지 땅에 뿌리를 내린 덩굴 꼬투리로 그린다. 크기는 m다.
 * 꼬투리의 가운데는 땅에서 lift 위이고, 덩굴이 나가는 입은 쏘는 쪽 옆면의 덩굴 높이(config의 launcher.height)에 있다.
 * 예고하는 동안 swell만큼 부풀고 주황으로 깜빡인다.
 */
const POD = { width: 0.6, height: 0.56, lift: 0.3, mouth: 0.13, swell: 0.12, dark: 0x1f2e15, light: 0x6d8c3a, rib: 0x152010 };
const POD_LAYERS = 7;

export class HazardView {
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly trap: Phaser.GameObjects.Graphics;
  private readonly wrap: Phaser.GameObjects.Graphics;
  private readonly rock: Phaser.GameObjects.Graphics;
  private readonly mash: Phaser.GameObjects.Graphics;
  private time = 0;
  private pulse = 0;
  private pulses = 0;
  /** 덫이 드러난 뒤 솟아오른 정도(0~1) */
  private readonly grown = new Map<Trap, number>();

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.sim = sim;
    this.config = config;
    this.trap = scene.add.graphics().setDepth(DEPTH.trap);
    this.wrap = scene.add.graphics().setDepth(DEPTH.wrap);
    this.rock = scene.add.graphics().setDepth(DEPTH.boulder);
    this.mash = scene.add.graphics().setDepth(DEPTH.mash);
  }

  update(dt: number): void {
    this.time += dt;
    for (const g of [this.trap, this.wrap, this.rock, this.mash]) g.clear();
    const { hazards } = this.sim;
    for (const trap of hazards.traps) this.drawTrap(trap, dt);
    for (const launcher of hazards.launchers) this.drawLauncher(launcher);
    for (const flying of hazards.vines) this.drawVine(flying, this.config.launcher);
    // 날아온 덩굴에 묶였을 때도 덫과 같게 감아 오른다. 덫에도 묶여 있으면 덫이 그린다.
    if (hazards.vineBind > 0 && !hazards.traps.some(({ phase }) => phase === 'holding')) this.drawWrap();
    for (const boulder of hazards.boulders) this.drawBoulder(boulder);
    for (const duel of this.sim.duels) this.drawBossVines(duel, dt);
    this.drawMash(dt);
  }

  // ---- 보스의 덩굴과 덫(묶음 하) ----

  /** 보스가 깐 덫은 #2의 덫과 같게 그린다. 날아가는 덩굴과 두 예고 표시를 더한다. */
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

  /** 날아가는 덩굴. 꼬리에서 끝까지 살짝 물결치고, 끝은 뾰족한 가시다. 토리 앞에 그린다. 크기는 보스의 것이나 #9 장치의 것이다. */
  private drawVine(flying: Vine, size: { length: number; thickness: number } = this.config.bossVine): void {
    const box = flying.box(size);
    const { direction } = flying;
    const tail = direction > 0 ? box.left : box.right;
    const length = box.right - box.left;
    if (length < 0.05) return;
    const points: Point[] = [];
    for (let i = 0; i <= 8; i += 1) {
      const t = i / 8;
      const x = tail + direction * length * t;
      points.push({ x, y: flying.y + 0.04 * Math.sin(t * Math.PI * 2 + this.time * 14) * (1 - t) });
    }
    vine(this.wrap, points, 1, 1.4);
    thorns(this.wrap, points, 1);
  }

  destroy(): void {
    for (const g of [this.trap, this.wrap, this.rock, this.mash]) g.destroy();
  }

  // ---- #9의 덩굴을 쏘는 장치(묶음 너) ----

  /**
   * 땅에 뿌리를 내린 덩굴 꼬투리. 빛이 오는 왼쪽 위로 갈수록 밝은 타원을 겹쳐 둥근 면을 내고, 쏘는 쪽 옆면에 어두운 입을 낸다.
   * 예고하는 동안 부풀며 주황으로 깜빡이고, 덩굴이 날아갈 높이에 날아갈 거리만큼 점선을 띄운다(보스의 덩굴 쏘기와 같은 표시).
   */
  private drawLauncher(launcher: Launcher): void {
    const g = this.trap;
    const { x, y, direction, range } = launcher.data;
    const warning = launcher.warning(this.config);
    const swell = 1 + POD.swell * (warning ?? 0);
    const [w, h] = [POD.width * swell, POD.height * swell];
    const center = { x, y: y - POD.lift * swell };
    // 뿌리: 꼬투리 밑에서 양쪽으로 땅을 따라 뻗는다
    for (const side of [-1, 1]) {
      const root: Point[] = [];
      for (let i = 0; i <= 6; i += 1) {
        const t = i / 6;
        root.push({ x: x + side * (0.1 + 0.5 * t), y: y - 0.03 - 0.06 * Math.sin(t * Math.PI) });
      }
      vine(g, root, 1, 0.9);
      thorns(g, root, 1);
    }
    // 그림자와 테
    g.fillStyle(0x000000, 0.28);
    g.fillEllipse(toPx(x), toPx(y - 0.02), toPx(w * 1.1), toPx(0.12));
    g.fillStyle(VINE.edge, 1);
    g.fillEllipse(toPx(center.x), toPx(center.y), toPx(w + 0.06), toPx(h + 0.06));
    for (let i = 0; i < POD_LAYERS; i += 1) {
      const t = i / (POD_LAYERS - 1);
      const shrink = 1 - 0.65 * t;
      g.fillStyle(mix(POD.dark, POD.light, Math.pow(t, 0.85)), 1);
      g.fillEllipse(toPx(center.x - w * 0.16 * t), toPx(center.y - h * 0.18 * t), toPx(w * shrink), toPx(h * shrink));
    }
    // 세로 골. 꼬투리가 여러 겹의 덩굴로 감긴 것처럼 보이게 한다.
    g.lineStyle(toPx(0.025), POD.rib, 0.85);
    for (const k of [-0.5, 0, 0.5]) {
      const rib: Point[] = [];
      for (let i = 0; i <= 8; i += 1) {
        const a = -Math.PI / 2 + (i / 8) * Math.PI;
        rib.push(px({ x: center.x + k * (w / 2) * Math.cos(a), y: center.y + (h / 2) * Math.sin(a) * 0.92 }));
      }
      strokeLine(g, rib);
    }
    // 입: 덩굴이 나가는 높이의 옆면
    const muzzle = launcher.muzzle(this.config);
    const mouth = { x: center.x + direction * w * 0.36, y: muzzle.y };
    g.fillStyle(VINE.edge, 1);
    g.fillEllipse(toPx(mouth.x), toPx(mouth.y), toPx(POD.mouth * 1.25), toPx(POD.mouth));
    g.fillStyle(0x070905, 1);
    g.fillEllipse(toPx(mouth.x + direction * 0.01), toPx(mouth.y), toPx(POD.mouth * 0.9), toPx(POD.mouth * 0.66));
    // 꼭대기의 가시 셋
    g.fillStyle(VINE.thorn, 1);
    for (const k of [-0.25, 0, 0.25]) {
      const base = { x: center.x + k * w, y: center.y - (h / 2) * Math.sqrt(1 - 4 * k * k) + 0.02 };
      const [a, b, c] = [px({ x: base.x - 0.03, y: base.y }), px({ x: base.x + 0.03, y: base.y }), px({ x: base.x + k * 0.1, y: base.y - 0.09 })];
      g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
    }
    if (warning === null) return;
    // 예고: 꼬투리가 주황으로 깜빡이고, 덩굴이 날아갈 줄에 점선이 뜬다. 끝으로 갈수록 진해진다.
    const on = Math.floor(this.time * WARN.hz * 2) % 2 === 0;
    g.fillStyle(WARN.color, (0.2 + 0.45 * warning) * (on ? 1 : 0.4));
    g.fillEllipse(toPx(center.x), toPx(center.y), toPx(w), toPx(h));
    const alpha = (0.3 + 0.6 * warning) * (on ? 1 : 0.5);
    this.wrap.lineStyle(toPx(WARN.line), WARN.color, alpha);
    const from = mouth.x + direction * POD.mouth;
    for (let d = 0; d < range; d += WARN.dash + WARN.gap) {
      const a = from + direction * d;
      const b = from + direction * Math.min(range, d + WARN.dash);
      strokeLine(this.wrap, [px({ x: a, y: muzzle.y }), px({ x: b, y: muzzle.y })]);
    }
  }

  // ---- 덫 ----

  private drawTrap(trap: Trap, dt: number): void {
    if (!trap.revealed) return;
    const grown = Math.min(1, (this.grown.get(trap) ?? 0) + dt / Math.max(PLANT.grow, 1e-3));
    this.grown.set(trap, grown);
    const rise = grown * grown * (3 - 2 * grown);
    const spent = trap.phase === 'spent';
    const alpha = spent ? 0.55 : 1;
    // 줄기들의 밑동을 잇는 땅 위의 뿌리
    vine(this.trap, trap.ground.map(({ x, y }) => ({ x, y: y - 0.02 })), alpha, 0.7);
    const stalks = Math.max(3, Math.round(trap.data.width / PLANT.spacing));
    for (let i = 0; i < stalks; i += 1) {
      const t = (i + 0.5) / stalks;
      const base = along(trap.ground, t);
      // 가운데가 높고 양 끝이 낮다. 줄기마다 조금씩 다른 높이를 준다.
      const jitter = ((i * 37) % 5) / 4;
      const shape = PLANT.low + (PLANT.high - PLANT.low) * Math.sin(Math.PI * t) * (0.85 + 0.15 * jitter);
      const height = rise * shape * (spent ? 0.75 : 1);
      if (height < 0.05) continue;
      // 바깥쪽으로 조금 벌어지고, 묶지 않을 때는 숨 쉬듯 흔들린다
      const sway = spent ? 0 : 0.05 * Math.sin(this.time * 1.9 + i * 1.3);
      const stem = fiddlehead(base, height, (t - 0.5) * 0.3 + sway, i % 2 === 0 ? 1 : -1);
      const g = i % 3 === 1 ? this.wrap : this.trap;
      if (height > 0.3) leaves(g, stem, alpha, i);
      vine(g, stem, alpha, 0.75);
      thorns(g, stem.slice(0, STEM_POINTS), alpha);
    }
    if (trap.phase === 'holding') this.drawWrap();
  }

  /** 묶인 토리를 감아 오르는 덩굴 셋. 발밑에서 몸통 위까지 엇갈려 감는다. */
  private drawWrap(): void {
    const { tori } = this.sim;
    const { x, y } = tori.position;
    const foot = y + tori.standDistance;
    const top = y - 0.12;
    for (let k = 0; k < 3; k += 1) {
      const side = k % 2 === 0 ? 1 : -1;
      const from = { x: x - side * (0.25 + 0.08 * k), y: foot };
      const points: Point[] = [];
      for (let i = 0; i <= 10; i += 1) {
        const t = i / 10;
        const wobble = 0.015 * Math.sin(this.time * 9 + k * 2 + t * 6);
        points.push({
          x: from.x + side * (0.5 + 0.1 * k) * Math.sin(t * Math.PI * 0.85) + wobble,
          y: foot + (top - foot) * t + 0.08 * Math.sin(t * Math.PI * 2 + k),
        });
      }
      vine(this.wrap, points, 1);
      thorns(this.wrap, points, 1);
    }
  }

  // ---- 바위 ----

  private drawBoulder(boulder: Boulder): void {
    if (boulder.phase === 'gone') return;
    const g = this.rock;
    const r = boulder.radius;
    const [cx, cy] = [boulder.x, boulder.y];
    // 바닥의 그림자
    g.fillStyle(ROCK.shadow, 0.3);
    g.fillEllipse(toPx(cx), toPx(cy + r * 0.95), toPx(r * 1.9), toPx(r * 0.35));
    // 테
    g.fillStyle(ROCK.edge, 1);
    g.fillCircle(toPx(cx), toPx(cy), toPx(r + 0.03));
    // 둥근 면: 빛은 왼쪽 위에서 온다. 작아지는 원을 왼쪽 위로 옮기며 밝게 겹친다.
    for (let i = 0; i < ROCK_LAYERS; i += 1) {
      const t = i / (ROCK_LAYERS - 1);
      const size = r * (1 - 0.72 * t);
      const shift = r * 0.32 * t;
      g.fillStyle(mix(ROCK.dark, ROCK.light, Math.pow(t, 0.8)), 1);
      g.fillCircle(toPx(cx - shift), toPx(cy - shift), toPx(size));
    }
    // 금과 패인 자리. 바위와 함께 돈다.
    const turn = (p: Point): Point => {
      const [c, s] = [Math.cos(boulder.angle), Math.sin(boulder.angle)];
      return { x: cx + (p.x * c - p.y * s) * r, y: cy + (p.x * s + p.y * c) * r };
    };
    g.lineStyle(toPx(0.035), ROCK.crack, 0.9);
    for (const crack of CRACKS) strokeLine(g, crack.map(turn).map(px));
    for (const [x, y, size] of PITS) {
      const at = turn({ x, y });
      g.fillStyle(ROCK.crack, 0.55);
      g.fillCircle(toPx(at.x), toPx(at.y), toPx(size * r));
      // 패인 자리의 아래쪽 가장자리는 빛을 받는다
      g.fillStyle(ROCK.light, 0.35);
      g.fillCircle(toPx(at.x + size * r * 0.25), toPx(at.y + size * r * 0.25), toPx(size * r * 0.45));
    }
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

/** 바위의 금(바위 반지름에 대한 비율, 가운데 기준) */
const CRACKS: readonly (readonly Point[])[] = [
  [
    { x: -0.55, y: -0.3 },
    { x: -0.25, y: -0.15 },
    { x: -0.1, y: 0.1 },
    { x: 0.2, y: 0.18 },
  ],
  [
    { x: 0.35, y: -0.6 },
    { x: 0.3, y: -0.3 },
    { x: 0.5, y: -0.1 },
  ],
  [
    { x: -0.2, y: 0.55 },
    { x: 0.05, y: 0.4 },
    { x: 0.1, y: 0.62 },
  ],
];
/** 패인 자리(x, y, 크기. 바위 반지름에 대한 비율) */
const PITS: readonly (readonly [number, number, number])[] = [
  [0.45, 0.35, 0.12],
  [-0.5, 0.25, 0.09],
  [0.05, -0.5, 0.07],
];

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

/**
 * 땅에서 올라가 끝이 고사리 순처럼 안으로 말린 줄기. lean은 꼭대기가 옆으로 비킨 정도(높이에 대한 비)이고, curl은 말리는 쪽이다
 * (1이면 오른쪽으로 넘어가며 말린다). 앞의 STEM_POINTS개가 줄기이고 나머지가 말린 끝이다.
 */
function fiddlehead(base: Point, height: number, lean: number, curl: 1 | -1): Point[] {
  const points: Point[] = [];
  for (let i = 0; i < STEM_POINTS; i += 1) {
    const s = i / (STEM_POINTS - 1);
    points.push({ x: base.x + lean * height * s * s, y: base.y - height * s });
  }
  const top = points[points.length - 1];
  const radius = Math.max(0.035, 0.15 * Math.min(1, height / PLANT.high));
  const center = { x: top.x + curl * radius, y: top.y };
  const start = curl > 0 ? Math.PI : 0;
  const turns = 1.35 * Math.PI * 2;
  const steps = 16;
  for (let i = 1; i <= steps; i += 1) {
    const a = start + curl * (i / steps) * turns;
    const r = radius * (1 - 0.72 * (i / steps));
    points.push({ x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r });
  }
  return points;
}

/** 줄기의 아래쪽에 난 잎 둘. 양쪽으로 비스듬히 오르고, 위쪽 반은 빛을 받아 밝다. */
export function leaves(g: Phaser.GameObjects.Graphics, stem: readonly Point[], alpha: number, seed: number): void {
  const flip = seed % 2 === 0 ? 1 : -1;
  for (const [k, side] of [
    [2, 1],
    [4, -1],
  ] as const) {
    const p = stem[k];
    const dir = side * flip;
    const length = 0.17;
    const tip = { x: p.x + dir * length * 0.88, y: p.y - length * 0.48 };
    const [dx, dy] = [tip.x - p.x, tip.y - p.y];
    const norm = Math.hypot(dx, dy) || 1;
    // 잎의 가운데에서 위아래로 부푼 자리
    const mid = { x: p.x + dx * 0.45, y: p.y + dy * 0.45 };
    const bulge = 0.045;
    const up = { x: mid.x + (dy / norm) * bulge * dir, y: mid.y - (dx / norm) * bulge * dir };
    const down = { x: mid.x - (dy / norm) * bulge * dir, y: mid.y + (dx / norm) * bulge * dir };
    const [a, b, c, d] = [px(p), px(up), px(tip), px(down)];
    g.fillStyle(VINE.edge, alpha);
    g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
    g.fillTriangle(a.x, a.y, d.x, d.y, c.x, c.y);
    const inset = (q: Point): Point => ({ x: q.x + (mid.x - q.x) * 0.25, y: q.y + (mid.y - q.y) * 0.25 });
    const [bi, ci, di] = [px(inset(up)), px(inset(tip)), px(inset(down))];
    g.fillStyle(VINE.body, alpha);
    g.fillTriangle(a.x, a.y, di.x, di.y, ci.x, ci.y);
    g.fillStyle(mix(VINE.body, VINE.light, 0.55), alpha);
    g.fillTriangle(a.x, a.y, bi.x, bi.y, ci.x, ci.y);
  }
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

/** 꺾은선 위의 자리(0~1) */
function along(points: readonly Point[], t: number): Point {
  const f = Math.min(points.length - 1, Math.max(0, t * (points.length - 1)));
  const i = Math.min(points.length - 2, Math.floor(f));
  const k = f - i;
  return { x: points[i].x + (points[i + 1].x - points[i].x) * k, y: points[i].y + (points[i + 1].y - points[i].y) * k };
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
