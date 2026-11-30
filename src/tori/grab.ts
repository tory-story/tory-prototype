import type RAPIER from '@dimforge/rapier2d-compat';
import type { Point } from '../rooms/rooms';

/** 꼬리 끝으로 잡을 수 있는 것 */
export interface Grabbable {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  /** 가지처럼 움직이지 않는 것. 잡으면 매달린다. */
  readonly fixed: boolean;
}

/**
 * 꼬리 끝의 잡기와 걸기. 예전에는 끝 마디와 대상을 물리 관절로 이었다.
 * 2026-11-30에 꼬리를 물리 대신 자세로 움직이기로 하면서(PLAN 2.9) 잡기와 매달리기는 3단계에서 자세로 다시 만든다.
 * 그때까지는 아무것도 잡지 않는다. 조작 방식과 그리기가 쓰는 겉모양(near, holding, hooked)은 그대로 둔다.
 */
export class TailGrab {
  /** 지금 잡으면 잡히는 대상. 그리기 쪽에서 미리 보여 준다. */
  readonly near: Grabbable | null = null;
  readonly holding: Grabbable | null = null;
  /** 가지에 걸려 있는지 */
  readonly hooked: boolean = false;

  /** 들고 있거나, 놓았지만 아직 겹쳐 있어서 충돌 그룹을 맡고 있는지 */
  owns(_body: RAPIER.RigidBody): boolean {
    return false;
  }

  /** 자르기 전에 잡기를 정리하고, 잘린 꼬리와 함께 떨어질 물건을 준다 */
  detachForCut(): Grabbable | null {
    return null;
  }

  /** 대상의 겉에서 point에 가장 가까운 점 */
  static closestPoint({ collider }: Grabbable, point: Point): Point {
    return collider.projectPoint(point, true)?.point ?? collider.translation();
  }
}
