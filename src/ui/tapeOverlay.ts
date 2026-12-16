import { OPENING } from '../config/opening';
import { element } from './dom';
import { playTapeSound } from './rewindScene';

/** 화면을 지나가는 밝은 잡음 띠. 화면 높이에 대한 두께와, 되감는 동안 아래에서 위로 지나가는 횟수 */
const BANDS: readonly { height: number; passes: number; shift: number; strength: number }[] = [
  { height: 0.1, passes: 1.6, shift: 0, strength: 0.2 },
  { height: 0.035, passes: 2.7, shift: 0.45, strength: 0.32 },
];

/**
 * 지난 자리로 되감는 동안의 화면(sim/recall.ts). 연출 담당이 오프닝과 세 번째 회귀에 넣은 테이프 되감기(ui/opening.ts, ui/rewindScene.ts)의
 * 모습과 소리를 그대로 쓴다. 거기서는 찍어 둔 장면을 거꾸로 넘기지만 여기서는 지금 화면 위에 입혀, 멈춘 세상에서 토리만 거꾸로 달리는 것이 보인다.
 */
export class TapeOverlay {
  private readonly box = element('div', '');
  private readonly bands: HTMLElement[] = [];
  private audio: AudioContext | null = null;
  private running = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    // 왼쪽 위의 꼬리와 체력 그림보다 뒤에 둔다. 불빛이 꺼지고 체력이 차는 것이 잡음에 묻히지 않게 한다
    Object.assign(this.box.style, { position: 'fixed', inset: '0', pointerEvents: 'none', overflow: 'hidden', display: 'none' });
    const lines = element('div', '');
    Object.assign(lines.style, {
      position: 'absolute',
      inset: '0',
      background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.25) 0px, rgba(0,0,0,0.25) 1px, transparent 2px, transparent 4px)',
    });
    this.box.append(lines);
    for (const { height, strength } of BANDS) {
      const band = element('div', '');
      Object.assign(band.style, {
        position: 'absolute',
        left: '0',
        right: '0',
        height: `${height * 100}%`,
        background: `linear-gradient(transparent, rgba(255,255,255,${strength}) 45%, rgba(255,255,255,${strength * 0.5}) 60%, transparent)`,
      });
      this.box.append(band);
      this.bands.push(band);
    }
    canvas.after(this.box);
  }

  /** 되감기가 얼마나 왔는지(0~1)를 프레임마다 준다. null이면 걷는다. seconds는 되감는 길이로, 시작할 때 소리의 길이를 정한다 */
  update(share: number | null, seconds: number): void {
    if (share === null) {
      this.stop();
      return;
    }
    if (!this.running) {
      this.running = true;
      this.box.style.display = '';
      this.canvas.style.filter = 'contrast(1.15) saturate(0.6)';
      this.audio = playTapeSound(Math.max(0.35, seconds), OPENING.rewind.volume);
    }
    const jitter = (Math.random() - 0.5) * 2 * OPENING.rewind.jitterPx;
    this.canvas.style.transform = `translateX(${jitter.toFixed(1)}px)`;
    BANDS.forEach(({ height, passes, shift }, i) => {
      const at = 1 - ((share * passes + shift) % 1) * (1 + height);
      this.bands[i].style.top = `${(at * 100).toFixed(1)}%`;
    });
  }

  destroy(): void {
    this.stop();
    this.box.remove();
  }

  private stop(): void {
    if (!this.running) return;
    this.running = false;
    this.box.style.display = 'none';
    this.canvas.style.filter = '';
    this.canvas.style.transform = '';
    const { audio } = this;
    this.audio = null;
    if (audio) window.setTimeout(() => void audio.close().catch(() => undefined), 300);
  }
}
