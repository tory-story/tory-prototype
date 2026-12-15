import type Phaser from 'phaser';
import { toPx } from '../physics/world';

/**
 * 불에 타는 상대의 모습(2026-12-15 밤 연출 담당). 근접 강타 무기의 불에 맞아 타는 동안 1초에 한 번 붉게 번쩍이고,
 * 번쩍일 때마다 그 1초 동안 깎인 체력을 숫자로 머리 위에 띄워 위로 떠오르며 사라지게 한다. 결투 상대(view/duelView.ts)와
 * 경비 몬스터(view/guardView.ts)가 함께 쓴다. 숫자에는 글을 붙이지 않는다.
 */
export const BURN_TINT = 0xff4a32;
/** 번쩍임의 간격과 길이(초), 숫자가 떠오르는 높이(m)와 시간(초) */
const BURN = { every: 1, flash: 0.3, rise: 0.6, seconds: 0.9 };

interface Track {
  /** 다음 번쩍임까지(초) */
  next: number;
  /** 지난 번쩍임 뒤로 지난 시간(초) */
  since: number;
  /** 지난 프레임의 체력과, 지난 번쩍임 뒤로 깎인 체력 */
  health: number;
  lost: number;
}

interface Floater {
  text: Phaser.GameObjects.Text;
  x: number;
  y: number;
  age: number;
}

export class BurnMarks {
  private readonly scene: Phaser.Scene;
  private readonly tracks = new Map<unknown, Track>();
  private readonly floaters: Floater[] = [];
  private seen = new Set<unknown>();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  /** 프레임의 처음에 부른다 */
  begin(dt: number): void {
    this.seen = new Set();
    for (const floater of this.floaters) {
      floater.age += dt;
      const t = Math.min(1, floater.age / BURN.seconds);
      floater.text.setPosition(toPx(floater.x), toPx(floater.y - BURN.rise * t)).setAlpha(1 - t * t);
    }
    for (const floater of this.floaters.filter(({ age }) => age >= BURN.seconds)) floater.text.destroy();
    this.floaters.splice(0, this.floaters.length, ...this.floaters.filter(({ age }) => age < BURN.seconds));
  }

  /**
   * 상대 하나. burning이면 번쩍일 때인지(true)를 준다. health는 지금 체력, (x, top)은 머리 위 가운데(m)다.
   * 타기 시작하면 바로 한 번 번쩍이고, 그 뒤 1초마다 번쩍이며 깎인 체력을 띄운다.
   */
  mark(key: unknown, burning: boolean, health: number, x: number, top: number, dt: number): boolean {
    this.seen.add(key);
    let track = this.tracks.get(key);
    if (!burning) {
      if (track && track.lost >= 0.5) this.float(track.lost, x, top);
      this.tracks.delete(key);
      return false;
    }
    if (!track) {
      track = { next: BURN.every, since: 0, health, lost: 0 };
      this.tracks.set(key, track);
    }
    track.lost += Math.max(0, track.health - health);
    track.health = health;
    track.since += dt;
    track.next -= dt;
    if (track.next <= 0) {
      track.next += BURN.every;
      track.since = 0;
      if (track.lost > 0) this.float(track.lost, x, top);
      track.lost = 0;
    }
    return track.since < BURN.flash;
  }

  /** 프레임의 끝에 부른다. 이번 프레임에 보지 못한 상대(사라진 몬스터)는 잊는다 */
  end(): void {
    for (const key of [...this.tracks.keys()]) if (!this.seen.has(key)) this.tracks.delete(key);
  }

  destroy(): void {
    for (const { text } of this.floaters) text.destroy();
    this.floaters.length = 0;
    this.tracks.clear();
  }

  private float(lost: number, x: number, y: number): void {
    const text = this.scene.add
      .text(toPx(x), toPx(y), String(Math.max(1, Math.round(lost))), {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ff8a5c',
        stroke: '#3a0d06',
        strokeThickness: 5,
      })
      .setOrigin(0.5, 1)
      .setDepth(60);
    this.floaters.push({ text, x, y, age: 0 });
  }
}
