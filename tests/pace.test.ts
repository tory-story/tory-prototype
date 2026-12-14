import { describe, expect, it } from 'vitest';
import { GI_PATH, GI_SECTION } from '../src/rooms/giSection';
import { beatsAlong, emptyStretches } from '../src/rooms/pace';

// 필수 길의 빈 걸음(PLAN 2.10의 숫자 규칙). 한 화면(12.8m, 걸어서 약 3초)마다 할 일이 하나 있는 것이 목표다.

/** 한 화면의 폭(m) */
const SCREEN = 12.8;

/**
 * 묶음 레에서 다시 놓은 장면. 이 장면 안의 빈 걸음은 한 화면을 넘지 않아야 한다. 다시 놓지 않은 장면은 표만 찍는다.
 * #6(세로 통로)은 쉬어 가는 자리라(2.10의 방마다 맡는 장치) 오르기가 할 일이다.
 */
const RELAID = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

describe('필수 길의 빈 걸음', () => {
  it('길은 #1에서 시작해 장면 번호가 줄지 않고 #10에서 끝난다', () => {
    expect(GI_PATH[0].scene).toBe(1);
    expect(GI_PATH[GI_PATH.length - 1].scene).toBe(10);
    GI_PATH.slice(1).forEach((point, i) => expect(point.scene).toBeGreaterThanOrEqual(GI_PATH[i].scene));
  });

  it('장면마다 할 일과 빈 걸음을 찍고, 다시 놓은 장면에는 한 화면보다 긴 빈 걸음이 없다', () => {
    const beats = beatsAlong(GI_SECTION, GI_PATH);
    const gaps = emptyStretches(GI_SECTION, GI_PATH, SCREEN);
    const lines = gaps.map(({ from, to, length }) => `#${from.scene} ${from.kind}(${from.id}) → #${to.scene} ${to.kind}(${to.id}): ${length.toFixed(1)}m`);
    console.log(`할 일 ${beats.length}개, 한 화면보다 긴 빈 걸음 ${gaps.length}곳\n${lines.join('\n')}`);
    const bad = gaps.filter(({ from, to }) => RELAID.has(from.scene) && RELAID.has(to.scene));
    expect(bad.map(({ from, to, length }) => `#${from.scene}~#${to.scene} ${length.toFixed(1)}m`)).toEqual([]);
  });
});
