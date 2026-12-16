import type Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { BackdropData, ForegroundData, RoomData } from '../rooms/rooms';
import { queueParallax, releaseParallax } from './parallax';

/**
 * 방 뒤에 까는 디자인 담당의 그림(PLAN 9.1, 10절 묶음 마). src/assets/backdrops/에 방 데이터의 file과 같은 이름의
 * JPEG이나 WebP가 있으면 그 그림을 깔고, 없으면 지금처럼 도형만 그린다.
 * 그림은 방에 들어갈 때 그 방의 것만 불러오고, 다른 방의 그림은 지운다. 기 구간의 주 경로 9장만 해도 그림 메모리가 약 72MB라서다(PLAN 9.1).
 */

// 빌드할 때 있는 파일만 목록에 들어온다. 없는 파일을 불러 404를 내지 않기 위해서다(parts.ts와 같은 방식).
const FILES = import.meta.glob<string>('../assets/backdrops/*.{jpg,webp}', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

/** 파일 이름(확장자 뺌) → 주소 */
const URLS = new Map(
  Object.entries(FILES).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.')), url]),
);

/** 그림의 텍스처 이름. 들어서는 통로(view/entranceView.ts)가 결투장 그림을 흐리게 옮길 때도 쓴다 */
export const textureKey = (file: string): string => `backdrop-${file}`;

/** 그림은 눈금보다도 뒤에 그린다 */
export const BACKDROP_DEPTH = -30;
const DEPTH = BACKDROP_DEPTH;
/** 토리 앞에 한 번 더 그리는 그림 조각(맵 끝의 검은 구조물). 토리 몸(20)보다 앞, 떨어지는 구조물(42)과 결투 게이지(48)보다 뒤다. */
const FRONT_DEPTH = 30;

/**
 * 배경 그림이 깔릴 때 땅, 벽, 문, 발판에 쓰는 어두운 실루엣 색(자리값). 그림의 앞쪽 검은 땅과 이어져 보이게 거의 검은색으로 둔다.
 * 토리, 상대, 예고(주황), 구조물, 비늘은 색을 바꾸지 않는다. 밝은 색이라 어두운 배경 앞에서 또렷하다.
 */
export const SILHOUETTE = {
  ground: 0x0a0d0b,
  /** 미끄러운 바닥은 실루엣에서도 푸른 기를 남겨 구분한다 */
  slippery: 0x16303a,
  panel: 0x1a1a17,
  frame: 0x050605,
  ledge: 0x14181a,
  ledgeEdge: 0x050605,
  tree: 0x0d110e,
};

/** 방 데이터가 가리키는 그림 가운데 파일이 있는 것이 하나라도 있는지 */
export function hasBackdrops({ backdrops = [] }: RoomData): boolean {
  return backdrops.some(({ file }) => URLS.has(file));
}

/**
 * 방의 그림 가운데 아직 불러오지 않은 것을 불러오기 목록에 넣고, 넣은 수를 준다. preload 밖에서 부르면 scene.load.start()를 따로 불러야 한다.
 */
export function queueBackdrops(scene: Phaser.Scene, room: RoomData): number {
  const { backdrops = [] } = room;
  let queued = 0;
  for (const { file } of backdrops) {
    const url = URLS.get(file);
    if (!url || scene.textures.exists(textureKey(file))) continue;
    scene.load.image(textureKey(file), url);
    queued += 1;
  }
  // 패럴랙스 배경의 먼 층(view/parallax.ts)도 함께 부른다
  return queued + queueParallax(scene, room);
}

/** keep 방이 쓰지 않는 배경 그림을 메모리에서 지운다. 그 그림을 쓰는 화면 물체를 지운 뒤에 부른다. 앞에 그리는 조각도 모두 지운다. */
export function releaseBackdrops(scene: Phaser.Scene, keep: RoomData): void {
  releaseUnusedBackdrops(scene, keep);
  // 앞에 그리는 조각은 방을 다시 그릴 때마다 drawBackdrops가 새로 오리므로 여기서 모두 지운다
  for (const key of scene.textures.getTextureKeys()) if (key.startsWith('foreground-')) scene.textures.remove(key);
}

/** keep 방이 쓰지 않는 배경 그림만 지운다. 전체 맵 보기(scenes/MapScene.ts)가 닫을 때 부른다. 앞에 그리는 조각은 남긴다. */
export function releaseUnusedBackdrops(scene: Phaser.Scene, keep: RoomData): void {
  const { backdrops = [] } = keep;
  releaseParallax(scene, keep);
  const used = new Set(backdrops.map(({ file }) => textureKey(file)));
  for (const name of URLS.keys()) {
    const key = textureKey(name);
    if (!used.has(key) && scene.textures.exists(key)) scene.textures.remove(key);
  }
}

/**
 * 방의 배경 그림을 깐다. 불러오지 못한 그림은 건너뛴다. 한 장도 깔지 못하면 빈 배열이다.
 * 피그마에 놓인 자리 그대로 놓고, 그림이 없는 자리는 카메라 배경색으로 남는다.
 */
export function drawBackdrops(scene: Phaser.Scene, { backdrops = [], foregrounds = [] }: RoomData): Phaser.GameObjects.Image[] {
  const behind = backdrops
    .filter(({ file }) => scene.textures.exists(textureKey(file)))
    .map(({ file, x, y, width, height, from = y }) => {
      const image = scene.add
        .image(toPx(x), toPx(y), textureKey(file))
        .setOrigin(0, 0)
        .setDisplaySize(toPx(width), toPx(height))
        .setDepth(DEPTH);
      const hidden = ((from - y) / height) * image.height;
      return hidden > 0 ? image.setCrop(0, hidden, image.width, image.height - hidden) : image;
    });
  const front = foregrounds.flatMap((part, i) => {
    const backdrop = backdrops.find(({ file }) => file === part.file);
    const image = backdrop && drawForeground(scene, backdrop, part, `foreground-${part.file}-${i}`);
    return image ? [image] : [];
  });
  return [...behind, ...front];
}

/**
 * 배경 그림의 윤곽 안쪽만 오려 캔버스 텍스처로 만들고, 같은 자리에 토리보다 앞에 그린다(PLAN 10절 묶음 차).
 * 오리는 네모는 그림 파일의 정수 픽셀로 잡아 뒤의 그림과 한 픽셀도 어긋나지 않게 놓는다.
 */
function drawForeground(
  scene: Phaser.Scene,
  { file, x, y, width, height }: BackdropData,
  { outline }: ForegroundData,
  key: string,
): Phaser.GameObjects.Image | null {
  if (!scene.textures.exists(textureKey(file))) return null;
  const source = scene.textures.get(textureKey(file)).getSourceImage() as CanvasImageSource & { width: number; height: number };
  const [sw, sh] = [source.width, source.height];
  const points = outline.map((p) => ({ u: ((p.x - x) / width) * sw, v: ((p.y - y) / height) * sh }));
  const u0 = Math.max(0, Math.floor(Math.min(...points.map(({ u }) => u))));
  const v0 = Math.max(0, Math.floor(Math.min(...points.map(({ v }) => v))));
  const u1 = Math.min(sw, Math.ceil(Math.max(...points.map(({ u }) => u))));
  const v1 = Math.min(sh, Math.ceil(Math.max(...points.map(({ v }) => v))));
  if (u1 <= u0 || v1 <= v0) return null;
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const canvas = scene.textures.createCanvas(key, u1 - u0, v1 - v0);
  if (!canvas) return null;
  const { context } = canvas;
  context.beginPath();
  points.forEach(({ u, v }, i) => (i === 0 ? context.moveTo(u - u0, v - v0) : context.lineTo(u - u0, v - v0)));
  context.closePath();
  context.clip();
  context.drawImage(source, -u0, -v0);
  canvas.refresh();
  return scene.add
    .image(toPx(x + (u0 / sw) * width), toPx(y + (v0 / sh) * height), key)
    .setOrigin(0, 0)
    .setDisplaySize(toPx(((u1 - u0) / sw) * width), toPx(((v1 - v0) / sh) * height))
    .setDepth(FRONT_DEPTH);
}

/** 불러온 배경 그림의 원본. 불러오지 않았으면 null이다(view/bridgeView.ts가 그림 속 다리를 지울 때 읽는다) */
export function backdropSource(scene: Phaser.Scene, file: string): (CanvasImageSource & { width: number; height: number }) | null {
  if (!scene.textures.exists(textureKey(file))) return null;
  return scene.textures.get(textureKey(file)).getSourceImage() as CanvasImageSource & { width: number; height: number };
}

/** 배경 그림의 밝기(0~1)를 곱하는 회색 */
export function shadeColor(shade: number): number {
  const level = Math.round(Math.min(1, Math.max(0, shade)) * 255);
  return (level << 16) | (level << 8) | level;
}
