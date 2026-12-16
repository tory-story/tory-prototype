import { describe, expect, it } from 'vitest';
import { clearKey, DEFAULT_KEYS, rebind } from '../src/config/keys';
import { hintRows } from '../src/view/hintView';
import { keyWidth } from '../src/view/keyCap';

describe('조작 안내의 키 그림', () => {
  it('화살표로 움직이면 X, C, Z를, A/D로 움직이면 J, SPACE, SHIFT를 그린다', () => {
    expect(hintRows(['attack'], 0, DEFAULT_KEYS)).toEqual([['X']]);
    expect(hintRows(['attack'], 1, DEFAULT_KEYS)).toEqual([['J']]);
    expect(hintRows(['move'], 0, DEFAULT_KEYS)).toEqual([['right']]);
    expect(hintRows(['jump', 'dash'], 0, DEFAULT_KEYS)).toEqual([['C', 'Z']]);
    expect(hintRows(['jump', 'dash'], 1, DEFAULT_KEYS)).toEqual([['SPACE', 'SHIFT']]);
  });

  it('아직 움직이지 않았으면 두 손의 키를 함께 그리고, 키가 하나뿐이면 한 줄만 그린다', () => {
    expect(hintRows(['move'], null, DEFAULT_KEYS)).toEqual([['right'], ['D']]);
    expect(hintRows(['interact'], null, DEFAULT_KEYS)).toEqual([['E']]);
  });

  it('설정 화면에서 바꾼 키를 그리고, 그 손의 칸이 비었으면 다른 칸의 키를 그린다', () => {
    const { keys } = rebind(DEFAULT_KEYS, 'attack', 0, 'KeyF');
    expect(hintRows(['attack'], 0, keys)).toEqual([['F']]);
    expect(hintRows(['attack'], 1, keys)).toEqual([['J']]);
    expect(hintRows(['attack'], 1, clearKey(keys, 'attack', 1) ?? keys)).toEqual([['F']]);
  });

  it('X도 J처럼 글자 하나짜리 정사각 키로 그린다', () => {
    expect(keyWidth('X')).toBe(keyWidth('J'));
  });
});
