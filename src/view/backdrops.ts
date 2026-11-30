import type Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { RoomData } from '../rooms/rooms';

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

const textureKey = (file: string): string => `backdrop-${file}`;

/** 그림은 눈금보다도 뒤에 그린다 */
const DEPTH = -30;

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
export function queueBackdrops(scene: Phaser.Scene, { backdrops = [] }: RoomData): number {
  let queued = 0;
  for (const { file } of backdrops) {
    const url = URLS.get(file);
    if (!url || scene.textures.exists(textureKey(file))) continue;
    scene.load.image(textureKey(file), url);
    queued += 1;
  }
  return queued;
}

/** keep 방이 쓰지 않는 배경 그림을 메모리에서 지운다. 그 그림을 쓰는 화면 물체를 지운 뒤에 부른다. */
export function releaseBackdrops(scene: Phaser.Scene, { backdrops = [] }: RoomData): void {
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
export function drawBackdrops(scene: Phaser.Scene, { backdrops = [] }: RoomData): Phaser.GameObjects.Image[] {
  return backdrops
    .filter(({ file }) => scene.textures.exists(textureKey(file)))
    .map(({ file, x, y, width, height }) =>
      scene.add
        .image(toPx(x), toPx(y), textureKey(file))
        .setOrigin(0, 0)
        .setDisplaySize(toPx(width), toPx(height))
        .setDepth(DEPTH),
    );
}

/** 배경 그림의 밝기(0~1)를 곱하는 회색 */
export function shadeColor(shade: number): number {
  const level = Math.round(Math.min(1, Math.max(0, shade)) * 255);
  return (level << 16) | (level << 8) | level;
}
