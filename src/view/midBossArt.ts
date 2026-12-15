import Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Opponent } from '../sim/opponent';

/**
 * 첫 전투 상대(#8, 중간보스)의 그림(2026-12-16 연출 담당). 서 있는 그림 한 장과 뛰는 그림 여섯 장(GIF, 한 장 0.07초)이다.
 * 서 있는 그림은 흰 바탕을 빼고 둘레를 잘랐고, 뛰는 그림은 머리 크기가 서 있는 그림과 같게 줄여 장마다 같은 네모로 잘라 발 자리를 맞췄다.
 * 모두 1m가 MID_BOSS_PX_PER_M px이고, 그림은 왼쪽을 본다. 움직이면 뛰는 그림을, 멈춰 있으면 서 있는 그림을 띄운다.
 */
const stillUrl = Object.values(
  import.meta.glob<string>('../assets/midboss/still.png', { eager: true, query: '?url&no-inline', import: 'default' }),
)[0];
const runUrls = Object.entries(import.meta.glob<string>('../assets/midboss/run-*.png', { eager: true, query: '?url&no-inline', import: 'default' }))
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([, url]) => url);

const STILL_KEY = 'midboss-still';
const RUN_KEYS = runUrls.map((_, i) => `midboss-run-${i + 1}`);

/** 그림의 해상도. 서 있는 그림의 키가 1.3m(260px)다 */
const MID_BOSS_PX_PER_M = 200;
/** 장마다의 몸 가운데(x)와 발밑(y), 그림 px. 몸 가운데를 판정 상자의 가운데에, 발밑을 상자의 밑변에 둔다. 그림에서 잰 자리값이다 */
const STILL = { centerX: 224, feet: 260, width: 490 };
const RUN = { centerX: 207, feet: 222, width: 410 };
/** 뛰는 그림 한 장의 시간(초, GIF와 같다) */
const RUN_FRAME_SECONDS = 0.07;
/** 이보다 빠르게 움직이면(m/s) 뛰는 그림을 띄운다 */
const MOVING_SPEED = 0.3;

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts) */
export function queueMidBossArt(scene: Phaser.Scene): void {
  if (stillUrl && !scene.textures.exists(STILL_KEY)) scene.load.image(STILL_KEY, stillUrl);
  runUrls.forEach((url, i) => {
    if (!scene.textures.exists(RUN_KEYS[i])) scene.load.image(RUN_KEYS[i], url);
  });
}

/** 판정 상자에 맞춰 중간보스 그림 한 장을 놓는다. 그림을 아직 불러오지 못했으면 false를 내, 예전처럼 코드로 그리게 한다 */
export class MidBossFigure {
  private readonly image: Phaser.GameObjects.Image;
  private time = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    depth: number,
  ) {
    this.image = scene.add.image(0, 0, STILL_KEY).setDepth(depth).setVisible(false);
  }

  static ready(scene: Phaser.Scene): boolean {
    return scene.textures.exists(STILL_KEY) && RUN_KEYS.every((key) => scene.textures.exists(key));
  }

  /**
   * center는 판정 상자의 가운데(m), speed는 옆으로 움직이는 빠르기(m/s)다. tint가 있으면 그 색을 더하거나(add, 맞은 순간) 곱한다(불, 독).
   * 쓰러졌으면 흐려진다(alpha)
   */
  draw(foe: Opponent, center: { x: number; y: number }, speed: number, dt: number, tint: { color: number; add: boolean } | null, alpha: number): void {
    this.time += dt;
    const moving = Math.abs(speed) > MOVING_SPEED && !foe.defeated;
    const frame = moving ? RUN : STILL;
    const key = moving ? RUN_KEYS[Math.floor(this.time / RUN_FRAME_SECONDS) % RUN_KEYS.length] : STILL_KEY;
    const scale = toPx(1) / MID_BOSS_PX_PER_M;
    // 그림은 왼쪽을 본다. 오른쪽을 보면 뒤집는다
    const flip = foe.facing > 0;
    const originX = (flip ? frame.width - frame.centerX : frame.centerX) / frame.width;
    const height = this.scene.textures.get(key).getSourceImage().height;
    this.image
      .setTexture(key)
      .setFlipX(flip)
      .setOrigin(originX, frame.feet / height)
      .setScale(scale)
      .setPosition(toPx(center.x), toPx(center.y + foe.height / 2))
      .setAlpha(alpha)
      .setVisible(true);
    if (!tint) this.image.clearTint();
    else this.image.setTint(tint.color).setTintMode(tint.add ? Phaser.TintModes.ADD : Phaser.TintModes.MULTIPLY);
  }

  hide(): void {
    this.image.setVisible(false);
  }

  destroy(): void {
    this.image.destroy();
  }
}
