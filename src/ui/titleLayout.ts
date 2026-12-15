import { TITLE } from '../config/title';
import type { TitleConfig, TitleRect } from '../config/title';
import { fitView } from './viewFit';

/** 창 크기에 맞춰 계산한 타이틀의 자리(화면 px). */
export interface TitleLayout {
  /** 게임 화면과 같은 상자(ui/viewFit.ts). 창의 왼쪽 위에서 잰다. 보통은 창 전체다 */
  frame: TitleRect;
  /** 세 겹의 자리. frame의 왼쪽 위에서 잰다 */
  background: TitleRect;
  logo: TitleRect;
  press: TitleRect;
  /** "press to start" 다음에 뜨는 메뉴의 자리 */
  menu: TitleRect;
  /** 배율(화면 px ÷ 피그마 px). 세 겹이 같은 배율이다 */
  scale: number;
}

/** 위를 자를 때 로고 위에 남기는 높이(배경 그림 높이에 대한 비율). 자리값이다 */
const LOGO_ROOM = 0.05;

/**
 * 타이틀의 세 겹을 놓는다(2026-12-05 사용자 지시로 게임 화면과 같은 상자에 넣었다).
 * 게임 화면이 창을 채우게 되면서(2026-12-15) 타이틀도 창을 채운다. 배경 그림(6365:3567)이 상자를 덮게 키우고 넘치는 쪽을 자른다.
 * 좌우는 같은 만큼 자르고, 위아래는 하늘이 있는 위부터 자른다. 가운데를 남기면 그림 아래 끝에 앉은 토리의 몸이 잘린다.
 * 로고 위에는 stage 높이의 LOGO_ROOM만큼 남기고, 그래도 넘치는 만큼만 아래에서 자른다.
 * 로고와 글자는 배경과 같은 배율로 놓아, 피그마에서 배경 위에 놓인 자리 그대로 보인다. 상자의 비율이 VIEW_FIT의 범위 안이면 잘리지 않는다.
 */
export function layoutTitle(viewWidth: number, viewHeight: number, title: TitleConfig = TITLE): TitleLayout {
  const { frame } = fitView(viewWidth, viewHeight);
  const { stage, logo, press, menu } = title;
  const scale = Math.max(frame.width / stage.width, frame.height / stage.height);
  const hidden = stage.height * scale - frame.height;
  const top = Math.min(hidden, (logo.y - LOGO_ROOM * stage.height) * scale);
  const place = (rect: TitleRect): TitleRect => ({
    x: frame.width / 2 + (rect.x - stage.width / 2) * scale,
    y: rect.y * scale - top,
    width: rect.width * scale,
    height: rect.height * scale,
  });
  return {
    frame,
    background: place({ x: 0, y: 0, width: stage.width, height: stage.height }),
    logo: place(logo),
    press: place(press),
    menu: place(menu),
    scale,
  };
}
