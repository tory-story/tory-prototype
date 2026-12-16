import type Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import { shotTexture } from './toriFrames';
import type { FrameShot } from './toriFrames';

/** 지난 토리의 그림 한 장. 자리는 모두 몸통 가운데에서 잰다(m) */
export interface FilmFrame {
  shot: FrameShot;
  /** 그림의 기준점 */
  offset: Point;
  /** 꼬리 끝(무기가 붙는 자리)과 거기서 꼬리를 따라 들어간 점 */
  tip: { tip: Point; back: Point } | null;
}

/**
 * 싸우는 동안 토리가 어떤 그림으로 보였는지를 회귀의 기록(sim/recall.ts)과 같은 번호로 적어 둔다. 잔상은 그때의 그림을 그대로 놓고, 되감을 때는
 * 거꾸로 넘긴다. 그래서 새 그림 없이 걷고 뛰고 치던 모습이 거꾸로 나온다.
 */
export class ToriFilm {
  private readonly frames: FilmFrame[] = [];

  /**
   * index번째 순간의 그림을 적는다. 그사이 빠진 순간(한 화면에 스텝이 둘 이상 돈 때)은 같은 그림으로 채운다. 프레임 없이 코드로 그린 장(null)이면
   * 앞의 그림을 이어 쓴다. 회귀해 기록이 짧아졌으면 그 뒤의 그림을 버린다.
   */
  record(index: number, frame: FilmFrame | null): void {
    if (this.frames.length > index + 1) this.frames.length = index + 1;
    const found = frame ?? this.frames.at(-1);
    if (!found) return;
    while (this.frames.length <= index) this.frames.push(found);
  }

  /** 그 순간의 그림. 적은 범위를 벗어나면 양 끝의 것을 준다 */
  at(index: number): FilmFrame | null {
    return this.frames[Math.max(0, Math.min(this.frames.length - 1, Math.round(index)))] ?? null;
  }
}

/** image를 그 장의 모습으로, 몸통 가운데가 at에 오게 놓는다. 그림을 찾지 못하면 숨기고 false를 준다 */
export function stampFrame(image: Phaser.GameObjects.Image, { shot, offset }: FilmFrame, at: Point, detail: number, grow = 1): boolean {
  const key = shotTexture(image.scene, shot, detail);
  if (!key) {
    image.setVisible(false);
    return false;
  }
  if (image.texture.key !== key) image.setTexture(key);
  const { place } = shot;
  image
    .setOrigin(place.originX, place.originY)
    .setPosition(toPx(at.x + offset.x * grow), toPx(at.y + offset.y * grow))
    .setScale(((toPx(place.width) * grow) / image.frame.width) * place.flip, (toPx(place.height) * grow) / image.frame.height)
    .setRotation(place.rotation)
    .setVisible(true);
  return true;
}
