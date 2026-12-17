import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  PICTURE_PX_PER_M,
  PLATFORM_PICTURE,
  PROP_PICTURES,
  ROPE_CURTAIN_PICTURE,
  ropeBandHeight,
  ropeCurtainPlaces,
  SCARECROW_PICTURE,
  scarecrowPlace,
  STEM_WALL_PICTURE,
} from '../src/art/propPictures';
import { initPhysics } from '../src/physics/world';
import { FANG_GATE, GI_SECTION, STAR_GATE } from '../src/rooms/giSection';
import { Duelist } from './duelist';

beforeAll(() => initPhysics());

const file = (key: string): string => fileURLToPath(new URL(`../src/assets/${key}`, import.meta.url));

/** PNG 파일의 크기(px). IHDR 덩어리의 가로와 세로를 읽는다. */
function pngSize(key: string): { width: number; height: number } {
  const data = readFileSync(file(key));
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

const gate = (id: string) => (GI_SECTION.vineWalls ?? []).find((wall) => wall.id === id)!;

/**
 * 개발 담당이 나노바나나3로 만든 물건 그림(2026-12-15, src/assets/props/README.md). 그림을 다시 뽑아 크기가 바뀌면
 * src/art/propPictures.ts의 크기와 자리도 고쳐야 한다. 여기서 어긋난 것을 알려 준다.
 */
describe('그림 파일로 그리는 길의 물건', () => {
  it('그림 파일의 크기가 놓는 계산에 쓰는 크기와 같고, 땅에 닿는 점이 그림 안에 있다. 한 장에 2MB를 넘지 않는다', () => {
    for (const picture of PROP_PICTURES) {
      expect(pngSize(picture.key), picture.key).toEqual({ width: picture.width, height: picture.height });
      expect(picture.foot.x, picture.key).toBeGreaterThanOrEqual(0);
      expect(picture.foot.x, picture.key).toBeLessThanOrEqual(picture.width);
      // 발판 그림은 위 끝을 발판 윗면에 맞추고, 나머지는 아래 끝을 땅에 맞춘다
      expect(picture.foot.y, picture.key).toBe(picture === PLATFORM_PICTURE ? 0 : picture.height);
      expect(statSync(file(picture.key)).size, picture.key).toBeLessThanOrEqual(2 * 1024 * 1024);
    }
  });

  it('허수아비 그림의 키가 허수아비의 키(ScarecrowData.height)와 같아 늘리지 않고 놓인다', () => {
    const scarecrow = GI_SECTION.scarecrows![0];
    expect(SCARECROW_PICTURE.height / PICTURE_PX_PER_M).toBeCloseTo(scarecrow.height, 2);
    const place = scarecrowPlace({ x: scarecrow.x, y: scarecrow.y, height: scarecrow.height, angle: 0, flash: 0 });
    expect(place.scaleX).toBeCloseTo(1, 2);
  });

  it('줄기 벽 그림의 위 끝이 문 위의 배경 그림 위 끝에 닿는다(그 위는 그림이 없는 검은 자리다)', () => {
    const wall = gate(FANG_GATE);
    const top = wall.y - STEM_WALL_PICTURE.height / PICTURE_PX_PER_M;
    const behind = (GI_SECTION.backdrops ?? []).filter((b) => b.x <= wall.x && wall.x <= b.x + b.width && b.y <= wall.y && wall.y <= b.y + b.height);
    expect(behind.length).toBeGreaterThan(0);
    const pictureTop = Math.min(...behind.map((b) => b.y));
    expect(Math.abs(top - pictureTop)).toBeLessThan(0.05);
    expect(STEM_WALL_PICTURE.height / PICTURE_PX_PER_M).toBeLessThanOrEqual(wall.height);
  });

  it('표창이 밧줄 발의 하늘색 매듭 띠 높이로 날아간다', () => {
    const wall = gate(STAR_GATE);
    const run = new Duelist('B', { ...GI_SECTION, spawn: { x: wall.x - 2.5, y: wall.y - 0.5 } }, {}, { weapon: 'cutter', weaponsHeld: ['cutter'] });
    run.input.moveX = 1;
    run.seconds(0.05);
    run.input.moveX = 0;
    run.seconds(0.6);
    run.input.pressed.attack = true;
    const heights: number[] = [];
    run.seconds(1.2, () => {
      for (const star of run.sim.shurikens.stars) heights.push(wall.y - star.y);
    });
    expect(heights.length).toBeGreaterThan(0);
    const [low, high] = ropeBandHeight();
    for (const height of heights) {
      expect(height).toBeGreaterThanOrEqual(low);
      expect(height).toBeLessThanOrEqual(high);
    }
    expect(run.sim.state.wallsOpened).toContain(STAR_GATE);
  });

  it('밧줄 발은 매듭 띠의 가운데에서 두 장으로 나뉘어, 끊기기 전에는 한 장처럼 이어진다', () => {
    const wall = gate(STAR_GATE);
    const [upper, lower] = ropeCurtainPlaces(wall, 0, 0, 0);
    expect(upper.rows[1]).toBe(lower.rows[0]);
    const seamUpper = upper.at.y + (upper.rows[1] - upper.pivot.y) / PICTURE_PX_PER_M;
    const seamLower = lower.at.y - (lower.pivot.y - lower.rows[0]) / PICTURE_PX_PER_M;
    expect(seamUpper).toBeCloseTo(seamLower, 6);
    expect(lower.at.y).toBe(wall.y);
    expect(ROPE_CURTAIN_PICTURE.band[0]).toBeLessThan(ROPE_CURTAIN_PICTURE.band[1]);
  });
});
