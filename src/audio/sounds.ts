import type { GameConfig } from '../config/defaults';
import type { Recipe } from './synth';

/**
 * 게임에서 내는 효과음 하나하나(PLAN 3.1의 효과음). 어느 사건에 어느 소리를 내는지는 src/audio/cues.ts가 정한다.
 *
 * 소리마다 코드로 합성하는 방법(synth)이 있고, 소리 폴더(src/assets/sounds)에 이름이 같은 녹음 파일이 있으면 그 파일을 낸다.
 * 파일 이름은 소리 이름 그대로(`hit.ogg`)이거나 뒤에 번호를 붙인 것(`swing-1.wav`, `swing-2.wav`)이고, 번호가 붙은 파일이 여럿이면
 * 낼 때마다 하나를 고른다. 팀원이 진짜 소리로 바꿀 때는 같은 이름의 파일을 넣거나 덮어쓰면 된다(src/assets/sounds/README.md).
 * 2026-12-10에 넣은 녹음은 OpenGameArt의 CC0 묶음 둘에서 골랐다(Kenney의 RPG 소리, artisticdude의 휘두르는 소리).
 * 맞히는 소리, 사이렌, 바위가 구르는 소리처럼 묶음에 맞는 것이 없는 소리는 합성한 소리만 있다. 크기와 높이는 모두 자리값이다.
 */

/**
 * 크기를 함께 맞추는 묶음. 묶음마다 튜닝 패널(소리)에 크기가 있다(config의 sound.moveVolume 등).
 * move는 토리가 움직이는 소리, hit은 맞히고 맞는 소리, world는 덫과 장치와 물건과 상대의 움직임이다.
 */
export type SoundGroup = 'move' | 'hit' | 'world';

export interface SoundDef {
  group: SoundGroup;
  /** 묶음의 크기에 곱하는 이 소리의 크기 */
  volume: number;
  /** 낼 때마다 높낮이를 흔드는지(config의 sound.pitchJitter). 신호와 사이렌은 흔들지 않는다 */
  jitter: boolean;
  /** 녹음 파일이 없거나 끈 때(config의 sound.files) 내는 합성한 소리 */
  synth: Recipe;
  /**
   * 녹음 파일을 낼 때만 곱하는 크기와 빠르기. 녹음 파일은 처음 낼 때 크기를 재어 이 소리의 합성한 소리와 같은 크기로 맞추고
   * (view/soundPlayer.ts), 그 위에 이 크기를 곱한다. 빠르기가 1보다 작으면 낮고 길게, 크면 높고 짧게 들린다.
   * 휘두르는 소리 하나를 느리게 틀어 무거운 휘두르기와 몸통 박치기로도 사용한다.
   */
  file?: { volume?: number; rate?: number };
}

const SOUND_DEFS = {
  // ---- 토리의 움직임 ----
  /** 꼬리 공격(맨꼬리 1타, 빠른 무기) */
  swing: {
    group: 'move',
    volume: 0.55,
    jitter: true,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.07, decay: 0.12, gain: 1, filter: { type: 'band', freq: 500, to: 2200, q: 1.4 } },
        { wave: 'noise', attack: 0.06, decay: 0.1, gain: 0.6, filter: { type: 'low', freq: 400, q: 0.9 } },
      ],
    },
  },
  /** 근접 강타 무기의 느린 내려찍기 */
  'swing-heavy': {
    group: 'move',
    volume: 0.65,
    jitter: true,
    file: { rate: 0.85 },
    synth: {
      layers: [
        { wave: 'noise', attack: 0.1, decay: 0.2, gain: 1, filter: { type: 'band', freq: 300, to: 1200, q: 1.2 } },
        { wave: 'noise', attack: 0.09, decay: 0.18, gain: 0.7, filter: { type: 'low', freq: 250, q: 0.9 } },
      ],
    },
  },
  /** 숨은 무기의 독니 공격. 턱이 닫히는 딱 소리 둘과 짧은 울림 */
  bite: {
    group: 'move',
    volume: 0.6,
    jitter: true,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.0008, decay: 0.014, gain: 1, filter: { type: 'band', freq: 3200, q: 1.5 } },
        { wave: 'sine', freq: 320, to: 120, attack: 0.001, decay: 0.06, gain: 0.8 },
        { wave: 'noise', attack: 0.0008, decay: 0.02, gain: 0.8, delay: 0.03, filter: { type: 'band', freq: 2200, q: 2 } },
        { wave: 'noise', attack: 0.002, decay: 0.05, gain: 0.4, delay: 0.03, filter: { type: 'low', freq: 1500 } },
      ],
    },
  },
  dash: {
    group: 'move',
    volume: 0.45,
    jitter: true,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.03, decay: 0.14, gain: 1, filter: { type: 'band', freq: 900, to: 3200, q: 1 } },
        { wave: 'noise', attack: 0.01, decay: 0.05, gain: 0.3, filter: { type: 'high', freq: 3000 } },
      ],
    },
  },
  /** 땅을 차고 뛰는 소리 */
  jump: {
    group: 'move',
    volume: 0.3,
    jitter: true,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.004, decay: 0.06, gain: 0.8, filter: { type: 'band', freq: 1100, q: 0.8 } },
        { wave: 'sine', freq: 160, to: 240, attack: 0.003, decay: 0.05, gain: 0.4 },
      ],
    },
  },
  land: {
    group: 'move',
    volume: 0.4,
    jitter: true,
    synth: {
      layers: [
        { wave: 'sine', freq: 150, to: 55, attack: 0.002, decay: 0.1, gain: 1 },
        { wave: 'noise', attack: 0.002, decay: 0.07, gain: 0.7, filter: { type: 'low', freq: 900 } },
        { wave: 'noise', attack: 0.001, decay: 0.02, gain: 0.2, filter: { type: 'band', freq: 2500, q: 1 } },
      ],
    },
  },
  /** 결투장으로 가는 통로를 걷는 발소리(view/entranceView.ts). 낮고 무딘 한 걸음이 벽에 세 번 되돌아온다 */
  'step-echo': {
    group: 'move',
    volume: 0.5,
    jitter: true,
    synth: {
      layers: [
        { wave: 'sine', freq: 120, to: 48, attack: 0.003, decay: 0.11, gain: 1 },
        { wave: 'noise', attack: 0.003, decay: 0.05, gain: 0.5, filter: { type: 'low', freq: 700 } },
        { wave: 'noise', attack: 0.01, decay: 0.12, gain: 0.26, delay: 0.13, filter: { type: 'low', freq: 520 } },
        { wave: 'noise', attack: 0.02, decay: 0.16, gain: 0.15, delay: 0.27, filter: { type: 'low', freq: 400 } },
        { wave: 'noise', attack: 0.03, decay: 0.22, gain: 0.08, delay: 0.42, filter: { type: 'low', freq: 320 } },
      ],
    },
  },
  /** 쓰러지거나 묶였을 때 E를 한 번 누를 때마다 버둥거리는 소리 */
  struggle: {
    group: 'move',
    volume: 0.4,
    jitter: true,
    synth: {
      layers: [
        {
          wave: 'noise',
          attack: 0.01,
          decay: 0.09,
          gain: 1,
          filter: { type: 'band', freq: 1600, q: 0.9 },
          tremolo: { rate: 40, depth: 0.5 },
        },
      ],
    },
  },

  // ---- 맞히고 맞음 ----
  /** 꼬리나 독니가 상대나 경비 몬스터를 맞힘 */
  hit: {
    group: 'hit',
    volume: 0.75,
    jitter: true,
    synth: {
      layers: [
        { wave: 'sine', freq: 170, to: 55, attack: 0.001, decay: 0.14, gain: 1 },
        { wave: 'noise', attack: 0.0008, decay: 0.035, gain: 0.9, filter: { type: 'band', freq: 1800, q: 0.9 } },
        { wave: 'triangle', freq: 400, to: 180, attack: 0.001, decay: 0.07, gain: 0.35 },
      ],
    },
  },
  /** 센 타(굳은 상대를 친 타, 센 무기). 맞히는 소리 위에 겹쳐 난다 */
  heavy: {
    group: 'hit',
    volume: 0.7,
    jitter: true,
    synth: {
      layers: [
        { wave: 'sine', freq: 110, to: 36, attack: 0.002, decay: 0.32, gain: 1 },
        { wave: 'noise', attack: 0.002, decay: 0.18, gain: 0.7, filter: { type: 'low', freq: 500 } },
        { wave: 'noise', attack: 0.0008, decay: 0.025, gain: 0.5, filter: { type: 'band', freq: 2600, q: 1 } },
      ],
    },
  },
  /**
   * 토리가 맞음(상대의 공격, 밀치기, 바위). 맞히는 소리(hit)보다 낮고 둔하되 조금 크다. 예전 소리는 맞히는 소리보다 작았고, 힘이 대부분 낮은 음에
   * 있어 노트북 스피커에서는 5dB 더 작게 들렸다. 300~600Hz의 겹을 더해 그 스피커에서도 들리게 했다(2026-12-16, 파형으로 잰 값이다)
   */
  hurt: {
    group: 'hit',
    volume: 0.95,
    jitter: true,
    synth: {
      layers: [
        { wave: 'sine', freq: 135, to: 48, attack: 0.001, decay: 0.17, gain: 1 },
        { wave: 'triangle', freq: 320, to: 120, attack: 0.001, decay: 0.14, gain: 0.8 },
        { wave: 'noise', attack: 0.001, decay: 0.1, gain: 0.9, filter: { type: 'low', freq: 900 } },
        { wave: 'noise', attack: 0.001, decay: 0.09, gain: 0.8, filter: { type: 'band', freq: 600, q: 1.2 } },
      ],
    },
  },
  /** 바위나 구조물에 깔림 */
  crush: {
    group: 'hit',
    volume: 0.8,
    jitter: true,
    synth: {
      layers: [
        { wave: 'sine', freq: 90, to: 32, attack: 0.002, decay: 0.42, gain: 1 },
        { wave: 'noise', attack: 0.002, decay: 0.32, gain: 0.8, filter: { type: 'low', freq: 800, to: 250 } },
        {
          wave: 'noise',
          attack: 0.001,
          decay: 0.03,
          gain: 0.5,
          filter: { type: 'band', freq: 2200, q: 1.5 },
          grains: { count: 7, spread: 0.18 },
        },
      ],
    },
  },
  /** 큰 몸이 바닥에 떨어짐(경비 몬스터가 쓰러짐, 보스가 줄이 끊겨 떨어짐, 상대가 벽에 부딪혀 굳음) */
  thud: {
    group: 'hit',
    volume: 0.75,
    jitter: true,
    synth: {
      layers: [
        { wave: 'sine', freq: 75, to: 30, attack: 0.003, decay: 0.5, gain: 1 },
        { wave: 'noise', attack: 0.003, decay: 0.35, gain: 0.7, filter: { type: 'low', freq: 380 } },
      ],
    },
  },
  /** 토리가 쓰러짐 */
  down: {
    group: 'hit',
    volume: 0.6,
    jitter: false,
    synth: {
      layers: [
        { wave: 'sine', freq: 110, to: 45, attack: 0.002, decay: 0.25, gain: 1 },
        { wave: 'noise', attack: 0.002, decay: 0.15, gain: 0.7, filter: { type: 'low', freq: 600 } },
        {
          wave: 'noise',
          attack: 0.001,
          decay: 0.03,
          gain: 0.3,
          filter: { type: 'band', freq: 1500, q: 1 },
          grains: { count: 3, spread: 0.12 },
        },
      ],
    },
  },
  /** 꼬리가 끊김 */
  snap: {
    group: 'hit',
    volume: 0.8,
    jitter: false,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.0005, decay: 0.018, gain: 1, filter: { type: 'high', freq: 2500, q: 0.8 } },
        { wave: 'triangle', freq: 1400, to: 420, attack: 0.0008, decay: 0.05, gain: 0.45 },
        { wave: 'sine', freq: 220, to: 80, attack: 0.001, decay: 0.1, gain: 0.8 },
        { wave: 'noise', attack: 0.002, decay: 0.12, gain: 0.35, delay: 0.01, filter: { type: 'band', freq: 900, q: 1.2 } },
      ],
    },
  },

  // ---- 덫, 장치, 물건, 상대 ----
  /** 덩굴 덫이나 날아온 덩굴에 묶임 */
  bind: {
    group: 'world',
    volume: 0.55,
    jitter: true,
    synth: {
      layers: [
        {
          wave: 'noise',
          attack: 0.03,
          hold: 0.05,
          decay: 0.22,
          gain: 1,
          filter: { type: 'band', freq: 900, q: 1.2 },
          tremolo: { rate: 22, depth: 0.7 },
        },
        { wave: 'noise', attack: 0.02, decay: 0.15, gain: 0.4, filter: { type: 'band', freq: 2600, q: 1 } },
      ],
    },
  },
  /** 덫에서 풀림 */
  free: {
    group: 'world',
    volume: 0.4,
    jitter: true,
    synth: {
      layers: [
        {
          wave: 'noise',
          attack: 0.04,
          decay: 0.22,
          gain: 1,
          filter: { type: 'band', freq: 1800, to: 3000, q: 0.9 },
          tremolo: { rate: 30, depth: 0.4 },
        },
      ],
    },
  },
  /** 덩굴이 스치는 소리(보스가 덫을 깖, 덩굴 벽이 열림) */
  rustle: {
    group: 'world',
    volume: 0.45,
    jitter: true,
    synth: {
      layers: [
        {
          wave: 'noise',
          attack: 0.08,
          hold: 0.1,
          decay: 0.35,
          gain: 1,
          filter: { type: 'band', freq: 1400, to: 2400, q: 0.8 },
          tremolo: { rate: 18, depth: 0.6 },
        },
        {
          wave: 'noise',
          attack: 0.001,
          decay: 0.03,
          gain: 0.4,
          filter: { type: 'band', freq: 3000, q: 1.5 },
          grains: { count: 6, spread: 0.4 },
        },
      ],
    },
  },
  /** 첫 전투의 천장 덤불이 흔들리는 소리. 애벌레가 떨어지기 직전의 예고다(2026-12-16 연출 담당의 "잎 바스락"). rustle보다 작고 잘게 바스락거린다 */
  'leaf-shake': {
    group: 'world',
    volume: 0.32,
    jitter: true,
    synth: {
      layers: [
        {
          wave: 'noise',
          attack: 0.03,
          hold: 0.12,
          decay: 0.3,
          gain: 0.8,
          filter: { type: 'band', freq: 2000, to: 1600, q: 0.9 },
          tremolo: { rate: 13, depth: 0.85 },
        },
        {
          wave: 'noise',
          attack: 0.001,
          decay: 0.02,
          gain: 0.6,
          filter: { type: 'band', freq: 3000, q: 1.4 },
          grains: { count: 9, spread: 0.42 },
        },
      ],
    },
  },
  /** 애벌레가 바닥에 떨어짐("툭") */
  plop: {
    group: 'world',
    volume: 0.4,
    jitter: true,
    synth: {
      layers: [
        { wave: 'sine', freq: 210, to: 90, attack: 0.002, decay: 0.08, gain: 1 },
        { wave: 'noise', attack: 0.001, decay: 0.035, gain: 0.5, filter: { type: 'low', freq: 1100 } },
      ],
    },
  },
  /** 애벌레가 토리에게 붙음("착"). 젖은 것이 달라붙는 짧은 소리다 */
  stick: {
    group: 'hit',
    volume: 0.7,
    jitter: true,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.001, decay: 0.028, gain: 1, filter: { type: 'band', freq: 1500, to: 900, q: 1.1 } },
        { wave: 'sine', freq: 300, to: 130, attack: 0.001, decay: 0.07, gain: 0.8 },
        { wave: 'noise', attack: 0.004, decay: 0.05, gain: 0.4, delay: 0.03, filter: { type: 'low', freq: 800 } },
      ],
    },
  },
  /** 대시로 애벌레를 털어 냄("톡"). 대시 소리와 겹쳐 나므로 짧다 */
  'shake-off': {
    group: 'hit',
    volume: 0.65,
    jitter: true,
    synth: {
      layers: [
        { wave: 'sine', freq: 420, to: 220, attack: 0.001, decay: 0.05, gain: 1 },
        { wave: 'noise', attack: 0.001, decay: 0.018, gain: 0.6, filter: { type: 'band', freq: 2000, q: 1.2 } },
      ],
    },
  },
  /** 애벌레나 덤불에 불이 붙음("치익"). 물기가 타는 소리가 나고 잔가지가 튄다 */
  sizzle: {
    group: 'world',
    volume: 0.34,
    jitter: true,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.015, hold: 0.06, decay: 0.42, gain: 0.8, filter: { type: 'band', freq: 3400, to: 1900, q: 0.8 }, tremolo: { rate: 34, depth: 0.35 } },
        { wave: 'noise', attack: 0.001, decay: 0.012, gain: 0.7, delay: 0.06, filter: { type: 'band', freq: 2200, q: 1.6 }, grains: { count: 7, spread: 0.4 } },
      ],
    },
  },
  /** 꼬리가 덩굴 벽을 침 */
  chop: {
    group: 'world',
    volume: 0.6,
    jitter: true,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.001, decay: 0.06, gain: 1, filter: { type: 'band', freq: 700, q: 2 } },
        { wave: 'sine', freq: 210, to: 90, attack: 0.001, decay: 0.07, gain: 0.7 },
        { wave: 'noise', attack: 0.001, decay: 0.015, gain: 0.5, filter: { type: 'band', freq: 2500, q: 1 } },
      ],
    },
  },
  /** 날아오는 덩굴을 끊음 */
  slice: {
    group: 'world',
    volume: 0.55,
    jitter: true,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.004, decay: 0.17, gain: 1, filter: { type: 'band', freq: 3800, to: 1600, q: 2.2 } },
        { wave: 'noise', attack: 0.001, decay: 0.03, gain: 0.4, filter: { type: 'high', freq: 5000 } },
      ],
    },
  },
  /** 보스나 #9의 장치가 덩굴을 쏨 */
  shot: {
    group: 'world',
    volume: 0.5,
    jitter: true,
    file: { rate: 1.15 },
    synth: {
      layers: [
        { wave: 'noise', attack: 0.015, decay: 0.17, gain: 1, filter: { type: 'band', freq: 2600, to: 900, q: 1.6 } },
        { wave: 'sine', freq: 900, to: 300, attack: 0.005, decay: 0.1, gain: 0.25 },
      ],
    },
  },
  /** 바위가 구르는 동안 이어지는 소리(되풀이). 2초 한 바퀴에 덜컹거림이 정수 번 들어가야 이음매가 들리지 않는다 */
  rumble: {
    group: 'world',
    volume: 0.5,
    jitter: false,
    synth: {
      loop: 2,
      layers: [
        { wave: 'noise', attack: 0, decay: 0, gain: 1, filter: { type: 'low', freq: 150, q: 0.9 }, tremolo: { rate: 7, depth: 0.55 } },
        { wave: 'noise', attack: 0, decay: 0, gain: 0.35, filter: { type: 'low', freq: 400, q: 0.7 }, tremolo: { rate: 3.5, depth: 0.4 } },
        {
          wave: 'noise',
          attack: 0.001,
          decay: 0.025,
          gain: 0.25,
          filter: { type: 'band', freq: 2200, q: 1.5 },
          grains: { count: 10, spread: 2 },
        },
      ],
    },
  },
  /** 나무상자가 부서짐 */
  crate: {
    group: 'world',
    volume: 0.6,
    jitter: true,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.0008, decay: 0.07, gain: 1, filter: { type: 'band', freq: 950, q: 3 } },
        {
          wave: 'noise',
          attack: 0.001,
          decay: 0.035,
          gain: 0.6,
          filter: { type: 'band', freq: 1900, q: 2 },
          grains: { count: 7, spread: 0.2 },
        },
        { wave: 'sine', freq: 170, to: 70, attack: 0.001, decay: 0.1, gain: 0.7 },
      ],
    },
  },
  /** 바위 조각이 바닥에서 부서짐 */
  crumble: {
    group: 'world',
    volume: 0.6,
    jitter: true,
    synth: {
      layers: [
        {
          wave: 'noise',
          attack: 0.001,
          decay: 0.05,
          gain: 0.8,
          filter: { type: 'band', freq: 1300, q: 1 },
          grains: { count: 9, spread: 0.28 },
        },
        { wave: 'sine', freq: 100, to: 45, attack: 0.002, decay: 0.22, gain: 0.8 },
        { wave: 'noise', attack: 0.002, decay: 0.22, gain: 0.5, filter: { type: 'low', freq: 650 } },
      ],
    },
  },
  /** 보스가 바위 조각을 떨어뜨림. 천장에서 자갈이 흘러내리는 소리 */
  pebbles: {
    group: 'world',
    volume: 0.4,
    jitter: true,
    synth: {
      layers: [
        {
          wave: 'noise',
          attack: 0.001,
          decay: 0.025,
          gain: 1,
          filter: { type: 'band', freq: 3200, q: 2 },
          grains: { count: 6, spread: 0.25 },
        },
      ],
    },
  },
  /**
   * 구르는 바위와 떨어지는 바위 조각이 움직이기 시작함(10절 8단계). 땅이 한 번 낮게 쿵 울린다. 2페이즈의 quake를 짧게 줄인 꼴이고,
   * 바위가 구르는 동안의 rumble은 이 소리 뒤에 이어진다
   */
  tremor: {
    group: 'world',
    volume: 0.7,
    jitter: true,
    synth: {
      layers: [
        { wave: 'sine', freq: 58, to: 38, attack: 0.008, hold: 0.06, decay: 0.55, gain: 0.8 },
        {
          wave: 'noise',
          attack: 0.008,
          hold: 0.05,
          decay: 0.5,
          gain: 1,
          filter: { type: 'low', freq: 130, q: 0.9 },
          tremolo: { rate: 12, depth: 0.4 },
        },
        {
          wave: 'noise',
          attack: 0.001,
          decay: 0.035,
          gain: 0.18,
          filter: { type: 'band', freq: 1600, q: 1.5 },
          grains: { count: 4, spread: 0.35 },
        },
      ],
    },
  },
  /** 보스전 2페이즈가 시작됨. 결투장이 울리며 위쪽 발판이 내려온다 */
  quake: {
    group: 'world',
    volume: 0.7,
    jitter: false,
    synth: {
      layers: [
        {
          wave: 'noise',
          attack: 0.35,
          hold: 0.9,
          decay: 0.9,
          gain: 1,
          filter: { type: 'low', freq: 140, q: 0.9 },
          tremolo: { rate: 9, depth: 0.45 },
        },
        { wave: 'sine', freq: 46, to: 40, attack: 0.35, hold: 0.9, decay: 0.9, gain: 0.6 },
        {
          wave: 'noise',
          attack: 0.001,
          decay: 0.04,
          gain: 0.25,
          filter: { type: 'band', freq: 1800, q: 1.5 },
          grains: { count: 8, spread: 1.6 },
        },
      ],
    },
  },
  /** 줄이 삐걱임(보스가 덩굴을 타고 오름, 매달린 줄을 침, 구조물이 떨어질 예고) */
  creak: {
    group: 'world',
    volume: 0.45,
    jitter: true,
    synth: {
      layers: [
        {
          wave: 'square',
          freq: 95,
          to: 80,
          attack: 0.05,
          hold: 0.15,
          decay: 0.3,
          gain: 1,
          filter: { type: 'band', freq: 650, q: 4 },
          tremolo: { rate: 28, depth: 0.8 },
        },
        { wave: 'noise', attack: 0.05, decay: 0.3, gain: 0.3, filter: { type: 'band', freq: 1200, q: 3 } },
      ],
    },
  },
  /** 매달린 줄이 끊김 */
  'rope-snap': {
    group: 'world',
    volume: 0.7,
    jitter: false,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.0005, decay: 0.015, gain: 1, filter: { type: 'high', freq: 3000 } },
        { wave: 'noise', attack: 0.003, decay: 0.2, gain: 0.8, filter: { type: 'band', freq: 2800, to: 700, q: 1.5 } },
        { wave: 'sine', freq: 180, to: 70, attack: 0.001, decay: 0.12, gain: 0.6 },
      ],
    },
  },
  /** 무기를 꼬리 끝에 닮 */
  equip: {
    group: 'world',
    volume: 0.5,
    jitter: false,
    synth: {
      layers: [
        { wave: 'sine', freq: 1760, attack: 0.002, decay: 0.35, gain: 0.5 },
        { wave: 'sine', freq: 2640, attack: 0.002, decay: 0.25, gain: 0.35 },
        { wave: 'noise', attack: 0.02, decay: 0.18, gain: 0.6, filter: { type: 'band', freq: 5200, to: 2600, q: 1.5 } },
      ],
    },
  },
  /** 열쇠를 주움 */
  key: {
    group: 'world',
    volume: 0.5,
    jitter: false,
    synth: {
      layers: [
        { wave: 'sine', freq: 1318, attack: 0.002, decay: 0.3, gain: 0.6 },
        { wave: 'sine', freq: 1976, attack: 0.002, decay: 0.22, gain: 0.4, delay: 0.07 },
        { wave: 'sine', freq: 2637, attack: 0.002, decay: 0.18, gain: 0.3, delay: 0.12 },
        { wave: 'noise', attack: 0.001, decay: 0.02, gain: 0.3, filter: { type: 'band', freq: 6000, q: 2 } },
      ],
    },
  },
  /** 꼬리가 폐품공장 입구의 철문(#3)을 침(2026-12-16). 두꺼운 쇠판이 울리고 헐거워진 빗장이 달그락거린다 */
  clang: {
    group: 'world',
    volume: 0.38,
    jitter: true,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.001, decay: 0.03, gain: 0.8, filter: { type: 'band', freq: 1900, q: 1.2 } },
        { wave: 'sine', freq: 150, to: 95, attack: 0.001, decay: 0.12, gain: 0.9 },
        { wave: 'sine', freq: 331, attack: 0.001, decay: 0.3, gain: 0.5 },
        { wave: 'sine', freq: 587, attack: 0.001, decay: 0.24, gain: 0.32 },
        { wave: 'sine', freq: 1013, attack: 0.001, decay: 0.15, gain: 0.2 },
        { wave: 'noise', attack: 0.001, decay: 0.014, gain: 0.35, delay: 0.07, filter: { type: 'band', freq: 2600, q: 3 }, grains: { count: 4, spread: 0.16 } },
      ],
    },
  },
  /** 폐품공장 입구의 철문(#3)이 부서짐(2026-12-16). 빗장이 터지고, 0.45초 뒤 두 문짝이 바닥에 쓰러진다(config/factoryGateLook.ts의 fall) */
  'gate-crash': {
    group: 'world',
    volume: 0.64,
    jitter: false,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.001, decay: 0.08, gain: 0.9, filter: { type: 'band', freq: 1500, q: 0.9 } },
        { wave: 'sine', freq: 170, to: 70, attack: 0.001, decay: 0.2, gain: 1 },
        { wave: 'sine', freq: 311, attack: 0.001, decay: 0.4, gain: 0.4 },
        { wave: 'sine', freq: 547, attack: 0.001, decay: 0.3, gain: 0.25 },
        { wave: 'noise', attack: 0.002, decay: 0.28, gain: 1, delay: 0.44, filter: { type: 'low', freq: 900, q: 0.8 } },
        { wave: 'sine', freq: 95, to: 48, attack: 0.002, decay: 0.4, gain: 1, delay: 0.44 },
        { wave: 'sine', freq: 263, attack: 0.002, decay: 0.45, gain: 0.35, delay: 0.5 },
        { wave: 'noise', attack: 0.001, decay: 0.016, gain: 0.35, delay: 0.5, filter: { type: 'band', freq: 2300, q: 2.5 }, grains: { count: 9, spread: 0.6 } },
      ],
    },
  },
  /** 폐품공장에서 3~10초마다 한 번씩 연기가 뿜어져 나오는 쉬이익(2026-12-16 연출 담당). 녹음 파일 steam-1~3.ogg도 합성해 만든 소리다 */
  steam: {
    group: 'world',
    volume: 0.3,
    jitter: true,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.05, decay: 1.6, gain: 0.8, filter: { type: 'band', freq: 5000, q: 0.6 } },
        { wave: 'noise', attack: 0.05, decay: 1.2, gain: 0.4, filter: { type: 'band', freq: 900, q: 0.8 } },
      ],
    },
  },
  /** #4의 나루가 기폭 장치를 눌러 문 구조물이 폭탄으로 부서지는 쾅(2026-12-16 연출 담당). 녹음 파일 blast-1.ogg도 합성해 만든 소리다 */
  blast: {
    group: 'world',
    volume: 0.9,
    jitter: false,
    synth: {
      layers: [
        { wave: 'sine', freq: 70, attack: 0.002, decay: 0.9, gain: 1 },
        { wave: 'noise', attack: 0.002, decay: 0.6, gain: 0.7, filter: { type: 'band', freq: 300, q: 0.7 } },
        { wave: 'noise', attack: 0.001, decay: 0.08, gain: 0.5, filter: { type: 'band', freq: 4000, q: 1 } },
      ],
    },
  },
  /** 열쇠로 #9 입구의 문이 열림 */
  door: {
    group: 'world',
    volume: 0.55,
    jitter: false,
    synth: {
      layers: [
        {
          wave: 'square',
          freq: 70,
          to: 60,
          attack: 0.1,
          hold: 0.3,
          decay: 0.3,
          gain: 1,
          filter: { type: 'band', freq: 500, q: 4 },
          tremolo: { rate: 24, depth: 0.8 },
        },
        { wave: 'sine', freq: 90, to: 45, attack: 0.002, decay: 0.25, gain: 0.8, delay: 0.6 },
        { wave: 'noise', attack: 0.002, decay: 0.2, gain: 0.5, delay: 0.6, filter: { type: 'low', freq: 500 } },
      ],
    },
  },
  /** 경비 몬스터가 밀칠 예고를 시작함. 입과 목도리를 벌린 도마뱀의 쉭 소리 */
  hiss: {
    group: 'world',
    volume: 0.45,
    jitter: true,
    synth: {
      layers: [
        {
          wave: 'noise',
          attack: 0.06,
          hold: 0.3,
          decay: 0.25,
          gain: 1,
          filter: { type: 'band', freq: 4800, q: 0.9 },
          tremolo: { rate: 14, depth: 0.3 },
        },
        { wave: 'noise', attack: 0.06, hold: 0.3, decay: 0.2, gain: 0.4, filter: { type: 'high', freq: 7000 } },
      ],
    },
  },
  /** 큰 몸이 휙 나감(경비 몬스터의 밀치기, 상대의 돌진과 베기, 몰린 상대가 뛰어넘기, 구조물이 떨어짐) */
  lunge: {
    group: 'world',
    volume: 0.55,
    jitter: true,
    file: { rate: 0.75 },
    synth: {
      layers: [
        { wave: 'noise', attack: 0.09, decay: 0.2, gain: 1, filter: { type: 'band', freq: 350, to: 1300, q: 1.2 } },
        { wave: 'noise', attack: 0.08, decay: 0.2, gain: 0.6, filter: { type: 'low', freq: 300 } },
      ],
    },
  },
  /**
   * 결투장 기계의 큰 등이 바닥을 비춤. lamp-on의 전기가 도는 소리를 낮고 고르게 잇는다(2026-12-16). 처음에는 높이가 70Hz에서 420Hz로 올라가는
   * 소리라 레이저를 충전하는 것처럼 들렸고, 때리는 소리보다 7dB쯤 컸다. 빛은 다치지 않는 예고라 조용해야 한다
   */
  'lamp-hum': {
    group: 'world',
    volume: 0.45,
    jitter: false,
    synth: {
      layers: [
        { wave: 'triangle', freq: 60, attack: 0.35, hold: 0.5, decay: 0.8, gain: 0.7, tremolo: { rate: 24, depth: 0.35 } },
        { wave: 'sine', freq: 120, attack: 0.45, hold: 0.4, decay: 0.75, gain: 0.35 },
        { wave: 'noise', attack: 0.4, hold: 0.5, decay: 0.75, gain: 0.4, filter: { type: 'low', freq: 320 } },
      ],
    },
  },
  /** 빛이 지나간 길을 따라 가시가 줄지어 솟음. 땅이 우두두 갈라지는 소리다. 고르게 떨리면 기계 소리로 들려서 조각을 흩뿌린다 */
  'thorn-run': {
    group: 'world',
    volume: 0.5,
    jitter: false,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.002, decay: 0.07, gain: 1, filter: { type: 'low', freq: 800 }, grains: { count: 22, spread: 2 } },
        { wave: 'noise', attack: 0.001, decay: 0.045, gain: 0.5, filter: { type: 'band', freq: 1300, q: 1 }, grains: { count: 26, spread: 2.05 } },
        { wave: 'sine', freq: 95, to: 60, attack: 0.003, decay: 0.12, gain: 0.8, grains: { count: 14, spread: 1.95 } },
        { wave: 'noise', attack: 0.1, hold: 1.5, decay: 0.7, gain: 0.45, filter: { type: 'low', freq: 180, q: 0.9 } },
      ],
    },
  },
  /** 싸움 상대가 공격의 예고를 시작함. 점점 차오르는 소리 */
  tell: {
    group: 'world',
    volume: 0.5,
    jitter: false,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.28, decay: 0.06, gain: 0.8, filter: { type: 'band', freq: 400, to: 2000, q: 1.6 } },
        { wave: 'triangle', freq: 110, to: 165, attack: 0.28, decay: 0.08, gain: 0.5, filter: { type: 'low', freq: 900 } },
      ],
    },
  },

  /** 맡긴 무기가 거치대의 고리에 걸리는 "철컥"(view/receptionView.ts). 나무에 둔하게 부딪히고 고리가 한 번 더 눌린다. 높은 쇳소리는 넣지 않는다 */
  'rack-hang': {
    group: 'world',
    volume: 0.6,
    jitter: true,
    synth: {
      layers: [
        { wave: 'sine', freq: 190, to: 92, attack: 0.002, decay: 0.12, gain: 0.9 },
        { wave: 'noise', attack: 0.002, decay: 0.04, gain: 0.8, filter: { type: 'low', freq: 1300 } },
        { wave: 'noise', attack: 0.002, decay: 0.05, gain: 0.5, delay: 0.075, filter: { type: 'low', freq: 900 } },
        { wave: 'sine', freq: 130, to: 80, attack: 0.002, decay: 0.16, gain: 0.5, delay: 0.075 },
      ],
    },
  },
  /** 결투장 문이 덜컥 걸렸다가 사슬에 끌려 올라가는 소리(view/receptionView.ts). 낮은 울림이 2초쯤 이어지고 끝에서 무겁게 멈춘다 */
  'gate-lift': {
    group: 'world',
    volume: 0.75,
    jitter: false,
    synth: {
      layers: [
        { wave: 'sine', freq: 88, to: 40, attack: 0.002, decay: 0.4, gain: 1 },
        { wave: 'noise', attack: 0.002, decay: 0.12, gain: 0.8, filter: { type: 'low', freq: 800 } },
        { wave: 'noise', attack: 0.25, hold: 1.1, decay: 0.5, gain: 0.5, delay: 0.3, filter: { type: 'low', freq: 420 }, tremolo: { rate: 11, depth: 0.55 } },
        { wave: 'triangle', freq: 46, to: 62, attack: 0.3, hold: 1, decay: 0.5, gain: 0.35, delay: 0.3, tremolo: { rate: 11, depth: 0.35 } },
        { wave: 'sine', freq: 96, to: 44, attack: 0.002, decay: 0.45, gain: 0.8, delay: 2 },
      ],
    },
  },
  /** 결투장의 큰 등이 켜지는 "텅". 무거운 스위치가 걸리는 낮은 울림에 전기가 웅 하고 도는 소리가 이어진다(view/arenaRevealView.ts) */
  'lamp-on': {
    group: 'world',
    volume: 0.8,
    jitter: true,
    synth: {
      layers: [
        { wave: 'sine', freq: 105, to: 46, attack: 0.002, decay: 0.42, gain: 1 },
        { wave: 'noise', attack: 0.002, decay: 0.09, gain: 0.8, filter: { type: 'low', freq: 750 } },
        { wave: 'noise', attack: 0.012, decay: 0.55, gain: 0.22, delay: 0.05, filter: { type: 'low', freq: 360 } },
        { wave: 'triangle', freq: 60, attack: 0.08, hold: 0.12, decay: 0.45, gain: 0.2, delay: 0.06, tremolo: { rate: 24, depth: 0.4 } },
      ],
    },
  },
  // ---- 잔상을 골라 돌아가는 회귀(sim/recall.ts) ----
  /** 세상이 멈춤. 바람이 빨려 들어가듯 높은 소리가 낮게 꺼지고 바닥이 한 번 둔하게 울린다. 음을 내면 유치하게 들려 넣지 않는다 */
  'time-stop': {
    group: 'world',
    volume: 0.72,
    jitter: false,
    synth: {
      layers: [
        { wave: 'sine', freq: 130, to: 34, attack: 0.004, decay: 0.95, gain: 1 },
        { wave: 'noise', attack: 0.02, decay: 0.6, gain: 0.42, filter: { type: 'band', freq: 1500, to: 120, q: 0.9 } },
        { wave: 'noise', attack: 0.25, hold: 0.2, decay: 0.7, gain: 0.25, filter: { type: 'low', freq: 240 } },
      ],
    },
  },
  /** 잔상 하나가 켜짐. 숨을 내쉬듯 짧고 옅게 난다 */
  'echo-on': {
    group: 'world',
    volume: 0.2,
    jitter: true,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.05, decay: 0.2, gain: 0.8, filter: { type: 'band', freq: 1000, to: 620, q: 1.2 } },
        { wave: 'sine', freq: 205, to: 190, attack: 0.05, decay: 0.22, gain: 0.35 },
      ],
    },
  },
  /** 다른 잔상으로 옮김. 테이프를 손으로 짧게 감는 소리 */
  'echo-move': {
    group: 'world',
    volume: 0.3,
    jitter: true,
    synth: {
      layers: [
        { wave: 'noise', attack: 0.02, hold: 0.12, decay: 0.12, gain: 0.75, filter: { type: 'band', freq: 1500, to: 520, q: 1.5 }, tremolo: { rate: 30, depth: 0.5 } },
        { wave: 'triangle', freq: 210, to: 110, attack: 0.02, decay: 0.2, gain: 0.35, filter: { type: 'low', freq: 700 } },
      ],
    },
  },
  /** 지난 자리에 닿아 세상이 다시 흐름. 둔한 발 디딤과 밖으로 퍼지는 바람 */
  'time-land': {
    group: 'world',
    volume: 0.7,
    jitter: false,
    synth: {
      layers: [
        { wave: 'sine', freq: 95, to: 42, attack: 0.003, decay: 0.4, gain: 1 },
        { wave: 'noise', attack: 0.02, decay: 0.45, gain: 0.45, filter: { type: 'band', freq: 900, to: 260, q: 0.9 } },
        { wave: 'noise', attack: 0.002, decay: 0.08, gain: 0.5, filter: { type: 'low', freq: 600 } },
      ],
    },
  },
  /**
   * 결투장의 관중(되풀이, 2026-12-15). 결투장에 들어서는 통로에서 점점 커지고 보스전 동안 낮게 이어진다(sim/arenaEntrance.ts).
   * 웅성거림(가운데 높이의 잡음이 느리게 출렁임)과 낮은 울림, 흩뿌린 박수와 함성 조각이다. 4초 한 바퀴에 출렁임이 정수 번 들어가야
   * 이음매가 들리지 않는다. 녹음 파일이 오면 바꾼다.
   */
  crowd: {
    group: 'world',
    volume: 0.45,
    jitter: false,
    synth: {
      loop: 4,
      layers: [
        { wave: 'noise', attack: 0, decay: 0, gain: 1, filter: { type: 'band', freq: 700, q: 0.8 }, tremolo: { rate: 0.75, depth: 0.35 } },
        { wave: 'noise', attack: 0, decay: 0, gain: 0.5, filter: { type: 'band', freq: 1400, q: 1.1 }, tremolo: { rate: 2.5, depth: 0.3 } },
        { wave: 'noise', attack: 0, decay: 0, gain: 0.45, filter: { type: 'low', freq: 220, q: 0.7 }, tremolo: { rate: 0.5, depth: 0.25 } },
        { wave: 'noise', attack: 0.002, decay: 0.03, gain: 0.18, filter: { type: 'band', freq: 2600, q: 1.6 }, grains: { count: 40, spread: 4 } },
        { wave: 'noise', attack: 0.15, hold: 0.3, decay: 0.5, gain: 0.25, filter: { type: 'band', freq: 1000, to: 1300, q: 1.2 }, grains: { count: 3, spread: 4 } },
      ],
    },
  },
} satisfies Record<string, SoundDef>;

export type SoundName = keyof typeof SOUND_DEFS;

export const SOUNDS: Record<SoundName, SoundDef> = SOUND_DEFS;

export const SOUND_NAMES = Object.keys(SOUNDS) as SoundName[];

/** 튜닝 패널의 소리 값(config의 sound) */
export type SoundSettings = GameConfig['sound'];

/** 묶음마다 크기를 정하는 config 값 */
const GROUP_VOLUME: Record<SoundGroup, 'moveVolume' | 'hitVolume' | 'worldVolume'> = {
  move: 'moveVolume',
  hit: 'hitVolume',
  world: 'worldVolume',
};

/** 이 소리를 낼 크기. 전체 크기 × 묶음의 크기 × 소리마다의 크기다. */
export function soundVolume(def: SoundDef, settings: SoundSettings): number {
  return Math.max(0, settings.volume * settings[GROUP_VOLUME[def.group]] * def.volume);
}

/**
 * 소리 폴더의 파일 이름(확장자를 뺀 것) 가운데 그 소리의 녹음 파일. 이름이 소리 이름과 같거나 뒤에 -번호가 붙은 것이다.
 * swing-heavy-1은 swing이 아니라 swing-heavy의 파일이다.
 */
export function fileVariants(name: SoundName, files: readonly string[]): string[] {
  const pattern = new RegExp(`^${name.replace(/[-]/g, '\\-')}(-\\d+)?$`);
  return files.filter((file) => pattern.test(file)).sort();
}

/** 파일 이름(확장자를 뺀 것)이 어느 소리의 녹음인지. 어느 소리에도 맞지 않으면 null이다. */
export function soundOfFile(file: string): SoundName | null {
  return SOUND_NAMES.find((name) => fileVariants(name, [file]).length > 0) ?? null;
}
