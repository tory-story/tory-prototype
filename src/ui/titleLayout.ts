import { TITLE } from '../config/title';
import type { TitleConfig, TitleRect } from '../config/title';

/** 창 크기에 맞춰 계산한 세 겹의 자리(화면 px). */
export interface TitleLayout {
  background: TitleRect;
  logo: TitleRect;
  press: TitleRect;
  /** 배경의 배율(화면 px ÷ 피그마 px) */
  coverScale: number;
  /** 로고와 글자의 배율. 로고와 글자가 창에 다 들어가는 동안은 coverScale과 같다 */
  artScale: number;
}

/**
 * 타이틀의 세 겹을 창에 놓는다. 셋 다 창의 가운데에 배경 그림의 가운데를 맞춘다.
 *
 * 배경은 창을 덮는 가장 작은 배율로 키우고, 넘치는 쪽은 양쪽을 같은 만큼 자른다.
 * 로고와 글자는 배경과 같은 배율로 놓아, 피그마에서 배경 위에 놓인 자리 그대로 보인다.
 * 창이 아주 길쭉하거나 좁아서 그 배율로는 로고나 글자가 잘릴 때만, 둘이 여백(safeMargin)과 함께 창에 들어가는 배율까지 줄인다.
 * 이때도 배경은 창을 덮고, 로고와 글자는 가운데를 지킨 채 함께 작아진다.
 */
export function layoutTitle(viewWidth: number, viewHeight: number, title: TitleConfig = TITLE): TitleLayout {
  const { stage, logo, press, safeMargin } = title;
  const centerX = stage.width / 2;
  const centerY = stage.height / 2;
  const coverScale = Math.max(viewWidth / stage.width, viewHeight / stage.height);

  // 로고와 글자를 감싸는 네모. 배경의 가운데에서 가장 먼 가장자리까지의 거리를 좌우와 위아래로 똑같이 잡는다
  const layers = [logo, press];
  const halfWidth = Math.max(...layers.map((r) => Math.max(centerX - r.x, r.x + r.width - centerX))) + safeMargin;
  const halfHeight = Math.max(...layers.map((r) => Math.max(centerY - r.y, r.y + r.height - centerY))) + safeMargin;
  const artScale = Math.min(coverScale, viewWidth / (2 * halfWidth), viewHeight / (2 * halfHeight));

  const place = (rect: TitleRect, scale: number): TitleRect => ({
    x: viewWidth / 2 + (rect.x - centerX) * scale,
    y: viewHeight / 2 + (rect.y - centerY) * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  });
  return {
    background: place({ x: 0, y: 0, width: stage.width, height: stage.height }, coverScale),
    logo: place(logo, artScale),
    press: place(press, artScale),
    coverScale,
    artScale,
  };
}
