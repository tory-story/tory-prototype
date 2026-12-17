import Phaser from 'phaser';
import { mute } from './audio/mute';
import { chooseEasy, parseShare } from './config/share';
import { resetSettings } from './config/userSettings';
import { initPhysics } from './physics/world';
import { BootScene } from './scenes/BootScene';
import { MapScene } from './scenes/MapScene';
import { RoomScene } from './scenes/RoomScene';
import { StartScene } from './scenes/StartScene';
import { hideBootNote } from './ui/bootNote';
import { IDLE_EVENT, idleSeconds, watchIdle } from './ui/idleReset';
import { fitView, hudScale } from './ui/viewFit';

/** 게임 화면의 상자(#game)를 창에 맞춰 놓고, 게임이 그릴 화면 크기를 준다. 왼쪽 위에 붙는 DOM은 --game-left와 --game-top으로 이 상자를 따라가고, 꼬리와 체력 그림은 --hud-scale로 화면과 함께 커진다(style.css). */
function placeGame(): { width: number; height: number } {
  const fit = fitView(window.innerWidth, window.innerHeight);
  const { frame, view } = fit;
  const box = document.getElementById('game');
  if (box) Object.assign(box.style, { left: `${frame.x}px`, top: `${frame.y}px`, width: `${frame.width}px`, height: `${frame.height}px` });
  document.documentElement.style.setProperty('--game-left', `${frame.x}px`);
  document.documentElement.style.setProperty('--game-top', `${frame.y}px`);
  document.documentElement.style.setProperty('--hud-scale', hudScale(fit).toFixed(4));
  return view;
}

async function start(): Promise<void> {
  await initPhysics();
  // 팀용 주소(main)의 빌드는 디버그 키를 끈 채로 연다. 주소에 ?debug=1을 붙이면 켜진다(PLAN 7.10).
  const session = parseShare(location.search, !__BUILD_VERSION__.startsWith('main'));
  const openedEasy = session.easy ?? false;
  // 전시용 주소(?expo=2)에서는 입력이 2분 없으면 첫 화면으로 돌아가고 설정도 처음 값으로 돌린다
  const idle = idleSeconds(location.search);
  const inRoom = (): boolean => game.scene.isActive('Room') || game.scene.isPaused('Room');
  if (idle !== null) {
    watchIdle(idle, inRoom, () => {
      resetSettings();
      chooseEasy(session, openedEasy);
      game.events.emit(IDLE_EVENT);
    });
  }
  const game: Phaser.Game = new Phaser.Game({
    type: Phaser.WEBGL,
    backgroundColor: '#20262d',
    scale: {
      parent: 'game',
      // 캔버스의 비율을 상자와 같게 주고, 반올림으로 1px이 안 되게 남는 틈은 상자를 덮어 없앤다(넘치는 쪽은 #game이 자른다)
      mode: Phaser.Scale.ENVELOP,
      autoCenter: Phaser.Scale.NO_CENTER,
      ...placeGame(),
    },
    // 프레임 시간을 다듬지 않은 값으로 받는다. 고정 스텝과 보간은 physics/world.ts가 한다.
    fps: { smoothStep: false },
    // 키는 view/inputReader.ts가 KeyboardEvent.code로 직접 받는다
    input: { keyboard: false },
    // 효과음은 view/soundPlayer.ts가 낸다(PLAN 3.1). 브라우저는 첫 키나 클릭 전에는 소리를 막아, 타이틀 화면에서 시작하는 입력에 풀린다
    banner: false,
    scene: [new BootScene(session), new StartScene(session), new RoomScene(session), new MapScene()],
  });
  // Claude는 브라우저에서 스크립트로 키를 보내 확인한다. 그때는 소리를 내지 않는다(audio/mute.ts)
  if (session.debug) window.addEventListener('keydown', ({ isTrusted }) => { if (!isTrusted) mute(); }, true);
  // 창 크기가 바뀌면 보이는 범위를 다시 정한다. 카메라의 크기는 Phaser가 따라 바꾼다
  window.addEventListener('resize', () => {
    const { width, height } = placeGame();
    game.scale.getParentBounds();
    game.scale.setGameSize(width, height);
  });
  // 개발 서버에서만 브라우저 도구로 화면을 확대해 보려고 건다. 배포 빌드에는 들어가지 않는다.
  if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
}

// 주소에 ?records=1이 있으면 게임 대신 플레이테스트 기록 보기를 연다(src/ui/recordsView.ts). 게임을 불러오지 않는다
const showRecordsOnly = new URLSearchParams(location.search).get('records') === '1';
(showRecordsOnly
  ? import('./ui/recordsView').then(({ showRecords }) => {
      hideBootNote();
      showRecords(document.body);
    })
  : start()
).catch((error: unknown) => {
  console.error(error);
  document.getElementById('load-error')?.classList.add('shown');
});
