import type Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { LinearFill, Paint, Stop } from '../tori/paint';

/**
 * 도형 목록(src/tori/paint.ts)을 2D 캔버스에 칠하고, 그 캔버스를 Phaser의 텍스처로 화면에 올린다.
 * Phaser의 Graphics는 그라데이션과 잘라 내기(clip)를 하지 못해, 토리의 명암은 캔버스에 직접 그린다.
 */

function css(color: number, alpha = 1): string {
  const [r, g, b] = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${Math.max(0, alpha)})`;
}

function trace(ctx: CanvasRenderingContext2D, points: readonly Point[], closed: boolean): void {
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  if (closed) ctx.closePath();
}

function addStops(gradient: CanvasGradient, stops: readonly Stop[]): CanvasGradient {
  for (const [offset, color, alpha] of stops) gradient.addColorStop(Math.min(1, Math.max(0, offset)), css(color, alpha ?? 1));
  return gradient;
}

function linear(ctx: CanvasRenderingContext2D, fill: LinearFill): CanvasGradient {
  return addStops(ctx.createLinearGradient(fill.from.x, fill.from.y, fill.to.x, fill.to.y), fill.stops);
}

/** 도형 목록을 순서대로 칠한다. 길이 단위(m)를 px로 바꾸는 변환은 부르는 쪽이 ctx에 걸어 둔다. */
export function drawPaints(ctx: CanvasRenderingContext2D, paints: readonly Paint[]): void {
  for (const paint of paints) {
    if (paint.kind === 'poly') {
      if (paint.points.length < 3) continue;
      trace(ctx, paint.points, true);
      ctx.globalAlpha = paint.alpha ?? 1;
      ctx.fillStyle = typeof paint.fill === 'number' ? css(paint.fill) : linear(ctx, paint.fill);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (paint.kind === 'ellipse') {
      if (!(paint.rx > 0 && paint.ry > 0)) continue;
      ctx.save();
      ctx.translate(paint.x, paint.y);
      ctx.rotate(paint.angle ?? 0);
      ctx.scale(paint.rx, paint.ry);
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.globalAlpha = paint.alpha ?? 1;
      ctx.fillStyle = typeof paint.fill === 'number' ? css(paint.fill) : addStops(ctx.createRadialGradient(0, 0, 0, 0, 0, 1), paint.fill);
      ctx.fill();
      ctx.restore();
    } else if (paint.kind === 'line') {
      if (paint.points.length < 2) continue;
      trace(ctx, paint.points, paint.closed ?? false);
      ctx.globalAlpha = paint.alpha ?? 1;
      ctx.lineWidth = paint.width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = css(paint.color);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else {
      if (paint.points.length < 3) continue;
      ctx.save();
      trace(ctx, paint.points, true);
      ctx.clip();
      drawPaints(ctx, paint.paints);
      ctx.restore();
    }
  }
}

let serial = 0;

/**
 * 정사각형 캔버스 한 장과 그것을 보여 주는 그림 하나. 한 변이 size(m)이고, 그릴 때마다 가운데를 세계 좌표의 center에 맞춘다.
 * 캔버스는 화면 px의 detail배로 그려 줄여 보여 준다(가장자리가 매끄럽다).
 */
export class PaintSurface {
  private readonly scene: Phaser.Scene;
  private readonly size: number;
  private readonly depth: number;
  private readonly key = `paint-surface-${(serial += 1)}`;
  private texture: Phaser.Textures.CanvasTexture | null = null;
  private image: Phaser.GameObjects.Image | null = null;

  constructor(scene: Phaser.Scene, size: number, depth: number) {
    this.scene = scene;
    this.size = size;
    this.depth = depth;
  }

  draw(center: Point, paints: readonly Paint[], detail: number): void {
    const scale = toPx(1) * Math.max(1, detail);
    const side = Math.ceil(this.size * scale);
    const texture = this.ensure(side);
    if (!texture || !this.image) return;
    const ctx = texture.context;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, side, side);
    ctx.setTransform(scale, 0, 0, scale, side / 2 - center.x * scale, side / 2 - center.y * scale);
    drawPaints(ctx, paints);
    texture.refresh();
    this.image
      .setPosition(toPx(center.x), toPx(center.y))
      .setScale(toPx(1) / scale)
      .setVisible(true);
  }

  hide(): void {
    this.image?.setVisible(false);
  }

  /**
   * 하얗게 칠하거나(on) 칠을 지운다. fill과 normal은 Phaser.TintModes의 채우기와 곱하기 값이다.
   * 땅의 위험에 맞아 다시 선 토리를 번쩍일 때 쓴다(새 계획 6.1, view/toriView.ts).
   */
  whiten(on: boolean, fill: number, normal: number): void {
    if (!this.image) return;
    if (on) this.image.setTint(0xffffff).setTintMode(fill);
    else this.image.clearTint().setTintMode(normal);
  }

  /** 그림 전체에 색을 곱하거나(color) 지운다(null). 불에 타는 몬스터를 붉게 번쩍일 때 쓴다(view/burnMarks.ts) */
  tint(color: number | null): void {
    if (!this.image) return;
    if (color === null) this.image.clearTint();
    else this.image.setTint(color);
  }

  /** 그림 전체의 투명도(0~1) */
  setAlpha(alpha: number): void {
    this.image?.setAlpha(alpha);
  }

  destroy(): void {
    this.image?.destroy();
    this.image = null;
    if (this.texture && this.scene.textures.exists(this.key)) this.scene.textures.remove(this.key);
    this.texture = null;
  }

  /** 해상도가 바뀌면(튜닝 패널의 그림 해상도) 캔버스를 다시 만든다 */
  private ensure(side: number): Phaser.Textures.CanvasTexture | null {
    if (this.texture && this.texture.width === side) return this.texture;
    this.destroy();
    this.texture = this.scene.textures.createCanvas(this.key, side, side);
    if (this.texture) this.image = this.scene.add.image(0, 0, this.key).setDepth(this.depth);
    return this.texture;
  }
}
