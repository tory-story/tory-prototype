import { hintCode, KEY_SLOTS, keyName, keyNames } from '../config/keys';
import type { GameAction } from '../config/keys';
import type { Scheme } from '../config/presets';
import { userSettings } from '../config/userSettings';
import { element } from './dom';

/** 키와 동작 한 줄 */
type KeyRow = readonly [key: string, label: string];

export interface SchemeGuide {
  title: string;
  summary: string;
  /** 설정 화면에서 바꾼 키를 따르도록 부를 때마다 만든다. bite는 독니를 집었는지다. 집기 전에는 깨물기 키를 넣지 않는다(대시와 같다) */
  keys: (bite: boolean) => readonly KeyRow[];
}

/** 그 동작의 키를 "X 또는 J"처럼 적는다 */
const either = (action: GameAction): string => keyNames(userSettings().keys, action).join(' 또는 ');

export const SCHEME_GUIDES: Record<Scheme, SchemeGuide> = {
  A: {
    title: '마우스로 움직이기',
    summary: '꼬리 끝이 마우스 커서를 따라옵니다.',
    keys: () => [
      ['마우스', '꼬리 움직이기'],
      ['왼쪽 클릭 누르기', '잡기, 가지에 걸기'],
      ['빠르게 휘두르기', '물건 치기'],
    ],
  },
  B: {
    title: '키로 움직이기',
    summary: '꼬리가 저절로 움직입니다.',
    // K와 Z(꼬리로 걸어당기기)는 아직 동작이 없어서 안내에서 뺐다. 움직임 3단계에서 만들면 다시 넣는다(PLAN 8절, 10절).
    // 예전 안내의 "가지에 걸기"는 기획서에 없는 동작이라 다시 넣지 않는다(PLAN 3.2).
    keys: (bite) => [
      // 두 번 눌러 이어서 내려찍던 2타는 2026-12-15에 개발 담당이 없앴다
      [either('attack'), '꼬리로 치기'],
      ...(bite ? [[either('bite'), '깨물기'] as const] : []),
    ],
  },
};

/** 움직이는 키. 왼쪽과 오른쪽을 짝지어 "← / →"처럼 적고, 보조 칸도 채웠으면 "← / → 또는 A / D"처럼 잇는다. 한쪽만 빈 칸이 있으면 왼쪽과 오른쪽을 따로 적는다. */
function moveNames(): string {
  const { left, right } = userSettings().keys;
  const pairs: string[] = [];
  for (const { slot } of KEY_SLOTS) {
    const [back, forward] = [left[slot], right[slot]];
    if ((back === null) !== (forward === null)) return `${either('left')} / ${either('right')}`;
    if (back && forward) pairs.push(`${keyName(back)} / ${keyName(forward)}`);
  }
  return pairs.join(' 또는 ');
}

/**
 * 두 방식에 같은 키. 도움말(F3)의 맨 위에 나온다. 설정 화면에서 바꾼 키를 따른다.
 * dash가 꺼져 있으면(첫 회귀 전) 대시 키는 넣지 않는다(PLAN 2.5, 10절 묶음 타). Shift를 다섯 번 연달아 누르면 윈도우의 고정 키 창이
 * 뜰 수 있다(PLAN 12절). 점프에 대시를 붙이는 것은 순서를 가리지 않지만, 뜬 동안 아무 때나 눌러도 되는 점프 먼저를 적는다
 * (tori/motion.ts, known-issues 155번).
 */
export function commonKeys(dash: boolean): readonly KeyRow[] {
  const { keys } = userSettings();
  const dashKeys: readonly KeyRow[] = [
    [either('dash'), '대시'],
    [`점프하며 ${keyName(hintCode(keys, 'dash', 0))}`, '대시 점프'],
  ];
  const spaceTalks = !Object.entries(keys).some(([action, codes]) => action !== 'jump' && codes.includes('Space'));
  return [
    [moveNames(), '이동'],
    [either('jump'), '점프'],
    ...(dash ? dashKeys : []),
    // 대사는 Space와 Enter로 넘기고 Esc로 건너뛴다. E로는 말만 건다(2026-12-14 팀 회의, PLAN 8절)
    [either('interact'), '말 걸기'],
    [spaceTalks ? 'Space 또는 Enter' : 'Enter', '대사 넘기기'],
    ['대화 중 Esc', '대사 건너뛰기'],
    // 길에서 집은 무기는 모두 지니고, 바꾸기 키로 다음 무기를 든다(2026-12-15 팀 회의). 보스전에는 고른 하나만 들고 들어간다
    [`무기 앞에서 ${either('interact')}`, '무기 달기'],
    [either('swap'), '무기 바꾸기'],
    // 싸움에서 쓰러질 공격이 닿기 직전에 세상이 멈추면 잔상을 고른다(sim/recall.ts)
    [`쓰러지기 직전 ${moveNames()}`, '잔상 고르기'],
    [`쓰러지기 직전 ${either('interact')}`, '시간 돌리기'],
  ];
}

/** 플레이를 망칠 수 있는 디버그 키(PLAN 7.10). 디버그 키를 끄면 도움말에서도 뺀다. */
const DEBUG_KEYS: readonly KeyRow[] = [
  ['Q 1초 누르기', '꼬리 자르기'],
  ['4, 5', '방 이동'],
  ['R', '처음부터'],
];

/** 화면을 다루는 키. 도움말에만 나온다. */
const SCREEN_KEYS: readonly KeyRow[] = [
  // 지도는 디버그 키가 꺼져 있어도 연다(PLAN 2.10). 디버그 키가 켜져 있으면 모든 그림과 충돌 선을 보이고 누른 자리로 옮기는 전체 맵 보기다
  ['M', '지도'],
  ['Esc', '일시정지'],
  ['F1', '물리 디버그'],
  ['F2', '튜닝 패널'],
  ['F3', '도움말'],
];

/** 도움말의 "화면" 칸. debug가 꺼져 있으면 디버그 키는 넣지 않는다. */
export function systemKeys(debug: boolean): readonly KeyRow[] {
  return debug ? [...DEBUG_KEYS, ...SCREEN_KEYS] : SCREEN_KEYS;
}

export function keyList(rows: readonly KeyRow[]): HTMLElement {
  const list = element('div', 'key-list');
  for (const [key, label] of rows) {
    const line = element('p', 'key-row');
    // 쉼표로 나뉜 구절은 좁은 화면에서도 한 줄로 둔다("가지에 / 걸기"처럼 구절 중간에서 꺾이지 않게)
    const parts = label.split(', ').map((part) => element('span', 'nw', part));
    const text = element('span', '');
    parts.forEach((part, i) => text.append(...(i === 0 ? [part] : [', ', part])));
    line.append(element('kbd', '', key), text);
    list.append(line);
  }
  return list;
}
