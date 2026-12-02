import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOMS } from '../src/rooms/rooms';

// 배경 그림(PLAN 9.1, 10절 묶음 마와 가-1). 그림 파일은 한 장 300KB를 넘지 않는다.
// 그림은 방에 들어갈 때 그 방의 것만 불러오므로, 한 방이 쓰는 그림의 합계를 3MB 안으로 둔다. 처음에는 기 구간 주 경로 9장(1.6MB)을
// 보고 2MB로 잡았고, 곁방까지 14장이면 약 2.7MB라 묶음 가-2b 1부에서 3MB로 올렸다.
const ASSETS = join(__dirname, '../src/assets');
const BACKDROPS = join(ASSETS, 'backdrops');
const FILE_LIMIT = 300 * 1024;
const ROOM_LIMIT = 3 * 1024 * 1024;

describe('배경 그림', () => {
  it('그림 파일이 한 장 300KB, 한 방의 합계 3MB 안이다', () => {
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

  // 그림 폴더의 파일은 모두 빌드에 들어간다(view/backdrops.ts). 방 4(체험판)에 깔았던 예전 마을 그림 2장과 결투장 그림의 절반 크기
  // 사본은 디자인 담당이 피그마에서 지웠거나 방 5와 겹쳐서 뺐다(PLAN 10절 묶음 가-2a, known-issues 40번).
  it('방 4에는 그림이 없고, 그림 폴더에는 방이 쓰는 그림만 있다', () => {
    expect(ROOMS.find(({ number }) => number === 4)?.backdrops ?? []).toEqual([]);
    const used = new Set(ROOMS.flatMap(({ backdrops = [] }) => backdrops.map(({ file }) => file)));
    const files = readdirSync(BACKDROPS).map((name) => name.slice(0, name.lastIndexOf('.')));
    expect(files.filter((file) => !used.has(file))).toEqual([]);
  });
});
