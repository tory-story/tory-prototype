import type Phaser from 'phaser';
import { PPM, VIEW_HEIGHT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { toMeters, toPx } from '../physics/world';
import { standDistance } from '../rooms/mapSheet';
import type { DuelData, Point, RoomData } from '../rooms/rooms';

/** 결투 중에 카메라를 붙잡아 두는 자리(m). 결투장의 왼쪽 끝과 오른쪽 끝, 결투장 바닥에 선 토리의 몸통 높이다. */
export interface CameraHold {
  left: number;
  right: number;
  standY: number;
}

/**
 * 결투 중에 카메라를 붙잡아 둘 자리. 화면 높이는 결투가 시작될 때 토리가 있던 높이가 아니라 결투장 바닥에서 잰다.
 * #8의 받침대에서 바로 떨어지면 토리가 바닥에서 2m 안의 공중에 있을 때 싸움이 시작되는데, 그때의 높이로 붙잡았더니
 * 화면이 1.4~1.7m 위에 멈춰 토리가 화면 아래 끝에 걸렸다(2026-12-09 사용자 지적, known-issues 97번).
 */
export function duelHold(
  duel: Pick<DuelData, 'left' | 'right' | 'floorY'> | null,
  torso: Pick<GameConfig['torso'], 'thickness' | 'clearance'>,
): CameraHold | null {
  return duel && { left: duel.left, right: duel.right, standY: duel.floorY - standDistance(torso) };
}

/**
 * 화면 가운데가 갈 x(m). 평상시에는 토리가 화면 왼쪽에서 anchorX(화면 폭에 대한 비율) 자리에 오게 오른쪽을 더 보여 주고,
 * look(보는 쪽으로 더 보여 주는 거리)을 더한다(2026-12-04 사용자 지시). 결투 중(hold)에는 화면이 결투장 밖으로 나가지 않아,
 * 결투장이 화면보다 좁으면 가운데에 멈추고 넓으면 그 차이만큼만 움직인다. 방의 끝에서 멈추는 것은 Phaser 카메라의 경계가 맡는다.
 */
export function cameraGoalX(
  toriX: number,
  look: number,
  halfWidth: number,
  anchorX: number,
  hold: Pick<CameraHold, 'left' | 'right'> | null,
): number {
  const x = toriX + (1 - 2 * anchorX) * halfWidth + look;
  if (!hold) return x;
  const [low, high] = [hold.left + halfWidth, hold.right - halfWidth];
  return low > high ? (hold.left + hold.right) / 2 : Math.min(high, Math.max(low, x));
}

/**
 * 화면 가운데를 몸통보다 얼마나 위에 둘지(m). camera.offsetY는 화면 높이 720에서 잰 값이라, 세로가 긴 창에서 화면이 높아지면(ui/viewFit.ts)
 * 늘어난 반높이만큼 더 올린다. 그래야 바닥 선이 화면 아래에서 1.0m 위에 그대로 있고, 늘어난 만큼은 위쪽이 더 보인다.
 */
export function viewOffsetY(offsetY: number, halfHeight: number): number {
  return offsetY + halfHeight - VIEW_HEIGHT / PPM / 2;
}

/** FollowCamera.update에 넘기는 것. 모두 없어도 되고, 없으면 서 있는 토리를 그대로 따라간다. */
export interface FollowOptions {
  /** 토리가 땅에 서 있는가. 없으면 서 있는 것으로 본다 */
  grounded?: boolean;
  /** 화면 가운데의 x(m)와 화면 가로 반폭(m)을 받아 끊기는 선을 걸치지 않는 x를 준다(rooms/sceneCuts.ts의 clampViewX) */
  clampX?: (centerX: number, halfWidth: number) => number;
  /** 결투 중이면 결투장(duelHold) */
  hold?: CameraHold | null;
  /** 화면의 아래 끝이 이 높이(y, m)보다 위로 올라가지 않는다(rooms/viewAreas.ts의 viewFloorAt). 결투 중에는 보지 않는다 */
  floor?: number | null;
  /** 가려던 화면 가운데와 화면의 반폭, 반높이(m)를 받아 맵 그림이 끝나는 쪽으로 밀지 않은 자리를 준다(rooms/viewAreas.ts의 confineView) */
  confine?: (goal: Point, half: Point) => Point;
}

/** 토리를 따라가는 카메라. 부드럽게 따라가는 정도가 화면 주사율에 따라 달라지지 않게 시간으로 계산한다. */
export class FollowCamera {
  private readonly camera: Phaser.Cameras.Scene2D.Camera;
  private x = 0;
  private y = 0;
  private look = 0;
  private placed = false;
  /** 마지막으로 땅에 섰을 때의 몸통 높이(m). 공중에서는 화면 높이를 여기에 붙잡는다 */
  private groundY = 0;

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
   * clampX는 가려던 자리에도 걸고, 화면에 놓을 때 한 번 더 건다. 따라가는 도중에도 끊기는 선 너머가 보이지 않는다.
   * hold가 있으면 결투 중이다(cameraGoalX). 결투 중에는 화면 높이를 결투장 바닥에 선 높이(hold.standY)에 두어,
   * 토리가 뛰어도 화면이 오르내리지 않는다(duelHold). confine은 가려던 자리를 옮기므로, 가둘 자리가 바뀌어도
   * 화면은 튀지 않고 따라가는 속도로 옮겨 간다.
   *
   * 공중에서는 화면 높이를 마지막으로 선 높이에 붙잡는다(camera.holdInAir, 2026-12-12 사용자 결정, known-issues 110번).
   * 공중에서도 몸통을 따라 올라갔더니 #9에서 대시 점프를 할 때마다 화면이 1.9m 올라가 바닥의 바위와 덩굴이 화면 아래로 밀려났다.
   * 슈퍼 마리오 월드처럼 내려선 뒤에야 새 높이로 옮겨 가고, 공중에서는 소닉처럼 몸통이 화면 위 끝이나 아래 끝의 여유 띠에 들어올 때만 따라간다.
   * 위로는 가려던 자리만 옮겨 confine이 맵 그림 위로 밀지 않게 하고, 아래로는 화면을 바로 옮겨 떨어지는 토리가 화면 밖으로 나가지 않게 한다.
   * 아래 끝의 여유는 내려선 뒤에도 지킨다. 높은 데서 떨어져 내려서면 마지막 한 걸음(최대 0.2m)과 내려설 때 몸이 눌리는 만큼
   * 몸통이 더 내려가는데, 공중에서만 지켰더니 #8의 받침대에서 떨어질 때 몸통이 화면 아래 끝에서 0.67m까지 내려갔다.
   */
  update(dt: number, target: Point, facing: number, { camera }: GameConfig, options: FollowOptions = {}): void {
    const { grounded = true, clampX = (x: number) => x, hold = null, floor = null, confine = (goal: Point) => goal } = options;
    const step = (seconds: number): number => (this.placed ? 1 - Math.exp(-dt / Math.max(seconds, 1e-3)) : 1);
    const halfWidth = toMeters(this.camera.width / this.camera.zoom / 2);
    const halfHeight = toMeters(this.camera.height / this.camera.zoom / 2);
    const air = camera.holdInAir && !grounded;
    // 공중에서 방에 들어오거나 장면이 바뀌면(placed가 아니면) 붙잡을 높이가 없어 지금 높이에서 시작한다
    if (!air || !this.placed) this.groundY = target.y;
    let goalY = (hold?.standY ?? this.groundY) - viewOffsetY(camera.offsetY, halfHeight);
    // 바닥 밑의 물건을 보여 주는 자리에서는 높은 데 올라도 화면의 아래 끝을 붙잡아 둔다. 뛰어서 화면 위 끝에 가까워지면 아래의 줄이 따라 올린다
    if (floor !== null && !hold) goalY = Math.max(goalY, floor - halfHeight);
    if (air && !hold) goalY = Math.min(goalY, target.y + halfHeight - camera.airTopMargin);
    this.look += (facing * camera.lookAhead - this.look) * step(camera.lookSeconds);
    const goal = confine(
      { x: clampX(cameraGoalX(target.x, this.look, halfWidth, camera.anchorX, hold), halfWidth), y: goalY },
      { x: halfWidth, y: halfHeight },
    );
    this.x += (goal.x - this.x) * step(camera.followSeconds);
    this.y += (goal.y - this.y) * step(camera.followSecondsY);
    if (camera.holdInAir) this.y = Math.max(this.y, target.y + camera.airBottomMargin - halfHeight);
    this.placed = true;
    this.camera.centerOn(toPx(clampX(this.x, halfWidth)), toPx(this.y));
  }
}
