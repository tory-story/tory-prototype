import Phaser from 'phaser';
import type { Session } from '../config/share';
import { roomByNumber } from '../rooms/rooms';
import { queueBackdrops } from './backdrops';
import { queueCaterpillarArt } from './caterpillarArt';
import { queueEdgeProps } from './edgePropsView';
import { queuePassageArt } from './entranceView';
import { queueFoe1Art } from './foe1Art';
import { queueHoistArt } from './hoistArt';
import { queueLiftArt } from './liftArt';
import { queueMidBossArt } from './midBossArt';
import { queueNaruArt } from './naruArt';
import { queuePropPictures } from './propPictures';
import { queueSounds } from './soundPlayer';
import { queueTailTip } from './tailTip';
import { queueToriFrames } from './toriFrames';
import { queueVillageLeaf } from './villageLeaves';
import { queueWalkerArt } from './walkerFigure';
import { queueWeaponArt } from './weaponArt';

/**
 * 방 장면이 쓰는 그림과 소리(합쳐 약 40MB)를 받는다. 첫 화면과 오프닝이 떠 있는 동안 뒤에서 받고, 방 장면은 다 받은 뒤에 연다.
 * 덜 받은 채 방을 열면 없는 그림을 코드로 그리므로(view/toriFrames.ts) whenLoaded를 꼭 기다린다.
 */
let share = 0;
let finished = false;
let finish: () => void = () => undefined;
const loaded = new Promise<void>((resolve) => (finish = resolve));

/** 받기 시작한다. scene은 다 받을 때까지 멈추지 않는 장면(BootScene)이어야 한다. 장면이 멈추면 받던 것도 멈춘다 */
export function loadGameAssets(scene: Phaser.Scene, session: Session): void {
  queueBackdrops(scene, roomByNumber(session.room));
  queueToriFrames(scene);
  queueNaruArt(scene);
  // 첫 전투 상대는 고른 그림만 불러온다(설정의 frames.midBoss)
  if (session.config.frames.midBoss) queueMidBossArt(scene);
  else queueFoe1Art(scene);
  queueTailTip(scene);
  queueEdgeProps(scene);
  queueLiftArt(scene);
  queueHoistArt(scene);
  queueCaterpillarArt(scene);
  queueWeaponArt(scene);
  queueWalkerArt(scene);
  queuePropPictures(scene);
  queueVillageLeaf(scene);
  queuePassageArt(scene);
  queueSounds(scene);
  scene.load.on(Phaser.Loader.Events.PROGRESS, (value: number) => (share = value));
  scene.load.once(Phaser.Loader.Events.COMPLETE, () => {
    finished = true;
    finish();
  });
  scene.load.start();
}

/** 다 받을 때까지 기다린다. 이미 받았으면 바로 돌아온다. 기다리는 동안 onWait에 받은 만큼(0~1)을 알린다 */
export async function whenLoaded(onWait: (share: number) => void): Promise<void> {
  if (finished) return;
  onWait(share);
  const timer = window.setInterval(() => onWait(share), 200);
  await loaded;
  window.clearInterval(timer);
}
