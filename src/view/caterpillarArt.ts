import type Phaser from 'phaser';
import type { BushArt } from '../config/caterpillars';

// 그림을 base64로 코드에 넣지 않고 따로 된 파일로 내보낸다(backdrops.ts와 같은 방식)
const urls = import.meta.glob<string>('../assets/caterpillar/*.png', { eager: true, query: '?url&no-inline', import: 'default' });

export const bushKey = (art: BushArt): string => `caterpillar-bush-${art}`;
export const crawlKey = (frame: number): string => `caterpillar-crawl-${frame}`;
export const coverKey = (frame: 1 | 2): string => `caterpillar-cover-${frame}`;

const NAMES = Object.keys(urls).map((path) => path.slice(path.lastIndexOf('/') + 1, -'.png'.length));

/** 첫 전투의 덤불과 애벌레 그림(2026-12-16)을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts) */
export function queueCaterpillarArt(scene: Phaser.Scene): void {
  for (const name of NAMES) {
    const key = `caterpillar-${name}`;
    if (!scene.textures.exists(key)) scene.load.image(key, urls[`../assets/caterpillar/${name}.png`]);
  }
}

/** 그림이 다 들어왔는지. 하나라도 없으면 덤불은 그리지 않고, 애벌레의 자리에는 옅은 덩이만 띄운다(view/caterpillarView.ts) */
export function caterpillarReady(scene: Phaser.Scene): boolean {
  return NAMES.length > 0 && NAMES.every((name) => scene.textures.exists(`caterpillar-${name}`));
}
