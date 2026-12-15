import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/config/defaults';
import { PARALLAX_SETS } from '../src/config/parallax';
import { GI_ARENA, GI_SECTION } from '../src/rooms/giSection';
import { overlaps } from '../src/view/parallax';

const ROOT = resolve(__dirname, '..');

describe('패럴랙스 배경(config/parallax.ts)', () => {
  it('세트의 먼 층 파일이 있고, 배포한 뒤 다른 세트와 겹치지 않게 세트 이름으로 시작한다', () => {
    const names = new Set<string>();
    for (const set of PARALLAX_SETS) {
      for (const { file } of set.layers) {
        expect(file.startsWith(`${set.id}-`), file).toBe(true);
        expect(existsSync(resolve(ROOT, 'src/assets/parallax', set.id, `${file}.webp`)), file).toBe(true);
        expect(names.has(file), file).toBe(false);
        names.add(file);
      }
    }
  });

  it('세트의 맵 그림이 구간에 놓여 있고, 먼 층은 먼 것부터 적혀 있다', () => {
    const files = new Set((GI_SECTION.backdrops ?? []).map(({ file }) => file));
    for (const set of PARALLAX_SETS) {
      for (const picture of set.pictures) expect(files.has(picture), picture).toBe(true);
      const slots = set.layers.map(({ slot }) => slot);
      expect(slots).toEqual([...slots].sort());
    }
  });

  it('먼 층일수록 카메라를 덜 따라간다', () => {
    const { far1X, far2X, far3X, far1Y, far2Y, far3Y } = DEFAULTS.parallax;
    expect(far1X).toBeLessThan(far2X);
    expect(far2X).toBeLessThan(far3X);
    expect(far3X).toBeLessThan(1);
    expect(far1Y).toBeLessThan(far2Y);
    expect(far2Y).toBeLessThan(far3Y);
  });

  it('세트의 맵이 화면에 들어올 때만 보인다(known-issues 154번)', () => {
    const village = { x: 0, y: 0, width: 40, height: 13 };
    expect(overlaps(village, { x: 30, y: 5, width: 14, height: 7 })).toBe(true);
    // 끊기는 선에서 화면이 멈추면 변만 맞닿는다
    expect(overlaps(village, { x: 40, y: 5, width: 14, height: 7 })).toBe(false);
    expect(overlaps(village, { x: GI_ARENA.left, y: GI_ARENA.floorY - 6, width: 14, height: 7 })).toBe(false);
  });
});
