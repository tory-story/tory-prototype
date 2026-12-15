import Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Opponent } from '../sim/opponent';
import { NARU_IDLE_KEY, NARU_IDLE_SIZE } from './naruArt';
import { bendPoint, createNaruMesh, PoseFollower, poseTarget } from './naruPose';
import type { NaruPose } from './naruPose';

/** 그림에서 딴 앞발의 색과 테두리 색. 매달린 동안 줄을 잡은 팔을 같은 색으로 그린다 */
const LIMB = { body: 0x57c8d3, edge: 0x1b5a80, width: 0.17, line: 0.035 };
/** 굳은 동안 머리 위를 도는 별. radius는 별의 크기, round와 flat은 도는 길의 가로와 세로 반지름(m)이다 */
const STARS = { count: 3, hz: 0.8, radius: 0.085, round: 0.34, flat: 0.09, above: 0.16, color: 0xffe98a, edge: 0x2a2418 };
/** 그림에서 등줄기의 자리(px) */
const BACK = [{ x: 343, y: 262 }, { x: 310, y: 308 }, { x: 250, y: 340 }];
/** 몸을 뒤집는 빠르기(1초에 몇 배로 다가가는지). 종이를 넘기듯 0.1초 안에 돌아선다 */
const FLIP_RATE = 24;

/** 색을 덮는 그물. Phaser 4.2.1의 타입 파일에는 Mesh2D의 색 함수가 빠져 있다(src/gameobjects/mesh2d/Mesh2D.js에는 있다) */
type TintedMesh = Phaser.GameObjects.Mesh2D & { setTint(color: number): TintedMesh; setTintMode(mode: number): TintedMesh };

/** 몸에 덮는 색. 예고의 주황, 빈틈의 흐린 색, 맞은 순간의 하양이다 */
export interface NaruTint {
  color: number;
  alpha: number;
}

/**
 * 보스(나루)의 몸. 디자인 담당의 그림 한 장을 그물에 입혀 모든 단계에서 그 그림이 움직이게 한다(view/naruPose.ts, 2026-12-15).
 * 맞는 자리(sim/opponent.ts)와는 상관없이 보이는 모습만 바꾼다.
 */
export class NaruPuppet {
  private readonly body: Phaser.GameObjects.Mesh2D;
  private readonly cover: TintedMesh;
  private readonly arm: Phaser.GameObjects.Graphics;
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
  private frame = { feet: { x: 0, y: 0 }, scale: 1, centerX: 0, handUp: 0 };

  constructor(scene: Phaser.Scene, depth: number) {
    const { vertices, indices } = this.mesh;
    const make = (order: number): Phaser.GameObjects.Mesh2D => {
      // 색을 덮는 그물은 몸과 같은 점을 쓴다
      const mesh = scene.add.mesh2d(0, 0, NARU_IDLE_KEY, vertices, indices).setDepth(depth - order);
      mesh.indicesOrdered = indices;
      mesh.useOrderedIndices = true;
      return mesh;
    };
    this.arm = scene.add.graphics().setDepth(depth - 0.3);
    this.body = make(0.2);
    this.cover = (make(0.1) as TintedMesh).setTintMode(Phaser.TintModes.FILL);
  }

  destroy(): void {
    for (const object of [this.body, this.cover, this.arm]) object.destroy();
  }

  /**
   * 한 프레임을 그린다. pose는 몸 가운데의 자리(m), centerX는 그림에서 몸 가운데의 x(px)다.
   * front에는 몸 앞에 오는 것(굳은 동안의 별)을 그린다.
   */
  update(foe: Opponent, pose: Point, dt: number, tint: NaruTint | null, centerX: number, handUp: number, front: Phaser.GameObjects.Graphics): void {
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
      phase: foe.phase,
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
    };
    const { vertices, rest } = this.mesh;
    rest.forEach(({ x, y }, i) => {
      const at = this.place(x, y, bent);
      vertices[i * 4] = toPx(at.x);
      vertices[i * 4 + 1] = toPx(at.y);
    });
    this.cover.setVisible(tint !== null);
    if (tint) this.cover.setTint(tint.color).setAlpha(tint.alpha);
    this.drawArm(foe, bent);
    if (foe.phase === 'stunned' || foe.phase === 'grounded') this.drawStars(front, bent);
  }

  /** 그림의 점(px)이 화면에서 놓이는 자리(m). 매달렸으면 줄을 잡은 손을, 아니면 발을 가운데로 돈다 */
  private place(x: number, y: number, pose: NaruPose): Point {
    const { feet, scale, centerX, handUp } = this.frame;
    const flip = this.flip ?? 1;
    const bent = bendPoint(x, y, pose, { ...NARU_IDLE_SIZE, centerX });
    const dx = bent.x * scale * flip;
    const dy = bent.y * scale + handUp;
    const angle = pose.turn * flip;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return { x: feet.x + dx * cos - dy * sin, y: feet.y - handUp + dx * sin + dy * cos };
  }

  /** 등의 자리 셋(m). 꽃망울 줄기가 여기서 돋는다. 목덜미 쪽부터 꼬리 쪽으로 적는다 */
  get back(): readonly Point[] {
    return BACK.map(({ x, y }) => this.place(x, y, this.follower.pose));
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
