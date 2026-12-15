import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/config/defaults';
import { actionOf, assignable, DEFAULT_KEYS, GAME_ACTIONS, keyNames, parseKeys, rebind } from '../src/config/keys';
import { DEFAULT_SETTINGS, parseSettings, withUserVolume } from '../src/config/userSettings';
import { idleSeconds, secondsLeft } from '../src/ui/idleReset';
import { actionsOf } from '../src/view/inputReader';
import { capLabel, drawable } from '../src/view/keyCap';

describe('키 바꾸기', () => {
  it('바꾼 동작은 그 키 하나로 하고, 다른 동작은 그대로다', () => {
    const { keys, moved } = rebind(DEFAULT_KEYS, 'attack', 'KeyF');
    expect(keys).toEqual({ ...DEFAULT_KEYS, attack: ['KeyF'] });
    expect(moved).toBeNull();
  });

  it('다른 동작이 쓰던 키를 고르면 그 동작에서 떼고, 남은 키가 없으면 쓰던 키를 넘겨준다', () => {
    const first = rebind(DEFAULT_KEYS, 'attack', 'KeyK');
    expect(first.keys.swap).toEqual(['KeyV']);
    expect(first.moved).toBeNull();
    const second = rebind(DEFAULT_KEYS, 'attack', 'KeyE');
    expect(second.keys).toMatchObject({ attack: ['KeyE'], interact: ['KeyJ', 'KeyX'] });
    expect(second.moved).toBe('interact');
    // Shift는 왼쪽과 오른쪽을 함께 묶는다
    expect(rebind(DEFAULT_KEYS, 'jump', 'ShiftLeft').keys).toMatchObject({ jump: ['ShiftLeft', 'ShiftRight'], dash: ['KeyZ'] });
  });

  it('아무렇게나 여러 번 바꿔도 키가 없는 동작이나 두 동작에 묶인 키가 생기지 않는다', () => {
    const pool = ['KeyA', 'KeyJ', 'KeyE', 'Space', 'ShiftLeft', 'ArrowLeft', 'KeyF', 'Digit1'];
    let keys = DEFAULT_KEYS;
    for (let i = 0; i < 400; i += 1) {
      keys = rebind(keys, GAME_ACTIONS[(i * 5) % GAME_ACTIONS.length].action, pool[(i * 3 + (i >> 3)) % pool.length]).keys;
      const all = GAME_ACTIONS.flatMap(({ action }) => [...keys[action]]);
      expect(new Set(all).size).toBe(all.length);
      for (const { action } of GAME_ACTIONS) expect(keys[action].length, action).toBeGreaterThan(0);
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
    const { keys } = rebind(DEFAULT_KEYS, 'attack', 'Space');
    expect(actionsOf('Space', keys)).toEqual(['attack']);
    expect(actionsOf('Enter', keys)).toEqual(['nextLine']);
    expect(actionsOf('KeyA', DEFAULT_KEYS)).toEqual([]);
    expect(actionOf(DEFAULT_KEYS, 'KeyA')).toBe('left');
    expect(keyNames(DEFAULT_KEYS, 'dash')).toEqual(['Shift', 'Z']);
  });
});

describe('저장된 설정', () => {
  it('없거나 깨졌으면 처음의 값이고, 크기는 0~100으로 자른다', () => {
    for (const text of [null, '', '{', '3', 'null']) expect(parseSettings(text)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"master":250,"music":-4,"effects":"x"}')).toEqual({ master: 100, music: 0, effects: 100, keys: DEFAULT_KEYS });
    expect(parseSettings(JSON.stringify({ ...DEFAULT_SETTINGS, keys: { ...DEFAULT_KEYS, jump: ['Escape'] } })).keys).toEqual(DEFAULT_KEYS);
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
