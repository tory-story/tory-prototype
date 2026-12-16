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
/** 같은 방법으로 불러 두는 그림. 폐품공장 입구의 철문 틀과 조각(view/factoryGateView.ts) */
const EXTRA_PROPS = ['factory-gate', 'factory-gate-leaf-left', 'factory-gate-leaf-right', 'factory-gate-bar', 'factory-gate-lock-off', 'factory-fog-left', 'factory-fog-right', 'factory-front', 'key-door-closed', 'key-door-open', 'keycard'];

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
      .setDepth(EDGE_DEPTH)
      .setName(file);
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
  drawOpenEdges(g, room);
  return g;
}

/** 맵 그림의 끊긴 가장자리를 안쪽으로 검게 누르는 폭(피그마 px)과, 옆 그림이 있는지 재는 간격(피그마 px) */
const OPEN_EDGE = { width: 200, step: 40 };

/**
 * 맵 그림의 가장자리 가운데 옆에 다른 그림이 붙어 있지 않은 곳을 안쪽으로 검게 누른다(2026-12-16 연출 담당). 가장자리에서 100% 검정이고
 * OPEN_EDGE.width만큼 들어가며 투명해진다. 맵 사이 끊긴 자리가 뚝 잘려 보이지 않게 한다
 */
function drawOpenEdges(g: Phaser.GameObjects.Graphics, room: RoomData): void {
  const pictures = room.backdrops ?? [];
  const px = (v: number): number => toPx(v / FIGMA_PX_PER_M);
  const fig = (m: number): number => m * FIGMA_PX_PER_M;
  const covered = (x: number, y: number, self: (typeof pictures)[number]): boolean =>
    pictures.some((other) => other !== self && x >= other.x && x <= other.x + other.width && y >= other.y && y <= other.y + other.height);
  const w = OPEN_EDGE.width / FIGMA_PX_PER_M;
  for (const picture of pictures) {
    const { x, y, width, height } = picture;
    const eps = 0.05;
    // 네 가장자리를 step 간격으로 훑어, 바깥쪽 바로 옆이 다른 그림에 들지 않는 토막을 모은다
    const runs = (length: number, outside: (t: number) => { x: number; y: number }): [number, number][] => {
      const step = OPEN_EDGE.step / FIGMA_PX_PER_M;
      const found: [number, number][] = [];
      let start: number | null = null;
      for (let t = 0; t <= length + 1e-6; t += step) {
        const p = outside(Math.min(t, length));
        const open = !covered(p.x, p.y, picture);
        if (open && start === null) start = t;
        if (!open && start !== null) {
          found.push([start, t]);
          start = null;
        }
      }
      if (start !== null) found.push([start, length]);
      return found;
    };
    for (const [a, b] of runs(height, (t) => ({ x: x - eps, y: y + t }))) {
      g.fillGradientStyle(0, 0, 0, 0, 1, 0, 1, 0).fillRect(px(fig(x)), px(fig(y + a)), px(fig(w)), px(fig(b - a)));
    }
    for (const [a, b] of runs(height, (t) => ({ x: x + width + eps, y: y + t }))) {
      g.fillGradientStyle(0, 0, 0, 0, 0, 1, 0, 1).fillRect(px(fig(x + width - w)), px(fig(y + a)), px(fig(w)), px(fig(b - a)));
    }
    for (const [a, b] of runs(width, (t) => ({ x: x + t, y: y - eps }))) {
      g.fillGradientStyle(0, 0, 0, 0, 1, 1, 0, 0).fillRect(px(fig(x + a)), px(fig(y)), px(fig(b - a)), px(fig(w)));
    }
    for (const [a, b] of runs(width, (t) => ({ x: x + t, y: y + height + eps }))) {
      g.fillGradientStyle(0, 0, 0, 0, 0, 0, 1, 1).fillRect(px(fig(x + a)), px(fig(y + height - w)), px(fig(b - a)), px(fig(w)));
    }
  }
}
