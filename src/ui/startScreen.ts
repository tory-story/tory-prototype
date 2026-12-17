import { actionOf } from '../config/keys';
import { TITLE } from '../config/title';
import type { TitleRect } from '../config/title';
import { userSettings } from '../config/userSettings';
import type { VolumeName } from '../config/userSettings';
import { hideBootNote } from './bootNote';
import { element } from './dom';
import './startScreen.css';
import { SettingsPanel } from './settingsPanel';
import { layoutTitle } from './titleLayout';
import { TitleLeaves } from './titleLeaves';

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

/** 오프닝의 나뭇잎. 타이틀에서도 검은 실루엣으로 바람에 날린다(titleLeaves.ts). 없으면 날리지 않는다 */
const LEAF = Object.values(import.meta.glob<string>('../assets/opening/leaf.png', { eager: true, query: '?url&no-inline', import: 'default' }))[0] ?? '';

/** 타이틀 그림 세 장이 모두 빌드에 들어 있는지. 없으면 첫 화면 없이 바로 게임을 연다. */
export const hasTitle = (): boolean => TITLE_LAYERS !== null;

/** 타이틀에서 눌러도 넘어가지 않는 키. 새로고침(F5)과 전체 화면(F11), 개발자 도구(F12), 창 전환 같은 브라우저 동작을 막지 않는다. */
export const PASS_KEYS = /^(F\d+|Tab|Alt|Control|Shift|Meta|OS|ContextMenu|AltGraph|CapsLock|NumLock|ScrollLock)$/;
/** 메뉴에서 위아래로 옮기는 키 */
const UP_KEYS = new Set(['ArrowUp', 'KeyW']);
const DOWN_KEYS = new Set(['ArrowDown', 'KeyS']);
/** 메뉴의 항목을 고르는 키 */
const CONFIRM_KEYS = new Set(['Enter', 'NumpadEnter', 'Space']);
/** 게임의 꼬리 공격 키로도 항목을 고른다. 설정에서 위아래로 옮기는 키를 공격에 묶었으면 옮기기만 한다 */
const confirms = (code: string): boolean =>
  CONFIRM_KEYS.has(code) || (!UP_KEYS.has(code) && !DOWN_KEYS.has(code) && actionOf(userSettings().keys, code) === 'attack');
/** 메뉴가 떠 있는 동안 화면 오른쪽 아래의 키 안내 */
const MENU_HINT = '↑↓ 이동   Enter 선택';
/** 전체 화면으로 바꾸지 못했을 때 안내 줄에 잠깐 띄우는 글 */
const FULLSCREEN_FAILED = '전체 화면으로 바꾸지 못했습니다. F11 키를 눌러 주세요.';

type Stage = 'press' | 'menu' | 'settings';

interface MenuItem {
  button: HTMLButtonElement;
  label: () => string;
  run: () => void;
  /** 고르고 있는 동안 메뉴 아래에 띄우는 설명 */
  detail?: string;
}

/** 설정 화면에서 바꾼 소리 크기를 들려주는 일. StartScene이 맡는다. */
export interface TitleSound {
  settingsOpen(open: boolean): void;
  volumeChanged(name: VolumeName): void;
}

const isFullscreen = (): boolean => document.fullscreenElement !== null;

/**
 * 첫 화면. 디자인 담당의 타이틀 그림을 띄우고, 아무 키나 눌렀다 떼거나 클릭하면 메뉴가 뜬다(2026-12-15).
 * 메뉴는 게임 시작, 설정(2026-12-16), 전체 화면 셋이고, 게임 시작을 고르면 같은 자리에서 난이도를 고른다(2026-12-16 개발 담당). 키는 설정에서 보고 바꾸므로 따로 있던 조작법 창은 지웠다(2026-12-16 사용자 지시). 사용자가 예전에 만든 Eyes on You의 시작 화면(로고 아래의 세로 메뉴, 구석의 키 안내)과
 * 팀의 본보기 게임인 할로우 나이트의 메인 메뉴(고른 항목만 밝고 양옆에 장식)를 본떴다. 고른 항목 양옆의 "-"는 "press to start" 그림의 것을 따랐다.
 * 예전에는 그 뒤에 꼬리 조작 방식을 고르는 화면이 있었는데, 2026-12-05에 사용자가 지우기로 해 게임이 바로 B 방식으로 시작한다.
 * 타이틀 그림이 없으면 이 화면을 만들지 않는다(hasTitle).
 */
export class StartScreen {
  private readonly root: HTMLElement;
  private readonly onStart: (easy: boolean) => void;
  /** 난이도 메뉴에서 이지 모드를 미리 골라 두는지. 이지 모드 주소로 열었거나 이지 모드를 하다 첫 화면으로 돌아왔을 때다 */
  private readonly easy: boolean;
  private readonly sound: TitleSound;
  private settings: SettingsPanel | null = null;
  private detach: (() => void) | null = null;
  private leaves: TitleLeaves | null = null;
  private leaveTimer = 0;

  constructor(root: HTMLElement, easy: boolean, onStart: (easy: boolean) => void, sound: TitleSound) {
    this.root = root;
    this.easy = easy;
    this.sound = sound;
    this.onStart = onStart;
    if (TITLE_LAYERS) this.showTitle(TITLE_LAYERS);
  }

  private showTitle(layers: TitleLayers): void {
    const title = element('div', 'title-screen');
    // 깜빡임의 숫자는 config/title.ts 한 곳에 있고, style.css의 title-blink가 이 값을 읽는다
    title.style.setProperty('--title-blink-min', String(TITLE.blink.minOpacity));
    title.style.setProperty('--title-blink-half', `${TITLE.blink.periodSeconds / 2}s`);
    // 오프닝에 맞춘 움직임의 숫자도 config/title.ts의 mood에 있고, style.css의 title-intro, title-drift, title-curtain이 읽는다
    title.style.setProperty('--title-intro', `${TITLE.mood.introSeconds}s`);
    title.style.setProperty('--title-drift', `${TITLE.mood.driftSeconds}s`);
    title.style.setProperty('--title-drift-scale', String(TITLE.mood.driftScale));
    title.style.setProperty('--title-leave', `${TITLE.mood.leaveSeconds}s`);

    const layer = (className: string, url: string, alt: string): HTMLImageElement => {
      const image = element('img', className);
      image.alt = alt;
      image.draggable = false;
      // 세 겹이 같은 프레임에 그려지게 한다. 기본값(auto)이면 큰 그림이 작은 그림보다 한두 프레임 늦게 그려질 수 있다
      image.decoding = 'sync';
      image.src = url;
      return image;
    };
    const bg = layer('title-bg', layers.bg, '');
    const logo = layer('title-logo', layers.logo, 'TORY');
    const press = layer('title-press', layers.press, 'press to start');

    // 메뉴. 항목마다 단추 하나이고, 키보드로 고른 항목과 마우스를 올린 항목이 같다
    const menu = element('div', 'title-menu');
    menu.setAttribute('role', 'menu');
    const hint = element('div', 'title-hint');
    const detail = element('div', 'title-menu-detail');

    // 세 겹과 메뉴는 게임 화면과 같은 상자 안에만 그린다. 보통은 창 전체다(ui/viewFit.ts)
    // 오프닝의 나뭇잎을 날리는 캔버스와 가장자리를 어둡게 하는 막은 배경 그림과 로고 사이에 놓는다(2026-12-15).
    // 검은 막(title-curtain)은 맨 위에 두고 "게임 시작"을 고르면 내린다
    this.leaves = LEAF ? new TitleLeaves(LEAF, 'title-leaves') : null;
    const shade = element('div', 'title-shade');
    const curtain = element('div', 'title-curtain');
    const frame = element('div', 'title-frame');
    frame.append(bg, ...(this.leaves ? [this.leaves.canvas] : []), shade, logo, press, menu, hint);
    // 게임을 시작하기 전에도 어느 빌드인지 볼 수 있게 왼쪽 아래에 빌드 번호를 띄운다(2026-12-16 개발 담당). 자리와 크기는 게임 안과 같다
    title.append(frame, element('div', 'title-build', __BUILD_VERSION__), curtain);
    this.root.replaceChildren(title);

    let stage: Stage = 'press';
    let selected = 0;
    let noteTimer = 0;

    const setHint = (text: string): void => {
      window.clearTimeout(noteTimer);
      hint.textContent = text;
    };
    const note = (text: string): void => {
      setHint(text);
      noteTimer = window.setTimeout(() => setHint(MENU_HINT), 4000);
    };

    const toggleFullscreen = (): void => {
      const change = isFullscreen() ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      change.catch(() => note(FULLSCREEN_FAILED));
    };

    const main: MenuItem[] = [];
    const difficulty: MenuItem[] = [];
    /** 지금 떠 있는 메뉴 */
    let items = main;
    const addItem = (list: MenuItem[], label: () => string, run: () => void, text?: string): void => {
      const button = element('button', 'title-menu-item');
      button.type = 'button';
      button.tabIndex = -1;
      button.setAttribute('role', 'menuitem');
      const index = list.length;
      button.addEventListener('mouseenter', () => select(index));
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        if (stage !== 'menu') return;
        select(index);
        run();
      });
      list.push({ button, label, run, detail: text });
    };
    const renderItems = (): void => {
      items.forEach((item, i) => {
        item.button.textContent = item.label();
        item.button.classList.toggle('selected', i === selected);
      });
      detail.textContent = items[selected]?.detail ?? '';
    };
    const select = (index: number): void => {
      selected = (index + items.length) % items.length;
      renderItems();
    };

    const openMenu = (list: MenuItem[], index: number): void => {
      items = list;
      menu.replaceChildren(...items.map(({ button }) => button), detail);
      select(index);
    };

    const setStage = (next: Stage): void => {
      stage = next;
      title.dataset.stage = next;
      if (next === 'menu') setHint(MENU_HINT);
    };
    const openSettings = (): void => {
      setStage('settings');
      this.settings = new SettingsPanel(
        () => {
          this.settings = null;
          this.sound.settingsOpen(false);
          setStage('menu');
        },
        (name) => this.sound.volumeChanged(name),
      );
      title.append(this.settings.root);
      this.settings.focus();
      this.sound.settingsOpen(true);
    };

    addItem(main, () => '게임 시작', () => openMenu(difficulty, this.easy ? 1 : 0));
    addItem(main, () => '설정', openSettings);
    addItem(main, () => (isFullscreen() ? '창 모드' : '전체 화면'), toggleFullscreen);
    addItem(difficulty, () => '보통 모드', () => this.next(false), '기본 난이도입니다.');
    addItem(difficulty, () => '이지 모드', () => this.next(true), '체력이 두 배이고 상대의 공격이 느립니다.');
    addItem(difficulty, () => '뒤로', () => openMenu(main, 0));
    openMenu(main, 0);
    setStage('press');

    // 상자와 세 겹, 메뉴의 자리와 크기를 창 크기에 맞춰 px로 적는다. 창 크기가 바뀌면 다시 적는다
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
      put(menu, placed.menu);
      this.leaves?.resize(placed.frame.width, placed.frame.height);
      // 메뉴의 글자는 칸 높이의 절반이고, 안내 줄의 글자는 상자 높이에 맞춘다(1080px 높이에서 22px)
      menu.style.setProperty('--row', `${placed.menu.height / TITLE.menu.rows}px`);
      frame.style.setProperty('--ui', `${placed.frame.height / 1080}px`);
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
    void Promise.all([bg, logo, press].map(settled)).then(() => {
      title.classList.add('ready');
      hideBootNote();
      this.leaves?.start();
    });

    // 고르는 키는 뗄 때 듣는다. 누를 때 넘어가면 같은 키를 떼는 순간 다음 화면이 그 키를 받는다(스페이스면 오프닝 건너뛰기나 점프).
    // 이 화면이 뜬 뒤에 누른 키만 센다. 새로고침 단축키처럼 뜨기 전에 누른 키를 떼도 넘어가지 않게 한다.
    const pressed = new Set<string>();
    const onKeyDown = (event: KeyboardEvent): void => {
      if (PASS_KEYS.test(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      pressed.add(event.code);
      if (stage !== 'menu') return;
      if (UP_KEYS.has(event.code)) select(selected - 1);
      if (DOWN_KEYS.has(event.code)) select(selected + 1);
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (!pressed.delete(event.code)) return;
      event.preventDefault();
      if (stage === 'press') setStage('menu');
      else if (stage === 'menu' && confirms(event.code)) items[selected]?.run();
      else if (stage === 'menu' && event.code === 'Escape') {
        if (items === difficulty) openMenu(main, 0);
        else setStage('press');
      }
    };
    const onClick = (): void => {
      if (stage === 'press') setStage('menu');
    };
    const onFullscreen = (): void => renderItems();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', layout);
    document.addEventListener('fullscreenchange', onFullscreen);
    title.addEventListener('click', onClick);
    this.detach = () => {
      window.clearTimeout(noteTimer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', layout);
      document.removeEventListener('fullscreenchange', onFullscreen);
      title.removeEventListener('click', onClick);
    };
  }

  /** 아직 아무것도 누르지 않은 처음 모습인지 */
  get fresh(): boolean {
    return this.root.querySelector<HTMLElement>('.title-screen')?.dataset.stage === 'press';
  }

  private next(easy: boolean): void {
    this.detach?.();
    this.detach = null;
    // 화면이 검게 덮인 뒤에 오프닝을 시작한다. 오프닝도 검은 화면에서 시작하므로 이음매가 보이지 않는다(style.css의 title-curtain).
    // 덮인 채로 두므로 오프닝이 끝나고 방이 열리기 전에 타이틀이 한 프레임 비치지 않는다
    const title = this.root.querySelector<HTMLElement>('.title-screen');
    title?.classList.add('leaving');
    const wait = title && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? TITLE.mood.leaveSeconds * 1000 : 0;
    this.leaveTimer = window.setTimeout(() => {
      this.leaves?.stop();
      this.onStart(easy);
    }, wait);
  }

  destroy(): void {
    this.settings?.destroy();
    this.settings = null;
    this.detach?.();
    this.detach = null;
    window.clearTimeout(this.leaveTimer);
    this.leaves?.stop();
    this.leaves = null;
    this.root.replaceChildren();
  }
}
