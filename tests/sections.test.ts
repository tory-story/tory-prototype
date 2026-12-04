import { describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS } from '../src/config/defaults';
import { hitSegments } from '../src/sim/strike';
import { firstLinkOf, linkCount, linksInSection, sectionOfLink } from '../src/tori/sections';

// 꼬리 구간은 디자인 담당의 걷기 프레임에 있는 가시 셋에 맞춘다(2026-12-04, src/tori/sections.ts).
describe('꼬리 구간', () => {
  it('기본값은 밑동 2마디 뒤로 2, 2, 4마디 구간 셋이고 꼬리 전체는 10마디(0.83m)다', () => {
    const { tail } = DEFAULTS;
    expect([1, 2, 3].map((section) => linksInSection(tail, section))).toEqual([2, 2, 4]);
    expect(linkCount(tail, tail.sections)).toBe(10);
    expect(linkCount(tail, tail.sections) * tail.linkLength).toBeCloseTo(0.83, 3);
  });

  it('자를 때마다 맨 끝 구간부터 떨어져 10, 6, 4, 2마디가 남는다', () => {
    expect([3, 2, 1, 0].map((left) => linkCount(DEFAULTS.tail, left))).toEqual([10, 6, 4, 2]);
  });

  it('마디마다의 구간 번호와 구간의 첫 마디가 맞물린다', () => {
    const { tail } = DEFAULTS;
    expect(Array.from({ length: 10 }, (_, i) => sectionOfLink(tail, i))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 3, 3]);
    expect([0, 1, 2, 3, 4].map((section) => firstLinkOf(tail, section))).toEqual([0, 2, 4, 6, 10]);
  });

  it('끝 구간의 마디 수를 다른 구간과 같게 두면 예전처럼 고르게 나뉜다', () => {
    const { tail } = cloneConfig(DEFAULTS);
    tail.sections = 4;
    tail.tipSectionLinks = tail.linksPerSection;
    expect([4, 3, 2, 1, 0].map((left) => linkCount(tail, left))).toEqual([10, 8, 6, 4, 2]);
  });
});

describe('타격 판정에 쓰는 꼬리 길이의 하한', () => {
  const straight = (links: number) => Array.from({ length: links + 1 }, (_, i) => ({ x: -0.083 * i, y: 0 }));

  it('꼬리가 하한보다 짧으면 맨 끝 마디만 그 방향으로 모자란 만큼 늘인다', () => {
    const segments = hitSegments(straight(2), [0.05, 0.04], 0.083, 0.664);
    expect(segments).toHaveLength(2);
    expect(segments[0].to).toEqual({ x: -0.083, y: 0 });
    expect(segments[1].from.x).toBeCloseTo(-0.083, 6);
    expect(segments[1].to.x).toBeCloseTo(-0.664, 6);
    expect(segments[1].radius).toBe(0.04);
  });

  it('꼬리가 하한보다 길거나 하한이 0이면 그대로 둔다', () => {
    expect(hitSegments(straight(10), Array(10).fill(0.03), 0.083, 0.664)[9].to.x).toBeCloseTo(-0.83, 6);
    expect(hitSegments(straight(2), [0.05, 0.04], 0.083, 0)[1].to.x).toBeCloseTo(-0.166, 6);
  });
});
