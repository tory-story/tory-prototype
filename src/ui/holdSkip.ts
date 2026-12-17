import { OPENING } from '../config/opening';
import { element } from './dom';
import { CAPTION_FONT } from './opening';
import { swallowUntilRelease } from './swallowKey';

/**
 * 장면을 건너뛰는 키와 오른쪽 아래의 안내 글(엔딩 장면, ui/endingScene.ts). 오프닝(ui/opening.ts)과 같은 방식이고 값도 config/opening.ts의 holdSkip을 같이 쓴다.
 * 스페이스 키를 꾹 누르고 있거나 Esc를 누르면 건너뛴다. 아무 키나 누르면 안내 글이 떠올랐다가 조금 뒤에 사라진다.
 * 장면 전부터 누르고 있던 키는 되풀이(repeat)로만 들어오므로 세지 않는다.
 */
export class HoldSkip {
  private readonly hint = element('div', '');
  private readonly bar = element('div', '');
  private readonly listeners = new AbortController();
  private hintTimer = 0;
  private frame = 0;
  /** 스페이스 키를 누르기 시작한 때(performance.now). 누르고 있지 않으면 0 */
  private since = 0;

  constructor(box: HTMLElement, text: string, private readonly onSkip: () => void) {
    this.hint.textContent = text;
    Object.assign(this.hint.style, {
      position: 'absolute',
      right: '3vw',
      bottom: '3vw',
      fontFamily: `${CAPTION_FONT}, serif`,
      fontSize: 'clamp(14px, 1.25vw, 26px)',
      letterSpacing: '0.04em',
      whiteSpace: 'nowrap',
      opacity: '0',
      transition: `opacity ${OPENING.holdSkip.fadeSeconds}s ease`,
      pointerEvents: 'none',
    });
    Object.assign(this.bar.style, { height: '2px', marginTop: '0.5em', background: 'currentColor', transform: 'scaleX(0)', transformOrigin: 'left center' });
    this.hint.append(this.bar);
    this.onWhite(false);
    box.append(this.hint);
    const { signal } = this.listeners;
    window.addEventListener('keydown', (event) => this.onKey(event), { signal });
    window.addEventListener('keyup', (event) => event.code === OPENING.holdSkip.code && this.letGo(), { signal });
    // 창을 벗어나면 키를 뗀 것을 받지 못하므로 뗀 것으로 친다
    window.addEventListener('blur', () => this.letGo(), { signal });
  }

  /** 하얀 화면에서는 안내 글을 검게 쓴다 */
  onWhite(white: boolean): void {
    this.hint.style.color = white ? '#000' : OPENING.captions.color;
    this.hint.style.textShadow = white ? 'none' : '0 0 0.5em rgba(0,0,0,0.8)';
  }

  destroy(): void {
    this.listeners.abort();
    // 키가 눌린 채로 장면이 끝나고 버튼이 뜬다. 뗄 때까지 막지 않으면 떼는 순간 버튼이 눌린다
    if (this.since) swallowUntilRelease(OPENING.holdSkip.code);
    this.since = 0;
    window.clearTimeout(this.hintTimer);
    cancelAnimationFrame(this.frame);
    this.hint.remove();
  }

  private onKey(event: KeyboardEvent): void {
    if (event.code === OPENING.holdSkip.code) event.preventDefault();
    if (event.repeat) return;
    if (event.key === OPENING.skipKey) {
      this.onSkip();
      return;
    }
    this.hint.style.opacity = '0.85';
    if (event.code === OPENING.holdSkip.code) this.hold();
    else if (!this.since) this.hideLater();
  }

  /** 누르고 있는 동안 안내 글 밑의 줄을 채우고, 다 차면 건너뛴다 */
  private hold(): void {
    this.since = performance.now();
    window.clearTimeout(this.hintTimer);
    this.bar.style.transition = 'none';
    const tick = (now: number): void => {
      const progress = (now - this.since) / (OPENING.holdSkip.seconds * 1000);
      this.bar.style.transform = `scaleX(${Math.min(1, Math.max(0, progress))})`;
      if (progress < 1) {
        this.frame = requestAnimationFrame(tick);
        return;
      }
      this.onSkip();
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** 다 차기 전에 떼면 줄이 비고, 안내 글은 조금 뒤에 사라진다 */
  private letGo(): void {
    cancelAnimationFrame(this.frame);
    if (!this.since) return;
    this.since = 0;
    this.bar.style.transition = 'transform 0.2s ease-out';
    this.bar.style.transform = 'scaleX(0)';
    this.hideLater();
  }

  private hideLater(): void {
    window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => (this.hint.style.opacity = '0'), OPENING.holdSkip.showSeconds * 1000);
  }
}
