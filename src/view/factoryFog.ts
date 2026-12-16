import Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { keyOf } from './edgePropsView';

/**
 * 폐품공장의 안개(2026-12-16 연출 담당). 연출 담당의 안개 낀 산 그림을 산의 모양을 따라 왼쪽과 오른쪽 반쪽으로 나눴다
 * (assets/props/factory-fog-left.png, factory-fog-right.png). 공장에 들어서면 두 반쪽이 토리가 있는 맵 그림의 왼쪽 아래와 오른쪽 아래 바닥에서
 * 바깥쪽에 투명했다가 나타나며 가운데로 조금 다가온 뒤 그 자리에 머문다. 맵에 붙어 있어 화면을 움직이면 함께 지나가고(2026-12-16 연출 담당), 토리와 상대보다 앞에 그린다.
 * 공장을 나가면 같은 시간에 걸쳐 바깥으로 물러나며 사라진다. 값은 config의 factoryMood에 있다.
 */
const DEPTH = 880;

/** 안개를 까는 맵 그림의 네모와 반쪽마다 깔 바닥의 높이(화면 px) */
export interface FogArea {
  x: number;
  y: number;
  width: number;
  height: number;
  floors: { left: number; right: number };
}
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
  /** 안개를 까는 맵 그림의 네모(화면 px). 공장을 나가 사라지는 동안에는 마지막 것을 둔다 */
  private area: FogArea | null = null;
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
      const image = scene.add.image(0, 0, keyOf(file)).setDepth(DEPTH).setOrigin(side < 0 ? 0 : 1, 1).setAlpha(0).setVisible(false);
      this.images.push({ image, side });
    }
    if (scene.textures.exists(keyOf(FRONT.file))) {
      this.front = scene.add.image(0, 0, keyOf(FRONT.file)).setScrollFactor(0).setDepth(FRONT.depth).setOrigin(0, 1).setVisible(false);
    }
  }

  /**
   * inside는 토리가 폐품공장 안에 있고 안개를 띄울 때인지, fighting은 결투가 벌어지는 중이거나 상대가 막 말을 걸었는지다.
   * area는 토리가 있는 맵 그림의 네모(화면 px)다. 없으면 앞의 것을 그대로 쓴다
   */
  update(dt: number, inside: boolean, fighting: boolean, config: GameConfig, area: FogArea | null): void {
    if (area && inside) this.area = area;
    const { factoryMood } = config;
    const on = inside && factoryMood.fog;
    this.shown = Math.max(0, Math.min(1, this.shown + (on ? 1 : -1) * (dt / Math.max(factoryMood.fogInSeconds, 1e-3))));
    // 맨 앞 층은 벽 가까이의 토리와 상대를 가리므로 싸우는 동안 factoryMood.fightFront까지 옅어진다
    const frontGoal = inside && config.parallax.enabled && config.parallax.front ? (fighting ? factoryMood.fightFront : 1) : 0;
    const step = dt / FRONT.fadeSeconds;
    this.frontShown += Math.max(-step, Math.min(step, frontGoal - this.frontShown));
    this.config = config;
  }

  private place(camera: Phaser.Cameras.Scene2D.Camera, { factoryMood, parallax }: GameConfig): void {
    this.placeFront(camera, parallax);
    const ease = 1 - (1 - this.shown) ** 3;
    const area = this.area;
    for (const { image, side } of this.images) {
      if (this.shown <= 0 || !area) {
        image.setVisible(false);
        continue;
      }
      // 크기는 화면 폭에 대한 비율로 잰다. 맵 그림보다 넓어지지 않게 한다
      const w = Math.min(camera.width * factoryMood.fogWidth, area.width * 0.6);
      const shift = camera.width * factoryMood.fogShift * (1 - ease);
      // 맵 그림의 가장자리 바닥에서 shift만큼 바깥에 있다가 다가온다
      const x = side < 0 ? area.x - shift : area.x + area.width + shift;
      const y = side < 0 ? area.floors.left : area.floors.right;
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
