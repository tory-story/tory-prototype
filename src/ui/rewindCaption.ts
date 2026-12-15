import { OPENING } from '../config/opening';
import { element } from './dom';
import { CAPTION_FONT, loadCaptionFont } from './opening';

/**
 * 회귀한 뒤 눈을 뜨기 전, 검은 화면 가운데에 글을 차례로 띄운다(2026-12-16 연출 담당, config/dialogue.ts의 REWIND_LINES).
 * 오프닝의 검은 화면 대사(ui/opening.ts의 captionBlack)와 같은 글꼴, 크기, 색, 나타나고 사라지는 시간이다. 그동안 게임은 기다린다.
 */
export class RewindCaption {
  private readonly box = element('div', 'rewind-caption');
  private readonly text = element('div', '');
  private readonly lines: readonly string[];
  private index = 0;
  private time = 0;
  private done = false;

  /** 검은 화면이 나타나고(fadeIn) 글이 다 나온 뒤 걷히는(fadeOut) 시간(초). 0이면 바로 검고 바로 걷힌다 */
  private readonly fadeIn: number;
  private readonly fadeOut: number;
  private closing: number | null = null;

  constructor(lines: readonly string[], fade: { in: number; out: number } = { in: 0, out: 0 }) {
    this.lines = lines;
    this.fadeIn = fade.in;
    this.fadeOut = fade.out;
    void loadCaptionFont();
    const t = OPENING.captions;
    Object.assign(this.box.style, { position: 'fixed', inset: '0', background: '#000', zIndex: '45', pointerEvents: 'none', opacity: this.fadeIn > 0 ? '0' : '1' });
    Object.assign(this.text.style, {
      position: 'absolute',
      inset: '0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      textAlign: 'center',
      padding: '0 6vw',
      fontFamily: `${CAPTION_FONT}, serif`,
      fontSize: `${t.size * 100}vw`,
      color: t.color,
      letterSpacing: '0.02em',
      opacity: '0',
    });
    this.box.append(this.text);
    document.body.append(this.box);
  }

  get finished(): boolean {
    return this.done;
  }

  /** dt는 실제 시간(초)이다 */
  update(dt: number): void {
    if (this.done) return;
    const t = OPENING.captions;
    this.time += dt;
    if (this.closing !== null) {
      // 글이 다 나온 뒤 검은 화면이 걷힌다
      this.closing += dt;
      this.box.style.opacity = Math.max(0, 1 - this.closing / Math.max(this.fadeOut, 1e-3)).toFixed(3);
      if (this.closing >= this.fadeOut) this.finish();
      return;
    }
    if (this.index === 0 && this.time <= this.fadeIn) {
      this.box.style.opacity = Math.min(1, this.time / Math.max(this.fadeIn, 1e-3)).toFixed(3);
      return;
    }
    const line = this.lines[this.index];
    if (line === undefined) {
      if (this.fadeOut > 0) this.closing = 0;
      else this.finish();
      return;
    }
    this.text.textContent = line;
    const start = t.startDelay + (this.index === 0 ? this.fadeIn : 0);
    const shown = this.time - start;
    const end = t.fadeInSeconds + t.holdSeconds;
    let alpha = 0;
    if (shown > 0 && shown < t.fadeInSeconds) alpha = shown / t.fadeInSeconds;
    else if (shown >= t.fadeInSeconds && shown < end) alpha = 1;
    else if (shown >= end) alpha = Math.max(0, 1 - (shown - end) / t.fadeOutSeconds);
    this.text.style.opacity = alpha.toFixed(3);
    if (shown >= end + t.fadeOutSeconds + t.afterSeconds) {
      this.box.style.opacity = '1';
      this.index += 1;
      this.time = 0;
    }
  }

  finish(): void {
    if (this.done) return;
    this.done = true;
    this.box.remove();
  }
}
