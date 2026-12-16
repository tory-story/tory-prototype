import Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { keyOf } from './edgePropsView';

/**
 * 폐품공장의 안개(2026-12-16 연출 담당). 연출 담당의 안개 낀 산 그림을 산의 모양을 따라 왼쪽과 오른쪽 반쪽으로 나눴다
 * (assets/props/factory-fog-left.png, factory-fog-right.png). 공장에 들어서면 두 반쪽이 화면의 왼쪽 아래와 오른쪽 아래 바깥쪽에서
 * 투명했다가 나타나며 가운데로 조금 다가온 뒤 그 자리에 머문다. 화면에 붙어 있고 토리와 상대보다 앞에 그린다.
 * 공장을 나가면 같은 시간에 걸쳐 바깥으로 물러나며 사라진다. 값은 config의 factoryMood에 있다.
 */
const DEPTH = 880;
const SIDES = [
  { file: 'factory-fog-left', side: -1 },
  { file: 'factory-fog-right', side: 1 },
] as const;

export class FactoryFog {
  private readonly images: { image: Phaser.GameObjects.Image; side: -1 | 1 }[] = [];
  /** 나타난 정도(0~1) */
  private shown = 0;
  private readonly scene: Phaser.Scene;
  private config: GameConfig | null = null;
  /** 그리기 직전에 놓아 이번 프레임의 카메라 배율을 쓴다(view/parallax.ts의 맨 앞 층과 같은 까닭) */
  private readonly placeNow = (): void => {
    if (this.config) this.place(this.scene.cameras.main, this.config);
  };

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    scene.events.on(Phaser.Scenes.Events.PRE_RENDER, this.placeNow);
    for (const { file, side } of SIDES) {
      if (!scene.textures.exists(keyOf(file))) continue;
      const image = scene.add.image(0, 0, keyOf(file)).setScrollFactor(0).setDepth(DEPTH).setOrigin(side < 0 ? 0 : 1, 1).setAlpha(0).setVisible(false);
      this.images.push({ image, side });
    }
  }

  /** inside는 토리가 폐품공장 안에 있고 안개를 띄울 때인지다 */
  update(dt: number, inside: boolean, config: GameConfig): void {
    const { factoryMood } = config;
    const on = inside && factoryMood.fog;
    this.shown = Math.max(0, Math.min(1, this.shown + (on ? 1 : -1) * (dt / Math.max(factoryMood.fogInSeconds, 1e-3))));
    this.config = config;
  }

  private place(camera: Phaser.Cameras.Scene2D.Camera, { factoryMood }: GameConfig): void {
    const ease = 1 - (1 - this.shown) ** 3;
    // 화면에 붙인 그림도 카메라 배율을 따라 화면 가운데를 중심으로 커지므로, 배율을 되돌려 화면 크기 그대로 놓는다
    const zoom = camera.zoom || 1;
    const { width, height } = camera;
    for (const { image, side } of this.images) {
      if (this.shown <= 0) {
        image.setVisible(false);
        continue;
      }
      const w = (width * factoryMood.fogWidth) / zoom;
      const shift = width * factoryMood.fogShift * (1 - ease);
      // 화면 가장자리에서 시작해 shift만큼 바깥에 있다가 다가온다
      const edge = side < 0 ? -shift : width + shift;
      const x = width / 2 + (edge - width / 2) / zoom;
      const y = height / 2 + (height / 2) / zoom;
      image
        .setVisible(true)
        .setScale(w / image.width)
        .setPosition(x, y)
        .setAlpha(factoryMood.fogAlpha * ease);
    }
  }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.PRE_RENDER, this.placeNow);
    for (const { image } of this.images) image.destroy();
    this.images.length = 0;
  }
}
