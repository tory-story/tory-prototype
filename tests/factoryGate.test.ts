import { describe, expect, it } from 'vitest';
import { FACTORY_GATE } from '../src/config/factoryGateLook';
import { fallingLeaf, settle, standingLeaf, stepAt } from '../src/view/factoryGatePose';

// 폐품공장 입구의 철문(#3)이 맞을 때마다 더 부서져 보이는지(2026-12-16 플레이테스트)
describe('폐품공장 철문의 모습', () => {
  it('맞을 때마다 문틈이 벌어지고 빗장이 더 기울고 처진다', () => {
    const steps = [0, 0.25, 0.5, 0.75].map(stepAt);
    for (let i = 1; i < steps.length; i += 1) {
      expect(steps[i].open).toBeGreaterThan(steps[i - 1].open + 0.05);
      expect(Math.abs(steps[i].tilt)).toBeGreaterThan(Math.abs(steps[i - 1].tilt));
      expect(steps[i].drop).toBeGreaterThan(steps[i - 1].drop);
    }
  });

  it('치기 전에도 빛이 새는 틈이 있고, 기운 문짝끼리 겹치지 않는다', () => {
    const { opening } = FACTORY_GATE;
    const height = opening.bottom - opening.top;
    for (const damage of [0, 0.25, 0.5, 0.75]) {
      const [left, right] = [standingLeaf(stepAt(damage), false), standingLeaf(stepAt(damage), true)];
      // 문짝의 폭은 92, 93px이다. 바깥 아래 모서리를 축으로 기울면 안쪽 위 모서리가 가운데로 다가온다
      const reach = (w: number, { scaleX, lean }: typeof left): number => w * scaleX * Math.cos(lean) + height * Math.sin(lean);
      expect(opening.left + reach(92, left)).toBeLessThan(opening.right - reach(93, right));
    }
  });

  it('부서지면 서 있던 모습에서 이어져 바닥에 눕는다', () => {
    for (const right of [false, true]) {
      const start = fallingLeaf(0, right);
      expect(start.scaleX).toBeCloseTo(standingLeaf(stepAt(0.75), right).scaleX, 6);
      expect(start.scaleY).toBeCloseTo(1, 6);
      let last = 1;
      for (let t = 0; t <= 1; t += 1 / 60) {
        const { scaleY } = fallingLeaf(t, right);
        expect(scaleY).toBeLessThanOrEqual(last + 1e-9);
        last = scaleY;
      }
      expect(last).toBeCloseTo(FACTORY_GATE.fall.flat, 6);
    }
  });

  it('맞은 뒤 조금 지나쳤다가 제자리에 선다', () => {
    expect(settle(0, 2)).toBeCloseTo(0, 9);
    expect(settle(1, 2)).toBeCloseTo(1, 9);
    expect(Math.max(...Array.from({ length: 20 }, (_, i) => settle(i / 20, FACTORY_GATE.overshoot)))).toBeGreaterThan(1.05);
  });
});
