import { describe, expect, it } from 'vitest';
import { GI_PATH, GI_SECTION } from '../src/rooms/giSection';
import { surfacesAt } from '../src/rooms/mapSheet';
import { beatsAlong, emptyStretches } from '../src/rooms/pace';

// 필수 길의 빈 걸음. 새 계획 4절 7번에서 "한 화면마다 할 일 하나"라는 밀도 규칙을 버렸다. 이 테스트는 길이 땅 위를 지나는지만 확인하고,
// 할 일 사이의 간격은 표로 찍기만 한다. 간격이 길다고 실패시키지 않는다(쉬는 자리를 둔다).

/** 한 화면의 폭(m). 표에 찍을 빈 걸음의 기준일 뿐이다. */
const SCREEN = 12.8;
/** 길의 점이 땅 윗면에서 떨어져도 되는 거리(m). 비탈에서 꺾은선의 점을 그림의 땅 선에 대강 맞춰 적었다. */
const ON_GROUND = 0.25;

describe('필수 길', () => {
  it('길은 #1에서 시작해 장면 번호가 줄지 않고 #10에서 끝난다', () => {
    expect(GI_PATH[0].scene).toBe(1);
    expect(GI_PATH[GI_PATH.length - 1].scene).toBe(10);
    GI_PATH.slice(1).forEach((point, i) => expect(point.scene).toBeGreaterThanOrEqual(GI_PATH[i].scene));
  });

  it('길의 점은 모두 땅 위에 있다', () => {
    const off = GI_PATH.filter(({ x, y }) => !surfacesAt(GI_SECTION.terrain, x).some((top) => Math.abs(top - y) <= ON_GROUND));
    expect(off.map(({ x, y, scene }) => `#${scene} (${x.toFixed(2)}, ${y.toFixed(2)})`)).toEqual([]);
  });

  it('장면마다 할 일과 빈 걸음을 찍는다(간격이 길어도 실패하지 않는다)', () => {
    const beats = beatsAlong(GI_SECTION, GI_PATH);
    const gaps = emptyStretches(GI_SECTION, GI_PATH, SCREEN);
    const lines = gaps.map(({ from, to, length }) => `#${from.scene} ${from.kind}(${from.id}) → #${to.scene} ${to.kind}(${to.id}): ${length.toFixed(1)}m`);
    console.log(`할 일 ${beats.length}개, 한 화면보다 긴 빈 걸음 ${gaps.length}곳\n${lines.join('\n')}`);
    expect(beats.length).toBeGreaterThan(2);
  });
});
