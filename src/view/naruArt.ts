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
 * 싸우는 나루 그림의 키(m). 판정 상자의 키(config/opponents.ts의 boss.height)와 따로 둔다. 2026-12-17에 연출 담당이 판정 상자를 머리 높이까지
 * 줄이자고 해서 상자는 1.45m가 되었고, 그림은 예전 상자의 키(1.7m) 그대로 그린다
 */
export const NARU_ART_HEIGHT = 1.7;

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

/**
 * 나루가 걷고 뛰는 그림(2026-12-15 밤 연출 담당이 GIF로 줌). 걷기 여섯 장(한 장 0.11초)과 뛰기 여섯 장(한 장 0.07초)을 장마다 잘라
 * 같은 크기의 네모로 넣어 장마다 발 자리와 몸 가운데가 같다. 그림은 오른쪽을 본다.
 */
const moveUrls = (name: string): string[] =>
  Object.entries(import.meta.glob<string>('../assets/naru/naru-*-0[1-9].png', { eager: true, query: '?url&no-inline', import: 'default' }))
    .filter(([path]) => path.includes(`/naru-${name}-`))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, url]) => url);
const naruWalkUrls = moveUrls('walk');
/** 나루가 폭탄 기폭 장치를 꺼내 누르는 그림 열두 장(2026-12-16 연출 담당이 GIF로 줌, 한 장 0.15초). 361x362px이고 오른쪽을 본다 */
const naruBombUrls = [
  ...moveUrls('bomb'),
  ...Object.entries(import.meta.glob<string>('../assets/naru/naru-bomb-1[0-9].png', { eager: true, query: '?url&no-inline', import: 'default' }))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, url]) => url),
];
export const NARU_BOMB_KEYS = naruBombUrls.map((_, i) => `naru-bomb-${i + 1}`);
/** 기폭 그림의 크기, 몸 가운데 x, 발밑 y(px)와 몸의 키(px). 말 거는 그림(몸의 키 463px)과 같은 크기로 보이게 맞출 때 쓴다 */
export const NARU_BOMB_SIZE = { width: 361, height: 362, centerX: 180, feet: 330, body: 282, talkBody: 463, frameSeconds: 0.15 };
const naruRunUrls = moveUrls('run');
export const NARU_WALK_KEYS = naruWalkUrls.map((_, i) => `naru-walk-${i + 1}`);
export const NARU_RUN_KEYS = naruRunUrls.map((_, i) => `naru-run-${i + 1}`);
/** 걷기와 뛰기 그림 한 장의 크기와 발밑의 y(px) */
export const NARU_WALK_SIZE = { width: 362, height: 160, feet: 153 };
export const NARU_RUN_SIZE = { width: 362, height: 175, feet: 169 };

/**
 * 그림마다 눈(흰자)의 폭(px). 걷기와 뛰기 그림을 이미 쓰는 그림(서 있는 나루, 말 거는 나루)과 같은 크기로 보이게 맞출 때 쓴다.
 * 그림에서 잰 값이다(2026-12-15)
 */
export const NARU_EYE = { idle: 79, talk: 74, move: 39 };

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts). */
export function queueNaruArt(scene: Phaser.Scene): void {
  if (naruIdleUrl && !scene.textures.exists(NARU_IDLE_KEY)) scene.load.image(NARU_IDLE_KEY, naruIdleUrl);
  naruTalkUrls.forEach((url, i) => {
    if (!scene.textures.exists(NARU_TALK_KEYS[i])) scene.load.image(NARU_TALK_KEYS[i], url);
  });
  naruWalkUrls.forEach((url, i) => {
    if (!scene.textures.exists(NARU_WALK_KEYS[i])) scene.load.image(NARU_WALK_KEYS[i], url);
  });
  naruRunUrls.forEach((url, i) => {
    if (!scene.textures.exists(NARU_RUN_KEYS[i])) scene.load.image(NARU_RUN_KEYS[i], url);
  });
  naruBombUrls.forEach((url, i) => {
    if (!scene.textures.exists(NARU_BOMB_KEYS[i])) scene.load.image(NARU_BOMB_KEYS[i], url);
  });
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
