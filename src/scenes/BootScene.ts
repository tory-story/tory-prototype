import Phaser from 'phaser';
import type { Session } from '../config/share';
import { roomByNumber } from '../rooms/rooms';
import { queueBackdrops } from '../view/backdrops';
import { queueCaterpillarArt } from '../view/caterpillarArt';
import { queuePassageArt } from '../view/entranceView';
import { queueMidBossArt } from '../view/midBossArt';
import { queueTailTip } from '../view/tailTip';
import { queueEdgeProps } from '../view/edgePropsView';
import { queueHoistArt } from '../view/hoistArt';
import { queueLiftArt } from '../view/liftArt';
import { queueFoe1Art } from '../view/foe1Art';
import { queueNaruArt } from '../view/naruArt';
import { queuePropPictures } from '../view/propPictures';
import { queueSounds } from '../view/soundPlayer';
import { queueToriFrames } from '../view/toriFrames';
import { queueVillageLeaf } from '../view/villageLeaves';
import { queueWalkerArt } from '../view/walkerFigure';
import { queueWeaponArt } from '../view/weaponArt';

/**
 * 처음 여는 방의 그림과 토리의 움직임 프레임을 불러온 뒤 첫 화면으로 넘어간다. 다른 방의 그림은 그 방에 들어갈 때 불러온다(PLAN 9.1).
 * 프레임을 불러오지 못해도 게임은 열리고, 토리는 코드로 그려진다(view/toriFrames.ts).
 */
export class BootScene extends Phaser.Scene {
  private readonly session: Session;

  constructor(session: Session) {
    super('Boot');
    this.session = session;
  }

  preload(): void {
    queueBackdrops(this, roomByNumber(this.session.room));
    queueToriFrames(this);
    queueNaruArt(this);
    // 첫 전투 상대는 고른 그림만 불러온다(설정의 frames.midBoss)
    if (this.session.config.frames.midBoss) queueMidBossArt(this);
    else queueFoe1Art(this);
    queueTailTip(this);
    queueEdgeProps(this);
    queueLiftArt(this);
    queueHoistArt(this);
    queueCaterpillarArt(this);
    queueWeaponArt(this);
    queueWalkerArt(this);
    queuePropPictures(this);
    queueVillageLeaf(this);
    queuePassageArt(this);
    queueSounds(this);
  }

  /** 디버그 모드에서 주소에 at(순간이동한 자리)이 있으면 타이틀을 건너뛰고 그 자리에서 바로 시작한다 */
  create(): void {
    this.scene.start(this.session.at || this.session.scene !== undefined ? 'Room' : 'Start');
  }
}
