import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOMS } from '../src/rooms/rooms';

// 배경 그림(PLAN 9.1, 10절 묶음 마). 그림 파일은 한 장 300KB, 합계 2MB를 넘지 않는다.
const ASSETS = join(__dirname, '../src/assets');
const BACKDROPS = join(ASSETS, 'backdrops');
const FILE_LIMIT = 300 * 1024;
const TOTAL_LIMIT = 2 * 1024 * 1024;

describe('배경 그림', () => {
  it('그림 파일이 한 장 300KB, 합계 2MB 안이다', () => {
    const files = [
      ...readdirSync(BACKDROPS).map((name) => join(BACKDROPS, name)),
      ...['title.jpg', 'title.webp'].map((name) => join(ASSETS, name)).filter(existsSync),
    ];
    const sizes = files.map((file) => statSync(file).size);
    for (const size of sizes) expect(size).toBeLessThanOrEqual(FILE_LIMIT);
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(TOTAL_LIMIT);
  });

  it('방 데이터가 가리키는 그림 파일이 있다', () => {
    const names = new Set(readdirSync(BACKDROPS).map((name) => name.slice(0, name.lastIndexOf('.'))));
    for (const room of ROOMS) for (const { file } of room.backdrops ?? []) expect(names.has(file)).toBe(true);
  });

  it('그림이 방의 가로 범위 안에서 빈틈 없이 이어진다', () => {
    for (const { backdrops = [], bounds } of ROOMS) {
      if (backdrops.length === 0) continue;
      const sorted = [...backdrops].sort((a, b) => a.x - b.x);
      expect(sorted[0].x).toBeLessThanOrEqual(bounds.left);
      for (let i = 1; i < sorted.length; i += 1) {
        const prev = sorted[i - 1];
        expect(sorted[i].x).toBeLessThanOrEqual(prev.x + prev.width + 1e-9);
      }
    }
  });
});
