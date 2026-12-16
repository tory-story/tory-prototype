import { describe, expect, it } from 'vitest';
import { clearKey, DEFAULT_KEYS, rebind } from '../src/config/keys';
import { hintRows } from '../src/view/hintView';
import { keyWidth } from '../src/view/keyCap';

describe('조작 안내의 키 그림', () => {
  it('처음 키는 하나씩이라 움직이기 전이든 뒤든 한 줄만 그린다', () => {
    for (const slot of [null, 0, 1] as const) {
      expect(hintRows(['move'], slot, DEFAULT_KEYS)).toEqual([['right']]);
      expect(hintRows(['jump', 'dash'], slot, DEFAULT_KEYS)).toEqual([['SPACE', 'SHIFT']]);
      expect(hintRows(['attack'], slot, DEFAULT_KEYS)).toEqual([['D']]);
      expect(hintRows(['bite'], slot, DEFAULT_KEYS)).toEqual([['S']]);
      expect(hintRows(['swap'], slot, DEFAULT_KEYS)).toEqual([['A']]);
      expect(hintRows(['interact'], slot, DEFAULT_KEYS)).toEqual([['E']]);
    }
  });

  it('설정 화면에서 보조 칸을 채우면 움직이는 손의 키를 그리고, 아직 움직이지 않았으면 두 칸의 키를 함께 그린다', () => {
    const walk = rebind(DEFAULT_KEYS, 'right', 1, 'KeyL').keys;
    expect(hintRows(['move'], null, walk)).toEqual([['right'], ['L']]);
    const { keys } = rebind(rebind(walk, 'attack', 1, 'KeyJ').keys, 'attack', 0, 'KeyF');
    expect(hintRows(['attack'], 0, keys)).toEqual([['F']]);
    expect(hintRows(['attack'], 1, keys)).toEqual([['J']]);
    // 그 손의 칸이 비었으면 다른 칸의 키를 그린다
    expect(hintRows(['attack'], 1, clearKey(keys, 'attack', 1) ?? keys)).toEqual([['F']]);
  });

  it('처음 키의 글자는 모두 글자 하나짜리 정사각 키로 그린다', () => {
    for (const letter of ['D', 'S', 'A', 'E'] as const) expect(keyWidth(letter), letter).toBe(keyWidth('J'));
  });
});
