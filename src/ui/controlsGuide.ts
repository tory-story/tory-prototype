import type { Scheme } from '../config/presets';
import { element } from './dom';

/** 키와 동작 한 줄 */
type KeyRow = readonly [key: string, label: string];

export interface SchemeGuide {
  title: string;
  summary: string;
  keys: readonly KeyRow[];
}

export const SCHEME_GUIDES: Record<Scheme, SchemeGuide> = {
  A: {
    title: '마우스로 움직이기',
    summary: '꼬리 끝이 마우스 커서를 따라옵니다.',
    keys: [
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
    keys: [
      // 두 번 눌러 이어서 내려찍던 2타는 2026-12-15에 개발 담당이 없앴다
      ['J 또는 X', '꼬리로 치기'],
    ],
  },
};

/** 두 방식에 같은 키. 도움말(F3)의 맨 위에 나온다. */
export const COMMON_KEYS: readonly KeyRow[] = [
  ['A / D 또는 ← / →', '이동'],
  ['Space 또는 C', '점프'],
  // 대사는 Space와 Enter로 넘기고 Esc로 건너뛴다. E로는 말만 건다(2026-12-14 팀 회의, PLAN 8절)
  ['E', '말 걸기'],
  ['Space 또는 Enter', '대사 넘기기'],
  ['대화 중 Esc', '대사 건너뛰기'],
  // 길에서 집은 무기는 모두 지니고, K나 V로 다음 무기를 든다(2026-12-15 팀 회의). 보스전에서는 고른 둘 사이에서 바꾼다
  ['무기 앞에서 E', '무기 달기'],
  ['K 또는 V', '무기 바꾸기'],
];

/**
 * 대시가 열린 뒤에만 도움말에 나오는 키(PLAN 2.5, 10절 묶음 타). Shift를 다섯 번 연달아 누르면 윈도우의 고정 키 창이 뜰 수 있어
 * Z를 먼저 적는다(PLAN 12절). 2026-12-14 팀 회의 뒤로 점프한 뒤의 대시는 옆으로만 가는 공중 대시라(dash.airArc, dash.jumpFirstSeconds),
 * 대시 점프는 대시하며 점프하는 한 줄만 적는다(PLAN 2.5, 2.7, known-issues 108번).
 */
const DASH_KEYS: readonly KeyRow[] = [
  ['Z 또는 Shift', '대시'],
  ['대시하며 Space', '대시 점프'],
];

/** 도움말의 첫 칸. dash가 꺼져 있으면(첫 회귀 전) 대시 키는 넣지 않는다. */
export function commonKeys(dash: boolean): readonly KeyRow[] {
  return dash ? [...COMMON_KEYS.slice(0, 2), ...DASH_KEYS, ...COMMON_KEYS.slice(2)] : COMMON_KEYS;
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
