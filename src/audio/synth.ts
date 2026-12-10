/**
 * 효과음을 코드로 합성한다(PLAN 3.1의 효과음). 소리 폴더에 녹음 파일이 없거나, 있어도 열지 못한 소리를 이것으로 낸다.
 * WebAudio도 Phaser도 쓰지 않고 표본(-1~1의 숫자 배열)만 만들어서 화면 없이 테스트한다(tests/sound.test.ts).
 * 방식은 게임잼에서 효과음을 코드로 만드는 ZzFX(Frank Force, MIT)와 sfxr를 따랐다. 소리 하나는 겹(layer) 몇 개의 합이고,
 * 겹 하나는 파형, 높이의 미끄러짐, 커졌다 잦아드는 곡선, 거르개로 정한다. 다 만든 소리는 가장 큰 표본이 PEAK가 되게 맞춘다.
 * 그래서 겹의 세기(gain)는 그 소리 안에서의 비율이고, 소리끼리의 크기는 src/audio/sounds.ts의 volume이 정한다.
 */

export type Wave = 'sine' | 'triangle' | 'square' | 'noise';

export interface Filter {
  /** low는 freq보다 높은 소리를, high는 낮은 소리를 깎고, band는 freq 둘레만 남긴다 */
  type: 'low' | 'high' | 'band';
  freq: number;
  /** 끝날 때의 freq. 겹의 처음에서 끝까지 지수로 옮겨 간다 */
  to?: number;
  /** 클수록 freq 둘레가 좁고 울린다. 기본 0.707 */
  q?: number;
}

export interface Layer {
  wave: Wave;
  /** 높이(Hz). 잡음에는 쓰지 않는다 */
  freq?: number;
  /** 끝날 때의 높이(Hz). 처음에서 끝까지 지수로 미끄러진다 */
  to?: number;
  /** 커지는 시간, 그대로인 시간, 잦아드는 시간(초) */
  attack: number;
  hold?: number;
  decay: number;
  /** 소리 안에서의 세기 */
  gain: number;
  /** 소리의 처음보다 이만큼(초) 늦게 시작한다 */
  delay?: number;
  filter?: Filter;
  /** 높이를 1초에 rate번, depth(비율)만큼 흔든다. 사이렌이 오르내리는 것도 이것이다 */
  vibrato?: { rate: number; depth: number };
  /** 세기를 1초에 rate번, depth(0~1)만큼 흔든다. 구르는 바위의 덜컹거림이다 */
  tremolo?: { rate: number; depth: number };
  /** 이 겹을 count번, spread초 안에 흩뿌린다. 부서지는 조각과 자갈 소리다. 하나하나의 세기는 0.5~1배로 흔든다 */
  grains?: { count: number; spread: number };
}

export interface Recipe {
  layers: Layer[];
  /**
   * 되풀이해서 트는 소리면 한 바퀴의 길이(초). 흩뿌리지 않는 겹은 커졌다 잦아들지 않고 바퀴 내내 그대로 울리고,
   * 끝을 처음에 겹쳐 이음매가 들리지 않게 한다.
   */
  loop?: number;
}

/** 다 만든 소리의 가장 큰 표본 */
export const PEAK = 0.9;
/** 되풀이하는 소리의 끝을 처음에 겹치는 길이(초) */
const LOOP_BLEND = 0.12;
/** 되풀이하지 않는 소리의 끝을 이만큼(초) 잦아들게 해서 딸깍 소리가 나지 않게 한다 */
const END_FADE = 0.004;

/** 겹 하나가 처음부터 끝날 때까지의 길이(초). 흩뿌리는 겹은 마지막 조각이 끝날 때까지다. */
function layerEnd(layer: Layer): number {
  return (layer.delay ?? 0) + (layer.grains?.spread ?? 0) + layer.attack + (layer.hold ?? 0) + layer.decay;
}

/** 소리의 길이(초). 되풀이하는 소리는 한 바퀴다. */
export function soundLength(recipe: Recipe): number {
  return recipe.loop ?? Math.max(0, ...recipe.layers.map(layerEnd));
}

/** 같은 씨앗이면 같은 잡음을 내는 난수(mulberry32). 테스트와 화면이 같은 소리를 만든다. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 이름에서 씨앗을 만든다(FNV-1a) */
export function seedOf(name: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < name.length; i += 1) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * 상태 변수 거르개(Zavalishin의 TPT SVF). 거르는 높이가 표본마다 바뀌어도 터지지 않는다.
 * band는 freq에서 세기가 1이 되게 맞춘 값을 준다.
 */
class StateVariableFilter {
  private ic1 = 0;
  private ic2 = 0;

  process(x: number, type: Filter['type'], freq: number, q: number, sampleRate: number): number {
    const g = Math.tan((Math.PI * Math.min(Math.max(freq, 10), sampleRate * 0.45)) / sampleRate);
    const k = 1 / Math.max(q, 0.05);
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;
    const v3 = x - this.ic2;
    const v1 = a1 * this.ic1 + a2 * v3;
    const v2 = this.ic2 + a2 * this.ic1 + a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    if (type === 'low') return v2;
    if (type === 'band') return k * v1;
    return x - k * v1 - v2;
  }
}

/** 겹의 세기 곡선. 커질 때는 곧게, 잦아들 때는 (1 - u)^2.5로 0에 닿는다. 바퀴 내내 울리는 겹은 1이다. */
function envelope(t: number, layer: Layer, sustained: boolean): number {
  if (sustained) return 1;
  const { attack, decay } = layer;
  const hold = layer.hold ?? 0;
  if (t < attack) return t / attack;
  if (t < attack + hold) return 1;
  const u = (t - attack - hold) / Math.max(decay, 1e-6);
  return u >= 1 ? 0 : (1 - u) ** 2.5;
}

/** 위상 p(바퀴 수)의 파형 값. 모두 위상 0에서 0이다. */
function wave(kind: Exclude<Wave, 'noise'>, p: number): number {
  const s = Math.sin(2 * Math.PI * p);
  if (kind === 'sine') return s;
  if (kind === 'triangle') return (2 / Math.PI) * Math.asin(s);
  // 네모파의 모서리를 둥글린다. 높은 배음이 덜해 귀에 덜 거슬린다
  return Math.tanh(4 * s) / Math.tanh(4);
}

/** 겹 하나를 out의 start초부터 더한다 */
function addLayer(
  out: Float32Array,
  layer: Layer,
  sampleRate: number,
  start: number,
  scale: number,
  random: () => number,
  sustained: boolean,
): void {
  const from = Math.round(start * sampleRate);
  const span = sustained ? out.length / sampleRate - start : layer.attack + (layer.hold ?? 0) + layer.decay;
  const count = Math.min(out.length - from, Math.ceil(span * sampleRate));
  const filter = layer.filter ? new StateVariableFilter() : null;
  const f0 = layer.freq ?? 440;
  const f1 = layer.to ?? f0;
  const c0 = layer.filter?.freq ?? 0;
  const c1 = layer.filter?.to ?? c0;
  let phase = 0;
  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    const u = Math.min(1, t / Math.max(span, 1e-6));
    let x: number;
    if (layer.wave === 'noise') x = random() * 2 - 1;
    else {
      let freq = f0 * (f1 / f0) ** u;
      if (layer.vibrato) freq *= 1 + layer.vibrato.depth * Math.sin(2 * Math.PI * layer.vibrato.rate * t);
      x = wave(layer.wave, phase);
      phase += freq / sampleRate;
    }
    if (filter && layer.filter) {
      const cutoff = c0 * (c1 / c0) ** u;
      x = filter.process(x, layer.filter.type, cutoff, layer.filter.q ?? Math.SQRT1_2, sampleRate);
    }
    let amp = envelope(t, layer, sustained) * layer.gain * scale;
    if (layer.tremolo) amp *= 1 - layer.tremolo.depth * (0.5 + 0.5 * Math.sin(2 * Math.PI * layer.tremolo.rate * t));
    out[from + i] += x * amp;
  }
}

/** 소리를 만든다. 가장 큰 표본이 PEAK다. seed가 같으면 표본도 같다. */
export function render(recipe: Recipe, sampleRate: number, seed = 1): Float32Array {
  const loop = recipe.loop;
  const length = loop === undefined ? soundLength(recipe) : loop + LOOP_BLEND;
  const out = new Float32Array(Math.max(1, Math.ceil(length * sampleRate)));
  const random = seeded(seed);
  for (const layer of recipe.layers) {
    const delay = layer.delay ?? 0;
    if (!layer.grains) {
      addLayer(out, layer, sampleRate, delay, 1, random, loop !== undefined);
      continue;
    }
    for (let i = 0; i < layer.grains.count; i += 1) {
      const offset = random() * layer.grains.spread;
      addLayer(out, layer, sampleRate, delay + offset, 0.5 + 0.5 * random(), random, false);
    }
  }
  const samples = loop === undefined ? fadeEnd(out, sampleRate) : closeLoop(out, Math.round(loop * sampleRate));
  let peak = 0;
  for (const x of samples) peak = Math.max(peak, Math.abs(x));
  if (peak > 0) for (let i = 0; i < samples.length; i += 1) samples[i] *= PEAK / peak;
  return samples;
}

function fadeEnd(out: Float32Array, sampleRate: number): Float32Array {
  const fade = Math.min(out.length, Math.round(END_FADE * sampleRate));
  for (let i = 0; i < fade; i += 1) out[out.length - 1 - i] *= i / fade;
  return out;
}

/** 한 바퀴(length 표본) 뒤에 더 만든 표본을 처음에 같은 힘으로 겹친다. 그러면 마지막 표본 다음이 처음 표본으로 매끄럽게 이어진다. */
function closeLoop(out: Float32Array, length: number): Float32Array {
  const blend = out.length - length;
  const loop = out.slice(0, length);
  for (let i = 0; i < blend; i += 1) {
    const w = (i / blend) * (Math.PI / 2);
    loop[i] = out[i] * Math.sin(w) + out[length + i] * Math.cos(w);
  }
  return loop;
}

/** 크기를 잴 때의 창(초). 짧은 효과음에서 귀에 들리는 크기는 가장 센 이 정도 길이의 소리가 정한다 */
const LOUDNESS_WINDOW = 0.05;

/**
 * 소리의 크기. 채널을 평균한 표본의 제곱을 LOUDNESS_WINDOW초 창으로 평균한 값 가운데 가장 큰 것이다.
 * 녹음 파일을 같은 이름의 합성한 소리와 같은 크기로 맞출 때 쓴다(view/soundPlayer.ts).
 */
export function loudestPower(channels: readonly Float32Array[], sampleRate: number): number {
  const length = Math.min(...channels.map((channel) => channel.length));
  if (channels.length === 0 || length === 0) return 0;
  const window = Math.max(1, Math.round(LOUDNESS_WINDOW * sampleRate));
  const mono = (i: number): number => {
    let sum = 0;
    for (const channel of channels) sum += channel[i];
    return sum / channels.length;
  };
  let sum = 0;
  let best = 0;
  for (let i = 0; i < length; i += 1) {
    const value = mono(i);
    sum += value * value;
    if (i >= window) {
      const old = mono(i - window);
      sum -= old * old;
    }
    best = Math.max(best, sum / Math.min(window, i + 1));
  }
  return best;
}
