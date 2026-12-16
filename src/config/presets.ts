import { cloneConfig, DEFAULTS, getParam, paramPaths, setParam } from './defaults';
import type { GameConfig, ParamValue } from './defaults';
import { easyValues } from './easyMode';

/** 꼬리 조작 방식. A: 마우스로 직접, B: 평소 자동 + 키 */
export type Scheme = 'A' | 'B';

export const SCHEMES: readonly Scheme[] = ['A', 'B'];

/**
 * 처음 열었을 때의 방식. 2026-11-30 밤에 사용자가 키보드만 쓰는 B로 정했고(PLAN 2.9), 2026-12-05에 방식을 고르는 첫 화면을 지웠다.
 * A의 코드는 지우지 않았고, 튜닝 패널과 링크(?scheme=A)로는 아직 고를 수 있다.
 */
export const DEFAULT_SCHEME: Scheme = 'B';

/** 방식마다 기본값과 다르게 둘 항목(경로 → 값). 두 방식을 비교하기 쉽게 지금은 물리 값을 같게 둔다. */
const OVERRIDES: Record<Scheme, Record<string, ParamValue>> = {
  A: {},
  B: {},
};

/** 그 방식의 기본 설정. easy면 이지 모드의 값을 얹는다(config/easyMode.ts) */
export function presetConfig(scheme: Scheme, easy = false): GameConfig {
  const config = cloneConfig(DEFAULTS);
  for (const [path, value] of Object.entries(OVERRIDES[scheme])) setParam(config, path, value);
  if (easy) for (const [path, value] of Object.entries(easyValues(config))) setParam(config, path, value);
  return config;
}

/** 방식을 바꾼다. 손대지 않은 항목만 새 방식의 기본값으로 옮기고, 사람이 바꾼 값은 남긴다. */
export function switchScheme(config: GameConfig, from: Scheme, to: Scheme, easy = false): void {
  rebase(config, presetConfig(from, easy), presetConfig(to, easy));
}

/** 이지 모드를 켜거나 끈다. 사람이 바꾼 값은 남긴다. 이미 그 모드면 부르지 않는다(share.ts의 chooseEasy). */
export function switchEasy(config: GameConfig, scheme: Scheme, easy: boolean): void {
  rebase(config, presetConfig(scheme, !easy), presetConfig(scheme, easy));
}

/** before 그대로인 항목만 after의 값으로 옮긴다 */
function rebase(config: GameConfig, before: GameConfig, after: GameConfig): void {
  for (const path of paramPaths()) {
    if (getParam(config, path) === getParam(before, path)) {
      setParam(config, path, getParam(after, path));
    }
  }
}
