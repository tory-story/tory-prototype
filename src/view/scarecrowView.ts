import type Phaser from 'phaser';
import { SCARECROW_PICTURE, scarecrowPlace } from '../art/propPictures';
import { scarecrowPaints } from '../art/scarecrow';
import type { GameConfig } from '../config/defaults';
import type { Simulation } from '../sim/simulation';
import { makePicture, pictureReady, showPicture } from './propPictures';
import { PropSurface } from './propSurface';

/**
 * #1의 허수아비를 그린다(sim/scarecrow.ts). 허수아비는 개발 담당이 나노바나나3로 만든 그림이고(art/propPictures.ts),
 * 그림을 불러오지 못했으면 코드로 그린 도형이다(art/scarecrow.ts).
 */

/** 허수아비를 그리는 순서. 대화하는 인물(-8)보다 뒤, 돌담(-8.5)보다 앞이다. */
const SCARECROW_DEPTH = -8.2;

export class ScarecrowView {
  private readonly scene: Phaser.Scene;
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  /** 허수아비마다의 그림과, 그림을 불러오지 못했을 때 코드로 칠하는 캔버스. 처음 그릴 때 만든다 */
  private readonly scarecrows: { picture: Phaser.GameObjects.Image | null; surface: PropSurface | null }[];

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.scene = scene;
    this.sim = sim;
    this.config = config;
    this.scarecrows = sim.scarecrows.map(() => ({ picture: null, surface: null }));
  }

  update(): void {
    this.sim.scarecrows.forEach((scarecrow, i) => {
      const { x, y, height } = scarecrow.data;
      const pose = { x, y, height, angle: scarecrow.angle, flash: scarecrow.flash > 0 ? 1 : 0 };
      const look = this.scarecrows[i];
      if (pictureReady(this.scene, SCARECROW_PICTURE)) {
        look.picture ??= makePicture(this.scene, SCARECROW_PICTURE, SCARECROW_DEPTH);
        showPicture(look.picture, scarecrowPlace(pose));
        look.surface?.hide();
        return;
      }
      look.picture?.setVisible(false);
      look.surface ??= new PropSurface(this.scene, height * 2.2, SCARECROW_DEPTH);
      // 흔들리는 동안은 1도 남짓마다 다시 칠한다(known-issues 92번)
      const stamp = `${Math.round(scarecrow.angle * 60)}:${pose.flash}`;
      look.surface.show({ x, y: y - height * 0.6 }, () => scarecrowPaints(pose), this.config.look.detail, 1, stamp);
    });
  }

  destroy(): void {
    for (const { picture, surface } of this.scarecrows) {
      picture?.destroy();
      surface?.destroy();
    }
  }
}
