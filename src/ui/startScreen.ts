import { TITLE } from '../config/title';
import type { TitleRect } from '../config/title';
import { element } from './dom';
import { layoutTitle } from './titleLayout';

// 디자인 담당의 타이틀 그림 세 겹(배경, 로고, "press to start" 글자). 피그마에 따로 놓여 있는 것을 따로 받아 겹쳐 띄운다.
// 놓는 자리는 config/title.ts에, 그림을 바꾸는 방법은 docs/art-spec.md의 "타이틀 화면"에 있다.
// 셋 가운데 하나라도 없으면 타이틀 없이 바로 게임이 시작된다(tests/title.test.ts가 셋이 다 있는지 검사한다).
const TITLE_FILES = import.meta.glob<string>(
  ['../assets/title-bg.jpg', '../assets/title-logo.png', '../assets/title-press-to-start.png'],
  { eager: true, query: '?url&no-inline', import: 'default' },
);

interface TitleLayers {
  bg: string;
  logo: string;
  press: string;
}

function titleLayers(): TitleLayers | null {
  const bg = TITLE_FILES['../assets/title-bg.jpg'];
  const logo = TITLE_FILES['../assets/title-logo.png'];
  const press = TITLE_FILES['../assets/title-press-to-start.png'];
  return bg && logo && press ? { bg, logo, press } : null;
}

const TITLE_LAYERS = titleLayers();

/** 타이틀 그림 세 장이 모두 빌드에 들어 있는지. 없으면 첫 화면 없이 바로 게임을 연다. */
export const hasTitle = (): boolean => TITLE_LAYERS !== null;

/** 타이틀에서 눌러도 넘어가지 않는 키. 새로고침(F5)과 개발자 도구(F12), 창 전환 같은 브라우저 동작을 막지 않는다. */
const PASS_KEYS = /^(F\d+|Tab|Alt|Control|Shift|Meta|OS|ContextMenu|AltGraph|CapsLock|NumLock|ScrollLock)$/;

/**
 * 첫 화면. 디자인 담당의 타이틀 그림을 띄우고, 아무 키나 눌렀다 떼거나 클릭하면 onStart를 부른다.
 * 예전에는 그 뒤에 꼬리 조작 방식을 고르는 화면이 있었는데, 2026-12-05에 사용자가 지우기로 해 게임이 바로 B 방식으로 시작한다.
 * 키 안내는 게임 안의 도움말(F3)에 있다. 타이틀 그림이 없으면 이 화면을 만들지 않는다(hasTitle).
 */
export class StartScreen {
  private readonly root: HTMLElement;
  private readonly onStart: () => void;
  private detach: (() => void) | null = null;

  constructor(root: HTMLElement, onStart: () => void) {
    this.root = root;
    this.onStart = onStart;
    if (TITLE_LAYERS) this.showTitle(TITLE_LAYERS);
  }

  private showTitle(layers: TitleLayers): void {
    const title = element('div', 'title-screen');
    title.setAttribute('role', 'img');
    title.setAttribute('aria-label', 'TORY, press to start');
    // 깜빡임의 숫자는 config/title.ts 한 곳에 있고, style.css의 title-blink가 이 값을 읽는다
    title.style.setProperty('--title-blink-min', String(TITLE.blink.minOpacity));
    title.style.setProperty('--title-blink-half', `${TITLE.blink.periodSeconds / 2}s`);

    const layer = (className: string, url: string): HTMLImageElement => {
      const image = element('img', className);
      image.alt = '';
      image.draggable = false;
      // 세 겹이 같은 프레임에 그려지게 한다. 기본값(auto)이면 큰 그림이 작은 그림보다 한두 프레임 늦게 그려질 수 있다
      image.decoding = 'sync';
      image.src = url;
      return image;
    };
    const bg = layer('title-bg', layers.bg);
    const logo = layer('title-logo', layers.logo);
    const press = layer('title-press', layers.press);
    // 세 겹은 게임 화면과 같은 16:9 상자 안에만 그린다. 상자 밖은 게임을 할 때처럼 비어 있다(titleLayout.ts의 gameFrame)
    const frame = element('div', 'title-frame');
    frame.append(bg, logo, press);
    title.append(frame);
    this.root.replaceChildren(title);

    // 상자와 세 겹의 자리와 크기를 창 크기에 맞춰 px로 적는다. 창 크기가 바뀌면 다시 적는다
    const put = (target: HTMLElement, rect: TitleRect): void => {
      target.style.left = `${rect.x}px`;
      target.style.top = `${rect.y}px`;
      target.style.width = `${rect.width}px`;
      target.style.height = `${rect.height}px`;
    };
    const layout = (): void => {
      const placed = layoutTitle(title.clientWidth, title.clientHeight);
      put(frame, placed.frame);
      put(bg, placed.background);
      put(logo, placed.logo);
      put(press, placed.press);
    };
    layout();

    // 세 그림을 모두 불러온 뒤에 함께 보인다. 작은 글자 그림만 먼저 뜨지 않는다. 깜빡임도 이때 가장 밝은 데서 시작한다.
    // 불러오지 못한 그림이 있어도 기다리다 멈추지 않고 나머지를 보인다.
    const settled = (image: HTMLImageElement): Promise<void> =>
      new Promise((resolve) => {
        if (image.complete) {
          resolve();
          return;
        }
        image.addEventListener('load', () => resolve(), { once: true });
        image.addEventListener('error', () => resolve(), { once: true });
      });
    void Promise.all([bg, logo, press].map(settled)).then(() => title.classList.add('ready'));

    // 키를 뗄 때 넘어간다. 누를 때 넘어가면 같은 키를 떼는 순간 게임이 그 키를 받는다(스페이스면 점프).
    // 이 화면이 뜬 뒤에 누른 키만 센다. 새로고침 단축키처럼 뜨기 전에 누른 키를 떼도 넘어가지 않게 한다.
    const pressed = new Set<string>();
    const onKeyDown = (event: KeyboardEvent): void => {
      if (PASS_KEYS.test(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      pressed.add(event.code);
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (!pressed.has(event.code)) return;
      event.preventDefault();
      this.next();
    };
    const onClick = (): void => this.next();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', layout);
    title.addEventListener('click', onClick);
    this.detach = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', layout);
      title.removeEventListener('click', onClick);
    };
  }

  private next(): void {
    this.detach?.();
    this.detach = null;
    this.onStart();
  }

  destroy(): void {
    this.detach?.();
    this.detach = null;
    this.root.replaceChildren();
  }
}
