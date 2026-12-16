import Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Opponent } from '../sim/opponent';
import { foe1Key } from './foe1Art';
import { foe1Pose, FOE1_FRAMES, FOE1_PICTURE } from './foe1Pose';
import type { Foe1Pose } from './foe1Pose';
import { FigureMarks, flushTint } from './figureMarks';
import type { FigureTint } from './figureMarks';
import { drawOpenStars, openingLeft } from './openingMark';

/** 몸을 뒤집는 빠르기(1초에 몇 배로 다가가는지). 보스와 같다(view/naruView.ts) */
const FLIP_RATE = 24;
/** 늘임과 기울기와 옮김이 다음 자세로 이어지는 빠르기. 그림은 장마다 바뀌어도 몸은 끊기지 않는다 */
const EASE_RATE = 26;

/** 첫 전투 상대의 몸. 판정(sim/opponent.ts)과는 상관없이 보이는 모습만 바꾼다. 그림이 왼쪽을 보므로 오른쪽을 볼 때 뒤집는다. */
export class Foe1Puppet {
  private readonly body: Phaser.GameObjects.Image;
  private readonly marks: FigureMarks;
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
    this.body = scene.add.image(0, 0, key).setDepth(depth - 0.2);
    this.marks = new FigureMarks(scene, key, depth - 0.2);
  }

  destroy(): void {
    this.body.destroy();
    this.marks.destroy();
  }

  /** 한 프레임을 그린다. pose는 몸 가운데의 자리(m)다. front에는 몸 앞에 오는 것(빈틈 동안의 별)을 그린다. */
  update(foe: Opponent, pose: Point, dt: number, tint: FigureTint | null, front: Phaser.GameObjects.Graphics): void {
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
    const key = foe1Key(look.frame);
    if (this.body.texture.key !== key) this.body.setTexture(key);
    this.body
      .setOrigin(FOE1_PICTURE.centerX / FOE1_PICTURE.width, feet / FOE1_PICTURE.height)
      .setPosition(at.x, at.y)
      .setScale(-(this.flip ?? 1) * sx * scale, sy * scale)
      .setRotation(tilt * Math.sign(this.flip ?? 1));
    if (foe.enraged && !foe.defeated) this.body.setTint(flushTint(this.time));
    else this.body.clearTint();
    const left = openingLeft(foe);
    this.marks.update(this.body, tint, left !== null);
    if (left !== null) {
      const over = { x: -(this.flip ?? 1) * (head.x - FOE1_PICTURE.centerX) * scale * sx, y: (head.y - feet) * scale * sy };
      drawOpenStars(front, { x: at.x + over.x, y: at.y + over.y }, this.time, left);
    }
  }
}
