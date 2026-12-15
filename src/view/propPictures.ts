import Phaser from 'phaser';
import { PICTURE_PX_PER_M, PROP_PICTURES } from '../art/propPictures';
import type { PicturePlace, PropPicture } from '../art/propPictures';
import { toPx } from '../physics/world';

/**
 * 그림 파일로 그리는 길의 물건(art/propPictures.ts)을 불러오고 놓는다. 허수아비는 view/scarecrowView.ts가, 줄기 벽과 밧줄 발은
 * view/breakableView.ts가 쓴다.
 */

// 그림을 base64로 코드에 넣지 않고 따로 된 파일로 내보낸다(weaponArt.ts와 같은 방식)
const FILES = import.meta.glob<string>('../assets/props/*.png', { eager: true, query: '?url&no-inline', import: 'default' });

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts). */
export function queuePropPictures(scene: Phaser.Scene): void {
  for (const picture of PROP_PICTURES) {
    const url = FILES[`../assets/${picture.key}`];
    if (url && !scene.textures.exists(picture.key)) scene.load.image(picture.key, url);
  }
}

/** 그림을 불러왔는지 */
export function pictureReady(scene: Phaser.Scene, picture: PropPicture): boolean {
  return scene.textures.exists(picture.key);
}

/** 그림 한 장을 만든다. 처음에는 숨겨 둔다. 그림을 불러온 뒤에 부른다. */
export function makePicture(scene: Phaser.Scene, picture: PropPicture, depth: number): Phaser.GameObjects.Image {
  return scene.add.image(0, 0, picture.key).setDepth(depth).setVisible(false);
}

/** place대로 그림을 놓는다. 쓰는 줄만 잘라 보이고, 색은 TintModes.MULTIPLY_TWO로 바꾼다(art/propPictures.ts의 pictureTint). */
export function showPicture(image: Phaser.GameObjects.Image, place: PicturePlace): void {
  const { picture, rows, at, pivot, scaleX, scaleY, rotation, alpha, tint } = place;
  if (alpha <= 0.004) {
    image.setVisible(false);
    return;
  }
  const k = toPx(1) / PICTURE_PX_PER_M;
  image
    .setCrop(0, rows[0], picture.width, rows[1] - rows[0])
    .setOrigin(pivot.x / picture.width, pivot.y / picture.height)
    .setPosition(toPx(at.x), toPx(at.y))
    .setScale(k * scaleX, k * scaleY)
    .setRotation(rotation)
    .setAlpha(Math.min(1, alpha))
    .setTint(tint.multiply)
    .setTint2(tint.lift)
    .setTintMode(Phaser.TintModes.MULTIPLY_TWO)
    .setVisible(true);
}
