import { FIXED_DT } from '../../config/defaults';
import type { GameConfig } from '../../config/defaults';
import type { Point } from '../../rooms/rooms';
import type { InputState } from '../../sim/inputState';
import { TailGrab } from '../grab';
import type { Grabbable } from '../grab';
import { attackMove, BITE_MOVE } from '../../config/moves';
import type { MoveName } from '../../config/moves';
import { MovePlayer } from '../moves';
import type { TailCommand } from '../tail';
import { aimPose, restCommand } from './aim';
import type { TailContext, TailController } from './aim';
import { linkCount } from '../sections';

/**
 * B 방식. 평소에는 쉬는 자세로 저절로 살랑이고, 키를 누르면 공격 동작을 재생하거나 잡으러 간다.
 * 공격은 몸 전체로 한다(2026-11-30 밤 사용자 결정, PLAN 7.3). 몸을 말며 반 바퀴 돌아 꼬리로 후려치고(1타),
 * 2타(다시 눌러 내려찍기)는 2026-12-15에 뺐다. 근접 강타 무기는 느리게 한 번 내려찍고,
 * 빠른 무기는 짧게 친다(2026-12-07). 깨물기 키(bite)는 꼬리에 무엇을 달았든 독니로 문다(2026-12-16). 자세는 src/config/moves.ts에 있다.
 * 꼬리 공격과 깨물기는 한 몸이 하는 공격이라 기억하는 칸과 다시 칠 수 있는 간격을 함께 쓴다. 번갈아 눌러도 더 빨리 치지 못한다.
 *
 * 휘두르기는 세 토막이다. 치기 전과 치는 구간은 끊지 못하고, 친 뒤의 되돌아서는 동작은 다음 휘두르기(auto.againSeconds)나 칠 쪽의 반대로
 * 걷고 대시하는 것(auto.leaveSeconds)으로 끊는다. 아직 휘두를 수 없을 때 누른 공격 키는 auto.bufferSeconds 동안 기억한다(2026-12-15 사용자 결정).
 */
export class AutoTail implements TailController {
  target: Point | null = null;
  /** 재생 중인 공격 동작. 없으면 null이다. */
  private player: MovePlayer | null = null;
  /** 잡으러 가는 대상 */
  private chosen: Grabbable | null = null;

  /** 공격 동작 중에 꼬리로 칠 수 있는 구간인지 */
  get swinging(): boolean {
    return this.striking;
  }

  /** 지금 재생 중인 공격 동작의 이름. 없으면 null이다. */
  get move(): string | null {
    return this.player?.name ?? null;
  }

  /**
   * 재생 중인 공격 동작의 이름, 시작한 뒤 지난 시간(초), 칠 쪽. 없으면 null이다. 그리는 쪽이 공격 프레임의 장을 고를 때 쓴다(view/toriView.ts).
   * 지난 시간은 동작의 시간이라 빠르기 배율이 곱해져 있고, 돌아서는 중에 쳐서 칠 쪽으로 먼저 돌아서는 동안은 음수다.
   */
  get playing(): { name: MoveName; elapsed: number; side: 1 | -1 } | null {
    const { player } = this;
    return player ? { name: player.name, elapsed: player.elapsed, side: player.side } : null;
  }

  private striking = false;
  /** 눌러 둔 공격 키를 기억하는 남은 시간(초)과, 그것이 깨물기 키인지. 나중에 누른 키가 이긴다 */
  private queued = 0;
  private queuedBite = false;
  /** 마지막 휘두르기의 치는 구간이 끝난 뒤 지난 시간(초). 치기 전과 치는 동안은 0이다. 동작을 끊어도 이어서 세므로, 끊어서 더 빨리 칠 수는 없다. */
  private sinceStruck = Infinity;

  recoil(): void {
    this.player?.recoil();
  }

  forget(): void {
    this.queued = 0;
  }

  update(input: InputState, context: TailContext): TailCommand {
    const { tori, config } = context;
    this.target = null;
    this.queued = Math.max(0, this.queued - FIXED_DT);
    if (this.leaving(input, config)) {
      // 물러나는 것이 더 나중의 뜻이라, 그 전에 눌러 둔 공격은 잊는다. 남겨 두면 물러나다 말고 등 뒤로 헛휘두른다
      this.player = null;
      this.queued = 0;
    }
    if (input.pressed.attack || input.pressed.bite) {
      this.queued = Math.max(config.auto.bufferSeconds, FIXED_DT);
      this.queuedBite = input.pressed.bite;
    }
    if (tori.grab.hooked) this.player = null;
    else if (this.queued > 0 && this.sinceStruck >= config.auto.againSeconds - 1e-9) {
      // 꼬리 공격은 단 무기마다 시작하는 동작이 다르다(config/moves.ts의 WEAPON_MOVES). 설정의 weapon.ownMoves를 끄면 모두 맨꼬리의 동작이다.
      const name = this.queuedBite ? BITE_MOVE : attackMove(tori.weapon.id, config.weapon.ownMoves);
      this.player = new MovePlayer(name, tori.facing, tori.turn, tori.turnRate);
      this.queued = 0;
      this.sinceStruck = 0;
    }
    this.chosen = input.held.grab ? this.choose(context) : null;

    // 무는 빠르기는 꼬리에 단 무기가 아니라 독니의 것이다
    const speed = this.player?.name === BITE_MOVE ? config.weaponHidden.speed : tori.weapon.speed;
    const frame = this.player?.step(FIXED_DT, config, speed) ?? null;
    if (!frame) this.player = null;
    if (!this.player || this.player.struck) this.sinceStruck += FIXED_DT;
    this.striking = frame?.striking ?? false;
    if (frame) {
      const pose = MovePlayer.tailPose(frame, tori.tail.links.length, frame.body.turn);
      return {
        pose,
        strength: config.auto.strikePower,
        grab: input.held.grab,
        idle: false,
        strike: frame.striking,
        mouth: frame.mouth,
        body: frame.body,
      };
    }
    if (tori.grab.holding) return this.aim(this.carryPoint(context), input.held.grab, context);
    // 끝이 아니라 밑동에서 가까운 점을 노린다. 끝에서 가까운 점은 끝이 지나칠 때 함께 밀려간다.
    if (this.chosen) return this.aim(TailGrab.closestPoint(this.chosen, tori.tail.hip), input.held.grab, context);
    return restCommand(context, input.held.grab);
  }

  /** 치는 구간이 끝났고, 이동 키로 칠 쪽의 반대를 누르고 있는지. 대시도 누른 쪽으로 나가므로(tori/body.ts) 이동 키만 본다. */
  private leaving({ moveX }: InputState, { auto }: GameConfig): boolean {
    const { player } = this;
    return player !== null && player.struck && this.sinceStruck >= auto.leaveSeconds - 1e-9 && moveX * player.side < 0;
  }

  private aim(target: Point, grab: boolean, context: TailContext): TailCommand {
    this.target = target;
    return { pose: aimPose(context, target), strength: 1, grab, idle: false };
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
    const reach = linkCount(config.tail, config.tail.sections) * config.tail.linkLength * reachFactor;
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
