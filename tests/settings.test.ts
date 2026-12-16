import { describe, expect, it, vi } from 'vitest';
import { DEFAULTS } from '../src/config/defaults';
import { actionOf, assignable, clearKey, DEFAULT_KEYS, GAME_ACTIONS, keyNames, keysOf, parseKeys, rebind, TRIAL_KEYS, trialKeys } from '../src/config/keys';
import { DEFAULT_SETTINGS, parseSettings, serializeSettings, withUserVolume } from '../src/config/userSettings';
import { idleSeconds, secondsLeft } from '../src/ui/idleReset';
import { actionsOf } from '../src/view/inputReader';
import { capLabel, drawable } from '../src/view/keyCap';

describe('키 바꾸기', () => {
  it('고른 칸만 바뀌고, 옆 칸과 다른 동작은 그대로다', () => {
    expect(rebind(DEFAULT_KEYS, 'attack', 0, 'KeyF')).toEqual({ keys: { ...DEFAULT_KEYS, attack: ['KeyF', null] }, from: null, changed: true });
    expect(rebind(DEFAULT_KEYS, 'interact', 1, 'KeyF').keys.interact).toEqual(['KeyE', 'KeyF']);
  });

  it('다른 칸이 쓰던 키를 고르면 두 칸의 키를 맞바꾼다', () => {
    const other = rebind(DEFAULT_KEYS, 'attack', 0, 'KeyV');
    expect(other.keys).toEqual({ ...DEFAULT_KEYS, attack: ['KeyV', null], swap: ['KeyX', null] });
    expect(other.from).toBe('swap');
    const both = rebind(DEFAULT_KEYS, 'attack', 1, 'KeyJ').keys;
    expect(both.attack).toEqual(['KeyX', 'KeyJ']);
    expect(rebind(both, 'attack', 0, 'KeyJ').keys.attack).toEqual(['KeyJ', 'KeyX']);
    expect(rebind(DEFAULT_KEYS, 'attack', 0, 'KeyX').keys).toEqual(DEFAULT_KEYS);
    // Shift는 왼쪽과 오른쪽이 한 키다
    expect(rebind(DEFAULT_KEYS, 'jump', 0, 'ShiftRight').keys).toMatchObject({ jump: ['ShiftLeft', null], dash: ['Space', null] });
    expect(actionOf(DEFAULT_KEYS, 'ShiftRight')).toBe('dash');
  });

  it('빈 칸에 다른 동작의 키를 넣으면 그 키가 옮겨 오고, 하나뿐인 키면 바꾸지 않는다', () => {
    const two = rebind(DEFAULT_KEYS, 'swap', 1, 'KeyK').keys;
    const { keys } = rebind(two, 'interact', 1, 'KeyK');
    expect(keys).toMatchObject({ interact: ['KeyE', 'KeyK'], swap: ['KeyV', null] });
    const refused = rebind(keys, 'swap', 1, 'KeyV');
    expect(refused.keys.swap).toEqual([null, 'KeyV']);
    expect(rebind(DEFAULT_KEYS, 'attack', 1, 'KeyE')).toEqual({ keys: DEFAULT_KEYS, from: 'interact', changed: false });
  });

  it('칸을 비울 수 있고, 하나뿐인 키는 비우지 않는다', () => {
    const two = rebind(DEFAULT_KEYS, 'jump', 1, 'KeyZ').keys;
    expect(clearKey(two, 'jump', 0)?.jump).toEqual([null, 'KeyZ']);
    expect(clearKey(DEFAULT_KEYS, 'interact', 0)).toBeNull();
    expect(clearKey(DEFAULT_KEYS, 'interact', 1)).toEqual(DEFAULT_KEYS);
  });

  it('아무렇게나 여러 번 바꿔도 키가 없는 동작이나 두 동작에 묶인 키가 생기지 않는다', () => {
    const pool = ['KeyA', 'KeyJ', 'KeyE', 'Space', 'ShiftRight', 'ArrowLeft', 'KeyF', 'Digit1'];
    let keys = DEFAULT_KEYS;
    for (let i = 0; i < 400; i += 1) {
      const { action } = GAME_ACTIONS[(i * 5) % GAME_ACTIONS.length];
      const slot = (i >> 2) % 2 === 0 ? 0 : 1;
      keys = i % 7 === 0 ? (clearKey(keys, action, slot) ?? keys) : rebind(keys, action, slot, pool[(i * 3 + (i >> 3)) % pool.length]).keys;
      const all = GAME_ACTIONS.flatMap((each) => keysOf(keys, each.action));
      expect(new Set(all).size).toBe(all.length);
      for (const each of GAME_ACTIONS) expect(keysOf(keys, each.action).length, each.action).toBeGreaterThan(0);
      expect(parseKeys(JSON.parse(JSON.stringify(keys)))).toEqual(keys);
    }
  });

  it('지도, 일시정지, 대사 넘기기, 브라우저가 쓰는 키는 고를 수 없다', () => {
    for (const code of ['KeyM', 'Escape', 'Enter', 'Tab', 'ControlLeft', 'AltLeft', 'MetaLeft', 'F5']) expect(assignable(code), code).toBe(false);
  });

  it('고를 수 있는 키는 모두 키 그림으로 그릴 수 있다', () => {
    const codes = [
      ...[...'ABCDEFGHIJKLNOPQRSTUVWXYZ'].map((letter) => `Key${letter}`),
      ...[...'0123456789'].map((digit) => `Digit${digit}`),
      ...['Space', 'ShiftLeft', 'ShiftRight', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Semicolon', 'Comma', 'Period', 'Slash'],
    ];
    for (const code of codes) {
      expect(assignable(code), code).toBe(true);
      expect(drawable(capLabel(code)), code).toBe(true);
    }
  });

  it('Space는 점프와 대사 넘기기를 함께 누르고, 다른 동작에 묶으면 대사는 Enter로만 넘긴다', () => {
    expect(actionsOf('Space', DEFAULT_KEYS)).toEqual(['jump', 'nextLine']);
    const { keys } = rebind(DEFAULT_KEYS, 'attack', 0, 'Space');
    expect(actionsOf('Space', keys)).toEqual(['attack']);
    expect(actionsOf('Enter', keys)).toEqual(['nextLine']);
    expect(actionsOf('ArrowLeft', DEFAULT_KEYS)).toEqual([]);
    expect(actionOf(DEFAULT_KEYS, 'ArrowLeft')).toBe('left');
  });

  it('처음 키는 동작마다 하나뿐이고, 화살표, Space, Shift와 X, C, V, E다(2026-12-16 플레이테스트)', () => {
    const names = Object.fromEntries(GAME_ACTIONS.map(({ action }) => [action, keyNames(DEFAULT_KEYS, action)]));
    expect(names).toEqual({ left: ['←'], right: ['→'], jump: ['Space'], attack: ['X'], bite: ['C'], dash: ['Shift'], swap: ['V'], interact: ['E'] });
    expect(actionsOf('KeyC', DEFAULT_KEYS)).toEqual(['bite']);
    for (const code of ['KeyA', 'KeyD', 'KeyJ', 'KeyK', 'KeyZ']) expect(actionOf(DEFAULT_KEYS, code), code).toBeNull();
  });

  it('주소의 layout으로 비교용 배치를 열고, 모르는 이름이면 쓰지 않는다', () => {
    expect(trialKeys('?layout=asd')).toMatchObject({ attack: ['KeyD', null], bite: ['KeyS', null], swap: ['KeyA', null], jump: ['Space', null], dash: ['ShiftLeft', null] });
    expect(trialKeys('?layout=wasd')).toMatchObject({ left: ['KeyA', null], right: ['KeyD', null], attack: ['KeyJ', null] });
    for (const search of ['', '?layout=', '?layout=toString', '?debug=1']) expect(trialKeys(search), search).toBeNull();
    // 저장해 둔 키를 읽을 때의 검사(빠진 동작, 겹친 키)를 그대로 지난다
    for (const [name, keys] of Object.entries(TRIAL_KEYS)) expect(parseKeys(JSON.parse(JSON.stringify(keys))), name).toEqual(keys);
  });

  it('비교용 배치로 열어 소리를 바꿔도 저장된 키는 그대로고, 키를 바꾸면 그 키를 저장한다', async () => {
    const mine = rebind(DEFAULT_KEYS, 'attack', 0, 'KeyF').keys;
    const store = new Map([['tory-settings', serializeSettings({ ...DEFAULT_SETTINGS, keys: mine })]]);
    const stored = (): ReturnType<typeof parseSettings> => parseSettings(store.get('tory-settings') ?? null);
    vi.stubGlobal('localStorage', { getItem: (name: string) => store.get(name) ?? null, setItem: (name: string, text: string) => store.set(name, text) });
    vi.stubGlobal('location', { search: '?layout=asd' });
    vi.resetModules();
    try {
      const { changeSettings, userSettings } = await import('../src/config/userSettings');
      expect(userSettings().keys.attack).toEqual(['KeyD', null]);
      changeSettings({ music: 40 });
      expect(userSettings().keys.attack).toEqual(['KeyD', null]);
      expect(stored()).toEqual({ ...DEFAULT_SETTINGS, music: 40, keys: mine });
      changeSettings({ keys: rebind(userSettings().keys, 'attack', 0, 'KeyG').keys });
      expect(stored().keys.attack).toEqual(['KeyG', null]);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});

describe('저장된 설정', () => {
  it('없거나 깨졌으면 처음의 값이고, 크기는 0~100으로 자른다', () => {
    for (const text of [null, '', '{', '3', 'null']) expect(parseSettings(text)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"master":250,"music":-4,"effects":"x"}')).toEqual({ master: 100, music: 0, effects: 100, keys: DEFAULT_KEYS });
    expect(parseSettings(JSON.stringify({ ...DEFAULT_SETTINGS, keys: { ...DEFAULT_KEYS, jump: ['Escape'] } })).keys).toEqual(DEFAULT_KEYS);
  });

  it('바꾼 키는 저장했다 읽어도 그대로다', () => {
    const { keys } = rebind(DEFAULT_KEYS, 'left', 0, 'KeyA');
    expect(parseSettings(serializeSettings({ ...DEFAULT_SETTINGS, keys })).keys).toEqual(keys);
  });

  it('조작법을 하나로 정한 2026-12-16 오후 전에 저장된 키는 버리고 새 처음 키로 시작한다. 소리 크기는 지킨다', () => {
    // 그때의 처음 키. C가 점프, Z가 대시라 그대로 두면 깨물기 키를 누를 때 점프한다
    const old = { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], jump: ['KeyC', 'Space'], attack: ['KeyF', 'KeyJ'], dash: ['KeyZ', 'ShiftLeft'], swap: ['KeyV', 'KeyK'], interact: ['KeyE', null] };
    for (const version of [undefined, 2]) {
      expect(parseSettings(JSON.stringify({ version, master: 40, music: 100, effects: 100, keys: old })), `${version}`).toEqual({ ...DEFAULT_SETTINGS, master: 40 });
    }
  });

  it('처음 값이면 튜닝 값 그대로이고, 0%면 그 묶음이 나지 않는다', () => {
    const { sound } = DEFAULTS;
    expect(withUserVolume(sound, DEFAULT_SETTINGS)).toEqual(sound);
    expect(withUserVolume(sound, { ...DEFAULT_SETTINGS, music: 0 })).toEqual({ ...sound, musicVolume: 0 });
    expect(withUserVolume(sound, { ...DEFAULT_SETTINGS, effects: 0 })).toMatchObject({ hitVolume: 0, moveVolume: 0, musicVolume: sound.musicVolume });
    expect(withUserVolume(sound, { ...DEFAULT_SETTINGS, master: 50 }).volume).toBeCloseTo(sound.volume / 4);
  });
});

describe('입력이 없으면 첫 화면으로(전시용 주소)', () => {
  it('주소에 expo가 있을 때만 켜지고, 값은 분이다', () => {
    expect(idleSeconds('')).toBeNull();
    expect(idleSeconds('?expo=0')).toBeNull();
    expect(idleSeconds('?expo')).toBe(120);
    expect(idleSeconds('?expo=abc')).toBe(120);
    expect(idleSeconds('?expo=3&debug=1')).toBe(180);
    expect(idleSeconds('?expo=0.01')).toBe(30);
  });

  it('돌아가기 15초 전부터 남은 시간을 띄운다', () => {
    expect(secondsLeft(100, 120)).toBeNull();
    expect(secondsLeft(105, 120)).toBe(15);
    expect(secondsLeft(119.2, 120)).toBe(1);
    expect(secondsLeft(130, 120)).toBe(0);
  });
});
