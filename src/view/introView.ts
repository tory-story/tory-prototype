import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';

/**
 * 오프닝 뒤 첫 판의 줌(2026-12-15 연출 담당). 판이 열리면 화면을 토리 쪽으로 당겨(설정의 intro.zoom) 시작하고,
 * 토리가 오른쪽으로 갈수록 원래 화면으로 넓힌다. 카메라가 토리를 따라가는 방식(view/camera.ts)은 그대로이고 화면의 배율만 바뀐다.
 * 가장 멀리 간 자리로 재므로 왼쪽으로 돌아가도 다시 당겨지지 않고, 원래 화면이 된 뒤에는 끝난다.
 */
export class IntroZoom {
  private readonly camera: Phaser.Cameras.Scene2D.Camera;
  private startX: number | null = null;
  private farthest = 0;
  private done = false;

  constructor(camera: Phaser.Cameras.Scene2D.Camera) {
    this.camera = camera;
  }

  /** 끝났으면(원래 화면이 됐으면) true */
  get finished(): boolean {
    return this.done;
  }

  /** x는 토리 몸통의 가로 자리(m)다. 카메라가 토리를 따라가기 전에 불러 그 배율로 따라가게 한다 */
  update(x: number, { intro }: GameConfig): void {
    if (this.done) return;
    if (!intro.enabled) {
      this.finish();
      return;
    }
    if (this.startX === null) this.startX = x;
    this.farthest = Math.max(this.farthest, x - this.startX);
    const t = Math.min(1, Math.max(0, this.farthest / Math.max(intro.zoomDistance, 1e-3)));
    const eased = t * t * (3 - 2 * t);
    this.camera.setZoom(1 + (Math.max(1, intro.zoom) - 1) * (1 - eased));
    if (t >= 1) this.finish();
  }

  private finish(): void {
    this.done = true;
    this.camera.setZoom(1);
  }
}
