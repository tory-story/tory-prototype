import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/config/defaults';
import { VINE_MESH_INDICES, vineMeshVertices, windAt } from '../src/view/vineSway';
import { BUSH_ART } from '../src/view/weaponArt';

describe('바람에 흔들리는 덩굴', () => {
  const { vineSwayHz } = DEFAULTS.hazard;
  const rowsAt = (time: number, flip = false): number[][] => {
    const all = vineMeshVertices(time, 3, vineSwayHz, 5, flip);
    return Array.from({ length: all.length / 4 }, (_, i) => all.slice(i * 4, i * 4 + 4));
  };

  it('바람의 세기는 -1과 1 사이이고, 프레임 사이에 튀지 않는다', () => {
    for (let t = 0; t < 60; t += 1 / 60) {
      expect(Math.abs(windAt(t, 3, vineSwayHz))).toBeLessThanOrEqual(1);
      expect(Math.abs(windAt(t + 1 / 60, 3, vineSwayHz) - windAt(t, 3, vineSwayHz))).toBeLessThan(0.08);
    }
  });

  it('뿌리는 땅에 붙어 있고 꼭대기는 정한 폭 안에서 흔들린다', () => {
    const still = -BUSH_ART[0].hold.x;
    const tops: number[] = [];
    for (let t = 0; t < 20; t += 0.1) {
      const rows = rowsAt(t);
      expect(rows[rows.length - 2][0]).toBeCloseTo(still);
      tops.push(rows[0][0] - still);
    }
    expect(Math.max(...tops)).toBeGreaterThan(2);
    expect(Math.min(...tops)).toBeLessThan(-2);
    expect(Math.max(...tops.map(Math.abs))).toBeLessThanOrEqual(5);
  });

  it('세모는 있는 꼭짓점만 가리키고, 뒤집으면 그림의 좌우만 바뀐다', () => {
    const [plain, flipped] = [rowsAt(1), rowsAt(1, true)];
    expect(Math.max(...VINE_MESH_INDICES)).toBe(plain.length - 1);
    expect(flipped.map(([x, y, u, v]) => [x, y, 1 - u, v])).toEqual(plain);
  });
});
