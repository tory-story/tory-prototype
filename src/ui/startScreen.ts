import { PLAYABLE_SCHEMES } from '../config/presets';
import type { Scheme } from '../config/presets';
import { COMMON_KEYS, keyList, SCHEME_GUIDES } from './controlsGuide';
import { button, element } from './dom';

// 디자인 담당의 타이틀 그림(로고와 "press to start" 글자가 그림에 들어 있다). 파일이 없으면 타이틀 없이 고르기 화면부터 보인다.
const TITLE_FILES = import.meta.glob<string>('../assets/title.{jpg,webp}', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});
const TITLE_URL: string | undefined = Object.values(TITLE_FILES)[0];

/** 타이틀에서 눌러도 넘어가지 않는 키. 새로고침(F5)과 개발자 도구(F12), 창 전환 같은 브라우저 동작을 막지 않는다. */
const PASS_KEYS = /^(F\d+|Tab|Alt|Control|Shift|Meta|OS|ContextMenu|AltGraph|CapsLock|NumLock|ScrollLock)$/;

/**
 * 첫 화면. showTitle이면 타이틀 그림을 먼저 띄우고, 아무 키나 누르거나 클릭하면 꼬리 조작 방식을 고르는 화면으로 넘어간다.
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
    if (showTitle && TITLE_URL) this.showTitle(TITLE_URL);
    else this.showChoice();
  }

  private showTitle(url: string): void {
    const title = element('div', 'title-screen');
    title.style.backgroundImage = `url("${url}")`;
    title.setAttribute('role', 'img');
    title.setAttribute('aria-label', 'TORY, press to start');
    this.root.replaceChildren(title);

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
    title.addEventListener('click', onClick);
    this.detach = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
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
