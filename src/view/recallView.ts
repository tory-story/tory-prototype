import Phaser from 'phaser';
import type { SoundName } from '../audio/sounds';
import type { GameConfig } from '../config/defaults';
import { hintCode } from '../config/keys';
import { userSettings } from '../config/userSettings';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Echo } from '../sim/recall';
import type { Simulation } from '../sim/simulation';
import { capLabel, keyCap, keyWidth } from './keyCap';
import { stampFrame } from './toriFilm';
import type { FilmFrame } from './toriFilm';
import type { ToriView } from './toriView';

/**
 * 잔상을 골라 돌아가는 회귀의 화면(sim/recall.ts, PLAN 6절). 세상이 멈추면 배경이 어두워지고 화면이 물러나 싸움터가 다 들어오고, 지난 토리의
 * 잔상이 가까운 때부터 하나씩 켜진다. 고르고 있는 잔상까지는 밝은 토리가 지나온 길을 거꾸로 달려 보이고, 그 위에 키 그림과 줄어드는 고리가 뜬다.
 * 글과 숫자는 쓰지 않는다. 얼마나 먼 때인지는 되감기 세모의 수로, 그때의 체력은 막대로 보인다.
 */

/** 배경의 어둠은 싸우는 상대(4) 뒤에, 잔상은 토리(20) 바로 뒤에 온다. 달리는 토리와 고른 잔상의 빛은 토리 앞이다 */
const DEPTH = { shade: 3, path: 17, ghost: 18, chosen: 20.4, runner: 20.6, bar: 46, keys: 48 };
/** 배경을 덮는 색과 짙기, 짙어지고 걷히는 시간(초) */
const SHADE = { color: 0x06121c, alpha: 0.66, inSeconds: 0.1, outSeconds: 0.35 };
/** 화면이 물러나는 때(초, 세상이 멈춘 뒤)와 돌아오는 시간(초). 물러나는 크기는 recall.zoom이다 */
const PULL = { from: 0.1, to: 0.4, outSeconds: 0.45 };
/** 잔상이 켜지는 때(초). 가까운 때부터 gap초마다 하나씩, seconds초에 걸쳐 켜진다 */
const LIGHT = { first: 0.14, gap: 0.12, seconds: 0.2 };
/**
 * 잔상의 밝기. 고른 것과 아닌 것, 고른 것에 가려진 것. 보스전에서는 두 번에 한 번꼴로 잔상끼리 겹치므로, 고른 것에서 over(m) 안에 선 잔상은
 * 더 흐리게 하고 막대를 감춘다. 그러지 않으면 막대가 서로 가려 어느 것이 고른 것인지 읽히지 않는다
 */
const GLOW = { chosen: 1, other: 0.36, under: 0.14, over: { x: 1, y: 0.7 }, perSecond: 7 };
/** 잔상 위의 체력 막대. 폭, 두께, 몸통 가운데에서 올린 높이(m)와 되감기 세모의 크기 */
const BAR = { width: 0.74, height: 0.085, lift: 0.62, edge: 0.018, mark: 0.085, markGap: 0.025 };
/** 키 그림과 고리. 몸통 가운데에서 올린 높이, 고리의 반지름과 굵기, 화살표 키까지의 거리(m) */
const KEYS = { lift: 1.16, radius: 0.27, width: 0.055, side: 0.5 };
/** 화면 가장자리에서 키 그림을 떼어 놓는 거리(m) */
const MARGIN = { x: 0.95, top: 0.6 };
/**
 * 지나온 길의 선. step 스텝마다 한 점씩 잇고, 고른 때에 가까운 쪽만 또렷하다. 30초를 싸우면 싸움터를 여러 번 오가므로 길 전체를 같은 밝기로 그리면
 * 선이 엉켜 잔상이 묻힌다. 빛 알갱이는 길이와 관계없이 beads개가 같은 사이로 과거 쪽으로 흐른다(flow는 1초에 나아가는 칸의 수)
 */
const PATH = { step: 5, width: 0.03, alpha: 0.5, far: 0.1, clearSeconds: 3, beads: 5, beadRadius: 0.045, flow: 0.9 };
/** 달리는 토리 뒤에 남는 그림의 수와 사이(스텝) */
const TRAIL = { count: 7, step: 5, alpha: 0.34 };
/** 멈추는 순간 토리에게서 퍼지는 고리와 도착할 때의 고리. 반지름(m)과 시간(초) */
const WAVE = { open: { radius: 9, seconds: 0.5 }, land: { radius: 1.5, seconds: 0.45 } };
const COLORS = { hp: 0xcc4154, hpLight: 0xec7482, back: 0x120e0c, edge: 0x04090d, ringBack: 0x0b1a24 };

/** 잔상 하나의 그림 셋. 몸은 그때의 그림에 푸른빛을 입힌 것이고, 빛은 같은 모양을 조금 키워 더한 것이다 */
interface Ghost {
  body: Phaser.GameObjects.Image;
  light: Phaser.GameObjects.Image;
  level: number;
  chimed: boolean;
}

interface Wave {
  at: Point;
  age: number;
  radius: number;
  seconds: number;
}

export class RecallView {
  private readonly shade: Phaser.GameObjects.Rectangle;
  private readonly path: Phaser.GameObjects.Graphics;
  private readonly bars: Phaser.GameObjects.Graphics;
  private readonly keys: Phaser.GameObjects.Graphics;
  private readonly ghosts: Ghost[] = [];
  private readonly trail: Phaser.GameObjects.Image[] = [];
  /** 마지막으로 본 잔상과, 닫힌 뒤에도 서서히 꺼지게 남겨 둔 것 */
  private echoes: readonly Echo[] = [];
  private waves: Wave[] = [];
  /** 세상이 멈춘 뒤 지난 시간과, 길 위의 빛이 흐르는 시계(초) */
  private time = 0;
  private flow = 0;
  private dark = 0;
  private pull = 0;
  private wasActive = false;
  /** 밝은 토리가 달려가는 중인 잔상과, 떠난 순간(기록의 번호), 떠난 뒤 지난 시간 */
  private run: { selected: number; from: number; age: number } = { selected: -1, from: 0, age: 0 };
  /** 켜면 배경만 어두워진 채 잔상을 켜지 않고 기다린다. 맨 처음 위기에 연출 담당의 장면이 나오는 동안이다(RoomScene의 updateGift) */
  waiting = false;
  /** 불빛을 쓴 뒤 지난 시간(초). 왼쪽 위 꼬리 그림에서 불빛이 꺼지는 것을 보이는 동안만 있다 */
  spentFor: number | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly sim: Simulation,
    private readonly config: GameConfig,
    private readonly tori: ToriView,
    private readonly play: (name: SoundName) => void,
  ) {
    this.shade = scene.add.rectangle(0, 0, 4, 4, SHADE.color).setScrollFactor(0).setDepth(DEPTH.shade).setVisible(false);
    this.path = scene.add.graphics().setDepth(DEPTH.path).setBlendMode('ADD');
    this.bars = scene.add.graphics().setDepth(DEPTH.bar);
    this.keys = scene.add.graphics().setDepth(DEPTH.keys);
    for (let i = 0; i < TRAIL.count; i += 1) this.trail.push(this.picture(DEPTH.runner - 0.01 * (i + 1), true));
  }

  /** 프레임마다 토리를 그린 다음에 부른다. dt는 실제 시간이다 */
  update(dt: number): void {
    const { recall } = this.sim;
    if (recall.active && !this.wasActive) this.begin();
    if (!recall.active && this.wasActive) this.end();
    this.wasActive = recall.active;
    this.time = this.waiting ? Math.min(this.time + dt, PULL.from * 0.99) : this.time + dt;
    this.flow += dt;
    if (this.spentFor !== null) this.spentFor += dt;
    this.dark = approach(this.dark, recall.active ? 1 : 0, dt / (recall.active ? SHADE.inSeconds : SHADE.outSeconds));
    const out = recall.active && this.time >= PULL.from;
    this.pull = approach(this.pull, out ? 1 : recall.active ? this.pull : 0, dt / (out ? PULL.to - PULL.from : PULL.outSeconds));

    const { width, height } = this.scene.cameras.main;
    this.shade.setVisible(this.dark > 0).setAlpha(SHADE.alpha * this.dark);
    this.shade.setPosition(width / 2, height / 2).setSize(width * 2, height * 2);
    this.path.clear();
    this.bars.clear();
    this.keys.clear();
    for (const image of this.trail) image.setVisible(false);
    this.drawWaves(dt);
    if (recall.active) this.echoes = recall.echoes;
    this.drawGhosts(dt);
    if (recall.phase === 'choosing') this.drawChoice(dt);
    else if (recall.phase === 'returning') this.drawReturn();
  }

  /**
   * 화면이 물러난 정도(0~1)와 배율. 위기가 시작되면 싸움터가 다 들어오게 물러났다가, 돌아오면 다시 다가간다. RoomScene이 카메라를 놓은 뒤에 묻는다.
   */
  get framing(): { share: number; zoom: number } | null {
    if (this.pull <= 0) return null;
    const share = this.pull * this.pull * (3 - 2 * this.pull);
    return { share, zoom: 1 + (this.config.recall.zoom - 1) * share };
  }

  /** 왼쪽 위 체력 막대에 미리 보일, 돌아갔을 때의 체력 비율. 고르는 중이 아니면 null이다 */
  get preview(): number | null {
    const { recall, duel } = this.sim;
    const { echo } = recall;
    if (recall.phase !== 'choosing' || !echo || !duel || this.run.selected < 0) return null;
    return echo.health / duel.toriMaxHealth;
  }

  /** 되감는 동안 차오르는 체력 비율. 되감지 않으면 null이다 */
  get refill(): number | null {
    const { recall, duel } = this.sim;
    const share = recall.rewound(this.config);
    if (share === null || !recall.echo || !duel) return null;
    return (duel.toriHealth + (recall.echo.health - duel.toriHealth) * share) / duel.toriMaxHealth;
  }

  destroy(): void {
    for (const { body, light } of this.ghosts) {
      body.destroy();
      light.destroy();
    }
    for (const object of [this.shade, this.path, this.bars, this.keys, ...this.trail]) object.destroy();
  }

  private begin(): void {
    this.time = 0;
    this.run = { selected: -1, from: this.sim.recall.now, age: 0 };
    this.spentFor = null;
    for (const ghost of this.ghosts) Object.assign(ghost, { level: 0, chimed: false });
    this.waves.push({ at: this.sim.tori.position, age: 0, ...WAVE.open });
  }

  private end(): void {
    // 시간이 다 되어 흘려보냈으면 돌아온 것이 아니다
    if (this.spentFor !== null) this.waves.push({ at: this.sim.tori.position, age: 0, ...WAVE.land });
  }

  /** 잔상. 가까운 때부터 하나씩 켜지고, 고른 잔상은 토리 앞에 밝게, 나머지는 뒤에 흐리게 선다. 되감기 시작하면 고르지 않은 것이 꺼진다 */
  private drawGhosts(dt: number): void {
    const { recall } = this.sim;
    const top = this.echoes[recall.selected];
    this.echoes.forEach((echo, i) => {
      const ghost = (this.ghosts[i] ??= { body: this.picture(DEPTH.ghost, false), light: this.picture(DEPTH.ghost, true), level: 0, chimed: false });
      const lit = recall.active && this.time >= LIGHT.first + LIGHT.gap * i;
      const chosen = i === recall.selected;
      const under = !chosen && top !== undefined && Math.abs(top.at.x - echo.at.x) < GLOW.over.x && Math.abs(top.at.y - echo.at.y) < GLOW.over.y;
      const shown = recall.phase === 'choosing' ? (chosen ? GLOW.chosen : under ? GLOW.under : GLOW.other) : recall.phase === 'returning' && chosen ? GLOW.chosen : 0;
      ghost.level = approach(ghost.level, lit ? shown : 0, dt * (recall.active && this.time < 0.8 ? 1 / LIGHT.seconds : GLOW.perSecond));
      if (lit && !ghost.chimed) {
        ghost.chimed = true;
        this.play('echo-on');
      }
      const frame = this.tori.film.at(echo.stand);
      const { level } = ghost;
      if (!frame || level <= 0) {
        ghost.body.setVisible(false);
        ghost.light.setVisible(false);
        return;
      }
      const front = chosen && recall.phase === 'choosing';
      const breath = 1 + 0.08 * Math.sin(this.flow * 4.2 + i);
      this.stamp(ghost.body, frame, echo.at, 1, { alpha: Math.min(1, 0.25 + 0.7 * level) * Math.min(1, level * 5), tint: 0xa9f0ff, depth: front ? DEPTH.chosen : DEPTH.ghost - i * 0.1 });
      this.stamp(ghost.light, frame, echo.at, 1.05, { alpha: 0.62 * level * breath, tint: this.config.look.colorSpot, fill: true, depth: (front ? DEPTH.chosen : DEPTH.ghost - i * 0.1) + 0.02 });
      if (!under) this.drawBar(echo, level, chosen);
    });
    for (const ghost of this.ghosts.slice(this.echoes.length)) {
      ghost.body.setVisible(false);
      ghost.light.setVisible(false);
    }
  }

  /** 잔상 위의 막대. 그때의 체력이 차 있고, 아래의 세모는 먼 때일수록 많다(10초 전이 하나) */
  private drawBar(echo: Echo, level: number, chosen: boolean): void {
    const { duel } = this.sim;
    if (!duel || this.sim.recall.phase === 'returning') return;
    const g = this.bars;
    const size = chosen ? 1.12 : 0.92;
    const [w, h] = [BAR.width * size, BAR.height * size];
    const [left, top] = [echo.at.x - w / 2, echo.at.y - BAR.lift - h];
    const ratio = Math.max(0, Math.min(1, echo.health / duel.toriMaxHealth));
    const alpha = Math.min(1, level * 1.5) * (chosen ? 1 : 0.75);
    g.fillStyle(chosen ? this.config.look.colorSpotCore : COLORS.edge, alpha).fillRect(toPx(left - BAR.edge), toPx(top - BAR.edge), toPx(w + BAR.edge * 2), toPx(h + BAR.edge * 2));
    g.fillStyle(COLORS.back, alpha).fillRect(toPx(left), toPx(top), toPx(w), toPx(h));
    g.fillStyle(COLORS.hp, alpha).fillRect(toPx(left), toPx(top), toPx(w * ratio), toPx(h));
    g.fillStyle(COLORS.hpLight, alpha).fillRect(toPx(left), toPx(top), toPx(w * ratio), toPx(h * 0.35));
    const count = echo.slot + 1;
    const mark = BAR.mark * size;
    const span = count * mark + (count - 1) * BAR.markGap;
    g.fillStyle(this.config.look.colorSpotCore, alpha);
    for (let k = 0; k < count; k += 1) {
      const x = echo.at.x - span / 2 + k * (mark + BAR.markGap);
      const y = top + h + BAR.edge + 0.035 + mark / 2;
      g.fillTriangle(toPx(x), toPx(y), toPx(x + mark), toPx(y - mark / 2), toPx(x + mark), toPx(y + mark / 2));
    }
  }

  /** 고르는 동안. 밝은 토리가 지금(또는 앞서 고른 잔상)에서 고른 잔상까지 지나온 길을 거꾸로 달려 보인다 */
  private drawChoice(dt: number): void {
    const { recall } = this.sim;
    const { echo } = recall;
    if (!echo || this.time < LIGHT.first) return;
    const { run } = this;
    if (run.selected !== recall.selected) {
      // 처음에는 지금 자리에서, 그다음부터는 달리던 자리에서 이어 달린다
      const from = run.selected < 0 ? recall.now : this.runIndex();
      this.run = { selected: recall.selected, from, age: 0 };
    } else run.age += dt;
    const share = this.runShare();
    const spot = recall.spotBetween(this.run.from, echo, share);
    this.drawPath(spot.index, 1);
    if (share < 1) this.drawRunner(spot.index, this.run.from > echo.stand ? 1 : -1, spot, 1);
    if (this.sim.recall.elapsed >= this.config.recall.lockSeconds * 0.8) this.drawKeys(echo);
  }

  /** 되감는 동안. 토리 그림은 ToriView가 지난 장으로 그리고, 여기서는 뒤에 남는 빛과 길을 그린다 */
  private drawReturn(): void {
    const { recall } = this.sim;
    const spot = recall.rewindSpot(this.config);
    if (!spot) return;
    this.spentFor ??= 0;
    this.drawPath(spot.index, 1);
    this.drawRunner(spot.index, 1, null, 1.5);
  }

  private runShare(): number {
    const t = Math.min(1, this.run.age / Math.max(this.config.recall.previewSeconds, 1e-3));
    return t * t * (3 - 2 * t);
  }

  private runIndex(): number {
    const { recall } = this.sim;
    const echo = recall.echoes[this.run.selected];
    return echo ? recall.spotBetween(this.run.from, echo, this.runShare()).index : recall.now;
  }

  /** 달리는 토리와 그 뒤에 남는 그림. side가 1이면 과거로 가는 중이라 뒤에 남는 것은 더 나중의 모습이다. at을 주면 맨 앞의 토리도 그린다 */
  private drawRunner(index: number, side: 1 | -1, at: Point | null, strength: number): void {
    const { recall } = this.sim;
    this.trail.forEach((image, k) => {
      if (k === 0 && !at) return;
      const when = index + side * k * TRAIL.step;
      const moment = recall.momentAt(when);
      const frame = this.tori.film.at(when);
      if (!moment || !frame || when > recall.now) return;
      const fade = k === 0 ? 0.95 : TRAIL.alpha * strength * (1 - k / TRAIL.count);
      this.stamp(image, frame, k === 0 && at ? at : moment.at, 1, { alpha: fade, tint: k === 0 ? this.config.look.colorSpotCore : this.config.look.colorSpot, fill: true, depth: DEPTH.runner - 0.01 * k });
    });
  }

  /** 지금 자리에서 index번째 순간까지 지나온 길. 빛 알갱이가 과거 쪽으로 흐른다 */
  private drawPath(index: number, alpha: number): void {
    const { recall } = this.sim;
    const g = this.path;
    const { colorSpot, colorSpotCore } = this.config.look;
    const total = Math.max(1, recall.now - index);
    const clear = PATH.clearSeconds * 60;
    let last = recall.momentAt(recall.now)?.at;
    for (let i = recall.now - PATH.step; i >= index && last; i -= PATH.step) {
      const next: Point | undefined = recall.momentAt(i)?.at;
      if (!next) break;
      const near = Math.max(0, 1 - (i - index) / clear);
      g.lineStyle(toPx(PATH.width), colorSpot, PATH.alpha * alpha * (PATH.far + (1 - PATH.far) * near * near));
      g.lineBetween(toPx(last.x), toPx(last.y), toPx(next.x), toPx(next.y));
      last = next;
    }
    for (let k = 0; k < PATH.beads; k += 1) {
      const way = (k + ((this.flow * PATH.flow) % 1)) / PATH.beads;
      const at = recall.momentAt(recall.now - way * total)?.at;
      // 길의 양 끝에서는 서서히 나고 사라진다
      if (at) g.fillStyle(colorSpotCore, 0.8 * alpha * Math.min(1, way * 6, (1 - way) * 6)).fillCircle(toPx(at.x), toPx(at.y), toPx(PATH.beadRadius));
    }
  }

  /** 고른 잔상 위의 E와 줄어드는 고리, 그 옆의 화살표. 그쪽에 잔상이 있을 때만 화살표를 띄운다 */
  private drawKeys(echo: Echo): void {
    const { recall } = this.sim;
    const { recall: values, look } = this.config;
    const camera = this.scene.cameras.main;
    const view = camera.worldView;
    const shown = Math.min(1, (recall.elapsed - values.lockSeconds * 0.8) / 0.12);
    // 벽 가까이나 높은 발판에 선 잔상이면 키 그림이 화면 안에 들어오게 민다
    const x = Math.max(view.left / toPx(1) + MARGIN.x, Math.min(view.right / toPx(1) - MARGIN.x, echo.at.x));
    const y = Math.max(view.top / toPx(1) + MARGIN.top, echo.at.y - KEYS.lift);
    const g = this.keys;
    // 보스전의 고정 시야(view/arenaCamera.ts)는 다른 싸움의 위기(recall.zoom)보다 더 물러나 있다. 키 그림은 같은 크기로 보이게 그 자리에서 키운다
    const grow = Math.max(1, values.zoom / camera.zoom);
    g.setScale(grow).setPosition(toPx(x) * (1 - grow), toPx(y) * (1 - grow));
    const left = recall.patient ? 1 : Math.max(0, 1 - recall.elapsed / Math.max(values.chooseSeconds, 1e-3));
    const rest = (1 - left) * values.chooseSeconds;
    // 1.2초가 남으면 고리가 깜빡인다
    const hurry = !recall.patient && values.chooseSeconds - rest < 1.2 && Math.floor(this.time * 8) % 2 === 0;
    const radius = toPx(KEYS.radius);
    g.lineStyle(toPx(KEYS.width + 0.03), COLORS.ringBack, 0.8 * shown).strokeCircle(toPx(x), toPx(y), radius);
    if (left > 0) {
      g.lineStyle(toPx(KEYS.width), hurry ? 0xffffff : look.colorSpot, shown);
      g.beginPath();
      g.arc(toPx(x), toPx(y), radius, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2, false);
      g.strokePath();
    }
    const { keys } = userSettings();
    const label = (action: 'left' | 'right' | 'interact'): string => capLabel(hintCode(keys, action, 0));
    const tapped = Math.floor(this.time * 2.2) % 2 === 0;
    keyCap(g, { x, y: y - 0.02 }, tapped, label('interact'), shown);
    const beside = (action: 'left' | 'right', side: -1 | 1): void => keyCap(g, { x: x + side * (KEYS.side + keyWidth(label(action)) / 2 - 0.13), y: y - 0.02 }, false, label(action), shown);
    if (recall.selected < recall.echoes.length - 1) beside('left', -1);
    if (recall.selected > 0) beside('right', 1);
  }

  private drawWaves(dt: number): void {
    const { colorSpot, colorSpotCore } = this.config.look;
    for (const wave of this.waves) {
      wave.age += dt;
      const t = wave.age / wave.seconds;
      if (t >= 1) continue;
      const radius = toPx(wave.radius * (1 - (1 - t) ** 2));
      const { x, y } = wave.at;
      this.path.lineStyle(toPx(0.16) * (1 - t) + 1, colorSpot, 0.6 * (1 - t)).strokeCircle(toPx(x), toPx(y), radius);
      this.path.lineStyle(toPx(0.04) * (1 - t) + 1, colorSpotCore, 0.9 * (1 - t)).strokeCircle(toPx(x), toPx(y), radius);
    }
    this.waves = this.waves.filter(({ age, seconds }) => age < seconds);
  }

  private picture(depth: number, add: boolean): Phaser.GameObjects.Image {
    const image = this.scene.add.image(0, 0, '__DEFAULT').setDepth(depth).setVisible(false);
    return add ? image.setBlendMode('ADD') : image;
  }

  private stamp(
    image: Phaser.GameObjects.Image,
    frame: FilmFrame,
    at: Point,
    grow: number,
    { alpha, tint, fill = false, depth }: { alpha: number; tint: number; fill?: boolean; depth: number },
  ): void {
    if (!stampFrame(image, frame, at, this.config.look.detail, grow)) return;
    image.setAlpha(alpha).setDepth(depth).setTint(tint).setTintMode(fill ? Phaser.TintModes.FILL : Phaser.TintModes.MULTIPLY);
  }
}

/** 값을 목표로 step만큼 옮긴다 */
function approach(value: number, target: number, step: number): number {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}
