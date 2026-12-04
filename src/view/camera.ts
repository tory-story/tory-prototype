import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toMeters, toPx } from '../physics/world';
import type { Point, RoomData } from '../rooms/rooms';

/** 토리를 따라가는 카메라. 부드럽게 따라가는 정도가 화면 주사율에 따라 달라지지 않게 시간으로 계산한다. */
export class FollowCamera {
  private readonly camera: Phaser.Cameras.Scene2D.Camera;
  private x = 0;
  private y = 0;
  private look = 0;
  private placed = false;

  constructor(camera: Phaser.Cameras.Scene2D.Camera) {
    this.camera = camera;
  }

  /** 방에 들어올 때. 다음 update에서 토리에게 바로 옮겨 간다. */
  enterRoom({ bounds }: RoomData): void {
    const [width, height] = [bounds.right - bounds.left, bounds.bottom - bounds.top];
    this.camera.setBounds(toPx(bounds.left), toPx(bounds.top), toPx(width), toPx(height));
    this.placed = false;
  }

  /** 장면 전환(PLAN 10절 묶음 차)에서 화면이 가장 어두울 때. 다음 update에서 토리에게 바로 옮겨 간다. */
  jump(): void {
    this.placed = false;
  }

  /**
   * clampX는 화면 가운데의 x(m)와 화면 가로 반폭(m)을 받아 끊기는 선을 걸치지 않는 x를 준다(rooms/sceneCuts.ts의 clampViewX).
   * 따라가는 계산은 그대로 두고 화면에 놓을 때만 가둔다.
   */
  update(
    dt: number,
    target: Point,
    facing: number,
    { camera }: GameConfig,
    clampX: (centerX: number, halfWidth: number) => number = (x) => x,
  ): void {
    const step = (seconds: number): number => (this.placed ? 1 - Math.exp(-dt / Math.max(seconds, 1e-3)) : 1);
    this.look += (facing * camera.lookAhead - this.look) * step(camera.lookSeconds);
    this.x += (target.x - this.x) * step(camera.followSeconds);
    this.y += (target.y - camera.offsetY - this.y) * step(camera.followSecondsY);
    this.placed = true;
    const halfWidth = toMeters(this.camera.width / this.camera.zoom / 2);
    this.camera.centerOn(toPx(clampX(this.x + this.look, halfWidth)), toPx(this.y));
  }
}
