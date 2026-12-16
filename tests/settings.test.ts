import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/config/defaults';
import { actionOf, assignable, clearKey, DEFAULT_KEYS, GAME_ACTIONS, keyNames, keysOf, parseKeys, rebind } from '../src/config/keys';
import type { GameAction, KeyBindings } from '../src/config/keys';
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
    const other = rebind(DEFAULT_KEYS, 'attack', 0, 'KeyA');
    expect(other.keys).toEqual({ ...DEFAULT_KEYS, attack: ['KeyA', null], swap: ['KeyD', null] });
    expect(other.from).toBe('swap');
    const both = rebind(DEFAULT_KEYS, 'attack', 1, 'KeyJ').keys;
    expect(both.attack).toEqual(['KeyD', 'KeyJ']);
    expect(rebind(both, 'attack', 0, 'KeyJ').keys.attack).toEqual(['KeyJ', 'KeyD']);
    expect(rebind(DEFAULT_KEYS, 'attack', 0, 'KeyD').keys).toEqual(DEFAULT_KEYS);
    // Shift는 왼쪽과 오른쪽이 한 키다
    expect(rebind(DEFAULT_KEYS, 'jump', 0, 'ShiftRight').keys).toMatchObject({ jump: ['ShiftLeft', null], dash: ['Space', null] });
    expect(actionOf(DEFAULT_KEYS, 'ShiftRight')).toBe('dash');
  });

  it('빈 칸에 다른 동작의 키를 넣으면 그 키가 옮겨 오고, 하나뿐인 키면 바꾸지 않는다', () => {
    const two = rebind(DEFAULT_KEYS, 'swap', 1, 'KeyK').keys;
    const { keys } = rebind(two, 'interact', 1, 'KeyK');
    expect(keys).toMatchObject({ interact: ['KeyE', 'KeyK'], swap: ['KeyA', null] });
    const refused = rebind(keys, 'swap', 1, 'KeyA');
    expect(refused.keys.swap).toEqual([null, 'KeyA']);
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

  it('처음 키는 동작마다 하나뿐이고, 화살표, Space, Shift와 D, S, A, E다(2026-12-16 밤 개발 담당)', () => {
    const names = Object.fromEntries(GAME_ACTIONS.map(({ action }) => [action, keyNames(DEFAULT_KEYS, action)]));
    expect(names).toEqual({ left: ['←'], right: ['→'], jump: ['Space'], attack: ['D'], bite: ['S'], dash: ['Shift'], swap: ['A'], interact: ['E'] });
    expect(actionsOf('KeyS', DEFAULT_KEYS)).toEqual(['bite']);
    for (const code of ['KeyX', 'KeyC', 'KeyV', 'KeyJ', 'KeyK', 'KeyZ']) expect(actionOf(DEFAULT_KEYS, code), code).toBeNull();
  });

  it('미리 만들어 둔 배치는 하나지만, 설정 화면에서 다섯 칸을 위에서부터 바꾸면 왼손으로 움직이고 오른손으로 치는 배치가 된다', () => {
    const steps: readonly (readonly [GameAction, string])[] = [['left', 'KeyA'], ['right', 'KeyD'], ['attack', 'KeyJ'], ['bite', 'KeyK'], ['swap', 'KeyL']];
    let keys = DEFAULT_KEYS;
    for (const [action, code] of steps) {
      const step = rebind(keys, action, 0, code);
      expect(step.changed, action).toBe(true);
      keys = step.keys;
    }
    expect(keys).toEqual({ ...DEFAULT_KEYS, left: ['KeyA', null], right: ['KeyD', null], attack: ['KeyJ', null], bite: ['KeyK', null], swap: ['KeyL', null] });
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

  it('처음 키가 X, C, V였을 때 저장한 키는 그 셋만 새 처음 키로 옮기고, 직접 바꾼 키는 지킨다', () => {
    const low: KeyBindings = { ...DEFAULT_KEYS, attack: ['KeyX', null], bite: ['KeyC', null], swap: ['KeyV', null] };
    const read = (keys: KeyBindings): KeyBindings => parseSettings(JSON.stringify({ ...DEFAULT_SETTINGS, version: 3, keys })).keys;
    expect(read(low)).toEqual(DEFAULT_KEYS);
    expect(read({ ...low, jump: ['Space', 'KeyW'] })).toEqual({ ...DEFAULT_KEYS, jump: ['Space', 'KeyW'] });
    // 셋 가운데 하나를 바꿨거나 새 키를 다른 동작에 쓰고 있으면 그 사람의 배치를 그대로 둔다
    const picked: KeyBindings = { ...low, attack: ['KeyF', null] };
    const walking: KeyBindings = { ...low, left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'] };
    for (const mine of [picked, walking]) expect(read(mine)).toEqual(mine);
    // 바꾼 뒤에 직접 고른 X, C, V는 옮기지 않는다
    expect(parseSettings(serializeSettings({ ...DEFAULT_SETTINGS, keys: low })).keys).toEqual(low);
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
