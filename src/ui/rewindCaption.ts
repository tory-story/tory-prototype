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

  constructor(lines: readonly string[]) {
    this.lines = lines;
    void loadCaptionFont();
    const t = OPENING.captions;
    Object.assign(this.box.style, { position: 'fixed', inset: '0', background: '#000', zIndex: '45', pointerEvents: 'none' });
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
    const line = this.lines[this.index];
    if (line === undefined) {
      this.finish();
      return;
    }
    this.text.textContent = line;
    const start = t.startDelay;
    const shown = this.time - start;
    const end = t.fadeInSeconds + t.holdSeconds;
    let alpha = 0;
    if (shown > 0 && shown < t.fadeInSeconds) alpha = shown / t.fadeInSeconds;
    else if (shown >= t.fadeInSeconds && shown < end) alpha = 1;
    else if (shown >= end) alpha = Math.max(0, 1 - (shown - end) / t.fadeOutSeconds);
    this.text.style.opacity = alpha.toFixed(3);
    if (shown >= end + t.fadeOutSeconds + t.afterSeconds) {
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
