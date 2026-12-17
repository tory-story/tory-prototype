import type Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { LiftData } from '../rooms/rooms';

/**
 * 엘리베이터 그림(2026-12-16 연출 담당). 리프트마다 맨 아래에 기초 구조물(base), 그 위로 철골 지지대(rail)를 필요한 만큼 이어 붙이고,
 * 판을 따라 엘리베이터 칸(cab)만 위아래로 움직인다. 세 그림은 연출 담당이 준 배치 그림의 축척 하나(그림 px)로 맞춰 두었다.
 * 칸의 폭이 판의 폭(LiftData.left~right)이 되게 전체를 키우고, 칸의 바닥 윗면을 판 윗면에 맞춘다.
 * 아래 숫자는 그림에서 잰 자리값이다(그림 px).
 */
const FILES = import.meta.glob<string>('../assets/lift/*.png', { eager: true, query: '?url&no-inline', import: 'default' });
const KEYS = { base: 'lift-base', cab: 'lift-cab', rail: 'lift-rail', top: 'lift-top', joint: 'lift-joint' } as const;
/** 칸 그림: 폭과 높이와 바닥 윗면의 y */
export const LIFT_CAB = { key: KEYS.cab, width: 327, height: 244, deck: 193 };
/** 기초 구조물. 왼쪽의 가는 관 둘이 그림의 윗변에서 잘려 허공에 끝나 보여, 가로대 위로 나온 부분을 그림에서 지웠다(2026-12-17). 폭, 판이 맨 아래에 섰을 때 칸 바닥 윗면의 y, 칸 가운데의 x */
const BASE = { width: 599, deck: 492.5, centerX: 301 };
/**
 * 바닥보다 높이 떠 있는 리프트의 기초 밑에서 방 바닥까지 지지대를 이어 세운다. 값은 방 바닥의 y(m)다.
 * 처음에는 기초 밑에 쇠 발판 그림을 깔았는데, 진짜 발판과 똑같아 보이면서 밟히지 않아 지지대로 바꿨다(2026-12-16 플레이테스트).
 * 충돌을 주면 덤불을 넘는 샛길이 생기므로 발판으로 만들지 않는다.
 */
const FLOOR_UNDER: Readonly<Record<string, number>> = { 'scene-4-lift': 719 / 150 };
/** 기초 구조물의 발이 끝나는 y(그림 px). 밑의 지지대를 이만큼에서 조금 겹쳐 시작한다 */
const BASE_FOOT = { y: 649, overlap: 12 };
/**
 * 천장이 어둠에 묻힌 방의 리프트. 지지대를 from(y, m)부터 흐리게 해 to에서 다 사라지게 하고 윗단은 얹지 않는다. 큰 방의 리프트 위는 어두운 천장이고,
 * 그 위가 위층 왼쪽 방의 바닥(gi-west-1의 아래 끝)이다. 그대로 쌓으면 윗단이 4.7m 더 솟아 위층의 보라 덤불 앞에서 화면 왼쪽 아래에 떠 보였고,
 * 바닥의 밑면에서 곧게 자르면 위층으로 오르는 승강기에서 잘린 탑이 검은 자리에 서 있는 것으로 보였다(2026-12-16, known-issues 206번).
 */
const FADE: Readonly<Record<string, { from: number; to: number }>> = { 'scene-4-lift': { from: -1800 / 150, to: -2300 / 150 } };
/**
 * 기초 구조물과 첫 지지대가 맞닿는 줄을 덮는 이음쇠 판의 높이(그림 px). 두 그림의 기둥이 4~8px 어긋나고 사선도 이어지지 않아 기둥이 끊겨 보였다
 * (2026-12-17, tools/lift-joint-art.py, known-issues 216번)
 */
const JOINT = { height: 34 };
/** 철골 지지대: 높이와, 기초 구조물의 왼쪽 끝에서 잰 지지대 그림의 왼쪽 끝(기둥 자리를 맞춘다) */
const RAIL = { height: 766, offsetX: 16.6 };
/** 지지대 맨 위에 얹는 윗단(그림 px). 기둥 자리가 기초 구조물과 같다(왼쪽 끝이 기초 구조물의 왼쪽 끝에서 TOP.offsetX) */
const TOP = { offsetX: 0.2 };
/**
 * 엘리베이터 그림 전체에 곱하는 색. 배경의 어두운 초록에 섞이게 톤을 누른다(2026-12-16 연출 담당 "더 톤 다운"). 자리값이다
 */
export const LIFT_TINT = 0x858f82;
/** 칸의 지붕 위 끝이 바닥 윗면에서 위로 떨어진 거리(그림 px). 지지대를 이 위까지 쌓는다 */
const CAB_ROOF = 193;
/** 그리는 깊이. 구조물은 칸 뒤, 칸은 판 자리(roomView의 DEPTH.lift)다 */
// 2026-12-16 연출 담당: 임시 발판(쇠 발판 그림, 깊이 -9.9)보다 뒤에 그린다
export const LIFT_DEPTH = { frame: -10.6, cab: -10.5 };
const DEPTH = LIFT_DEPTH;

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts) */
export function queueLiftArt(scene: Phaser.Scene): void {
  for (const [name, key] of Object.entries(KEYS)) {
    const url = FILES[`../assets/lift/lift-${name}.png`];
    if (url && !scene.textures.exists(key)) scene.load.image(key, url);
  }
}

export function liftArtReady(scene: Phaser.Scene): boolean {
  return [KEYS.base, KEYS.cab, KEYS.rail].every((key) => scene.textures.exists(key));
}

/** 리프트 하나의 그림. 구조물은 한 번 놓고, 칸은 판을 따라 옮긴다 */
export class LiftArt {
  private readonly frame: Phaser.GameObjects.Image[] = [];
  private readonly cab: Phaser.GameObjects.Image;
  /** 그림 px 하나가 몇 m인지 */
  private readonly k: number;
  private readonly centerX: number;

  constructor(scene: Phaser.Scene, data: LiftData) {
    this.k = (data.right - data.left) / LIFT_CAB.width;
    this.centerX = (data.left + data.right) / 2;
    const k = this.k;
    const scale = toPx(k);
    const baseLeft = this.centerX - BASE.centerX * k;
    const baseTop = data.low - BASE.deck * k;
    const base = scene.add.image(toPx(baseLeft), toPx(baseTop), KEYS.base).setOrigin(0, 0).setScale(scale).setDepth(DEPTH.frame).setTint(LIFT_TINT);
    this.frame.push(base);
    // 바닥 위에 떠 있는 기초 구조물은 지지대로 방 바닥까지 받친다. 바닥 밑으로 내려가는 부분은 잘라 낸다
    const floor = FLOOR_UNDER[data.id];
    if (floor !== undefined) {
      for (let y = baseTop + (BASE_FOOT.y - BASE_FOOT.overlap) * k; y < floor; y += RAIL.height * k) {
        const leg = scene.add.image(toPx(baseLeft + RAIL.offsetX * k), toPx(y), KEYS.rail).setOrigin(0, 0).setScale(scale).setDepth(DEPTH.frame - 0.01).setTint(LIFT_TINT);
        leg.setCrop(0, 0, leg.width, Math.min(RAIL.height, (floor - y) / k));
        this.frame.push(leg);
      }
    }
    // 기초 구조물 위로, 판이 위 끝에 섰을 때 칸의 지붕과 줄을 매단 높이를 넘을 때까지 지지대를 쌓는다
    const fade = FADE[data.id];
    const top = fade?.to ?? Math.min(data.ropeTop, data.high - CAB_ROOF * k);
    const solid = (y: number): number => (fade ? Math.min(1, Math.max(0, (y - fade.to) / (fade.from - fade.to))) : 1);
    let bottom = baseTop;
    for (; bottom > top; bottom -= RAIL.height * k) {
      const rail = scene.add
        .image(toPx(baseLeft + RAIL.offsetX * k), toPx(bottom), KEYS.rail)
        .setOrigin(0, 1)
        .setScale(scale)
        .setDepth(DEPTH.frame - 0.01)
        .setTint(LIFT_TINT);
      if (fade) {
        const over = Math.max(0, RAIL.height - (bottom - top) / k);
        const [upper, lower] = [solid(bottom - (RAIL.height - over) * k), solid(bottom)];
        rail.setCrop(0, over, rail.width, RAIL.height - over).setAlpha(upper, upper, lower, lower);
      }
      this.frame.push(rail);
    }
    if (scene.textures.exists(KEYS.joint)) {
      const y = toPx(baseTop - (JOINT.height / 2) * k);
      this.frame.push(scene.add.image(toPx(baseLeft), y, KEYS.joint).setOrigin(0, 0).setScale(scale).setDepth(DEPTH.frame + 0.01).setTint(LIFT_TINT));
    }
    // 맨 위 지지대 위에 윗단을 얹는다(2026-12-16 연출 담당)
    if (!fade && scene.textures.exists(KEYS.top)) {
      this.frame.push(
        scene.add.image(toPx(baseLeft + TOP.offsetX * k), toPx(bottom), KEYS.top).setOrigin(0, 1).setScale(scale).setDepth(DEPTH.frame).setTint(LIFT_TINT),
      );
    }
    this.cab = scene.add.image(0, 0, KEYS.cab).setOrigin(0.5, LIFT_CAB.deck / LIFT_CAB.height).setScale(scale).setDepth(DEPTH.cab).setTint(LIFT_TINT);
  }

  /** top은 지금 판 윗면의 y(m)다 */
  update(top: number): void {
    this.cab.setPosition(toPx(this.centerX), toPx(top));
  }

  get objects(): Phaser.GameObjects.Image[] {
    return [...this.frame, this.cab];
  }

  destroy(): void {
    for (const image of this.objects) image.destroy();
  }
}
