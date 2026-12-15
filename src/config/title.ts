/** 타이틀 화면에 놓이는 네모. 배경 그림의 왼쪽 위를 (0, 0)으로 잰 피그마 px이다. */
export interface TitleRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TitleConfig {
  stage: { width: number; height: number };
  logo: TitleRect;
  press: TitleRect;
  blink: { minOpacity: number; periodSeconds: number };
  menu: TitleRect & { rows: number };
}

/**
 * 타이틀 화면의 배치와 "press to start"의 깜빡임(2026-12-02).
 *
 * 자리와 크기는 디자인 담당이 피그마에 놓은 그대로이고("press to start"의 y만 18px 위다. 아래 press의 주석),
 * 배경 그림의 왼쪽 위를 (0, 0)으로 잰 피그마 px이다.
 * 피그마 속성 창의 X, Y에서 배경 그림의 X, Y를 빼면 이 값이 나온다. 그림 파일의 px 크기와는 상관이 없다(화면에는 이 네모에 맞춰 놓인다).
 * 그림을 바꾸는 방법은 docs/art-spec.md의 "타이틀 화면"에 있다.
 * 게임이 시작되기 전의 화면이라 튜닝 패널에는 없다. 값을 바꾸려면 이 파일을 고친다.
 */
export const TITLE: TitleConfig = {
  /** 배경 그림의 크기. 세 겹의 자리를 재는 기준이다 */
  stage: { width: 6365, height: 3567 },
  /** 제목 글씨(로고) */
  logo: { x: 1520, y: 662, width: 3325, height: 1340 },
  /**
   * "press to start" 글자. 텍스트 상자(2610, 2825, 1146×148)가 아니라 피그마가 내보낸 그림이 놓이는 네모다.
   * 피그마는 글자를 내보낼 때 둘레의 빈 곳을 잘라 내고, 잘린 그림은 상자에서 오른쪽으로 6.5, 아래로 35 들어간 자리에 놓인다(known-issues 46번).
   * 피그마에 놓인 자리는 y 2860이다. 사용자가 배포된 화면을 보고 조금 올려 달라고 해서 18px 위인 2842에 두었다(2026-12-02).
   * 18px은 1920×1080 화면에서 5.5px이고, 2842는 세 겹으로 나누기 전의 타이틀 화면에서 글자가 있던 높이다.
   * 더 올리려면 y를 줄이고, 피그마의 자리로 돌리려면 2860으로 고친다.
   */
  press: { x: 2616.5, y: 2842, width: 1133, height: 112 },
  /** "press to start"의 깜빡임. 둘 다 임시값이다(2026-12-02, 사용자가 배포된 화면을 보고 정한다) */
  blink: {
    /** 가장 흐릴 때의 불투명도(0~1). 가장 밝을 때는 1이다 */
    minOpacity: 0.2,
    /** 한 번 깜빡이는 데 걸리는 시간(초). 절반 동안 흐려지고 절반 동안 돌아온다. 더 느리게 하려면 이 값을 키운다 */
    periodSeconds: 2.4,
  },
  /**
   * "press to start" 다음에 뜨는 메뉴(2026-12-15). 항목은 위에서부터 rows칸에 한 줄씩 놓이고, 글자 크기는 칸 높이의 절반이다.
   * 로고 아래(y 2002)와 배경 그림 아래쪽의 토리(y 2950쯤부터) 사이에 둔다. 가로 가운데는 "press to start"와 같다. 임시값이다
   */
  menu: { x: 2183, y: 2290, width: 2000, height: 600, rows: 3 },
};
