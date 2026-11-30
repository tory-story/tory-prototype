import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import type { Point } from '../rooms/rooms';
import type { Simulation } from '../sim/simulation';
import { severedPaint, toriPaint } from '../tori/drawing';
import { firstLinkIndex } from '../tori/look';
import type { SeveredLink, TailLink } from '../tori/tail';
import { LegRig } from './legs';
import { PaintSurface } from './paintSurface';

/** 잘린 꼬리는 토리 뒤에 온다 */
const DEPTH = { severed: 12, body: 20 };
/** 돌아서는 동안 그림 폭이 0이 되지 않게 남기는 비율 */
const MIN_FLIP = 0.2;
/** 캔버스 한 변(m). 토리는 꼬리를 어느 쪽으로 뻗어도 몸통 가운데에서 1.5m 안에 들고, 잘린 조각은 0.5m 안에 든다. */
const SURFACE = { body: 3.2, severed: 1.4 };
/** 바닥 그림자를 깔 바닥을 몸통 아래로 이만큼(m)까지 찾는다 */
const GROUND_SEARCH = 1.3;

/**
 * 토리를 코드로 그린다. 무엇을 어디에 칠할지는 src/tori/drawing.ts가 디자인 담당의 그림에서 옮긴 도형과 명암으로 정하고,
 * 여기서는 걸음 계산(LegRig)을 돌리고 그 도형 목록을 캔버스(PaintSurface)에 칠해 화면에 올린다.
 */
export class ToriView {
  private readonly scene: Phaser.Scene;
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly rig = new LegRig();
  private readonly body: PaintSurface;
  private readonly severed: PaintSurface[] = [];

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.scene = scene;
    this.sim = sim;
    this.config = config;
    this.body = new PaintSurface(scene, SURFACE.body, DEPTH.body);
  }

  update(dt: number): void {
    const { tori } = this.sim;
    const { config } = this;
    // 몸통, 머리, 꼬리의 자세는 시뮬레이션(src/tori/pose.ts)이 만들고, 여기서는 스텝 사이를 보간한 것을 받는다
    const look = this.sim.toriLook();
    const pose = look.torso;
    const side = look.turn >= 0 ? 1 : -1;
    const flip = side * Math.max(MIN_FLIP, Math.abs(look.turn));

    this.rig.update(dt, config, {
      pose,
      arch: look.arch,
      gait: look.gait,
      velocityX: tori.velocity.x,
      turn: look.turn,
      grounded: tori.grounded && !tori.downed,
      downed: tori.downed,
      pinned: tori.pinned,
      groundBelow: (x, y, maxDistance) => this.sim.groundBelow(x, y, maxDistance),
    });

    const { links } = tori.tail;
    const paints = toriPaint(config, {
      torso: pose,
      head: look.head,
      arch: look.arch,
      flip,
      tailJoints: look.tail,
      tailFirst: firstLinkIndex(config, links[0].section),
      pointed: isPointed(config, links),
      legs: this.rig.legs,
      ground: this.sim.groundBelow(pose.x, pose.y, GROUND_SEARCH),
    });
    this.body.draw(pose, paints, config.look.detail);
    this.drawSevered();
  }

  destroy(): void {
    for (const surface of [this.body, ...this.severed]) surface.destroy();
  }

  /** 잘린 조각의 관절 자리. 몸 쪽 관절부터 마디마다 먼 끝까지. 마디의 -y가 꼬리 끝 쪽이다. */
  private joints(links: readonly SeveredLink[]): Point[] {
    const half = this.config.tail.linkLength / 2;
    return [this.sim.pointOf(links[0].body, { x: 0, y: half }), ...links.map(({ body }) => this.sim.pointOf(body, { x: 0, y: -half }))];
  }

  /**
   * 잘린 꼬리는 조각마다 캔버스 한 장에, 잘린 순간 보던 쪽 그대로 그린다. 잘린 자리는 평평하고,
   * 조각에 실려 간 회귀 비늘은 꺼진 채로 남는다.
   */
  private drawSevered(): void {
    const { config } = this;
    const pieces = this.sim.severed;
    while (this.severed.length < pieces.length) this.severed.push(new PaintSurface(this.scene, SURFACE.severed, DEPTH.severed));
    this.severed.forEach((surface, i) => {
      const piece = pieces[i];
      if (!piece) {
        surface.hide();
        return;
      }
      const joints = this.joints(piece.links);
      const center = joints[Math.floor(joints.length / 2)];
      const paints = severedPaint(config, joints, firstLinkIndex(config, piece.links[0].section), isPointed(config, piece.links), piece.side);
      surface.draw(center, paints, config.look.detail);
    });
  }
}

/** 맨 끝 마디가 자르지 않은 꼬리의 끝인지 */
function isPointed(config: GameConfig, links: readonly TailLink[]): boolean {
  return links[links.length - 1].section === config.tail.sections;
}
