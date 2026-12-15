import { isMuted } from '../audio/mute';
import type { GameConfig } from '../config/defaults';
import { gainOf, userSettings } from '../config/userSettings';
import { element } from './dom';

// 오프닝의 전화선을 자르는 영상(씬 5의 가위 영상)을 그대로 다시 쓴다
const CUT_URL = Object.values(
  import.meta.glob<string>('../assets/opening/s5-cut.mp4', { eager: true, query: '?url&no-inline', import: 'default' }),
)[0];

/** 회귀 연출의 단계. video는 영상, flash는 하얗게 터지는 섬광, reveal은 섬광이 걷히며 흐릿하게 흔들리는 게임 화면, hold는 줌인한 채 머무는 때다 */
export type RewindStage = 'video' | 'flash' | 'reveal' | 'hold' | 'done';

/**
 * 쓰러져 E를 꾹 눌러 꼬리를 자른 뒤의 회귀 연출(2026-12-16 연출 담당). 오프닝의 전화선을 자르는 영상을 처음부터 자르는 순간까지 틀고,
 * 화면이 하얗게 섬광으로 가득 찬다(rewindScene.flashInSeconds). 섬광이 flashOutSeconds초에 걸쳐 걷히는 동안 게임 화면은 흐릿하게
 * 흔들거리고, 카메라는 바닥에 덩그러니 남은 꼬리 끝을 당겨 비춘다(scenes/RoomScene.ts). 그동안 시뮬레이션은 기다린다.
 * 영상을 열지 못하면 영상 없이 섬광부터 한다. 숫자는 모두 설정의 rewindScene에 있는 자리값이다.
 */
export class RewindScene {
  private readonly box = element('div', 'rewind-scene');
  private readonly video = element('video', '');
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
    Object.assign(this.white.style, { position: 'absolute', inset: '0', background: '#fff', opacity: '0' });
    this.box.append(this.video, this.white);
    document.body.append(this.box);
    if (!CUT_URL) {
      this.enter('flash');
      return;
    }
    Object.assign(this.video, {
      playsInline: true,
      preload: 'auto',
      src: CUT_URL,
      muted: isMuted(),
      volume: Math.max(0, Math.min(1, scene.volume * gainOf(userSettings().master))),
    });
    this.video.playbackRate = scene.videoRate;
    this.video.addEventListener('error', () => this.stage === 'video' && this.enter('flash'));
    this.video.play().catch(() => {
      // 소리를 낼 수 없어 막혔으면 소리 없이 다시 튼다
      this.video.muted = true;
      this.video.play().catch(() => this.stage === 'video' && this.enter('flash'));
    });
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
    this.box.remove();
  }
}
