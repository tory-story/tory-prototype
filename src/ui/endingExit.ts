import { OPENING } from '../config/opening';
import { ENDING_SCENE_EXIT } from '../config/dialogue';
import { button as makeButton, element } from './dom';
import { CAPTION_FONT } from './opening';
import { PASS_KEYS } from './startScreen';
import { swallowUntilRelease } from './swallowKey';

/** 엔딩 장면이 끝난 검은 화면에서 첫 화면으로 돌아가는 때. 모두 자리값이다 */
export const ENDING_EXIT = {
  /** 이 시간(초) 동안 아무것도 누르지 않으면 스스로 돌아간다. 전시장에서 엔딩만 보고 자리를 떠도 다음 사람이 타이틀부터 본다 */
  autoSeconds: 10,
  /** 화면이 뜨고 이 시간(초) 동안은 받지 않는다. 장면을 건너뛰려고 연달아 누른 키에 곧바로 넘어가지 않게 한다 */
  guardSeconds: 0.5,
} as const;

/** 타이틀의 press to start와 같은 키만 "아무 키"로 친다. 새로고침이나 창 전환에 쓴 키로 넘어가지 않는다 */
function isPlainKey(event: KeyboardEvent): boolean {
  return !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey && !PASS_KEYS.test(event.key);
}

/**
 * 엔딩 장면(ui/endingScene.ts)이 끝난 뒤의 검은 화면. 안내 글 한 줄을 띄우고, 아무 키나 누르거나 화면을 누르거나 오래 가만히 두면 onLeave를 한 번 부른다.
 * 2026-12-17까지는 "처음부터" 버튼이 타이틀 없이 새 판을 바로 열어, 과제전에서 다음 사람이 타이틀을 보지 못했다.
 */
export class EndingExit {
  private readonly note = element('p', '', ENDING_SCENE_EXIT);
  private readonly button = makeButton('타이틀로', 'hud-button', () => undefined);
  private readonly listeners = new AbortController();
  private readonly timer: number;
  private readonly since = performance.now();

  constructor(box: HTMLElement, private readonly onLeave: () => void) {
    Object.assign(this.note.style, {
      position: 'absolute',
      left: '0',
      right: '0',
      bottom: '12vh',
      margin: '0',
      textAlign: 'center',
      fontFamily: `${CAPTION_FONT}, serif`,
      fontSize: 'clamp(16px, 1.6vw, 32px)',
      letterSpacing: '0.04em',
      color: OPENING.captions.color,
    });
    this.note.setAttribute('role', 'status');
    // 2026-12-17 연출 담당: 안내 글 위에 타이틀로 버튼을 둔다. 누르면 아래의 click이 받아 첫 화면으로 간다
    Object.assign(this.button.style, { position: 'absolute', left: '50%', bottom: 'calc(12vh + 3.2em)', transform: 'translateX(-50%)' });
    box.append(this.button, this.note);
    this.button.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, fill: 'forwards' });
    this.note.animate([{ opacity: 0 }, { opacity: 0.85 }], { duration: 600, fill: 'forwards' });
    const { signal } = this.listeners;
    window.addEventListener('keydown', (event) => this.onKey(event), { signal });
    // 누르는 순간이 아니라 뗀 뒤에 넘어가야, 떼는 자리에 뜬 타이틀의 메뉴가 눌리지 않는다
    window.addEventListener('click', () => this.ready && this.leave(), { signal });
    this.timer = window.setTimeout(() => this.leave(), ENDING_EXIT.autoSeconds * 1000);
  }

  destroy(): void {
    this.listeners.abort();
    window.clearTimeout(this.timer);
    this.note.remove();
    this.button.remove();
  }

  private get ready(): boolean {
    return performance.now() - this.since >= ENDING_EXIT.guardSeconds * 1000;
  }

  private onKey(event: KeyboardEvent): void {
    if (!this.ready || !isPlainKey(event)) return;
    event.preventDefault();
    // 누르고 있는 키가 되풀이해 들어와 타이틀까지 넘기지 않게 한다
    swallowUntilRelease(event.code);
    this.leave();
  }

  private leave(): void {
    this.listeners.abort();
    window.clearTimeout(this.timer);
    this.onLeave();
  }
}
