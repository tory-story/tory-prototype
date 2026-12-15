import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/config/defaults';
import { cutZoom } from '../src/ui/tailHud';

describe('자를 때 왼쪽 위 꼬리 그림의 크기(known-issues 149번)', () => {
  it('한 번만 커졌다가 돌아온다', () => {
    const sizes = Array.from({ length: 200 }, (_, i) => cutZoom(i / 100));
    const top = sizes.indexOf(Math.max(...sizes));
    expect(sizes[top]).toBeGreaterThan(1.3);
    for (let i = 1; i < sizes.length; i += 1) {
      if (i <= top) expect(sizes[i]).toBeGreaterThanOrEqual(sizes[i - 1]);
      else expect(sizes[i]).toBeLessThanOrEqual(sizes[i - 1]);
    }
  });

  it('눈을 뜨기 시작하기 전에 원래 크기로 돌아오고, 깨는 동안에는 그대로다', () => {
    const { irisSeconds, rewindSeconds } = DEFAULTS.cut;
    expect(cutZoom(rewindSeconds - irisSeconds)).toBe(1);
    expect(cutZoom(null)).toBe(1);
  });
});
