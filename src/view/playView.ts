import type Phaser from 'phaser';
import { SCARECROW_PICTURE, scarecrowPlace } from '../art/propPictures';
import { scarecrowPaints } from '../art/scarecrow';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { FriendPlay } from '../sim/friendPlay';
import type { Simulation } from '../sim/simulation';
import { frameKeys, placeFrame, placeStrike } from './toriFrames';
import type { FramePlace, FrameSet } from './toriFrames';
import { makePicture, pictureReady, showPicture } from './propPictures';
import { PropSurface } from './propSurface';

/**
 * #1의 친구 인물과 허수아비를 그린다(sim/friendPlay.ts, sim/scarecrow.ts).
 * 친구는 연출 팀원의 그림(달리기 4장, 점프 2장, 꼬리 휘두르기 3장, 손짓 2장, 기뻐하기 2장)이 올 때까지 디자인 담당이 그린 토리의 걷기와 1타 그림을
 * 주황빛으로 색을 돌려 쓴다. 토리와 같은 종류의 생물이라 토리의 그림말을 따르고(known-issues 93번), 색으로 토리와 가른다.
 * 손짓과 기뻐하기는 받은 그림이 없어 걷기 첫 장을 폴짝이고 기울여 보인다. 허수아비는 개발 담당이 나노바나나3로 만든 그림이고(art/propPictures.ts),
 * 그림을 불러오지 못했으면 코드로 그린 도형이다(art/scarecrow.ts).
 */

/** 토리 그림의 색을 돌리는 각(도). 초록 몸이 주황빛 갈색이 되고 하늘색 돌기는 연두가 된다. */
const FRIEND_HUE = -95;
/** 친구의 크기(토리에 견준 비) */
const FRIEND_SCALE = 0.92;
/** 색을 돌린 사본을 원본의 이 비로 줄여 만든다. 화면에서 그림은 원본의 4분의 1쯤이라 줄여도 흐려지지 않는다. */
const COPY_SCALE = 0.5;
/** 친구를 그리는 순서. 대화하는 인물(-8)과 같고, 돌담(-8.5)보다 앞, 토리(20)보다 뒤다. */
const FRIEND_DEPTH = -8;
/** 허수아비를 그리는 순서. 친구보다 뒤다. */
const SCARECROW_DEPTH = -8.2;
/** 달릴 때 걷기 그림을 1초에 넘기는 장 수 */
const RUN_FPS = 11;

export class PlayView {
  private readonly scene: Phaser.Scene;
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly friend: Phaser.GameObjects.Image | null = null;
  private readonly walkKeys: string[] = [];
  private readonly strikeKeys: string[] = [];
  /** 허수아비마다의 그림과, 그림을 불러오지 못했을 때 코드로 칠하는 캔버스. 처음 그릴 때 만든다 */
  private readonly scarecrows: { picture: Phaser.GameObjects.Image | null; surface: PropSurface | null }[];
  private time = 0;

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.scene = scene;
    this.sim = sim;
    this.config = config;
    if (sim.friendPlay) {
      this.walkKeys = recolor(scene, frameKeys('walk'), 'walk');
      this.strikeKeys = recolor(scene, frameKeys('attack1'), 'attack1');
      if (this.walkKeys.length > 0) this.friend = scene.add.image(0, 0, this.walkKeys[0]).setDepth(FRIEND_DEPTH);
    }
    this.scarecrows = sim.scarecrows.map(() => ({ picture: null, surface: null }));
  }

  update(dt: number): void {
    this.time += dt;
    this.drawFriend();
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

  private drawFriend(): void {
    const play = this.sim.friendPlay;
    const image = this.friend;
    if (!play || !image) return;
    if (!play.present || play.alpha <= 0.004) {
      image.setVisible(false);
      return;
    }
    const { key, place, bob, tilt } = this.frameOf(play);
    const texture = this.scene.textures.get(key);
    const source = texture.getSourceImage() as { width: number; height: number };
    const scale = (toPx(place.width) / source.width) * FRIEND_SCALE;
    image
      .setVisible(true)
      .setTexture(key)
      .setOrigin(place.originX, place.originY)
      .setPosition(toPx(place.x), toPx(place.y - bob))
      .setScale(scale * place.flip, scale)
      .setRotation(place.rotation + tilt * place.flip)
      .setAlpha(play.alpha);
  }

  /** 지금 몸짓의 그림 한 장과 놓는 자리, 그림만 더 띄우는 높이(m)와 더 기울이는 각(라디안, 코를 드는 쪽이 -) */
  private frameOf(play: FriendPlay): { key: string; place: FramePlace; bob: number; tilt: number } {
    const { frames, friendPlay } = this.config;
    const walkCanvas = this.canvasOf(this.walkKeys[0]);
    const body = play.position;
    const walk = (index: number, bob = 0, tilt = 0): { key: string; place: FramePlace; bob: number; tilt: number } => {
      const i = ((index % this.walkKeys.length) + this.walkKeys.length) % this.walkKeys.length;
      return { key: this.walkKeys[i], place: placeFrame(frames, walkCanvas, body, 0, play.facing, i), bob, tilt };
    };
    const t = play.poseSeconds;
    switch (play.pose) {
      case 'run':
        return walk(Math.floor(t * RUN_FPS));
      case 'hop': {
        // 앞발을 든 둘째 장. 오를 때 코를 들고 내릴 때 숙인다
        const rising = play.lift > 0.02 && t < 0.25;
        return walk(1, 0, rising ? -0.12 : 0.06);
      }
      case 'swing': {
        if (this.strikeKeys.length === 0) return walk(0);
        const period = friendPlay.swingSeconds + friendPlay.swingGap;
        const within = t % period;
        const index = Math.min(this.strikeKeys.length - 1, Math.floor((within / Math.max(friendPlay.swingSeconds, 0.05)) * this.strikeKeys.length));
        const key = this.strikeKeys[index];
        return { key, place: placeStrike(frames, this.canvasOf(key), walkCanvas.width, body, 0, play.facing), bob: 0, tilt: 0 };
      }
      case 'beckon': {
        // 제자리에서 톡톡 뛰며 코를 까딱인다. 이리 오라는 몸짓이다
        const beat = (t * 1.6) % 1;
        const hop = beat < 0.35 ? Math.sin((beat / 0.35) * Math.PI) * 0.1 : 0;
        return walk(beat < 0.35 ? 1 : 0, hop, -hop * 0.9);
      }
      case 'cheer': {
        // 두 번 높이 폴짝인다
        const beat = (t / Math.max(friendPlay.cheerSeconds, 0.1)) * 2;
        const hop = beat < 2 ? Math.abs(Math.sin(beat * Math.PI)) * 0.28 : 0;
        return walk(hop > 0.05 ? 1 : 0, hop, -hop * 0.7);
      }
      default: {
        // 서서 숨 쉰다
        const breath = Math.sin(this.time * 2.2) * 0.008;
        return walk(0, breath);
      }
    }
  }

  private canvasOf(key: string): { width: number; height: number } {
    const source = this.scene.textures.get(key).getSourceImage() as { width: number; height: number };
    // 사본은 줄여 만들었으므로 원본의 캔버스 크기로 되돌린다(자리를 재는 값은 모두 원본 그림 px다)
    return { width: source.width / COPY_SCALE, height: source.height / COPY_SCALE };
  }

  destroy(): void {
    this.friend?.destroy();
    for (const { picture, surface } of this.scarecrows) {
      picture?.destroy();
      surface?.destroy();
    }
  }
}

/**
 * 토리의 프레임을 줄이고 색을 돌린 사본 텍스처를 만든다. 이미 만든 사본은 다시 쓴다. 원본을 불러오지 못한 장은 뺀다.
 * 사본의 키는 원본 키 앞에 friend-를 붙인 것이다.
 */
function recolor(scene: Phaser.Scene, keys: readonly string[], set: FrameSet): string[] {
  const made: string[] = [];
  for (const key of keys) {
    const copy = `friend-${key}`;
    if (scene.textures.exists(copy)) {
      made.push(copy);
      continue;
    }
    if (!scene.textures.exists(key)) continue;
    const source = scene.textures.get(key).getSourceImage() as CanvasImageSource & { width: number; height: number };
    const [width, height] = [Math.round(source.width * COPY_SCALE), Math.round(source.height * COPY_SCALE)];
    const canvas = scene.textures.createCanvas(copy, width, height);
    if (!canvas) continue;
    const { context } = canvas;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height);
    rotateHue(pixels.data, FRIEND_HUE);
    context.putImageData(pixels, 0, 0);
    canvas.refresh();
    made.push(copy);
  }
  if (made.length === 0) console.warn(`친구 그림(${set})을 만들지 못했습니다.`);
  return made;
}

/** RGBA 픽셀의 색을 degrees만큼 돌린다. CSS의 hue-rotate와 같은 행렬이라 밝기는 거의 그대로다. */
export function rotateHue(data: Uint8ClampedArray, degrees: number): void {
  const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  const m = [
    0.213 + 0.787 * c - 0.213 * s,
    0.715 - 0.715 * c - 0.715 * s,
    0.072 - 0.072 * c + 0.928 * s,
    0.213 - 0.213 * c + 0.143 * s,
    0.715 + 0.285 * c + 0.14 * s,
    0.072 - 0.072 * c - 0.283 * s,
    0.213 - 0.213 * c - 0.787 * s,
    0.715 - 0.715 * c + 0.715 * s,
    0.072 + 0.928 * c + 0.072 * s,
  ];
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    data[i] = m[0] * r + m[1] * g + m[2] * b;
    data[i + 1] = m[3] * r + m[4] * g + m[5] * b;
    data[i + 2] = m[6] * r + m[7] * g + m[8] * b;
  }
}
