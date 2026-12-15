import Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Opponent } from '../sim/opponent';
import { drawSpikes } from './bossMatchView';
import type { Spike } from './bossMatchView';
import { mix } from './hazardView';
import { makeNaruAura, NARU_AURA, NARU_IDLE_KEY, NARU_IDLE_SIZE } from './naruArt';
import { bendPoint, createNaruMesh, PoseFollower, poseTarget } from './naruPose';
import type { NaruPose } from './naruPose';
import { FLAME_ART } from './weaponArt';

/** 그림에서 딴 앞발의 색과 테두리 색. 매달린 동안 줄을 잡은 팔을 같은 색으로 그린다 */
const LIMB = { body: 0x57c8d3, edge: 0x1b5a80, width: 0.17, line: 0.035 };
/** 굳은 동안 머리 위를 도는 별. radius는 별의 크기, round와 flat은 도는 길의 가로와 세로 반지름(m)이다 */
const STARS = { count: 3, hz: 0.8, radius: 0.085, round: 0.34, flat: 0.09, above: 0.16, color: 0xffe98a, edge: 0x2a2418 };
/**
 * 불에 약한 패턴 동안 몸 둘레에 돋는 가시. 그림의 윤곽에서 딴 뿌리의 자리(px)와 뻗는 각도(rad), 길이(px)다. 발밑에는 두지 않는다.
 * 길이는 토리를 찌르는 자리(bossMatch.thornReach 0.35m, 그림에서 약 100px)에 맞췄다
 */
const SPIKES: readonly (readonly [number, number, number, number])[] = [
  [465, 5, -1.01, 92], [521, 41, -0.5, 104], [536, 105, 0.15, 92], [480, 175, 0.35, 70], [473, 245, 0.1, 96], [460, 320, 0.05, 82], [482, 385, 0.12, 74],
  [3, 382, -2.75, 80], [61, 349, -1.95, 96], [128, 339, -1.7, 78], [197, 333, -1.78, 100], [260, 314, -2.0, 84], [312, 278, -2.5, 104], [339, 218, -2.9, 84],
  [330, 130, 2.9, 78], [279, 43, -2.8, 100], [339, 21, -1.85, 84], [404, 15, -1.5, 106],
];
/** 가시 뿌리 너비의 절반(m)과, 무너질 때 사방으로 튀는 거리(m)와 시간(초) */
const SPIKE = { half: 0.055, inset: 14, fly: 0.75, seconds: 0.38 };
/**
 * 근접 강타 무기의 불에 타는 동안 몸에 붙는 작은 불꽃의 자리(그림 px)와 크기. 불 그림(view/weaponArt.ts)을 세워 1초에 hz번 바꿔 일렁이게 한다.
 * 몸 전체를 붉게 번쩍이면 불에 약한 패턴의 빨강과 헷갈려서 불꽃으로 그린다
 */
const FLAMES = { at: [[340, 240, 1], [252, 330, 0.85], [140, 350, 0.7], [395, 30, 0.95], [466, 300, 0.8]], scale: 0.42, hz: 9, lean: 0.16 } as const;
/** 둘레의 빛이 켜지고 꺼지는 시간(초), 숨 쉬는 빠르기(1초에 몇 번), 막힌 타에 부푸는 비율과 시간(초) */
const GLOW = { on: 0.1, off: 0.22, hz: 1.6, swell: 0.07, swellSeconds: 0.22 };
/** 몸을 뒤집는 빠르기(1초에 몇 배로 다가가는지). 종이를 넘기듯 0.1초 안에 돌아선다 */
const FLIP_RATE = 24;
/** 꼬리 휩쓸기 동안 몸이 도는 바퀴 수. 그림 한 장이라 좌우로 얇아졌다 뒤집히며 도는 것으로 보인다 */
const SPIN_TURNS = 1;

/** 색을 덮는 그물. Phaser 4.2.1의 타입 파일에는 Mesh2D의 색 함수가 빠져 있다(src/gameobjects/mesh2d/Mesh2D.js에는 있다) */
type TintedMesh = Phaser.GameObjects.Mesh2D & { setTint(color: number): TintedMesh; setTintMode(mode: number): TintedMesh };

/** 몸에 덮는 색. 예고의 주황, 빈틈의 흐린 색, 맞은 순간의 하양이다 */
export interface NaruTint {
  color: number;
  alpha: number;
}

/** 지금 패턴의 상성. color는 통하는 무기의 색, spikes는 가시가 돋은 정도(0~1, 불에 약한 패턴만)다 */
export interface NaruMatch {
  color: number;
  spikes: number;
}

/**
 * 보스(나루)의 몸. 디자인 담당의 그림 한 장을 그물에 입혀 모든 단계에서 그 그림이 움직이게 한다(view/naruPose.ts, 2026-12-15).
 * 맞는 자리(sim/opponent.ts)와는 상관없이 보이는 모습만 바꾼다.
 */
export class NaruPuppet {
  private readonly body: Phaser.GameObjects.Mesh2D;
  private readonly cover: TintedMesh;
  private readonly arm: Phaser.GameObjects.Graphics;
  /** 몸 둘레의 빛. 번지는 빛과 또렷한 띠다(view/naruArt.ts의 NARU_AURA). 몸과 함께 휜다 */
  private readonly glow: TintedMesh;
  private readonly rim: TintedMesh;
  private readonly thorns: Phaser.GameObjects.Graphics;
  private readonly flames: Phaser.GameObjects.Image[];
  private readonly aura = createNaruMesh(NARU_IDLE_SIZE.width + NARU_AURA.pad * 2, NARU_IDLE_SIZE.height + NARU_AURA.pad * 2, 14, 12);
  /** 마지막으로 켜진 상성의 색과 가시, 빛이 켜진 정도(0~1), 막힌 타에 부푼 남은 시간(초), 무너진 뒤 지난 시간(초) */
  private lit = { color: 0xffffff, spikes: 0, on: 0, swell: 0, broken: Infinity };
  private readonly mesh = createNaruMesh(NARU_IDLE_SIZE.width, NARU_IDLE_SIZE.height);
  private readonly follower = new PoseFollower();
  private time = 0;
  /** 지금 단계와, 이 단계에 들어선 뒤 지난 시간(초). 쓰러진 상대는 스스로 시간을 세지 않아 여기서 센다 */
  private phase: Opponent['phase'] | null = null;
  phaseSeconds = 0;
  private flip: number | null = null;
  private last: Point | null = null;
  private speed = { x: 0, y: 0 };
  /** 이번 프레임의 몸의 자리. place가 그림의 점을 화면 자리로 옮길 때 쓴다 */
  private frame = { feet: { x: 0, y: 0 }, scale: 1, centerX: 0, handUp: 0, spin: 1 };

  constructor(scene: Phaser.Scene, depth: number) {
    const { vertices, indices } = this.mesh;
    const make = (order: number): Phaser.GameObjects.Mesh2D => {
      // 색을 덮는 그물은 몸과 같은 점을 쓴다
      const mesh = scene.add.mesh2d(0, 0, NARU_IDLE_KEY, vertices, indices).setDepth(depth - order);
      mesh.indicesOrdered = indices;
      mesh.useOrderedIndices = true;
      return mesh;
    };
    makeNaruAura(scene);
    const around = (key: string, order: number): TintedMesh => {
      const mesh = scene.add.mesh2d(0, 0, key, this.aura.vertices, this.aura.indices).setDepth(depth - order) as TintedMesh;
      mesh.indicesOrdered = this.aura.indices;
      mesh.useOrderedIndices = true;
      return mesh.setTintMode(Phaser.TintModes.FILL).setVisible(false) as TintedMesh;
    };
    this.glow = around(NARU_AURA.glowKey, 0.6);
    this.rim = around(NARU_AURA.rimKey, 0.5);
    this.thorns = scene.add.graphics().setDepth(depth - 0.4);
    const fire = FLAME_ART[0];
    this.flames = scene.textures.exists(fire.key)
      ? FLAMES.at.map(() => scene.add.image(0, 0, fire.key).setOrigin(fire.hold.x / fire.width, 0.5).setDepth(depth - 0.05).setVisible(false))
      : [];
    this.arm = scene.add.graphics().setDepth(depth - 0.3);
    this.body = make(0.2);
    this.cover = (make(0.1) as TintedMesh).setTintMode(Phaser.TintModes.FILL);
  }

  destroy(): void {
    for (const object of [this.body, this.cover, this.arm, this.glow, this.rim, this.thorns, ...this.flames]) object.destroy();
  }

  /**
   * 한 프레임을 그린다. pose는 몸 가운데의 자리(m), centerX는 그림에서 몸 가운데의 x(px)다.
   * front에는 몸 앞에 오는 것(굳은 동안의 별)을 그린다. match는 지금 패턴의 상성이고, 짝이 없는 패턴이면 null이다.
   */
  update(
    foe: Opponent,
    pose: Point,
    dt: number,
    tint: NaruTint | null,
    centerX: number,
    handUp: number,
    front: Phaser.GameObjects.Graphics,
    match: NaruMatch | null,
  ): void {
    this.time += dt;
    this.phaseSeconds = this.phase === foe.phase ? this.phaseSeconds + dt : 0;
    this.phase = foe.phase;
    if (dt > 0) {
      const last = this.last ?? pose;
      const ease = 1 - Math.exp(-dt * 14);
      this.speed.x += ((pose.x - last.x) / dt - this.speed.x) * ease;
      this.speed.y += ((pose.y - last.y) / dt - this.speed.y) * ease;
      this.last = { x: pose.x, y: pose.y };
    }
    this.flip = this.flip === null ? foe.facing : this.flip + (foe.facing - this.flip) * (1 - Math.exp(-dt * FLIP_RATE));
    const target = poseTarget({
      // 결투장의 기계를 부르는 동안에는 서서 고개를 들고 운다(sim/arenaDevices.ts)
      phase: foe.calling && foe.phase === 'measure' ? 'roar' : foe.phase,
      elapsed: foe.defeated ? this.phaseSeconds : foe.elapsed,
      attack: foe.attack?.group ?? null,
      windupSeconds: foe.windupSeconds,
      strike: foe.strike,
      speed: this.speed.x * foe.facing,
      rise: -this.speed.y,
      dropping: foe.dropWarning !== null,
      time: this.time,
    });
    this.follower.step(target, dt, foe.phase === 'attack' || foe.phase === 'stagger' || foe.phase === 'plunge' || foe.defeated);
    const bent = this.follower.pose;
    this.frame = {
      feet: { x: pose.x, y: pose.y + foe.height / 2 },
      scale: foe.height / NARU_IDLE_SIZE.height,
      centerX,
      handUp: foe.roped ? foe.height + handUp : 0,
      spin: foe.phase === 'attack' && foe.attack?.kind === 'spin' ? spinScale(foe.elapsed / Math.max(foe.attack.activeSeconds, 1e-3)) : 1,
    };
    const { vertices, rest } = this.mesh;
    rest.forEach(({ x, y }, i) => {
      const at = this.place(x, y, bent);
      vertices[i * 4] = toPx(at.x);
      vertices[i * 4 + 1] = toPx(at.y);
    });
    this.cover.setVisible(tint !== null);
    if (tint) this.cover.setTint(tint.color).setAlpha(tint.alpha);
    this.drawMatch(match, dt, bent);
    this.drawFlames(foe.burning && foe.poisoned > 0 && !foe.defeated, bent);
    this.drawArm(foe, bent);
    if (foe.phase === 'stunned' || foe.phase === 'grounded') this.drawStars(front, bent);
  }

  /** 그림의 점(px)이 화면에서 놓이는 자리(m). 매달렸으면 줄을 잡은 손을, 아니면 발을 가운데로 돈다 */
  private place(x: number, y: number, pose: NaruPose): Point {
    const { feet, scale, centerX, handUp, spin } = this.frame;
    const flip = (this.flip ?? 1) * spin;
    const bent = bendPoint(x, y, pose, { ...NARU_IDLE_SIZE, centerX });
    const dx = bent.x * scale * flip;
    const dy = bent.y * scale + handUp;
    const angle = pose.turn * flip;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return { x: feet.x + dx * cos - dy * sin, y: feet.y - handUp + dx * sin + dy * cos };
  }

  /** 불에 타는 동안 몸에 붙은 불꽃. 불 그림을 위로 세우고, 자리마다 차례를 어긋나게 바꾼다 */
  private drawFlames(burning: boolean, pose: NaruPose): void {
    this.flames.forEach((image, i) => {
      image.setVisible(burning);
      if (!burning) return;
      const [x, y, size] = FLAMES.at[i];
      const at = this.place(x, y, pose);
      const frame = FLAME_ART[(Math.floor(this.time * FLAMES.hz) + i) % 2];
      if (image.texture.key !== frame.key) image.setTexture(frame.key).setOrigin(frame.hold.x / frame.width, 0.5);
      const flicker = 1 + 0.14 * Math.sin(this.time * 21 + i * 2.3);
      image
        .setPosition(toPx(at.x), toPx(at.y))
        .setRotation(-Math.PI / 2 + FLAMES.lean * Math.sin(this.time * 7 + i * 1.9))
        .setScale((FLAMES.scale * size * flicker * FLAME_ART[1].width) / frame.width, FLAMES.scale * size);
    });
  }

  /** 맞지 않는 무기가 막혔다. 둘레의 빛이 한 번 부풀어 이 색이 막았다는 것을 보인다 */
  swell(): void {
    this.lit.swell = GLOW.swellSeconds;
  }

  /** 맞는 무기에 무너졌다. 둘레의 빛이 커지며 사라지고 가시가 사방으로 튄다 */
  shatter(): void {
    this.lit.broken = 0;
  }

  /** 몸 둘레에 통하는 무기의 색을 두른다. 불에 약한 패턴이면 닿으면 찔리는 가시도 그 색으로 돋는다 */
  private drawMatch(match: NaruMatch | null, dt: number, pose: NaruPose): void {
    const { lit } = this;
    if (match) {
      Object.assign(lit, { color: match.color, spikes: match.spikes, broken: Infinity });
      lit.on = Math.min(1, lit.on + dt / GLOW.on);
    } else if (lit.broken === Infinity) lit.on = Math.max(0, lit.on - dt / GLOW.off);
    lit.swell = Math.max(0, lit.swell - dt);
    const burst = Math.min(1, lit.broken / SPIKE.seconds);
    if (lit.broken < Infinity) {
      lit.broken += dt;
      if (burst >= 1) lit.on = 0;
    }
    const shown = lit.broken < Infinity ? 1 - burst : lit.on;
    this.thorns.clear();
    for (const mesh of [this.glow, this.rim]) mesh.setVisible(shown > 0.01);
    if (shown <= 0.01) return;

    const { pad } = NARU_AURA;
    const { vertices, rest } = this.aura;
    // 막힌 타에는 한 번 부풀고, 무너지면 커지며 흐려진다. 몸 가운데에서 커지게 그림의 자리에서 늘인다
    const bump = lit.swell / GLOW.swellSeconds;
    const size = 1 + GLOW.swell * bump + 0.45 * (lit.broken < Infinity ? burst : 0);
    const middle = { x: NARU_IDLE_SIZE.width * 0.66, y: NARU_IDLE_SIZE.height * 0.5 };
    rest.forEach(({ x, y }, i) => {
      const at = this.place(middle.x + (x - pad - middle.x) * size, middle.y + (y - pad - middle.y) * size, pose);
      vertices[i * 4] = toPx(at.x);
      vertices[i * 4 + 1] = toPx(at.y);
    });
    const breath = 0.82 + 0.18 * Math.sin(this.time * GLOW.hz * Math.PI * 2);
    const color = mix(lit.color, 0xffffff, 0.55 * bump);
    this.glow.setTint(color).setAlpha(shown * breath);
    this.rim.setTint(color).setAlpha(shown);
    if (lit.spikes <= 0) return;
    const grown = lit.spikes * (lit.broken < Infinity ? 1 : lit.on);
    const spikes = SPIKES.map(([x, y, angle, length], i): Spike => {
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const reach = length * grown * (1 + 0.05 * Math.sin(this.time * 11 + i * 2.1));
      const root = this.place(x - cos * SPIKE.inset, y - sin * SPIKE.inset, pose);
      const tip = this.place(x + cos * reach, y + sin * reach, pose);
      const far = Math.hypot(tip.x - root.x, tip.y - root.y) || 1;
      const [fx, fy] = [((tip.x - root.x) / far) * SPIKE.fly * burst, ((tip.y - root.y) / far) * SPIKE.fly * burst];
      const moved = lit.broken < Infinity ? { x: fx, y: fy } : { x: 0, y: 0 };
      return { root: { x: root.x + moved.x, y: root.y + moved.y }, tip: { x: tip.x + moved.x, y: tip.y + moved.y }, half: SPIKE.half * (0.5 + 0.5 * grown) };
    });
    drawSpikes(this.thorns, spikes, color, lit.broken < Infinity ? 1 - burst * burst : 1);
  }

  /** 줄을 잡고 머리 위로 올린 팔. 머리 뒤에서 나와 손에서 끝난다 */
  private drawArm(foe: Opponent, pose: NaruPose): void {
    this.arm.clear();
    if (!foe.roped) return;
    const { feet, handUp } = this.frame;
    const hand = { x: feet.x, y: feet.y - handUp };
    const shoulder = this.place(NARU_IDLE_SIZE.width * 0.72, NARU_IDLE_SIZE.height * 0.5, pose);
    const line = (color: number, width: number): void => {
      this.arm.lineStyle(toPx(width), color, 1).lineBetween(toPx(shoulder.x), toPx(shoulder.y), toPx(hand.x), toPx(hand.y));
      this.arm.fillStyle(color, 1).fillCircle(toPx(hand.x), toPx(hand.y), toPx(width * 0.62));
    };
    line(LIMB.edge, LIMB.width + LIMB.line * 2);
    line(LIMB.body, LIMB.width);
  }

  /** 굳은 동안 머리 위를 도는 별 셋. 지금이 칠 때라는 것을 글 없이 알린다 */
  private drawStars(g: Phaser.GameObjects.Graphics, pose: NaruPose): void {
    const head = this.place(415, 20, pose);
    for (let i = 0; i < STARS.count; i += 1) {
      const turn = (this.time * STARS.hz + i / STARS.count) * Math.PI * 2;
      const at = { x: head.x + Math.cos(turn) * STARS.round, y: head.y - STARS.above + Math.sin(turn) * STARS.flat };
      // 뒤로 도는 별은 작게 그린다
      const size = STARS.radius * (0.8 + 0.2 * Math.sin(turn));
      star(g, at, size + 0.022, STARS.edge);
      star(g, at, size, STARS.color);
    }
  }
}

/** 도는 몸의 가로 폭(1에서 -1까지). 옆으로 완전히 얇아져 사라지지 않게 가장 얇은 때를 건너뛴다 */
function spinScale(progress: number): number {
  const wide = Math.cos(Math.min(1, progress) * SPIN_TURNS * Math.PI * 2);
  return Math.sign(wide || 1) * Math.max(0.16, Math.abs(wide));
}

/** 다섯 모 별 */
function star(g: Phaser.GameObjects.Graphics, { x, y }: Point, radius: number, color: number): void {
  g.fillStyle(color, 1).beginPath();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? radius : radius * 0.48;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const [px, py] = [toPx(x + Math.cos(angle) * r), toPx(y + Math.sin(angle) * r)];
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath().fillPath();
}
