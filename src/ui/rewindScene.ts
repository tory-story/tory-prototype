import { isMuted } from '../audio/mute';
import { pocketWatch } from '../audio/openingSounds';
import { render } from '../audio/synth';
import type { GameConfig } from '../config/defaults';
import { OPENING } from '../config/opening';
import { gainOf, userSettings } from '../config/userSettings';
import { element } from './dom';

// 오프닝의 전화선을 자르는 영상(씬 5의 가위 영상)과 수화기 영상을 그대로 다시 쓴다
const CUT_URL = Object.values(
  import.meta.glob<string>('../assets/opening/s5-cut.mp4', { eager: true, query: '?url&no-inline', import: 'default' }),
)[0];
const PHONE_URL = Object.values(
  import.meta.glob<string>('../assets/opening/s5-phone.mp4', { eager: true, query: '?url&no-inline', import: 'default' }),
)[0];

/** 회귀 연출의 단계. cross는 수화기 영상과 가위 영상의 첫 장면이 점점 빠르게 오가는 교차 편집, video는 가위 영상, flash는 하얗게 터지는 섬광, reveal은 섬광이 걷히며 흐릿하게 흔들리는 게임 화면, hold는 줌인한 채 머무는 때다 */
export type RewindStage = 'cross' | 'video' | 'flash' | 'reveal' | 'hold' | 'done';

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
  private readonly audio: { context: AudioContext; gain: GainNode; source: AudioBufferSourceNode } | null;
  private readonly white = element('div', '');
  private readonly canvas: HTMLCanvasElement;
  private stage: RewindStage = 'video';
  private revealT = 0;
  /** 지금 단계에 들어선 뒤 지난 시간(초) */
  private time = 0;

  constructor(canvas: HTMLCanvasElement, config: GameConfig) {
    this.canvas = canvas;
    const { rewindScene: scene } = config;
    Object.assign(this.box.style, { position: 'fixed', inset: '0', zIndex: '45', pointerEvents: 'none', cursor: 'none' });
    Object.assign(this.video.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover', background: '#000' });
    Object.assign(this.phone.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'contain', background: '#000' });
    Object.assign(this.white.style, { position: 'absolute', inset: '0', background: '#fff', opacity: '0' });
    this.box.append(this.video, this.phone, this.white);
    document.body.append(this.box);
    this.audio = startTick(scene.tickVolume);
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
    this.video.play().catch(() => {
      // 소리를 낼 수 없어 막혔으면 소리 없이 다시 튼다
      this.video.muted = true;
      this.video.play().catch(() => this.stage === 'video' && this.enter('flash'));
    });
  }

  /** 째깍거리는 소리를 seconds초 동안 잦아들게 한 뒤 멈춘다. 꼬리 불빛이 꺼지는 것을 보여 줄 때 부른다 */
  fadeTick(seconds: number): void {
    const audio = this.audio;
    if (!audio) return;
    const now = audio.context.currentTime;
    audio.gain.gain.cancelScheduledValues(now);
    audio.gain.gain.setValueAtTime(audio.gain.gain.value, now);
    audio.gain.gain.linearRampToValueAtTime(0, now + Math.max(0.05, seconds));
    audio.source.stop(now + Math.max(0.05, seconds) + 0.05);
    window.setTimeout(() => void audio.context.close().catch(() => undefined), (seconds + 0.3) * 1000);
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
        this.enter('reveal');
      }
      return;
    }
    if (this.stage === 'reveal') {
      const t = Math.min(1, this.time / Math.max(scene.flashOutSeconds, 1e-3));
      this.revealT = t;
      this.white.style.opacity = (1 - t).toFixed(3);
      this.shake(1 - t, scene);
      if (t >= 1) {
        this.calm();
        this.enter('hold');
      }
      return;
    }
    if (this.stage === 'hold' && this.time >= scene.holdSeconds) this.finish();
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
  }
}

/** 오프닝의 회중시계 소리(audio/openingSounds.ts의 pocketWatch)를 되풀이해 튼다. 소리를 낼 수 없으면 null이다 */
function startTick(volume: number): { context: AudioContext; gain: GainNode; source: AudioBufferSourceNode } | null {
  if (isMuted() || volume <= 0) return null;
  try {
    const context = new AudioContext();
    const samples = render(pocketWatch(OPENING.volume.watchStep), context.sampleRate, 11);
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.getChannelData(0).set(samples);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = context.createGain();
    gain.gain.value = volume * gainOf(userSettings().master);
    source.connect(gain).connect(context.destination);
    source.start();
    return { context, gain, source };
  } catch {
    return null;
  }
}
