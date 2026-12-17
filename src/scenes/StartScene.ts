import Phaser from 'phaser';
import { isMuted } from '../audio/mute';
import { musicLevels } from '../audio/music';
import { chooseEasy } from '../config/share';
import type { Session } from '../config/share';
import { withUserVolume } from '../config/userSettings';
import { hideBootNote, showBootNote } from '../ui/bootNote';
import { IDLE_EVENT } from '../ui/idleReset';
import { playOpening } from '../ui/opening';
import { hasTitle, StartScreen } from '../ui/startScreen';
import { whenLoaded } from '../view/gameAssets';
import { MusicPlayer } from '../view/musicPlayer';
import { SoundPlayer } from '../view/soundPlayer';

/**
 * 타이틀 화면. 화면은 DOM으로 올린다. 아무 키나 누르면 게임이 시작된다.
 * 꼬리 조작 방식은 묻지 않는다(2026-12-05 사용자 결정). 주소의 ?scheme=나 튜닝 패널에서 고른 방식이 그대로 이어지고, 기본은 B다.
 * 설정 화면을 여는 동안에는 길의 배경음악을 틀어, 바꾼 소리 크기를 들으며 고르게 한다.
 */
export class StartScene extends Phaser.Scene {
  private readonly session: Session;
  private music: MusicPlayer | null = null;
  private settingsOpen = false;

  constructor(session: Session) {
    super('Start');
    this.session = session;
  }

  create(): void {
    this.settingsOpen = false;
    // 곡을 미리 받아 둔다(view/musicPlayer.ts)
    this.music = new MusicPlayer(this);
    if (!hasTitle()) {
      this.scene.start('Room', { fromOpening: false });
      return;
    }
    if (isMuted()) this.sound.mute = true;
    const sounds = new SoundPlayer(this, () => withUserVolume(this.session.config.sound));
    const root = document.getElementById('hud') as HTMLElement;
    let opening = false;
    // 타이틀 메뉴에서 게임 시작을 고르면 오프닝 씬을 틀고, 끝나거나 건너뛰면 게임을 시작한다(2026-12-14 연출 담당, src/ui/opening.ts).
    // 방 장면은 넘긴 값을 다음 start까지 들고 있으므로(Phaser Systems.start) 두 길 모두 fromOpening을 적는다
    const start = (easy: boolean): void => {
      opening = true;
      chooseEasy(this.session, easy);
      // 게임의 그림과 소리는 첫 화면과 오프닝 뒤에서 받는다(scenes/BootScene.ts). 오프닝을 일찍 건너뛰어 덜 받았으면 "불러오는 중"을 띄우고 기다린다
      void playOpening(root)
        .then(() => whenLoaded(showBootNote))
        .then(() => {
          hideBootNote();
          this.scene.start('Room', { fromOpening: true });
        });
    };
    const screen = new StartScreen(root, this.session.easy ?? false, start, {
      settingsOpen: (open) => (this.settingsOpen = open),
      volumeChanged: (name) => name !== 'music' && sounds.play('swing'),
    });
    // 전시용 주소에서 메뉴나 설정을 열어 둔 채 떠났으면 처음 모습으로 돌린다. 오프닝은 끊지 않는다
    const onIdle = (): void => {
      if (!opening && !screen.fresh) this.scene.restart();
    };
    this.game.events.on(IDLE_EVENT, onIdle);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(IDLE_EVENT, onIdle);
      screen.destroy();
      sounds.destroy();
      this.music?.destroy();
      this.music = null;
    });
  }

  override update(_time: number, deltaMs: number): void {
    const scene = { fighting: false, downed: false, silent: !this.settingsOpen };
    this.music?.update(musicLevels(scene, withUserVolume(this.session.config.sound)), deltaMs / 1000, 0.5);
  }
}
