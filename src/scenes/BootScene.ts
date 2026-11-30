import Phaser from 'phaser';
import type { Session } from '../config/share';
import { roomByNumber } from '../rooms/rooms';
import { queueBackdrops } from '../view/backdrops';

/** 처음 여는 방의 그림을 불러온 뒤 첫 화면으로 넘어간다. 다른 방의 그림은 그 방에 들어갈 때 불러온다(PLAN 9.1). */
export class BootScene extends Phaser.Scene {
  private readonly session: Session;

  constructor(session: Session) {
    super('Boot');
    this.session = session;
  }

  preload(): void {
    queueBackdrops(this, roomByNumber(this.session.room));
  }

  create(): void {
    this.scene.start('Start');
  }
}
