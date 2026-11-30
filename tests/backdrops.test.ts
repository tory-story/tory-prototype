import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOMS } from '../src/rooms/rooms';

// 배경 그림(PLAN 9.1, 10절 묶음 마와 가-1). 그림 파일은 한 장 300KB를 넘지 않는다.
// 그림은 방에 들어갈 때 그 방의 것만 불러오므로, 한 방이 쓰는 그림의 합계를 2MB 안으로 둔다.
const ASSETS = join(__dirname, '../src/assets');
const BACKDROPS = join(ASSETS, 'backdrops');
const FILE_LIMIT = 300 * 1024;
const ROOM_LIMIT = 2 * 1024 * 1024;

describe('배경 그림', () => {
  it('그림 파일이 한 장 300KB, 한 방의 합계 2MB 안이다', () => {
    const files = [
      ...readdirSync(BACKDROPS).map((name) => join(BACKDROPS, name)),
      ...['title.jpg', 'title.webp'].map((name) => join(ASSETS, name)).filter(existsSync),
    ];
    for (const file of files) expect(statSync(file).size).toBeLessThanOrEqual(FILE_LIMIT);
    const sizeOf = new Map(readdirSync(BACKDROPS).map((name) => [name.slice(0, name.lastIndexOf('.')), statSync(join(BACKDROPS, name)).size]));
    for (const { backdrops = [] } of ROOMS) {
      const total = backdrops.reduce((sum, { file }) => sum + (sizeOf.get(file) ?? 0), 0);
      expect(total).toBeLessThanOrEqual(ROOM_LIMIT);
    }
  });

  it('방 데이터가 가리키는 그림 파일이 있다', () => {
    const names = new Set(readdirSync(BACKDROPS).map((name) => name.slice(0, name.lastIndexOf('.'))));
    for (const room of ROOMS) for (const { file } of room.backdrops ?? []) expect(names.has(file)).toBe(true);
  });

  // 방 4(체험판)는 그림을 옆으로 이어 붙였다. 방 5(기 구간)는 피그마에 놓인 자리 그대로라 그림 사이에 빈자리가 있다(PLAN 9.1).
  it('방 4의 그림이 가로 범위 안에서 빈틈 없이 이어진다', () => {
    for (const { backdrops = [], bounds } of ROOMS.filter(({ number }) => number === 4)) {
      expect(backdrops.length).toBeGreaterThan(0);
      const sorted = [...backdrops].sort((a, b) => a.x - b.x);
      expect(sorted[0].x).toBeLessThanOrEqual(bounds.left);
      for (let i = 1; i < sorted.length; i += 1) {
        const prev = sorted[i - 1];
        expect(sorted[i].x).toBeLessThanOrEqual(prev.x + prev.width + 1e-9);
      }
    }
  });
});
