import type Phaser from 'phaser';

// 그림을 base64로 코드에 넣지 않고 따로 된 파일로 내보낸다(backdrops.ts와 같은 방식)
const naruIdleUrl = Object.values(
  import.meta.glob<string>('../assets/naru/idle.png', { eager: true, query: '?url&no-inline', import: 'default' }),
)[0];

/**
 * 디자인 담당이 그린 나루(보스) 그림. 2026-12-09에 서 있는 모습 한 장을 받았다.
 * 받은 그림은 흰 바탕이라 바깥 바탕만 투명하게 빼고 둘레를 잘라 넣었다(눈의 흰자와 꼬리 끝의 흰 무늬는 그대로다).
 * 그림은 오른쪽을 본다. 12월 15일까지는 서 있는 동안만 이 그림을 쓰고 나머지는 네모로 그렸는데, 공격할 때마다 보스가 네모로 바뀌어
 * 이 그림을 그물에 입혀 모든 단계의 몸짓을 만든다(view/naruView.ts). 공격 동작의 그림이 오면 그 단계만 바꾼다.
 */
export const NARU_IDLE_KEY = 'naru-idle';

/** 그림의 크기(px). 놓는 계산에 쓴다 */
export const NARU_IDLE_SIZE = { width: 537, height: 461 };

/**
 * 말을 거는 나루(#2와 #4의 대화하는 인물, 역할 boss)의 그림 여덟 장(2026-12-15 연출 담당). 꼬리를 아래에 둔 채 가만히 있다가(1~4번 장)
 * 위로 들어 올린다(5~8번 장). 같은 크기의 네모로 잘라 넣어 장마다 발 자리가 같다. 디자인 담당의 P3 색 정보를 그대로 붙였다(known-issues 111번).
 * 그림은 오른쪽을 본다. 움직임은 view/naruTalk.ts가 넘긴다.
 */
const naruTalkUrls = Object.entries(
  import.meta.glob<string>('../assets/naru/talk-*.png', { eager: true, query: '?url&no-inline', import: 'default' }),
)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([, url]) => url);

/** 말을 거는 나루의 장마다의 텍스처 이름. 1번 장이 가만히 있는 모습이다 */
export const NARU_TALK_KEYS = naruTalkUrls.map((_, i) => `naru-talk-${i + 1}`);

/** 말을 거는 나루 그림 한 장의 크기(px)와 발밑의 y(px) */
export const NARU_TALK_SIZE = { width: 612, height: 477, feet: 455 };

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts). */
export function queueNaruArt(scene: Phaser.Scene): void {
  if (naruIdleUrl && !scene.textures.exists(NARU_IDLE_KEY)) scene.load.image(NARU_IDLE_KEY, naruIdleUrl);
  naruTalkUrls.forEach((url, i) => {
    if (!scene.textures.exists(NARU_TALK_KEYS[i])) scene.load.image(NARU_TALK_KEYS[i], url);
  });
}
