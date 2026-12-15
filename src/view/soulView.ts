import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Simulation } from '../sim/simulation';

/**
 * 영혼 빛의 색(PLAN 6.2). 꼬리 가시의 푸른 불빛(look.colorSpot 0x26c2e0)과 같은 계열이되 더 옅고 하늘빛에 가깝다.
 * 경고의 주황(PLAN 5절)과 겹치지 않는다. 날아가지 않는 빛(게이지가 가득 찼거나 켜진 불빛이 없을 때)은 빛이 빠진 회청색이다.
 */
const COLORS = { glow: 0x7fd6ff, core: 0xeafaff, idle: 0x9fb4bc };
/** 토리 그림(20)과 몬스터보다 앞, 결투의 연타 표시(48)보다 뒤 */
const DEPTH = 46;
/** 빛 한 줄기의 크기(m): 번진 빛, 가운데, 꼬리를 남기는 프레임 수 */
const MOTE = { glow: 0.12, core: 0.045, trail: 7 };
/** 흡수될 때 토리 몸통에서 퍼지는 작은 고리와, 게이지가 가득 찰 때 퍼지는 큰 고리. 사는 시간(초)과 가장 큰 반지름(m) */
const GULP = { seconds: 0.28, radius: 0.32 };
const FULL = { seconds: 0.6, radius: 0.85 };

interface Ring {
  x: number;
  y: number;
  age: number;
  seconds: number;
  radius: number;
}

/**
 * 영혼 빛을 그린다(PLAN 6.2, sim/souls.ts). 줄기마다 지나온 자리에 옅어지는 꼬리를 남기고, 토리에 닿으면 몸통에서 작은 고리가 퍼진다.
 * 꼬리 게이지가 가득 차는 순간에는 큰 고리가 한 번 퍼진다. 방을 다시 만들면 새로 만든다.
 */
export class SoulView {
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly trails = new Map<number, { x: number; y: number }[]>();
  private rings: Ring[] = [];
  private gauge: number;

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.sim = sim;
    this.config = config;
    this.graphics = scene.add.graphics().setDepth(DEPTH).setBlendMode('ADD');
    this.gauge = sim.state.gauge;
  }

  update(dt: number): void {
    const { torso } = this.sim.toriLook();
    const motes = this.sim.souls;
    const alive = new Set(motes.map(({ id }) => id));
    // 날아가던 빛이 사라졌으면 토리에 닿은 것이다. 자르는 동안 한꺼번에 지운 것은 닿은 것이 아니다
    for (const id of this.trails.keys()) {
      if (alive.has(id)) continue;
      if (this.sim.tailCut === null) this.ring(torso, GULP);
      this.trails.delete(id);
    }
    const gauge = this.sim.state.gauge;
    if (gauge >= 1 - 1e-6 && this.gauge < 1 - 1e-6 && this.sim.state.lights > 0) this.ring(torso, FULL);
    this.gauge = gauge;

    const g = this.graphics;
    g.clear();
    for (const mote of motes) {
      const head = { x: toPx(mote.x), y: toPx(mote.y) };
      if (!mote.absorbing) {
        // 떠올라 사라지는 빛. 꼬리 없이 옅어진다
        const fade = Math.max(0, 1 - mote.age / Math.max(this.config.soul.fadeSeconds, 0.05));
        g.fillStyle(COLORS.idle, 0.28 * fade).fillCircle(head.x, head.y, toPx(MOTE.glow) * 0.8);
        g.fillStyle(COLORS.core, 0.5 * fade).fillCircle(head.x, head.y, toPx(MOTE.core) * 0.8);
        continue;
      }
      let trail = this.trails.get(mote.id);
      if (!trail) {
        trail = [];
        this.trails.set(mote.id, trail);
      }
      if (dt > 0) trail.unshift(head);
      if (trail.length > MOTE.trail) trail.length = MOTE.trail;
      trail.forEach((point, k) => {
        const t = 1 - k / MOTE.trail;
        g.fillStyle(COLORS.glow, 0.32 * t).fillCircle(point.x, point.y, toPx(MOTE.glow) * (0.35 + 0.65 * t));
      });
      // 갓 나온 빛은 크게 번졌다가 줄어든다
      const swell = 1 + 0.6 * Math.max(0, 1 - mote.age / 0.12);
      g.fillStyle(COLORS.glow, 0.45).fillCircle(head.x, head.y, toPx(MOTE.glow) * swell);
      g.fillStyle(COLORS.core, 0.95).fillCircle(head.x, head.y, toPx(MOTE.core));
    }
    for (const ring of this.rings) {
      ring.age += dt;
      const t = Math.min(1, ring.age / ring.seconds);
      if (t >= 1) continue;
      const radius = toPx(ring.radius) * (0.2 + 0.8 * Math.sqrt(t));
      g.lineStyle(toPx(0.035) * (1 - t) + 1, COLORS.core, 0.9 * (1 - t)).strokeCircle(toPx(ring.x), toPx(ring.y), radius);
      g.fillStyle(COLORS.glow, 0.25 * (1 - t)).fillCircle(toPx(ring.x), toPx(ring.y), radius * 0.7);
    }
    this.rings = this.rings.filter((ring) => ring.age < ring.seconds);
  }

  destroy(): void {
    this.graphics.destroy();
  }

  private ring(at: { x: number; y: number }, kind: { seconds: number; radius: number }): void {
    this.rings.push({ x: at.x, y: at.y, age: 0, ...kind });
  }
}
