import { isMuted } from '../audio/mute';
import { rush, warmWind } from '../audio/openingSounds';
import { render } from '../audio/synth';
import type { Recipe } from '../audio/synth';
import { ENDING_SCENE_LINES } from '../config/dialogue';
import { OPENING } from '../config/opening';
import { gainOf, userSettings } from '../config/userSettings';
import { element } from './dom';
import { CAPTION_FONT, loadCaptionFont } from './opening';

const HILL_URL = Object.values(import.meta.glob<string>('../assets/ending/ending-hill.jpg', { eager: true, query: '?url&no-inline', import: 'default' }))[0];
const FLY_URL = Object.values(import.meta.glob<string>('../assets/ending/ending-fly.jpg', { eager: true, query: '?url&no-inline', import: 'default' }))[0];

/**
 * 엔딩을 고른 뒤의 장면(2026-12-16 연출 담당). 예전의 제목, 나루의 대답, 그 뒤의 일을 적은 글 대신 이 장면을 튼다.
 * 1. 검은 화면에 "토리야, 그거 알아?"가 뜨고 바람이 솨아악 커진다.
 * 2. 언덕 그림이 오프닝 씬 1처럼 왼쪽에서 오른쪽으로 흐른다. 바람은 조금 작아진다.
 * 3. 검은 화면에 "우리도"가 뜬다.
 * 4. 하늘을 나는 도마뱀 그림 위에 "하늘을 나는 도마뱀이 될 수 있어!"가 뜬다.
 * 끝나면 onDone을 부른다(첫 화면으로 버튼을 띄운다). 시간은 ENDING_SCENE에 있는 자리값이다.
 */
export const ENDING_SCENE = {
  /** 첫 글이 머무는 시간과 바람이 커지는 시간(초) */
  firstSeconds: 3.2,
  /** 언덕 그림이 흐르는 시간(초)과 확대 비율(오프닝 씬 1과 같다) */
  hillSeconds: 7,
  panScale: OPENING.s1.panScale,
  /** "우리도"가 머무는 시간(초) */
  usSeconds: 2.4,
  /** 마지막 그림과 글이 머무는 시간(초) */
  lastSeconds: 5,
  /** 그림과 글이 나타나고 사라지는 시간(초) */
  fadeSeconds: 0.9,
  /** 바람의 크기. 커질 때와 언덕에서(조금 더 작게) */
  windLoud: 0.55,
  windSoft: 0.3,
} as const;

export class EndingScene {
  private readonly box = element('div', 'ending-scene-box');
  private readonly picture = element('img', '');
  private readonly caption = element('div', '');
  private audio: AudioContext | null = null;
  private wind: GainNode | null = null;
  private stopped = false;
  private readonly timers: number[] = [];

  constructor(private readonly onDone: () => void) {
    void loadCaptionFont();
    const t = OPENING.captions;
    Object.assign(this.box.style, { position: 'fixed', inset: '0', background: '#000', zIndex: '1300', overflow: 'hidden' });
    Object.assign(this.picture.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      opacity: '0',
      transformOrigin: '50% 50%',
    });
    Object.assign(this.caption.style, {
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
      textShadow: '0 0 18px rgba(0,0,0,0.85)',
      opacity: '0',
    });
    this.box.append(this.picture, this.caption);
    document.body.append(this.box);
    void this.play();
  }

  private wait(seconds: number): Promise<void> {
    return new Promise((resolve) => this.timers.push(window.setTimeout(resolve, seconds * 1000)));
  }

  private fade(el: HTMLElement, to: number, seconds = ENDING_SCENE.fadeSeconds): void {
    el.style.transition = `opacity ${seconds}s ease`;
    el.style.opacity = String(to);
  }

  private async say(text: string, hold: number): Promise<void> {
    this.caption.textContent = text;
    this.fade(this.caption, 1);
    await this.wait(ENDING_SCENE.fadeSeconds + hold);
    this.fade(this.caption, 0);
    await this.wait(ENDING_SCENE.fadeSeconds);
  }

  private async play(): Promise<void> {
    const s = ENDING_SCENE;
    const [first, us, last] = ENDING_SCENE_LINES;
    const total = s.firstSeconds + s.hillSeconds + s.usSeconds + s.lastSeconds + s.fadeSeconds * 8;
    this.startWind(total);
    // 1. 검은 화면에 첫 글, 바람이 솨아악 커진다
    this.windTo(s.windLoud, s.firstSeconds);
    await this.say(first, s.firstSeconds);
    if (this.stopped) return;
    // 2. 언덕 그림이 왼쪽에서 오른쪽으로 흐른다. 바람은 조금 작게
    if (HILL_URL) {
      const shift = ((s.panScale - 1) / 2 / s.panScale) * 100;
      this.picture.src = HILL_URL;
      Object.assign(this.picture.style, { transition: 'none', transform: `scale(${s.panScale}) translateX(${shift}%)` });
      void this.picture.offsetWidth;
      this.picture.style.transition = `opacity ${s.fadeSeconds}s ease, transform ${s.hillSeconds + s.fadeSeconds * 2}s linear`;
      this.picture.style.opacity = '1';
      this.picture.style.transform = `scale(${s.panScale}) translateX(${-shift}%)`;
    }
    this.windTo(s.windSoft, 1.5);
    await this.wait(s.fadeSeconds + s.hillSeconds);
    this.fade(this.picture, 0);
    await this.wait(s.fadeSeconds);
    if (this.stopped) return;
    // 3. 검은 화면에 "우리도"
    await this.say(us, s.usSeconds);
    if (this.stopped) return;
    // 4. 하늘을 나는 도마뱀 그림 위에 마지막 글
    if (FLY_URL) {
      this.picture.src = FLY_URL;
      Object.assign(this.picture.style, { transition: 'none', transform: 'scale(1)' });
      void this.picture.offsetWidth;
      this.picture.style.transition = `opacity ${s.fadeSeconds}s ease, transform ${s.lastSeconds + s.fadeSeconds * 2}s ease-out`;
      this.picture.style.opacity = '1';
      this.picture.style.transform = 'scale(1.06)';
    }
    await this.say(last, s.lastSeconds);
    this.windTo(0, 1.2);
    if (this.stopped) return;
    this.onDone();
  }

  private startWind(seconds: number): void {
    if (isMuted()) return;
    try {
      const context = new AudioContext();
      const gain = context.createGain();
      gain.gain.value = 0;
      gain.connect(context.destination);
      const play = (recipe: Recipe, seed: number): void => {
        const samples = render(recipe, context.sampleRate, seed);
        const buffer = context.createBuffer(1, samples.length, context.sampleRate);
        buffer.getChannelData(0).set(samples);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        source.start();
      };
      play(warmWind(seconds), 5);
      // 첫 글 동안 솨아악 커지는 바람
      play(rush(0.2, ENDING_SCENE.firstSeconds), 9);
      this.audio = context;
      this.wind = gain;
    } catch {
      this.audio = null;
    }
  }

  /** 바람의 크기를 seconds초에 걸쳐 level로 옮긴다 */
  private windTo(level: number, seconds: number): void {
    const { audio, wind } = this;
    if (!audio || !wind) return;
    const now = audio.currentTime;
    wind.gain.cancelScheduledValues(now);
    wind.gain.setValueAtTime(wind.gain.value, now);
    wind.gain.linearRampToValueAtTime(level * gainOf(userSettings().master), now + Math.max(0.05, seconds));
  }

  /** 장면 위에 버튼을 얹는다(첫 화면으로) */
  add(el: HTMLElement): void {
    this.box.append(el);
  }

  /** 첫 화면으로 나갈 때 */
  destroy(): void {
    this.stopped = true;
    for (const id of this.timers) window.clearTimeout(id);
    const audio = this.audio;
    this.audio = null;
    if (audio) void audio.close().catch(() => undefined);
    this.box.remove();
  }
}
