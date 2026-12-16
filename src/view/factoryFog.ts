import Phaser from 'phaser';
import { PPM } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { FrontSink } from '../config/frontFloors';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import { keyOf } from './edgePropsView';

/**
 * 폐품공장의 안개(2026-12-16 연출 담당). 연출 담당의 안개 낀 산 그림을 산의 모양을 따라 왼쪽과 오른쪽 반쪽으로 나눴다
 * (assets/props/factory-fog-left.png, factory-fog-right.png). 두 반쪽을 번갈아 폐품공장 맵 그림들의 바닥을 따라 죽 깔아 둔다(FogTile, 2026-12-16 연출 담당).
 * 공장에 들어서면 반쪽마다 바깥쪽에서 투명했다가 나타나며 조금 다가온 뒤 그 자리에 머문다. 맵에 붙어 있어 화면을 움직이면 함께 지나가고, 토리와 상대보다 앞에 그린다.
 * 공장을 나가면 같은 시간에 걸쳐 바깥으로 물러나며 사라진다. 값은 config의 factoryMood에 있다.
 */
const DEPTH = 880;

/** 안개 반쪽 한 장을 깔 자리(화면 px). x는 반쪽의 안쪽 끝(왼쪽 반쪽은 왼쪽 끝, 오른쪽 반쪽은 오른쪽 끝), floor는 그 아래 바닥이다 */
export interface FogTile {
  x: number;
  floor: number;
  side: -1 | 1;
}
/**
 * 폐품공장의 맨 앞 층(2026-12-16 연출 담당, assets/props/factory-front.png). 화면 아래에 화면 폭으로 붙는 고철과 풀숲 실루엣이고,
 * 마을의 맨 앞 층(view/parallax.ts)과 같은 깊이와 놓는 법(parallax.frontScale, frontDrop)을 쓴다. 안개보다 앞이다.
 * 높은 발판에 오르면 화면이 큰 바닥에서 올라간 만큼 내려가 사라진다(config/frontFloors.ts)
 */
const FRONT = { file: 'factory-front', depth: 900, fadeSeconds: 0.6 };
const SIDES = [
  { file: 'factory-fog-left', side: -1 },
  { file: 'factory-fog-right', side: 1 },
] as const;

export class FactoryFog {
  private readonly images: { image: Phaser.GameObjects.Image; tile: FogTile }[] = [];
  /** 나타난 정도(0~1) */
  private shown = 0;
  private readonly front: Phaser.GameObjects.Image | null = null;
  private frontShown = 0;
  private readonly frontSink = new FrontSink();
  private readonly scene: Phaser.Scene;
  private config: GameConfig | null = null;
  /** 그리기 직전에 놓아 이번 프레임의 카메라 배율을 쓴다(view/parallax.ts의 맨 앞 층과 같은 까닭) */
  private readonly placeNow = (): void => {
    if (this.config) this.place(this.scene.cameras.main, this.config);
  };

  constructor(scene: Phaser.Scene, tiles: readonly FogTile[]) {
    this.scene = scene;
    scene.events.on(Phaser.Scenes.Events.PRE_RENDER, this.placeNow);
    for (const tile of tiles) {
      const file = SIDES.find(({ side }) => side === tile.side)?.file;
      if (!file || !scene.textures.exists(keyOf(file))) continue;
      const image = scene.add.image(0, 0, keyOf(file)).setDepth(DEPTH).setOrigin(tile.side < 0 ? 0 : 1, 1).setAlpha(0).setVisible(false);
      this.images.push({ image, tile });
    }
    if (scene.textures.exists(keyOf(FRONT.file))) {
      this.front = scene.add.image(0, 0, keyOf(FRONT.file)).setScrollFactor(0).setDepth(FRONT.depth).setOrigin(0, 1).setVisible(false);
    }
  }

  /**
   * inside는 토리가 폐품공장 안에 있고 안개를 띄울 때인지, fighting은 결투가 벌어지는 중이거나 상대가 막 말을 걸었는지, tori는 토리의 자리(m)다.
   */
  update(dt: number, inside: boolean, fighting: boolean, tori: Point, config: GameConfig): void {
    const { factoryMood } = config;
    const on = inside && factoryMood.fog;
    this.shown = Math.max(0, Math.min(1, this.shown + (on ? 1 : -1) * (dt / Math.max(factoryMood.fogInSeconds, 1e-3))));
    // 맨 앞 층은 벽 가까이의 토리와 상대를 가리므로 싸우는 동안 factoryMood.fightFront까지 옅어진다
    const frontGoal = inside && config.parallax.enabled && config.parallax.front ? (fighting ? factoryMood.fightFront : 1) : 0;
    const step = dt / FRONT.fadeSeconds;
    this.frontShown += Math.max(-step, Math.min(step, frontGoal - this.frontShown));
    this.frontSink.step(dt, tori.x, tori.y);
    this.config = config;
  }

  private place(camera: Phaser.Cameras.Scene2D.Camera, { factoryMood, parallax }: GameConfig): void {
    this.placeFront(camera, parallax);
    const ease = 1 - (1 - this.shown) ** 3;
    for (const { image, tile } of this.images) {
      if (this.shown <= 0) {
        image.setVisible(false);
        continue;
      }
      const w = camera.width * factoryMood.fogWidth;
      const shift = camera.width * factoryMood.fogShift * (1 - ease);
      // 바깥쪽에 shift만큼 물러나 있다가 다가온다
      image
        .setVisible(true)
        .setScale(w / image.width)
        .setPosition(tile.x + tile.side * shift, tile.floor + toPx(factoryMood.fogSink))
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
    const rest = camera.height * (1 + parallax.frontDrop);
    // 당기지 않은 화면의 아래 끝으로 잰다. 당긴 화면에서도 바닥에 서 있으면 앞 층은 그대로다
    const bottom = rest + toPx(this.frontSink.drop((camera.scrollY + camera.height) / PPM, Math.max(0, h + rest - camera.height) / PPM));
    image.setAlpha(this.frontShown).setDisplaySize(w / zoom, h / zoom).setPosition(cx + (left - cx) / zoom, cy + (bottom - cy) / zoom);
  }

  destroy(): void {
    this.front?.destroy();
    this.scene.events.off(Phaser.Scenes.Events.PRE_RENDER, this.placeNow);
    for (const { image } of this.images) image.destroy();
    this.images.length = 0;
  }
}
