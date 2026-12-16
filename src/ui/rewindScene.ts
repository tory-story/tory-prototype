import { isMuted } from '../audio/mute';
import { pocketWatch } from '../audio/openingSounds';
import { render } from '../audio/synth';
import type { GameConfig } from '../config/defaults';
import { OPENING } from '../config/opening';
import { gainOf, userSettings } from '../config/userSettings';
import { element } from './dom';
import { openAudio, wasInterrupted } from './freeze';

// 오프닝의 전화선을 자르는 영상(씬 5의 가위 영상)과 수화기 영상을 그대로 다시 쓴다
const CUT_URL = Object.values(
  import.meta.glob<string>('../assets/opening/s5-cut.mp4', { eager: true, query: '?url&no-inline', import: 'default' }),
)[0];
const PHONE_URL = Object.values(
  import.meta.glob<string>('../assets/opening/s5-phone.mp4', { eager: true, query: '?url&no-inline', import: 'default' }),
)[0];

/** 회귀 연출의 단계. cross는 수화기 영상과 가위 영상의 첫 장면이 점점 빠르게 오가는 교차 편집, video는 가위 영상, flash는 하얗게 터지는 섬광, reveal은 섬광이 걷히며 흐릿하게 흔들리는 게임 화면, hold는 줌인한 채 머무는 때다. white는 하얗게 찬 채 다음 화면을 기다리는 때다(gift) */
export type RewindStage = 'cross' | 'video' | 'flash' | 'white' | 'reveal' | 'hold' | 'tape' | 'done';

/**
 * 몇 번째 회귀인지에 따른 연출(2026-12-16 연출 담당). full은 처음: 교차 편집, 가위 영상, 섬광, 잘린 꼬리. tail은 두 번째: 영상과 섬광 없이
 * 잘린 꼬리가 떨어지는 것만 비춘다. tape는 세 번째: 잘린 꼬리도 없이 오프닝의 끝처럼 지나온 화면이 거꾸로 빠르게 감긴다(frames).
 * gift는 잔상을 골라 돌아가는 회귀(sim/recall.ts)의 맨 처음 위기: full의 교차 편집, 가위 영상, 섬광까지만 틀고 하얗게 찬 채 기다린다. 그 위로 검은
 * 화면이 덮이며 글이 나오고(RoomScene의 updateGift), 글이 걷히면 멈춘 싸움으로 돌아가 잔상이 켜진다
 */
export type RewindMode = 'full' | 'tail' | 'tape' | 'gift';

/**
 * 쓰러져 E를 꾹 눌러 꼬리를 자른 뒤의 회귀 연출(2026-12-16 연출 담당). 오프닝 씬 5처럼 수화기 영상과 가위 영상의 첫 장면이 점점 빠르게
 * 오가는 교차 편집부터 시작해(OPENING.s5의 flicker 값) 가위 영상을 자르는 순간까지 틀고,
 * 화면이 하얗게 섬광으로 가득 찬다(rewindScene.flashInSeconds). 섬광이 flashOutSeconds초에 걸쳐 걷히는 동안 게임 화면은 흐릿하게
 * 흔들거리고, 카메라는 바닥에 덩그러니 남은 꼬리 끝을 당겨 비춘다(scenes/RoomScene.ts). 그동안 시뮬레이션은 기다린다.
 * 처음부터 오프닝의 회중시계처럼 째깍거리는 소리가 나고, 연출이 끝나 꼬리 불빛이 꺼지는 것을 보여 줄 때 잦아든다(fadeTick).
 * 영상을 열지 못하면 영상 없이 섬광부터 한다. 숫자는 모두 설정의 rewindScene에 있는 자리값이다.
 */
export class RewindScene {
  private readonly box = element('div', 'rewind-scene');
  private readonly video = element('video', '');
  private readonly phone = element('video', '');
  /** 교차 편집에서 다음에 장면을 바꿀 때까지 남은 시간(초)과 지금 수화기 영상을 보이는지 */
  private flip = 0;
  private showingPhone = true;
  private readonly audio: Tick | null;
  private readonly white = element('div', '');
  /** 섬광 없이 드러내는지(tail) */
  private whiteless = false;
  /** 섬광이 찬 뒤 게임 화면을 드러내지 않고 하얀 채로 기다리는지(gift) */
  private readonly waits: boolean;
  private readonly canvas: HTMLCanvasElement;
  private stage: RewindStage = 'video';
  private revealT = 0;
  /** 지금 단계에 들어선 뒤 지난 시간(초) */
  private time = 0;

  /** 되감을 작은 장면들(tape). 오래된 것부터다 */
  private readonly frames: readonly HTMLCanvasElement[];
  private tapeCanvas: HTMLCanvasElement | null = null;
  private tapeAudio: AudioContext | null = null;

  constructor(canvas: HTMLCanvasElement, config: GameConfig, mode: RewindMode = 'full', frames: readonly HTMLCanvasElement[] = []) {
    this.canvas = canvas;
    this.frames = frames;
    this.waits = mode === 'gift';
    const { rewindScene: scene } = config;
    Object.assign(this.box.style, { position: 'fixed', inset: '0', zIndex: '45', pointerEvents: 'none', cursor: 'none' });
    Object.assign(this.video.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover', background: '#000' });
    Object.assign(this.phone.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'contain', background: '#000' });
    Object.assign(this.white.style, { position: 'absolute', inset: '0', background: '#fff', opacity: '0' });
    this.box.append(this.video, this.phone, this.white);
    document.body.append(this.box);
    this.audio = mode === 'tape' ? null : startTick(scene.tickVolume);
    if (mode === 'tail') {
      // 영상과 섬광 없이 잘린 꼬리가 떨어지는 것만 비춘다
      this.phone.style.display = 'none';
      this.video.style.display = 'none';
      this.whiteless = true;
      this.enter('reveal');
      return;
    }
    if (mode === 'tape') {
      this.phone.style.display = 'none';
      this.video.style.display = 'none';
      this.startTape();
      return;
    }
    if (!CUT_URL) {
      this.phone.style.display = 'none';
      this.enter('flash');
      return;
    }
    if (PHONE_URL) {
      Object.assign(this.phone, { playsInline: true, preload: 'auto', src: PHONE_URL, muted: true, loop: true });
      this.phone.play().catch(() => undefined);
    } else {
      this.phone.style.display = 'none';
    }
    this.enter(PHONE_URL ? 'cross' : 'video');
    Object.assign(this.video, {
      playsInline: true,
      preload: 'auto',
      src: CUT_URL,
      muted: isMuted(),
      volume: Math.max(0, Math.min(1, scene.volume * gainOf(userSettings().master))),
    });
    this.video.addEventListener('error', () => this.stage !== 'flash' && this.stage !== 'done' && this.enter('flash'));
    // 교차 편집 동안에는 가위 영상의 첫 장면에 멈춰 둔다
    if (this.stage === 'video') this.playCut(scene);
  }

  private playCut(scene: GameConfig['rewindScene']): void {
    this.phone.pause();
    this.phone.style.display = 'none';
    this.video.playbackRate = scene.videoRate;
    this.video.play().catch((error: unknown) => {
      if (wasInterrupted(error)) return;
      // 소리를 낼 수 없어 막혔으면 소리 없이 다시 튼다
      this.video.muted = true;
      this.video.play().catch((again: unknown) => !wasInterrupted(again) && this.stage === 'video' && this.enter('flash'));
    });
  }

  /** 째깍거리는 소리를 seconds초 동안 잦아들게 한 뒤 멈춘다. 꼬리 불빛이 꺼지는 것을 보여 줄 때 부른다 */
  fadeTick(seconds: number): void {
    if (this.audio) fadeTick(this.audio, seconds);
  }

  /** 지금 단계. RoomScene이 카메라와 잘린 꼬리를 이 단계에 맞춘다 */
  get current(): RewindStage {
    return this.stage;
  }

  /** 섬광이 걷힌 정도(0~1). reveal 단계에서 카메라를 당기는 데 쓴다 */
  get revealed(): number {
    return this.stage === 'reveal' ? this.revealT : this.stage === 'hold' || this.stage === 'done' ? 1 : 0;
  }

  /** dt는 실제 시간(초)이다 */
  update(dt: number, { rewindScene: scene }: GameConfig): void {
    if (this.stage === 'done') return;
    this.time += dt;
    if (this.stage === 'cross') {
      // 오프닝 씬 5처럼 수화기 영상과 가위 영상의 첫 장면이 오가고, 바뀌는 간격이 점점 짧아진다
      const c = OPENING.s5;
      this.flip -= dt;
      if (this.flip <= 0) {
        this.showingPhone = !this.showingPhone;
        this.phone.style.visibility = this.showingPhone ? 'visible' : 'hidden';
        const t = Math.min(1, this.time / Math.max(c.flickerSeconds, 1e-3));
        this.flip = c.flickerStepFrom + (c.flickerStepTo - c.flickerStepFrom) * t;
      }
      if (this.time >= c.flickerSeconds) {
        this.enter('video');
        this.playCut(scene);
      }
      return;
    }
    if (this.stage === 'video') {
      // 자르는 순간이 지나면(영상의 cutAt초) 섬광이 터진다. 영상이 늦게 열려도 너무 오래 기다리지 않게 실제 시간으로도 끊는다
      const limit = scene.cutAt / Math.max(scene.videoRate, 0.1) + 2;
      if (this.video.currentTime >= scene.cutAt || this.video.ended || this.time > limit) this.enter('flash');
      return;
    }
    if (this.stage === 'flash') {
      this.white.style.opacity = Math.min(1, this.time / Math.max(scene.flashInSeconds, 1e-3)).toFixed(3);
      if (this.time >= scene.flashInSeconds) {
        // 화면이 하얗게 가득 찬 뒤 영상을 치우고 게임 화면을 드러내기 시작한다
        this.video.pause();
        this.video.style.display = 'none';
        this.enter(this.waits ? 'white' : 'reveal');
      }
      return;
    }
    if (this.stage === 'white') return;
    if (this.stage === 'reveal') {
      const t = Math.min(1, this.time / Math.max(scene.flashOutSeconds, 1e-3));
      this.revealT = t;
      if (!this.whiteless) {
        this.white.style.opacity = (1 - t).toFixed(3);
        this.shake(1 - t, scene);
      }
      if (t >= 1) {
        this.calm();
        this.enter('hold');
      }
      return;
    }
    if (this.stage === 'tape') {
      this.drawTape();
      if (this.time >= OPENING.rewind.seconds) this.finish();
      return;
    }
    if (this.stage === 'hold' && this.time >= scene.holdSeconds) this.finish();
  }

  /**
   * 오프닝의 끝처럼(ui/opening.ts의 rewind) 찍어 둔 장면을 거꾸로 넘기고, 비디오테이프를 감을 때처럼 가로줄이 지나가며,
   * 테이프를 빠르게 감는 소리가 난다. 길이와 흔들림은 OPENING.rewind의 값을 그대로 쓴다
   */
  private startTape(): void {
    const canvas = element('canvas', '');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', filter: 'contrast(1.15) saturate(0.6)', background: '#000' });
    const lines = element('div', '');
    Object.assign(lines.style, {
      position: 'absolute',
      inset: '0',
      pointerEvents: 'none',
      background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.25) 0px, rgba(0,0,0,0.25) 1px, transparent 2px, transparent 4px)',
    });
    this.box.append(canvas, lines);
    this.tapeCanvas = canvas;
    this.tapeAudio = playTapeSound(OPENING.rewind.seconds, OPENING.rewind.volume);
    this.enter('tape');
    this.drawTape();
  }

  private drawTape(): void {
    const canvas = this.tapeCanvas;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const r = OPENING.rewind;
    const p = Math.min(1, this.time / Math.max(r.seconds, 1e-3));
    const frames = [...this.frames].reverse();
    const frame = frames[Math.min(frames.length - 1, Math.floor(p * frames.length))];
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (frame) ctx.drawImage(frame, (Math.random() - 0.5) * 2 * r.jitterPx, 0, canvas.width, canvas.height);
  }

  /** 게임 화면을 흐리게 흔든다. left는 남은 세기(0~1)다 */
  private shake(left: number, scene: GameConfig['rewindScene']): void {
    const fade = left * left * (3 - 2 * left);
    const phase = this.time * scene.swayHz * Math.PI * 2;
    const x = scene.swayPx * fade * Math.sin(phase);
    const y = scene.swayPx * 0.4 * fade * Math.sin(phase * 0.7 + 1);
    const angle = scene.swayDegrees * fade * Math.sin(phase * 0.8 + 0.5);
    this.canvas.style.filter = `blur(${(scene.blurPx * fade).toFixed(2)}px)`;
    this.canvas.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${angle.toFixed(3)}deg)`;
  }

  private calm(): void {
    this.canvas.style.filter = '';
    this.canvas.style.transform = '';
  }

  private enter(stage: RewindStage): void {
    this.stage = stage;
    this.time = 0;
  }

  /** 끝낸다. 판을 떠날 때도 부른다 */
  finish(): void {
    if (this.stage === 'done') return;
    this.stage = 'done';
    this.calm();
    this.video.pause();
    this.phone.pause();
    this.box.remove();
    const tape = this.tapeAudio;
    this.tapeAudio = null;
    if (tape) window.setTimeout(() => void tape.close().catch(() => undefined), 300);
  }
}

/**
 * 테이프를 빠르게 감는 소리. 오프닝은 지나온 소리를 모아 거꾸로 틀지만 게임에서는 그 소리가 없어, 높아지는 윙 소리와 마찰 소리를 합성한다.
 * 소리 장치(opened)를 주면 거기에 튼다. 주지 않으면 새로 여는데, 여는 데 60~180ms가 걸려 그동안 화면이 멈춘다.
 */
export function playTapeSound(seconds: number, volume: number, opened?: AudioContext): AudioContext | null {
  if (isMuted() || volume <= 0) return null;
  try {
    const context = opened ?? openAudio();
    const now = context.currentTime;
    const out = context.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(volume * 0.35 * gainOf(userSettings().master), now + 0.08);
    out.gain.setValueAtTime(volume * 0.35 * gainOf(userSettings().master), now + seconds - 0.25);
    out.gain.linearRampToValueAtTime(0, now + seconds);
    out.connect(context.destination);
    const whine = context.createOscillator();
    whine.type = 'sawtooth';
    whine.frequency.setValueAtTime(180, now);
    whine.frequency.exponentialRampToValueAtTime(1400, now + seconds);
    const whineGain = context.createGain();
    whineGain.gain.value = 0.25;
    const lowpass = context.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 2400;
    whine.connect(whineGain).connect(lowpass).connect(out);
    const noiseBuffer = context.createBuffer(1, Math.ceil(context.sampleRate * seconds), context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / 90));
    const noise = context.createBufferSource();
    noise.buffer = noiseBuffer;
    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(800, now);
    band.frequency.exponentialRampToValueAtTime(5000, now + seconds);
    noise.connect(band).connect(out);
    whine.start(now);
    noise.start(now);
    whine.stop(now + seconds + 0.05);
    noise.stop(now + seconds + 0.05);
    return context;
  } catch {
    return null;
  }
}

/** 되풀이해 나는 째깍 소리. own이면 멈출 때 소리 장치도 닫는다 */
export interface Tick {
  context: AudioContext;
  gain: GainNode;
  source: AudioBufferSourceNode;
  own: boolean;
}

/** 소리 장치와, 그 장치에 맞춰 만들어 둔 회중시계 소리 */
export interface WatchSound {
  context: AudioContext;
  watch: AudioBuffer;
}

/** 소리 장치를 열고 오프닝의 회중시계 소리(audio/openingSounds.ts의 pocketWatch)를 만든다. 열 수 없으면 오류를 던진다 */
export function openWatch(): WatchSound {
  const context = openAudio();
  const samples = render(pocketWatch(OPENING.volume.watchStep), context.sampleRate, 11);
  const watch = context.createBuffer(1, samples.length, context.sampleRate);
  watch.getChannelData(0).set(samples);
  return { context, watch };
}

/** 째깍거리는 소리를 seconds초 동안 잦아들게 한 뒤 멈춘다 */
export function fadeTick({ context, gain, source, own }: Tick, seconds: number): void {
  const now = context.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(0, now + Math.max(0.05, seconds));
  source.stop(now + Math.max(0.05, seconds) + 0.05);
  if (own) window.setTimeout(() => void context.close().catch(() => undefined), (seconds + 0.3) * 1000);
}

/** 회중시계 소리를 되풀이해 튼다. 열어 둔 장치(opened)를 주면 거기에 틀고, 주지 않으면 새로 열어 멈출 때 닫는다. 소리를 낼 수 없으면 null이다 */
export function startTick(volume: number, opened?: WatchSound): Tick | null {
  if (isMuted() || volume <= 0) return null;
  try {
    const { context, watch } = opened ?? openWatch();
    const source = context.createBufferSource();
    source.buffer = watch;
    source.loop = true;
    const gain = context.createGain();
    gain.gain.value = volume * gainOf(userSettings().master);
    source.connect(gain).connect(context.destination);
    source.start();
    return { context, gain, source, own: !opened };
  } catch {
    return null;
  }
}
