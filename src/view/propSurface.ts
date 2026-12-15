import type Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Paint } from '../tori/paint';
import { PaintSurface } from './paintSurface';

/** 화면 가장자리에서 이만큼(m) 벗어난 것까지는 그린다. 카메라의 보이는 범위는 지난 프레임의 값이라 여유를 둔다. */
const MARGIN = 1.5;

/**
 * 길의 물건(덫 식물, 바위, 경비 몬스터) 하나를 그리는 캔버스. 그림은 src/art/가 도형 목록으로 만들고, 여기서는 PaintSurface에
 * 세 가지만 더한다. 화면에 걸치지 않으면 도형 목록을 만들지도 칠하지도 않고 숨긴다(캔버스를 칠해 텍스처로 올리는 데 값이 든다).
 * 부르는 쪽이 그림의 표(stamp)를 주면, 표가 지난번과 같은 동안에는 다시 칠하지 않는다(가만히 있는 바위, 느리게 숨 쉬는 식물).
 * 그림 전체의 투명도를 줄 수 있다(쓰러진 경비가 흐려진다).
 */
export class PropSurface {
  private readonly scene: Phaser.Scene;
  private readonly surface: PaintSurface;
  private readonly size: number;
  /** 지금 캔버스에 칠해져 있는 그림의 표와 해상도. 숨겼거나 표 없이 그렸으면 null이다. */
  private drawn: string | number | null = null;
  private drawnDetail = 0;

  /** size는 캔버스 한 변(m), depth는 그리는 순서다 */
  constructor(scene: Phaser.Scene, size: number, depth: number) {
    this.scene = scene;
    this.size = size;
    this.surface = new PaintSurface(scene, size, depth);
  }

  /**
   * center를 캔버스의 가운데에 놓고 make가 준 도형을 그린다. 화면 밖이거나 다 흐려졌으면 숨긴다.
   * stamp를 주면 그 값이 지난번과 같은 동안에는 다시 칠하지 않는다. 그동안 center는 바뀌지 않아야 한다.
   */
  show(center: Point, make: () => readonly Paint[], detail: number, alpha = 1, stamp: string | number | null = null): void {
    if (alpha <= 0.004 || !this.onScreen(center)) {
      this.hide();
      return;
    }
    if (stamp === null || stamp !== this.drawn || detail !== this.drawnDetail) {
      this.surface.draw(center, make(), detail);
      this.drawn = stamp;
      this.drawnDetail = detail;
    }
    this.surface.setAlpha(Math.min(1, alpha));
  }

  /** 그림 전체에 색을 곱하거나(color) 지운다(null) */
  tint(color: number | null): void {
    this.surface.tint(color);
  }

  hide(): void {
    this.surface.hide();
    this.drawn = null;
  }

  destroy(): void {
    this.surface.destroy();
  }

  private onScreen(center: Point): boolean {
    const view = this.scene.cameras.main.worldView;
    // 첫 프레임에는 범위가 아직 비어 있다. 그때는 그린다.
    if (view.width <= 0 || view.height <= 0) return true;
    const half = toPx(this.size / 2 + MARGIN);
    const [x, y] = [toPx(center.x), toPx(center.y)];
    return x + half >= view.x && x - half <= view.right && y + half >= view.y && y - half <= view.bottom;
  }
}
