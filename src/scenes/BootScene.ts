import Phaser from 'phaser';
import type { Session } from '../config/share';
import { hideBootNote, showBootNote } from '../ui/bootNote';
import { fetchClips } from '../ui/opening';
import { hasTitle } from '../ui/startScreen';
import { loadGameAssets, whenLoaded } from '../view/gameAssets';

/**
 * 첫 화면을 바로 띄우고, 그 뒤에서 게임의 그림과 소리를 받는다(2026-12-17). 다 받고 첫 화면을 띄우면 남색 화면이 오래 이어져 고장 난 것으로 보였다.
 * 이 장면은 멈추지 않고 계속 켜 둔다. 멈추면 받던 것도 멈춘다.
 * 먼저 나오는 오프닝의 영상을 먼저 받고 게임의 것을 받는다. 다른 방의 그림은 그 방에 들어갈 때 불러온다(PLAN 9.1).
 * 프레임을 불러오지 못해도 게임은 열리고, 토리는 코드로 그려진다(view/toriFrames.ts).
 */
export class BootScene extends Phaser.Scene {
  private readonly session: Session;

  constructor(session: Session) {
    super('Boot');
    this.session = session;
  }

  /** 디버그 모드에서 주소에 at(순간이동한 자리)이 있으면 타이틀을 건너뛰고 그 자리에서 바로 시작한다 */
  create(): void {
    const { session } = this;
    if (session.at || session.scene !== undefined || !hasTitle()) {
      loadGameAssets(this, session);
      void whenLoaded(showBootNote).then(() => {
        this.scene.get('Room').events.once(Phaser.Scenes.Events.CREATE, hideBootNote);
        this.scene.launch('Room');
      });
      return;
    }
    this.scene.launch('Start');
    void fetchClips().then(() => loadGameAssets(this, session));
  }
}
