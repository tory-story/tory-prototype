import Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import { crisisStage } from '../sim/crisis';
import type { CrisisStage } from '../sim/crisis';
import type { Duel } from '../sim/duel';
import type { Box, Opponent } from '../sim/opponent';
import type { Simulation } from '../sim/simulation';
import { SILHOUETTE } from './backdrops';
import { drawKnotRope, drawWeakness } from './bossMatchView';
import { HealthBars } from './healthBar';
import { px, strokeLine, VINE, vine } from './hazardView';
import { drawMashMark, PULSE_SECONDS } from './mashMark';
import { NARU_IDLE_KEY, NARU_IDLE_SIZE, STANDING } from './naruArt';
import { drawTemporary } from './roomView';

/**
 * 상대의 자리표시 그림 색. 예고는 자세 변화(웅크리고 뒤로 젖힘)와 색 깜빡임으로 보여 준다(PLAN 7.7).
 * 빈틈(공격 뒤)에는 흐린 색으로 바뀌어, 그때가 칠 때라는 것을 글 없이 알린다.
 */
const FOE_COLORS = {
  // 배경 그림의 초록 안개와 어두운 실루엣 어디에서나 구분되게 밝은 보라에 어두운 테를 두른다(PLAN 10절 묶음 바)
  body: 0xa48fc0,
  armor: 0x6e5a85,
  warn: 0xff8a3d,
  open: 0xd9cfe8,
  hurt: 0xffffff,
  fallen: 0x5d5070,
  eye: 0x20262d,
  edge: 0x14110f,
};
/**
 * 보스는 대화할 때의 인물 그림(view/roomView.ts의 하늘색)에 맞춘 색이다. 같은 인물이라는 것을 글 없이 알린다(PLAN 2.1).
 * 그림이 올 때까지의 자리표시다.
 */
const BOSS_COLORS = { ...FOE_COLORS, body: 0x7fa8d8, armor: 0x4d6f99, open: 0xc5d8ee, fallen: 0x4a5a70 };
/** 상대 둘레의 어두운 테 두께(m) */
const FOE_EDGE = 0.03;
const WALL_COLORS = { panel: 0x6b5240, frame: 0x45352a };
/** 배경 그림이 깔렸을 때의 벽 색(PLAN 10절 묶음 마) */
const SILHOUETTE_WALL = { panel: SILHOUETTE.panel, frame: SILHOUETTE.frame };
/** 예고 중 색이 바뀌는 빠르기(1초에 몇 번) */
const WARN_HZ = 8;
/** 예고 끝에 몸을 젖히는 거리와 웅크리는 높이, 공격할 때 앞으로 숙이는 거리(m) */
const POSE = { windupLean: 0.16, windupCrouch: 0.14, attackLean: 0.2, recoverCrouch: 0.1, staggerLean: 0.14, leapCrouch: 0.3, groundedCrouch: 0.4 };
/**
 * 첫 전투 상대의 2페이즈(foe1Rage, 2026-12-15). 포효하는 동안 머리를 젖히고 몸이 빠르게 떤다(shake m, hz). 넘어간 뒤로는 눈이 붉고 커진다.
 * 주황(곧 공격)과 하양(맞음), 붉은 불(타는 중)과 겹치지 않게 눈에만 색을 둔다.
 */
const RAGE = { eye: 0xff3b3b, eyeScale: 1.5, shake: 0.05, hz: 14, lean: 0.2 };
/** 밀치기의 팔 굵기와 붙는 높이(몸 높이에 대한 비율, 발밑 0, 머리 1) */
const ARM = { thickness: 0.16, height: 0.55 };
/** 맞았을 때 하얗게 깜빡이는 시간(초) */
const FLASH_SECONDS = 0.1;
/**
 * 독(빠른 무기)이 든 동안 초록으로 번쩍이는 모습. 1초에 hz번, 그 가운데 share만큼 초록이다. 색은 빠른 무기의 꼬리 끝 색과 같아
 * 어느 무기의 독인지 글 없이 이어진다. 예고의 주황 깜빡임과 맞았을 때의 하양이 먼저다(PLAN 10절 "싸움의 압박과 손맛" 2단계).
 */
const POISON = { color: 0x9dff5c, hz: 3, share: 0.4 };
/** 근접 강타 무기의 불에 타는 동안(Opponent.burning) 독 대신 번쩍이는 색. 예고의 주황(colors.warn)과 헷갈리지 않게 붉은색이다. 번쩍임은 독과 같다(2026-12-12). */
const BURN_COLOR = 0xe23b1a;
/**
 * 체력바 대신 상대의 겉모습으로 남은 체력을 알린다(PLAN 2.3의 [결정]). 체력이 crisis.foeWornBelow 아래로 내려가면 가슴의 방어구에 금이 가고,
 * foeBrokenBelow 아래로 내려가면 방어구의 앞쪽이 떨어져 나가고 금이 온몸으로 번지며, 서 있는 동안 몸이 좌우로 흔들린다.
 * 점은 몸의 폭과 높이에 대한 비율이다(가운데가 0, 바라보는 쪽이 +x, 아래가 +y). 그림이 올 때까지의 자리표시다.
 */
const WEAR = {
  /** 금의 굵기(m). 어두운 금의 아래에 밝은 줄을 겹쳐 금의 턱을 만든다 */
  width: 0.03,
  /** 1단계부터 있는 금 */
  worn: [
    [[0.5, -0.27], [0.3, -0.2], [0.36, -0.1], [0.14, -0.03], [0.2, 0.07]],
    [[0.3, -0.2], [0.1, -0.24]],
  ],
  /** 2단계에 더해지는 금 */
  broken: [
    [[-0.5, -0.4], [-0.28, -0.35], [-0.34, -0.24], [-0.12, -0.19]],
    [[0.14, -0.03], [-0.06, 0.1], [0.04, 0.2], [-0.18, 0.3], [-0.1, 0.42]],
    [[0.04, 0.2], [0.26, 0.27]],
  ],
  /** 2단계에 방어구에서 떨어져 나간 조각의 자리. 몸의 색으로 덮는다 */
  chip: [[0.5, -0.3], [0.26, -0.3], [0.18, -0.17], [0.3, -0.05], [0.5, -0.05]],
  /** 2단계에 서 있는 동안 머리가 좌우로 흔들리는 폭(m)과 빠르기(1초에 몇 번) */
  sway: 0.05,
  swayHz: 1.4,
} satisfies {
  width: number;
  worn: readonly WearLine[];
  broken: readonly WearLine[];
  chip: WearLine;
  sway: number;
  swayHz: number;
};
type WearLine = readonly (readonly [number, number])[];
/**
 * 2페이즈의 위쪽 발판(PLAN 7.9). 결투장 그림이 올 때까지 길의 임시 발판과 같은 주황 빗금으로 그리고, 천장에서 내려온 덩굴 두 줄에 매단다.
 * 2페이즈로 넘어가면 위(rise m)에서 lowerSeconds 동안 내려온다. boss2.tauntSeconds(발판이 굳기 전에 기다리는 시간)보다 짧아야 한다.
 * top은 덩굴이 올라가는 높이(바닥 위 m)로, 화면 위 끝(6.2m)보다 높다. inset은 덩굴을 매는 자리가 발판 끝에서 들어온 거리(m)다.
 */
const PERCH = { lowerSeconds: 0.6, rise: 3.2, top: 7.2, inset: 0.25 };
/**
 * 2페이즈의 보스가 잡고 있는 천장 덩굴(줄). 맞을 때마다 가늘어지고(thin은 끊기기 직전의 굵기 비율) 맞은 자리에 올이 풀리며 shakeSeconds 동안 떤다.
 * 끊기면 남은 줄이 snapSeconds 동안 위로 딸려 올라간다. hand는 줄을 잡은 손이 머리 위로 올라간 높이(m), frayGap은 올이 풀린 자리 사이의 간격(m)이다.
 */
const ROPE = { scale: 1.5, thin: 0.5, hand: 0.22, shakeSeconds: 0.25, shake: 0.07, shakeHz: 18, snapSeconds: 0.3, fray: 0.13, frayGap: 0.16 };
const DEPTH = { wall: -6, foe: 4, gauge: 48 };

/** 결투장의 벽, 상대, 버둥거림 게이지를 그린다. 방을 다시 만들면 새로 만든다. */
export class DuelView {
  private readonly sim: Simulation;
  private readonly walls: Phaser.GameObjects.Graphics;
  private readonly foes: Phaser.GameObjects.Graphics;
  private readonly gauge: Phaser.GameObjects.Graphics;
  /** 첫 전투 상대와 보스의 머리 위 체력바(PLAN 6.3) */
  private readonly bars: HealthBars;
  private time = 0;
  private readonly flash = new Map<Duel, { struck: number; left: number }>();
  /** 2페이즈의 발판이 내려오기 시작한 뒤 지난 시간(초) */
  private readonly lowered = new Map<Duel, number>();
  /** 보스의 줄. left는 남은 횟수, shake는 맞아 떠는 남은 시간, snap은 끊긴 뒤 딸려 올라가는 남은 시간, hand는 마지막으로 줄을 잡고 있던 자리다. */
  private readonly ropes = new Map<Duel, { left: number; shake: number; snap: number; hand: Point }>();
  private pulse = 0;
  private pulses = 0;

  private readonly wallColors: { panel: number; frame: number };

  private readonly config: GameConfig;
  private readonly scene: Phaser.Scene;
  /** 결투마다 나루의 서 있는 그림(view/naruArt.ts). 보스가 아니거나 그림이 없으면 만들지 않는다 */
  private readonly naru = new Map<Duel, Phaser.GameObjects.Image>();

  /** silhouette이면 벽을 배경 그림에 맞춘 어두운 색으로 그린다(RoomView.silhouette) */
  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig, silhouette: boolean) {
    this.sim = sim;
    this.config = config;
    this.scene = scene;
    this.wallColors = silhouette ? SILHOUETTE_WALL : WALL_COLORS;
    this.walls = scene.add.graphics().setDepth(DEPTH.wall);
    this.foes = scene.add.graphics().setDepth(DEPTH.foe);
    this.gauge = scene.add.graphics().setDepth(DEPTH.gauge);
    this.bars = new HealthBars(scene);
  }

  update(dt: number): void {
    this.time += dt;
    this.walls.clear();
    this.foes.clear();
    this.gauge.clear();
    this.bars.begin();
    for (const duel of this.sim.duels) {
      for (const box of duel.wallBoxes) drawWall(this.walls, box, this.wallColors);
      this.drawPerches(duel, dt);
      this.drawRope(duel, dt);
      this.drawFoe(duel, dt);
      this.drawGauge(duel, dt);
      // 첫 전투 상대와 보스는 처음 맞은 뒤부터 머리 위에 체력바가 뜬다(PLAN 6.3). 쓰러지면 사라진다
      const foe = duel.opponent;
      if (!foe.defeated) {
        const at = this.sim.poseOf(foe.body);
        this.bars.draw(duel.data.id, at.x, at.y - foe.height / 2, foe.health / foe.maxHealth, dt);
      }
    }
    this.bars.end();
  }

  destroy(): void {
    for (const object of [this.walls, this.foes, this.gauge, ...this.naru.values()]) object.destroy();
    this.bars.destroy();
  }

  // ---- 2페이즈의 위쪽 발판과 줄 ----

  /** 위쪽 발판을 임시 땅의 무늬로 그린다. 처음 나타날 때는 위에서 내려온다. 벽과 같은 깊이라 토리와 보스 뒤에 온다. */
  private drawPerches(duel: Duel, dt: number): void {
    if (duel.perches.length === 0) {
      this.lowered.delete(duel);
      return;
    }
    const seconds = (this.lowered.get(duel) ?? 0) + dt;
    this.lowered.set(duel, seconds);
    const lift = (1 - smooth(seconds / PERCH.lowerSeconds)) * PERCH.rise;
    const ceiling = duel.data.floorY - PERCH.top;
    const g = this.walls;
    // 디딤판의 덩굴은 위쪽 발판 밑에 있으면 그 밑면에, 아니면 천장에 맨다
    const hangFrom = (x: number): number => {
      const over = duel.perches.find(({ box }) => x > box.left && x < box.right);
      return over ? over.box.bottom - lift : ceiling;
    };
    for (const { box } of duel.perches) this.drawPerch(g, box, lift, () => ceiling);
    for (const { box } of duel.steps) this.drawPerch(g, box, lift, hangFrom);
  }

  /** 덩굴에 매달린 임시 발판 하나를 lift만큼 올려 그린다. 덩굴은 hangFrom(x)의 높이에서 내려온다. */
  private drawPerch(g: Phaser.GameObjects.Graphics, box: Box, lift: number, hangFrom: (x: number) => number): void {
    const [top, bottom] = [box.top - lift, box.bottom - lift];
    for (const x of [box.left + PERCH.inset, box.right - PERCH.inset]) vine(g, [{ x, y: hangFrom(x) }, { x, y: top }], 1);
    drawTemporary(g, [
      { x: box.left, y: top },
      { x: box.right, y: top },
      { x: box.right, y: bottom },
      { x: box.left, y: bottom },
    ]);
  }

  /**
   * 보스가 잡고 오가는 천장 덩굴. 보스의 머리 위 손에서 곧게 위로 올라간다. 남은 횟수가 줄수록 가늘어지고, 맞은 횟수만큼 손 위에 올이 풀린다.
   * 끊기면 남은 줄이 위로 딸려 올라가 사라진다.
   */
  private drawRope(duel: Duel, dt: number): void {
    const foe = duel.opponent;
    const second = foe.data.second;
    if (!second || !foe.second) {
      this.ropes.delete(duel);
      return;
    }
    const pose = this.sim.poseOf(foe.body);
    const rope = this.ropes.get(duel) ?? { left: foe.ropeLeft, shake: 0, snap: 0, hand: { x: pose.x, y: pose.y } };
    this.ropes.set(duel, rope);
    const ceiling = duel.data.floorY - PERCH.top;
    const g = this.foes;
    if (!foe.roped) {
      // 방금 끊겼으면 남은 줄이 손이 있던 자리에서 천장으로 딸려 올라간다
      if (rope.left > 0) rope.snap = ROPE.snapSeconds;
      rope.left = 0;
      rope.snap = Math.max(0, rope.snap - dt);
      if (rope.snap <= 0) return;
      const end = ceiling + (rope.hand.y - ceiling) * (rope.snap / ROPE.snapSeconds);
      const left = [{ x: rope.hand.x, y: ceiling }, { x: rope.hand.x, y: end }];
      if (this.config.bossMatch.enabled) drawKnotRope(g, left, ROPE.thin, this.config.weaponCutter.color);
      else vine(g, left, 1, ROPE.scale * ROPE.thin);
      return;
    }
    rope.shake = foe.ropeLeft < rope.left ? ROPE.shakeSeconds : Math.max(0, rope.shake - dt);
    rope.left = foe.ropeLeft;
    rope.snap = 0;
    const hand = { x: pose.x, y: pose.y - foe.height / 2 - ROPE.hand };
    rope.hand = hand;
    const whole = Math.max(1, second.ropeHits);
    const scale = ROPE.scale * (ROPE.thin + (1 - ROPE.thin) * (whole > 1 ? (foe.ropeLeft - 1) / (whole - 1) : 1));
    // 맞으면 가운데가 크게 떠는 물결로 그린다
    const sway = ROPE.shake * (rope.shake / ROPE.shakeSeconds) * Math.sin(this.time * ROPE.shakeHz * Math.PI * 2);
    const points = Array.from({ length: 9 }, (_, i) => {
      const s = i / 8;
      return { x: hand.x + sway * Math.sin(Math.PI * s), y: ceiling + (hand.y - ceiling) * s };
    });
    // 무기 상성을 켜면 #9 끝의 밧줄 발처럼 하늘색 매듭을 감은 밧줄로 그린다(표창으로 끊는다, view/bossMatchView.ts)
    if (this.config.bossMatch.enabled) drawKnotRope(g, points, scale / ROPE.scale, this.config.weaponCutter.color);
    else vine(g, points, 1, scale);
    // 맞은 횟수만큼 손 위에 풀린 올. 덩굴의 밝은 줄 색으로 양옆에 짧게 삐친다
    g.lineStyle(toPx(0.025), VINE.light, 1);
    for (let i = 0; i < whole - foe.ropeLeft; i += 1) {
      const y = hand.y - ROPE.frayGap * (i + 1.2);
      for (const side of [1, -1]) strokeLine(g, [px({ x: hand.x, y }), px({ x: hand.x + side * ROPE.fray, y: y - ROPE.fray * 0.7 })]);
    }
  }

  // ---- 상대 ----

  private drawFoe(duel: Duel, dt: number): void {
    const foe = duel.opponent;
    // 꼬리에 맞아 체력이 준 때만 하얗게 번쩍인다. 독으로 주는 체력은 스텝마다 조금씩 줄어서 체력으로 보면 내내 하얗다
    const flash = this.flash.get(duel) ?? { struck: foe.struck, left: 0 };
    flash.left = foe.struck !== flash.struck ? FLASH_SECONDS : Math.max(0, flash.left - dt);
    flash.struck = foe.struck;
    this.flash.set(duel, flash);
    if (this.drawNaru(duel, flash.left > 0)) return;

    const colors = foe.kind === 'boss' ? BOSS_COLORS : FOE_COLORS;
    const { crisis } = this.config;
    const wear = crisis.enabled ? crisisStage(foe.health / foe.maxHealth, crisis.foeWornBelow, crisis.foeBrokenBelow) : 0;
    const { lean, crouch, color } = this.look(foe, colors, wear);
    const place = posePlacer(this.sim.poseOf(foe.body), foe, lean, crouch);
    const g = this.foes;
    const { width: w, height: h, facing } = foe;
    const [ew, eh] = [w / 2 + FOE_EDGE, h / 2 + FOE_EDGE];
    g.fillStyle(colors.edge);
    fillPolygon(g, [place(-ew, eh), place(ew, eh), place(ew, -eh), place(-ew, -eh)]);
    const poisonOn = foe.poisoned > 0 && color !== colors.warn && (this.time * POISON.hz) % 1 < POISON.share;
    const fill = flash.left > 0 ? colors.hurt : poisonOn ? (foe.burning ? BURN_COLOR : POISON.color) : color;
    g.fillStyle(fill);
    fillPolygon(g, [place(-w / 2, h / 2), place(w / 2, h / 2), place(w / 2, -h / 2), place(-w / 2, -h / 2)]);
    // 방어구를 두른 가슴
    if (!foe.defeated) {
      g.fillStyle(colors.armor);
      fillPolygon(g, [place(-w / 2, -h * 0.05), place(w / 2, -h * 0.05), place(w / 2, -h * 0.3), place(-w / 2, -h * 0.3)]);
    }
    this.drawWear(foe, wear, place, fill, colors);
    // 바라보는 쪽의 눈. 2페이즈에 들어선 첫 전투 상대는 눈이 붉고 크다
    const eye = place(facing * w * 0.28, -h / 2 + 0.2);
    const enraged = foe.enraged && !foe.defeated;
    g.fillStyle(enraged ? RAGE.eye : colors.eye).fillCircle(eye.x, eye.y, toPx(0.05 * (enraged ? RAGE.eyeScale : 1)));
    this.drawArm(foe, place);
    drawWeakness(g, foe, this.sim.poseOf(foe.body), this.time, this.config.weaponHidden.color);
    // 줄을 잡은 팔. 어깨에서 머리 위의 손까지 올린다
    if (foe.roped) {
      const half = ARM.thickness / 2;
      const [shoulder, hand] = [-h * 0.22, -h / 2 - ROPE.hand];
      g.fillStyle(colors.armor);
      fillPolygon(g, [place(-half, shoulder), place(half, shoulder), place(half, hand), place(-half, hand)]);
    }
  }

  /**
   * 나루가 서 있는 동안이면 디자인 담당의 그림을 놓고 true를 낸다. 발을 판정 상자의 밑변에, 몸 가운데(frames.naruCenterX)를
   * 상자 가운데에 두고, 그림 높이를 상자의 키에 맞춘다. 맞은 순간에는 코드로 그릴 때처럼 하얗게 번쩍인다.
   * 그 밖의 단계에서는 그림을 숨기고 false를 내, 지금처럼 코드로 그리게 한다.
   */
  private drawNaru(duel: Duel, hurt: boolean): boolean {
    const foe = duel.opponent;
    const { frames } = this.config;
    const use = foe.kind === 'boss' && frames.naruIdle && STANDING.has(foe.phase) && this.scene.textures.exists(NARU_IDLE_KEY);
    let image = this.naru.get(duel);
    if (!use) {
      image?.setVisible(false);
      return false;
    }
    if (!image) {
      image = this.scene.add.image(0, 0, NARU_IDLE_KEY).setDepth(DEPTH.foe);
      this.naru.set(duel, image);
    }
    const pose = this.sim.poseOf(foe.body);
    const scale = toPx(foe.height) / NARU_IDLE_SIZE.height;
    image
      .setVisible(true)
      .setOrigin(frames.naruCenterX / NARU_IDLE_SIZE.width, 1)
      .setScale(scale * foe.facing, scale)
      .setPosition(toPx(pose.x), toPx(pose.y + foe.height / 2));
    if (hurt) image.setTint(FOE_COLORS.hurt).setTintMode(Phaser.TintModes.FILL);
    else image.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    return true;
  }

  /** 남은 체력에 따라 몸에 가는 금. 2단계에는 방어구의 앞쪽 조각이 떨어져 나간 자리를 그 순간의 몸 색(fill)으로 덮는다. */
  private drawWear(
    foe: Opponent,
    wear: CrisisStage,
    place: (x: number, y: number) => Point,
    fill: number,
    colors: typeof FOE_COLORS,
  ): void {
    if (wear === 0) return;
    const g = this.foes;
    const { width: w, height: h, facing } = foe;
    const at = ([x, y]: readonly [number, number], drop = 0): Point => place(facing * x * w, y * h + drop);
    if (wear === 2 && !foe.defeated) {
      g.fillStyle(fill);
      fillPolygon(g, WEAR.chip.map((point) => at(point)));
    }
    for (const crack of wear === 2 ? [...WEAR.worn, ...WEAR.broken] : WEAR.worn) {
      // 금의 아래쪽 턱이 빛을 받는다. 밝은 줄을 먼저 긋고 어두운 금을 그 위에 긋는다
      g.lineStyle(toPx(WEAR.width * 0.6), colors.open, 0.7);
      strokeLine(g, crack.map((point) => at(point, WEAR.width * 0.7)));
      g.lineStyle(toPx(WEAR.width), colors.edge, 1);
      strokeLine(g, crack.map((point) => at(point)));
    }
  }

  /**
   * 단계마다의 자세와 색. 예고 동안 색이 깜빡이고, 끝으로 갈수록 더 웅크리고 젖힌다.
   * 금이 2단계(wear)면 서 있거나 걷는 동안 머리가 좌우로 흔들린다. 예고와 공격의 자세는 그대로 둬서 읽는 데 방해하지 않는다.
   */
  private look(foe: Opponent, colors: typeof FOE_COLORS, wear: CrisisStage): { lean: number; crouch: number; color: number } {
    const { facing, phase, attack, elapsed } = foe;
    const FOE_COLORS = colors;
    switch (phase) {
      case 'windup': {
        const t = smooth(elapsed / Math.max(attack ? foe.windupSeconds : 1, 1e-3));
        const on = Math.floor(elapsed * WARN_HZ * 2) % 2 === 0;
        // 뒤로 뛰기는 치지 않으므로 깜빡이지 않고 짧게 웅크리기만 한다. 내려찍기는 뛰기 전처럼 깊이 웅크린다
        if (attack?.kind === 'hop') return { lean: 0, crouch: POSE.windupCrouch * t, color: FOE_COLORS.body };
        if (attack?.kind === 'slam') return { lean: 0, crouch: POSE.leapCrouch * t, color: on ? FOE_COLORS.warn : FOE_COLORS.body };
        return { lean: -facing * POSE.windupLean * t, crouch: POSE.windupCrouch * t, color: on ? FOE_COLORS.warn : FOE_COLORS.body };
      }
      case 'attack':
        // 뛰는 동안은 곧게 선다. 뒤로 뛰기는 토리 쪽으로 가슴을 내민 채 물러난다
        if (attack?.kind === 'slam') return { lean: 0, crouch: 0, color: FOE_COLORS.body };
        if (attack?.kind === 'hop') return { lean: facing * POSE.staggerLean, crouch: 0, color: FOE_COLORS.body };
        return { lean: facing * POSE.attackLean, crouch: 0, color: FOE_COLORS.body };
      // 공격 뒤의 쉬는 틈. 빈틈일 때만 흐린 색이다(토리를 맞힌 공격 뒤에는 빈틈이 아닌 상대가 있다). 내려찍은 뒤에는 깊이 주저앉는다
      case 'recover': {
        const crouch = attack?.kind === 'slam' ? POSE.groundedCrouch * 0.7 : POSE.recoverCrouch;
        return { lean: facing * POSE.attackLean * 0.3, crouch, color: foe.opening ? FOE_COLORS.open : FOE_COLORS.body };
      }
      // 2페이즈로 넘어가며 포효한다. 머리를 젖히고 몸이 빠르게 떤다
      case 'roar': {
        const shake = Math.sin(this.time * RAGE.hz * Math.PI * 2) * RAGE.shake;
        return { lean: -facing * RAGE.lean + shake, crouch: 0, color: FOE_COLORS.body };
      }
      // 경직이 빈틈이 아닌 상대(첫 전투 상대, staggerOpens 꺼짐)는 젖히기만 하고 흐려지지 않는다. 흐린 색은 피해가 다 들어가는 때만이다
      case 'stagger':
        return { lean: -facing * POSE.staggerLean, crouch: 0, color: foe.opening ? FOE_COLORS.open : FOE_COLORS.body };
      // 벽에 부딪혀 굳었다. 머리를 벽 쪽에서 뒤로 젖히고 웅크린 채 흐린 색이다(빈틈과 같은 색)
      case 'stunned':
        return { lean: -facing * POSE.staggerLean * 1.5, crouch: POSE.recoverCrouch * 1.5, color: FOE_COLORS.open };
      // 몰린 보스가 뛰기 전. 공격 예고처럼 깜빡이되 젖히지 않고 깊이 웅크린다
      case 'crouch': {
        const t = smooth(elapsed / Math.max(foe.data.body.leapWindupSeconds, 1e-3));
        const on = Math.floor(elapsed * WARN_HZ * 2) % 2 === 0;
        return { lean: 0, crouch: POSE.leapCrouch * t, color: on ? FOE_COLORS.warn : FOE_COLORS.body };
      }
      case 'leap':
        return { lean: 0, crouch: 0, color: FOE_COLORS.body };
      // 2페이즈(PLAN 7.9). 대사를 치며 서 있는 동안과 줄을 타는 동안에는 맞지 않아 평소 색이다
      case 'taunt':
      case 'ride':
        return { lean: 0, crouch: 0, color: FOE_COLORS.body };
      // 매달려 바위 조각을 떨어뜨리기 전에는 공격 예고처럼 깜빡인다. 떨어질 자리의 표시는 hazardView가 그린다
      case 'hang': {
        const on = foe.dropWarning !== null && Math.floor(this.time * WARN_HZ * 2) % 2 === 0;
        return { lean: 0, crouch: 0, color: on ? FOE_COLORS.warn : FOE_COLORS.body };
      }
      // 줄이 끊겨 떨어지고 바닥에 굳은 동안에는 빈틈의 흐린 색이다. 바닥에서는 벽에 부딪혀 굳었을 때보다 깊이 주저앉는다
      case 'plunge':
        return { lean: -facing * POSE.staggerLean, crouch: 0, color: FOE_COLORS.open };
      case 'grounded':
        return { lean: -facing * POSE.staggerLean * 1.5, crouch: POSE.groundedCrouch, color: FOE_COLORS.open };
      case 'defeated':
        return { lean: 0, crouch: 0, color: FOE_COLORS.fallen };
      // 거리를 벌리는 보스가 벽에 몰려 물러나지 못하면 빈틈과 같은 흐린 색이다
      default: {
        const sway = wear === 2 ? Math.sin(this.time * WEAR.swayHz * Math.PI * 2) * WEAR.sway : 0;
        return { lean: sway, crouch: 0, color: foe.cornered ? FOE_COLORS.open : FOE_COLORS.body };
      }
    }
  }

  /** 판정 범위가 몸 앞으로 나가는 공격(밀치기)은 예고 동안 팔을 당기고 공격할 때 뻗는다 */
  private drawArm(foe: Opponent, place: (x: number, y: number) => Point): void {
    const { attack, phase, facing, width: w, height: h } = foe;
    if (!attack || attack.reach <= 0.3 || (phase !== 'windup' && phase !== 'attack')) return;
    const front = (facing * w) / 2;
    const out = phase === 'attack' ? attack.reach : -w * 0.3;
    const y = h / 2 - h * ARM.height;
    const half = ARM.thickness / 2;
    const tip = front + facing * out;
    this.foes.fillStyle(FOE_COLORS.armor);
    fillPolygon(this.foes, [place(front - facing * w * 0.4, y - half), place(tip, y - half), place(tip, y + half), place(front - facing * w * 0.4, y + half)]);
  }

  // ---- 버둥거림 게이지 ----

  /**
   * 쓰러져 있는 동안 꼬리에서 잘릴 자리 위에 고리 게이지와 누를 키의 그림(E)을 띄운다. #2의 첫 절단과 같은 표시다(view/mashMark.ts).
   * 자를 구간이 없으면 꼬리 끝 위에 빈 고리만 띄운다.
   */
  private drawGauge(duel: Duel, dt: number): void {
    if (duel.phase !== 'downed' && duel.phase !== 'cut') {
      this.pulses = duel.gauge.count;
      return;
    }
    if (duel.gauge.count !== this.pulses) this.pulse = PULSE_SECONDS;
    this.pulses = duel.gauge.count;
    this.pulse = Math.max(0, this.pulse - dt);

    const { tail } = this.sim.tori;
    const anchor = tail.cutPoint;
    drawMashMark(this.gauge, this.config, {
      at: anchor ?? tail.tip,
      value: duel.phase === 'cut' ? 1 : duel.gauge.value,
      fillable: anchor !== null,
      pulse: this.pulse,
      keys: duel.mashing,
      time: this.time,
    });
  }
}

/**
 * 상대 몸 안의 점(가운데 기준, 아래가 +y)을 그릴 자리로 옮기는 함수.
 * 발밑은 그대로 두고 위로 갈수록 lean만큼 옆으로 밀고 crouch만큼 낮춘다. 쓰러질 때는 몸의 회전을 따른다.
 */
function posePlacer(
  pose: { x: number; y: number; angle: number },
  { height }: Opponent,
  lean: number,
  crouch: number,
): (x: number, y: number) => Point {
  const [cos, sin] = [Math.cos(pose.angle), Math.sin(pose.angle)];
  return (px, py) => {
    const up = (height / 2 - py) / height;
    const lx = px + lean * up;
    const ly = py + crouch * up;
    return { x: toPx(pose.x + lx * cos - ly * sin), y: toPx(pose.y + lx * sin + ly * cos) };
  };
}

/** 이미 고른 색으로 다각형을 채운다. 점은 픽셀 좌표다. */
function fillPolygon(g: Phaser.GameObjects.Graphics, points: readonly Point[]): void {
  g.beginPath();
  points.forEach(({ x, y }, i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
  g.closePath();
  g.fillPath();
}

function drawWall(
  g: Phaser.GameObjects.Graphics,
  { left, right, top, bottom }: Box,
  colors: { panel: number; frame: number },
): void {
  const [x, y, w, h] = [toPx(left), toPx(top), toPx(right - left), toPx(bottom - top)];
  g.fillStyle(colors.frame).fillRect(x - 4, y - 4, w + 8, h + 4);
  g.fillStyle(colors.panel).fillRect(x, y, w, h);
}

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}
