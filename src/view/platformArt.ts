import Phaser from 'phaser';
import { PLATFORM_PICTURE } from '../art/propPictures';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';

/**
 * 임시 발판(주황과 흰 빗금, view/roomView.ts의 drawTemporary)을 쇠 발판 그림으로 그린다(2026-12-16 연출 담당). 발판의 길이는 그대로 두고
 * 그림을 가로로만 늘이고 줄인다. 그림의 위 끝을 발판 윗면에 맞추고, 높이는 설정의 frames.platformArtHeight(m)다.
 * 설정을 껐거나 그림을 불러오지 못했으면 쓰지 않는다(ready가 false).
 */
export function platformArtReady(scene: Phaser.Scene, { frames }: GameConfig): boolean {
  return frames.platformArt && scene.textures.exists(PLATFORM_PICTURE.key);
}

/** 볼록 다각형의 둘레 네모(m). 임시 발판은 네모라 이것이 발판이다 */
export function boundsOf(points: readonly Point[]): { left: number; right: number; top: number; bottom: number } {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

/**
 * 발판의 윗변(x가 커지는 쪽으로 가는 가장 긴 변)과 두께. 비탈진 발판은 윗변을 따라 그림을 기울인다. center는 윗변 가운데(m), length는 길이(m),
 * angle은 기운 각(라디안), thick는 넓이를 윗변 길이로 나눈 두께(m)다
 */
export function topEdgeOf(points: readonly Point[]): { center: Point; length: number; angle: number; thick: number } {
  let best: [Point, Point] = [points[0], points[1 % points.length]];
  let longest = -1;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (b.x > a.x && length > longest) {
      longest = length;
      best = [a, b];
    }
  });
  const [a, b] = best;
  let area = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    area += p.x * q.y - q.x * p.y;
  });
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, length, angle: Math.atan2(b.y - a.y, b.x - a.x), thick: Math.abs(area) / 2 / Math.max(length, 1e-6) };
}

/** 발판 하나를 그림 한 장으로 놓는다. center는 윗면 가운데(m), width는 길이(m)다 */
export function placePlatform(
  image: Phaser.GameObjects.Image,
  center: Point,
  width: number,
  config: GameConfig,
  rotation = 0,
  alpha = 1,
): Phaser.GameObjects.Image {
  return image
    .setOrigin(0.5, 0)
    .setPosition(toPx(center.x), toPx(center.y))
    .setDisplaySize(toPx(width), toPx(config.frames.platformArtHeight))
    .setRotation(rotation)
    .setAlpha(alpha)
    .setVisible(true);
}

/** 프레임마다 다시 놓는 발판들(보스전의 위쪽 발판처럼 움직이는 것). begin으로 시작해 place로 놓고, end가 남은 그림을 숨긴다 */
export class PlatformPool {
  private readonly images: Phaser.GameObjects.Image[] = [];
  private used = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly depth: number,
  ) {}

  begin(): void {
    this.used = 0;
  }

  place(center: Point, width: number, config: GameConfig, rotation = 0, alpha = 1): void {
    if (this.used >= this.images.length) this.images.push(this.scene.add.image(0, 0, PLATFORM_PICTURE.key).setDepth(this.depth));
    placePlatform(this.images[this.used], center, width, config, rotation, alpha);
    this.used += 1;
  }

  end(): void {
    for (let i = this.used; i < this.images.length; i += 1) this.images[i].setVisible(false);
  }

  destroy(): void {
    for (const image of this.images) image.destroy();
  }
}
