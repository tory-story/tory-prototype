import { PLAYABLE_SCHEMES } from '../config/presets';
import type { Scheme } from '../config/presets';
import { TITLE } from '../config/title';
import type { TitleRect } from '../config/title';
import { COMMON_KEYS, keyList, SCHEME_GUIDES } from './controlsGuide';
import { button, element } from './dom';
import { layoutTitle } from './titleLayout';

// 디자인 담당의 타이틀 그림 세 겹(배경, 로고, "press to start" 글자). 피그마에 따로 놓여 있는 것을 따로 받아 겹쳐 띄운다.
// 놓는 자리는 config/title.ts에, 그림을 바꾸는 방법은 docs/art-spec.md의 "타이틀 화면"에 있다.
// 셋 가운데 하나라도 없으면 타이틀 없이 고르기 화면부터 보인다(tests/title.test.ts가 셋이 다 있는지 검사한다).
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

/** 타이틀에서 눌러도 넘어가지 않는 키. 새로고침(F5)과 개발자 도구(F12), 창 전환 같은 브라우저 동작을 막지 않는다. */
const PASS_KEYS = /^(F\d+|Tab|Alt|Control|Shift|Meta|OS|ContextMenu|AltGraph|CapsLock|NumLock|ScrollLock)$/;

/**
 * 첫 화면. showTitle이면 타이틀 그림을 먼저 띄우고, 아무 키나 눌렀다 떼거나 클릭하면 꼬리 조작 방식을 고르는 화면으로 넘어간다.
 * 고르는 화면에서는 키 안내를 본다.
 */
export class StartScreen {
  private readonly root: HTMLElement;
  private readonly current: Scheme;
  private readonly version: string;
  private readonly onChoose: (scheme: Scheme) => void;
  private detach: (() => void) | null = null;

  /** current는 링크나 지난 판에서 고른 방식이다. 고르는 화면에서 처음에 그 단추에 초점을 둔다. */
  constructor(root: HTMLElement, current: Scheme, version: string, showTitle: boolean, onChoose: (scheme: Scheme) => void) {
    this.root = root;
    this.current = current;
    this.version = version;
    this.onChoose = onChoose;
    if (showTitle && TITLE_LAYERS) this.showTitle(TITLE_LAYERS);
    else this.showChoice();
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
    title.append(bg, logo, press);
    this.root.replaceChildren(title);

    // 세 겹의 자리와 크기를 창 크기에 맞춰 px로 적는다. 창 크기가 바뀌면 다시 적는다
    const put = (image: HTMLImageElement, rect: TitleRect): void => {
      image.style.left = `${rect.x}px`;
      image.style.top = `${rect.y}px`;
      image.style.width = `${rect.width}px`;
      image.style.height = `${rect.height}px`;
    };
    const layout = (): void => {
      const placed = layoutTitle(title.clientWidth, title.clientHeight);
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

    // 키를 뗄 때 넘어간다. 누를 때 넘어가면 같은 키를 떼는 순간(스페이스) 고르기 화면의 단추가 눌린다.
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
    this.showChoice();
  }

  private showChoice(): void {
    const panel = element('div', 'start');
    panel.append(element('h1', '', '토리 프로토타입'));
    // 고를 방식이 하나뿐이면(2026-11-30 밤부터 B만) 고르라는 말 없이 키 안내와 시작 단추만 둔다
    const single = PLAYABLE_SCHEMES.length === 1;
    if (!single) {
      const intro = element('p', 'start-intro');
      // 좁은 화면에서도 문장 단위로 줄이 나뉜다
      intro.append(
        element('span', 'nw', '꼬리 조작 방식을 선택해 주세요.'),
        ' ',
        element('span', 'nw', '게임 중에도 튜닝 패널에서 바꿀 수 있습니다.'),
      );
      panel.append(intro);
    }

    const cards = element('div', 'start-cards');
    let focused: HTMLButtonElement | null = null;
    for (const scheme of PLAYABLE_SCHEMES) {
      const { title, summary, keys } = SCHEME_GUIDES[scheme];
      const card = element('section', 'start-card');
      const start = button(single ? '시작하기' : `${scheme}로 시작하기`, 'start-button', () => this.onChoose(scheme));
      // 방식이 하나면 이동과 점프, 꼬리, 말 걸기 순서로 키를 한 칸에 모으고 그 아래에 시작 단추를 둔다
      if (single) card.append(keyList([...COMMON_KEYS.slice(0, 2), ...keys, ...COMMON_KEYS.slice(2)]), start);
      else card.append(element('h2', '', `${scheme}. ${title}`), element('p', '', summary), keyList(keys), start);
      cards.append(card);
      if (single || scheme === this.current) focused = start;
    }
    panel.append(cards);

    if (!single) {
      const common = element('section', 'start-common');
      common.append(keyList(COMMON_KEYS));
      panel.append(common, element('p', 'start-note', '조작 방식은 아직 정하지 않았습니다. 둘 다 해 보고 비교해 주세요.'));
    }
    panel.append(element('p', 'start-version', this.version));
    this.root.replaceChildren(panel);
    focused?.focus();
  }

  destroy(): void {
    this.detach?.();
    this.detach = null;
    this.root.replaceChildren();
  }
}
