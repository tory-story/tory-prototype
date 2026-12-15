import type Phaser from 'phaser';

/**
 * 잘려 나간 토리의 꼬리 끝(2026-12-16 연출 담당의 회귀 연출, ui/rewindScene.ts). 토리 그림(assets/tori/walk-01.png)의 꼬리 끝을 비스듬히 잘라
 * 바닥에 눕힌 그림이다. 잘린 쪽이 왼쪽 아래다. 폭이 TAIL_TIP_WIDTH(m)가 되게 놓는다.
 */
const url = Object.values(import.meta.glob<string>('../assets/tori/tail-tip.png', { eager: true, query: '?url&no-inline', import: 'default' }))[0];

export const TAIL_TIP_KEY = 'tori-tail-tip';
export const TAIL_TIP_WIDTH = 0.5;

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts) */
export function queueTailTip(scene: Phaser.Scene): void {
  if (url && !scene.textures.exists(TAIL_TIP_KEY)) scene.load.image(TAIL_TIP_KEY, url);
}
