/**
 * 위기 단계(PLAN 2.3의 [결정]). 체력바를 띄우지 않는 대신 남은 체력을 두 단계로 알린다.
 * ratio(남은 체력 비율)가 first 아래면 1, second 아래면 2다. 토리는 화면 가장자리의 붉은 빛으로, 상대는 몸의 금으로 그린다.
 */
export type CrisisStage = 0 | 1 | 2;

export function crisisStage(ratio: number, first: number, second: number): CrisisStage {
  if (ratio < second) return 2;
  return ratio < first ? 1 : 0;
}
