import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/config/defaults';
import { sightEdge } from '../src/view/wakeView';

/** 위기에 좁아지는 시야(2026-12-16). 심판 카운트의 숫자를 대신해 남은 시간을 알린다. */
describe('위기에 좁아지는 시야', () => {
  const { cut } = DEFAULTS;
  // 1280×720 화면. 100px이 1m다
  const start = (cut.sightStart * Math.hypot(1280, 720)) / 2;
  const at = (narrow: number, shut = 0) => sightEdge({ shade: 1, narrow, shut }, start, cut.sightEnd * 100, cut.vignette);

  it('시간이 지날수록 검은 테두리가 짙어지며 토리 쪽으로 다가온다', () => {
    const steps = Array.from({ length: 11 }, (_, i) => at(i / 10));
    for (let i = 1; i < steps.length; i += 1) {
      expect(steps[i].reach).toBeLessThan(steps[i - 1].reach);
      expect(steps[i].alpha).toBeGreaterThan(steps[i - 1].alpha);
    }
    expect(steps[0]).toEqual({ alpha: cut.vignette, reach: start });
    expect(steps[10].alpha).toBe(1);
    expect(steps[10].reach).toBeCloseTo(cut.sightEnd * 100);
  });

  it('탈락하면 완전히 닫히고, 위기가 아니면 아무것도 덮지 않는다', () => {
    expect(at(1, 1)).toEqual({ alpha: 1, reach: 0 });
    expect(sightEdge({ shade: 0, narrow: 0, shut: 0 }, start, 200, cut.vignette).alpha).toBe(0);
  });

  it('화면이 작아 끝의 넓이가 처음보다 넓어도 시야가 도로 넓어지지 않는다', () => {
    expect(sightEdge({ shade: 1, narrow: 1, shut: 0 }, 150, 200, 0.7).reach).toBe(150);
  });
});
