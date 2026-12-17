import Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import { crisisStage } from '../sim/crisis';
import type { CrisisStage } from '../sim/crisis';
import type { Duel } from '../sim/duel';
import type { Box, Opponent, Weakness } from '../sim/opponent';
import type { Simulation } from '../sim/simulation';
import { SILHOUETTE } from './backdrops';
import { foe1Ready } from './foe1Art';
import { Foe1Puppet } from './foe1View';
import type { FigureTint } from './figureMarks';
import { drawBurst, drawKnotRope } from './bossMatchView';
import { drawClaw, drawPips, drawSpin, PIP_SECONDS } from './bossStrikeView';
import { GATE_PICTURE, PICTURE_PX_PER_M } from '../art/propPictures';
import { HealthBars } from './healthBar';
import { mix, px, strokeLine, VINE, vine } from './hazardView';
import { drawMashMark, PULSE_SECONDS } from './mashMark';
import { MidBossFigure } from './midBossArt';
import { PlatformPool, platformArtReady } from './platformArt';
import { NARU_ART_HEIGHT, NARU_IDLE_KEY } from './naruArt';
import { FALL_SECONDS } from './naruPose';
import { NaruPuppet } from './naruView';
import { BURN_TINT, BurnMarks } from './burnMarks';
import { drawTemporary } from './roomView';
import { drawOpenStars, OPEN_COLOR, openingLeft } from './openingMark';
import { matchColor } from './weaponArt';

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
  // 빈틈이 아닐 때 쳐서 방어구에 막힌 타. 보스의 막힌 타(NARU_TINT.block)와 같은 회색이다
  block: 0x55606c,
  fallen: 0x5d5070,
  eye: 0x20262d,
  edge: 0x14110f,
};
/**
 * 보스는 대화할 때의 인물 그림(view/roomView.ts의 하늘색)에 맞춘 색이다. 같은 인물이라는 것을 글 없이 알린다(PLAN 2.1).
 * 그림이 올 때까지의 자리표시다. 예고는 노란색이다. 다른 상대의 예고(주황)를 그대로 쓰면 불에 약한 패턴의 빨강과 헷갈린다.
 * 노랑은 어느 무기든 통하는 패턴이고, 상성이 있는 패턴은 통하는 무기의 색으로 깜빡인다(view/weaponArt.ts의 matchColor)
 */
const BOSS_COLORS = { ...FOE_COLORS, body: 0x7fa8d8, armor: 0x4d6f99, open: 0xc5d8ee, fallen: 0x4a5a70, warn: 0xffd24a };
/** 보스와 첫 전투 상대의 그림 위에 덮는 색과 진하기. 그림의 선이 비치게 옅게 덮는다. 예고의 색은 상대마다 다르다(BOSS_COLORS, FOE_COLORS) */
const NARU_TINT = {
  warn: 0.62,
  /** 상성이 있는 패턴의 예고. 몸이 하늘색이라 표창의 하늘색은 흰 쪽으로 star만큼 밝혀야 깜빡임이 보인다 */
  match: { alpha: 0.68, star: 0.6 },
  open: { color: 0xe6f0fa, alpha: 0.42 },
  hurt: { color: 0xffffff, alpha: 0.85 },
  // 맞지 않는 무기가 막혔을 때. 하얗게 번쩍이는 제대로 된 타와 달리, 막은 색(통하는 무기의 색)이 짙게 덮인다
  block: { color: 0x55606c, alpha: 0.72 },
  // 쓰러진 뒤 주저앉으며 어두워진다
  fallen: { color: 0x18222e, alpha: 0.4 },
  fallenSeconds: 0.5,
  poison: 0.5,
};
/** 상대 둘레의 어두운 테 두께(m) */
const FOE_EDGE = 0.03;
/** 빈틈 동안 몸에 두르는 하얀 테의 두께(m, view/openingMark.ts) */
const OPEN_EDGE = 0.08;
const WALL_COLORS = { panel: 0x6b5240, frame: 0x45352a };
/** 배경 그림이 깔렸을 때의 벽 색(PLAN 10절 묶음 마) */
const SILHOUETTE_WALL = { panel: SILHOUETTE.panel, frame: SILHOUETTE.frame };
/**
 * 싸우는 동안 닫힌 결투장 벽의 그림. 결투장 문과 같은 쇠문을 위로 이어 붙여, 어디까지 갈 수 있는지 보이게 한다(2026-12-16 플레이테스트. 그 전에는 배경과
 * 같은 색의 가는 네모라 투명벽처럼 보였다). step은 위쪽 장의 아래 보강대가 아래쪽 장의 위 보강대에 겹치는 간격(그림 px)이고, dropSeconds는 위에서 내려오는 시간이다
 */
const GATE_WALL = { count: 2, step: 789, dropSeconds: 0.18, tint: 0xc4ccc9 };
/** 예고 중 색이 바뀌는 빠르기(1초에 몇 번) */
const WARN_HZ = 8;
/** 예고 끝에 몸을 젖히는 거리와 웅크리는 높이, 공격할 때 앞으로 숙이는 거리(m) */
const POSE = { windupLean: 0.16, windupCrouch: 0.14, attackLean: 0.2, recoverCrouch: 0.28, staggerLean: 0.14, leapCrouch: 0.3, groundedCrouch: 0.4 };
/**
 * 첫 전투 상대의 2페이즈(foe1Rage, 2026-12-15). 포효하는 동안 머리를 젖히고 몸이 빠르게 떤다(shake m, hz). 넘어간 뒤로는 눈이 붉고 커진다.
 * 주황(곧 공격)과 하양(맞음), 붉은 불(타는 중)과 겹치지 않게 눈에만 색을 둔다.
 */
const RAGE = { eye: 0xff3b3b, eyeScale: 1.5, shake: 0.05, hz: 14, lean: 0.2 };
/** 밀치기의 팔 굵기와 붙는 높이(몸 높이에 대한 비율, 발밑 0, 머리 1) */
const ARM = { thickness: 0.16, height: 0.55 };
/** 맞았을 때 하얗게 깜빡이는 시간(초) */
const FLASH_SECONDS = 0.1;
/** 맞지 않는 무기나 빈틈이 아닐 때의 타가 막혔을 때 튀는 불꽃. lines줄이 from에서 to(m)까지 seconds초 동안 퍼진다. 상성이 있으면 막은 색으로 튄다 */
const BLOCK_SPARK = { lines: 7, from: 0.07, to: 0.42, width: 0.035, seconds: 0.24, color: 0xfff1c8 };
/** 빈틈에 제대로 친 타에서 튀는 불꽃. 막힌 타보다 크고 하얗다 */
const OPEN_SPARK = { lines: 9, from: 0.12, to: 0.85, width: 0.06, seconds: 0.26, color: OPEN_COLOR };
/** 맞는 무기에 패턴이 무너지거나 밧줄이 끊긴 순간, 몸에서 그 무기의 색으로 퍼지는 빛(m, 초) */
const BREAK = { from: 0.5, to: 2.3, ringSeconds: 0.45, rays: 10, raySeconds: 0.36, ray: 1.7 };

/**
 * 보스를 쓰러뜨린 마지막 타에 가슴에서 퍼지는 빛. 고리 하나가 from에서 to(m)까지 ringSeconds초 동안 퍼지고, 빛줄기 rays개가 함께 뻗었다 사라진다.
 * 세상이 멈추고 느려지는 동안에도 제 빠르기로 퍼져 멈춘 장면이 살아 보인다
 */
const FINISH = { from: 0.5, to: 3.6, ringSeconds: 0.6, rays: 12, raySeconds: 0.45, ray: 2.6, color: 0xf3ffe2 };

/** 맞은 순간의 번쩍임. blocked면 막힌 타라 회색으로 번쩍이고 at에서 작은 불꽃이, 빈틈에 친 타면 크고 하얀 불꽃이 튄다 */
interface HitFlash {
  struck: number;
  deflected: number;
  left: number;
  blocked: boolean;
  at: Point | null;
  /** 불꽃이 튄 뒤 지난 시간(초) */
  since: number;
  /** 막은 색. 상성이 없으면 null이다 */
  color: number | null;
}
/**
 * 독(빠른 무기)이 든 동안 초록으로 번쩍이는 모습. 1초에 hz번, 그 가운데 share만큼 초록이다. 색은 빠른 무기의 꼬리 끝 색과 같아
 * 어느 무기의 독인지 글 없이 이어진다. 예고의 주황 깜빡임과 맞았을 때의 하양이 먼저다(PLAN 10절 "싸움의 압박과 손맛" 2단계).
 */
// 2026-12-16 연출 담당: 독니에 중독된 상대는 깜빡이지 않고 보라색으로 물든다(share 1). 머리 위에는 보라 나선이 돈다(SPIRAL)
const POISON = { color: 0xb46cff, hz: 3, share: 1 };
/** 중독된 상대의 머리 위에 도는 나선. 반지름(m), 감긴 바퀴, 1초에 도는 바퀴, 머리에서 띄운 높이(m), 선 굵기(px) */
const SPIRAL = { radius: 0.2, turns: 2.5, spin: 0.8, lift: 0.55, width: 3, color: 0xc58bff };
/** 근접 강타 무기의 불에 타는 동안(Opponent.burning) 독 대신 번쩍이는 색. 보스는 번쩍이는 대신 몸에 작은 불꽃이 붙는다(view/naruView.ts). 예고의 주황(colors.warn)과 헷갈리지 않게 붉은색이다. 번쩍임은 독과 같다(2026-12-12). */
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
 * top은 덩굴이 올라가는 높이(바닥 위 m)로, 보스전의 고정 시야(view/arenaCamera.ts)의 위 끝(9.2m)보다 높다. rise도 그 위에서 내려오는 값이다. inset은 덩굴을 매는 자리가 발판 끝에서 들어온 거리(m)다.
 */
const PERCH = { lowerSeconds: 0.6, rise: 7.8, top: 9.8, inset: 0.25 };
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
  /** 중독된 상대의 머리 위 나선 */
  private readonly spirals: Phaser.GameObjects.Graphics;
  private time = 0;
  private readonly flash = new Map<Duel, HitFlash>();
  /** 보스가 쓰러진 뒤 실제로 지난 시간(초) */
  private readonly fallen = new Map<Duel, number>();
  /** 2페이즈의 발판이 내려오기 시작한 뒤 지난 시간(초) */
  private readonly lowered = new Map<Duel, number>();
  /** 보스의 줄. left는 남은 횟수, shake는 맞아 떠는 남은 시간, snap은 끊긴 뒤 딸려 올라가는 남은 시간, hand는 마지막으로 줄을 잡고 있던 자리다. */
  private readonly ropes = new Map<Duel, { left: number; shake: number; snap: number; hand: Point }>();
  /** 맞는 무기에 무너진 순간의 빛. broke는 지난 프레임의 brokenBy, weak은 지난 프레임의 약점이다 */
  private readonly breaks = new Map<Duel, { broke: Weakness | null; weak: Weakness | null; color: number; since: number }>();
  private pulse = 0;
  private pulses = 0;
  /** 보스가 마지막으로 몸으로 친 타. 친 뒤에도 자국이 잠깐 남는다 */
  private readonly blows = new Map<Duel, { group: string; strike: number; heavy: boolean; since: number; active: number; reach: number; facing: number; at: Point }>();
  /** 무너뜨리는 칸의 모습. 지난 프레임의 횟수와, 방금 채운 뒤와 비워진 뒤 지난 시간(초) */
  private readonly pips = new Map<Duel, { cracked: number; mended: number; filled: number; pop: number; lost: number; lostCount: number }>();

  private readonly wallColors: { panel: number; frame: number };
  /** 닫힌 벽의 쇠문 그림과, 결투마다 벽이 닫힌 뒤 지난 시간(초) */
  private readonly gates: Phaser.GameObjects.Image[] = [];
  private readonly closedFor = new Map<Duel, number>();

  private readonly config: GameConfig;
  private readonly scene: Phaser.Scene;
  /** 결투마다 나루의 그림(view/naruView.ts). 보스가 아니거나 그림이 없으면 만들지 않는다 */
  private readonly naru = new Map<Duel, NaruPuppet>();
  /** 위쪽 발판의 쇠 발판 그림 */
  private readonly slabs: PlatformPool;
  /** 첫 전투 상대(중간보스)의 그림과 지난 프레임의 자리(x, m). 움직이는지 보려고 둔다(2026-12-16 연출 담당) */
  private readonly midBoss = new Map<Duel, { figure: MidBossFigure; lastX: number }>();
  /** 결투마다 첫 전투 상대의 그림(view/foe1View.ts). 그림이 없으면 만들지 않고 네모로 그린다 */
  private readonly lizards = new Map<Duel, Foe1Puppet>();
  /** 불에 타는 상대의 1초마다의 붉은 번쩍임과 떠오르는 숫자(view/burnMarks.ts). 이번 프레임에 번쩍일 상대 */
  private burnMarks: BurnMarks | null = null;
  private readonly burnFlash = new Set<Duel>();

  /** silhouette이면 벽을 배경 그림에 맞춘 어두운 색으로 그린다(RoomView.silhouette) */
  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig, silhouette: boolean) {
    this.sim = sim;
    this.config = config;
    this.scene = scene;
    this.wallColors = silhouette ? SILHOUETTE_WALL : WALL_COLORS;
    this.walls = scene.add.graphics().setDepth(DEPTH.wall);
    this.slabs = new PlatformPool(scene, DEPTH.wall + 0.1);
    this.foes = scene.add.graphics().setDepth(DEPTH.foe);
    this.gauge = scene.add.graphics().setDepth(DEPTH.gauge);
    this.bars = new HealthBars(scene);
    this.spirals = scene.add.graphics().setDepth(60);
  }

  /**
   * dt는 실제로 지난 시간이다. 위기나 보스를 쓰러뜨린 뒤에는 세상이 느려지므로 그만큼 적게 움직인다(sim.timeScale).
   * framed면 보스전 싸움터를 배경의 철골이 막고 있어(view/arenaFrame.ts) 보스전의 쇠문 벽을 그리지 않는다
   */
  update(realDt: number, framed = false): void {
    const dt = realDt * this.sim.timeScale;
    this.time += dt;
    this.walls.clear();
    this.foes.clear();
    this.gauge.clear();
    this.bars.begin();
    this.spirals.clear();
    this.burnMarks ??= new BurnMarks(this.scene);
    this.burnMarks.begin(dt);
    this.burnFlash.clear();
    for (const duel of this.sim.duels) {
      const burning = duel.opponent;
      const at = this.sim.poseOf(burning.body);
      const on = burning.poisoned > 0 && burning.burning && !burning.defeated;
      if (this.burnMarks.mark(duel, on, burning.health, at.x, at.y - burning.height / 2 - 0.25, dt)) this.burnFlash.add(duel);
    }
    this.burnMarks.end();
    this.drawWalls(realDt, framed);
    for (const duel of this.sim.duels) {
      this.drawPerches(duel, dt);
      this.drawRope(duel, dt);
      this.drawFoe(duel, dt);
      if (duel.opponent.kind === 'boss' && duel.opponent.defeated) this.drawFinish(duel, realDt);
      this.drawGauge(duel, dt);
      // 첫 전투 상대와 보스는 처음 맞은 뒤부터 머리 위에 체력바가 뜬다(PLAN 6.3). 쓰러지면 사라진다
      const foe = duel.opponent;
      if (!foe.defeated) {
        const at = this.sim.poseOf(foe.body);
        this.bars.draw(duel.data.id, at.x, at.y - foe.height / 2, foe.health / foe.maxHealth, dt, undefined, openingLeft(foe) !== null);
        this.drawCracks(duel, at, realDt);
        if (foe.poisoned > 0) this.drawSpiral(at.x, at.y - foe.height / 2 - SPIRAL.lift);
      }
    }
    this.bars.end();
  }

  /** 닫힌 벽마다 쇠문을 세운다. 그림을 불러오지 못했으면 예전 네모로 그린다 */
  private drawWalls(dt: number, framed: boolean): void {
    const art = this.scene.textures.exists(GATE_PICTURE.key);
    const k = toPx(1) / PICTURE_PX_PER_M;
    let used = 0;
    for (const duel of this.sim.duels) {
      const boxes = framed && duel.opponent.kind === 'boss' ? [] : duel.wallBoxes;
      const seconds = boxes.length > 0 ? (this.closedFor.get(duel) ?? 0) + dt : 0;
      this.closedFor.set(duel, seconds);
      const raised = (1 - Math.min(1, seconds / GATE_WALL.dropSeconds)) ** 2;
      for (const box of boxes) {
        if (!art) {
          drawWall(this.walls, box, this.wallColors);
          continue;
        }
        // 아래쪽 장을 나중에 놓아 이어진 자리의 보강대가 위쪽 장의 아래 끝을 덮는다
        for (let i = GATE_WALL.count - 1; i >= 0; i -= 1) {
          const gate = (this.gates[used] ??= this.scene.add.image(0, 0, GATE_PICTURE.key).setOrigin(GATE_PICTURE.foot.x / GATE_PICTURE.width, 1).setScale(k).setTint(GATE_WALL.tint));
          used += 1;
          gate
            .setPosition(toPx((box.left + box.right) / 2), toPx(box.bottom) - i * GATE_WALL.step * k - raised * GATE_PICTURE.height * k)
            .setDepth(DEPTH.wall - i * 0.01)
            .setVisible(true);
        }
      }
    }
    for (const gate of this.gates.slice(used)) gate.setVisible(false);
  }

  /** 머리 위에 도는 보라 나선을 그린다. (x, y)는 나선 가운데(m)다 */
  private drawSpiral(x: number, y: number): void {
    const g = this.spirals;
    const steps = 48;
    const spin = this.time * SPIRAL.spin * Math.PI * 2;
    const total = SPIRAL.turns * Math.PI * 2;
    g.lineStyle(SPIRAL.width, SPIRAL.color, 0.95);
    g.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const angle = spin + t * total;
      const r = SPIRAL.radius * t;
      // 납작하게 눌러 머리 위에 떠 있는 고리처럼 보이게 한다
      const px = toPx(x + Math.cos(angle) * r);
      const py = toPx(y + Math.sin(angle) * r * 0.55);
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.strokePath();
  }

  destroy(): void {
    this.spirals.destroy();
    for (const object of [this.walls, this.foes, this.gauge, ...this.naru.values(), ...this.lizards.values()]) object.destroy();
    for (const { figure } of this.midBoss.values()) figure.destroy();
    this.slabs.destroy();
    for (const gate of this.gates) gate.destroy();
    this.burnMarks?.destroy();
    this.bars.destroy();
  }

  // ---- 2페이즈의 위쪽 발판과 줄 ----

  /** 위쪽 발판을 임시 땅의 무늬로 그린다. 처음 나타날 때는 위에서 내려온다. 벽과 같은 깊이라 토리와 보스 뒤에 온다. */
  private drawPerches(duel: Duel, dt: number): void {
    this.slabs.begin();
    if (duel.perches.length === 0) {
      this.lowered.delete(duel);
      this.slabs.end();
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
    this.slabs.end();
  }

  /** 덩굴에 매달린 임시 발판 하나를 lift만큼 올려 그린다. 덩굴은 hangFrom(x)의 높이에서 내려온다. */
  private drawPerch(g: Phaser.GameObjects.Graphics, box: Box, lift: number, hangFrom: (x: number) => number): void {
    const [top, bottom] = [box.top - lift, box.bottom - lift];
    for (const x of [box.left + PERCH.inset, box.right - PERCH.inset]) vine(g, [{ x, y: hangFrom(x) }, { x, y: top }], 1);
    // 임시 발판의 빗금 대신 쇠 발판 그림(view/platformArt.ts, 2026-12-16 연출 담당)
    if (platformArtReady(this.scene, this.config)) {
      this.slabs.place({ x: (box.left + box.right) / 2, y: top }, box.right - box.left, this.config);
      return;
    }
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
      if (this.config.bossMatch.enabled) drawKnotRope(g, left, ROPE.thin, this.config.weaponCutter.color, this.time);
      else vine(g, left, 1, ROPE.scale * ROPE.thin);
      return;
    }
    rope.shake = foe.ropeLeft < rope.left ? ROPE.shakeSeconds : Math.max(0, rope.shake - dt);
    rope.left = foe.ropeLeft;
    rope.snap = 0;
    // 줄은 그림의 머리 위에 맨다. 판정 상자(foe.height)는 그림보다 낮다(NARU_ART_HEIGHT)
    const hand = { x: pose.x, y: pose.y + foe.height / 2 - NARU_ART_HEIGHT - ROPE.hand };
    rope.hand = hand;
    const whole = Math.max(1, second.ropeHits);
    const scale = ROPE.scale * (ROPE.thin + (1 - ROPE.thin) * (whole > 1 ? (foe.ropeLeft - 1) / (whole - 1) : 1));
    // 맞으면 가운데가 크게 떠는 물결로 그린다
    const sway = ROPE.shake * (rope.shake / ROPE.shakeSeconds) * Math.sin(this.time * ROPE.shakeHz * Math.PI * 2);
    const points = Array.from({ length: 9 }, (_, i) => {
      const s = i / 8;
      return { x: hand.x + sway * Math.sin(Math.PI * s), y: ceiling + (hand.y - ceiling) * s };
    });
    // 무기 상성을 켜면 표창의 색으로 빛나는 매듭 밧줄로 그린다(표창으로 끊는다, view/bossMatchView.ts)
    if (this.config.bossMatch.enabled) drawKnotRope(g, points, scale / ROPE.scale, this.config.weaponCutter.color, this.time);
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
    const flash = this.flash.get(duel) ?? { struck: foe.struck, deflected: foe.deflected, left: 0, blocked: false, at: null, since: 0, color: null };
    flash.since += dt;
    flash.left = Math.max(0, flash.left - dt);
    if (foe.struck !== flash.struck) {
      flash.left = FLASH_SECONDS;
      flash.blocked = foe.deflected !== flash.deflected;
      if (flash.blocked || openingLeft(foe) !== null) {
        const mark = this.sim.strikes.recent.at(-1);
        const body = this.sim.poseOf(foe.body);
        flash.at = mark ? { x: mark.x, y: mark.y } : { x: body.x + foe.facing * foe.width * 0.5, y: body.y };
        flash.since = 0;
        flash.color = foe.weakness && matchColor(this.config, foe.weakness);
        if (flash.blocked) this.naru.get(duel)?.swell();
      }
    }
    flash.struck = foe.struck;
    flash.deflected = foe.deflected;
    this.flash.set(duel, flash);
    this.watchBreak(duel, dt);
    // 첫 전투 상대는 보라 도마뱀 그림을 먼저 쓴다(2026-12-16 연출 담당). 설정의 frames.midBoss를 끄고 열면 분홍 L이다
    const purple = this.config.frames.midBoss || !foe1Ready(this.scene);
    if (this.drawNaru(duel, flash, dt) || (purple && this.drawMidBoss(duel, flash, dt)) || this.drawLizard(duel, flash, dt)) return;

    const colors = foe.kind === 'boss' ? BOSS_COLORS : FOE_COLORS;
    const { crisis } = this.config;
    const wear = crisis.enabled ? crisisStage(foe.health / foe.maxHealth, crisis.foeWornBelow, crisis.foeBrokenBelow) : 0;
    const { lean, crouch, color } = this.look(foe, colors, wear);
    const place = posePlacer(this.sim.poseOf(foe.body), foe, lean, crouch);
    const g = this.foes;
    const { width: w, height: h, facing } = foe;
    const left = openingLeft(foe);
    const edge = left === null ? FOE_EDGE : OPEN_EDGE;
    const [ew, eh] = [w / 2 + edge, h / 2 + edge];
    g.fillStyle(left === null ? colors.edge : OPEN_COLOR);
    fillPolygon(g, [place(-ew, eh), place(ew, eh), place(ew, -eh), place(-ew, -eh)]);
    // 독은 1초에 POISON.hz번 초록으로, 불은 1초에 한 번 붉게 번쩍인다(view/burnMarks.ts, 2026-12-15 밤 연출 담당)
    const poisonOn = foe.poisoned > 0 && !foe.burning && color !== colors.warn && (this.time * POISON.hz) % 1 < POISON.share;
    const burnOn = this.burnFlash.has(duel) && color !== colors.warn;
    const fill = flash.left > 0 ? (flash.blocked ? colors.block : colors.hurt) : burnOn ? BURN_COLOR : poisonOn ? POISON.color : color;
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
    if (left !== null) drawOpenStars(g, place(0, -h / 2), this.time, left);
    // 보스의 그림을 끈 때에는 네모의 둘레를 통하는 무기의 색으로 두른다
    if (foe.weakness) {
      g.lineStyle(toPx(0.07), matchColor(this.config, foe.weakness), 1);
      strokeLine(g, [place(-ew, eh), place(ew, eh), place(ew, -eh), place(-ew, -eh), place(-ew, eh)]);
    }
    // 줄을 잡은 팔. 어깨에서 머리 위의 손까지 올린다
    if (foe.roped) {
      const half = ARM.thickness / 2;
      const [shoulder, hand] = [-h * 0.22, -h / 2 - ROPE.hand];
      g.fillStyle(colors.armor);
      fillPolygon(g, [place(-half, shoulder), place(half, shoulder), place(half, hand), place(-half, hand)]);
    }
    this.drawSpark(flash);
  }

  /**
   * 첫 전투 상대면 연출 담당의 중간보스 그림을 놓고 true를 낸다(view/midBossArt.ts, 2026-12-16). 움직이면 뛰는 그림, 멈추면 서 있는 그림이다.
   * 맞은 순간에는 밝아지고, 불과 독은 그 색으로 물들인다. 예고와 막힌 타와 빈틈은 다른 상대와 똑같이 알린다(overlay).
   * 그림을 아직 불러오지 못했으면 false를 낸다
   */
  private drawMidBoss(duel: Duel, flash: HitFlash, dt: number): boolean {
    const foe = duel.opponent;
    if (foe.kind !== 'opponent-1' || !MidBossFigure.ready(this.scene)) return false;
    const center = this.sim.poseOf(foe.body);
    let look = this.midBoss.get(duel);
    if (!look) {
      look = { figure: new MidBossFigure(this.scene, DEPTH.foe - 0.2), lastX: center.x };
      this.midBoss.set(duel, look);
    }
    const speed = dt > 0 ? (center.x - look.lastX) / dt : 0;
    look.lastX = center.x;
    const poisonOn = foe.poisoned > 0 && !foe.burning && (this.time * POISON.hz) % 1 < POISON.share;
    const hit = flash.left > 0 && !flash.blocked;
    const burn = this.burnFlash.has(duel) ? { color: BURN_TINT, add: false } : poisonOn ? { color: POISON.color, add: false } : null;
    const warn = this.look(foe, FOE_COLORS, 0).color === FOE_COLORS.warn;
    // 맞은 순간, 불, 독은 그림에 바로 입힌다. 막힌 타와 예고가 불과 독보다 먼저다
    const own = !hit && (flash.left > 0 || warn || burn === null);
    const tint = hit ? { color: 0x808080, add: true } : own ? null : burn;
    const cover = own && !foe.defeated ? this.overlay(duel, flash, FOE_COLORS, 0) : null;
    look.figure.draw(foe, center, speed, dt, tint, foe.defeated ? 0.6 : 1, cover, this.foes);
    this.drawSpark(flash);
    return true;
  }

  /**
   * 보스면 디자인 담당의 그림을 놓고 true를 낸다(view/naruView.ts). 발을 판정 상자의 밑변에, 몸 가운데(frames.naruCenterX)를 상자 가운데에
   * 두고 그림 높이를 상자의 키에 맞춘다. 예고의 깜빡임, 빈틈의 흐린 색, 맞은 순간의 하양은 그림 위에 옅게 덮어 선이 비치게 한다.
   * 상성이 있는 패턴 동안에는 통하는 무기의 색이 몸의 둘레를 두르고, 예고도 그 색으로 깜빡인다.
   */
  private drawNaru(duel: Duel, flash: HitFlash, dt: number): boolean {
    const foe = duel.opponent;
    const { frames } = this.config;
    if (foe.kind !== 'boss' || !frames.naruIdle || !this.scene.textures.exists(NARU_IDLE_KEY)) return false;
    let naru = this.naru.get(duel);
    if (!naru) {
      naru = new NaruPuppet(this.scene, DEPTH.foe);
      this.naru.set(duel, naru);
    }
    const { weakness } = foe;
    const theme = weakness && matchColor(this.config, weakness);
    const tint = this.overlay(duel, flash, BOSS_COLORS, naru.phaseSeconds - FALL_SECONDS);
    const pose = this.sim.poseOf(foe.body);
    // 가시는 첫 예고 동안 자라고, 그 뒤로는 다 자라 있다
    const grown = foe.phase === 'windup' && foe.strike === 0 ? smooth(foe.elapsed / Math.max(foe.windupSeconds, 1e-3)) : 1;
    const match = theme === null ? null : { color: theme, spikes: weakness === 'fire' ? grown : 0 };
    naru.update(foe, pose, dt, tint, frames.naruCenterX, ROPE.hand, this.foes, match);
    this.drawBlows(duel, pose, dt);
    const broken = this.breaks.get(duel);
    if (broken) drawBurst(this.foes, pose, broken.since, BREAK, broken.color);
    this.drawSpark(flash);
    return true;
  }

  /**
   * 첫 전투 상대면 연출 담당의 그림을 놓고 true를 낸다(view/foe1View.ts, 2026-12-16). 발을 판정 상자의 밑변에 두고 그림의 키를 상자의 키에 맞춘다.
   * 덮는 색의 뜻은 보스와 같고, 예고만 다른 상대처럼 주황으로 깜빡인다.
   */
  private drawLizard(duel: Duel, flash: HitFlash, dt: number): boolean {
    const foe = duel.opponent;
    if (foe.kind !== 'opponent-1') return false;
    let lizard = this.lizards.get(duel);
    if (!lizard) {
      if (!foe1Ready(this.scene)) return false;
      lizard = new Foe1Puppet(this.scene, DEPTH.foe);
      this.lizards.set(duel, lizard);
    }
    lizard.update(foe, this.sim.poseOf(foe.body), dt, this.overlay(duel, flash, FOE_COLORS, lizard.phaseSeconds - FALL_SECONDS), this.foes);
    this.drawSpark(flash);
    return true;
  }

  /**
   * 그림 위에 덮을 색. 맞은 순간(제대로 맞으면 하양, 막히면 회색), 예고, 불, 독, 빈틈, 쓰러짐의 차례로 먼저 걸리는 것 하나다.
   * 독은 1초에 POISON.hz번 초록으로, 불은 1초에 한 번 붉게 번쩍인다(view/burnMarks.ts, 2026-12-15 밤 연출 담당).
   * settled는 쓰러지는 몸짓이 끝난 뒤 지난 시간(초)이다.
   */
  private overlay(duel: Duel, flash: HitFlash, colors: typeof FOE_COLORS, settled: number): FigureTint | null {
    const foe = duel.opponent;
    if (flash.left > 0) return flash.blocked ? { color: flash.color ?? NARU_TINT.block.color, alpha: NARU_TINT.block.alpha } : NARU_TINT.hurt;
    const { color } = this.look(foe, colors, 0);
    if (color === colors.warn) {
      if (!foe.weakness) return { color: colors.warn, alpha: NARU_TINT.warn };
      const theme = matchColor(this.config, foe.weakness);
      return { color: foe.weakness === 'star' ? mix(theme, 0xffffff, NARU_TINT.match.star) : theme, alpha: NARU_TINT.match.alpha };
    }
    if (this.burnFlash.has(duel)) return { color: BURN_TINT, alpha: 0.55 };
    if (foe.poisoned > 0 && !foe.burning && (this.time * POISON.hz) % 1 < POISON.share) return { color: POISON.color, alpha: NARU_TINT.poison };
    if (color === colors.open) return NARU_TINT.open;
    if (color === colors.fallen) return { color: NARU_TINT.fallen.color, alpha: NARU_TINT.fallen.alpha * smooth(settled / NARU_TINT.fallenSeconds) };
    return null;
  }

  /** 짝이 있는 패턴 동안 체력바 위에 무너뜨리는 칸을 띄운다. 맞는 무기로 치면 차고, 토리가 맞으면 하얗게 깜빡이며 빈다 */
  private drawCracks(duel: Duel, at: Point, dt: number): void {
    const foe = duel.opponent;
    const meter = foe.crackMeter;
    const last = this.pips.get(duel) ?? { cracked: foe.cracked, mended: foe.mended, filled: 0, pop: 0, lost: 0, lostCount: 0 };
    last.pop = foe.cracked !== last.cracked ? 1 : Math.max(0, last.pop - dt / PIP_SECONDS);
    if (foe.mended !== last.mended) Object.assign(last, { lost: 1, lostCount: last.filled });
    else last.lost = Math.max(0, last.lost - dt / (PIP_SECONDS * 2));
    Object.assign(last, { cracked: foe.cracked, mended: foe.mended, filled: meter?.filled ?? last.filled });
    this.pips.set(duel, last);
    if (!meter || duel.phase !== 'fighting') return;
    drawPips(this.gauge, at.x, at.y - foe.height / 2, meter, matchColor(this.config, meter.weakness), last.pop, { count: last.lostCount, left: last.lost });
  }

  /** 보스가 몸으로 친 자국. 할퀴기는 앞에 세 줄, 꼬리 휩쓸기는 발밑의 낮은 고리다. 자국은 친 자리에 남는다 */
  private drawBlows(duel: Duel, pose: Point, dt: number): void {
    const foe = duel.opponent;
    const { attack } = foe;
    if (foe.phase === 'attack' && attack && (attack.kind === 'spin' || attack.group === 'bossClaw')) {
      this.blows.set(duel, {
        group: attack.group,
        strike: foe.strike,
        heavy: foe.strike === attack.strikes - 1,
        since: foe.elapsed,
        active: attack.activeSeconds,
        reach: foe.width / 2 + attack.reach,
        facing: foe.facing,
        at: { x: pose.x, y: pose.y },
      });
    }
    const blow = this.blows.get(duel);
    if (!blow) return;
    if (foe.phase !== 'attack' || foe.strike !== blow.strike) blow.since += dt;
    if (blow.group === 'bossClaw') drawClaw(this.foes, blow.at, blow.facing, blow.reach, blow.since, blow.strike, blow.heavy);
    else drawSpin(this.foes, { x: blow.at.x, y: blow.at.y + foe.height / 2 }, blow.facing, blow.reach, blow.since, blow.active);
  }

  /**
   * 맞는 무기에 패턴이 무너지거나 표창에 밧줄이 끊긴 순간을 찾는다. 둘레의 빛이 터지고(NaruPuppet.shatter) 그 무기의 색이 퍼진다(BREAK).
   * 다른 무기로 상하게 해 끊긴 밧줄에는 터뜨리지 않는다.
   */
  private watchBreak(duel: Duel, dt: number): void {
    const foe = duel.opponent;
    const last = this.breaks.get(duel) ?? { broke: null, weak: null, color: 0xffffff, since: Infinity };
    last.since += dt;
    const broke = foe.brokenBy !== last.broke ? foe.brokenBy : null;
    const fell = last.weak === 'star' && foe.phase === 'plunge' && foe.starCut ? ('star' as const) : null;
    const by = broke ?? fell;
    if (by) {
      last.color = matchColor(this.config, by);
      last.since = 0;
      this.naru.get(duel)?.shatter();
    }
    last.broke = foe.brokenBy;
    last.weak = foe.weakness;
    this.breaks.set(duel, last);
  }

  /** 보스를 쓰러뜨린 마지막 타의 빛. 가슴에서 고리와 빛줄기가 퍼진다 */
  private drawFinish(duel: Duel, realDt: number): void {
    const seconds = this.fallen.get(duel) ?? 0;
    this.fallen.set(duel, seconds + realDt);
    drawBurst(this.foes, this.sim.poseOf(duel.opponent.body), seconds, FINISH, FINISH.color);
  }

  /** 막히거나 빈틈에 제대로 맞은 자리에서 사방으로 튀는 짧은 불꽃 */
  private drawSpark(flash: HitFlash): void {
    const spark = flash.blocked ? BLOCK_SPARK : OPEN_SPARK;
    if (!flash.at || flash.since >= spark.seconds) return;
    const { lines, from, to, width } = spark;
    const { x, y } = flash.at;
    const t = flash.since / spark.seconds;
    const color = flash.color === null || !flash.blocked ? spark.color : mix(flash.color, 0xffffff, 0.45);
    const out = 1 - (1 - t) * (1 - t);
    const [near, far] = [from + (to - from) * out * 0.7, from + (to - from) * Math.min(1, out + 0.25)];
    this.foes.lineStyle(toPx(width * (1 - t * 0.6)), color, 1 - t);
    for (let i = 0; i < lines; i += 1) {
      const angle = (i / lines) * Math.PI * 2 + 0.4 * (i % 2);
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      this.foes.lineBetween(toPx(x + cos * near), toPx(y + sin * near), toPx(x + cos * far), toPx(y + sin * far));
    }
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
        return { lean: facing * POSE.attackLean * 0.3, crouch, color: foe.openSeconds !== null ? FOE_COLORS.open : FOE_COLORS.body };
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
   * 자를 구간이 없으면 꼬리 끝 위에 빈 고리만 띄운다. 잔상을 골라 돌아가는 회귀(sim/recall.ts)를 쓰면 쓰러진 뒤에 누를 키가 없으므로 띄우지 않는다.
   */
  private drawGauge(duel: Duel, dt: number): void {
    if (this.config.recall.enabled || (duel.phase !== 'downed' && duel.phase !== 'cut')) {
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
