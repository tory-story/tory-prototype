import type Phaser from 'phaser';
import { eraseBridge, insideCollapsed, insideGap, liftBridge, stubPieces } from '../art/bridgeGap';
import type { GapLayout, Pixels } from '../art/bridgeGap';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { BrokenSpanData } from '../rooms/rooms';
import type { Simulation } from '../sim/simulation';
import { BACKDROP_DEPTH, backdropSource, shadeColor } from './backdrops';

/**
 * #3의 끊긴 다리(2026-12-15, 새 계획 8.2의 #3). 기획 담당의 끊긴 다리 그림이 오기 전까지 배경 그림 속 다리 가운데를 지워 덮고(art/bridgeGap.ts),
 * 토리가 끊긴 자리에 빠지면 남은 다리 조각이 차례로 떨어지는 자리표시 장면을 그린다. 화면이 검게 닫히는 것은 시뮬레이션의 blackout이 한다.
 * 연출 담당의 영상이 오면 영상이 이 장면을 덮는다(ui/cutscene.ts).
 */

/** m. 무너질 때 끊긴 자리 양쪽에서 함께 떨어지는 남은 다리의 폭. 남은 상판(1.9m)의 대부분이다 */
const STUB = 1.2;
/** m. 부러진 끝이 들쭉날쭉한 폭 */
const JAG = 0.09;
/** 한쪽의 남은 다리를 나누는 조각 수 */
const PIECES = 3;
/** 초. 조각 하나가 떨어지고 다음 조각이 떨어지기까지. 끊긴 자리에 가까운 것부터 떨어진다 */
const PIECE_GAP = 0.14;
/** 초. 떨어지기 전에 제자리에서 떠는 시간과 그 폭(px) */
const SHUDDER = { seconds: 0.18, px: 2 };
/** rad/s. 조각이 기우는 빠르기. 끊긴 자리 쪽 끝이 먼저 처진다 */
const SPIN = 1.1;

/** 한 번 만든 그림 조각은 방을 다시 그려도 다시 만들지 않는다(텍스처 이름으로 찾는다) */
const prefix = (span: BrokenSpanData, i: number): string => `broken-${span.file}-${i}`;

interface Piece {
  image: Phaser.GameObjects.Image;
  side: -1 | 1;
  order: number;
  x: number;
  y: number;
  vy: number;
  angle: number;
  spin: number;
}

interface SpanArt {
  gap: Phaser.GameObjects.Image;
  collapsed: Phaser.GameObjects.Image;
  pieces: Piece[];
}

export class BridgeView {
  private readonly spans: SpanArt[] = [];
  /** 무너지기 시작하고 지난 시간(초). 아직이면 null이다 */
  private crumbling: number | null = null;
  private shade = -1;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly sim: Simulation,
    private readonly config: GameConfig,
  ) {
    (sim.roomData.brokenSpans ?? []).forEach((span, i) => {
      const art = this.build(span, i);
      if (art) this.spans.push(art);
    });
  }

  update(shade: number, dt: number): void {
    if (shade !== this.shade) {
      this.shade = shade;
      const tint = shadeColor(shade);
      for (const { gap, collapsed, pieces } of this.spans) for (const image of [gap, collapsed, ...pieces.map((piece) => piece.image)]) image.setTint(tint);
    }
    const fall = this.sim.bridgeFall;
    if (this.crumbling === null && fall.active && fall.seconds >= this.config.bridge.crumbleDelaySeconds) this.startCrumble();
    if (this.crumbling === null) return;
    this.crumbling += dt;
    const { pieceGravity } = this.config.bridge;
    for (const { pieces } of this.spans) {
      for (const piece of pieces) {
        const t = this.crumbling - piece.order * PIECE_GAP;
        if (t < 0) continue;
        if (t < SHUDDER.seconds) {
          const jitter = Math.sin(t * 90 + piece.order * 2) * SHUDDER.px;
          piece.image.setPosition(piece.x + jitter, piece.y);
          continue;
        }
        piece.vy += pieceGravity * dt;
        piece.y += toPx(piece.vy * dt);
        piece.angle += piece.spin * dt;
        piece.image.setPosition(piece.x, piece.y).setRotation(piece.angle);
      }
    }
  }

  destroy(): void {
    for (const { gap, collapsed, pieces } of this.spans) {
      gap.destroy();
      collapsed.destroy();
      for (const { image } of pieces) image.destroy();
    }
    this.spans.length = 0;
  }

  private startCrumble(): void {
    this.crumbling = 0;
    for (const { gap, collapsed, pieces } of this.spans) {
      gap.setVisible(false);
      collapsed.setVisible(true);
      for (const { image } of pieces) image.setVisible(true);
    }
    const { shake } = this.config.bridge;
    if (shake > 0) this.scene.cameras.main.shake(600, shake);
  }

  /** 그림 속 다리를 지운 조각과 무너진 뒤의 조각, 떨어질 다리 조각을 만든다. 배경 그림을 불러오지 않았으면 null이다 */
  private build(span: BrokenSpanData, index: number): SpanArt | null {
    const backdrop = this.sim.roomData.backdrops?.find(({ file }) => file === span.file);
    const source = backdropSource(this.scene, span.file);
    if (!backdrop || !source) return null;
    const scale = source.width / backdrop.width;
    const u = (x: number): number => (x - backdrop.x) * scale;
    const v = (y: number): number => (y - backdrop.y) * scale;
    const margin = (STUB + JAG * 2) * scale + 4;
    const u0 = Math.max(0, Math.floor(u(span.left) - margin));
    const u1 = Math.min(source.width, Math.ceil(u(span.right) + margin));
    const v0 = Math.max(0, Math.floor(v(span.top)));
    const v1 = Math.min(source.height, Math.ceil(v(span.bottom)));
    const [width, height] = [u1 - u0, v1 - v0];
    if (width <= 0 || height <= 0) return null;
    // 조각 그림의 왼쪽 위와 크기(게임 px)
    const world = (pu: number, pv: number): { x: number; y: number } => ({ x: toPx(backdrop.x + (u0 + pu) / scale), y: toPx(backdrop.y + (v0 + pv) / scale) });
    const size = (pixels: number): number => toPx(pixels / scale);
    const layout: GapLayout = { left: u(span.left) - u0, right: u(span.right) - u0, deck: v(span.deck) - v0, stub: STUB * scale, jag: JAG * scale };
    const key = prefix(span, index);
    const textures = this.scene.textures;
    if (!textures.exists(`${key}-gap`)) this.paint(source, u0, v0, width, height, layout, key);
    const at = world(0, 0);
    const patch = (name: string, visible: boolean): Phaser.GameObjects.Image =>
      this.scene.add
        .image(at.x, at.y, `${key}-${name}`)
        .setOrigin(0, 0)
        .setDisplaySize(size(width), size(height))
        .setDepth(BACKDROP_DEPTH + 0.5)
        .setVisible(visible);
    const pieces: Piece[] = stubPieces(layout, PIECES).flatMap(({ side, order }, i) => {
      const name = `${key}-piece-${i}`;
      if (!textures.exists(name)) return [];
      const { cx, cy, w, h } = textures.get(name).customData as { cx: number; cy: number; w: number; h: number };
      const center = world(cx, cy);
      const image = this.scene.add
        .image(center.x, center.y, name)
        .setDisplaySize(size(w), size(h))
        .setDepth(BACKDROP_DEPTH + 0.6)
        .setVisible(false);
      const spin = -side * SPIN * (0.7 + 0.25 * order);
      return [{ image, side, order, x: center.x, y: center.y, vy: 0, angle: 0, spin }];
    });
    return { gap: patch('gap', true), collapsed: patch('collapsed', false), pieces };
  }

  /** 그림 조각들을 칠해 텍스처로 올린다. 방을 다시 그려도 남겨 두고 다시 쓴다 */
  private paint(
    source: CanvasImageSource,
    u0: number,
    v0: number,
    width: number,
    height: number,
    layout: GapLayout,
    key: string,
  ): void {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    context.drawImage(source, -u0, -v0);
    const original = context.getImageData(0, 0, width, height);
    const gapInside = insideGap(layout, height);
    const collapsedInside = insideCollapsed(layout, height);
    const upload = (name: string, pixels: Pixels): void => {
      const texture = this.scene.textures.createCanvas(name, pixels.width, pixels.height);
      if (!texture) return;
      texture.context.putImageData(new ImageData(pixels.data as Uint8ClampedArray<ArrayBuffer>, pixels.width, pixels.height), 0, 0);
      texture.refresh();
    };
    const copy = (): Pixels => ({ data: new Uint8ClampedArray(original.data), width, height });
    const gap = copy();
    eraseBridge(gap, gapInside);
    upload(`${key}-gap`, gap);
    const collapsed = copy();
    eraseBridge(collapsed, collapsedInside);
    upload(`${key}-collapsed`, collapsed);
    stubPieces(layout, PIECES).forEach(({ from, to }, i) => {
      const lifted = liftBridge(original, (x, y) => x >= from && x < to && collapsedInside(x, y) && !gapInside(x, y));
      const cropped = crop(lifted);
      if (!cropped) return;
      upload(`${key}-piece-${i}`, cropped.pixels);
      const texture = this.scene.textures.get(`${key}-piece-${i}`);
      texture.customData = { cx: cropped.x + cropped.pixels.width / 2, cy: cropped.y + cropped.pixels.height / 2, w: cropped.pixels.width, h: cropped.pixels.height };
    });
  }
}

/** 투명하지 않은 픽셀을 감싸는 가장 작은 네모로 자른다. 다 투명하면 null이다 */
function crop(p: Pixels): { pixels: Pixels; x: number; y: number } | null {
  let [left, top, right, bottom] = [p.width, p.height, -1, -1];
  for (let y = 0; y < p.height; y += 1) {
    for (let x = 0; x < p.width; x += 1) {
      if (!p.data[(y * p.width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return null;
  const [width, height] = [right - left + 1, bottom - top + 1];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) data.set(p.data.subarray(((top + y) * p.width + left) * 4, ((top + y) * p.width + right + 1) * 4), y * width * 4);
  return { pixels: { data, width, height }, x: left, y: top };
}
