import type { GameConfig } from './defaults';
import { DEFAULT_KEYS, parseKeys, trialKeys } from './keys';
import type { KeyBindings } from './keys';

/**
 * 플레이어가 설정 화면에서 바꾸는 값(2026-12-16). 소리 셋과 키다. 이 브라우저의 localStorage에 남아 다음에 열 때도 그대로다.
 * 튜닝 값(config/defaults.ts)은 만드는 사람이 정하는 기준이고, 여기의 크기는 그 위에 곱한다.
 */
export interface UserSettings {
  /** 0~100(%) */
  master: number;
  music: number;
  effects: number;
  keys: KeyBindings;
}

export type VolumeName = 'master' | 'music' | 'effects';

export const DEFAULT_SETTINGS: UserSettings = { master: 100, music: 100, effects: 100, keys: DEFAULT_KEYS };
const STORE_KEY = 'tory-settings';
/**
 * 저장하는 모양의 번호. 3부터 깨물기 키가 있고 조작법이 하나다(config/keys.ts). 그전에 저장한 키는 동작의 수와 자리가 달라서 버리고
 * 처음의 키로 한다. 소리 크기는 그대로 읽는다.
 */
const VERSION = 3;

/** 저장할 글 */
export const serializeSettings = (settings: UserSettings): string => JSON.stringify({ ...settings, version: VERSION });

const percent = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 100);

/** 저장된 글을 읽는다. 깨진 값은 처음의 값으로 채운다. */
export function parseSettings(text: string | null): UserSettings {
  try {
    const found = JSON.parse(text ?? 'null') as Partial<Record<keyof UserSettings | 'version', unknown>> | null;
    if (typeof found !== 'object' || found === null) return DEFAULT_SETTINGS;
    const keys = found.version === VERSION ? parseKeys(found.keys) : DEFAULT_KEYS;
    return { master: percent(found.master), music: percent(found.music), effects: percent(found.effects), keys };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

// 저장소를 쓸 수 없어도(시크릿 창, 차단) 게임은 그대로 돌고, 바꾼 값은 창을 닫을 때까지만 남는다
function load(): UserSettings {
  try {
    return parseSettings(globalThis.localStorage?.getItem(STORE_KEY) ?? null);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

const saved = load();
/** 주소의 layout으로 연 비교용 배치. 이 페이지를 보는 동안만 쓰고 저장하지 않는다 */
const trial = typeof location === 'undefined' ? null : trialKeys(location.search);
let current: UserSettings = trial ? { ...saved, keys: trial } : saved;
const listeners = new Set<() => void>();

export const userSettings = (): UserSettings => current;

export function changeSettings(change: Partial<UserSettings>): void {
  current = { ...current, ...change };
  const kept = current.keys === trial ? { ...current, keys: saved.keys } : current;
  try {
    globalThis.localStorage?.setItem(STORE_KEY, serializeSettings(kept));
  } catch {
    // 저장하지 못해도 이번 판에는 바뀐 값을 쓴다
  }
  for (const listener of [...listeners]) listener();
}

export const resetSettings = (): void => changeSettings(DEFAULT_SETTINGS);

/** 바뀔 때마다 부른다. 돌려준 함수를 부르면 그만 부른다. */
export function onSettingsChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** 퍼센트를 크기로. 귀는 크기를 곱으로 느끼므로 제곱해서, 50%가 절반쯤의 소리로 들리게 한다. */
export const gainOf = (value: number): number => (value / 100) ** 2;

/** 튜닝 값의 크기에 플레이어가 고른 크기를 곱한 소리 값 */
export function withUserVolume(sound: GameConfig['sound'], { master, music, effects }: UserSettings = current): GameConfig['sound'] {
  const effect = gainOf(effects);
  return {
    ...sound,
    volume: sound.volume * gainOf(master),
    musicVolume: sound.musicVolume * gainOf(music),
    moveVolume: sound.moveVolume * effect,
    hitVolume: sound.hitVolume * effect,
    worldVolume: sound.worldVolume * effect,
  };
}
