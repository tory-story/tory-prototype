import { OPENING } from '../config/opening';
import { element } from './dom';
import { CAPTION_FONT, loadCaptionFont } from './opening';

/**
 * 위기에서 잔상을 고르는 동안 화면 위쪽에 뜨는 글(sim/recall.ts). 꼬리 불빛이 하나 남았을 때만 뜬다(config/dialogue.ts의 CHANCE_LINES). 싸움을 끊지
 * 않으려고 검은 화면 없이 글만 띄운다. 글꼴과 색은 RewindCaption과 같다
 */
export class CrisisCaption {
  private readonly text = element('div', 'crisis-caption');
  private level = 0;

  constructor(line: string) {
    void loadCaptionFont();
    const t = OPENING.captions;
    this.text.textContent = line;
    Object.assign(this.text.style, {
      position: 'fixed',
      left: '0',
      right: '0',
      top: '22vh',
      textAlign: 'center',
      pointerEvents: 'none',
      zIndex: '45',
      fontFamily: `${CAPTION_FONT}, serif`,
      fontSize: `${t.size * 100}vw`,
      color: t.color,
      letterSpacing: '0.02em',
      textShadow: '0 0 0.6em #000, 0 0 0.25em #000',
      opacity: '0',
    });
    document.body.append(this.text);
  }

  /** shown이면 나타나고 아니면 사라진다. 다 사라졌으면 참을 준다. dt는 실제 시간(초)이다 */
  update(dt: number, shown: boolean): boolean {
    this.level = Math.max(0, Math.min(1, this.level + (shown ? dt : -dt) / OPENING.captions.fadeInSeconds));
    this.text.style.opacity = this.level.toFixed(3);
    return !shown && this.level <= 0;
  }

  destroy(): void {
    this.text.remove();
  }
}

/** 글 둘레의 짙은 바탕이 퍼지는 크기. 화면 폭에 대한 비율(vw)로 잰 가로와 세로 반지름이다. 자리값이다 */
const VEIL = { x: 36, y: 11 };

function veilBackground({ dim, band }: { dim: number; band: number }): string {
  const stop = (share: number, at: number): string => `rgba(0, 0, 0, ${(band * share).toFixed(3)}) ${at}%`;
  const glow = `radial-gradient(ellipse ${VEIL.x}vw ${VEIL.y}vw at 50% 50%, ${stop(1, 0)}, ${stop(0.92, 30)}, ${stop(0.5, 62)}, ${stop(0.14, 86)}, ${stop(0, 100)})`;
  return `${glow}, rgba(0, 0, 0, ${dim})`;
}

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
  /** 지금 글의 짙기(0~1) */
  private alpha = 0;

  /**
   * veil을 주면 화면을 새까맣게 덮지 않고 게임 화면이 비치게 한다(2026-12-17 개발 담당). dim은 화면 전체를 덮는 검은 바탕의 짙기(0~1),
   * band는 글 둘레만 더 짙게 까는 검은 바탕의 짙기(0~1)다. 글에서 멀어질수록 옅어져 경계가 보이지 않는다
   */
  constructor(lines: readonly string[], fade: { in: number; out: number } = { in: 0, out: 0 }, veil?: { dim: number; band: number }) {
    this.lines = lines;
    this.fadeIn = fade.in;
    this.fadeOut = fade.out;
    void loadCaptionFont();
    const t = OPENING.captions;
    Object.assign(this.box.style, { position: 'fixed', inset: '0', background: veil ? veilBackground(veil) : '#000', zIndex: '45', pointerEvents: 'none', opacity: this.fadeIn > 0 ? '0' : '1' });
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

  /** 검은 화면이 다 덮였는지. 밑에 깔린 화면을 이때 치운다 */
  get covered(): boolean {
    return this.index > 0 || this.time > this.fadeIn;
  }

  /** 다 덮인 검은 화면이 가만히 있는지. 글이 나타나거나 사라지는 중이 아니라서, 이때는 화면이 잠깐씩 멈춰도 보이지 않는다 */
  get resting(): boolean {
    return this.covered && this.closing === null && (this.alpha === 0 || this.alpha === 1);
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
    this.alpha = alpha;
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
