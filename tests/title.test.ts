import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TITLE } from '../src/config/title';
import { gameFrame, layoutTitle } from '../src/ui/titleLayout';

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

  it('메뉴는 배경 그림 안, 로고 아래에 있고 가로 가운데가 "press to start"와 같다(2026-12-15)', () => {
    const { menu, logo, press, stage } = TITLE;
    expect(menu.x).toBeGreaterThanOrEqual(0);
    expect(right(menu)).toBeLessThanOrEqual(stage.width);
    expect(bottom(menu)).toBeLessThanOrEqual(stage.height);
    expect(menu.y).toBeGreaterThanOrEqual(bottom(logo));
    expect(menu.x + menu.width / 2).toBeCloseTo(press.x + press.width / 2, -1);
    expect(menu.rows).toBeGreaterThanOrEqual(3);
  });

  it('깜빡임은 가장 흐릴 때도 조금 보이고, 한 번에 걸리는 시간이 0보다 길다', () => {
    expect(TITLE.blink.minOpacity).toBeGreaterThan(0);
    expect(TITLE.blink.minOpacity).toBeLessThan(1);
    expect(TITLE.blink.periodSeconds).toBeGreaterThan(0);
  });

  it('화면 비율이 16:9면 상자가 창을 채우고, 세 겹이 피그마에서의 자리 그대로 겹친다', () => {
    const { frame, background, logo, press, scale } = layoutTitle(1920, 1080);
    expect(frame).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
    // 배경 그림은 16:9보다 조금 넓어서(6365:3567) 높이를 맞추고 좌우를 3.6px씩 자른다
    expect(scale).toBeCloseTo(1080 / TITLE.stage.height, 9);
    expect(background.y).toBeCloseTo(0, 6);
    expect(background.height).toBeCloseTo(1080, 6);
    expect(background.x).toBeCloseTo(-3.58, 1);
    // 로고와 글자는 배경과 같은 배율로, 배경의 왼쪽 위에서 피그마 px만큼 떨어진 자리에 놓인다
    for (const [placed, rect] of [
      [logo, TITLE.logo],
      [press, TITLE.press],
    ] as const) {
      expect(placed.x - background.x).toBeCloseTo(rect.x * scale, 6);
      expect(placed.y - background.y).toBeCloseTo(rect.y * scale, 6);
      expect(placed.width).toBeCloseTo(rect.width * scale, 6);
      expect(placed.height).toBeCloseTo(rect.height * scale, 6);
    }
  });

  it('창의 비율이 16:9가 아니면 게임 화면과 같은 상자에 넣고, 상자 밖은 비워 둔다(2026-12-05)', () => {
    for (const [width, height] of [...COMMON_VIEWS, [1000, 760], [1920, 500], [3440, 900], [600, 1000], [400, 300]]) {
      const view = `${width}×${height}`;
      const { frame, background, logo, press, scale } = layoutTitle(width, height);
      // 상자는 게임 화면(Phaser의 Scale.FIT, CENTER_BOTH)과 같다
      expect(frame, view).toEqual(gameFrame(width, height));
      expect(frame.width / frame.height, view).toBeCloseTo(16 / 9, 9);
      expect(frame.x, view).toBeGreaterThanOrEqual(0);
      expect(frame.y, view).toBeGreaterThanOrEqual(0);
      expect(right(frame), view).toBeLessThanOrEqual(width + 1e-6);
      expect(bottom(frame), view).toBeLessThanOrEqual(height + 1e-6);
      expect(Math.max(frame.width - width, frame.height - height), view).toBeCloseTo(0, 6);
      // 배경은 상자를 덮고, 로고와 글자는 상자 안에 있다
      expect(background.x, view).toBeLessThanOrEqual(1e-6);
      expect(background.y, view).toBeLessThanOrEqual(1e-6);
      expect(right(background), view).toBeGreaterThanOrEqual(frame.width - 1e-6);
      expect(bottom(background), view).toBeGreaterThanOrEqual(frame.height - 1e-6);
      for (const rect of [logo, press]) {
        expect(rect.x, view).toBeGreaterThanOrEqual(0);
        expect(rect.y, view).toBeGreaterThanOrEqual(0);
        expect(right(rect), view).toBeLessThanOrEqual(frame.width);
        expect(bottom(rect), view).toBeLessThanOrEqual(frame.height);
      }
      // 상자 안의 모습은 1920×1080 화면을 같은 비율로 줄이거나 키운 것이다
      expect(scale * TITLE.stage.height, view).toBeCloseTo(frame.height, 6);
    }
  });

  it('상자의 자리는 Phaser가 캔버스를 놓는 계산과 같다(남는 여백을 둘로 나눠 내림)', () => {
    expect(gameFrame(1000, 760)).toEqual({ x: 0, y: 98, width: 1000, height: 562.5 });
    expect(gameFrame(1921, 1000)).toEqual({ x: 71, y: 0, width: 1000 * (16 / 9), height: 1000 });
  });
});
