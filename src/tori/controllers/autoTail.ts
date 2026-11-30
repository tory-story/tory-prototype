import { FIXED_DT } from '../../config/defaults';
import type { Point } from '../../rooms/rooms';
import type { InputState } from '../../sim/inputState';
import { smoothstep } from '../follow';
import { TailGrab } from '../grab';
import type { Grabbable } from '../grab';
import type { TailCommand } from '../tail';
import { aimPose, raisedPose, restCommand } from './aim';
import type { TailContext, TailController } from './aim';

/**
 * B 방식. 평소에는 쉬는 자세로 저절로 살랑이고, 키를 누르면 휘두르거나 잡으러 간다.
 * 휘두르기의 곡선과 닿는 범위는 2단계에서 새 꼬리(0.83m)에 맞춰 다시 짠다. 지금은 예전 곡선을 자세 추종으로 따라간다.
 */
export class AutoTail implements TailController {
  target: Point | null = null;
  /** 휘두르기를 시작한 뒤 지난 시간. 휘두르지 않으면 null이다. */
  private swing: number | null = null;
  /** 잡으러 가는 대상 */
  private chosen: Grabbable | null = null;

  /** 휘두르는 중인지. 타격 판정은 이때만 한다. */
  get swinging(): boolean {
    return this.swing !== null;
  }

  update(input: InputState, context: TailContext): TailCommand {
    const { tori } = context;
    this.target = null;
    this.advanceSwing(input.pressed.attack && !tori.grab.hooked, context);
    this.chosen = input.held.grab ? this.choose(context) : null;

    if (this.swing !== null) return this.swingCommand(this.swing, input.held.grab, context);
    if (tori.grab.holding) return this.aim(this.carryPoint(context), input.held.grab, context);
    // 끝이 아니라 밑동에서 가까운 점을 노린다. 끝에서 가까운 점은 끝이 지나칠 때 함께 밀려간다.
    if (this.chosen) return this.aim(TailGrab.closestPoint(this.chosen, tori.tail.hip), input.held.grab, context);
    return restCommand(context, input.held.grab);
  }

  private aim(target: Point, grab: boolean, context: TailContext): TailCommand {
    this.target = target;
    return { pose: aimPose(context, target), strength: 1, grab, idle: false };
  }

  // ---- 휘두르기 ----

  private advanceSwing(pressed: boolean, { config, tori }: TailContext): void {
    const { windSeconds, strikeSeconds, recoverSeconds } = config.auto;
    if (this.swing !== null) {
      this.swing += FIXED_DT;
      if (this.swing >= windSeconds + strikeSeconds + recoverSeconds || tori.grab.hooked) this.swing = null;
    }
    if (pressed && this.swing === null) this.swing = 0;
  }

  /** 뒤로 젖혔다가 앞으로 넘기고 쉬는 자세로 돌아온다 */
  private swingCommand(time: number, grab: boolean, context: TailContext): TailCommand {
    const { auto } = context.config;
    const rest = context.tori.tail.restPose(context.tori.turn);
    const wind = raisedPose(context, auto.windRaiseDeg, auto.windCurlDeg);
    const strike = raisedPose(context, auto.strikeRaiseDeg, auto.strikeCurlDeg);
    const strikeEnd = auto.windSeconds + auto.strikeSeconds;
    const chop = auto.windSeconds + auto.chopSeconds;
    if (time < auto.windSeconds) return { pose: blend(rest, wind, smoothstep(time / auto.windSeconds)), strength: 1, grab, idle: false };
    if (time < strikeEnd) {
      // 목표를 한 번에 앞으로 옮기고, 얼마나 빨리 따라갈지는 꼬리의 추종 빠르기에 auto.strikePower를 곱해 정한다
      const pose = time < chop ? raisedPose(context, auto.strikeRaiseDeg, auto.sweepCurlDeg) : strike;
      return { pose, strength: auto.strikePower, grab, idle: false };
    }
    return { pose: blend(strike, rest, smoothstep((time - strikeEnd) / auto.recoverSeconds)), strength: 1, grab, idle: false };
  }

  // ---- 잡기 ----

  /**
   * 밑동에서 가장 가까운 잡을 수 있는 것. 등진 쪽은 더 먼 것으로 치고, 공중에서는 가지를 먼저 고른다.
   * 노리던 것은 다른 것이 뚜렷이 더 가까울 때만 바꾼다.
   */
  private choose({ tori, config, grabbables }: TailContext): Grabbable | null {
    if (tori.grab.holding) return tori.grab.holding;
    const { reachFactor, behindPenalty, switchMargin } = config.auto;
    const { hip } = tori.tail;
    const center = tori.position;
    // 자르지 않은 꼬리의 길이로 잰다. 짧아진 꼬리의 길이로 재면 달려가며 뛸 때 미리 뻗을 시간이 모자라 가지를 놓친다.
    const { baseLinks, sections, linksPerSection, linkLength } = config.tail;
    const reach = (baseLinks + sections * linksPerSection) * linkLength * reachFactor;
    const ahead = (target: Grabbable): boolean => (target.body.translation().x - center.x) * tori.facing >= 0;

    const inReach = grabbables
      .map((target) => {
        const { x, y } = TailGrab.closestPoint(target, hip);
        const distance = Math.hypot(x - hip.x, y - hip.y);
        const penalty = ahead(target) ? 0 : behindPenalty;
        return { target, distance, score: distance + penalty - (target === this.chosen ? switchMargin : 0) };
      })
      .filter(({ distance }) => distance <= reach);
    const branches = tori.grounded ? [] : inReach.filter(({ target }) => target.fixed);
    const candidates = branches.length > 0 ? branches : inReach;
    if (candidates.length === 0) return null;
    return candidates.reduce((best, next) => (next.score < best.score ? next : best)).target;
  }

  /** 들고 있을 때 꼬리 끝을 둘 자리(몸통 위) */
  private carryPoint({ tori, config }: TailContext): Point {
    const { x, y } = tori.position;
    return { x: x - config.auto.carryBack * tori.turn, y: y - config.auto.carryUp };
  }
}

function blend(from: number[], to: number[], t: number): number[] {
  return from.map((angle, i) => angle + (to[i] - angle) * t);
}
