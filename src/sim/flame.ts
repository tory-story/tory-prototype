import RAPIER from '@dimforge/rapier2d-compat';
import type { GameConfig } from '../config/defaults';
import type { FlameParams } from '../config/weapons';
import type { Tori } from '../tori/body';
import type { Box, FoeHitRules, Opponent } from './opponent';
import type { Strike } from './strike';

/**
 * 근접 강타 무기(스프레이 통)의 불 뿜기(PLAN 2.4, 11.10의 [제안] 기본값, 2026-12-12). 치는 구간 동안 칠 쪽으로 곧게 뿜는 불이 꼬리 대신 결투 상대를 맞힌다.
 * 불은 몸통 가운데에서 칠 쪽으로 flameFrom 떨어진 노즐에서 flameRange까지(노즐 뒤 flameBack까지 맞는다), 발에서 flameHeight 높이에 flameThickness 굵기로 닿는다(flameBox).
 * 그리기 쪽(view/guardView.ts)은 불 그림을 이 사각형에 맞춰 늘여 그려서, 보이는 불과 맞는 자리가 같다.
 */

/** 이 무기가 지금 불을 뿜는 무기인지. 근접 강타 무기이고 설정의 weaponHeavy.flame이 켜져 있을 때다. */
export function spraysFlame(tori: Tori, config: GameConfig): boolean {
  return tori.weapon.id === 'heavy' && config.weaponHeavy.flame;
}

/**
 * 불이 닿는 사각형(방 좌표, m). side는 칠 쪽(누른 순간 보던 쪽)이다. 공격 중에 몸이 등을 돌려도 칠 쪽으로 뿜는다.
 * 먼 끝은 노즐에서 flameRange 앞이고, 가까운 끝은 노즐에서 flameBack 뒤다(기본값은 몸통 가운데. 통과 꼬리 끝, 몸에 붙은 상대가 맞는다).
 */
export function flameBox(tori: Tori, side: number, flame: FlameParams): Box {
  const { x, y } = tori.position;
  const middle = y + tori.standDistance - flame.flameHeight;
  const [near, far] = [x + side * Math.max(0, flame.flameFrom - flame.flameBack), x + side * (flame.flameFrom + flame.flameRange)];
  const half = flame.flameThickness / 2;
  return { left: Math.min(near, far), right: Math.max(near, far), top: middle - half, bottom: middle + half };
}

/** 사각형이 결투 상대의 판정에 닿았는지(독니 공격의 판정과 같은 방법, sim/strike.ts) */
function touchesFoe({ left, right, top, bottom }: Box, foe: Opponent): boolean {
  const shape = new RAPIER.Cuboid((right - left) / 2, (bottom - top) / 2);
  return foe.collider.intersectsShape(shape, { x: (left + right) / 2, y: (top + bottom) / 2 }, 0);
}

/**
 * 한 번 뿜는 동안 한 상대는 한 번만 맞는다. 맞으면 피해(꼬리 한 타의 상한에 flameStrength와 power를 곱한 것)를 받고, 잠시 굳고(flameFreezeSeconds),
 * 불에 탄다(burnSeconds 동안 1초에 burnDamage). 무기의 다른 규칙(방어구 뚫기, 예고 끊기)은 꼬리로 칠 때처럼 상대가 읽는다.
 * 불은 상대를 밀어내지 않는다(무기의 pushDistance는 내려칠 때만 쓴다). 밀어내게 두었더니 첫 전투 상대와 1.5m 떨어져 서서 공격만 연타해도
 * 토리 체력을 75~100 남기고 이겼다. 밀려난 상대가 다시 다가오는 동안 또 뿜어 맞혔다(2026-12-12 측정, known-issues 81번의 기준은 절반 이하).
 */
export class Flames {
  /** 이번에 뿜는 동안 이미 맞힌 결투 상대. 뿜는 구간이 끝나면 비운다. */
  private readonly burnt = new Set<Opponent>();

  /**
   * box는 지금 불이 닿는 사각형이고, 뿜는 구간이 아니면 null이다. power는 꼬리 공격의 피해 배율(능력표의 whipPower와 무기의 damage)이다.
   * 맞힌 자리와 세기를 mark로 알린다(타격 자국과 히트스톱).
   */
  spray(tori: Tori, config: GameConfig, step: number, foes: readonly Opponent[], power: number, box: Box | null, mark: (strike: Strike) => void): void {
    if (!box) {
      this.burnt.clear();
      return;
    }
    const { duel, hit, weaponHeavy: flame } = config;
    const rules: FoeHitRules = {
      ...tori.weapon,
      pushDistance: 0,
      poisonSeconds: flame.burnSeconds,
      poisonDamage: flame.burnDamage,
      freezeSeconds: flame.flameFreezeSeconds,
      burns: true,
    };
    for (const foe of foes) {
      if (foe.defeated || this.burnt.has(foe) || !touchesFoe(box, foe)) continue;
      this.burnt.add(foe);
      const dealt = foe.hurt(duel.maxDamage * flame.flameStrength * power, 0, tori.position.x, rules);
      // 자국은 불의 사각형에서 상대의 가운데에 가장 가까운 점에 남긴다
      const at = foe.body.translation();
      const x = Math.min(box.right, Math.max(box.left, at.x));
      const y = Math.min(box.bottom, Math.max(box.top, at.y));
      mark({ x, y, speed: hit.minSpeed, step, damage: dealt, strength: dealt / duel.maxDamage });
    }
  }
}
