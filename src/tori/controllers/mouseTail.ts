import type { Point } from '../../rooms/rooms';
import type { InputState } from '../../sim/inputState';
import type { TailCommand } from '../tail';
import { aimPose, restCommand, withinReach } from './aim';
import type { TailContext, TailController } from './aim';

/** A 방식. 마우스 커서를 꼬리 끝의 목표점으로 삼는다. */
export class MouseTail implements TailController {
  target: Point | null = null;
  /** 상대 커서에서 몸통 중심으로부터 가상 커서까지 */
  private offset: Point | null = null;

  update(input: InputState, context: TailContext): TailCommand {
    const { mouse } = context.config;
    this.target = mouse.relative ? this.virtualCursor(input, context) : this.cursor(input, context);
    // 마우스를 아직 움직이지 않았으면 쉬는 자세로 둔다
    if (!this.target) return restCommand(context, input.held.pointerGrab);
    return { pose: aimPose(context, this.target), strength: 1, grab: input.held.pointerGrab, idle: false };
  }

  private cursor({ pointer, pointerActive }: InputState, context: TailContext): Point | null {
    this.offset = null;
    return pointerActive ? withinReach(context, pointer) : null;
  }

  /** 마우스가 움직인 만큼 옮긴다. 꼬리가 닿는 반경을 벗어나지 않고, 몸이 움직이면 같이 움직인다. */
  private virtualCursor({ pointerDelta }: InputState, context: TailContext): Point {
    const { sensitivity } = context.config.mouse;
    const center = context.tori.position;
    const from = this.offset ?? this.startOffset(context);
    const moved = {
      x: center.x + from.x + pointerDelta.x * sensitivity,
      y: center.y + from.y + pointerDelta.y * sensitivity,
    };
    const target = withinReach(context, moved);
    this.offset = { x: target.x - center.x, y: target.y - center.y };
    return target;
  }

  private startOffset({ tori }: TailContext): Point {
    const center = tori.position;
    const { tip } = tori.tail;
    return { x: tip.x - center.x, y: tip.y - center.y };
  }
}
