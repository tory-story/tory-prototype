import Phaser from 'phaser';
import { toPx } from '../physics/world';
import { FigureMarks } from './figureMarks';
import { mix } from './hazardView';
import { walkerPose, walkerSink } from './walkerPose';
import type { WalkerPose, WalkerState } from './walkerPose';
import { WALKER_HULLS, WALKER_PICTURE } from './walkerShape';

/**
 * 두 발로 걷는 주황 몬스터(2026-12-16). 교수님이 왜 토리와 비슷하게 생긴 상대를 때려야 하는지 모르겠다고 해서 팀원이 새로 그렸다.
 * 돌진과 뛰어들기 몬스터에 쓴다. 자세는 view/walkerPose.ts가 정한다.
 */
// 그림을 base64로 코드에 넣지 않고 따로 된 파일로 내보낸다(backdrops.ts와 같은 방식)
const urls = import.meta.glob<string>('../assets/walker/*.png', { eager: true, query: '?url&no-inline', import: 'default' });
const keyOf = (frame: number): string => `walker-walk-${frame + 1}`;

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts) */
export function queueWalkerArt(scene: Phaser.Scene): void {
  WALKER_HULLS.forEach((_, frame) => {
    const url = urls[`../assets/walker/walk-${frame + 1}.png`];
    if (url && !scene.textures.exists(keyOf(frame))) scene.load.image(keyOf(frame), url);
  });
}

/** 그림이 다 들어왔는지. 하나라도 없으면 예전처럼 코드로 그린다(art/critter.ts) */
export const walkerReady = (scene: Phaser.Scene): boolean => WALKER_HULLS.every((_, frame) => scene.textures.exists(keyOf(frame)));

/**
 * 몸에 덮는 색. 몸이 이미 주황이라 예고는 더 밝은 노란 주황을 덮고 둘레에도 같은 빛을 둘러 알아보게 한다.
 * 두 몬스터는 크기와 색조로 구별한다. 돌진은 받은 그림의 색 그대로이고, 뛰어들기는 더 작고 자줏빛이 돈다(tone은 그림에 곱하는 색).
 */
const LOOK = { warn: 0xffc21a, hurt: 0xf4fff0, spent: 0xb9a79a, hz: 8, tone: { charger: 0xffffff, leaper: 0xe0a0d8 } };
/** 몸을 뒤집는 빠르기와, 늘임과 기울기가 다음 자세로 이어지는 빠르기(1초에 몇 배로 다가가는지). 첫 전투 상대와 같다(view/foe1View.ts) */
const RATE = { flip: 24, ease: 26 };

export interface WalkerPlace {
  /** 발밑 가운데(m)와 보는 쪽 */
  x: number;
  y: number;
  facing: 1 | -1;
  /** 그림의 키(m) */
  height: number;
  /** 맞아서 번쩍이는 정도와 전체의 투명도(0~1) */
  hurt: number;
  alpha: number;
  /** 불에 타는 동안의 색 */
  burn: number | null;
}

type Eased = Pick<WalkerPose, 'sx' | 'sy' | 'tilt' | 'shift'>;

export class WalkerFigure {
  private readonly body: Phaser.GameObjects.Image;
  private readonly marks: FigureMarks;
  private flip: number | null = null;
  private eased: Eased | null = null;

  constructor(scene: Phaser.Scene, depth: number) {
    this.body = scene.add.image(0, 0, keyOf(0)).setDepth(depth);
    this.marks = new FigureMarks(scene, keyOf(0), depth, LOOK.warn);
  }

  update(state: WalkerState, place: WalkerPlace, cycle: number, dt: number): void {
    const look = walkerPose(state, cycle);
    const near = 1 - Math.exp(-dt * RATE.ease);
    const eased = (this.eased ??= { sx: look.sx, sy: look.sy, tilt: look.tilt, shift: look.shift });
    for (const key of ['sx', 'sy', 'tilt', 'shift'] as const) eased[key] += (look[key] - eased[key]) * near;
    this.flip = this.flip === null ? place.facing : this.flip + (place.facing - this.flip) * (1 - Math.exp(-dt * RATE.flip));
    const side = this.flip < 0 ? -1 : 1;
    const scale = toPx(place.height) / WALKER_PICTURE.bodyHeight;
    const sink = walkerSink({ ...eased, frame: look.frame });
    const key = keyOf(look.frame);
    if (this.body.texture.key !== key) this.body.setTexture(key);
    const visible = place.alpha > 0.004;
    this.body
      .setOrigin(WALKER_PICTURE.centerX / WALKER_PICTURE.width, WALKER_PICTURE.feet / WALKER_PICTURE.height)
      .setPosition(toPx(place.x + place.facing * eased.shift), toPx(place.y) - sink * scale)
      // 그림이 왼쪽을 본다
      .setScale(-this.flip * eased.sx * scale, eased.sy * scale)
      .setRotation(eased.tilt * side)
      .setTint(place.burn === null ? LOOK.tone[state.kind] : place.burn)
      .setAlpha(Math.min(1, place.alpha))
      .setVisible(visible);
    const beat = 0.5 + 0.5 * Math.cos(state.elapsed * LOOK.hz * Math.PI * 2);
    const heat = look.warn * beat;
    const cover =
      place.hurt > 0.02
        ? { color: LOOK.hurt, alpha: 0.85 * place.hurt }
        : heat > 0.02
          ? { color: mix(LOOK.warn, 0xffffff, 0.25 * heat), alpha: 0.75 * heat }
          : look.spent > 0.02
            ? { color: LOOK.spent, alpha: 0.35 * look.spent * place.alpha }
            : null;
    this.marks.update(this.body, visible ? cover : null, visible && look.warn > 0.3);
  }

  destroy(): void {
    this.body.destroy();
    this.marks.destroy();
  }
}
