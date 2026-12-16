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
/**
 * 폐품공장의 맨 앞 층(2026-12-16 연출 담당, assets/props/factory-front.png). 화면 아래에 화면 폭으로 붙는 고철과 풀숲 실루엣이고,
 * 마을의 맨 앞 층(view/parallax.ts)과 같은 깊이와 놓는 법(parallax.frontScale, frontDrop)을 쓴다. 안개보다 앞이다
 */
const FRONT = { file: 'factory-front', depth: 900, fadeSeconds: 0.6 };
const SIDES = [
  { file: 'factory-fog-left', side: -1 },
  { file: 'factory-fog-right', side: 1 },
] as const;

export class FactoryFog {
  private readonly images: { image: Phaser.GameObjects.Image; side: -1 | 1 }[] = [];
  /** 나타난 정도(0~1) */
  private shown = 0;
  private readonly front: Phaser.GameObjects.Image | null = null;
  private frontShown = 0;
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
    if (scene.textures.exists(keyOf(FRONT.file))) {
      this.front = scene.add.image(0, 0, keyOf(FRONT.file)).setScrollFactor(0).setDepth(FRONT.depth).setOrigin(0, 1).setVisible(false);
    }
  }

  /** inside는 토리가 폐품공장 안에 있고 안개를 띄울 때인지다 */
  update(dt: number, inside: boolean, config: GameConfig): void {
    const { factoryMood } = config;
    const on = inside && factoryMood.fog;
    this.shown = Math.max(0, Math.min(1, this.shown + (on ? 1 : -1) * (dt / Math.max(factoryMood.fogInSeconds, 1e-3))));
    const frontOn = inside && config.parallax.enabled && config.parallax.front;
    this.frontShown = Math.max(0, Math.min(1, this.frontShown + (frontOn ? 1 : -1) * (dt / FRONT.fadeSeconds)));
    this.config = config;
  }

  private place(camera: Phaser.Cameras.Scene2D.Camera, { factoryMood, parallax }: GameConfig): void {
    this.placeFront(camera, parallax);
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

  /** 맨 앞 층을 화면 아래에 화면 폭으로 붙인다. 당긴 배율을 되돌려 늘 같은 크기로 보이게 한다(view/parallax.ts의 placeFronts와 같다) */
  private placeFront(camera: Phaser.Cameras.Scene2D.Camera, parallax: GameConfig['parallax']): void {
    const image = this.front;
    if (!image) return;
    image.setVisible(this.frontShown > 0);
    if (this.frontShown <= 0) return;
    const zoom = camera.zoom || 1;
    const [cx, cy] = [camera.width / 2, camera.height / 2];
    const w = camera.width * parallax.frontScale;
    const h = (w * image.height) / image.width;
    const left = cx - w / 2;
    const bottom = camera.height * (1 + parallax.frontDrop);
    image.setAlpha(this.frontShown).setDisplaySize(w / zoom, h / zoom).setPosition(cx + (left - cx) / zoom, cy + (bottom - cy) / zoom);
  }

  destroy(): void {
    this.front?.destroy();
    this.scene.events.off(Phaser.Scenes.Events.PRE_RENDER, this.placeNow);
    for (const { image } of this.images) image.destroy();
    this.images.length = 0;
  }
}
