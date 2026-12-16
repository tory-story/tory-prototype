import Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Opponent } from '../sim/opponent';
import { foe1Key } from './foe1Art';
import { foe1Pose, FOE1_FRAMES, FOE1_PICTURE } from './foe1Pose';
import type { Foe1Pose } from './foe1Pose';
import { mix } from './hazardView';
import { drawOpenStars, OPEN_COLOR, openingLeft } from './openingMark';

/** 몸에 덮는 색. 예고의 주황, 빈틈의 흐린 색, 맞은 순간의 하양이다 */
export interface Foe1Tint {
  color: number;
  alpha: number;
}

/** 몸을 뒤집는 빠르기(1초에 몇 배로 다가가는지). 보스와 같다(view/naruView.ts) */
const FLIP_RATE = 24;
/** 늘임과 기울기와 옮김이 다음 자세로 이어지는 빠르기. 그림은 장마다 바뀌어도 몸은 끊기지 않는다 */
const EASE_RATE = 26;
/** 빈틈 동안 몸 둘레에 두르는 하얀 테. 같은 그림을 하얗게 칠해 둘레로 copies번 조금씩 밀어 뒤에 겹친다 */
const RIM = { copies: 12, width: 0.05 };
/**
 * 2페이즈의 홍조(설계 문서의 "몸에 진한 핑크 홍조"). 그림의 색에 곱해 분홍을 진하게 하고, 1초에 hz번 더 붉어졌다 돌아온다.
 * 예고의 주황 깜빡임보다 훨씬 느려 헷갈리지 않는다
 */
const FLUSH = { calm: 0xffc4dc, deep: 0xff9cc0, hz: 0.9 };

/** 첫 전투 상대의 몸. 판정(sim/opponent.ts)과는 상관없이 보이는 모습만 바꾼다. 그림이 왼쪽을 보므로 오른쪽을 볼 때 뒤집는다. */
export class Foe1Puppet {
  private readonly body: Phaser.GameObjects.Image;
  private readonly cover: Phaser.GameObjects.Image;
  private readonly rims: Phaser.GameObjects.Image[];
  private time = 0;
  private phase: Opponent['phase'] | null = null;
  /** 지금 단계에 들어선 뒤 지난 시간(초). 쓰러진 상대는 스스로 시간을 세지 않아 여기서 센다 */
  phaseSeconds = 0;
  private last: Point | null = null;
  private speed = 0;
  private travelled = 0;
  private flip: number | null = null;
  private eased: Pick<Foe1Pose, 'sx' | 'sy' | 'tilt' | 'shift'> = { sx: 1, sy: 1, tilt: 0, shift: 0 };

  constructor(scene: Phaser.Scene, depth: number) {
    const key = foe1Key('lizard_L_idle_01');
    const make = (order: number): Phaser.GameObjects.Image => scene.add.image(0, 0, key).setDepth(depth - order);
    this.rims = Array.from({ length: RIM.copies }, () => make(0.3).setTint(OPEN_COLOR).setTintMode(Phaser.TintModes.FILL).setVisible(false));
    this.body = make(0.2);
    this.cover = make(0.1).setTintMode(Phaser.TintModes.FILL).setVisible(false);
  }

  destroy(): void {
    for (const object of [this.body, this.cover, ...this.rims]) object.destroy();
  }

  /** 한 프레임을 그린다. pose는 몸 가운데의 자리(m)다. front에는 몸 앞에 오는 것(빈틈 동안의 별)을 그린다. */
  update(foe: Opponent, pose: Point, dt: number, tint: Foe1Tint | null, front: Phaser.GameObjects.Graphics): void {
    this.time += dt;
    this.phaseSeconds = this.phase === foe.phase ? this.phaseSeconds + dt : 0;
    this.phase = foe.phase;
    if (dt > 0) {
      const moved = (pose.x - (this.last ?? pose).x) * foe.facing;
      this.speed += (moved / dt - this.speed) * (1 - Math.exp(-dt * 14));
      this.travelled += moved;
      this.last = { x: pose.x, y: pose.y };
    }
    const look = foe1Pose({
      phase: foe.phase,
      elapsed: foe.defeated ? this.phaseSeconds : foe.elapsed,
      attack: foe.attack?.group ?? null,
      windupSeconds: foe.windupSeconds,
      strike: foe.strike,
      progress: foe.arcProgress,
      speed: this.speed,
      travelled: this.travelled,
      time: this.time,
    });
    const facing = look.turned ? -foe.facing : foe.facing;
    this.flip = this.flip === null ? facing : this.flip + (facing - this.flip) * (1 - Math.exp(-dt * FLIP_RATE));
    const ease = 1 - Math.exp(-dt * EASE_RATE);
    for (const key of ['sx', 'sy', 'tilt', 'shift'] as const) this.eased[key] += (look[key] - this.eased[key]) * ease;

    const { sx, sy, tilt, shift } = this.eased;
    const { feet, head } = FOE1_FRAMES[look.frame];
    const scale = toPx(foe.height) / FOE1_PICTURE.bodyHeight;
    const at = { x: toPx(pose.x + foe.facing * shift), y: toPx(pose.y + foe.height / 2) };
    const place = (image: Phaser.GameObjects.Image, dx = 0, dy = 0): void => {
      const key = foe1Key(look.frame);
      if (image.texture.key !== key) image.setTexture(key);
      image
        .setOrigin(FOE1_PICTURE.centerX / FOE1_PICTURE.width, feet / FOE1_PICTURE.height)
        .setPosition(at.x + dx, at.y + dy)
        .setScale(-(this.flip ?? 1) * sx * scale, sy * scale)
        .setRotation(tilt * Math.sign(this.flip ?? 1));
    };
    place(this.body);
    if (foe.enraged && !foe.defeated) this.body.setTint(mix(FLUSH.calm, FLUSH.deep, 0.5 - 0.5 * Math.cos(this.time * FLUSH.hz * Math.PI * 2)));
    else this.body.clearTint();
    this.cover.setVisible(tint !== null);
    if (tint) {
      place(this.cover);
      this.cover.setTint(tint.color).setAlpha(tint.alpha);
    }
    const left = openingLeft(foe);
    this.rims.forEach((image, i) => {
      image.setVisible(left !== null);
      if (left === null) return;
      const angle = (i / RIM.copies) * Math.PI * 2;
      place(image, toPx(Math.cos(angle) * RIM.width), toPx(Math.sin(angle) * RIM.width));
    });
    if (left !== null) {
      const over = { x: -(this.flip ?? 1) * (head.x - FOE1_PICTURE.centerX) * scale * sx, y: (head.y - feet) * scale * sy };
      drawOpenStars(front, { x: at.x + over.x, y: at.y + over.y }, this.time, left);
    }
  }
}
