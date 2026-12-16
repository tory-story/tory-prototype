import vineUrl from '../assets/hud/vine-deco.png';
import { assignable, clearKey, GAME_ACTIONS, KEY_SLOTS, keyName, rebind } from '../config/keys';
import type { GameAction, KeySlot } from '../config/keys';
import { changeSettings, onSettingsChange, resetSettings, userSettings } from '../config/userSettings';
import type { VolumeName } from '../config/userSettings';
import { element } from './dom';
import './settingsPanel.css';

const VOLUMES: readonly { name: VolumeName; label: string }[] = [
  { name: 'master', label: '전체 소리' },
  { name: 'music', label: '배경음악' },
  { name: 'effects', label: '효과음' },
];
/** 정해져 있어 바꾸지 않는 키. 지도를 여는 키를 알 수 있는 곳이 게임 밖에서는 여기뿐이다 */
const FIXED_KEYS: readonly (readonly [key: string, label: string])[] = [
  ['M', '지도'],
  ['Esc', '일시정지'],
  ['Enter', '대사 넘기기'],
];
/** 좌우 키를 한 번 누를 때 바뀌는 크기(%) */
const STEP = 10;
/** 아래의 안내 줄. 고른 칸에서 할 수 있는 일만 적는다 */
const HINTS = {
  volume: '↑↓ 이동   ←→ 소리 크기   Esc 닫기',
  key: 'Enter 바꾸기   Backspace 비우기   Esc 닫기',
  button: '↑↓←→ 이동   Enter 선택   Esc 닫기',
} as const;

interface KeyCell {
  action: GameAction;
  slot: KeySlot;
  button: HTMLButtonElement;
}

const labelOf = (action: GameAction): string => GAME_ACTIONS.find((each) => each.action === action)?.label ?? '';

/**
 * 설정 화면(2026-12-16). 소리 크기 셋과 키 바꾸기가 있다. 타이틀의 메뉴와 게임의 일시정지 창에서 연다.
 * 줄마다 왼쪽에 이름, 오른쪽에 값을 두고 위아래로 고르는 틀은 할로우 나이트의 소리 설정과 키보드 설정을 본떴다.
 * 키는 동작마다 기본 키와 보조 키 두 칸이고, 한 칸이 키 하나인 버튼이다. 키가 하나뿐인 동작의 나머지 칸도 글자 없는 버튼으로 둔다.
 * 창틀은 연출 담당의 대화창 그림에서 테두리를 떼어 만들었고(tools/settings-frame.py), 키 버튼은 게임 안의 키 그림(view/keyCap.ts)과 같은 색이다.
 * 열려 있는 동안 누른 키는 여기서만 받는다. 게임의 InputReader는 먼저 등록되어 있어 따로 쉬게 한다(InputReader.suspended).
 */
export class SettingsPanel {
  readonly root = element('div', 'settings');
  private readonly onClose: () => void;
  private readonly onVolume: (name: VolumeName) => void;
  /** 키보드로 옮겨 다니는 줄과 칸 */
  private readonly rows: HTMLElement[][] = [];
  private readonly sliders = new Map<VolumeName, { input: HTMLInputElement; value: HTMLElement }>();
  private readonly cells: KeyCell[] = [];
  private readonly hint = element('p', 'settings-hint');
  private readonly detach = new AbortController();
  private row = 0;
  private column = 0;
  /** 새 키를 기다리는 칸 */
  private waiting: KeyCell | null = null;

  /** onVolume은 소리 크기를 바꿀 때마다 부른다. 바뀐 크기를 들려주는 데 쓴다. */
  constructor(onClose: () => void, onVolume: (name: VolumeName) => void = () => undefined) {
    this.onClose = onClose;
    this.onVolume = onVolume;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', '설정');
    this.hint.setAttribute('role', 'status');
    const box = element('div', 'settings-box');
    box.append(this.vine('top'), this.vine('bottom'), element('h2', '', '설정'), element('h3', '', '소리'));
    for (const { name, label } of VOLUMES) box.append(this.volumeRow(name, label));
    const keyHead = element('h3', 'settings-key-head');
    keyHead.append(element('span', 'settings-name', '키'), ...KEY_SLOTS.map(({ label }) => element('span', 'settings-slot', label)));
    box.append(keyHead);
    for (const { action, label } of GAME_ACTIONS) box.append(this.keyRow(action, label));
    const fixed = element('p', 'settings-fixed');
    for (const [key, label] of FIXED_KEYS) {
      const item = element('span', '');
      item.append(element('kbd', '', key), label);
      fixed.append(item);
    }
    const buttons = element('div', 'settings-buttons');
    buttons.append(
      ...this.focusableRow([
        this.button('처음 설정으로', 'settings-button', () => this.reset()),
        this.button('닫기', 'settings-button', () => this.close()),
      ]),
    );
    box.append(fixed, buttons, this.hint);
    this.root.append(box);

    const { signal } = this.detach;
    window.addEventListener('keydown', (event) => this.onKeyDown(event), { signal, capture: true });
    // Space를 떼는 순간 브라우저가 초점이 있는 버튼을 한 번 더 누르지 않게 한다
    window.addEventListener('keyup', (event) => event.code === 'Space' && event.preventDefault(), { signal, capture: true });
    signal.addEventListener('abort', onSettingsChange(() => this.render()));
    this.showHint();
    this.render();
  }

  /** 화면에 붙인 뒤 부른다. 첫 줄을 고른 채로 연다. */
  focus(): void {
    this.select(0, 0);
  }

  destroy(): void {
    this.detach.abort();
    this.root.remove();
  }

  private close(): void {
    this.destroy();
    this.onClose();
  }

  private reset(): void {
    this.stopWaiting();
    resetSettings();
    this.hint.textContent = '처음 설정으로 되돌렸습니다.';
  }

  private vine(place: 'top' | 'bottom'): HTMLImageElement {
    const image = element('img', `settings-vine ${place}`);
    image.alt = '';
    image.draggable = false;
    image.src = vineUrl;
    return image;
  }

  private volumeRow(name: VolumeName, label: string): HTMLElement {
    const row = element('label', 'settings-row');
    const input = element('input', '');
    Object.assign(input, { type: 'range', min: '0', max: '100', step: String(STEP) });
    const value = element('span', 'settings-value');
    input.addEventListener('input', () => this.setVolume(name, Number(input.value)));
    this.sliders.set(name, { input, value });
    row.append(element('span', 'settings-name', label), ...this.focusableRow([input]), value);
    return row;
  }

  private keyRow(action: GameAction, label: string): HTMLElement {
    const row = element('div', 'settings-row');
    const cells = KEY_SLOTS.map(({ slot }): KeyCell => {
      const cell: KeyCell = { action, slot, button: this.button('', 'settings-key', () => this.startWaiting(cell)) };
      return cell;
    });
    this.cells.push(...cells);
    row.append(element('span', 'settings-name', label), ...this.focusableRow(cells.map(({ button }) => button)));
    return row;
  }

  private button(label: string, className: string, run: () => void): HTMLButtonElement {
    const button = element('button', className, label);
    button.type = 'button';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      run();
    });
    return button;
  }

  private focusableRow<T extends HTMLElement>(targets: T[]): T[] {
    const row = this.rows.push(targets) - 1;
    targets.forEach((target: HTMLElement, column) =>
      target.addEventListener('focus', () => {
        [this.row, this.column] = [row, column];
        // 키를 기다리다 다른 칸을 누르면 기다리기를 그만둔다
        if (this.waiting && this.waiting.button !== target) this.stopWaiting();
        else if (!this.waiting) this.showHint();
      }),
    );
    return targets;
  }

  private get target(): HTMLElement {
    return this.rows[this.row][this.column];
  }

  private select(row: number, column: number): void {
    this.row = (row + this.rows.length) % this.rows.length;
    this.column = Math.min(this.rows[this.row].length - 1, Math.max(0, column));
    this.target.focus();
    // 창이 뒤에 있으면 focus 이벤트가 오지 않아 여기서도 고친다
    this.showHint();
  }

  private showHint(): void {
    const { target } = this;
    const kind = target instanceof HTMLInputElement ? 'volume' : this.cells.some(({ button }) => button === target) ? 'key' : 'button';
    this.hint.textContent = HINTS[kind];
  }

  private setVolume(name: VolumeName, value: number): void {
    changeSettings({ [name]: Math.min(100, Math.max(0, value)) });
    this.onVolume(name);
  }

  private startWaiting(cell: KeyCell): void {
    this.waiting = cell;
    this.hint.textContent = '새로 사용할 키를 눌러 주세요. Esc를 누르면 취소합니다.';
    this.render();
  }

  private stopWaiting(): void {
    this.waiting = null;
    this.showHint();
    this.render();
  }

  private take({ action, slot }: KeyCell, code: string): void {
    if (!assignable(code)) {
      this.hint.textContent = '사용할 수 없는 키입니다. 다른 키를 눌러 주세요.';
      return;
    }
    const before = userSettings().keys;
    const { keys, from, changed } = rebind(before, action, slot, code);
    if (!changed) {
      this.hint.textContent = `'${labelOf(from ?? action)}'의 하나뿐인 키입니다. 다른 키를 눌러 주세요.`;
      return;
    }
    this.stopWaiting();
    changeSettings({ keys });
    if (!from || from === action) return;
    // 다른 동작이 사용하던 키를 골랐다. 이 칸에 키가 있었으면 서로 맞바뀌었고, 빈 칸이었으면 저쪽이 비었다
    this.hint.textContent = before[action][slot] ? `'${labelOf(from)}'의 키와 맞바꿨습니다.` : `'${labelOf(from)}'의 키를 옮겨 왔습니다.`;
  }

  private clear({ action, slot }: KeyCell): void {
    const keys = clearKey(userSettings().keys, action, slot);
    this.stopWaiting();
    if (keys) changeSettings({ keys });
    else this.hint.textContent = '하나뿐인 키는 비울 수 없습니다.';
  }

  private onKeyDown(event: KeyboardEvent): void {
    // 새로고침(F5)이나 전체 화면(F11) 같은 브라우저 동작은 막지 않는다
    if (event.ctrlKey || event.metaKey || event.altKey || /^F\d+$/.test(event.code)) return;
    event.stopPropagation();
    const erase = event.code === 'Backspace' || event.code === 'Delete';
    if (this.waiting) {
      event.preventDefault();
      if (event.repeat) return;
      if (event.code === 'Escape') this.stopWaiting();
      else if (erase) this.clear(this.waiting);
      else this.take(this.waiting, event.code);
      return;
    }
    const { target } = this;
    switch (event.code) {
      case 'Escape':
        if (!event.repeat) this.close();
        break;
      case 'Backspace':
      case 'Delete': {
        const cell = this.cells.find(({ button }) => button === target);
        if (cell && !event.repeat) this.clear(cell);
        break;
      }
      case 'ArrowUp':
      case 'KeyW':
        this.select(this.row - 1, this.column);
        break;
      case 'ArrowDown':
      case 'KeyS':
        this.select(this.row + 1, this.column);
        break;
      case 'ArrowLeft':
      case 'KeyA':
        this.sideways(target, -1);
        break;
      case 'ArrowRight':
      case 'KeyD':
        this.sideways(target, 1);
        break;
      case 'Enter':
      case 'NumpadEnter':
      case 'Space':
        if (!event.repeat && target instanceof HTMLButtonElement) target.click();
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  /** 소리 줄에서는 크기를 바꾸고, 나머지 줄에서는 옆 칸으로 옮긴다 */
  private sideways(target: HTMLElement, way: -1 | 1): void {
    for (const [name, { input }] of this.sliders) {
      if (input !== target) continue;
      this.setVolume(name, userSettings()[name] + way * STEP);
      return;
    }
    this.select(this.row, this.column + way);
  }

  private render(): void {
    const settings = userSettings();
    for (const [name, { input, value }] of this.sliders) {
      input.value = String(settings[name]);
      input.style.setProperty('--value', `${settings[name]}%`);
      value.textContent = `${settings[name]}%`;
    }
    for (const cell of this.cells) {
      const { action, slot, button } = cell;
      const waiting = this.waiting === cell;
      const code = settings.keys[action][slot];
      button.textContent = waiting ? '키 누르기' : code ? keyName(code) : '';
      button.classList.toggle('waiting', waiting);
      button.classList.toggle('arrow', !waiting && code !== null && code.startsWith('Arrow'));
      button.setAttribute('aria-label', `${labelOf(action)}, ${KEY_SLOTS[slot].label}, ${code ? keyName(code) : '빈 칸'}`);
    }
  }
}
