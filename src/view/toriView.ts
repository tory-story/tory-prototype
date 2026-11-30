import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Simulation } from '../sim/simulation';
import type { TailLink } from '../tori/tail';
import { bodySamples, emptyShapes, firstLinkIndex, headLook, legSamples, spotPlaces, stripe, tailSamples, tube } from '../tori/look';
import type { Circle, HeadLook, Sample, Shapes } from '../tori/look';
import { LegRig } from './legs';
import type { Leg } from './legs';

/** 잘린 꼬리는 몸 뒤, 가까운 쪽 다리는 몸 앞에 온다. 먼 쪽 다리, 몸, 머리, 비늘은 한 장(body)에 순서대로 칠한다. */
const DEPTH = { severed: 12, body: 20, nearLeg: 40 };
/** 돌아서는 동안 그림 폭이 0이 되지 않게 남기는 비율 */
const MIN_FLIP = 0.2;
/** 입선 두께(m)와 색 */
const MOUTH = { width: 0.012, color: 0x1d4f3c };
/** 켜진 비늘 둘레의 은은한 빛(반지름 배율과 불투명도). 회의에서 "살짝 띄게"로 정했다(PLAN 2.5). */
const GLOW = { scale: 1.9, alpha: 0.3 };

/** 다리 하나의 띠(다리, 발가락) */
interface LegTubes {
  leg: Leg;
  tubes: Sample[][];
}

/**
 * 토리를 코드로 그린다(PLAN 10절 2단계 묶음 바). 윤곽 계산은 src/tori/look.ts에 있고 여기서는 칠하기만 한다.
 * 꼬리, 몸통, 목은 등뼈를 따라가는 띠 하나이고, 그 위에 머리를 얹는다. 순서는 밝은 테, 어두운 외곽선, 먼 쪽 다리,
 * 몸, 머리, 회귀 비늘이다. 테와 외곽선은 모든 부위를 키운 모양을 먼저 칠하므로 부위 사이에는 생기지 않고 바깥에만 남는다.
 */
export class ToriView {
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly rig = new LegRig();
  private readonly body: Phaser.GameObjects.Graphics;
  private readonly near: Phaser.GameObjects.Graphics;
  private readonly severed: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.sim = sim;
    this.config = config;
    this.body = scene.add.graphics().setDepth(DEPTH.body);
    this.near = scene.add.graphics().setDepth(DEPTH.nearLeg);
    this.severed = scene.add.graphics().setDepth(DEPTH.severed);
  }

  update(dt: number): void {
    const { tori } = this.sim;
    const { config } = this;
    const { look } = config;
    const pose = this.sim.poseOf(tori.torso);
    const side = tori.turn >= 0 ? 1 : -1;
    const flip = side * Math.max(MIN_FLIP, Math.abs(tori.turn));

    this.rig.update(dt, config, {
      pose,
      velocityX: tori.torso.linvel().x,
      turn: tori.turn,
      grounded: tori.grounded && !tori.downed,
      downed: tori.downed,
      pinned: tori.pinned,
      groundBelow: (x, y, maxDistance) => this.sim.groundBelow(x, y, maxDistance),
    });
    const legs: LegTubes[] = this.rig.legs.map((leg) => ({
      leg,
      tubes: legSamples(config, leg.hip, leg.knee, leg.foot, (leg.front ? 1 : -1) * side),
    }));

    const { links } = tori.tail;
    const pointed = isPointed(config, links);
    const tail = tailSamples(config, this.joints(links), firstLinkIndex(config, links[0].section), pointed);
    const headPose = this.sim.poseOf(tori.head);
    const head = headLook(config, headPose, flip);
    // 꼬리 끝에서 머리까지 이어지는 등뼈 하나
    const spine: Sample[] = [...tail].reverse();
    spine.push(...bodySamples(config, pose, flip, head));
    const caps = { start: pointed, end: true };

    /** 모든 부위를 grow만큼 키운 모양. 테와 외곽선에 쓴다. */
    const grown = (grow: number): Shapes => {
      const shapes = emptyShapes();
      for (const { tubes } of legs) for (const t of tubes) tube(t, grow, shapes);
      tube(spine, grow, shapes, caps);
      const big = headLook(config, headPose, flip, grow);
      shapes.polys.push(big.throat, big.crown, big.snout);
      shapes.circles.push(big.farEye, big.eye.ring);
      return shapes;
    };

    const g = this.body.clear();
    if (look.rim > 0) fill(g, grown(look.outline + look.rim), look.colorRim);
    if (look.outline > 0) fill(g, grown(look.outline), look.colorOutline);

    // 먼 쪽 다리와 먼 쪽 눈은 몸 뒤에 있다
    for (const { leg, tubes } of legs) if (!leg.near) fill(g, tubeShapes(tubes), look.colorFarLeg);
    fillCircle(g, head.farEye, 0x000000);
    fillCircle(g, head.farGlint, 0xffffff);

    drawBand(g, spine, side, config, caps);
    drawHead(g, head, config);
    this.drawSpots(g, tail);

    // 가까운 쪽 다리는 몸 위에 외곽선과 함께 그린다
    const n = this.near.clear();
    const nearTubes = legs.filter(({ leg }) => leg.near).flatMap(({ tubes }) => tubes);
    if (look.outline > 0) {
      const outline = emptyShapes();
      for (const t of nearTubes) tube(t, look.outline, outline);
      fill(n, outline, look.colorOutline);
    }
    fill(n, tubeShapes(nearTubes), look.colorBody);
    const upper = emptyShapes();
    for (const t of nearTubes) stripe(t, side, 0.4, 0.4, upper);
    fill(n, upper, look.colorUpper);

    this.drawSevered();
  }

  destroy(): void {
    for (const object of [this.body, this.near, this.severed]) object.destroy();
  }

  /** 마디 사슬의 관절 자리. 몸 쪽 관절부터 마디마다 먼 끝까지. 마디의 -y가 꼬리 끝 쪽이다. */
  private joints(links: readonly TailLink[]): Point[] {
    const half = this.config.tail.linkLength / 2;
    return [this.sim.pointOf(links[0].body, { x: 0, y: half }), ...links.map(({ body }) => this.sim.pointOf(body, { x: 0, y: -half }))];
  }

  /**
   * 회귀 비늘(PLAN 7.3). 남은 회귀 수를 글 없이 보여 준다. 몸에서 가까운 비늘부터 1구간, 2구간, 3구간과 짝이고,
   * 짝인 구간이 잘리면 꺼진다. 자를 수 없는 밑동에 나란히 그려서, 구간을 잘라도 꺼진 비늘이 남아 보인다.
   * 색과 빛나는 모양은 디자인 담당 그림의 푸른 점을 따른다.
   */
  private drawSpots(g: Phaser.GameObjects.Graphics, tail: ReturnType<typeof tailSamples>): void {
    const { look } = this.config;
    const lit = this.sim.tori.tail.sectionCount;
    const r = look.spotSize;
    spotPlaces(this.config, tail).forEach((p, k) => {
      if (k < lit) {
        g.fillStyle(look.colorSpot, GLOW.alpha).fillCircle(toPx(p.x), toPx(p.y), toPx(r * GLOW.scale));
        fillCircle(g, { ...p, r }, look.colorSpotRim);
        fillCircle(g, { ...p, r: r * 0.78 }, look.colorSpot);
        fillCircle(g, { ...p, r: r * 0.42 }, look.colorSpotCore);
      } else {
        fillCircle(g, { ...p, r }, look.colorOutline);
        fillCircle(g, { ...p, r: r * 0.78 }, look.colorSpotOff);
      }
    });
  }

  /** 잘린 꼬리는 잘린 순간 보던 쪽 그대로 그린다. 잘린 자리는 뭉툭하고, 원래 끝이 붙어 있으면 그 끝은 뾰족하다. */
  private drawSevered(): void {
    const g = this.severed.clear();
    const { config } = this;
    const { look } = config;
    for (const piece of this.sim.severed) {
      const pointed = isPointed(config, piece.links);
      const samples = tailSamples(config, this.joints(piece.links), firstLinkIndex(config, piece.links[0].section), pointed);
      const caps = { start: false, end: pointed };
      for (const [grow, color, on] of [
        [look.outline + look.rim, look.colorRim, look.rim > 0],
        [look.outline, look.colorOutline, look.outline > 0],
      ] as const) {
        if (!on) continue;
        const shapes = emptyShapes();
        tube(samples, grow, shapes, caps);
        fill(g, shapes, color);
      }
      drawBand(g, samples, -piece.side, config, caps);
    }
  }
}

/** 맨 끝 마디가 자르지 않은 꼬리의 끝인지 */
function isPointed(config: GameConfig, links: readonly TailLink[]): boolean {
  return links[links.length - 1].section === config.tail.sections;
}

/**
 * 띠를 칠하고 그림처럼 줄을 얹는다. 배 쪽 그늘, 옆구리 위의 밝은 면, 등의 밝은 줄 순서다.
 * dorsal은 등뼈를 따라 나아가는 쪽에서 본 등의 방향이다(꼬리 끝에서 머리로 갈 때 오른쪽을 보면 1).
 */
function drawBand(g: Phaser.GameObjects.Graphics, samples: Sample[], dorsal: number, config: GameConfig, caps: { start: boolean; end: boolean }): void {
  const { look } = config;
  const base = emptyShapes();
  tube(samples, 0, base, caps);
  fill(g, base, look.colorBody);
  for (const [center, half, color] of [
    [-0.55, 0.42, look.colorBelly],
    [0.42, 0.4, look.colorUpper],
    [0.7, 0.18, look.colorBack],
  ] as const) {
    const shapes = emptyShapes();
    stripe(samples, dorsal, center, half, shapes);
    fill(g, shapes, color);
  }
}

function drawHead(g: Phaser.GameObjects.Graphics, head: HeadLook, config: GameConfig): void {
  const { look } = config;
  fillPoly(g, head.throat, look.colorThroat);
  fillPoly(g, head.crown, look.colorHead);
  fillPoly(g, head.snout, look.colorHead);
  // 입은 그림처럼 주둥이 끝에서 뺨까지 웃는 선이다
  g.lineStyle(toPx(MOUTH.width), MOUTH.color).strokePoints(pts(head.mouth));
  fillCircle(g, head.nostril, MOUTH.color);
  const { ring, pupil, glints } = head.eye;
  fillCircle(g, { ...ring, r: ring.r + look.outline * 0.6 }, look.colorOutline);
  fillCircle(g, ring, 0xf8f8f8);
  fillCircle(g, pupil, 0x000000);
  for (const glint of glints) fillCircle(g, glint, 0xffffff);
}

function tubeShapes(tubes: readonly Sample[][]): Shapes {
  const shapes = emptyShapes();
  for (const t of tubes) tube(t, 0, shapes);
  return shapes;
}

const px = ({ x, y }: Point): Point => ({ x: toPx(x), y: toPx(y) });
/** Phaser의 fillPoints는 x, y만 읽는데 타입은 Vector2를 요구한다 */
const pts = (poly: readonly Point[]): Phaser.Math.Vector2[] => poly.map(px) as unknown as Phaser.Math.Vector2[];

function fill(g: Phaser.GameObjects.Graphics, { polys, circles }: Shapes, color: number): void {
  g.fillStyle(color);
  for (const poly of polys) g.fillPoints(pts(poly), true);
  for (const c of circles) g.fillCircle(toPx(c.x), toPx(c.y), toPx(c.r));
}

function fillPoly(g: Phaser.GameObjects.Graphics, poly: Point[], color: number): void {
  g.fillStyle(color).fillPoints(pts(poly), true);
}

function fillCircle(g: Phaser.GameObjects.Graphics, c: Circle, color: number): void {
  g.fillStyle(color).fillCircle(toPx(c.x), toPx(c.y), toPx(c.r));
}
