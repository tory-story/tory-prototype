import Phaser from 'phaser';
import { VIEW_HEIGHT, VIEW_WIDTH } from './config/defaults';
import { parseShare } from './config/share';
import { initPhysics } from './physics/world';
import { BootScene } from './scenes/BootScene';
import { MapScene } from './scenes/MapScene';
import { RoomScene } from './scenes/RoomScene';
import { StartScene } from './scenes/StartScene';

async function start(): Promise<void> {
  await initPhysics();
  // 팀용 주소(main)의 빌드는 디버그 키를 끈 채로 연다. 주소에 ?debug=1을 붙이면 켜진다(PLAN 7.10).
  const session = parseShare(location.search, !__BUILD_VERSION__.startsWith('main'));
  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    backgroundColor: '#20262d',
    scale: {
      parent: 'game',
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: VIEW_WIDTH,
      height: VIEW_HEIGHT,
    },
    // 프레임 시간을 다듬지 않은 값으로 받는다. 고정 스텝과 보간은 physics/world.ts가 한다.
    fps: { smoothStep: false },
    // 키는 view/inputReader.ts가 KeyboardEvent.code로 직접 받는다
    input: { keyboard: false },
    // 효과음은 view/soundPlayer.ts가 낸다(PLAN 3.1). 브라우저는 첫 키나 클릭 전에는 소리를 막아, 타이틀 화면에서 시작하는 입력에 풀린다
    banner: false,
    scene: [new BootScene(session), new StartScene(), new RoomScene(session), new MapScene()],
  });
  // 개발 서버에서만 브라우저 도구로 화면을 확대해 보려고 건다. 배포 빌드에는 들어가지 않는다.
  if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
}

// 주소에 ?records=1이 있으면 게임 대신 플레이테스트 기록 보기를 연다(src/ui/recordsView.ts). 게임을 불러오지 않는다
const showRecordsOnly = new URLSearchParams(location.search).get('records') === '1';
(showRecordsOnly
  ? import('./ui/recordsView').then(({ showRecords }) => showRecords(document.body))
  : start()
).catch((error: unknown) => {
  console.error(error);
  document.getElementById('load-error')?.classList.add('shown');
});
