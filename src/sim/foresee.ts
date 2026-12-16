import type RAPIER from '@dimforge/rapier2d-compat';
import { FIXED_DT } from '../config/defaults';
import type { Point } from '../rooms/rooms';
import { boxOverlaps } from './opponent';
import type { Box } from './opponent';

/** 토리에게 올 수 있는 공격 하나 */
export interface Threat {
  /** 스텝마다 같은 공격인지 알아보는 것. 지난 스텝의 자리와 비교해 빠르기를 잰다 */
  source: unknown;
  box: Box;
  damage: number;
  /** 처음 한 번의 대본 사건 전에는 체력의 하한에 막히는지(Duel.wound의 guarded) */
  guarded: boolean;
  /** 아직 예고 중이면 판정이 나올 때까지 남은 시간(초). 나와 있으면 0이다 */
  wait: number;
}

/**
 * 공격이 곧 닿을지 미리 본다(sim/recall.ts의 위기). 공격과 토리가 지금 빠르기 그대로 lead초를 더 움직이면 겹치는지로 정한다. 판정 상자를 크기로
 * 키우는 대신 시간으로 키운 것이다. 크기로 키우면 피하고 있는 공격에도 자주 멈춘다(1.5m로 키우면 한 판에 1.6번). 0.05초로 쟀을 때는 미리 본 것의
 * 83%가 실제로 맞았고 피할 수 있었는데 멈춘 것은 네 판에 한 번이었다(2026-12-16, 사람 흉내 봇).
 */
export class Foresight {
  private seen = new Map<unknown, Point>();
  private at: Point | null = null;

  /** 스텝마다 한 번 부른다. lead초 안에 닿을 공격 가운데 fatal이 참인 첫째 것을 준다 */
  coming(threats: readonly Threat[], tori: { position: Point; colliders: readonly RAPIER.Collider[] }, lead: number, fatal: (threat: Threat) => boolean): Threat | null {
    const { position } = tori;
    const mine = this.at ? { x: (position.x - this.at.x) / FIXED_DT, y: (position.y - this.at.y) / FIXED_DT } : { x: 0, y: 0 };
    const before = this.seen;
    this.at = position;
    this.seen = new Map(threats.map(({ source, box }) => [source, { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }]));
    for (const threat of threats) {
      const { source, box, wait } = threat;
      if (wait > lead || !fatal(threat)) continue;
      const now = this.seen.get(source) as Point;
      // 예고 중에는 상자가 아직 나오지 않았으므로 상대는 선 채로 본다. 막 생긴 공격은 지난 자리가 없어 이번 스텝만 선 것으로 본다
      const last = wait > 0 ? now : (before.get(source) ?? now);
      const its = { x: (now.x - last.x) / FIXED_DT, y: (now.y - last.y) / FIXED_DT };
      const ends = [wait, lead].map((seconds) => ({ x: (its.x - mine.x) * seconds, y: (its.y - mine.y) * seconds }));
      const swept = {
        left: box.left + Math.min(ends[0].x, ends[1].x),
        right: box.right + Math.max(ends[0].x, ends[1].x),
        top: box.top + Math.min(ends[0].y, ends[1].y),
        bottom: box.bottom + Math.max(ends[0].y, ends[1].y),
      };
      if (tori.colliders.some((collider) => boxOverlaps(collider, swept))) return threat;
    }
    return null;
  }

  /** 토리가 다른 자리로 옮겨졌다. 옮긴 거리를 빠르기로 보지 않게 잊는다 */
  forget(): void {
    this.at = null;
    this.seen.clear();
  }
}
