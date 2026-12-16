import Phaser from 'phaser';
import { fileVariants, soundVolume, SOUNDS } from '../audio/sounds';
import type { SoundName, SoundSettings } from '../audio/sounds';
import { loudestPower, render, seedOf } from '../audio/synth';

/**
 * 효과음을 낸다(PLAN 3.1의 효과음). 어느 사건에 어느 소리를 낼지는 src/audio/cues.ts가, 소리의 재료는 src/audio/sounds.ts가 정한다.
 * 소리 폴더에 그 소리의 녹음 파일이 있으면 Phaser의 소리로 틀고, 없으면 합성한 표본을 Phaser의 WebAudio 맥락에서 튼다.
 * 합성한 소리도 Phaser의 전체 크기와 음소거를 지난다.
 *
 * 브라우저는 사용자가 키를 누르거나 클릭하기 전에는 소리를 막는다. Phaser가 그 첫 입력(타이틀 화면에서 시작하는 키)에 소리를 풀고,
 * 그 전에 일어난 사건의 소리는 내지 않고 버린다. 풀리지 않거나 소리를 내다 오류가 나도 게임은 이어 간다.
 */

/** 소리 폴더의 녹음 파일. 빌드할 때 폴더에 있는 파일만 들어온다. 키는 확장자를 뺀 파일 이름(swing-1)이다. */
const FILE_URLS: Record<string, string> = byName(
  import.meta.glob<string>('../assets/sounds/*.{ogg,wav,mp3,m4a}', { eager: true, query: '?url&no-inline', import: 'default' }),
);
const FILE_NAMES = Object.keys(FILE_URLS);
/** Phaser의 소리 캐시에 넣을 때 앞에 붙인다. 다른 소리의 키와 겹치지 않게 한다. */
const KEY = 'sound:';
/** 되풀이하는 소리의 크기가 바뀐 크기를 따라가는 시간(초) */
const HOLD_FOLLOW = 0.1;
/** 합성한 소리의 표본. 방을 다시 열어도 다시 만들지 않는다. */
const SYNTH_CACHE = new Map<string, AudioBuffer>();
/**
 * 녹음 파일마다 같은 이름의 합성한 소리와 크기를 맞추는 배율. 처음 낼 때 한 번 잰다. 묶음의 파일끼리 크기가 30dB 넘게 달라서
 * (2026-12-10에 넣은 녹음은 -37~-4dB) 파일마다 손으로 맞추지 않고 재서 맞춘다. 팀원이 넣은 파일도 같다.
 */
const FILE_LEVEL = new Map<string, number>();
/** 맞추는 배율의 범위. 거의 소리가 없는 파일을 끝없이 키우지 않는다 */
const LEVEL_MIN = 1 / 8;
const LEVEL_MAX = 32;

function byName(found: Record<string, string>): Record<string, string> {
  const named: Record<string, string> = {};
  for (const [path, url] of Object.entries(found)) {
    const file = path.slice(path.lastIndexOf('/') + 1);
    named[file.slice(0, file.lastIndexOf('.'))] = url;
  }
  return named;
}

/** 녹음 파일을 불러올 차례에 넣는다. BootScene이 부른다. 불러오지 못한 파일의 소리는 합성한 소리로 낸다. */
export function queueSounds(scene: Phaser.Scene): void {
  if (scene.sound instanceof Phaser.Sound.NoAudioSoundManager) return;
  for (const [name, url] of Object.entries(FILE_URLS)) scene.load.audio(KEY + name, url);
}

/** 되풀이하는 소리 하나 */
interface Held {
  level: number;
  setGain(gain: number): void;
  stop(): void;
}

export class SoundPlayer {
  /** 최근에 낸 소리(디버그 모드에서 window.tori.sounds로 본다). '이름:file' 또는 '이름:synth'다. */
  readonly played: string[] = [];

  private readonly scene: Phaser.Scene;
  private readonly settings: () => SoundSettings;
  private readonly context: AudioContext | null = null;
  /** 합성한 소리가 모두 지나는 곳. 멈춤 화면에서 0이 된다. */
  private readonly bus: GainNode | null = null;
  private readonly held = new Map<SoundName, Held>();
  private readonly lastFile = new Map<SoundName, string>();
  private paused = false;

  constructor(scene: Phaser.Scene, settings: () => SoundSettings) {
    this.scene = scene;
    this.settings = settings;
    const manager = scene.sound;
    if (!(manager instanceof Phaser.Sound.WebAudioSoundManager)) return;
    try {
      // Phaser의 WebAudio 소리 관리자는 전체 음소거와 크기 노드의 입구를 destination으로 둔다(타입 파일에는 없다)
      const destination = (manager as unknown as { destination: AudioNode }).destination;
      this.context = manager.context;
      this.bus = manager.context.createGain();
      this.bus.connect(destination);
    } catch (error) {
      console.warn('합성한 소리를 낼 곳을 만들지 못했다', error);
    }
  }

  /** 소리를 한 번 낸다. preview는 설정 화면에서 바꾼 크기를 들려줄 때로, 멈춰 있어도 낸다(녹음 파일이 있는 소리만). */
  play(name: SoundName, preview = false): void {
    const settings = this.settings();
    if (!settings.enabled || !(this.audible() || (preview && !this.scene.sound.locked))) return;
    const def = SOUNDS[name];
    const volume = soundVolume(def, settings);
    if (volume <= 0) return;
    const jitter = def.jitter ? 1 + ((Math.random() * 2 - 1) * settings.pitchJitter) / 100 : 1;
    try {
      const file = settings.files ? this.pickFile(name) : null;
      if (file) {
        const level = this.fileLevel(name, file);
        this.scene.sound.play(file, { volume: volume * level * (def.file?.volume ?? 1), rate: (def.file?.rate ?? 1) * jitter });
        this.remember(`${name}:file`);
      } else if (this.playSynth(name, volume, jitter)) this.remember(`${name}:synth`);
    } catch (error) {
      console.warn('소리를 내지 못했다', name, error);
    }
  }

  /**
   * 되풀이하는 소리(구르는 바위, 사이렌)를 level(0~1)의 크기로 이어서 낸다. 프레임마다 부르고, 크기는 HOLD_FOLLOW초에 걸쳐 따라간다.
   * 0으로 잦아들면 멈춘다.
   */
  hold(name: SoundName, level: number, seconds: number): void {
    const settings = this.settings();
    const target = settings.enabled && !this.paused ? level * soundVolume(SOUNDS[name], settings) : 0;
    let held = this.held.get(name);
    try {
      if (!held) {
        if (target <= 0 || !this.audible()) return;
        held = this.startHeld(name, settings) ?? undefined;
        if (!held) return;
        this.held.set(name, held);
        this.remember(`${name}:loop`);
      }
      held.level += (target - held.level) * Math.min(1, seconds / HOLD_FOLLOW);
      if (target <= 0 && held.level < 1e-3) {
        held.stop();
        this.held.delete(name);
        return;
      }
      held.setGain(held.level);
    } catch (error) {
      console.warn('되풀이하는 소리를 내지 못했다', name, error);
      this.held.delete(name);
    }
  }

  /** 멈춤 화면과 전체 맵 보기에서 소리를 멈추고, 닫으면 이어서 낸다. atOnce는 musicPlayer.ts의 pause와 같다 */
  pause(paused: boolean, atOnce = false): void {
    if (this.paused === paused) return;
    this.paused = paused;
    try {
      if (paused) this.scene.sound.pauseAll();
      else this.scene.sound.resumeAll();
      if (!this.bus || !this.context) return;
      const { gain } = this.bus;
      gain.cancelScheduledValues(0);
      if (atOnce) gain.setValueAtTime(paused ? 0 : 1, this.context.currentTime);
      else gain.setTargetAtTime(paused ? 0 : 1, this.context.currentTime, 0.02);
    } catch (error) {
      console.warn('소리를 멈추지 못했다', error);
    }
  }

  /** 장면을 닫을 때 모든 소리를 멈춘다 */
  destroy(): void {
    try {
      for (const held of this.held.values()) held.stop();
      this.held.clear();
      this.scene.sound.stopAll();
      this.bus?.disconnect();
    } catch (error) {
      console.warn('소리를 정리하지 못했다', error);
    }
  }

  /**
   * 지금 소리를 낼 수 있는지. 첫 입력 전(locked)이나 창이 가려져 맥락이 멈춘 동안 낸 소리는 맥락이 다시 돌 때 한꺼번에 나므로 버린다.
   */
  private audible(): boolean {
    if (this.paused || this.scene.sound.locked) return false;
    return this.context === null || this.context.state === 'running';
  }

  /** 그 소리의 녹음 파일 가운데 하나. 같은 파일이 잇따라 나지 않게 한다. 불러온 파일이 없으면 null이다. */
  private pickFile(name: SoundName): string | null {
    const keys = fileVariants(name, FILE_NAMES)
      .map((file) => KEY + file)
      .filter((key) => this.scene.cache.audio.exists(key));
    if (keys.length === 0) return null;
    const last = this.lastFile.get(name);
    const choices = keys.length > 1 ? keys.filter((key) => key !== last) : keys;
    const key = choices[Math.floor(Math.random() * choices.length)];
    this.lastFile.set(name, key);
    return key;
  }

  /** 녹음 파일을 이 소리의 합성한 소리와 같은 크기로 맞추는 배율(FILE_LEVEL). 잴 수 없으면 1이다. */
  private fileLevel(name: SoundName, key: string): number {
    let level = FILE_LEVEL.get(key);
    if (level !== undefined) return level;
    level = 1;
    const data: unknown = this.scene.cache.audio.get(key);
    if (this.context && data instanceof AudioBuffer) {
      const synth = synthBuffer(name, this.context);
      const target = loudestPower([synth.getChannelData(0)], synth.sampleRate);
      const channels = Array.from({ length: data.numberOfChannels }, (_, i) => data.getChannelData(i));
      const power = loudestPower(channels, data.sampleRate);
      if (power > 0 && target > 0) level = Math.min(LEVEL_MAX, Math.max(LEVEL_MIN, Math.sqrt(target / power)));
    }
    FILE_LEVEL.set(key, level);
    return level;
  }

  /** 합성한 소리를 낸다. 소리를 낼 곳이 없거나 아직 풀리지 않았으면 false다. */
  private playSynth(name: SoundName, volume: number, rate: number): boolean {
    const { context, bus } = this;
    if (!context || !bus) return false;
    const source = context.createBufferSource();
    source.buffer = synthBuffer(name, context);
    source.playbackRate.value = rate;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(bus);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start();
    return true;
  }

  private startHeld(name: SoundName, settings: SoundSettings): Held | null {
    const def = SOUNDS[name];
    const file = settings.files ? this.pickFile(name) : null;
    if (file) {
      const sound = this.scene.sound.add(file, { loop: true, volume: 0, rate: def.file?.rate ?? 1 });
      sound.play();
      const scale = this.fileLevel(name, file) * (def.file?.volume ?? 1);
      return {
        level: 0,
        setGain: (gain) => sound.setVolume(gain * scale),
        stop: () => sound.destroy(),
      };
    }
    const { context, bus } = this;
    if (!context || !bus) return null;
    const source = context.createBufferSource();
    source.buffer = synthBuffer(name, context);
    source.loop = true;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(bus);
    source.start();
    return {
      level: 0,
      setGain: (value) => gain.gain.setTargetAtTime(value, context.currentTime, 0.02),
      stop: () => {
        source.stop();
        source.disconnect();
        gain.disconnect();
      },
    };
  }

  private remember(entry: string): void {
    this.played.push(entry);
    if (this.played.length > 60) this.played.shift();
  }
}

/** 합성한 소리의 표본을 AudioBuffer로 만든다. 처음 낼 때 한 번 만들고 다시 쓴다. */
function synthBuffer(name: SoundName, context: AudioContext): AudioBuffer {
  const key = `${name}@${context.sampleRate}`;
  let buffer = SYNTH_CACHE.get(key);
  if (!buffer) {
    const samples = render(SOUNDS[name].synth, context.sampleRate, seedOf(name));
    buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.getChannelData(0).set(samples);
    SYNTH_CACHE.set(key, buffer);
  }
  return buffer;
}
