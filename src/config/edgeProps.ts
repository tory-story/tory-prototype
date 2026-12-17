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
  // #4(gi-hall-2)의 오른쪽 끝(4138). 연출 담당이 그려 보낸 자리처럼 기둥 몸통이 끝선 바로 오른쪽에 서고, 위는 복도 그림의 위 끝(-268)까지였다.
  // 거기서 곧게 잘려, 옆의 엘리베이터를 타면 기둥과 전선이 허공에서 끊겨 보였다. 그 위로 1000px을 더 이어 긴 판(LOOP_DECK, -1470) 밑의 어둠 속으로
  // 옅어지게 했다(2026-12-17, tools/edge-pillar-top.py, known-issues 216번)
  { file: 'edge-pillar', picture: 'gi-hall-2', x: 4178, bottom: 748, height: 2016, anchorX: 0.76 },
  // #9 위층 복도(gi-upper-1) 입구의 잠긴 문 다음 천장(2026-12-16 연출 담당이 피그마에 짚은 자리). 피그마의 4987x1662 네모를 게임 크기(1.558배 작게)로 옮겼다. 왼쪽 끝이 x다
  { file: 'factory-ceiling', picture: 'gi-upper-1', x: 7800, bottom: -1889, height: 1067, anchorX: 0 },
  // 트인 것처럼 보이는데 막히는 자리를 메우는 바위(2026-12-16 플레이테스트, tools/rock-edge-art.py). 바위 면이 giSection.ts의 TERRAIN에 적은 막는 면과 맞는다.
  // #5 등이 달린 방의 오른쪽 끝
  { file: 'rock-edge', picture: 'gi-hall-3', x: 8459, bottom: 762, height: 1272, anchorX: 1 },
  // #8 첫 전투 방의 왼쪽 끝
  { file: 'rock-edge', picture: 'gi-west-2', x: -808, bottom: -2191, height: 1240, anchorX: 1, flip: true },
  // #8의 오른쪽 끝. 위의 비탈(FAR_WEST_RAMP) 밑까지만 선다. 위는 #7에서 건너오는 길이다
  { file: 'rock-pillar', picture: 'gi-west-2', x: 3040, bottom: -2191, height: 915, anchorX: 0 },
];

/**
 * 맵 그림끼리 맞닿아 어색한 경계를 검게 눌러 이어 보이게 하는 띠(2026-12-16 연출 담당). 경계선에서 100% 검정이고 양쪽으로 width의
 * 반만큼 가며 투명해진다. dir 'v'는 세로 경계(x에서 y1~y2), 'h'는 가로 경계(y에서 x1~x2)다. 피그마 px이고 자리값이다
 */
export interface SeamShade {
  picture: string;
  dir: 'v' | 'h';
  at: number;
  from: number;
  to: number;
  width: number;
}

export const SEAM_SHADES: readonly SeamShade[] = [
  // #4 오른쪽 길목(gi-gap-1)과 #5(gi-hall-3)의 경계
  { picture: 'gi-gap-1', dir: 'v', at: 5076, from: -568, to: 1024, width: 240 },
  // 지름길(gi-gap-2)의 왼쪽(#4 윗부분), 오른쪽(세로 통로), 위(위층 그림)의 경계
  { picture: 'gi-gap-2', dir: 'v', at: 4482, from: -2372, to: -1122, width: 200 },
  { picture: 'gi-gap-2', dir: 'v', at: 6002, from: -2372, to: -1122, width: 240 },
  { picture: 'gi-gap-2', dir: 'h', at: -2372, from: 4482, to: 6002, width: 200 },
];
