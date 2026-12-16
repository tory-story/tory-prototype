import Phaser from 'phaser';
import { toPx } from '../physics/world';
import { mix } from './hazardView';
import { OPEN_COLOR } from './openingMark';

/** 몸에 덮는 색. 예고의 주황, 빈틈의 흐린 색, 막힌 타의 회색이다 */
export interface FigureTint {
  color: number;
  alpha: number;
}

/** 빈틈 동안 몸 둘레에 두르는 하얀 테. 같은 그림을 하얗게 칠해 둘레로 copies번 조금씩 밀어 뒤에 겹친다 */
const RIM = { copies: 12, width: 0.05 };

/**
 * 그림 한 장으로 그린 상대에 다른 상대와 같은 뜻의 표시를 붙인다(2026-12-16). 몸 위에 색 한 겹을 덮고, 빈틈 동안 둘레에 하얀 테를 두른다.
 * 몸의 그림이 장마다 바뀌고 뒤집혀도 놓인 모습을 그대로 따라간다. 머리 위의 별은 view/openingMark.ts가 그린다.
 */
export class FigureMarks {
  private readonly cover: Phaser.GameObjects.Image;
  private readonly rims: Phaser.GameObjects.Image[];

  /** depth는 몸 그림의 깊이다. 테는 바로 뒤, 덮는 색은 바로 앞에 둔다. rim은 테의 색이다(길의 몬스터는 예고의 빛으로 쓴다) */
  constructor(scene: Phaser.Scene, key: string, depth: number, rim: number = OPEN_COLOR) {
    const make = (at: number): Phaser.GameObjects.Image => scene.add.image(0, 0, key).setDepth(at).setTintMode(Phaser.TintModes.FILL).setVisible(false);
    this.rims = Array.from({ length: RIM.copies }, () => make(depth - 0.1).setTint(rim));
    this.cover = make(depth + 0.1);
  }

  /** 이번 프레임에 놓은 몸(body)에 맞춘다. tint가 있으면 그 색을 덮고, open이면 테를 두른다 */
  update(body: Phaser.GameObjects.Image, tint: FigureTint | null, open: boolean): void {
    const follow = (image: Phaser.GameObjects.Image, dx = 0, dy = 0): void => {
      if (image.texture.key !== body.texture.key) image.setTexture(body.texture.key);
      image
        .setFlipX(body.flipX)
        .setOrigin(body.originX, body.originY)
        .setPosition(body.x + dx, body.y + dy)
        .setScale(body.scaleX, body.scaleY)
        .setRotation(body.rotation);
    };
    this.cover.setVisible(tint !== null);
    if (tint) {
      follow(this.cover);
      this.cover.setTint(tint.color).setAlpha(tint.alpha);
    }
    this.rims.forEach((image, i) => {
      image.setVisible(open);
      if (!open) return;
      const angle = (i / RIM.copies) * Math.PI * 2;
      follow(image, toPx(Math.cos(angle) * RIM.width), toPx(Math.sin(angle) * RIM.width));
    });
  }

  destroy(): void {
    for (const object of [this.cover, ...this.rims]) object.destroy();
  }
}

/**
 * 2페이즈의 홍조(설계 문서의 "몸에 진한 핑크 홍조"). 그림의 색에 곱해 분홍을 진하게 하고, 1초에 hz번 더 붉어졌다 돌아온다.
 * 예고의 주황 깜빡임보다 훨씬 느려 헷갈리지 않는다
 */
const FLUSH = { calm: 0xffc4dc, deep: 0xff9cc0, hz: 0.9 };

/** 지금의 홍조 색. 그림에 곱한다 */
export function flushTint(time: number): number {
  return mix(FLUSH.calm, FLUSH.deep, 0.5 - 0.5 * Math.cos(time * FLUSH.hz * Math.PI * 2));
}
