import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TITLE } from '../src/config/title';
import { layoutTitle } from '../src/ui/titleLayout';

// 타이틀 화면(2026-12-02). 배경, 로고, "press to start" 글자를 따로 겹쳐 띄운다(src/ui/startScreen.ts, docs/art-spec.md의 "타이틀 화면").
const ASSETS = join(__dirname, '../src/assets');
const FILES = ['title-bg.jpg', 'title-logo.png', 'title-press-to-start.png'];
// 타이틀 그림은 한 장 2MB를 넘지 않는다. 피그마가 배경을 가로 1920px의 JPG로 내보내면 1.6MB쯤이다.
// 디자인 담당이 내보낸 파일을 그대로 올려도 배포가 막히지 않게, 방의 배경 그림(한 장 300KB)보다 넉넉히 잡았다.
const FILE_LIMIT = 2 * 1024 * 1024;

/** 자주 쓰는 창 크기: 전체 화면, 1080p 화면에서 최대화한 브라우저, 125% 배율 노트북, 1366×768 노트북, 세로가 긴 창 */
const COMMON_VIEWS: [number, number][] = [
  [1920, 1080],
  [1920, 950],
  [1536, 730],
  [1366, 630],
  [1280, 900],
];

const right = (r: { x: number; width: number }): number => r.x + r.width;
const bottom = (r: { y: number; height: number }): number => r.y + r.height;

describe('타이틀 화면', () => {
  it('그림 세 장이 모두 있고 한 장 2MB 안이다', () => {
    for (const name of FILES) {
      const file = join(ASSETS, name);
      expect(existsSync(file), `${name}이 src/assets에 없다. 하나라도 없으면 타이틀 화면이 뜨지 않는다`).toBe(true);
      expect(statSync(file).size, `${name}이 2MB를 넘는다. 배경은 가로 1920px의 JPG로 내보내면 된다`).toBeLessThanOrEqual(FILE_LIMIT);
    }
  });

  it('로고와 글자의 네모가 배경 그림 안에 있다', () => {
    for (const rect of [TITLE.logo, TITLE.press]) {
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(right(rect)).toBeLessThanOrEqual(TITLE.stage.width);
      expect(bottom(rect)).toBeLessThanOrEqual(TITLE.stage.height);
    }
  });

  it('깜빡임은 가장 흐릴 때도 조금 보이고, 한 번에 걸리는 시간이 0보다 길다', () => {
    expect(TITLE.blink.minOpacity).toBeGreaterThan(0);
    expect(TITLE.blink.minOpacity).toBeLessThan(1);
    expect(TITLE.blink.periodSeconds).toBeGreaterThan(0);
  });

  it('화면 비율이 16:9면 세 겹이 피그마에서의 자리 그대로 겹친다', () => {
    const { background, logo, press, coverScale, artScale } = layoutTitle(1920, 1080);
    // 배경 그림은 16:9보다 조금 넓어서(6365:3567) 높이를 맞추고 좌우를 3.6px씩 자른다
    expect(coverScale).toBeCloseTo(1080 / TITLE.stage.height, 9);
    expect(background.y).toBeCloseTo(0, 6);
    expect(background.height).toBeCloseTo(1080, 6);
    expect(background.x).toBeCloseTo(-3.58, 1);
    // 로고와 글자는 배경과 같은 배율로, 배경의 왼쪽 위에서 피그마 px만큼 떨어진 자리에 놓인다
    expect(artScale).toBe(coverScale);
    for (const [placed, rect] of [
      [logo, TITLE.logo],
      [press, TITLE.press],
    ] as const) {
      expect(placed.x - background.x).toBeCloseTo(rect.x * coverScale, 6);
      expect(placed.y - background.y).toBeCloseTo(rect.y * coverScale, 6);
      expect(placed.width).toBeCloseTo(rect.width * coverScale, 6);
      expect(placed.height).toBeCloseTo(rect.height * coverScale, 6);
    }
  });

  it('자주 쓰는 창 크기에서는 로고와 글자를 줄이거나 옮기지 않아도 다 보이고, 배경이 창을 덮는다', () => {
    for (const [width, height] of COMMON_VIEWS) {
      const { background, logo, press, coverScale, artScale } = layoutTitle(width, height);
      expect(artScale, `${width}×${height}`).toBe(coverScale);
      for (const rect of [logo, press]) {
        expect(rect.x, `${width}×${height}`).toBeGreaterThanOrEqual(0);
        expect(rect.y, `${width}×${height}`).toBeGreaterThanOrEqual(0);
        expect(right(rect), `${width}×${height}`).toBeLessThanOrEqual(width);
        expect(bottom(rect), `${width}×${height}`).toBeLessThanOrEqual(height);
      }
      expect(background.x).toBeLessThanOrEqual(1e-6);
      expect(background.y).toBeLessThanOrEqual(1e-6);
      expect(right(background)).toBeGreaterThanOrEqual(width - 1e-6);
      expect(bottom(background)).toBeGreaterThanOrEqual(height - 1e-6);
    }
  });

  it('아주 길쭉하거나 좁은 창에서는 로고와 글자만 줄여 창 안에 두고, 배경은 그대로 창을 덮는다', () => {
    for (const [width, height] of [
      [1920, 500],
      [3440, 900],
      [600, 1000],
      [400, 300],
    ]) {
      const { background, logo, press, coverScale, artScale } = layoutTitle(width, height);
      for (const rect of [logo, press]) {
        expect(rect.x, `${width}×${height}`).toBeGreaterThanOrEqual(0);
        expect(rect.y, `${width}×${height}`).toBeGreaterThanOrEqual(0);
        expect(right(rect), `${width}×${height}`).toBeLessThanOrEqual(width);
        expect(bottom(rect), `${width}×${height}`).toBeLessThanOrEqual(height);
      }
      expect(artScale).toBeLessThanOrEqual(coverScale);
      expect(background.x).toBeLessThanOrEqual(1e-6);
      expect(background.y).toBeLessThanOrEqual(1e-6);
      expect(right(background)).toBeGreaterThanOrEqual(width - 1e-6);
      expect(bottom(background)).toBeGreaterThanOrEqual(height - 1e-6);
    }
    // 길쭉한 창과 좁은 창에서는 실제로 줄어든다
    expect(layoutTitle(1920, 500).artScale).toBeLessThan(layoutTitle(1920, 500).coverScale);
    expect(layoutTitle(600, 1000).artScale).toBeLessThan(layoutTitle(600, 1000).coverScale);
    // 줄어들어도 로고와 글자는 창의 가운데에 배경의 가운데를 맞춘 채 함께 작아진다
    const narrow = layoutTitle(600, 1000);
    expect(narrow.logo.x + narrow.logo.width / 2).toBeCloseTo(300, 6);
  });
});
