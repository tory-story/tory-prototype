import type Phaser from 'phaser';
import { guardPaints } from '../art/guard';
import { CRITTER_CANVAS, critterPaints, spitPaints } from '../art/critter';
import type { GameConfig } from '../config/defaults';
import { MOVES } from '../config/moves';
import { isWeaponId } from '../config/weapons';
import type { WeaponId } from '../config/weapons';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Guard } from '../sim/guards';
import type { Box } from '../sim/opponent';
import type { Simulation } from '../sim/simulation';
import { groundWeapons } from '../sim/weapons';
import { AutoTail } from '../tori/controllers/autoTail';
import { critterCanvasCenter, GUARD_CANVAS, GUARD_FALL, guardCanvasCenter } from './guardCanvas';
import { HealthBars } from './healthBar';
import { PropSurface } from './propSurface';
import { ShurikenView } from './shurikenView';
import { ART_PX_PER_M, type ArtPiece, FLAME_ART, FLAME_STEP_SECONDS, matchColor, NOZZLE, WEAPON_ART } from './weaponArt';
import { BURN_TINT, BurnMarks } from './burnMarks';
import { WalkerFigure, walkerReady } from './walkerFigure';

/**
 * 경비 몬스터와 무기를 그린다(PLAN 10절 묶음 거). 디자인 담당의 그림이 올 때까지의 자리표시다.
 * 몬스터의 그림은 src/art/guard.ts가 도형 목록으로 만든다. 뒷다리로 선 큰 도마뱀이고, 예고하는 동안에는 입과 목도리를 벌려
 * 주황으로 깜빡이다가 달려들고, 밀친 뒤 쉬는 동안(꼬리가 들어가는 때)에는 머리를 떨구고 몸의 색이 바랜다. 목도리 방패(2026-12-15)도 같은 그림이다.
 * 돌진과 뛰어들기 몬스터는 팀원의 그림(view/walkerFigure.ts, 2026-12-16)으로 그린다. 그 그림을 껐을 때와 침 몬스터(2026-12-15)는 src/art/critter.ts가 그리고, 침 방울도 거기서 그린다. 몬스터는 걸어 다니므로
 * 시뮬레이션이 옮긴 자리(Guard.x, lift, facing)에 그린다.
 * 무기는 땅에 놓인 모습과 꼬리 끝에 단 모습을 같은 도형으로 그린다. 종류마다 모양과 색이 달라 글 없이 구분된다(무기의 이름은 화면에 띄우지 않는다).
 * 기획 담당의 그림이 있는 무기(스프레이 통, 표창, 2026-12-12)는 도형 대신 그 그림을 쓴다(view/weaponArt.ts).
 * 방을 다시 만들면 새로 만든다.
 */

/** 침 방울 캔버스의 한 변(m). 끌리는 꼬리와 둘레의 빛까지 들어간다. */
const SPIT_CANVAS = 1.2;

/** 가만히 서서 숨 쉬는 동안 1초에 다시 칠하는 번수. 예고, 밀치기, 맞은 번쩍임, 쓰러지는 동안은 프레임마다 칠한다. */
const IDLE_HZ = 20;
/**
 * 무기 도형. 길이는 꼬리 끝에서 앞으로 나간 거리(무기의 reach, 최소 min)이고 width는 가장 넓은 곳의 폭이다(m).
 * 땅에 놓이면 lift만큼 떠서 bob만큼 hz로 오르내리고, 주울 수 있으면 둘레에 고리를 띄운다.
 */
export const WEAPON_LOOK = { min: 0.14, width: 0.12, edge: 0x14110f, edgeWidth: 0.025, lift: 0.22, bob: 0.04, hz: 0.8, ring: 0.3, groundLength: 0.4 };
const DEPTH = { guard: 15, ground: 16, tip: 21 };
/**
 * 보스전에서 토리가 든 무기의 색을 알리는 빛. 꼬리 끝의 무기 뒤에 둘레로 갈수록 옅어지는 빛을 둔다. radius는 빛의 반지름(m),
 * alpha는 불투명도다. 보스의 지금 색과 같으면 match배로 커지고 숨 쉰다. 무기를 바꾸면 토리 둘레에 그 색의 고리가 seconds초 동안 from에서 to(m)까지 퍼진다.
 * 독니는 늘 지니므로 맞는 때에만 입에 빛(bite는 반지름)을 띄운다.
 */
const HELD = { key: 'held-glow', px: 64, radius: 0.34, bite: 0.24, alpha: 0.85, match: 1.5, hz: 2.4, from: 0.25, to: 0.85, seconds: 0.35 };
/**
 * 꼬리 끝 그림을 좌우로 뒤집는 문턱. 꼬리 끝 마디가 가로로 이만큼(방향의 가로 성분, 0~1) 넘게 반대쪽을 볼 때만 뒤집는다.
 * 꼬리가 거의 곧게 서는 동안 뒤집기가 프레임마다 오가지 않게 한다. 그림은 위아래가 늘 위로 서게 뒤집는다.
 */
const TIP_FLIP = 0.35;

export class GuardView {
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly scene: Phaser.Scene;
  private readonly bodies = new Map<Guard, PropSurface>();
  /** 그림으로 그리는 작은 몬스터(돌진과 뛰어들기) */
  private readonly walkers = new Map<Guard, WalkerFigure>();
  /** 지금 불빛이 붉게 번쩍이는 몬스터 */
  private readonly burning = new Set<Guard>();
  /** 몬스터마다 쓰러지기 전에 마지막으로 본 단계와 그 단계가 지나간 정도. 쓰러지는 그림이 그 자세에서 이어진다. */
  private readonly before = new Map<Guard, { phase: 'idle' | 'windup' | 'recover'; progress: number }>();
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly tip: Phaser.GameObjects.Graphics;
  /** 땅에 놓인 무기의 그림(종류마다 하나), 꼬리 끝에 단 무기의 그림, 노즐에서 나오는 불 그림 */
  private readonly groundArt = new Map<WeaponId, Phaser.GameObjects.Image>();
  private tipArt: Phaser.GameObjects.Image | null = null;
  private flameArt: Phaser.GameObjects.Image | null = null;
  /** 꼬리 끝 그림을 뒤집었는지(-1) */
  private tipMirror: 1 | -1 = 1;
  private time = 0;
  /** 보스전에서 든 무기와, 바꾼 뒤 지난 시간(초) */
  private held: { id: WeaponId | null; since: number } = { id: null, since: Infinity };
  private heldGlow: Phaser.GameObjects.Image | null = null;
  private biteGlow: Phaser.GameObjects.Image | null = null;
  /** 걷기 프레임 속 꼬리 끝(ToriView.frameTailTip). 프레임이 숨어 있으면 null을 돌려준다. */
  private readonly frameTip: () => { tip: Point; back: Point } | null;
  /** 날아가는 표창(덩굴을 끊는 무기, view/shurikenView.ts) */
  private readonly shots: ShurikenView;
  /** 경비 몬스터의 머리 위 체력바(PLAN 6.3) */
  private readonly bars: HealthBars;
  /** 날아가는 침 방울의 캔버스. 침의 수만큼 돌려 쓴다. */
  private readonly spits: PropSurface[] = [];
  /** 불에 타는 몬스터의 1초마다의 붉은 번쩍임과 떠오르는 숫자(view/burnMarks.ts) */
  private readonly burns: BurnMarks;

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig, frameTip: () => { tip: Point; back: Point } | null = () => null) {
    this.sim = sim;
    this.config = config;
    this.frameTip = frameTip;
    this.scene = scene;
    this.ground = scene.add.graphics().setDepth(DEPTH.ground);
    this.tip = scene.add.graphics().setDepth(DEPTH.tip);
    this.shots = new ShurikenView(scene, sim, config);
    this.bars = new HealthBars(scene);
    this.burns = new BurnMarks(scene);
  }

  update(dt: number): void {
    this.time += dt;
    for (const g of [this.ground, this.tip]) g.clear();
    for (const image of [...this.groundArt.values(), this.tipArt, this.flameArt, this.heldGlow, this.biteGlow]) image?.setVisible(false);
    this.sim.guards.list.forEach((guard, index) => this.drawGuard(guard, index, dt));
    this.drawSpits();
    this.burns.begin(dt);
    for (const guard of this.sim.guards.list) {
      const { left, right } = guard.box;
      const top = this.headTop(guard);
      const on = this.burns.mark(guard, guard.burning > 0 && guard.phase !== 'down', guard.health, (left + right) / 2, top - 0.2, dt);
      this.bodies.get(guard)?.tint(on ? BURN_TINT : null);
      if (on) this.burning.add(guard);
      else this.burning.delete(guard);
    }
    this.burns.end();
    // 처음 맞은 뒤부터 머리 위에 체력바가 뜬다. 한 번에 쓰러지는 몬스터(체력 1)에는 띄우지 않는다(PLAN 6.3).
    // 목도리 방패의 갑옷은 막대 대신 목도리에 가는 금으로 보인다(art/guard.ts).
    this.bars.begin();
    for (const guard of this.sim.guards.list) {
      if (guard.data.health <= 1 || guard.phase === 'down') continue;
      const { left, right } = guard.box;
      const top = this.headTop(guard);
      const small = guard.kind !== 'post' && guard.kind !== 'shield';
      this.bars.draw(guard.data.id, (left + right) / 2, top, guard.health / guard.data.health, dt, small ? 0.6 : undefined);
    }
    this.bars.end();
    this.drawGroundWeapons();
    this.drawHeld(dt);
    this.drawTipWeapon();
    this.shots.update();
  }

  destroy(): void {
    for (const g of [this.ground, this.tip]) g.destroy();
    this.shots.destroy();
    this.bars.destroy();
    this.burns.destroy();
    for (const image of [...this.groundArt.values(), this.tipArt, this.flameArt, this.heldGlow, this.biteGlow]) image?.destroy();
    this.groundArt.clear();
    for (const surface of this.bodies.values()) surface.destroy();
    this.bodies.clear();
    for (const walker of this.walkers.values()) walker.destroy();
    this.walkers.clear();
    this.burning.clear();
    for (const surface of this.spits) surface.destroy();
    this.spits.length = 0;
    this.before.clear();
  }

  // ---- 경비 몬스터 ----

  /** 그림으로 그리는 몬스터면 그림의 키(m), 아니면 null */
  private walkerHeight({ kind }: Guard): number | null {
    const { frames } = this.config;
    if (!frames.walkerArt || (kind !== 'charger' && kind !== 'leaper') || !walkerReady(this.scene)) return null;
    return kind === 'charger' ? frames.chargerHeight : frames.leaperHeight;
  }

  /** 머리 꼭대기의 높이(방 좌표, m). 새 그림은 맞는 범위보다 키가 커서, 체력바와 불의 숫자를 그림의 키 위에 띄운다 */
  private headTop(guard: Guard): number {
    return Math.min(guard.box.top, guard.data.y - guard.lift - (this.walkerHeight(guard) ?? 0));
  }

  /** 몬스터 하나. 단계가 지나간 정도와 번쩍임을 0~1로 바꿔 그림에 넘긴다. 쓰러지면 뒤로 넘어간 뒤 흐려져 사라진다. */
  private drawGuard(guard: Guard, index: number, dt: number): void {
    const { data, elapsed, kind } = guard;
    const { guard: values, look } = this.config;
    const critter = kind === 'charger' || kind === 'leaper' || kind === 'spitter';
    const walkerHeight = this.walkerHeight(guard);
    let surface = this.bodies.get(guard);
    if (!surface && walkerHeight === null) {
      surface = new PropSurface(this.scene, critter ? CRITTER_CANVAS.size : GUARD_CANVAS.size, DEPTH.guard);
      this.bodies.set(guard, surface);
    }
    const down = guard.phase === 'down';
    const fall = down ? Math.min(1, elapsed / GUARD_FALL.topple) : 0;
    const alpha = down ? 1 - Math.min(1, Math.max(0, (elapsed - GUARD_FALL.topple) / GUARD_FALL.fade)) : 1;
    const progress = guard.progress(this.config);
    const hurt = guard.flash / Math.max(values.flashSeconds, 1e-3);
    // 몬스터마다 숨 쉬는 박자가 어긋나게 한다
    const time = this.time + index * 1.7;
    const y = data.y - guard.lift;
    // 가만히 서서 숨만 쉬는 동안만 그림을 덜 자주 칠한다. 걷거나 밀려나는 동안에는 자리가 바뀌므로 프레임마다 칠한다
    const still = guard.phase === 'idle' && guard.pace === 0 && guard.flash <= 0 && guard.blocked <= 0;
    const stamp = (extra: string | number): string | null => (still ? `${guard.x}:${guard.facing}:${extra}:${Math.floor(this.time * IDLE_HZ)}` : down && fall >= 1 ? 'laid' : null);
    if (walkerHeight !== null && (kind === 'charger' || kind === 'leaper')) {
      surface?.hide();
      let walker = this.walkers.get(guard);
      if (!walker) {
        walker = new WalkerFigure(this.scene, DEPTH.guard);
        this.walkers.set(guard, walker);
      }
      walker.update(
        { kind, phase: guard.phase, progress, elapsed, stride: guard.stride, pace: guard.pace, time, fall },
        { x: guard.x, y, facing: guard.facing, height: walkerHeight, hurt, alpha, burn: this.burning.has(guard) ? BURN_TINT : null },
        this.config.frames.walkerCycle,
        dt,
      );
      return;
    }
    // 튜닝 패널에서 그림을 끄면 코드로 그린 몬스터로 돌아간다
    this.walkers.get(guard)?.destroy();
    this.walkers.delete(guard);
    if (!surface) return;
    if (critter) {
      surface.show(
        critterCanvasCenter({ x: guard.x, y, facing: guard.facing }),
        () =>
          critterPaints({
            kind,
            x: guard.x,
            y,
            height: data.height,
            facing: guard.facing,
            phase: guard.phase,
            progress,
            stride: guard.stride,
            pace: guard.pace,
            hurt,
            time,
            fall,
          }),
        look.detail,
        alpha,
        stamp(0),
      );
      return;
    }
    // 큰 몬스터의 그림은 달려드는 순간을 예고의 끝으로 그린다(제자리와 방패는 따로 달리지 않는다)
    const phase = guard.phase === 'attack' ? 'windup' : guard.phase;
    if (phase !== 'down') this.before.set(guard, { phase, progress });
    surface.show(
      guardCanvasCenter({ x: guard.x, y, height: data.height, facing: guard.facing }, fall),
      () =>
        guardPaints({
          x: guard.x,
          y,
          width: data.width,
          height: data.height,
          facing: guard.facing,
          phase,
          progress,
          hurt,
          blocked: guard.blocked / Math.max(values.blockFlashSeconds, 1e-3),
          time,
          fall,
          armored: guard.armored(this.config),
          from: this.before.get(guard),
          shield: kind === 'shield' ? guard.armor / Math.max(this.config.foeShield.armorPoints, 1) : undefined,
          stride: guard.stride,
          pace: guard.pace,
        }),
      look.detail,
      alpha,
      // 다 누운 뒤에는 흐려지기만 하고 그림은 그대로다
      stamp(guard.armor),
    );
  }

  /** 날아가는 침 방울. 크림색 덩이라 주황 예고나 초록 배경과 섞이지 않는다. 꼬리로 쳐서 터뜨릴 수 있다. */
  private drawSpits(): void {
    const spits = this.sim.guards.spits.filter((spit) => !spit.gone);
    const radius = this.config.foeSpit.spitRadius;
    spits.forEach((spit, i) => {
      this.spits[i] ??= new PropSurface(this.scene, SPIT_CANVAS, DEPTH.ground);
      this.spits[i].show({ x: spit.x, y: spit.y }, () => spitPaints(spit.x, spit.y, radius, spit.direction, spit.age), this.config.look.detail);
    });
    for (let i = spits.length; i < this.spits.length; i += 1) this.spits[i].hide();
  }

  // ---- 무기 ----

  /**
   * 땅에 놓인 무기. 꼬리 끝에 달 때와 같은 도형을 눕혀 띄우고, 주울 수 있으면 고리를 둘러 E를 누르면 된다는 것을 글 없이 알린다.
   * 보스전이 시작되며 위에서 떨어져 바닥에 놓이는 무기도 여기서 그린다(2026-12-15). 진행자에게 맡긴 무기는 view/receptionView.ts가 그린다.
   */
  private drawGroundWeapons(): void {
    const { sim, config } = this;
    const near = sim.nearWeapon;
    const g = this.ground;
    const shown = new Set<WeaponId>();
    for (const drop of sim.droppingWeapons) {
      if (!isWeaponId(drop.kind)) continue;
      const { color } = config[weaponGroup(drop.kind)];
      const landed = drop.progress >= 1;
      const bob = landed ? WEAPON_LOOK.bob * Math.sin(this.time * WEAPON_LOOK.hz * Math.PI * 2) : 0;
      const y = drop.y - WEAPON_LOOK.lift - bob;
      // 떨어지는 줄에 옅은 빛줄기를 남겨 위에서 내려온 것이 보이게 하고, 놓이면 집을 수 있다는 고리를 두른다
      if (!landed) {
        g.fillStyle(color, 0.18 * (1 - drop.progress));
        g.fillRect(toPx(drop.x - 0.04), toPx(y - 2.5), toPx(0.08), toPx(2.5));
      } else {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 4 * Math.PI);
        g.lineStyle(toPx(0.03), color, 0.5 + 0.4 * pulse);
        g.strokeCircle(toPx(drop.x), toPx(y), toPx(WEAPON_LOOK.ring * (1 + 0.08 * pulse)));
      }
      this.placeWeapon(drop.kind, drop.x, y, landed ? { x: 1, y: -0.12 } : { x: 0, y: -1 }, 1, shown);
    }
    for (const item of groundWeapons(sim.roomData, sim.state)) {
      const { color } = config[weaponGroup(item.kind)];
      const bob = WEAPON_LOOK.bob * Math.sin(this.time * WEAPON_LOOK.hz * Math.PI * 2);
      const y = item.y - WEAPON_LOOK.lift - bob;
      if (near && near.kind === item.kind) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 4 * Math.PI);
        g.lineStyle(toPx(0.03), color, 0.5 + 0.4 * pulse);
        g.strokeCircle(toPx(item.x), toPx(y), toPx(WEAPON_LOOK.ring * (1 + 0.08 * pulse)));
      }
      this.placeWeapon(item.kind, item.x, y, { x: 1, y: -0.12 }, 1, shown);
    }
    for (const [kind, image] of this.groundArt) if (!shown.has(kind)) image.setVisible(false);
  }

  /** 무기 하나를 (x, y)(m, 그림의 가운데)에 그린다. 그림이 있으면 세워 띄우고, 없으면 direction 쪽으로 도형을 그린다. */
  private placeWeapon(kind: WeaponId, x: number, y: number, direction: Point, alpha: number, shown: Set<WeaponId>): void {
    const { color } = this.config[weaponGroup(kind)];
    const art = this.artOf(kind);
    if (!art || shown.has(kind)) {
      const half = WEAPON_LOOK.groundLength / 2;
      drawWeapon(this.ground, kind, { x: x - direction.x * half, y: y - direction.y * half }, direction, WEAPON_LOOK.groundLength, color, alpha);
      return;
    }
    let image = this.groundArt.get(kind);
    if (!image) {
      image = this.scene.add.image(0, 0, art.key).setDepth(DEPTH.ground);
      this.groundArt.set(kind, image);
    }
    placeArt(image, art, { x: toPx(x), y: toPx(y) }, 0, 1, { x: art.width / 2, y: art.height / 2 });
    image.setAlpha(alpha).setVisible(true);
    shown.add(kind);
  }

  /** 무기의 그림. 그림이 없는 무기이거나, 설정에서 껐거나, 아직 불러오지 못했으면 null이다. */
  private artOf(kind: WeaponId): ArtPiece | null {
    const art = WEAPON_ART[kind];
    return art && this.config.frames.weaponArt && this.scene.textures.exists(art.key) ? art : null;
  }

  /** 보스전 동안 꼬리에 든 무기의 색을 꼬리 끝에 비추고, 지금 보스의 패턴에 독니가 맞으면 입에도 비춘다 */
  private drawHeld(dt: number): void {
    const { sim, config, held } = this;
    const boss = config.bossMatch.enabled ? sim.duels.find(({ phase, opponent }) => phase === 'fighting' && opponent.kind === 'boss') : undefined;
    const { weapon } = sim.tori;
    const id = boss ? weapon.id : null;
    held.since = id !== held.id && id !== null ? 0 : held.since + dt;
    held.id = id;
    if (!boss) return;
    const { weakness } = boss.opponent;
    const { torso, head, tail } = sim.toriLook();
    const beat = HELD.match * (1 + 0.14 * Math.sin(this.time * HELD.hz * Math.PI * 2));
    // 무기 그림과 토리의 머리(토리 그림 20) 뒤에서 번진다
    if (weakness === 'fang' && sim.canBite) {
      this.biteGlow ??= this.scene.add.image(0, 0, glowTexture(this.scene)).setDepth(DEPTH.ground);
      this.biteGlow
        .setPosition(toPx(head.x + sim.tori.facing * 0.12), toPx(head.y))
        .setScale((toPx(HELD.bite) * 2 * beat) / HELD.px)
        .setTint(matchColor(config, weakness))
        .setAlpha(HELD.alpha)
        .setVisible(true);
    }
    if (id === null) return;
    const fits = weakness !== null && matchColor(config, weakness) === weapon.color;
    const at = this.frameTip()?.tip ?? tail[tail.length - 1] ?? torso;
    this.heldGlow ??= this.scene.add.image(0, 0, glowTexture(this.scene)).setDepth(DEPTH.ground);
    this.heldGlow
      .setPosition(toPx(at.x), toPx(at.y))
      .setScale((toPx(HELD.radius) * 2 * (fits ? beat : 1)) / HELD.px)
      .setTint(weapon.color)
      .setAlpha(HELD.alpha)
      .setVisible(true);
    const t = held.since / HELD.seconds;
    if (t < 1) this.tip.lineStyle(toPx(0.06 * (1 - t) + 0.01), weapon.color, 1 - t).strokeCircle(toPx(torso.x), toPx(torso.y), toPx(HELD.from + (HELD.to - HELD.from) * (1 - (1 - t) ** 3)));
  }

  /**
   * 꼬리 끝에 단 무기. 꼬리 끝 마디의 방향으로 무기의 닿는 거리만큼 뻗는다(판정과 같은 길이, sim/strike.ts).
   * 독니로 무는 동안에도 꼬리에 단 무기는 그대로 보인다. 맞은 토리가 깜빡이는 동안 무기도 함께 옅어진다(sim/hurt.ts).
   */
  private drawTipWeapon(): void {
    const alpha = this.sim.hurtLook?.alpha ?? 1;
    const { weapon } = this.sim.tori;
    if (!weapon.id || this.sim.tori.tail.links.length === 0) return;
    // 표창을 날린 동안에는 꼬리 끝이 비어 있다(설정의 weaponCutter.starHidesTip)
    if (weapon.id === 'cutter' && this.config.weaponCutter.starHidesTip && this.sim.shurikens.flying) return;
    // 걷기 프레임이 보이는 동안에는 그림 속 꼬리 끝에 단다. 계산한 꼬리는 그때 숨어 있고 그림의 꼬리와 자리가 다르다
    const tail = this.sim.toriLook().tail;
    const framed = this.frameTip();
    const tip = framed?.tip ?? tail[tail.length - 1];
    const before = framed?.back ?? tail[tail.length - 2] ?? tip;
    const direction = { x: tip.x - before.x, y: tip.y - before.y };
    const art = this.artOf(weapon.id);
    if (!art) {
      drawWeapon(this.tip, weapon.id, tip, direction, Math.max(weapon.reach, WEAPON_LOOK.min), weapon.color, alpha);
      return;
    }
    // 그림의 오른쪽을 꼬리 끝 마디의 방향으로 돌리고, 위아래가 뒤집히지 않게 좌우로 뒤집는다
    let angle = Math.atan2(direction.y, direction.x);
    const across = direction.x / (Math.hypot(direction.x, direction.y) || 1);
    if (Math.abs(across) > TIP_FLIP) this.tipMirror = across < 0 ? -1 : 1;
    // 불을 뿜는 동안에는 통을 칠 쪽으로 눕혀 노즐이 앞을 보게 한다. 불은 칠 쪽으로 곧게 뻗는다(sim/flame.ts)
    // 지난 자리로 되감는 동안에는 토리만 움직여, 멈춘 세상에 남은 불이 꼬리 끝까지 길게 늘어난다(sim/recall.ts). 그동안 감춘다
    const spray = weapon.id === 'heavy' && this.sim.recall.phase !== 'returning' ? this.sim.spray : null;
    const side = spray ? (spray.left + spray.right) / 2 - this.sim.tori.position.x : 0;
    if (spray) {
      angle = side < 0 ? Math.PI : 0;
      this.tipMirror = side < 0 ? -1 : 1;
    }
    this.tipArt ??= this.scene.add.image(0, 0, art.key).setDepth(DEPTH.tip);
    const at = { x: toPx(tip.x), y: toPx(tip.y) };
    placeArt(this.tipArt, art, at, angle - (art.aim ?? 0) * this.tipMirror, this.tipMirror);
    this.tipArt.setAlpha(alpha);
    if (spray) this.drawFlame(art, at, angle, spray);
  }

  /**
   * 근접 강타 무기(스프레이)로 불을 뿜는 동안 노즐에서 나오는 불(2026-12-12). 뿜기 시작하면 불 그림 세 장을 FLAME_STEP_SECONDS마다 넘기고,
   * 마지막 장을 뿜기가 끝날 때까지 둔다. 그림은 노즐 끝에서 불이 닿는 사각형(Simulation.spray)의 먼 끝까지 늘이고, 굵기는 사각형의 위아래에 맞춘다.
   * 맞는 자리가 보이는 불과 같다. 그림 속 노즐이 사각형의 가까운 끝과 어긋나면(꼬리를 잘라 그림 속 꼬리 끝이 옮겨졌을 때) 노즐에서 먼 끝으로 비스듬히 뻗는다.
   */
  private drawFlame(art: ArtPiece, at: { x: number; y: number }, angle: number, spray: Box): void {
    const { controller } = this.sim;
    const playing = controller instanceof AutoTail ? controller.playing : null;
    const move = playing ? MOVES[playing.name] : null;
    if (!playing || !move) return;
    const frame = FLAME_ART[Math.min(FLAME_ART.length - 1, Math.max(0, Math.floor((playing.elapsed - move.strike[0]) / FLAME_STEP_SECONDS)))];
    if (!this.scene.textures.exists(frame.key)) return;
    // 통 그림 속 노즐 끝의 자리를 통과 같이 돌리고 뒤집어 화면의 자리로 옮긴다
    const scale = toPx(1) / ART_PX_PER_M;
    const along = (NOZZLE.x - art.hold.x) * scale;
    const across = (NOZZLE.y - art.hold.y) * scale * this.tipMirror;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const nozzle = { x: at.x + along * cos - across * sin, y: at.y + along * sin + across * cos };
    const toward = this.tipMirror;
    const end = { x: toPx(toward > 0 ? spray.right : spray.left), y: toPx((spray.top + spray.bottom) / 2) };
    const length = Math.hypot(end.x - nozzle.x, end.y - nozzle.y);
    if (length < 1) return;
    this.flameArt ??= this.scene.add.image(0, 0, frame.key).setDepth(DEPTH.tip);
    if (this.flameArt.texture.key !== frame.key) this.flameArt.setTexture(frame.key);
    // 그림의 붙이는 자리(왼쪽 끝)에서 오른쪽 끝까지를 불의 길이로, 그림의 높이를 불의 굵기로 늘인다
    this.flameArt
      .setOrigin(frame.hold.x / frame.width, 0.5)
      .setPosition(nozzle.x, nozzle.y)
      .setRotation(Math.atan2(end.y - nozzle.y, end.x - nozzle.x))
      .setScale(length / (frame.width - frame.hold.x), (toPx(spray.bottom - spray.top) / frame.height) * toward)
      .setVisible(true);
  }
}

/** 가운데가 밝고 둘레로 갈수록 옅어지는 흰 빛의 그림. 처음 쓸 때 한 번 만든다 */
export function glowTexture(scene: Phaser.Scene): string {
  if (scene.textures.exists(HELD.key)) return HELD.key;
  const texture = scene.textures.createCanvas(HELD.key, HELD.px, HELD.px);
  const context = texture?.getContext();
  if (!texture || !context) return HELD.key;
  const half = HELD.px / 2;
  const light = context.createRadialGradient(half, half, 0, half, half, half);
  for (const [at, alpha] of [[0, 1], [0.35, 0.72], [0.7, 0.22], [1, 0]] as const) light.addColorStop(at, `rgba(255,255,255,${alpha})`);
  context.fillStyle = light;
  context.fillRect(0, 0, HELD.px, HELD.px);
  texture.refresh();
  return HELD.key;
}

/**
 * 그림 한 장을 at(화면 px)에 놓는다. hold(그림 px, 없으면 그림의 붙이는 자리)가 at에 오고, 그림의 오른쪽이 angle 쪽을 본다.
 * mirror가 -1이면 hold를 지나는 가로축으로 뒤집는다(setFlipY는 그림 가운데를 축으로 뒤집어 hold가 옮겨진다).
 */
function placeArt(image: Phaser.GameObjects.Image, art: ArtPiece, at: { x: number; y: number }, angle: number, mirror: 1 | -1, hold: Point = art.hold): void {
  const scale = toPx(1) / ART_PX_PER_M;
  if (image.texture.key !== art.key) image.setTexture(art.key);
  image
    .setOrigin(hold.x / art.width, hold.y / art.height)
    .setPosition(at.x, at.y)
    .setRotation(angle)
    .setScale(scale, scale * mirror)
    .setVisible(true);
}

export function weaponGroup(kind: WeaponId): 'weaponHidden' | 'weaponHeavy' | 'weaponQuick' | 'weaponCutter' {
  return ({ hidden: 'weaponHidden', heavy: 'weaponHeavy', quick: 'weaponQuick', cutter: 'weaponCutter' } as const)[kind];
}

/**
 * 무기 도형 하나. from에서 direction 쪽으로 length만큼 뻗는다. 숨은 무기는 마름모 날, 근접 강타 무기는 넓은 도끼날,
 * 빠른 무기는 가는 침, 덩굴을 끊는 무기는 벌어진 가위 날 둘이다.
 */
export function drawWeapon(g: Phaser.GameObjects.Graphics, kind: WeaponId, from: Point, direction: Point, length: number, color: number, alpha = 1): void {
  const size = Math.hypot(direction.x, direction.y) || 1;
  const [ux, uy] = [direction.x / size, direction.y / size];
  const at = (along: number, side: number): Point => ({ x: toPx(from.x + ux * along - uy * side), y: toPx(from.y + uy * along + ux * side) });
  const w = WEAPON_LOOK.width;
  const shapes: Point[][] = {
    hidden: [[at(0, 0), at(length * 0.45, w * 0.55), at(length, 0), at(length * 0.45, -w * 0.55)]],
    heavy: [[at(0, w * 0.2), at(length * 0.35, w * 0.25), at(length, w * 0.75), at(length, -w * 0.75), at(length * 0.35, -w * 0.25), at(0, -w * 0.2)]],
    quick: [[at(0, w * 0.2), at(length * 0.25, w * 0.28), at(length, 0), at(length * 0.25, -w * 0.28), at(0, -w * 0.2)]],
    cutter: [
      [at(0, 0.02), at(length, w * 0.65), at(length * 0.85, w * 0.15)],
      [at(0, -0.02), at(length, -w * 0.65), at(length * 0.85, -w * 0.15)],
    ],
  }[kind];
  g.lineStyle(toPx(WEAPON_LOOK.edgeWidth), WEAPON_LOOK.edge, alpha);
  for (const shape of shapes) {
    g.fillStyle(color, alpha);
    fillPolygon(g, shape);
    strokePolygon(g, shape);
  }
  // 꼬리 끝에 묶은 매듭
  const knot = at(0, 0);
  g.fillStyle(WEAPON_LOOK.edge, alpha).fillCircle(knot.x, knot.y, toPx(0.035));
}

function fillPolygon(g: Phaser.GameObjects.Graphics, points: readonly Point[]): void {
  tracePath(g, points);
  g.fillPath();
}

function strokePolygon(g: Phaser.GameObjects.Graphics, points: readonly Point[]): void {
  tracePath(g, points);
  g.strokePath();
}

function tracePath(g: Phaser.GameObjects.Graphics, points: readonly Point[]): void {
  g.beginPath();
  points.forEach(({ x, y }, i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
  g.closePath();
}
