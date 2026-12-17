import { ambience, glitch, MUSIC_BOX, pocketWatch, ROUGH_WIND, rush, thuds, warmWind, WIND } from '../audio/openingSounds';
import { isMuted } from '../audio/mute';
import { gainOf, userSettings } from '../config/userSettings';
import { render, type Recipe } from '../audio/synth';
import { OPENING } from '../config/opening';
import { isAway, onAwayChange } from './away';
import { element } from './dom';
import { freeze, openAudio, thaw } from './freeze';
import { swallowUntilRelease } from './swallowKey';

/**
 * 오프닝 씬 일곱(2026-12-14 연출 담당). 타이틀에서 시작한 뒤 게임 앞에 한 번 나온다.
 * 화면은 DOM 위에 영상과 나뭇잎 그림, 검은 화면의 대사를 겹쳐 올리고, 소리는 WebAudio로 낸다. 시간과 크기는 src/config/opening.ts에 있다.
 * 스페이스 키를 꾹 누르고 있거나 Esc를 누르면 건너뛴다. 도중에 키를 누르면 오른쪽 아래에 건너뛰는 방법이 떠오른다(2026-12-15). 영상이나 소리를 열지 못해도 멈추지 않고 다음 씬으로 간다.
 * 창이 포커스를 잃으면 영상, 소리, 시간이 모두 그 자리에 멈추고, 돌아오면 이어진다(hold).
 */

const FILES = import.meta.glob<string>('../assets/opening/*', { eager: true, query: '?url&no-inline', import: 'default' });
/** 대사 글꼴. 송명(Song Myung, SIL OFL 1.1, src/assets/opening/song-myung-OFL.txt)에서 KS X 1001 한글 2350자와 영문, 문장부호만 남겼다 */
export const CAPTION_FONT = 'ToryOpeningCaption';
const file = (name: string): string => FILES[`../assets/opening/${name}`] ?? '';

/** 대사 글꼴을 문서에 더하고 불러온다. 이미 더했으면 다시 더하지 않는다. 불러오지 못해도 멈추지 않는다 */
export function loadCaptionFont(): Promise<void> {
  const added = [...document.fonts].find((face) => face.family === CAPTION_FONT);
  const font = added ?? new FontFace(CAPTION_FONT, `url(${file('song-myung.woff2')})`);
  if (!added) document.fonts.add(font);
  return font.load().then(
    () => undefined,
    () => undefined,
  );
}

/** 영상마다 파일과 채우는 방법. 그림체 영상은 화면을 꽉 채우고, 실사 영상은 잘리지 않게 넣는다 */
const CLIPS = {
  s1: { src: 's1-hill.mp4', fit: 'cover', seconds: 7 },
  s2: { src: 's2-wind.mp4', fit: 'cover', seconds: 12 },
  s4: { src: 's4-fan.mp4', fit: 'contain', seconds: 6.417 },
  s5: { src: 's5-cut.mp4', fit: 'cover', seconds: 5 },
  phone: { src: 's5-phone.mp4', fit: 'contain', seconds: 1.625 },
  s6: { src: 's6-fall.mp4', fit: 'cover', seconds: 2.583 },
  s7: { src: 's7-tail.mp4', fit: 'cover', seconds: 5.583 },
} as const;
type ClipName = keyof typeof CLIPS;

/** 미리 받아 둔 영상의 주소(blob). 첫 화면으로 돌아왔다가 다시 시작해도 또 받지 않는다 */
const fetched = new Map<ClipName, string>();
const fetching = new AbortController();
let settleClips: () => void = () => undefined;
const clipsSettled = new Promise<void>((resolve) => (settleClips = resolve));

/**
 * 첫 화면이 떠 있는 동안 오프닝의 영상을 미리 받는다. 다 받았거나, 다 받기 전에 오프닝이 시작되어 영상을 틀 준비가 끝났으면 돌아온다.
 * 게임의 그림과 소리는 그 뒤에 받는다(scenes/BootScene.ts). 함께 받으면 먼저 나올 영상이 늦어진다.
 */
export function fetchClips(): Promise<void> {
  const names = Object.keys(CLIPS) as ClipName[];
  const all = names.map(async (name) => {
    const response = await fetch(file(CLIPS[name].src), { signal: fetching.signal });
    if (response.ok) fetched.set(name, URL.createObjectURL(await response.blob()));
  });
  // 받지 못한 영상은 오프닝이 스스로 받는다
  void Promise.allSettled(all).then(() => !fetching.signal.aborted && settleClips());
  return clipsSettled;
}

/** 건너뛰면 기다리던 씬이 모두 끝난다 */
class Skipped extends Error {}

/** 오프닝을 틀고, 끝나거나 건너뛰면 화면을 치운 뒤 돌아온다 */
export async function playOpening(root: HTMLElement): Promise<void> {
  // 아직 받는 중인 영상은 그만 받고 오프닝이 바로 받는다
  fetching.abort();
  const player = new OpeningPlayer(root);
  try {
    await player.run();
  } catch (error) {
    if (!(error instanceof Skipped)) console.error('오프닝을 틀지 못했습니다.', error);
  } finally {
    settleClips();
    player.destroy();
  }
}

class OpeningPlayer {
  private readonly box = element('div', 'opening');
  private readonly cover = element('div', '');
  private readonly leaf = element('img', '');
  private readonly caption = element('div', '');
  /** 되감기에 쓰려고 오프닝 내내 찍어 두는 작은 장면들 */
  private readonly snapshots: HTMLCanvasElement[] = [];
  private snapshotTimer = 0;
  /** 씬 6에서 잔상을 그리는 캔버스. 찍을 때 영상 대신 이것을 찍는다 */
  private trail: HTMLCanvasElement | null = null;
  /** 씬 3의 꼬리 그림 */
  private readonly tailStill = element('img', '');
  /** 씬 2에서 가운데 토리를 두고 둘레를 어둡게 하는 막 */
  private readonly vignette = element('div', '');
  private readonly videos = {} as Record<ClipName, HTMLVideoElement>;
  private readonly audio = new OpeningAudio();
  private skipped = false;
  private readonly wakers = new Set<() => void>();
  /** 오른쪽 아래의 건너뛰기 안내 글과, 스페이스 키를 누르고 있는 동안 차는 줄 */
  private readonly skipHint = element('div', '');
  private readonly skipBar = element('div', '');
  private hintTimer = 0;
  private holdFrame = 0;
  /** 스페이스 키를 누르기 시작한 때(performance.now). 누르고 있지 않으면 0 */
  private holdStart = 0;
  /** 오프닝이 시작된 뒤에 누른 스페이스 키가 아직 눌려 있는지. 건너뛴 뒤에도 눌려 있으면 게임이 받지 않게 막는다 */
  private holdKeyDown = false;
  private readonly onKey = (event: KeyboardEvent): void => {
    if (this.skipped) return;
    if (event.code === OPENING.holdSkip.code) {
      event.preventDefault();
      // 타이틀에서 누른 채 넘어온 키는 되풀이(repeat)로만 들어오므로 세지 않는다
      if (!event.repeat) {
        this.holdKeyDown = true;
        this.startHold();
      }
    }
    this.showHint();
    if (event.key === OPENING.skipKey) this.skip();
  };
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.code !== OPENING.holdSkip.code) return;
    this.holdKeyDown = false;
    this.stopHold();
  };
  /** 창을 벗어나면 키를 뗀 것을 받지 못하므로 뗀 것으로 친다 */
  private readonly onBlur = (): void => {
    this.holdKeyDown = false;
    this.stopHold();
  };

  /** 창이 포커스를 잃어 멈춘 때(performance.now). 멈추지 않았으면 null */
  private heldAt: number | null = null;
  /** 지금까지 멈춰 있던 시간(ms) */
  private heldFor = 0;
  /** 기다리는 시간을 멈추고(true) 잇는(false) 함수들. wait마다 하나다 */
  private readonly timers = new Set<(held: boolean) => void>();
  private readonly offAway = onAwayChange((away) => this.hold(away));

  constructor(root: HTMLElement) {
    Object.assign(this.box.style, { position: 'fixed', inset: '0', background: '#000', overflow: 'hidden', zIndex: '50', cursor: 'none' });
    for (const name of Object.keys(CLIPS) as ClipName[]) {
      const clip = CLIPS[name];
      const video = element('video', '');
      Object.assign(video, { muted: true, playsInline: true, preload: 'auto', src: fetched.get(name) ?? file(clip.src) });
      Object.assign(video.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: clip.fit, visibility: 'hidden' });
      this.videos[name] = video;
      this.box.append(video);
    }
    this.videos.phone.loop = true;
    Object.assign(this.cover.style, { position: 'absolute', inset: '0', background: '#000', opacity: '1' });
    this.leaf.src = file('leaf.png');
    this.leaf.alt = '';
    Object.assign(this.leaf.style, {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: `${OPENING.leafCut.leafWidth * 100}vw`,
      visibility: 'hidden',
      pointerEvents: 'none',
      zIndex: '2',
    });
    this.cover.style.zIndex = '3';
    const t = OPENING.captions;
    Object.assign(this.caption.style, {
      position: 'absolute',
      inset: '0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      textAlign: 'center',
      fontFamily: `${CAPTION_FONT}, serif`,
      fontSize: `${t.size * 100}vw`,
      color: t.color,
      letterSpacing: '0.02em',
      opacity: '0',
      zIndex: '4',
      pointerEvents: 'none',
    });
    const v = OPENING.s2.vignette;
    Object.assign(this.vignette.style, {
      position: 'absolute',
      inset: '0',
      pointerEvents: 'none',
      visibility: 'hidden',
      zIndex: '1',
      background: `radial-gradient(circle at ${v.x * 100}% ${v.y * 100}%, rgba(0,0,0,0) ${v.clear * 100}vw, rgba(0,0,0,${v.darkness}) ${v.dark * 100}vw)`,
    });
    this.tailStill.src = file('s3-tail.jpg');
    this.tailStill.alt = '';
    Object.assign(this.tailStill.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover', visibility: 'hidden' });
    const h = OPENING.holdSkip;
    this.skipHint.textContent = h.text;
    Object.assign(this.skipHint.style, {
      position: 'absolute',
      right: '3vw',
      bottom: '3vw',
      fontFamily: `${CAPTION_FONT}, serif`,
      fontSize: 'clamp(14px, 1.25vw, 26px)',
      color: t.color,
      letterSpacing: '0.04em',
      whiteSpace: 'nowrap',
      textShadow: '0 0 0.5em rgba(0,0,0,0.8)',
      opacity: '0',
      transition: `opacity ${h.fadeSeconds}s ease`,
      zIndex: '6',
      pointerEvents: 'none',
    });
    Object.assign(this.skipBar.style, {
      height: '2px',
      marginTop: '0.5em',
      background: 'currentColor',
      transform: 'scaleX(0)',
      transformOrigin: 'left center',
    });
    this.skipHint.append(this.skipBar);
    this.box.append(this.tailStill, this.vignette, this.leaf, this.cover, this.caption, this.skipHint);
    root.append(this.box);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  /** 멈춰 있던 시간을 뺀 지금(ms) */
  private now(): number {
    return (this.heldAt ?? performance.now()) - this.heldFor;
  }

  /** 영상, 소리, 기다리는 시간을 그 자리에 멈추거나 잇는다 */
  private hold(held: boolean): void {
    if (held === (this.heldAt !== null)) return;
    if (held) {
      this.heldAt = performance.now();
      freeze();
    } else {
      this.heldFor += performance.now() - (this.heldAt ?? 0);
      this.heldAt = null;
      thaw();
    }
    for (const timer of [...this.timers]) timer(held);
  }

  /** 건너뛴다. 기다리던 씬이 모두 끝난다 */
  private skip(): void {
    if (this.skipped) return;
    this.skipped = true;
    this.stopHold();
    for (const wake of this.wakers) wake();
  }

  /** 안내 글을 서서히 띄우고, 마지막으로 키를 누른 뒤 showSeconds가 지나면 다시 서서히 지운다(누르고 있는 동안은 그대로) */
  private showHint(): void {
    this.skipHint.style.opacity = '0.85';
    window.clearTimeout(this.hintTimer);
    if (!this.holdStart) this.hideHintLater();
  }

  private hideHintLater(): void {
    window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => (this.skipHint.style.opacity = '0'), OPENING.holdSkip.showSeconds * 1000);
  }

  /** 스페이스 키를 누르고 있는 동안 줄을 채우고, 다 차면 건너뛴다 */
  private startHold(): void {
    this.holdStart = performance.now();
    window.clearTimeout(this.hintTimer);
    this.skipBar.style.transition = 'none';
    const tick = (now: number): void => {
      const progress = (now - this.holdStart) / (OPENING.holdSkip.seconds * 1000);
      this.skipBar.style.transform = `scaleX(${Math.min(1, Math.max(0, progress))})`;
      if (progress >= 1) this.skip();
      else this.holdFrame = requestAnimationFrame(tick);
    };
    this.holdFrame = requestAnimationFrame(tick);
  }

  /** 다 차기 전에 떼면 줄이 빠르게 비고, 안내 글은 조금 뒤에 사라진다 */
  private stopHold(): void {
    cancelAnimationFrame(this.holdFrame);
    if (!this.holdStart) return;
    this.holdStart = 0;
    this.skipBar.style.transition = 'transform 0.2s ease-out';
    this.skipBar.style.transform = 'scaleX(0)';
    if (!this.skipped) this.hideHintLater();
  }

  destroy(): void {
    this.offAway();
    this.hold(false);
    window.clearInterval(this.snapshotTimer);
    window.clearTimeout(this.hintTimer);
    cancelAnimationFrame(this.holdFrame);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    // 스페이스 키를 꾹 눌러 건너뛰면 키가 눌린 채로 게임이 시작된다. 키를 뗄 때까지 되풀이해 들어오는 키를 게임이 받지 않게 한다(점프, 대사 넘기기)
    if (this.holdKeyDown) swallowUntilRelease(OPENING.holdSkip.code);
    this.audio.close();
    for (const video of Object.values(this.videos)) video.pause();
    this.box.remove();
  }

  async run(): Promise<void> {
    this.audio.prepare();
    if (isAway()) this.hold(true);
    await this.ready();
    settleClips();
    this.snapshotTimer = window.setInterval(() => this.snapshot(), OPENING.rewind.snapshotEvery * 1000);
    await this.scene1();
    await this.scene2();
    await this.scene3();
    await this.rushGap();
    await this.scene4();
    await this.captionBlack(OPENING.lines.fan);
    await this.scene5();
    await this.scene6();
    await this.tollLine();
    await this.scene7();
    await this.rewind();
    this.black();
    await this.wait(OPENING.end.blackSeconds);
  }

  /** 지금 화면을 작게 찍어 둔다(영상이나 그림, 검은 막의 어둡기, 대사) */
  private snapshot(): void {
    if (this.heldAt !== null) return;
    const r = OPENING.rewind;
    const canvas = document.createElement('canvas');
    canvas.width = r.snapshotWidth;
    canvas.height = Math.round((r.snapshotWidth * 9) / 16);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const video = Object.values(this.videos).find((v) => v.style.visibility === 'visible');
    const source: CanvasImageSource | null =
      this.trail ?? (this.tailStill.style.visibility === 'visible' ? this.tailStill : video && video.videoWidth ? video : null);
    if (source) {
      const w = source instanceof HTMLVideoElement ? source.videoWidth : source instanceof HTMLImageElement ? source.naturalWidth : source.width;
      const h = source instanceof HTMLVideoElement ? source.videoHeight : source instanceof HTMLImageElement ? source.naturalHeight : source.height;
      if (w && h) {
        const scale = Math.max(canvas.width / w, canvas.height / h);
        try {
          ctx.drawImage(source, (canvas.width - w * scale) / 2, (canvas.height - h * scale) / 2, w * scale, h * scale);
        } catch {
          // 아직 그릴 수 없는 영상은 검게 둔다
        }
      }
    }
    const dark = Number(getComputedStyle(this.cover).opacity);
    if (dark > 0) {
      ctx.fillStyle = `rgba(0,0,0,${dark})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const text = Number(getComputedStyle(this.caption).opacity);
    if (text > 0.05 && this.caption.textContent) {
      ctx.globalAlpha = text;
      ctx.fillStyle = OPENING.captions.color;
      ctx.font = `${Math.round(canvas.width * OPENING.captions.size)}px ${CAPTION_FONT}, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.caption.textContent, canvas.width / 2, canvas.height / 2);
      ctx.globalAlpha = 1;
    }
    this.snapshots.push(canvas);
  }

  /** 끝: 지나온 모든 씬과 소리가 거꾸로 빠르게 감긴다 */
  private async rewind(): Promise<void> {
    const r = OPENING.rewind;
    window.clearInterval(this.snapshotTimer);
    this.snapshot();
    const frames = [...this.snapshots].reverse();
    if (frames.length === 0) return;
    const canvas = element('canvas', '');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: '6', filter: 'contrast(1.15) saturate(0.6)' });
    // 비디오테이프를 감을 때처럼 가로줄이 지나간다
    const lines = element('div', '');
    Object.assign(lines.style, {
      position: 'absolute',
      inset: '0',
      zIndex: '7',
      pointerEvents: 'none',
      background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.25) 0px, rgba(0,0,0,0.25) 1px, transparent 2px, transparent 4px)',
    });
    this.box.append(canvas, lines);
    const ctx = canvas.getContext('2d');
    this.audio.playRewind(r.seconds);
    const start = this.now();
    let raf = 0;
    const draw = (): void => {
      const p = Math.min(1, (this.now() - start) / (r.seconds * 1000));
      const frame = frames[Math.min(frames.length - 1, Math.floor(p * frames.length))];
      if (ctx && frame) {
        const jitter = (Math.random() - 0.5) * 2 * r.jitterPx;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(frame, jitter, 0, canvas.width, canvas.height);
      }
      if (p < 1) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    try {
      await this.wait(r.seconds);
    } finally {
      cancelAnimationFrame(raf);
      canvas.remove();
      lines.remove();
    }
  }

  /** 검은 화면에서 대사가 나왔다 사라진다. 소리는 끊는다 */
  private async captionBlack(text: string): Promise<void> {
    const t = OPENING.captions;
    this.cut();
    this.captionIn(text);
    await this.wait(t.fadeInSeconds + t.holdSeconds);
    this.captionOut(t.fadeOutSeconds);
    await this.wait(t.fadeOutSeconds + t.afterSeconds);
  }

  /** 덩이마다 하나씩 나오고, 강조 덩이가 나오자마자 나머지가 붙으며 글이 흐려져 사라진다. 소리는 끊는다 */
  private async tollLine(): Promise<void> {
    const t = OPENING.captions;
    const chunks = OPENING.lines.toll;
    this.cut();
    this.caption.textContent = '';
    this.caption.style.transition = 'none';
    this.caption.style.opacity = '1';
    const spans = chunks.map((chunk, i) => {
      const span = element('span', '', (i > 0 ? ' ' : '') + chunk);
      Object.assign(span.style, { opacity: '0', transition: `opacity ${t.fadeInSeconds}s ease-out`, whiteSpace: 'pre' });
      this.caption.append(span);
      return span;
    });
    try {
      for (let i = 0; i <= OPENING.lines.tollFadeAt; i++) {
        spans[i].style.opacity = '1';
        await this.wait(i < OPENING.lines.tollFadeAt ? t.chunkSeconds : 0.12);
      }
      for (const span of spans.slice(OPENING.lines.tollFadeAt + 1)) {
        span.style.transition = 'opacity 0.15s ease-out';
        span.style.opacity = '1';
      }
      this.caption.animate(
        [
          { filter: 'blur(0px)', opacity: 1 },
          { filter: `blur(${t.blurOutPx}px)`, opacity: 0 },
        ],
        { duration: t.blurOutSeconds * 1000, easing: 'ease-in', fill: 'forwards' },
      );
      await this.wait(t.blurOutSeconds + t.afterSeconds);
    } finally {
      this.caption.getAnimations().forEach((animation) => animation.cancel());
      this.caption.style.opacity = '0';
      this.caption.textContent = '';
    }
  }

  private captionIn(text: string): void {
    this.caption.textContent = text;
    this.caption.style.transition = `opacity ${OPENING.captions.fadeInSeconds}s ease-out`;
    this.caption.style.opacity = '1';
  }

  private captionOut(seconds: number): void {
    this.caption.style.transition = `opacity ${seconds}s ease-in`;
    this.caption.style.opacity = '0';
  }

  /** 실외기 씬 직전의 검은 화면. 씬 3에서 시작한 솨아아악이 이어지고, 실외기 씬이 나오면 오르골과 함께 툭 끊긴다 */
  private async rushGap(): Promise<void> {
    this.black();
    await this.wait(OPENING.gap.blackSeconds);
    this.audio.stopMusic();
  }

  /** 영상을 미리 받아 둔다. 오래 걸리면 기다리지 않는다 */
  private async ready(): Promise<void> {
    const loaded = (video: HTMLVideoElement): Promise<void> =>
      video.readyState >= 3
        ? Promise.resolve()
        : new Promise((resolve) => {
            video.addEventListener('canplaythrough', () => resolve(), { once: true });
            video.addEventListener('error', () => resolve(), { once: true });
          });
    const fontLoaded = loadCaptionFont();
    await Promise.race([Promise.all([...Object.values(this.videos).map(loaded), fontLoaded]), this.wait(4)]);
  }

  // ── 씬 ──

  /** 1. 검은 화면에서 바람이 불고, 화면이 밝아지며 카메라가 왼쪽에서 오른쪽으로 간다. 끝에서 바람이 확 커진다 */
  private async scene1(): Promise<void> {
    const c = OPENING.s1;
    const video = this.videos.s1;
    const seconds = this.length('s1');
    this.audio.startCalm(c.blackSeconds + seconds, 3 + c.blackSeconds, false, c.soundFadeInSeconds);
    this.audio.startMusic(c.soundFadeInSeconds);
    await this.wait(OPENING.captions.startDelay);
    this.captionIn(OPENING.lines.start);
    // 글자가 먼저 사라진 뒤 씬 1이 밝아진다
    await this.wait(Math.max(0, c.blackSeconds - OPENING.captions.startDelay - OPENING.captions.fadeOutSeconds));
    this.captionOut(OPENING.captions.fadeOutSeconds);
    await this.wait(OPENING.captions.fadeOutSeconds);
    const shift = ((c.panScale - 1) / 2 / c.panScale) * 100;
    Object.assign(video.style, { transformOrigin: '50% 50%', transform: `scale(${c.panScale}) translateX(${shift}%)`, transition: 'none' });
    this.show('s1');
    await this.play(video);
    void video.offsetWidth;
    video.style.transition = `transform ${seconds}s linear`;
    video.style.transform = `scale(${c.panScale}) translateX(${-shift}%)`;
    this.cover.style.transition = `opacity ${OPENING.s1.fadeInSeconds}s ease-in`;
    this.cover.style.opacity = '0';
    await this.wait(Math.max(0, seconds - c.surgeBeforeEnd));
    this.audio.surge(c.surgeBeforeEnd * 0.6);
    await this.wait(c.surgeBeforeEnd);
  }

  /** 2. 페이드 없이 검은 화면, 소리도 끊김. 곧 씬 2와 바람이 함께 나오고 바람이 확 커진다 */
  private async scene2(): Promise<void> {
    await this.leafOut();
    this.show('s2');
    this.vignette.style.visibility = 'visible';
    await this.play(this.videos.s2);
    this.audio.startCalm(OPENING.s2.seconds, 4, true);
    this.audio.surge(OPENING.s2.surgeSeconds);
    this.cover.style.transition = `opacity ${OPENING.leafCut.revealSeconds}s ease-out`;
    this.cover.style.opacity = '0';
    const s2Seconds = Math.min(OPENING.s2.seconds, this.length('s2'));
    const c3 = OPENING.s3;
    const lead = Math.min(c3.soundLeadSeconds, s2Seconds);
    await this.wait(s2Seconds - lead);
    // 씬 3의 소리를 꼬리 장면을 줄인 만큼 앞으로 당겨 시작한다
    this.audio.startRush(lead + c3.blackSeconds + c3.seconds + OPENING.gap.blackSeconds, c3.rushSeconds, c3.crossfadeSeconds);
    await this.wait(lead);
  }

  // ── 씬 1에서 2로 넘어가는 나뭇잎 전환 ──

  /**
   * 나뭇잎이 화면 밖 좌상단에서 화면을 가득 채울 때까지. 빛을 가린 검은 실루엣이고 다가올수록 흐려지며 빨라진다.
   * 스톱모션처럼 1초에 leafFps장으로 끊어 움직이고, 장마다 잎이 조금씩 다르게 기운다.
   */
  private leafFrames(): Keyframe[] {
    const c = OPENING.leafCut;
    const count = Math.max(2, Math.round(c.leafInSeconds * c.leafFps));
    const lerp = (from: number, to: number, p: number): number => from + (to - from) * p;
    const frames: Keyframe[] = [];
    for (let i = 0; i <= count; i++) {
      const p = (i / count) ** 2;
      const jitter = i === 0 || i === count ? 0 : (i % 2 === 0 ? 1 : -1) * c.leafJitterDegrees;
      frames.push({
        offset: i / count,
        easing: 'steps(1, jump-end)',
        transform: `translate(calc(-50% + ${lerp(-48, 0, p)}vw), calc(-50% + ${lerp(-48, 0, p)}vh)) scale(${lerp(0.25, c.leafScale, p)}) rotate(${lerp(-35, 15, p) + jitter}deg)`,
        filter: `blur(${lerp(c.leafBlurFrom, c.leafBlurTo, p)}px) brightness(${lerp(c.leafBrightnessFrom, c.leafBrightnessTo, p)})`,
      });
    }
    return frames;
  }

  /** 씬 1의 끝: 휙 흔들리며 흐려지고, 나뭇잎이 다가와 화면을 덮은 뒤 검게 사라진다. 소리도 함께 작아진다 */
  private async leafOut(): Promise<void> {
    const c = OPENING.leafCut;
    const video = this.videos.s1;
    const shake = c.shakePx;
    // 영상에는 카메라가 움직이는 transform이 걸려 있어서, 흔들림은 따로 움직이는 translate로 준다
    video.animate(
      [
        { translate: '0 0' },
        { translate: `${shake}px ${-shake * 0.4}px` },
        { translate: `${-shake * 0.8}px ${shake * 0.3}px` },
        { translate: `${shake * 0.5}px ${shake * 0.2}px` },
        { translate: '0 0' },
      ],
      { duration: c.shakeSeconds * 1000, easing: 'linear' },
    );
    video.animate([{ filter: 'blur(0px)' }, { filter: `blur(${c.blurPx}px)` }], { duration: c.shakeSeconds * 1000, fill: 'forwards' });
    await this.wait(c.shakeSeconds);
    this.leaf.style.visibility = 'visible';
    this.leaf.animate(this.leafFrames(), { duration: c.leafInSeconds * 1000, fill: 'forwards' });
    await this.wait(c.leafInSeconds / 2);
    const captionAt = this.now();
    this.captionIn(OPENING.lines.leaf);
    await this.wait(Math.max(0, c.leafInSeconds / 2 - c.fadeSeconds / 2));
    this.cover.style.transition = `opacity ${c.fadeSeconds}s ease-in`;
    this.cover.style.opacity = '1';
    this.audio.fadeOut(c.fadeSeconds);
    await this.wait(c.fadeSeconds);
    this.audio.stopAll();
    video.getAnimations().forEach((animation) => animation.cancel());
    this.leaf.getAnimations().forEach((animation) => animation.cancel());
    this.leaf.style.visibility = 'hidden';
    const t = OPENING.captions;
    await this.wait(Math.max(0, t.fadeInSeconds + t.holdSeconds - (this.now() - captionAt) / 1000));
    this.captionOut(t.fadeOutSeconds);
    await this.wait(t.fadeOutSeconds + t.afterSeconds);
  }

  /** 3. 화면이 툭 꺼지고 따뜻한 저음 바람이 점점 커지는 동안(씬 2 끝에서 시작했다), 꼬리 그림을 아주 짧게 보여 준다 */
  private async scene3(): Promise<void> {
    const c = OPENING.s3;
    this.videos.s2.pause();
    this.vignette.style.visibility = 'hidden';
    this.black();
    await this.wait(c.blackSeconds);
    this.show(null);
    this.tailStill.style.visibility = 'visible';
    this.uncover();
    try {
      await this.wait(c.seconds);
    } finally {
      this.tailStill.style.visibility = 'hidden';
    }
  }

  /** 4. 연출 담당이 만든 실외기 영상(끝에 TV가 꺼지듯 꺼진다)을 끝까지 틀고 거친 바람, 퉁퉁, 지직. 회중시계가 째깍이기 시작해 씬 7까지 이어진다 */
  private async scene4(): Promise<void> {
    this.cut();
    this.show('s4');
    this.uncover();
    await this.play(this.videos.s4);
    const seconds = this.length('s4');
    this.audio.startFan(seconds);
    this.audio.startWatch();
    await this.wait(seconds);
    this.cut();
  }

  /** 5. 수화기 영상을 틀다가, 정지 화면과 수화기 영상이 느리게 오가기 시작해 점점 빨라진 뒤 씬 5 영상 */
  private async scene5(): Promise<void> {
    const c = OPENING.s5;
    const still = this.videos.s5;
    const phone = this.videos.phone;
    still.currentTime = 0;
    this.show('phone');
    this.uncover();
    await this.play(phone);
    await this.wait(c.phoneSeconds);
    for (let t = 0, i = 1; t < c.flickerSeconds; i++) {
      const step = c.flickerStepFrom + (c.flickerStepTo - c.flickerStepFrom) * (t / c.flickerSeconds);
      this.show(i % 2 === 0 ? 'phone' : 's5');
      await this.wait(step);
      t += step;
    }
    phone.pause();
    this.show('s5');
    still.playbackRate = c.cutRate;
    await this.play(still);
    still.playbackRate = c.cutRate;
    await this.wait(this.length('s5') / c.cutRate);
  }

  /**
   * 6. 점점 빠르게. 지나간 만큼 빠르기를 처음 값에서 끝 값으로 올린다.
   * 떨어지는 속도감을 주려고 영상을 캔버스에 겹쳐 그려, 지난 장면이 잔상으로 남게 한다. 빨라질수록 잔상이 진해진다.
   */
  private async scene6(): Promise<void> {
    const c = OPENING.s6;
    const video = this.videos.s6;
    const length = this.length('s6');
    const canvas = element('canvas', '');
    Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: '1' });
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    this.box.append(canvas);
    this.trail = canvas;
    const ctx = canvas.getContext('2d');
    video.playbackRate = c.rateFrom;
    this.show('s6');
    this.uncover();
    await this.play(video);
    const limit = this.now() + (length / Math.min(c.rateFrom, c.rateTo) + 1) * 1000;
    let frame = 0;
    const draw = (): void => {
      const progress = Math.min(1, video.currentTime / length);
      video.playbackRate = c.rateFrom + (c.rateTo - c.rateFrom) * progress;
      if (ctx && video.videoWidth) {
        const trail = c.trailFrom + (c.trailTo - c.trailFrom) * progress;
        const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
        const w = video.videoWidth * scale;
        const h = video.videoHeight * scale;
        ctx.globalAlpha = 1 - trail;
        ctx.drawImage(video, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
        ctx.globalAlpha = 1;
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    try {
      while (!video.ended && video.currentTime < length - 0.05 && this.now() < limit) await this.wait(0.05);
    } finally {
      cancelAnimationFrame(frame);
      canvas.remove();
      this.trail = null;
    }
  }

  /** 7. 마지막 꼬리 */
  private async scene7(): Promise<void> {
    this.show('s7');
    this.uncover();
    this.audio.fadeWatch(OPENING.volume.watchFadeSeconds);
    await this.play(this.videos.s7);
    await this.wait(this.length('s7'));
  }

  // ── 도움 ──

  private show(name: ClipName | null): void {
    for (const [key, video] of Object.entries(this.videos)) video.style.visibility = key === name ? 'visible' : 'hidden';
  }

  /** 화면과 소리를 툭 끈다 */
  private cut(): void {
    this.audio.stopAll();
    this.black();
  }

  private black(): void {
    this.cover.style.transition = 'none';
    this.cover.style.opacity = '1';
  }

  private uncover(): void {
    this.cover.style.transition = 'none';
    this.cover.style.opacity = '0';
  }

  private async play(video: HTMLVideoElement): Promise<void> {
    if (this.skipped) throw new Skipped();
    video.currentTime = 0;
    try {
      await video.play();
    } catch {
      // 틀지 못한 영상은 마지막 장면 그대로 시간만 지나간다
    }
  }

  /** 영상 길이(초). 받아 오기 전이면 알고 있는 길이 */
  private length(name: ClipName): number {
    const duration = this.videos[name].duration;
    return Number.isFinite(duration) && duration > 0 ? duration : CLIPS[name].seconds;
  }

  private wait(seconds: number): Promise<void> {
    if (this.skipped) return Promise.reject(new Skipped());
    return new Promise((resolve, reject) => {
      const end = this.now() + seconds * 1000;
      let timer = 0;
      const clear = (): void => {
        window.clearTimeout(timer);
        this.wakers.delete(wake);
        this.timers.delete(run);
      };
      const wake = (): void => {
        clear();
        reject(new Skipped());
      };
      const run = (held: boolean): void => {
        window.clearTimeout(timer);
        if (held) return;
        timer = window.setTimeout(() => {
          clear();
          resolve();
        }, Math.max(0, end - this.now()));
      };
      this.wakers.add(wake);
      this.timers.add(run);
      run(this.heldAt !== null);
    });
  }
}

/** 오프닝의 소리. 겹마다 크기를 따로 둔다 */
class OpeningAudio {
  private readonly context: AudioContext | null;
  private readonly out: GainNode | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private playing: { source: AudioBufferSourceNode; gain: GainNode; layer: string }[] = [];
  private music: { source: AudioBufferSourceNode; gain: GainNode; layer: string } | null = null;
  private watch: { source: AudioBufferSourceNode; gain: GainNode; layer: string } | null = null;
  /** 되감기에 쓰려고 지금까지 낸 소리를 적어 둔다(소리, 시작과 끝 시각, 크기, 되풀이) */
  private readonly history: { buffer: AudioBuffer; start: number; stop: number | null; volume: number; loop: boolean }[] = [];

  constructor() {
    let context: AudioContext | null = null;
    try {
      context = openAudio();
    } catch {
      context = null;
    }
    this.context = context;
    if (context) {
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.ratio.value = 4;
      const out = context.createGain();
      out.gain.value = isMuted() ? 0 : OPENING.volume.master * gainOf(userSettings().master);
      out.connect(compressor).connect(context.destination);
      this.out = out;
    }
  }

  /** 씬 1과 2의 소리를 미리 합성해 둔다 */
  prepare(): void {
    void this.context?.resume();
  }

  /** 잔잔한 바람과 겹들. surged면 다른 겹이 처음부터 작다. fadeIn초 동안 0에서 커진다 */
  startCalm(seconds: number, birdAt: number, surged: boolean, fadeIn = 0): void {
    const v = OPENING.volume;
    const layers = ambience(seconds, birdAt);
    this.start('wind', WIND, v.wind, true, fadeIn);
    const duck = surged ? v.duck : 1;
    this.start('grass', layers.grass, v.grass * duck, false, fadeIn);
    this.start('cricket', layers.cricket, v.cricket * duck, false, fadeIn);
    this.start('village', layers.village, v.village * duck, false, fadeIn);
    this.start('bird', layers.bird, v.bird * duck, false, fadeIn);
  }

  /** 바람만 seconds 동안 확 커지고(windTo, 없으면 windSurge) 다른 겹은 작아진다 */
  surge(seconds: number, windTo?: number): void {
    const context = this.context;
    if (!context) return;
    const v = OPENING.volume;
    const now = context.currentTime;
    for (const { gain, layer } of this.playing) {
      const level = gain.gain.value;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(level, now);
      const target = layer === 'wind' ? (windTo ?? v.windSurge) : level * v.duck;
      gain.gain.linearRampToValueAtTime(target, now + Math.max(0.05, seconds));
    }
  }

  /** 씬 4: 덜 거친 바람, 퉁퉁, 지직. 커지지 않는다 */
  startFan(seconds: number): void {
    const v = OPENING.volume;
    this.start('rough', ROUGH_WIND, v.rough, true);
    this.start('thud', thuds(seconds), v.thud);
    this.start('glitch', glitch(seconds), v.glitch);
  }

  /** 모든 소리를 seconds 동안 0으로 줄인다 */
  fadeOut(seconds: number): void {
    const context = this.context;
    if (!context) return;
    const now = context.currentTime;
    for (const { gain } of this.playing) {
      const level = gain.gain.value;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(level, now);
      gain.gain.linearRampToValueAtTime(0, now + Math.max(0.05, seconds));
    }
  }

  /** 오르골. 다른 소리를 끊거나 줄여도 그대로 흐르고, stopMusic으로만 멈춘다 */
  startMusic(fadeIn: number): void {
    this.start('music', MUSIC_BOX, OPENING.volume.music, true, fadeIn);
    this.music = this.playing.pop() ?? null;
  }

  stopMusic(): void {
    try {
      this.music?.source.stop();
    } catch {
      // 이미 멈춘 소리
    }
    this.music = null;
  }

  /** 회중시계 째깍째깍. 오르골처럼 다른 소리를 끊어도 그대로 흐르고, fadeWatch로만 멈춘다 */
  startWatch(): void {
    this.start('watch', pocketWatch(OPENING.volume.watchStep), OPENING.volume.watch, true);
    this.watch = this.playing.pop() ?? null;
  }

  /** 회중시계를 seconds 동안 잦아들게 한 뒤 멈춘다 */
  fadeWatch(seconds: number): void {
    const context = this.context;
    const watch = this.watch;
    if (!context || !watch) return;
    const now = context.currentTime;
    watch.gain.gain.cancelScheduledValues(now);
    watch.gain.gain.setValueAtTime(watch.gain.gain.value, now);
    watch.gain.gain.linearRampToValueAtTime(0, now + seconds);
    watch.source.stop(now + seconds + 0.05);
    this.watch = null;
  }

  /**
   * 씬 3부터 실외기 씬 직전까지(seconds): 앞의 바람은 crossfade초 동안 잦아들고, 따뜻한 저음 바람이 점점 커지다가
   * 마지막 rushSeconds 동안 솨아아악 하고 커진다. 끊는 것은 실외기 씬이 한다.
   */
  startRush(seconds: number, rushSeconds: number, crossfade: number): void {
    const context = this.context;
    if (!context) return;
    const v = OPENING.volume;
    const now = context.currentTime;
    for (const { source, gain } of this.playing) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + crossfade);
      source.stop(now + crossfade + 0.05);
    }
    this.playing = [];
    this.start('warm', warmWind(seconds), v.warmFrom);
    const warm = this.playing[this.playing.length - 1];
    warm?.gain.gain.setValueAtTime(v.warmFrom, now);
    warm?.gain.gain.linearRampToValueAtTime(v.warmTo, now + Math.max(0.1, seconds - rushSeconds));
    this.start('rush', rush(Math.max(0, seconds - rushSeconds), rushSeconds), v.rush);
  }

  /** 오르골을 뺀 모든 소리를 툭 끊는다 */
  stopAll(): void {
    for (const { source } of this.playing) {
      try {
        source.stop();
      } catch {
        // 이미 멈춘 소리
      }
    }
    this.playing = [];
  }

  /**
   * 지금까지 낸 소리를 하나로 섞고 거꾸로 뒤집은 뒤 seconds 안에 들어가게 빠르게 튼다. 빨라진 만큼 높아져 테이프를 감는 소리가 난다.
   * 소리마다 커지고 작아진 것은 빼고 정한 크기로만 섞는다.
   */
  playRewind(seconds: number): void {
    const context = this.context;
    if (!context || !this.out || this.history.length === 0) return;
    this.stopAll();
    this.stopMusic();
    const rate = context.sampleRate;
    const t0 = Math.min(...this.history.map((h) => h.start));
    const now = context.currentTime;
    const total = Math.max(1, Math.round((now - t0) * rate));
    const mix = new Float32Array(total);
    for (const h of this.history) {
      const data = h.buffer.getChannelData(0);
      const from = Math.round((h.start - t0) * rate);
      const to = Math.min(total, Math.round(((h.stop ?? now) - t0) * rate));
      for (let i = from; i < to; i++) {
        const k = i - from;
        if (!h.loop && k >= data.length) break;
        mix[i] += data[k % data.length] * h.volume;
      }
    }
    const length = Math.max(1, Math.round(seconds * rate));
    const block = total / length;
    const out = context.createBuffer(1, length, rate);
    const channel = out.getChannelData(0);
    for (let j = 0; j < length; j++) {
      // 끝에서부터 거꾸로, 한 칸에 든 표본의 평균(빠르게 틀 때 생기는 거친 소리를 줄인다)
      const end = total - Math.floor(j * block);
      const begin = Math.max(0, total - Math.floor((j + 1) * block));
      let sum = 0;
      for (let i = begin; i < end; i++) sum += mix[i];
      channel[j] = end > begin ? sum / (end - begin) : 0;
    }
    let peak = 0;
    for (let j = 0; j < length; j++) peak = Math.max(peak, Math.abs(channel[j]));
    const source = context.createBufferSource();
    source.buffer = out;
    const gain = context.createGain();
    gain.gain.value = peak > 0 ? OPENING.rewind.volume / peak : 0;
    source.connect(gain).connect(this.out);
    source.start();
    this.playing.push({ source, gain, layer: 'rewind' });
  }

  close(): void {
    this.stopAll();
    this.stopMusic();
    try {
      this.watch?.source.stop();
    } catch {
      // 이미 멈춘 소리
    }
    this.watch = null;
    void this.context?.close();
  }

  private start(layer: string, recipe: Recipe, volume: number, loop = false, fadeIn = 0): void {
    const context = this.context;
    if (!context || !this.out) return;
    const key = `${layer}:${JSON.stringify(recipe).length}:${recipe.layers.length}`;
    let buffer = this.buffers.get(key);
    if (!buffer) {
      const samples = render(recipe, context.sampleRate, this.buffers.size + 11);
      buffer = context.createBuffer(1, samples.length, context.sampleRate);
      buffer.getChannelData(0).set(samples);
      this.buffers.set(key, buffer);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    const gain = context.createGain();
    if (fadeIn > 0) {
      gain.gain.setValueAtTime(0, context.currentTime);
      gain.gain.linearRampToValueAtTime(volume, context.currentTime + fadeIn);
    } else {
      gain.gain.value = volume;
    }
    source.connect(gain).connect(this.out);
    source.start();
    const entry = { buffer, start: context.currentTime, stop: null as number | null, volume, loop };
    source.onended = () => {
      entry.stop = context.currentTime;
    };
    this.history.push(entry);
    this.playing.push({ source, gain, layer });
  }
}
