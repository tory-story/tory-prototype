import type { GameConfig } from '../config/defaults';

/**
 * 꼬리 구간과 마디 번호의 계산(PLAN 7.3). 마디는 밑동부터 0번이다. 밑동(구간 0)은 자를 수 없고,
 * 그 뒤로 1번부터 tail.sections번 구간이 붙으며 맨 끝 구간부터 잘린다.
 *
 * 2026-12-04에 구간을 디자인 담당의 걷기 프레임에 있는 가시 셋에 맞췄다. 가시는 꼬리의 밑동 쪽 절반에 몰려 있고
 * 말려 올라간 끝에는 없어서, 가시 하나가 구간 하나와 함께 떨어지려면 맨 끝 구간이 길어야 한다.
 * 그래서 맨 끝 구간만 tail.tipSectionLinks 마디이고, 나머지 구간은 tail.linksPerSection 마디다.
 */
type Tail = GameConfig['tail'];

/** section번 구간(밑동 쪽부터 1번)의 마디 수. 없는 구간은 0이다. */
export function linksInSection(tail: Tail, section: number): number {
  if (section < 1 || section > tail.sections) return 0;
  return section === tail.sections ? tail.tipSectionLinks : tail.linksPerSection;
}

/** section번 구간의 첫 마디 번호. 밑동(0)은 0이고, 마지막 구간 다음(sections + 1)은 꼬리 전체의 마디 수다. */
export function firstLinkOf(tail: Tail, section: number): number {
  if (section <= 0) return 0;
  let first = tail.baseLinks;
  for (let s = 1; s < section && s <= tail.sections; s += 1) first += linksInSection(tail, s);
  return first;
}

/** 남은 구간이 sectionsLeft개일 때 꼬리의 마디 수 */
export function linkCount(tail: Tail, sectionsLeft: number): number {
  const kept = Math.max(0, Math.min(sectionsLeft, tail.sections));
  return firstLinkOf(tail, kept + 1);
}

/** i번 마디가 속한 구간. 밑동은 0이다. */
export function sectionOfLink(tail: Tail, i: number): number {
  if (i < tail.baseLinks) return 0;
  for (let s = 1; s <= tail.sections; s += 1) if (i < firstLinkOf(tail, s + 1)) return s;
  return tail.sections;
}
