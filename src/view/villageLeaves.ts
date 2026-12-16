import Phaser from 'phaser';
import { gustAt, leafLook } from '../art/leafDrift';
import type { LeafLayer } from '../art/leafDrift';
import type { GameConfig } from '../config/defaults';
import { PARALLAX_SETS } from '../config/parallax';
import { toPx } from '../physics/world';
import type { RoomData } from '../rooms/rooms';
import { BACKDROP_DEPTH } from './backdrops';

/**
 * 마을 바깥길(#1, #2)에 날리는 나뭇잎(2026-12-17 개발 담당). 오프닝과 타이틀의 잎(assets/opening/leaf.png)이다.
 * 타이틀은 검은 실루엣으로 날리지만 마을은 집들이 어두워 검은 잎이 묻히므로, 그림의 올리브 금빛을 조금만 어둡게 눌러 쓴다.
 * 절반은 토리 뒤로 작게, 절반은 토리 앞으로 크게 번져 지나간다. 또렷하면 눈길을 빼앗으므로 모두 뿌옇게 번지게 칠해 분위기만 낸다. 폐품공장은 실내이고 안개가 있어 날리지 않는다.
 * 싸움에서는 날아오는 덩굴의 잎과 헷갈릴 수 있어 쓰지 않는다. 자리 계산은 art/leafDrift.ts, 값은 설정의 villageLeaves에 있다.
 * OS의 움직임 줄이기 설정이 켜져 있으면 타이틀처럼 날리지 않는다.
 */
const URL = Object.values(import.meta.glob<string>('../assets/opening/leaf.png', { eager: true, query: '?url&no-inline', import: 'default' }))[0];
const SOURCE = 'village-leaf';
const VILLAGE = 'gi-village';

/** 잎을 어둡게 누르는 색. 타이틀의 잎의 검정과 같다 */
const SILHOUETTE = '#040803';
/** 층마다의 깊이와, 미리 칠해 두는 그림의 긴 변(px), 번지는 폭(잎의 긴 변에 대한 비율), 검정으로 누르는 정도(1이면 실루엣). back은 맵 그림 바로 뒤, front는 마을의 맨 앞 층(900) 바로 뒤다 */
const LAYERS: Record<LeafLayer, { depth: number; longest: number; blur: number; dark: number }> = {
  back: { depth: BACKDROP_DEPTH - 0.5, longest: 64, blur: 0.06, dark: 0.1 },
  middle: { depth: -12, longest: 64, blur: 0.05, dark: 0 },
  front: { depth: 890, longest: 96, blur: 0.055, dark: 0.1 },
};
/** 마을의 양 끝에서 잎이 옅어지는 폭(px). 옆 맵 위에 뜨지 않게 한다 */
const EDGE = 60;

/** 잎 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts). */
export function queueVillageLeaf(scene: Phaser.Scene): void {
  if (URL && !scene.textures.exists(SOURCE)) scene.load.image(SOURCE, URL);
}

/** 층의 잎 그림을 칠해 두고 그 이름을 준다. 번진 만큼 둘레에 빈 자리를 둔다 */
function paintLeaf(scene: Phaser.Scene, layer: LeafLayer): string {
  const key = `${SOURCE}-${layer}`;
  if (scene.textures.exists(key)) return key;
  const { longest, dark } = LAYERS[layer];
  const blur = LAYERS[layer].blur * longest;
  const image = scene.textures.get(SOURCE).getSourceImage() as HTMLImageElement;
  const scale = longest / Math.max(image.width, image.height);
  const pad = Math.ceil(blur * 3);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(image.width * scale) + pad * 2;
  canvas.height = Math.ceil(image.height * scale) + pad * 2;
  const g = canvas.getContext('2d');
  if (g) {
    // 캔버스의 filter를 모르는 브라우저(사파리)에서는 번지지 않은 채로 칠한다
    if ('filter' in g) g.filter = `blur(${blur}px)`;
    g.drawImage(image, pad, pad, image.width * scale, image.height * scale);
    g.filter = 'none';
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = dark;
    g.fillStyle = SILHOUETTE;
    g.fillRect(0, 0, canvas.width, canvas.height);
  }
  scene.textures.addCanvas(key, canvas);
  return key;
}

export class VillageLeaves {
  private readonly scene: Phaser.Scene;
  /** 마을 맵 그림들을 합친 네모(px). 마을이 없는 방이면 null이다 */
  private readonly area: Phaser.Geom.Rectangle | null;
  private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private images: { image: Phaser.GameObjects.Image; layer: LeafLayer; slot: number; count: number }[] = [];
  private made = '';
  private config: GameConfig | null = null;
  /** 판마다 다른 자리에서 시작한다 */
  private time = Math.random() * 600;
  private travelled = Math.random() * 6000;
  /** 그리기 직전에 놓아 이번 프레임의 카메라 자리를 쓴다(view/parallax.ts의 맨 앞 층과 같은 까닭) */
  private readonly placeNow = (): void => {
    if (this.config) this.place(this.scene.cameras.main, this.config);
  };

  constructor(scene: Phaser.Scene, readonly room: RoomData) {
    this.scene = scene;
    const { backdrops = [] } = room;
    const files = PARALLAX_SETS.find(({ id }) => id === VILLAGE)?.pictures ?? [];
    const pictures = backdrops.filter(({ file }) => files.includes(file));
    this.area = pictures.length
      ? pictures
          .map(({ x, y, width, height }) => new Phaser.Geom.Rectangle(toPx(x), toPx(y), toPx(width), toPx(height)))
          .reduce((a, b) => Phaser.Geom.Rectangle.Union(a, b))
      : null;
    scene.events.on(Phaser.Scenes.Events.PRE_RENDER, this.placeNow);
  }

  /** dt는 일시정지하면 0이고, 위기에는 느려진 세상만큼이다(RoomScene의 viewDt) */
  update(dt: number, config: GameConfig): void {
    this.config = config;
    this.time += dt;
    this.travelled += toPx(config.villageLeaves.wind) * gustAt(this.time) * dt;
  }

  /** 잎의 수가 바뀌었으면 다시 만든다. count는 토리 뒤, front는 토리 앞의 잎 수다 */
  private make(count: number, front: number): void {
    const key = `${count}/${front}`;
    if (key === this.made) return;
    this.made = key;
    for (const { image } of this.images) image.destroy();
    const back = Math.floor(count / 2);
    const each = (layer: LeafLayer, total: number): typeof this.images =>
      Array.from({ length: total }, (_, slot) => ({
        image: this.scene.add.image(0, 0, paintLeaf(this.scene, layer)).setDepth(LAYERS[layer].depth).setVisible(false),
        layer,
        slot,
        count: total,
      }));
    this.images = [...each('back', back), ...each('middle', count - back), ...each('front', front)];
  }

  private place(camera: Phaser.Cameras.Scene2D.Camera, { villageLeaves, view }: GameConfig): void {
    const { area } = this;
    const center = { x: camera.scrollX + camera.width / 2, y: camera.scrollY + camera.height / 2 };
    const on = villageLeaves.enabled && view.backdrop && !this.still && area !== null && area.contains(center.x, center.y) && this.scene.textures.exists(SOURCE);
    if (!on) {
      for (const { image } of this.images) image.setVisible(false);
      return;
    }
    this.make(Math.round(villageLeaves.count), Math.round(villageLeaves.frontCount));
    const scroll = { x: camera.scrollX, y: camera.scrollY };
    for (const { image, layer, slot, count } of this.images) {
      const look = leafLook(layer, slot, count, villageLeaves.lifeSeconds, this.travelled, this.time, scroll, camera);
      const x = scroll.x + look.x;
      const edge = Math.min(1, Math.max(0, Math.min(x - area.left, area.right - x) / EDGE));
      const alpha = look.alpha * edge * villageLeaves.alpha;
      const shown = alpha > 0.01;
      image.setVisible(shown);
      if (!shown) continue;
      const scale = (toPx(layer === 'front' ? villageLeaves.frontSize : villageLeaves.size) * look.size) / LAYERS[layer].longest;
      image
        .setPosition(x, scroll.y + look.y)
        .setRotation(look.rotation)
        .setScale(look.flat * scale, scale)
        .setAlpha(alpha);
    }
  }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.PRE_RENDER, this.placeNow);
    for (const { image } of this.images) image.destroy();
    this.images = [];
  }
}
