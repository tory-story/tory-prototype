import type Phaser from 'phaser';
import { grateLidPaints } from '../art/grate';
import { toPx } from '../physics/world';
import type { LiftData } from '../rooms/rooms';
import { LIFT_CAB, LIFT_DEPTH, LIFT_TINT } from './liftArt';
import { drawPaints } from './paintSurface';

/**
 * 바닥의 격자 뚜껑을 밀고 올라오는 화물 승강기의 그림(2026-12-16). 여느 엘리베이터(view/liftArt.ts)처럼 철골 탑을 세우지 않고, 칸이 쇠밧줄 두 가닥에 매달려
 * 바닥의 구멍으로 오르내린다. 밧줄은 구멍과 뚜껑을 지나 위층의 쇠 다리 밑에 단 윈치로 올라간다.
 * 처음에는 탑을 세우고 천장에서 잘랐더니, 타고 오를 때 탑의 윗부분이 부서진 것으로 보이고 무엇이 칸을 끌어올리는지 알 수 없었다(known-issues 206번).
 * 본보기는 보도의 철문을 밀고 올라오는 화물 승강기다. 칸 위의 쇠 활이 문 두 짝을 밑에서 밀어 열고, 칸이 내려가면 문이 제 무게로 닫힌다.
 * 그래서 뚜껑이 아래에서만 열린다는 것이 그림으로 보인다. 그림은 tools/hoist-art.py가 만든다.
 */
const FILES = import.meta.glob<string>('../assets/lift/hoist-*.png', { eager: true, query: '?url&no-inline', import: 'default' });
const NAMES = ['winch', 'rope', 'bow', 'shaft'] as const;
const keyOf = (name: (typeof NAMES)[number]): string => `hoist-${name}`;
/** 아래의 숫자는 그림에서 잰 값이다(그림 px). 축척은 칸 그림과 같다 */
/** 윈치: 폭 안에서 구멍의 가운데에 맞추는 x, 도르래 축의 y */
const WINCH = { centerX: 180.5, axleY: 121 };
/** 밧줄: 가운데에서 떨어진 거리와 그림의 높이 */
const ROPE = { reach: 143, height: 2040 };
/** 쇠 활: 지붕의 윗면에 닿는 y, 밧줄 고리의 높이, 활의 반폭과 솟은 높이 */
const BOW = { height: 76, foot: 74, ring: 17, half: 130, rise: 62 };
/** 뚜껑 한 짝이 젖혀지는 가장 큰 각(라디안). 칸의 모서리에 기대어 거의 선다 */
const LEAF_OPEN = 1.54;
/** 뚜껑 그림의 해상도(1m의 px)와, 경첩이 위아래로 나온 만큼의 여백(m) */
const LEAF = { key: 'hoist-leaf', density: 300, pad: 0.02 };
/** 구멍 안쪽은 구멍의 검은 바탕(roomView의 DEPTH.hole) 앞이고 칸의 뒤다. 윈치는 밧줄의 앞, 뚜껑은 격자 뚜껑의 자리(roomView의 DEPTH.grate)다 */
const DEPTH = { shaft: -10.75, rope: LIFT_DEPTH.cab - 0.05, winch: LIFT_DEPTH.cab + 0.1, leaf: -8.5 };
/** 윈치에 곱하는 색. 손에 닿지 않는 배경의 기계라 칸보다 어둡게 둔다 */
const WINCH_TINT = 0x6d766b;

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts) */
export function queueHoistArt(scene: Phaser.Scene): void {
  for (const name of NAMES) {
    const url = FILES[`../assets/lift/hoist-${name}.png`];
    if (url && !scene.textures.exists(keyOf(name))) scene.load.image(keyOf(name), url);
  }
}

export function hoistArtReady(scene: Phaser.Scene): boolean {
  return NAMES.every((name) => scene.textures.exists(keyOf(name)));
}

/** 뚜껑 한 짝의 그림. 왼쪽 끝이 경첩이다. 처음 쓸 때 한 번 그린다 */
function leafTexture(scene: Phaser.Scene, width: number, thick: number): string {
  if (scene.textures.exists(LEAF.key)) return LEAF.key;
  const { density, pad } = LEAF;
  const texture = scene.textures.createCanvas(LEAF.key, Math.ceil(width * density), Math.ceil((thick + pad * 2) * density));
  const context = texture?.getContext();
  if (!texture || !context) return LEAF.key;
  context.setTransform(density, 0, 0, density, 0, pad * density);
  drawPaints(context, grateLidPaints({ left: 0, top: 0, width, thick }));
  texture.refresh();
  return LEAF.key;
}

export class HoistArt {
  /** 이번 프레임에 뚜껑이 밀려 열리기 시작했거나 도로 닫혔는지. 소리와 흔들림은 RoomScene이 낸다 */
  knocked = false;
  private readonly scene: Phaser.Scene;
  private readonly data: LiftData;
  private readonly mouth: NonNullable<LiftData['mouth']>;
  private readonly still: Phaser.GameObjects.Image[];
  private readonly ropes: Phaser.GameObjects.Image[];
  private readonly bow: Phaser.GameObjects.Image;
  private readonly cab: Phaser.GameObjects.Image;
  private readonly leaves: readonly [left: Phaser.GameObjects.Image, right: Phaser.GameObjects.Image];
  /** 그림 px 하나가 몇 m인지 */
  private readonly k: number;
  private readonly centerX: number;
  /** 뚜껑의 밑면(y, m). 활이 여기에 닿으면 열리기 시작한다 */
  private readonly under: number;
  /** 밧줄이 도르래에 감기는 높이(y, m) */
  private readonly axle: number;
  private angle: number | null = null;

  /** thick은 뚜껑의 두께(m)다. 뚜껑의 윗면은 승강기의 위 끝과 같은 높이다 */
  constructor(scene: Phaser.Scene, data: LiftData, mouth: NonNullable<LiftData['mouth']>, thick: number) {
    this.scene = scene;
    this.data = data;
    this.mouth = mouth;
    this.k = (data.right - data.left) / LIFT_CAB.width;
    this.centerX = (data.left + data.right) / 2;
    this.under = data.high + thick;
    this.axle = data.ropeTop + WINCH.axleY * this.k;
    const scale = toPx(this.k);
    const add = (key: string, depth: number, tint = LIFT_TINT): Phaser.GameObjects.Image => scene.add.image(0, 0, key).setScale(scale).setDepth(depth).setTint(tint);
    const shaft = add(keyOf('shaft'), DEPTH.shaft).setOrigin(0, 0).setPosition(toPx(mouth.left), toPx(this.under));
    const winch = add(keyOf('winch'), DEPTH.winch, WINCH_TINT).setOrigin(0, 0).setPosition(toPx(this.centerX - WINCH.centerX * this.k), toPx(data.ropeTop));
    this.still = [shaft, winch];
    this.ropes = [-1, 1].map((side) => add(keyOf('rope'), DEPTH.rope).setOrigin(0.5, 1).setX(toPx(this.centerX + side * ROPE.reach * this.k)));
    this.bow = add(keyOf('bow'), LIFT_DEPTH.cab - 0.01).setOrigin(0.5, BOW.foot / BOW.height).setX(toPx(this.centerX));
    this.cab = add(LIFT_CAB.key, LIFT_DEPTH.cab).setOrigin(0.5, LIFT_CAB.deck / LIFT_CAB.height).setX(toPx(this.centerX));
    const key = leafTexture(scene, (mouth.right - mouth.left) / 2, thick);
    const leaf = (x: number): Phaser.GameObjects.Image =>
      scene.add.image(toPx(x), toPx(data.high + thick / 2), key).setScale(toPx(1) / LEAF.density).setDepth(DEPTH.leaf);
    this.leaves = [leaf(mouth.left).setOrigin(0, 0.5), leaf(mouth.right).setOrigin(1, 0.5).setFlipX(true)];
  }

  /** top은 지금 판 윗면의 y(m)다 */
  update(top: number): void {
    const roof = top - LIFT_CAB.deck * this.k;
    this.cab.setY(toPx(top));
    this.bow.setY(toPx(roof));
    const ring = roof - BOW.ring * this.k;
    const shown = Math.min(ROPE.height, Math.max(0, (ring - this.axle) / this.k));
    for (const rope of this.ropes) rope.setY(toPx(ring)).setCrop(0, ROPE.height - shown, rope.width, shown);
    const angle = this.leafAngle(roof);
    const [left, right] = this.leaves;
    left.setRotation(-angle);
    right.setRotation(angle);
    this.knocked = this.angle !== null && angle > 0 !== this.angle > 0 && this.onScreen();
    this.angle = angle;
  }

  /** 칸이 밀어 올린 뚜껑 한 짝의 각(라디안). 활과 지붕 모서리의 점마다 경첩에서 본 각을 재어 가장 큰 것이다. roof는 칸 지붕의 윗면이다 */
  private leafAngle(roof: number): number {
    const { k, under, mouth } = this;
    const half = (mouth.right - mouth.left) / 2;
    let angle = Math.atan2(under - roof, half - (this.data.right - this.data.left) / 2);
    for (let i = 0; i <= 12; i += 1) {
      const s = i / 12;
      const height = BOW.rise * Math.sqrt(1 - (1 - s) ** 2);
      angle = Math.max(angle, Math.atan2(under - (roof - height * k), half - BOW.half * k * (1 - s)));
    }
    return Math.min(LEAF_OPEN, Math.max(0, angle));
  }

  private onScreen(): boolean {
    const view = this.scene.cameras.main.worldView;
    const [x, y] = [toPx(this.centerX), toPx(this.under)];
    return x > view.x && x < view.right && y > view.y && y < view.bottom;
  }

  destroy(): void {
    for (const image of [...this.still, ...this.ropes, this.bow, this.cab, ...this.leaves]) image.destroy();
  }
}
