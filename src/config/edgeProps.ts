/**
 * 맵 그림의 끝이 뚝 끊기는 자리에 세우는 구조물(2026-12-16 연출 담당). 토리와 모든 것보다 앞에 그린다(맵 끝의 검은 구조물처럼, 반드시 지킬 것 10번).
 * 자리는 피그마 px(150px이 1m)이다. x는 기둥 몸통의 가운데, bottom은 그림 아래 끝, height는 그림의 키다. 폭은 그림의 비율을 따른다.
 * anchorX는 그림 폭에서 기둥 몸통 가운데의 비율이다. 모두 눈으로 맞춘 자리값이다.
 */
export interface EdgeProp {
  /** src/assets/props/의 파일 이름(확장자 뺌) */
  file: string;
  /** 이 맵 그림(backdrops의 file)이 있는 방에만 세운다 */
  picture: string;
  x: number;
  bottom: number;
  height: number;
  anchorX: number;
  /** 좌우를 뒤집는지 */
  flip?: boolean;
}

export const EDGE_PROPS: readonly EdgeProp[] = [
  // #4(gi-hall-2)의 오른쪽 끝(4138). 연출 담당이 그려 보낸 자리처럼 기둥 몸통이 끝선 바로 오른쪽에 서고, 위는 복도 그림의 위 끝(-268)까지다
  { file: 'edge-pillar', picture: 'gi-hall-2', x: 4178, bottom: 748, height: 1016, anchorX: 0.76 },
];
