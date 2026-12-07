import type Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Simulation } from '../sim/simulation';

const DEPTH = 50;
const NEAR_COLOR = 0xffd24a;
const HOLD_COLOR = 0x7cc4ff;
const TARGET_COLOR = 0xffffff;
const STRIKE_COLOR = 0xfff2c0;
/** 타격 자국이 남는 스텝 수 */
const STRIKE_STEPS = 10;
const STRIKE_RADIUS = { from: 0.12, to: 0.45 };
/** 방어구에 튕긴 타의 고리 색(피해 0, 세기 있음) */
const BLOCK_COLOR = 0x9aa0a6;
/** 한 타의 세기(sim/strike.ts의 Strike.strength)에 따라 고리를 키우는 폭. 세기 1이 1배이고, 줄어든 타는 작게, 센 타는 크게 퍼진다. */
const STRIKE_SIZE = { base: 0.7, perStrength: 0.3, max: 1.6 };
const CUT_COLOR = 0xff6b6b;
const CUT_RADIUS = 0.16;

/** 꼬리 조작을 돕는 표시: 잡을 수 있는 것, 잡은 자리, 상대 커서, 타격 자국, Q를 누르는 동안 자를 자리 */
export class TailOverlay {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly sim: Simulation;

  constructor(scene: Phaser.Scene, sim: Simulation) {
    this.sim = sim;
    this.graphics = scene.add.graphics().setDepth(DEPTH);
  }

  /** showTarget은 화면에 커서가 없을 때(상대 커서) 꼬리가 노리는 자리를 그릴지다 */
  update(showTarget: boolean): void {
    const g = this.graphics.clear();
    const { tori, strikes, stepCount, controller } = this.sim;
    const look = this.sim.toriLook().tail;
    const tip = look[look.length - 1];

    const { near, holding } = tori.grab;
    if (near) this.ring(this.sim.poseOf(near.body), 0.16, NEAR_COLOR, 0.9);
    if (holding) g.fillStyle(HOLD_COLOR, 0.9).fillCircle(toPx(tip.x), toPx(tip.y), toPx(0.05));

    if (showTarget && controller.target) {
      this.ring(controller.target, 0.07, TARGET_COLOR, 0.8);
      g.fillStyle(TARGET_COLOR, 0.8).fillCircle(toPx(controller.target.x), toPx(controller.target.y), 2);
    }

    for (const { x, y, step, damage, strength } of strikes.recent) {
      const t = (stepCount - step) / STRIKE_STEPS;
      if (t >= 1) continue;
      // 센 타일수록 고리가 크게 퍼진다. 물건을 친 타(세기 0)는 예전 크기다. 방어구에 튕긴 타는 회색이다.
      const size = strength > 0 ? Math.min(STRIKE_SIZE.max, STRIKE_SIZE.base + STRIKE_SIZE.perStrength * strength) : 1;
      const color = damage <= 0 && strength > 0 ? BLOCK_COLOR : STRIKE_COLOR;
      this.ring({ x, y }, (STRIKE_RADIUS.from + (STRIKE_RADIUS.to - STRIKE_RADIUS.from) * t) * size, color, 1 - t);
    }
    this.drawCutHold();
  }

  /** 디버그 키 Q를 누르는 동안, 끝 구간이 붙은 관절에 고리가 차오른다. 다 차면 그 자리가 끊긴다. */
  private drawCutHold(): void {
    const progress = this.sim.cutHoldProgress;
    const point = this.sim.tori.tail.cutPoint;
    if (progress <= 0 || !point) return;
    const [x, y, radius] = [toPx(point.x), toPx(point.y), toPx(CUT_RADIUS)];
    this.graphics.lineStyle(3, CUT_COLOR, 0.3).strokeCircle(x, y, radius);
    this.graphics.lineStyle(3, CUT_COLOR, 1);
    this.graphics.beginPath();
    this.graphics.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    this.graphics.strokePath();
  }

  destroy(): void {
    this.graphics.destroy();
  }

  private ring({ x, y }: Point, radius: number, color: number, alpha: number): void {
    this.graphics.lineStyle(3, color, alpha).strokeCircle(toPx(x), toPx(y), toPx(radius));
  }
}
