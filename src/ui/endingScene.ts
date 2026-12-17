import { isMuted } from '../audio/mute';
import { rush, warmWind } from '../audio/openingSounds';
import { render } from '../audio/synth';
import type { Recipe } from '../audio/synth';
import { ENDING_SCENE_LAST_LINES, ENDING_SCENE_LINES, ENDING_SCENE_SKIP } from '../config/dialogue';
import { OPENING } from '../config/opening';
import { gainOf, userSettings } from '../config/userSettings';
import { element } from './dom';
import { EndingExit } from './endingExit';
import { HoldSkip } from './holdSkip';
import { TitleLeaves } from './titleLeaves';
import { CAPTION_FONT, loadCaptionFont } from './opening';

const HILL_URL = Object.values(import.meta.glob<string>('../assets/ending/ending-hill.jpg', { eager: true, query: '?url&no-inline', import: 'default' }))[0];
const FACTORY_URL = Object.values(import.meta.glob<string>('../assets/ending/ending-factory.jpg', { eager: true, query: '?url&no-inline', import: 'default' }))[0];
const WATCH_URL = Object.values(import.meta.glob<string>('../assets/ending/ending-watch.gif', { eager: true, query: '?url&no-inline', import: 'default' }))[0];
const TREE_URL = Object.values(import.meta.glob<string>('../assets/ending/ending-tree.jpg', { eager: true, query: '?url&no-inline', import: 'default' }))[0];
const FACE_URL = Object.values(import.meta.glob<string>('../assets/ending/ending-face.jpg', { eager: true, query: '?url&no-inline', import: 'default' }))[0];
const PODIUM_URL = Object.values(import.meta.glob<string>('../assets/ending/ending-podium.jpg', { eager: true, query: '?url&no-inline', import: 'default' }))[0];
/** 타이틀 화면의 나뭇잎(ui/titleLeaves.ts)과 같은 그림 */
const LEAF_URL = Object.values(import.meta.glob<string>('../assets/opening/leaf.png', { eager: true, query: '?url&no-inline', import: 'default' }))[0] ?? '';
const FLY_URL = Object.values(import.meta.glob<string>('../assets/ending/ending-fly.jpg', { eager: true, query: '?url&no-inline', import: 'default' }))[0];

/**
 * 보스전을 이겼을 때의 엔딩 장면(2026-12-16 연출 담당). 처음에는 탈락했을 때 틀다가 2026-12-17에 이긴 쪽으로 옮겼다(ui/hud.ts의 showFinale).
 * 번호마다 한 장면이고, 글과 그림은 겹치지 않는다.
 * 1. 검은 화면에 "토리야, 그거 알아?"가 뜨고 바람이 솨아악 커진다.
 * 2. 언덕 그림이 오프닝 씬 1처럼 왼쪽에서 오른쪽으로 흐른다. 바람은 조금 작아진다.
 * 3. 검은 화면에 "우리도"가 뜬다.
 * 4. 하늘을 나는 도마뱀 그림 위에 "하늘을 나는 도마뱀이 될 수 있어!"가 뜬다. 여기서부터 바람이 작게 깔린다.
 * 5. 도마뱀이 날갯짓하며 멀어진다. 날개 퍼덕이는 소리가 크게 났다가 멀어지며 작아진다.
 * 6. 폐품공장 그림이 3초에 걸쳐 왼쪽에서 오른쪽으로 지나간 뒤 흐려지며 사라진다.
 * 7. 감시구역 움직이는 그림(GIF).
 * 8, 9. 하얀 화면에 검은 글씨로 끝 글 둘이 차례로 뜬다.
 * 10. 화면이 사라진다.
 * 11. 나무 아래 둘 그림 위로 타이틀 화면의 나뭇잎이 날린다(그림 색에 맞게 눌렀다). 2초쯤 보이고 사라진다.
 * 12. 둘의 얼굴 그림이 나타나 1초쯤 보인다.
 * 13. 시상대 그림이 1초쯤 뜬다.
 * 14. 뚝 끊기고 검은 화면이다.
 * 스페이스 키를 꾹 누르거나 Esc를 누르면 14의 검은 화면으로 건너뛴다(2026-12-17, ui/holdSkip.ts).
 * 끝나면 검은 화면에 안내 글을 띄우고, 아무 키나 누르거나 10초가 지나면 onLeave를 불러 첫 화면으로 간다(ui/endingExit.ts). 시간은 ENDING_SCENE에 있는 자리값이다.
 */
export const ENDING_SCENE = {
  /** 끄면 탈락했을 때는 예전의 game over 글을, 보스전이 끝났을 때는 선택지와 엔딩 글을 띄운다 */
  enabled: true,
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
  /** 4번부터 깔리는 작은 바람 */
  windSmall: 0.14,
  /** 5. 날갯짓하며 멀어지는 시간(초), 퍼덕이는 간격(초), 첫 퍼덕임의 크기 */
  flySeconds: 3.6,
  flapEvery: 0.42,
  flapLoud: 0.9,
  /** 6. 폐품공장 그림이 지나가는 시간(초)과 흐려지며 사라지는 시간(초), 흐려지는 정도(px) */
  factorySeconds: 3,
  factoryOutSeconds: 1.2,
  factoryBlur: 14,
  /** 7. 감시구역 그림을 보이는 시간(초). 그림 한 바퀴가 2.9초다 */
  watchSeconds: 3.2,
  /** 8, 9. 하얀 화면의 글이 머무는 시간(초) */
  whiteSeconds: 2.4,
  /** 11~13. 나무 아래 둘(나뭇잎과 함께), 얼굴, 시상대 그림이 보이는 시간(초) */
  treeSeconds: 2,
  faceSeconds: 1,
  podiumSeconds: 1,
  /** 11의 나뭇잎을 그림 색에 맞게 누르는 필터. 검은 실루엣을 어두운 올리브 갈색으로 띄운다 */
  leafFilter: 'invert(0.2) sepia(1) saturate(1.6) hue-rotate(20deg) brightness(0.85)',
  leafOpacity: 1,
} as const;

export class EndingScene {
  private readonly box = element('div', 'ending-scene-box');
  private readonly picture = element('img', '');
  private readonly caption = element('div', '');
  private audio: AudioContext | null = null;
  private wind: GainNode | null = null;
  private stopped = false;
  private readonly timers: number[] = [];
  private leaves: TitleLeaves | null = null;
  private readonly skipKeys: HoldSkip;
  /** 장면이 끝난 뒤 첫 화면으로 가는 입력을 기다리는 화면 */
  private exit: EndingExit | null = null;

  constructor(private readonly onLeave: () => void) {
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
    this.skipKeys = new HoldSkip(this.box, ENDING_SCENE_SKIP, () => this.skip());
    void this.play();
  }

  private wait(seconds: number): Promise<void> {
    return new Promise((resolve) => this.timers.push(window.setTimeout(resolve, seconds * 1000)));
  }

  private fade(el: HTMLElement, to: number, seconds: number = ENDING_SCENE.fadeSeconds): void {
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

  /** 그림 한 장을 놓고 나타나게 한다. 다음 장면을 위해 transform과 filter를 비운다 */
  private showPicture(url: string, opacityIn: number, transform = 'none'): void {
    this.picture.getAnimations().forEach((animation) => animation.cancel());
    this.picture.src = url;
    Object.assign(this.picture.style, { transition: 'none', opacity: '0', filter: 'none', transform });
    void this.picture.offsetWidth;
    if (opacityIn <= 0) this.picture.style.opacity = '1';
    else this.fade(this.picture, 1, opacityIn);
  }

  private async hidePicture(seconds: number = ENDING_SCENE.fadeSeconds): Promise<void> {
    this.fade(this.picture, 0, seconds);
    await this.wait(seconds);
  }

  private async play(): Promise<void> {
    const s = ENDING_SCENE;
    const [first, us, last] = ENDING_SCENE_LINES;
    const total = s.firstSeconds + s.hillSeconds + s.usSeconds + s.lastSeconds + s.flySeconds + s.factorySeconds + s.factoryOutSeconds + s.watchSeconds + s.whiteSeconds * 2 + s.fadeSeconds * 20;
    this.startWind(total);
    // 1. 검은 화면에 첫 글, 바람이 솨아악 커진다
    this.windTo(s.windLoud, s.firstSeconds);
    await this.say(first, s.firstSeconds);
    if (this.stopped) return;
    // 2. 언덕 그림이 왼쪽에서 오른쪽으로 흐른다. 바람은 조금 작게
    if (HILL_URL) {
      const shift = ((s.panScale - 1) / 2 / s.panScale) * 100;
      this.showPicture(HILL_URL, 0, `scale(${s.panScale}) translateX(${shift}%)`);
      this.picture.style.opacity = '0';
      void this.picture.offsetWidth;
      this.picture.style.transition = `opacity ${s.fadeSeconds}s ease, transform ${s.hillSeconds + s.fadeSeconds * 2}s linear`;
      this.picture.style.opacity = '1';
      this.picture.style.transform = `scale(${s.panScale}) translateX(${-shift}%)`;
    }
    this.windTo(s.windSoft, 1.5);
    await this.wait(s.fadeSeconds + s.hillSeconds);
    await this.hidePicture();
    if (this.stopped) return;
    // 3. 검은 화면에 "우리도"
    await this.say(us, s.usSeconds);
    if (this.stopped) return;
    // 4. 검은 화면에 마지막 글. 여기서부터 바람이 작게 깔린다
    this.windTo(s.windSmall, 1.5);
    await this.say(last, s.lastSeconds);
    if (this.stopped) return;
    // 5. 도마뱀이 날갯짓하며 멀어진다. 퍼덕이는 소리가 크게 났다가 멀어지며 작아진다
    if (FLY_URL) {
      this.showPicture(FLY_URL, s.fadeSeconds * 0.5, 'scale(1.16)');
      this.playFlaps();
      const beats = Math.max(1, Math.round(s.flySeconds / s.flapEvery));
      const frames: Keyframe[] = [];
      for (let i = 0; i <= beats; i += 1) {
        const p = i / beats;
        // 그림 가장자리가 드러나지 않게 1배보다 작아지지 않는다
        const scale = 1.16 - 0.14 * p;
        const lift = -3 * p + (i % 2 === 0 ? 0 : -1.2 * (1 - p));
        frames.push({ transform: `translateY(${lift}%) scale(${scale})`, offset: p });
      }
      this.picture.animate(frames, { duration: s.flySeconds * 1000, easing: 'linear', fill: 'forwards' });
      await this.wait(s.flySeconds - s.fadeSeconds);
      await this.hidePicture();
    }
    if (this.stopped) return;
    // 6. 폐품공장 그림이 왼쪽에서 오른쪽으로 3초에 걸쳐 지나간 뒤 흐려지며 사라진다
    if (FACTORY_URL) {
      const scale = 1.35;
      const shift = ((scale - 1) / 2 / scale) * 100;
      this.showPicture(FACTORY_URL, 0, `scale(${scale}) translateX(${shift}%)`);
      this.picture.style.opacity = '0';
      void this.picture.offsetWidth;
      this.picture.style.transition = `opacity ${s.fadeSeconds * 0.6}s ease, transform ${s.factorySeconds}s linear`;
      this.picture.style.opacity = '1';
      this.picture.style.transform = `scale(${scale}) translateX(${-shift}%)`;
      await this.wait(s.factorySeconds);
      this.picture.style.transition = `opacity ${s.factoryOutSeconds}s ease-in, filter ${s.factoryOutSeconds}s ease-in`;
      this.picture.style.opacity = '0';
      this.picture.style.filter = `blur(${s.factoryBlur}px)`;
      await this.wait(s.factoryOutSeconds);
    }
    if (this.stopped) return;
    // 7. 감시구역 움직이는 그림
    if (WATCH_URL) {
      this.showPicture(WATCH_URL, s.fadeSeconds * 0.6);
      await this.wait(s.watchSeconds);
      await this.hidePicture();
    }
    if (this.stopped) return;
    // 8, 9. 하얀 화면에 검은 글씨
    this.box.style.transition = `background-color ${s.fadeSeconds}s ease`;
    this.box.style.backgroundColor = '#fff';
    this.caption.style.color = '#000';
    this.caption.style.textShadow = 'none';
    this.skipKeys.onWhite(true);
    await this.wait(s.fadeSeconds);
    for (const line of ENDING_SCENE_LAST_LINES) {
      await this.say(line, s.whiteSeconds);
      if (this.stopped) return;
    }
    // 10. 화면이 사라진다. 바람도 잦아든다
    this.windTo(0, 1.5);
    this.box.style.backgroundColor = '#000';
    this.skipKeys.onWhite(false);
    await this.wait(s.fadeSeconds + 0.6);
    if (this.stopped) return;
    // 11. 나무 아래 둘 위로 나뭇잎이 날린다
    if (TREE_URL) {
      this.showPicture(TREE_URL, s.fadeSeconds);
      const leaves = LEAF_URL ? new TitleLeaves(LEAF_URL, '') : null;
      if (leaves) {
        Object.assign(leaves.canvas.style, { position: 'absolute', inset: '0', pointerEvents: 'none', filter: s.leafFilter, opacity: '0', transition: `opacity ${s.fadeSeconds}s ease` });
        this.box.insertBefore(leaves.canvas, this.caption);
        leaves.resize(window.innerWidth, window.innerHeight);
        leaves.start();
        this.leaves = leaves;
        void leaves.canvas.offsetWidth;
        leaves.canvas.style.opacity = String(s.leafOpacity);
      }
      await this.wait(s.fadeSeconds + s.treeSeconds);
      if (leaves) leaves.canvas.style.opacity = '0';
      await this.hidePicture();
      this.leaves?.stop();
      this.leaves?.canvas.remove();
      this.leaves = null;
    }
    if (this.stopped) return;
    // 12. 둘의 얼굴이 나타나 1초쯤 보인다
    if (FACE_URL) {
      this.showPicture(FACE_URL, s.fadeSeconds * 0.7);
      await this.wait(s.fadeSeconds * 0.7 + s.faceSeconds);
    }
    if (this.stopped) return;
    // 13. 시상대 그림이 1초쯤 뜬다
    if (PODIUM_URL) {
      this.showPicture(PODIUM_URL, 0);
      await this.wait(s.podiumSeconds);
    }
    if (this.stopped) return;
    // 14. 뚝 끊기고 검은 화면
    this.picture.style.transition = 'none';
    this.picture.style.opacity = '0';
    // 검은 화면에 잠시 머문 뒤 안내 글을 띄운다
    await this.wait(1.5);
    if (this.stopped) return;
    this.skipKeys.destroy();
    this.waitToLeave();
  }

  /** 그림과 글과 소리를 치우고 끝의 검은 화면으로 간다 */
  private skip(): void {
    if (this.stopped) return;
    this.halt();
    this.picture.remove();
    this.caption.remove();
    Object.assign(this.box.style, { transition: 'none', backgroundColor: '#000' });
    this.waitToLeave();
  }

  private waitToLeave(): void {
    this.exit = new EndingExit(this.box, this.onLeave);
  }

  /** 날개 퍼덕이는 소리. 한 번마다 짧게 부풀었다 가라앉는 바람 소리이고, 점점 작아진다 */
  private playFlaps(): void {
    const audio = this.audio;
    if (!audio) return;
    const s = ENDING_SCENE;
    const beats = Math.max(1, Math.round(s.flySeconds / s.flapEvery));
    const layers: Recipe['layers'] = [];
    for (let i = 0; i < beats; i += 1) {
      const gain = s.flapLoud * (1 - i / beats) ** 1.6;
      const delay = i * s.flapEvery;
      layers.push({ wave: 'noise', attack: 0.06, decay: 0.22, gain, delay, filter: { type: 'band', freq: 380, to: 900, q: 0.9 } });
      layers.push({ wave: 'noise', attack: 0.02, decay: 0.12, gain: gain * 0.45, delay: delay + 0.05, filter: { type: 'low', freq: 180, q: 0.7 } });
    }
    try {
      const samples = render({ layers }, audio.sampleRate, 13);
      const buffer = audio.createBuffer(1, samples.length, audio.sampleRate);
      buffer.getChannelData(0).set(samples);
      const source = audio.createBufferSource();
      source.buffer = buffer;
      const gain = audio.createGain();
      gain.gain.value = gainOf(userSettings().master);
      source.connect(gain).connect(audio.destination);
      source.start();
    } catch {
      // 소리를 내지 못해도 장면은 이어 간다
    }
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

  /** 첫 화면으로 나갈 때 */
  destroy(): void {
    this.halt();
    this.exit?.destroy();
    this.exit = null;
    this.box.remove();
  }

  /** 장면이 더 나아가지 않게 시간과 나뭇잎과 소리와 건너뛰는 키를 멈춘다 */
  private halt(): void {
    this.stopped = true;
    this.skipKeys.destroy();
    this.leaves?.stop();
    this.leaves?.canvas.remove();
    this.leaves = null;
    for (const id of this.timers) window.clearTimeout(id);
    const audio = this.audio;
    this.audio = null;
    if (audio) void audio.close().catch(() => undefined);
  }
}
