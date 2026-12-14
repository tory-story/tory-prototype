import type { Layer, Recipe } from './synth';

/**
 * 오프닝의 소리(2026-12-14 연출 담당). 모두 코드로 합성한다(src/audio/synth.ts).
 * 씬 1과 2는 잔잔한 바람 위에 풀잎, 귀뚜라미, 마을의 달그락, 새가 지나가는 소리를 겹으로 쌓고, 바람이 커질 때 다른 겹은 작아진다.
 * 씬 4는 덜 거친 바람 위에 날개가 쇳통에 부딪는 퉁퉁 소리와 지직 하는 글리치를 낸다.
 * 겹마다 크기는 src/config/opening.ts의 volume이 정한다. 높이와 빠르기는 모두 자리값이다.
 */

/** 낮고 둥근 바람. 높은 쉭 소리와 휘파람은 뺐다. 8초마다 되풀이한다 */
export const WIND: Recipe = {
  loop: 8,
  layers: [
    { wave: 'noise', attack: 0, decay: 0, gain: 1, filter: { type: 'low', freq: 420, q: 0.6 }, tremolo: { rate: 0.25, depth: 0.55 } },
    { wave: 'noise', attack: 0, decay: 0, gain: 0.35, filter: { type: 'band', freq: 750, q: 0.9 }, tremolo: { rate: 0.375, depth: 0.7 } },
    { wave: 'noise', attack: 0, decay: 0, gain: 0.45, filter: { type: 'low', freq: 140, q: 0.7 }, tremolo: { rate: 0.125, depth: 0.4 } },
  ],
};

/** seconds 동안 흩뿌리는 겹의 소리들. 씬마다 길이에 맞춰 만든다. birdAt은 새가 지나가는 때(초)다 */
export function ambience(seconds: number, birdAt: number): { grass: Recipe; cricket: Recipe; village: Recipe; bird: Recipe } {
  const spread = Math.max(0.5, seconds - 0.6);
  return {
    // 풀잎이 스치는 샤샥: 한 번에 두 번 쓸리고(세기를 1초에 6번 흔든다) 쉬었다가 불규칙하게 다시
    grass: {
      layers: [
        { wave: 'noise', attack: 0.03, hold: 0.22, decay: 0.12, gain: 1, filter: { type: 'band', freq: 4200, q: 1.1 }, tremolo: { rate: 6, depth: 0.9 }, grains: { count: Math.round(seconds * 0.65), spread } },
        { wave: 'noise', attack: 0.06, hold: 0.1, decay: 0.2, gain: 0.5, filter: { type: 'band', freq: 2600, q: 1 }, grains: { count: Math.round(seconds * 0.5), spread } },
      ],
    },
    // 귀뚜라미: 짧은 울음 하나가 1초에 30번쯤 끊기는 소리를 불규칙하게
    cricket: {
      layers: [
        { wave: 'sine', freq: 4400, attack: 0.005, hold: 0.14, decay: 0.03, gain: 1, tremolo: { rate: 32, depth: 1 }, grains: { count: Math.round(seconds * 0.9), spread } },
        { wave: 'sine', freq: 4650, attack: 0.005, hold: 0.09, decay: 0.03, gain: 0.6, tremolo: { rate: 28, depth: 1 }, grains: { count: Math.round(seconds * 0.5), spread } },
      ],
    },
    // 마을의 달그락: 나무와 쇠가 가볍게 부딪는 소리 몇 번
    village: {
      layers: [
        { wave: 'noise', attack: 0.001, decay: 0.03, gain: 1, filter: { type: 'band', freq: 1300, q: 4 }, grains: { count: Math.round(seconds * 0.75), spread } },
        { wave: 'triangle', freq: 520, attack: 0.001, decay: 0.06, gain: 0.35, filter: { type: 'band', freq: 900, q: 5 }, grains: { count: Math.round(seconds * 0.4), spread } },
      ],
    },
    // 새가 휘익 지나가는 소리 한 번: 바람을 가르는 소리가 높아졌다 낮아진다
    bird: {
      layers: [
        { wave: 'noise', attack: 0.25, hold: 0.05, decay: 0.45, gain: 1, delay: birdAt, filter: { type: 'band', freq: 900, to: 3200, q: 2.5 } },
        { wave: 'noise', attack: 0.15, decay: 0.3, gain: 0.5, delay: birdAt + 0.4, filter: { type: 'band', freq: 3000, to: 1400, q: 3 } },
      ],
    },
  };
}

/** 씬 4의 덜 거친 바람. 2초마다 되풀이한다 */
export const ROUGH_WIND: Recipe = {
  loop: 2,
  layers: [
    { wave: 'noise', attack: 0, decay: 0, gain: 1, filter: { type: 'band', freq: 600, q: 0.7 }, tremolo: { rate: 2.5, depth: 0.5 } },
    { wave: 'noise', attack: 0, decay: 0, gain: 0.6, filter: { type: 'low', freq: 160, q: 1 }, tremolo: { rate: 1.5, depth: 0.45 } },
  ],
};

/** 날개가 쇳통에 부딪는 퉁 소리 하나 */
function thudAt(time: number, gain: number): Layer[] {
  return [
    { wave: 'sine', freq: 120, to: 70, attack: 0.002, decay: 0.2, gain, delay: time },
    { wave: 'noise', attack: 0.001, decay: 0.05, gain: 0.5 * gain, delay: time, filter: { type: 'low', freq: 500, q: 1 } },
    { wave: 'triangle', freq: 230, attack: 0.002, decay: 0.28, gain: 0.18 * gain, delay: time, filter: { type: 'band', freq: 460, q: 8 } },
  ];
}

/** 퉁, 퉁. 날개가 돌 때마다 0.45초 간격으로, 세기를 번갈아 */
export function thuds(seconds: number): Recipe {
  const layers: Layer[] = [];
  for (let i = 0, t = 0.1; t < seconds; i++, t += 0.45) layers.push(...thudAt(t, i % 2 ? 0.8 : 1));
  return { layers };
}

/** 지직 하는 글리치를 seconds 동안 흩뿌린다 */
export function glitch(seconds: number): Recipe {
  const spread = Math.max(0.3, seconds - 0.2);
  const count = Math.max(1, Math.round(seconds * 2));
  return {
    layers: [
      { wave: 'square', freq: 90, attack: 0.001, hold: 0.07, decay: 0.01, gain: 0.6, filter: { type: 'band', freq: 2200, q: 1.5 }, tremolo: { rate: 70, depth: 1 }, grains: { count, spread } },
      { wave: 'noise', attack: 0.001, hold: 0.05, decay: 0.01, gain: 1, filter: { type: 'band', freq: 3000, q: 1.2 }, tremolo: { rate: 55, depth: 1 }, grains: { count, spread } },
    ],
  };
}

/** 음 이름(C4, F#3, A#5)의 높이(Hz). A4가 440Hz다 */
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function pitch(note: string): number {
  const octave = Number(note.slice(-1));
  return 440 * 2 ** (((octave - 4) * 12 + NOTE_NAMES.indexOf(note.slice(0, -1)) - 9) / 12);
}

/** 오르골의 종소리 한 음 */
function bell(note: string, time: number, beats: number, beat: number, gain: number): Layer[] {
  const f = pitch(note);
  return [
    { wave: 'sine', freq: f, attack: 0.004, decay: Math.max(0.9, beats * beat * 1.4), gain, delay: time },
    { wave: 'sine', freq: f * 2.76, attack: 0.002, decay: 0.35, gain: gain * 0.18, delay: time },
    { wave: 'sine', freq: f * 5.4, attack: 0.001, decay: 0.12, gain: gain * 0.06, delay: time },
  ];
}

/** 낮게 깔리는 화음 한 음 */
function padNote(note: string, time: number, seconds: number, gain: number): Layer[] {
  const f = pitch(note);
  return [
    { wave: 'triangle', freq: f, attack: seconds * 0.35, hold: seconds * 0.3, decay: seconds * 0.5, gain, delay: time, filter: { type: 'low', freq: 900, q: 0.6 } },
    { wave: 'sine', freq: f * 1.5, attack: seconds * 0.4, hold: seconds * 0.2, decay: seconds * 0.5, gain: gain * 0.4, delay: time },
  ];
}

const shift = (note: string, octaves: number): string => note.slice(0, -1) + (Number(note.slice(-1)) + octaves);

/**
 * 오르골(2026-12-15 연출 담당이 세 곡 가운데 고름). F장조의 느린 3박자 여덟 마디, 18초를 되풀이한다.
 * 높은 종소리 아르페지오, 그 위의 가락, 낮은 화음 세 겹이다. 가락은 이 오프닝을 위해 새로 지었다.
 */
export const MUSIC_BOX: Recipe = (() => {
  const beat = 60 / 84;
  const chords = [
    ['F4', 'A4', 'C5'],
    ['D4', 'F4', 'A4'],
    ['A#3', 'D4', 'F4'],
    ['C4', 'E4', 'G4'],
    ['F4', 'A4', 'C5'],
    ['A#3', 'D4', 'F4'],
    ['G3', 'A#3', 'D4'],
    ['C4', 'E4', 'G4'],
  ];
  const melody: [string, number, number][] = [
    ['C6', 0, 1.5], ['A5', 1.5, 1.5], ['F5', 3, 3], ['A5', 6, 1], ['C6', 7, 1], ['D6', 8, 1], ['C6', 9, 3],
    ['G5', 12, 1.5], ['A5', 13.5, 1.5], ['F5', 15, 1.5], ['D5', 16.5, 1.5], ['E5', 18, 3], ['C5', 21, 3],
  ];
  const layers: Layer[] = [];
  chords.forEach((chord, bar) => {
    const start = bar * 3;
    [chord[0], chord[1], chord[2], chord[1], chord[2], chord[1]].forEach((note, i) =>
      layers.push(...bell(shift(note, 1), (start + i * 0.5) * beat, 0.5, beat, 0.28)),
    );
    for (const note of chord) layers.push(...padNote(shift(note, -1), start * beat, 3 * beat, 0.22));
  });
  for (const [note, at, beats] of melody) layers.push(...bell(note, at * beat, beats, beat, 0.5));
  return { layers };
})();

/**
 * 실외기 씬 앞의 따뜻한 저음 바람(2026-12-15 연출 담당이 네 후보 가운데 고름). seconds 동안 낮은 울림 위로 돌풍이 불규칙하게 분다.
 * 커지는 것은 소리를 내는 쪽이 크기를 올려서 만든다.
 */
export function warmWind(seconds: number): Recipe {
  const spread = Math.max(0.5, seconds - 1.5);
  return {
    layers: [
      { wave: 'noise', attack: 0.3, hold: Math.max(0, seconds - 0.3), decay: 0.02, gain: 0.9, filter: { type: 'low', freq: 220, q: 0.6 } },
      { wave: 'noise', attack: 2, decay: 3, gain: 0.7, filter: { type: 'band', freq: 320, q: 1.2 }, grains: { count: Math.max(2, Math.round(seconds * 0.6)), spread } },
      { wave: 'noise', attack: 1.5, decay: 2, gain: 0.25, filter: { type: 'band', freq: 600, q: 1 }, grains: { count: Math.max(2, Math.round(seconds * 0.6)), spread } },
    ],
  };
}

/** 솨아아악: at초 뒤에 시작해 seconds 동안 밝아지며 급히 커지고, 끝에서 툭 끊긴다 */
export function rush(at: number, seconds: number): Recipe {
  return {
    layers: [
      { wave: 'noise', attack: seconds, decay: 0.03, gain: 1, delay: at, filter: { type: 'band', freq: 350, to: 2600, q: 1.1 } },
      { wave: 'noise', attack: seconds, decay: 0.03, gain: 0.55, delay: at, filter: { type: 'high', freq: 1500, to: 5500, q: 0.7 } },
      { wave: 'noise', attack: seconds * 0.9, decay: 0.03, gain: 0.7, delay: at + seconds * 0.1, filter: { type: 'low', freq: 250, to: 700, q: 0.8 } },
    ],
  };
}

/**
 * 회중시계의 째깍 하나(2026-12-15 연출 담당이 고름). "째"는 작은 톱니가 미끄러지는 아주 짧은 사각거림이고,
 * "깍"은 0.015초 뒤 톱니가 걸리는 날카로운 딸깍이다. 작은 쇠라 낮은 울림 없이 높고 짧게 운다.
 */
function chak(time: number, pitch: number, gain: number): Layer[] {
  const p = (x: number): number => x * pitch;
  return [
    { wave: 'noise', attack: 0.0005, hold: 0.004, decay: 0.006, gain: gain * 0.45, delay: time, filter: { type: 'band', freq: p(7500), q: 1.6 } },
    { wave: 'noise', attack: 0.0002, decay: 0.0025, gain, delay: time + 0.015, filter: { type: 'band', freq: p(6200), q: 1.4 } },
    { wave: 'sine', freq: p(4380), attack: 0.0002, decay: 0.018, gain: gain * 0.28, delay: time + 0.015 },
    { wave: 'sine', freq: p(6930), attack: 0.0002, decay: 0.012, gain: gain * 0.18, delay: time + 0.015 },
    { wave: 'sine', freq: p(9120), attack: 0.0002, decay: 0.008, gain: gain * 0.1, delay: time + 0.015 },
  ];
}

/** 째깍째깍 두 번(1초에 다섯 번 빠르기). 되풀이해서 틀도록 한 바퀴 길이를 step의 두 배로 맞춘다 */
export function pocketWatch(step: number): Recipe {
  return {
    layers: [
      ...chak(0, 1, 1),
      ...chak(step, 0.92, 0.85),
      // 소리 없는 겹으로 한 바퀴의 길이를 채운다
      { wave: 'sine', freq: 100, attack: 0, decay: 0.001, gain: 0, delay: step * 2 - 0.001 },
    ],
  };
}
