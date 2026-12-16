import Phaser from 'phaser';
import { MUSIC_NAMES } from '../audio/music';
import type { MusicName } from '../audio/music';

/**
 * 배경음악을 튼다. 어느 곡을 얼마나 크게 낼지는 src/audio/music.ts가 정한다.
 * 곡은 효과음보다 커서(합쳐 3.5MB) 게임을 여는 것을 막지 않게 뒤에서 받는다. 받지 못해도 음악만 없고 게임은 이어 간다.
 * Phaser의 소리 관리자 노드로 내보내므로 전체 음소거(audio/mute.ts)를 함께 따른다.
 */
const FILES = import.meta.glob<string>('../assets/music/*.ogg', { eager: true, query: '?url&no-inline', import: 'default' });

const downloads = new Map<MusicName, Promise<ArrayBuffer | null>>();
/** 푼 표본. 방을 다시 열어도 다시 풀지 않는다 */
const buffers = new Map<MusicName, AudioBuffer>();

/** 곡을 미리 받아 둔다. 타이틀 화면에서 불러 오프닝을 보는 동안 받게 한다. 여러 번 불러도 한 번만 받는다. */
export function fetchMusic(): void {
  for (const name of MUSIC_NAMES) {
    const url = FILES[`../assets/music/${name}.ogg`];
    if (!url || downloads.has(name)) continue;
    downloads.set(
      name,
      fetch(url)
        .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(`HTTP ${response.status}`))))
        .catch((error: unknown) => {
          console.warn('배경음악을 받지 못했다', name, error);
          return null;
        }),
    );
  }
}

/** 먹먹할 때와 평소에 남기는 높이(Hz). 이보다 높은 소리를 깎는다. 벽 너머에서 들리는 것처럼 낮은 소리만 남긴다 */
const TONE = { muffled: 320, open: 20000, followSeconds: 0.07 };

interface Playing {
  source: AudioBufferSourceNode;
  gain: GainNode;
  level: number;
}

export class MusicPlayer {
  private readonly context: AudioContext | null = null;
  private readonly out: GainNode | null = null;
  private readonly tone: BiquadFilterNode | null = null;
  private muffled = false;
  private readonly playing = new Map<MusicName, Playing>();
  private closed = false;

  constructor(scene: Phaser.Scene) {
    const manager = scene.sound;
    if (!(manager instanceof Phaser.Sound.WebAudioSoundManager)) return;
    try {
      const destination = (manager as unknown as { destination: AudioNode }).destination;
      this.context = manager.context;
      this.out = manager.context.createGain();
      this.tone = manager.context.createBiquadFilter();
      this.tone.type = 'lowpass';
      this.tone.frequency.value = TONE.open;
      this.out.connect(this.tone).connect(destination);
      fetchMusic();
      void this.decode(manager.context);
    } catch (error) {
      console.warn('배경음악을 낼 곳을 만들지 못했다', error);
    }
  }

  /** 지금 나는 곡과 크기(디버그 모드에서 window.tori.music으로 본다) */
  get levels(): Partial<Record<MusicName, number>> {
    return Object.fromEntries([...this.playing].map(([name, { level }]) => [name, level]));
  }

  /** 프레임마다 부른다. 곡마다의 크기가 fadeSeconds초에 걸쳐 targets로 간다. 0이 된 곡은 멈추고, 다음에는 처음부터 튼다. */
  update(targets: Record<MusicName, number>, seconds: number, fadeSeconds: number): void {
    const { context, out } = this;
    if (!context || !out || context.state !== 'running') return;
    for (const name of MUSIC_NAMES) {
      const target = targets[name];
      let track = this.playing.get(name);
      if (!track) {
        const buffer = buffers.get(name);
        if (target <= 0 || !buffer) continue;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const gain = context.createGain();
        gain.gain.value = 0;
        source.connect(gain).connect(out);
        source.start();
        track = { source, gain, level: 0 };
        this.playing.set(name, track);
      }
      // fadeSeconds의 3분의 1을 시간 상수로 두면 그 시간에 95%까지 간다
      track.level += (target - track.level) * (1 - Math.exp((-3 * seconds) / Math.max(fadeSeconds, 0.05)));
      if (target <= 0 && track.level < 1e-3) {
        this.stop(name, track);
        continue;
      }
      track.gain.gain.setTargetAtTime(track.level, context.currentTime, 0.02);
    }
  }

  /**
   * 멈춤 화면과 전체 맵 보기에서 소리를 멈춘다. 창이 포커스를 잃으면 Phaser가 소리 장치째 멈추므로, 서서히 줄이면 돌아왔을 때 남은 소리가 난다.
   * 그때는 atOnce로 바로 끊는다
   */
  pause(paused: boolean, atOnce = false): void {
    if (!this.out || !this.context) return;
    const { gain } = this.out;
    gain.cancelScheduledValues(0);
    if (atOnce) gain.setValueAtTime(paused ? 0 : 1, this.context.currentTime);
    else gain.setTargetAtTime(paused ? 0 : 1, this.context.currentTime, 0.1);
  }

  /** 세상이 멈춘 동안(sim/recall.ts) 음악을 먹먹하게 한다. 바뀐 때에만 값을 넣으므로 프레임마다 불러도 된다 */
  muffle(on: boolean): void {
    if (!this.tone || !this.context || on === this.muffled) return;
    this.muffled = on;
    this.tone.frequency.setTargetAtTime(on ? TONE.muffled : TONE.open, this.context.currentTime, on ? TONE.followSeconds : TONE.followSeconds * 3);
  }

  destroy(): void {
    this.closed = true;
    for (const [name, track] of this.playing) this.stop(name, track);
    this.out?.disconnect();
    this.tone?.disconnect();
  }

  private stop(name: MusicName, { source, gain }: Playing): void {
    source.stop();
    source.disconnect();
    gain.disconnect();
    this.playing.delete(name);
  }

  private async decode(context: AudioContext): Promise<void> {
    for (const name of MUSIC_NAMES) {
      if (buffers.has(name)) continue;
      const data = await downloads.get(name);
      if (this.closed) return;
      if (!data || buffers.has(name)) continue;
      try {
        // decodeAudioData는 받은 묶음을 비우므로 베낀 것을 준다(푸는 도중에 방을 다시 열 수 있다)
        buffers.set(name, await context.decodeAudioData(data.slice(0)));
      } catch (error) {
        console.warn('배경음악을 풀지 못했다', name, error);
      }
    }
  }
}
