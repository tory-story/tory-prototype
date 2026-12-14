import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';

/** 꼬리 가시 하나의 자리와 반지름(방 좌표, m) */
export interface Spine {
  x: number;
  y: number;
  r: number;
}

/** 프레임 위의 불빛은 토리 그림 바로 앞에, 떨어지는 빛 조각은 그보다 앞에 온다(토리 그림은 20) */
const DEPTH = { light: 21, effect: 22 };
/** 켜진 불빛이 천천히 숨 쉬듯 밝아졌다 어두워지는 빠르기(Hz)와 폭 */
const PULSE = { hz: 0.8, depth: 0.18 };
/**
 * 자를 때 꺼진 불빛에서 떨어지는 빛 조각(PLAN 6.2). 조각 수, 처음 빠르기(m/s), 중력(m/s²), 사는 시간(초), 크기(m).
 * 꼬리가 잘려 떨어지던 것을 대신한다. 회귀 연출(cut.rewindSeconds 2초) 안에 다 떨어져 사라진다.
 */
const SHARDS = { count: 7, speed: 1.1, gravity: 6, seconds: 1.4, size: 0.026 };
/** 게이지가 다 차서 불빛이 다시 켜질 때 퍼지는 고리. 사는 시간(초)과 가장 큰 반지름(m) */
const FLASH = { seconds: 0.55, radius: 0.32 };

interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
}

interface Flash {
  x: number;
  y: number;
  age: number;
}

/**
 * 꼬리 가시의 불빛(PLAN 6.2). 디자인 담당의 프레임으로 그리는 동안 가시 셋 위에 켜진 불빛과 꺼진 불빛을 얹는다. 코드로 그리는 동안에는
 * 불빛을 src/tori/drawing.ts가 꼬리와 함께 칠하므로 여기서는 얹지 않는다. 켜진 불빛 수가 줄면 꺼진 불빛에서 빛 조각이 떨어지고,
 * 늘면 다시 켜진 불빛에서 고리가 퍼진다. 몸 쪽부터 켜진 수만큼 켜 있고, 꼬리 끝 쪽부터 꺼진다.
 */
export class TailLightView {
  private readonly config: GameConfig;
  private readonly light: Phaser.GameObjects.Graphics;
  private readonly effect: Phaser.GameObjects.Graphics;
  private shards: Shard[] = [];
  private flashes: Flash[] = [];
  private shown: number | null = null;
  private time = 0;

  constructor(scene: Phaser.Scene, config: GameConfig) {
    this.config = config;
    this.light = scene.add.graphics().setDepth(DEPTH.light);
    this.effect = scene.add.graphics().setDepth(DEPTH.effect).setBlendMode('ADD');
  }

  /**
   * lights는 켜진 불빛 수, onFrame은 프레임 위 가시 셋의 자리(프레임으로 그리지 않으면 null), spots는 지금 보이는 가시 셋의 자리다
   * (프레임이면 onFrame과 같고, 코드로 그리면 계산한 꼬리의 불빛 자리). 빛 조각과 고리는 spots에서 시작한다.
   */
  update(dt: number, lights: number, onFrame: readonly Spine[] | null, spots: readonly Spine[]): void {
    this.time += dt;
    if (this.shown !== null && lights !== this.shown) {
      if (lights < this.shown) for (let k = lights; k < this.shown; k += 1) this.burst(spots[k]);
      else for (let k = this.shown; k < lights; k += 1) this.relight(spots[k]);
    }
    this.shown = lights;
    this.drawLights(lights, onFrame);
    this.drawEffects(dt);
  }

  destroy(): void {
    this.light.destroy();
    this.effect.destroy();
  }

  private burst(spot: Spine | undefined): void {
    if (!spot) return;
    for (let i = 0; i < SHARDS.count; i += 1) {
      // 위쪽 반원으로 고르게 흩어진다. 조금씩 다르게 보이게 빠르기를 번갈아 바꾼다
      const angle = Math.PI * (0.15 + (0.7 * i) / Math.max(1, SHARDS.count - 1));
      const speed = SHARDS.speed * (i % 2 === 0 ? 1 : 0.65);
      this.shards.push({ x: spot.x, y: spot.y, vx: Math.cos(angle) * speed, vy: -Math.sin(angle) * speed, age: 0 });
    }
    this.flashes.push({ x: spot.x, y: spot.y, age: 0 });
  }

  private relight(spot: Spine | undefined): void {
    if (spot) this.flashes.push({ x: spot.x, y: spot.y, age: 0 });
  }

  private drawLights(lights: number, onFrame: readonly Spine[] | null): void {
    const g = this.light;
    g.clear();
    if (!onFrame) return;
    const { look } = this.config;
    onFrame.forEach((spine, k) => {
      const [x, y, r] = [toPx(spine.x), toPx(spine.y), toPx(spine.r)];
      if (k < lights) {
        const pulse = 1 - PULSE.depth * (0.5 + 0.5 * Math.sin(this.time * PULSE.hz * 2 * Math.PI + k * 1.3));
        g.fillStyle(look.colorSpot, 0.22 * pulse).fillCircle(x, y, r * 2.1);
        g.fillStyle(look.colorSpot, 0.45 * pulse).fillCircle(x, y, r * 1.25);
        g.fillStyle(look.colorSpotCore, 0.9).fillCircle(x, y - r * 0.12, r * 0.5);
      } else {
        // 꺼진 불빛은 그림의 청록 가시를 어둡게 덮는다
        g.fillStyle(look.colorSpotOff, 0.82).fillCircle(x, y, r * 1.05);
        g.fillStyle(look.colorOutline, 0.35).fillCircle(x, y + r * 0.15, r * 0.55);
      }
    });
  }

  private drawEffects(dt: number): void {
    const g = this.effect;
    g.clear();
    const { look } = this.config;
    for (const shard of this.shards) {
      shard.age += dt;
      shard.vy += SHARDS.gravity * dt;
      shard.x += shard.vx * dt;
      shard.y += shard.vy * dt;
      const left = 1 - shard.age / SHARDS.seconds;
      if (left <= 0) continue;
      const size = toPx(SHARDS.size) * (0.6 + 0.4 * left);
      g.fillStyle(look.colorSpot, 0.5 * left).fillCircle(toPx(shard.x), toPx(shard.y), size * 2.2);
      g.fillStyle(look.colorSpotCore, left).fillCircle(toPx(shard.x), toPx(shard.y), size);
    }
    this.shards = this.shards.filter((shard) => shard.age < SHARDS.seconds);
    for (const flash of this.flashes) {
      flash.age += dt;
      const t = Math.min(1, flash.age / FLASH.seconds);
      if (t >= 1) continue;
      const radius = toPx(FLASH.radius) * (0.25 + 0.75 * t);
      g.lineStyle(toPx(0.03) * (1 - t), look.colorSpotCore, 1 - t).strokeCircle(toPx(flash.x), toPx(flash.y), radius);
      g.fillStyle(look.colorSpot, 0.35 * (1 - t)).fillCircle(toPx(flash.x), toPx(flash.y), radius * 0.6);
    }
    this.flashes = this.flashes.filter((flash) => flash.age < FLASH.seconds);
  }
}
