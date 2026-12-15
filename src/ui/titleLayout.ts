import { VIEW_HEIGHT, VIEW_WIDTH } from '../config/defaults';
import { TITLE } from '../config/title';
import type { TitleConfig, TitleRect } from '../config/title';

/** 창 크기에 맞춰 계산한 타이틀의 자리(화면 px). */
export interface TitleLayout {
  /** 게임 화면과 같은 16:9 상자. 창의 왼쪽 위에서 잰다. 상자 밖은 게임 화면의 둘레처럼 비워 둔다 */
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

/**
 * 게임 화면이 창에 놓이는 상자. Phaser의 Scale.FIT과 CENTER_BOTH(main.ts)가 캔버스를 놓는 계산과 같다.
 * 비율을 지킨 채 창에 들어가는 가장 큰 크기로 키우고, 남는 쪽의 여백을 둘로 나눠 내림한다(ScaleManager의 updateCenter).
 */
export function gameFrame(viewWidth: number, viewHeight: number, width = VIEW_WIDTH, height = VIEW_HEIGHT): TitleRect {
  const aspect = width / height;
  const [frameWidth, frameHeight] = viewWidth / viewHeight > aspect ? [viewHeight * aspect, viewHeight] : [viewWidth, viewWidth / aspect];
  return {
    x: Math.floor((viewWidth - frameWidth) / 2),
    y: Math.floor((viewHeight - frameHeight) / 2),
    width: frameWidth,
    height: frameHeight,
  };
}

/**
 * 타이틀의 세 겹을 놓는다(2026-12-05 사용자 지시로 게임 화면과 같은 상자에 넣었다).
 * 창의 비율과 상관없이 게임 화면과 같은 16:9 상자(gameFrame) 안에만 그리고, 상자 밖은 게임을 할 때처럼 비워 둔다.
 * 배경 그림(6365:3567)은 16:9보다 0.4% 넓어서, 상자의 높이에 맞추고 좌우를 같은 만큼 조금 자른다.
 * 로고와 글자는 배경과 같은 배율로 놓아, 피그마에서 배경 위에 놓인 자리 그대로 보인다. 둘 다 배경 그림 안에 있으므로 잘리지 않는다.
 */
export function layoutTitle(viewWidth: number, viewHeight: number, title: TitleConfig = TITLE): TitleLayout {
  const frame = gameFrame(viewWidth, viewHeight);
  const { stage, logo, press, menu } = title;
  const scale = Math.max(frame.width / stage.width, frame.height / stage.height);
  const place = (rect: TitleRect): TitleRect => ({
    x: frame.width / 2 + (rect.x - stage.width / 2) * scale,
    y: frame.height / 2 + (rect.y - stage.height / 2) * scale,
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
