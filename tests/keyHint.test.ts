import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS, rebind } from '../src/config/keys';
import { hintLabel } from '../src/view/hintView';
import { keyWidth } from '../src/view/keyCap';

describe('공격 키 그림', () => {
  it('A/D로 움직이면 J를, 방향키로 움직이면 X를 그린다(2026-12-15, PLAN 10절 8단계)', () => {
    expect(hintLabel('attack', 'letters', DEFAULT_KEYS)).toBe('J');
    expect(hintLabel('attack', 'arrows', DEFAULT_KEYS)).toBe('X');
    expect(hintLabel('move', 'arrows', DEFAULT_KEYS)).toBe('right');
    expect(hintLabel('dash', 'arrows', DEFAULT_KEYS)).toBe('SHIFT');
  });

  it('설정 화면에서 바꾼 키를 그린다', () => {
    const { keys } = rebind(DEFAULT_KEYS, 'attack', 'KeyF');
    expect(hintLabel('attack', 'letters', keys)).toBe('F');
    expect(hintLabel('attack', 'arrows', keys)).toBe('F');
  });

  it('X도 J처럼 글자 하나짜리 정사각 키로 그린다', () => {
    expect(keyWidth('X')).toBe(keyWidth('J'));
  });
});
