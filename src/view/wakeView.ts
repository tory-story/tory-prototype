import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Sight } from '../sim/simulation';
import type { Blackout } from '../state/rewind';

/** 장면 전환의 검은 판(2000)보다 앞에 그린다 */
const DEPTH = 2001;
/** 화면이 흔들려도 가장자리가 드러나지 않게 화면 밖으로 더 덮는 폭(화면 크기에 대한 비율) */
const MARGIN = 0.1;
/** 눈의 가로 반지름(화면 폭에 대한 비율). 눈꼬리가 화면 양쪽 끝에서 화면 폭의 10%만큼 밖에 있다. */
const EYE_HALF_WIDTH = 0.6;
/** 눈꺼풀 가장자리를 흐리게 하는 폭(화면 높이에 대한 비율), 겹 수, 겹마다의 짙기 */
const FEATHER = 0.06;
const FEATHER_LAYERS = 12;
const FEATHER_ALPHA = 0.12;
/** 눈꺼풀이 만나는 높이를 둘 수 있는 범위(화면 높이에 대한 비율). 두 눈꺼풀이 모두 움직여 보이게 한다. */
const LINE_RANGE = [0.2, 0.8] as const;
/** 눈꺼풀 가장자리 곡선을 나누는 수 */
const SAMPLES = 40;
/** 동그란 구멍 그림과 비네트 그림의 크기(px)와 키 */
const TEXTURE_SIZE = 256;
const IRIS_KEY = 'wake-iris';
const VIGNETTE_KEY = 'wake-vignette';
/** 구멍 그림에서 다 비친 구멍의 반지름(그림 반 폭에 대한 비율). 그 밖에서 그림 끝까지 가장자리가 흐려진다. */
const IRIS_HOLE = 0.8;
/** 비네트 그림에서 가운데 비어 있는 반지름과, 가장 짙어지는 반지름(그림 반 폭에 대한 비율) */
const VIGNETTE_CLEAR = 0.3;
const VIGNETTE_FULL = 0.95;
/**
 * 검은 테두리의 짙기(0~1)와 토리에서 다 검어지는 데까지의 거리. 쓰러진 순간에는 start만큼 떨어져 vignette의 짙기로 걸리고,
 * 탈락할 때까지 end로 다가오며 완전히 검어진다. 탈락하면(shut) 거리가 0이 된다. 작은 화면에서도 좁아지기만 하게 end는 start를 넘지 않는다.
 */
export function sightEdge({ shade, narrow, shut }: Readonly<Sight>, start: number, end: number, vignette: number): { alpha: number; reach: number } {
  const dark = Math.min(1, Math.max(0, vignette));
  const near = Math.min(start, end);
  return { alpha: shade * (dark + (1 - dark) * Math.max(narrow, shut)), reach: (start + (near - start) * narrow) * (1 - shut) };
}

/** 화면 위의 한 점(px) */
export interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * 회귀 연출을 화면 위에 그린다(PLAN 7.4, 10절 3단계). 위기에는 화면 가장자리에 검은 비네트가 걸려 토리 둘레로 점점 다가오고, 꼬리를 자르면 화면이
 * 토리를 가운데로 동그랗게 모이며 깜깜해진다. 회귀한 뒤에는 위아래 눈꺼풀이 토리의 머리 높이에서 만나 있다가 꿈뻑이며 열린다.
 * 언제 얼마나 그릴지는 Simulation.blackout과 Simulation.sight가 정한다.
 */
export class WakeView {
  private readonly graphics: Phaser.GameObjects.Graphics;
  /** 가운데가 동그랗게 비고 가장자리가 흐린 검은 판. 밖은 graphics가 덮는다. */
  private readonly hole: Phaser.GameObjects.Image;
  /** 가운데가 비고 바깥으로 갈수록 짙어지는 검은 판과, 그 밖을 같은 짙기로 덮는 판 */
  private readonly shade: Phaser.GameObjects.Image;
  private readonly shadeEdge: Phaser.GameObjects.Graphics;
  private readonly scene: Phaser.Scene;
  private drawn = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    paintRadial(scene, IRIS_KEY, [
      [0, 'rgba(0,0,0,0)'],
      [IRIS_HOLE, 'rgba(0,0,0,0)'],
      [1, 'rgba(0,0,0,1)'],
    ]);
    paintRadial(scene, VIGNETTE_KEY, [
      [0, 'rgba(0,0,0,0)'],
      [VIGNETTE_CLEAR, 'rgba(0,0,0,0)'],
      [(VIGNETTE_CLEAR + VIGNETTE_FULL) / 2, 'rgba(0,0,0,0.45)'],
      [VIGNETTE_FULL, 'rgba(0,0,0,1)'],
      [1, 'rgba(0,0,0,1)'],
    ]);
    this.shade = scene.add.image(0, 0, VIGNETTE_KEY).setScrollFactor(0).setDepth(DEPTH).setVisible(false);
    this.shadeEdge = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH);
    this.hole = scene.add.image(0, 0, IRIS_KEY).setScrollFactor(0).setDepth(DEPTH).setVisible(false);
    this.graphics = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH);
  }

  /** 화면 크기(게임 px). 창 크기가 바뀌면 달라지므로 그릴 때마다 읽는다(ui/viewFit.ts) */
  private get width(): number {
    return this.scene.scale.width;
  }

  private get height(): number {
    return this.scene.scale.height;
  }

  /**
   * lineY는 눈꺼풀이 만날 화면 높이(px)이고 토리의 머리 높이를 넘긴다. center는 동그랗게 모이는 가운데와 비네트의 가운데로,
   * 토리 몸통의 화면 자리(px)다. sight는 위기에 좁아진 시야이고, 어디까지 좁아질지는 config의 cut.sightStart와 cut.sightEnd다.
   */
  update({ darkness, eyes, iris }: Blackout, lineY: number, center: ScreenPoint, sight: Readonly<Sight>, cut: GameConfig['cut']): void {
    this.unzoom();
    this.drawShade(sight, center, cut);
    const g = this.graphics;
    this.hole.setVisible(false);
    if (darkness <= 0 && eyes >= 1 && iris >= 1) {
      if (this.drawn) g.clear();
      this.drawn = false;
      return;
    }
    g.clear();
    this.drawn = true;
    if (darkness > 0) this.cover(Math.min(1, darkness));
    if (iris <= 0) this.cover(1);
    else if (iris < 1) this.drawIris(iris, center);
    if (eyes <= 0) this.cover(1);
    else if (eyes < 1) this.drawLids(eyes, lineY);
  }

  /**
   * 화면에 붙은 그림(scrollFactor 0)도 카메라 배율이 1이 아니면 화면 가운데를 중심으로 커지거나 작아진다. 화면 px로 그린 것이 그 자리에 그
   * 크기로 보이게 배율을 되돌린다. 보스전의 고정 시야(view/arenaCamera.ts)에서는 배율이 1보다 작아, 그냥 두면 화면 둘레가 덮이지 않는다.
   */
  private unzoom(): void {
    const { zoom } = this.scene.cameras.main;
    const at = { x: (this.width / 2) * (1 - 1 / zoom), y: (this.height / 2) * (1 - 1 / zoom) };
    for (const g of [this.graphics, this.shadeEdge]) g.setScale(1 / zoom).setPosition(at.x, at.y);
  }

  /** 그림을 화면의 center(px)에 size(px)로 놓는다 */
  private stick(image: Phaser.GameObjects.Image, { x, y }: ScreenPoint, size: number): void {
    const { zoom } = this.scene.cameras.main;
    image.setPosition(this.width / 2 + (x - this.width / 2) / zoom, this.height / 2 + (y - this.height / 2) / zoom).setDisplaySize(size / zoom, size / zoom);
  }

  destroy(): void {
    this.graphics.destroy();
    this.hole.destroy();
    this.shade.destroy();
    this.shadeEdge.destroy();
  }

  /** 가운데에서 가장 먼 화면 모서리까지의 거리(px) */
  private reach({ x, y }: ScreenPoint): number {
    const dx = Math.max(x, this.width - x);
    const dy = Math.max(y, this.height - y);
    return Math.hypot(dx, dy);
  }

  /** 비네트. 토리를 가운데로 그리고, 그림 밖은 같은 짙기로 덮는다. 시간이 지날수록 짙어지며 토리 둘레로 좁아진다. */
  private drawShade({ shade, narrow, shut }: Readonly<Sight>, center: ScreenPoint, cut: GameConfig['cut']): void {
    this.shadeEdge.clear();
    if (shade <= 0.001 || cut.vignette <= 0) {
      this.shade.setVisible(false);
      return;
    }
    const { alpha, reach } = sightEdge({ shade, narrow, shut }, (cut.sightStart * Math.hypot(this.width, this.height)) / 2, toPx(cut.sightEnd), cut.vignette);
    const size = Math.max(2, (2 * reach) / VIGNETTE_FULL);
    this.stick(this.shade.setVisible(true).setAlpha(alpha), center, size);
    this.fillAround(this.shadeEdge, center, size / 2, alpha);
  }

  /** 가운데에서 half만큼 떨어진 네모 밖을 검게 덮는다. 그림과 덮개가 겹치는 자리에 실금이 보이지 않게 1px씩 겹친다. */
  private fillAround(g: Phaser.GameObjects.Graphics, center: ScreenPoint, half: number, alpha: number): void {
    const { width: w, height: h } = this;
    const left = -MARGIN * w;
    const top = -MARGIN * h;
    const right = (1 + MARGIN) * w;
    const bottom = (1 + MARGIN) * h;
    const x0 = center.x - half + 1;
    const x1 = center.x + half - 1;
    const y0 = center.y - half + 1;
    const y1 = center.y + half - 1;
    g.fillStyle(0x000000, alpha);
    if (y0 > top) g.fillRect(left, top, right - left, y0 - top);
    if (y1 < bottom) g.fillRect(left, y1, right - left, bottom - y1);
    const midTop = Math.max(top, y0);
    const midBottom = Math.min(bottom, y1);
    if (midBottom > midTop) {
      if (x0 > left) g.fillRect(left, midTop, x0 - left, midBottom - midTop);
      if (x1 < right) g.fillRect(x1, midTop, right - x1, midBottom - midTop);
    }
  }

  /**
   * 토리를 가운데로 동그랗게 열린 구멍. open이 1이면 흐린 가장자리까지 가장 먼 모서리 밖에 있고, 0에 다가가면 한 점으로 모인다.
   * 구멍 그림 밖은 검게 덮는다.
   */
  private drawIris(open: number, center: ScreenPoint): void {
    const size = (2 * this.reach(center) * open) / IRIS_HOLE;
    this.stick(this.hole.setVisible(true), center, size);
    this.fillAround(this.graphics, center, size / 2, 1);
  }

  /** 화면 전체를 검게 덮는다 */
  private cover(alpha: number): void {
    const { width: w, height: h } = this;
    this.graphics.fillStyle(0x000000, alpha);
    this.graphics.fillRect(-MARGIN * w, -MARGIN * h, w * (1 + 2 * MARGIN), h * (1 + 2 * MARGIN));
  }

  /**
   * 위아래 눈꺼풀. 가장자리는 가운데가 가장 많이 열리는 타원 곡선이라, 조금 뜨면 가로로 긴 눈 모양이 된다.
   * eyes가 1에 다가가면 흐린 가장자리까지 화면 밖으로 나가므로, 1이 되어 그리지 않을 때 튀지 않는다.
   */
  private drawLids(eyes: number, lineY: number): void {
    const { width: w, height: h, graphics: g } = this;
    const y0 = Math.min(LINE_RANGE[1] * h, Math.max(LINE_RANGE[0] * h, lineY));
    const feather = FEATHER * h;
    const radius = EYE_HALF_WIDTH * w;
    const shape = (x: number): number => {
      const u = (x - w / 2) / radius;
      return Math.sqrt(Math.max(0, 1 - u * u));
    };
    // 화면 양쪽 끝에서 열린 비율. 다 뜨면 그 자리에서도 흐린 가장자리까지 화면 밖에 있게 한다.
    const corner = shape(0);
    const up = (eyes * (y0 + feather)) / corner;
    const down = (eyes * (h - y0 + feather)) / corner;
    const left = -MARGIN * w;
    const right = (1 + MARGIN) * w;
    // 곡선이 덮개의 바깥 변을 넘지 않게 한다. 넘으면 다각형이 꼬인다.
    const top = Math.min(-MARGIN * h, y0 - up) - 1;
    const bottom = Math.max((1 + MARGIN) * h, y0 + down) + 1;
    for (let layer = 0; layer <= FEATHER_LAYERS; layer += 1) {
      // 0번 겹은 짙은 눈꺼풀이고, 그 뒤 겹들은 열린 쪽으로 조금씩 더 나와 가장자리를 흐리게 한다
      const reach = (feather * layer) / FEATHER_LAYERS;
      g.fillStyle(0x000000, layer === 0 ? 1 : FEATHER_ALPHA);
      this.fillLid(left, right, top, (x) => y0 - up * shape(x) + reach);
      this.fillLid(left, right, bottom, (x) => y0 + down * shape(x) - reach);
    }
  }

  /** 바깥 변(edgeY)과 곡선 사이를 채운다 */
  private fillLid(left: number, right: number, edgeY: number, curve: (x: number) => number): void {
    const g = this.graphics;
    g.beginPath();
    g.moveTo(left, edgeY);
    g.lineTo(right, edgeY);
    for (let i = SAMPLES; i >= 0; i -= 1) {
      const x = left + ((right - left) * i) / SAMPLES;
      g.lineTo(x, curve(x));
    }
    g.closePath();
    g.fillPath();
  }
}

/** 가운데에서 바깥으로 stops의 색이 바뀌는 둥근 그림을 한 번 만든다. 이미 있으면 그대로 쓴다. */
function paintRadial(scene: Phaser.Scene, key: string, stops: readonly (readonly [number, string])[]): void {
  if (scene.textures.exists(key)) return;
  const canvas = scene.textures.createCanvas(key, TEXTURE_SIZE, TEXTURE_SIZE);
  if (!canvas) return;
  const { context } = canvas;
  const half = TEXTURE_SIZE / 2;
  const gradient = context.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  context.fillStyle = gradient;
  context.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  canvas.refresh();
}
