import type { ParamMeta } from './defaults';

/**
 * 첫 전투의 천장 덤불과 애벌레의 값(2026-12-16 연출 담당의 설계 문서). 문서가 "한 파일에 모아 둘 것"이라고 한 처음 값을 그대로 두었고,
 * 문서에 없는 값(떨어지는 빠르기, 크기 같은 것)은 자리값이다. 규칙은 sim/caterpillars.ts에 있다.
 */
export interface CaterpillarConfig {
  /** 싸움이 시작되면 덤불이 천장에서 자라 내려오는 시간(초) */
  growSeconds: number;
  /** 덤불마다 숨었다가 다시 얼굴을 내밀기까지의 시간(초). 이 사이에서 고른다 */
  hideMinSeconds: number;
  hideMaxSeconds: number;
  /** 얼굴을 내밀고 있는 시간(초). 이 사이에서 고른다 */
  peekMinSeconds: number;
  peekMaxSeconds: number;
  /** 내민 애벌레가 들어가지 않고 떨어질 확률(0~1) */
  dropChance: number;
  /** 저절로 떨어지는 애벌레끼리의 사이(초) */
  dropGapSeconds: number;
  /** 저절로 떨어지기 직전 덤불이 흔들리는 시간(초) */
  rustleSeconds: number;
  /** 첫 전투 상대가 내려앉은 뒤 덤불이 세 번 흔들리는 시간(초). 다 흔들리면 얼굴을 내민 애벌레가 떨어진다 */
  quakeSeconds: number;
  /** 바닥에 있는 애벌레의 상한 */
  maxCrawling: number;
  /** 떨어지는 가속(m/s²)과 떨어진 뒤 기기 시작할 때까지의 시간(초) */
  fallAccel: number;
  landSeconds: number;
  /** 기어가는 빠르기. 토리가 걷는 속도의 몫이다 */
  crawlShare: number;
  /** 토리를 지나친 뒤 돌아서는 거리(m) */
  turnAfter: number;
  /** 토리에게 붙는 자리의 길이와 높이(m). 그림은 더듬이와 꼬리 끝까지 0.9m다 */
  length: number;
  height: number;
  /** 불과 독니가 맞는 높이(m). 불은 몸통 높이로 나가므로 그림보다 높게 둔다 */
  hitHeight: number;
  /** 불이 붙은 덤불이 다 타는 시간(초) */
  burnSeconds: number;
}

export interface ClingConfig {
  /** 붙는 자리의 몫. 셋의 합으로 나눈다 */
  eyes: number;
  legs: number;
  body: number;
  /** 독이 깎는 사이(초)와 한 번에 깎는 체력, 한 마리가 깎는 체력의 상한 */
  poisonSeconds: number;
  poisonDamage: number;
  poisonMax: number;
  /** 다리에 붙었을 때 이동 속도의 몫 */
  legSpeed: number;
  /** 털어 낸 뒤 다시 붙지 않는 시간(초) */
  againSeconds: number;
  /** 눈에 붙은 애벌레가 대시하지 않아도 저절로 떨어질 때까지(초). 0이면 털 때까지 붙어 있다 */
  blindSeconds: number;
  /** 눈이 가려진 동안 첫 전투 상대가 몸통 박치기를 새로 시작하지 않을지 */
  blindNoDash: boolean;
  /** 눈을 가리는 큰 그림의 폭(화면 폭의 몫)과 진하기, 털었을 때 걷히는 시간(초) */
  coverWidth: number;
  coverAlpha: number;
  coverSeconds: number;
  /** 붙은 채 이만큼(초) 지나면 배운 뒤라도 대시 키 그림을 다시 띄운다 */
  hintSeconds: number;
}

export interface CaterpillarGroups {
  caterpillar: CaterpillarConfig;
  cling: ClingConfig;
}

export const CATERPILLAR_DEFAULTS: CaterpillarGroups = {
  caterpillar: {
    growSeconds: 0.8, // 연출 담당이 아침에 같은 자리에 놓은 덩굴의 값이다(2026-12-16)
    hideMinSeconds: 2,
    hideMaxSeconds: 5,
    peekMinSeconds: 0.8,
    peekMaxSeconds: 1.5,
    dropChance: 0.2, // 처음 정한 35%에서, 상대가 내려앉을 때도 떨어지게 하며 낮췄다
    dropGapSeconds: 3,
    rustleSeconds: 0.5,
    quakeSeconds: 0.75,
    maxCrawling: 4,
    fallAccel: 18, // 가장 높은 자리(바닥에서 4.8m)에서 0.7초쯤 걸린다
    landSeconds: 0.3,
    crawlShare: 0.4,
    turnAfter: 0.5,
    length: 0.7,
    height: 0.25,
    hitHeight: 0.4,
    burnSeconds: 1.6,
  },
  cling: {
    eyes: 0.4,
    legs: 0.4,
    body: 0.2,
    poisonSeconds: 0.5,
    poisonDamage: 2,
    poisonMax: 8,
    legSpeed: 0.5,
    againSeconds: 1,
    blindSeconds: 1.5, // 자리값. 털 때까지 가리던 때는 상대의 예고가 안 보여 첫 전투가 너무 어려웠다(2026-12-16 개발 담당)
    blindNoDash: true, // 앞이 안 보이는데 가장 빠른 공격이 오면 피할 수가 없다
    coverWidth: 0.6,
    coverAlpha: 0.94,
    coverSeconds: 0.2,
    hintSeconds: 2.5,
  },
};

const prefixed = (group: string, meta: Record<string, ParamMeta>): Record<string, ParamMeta> =>
  Object.fromEntries(Object.entries(meta).map(([key, value]) => [`${group}.${key}`, value]));

/** 튜닝 패널 항목. config/defaults.ts의 PARAM_META에 합친다. */
export const CATERPILLAR_META: Record<string, ParamMeta> = {
  ...prefixed('caterpillar', {
    growSeconds: { label: '덤불이 자라 내려오는 시간 (초)', min: 0, max: 5, step: 0.1 },
    hideMinSeconds: { label: '덤불에 숨어 있는 시간 최소 (초)', min: 0.1, max: 20, step: 0.1 },
    hideMaxSeconds: { label: '덤불에 숨어 있는 시간 최대 (초)', min: 0.1, max: 20, step: 0.1 },
    peekMinSeconds: { label: '얼굴 내미는 시간 최소 (초)', min: 0.1, max: 10, step: 0.1 },
    peekMaxSeconds: { label: '얼굴 내미는 시간 최대 (초)', min: 0.1, max: 10, step: 0.1 },
    dropChance: { label: '내민 애벌레가 떨어질 확률', min: 0, max: 1, step: 0.05 },
    dropGapSeconds: { label: '저절로 떨어지는 사이 (초)', min: 0, max: 20, step: 0.5 },
    rustleSeconds: { label: '떨어지기 전 덤불 흔들림 (초)', min: 0.1, max: 3, step: 0.05 },
    quakeSeconds: { label: '상대가 내려앉은 뒤 흔들림 (초)', min: 0.1, max: 3, step: 0.05 },
    maxCrawling: { label: '바닥의 애벌레 상한 (마리)', min: 0, max: 12, step: 1 },
    fallAccel: { label: '떨어지는 가속 (m/s²)', min: 2, max: 60, step: 1 },
    landSeconds: { label: '떨어진 뒤 기기까지 (초)', min: 0, max: 2, step: 0.05 },
    crawlShare: { label: '기는 속도 (토리 걷기의 몫)', min: 0, max: 1.5, step: 0.05 },
    turnAfter: { label: '토리를 지나쳐 돌아서는 거리 (m)', min: 0, max: 3, step: 0.1 },
    length: { label: '토리에게 붙는 몸길이 (m)', min: 0.1, max: 2, step: 0.05 },
    height: { label: '토리에게 붙는 높이 (m)', min: 0.05, max: 1, step: 0.05 },
    hitHeight: { label: '불과 독니에 맞는 높이 (m)', min: 0.05, max: 1.5, step: 0.05 },
    burnSeconds: { label: '덤불이 타는 시간 (초)', min: 0.2, max: 6, step: 0.1 },
  }),
  ...prefixed('cling', {
    eyes: { label: '눈에 붙는 몫', min: 0, max: 1, step: 0.05 },
    legs: { label: '다리에 붙는 몫', min: 0, max: 1, step: 0.05 },
    body: { label: '몸에 붙는 몫', min: 0, max: 1, step: 0.05 },
    poisonSeconds: { label: '독이 깎는 사이 (초)', min: 0.1, max: 5, step: 0.1 },
    poisonDamage: { label: '독이 한 번 깎는 체력', min: 0, max: 20, step: 1 },
    poisonMax: { label: '한 마리가 깎는 체력 상한', min: 0, max: 100, step: 1 },
    legSpeed: { label: '다리에 붙었을 때 이동 속도 (배)', min: 0.1, max: 1, step: 0.05 },
    againSeconds: { label: '턴 뒤 다시 안 붙는 시간 (초)', min: 0, max: 10, step: 0.1 },
    blindSeconds: { label: '눈을 가리는 시간 (초, 0은 털 때까지)', min: 0, max: 10, step: 0.1 },
    blindNoDash: { label: '눈이 가려지면 몸통 박치기 안 하기' },
    coverWidth: { label: '눈 가리는 그림의 폭 (화면 몫)', min: 0.1, max: 1.5, step: 0.05 },
    coverAlpha: { label: '눈 가리는 그림의 진하기', min: 0, max: 1, step: 0.02 },
    coverSeconds: { label: '털면 시야가 걷히는 시간 (초)', min: 0, max: 2, step: 0.05 },
    hintSeconds: { label: '대시 키를 다시 띄울 때까지 (초)', min: 0, max: 20, step: 0.5 },
  }),
};

/** 튜닝 패널 폴더 이름. config/defaults.ts의 GROUP_LABELS에 합친다. */
export const CATERPILLAR_LABELS: Record<keyof CaterpillarGroups, string> = {
  caterpillar: '애벌레: 덤불과 기어가기',
  cling: '애벌레: 토리에게 붙기',
};

// ---- 그림마다 정해진 자리 ----

/** 천장에 매달리는 덤불 그림(src/assets/caterpillar의 bush-<이름>.png) */
export type BushArt = 'wide' | 'hang';

export interface BushShape {
  /** 그림의 폭과 높이(m). 그림의 1m는 200px이다 */
  width: number;
  height: number;
  /** 애벌레가 얼굴을 내미는 자리(그림의 왼쪽 위에서 잰 m). 잎이 두꺼운 곳의 아래 끝이다 */
  faces: readonly (readonly [x: number, y: number])[];
  /** 불이 붙는 자리의 네모들(왼쪽, 위, 오른쪽, 아래). 그림의 덩어리와 늘어진 줄기를 따른다 */
  tinder: readonly (readonly [left: number, top: number, right: number, bottom: number])[];
}

/** 그림을 바꾸면 다시 잰다. 그림과 맞는지는 tests/caterpillars.test.ts가 본다 */
export const BUSH_SHAPES: Record<BushArt, BushShape> = {
  wide: {
    width: 5.94,
    height: 2.985,
    faces: [[1.02, 1.0], [2.42, 1.08], [3.1, 0.98], [4.02, 1.04]],
    tinder: [[0.1, 0.2, 5.85, 1.1], [1.55, 1.1, 2.3, 2.85], [3.25, 1.1, 3.75, 2.45]],
  },
  hang: {
    width: 4.19,
    height: 4.16,
    faces: [[1.0, 1.5], [2.72, 2.05], [3.2, 1.6]],
    tinder: [[0.15, 0.2, 4.0, 1.6], [1.3, 1.6, 2.8, 2.7], [1.7, 2.7, 2.4, 4.1]],
  },
};
