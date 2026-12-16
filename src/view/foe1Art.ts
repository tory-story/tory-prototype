import type Phaser from 'phaser';
import { FOE1_FRAMES } from './foe1Pose';
import type { Foe1FrameName } from './foe1Pose';

// 그림을 base64로 코드에 넣지 않고 따로 된 파일로 내보낸다(backdrops.ts와 같은 방식)
const urls = import.meta.glob<string>('../assets/foe1/*.png', { eager: true, query: '?url&no-inline', import: 'default' });

/** 그림마다의 텍스처 이름 */
export const foe1Key = (frame: Foe1FrameName): string => `foe1-${frame}`;

const NAMES = Object.keys(FOE1_FRAMES) as Foe1FrameName[];

/**
 * 연출 담당이 그린 첫 전투 상대의 그림 20장(2026-12-16, 걷기 여섯과 공격 열넷)을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts).
 * 받은 파일을 그대로 쓴다. 어느 장을 언제 보일지는 view/foe1Pose.ts가 정하고, 여기 없는 이름의 파일은 읽지 않는다.
 */
export function queueFoe1Art(scene: Phaser.Scene): void {
  for (const name of NAMES) {
    const url = urls[`../assets/foe1/${name}.png`];
    if (url && !scene.textures.exists(foe1Key(name))) scene.load.image(foe1Key(name), url);
  }
}

/** 그림이 다 들어왔는지. 하나라도 없으면 예전처럼 네모로 그린다(view/duelView.ts) */
export function foe1Ready(scene: Phaser.Scene): boolean {
  return NAMES.every((name) => scene.textures.exists(foe1Key(name)));
}
