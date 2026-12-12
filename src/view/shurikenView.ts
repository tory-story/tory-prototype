import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Simulation } from '../sim/simulation';
import { ART_PX_PER_M, WEAPON_ART } from './weaponArt';

/**
 * 날아가는 표창(sim/shuriken.ts)을 그린다. 기획 담당이 그린 표창 그림(src/assets/weapons/shuriken.png)을 가운데의 파란 점
 * (WEAPON_ART.cutter.hold)을 축으로 돌려 그린다. 네 날의 길이가 조금씩 달라도 파란 점이 축이라 가운데가 흔들리지 않는다(PLAN 11.10).
 * 그림을 끄거나(frames.weaponArt) 아직 불러오지 못했으면 무기 색의 네 날 별을 도형으로 그린다. 꼬리 끝의 표창과 같은 깊이다.
 */

/** 꼬리 끝의 무기 그림과 같은 깊이(view/guardView.ts의 DEPTH.tip) */
const DEPTH = 21;
/** 그림이 없을 때의 도형. 날 끝까지의 반지름과 날 사이 오목한 곳의 반지름(m), 테두리 */
const STAR_SHAPE = { outer: 0.15, inner: 0.05, edge: 0x14110f, edgeWidth: 0.025 };

export class ShurikenView {
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly scene: Phaser.Scene;
  private readonly images: Phaser.GameObjects.Image[] = [];
  private readonly shapes: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.scene = scene;
    this.sim = sim;
    this.config = config;
    this.shapes = scene.add.graphics().setDepth(DEPTH);
  }

  update(): void {
    this.shapes.clear();
    for (const image of this.images) image.setVisible(false);
    const art = WEAPON_ART.cutter;
    const useArt = art && this.config.frames.weaponArt && this.scene.textures.exists(art.key) ? art : null;
    this.sim.starLooks().forEach(({ x, y, angle }, i) => {
      if (!useArt) {
        this.drawShape(x, y, angle);
        return;
      }
      const image = (this.images[i] ??= this.scene.add.image(0, 0, useArt.key).setDepth(DEPTH));
      const scale = toPx(1) / ART_PX_PER_M;
      image
        .setTexture(useArt.key)
        .setOrigin(useArt.hold.x / useArt.width, useArt.hold.y / useArt.height)
        .setPosition(toPx(x), toPx(y))
        .setRotation(angle)
        .setScale(scale)
        .setVisible(true);
    });
  }

  destroy(): void {
    this.shapes.destroy();
    for (const image of this.images) image.destroy();
    this.images.length = 0;
  }

  /** 그림이 없을 때 무기 색의 네 날 별 */
  private drawShape(x: number, y: number, angle: number): void {
    const g = this.shapes;
    const trace = (): void => {
      g.beginPath();
      for (let k = 0; k < 8; k += 1) {
        const radius = k % 2 === 0 ? STAR_SHAPE.outer : STAR_SHAPE.inner;
        const a = angle + (k * Math.PI) / 4;
        const [px, py] = [toPx(x + radius * Math.cos(a)), toPx(y + radius * Math.sin(a))];
        if (k === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
    };
    g.fillStyle(this.config.weaponCutter.color, 1);
    trace();
    g.fillPath();
    g.lineStyle(toPx(STAR_SHAPE.edgeWidth), STAR_SHAPE.edge, 1);
    trace();
    g.strokePath();
  }
}
