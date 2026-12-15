import type Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import { mix } from './hazardView';

/**
 * 보스전의 무기 상성(view/weaponArt.ts의 matchColor)을 그리는 조각들. 둘레에 돋는 가시, 터지는 빛, 빛나는 밧줄이다. 색은 부르는 쪽이 준다.
 */

/** 보스의 둘레에 돋는 가시 하나. 뿌리와 끝(m), 뿌리 너비의 절반(m)이다 */
export interface Spike {
  root: Point;
  tip: Point;
  half: number;
}

/** 무기의 색으로 빛나는 가시들. 어두운 테, 바탕, 밝은 한쪽 면을 겹친다. 닿으면 찔리는 자리라 테를 또렷하게 둔다 */
export function drawSpikes(g: Phaser.GameObjects.Graphics, spikes: readonly Spike[], color: number, alpha: number): void {
  if (alpha <= 0) return;
  for (const { root, tip, half } of spikes) {
    const [dx, dy] = [tip.x - root.x, tip.y - root.y];
    const length = Math.hypot(dx, dy);
    if (length < 0.02) continue;
    const [ux, uy] = [dx / length, dy / length];
    const blade = (grow: number, from: number, to: number, fill: number): void => {
      const at = (along: number, side: number): Point => ({ x: toPx(root.x + ux * along - uy * side), y: toPx(root.y + uy * along + ux * side) });
      const [a, b, c] = [at(0, (half + grow) * from), at(0, (half + grow) * to), at(length + grow * 2, 0)];
      g.fillStyle(fill, alpha).fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
    };
    blade(0.02, -1, 1, mix(color, 0x000000, 0.72));
    blade(0, -1, 1, color);
    blade(0, -1, -0.2, mix(color, 0xffffff, 0.5));
  }
}

/** 사방으로 퍼지는 고리와 빛줄기의 모습. 고리는 from에서 to(m)까지 ringSeconds초, 빛줄기는 rays개가 raySeconds초 동안 ray(m)까지 뻗는다 */
export interface BurstLook {
  from: number;
  to: number;
  ringSeconds: number;
  rays: number;
  raySeconds: number;
  ray: number;
}

/** at(m)에서 퍼지는 빛. seconds는 터진 뒤 지난 시간이고, 다 퍼졌으면 그리지 않는다 */
export function drawBurst(g: Phaser.GameObjects.Graphics, { x, y }: Point, seconds: number, look: BurstLook, color: number): void {
  const { from, to, ringSeconds, rays, raySeconds, ray } = look;
  const out = (t: number): number => 1 - (1 - t) ** 3;
  const ring = Math.min(1, seconds / ringSeconds);
  if (ring < 1) {
    const radius = toPx(from + (to - from) * out(ring));
    g.lineStyle(toPx(0.22 * (1 - ring)), color, 0.3 * (1 - ring)).strokeCircle(toPx(x), toPx(y), radius);
    g.lineStyle(toPx(0.07 * (1 - ring) + 0.01), color, 0.95 * (1 - ring)).strokeCircle(toPx(x), toPx(y), radius);
  }
  const t = Math.min(1, seconds / raySeconds);
  for (let i = 0; t < 1 && i < rays; i += 1) {
    const angle = ((i + 0.35 * Math.sin(i * 7.3)) / rays) * Math.PI * 2;
    const far = ray * (0.65 + 0.35 * Math.abs(Math.sin(i * 3.7)));
    const [near, tip] = [from * 0.9 + far * out(t) * 0.7, from * 0.9 + far * Math.min(1, out(t) + 0.2)];
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const half = toPx(0.045 * (1 - t));
    // 몸 쪽이 두껍고 끝이 뾰족한 빛줄기
    g.fillStyle(color, 0.9 * (1 - t)).fillTriangle(
      toPx(x + cos * near) - sin * half, toPx(y + sin * near) + cos * half,
      toPx(x + cos * near) + sin * half, toPx(y + sin * near) - cos * half,
      toPx(x + cos * tip), toPx(y + sin * tip),
    );
  }
}

/** 빛나는 밧줄의 굵기(m). halo는 둘레로 번지는 빛 두 겹의 폭과 불투명도, 매듭은 손 위 from에서 to(m)까지 폭의 절반이 half다 */
const ROPE = { edge: 0.13, body: 0.095, light: 0.03, halo: [[0.46, 0.14], [0.27, 0.3]], knot: { from: 0.28, to: 0.66, half: 0.12 } } as const;

/**
 * 2페이즈의 보스가 잡고 오가는 밧줄. 표창으로 끊는 자리라 줄 전체가 표창의 색으로 빛나고, 손 위에 굵은 매듭이 있다.
 * points는 천장에서 손까지의 자리(m), thin은 상한 정도에 따른 굵기 비율, time은 빛이 숨 쉬는 시간(초)이다.
 */
export function drawKnotRope(g: Phaser.GameObjects.Graphics, points: readonly Point[], thin: number, color: number, time: number): void {
  if (points.length < 2) return;
  const screen = points.map(({ x, y }) => ({ x: toPx(x), y: toPx(y) }));
  const line = (w: number, fill: number, alpha = 1, dx = 0): void => {
    g.lineStyle(toPx(w), fill, alpha);
    g.beginPath();
    g.moveTo(screen[0].x + dx, screen[0].y);
    for (const p of screen.slice(1)) g.lineTo(p.x + dx, p.y);
    g.strokePath();
  };
  const breath = 0.8 + 0.2 * Math.sin(time * 1.6 * Math.PI * 2);
  for (const [width, alpha] of ROPE.halo) line(width, color, alpha * breath);
  line(ROPE.edge * thin, mix(color, 0x000000, 0.75));
  line(ROPE.body * thin, mix(color, 0x000000, 0.18));
  line(ROPE.light * thin, mix(color, 0xffffff, 0.65), 1, -toPx(0.022 * thin));
  // 꼰 무늬
  g.lineStyle(toPx(0.016), mix(color, 0x000000, 0.6), 1);
  const [top, hand] = [screen[0], screen[screen.length - 1]];
  const step = toPx(0.13);
  for (let y = hand.y - step * 0.5; y > top.y; y -= step) {
    const t = (y - top.y) / Math.max(hand.y - top.y, 1);
    const x = top.x + (hand.x - top.x) * t;
    g.lineBetween(x - toPx(0.045 * thin), y + toPx(0.035), x + toPx(0.045 * thin), y - toPx(0.035));
  }
  const { from, to, half } = ROPE.knot;
  const [a, b, w] = [hand.y - toPx(to), hand.y - toPx(from), toPx(half)];
  const edge = toPx(0.02);
  g.fillStyle(mix(color, 0x000000, 0.75), 1).fillRoundedRect(hand.x - w - edge, a - edge, w * 2 + edge * 2, b - a + edge * 2, toPx(0.06));
  g.fillStyle(color, 1).fillRoundedRect(hand.x - w, a, w * 2, b - a, toPx(0.05));
  g.fillStyle(mix(color, 0xffffff, 0.6), 1).fillRect(hand.x - w * 0.8, a + toPx(0.03), w * 0.45, b - a - toPx(0.06));
  g.lineStyle(toPx(0.018), mix(color, 0x000000, 0.55), 1);
  for (let i = 1; i < 4; i += 1) {
    const y = a + ((b - a) * i) / 4;
    g.lineBetween(hand.x - w, y + toPx(0.025), hand.x + w, y - toPx(0.025));
  }
}
