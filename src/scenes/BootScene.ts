import Phaser from 'phaser';
import { preloadBackdrops } from '../view/backdrops';

/** 그림과 소리를 불러온 뒤 첫 화면으로 넘어간다 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    preloadBackdrops(this);
  }

  create(): void {
    this.scene.start('Start');
  }
}
