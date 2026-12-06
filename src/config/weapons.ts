import type { ParamMeta } from './defaults';

/**
 * 무기 넷의 값(PLAN 2.4, 7.9, 10절 묶음 거). 무기는 꼬리 끝에 하나만 단다. 공격 동작은 넷이 같고(2026-12-06 사용자 승인),
 * 피해, 닿는 거리, 빠르기, 덩굴을 한 번에 끊는지, 꼬리 끝 그림의 색만 다르다. 동작 목록은 config/moves.ts의 WEAPON_MOVES가 무기마다 가리킨다.
 * 숫자는 모두 자리값이고 튜닝 패널에 나온다. 무기의 이름은 화면에 띄우지 않는다(CLAUDE.md 말투 표). 코드에서는 PLAN 2.4의 이름으로 부른다.
 *
 * | 무기 | 얻는 곳 | 피해 | 닿는 거리 | 빠르기 | 그 밖 |
 * | 없음(맨꼬리) | | 1 | 그대로 | 1 | |
 * | 숨은 무기(hidden) | #4 | 1.6배 | 0.2m 더 | 1 | |
 * | 근접 강타 무기(heavy) | #5 | 1.4배 | 0.1m 더 | 0.9배 | |
 * | 빠른 무기(quick) | #7 | 0.8배 | 0.3m 더 | 1.3배 | |
 * | 덩굴을 끊는 무기(cutter) | #9 | 1.2배 | 0.2m 더 | 1 | 덩굴을 한 번에 끊는다 |
 */

export type WeaponId = 'hidden' | 'heavy' | 'quick' | 'cutter';
export const WEAPON_IDS: readonly WeaponId[] = ['hidden', 'heavy', 'quick', 'cutter'];

/** 무기 하나의 값 */
export interface WeaponParams {
  /** 꼬리 공격의 피해에 곱한다(결투 상대, 보스, 경비 몬스터) */
  damage: number;
  /** m. 꼬리 끝의 판정을 이만큼 늘인다. 꼬리 끝 그림도 이 길이다. */
  reach: number;
  /** 공격 동작의 재생 빠르기에 곱한다. 동작의 길이는 이것으로 나눈 값이 된다. */
  speed: number;
  /** 덫의 덩굴(묶인 동안 꼬리 공격 한 번에 풀린다)과 보스의 덩굴에 묶인 것을 한 번에 끊는다 */
  cutsVines: boolean;
  /** 꼬리 끝과 땅에 놓인 모습의 색. 디자인 담당의 그림이 올 때까지 몸의 실루엣과 구분되는 밝은 색이다. */
  color: number;
}

/** 무기를 줍는 거리(E 키) */
export interface WeaponPickup {
  range: number;
  height: number;
}

export interface WeaponGroups {
  weapon: WeaponPickup;
  weaponHidden: WeaponParams;
  weaponHeavy: WeaponParams;
  weaponQuick: WeaponParams;
  weaponCutter: WeaponParams;
}

/** 무기마다의 설정 묶음 이름 */
export const WEAPON_GROUP: Record<WeaponId, Exclude<keyof WeaponGroups, 'weapon'>> = {
  hidden: 'weaponHidden',
  heavy: 'weaponHeavy',
  quick: 'weaponQuick',
  cutter: 'weaponCutter',
};

export const WEAPON_DEFAULTS: WeaponGroups = {
  weapon: {
    range: 0.8, // m. 토리의 몸통 중심이 무기에서 가로로 이 안에 오면 E로 줍는다
    height: 1.2, // m. 몸통 중심과 무기의 발밑 사이의 높이가 이 안이어야 줍는다
  },
  weaponHidden: { damage: 1.6, reach: 0.2, speed: 1, cutsVines: false, color: 0xff5fa2 },
  weaponHeavy: { damage: 1.4, reach: 0.1, speed: 0.9, cutsVines: false, color: 0xf4f1e8 },
  weaponQuick: { damage: 0.8, reach: 0.3, speed: 1.3, cutsVines: false, color: 0x9dff5c },
  weaponCutter: { damage: 1.2, reach: 0.2, speed: 1, cutsVines: true, color: 0x5ad8ff },
};

/** 맨꼬리. 값을 바꾸지 않는 기준이다. */
export const BARE: WeaponParams = { damage: 1, reach: 0, speed: 1, cutsVines: false, color: 0xffffff };

/** 지금 꼬리 끝에 단 무기의 값. 무기가 없으면 맨꼬리다. */
export interface WeaponStats extends WeaponParams {
  id: WeaponId | null;
}

export function isWeaponId(value: unknown): value is WeaponId {
  return typeof value === 'string' && (WEAPON_IDS as readonly string[]).includes(value);
}

export function weaponStats(config: WeaponGroups, id: string | null): WeaponStats {
  if (!isWeaponId(id)) return { ...BARE, id: null };
  return { ...config[WEAPON_GROUP[id]], id };
}

const PARAMS_META: Record<keyof WeaponParams, ParamMeta> = {
  damage: { label: '피해 배율', min: 0.1, max: 4, step: 0.05 },
  reach: { label: '더 닿는 거리 (m)', min: 0, max: 1, step: 0.01 },
  speed: { label: '빠르기 배율', min: 0.3, max: 3, step: 0.05 },
  cutsVines: { label: '덩굴을 한 번에 끊기' },
  color: { label: '꼬리 끝 색', min: 0, max: 0xffffff, step: 1, color: true },
};

const prefixed = (group: string, meta: Record<string, ParamMeta>): Record<string, ParamMeta> =>
  Object.fromEntries(Object.entries(meta).map(([key, value]) => [`${group}.${key}`, value]));

/** 튜닝 패널 항목. config/defaults.ts의 PARAM_META에 합친다. */
export const WEAPON_META: Record<string, ParamMeta> = {
  'weapon.range': { label: '줍는 거리 (m)', min: 0.2, max: 3, step: 0.05 },
  'weapon.height': { label: '줍는 높이 (m)', min: 0.2, max: 3, step: 0.05 },
  ...prefixed('weaponHidden', PARAMS_META),
  ...prefixed('weaponHeavy', PARAMS_META),
  ...prefixed('weaponQuick', PARAMS_META),
  ...prefixed('weaponCutter', PARAMS_META),
};

/** 튜닝 패널의 묶음 이름. 패널은 개발 도구라 PLAN 2.4의 이름을 쓴다. */
export const WEAPON_LABELS: Record<keyof WeaponGroups, string> = {
  weapon: '무기 줍기',
  weaponHidden: '무기: 숨은 무기',
  weaponHeavy: '무기: 근접 강타',
  weaponQuick: '무기: 빠른 무기',
  weaponCutter: '무기: 덩굴 끊기',
};
