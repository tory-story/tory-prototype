import { describe, expect, it } from 'vitest';
import { VIEW_FIT, VIEW_HEIGHT, VIEW_WIDTH } from '../src/config/defaults';
import { FRAME_HEIGHT, FRAME_WIDTH } from '../src/ui/tailHud';
import { fitView, hudScale } from '../src/ui/viewFit';

// 게임 화면이 창을 꽉 채운다(2026-12-15 사용자 지시, src/ui/viewFit.ts). 예전에는 16:9로 묶어 좌우에 띠가 생겼다.
describe('창에 맞춘 게임 화면', () => {
  it('16:9 창에서는 예전과 같은 1280×720이다', () => {
    expect(fitView(1920, 1080)).toEqual({ frame: { x: 0, y: 0, width: 1920, height: 1080 }, view: { width: VIEW_WIDTH, height: VIEW_HEIGHT } });
  });

  it('자주 쓰는 창에서 게임 화면이 창 전체를 덮고, 비율이 1px 안에서 같다', () => {
    for (const [w, h] of [[1920, 950], [1536, 730], [1366, 630], [1920, 1200], [1500, 1000], [1280, 900], [1024, 768], [2560, 1080]]) {
      const { frame, view } = fitView(w, h);
      expect(frame.x, `${w}×${h}`).toBe(0);
      expect(frame.y, `${w}×${h}`).toBe(0);
      expect(frame.width, `${w}×${h}`).toBeCloseTo(w, 6);
      expect(frame.height, `${w}×${h}`).toBeCloseTo(h, 6);
      expect(Math.abs(view.width - (view.height * w) / h), `${w}×${h}`).toBeLessThanOrEqual(1.5);
    }
  });

  it('넓은 창에서는 옆을 더 보여 주고, 세로가 긴 창에서는 위를 더 보여 주되 정해 둔 높이를 넘지 않는다', () => {
    expect(fitView(1920, 950).view).toEqual({ width: 1455, height: 720 });
    expect(fitView(1720, 1000).view).toEqual({ width: 1280, height: 744 });
    expect(fitView(1024, 768).view).toEqual({ width: 1013, height: VIEW_FIT.maxHeight });
  });

  it('비율이 범위를 넘는 창에서는 범위 끝의 비율로 가운데에 놓는다', () => {
    const wide = fitView(3000, 1000).frame;
    expect([wide.x, wide.y, wide.height]).toEqual([300, 0, 1000]);
    expect(wide.width).toBeCloseTo(2400, 6);
    const tall = fitView(600, 1000).frame;
    expect([tall.x, tall.y, tall.width]).toEqual([0, 275, 600]);
    expect(tall.height).toBeCloseTo(450, 6);
  });
});

// 크기가 고정이라 큰 화면에서 체력 막대가 작아 보였다(2026-12-16)
describe('왼쪽 위 꼬리와 체력 그림의 크기', () => {
  const size = (w: number, h: number): [number, number] => {
    const scale = hudScale(fitView(w, h));
    return [Math.round(FRAME_WIDTH * scale), Math.round(FRAME_HEIGHT * scale)];
  };

  it('창이 커지면 같은 비율로 커진다', () => {
    expect(size(1920, 1080)).toEqual([513, 185]);
    expect(size(1440, 675)).toEqual([321, 115]);
    expect(size(3840, 2160)).toEqual([1026, 369]);
  });

  it('작은 창에서도 예전의 고정 크기(247×89px)쯤보다 작아지지 않는다', () => {
    for (const [w, h] of [[320, 480], [640, 360], [900, 500]]) expect(size(w, h)[0], `${w}×${h}`).toBeGreaterThanOrEqual(246);
  });
});
