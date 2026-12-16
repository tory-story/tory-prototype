import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { PARALLAX_SETS } from '../config/parallax';
import type { ParallaxLayer, ParallaxSet, StillView } from '../config/parallax';
import { toPx } from '../physics/world';
import type { RoomData } from '../rooms/rooms';
import { BACKDROP_DEPTH } from './backdrops';

/**
 * 패럴랙스 배경의 먼 층(config/parallax.ts). 맵 그림(가장 가까운 층)보다 뒤에 깔고, 층마다 Phaser의 scrollFactor로 카메라를 덜 따라가게 한다.
 * 화면이 기준 자리(설정의 parallax.anchorX, anchorY)를 볼 때 모든 층이 피그마의 구도대로 겹치도록 놓는다.
 * 따라가는 비율이 f인 층을 x에 놓으면 화면에서는 x - (카메라 x)·f에 보인다. 기준 카메라 C에서 맵 그림과 같은 자리(base - C)에 보이려면
 * x = base - C·(1 - f)이다.
 */

// 빌드할 때 있는 파일만 목록에 들어온다(backdrops.ts와 같은 방식)
const FILES = import.meta.glob<string>('../assets/parallax/*/*.{webp,png}', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

/** '<폴더>/<파일 이름(확장자 뺌)>' → 주소 */
const URLS = new Map(
  Object.entries(FILES).map(([path, url]) => {
    const [folder, name] = path.split('/').slice(-2);
    return [`${folder}/${name.slice(0, name.lastIndexOf('.'))}`, url];
  }),
);

const textureKey = (set: ParallaxSet, file: string): string => `parallax-${set.id}-${file}`;

/** 먼 층은 맵 그림(BACKDROP_DEPTH)보다 뒤다. 먼 층일수록 더 뒤에 그린다. */
const depthOf = (slot: number): number => BACKDROP_DEPTH - 10 + slot;

/** 방의 맵 그림 가운데 하나라도 그 세트의 그림이면 그 세트를 쓴다 */
function setsOf({ backdrops = [] }: RoomData): ParallaxSet[] {
  const files = new Set(backdrops.map(({ file }) => file));
  return PARALLAX_SETS.filter(({ pictures }) => pictures.some((picture) => files.has(picture)));
}

/** 세트의 그림 파일 전부(먼 층과 맨 앞 층) */
function filesOf(set: ParallaxSet): string[] {
  return [...set.layers.map(({ file }) => file), ...(set.front ? [set.front] : [])];
}

/** 맨 앞 층의 깊이. 토리와 인물, 몬스터, 덫, 그림 효과보다 앞이다 */
const FRONT_DEPTH = 900;

/** 방이 쓰는 먼 층 가운데 아직 불러오지 않은 것을 불러오기 목록에 넣고, 넣은 수를 준다 */
export function queueParallax(scene: Phaser.Scene, room: RoomData): number {
  let queued = 0;
  for (const set of setsOf(room)) {
    for (const file of filesOf(set)) {
      const url = URLS.get(`${set.id}/${file}`);
      if (!url || scene.textures.exists(textureKey(set, file))) continue;
      scene.load.image(textureKey(set, file), url);
      queued += 1;
    }
  }
  return queued;
}

/** keep 방이 쓰지 않는 먼 층을 메모리에서 지운다 */
export function releaseParallax(scene: Phaser.Scene, keep: RoomData): void {
  const used = new Set(setsOf(keep).flatMap((set) => filesOf(set).map((file) => textureKey(set, file))));
  for (const set of PARALLAX_SETS) {
    for (const file of filesOf(set)) {
      const key = textureKey(set, file);
      if (!used.has(key) && scene.textures.exists(key)) scene.textures.remove(key);
    }
  }
}

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 두 네모가 겹치는지. 변만 맞닿은 것은 겹친 것으로 세지 않는다 */
export function overlaps(a: Area, b: Area): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/**
 * 화면을 고정해 두고 보는 동안(config/parallax.ts의 still) 먼 층을 깔 네모(m). area는 세트의 네모, at은 still.picture의 왼쪽 위다.
 * 옮기지 않는 층은 세트의 네모 그대로다.
 */
export function stillArea(area: Area, at: { x: number; y: number }, slot: ParallaxLayer['slot'], { slots, scale, from, to }: StillView): Area {
  if (!slots.includes(slot)) return area;
  return {
    x: at.x + to.x + (area.x - at.x - from.x) * scale,
    y: at.y + to.y + (area.y - at.y - from.y) * scale,
    width: area.width * scale,
    height: area.height * scale,
  };
}

const toPxArea = ({ x, y, width, height }: Area): Area => ({ x: toPx(x), y: toPx(y), width: toPx(width), height: toPx(height) });

interface Placed {
  image: Phaser.GameObjects.Image;
  slot: ParallaxLayer['slot'];
  /** 세트의 네모(px) */
  area: Area;
  /** 화면을 고정해 두고 보는 동안 이 층을 깔 네모(px). 그런 자리가 없는 세트면 null이다 */
  still: Area | null;
}

/** 방의 먼 층을 그린다. 자리와 따라가는 비율은 update가 설정을 읽어 정한다. */
export class ParallaxView {
  private readonly scene: Phaser.Scene;
  private readonly placed: Placed[] = [];
  private readonly fronts: { image: Phaser.GameObjects.Image; area: Area }[] = [];
  private shown = '';
  /** 맨 앞 층을 놓을 때 쓰는 설정. 그리기 직전(PRE_RENDER)에 놓아 이번 프레임의 카메라 배율을 쓴다 */
  private parallax: GameConfig['parallax'] | null = null;
  private readonly placeNow = (): void => {
    if (!this.parallax) return;
    this.placeFronts(this.parallax, this.scene.cameras.main);
    this.clipLayers(this.parallax.enabled);
  };

  /**
   * 먼 층을 세트의 네모 안에 든 부분만 남기고 잘라 보인다(2026-12-16 연출 담당). 예전에는 세트의 네모가 화면에 들어와야 먼 층을 켜서, 맵 사이를 지날 때
   * 먼 층이 뚝 하고 나타났다. 이제는 늘 켜 두고, 카메라를 덜 따라가 세트 밖으로 밀려난 부분만 잘라 다른 맵에 비치지 않게 한다.
   * 화면에서 층의 왼쪽 위는 x - scrollX * 따라가는 비율이고, 세트의 네모는 area.x - scrollX다(당긴 배율은 둘에 똑같이 걸린다)
   */
  private clipLayers(enabled: boolean): void {
    const camera = this.scene.cameras.main;
    for (const { image, area } of this.placed) {
      if (!enabled) {
        image.setVisible(false);
        continue;
      }
      const left = image.x - camera.scrollX * image.scrollFactorX;
      const top = image.y - camera.scrollY * image.scrollFactorY;
      const areaLeft = area.x - camera.scrollX;
      const areaTop = area.y - camera.scrollY;
      const x0 = Math.max(left, areaLeft) - left;
      const x1 = Math.min(left + image.displayWidth, areaLeft + area.width) - left;
      const y0 = Math.max(top, areaTop) - top;
      const y1 = Math.min(top + image.displayHeight, areaTop + area.height) - top;
      if (x1 <= x0 || y1 <= y0) {
        image.setVisible(false);
        continue;
      }
      const sx = image.scaleX || 1;
      const sy = image.scaleY || 1;
      image.setCrop(x0 / sx, y0 / sy, (x1 - x0) / sx, (y1 - y0) / sy).setVisible(true);
    }
  }

  constructor(scene: Phaser.Scene, room: RoomData) {
    this.scene = scene;
    // 카메라 배율은 이 층을 고친 뒤에도 같은 프레임 안에서 바뀐다(오프닝 뒤 화면이 넓어질 때, 회귀 연출, 첫 덩굴 연출).
    // 앞 프레임의 배율로 놓으면 넓어지는 동안 맨 앞 층이 화면보다 작게 떠 보였다(2026-12-16 연출 담당 지적)
    scene.events.on('prerender', this.placeNow);
    for (const set of setsOf(room)) {
      const pictures = (room.backdrops ?? []).filter(({ file }) => set.pictures.includes(file));
      const left = Math.min(...pictures.map(({ x }) => x));
      const top = Math.min(...pictures.map(({ y }) => y));
      const right = Math.max(...pictures.map(({ x, width }) => x + width));
      const bottom = Math.max(...pictures.map(({ y, height }) => y + height));
      const whole = { x: left, y: top, width: right - left, height: bottom - top };
      const area = toPxArea(whole);
      const { still } = set;
      const stage = still && pictures.find(({ file }) => file === still.picture);
      for (const { file, slot } of set.layers) {
        const key = textureKey(set, file);
        if (!scene.textures.exists(key)) continue;
        const image = scene.add.image(area.x, area.y, key).setOrigin(0, 0).setDisplaySize(area.width, area.height).setDepth(depthOf(slot));
        this.placed.push({ image, slot, area, still: still && stage ? toPxArea(stillArea(whole, stage, slot, still)) : null });
      }
      if (set.front && scene.textures.exists(textureKey(set, set.front))) {
        const image = scene.add.image(0, 0, textureKey(set, set.front)).setOrigin(0, 1).setScrollFactor(0).setDepth(FRONT_DEPTH);
        this.fronts.push({ image, area });
      }
    }
  }

  /** 그린 그림. 배경 밝기(view.backdropShade)를 맵 그림과 함께 받는다. */
  get images(): Phaser.GameObjects.Image[] {
    return this.placed.map(({ image }) => image);
  }

  /** 화면을 고정해 두고 보는 자리가 있는 세트의 먼 층 */
  get stage(): Phaser.GameObjects.Image[] {
    return this.placed.filter(({ still }) => still !== null).map(({ image }) => image);
  }

  /**
   * 자리는 설정이나 화면 크기가 바뀌었을 때만 고친다. 보일지는 프레임마다 정한다. 먼 층은 카메라를 덜 따라가서 세트를 떠나도 화면을 뒤쫓아 오므로,
   * 세트의 네모가 화면에 들어올 때만 보인다. 그러지 않으면 다른 방의 그림이 없는 자리에 비친다(known-issues 154번).
   * still이면 화면을 고정해 두고 보는 자리(config/parallax.ts의 still)에 있는 것이다. 먼 층을 맵 그림과 함께 붙박아 둔다.
   */
  update({ parallax }: GameConfig, still = false): void {
    // 카메라를 당겨도(zoom, 오프닝 뒤 첫 판) 스크롤은 당기지 않은 화면의 왼쪽 위로 잰다(centerOn). 그래서 기준 카메라도 당기지 않은 크기로 잰다
    const camera = this.scene.cameras.main;
    const [viewW, viewH] = [camera.width, camera.height];
    // 보일지는 실제로 화면에 담긴 자리(당긴 배율을 넣은 worldView)로 잰다
    const { x, y, width, height } = camera.worldView;
    for (const { image, area } of this.placed) image.setVisible(parallax.enabled && overlaps(area, { x, y, width, height }));
    this.clipLayers(parallax.enabled);
    this.parallax = parallax;
    this.placeFronts(parallax, camera);
    const key = `${JSON.stringify(parallax)}|${viewW}|${viewH}|${still}`;
    if (key === this.shown) return;
    this.shown = key;
    for (const { image, slot, area, still: fixed } of this.placed) {
      const box = still && fixed ? fixed : area;
      image.setDisplaySize(box.width, box.height);
      if (box !== area) {
        image.setScrollFactor(1, 1).setPosition(box.x, box.y);
        continue;
      }
      const fx = parallax.enabled ? parallax[`far${slot}X`] : 1;
      const fy = parallax.enabled ? parallax[`far${slot}Y`] : 1;
      // 화면 가운데가 세트 네모의 기준 자리에 올 때의 카메라
      const cx = area.x + area.width * parallax.anchorX - viewW / 2;
      const cy = area.y + area.height * parallax.anchorY - viewH / 2;
      image.setScrollFactor(fx, fy).setPosition(area.x - cx * (1 - fx), area.y - cy * (1 - fy));
    }
  }

  /**
   * 맨 앞 층을 화면 아래에 화면 폭으로 붙인다. 화면에 붙은 것(scrollFactor 0)도 카메라를 당기면(zoom) 화면 가운데를 중심으로 커지므로,
   * 당긴 배율을 되돌려 늘 같은 크기로 보이게 한다.
   */
  private placeFronts(parallax: GameConfig['parallax'], camera: Phaser.Cameras.Scene2D.Camera): void {
    const { x, y, width, height } = camera.worldView;
    const zoom = camera.zoom || 1;
    const [cx, cy] = [camera.width / 2, camera.height / 2];
    for (const { image, area } of this.fronts) {
      // 화면 가운데가 세트의 맵 그림 안에 있을 때만 보인다. 옆 장면(#3)에 들어서서 마을 끝이 화면 가장자리에 조금 걸려도 나오지 않게 한다
      const center = { x: x + width / 2, y: y + height / 2 };
      const on = parallax.enabled && parallax.front && overlaps(area, { x: center.x, y: center.y, width: 0, height: 0 });
      image.setVisible(on);
      if (!on) continue;
      const w = camera.width * parallax.frontScale;
      const h = (w * image.height) / image.width;
      // 화면에서 바라는 왼쪽 아래(가운데 맞춤)를 당기기 전의 자리로 옮긴다
      const left = cx - w / 2;
      const bottom = camera.height * (1 + parallax.frontDrop);
      image.setDisplaySize(w / zoom, h / zoom).setPosition(cx + (left - cx) / zoom, cy + (bottom - cy) / zoom);
    }
  }

  destroy(): void {
    this.scene.events.off('prerender', this.placeNow);
    for (const { image } of this.placed) image.destroy();
    for (const { image } of this.fronts) image.destroy();
  }
}
