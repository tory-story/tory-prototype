import type Phaser from 'phaser';
import { EDGE_PROPS } from '../config/edgeProps';
import { toPx } from '../physics/world';
import type { RoomData } from '../rooms/rooms';

/** 맵 끝 구조물(config/edgeProps.ts)을 그리는 깊이. 토리와 덫, 몬스터보다 앞이고 맨 앞 풀숲 층(view/parallax.ts)보다 뒤다 */
const EDGE_DEPTH = 800;
/** 피그마 px을 미터로 */
const FIGMA_PX_PER_M = 150;

const FILES = import.meta.glob<string>('../assets/props/*.png', { eager: true, query: '?url&no-inline', import: 'default' });
const keyOf = (file: string): string => `edge-${file}`;

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts) */
export function queueEdgeProps(scene: Phaser.Scene): void {
  for (const { file } of EDGE_PROPS) {
    const url = FILES[`../assets/props/${file}.png`];
    if (url && !scene.textures.exists(keyOf(file))) scene.load.image(keyOf(file), url);
  }
}

/** 맵 끝 구조물을 놓는다. 움직이지 않으므로 한 번 놓고 둔다 */
export function drawEdgeProps(scene: Phaser.Scene, room: RoomData): Phaser.GameObjects.Image[] {
  const pictures = new Set((room.backdrops ?? []).map(({ file }) => file));
  return EDGE_PROPS.filter(({ file, picture }) => pictures.has(picture) && scene.textures.exists(keyOf(file))).map(({ file, x, bottom, height, anchorX, flip }) => {
    const image = scene.add.image(toPx(x / FIGMA_PX_PER_M), toPx(bottom / FIGMA_PX_PER_M), keyOf(file));
    const scale = toPx(height / FIGMA_PX_PER_M) / image.height;
    return image
      .setOrigin(flip ? 1 - anchorX : anchorX, 1)
      .setFlipX(flip === true)
      .setScale(scale)
      .setDepth(EDGE_DEPTH);
  });
}
