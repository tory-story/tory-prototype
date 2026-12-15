/**
 * 게임 중에 트는 연출 장면(2026-12-15). 오프닝(config/opening.ts)처럼 화면 위에 영상을 덮어 튼다(ui/cutscene.ts).
 * 영상 파일은 src/assets/cutscenes/에 이름 그대로 넣는다. 파일이 없으면 코드로 그린 자리표시 장면이 대신 나온다.
 * 연출 담당이 영상을 넣을 때 고치는 곳은 여기뿐이다.
 */
export interface CutsceneData {
  /** src/assets/cutscenes/의 파일 이름 */
  file: string;
  /** 'cover'면 화면을 꽉 채우고(가장자리가 조금 잘린다), 'contain'이면 잘리지 않게 넣고 남는 곳을 검게 둔다 */
  fit: 'cover' | 'contain';
  /** 영상을 시작할 때 검은 화면에서 밝아지는 시간과, 끝날 때 검게 닫히는 시간(초) */
  fadeInSeconds: number;
  fadeOutSeconds: number;
  /** 소리 크기(0~1). 영상에 소리가 없으면 상관없다 */
  volume: number;
}

export const CUTSCENES = {
  /**
   * #3의 끊긴 다리에 빠졌을 때 남은 다리가 무너지는 장면(연출 담당이 2026-12-15 회의 전까지 만들기로 함, 새 계획 6.4).
   * 영상이 끝나면 화면이 깜깜한 채로 꼬리 게이지에 따라 회귀하거나 탈락한다(sim/bridgeFall.ts).
   */
  bridgeFall: { file: 'bridge-fall.mp4', fit: 'cover', fadeInSeconds: 0.25, fadeOutSeconds: 0.3, volume: 1 },
} as const satisfies Record<string, CutsceneData>;
