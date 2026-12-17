import type { GameConfig } from '../config/defaults';
import { INTRO_FOLLOW_LINES, INTRO_MONOLOGUE } from '../config/dialogue';
import { element } from './dom';
import { loadCaptionFont } from './opening';

/** 오프닝 뒤 첫 판에서 속말을 띄울지 정하는 데 쓰는 지금의 모습 */
export interface IntroCaptionContext {
  /** 토리 몸통의 가로 자리(m) */
  x: number;
  /** 첫 판의 줌이 끝나 원래 화면이 됐는지 */
  zoomedOut: boolean;
  /** #2의 나루가 화면 안에 보이는지 */
  naruOnScreen: boolean;
  /** 인물의 대화창이 열려 있는지. 열려 있으면 속말을 바로 치운다(같은 자리에 겹친다) */
  talking: boolean;
  /** 같은 자리에 다른 속말이 떠 있는지(덩굴에 걸린 장면). 그때도 지금 줄을 치운다 */
  covered: boolean;
  /** 마을을 벗어났는지. 남은 줄은 마을의 이야기라 버린다 */
  leftVillage: boolean;
}

/**
 * 오프닝 뒤 첫 판이 열릴 때 화면 아래 대사창에 토리의 속말을 차례로 띄운다(2026-12-15, 2026-12-16 연출 담당).
 * 첫 줄(config/dialogue.ts의 INTRO_MONOLOGUE)은 눈을 뜨고 흐린 화면이 걷힌 뒤(intro.captionDelay) 뜬다. 다음 줄들(INTRO_FOLLOW_LINES)은
 * 토리가 앞으로 갈수록 하나씩 뜬다. "나루다!"는 줌이 풀리고 나루가 화면에 보일 때 뜬다. 한 줄이 다 사라진 뒤에만 다음 줄이 뜬다.
 * 창의 모양과 글꼴, 글 색, 크기는 인물의 대사창과 같다. 게임 시간으로 흐르므로 멈춘 동안에는 기다린다.
 */
export class IntroCaption {
  // 인물의 대사창(style.css의 .dialogue)과 같은 반투명한 검은 창, 흰 글자, 크기로 띄운다
  private readonly bar = element('div', 'dialogue intro-caption');
  private readonly text = element('p', 'dialogue-line');
  private readonly lines = [INTRO_MONOLOGUE, ...INTRO_FOLLOW_LINES];
  /** 지금 줄(lines의 차례)과 그 줄이 뜬 뒤 지난 시간(초). 기다리는 동안에는 shown이 null이다 */
  private index = 0;
  private shown: number | null = null;
  /** 판이 열린 뒤 지난 시간(초), 시작 자리(m), 지난 줄이 사라질 때의 자리(m) */
  private time = 0;
  private startX: number | null = null;
  private lastX: number | null = null;
  private gone = false;
  /** 대화창이 열린 적이 있는지. 첫 판의 속말이 뜨는 길에서 말을 걸 수 있는 인물은 나루뿐이다 */
  private metNaru = false;

  constructor(parent: HTMLElement) {
    void loadCaptionFont();
    Object.assign(this.bar.style, { opacity: '0', zIndex: '5' });
    this.bar.append(this.text);
    parent.append(this.bar);
  }

  /** dt는 게임 시간(초)이다. 멈춘 동안에는 0을 준다 */
  update(dt: number, { intro }: GameConfig, now: IntroCaptionContext): void {
    if (this.gone) return;
    if (!intro.enabled || now.leftVillage || this.index >= this.lines.length) {
      this.destroy();
      return;
    }
    this.time += dt;
    this.startX ??= now.x;
    if (now.talking) this.metNaru = true;
    if (now.talking || now.covered) {
      // 대화창과 같은 자리라 겹치지 않게 지금 줄을 치우고, 대화가 끝난 뒤 다음 줄을 기다린다
      if (this.shown !== null) this.next(now.x);
      this.bar.style.opacity = '0';
      return;
    }
    if (this.shown === null) {
      // 이미 나루와 이야기했으면 "나루다!"는 건너뛴다(2026-12-17)
      if (this.metNaru && this.lines[this.index] === INTRO_FOLLOW_LINES[1]) this.next(now.x);
      if (!this.ready(intro, now)) return;
      this.text.textContent = this.lines[this.index];
      this.shown = 0;
    }
    this.shown += dt;
    const fade = Math.max(intro.captionFadeSeconds, 1e-3);
    const hold = this.index === 0 ? intro.captionSeconds : intro.lineSeconds;
    const t = this.shown;
    const end = fade + hold;
    let alpha = 1;
    if (t < fade) alpha = t / fade;
    else if (t >= end) alpha = Math.max(0, 1 - (t - end) / fade);
    this.bar.style.opacity = alpha.toFixed(3);
    if (t >= end + fade) this.next(now.x);
  }

  /** 다음 줄을 띄울 때인지 */
  private ready(intro: GameConfig['intro'], now: IntroCaptionContext): boolean {
    const line = this.lines[this.index];
    if (this.index === 0) return this.time >= intro.captionDelay;
    const moved = now.x - (this.lastX ?? this.startX ?? now.x);
    // "나루다!"는 화면이 넓어지고 나루가 보일 때 뜬다
    if (line === INTRO_FOLLOW_LINES[1]) return now.zoomedOut && now.naruOnScreen;
    return moved >= intro.lineEvery;
  }

  private next(x: number): void {
    this.index += 1;
    this.shown = null;
    this.lastX = x;
    this.bar.style.opacity = '0';
  }

  destroy(): void {
    this.gone = true;
    this.bar.remove();
  }
}

/** 필요 없어진 속말이 걷히는 시간(초) */
const DISMISS_SECONDS = 0.25;

/**
 * 화면 아래 대사창에 토리의 속말 한 줄을 띄웠다가 치운다(2026-12-16 연출 담당, #3의 다리). 모양과 시간은 첫 판의 속말과 같다
 * (intro.captionFadeSeconds, intro.lineSeconds). 게임 시간으로 흐른다.
 */
export class LineCaption {
  private readonly bar = element('div', 'dialogue intro-caption');
  private readonly text = element('p', 'dialogue-line');
  private time = 0;
  private gone = false;
  /** 걷히기 시작할 때의 짙기와 그 뒤 지난 시간(초). 걷히는 중이 아니면 null이다 */
  private leaving: { alpha: number; time: number } | null = null;
  private alpha = 0;

  constructor(parent: HTMLElement, line: string) {
    void loadCaptionFont();
    this.text.textContent = line;
    Object.assign(this.bar.style, { opacity: '0', zIndex: '5' });
    this.bar.append(this.text);
    parent.append(this.bar);
  }

  get finished(): boolean {
    return this.gone;
  }

  update(dt: number, { intro }: GameConfig): void {
    if (this.gone) return;
    if (this.leaving) {
      this.leaving.time += dt;
      const left = this.leaving.alpha - this.leaving.time / DISMISS_SECONDS;
      this.bar.style.opacity = Math.max(0, left).toFixed(3);
      if (left <= 0) this.destroy();
      return;
    }
    this.time += dt;
    const fade = Math.max(intro.captionFadeSeconds, 1e-3);
    const end = fade + intro.lineSeconds + 0.6;
    const t = this.time;
    const alpha = t < fade ? t / fade : t < end ? 1 : Math.max(0, 1 - (t - end) / fade);
    this.alpha = alpha;
    this.bar.style.opacity = alpha.toFixed(3);
    if (t >= end + fade) this.destroy();
  }

  /** 다 읽히기를 기다리지 않고 지금부터 짧게 걷는다 */
  dismiss(): void {
    this.leaving ??= { alpha: this.alpha, time: 0 };
  }

  destroy(): void {
    this.gone = true;
    this.bar.remove();
  }
}
