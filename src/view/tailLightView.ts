import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';

/** 꼬리 가시 하나의 자리와 반지름(방 좌표, m) */
export interface Spine {
  x: number;
  y: number;
  r: number;
}

/** 프레임 위의 불빛은 토리 그림 바로 앞에, 다시 켜질 때의 고리는 그보다 앞에 온다(토리 그림은 20) */
const DEPTH = { light: 21, effect: 22 };
/** 켜진 불빛이 천천히 숨 쉬듯 밝아졌다 어두워지는 빠르기(Hz)와 폭 */
const PULSE = { hz: 0.8, depth: 0.18 };
/** 게이지가 다 차서 불빛이 다시 켜질 때 퍼지는 고리. 사는 시간(초)과 가장 큰 반지름(m) */
const FLASH = { seconds: 0.55, radius: 0.32 };

interface Flash {
  x: number;
  y: number;
  age: number;
}

/**
 * 꼬리 가시의 불빛(PLAN 6.2). 디자인 담당의 프레임으로 그리는 동안 가시 셋 위에 켜진 불빛과 꺼진 불빛을 얹는다. 코드로 그리는 동안에는
 * 불빛을 src/tori/drawing.ts가 꼬리와 함께 칠하므로 여기서는 얹지 않는다. 켜진 불빛 수가 늘면 다시 켜진 불빛에서 고리가 퍼진다.
 * 몸 쪽부터 켜진 수만큼 켜 있고, 꼬리 끝 쪽부터 꺼진다. 자를 때 꺼지는 순간은 여기서 꾸미지 않는다. 자르는 연출(암전과
 * 왼쪽 위 꼬리 그림에서 불빛이 꺼지는 것)은 10절 3단계가 맡는다(2026-12-14 개발 담당 결정).
 */
export class TailLightView {
  private readonly config: GameConfig;
  private readonly light: Phaser.GameObjects.Graphics;
  private readonly effect: Phaser.GameObjects.Graphics;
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
   * (프레임이면 onFrame과 같고, 코드로 그리면 계산한 꼬리의 불빛 자리). 다시 켜질 때의 고리는 spots에서 시작한다.
   */
  update(dt: number, lights: number, onFrame: readonly Spine[] | null, spots: readonly Spine[]): void {
    this.time += dt;
    if (this.shown !== null) for (let k = this.shown; k < lights; k += 1) this.relight(spots[k]);
    this.shown = lights;
    this.drawLights(lights, onFrame);
    this.drawEffects(dt);
  }

  /** 불빛의 투명도(0~1). 맞은 토리가 깜빡이는 동안 몸과 함께 옅어진다(sim/hurt.ts) */
  fade(alpha: number): void {
    this.light.setAlpha(alpha);
  }

  destroy(): void {
    this.light.destroy();
    this.effect.destroy();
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
