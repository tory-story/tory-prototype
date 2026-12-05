import Phaser from 'phaser';
import { hasTitle, StartScreen } from '../ui/startScreen';

/**
 * 타이틀 화면. 화면은 DOM으로 올린다. 아무 키나 누르면 게임이 시작된다.
 * 꼬리 조작 방식은 묻지 않는다(2026-12-05 사용자 결정). 주소의 ?scheme=나 튜닝 패널에서 고른 방식이 그대로 이어지고, 기본은 B다.
 */
export class StartScene extends Phaser.Scene {
  constructor() {
    super('Start');
  }

  create(): void {
    if (!hasTitle()) {
      this.scene.start('Room');
      return;
    }
    const root = document.getElementById('hud') as HTMLElement;
    const screen = new StartScreen(root, () => this.scene.start('Room'));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => screen.destroy());
  }
}
