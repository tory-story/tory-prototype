import Phaser from 'phaser';
import { fetchMusic } from '../view/musicPlayer';
import { playOpening } from '../ui/opening';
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
    fetchMusic();
    if (!hasTitle()) {
      this.scene.start('Room', { fromOpening: false });
      return;
    }
    const root = document.getElementById('hud') as HTMLElement;
    // 타이틀 메뉴에서 게임 시작을 고르면 오프닝 씬을 틀고, 끝나거나 건너뛰면 게임을 시작한다(2026-12-14 연출 담당, src/ui/opening.ts).
    // 방 장면은 넘긴 값을 다음 start까지 들고 있으므로(Phaser Systems.start) 두 길 모두 fromOpening을 적는다
    const screen = new StartScreen(root, () => void playOpening(root).then(() => this.scene.start('Room', { fromOpening: true })));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => screen.destroy());
  }
}
