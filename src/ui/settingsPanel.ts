import { assignable, GAME_ACTIONS, keyName, keyNames, rebind } from '../config/keys';
import type { GameAction } from '../config/keys';
import { changeSettings, onSettingsChange, resetSettings, userSettings } from '../config/userSettings';
import type { VolumeName } from '../config/userSettings';
import { element } from './dom';
import './settingsPanel.css';

const VOLUMES: readonly { name: VolumeName; label: string }[] = [
  { name: 'master', label: '전체 소리' },
  { name: 'music', label: '배경음악' },
  { name: 'effects', label: '효과음' },
];
/** 좌우 키를 한 번 누를 때 바뀌는 크기(%) */
const STEP = 10;
const HINT = '↑↓ 이동   ←→ 소리 크기   Enter 선택   Esc 닫기';

/**
 * 설정 화면(2026-12-16). 소리 크기 셋과 키 바꾸기가 있다. 타이틀의 메뉴와 게임의 일시정지 창에서 연다.
 * 줄마다 왼쪽에 이름, 오른쪽에 값을 두고 위아래로 고르는 틀은 할로우 나이트의 소리 설정과 키보드 설정을 본떴다.
 * 열려 있는 동안 누른 키는 여기서만 받는다. 게임의 InputReader는 먼저 등록되어 있어 따로 쉬게 한다(InputReader.suspended).
 */
export class SettingsPanel {
  readonly root = element('div', 'settings');
  private readonly onClose: () => void;
  private readonly onVolume: (name: VolumeName) => void;
  private readonly rows: HTMLElement[] = [];
  private readonly sliders = new Map<VolumeName, { input: HTMLInputElement; value: HTMLElement }>();
  private readonly keyButtons = new Map<GameAction, HTMLButtonElement>();
  private readonly hint = element('p', 'settings-hint', HINT);
  private readonly detach = new AbortController();
  private selected = 0;
  /** 새 키를 기다리는 동작 */
  private waiting: GameAction | null = null;

  /** onVolume은 소리 크기를 바꿀 때마다 부른다. 바뀐 크기를 들려주는 데 쓴다. */
  constructor(onClose: () => void, onVolume: (name: VolumeName) => void = () => undefined) {
    this.onClose = onClose;
    this.onVolume = onVolume;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', '설정');
    const box = element('div', 'settings-box');
    box.append(element('h2', '', '설정'), element('h3', '', '소리'));
    for (const { name, label } of VOLUMES) box.append(this.volumeRow(name, label));
    box.append(element('h3', '', '키'));
    for (const { action, label } of GAME_ACTIONS) box.append(this.keyRow(action, label));
    const buttons = element('div', 'settings-buttons');
    buttons.append(
      this.focusable(this.button('처음 설정으로', () => this.reset())),
      this.focusable(this.button('닫기', () => this.close())),
    );
    box.append(buttons, this.hint);
    this.root.append(box);

    const { signal } = this.detach;
    window.addEventListener('keydown', (event) => this.onKeyDown(event), { signal, capture: true });
    // Space를 떼는 순간 브라우저가 초점이 있는 버튼을 한 번 더 누르지 않게 한다
    window.addEventListener('keyup', (event) => event.code === 'Space' && event.preventDefault(), { signal, capture: true });
    signal.addEventListener('abort', onSettingsChange(() => this.render()));
    this.render();
  }

  /** 화면에 붙인 뒤 부른다. 첫 줄을 고른 채로 연다. */
  focus(): void {
    this.select(0);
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

  private volumeRow(name: VolumeName, label: string): HTMLElement {
    const row = element('label', 'settings-row');
    const input = element('input', '');
    Object.assign(input, { type: 'range', min: '0', max: '100', step: String(STEP) });
    const value = element('span', 'settings-value');
    input.addEventListener('input', () => this.setVolume(name, Number(input.value)));
    this.sliders.set(name, { input, value });
    row.append(element('span', 'settings-name', label), this.focusable(input), value);
    return row;
  }

  private keyRow(action: GameAction, label: string): HTMLElement {
    const row = element('div', 'settings-row');
    const button = this.button('', () => this.startWaiting(action));
    button.classList.add('settings-key');
    this.keyButtons.set(action, button);
    row.append(element('span', 'settings-name', label), this.focusable(button));
    return row;
  }

  private button(label: string, run: () => void): HTMLButtonElement {
    const button = element('button', 'hud-button', label);
    button.type = 'button';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      run();
    });
    return button;
  }

  private focusable<T extends HTMLElement>(target: T): T {
    const index = this.rows.push(target) - 1;
    target.addEventListener('focus', () => (this.selected = index));
    return target;
  }

  private select(index: number): void {
    this.selected = (index + this.rows.length) % this.rows.length;
    this.rows[this.selected].focus();
  }

  private setVolume(name: VolumeName, value: number): void {
    changeSettings({ [name]: Math.min(100, Math.max(0, value)) });
    this.onVolume(name);
  }

  private startWaiting(action: GameAction): void {
    this.waiting = action;
    this.hint.textContent = '새로 쓸 키를 눌러 주세요. Esc를 누르면 취소합니다.';
    this.render();
  }

  private stopWaiting(): void {
    this.waiting = null;
    this.hint.textContent = HINT;
    this.render();
  }

  private take(action: GameAction, code: string): void {
    if (!assignable(code)) {
      this.hint.textContent = '사용할 수 없는 키입니다. 다른 키를 눌러 주세요.';
      return;
    }
    const { keys, moved } = rebind(userSettings().keys, action, code);
    this.stopWaiting();
    changeSettings({ keys });
    const other = GAME_ACTIONS.find((each) => each.action === moved);
    if (other) this.hint.textContent = `키를 서로 맞바꿨습니다. ${other.label}: ${keyNames(keys, other.action).join(', ')}`;
  }

  private onKeyDown(event: KeyboardEvent): void {
    // 새로고침(F5)이나 전체 화면(F11) 같은 브라우저 동작은 막지 않는다
    if (event.ctrlKey || event.metaKey || event.altKey || /^F\d+$/.test(event.code)) return;
    event.stopPropagation();
    if (this.waiting) {
      event.preventDefault();
      if (event.repeat) return;
      if (event.code === 'Escape') this.stopWaiting();
      else this.take(this.waiting, event.code);
      return;
    }
    const target = this.rows[this.selected];
    switch (event.code) {
      case 'Escape':
        if (!event.repeat) this.close();
        break;
      case 'ArrowUp':
      case 'KeyW':
        this.select(this.selected - 1);
        break;
      case 'ArrowDown':
      case 'KeyS':
        this.select(this.selected + 1);
        break;
      case 'ArrowLeft':
      case 'KeyA':
        this.nudge(target, -STEP);
        break;
      case 'ArrowRight':
      case 'KeyD':
        this.nudge(target, STEP);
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

  private nudge(target: HTMLElement, by: number): void {
    for (const [name, { input }] of this.sliders) if (input === target) this.setVolume(name, userSettings()[name] + by);
  }

  private render(): void {
    const settings = userSettings();
    for (const [name, { input, value }] of this.sliders) {
      input.value = String(settings[name]);
      value.textContent = `${settings[name]}%`;
    }
    for (const [action, button] of this.keyButtons) {
      const waiting = this.waiting === action;
      button.textContent = waiting ? '누르는 중' : keyNames(settings.keys, action).join(', ');
      button.classList.toggle('waiting', waiting);
      button.setAttribute('aria-label', `${GAME_ACTIONS.find((each) => each.action === action)?.label}, ${settings.keys[action].map(keyName).join(', ')}`);
    }
  }
}
