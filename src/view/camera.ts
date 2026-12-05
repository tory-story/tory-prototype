import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toMeters, toPx } from '../physics/world';
import type { Point, RoomData } from '../rooms/rooms';

/** 결투 중에 카메라를 붙잡아 두는 결투장의 왼쪽 끝과 오른쪽 끝(m) */
export interface CameraHold {
  left: number;
  right: number;
}

/**
 * 화면 가운데가 갈 x(m). 평상시에는 토리가 화면 왼쪽에서 anchorX(화면 폭에 대한 비율) 자리에 오게 오른쪽을 더 보여 주고,
 * look(보는 쪽으로 더 보여 주는 거리)을 더한다(2026-12-04 사용자 지시). 결투 중(hold)에는 화면이 결투장 밖으로 나가지 않아,
 * 결투장이 화면보다 좁으면 가운데에 멈추고 넓으면 그 차이만큼만 움직인다. 방의 끝에서 멈추는 것은 Phaser 카메라의 경계가 맡는다.
 */
export function cameraGoalX(toriX: number, look: number, halfWidth: number, anchorX: number, hold: CameraHold | null): number {
  const x = toriX + (1 - 2 * anchorX) * halfWidth + look;
  if (!hold) return x;
  const [low, high] = [hold.left + halfWidth, hold.right - halfWidth];
  return low > high ? (hold.left + hold.right) / 2 : Math.min(high, Math.max(low, x));
}

/** 토리를 따라가는 카메라. 부드럽게 따라가는 정도가 화면 주사율에 따라 달라지지 않게 시간으로 계산한다. */
export class FollowCamera {
  private readonly camera: Phaser.Cameras.Scene2D.Camera;
  private x = 0;
  private y = 0;
  private look = 0;
  private placed = false;
  /** 결투가 시작될 때의 높이. 결투 중에는 토리가 뛰어도 화면이 오르내리지 않는다. */
  private heldY: number | null = null;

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
   * 가려던 자리에도 걸고, 화면에 놓을 때 한 번 더 건다. 따라가는 도중에도 선 너머가 보이지 않는다. hold가 있으면 결투 중이다(cameraGoalX).
   * confine은 가려던 화면 가운데와 화면의 반폭, 반높이(m)를 받아 맵 그림이 끝나는 쪽으로 밀지 않은 자리를 준다(rooms/viewAreas.ts의 confineView).
   * 가려던 자리를 옮기므로, 가둘 자리가 바뀌어도 화면은 튀지 않고 따라가는 속도로 옮겨 간다.
   */
  update(
    dt: number,
    target: Point,
    facing: number,
    { camera }: GameConfig,
    clampX: (centerX: number, halfWidth: number) => number = (x) => x,
    hold: CameraHold | null = null,
    confine: (goal: Point, half: Point) => Point = (goal) => goal,
  ): void {
    const step = (seconds: number): number => (this.placed ? 1 - Math.exp(-dt / Math.max(seconds, 1e-3)) : 1);
    const halfWidth = toMeters(this.camera.width / this.camera.zoom / 2);
    const halfHeight = toMeters(this.camera.height / this.camera.zoom / 2);
    this.look += (facing * camera.lookAhead - this.look) * step(camera.lookSeconds);
    if (!hold) this.heldY = null;
    else this.heldY ??= target.y - camera.offsetY;
    const goal = confine(
      { x: clampX(cameraGoalX(target.x, this.look, halfWidth, camera.anchorX, hold), halfWidth), y: this.heldY ?? target.y - camera.offsetY },
      { x: halfWidth, y: halfHeight },
    );
    this.x += (goal.x - this.x) * step(camera.followSeconds);
    this.y += (goal.y - this.y) * step(camera.followSecondsY);
    this.placed = true;
    this.camera.centerOn(toPx(clampX(this.x, halfWidth)), toPx(this.y));
  }
}
