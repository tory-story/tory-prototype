import type { GameConfig } from '../config/defaults';
import { INTRO_MONOLOGUE } from '../config/dialogue';
import { element } from './dom';
import { loadCaptionFont } from './opening';

/**
 * 오프닝 뒤 첫 판이 열릴 때 화면 아래 대사창에 토리의 속말(config/dialogue.ts의 INTRO_MONOLOGUE)을 띄운다(2026-12-15 연출 담당).
 * 창의 모양과 글꼴, 글 색, 크기는 인물의 대사창과 같다. 게임 시간으로 흐르므로 멈춘 동안에는 기다린다. 다 보이면 창째 사라지고 다시 나오지 않는다.
 */
export class IntroCaption {
  // 2026-12-15 밤 연출 담당: 인물의 대사창(style.css의 .dialogue)과 같은 반투명한 검은 창, 흰 글자, 크기로 띄운다
  private readonly bar = element('div', 'dialogue intro-caption');
  private readonly text = element('p', 'dialogue-line');
  private time = 0;
  private gone = false;

  constructor(parent: HTMLElement) {
    void loadCaptionFont();
    this.text.textContent = INTRO_MONOLOGUE;
    Object.assign(this.bar.style, {
      opacity: '0',
      zIndex: '5',
    });
    this.bar.append(this.text);
    parent.append(this.bar);
  }

  /** dt는 게임 시간(초)이다. 멈춘 동안에는 0을 준다 */
  update(dt: number, { intro }: GameConfig): void {
    if (this.gone) return;
    if (!intro.enabled) {
      this.destroy();
      return;
    }
    this.time += dt;
    const fade = Math.max(intro.captionFadeSeconds, 1e-3);
    const t = this.time - intro.captionDelay;
    const end = intro.captionSeconds + fade;
    let alpha = 0;
    if (t > 0 && t < fade) alpha = t / fade;
    else if (t >= fade && t < end) alpha = 1;
    else if (t >= end) alpha = Math.max(0, 1 - (t - end) / fade);
    this.bar.style.opacity = alpha.toFixed(3);
    if (t >= end + fade) this.destroy();
  }

  destroy(): void {
    this.gone = true;
    this.bar.remove();
  }
}
