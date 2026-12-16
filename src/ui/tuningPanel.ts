import GUI from 'lil-gui';
import type { Controller } from 'lil-gui';
import { PARAM_META, resolveParam } from '../config/defaults';
import type { GameConfig, ParamMeta } from '../config/defaults';
import { LEGACY_SECTION, panelLayout } from '../config/panelLayout';
import type { PanelFolder } from '../config/panelLayout';
import { SCHEMES, switchScheme } from '../config/presets';
import type { Scheme } from '../config/presets';
import { buildShareUrl } from '../config/share';
import type { Session } from '../config/share';

/** 항목 이름이 길어 예전 320px에서 넓혔다(2026-12-10) */
const PANEL_WIDTH = 360;

export interface PanelHooks {
  /** 설정값이 바뀐 직후 */
  onParamChange(meta: ParamMeta): void;
  onSchemeChange(): void;
  onRestart(): void;
  notify(message: string): void;
  /** 브라우저가 클립보드를 막았을 때 */
  showCopyFallback(text: string): void;
}

/** 찾기 칸이 거르는 항목 하나. text는 칸, 폴더, 항목의 이름과 설정 경로를 이어 붙인 글이다(searchText). */
interface Entry {
  controller: Controller;
  text: string;
}

/**
 * 설정값 전부를 실행 중에 바꾸는 패널. 항목은 config/defaults.ts의 표를 따라 저절로 생기고, 폴더의 자리는 config/panelLayout.ts가 정한다.
 * 맨 위의 찾기 칸에 항목 이름이나 설정 경로의 일부를 치면 맞는 항목과 그 폴더만 남기고 펼친다.
 */
export class TuningPanel {
  private readonly gui = new GUI({ title: '튜닝 패널', width: PANEL_WIDTH });
  private readonly stats = { fps: 0 };
  private readonly entries: Entry[] = [];
  /** 꼬리 조작 방식에 따라 보이고 숨는 폴더 */
  private readonly schemeFolders = new Map<GUI, Scheme>();
  private scheme: Scheme;
  private query = '';
  /** 찾기 시작하기 전에 폴더마다 열려 있었는지. 찾기 칸을 비우면 되돌린다. */
  private openBefore: Map<GUI, boolean> | null = null;

  constructor(session: Session, hooks: PanelHooks) {
    this.scheme = session.scheme;
    this.addSearch();
    this.gui.add(this.stats, 'fps').name('FPS').decimals(0).disable().listen();

    const actions = {
      restart: () => hooks.onRestart(),
      copyLink: () => copy(buildShareUrl(location.href, session), '링크를 복사했습니다.', hooks),
      copyJson: () => {
        const { scheme, room, easy, config } = session;
        return copy(JSON.stringify({ scheme, room, easy, config }, null, 2), '설정 JSON을 복사했습니다.', hooks);
      },
    };
    this.gui.add(actions, 'restart').name(session.debug ? '처음부터 (R)' : '처음부터');
    this.gui.add(actions, 'copyLink').name('지금 설정으로 링크 복사');
    this.gui.add(actions, 'copyJson').name('설정 JSON 복사');

    this.addParams(session, hooks);
    this.applyFilter('');
    this.gui.hide();
  }

  get visible(): boolean {
    return !this.gui._hidden;
  }

  toggle(): void {
    this.gui.show(!this.visible);
  }

  destroy(): void {
    this.gui.destroy();
  }

  setFps(fps: number): void {
    this.stats.fps = fps;
  }

  /** 맨 위의 찾기 칸. 입력 칸 안에서 누른 키는 게임이 받지 않는다(view/inputReader.ts의 onKeyDown). */
  private addSearch(): void {
    const row = document.createElement('div');
    row.className = 'lil-controller tuning-search';
    const input = document.createElement('input');
    input.type = 'search';
    input.placeholder = '설정 찾기 (이름이나 경로)';
    input.setAttribute('aria-label', '설정 찾기');
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.addEventListener('input', () => this.applyFilter(input.value));
    input.addEventListener('keydown', (event) => {
      if (event.code !== 'Escape') return;
      // 글이 있으면 지우고, 비어 있으면 칸에서 나온다
      event.preventDefault();
      if (input.value === '') input.blur();
      else {
        input.value = '';
        this.applyFilter('');
      }
    });
    // lil-gui의 항목처럼 칸에서 누른 키가 패널 밖으로 퍼지지 않게 한다
    row.addEventListener('keydown', (event) => event.stopPropagation());
    row.addEventListener('keyup', (event) => event.stopPropagation());
    row.append(input);
    this.gui.$children.prepend(row);
  }

  private addParams(session: Session, hooks: PanelHooks): void {
    const { top, sections } = panelLayout();
    for (const folder of top) this.addFolder(this.gui, folder, '', session.config, hooks);
    for (const section of sections) {
      const parent = this.gui.addFolder(section.label).close();
      if (section.label === LEGACY_SECTION) this.addSchemeChoice(parent, section.label, session, hooks);
      for (const folder of section.folders) this.addFolder(parent, folder, section.label, session.config, hooks);
    }
  }

  private addFolder(parent: GUI, { label, paths, scheme }: PanelFolder, sectionLabel: string, config: GameConfig, hooks: PanelHooks): void {
    const folder = parent.addFolder(label).close();
    if (scheme) this.schemeFolders.set(folder, scheme);
    for (const path of paths) {
      const meta = PARAM_META[path];
      const { section, key } = resolveParam(config, path);
      const control = meta.color ? folder.addColor(section, key) : folder.add(section, key, meta.min, meta.max, meta.step);
      control.name(meta.label).onChange(() => hooks.onParamChange(meta));
      // 이름에 마우스를 올리면 보고와 문서가 쓰는 설정 경로가 보인다
      control.$name.title = path;
      this.entries.push({ controller: control, text: searchText(sectionLabel, label, meta.label, path) });
    }
  }

  /** A 방식은 튜닝 패널과 주소의 ?scheme=A로만 고른다(CLAUDE.md 반드시 지킬 것 3번). 맨 아래 칸에 둔다. */
  private addSchemeChoice(parent: GUI, sectionLabel: string, session: Session, hooks: PanelHooks): void {
    const model = { scheme: session.scheme };
    const control = parent
      .add(model, 'scheme', [...SCHEMES])
      .name('꼬리 조작 방식')
      .onChange((next: Scheme) => {
        switchScheme(session.config, session.scheme, next, session.easy);
        session.scheme = next;
        this.scheme = next;
        this.gui.controllersRecursive().forEach((controller) => controller.updateDisplay());
        this.applyFilter(this.query);
        hooks.onSchemeChange();
      });
    this.entries.push({ controller: control, text: searchText(sectionLabel, '꼬리 조작 방식', 'scheme') });
  }

  /**
   * 찾기 칸의 글로 항목을 거른다. 빈칸으로 나눈 낱말이 모두 들어 있는 항목만 남기고, 남은 항목이 있는 폴더만 보이며 펼친다.
   * 폴더나 칸의 이름이 맞으면 그 안의 항목이 모두 맞는다. 글을 다 지우면 찾기 전에 열려 있던 폴더로 되돌린다.
   */
  private applyFilter(raw: string): void {
    this.query = raw;
    const terms = raw.toLowerCase().split(/\s+/).filter(Boolean);
    const searching = terms.length > 0;
    const folders = this.gui.foldersRecursive();
    if (searching && !this.openBefore) this.openBefore = new Map(folders.map((folder) => [folder, !folder._closed]));

    for (const { controller, text } of this.entries) controller.show(terms.every((term) => text.includes(term)));
    // foldersRecursive는 폴더를 그 안의 폴더보다 먼저 준다. 거꾸로 돌아 안쪽 폴더부터 정한다
    for (const folder of [...folders].reverse()) {
      const scheme = this.schemeFolders.get(folder);
      const filled = folder.controllers.some((controller) => !controller._hidden) || folder.folders.some((child) => !child._hidden);
      const shown = filled && (scheme === undefined || scheme === this.scheme);
      folder.show(shown);
      if (searching) folder.open(shown);
    }

    if (!searching && this.openBefore) {
      for (const [folder, open] of this.openBefore) folder.open(open);
      this.openBefore = null;
    }
  }
}

/** 찾기에 쓰는 글. 소문자로 바꾸고 빈칸을 빼서 '빠르기배율'처럼 붙여 쳐도 맞게 한다. */
function searchText(...parts: string[]): string {
  return parts.join(' ').toLowerCase().replace(/\s+/g, '');
}

async function copy(text: string, done: string, hooks: PanelHooks): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    hooks.notify(done);
  } catch {
    hooks.showCopyFallback(text);
  }
}
