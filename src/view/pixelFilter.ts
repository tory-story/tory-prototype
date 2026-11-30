import type Phaser from 'phaser';

/**
 * 화면 전체를 칸으로 묶어 도트처럼 보이게 하는 설정(view.pixelSize, PLAN 10절 2단계 묶음 바).
 * Phaser 4의 Blocky 필터는 칸 안의 색을 섞지 않고 한 점의 색으로 칠한다. 팀이 도트와 일반 그래픽을 견주어 보게 하려는 것이고 기본은 끔이다.
 * 화면 좌표에서 칸을 나눠야 해서 카메라의 external 목록에 넣는다.
 */
export class PixelFilter {
  private readonly camera: Phaser.Cameras.Scene2D.Camera;
  private filter: Phaser.Filters.Blocky | null = null;

  constructor(camera: Phaser.Cameras.Scene2D.Camera) {
    this.camera = camera;
  }

  /** size는 칸 한 변의 게임 화면 px이다. 2보다 작으면 끈다. */
  update(size: number): void {
    const s = Math.round(size);
    if (s < 2) {
      if (this.filter) this.camera.filters.external.remove(this.filter);
      this.filter = null;
      return;
    }
    if (!this.filter) this.filter = this.camera.filters.external.addBlocky({ size: s });
    else if (this.filter.size.x !== s) this.filter.size = { x: s, y: s };
  }
}
