import type { GameConfig } from '../config/defaults';

/**
 * 배경음악(2026-12-16 개발 담당). 길에는 잔잔한 곡, 첫 전투와 보스전에는 전투 곡이 깔린다.
 * 어느 때 어느 곡이 얼마나 크게 나는지만 여기서 정하고, 파일을 불러와 트는 일은 src/view/musicPlayer.ts가 한다.
 */
export type MusicName = 'road' | 'battle' | 'factory';

export const MUSIC_NAMES: readonly MusicName[] = ['road', 'battle', 'factory'];

/** 곡마다의 크기. 전투 곡은 파일이 6dB쯤 더 커서 줄인다. 자리값이다 */
const TRACK_VOLUME: Record<MusicName, number> = { road: 0.6, battle: 0.36, factory: 0.72 };

/** 음악이 보는 게임의 모습 */
export interface MusicScene {
  /** 첫 전투나 보스전을 싸우는 중 */
  fighting: boolean;
  /** 쓰러져 시야가 좁아지는 중이거나, 꼬리를 잘라 화면이 어두워지는 중 */
  downed: boolean;
  /** 탈락 화면, 엔딩의 선택지, 결투장에 들어서는 통로, 끊긴 다리처럼 음악 없이 두는 장면 */
  silent: boolean;
  /** 폐품공장(#4~#9)을 다니는 중. 길의 곡 대신 폐품공장의 곡(2026-12-16 연출 담당)을 낸다 */
  factory?: boolean;
}

/** 지금 낼 곡과 크기(0~1, 전체 크기까지 곱한 값). 낼 곡이 없으면 크기가 0이다. */
export function musicLevels(scene: MusicScene, sound: GameConfig['sound']): Record<MusicName, number> {
  const levels: Record<MusicName, number> = { road: 0, battle: 0, factory: 0 };
  if (!sound.enabled || scene.silent) return levels;
  const name: MusicName = scene.fighting ? 'battle' : scene.factory ? 'factory' : 'road';
  levels[name] = Math.max(0, sound.volume * sound.musicVolume * (scene.downed ? sound.musicDowned : 1) * TRACK_VOLUME[name]);
  return levels;
}
