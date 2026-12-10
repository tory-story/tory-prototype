import { attackMove } from '../config/moves';
import type { Tori } from '../tori/body';
import type { TailCommand } from '../tori/tail';

/**
 * 토리가 이번 스텝에 한 움직임 가운데 소리를 붙이는 것(src/audio/cues.ts). 화면에는 알리지 않는다.
 * swing은 꼬리 공격이 칠 수 있는 구간에 들어선 순간이고, 근접 강타 무기의 내려찍기는 heavy-swing, 숨은 무기의 독니 공격은 bite다.
 * land는 config의 sound.landFrom(m/s) 이상의 빠르기로 땅에 닿았을 때만이다. 계단 한 칸을 내려설 때마다 나지 않게 한다.
 */
export type MoveEvent = 'swing' | 'heavy-swing' | 'bite' | 'dash' | 'jump' | 'land';

/**
 * 스텝마다 토리의 상태를 보고 바뀐 순간을 사건으로 고른다. 꼬리를 치는 구간(command.strike)은 B 방식만 알려 주므로
 * A 방식(마우스)에서는 꼬리 공격 소리가 나지 않는다(A는 다듬지 않는다, CLAUDE.md 3번).
 * 방을 다시 만들면 토리가 새로 생기므로 reset을 부른다.
 */
export class MoveCues {
  private striking = false;
  private dashing = false;
  private dashJumping = false;

  step(tori: Tori, command: TailCommand, ownMoves: boolean, landFrom: number): MoveEvent[] {
    const events: MoveEvent[] = [];
    const striking = command.strike === true;
    if (striking && !this.striking) {
      if (command.mouth) events.push('bite');
      else events.push(attackMove(tori.weapon.id, ownMoves) === 'heavyChop' ? 'heavy-swing' : 'swing');
    }
    this.striking = striking;

    const { motion } = tori;
    if (motion.jumped) events.push('jump');
    // 점프하고 곧 대시를 누르면 대시가 아니라 대시 점프로 바뀐다(motion.ts의 upgradeToDashJump). 그때도 대시 소리를 낸다.
    // 대시하다 뛰어 대시 점프가 되면(launchDashJump) 대시 소리는 이미 냈고 점프 소리만 난다
    const dashJumping = motion.inDashJump;
    if ((tori.dashing && !this.dashing) || (dashJumping && !this.dashJumping && !motion.jumped)) events.push('dash');
    this.dashing = tori.dashing;
    this.dashJumping = dashJumping;
    if (landFrom > 0 && motion.landingSpeed >= landFrom) events.push('land');
    return events;
  }

  reset(): void {
    this.striking = false;
    this.dashing = false;
    this.dashJumping = false;
  }
}
