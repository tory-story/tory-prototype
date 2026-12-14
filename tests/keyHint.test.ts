import { describe, expect, it } from 'vitest';
import { attackLabel } from '../src/view/hintView';
import { keyWidth } from '../src/view/keyCap';

describe('공격 키 그림', () => {
  it('A/D로 움직이면 J를, 방향키로 움직이면 X를 그린다(2026-12-15, PLAN 10절 8단계)', () => {
    expect(attackLabel('letters')).toBe('J');
    expect(attackLabel('arrows')).toBe('X');
  });

  it('X도 J처럼 글자 하나짜리 정사각 키로 그린다', () => {
    expect(keyWidth('X')).toBe(keyWidth('J'));
  });
});
