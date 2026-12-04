import type Phaser from 'phaser';
import type { Blackout } from '../state/rewind';

/** 장면 전환의 검은 판(2000)보다 앞에 그린다 */
const DEPTH = 2001;
/** 화면이 흔들려도 가장자리가 드러나지 않게 화면 밖으로 더 덮는 폭(화면 크기에 대한 비율) */
const MARGIN = 0.1;
/** 눈의 가로 반지름(화면 폭에 대한 비율). 눈꼬리가 화면 양쪽 끝에서 화면 폭의 10%만큼 밖에 있다. */
const EYE_HALF_WIDTH = 0.6;
/** 눈꺼풀 가장자리를 흐리게 하는 폭(화면 높이에 대한 비율), 겹 수, 겹마다의 짙기 */
const FEATHER = 0.06;
const FEATHER_LAYERS = 12;
const FEATHER_ALPHA = 0.12;
/** 눈꺼풀이 만나는 높이를 둘 수 있는 범위(화면 높이에 대한 비율). 두 눈꺼풀이 모두 움직여 보이게 한다. */
const LINE_RANGE = [0.2, 0.8] as const;
/** 눈꺼풀 가장자리 곡선을 나누는 수 */
const SAMPLES = 40;

/**
 * 회귀 연출을 화면 위에 그린다(PLAN 7.4). 꼬리를 자른 뒤 화면 전체가 어두워지고, 회귀한 뒤에는
 * 위아래 눈꺼풀이 토리의 머리 높이에서 만나 있다가 꿈뻑이며 열린다. 언제 얼마나 뜨는지는 Simulation.blackout이 정한다.
 */
export class WakeView {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly width: number;
  private readonly height: number;
  private drawn = false;

  constructor(scene: Phaser.Scene) {
    this.width = scene.scale.width;
    this.height = scene.scale.height;
    this.graphics = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH);
  }

  /** lineY는 눈꺼풀이 만날 화면 높이(px)다. 토리의 머리 높이를 넘긴다. */
  update({ darkness, eyes }: Blackout, lineY: number): void {
    const g = this.graphics;
    if (darkness <= 0 && eyes >= 1) {
      if (this.drawn) g.clear();
      this.drawn = false;
      return;
    }
    g.clear();
    this.drawn = true;
    if (darkness > 0) this.cover(Math.min(1, darkness));
    if (eyes <= 0) this.cover(1);
    else if (eyes < 1) this.drawLids(eyes, lineY);
  }

  destroy(): void {
    this.graphics.destroy();
  }

  /** 화면 전체를 검게 덮는다 */
  private cover(alpha: number): void {
    const { width: w, height: h } = this;
    this.graphics.fillStyle(0x000000, alpha);
    this.graphics.fillRect(-MARGIN * w, -MARGIN * h, w * (1 + 2 * MARGIN), h * (1 + 2 * MARGIN));
  }

  /**
   * 위아래 눈꺼풀. 가장자리는 가운데가 가장 많이 열리는 타원 곡선이라, 조금 뜨면 가로로 긴 눈 모양이 된다.
   * eyes가 1에 다가가면 흐린 가장자리까지 화면 밖으로 나가므로, 1이 되어 그리지 않을 때 튀지 않는다.
   */
  private drawLids(eyes: number, lineY: number): void {
    const { width: w, height: h, graphics: g } = this;
    const y0 = Math.min(LINE_RANGE[1] * h, Math.max(LINE_RANGE[0] * h, lineY));
    const feather = FEATHER * h;
    const radius = EYE_HALF_WIDTH * w;
    const shape = (x: number): number => {
      const u = (x - w / 2) / radius;
      return Math.sqrt(Math.max(0, 1 - u * u));
    };
    // 화면 양쪽 끝에서 열린 비율. 다 뜨면 그 자리에서도 흐린 가장자리까지 화면 밖에 있게 한다.
    const corner = shape(0);
    const up = (eyes * (y0 + feather)) / corner;
    const down = (eyes * (h - y0 + feather)) / corner;
    const left = -MARGIN * w;
    const right = (1 + MARGIN) * w;
    // 곡선이 덮개의 바깥 변을 넘지 않게 한다. 넘으면 다각형이 꼬인다.
    const top = Math.min(-MARGIN * h, y0 - up) - 1;
    const bottom = Math.max((1 + MARGIN) * h, y0 + down) + 1;
    for (let layer = 0; layer <= FEATHER_LAYERS; layer += 1) {
      // 0번 겹은 짙은 눈꺼풀이고, 그 뒤 겹들은 열린 쪽으로 조금씩 더 나와 가장자리를 흐리게 한다
      const reach = (feather * layer) / FEATHER_LAYERS;
      g.fillStyle(0x000000, layer === 0 ? 1 : FEATHER_ALPHA);
      this.fillLid(left, right, top, (x) => y0 - up * shape(x) + reach);
      this.fillLid(left, right, bottom, (x) => y0 + down * shape(x) - reach);
    }
  }

  /** 바깥 변(edgeY)과 곡선 사이를 채운다 */
  private fillLid(left: number, right: number, edgeY: number, curve: (x: number) => number): void {
    const g = this.graphics;
    g.beginPath();
    g.moveTo(left, edgeY);
    g.lineTo(right, edgeY);
    for (let i = SAMPLES; i >= 0; i -= 1) {
      const x = left + ((right - left) * i) / SAMPLES;
      g.lineTo(x, curve(x));
    }
    g.closePath();
    g.fillPath();
  }
}
