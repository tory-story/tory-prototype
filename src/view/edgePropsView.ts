import type Phaser from 'phaser';
import { EDGE_PROPS, SEAM_SHADES } from '../config/edgeProps';
import { BACKDROP_DEPTH } from './backdrops';
import { toPx } from '../physics/world';
import type { RoomData } from '../rooms/rooms';

/** 맵 끝 구조물(config/edgeProps.ts)을 그리는 깊이. 토리와 덫, 몬스터보다 앞이고 맨 앞 풀숲 층(view/parallax.ts)보다 뒤다 */
const EDGE_DEPTH = 800;
/** 피그마 px을 미터로 */
const FIGMA_PX_PER_M = 150;

const FILES = import.meta.glob<string>('../assets/props/*.png', { eager: true, query: '?url&no-inline', import: 'default' });
export const keyOf = (file: string): string => `edge-${file}`;
/** 같은 방법으로 불러 두는 그림. 폐품공장 입구의 철문 틀과 문짝(view/breakableView.ts) */
const EXTRA_PROPS = ['factory-gate', 'factory-gate-door', 'factory-fog-left', 'factory-fog-right', 'factory-front', 'key-door-closed', 'key-door-open', 'keycard'];

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts) */
export function queueEdgeProps(scene: Phaser.Scene): void {
  for (const { file } of [...EDGE_PROPS, ...EXTRA_PROPS.map((file) => ({ file }))]) {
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

/** 맵 그림끼리 맞닿은 경계를 검게 누르는 띠(config/edgeProps.ts의 SEAM_SHADES)를 그린다. 맵 그림 바로 앞, 땅과 물건 뒤다 */
export function drawSeamShades(scene: Phaser.Scene, room: RoomData): Phaser.GameObjects.Graphics {
  const pictures = new Set((room.backdrops ?? []).map(({ file }) => file));
  const g = scene.add.graphics().setDepth(BACKDROP_DEPTH + 0.5);
  const px = (v: number): number => toPx(v / FIGMA_PX_PER_M);
  for (const { picture, dir, at, from, to, width } of SEAM_SHADES) {
    if (!pictures.has(picture)) continue;
    const half = px(width / 2);
    if (dir === 'v') {
      // 왼쪽 반은 투명에서 검게, 오른쪽 반은 검게에서 투명하게
      g.fillGradientStyle(0, 0, 0, 0, 0, 1, 0, 1).fillRect(px(at) - half, px(from), half, px(to) - px(from));
      g.fillGradientStyle(0, 0, 0, 0, 1, 0, 1, 0).fillRect(px(at), px(from), half, px(to) - px(from));
    } else {
      g.fillGradientStyle(0, 0, 0, 0, 0, 0, 1, 1).fillRect(px(from), px(at) - half, px(to) - px(from), half);
      g.fillGradientStyle(0, 0, 0, 0, 1, 1, 0, 0).fillRect(px(from), px(at), px(to) - px(from), half);
    }
  }
  return g;
}
