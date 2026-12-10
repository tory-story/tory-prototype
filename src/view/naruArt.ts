import type Phaser from 'phaser';
import type { FoePhase } from '../sim/opponent';

// 그림을 base64로 코드에 넣지 않고 따로 된 파일로 내보낸다(backdrops.ts와 같은 방식)
const naruIdleUrl = Object.values(
  import.meta.glob<string>('../assets/naru/idle.png', { eager: true, query: '?url&no-inline', import: 'default' }),
)[0];

/**
 * 디자인 담당이 그린 나루(보스) 그림. 2026-12-09에 서 있는 모습 한 장을 받았다.
 * 받은 그림은 흰 바탕이라 바깥 바탕만 투명하게 빼고 둘레를 잘라 넣었다(눈의 흰자와 꼬리 끝의 흰 무늬는 그대로다).
 * 그림은 오른쪽을 본다. 서 있는 동안(아래 STANDING)만 이 그림을 쓰고, 예고, 공격, 경직 같은 나머지 자세는
 * 그림이 올 때까지 지금처럼 코드로 그린다(view/duelView.ts).
 */
export const NARU_IDLE_KEY = 'naru-idle';

/** 그림의 크기(px). 놓는 계산에 쓴다 */
export const NARU_IDLE_SIZE = { width: 537, height: 461 };

/** 서 있는 그림을 쓰는 단계. 가만히 서 있기, 거리 재며 걷기, 물러나기, 2페이즈로 넘어가며 서서 대사를 하는 동안이다 */
export const STANDING: ReadonlySet<FoePhase> = new Set<FoePhase>(['idle', 'measure', 'retreat', 'taunt']);

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts). */
export function queueNaruArt(scene: Phaser.Scene): void {
  if (naruIdleUrl && !scene.textures.exists(NARU_IDLE_KEY)) scene.load.image(NARU_IDLE_KEY, naruIdleUrl);
}
