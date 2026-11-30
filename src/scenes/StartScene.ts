import Phaser from 'phaser';
import { switchScheme } from '../config/presets';
import type { Session } from '../config/share';
import { StartScreen } from '../ui/startScreen';

/** 타이틀 그림은 페이지를 연 뒤 처음 한 번만 띄운다. 게임에서 첫 화면으로 나오면 고르는 화면부터 보인다. */
let titleShown = false;

/** 타이틀과 조작 방식을 고르는 첫 화면. 화면은 DOM으로 올린다. */
export class StartScene extends Phaser.Scene {
  private readonly session: Session;

  constructor(session: Session) {
    super('Start');
    this.session = session;
  }

  create(): void {
    const { session } = this;
    const root = document.getElementById('hud') as HTMLElement;
    const showTitle = !titleShown;
    titleShown = true;
    const screen = new StartScreen(root, session.scheme, __BUILD_VERSION__, showTitle, (scheme) => {
      switchScheme(session.config, session.scheme, scheme);
      session.scheme = scheme;
      this.scene.start('Room');
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => screen.destroy());
  }
}
