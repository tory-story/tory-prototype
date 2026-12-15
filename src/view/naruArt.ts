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

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts). */
export function queueNaruArt(scene: Phaser.Scene): void {
  if (naruIdleUrl && !scene.textures.exists(NARU_IDLE_KEY)) scene.load.image(NARU_IDLE_KEY, naruIdleUrl);
}

/**
 * 보스의 둘레를 감싸는 빛의 그림 두 장(흰색). 서 있는 그림의 윤곽을 rim(px)만큼 부풀린 띠와, 거기서 glow(px)까지 번지는 빛이다.
 * 그림이 바뀌어도 따라가게 파일로 두지 않고 게임을 열 때 그림에서 만든다. pad는 그림 둘레에 남기는 여백(px)이다.
 */
export const NARU_AURA = { rimKey: 'naru-rim', glowKey: 'naru-glow', pad: 110, rim: 14, glow: 84, turns: 32 };

/** 둘레의 빛 그림을 만든다. 이미 있거나 서 있는 그림이 없으면 아무 일도 하지 않는다 */
export function makeNaruAura(scene: Phaser.Scene): void {
  const { rimKey, glowKey, pad, rim, glow, turns } = NARU_AURA;
  if (scene.textures.exists(rimKey) || !scene.textures.exists(NARU_IDLE_KEY)) return;
  const picture = scene.textures.get(NARU_IDLE_KEY).getSourceImage() as CanvasImageSource;
  const [width, height] = [NARU_IDLE_SIZE.width + pad * 2, NARU_IDLE_SIZE.height + pad * 2];
  const band = scene.textures.createCanvas(rimKey, width, height);
  const light = scene.textures.createCanvas(glowKey, width, height);
  if (!band || !light) return;
  const inner = band.getContext();
  for (let i = 0; i < turns; i += 1) {
    const angle = (i / turns) * Math.PI * 2;
    inner.drawImage(picture, pad + Math.cos(angle) * rim, pad + Math.sin(angle) * rim, NARU_IDLE_SIZE.width, NARU_IDLE_SIZE.height);
  }
  inner.globalCompositeOperation = 'source-in';
  inner.fillStyle = '#ffffff';
  inner.fillRect(0, 0, width, height);
  const outer = light.getContext();
  outer.shadowColor = '#ffffff';
  for (const blur of [glow, glow * 0.6, glow * 0.3]) {
    outer.shadowBlur = blur;
    outer.drawImage(band.getCanvas(), 0, 0);
  }
  band.refresh();
  light.refresh();
}
