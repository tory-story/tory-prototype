import type Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import { mix } from './hazardView';

/**
 * 보스가 몸으로 치는 공격의 자국(2026-12-16). 할퀴기의 세 줄 자국과 꼬리 휩쓸기의 낮은 고리, 무너뜨리는 칸을 그린다.
 * 자국의 크기는 맞는 자리(sim/opponent.ts의 hitBox)에 맞춘다. 보이는 것보다 멀리서 맞지 않게 한다.
 */
const CLAW = {
  /** 휘두르는 시간과 자국이 남는 시간(초) */
  swing: 0.12,
  stay: 0.16,
  /** 자국 세 줄의 반지름 비율(가장 바깥이 1)과 굵기(m) */
  lines: [1, 0.82, 0.65],
  width: 0.13,
  /** 위에서 아래로 긋는 각도(rad, 앞이 0이고 아래가 양수) */
  from: -1.25,
  to: 0.85,
  core: 0xfffbe8,
  edge: 0xffd24a,
};
const SPIN = { trail: 4.2, width: 0.2, flat: 0.17, stay: 0.14, core: 0xf2ffff, edge: 0x6fd6e0, dust: 0xbfd0cc };
const PIP = { size: 0.075, gap: 0.19, above: 0.47, pop: 0.22, empty: 0x14181d, edge: 0x0b0d10 };

/** 각도 a에서 b까지 휜 초승달. 가운데가 굵고 양 끝이 뾰족하다. flat은 세로로 누른 비율이다 */
function crescent(
  g: Phaser.GameObjects.Graphics,
  { x, y }: Point,
  radius: number,
  [a, b]: readonly [number, number],
  width: number,
  color: number,
  alpha: number,
  { facing = 1, flat = 1, taper = 1 }: { facing?: number; flat?: number; taper?: number } = {},
): void {
  const steps = 16;
  const at = (r: number, angle: number): Point => ({ x: toPx(x + facing * Math.cos(angle) * r), y: toPx(y + Math.sin(angle) * r * flat) });
  g.fillStyle(color, alpha).beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const point = at(radius, a + ((b - a) * i) / steps);
    if (i === 0) g.moveTo(point.x, point.y);
    else g.lineTo(point.x, point.y);
  }
  for (let i = steps; i >= 0; i -= 1) {
    const t = i / steps;
    // 앞쪽(b)으로 갈수록 굵어지다 끝에서 뾰족해진다
    const thick = width * Math.sin(Math.PI * Math.min(1, t ** taper));
    const point = at(radius - thick, a + (b - a) * t);
    g.lineTo(point.x, point.y);
  }
  g.closePath().fillPath();
}

/**
 * 할퀸 자국 세 줄. body는 몸 가운데(m), reach는 몸 가운데에서 맞는 자리 끝까지(m), seconds는 이 타를 치기 시작한 뒤 지난 시간이다.
 * 둘째 타는 아래에서 위로 긋고, 마지막 타(heavy)는 크게 긋는다.
 */
export function drawClaw(g: Phaser.GameObjects.Graphics, body: Point, facing: number, reach: number, seconds: number, strike: number, heavy: boolean): void {
  const total = CLAW.swing + CLAW.stay;
  if (seconds < 0 || seconds >= total) return;
  const t = Math.min(1, seconds / CLAW.swing);
  const fade = seconds <= CLAW.swing ? 1 : 1 - (seconds - CLAW.swing) / CLAW.stay;
  const up = strike % 2 === 1;
  const [from, to] = up ? [CLAW.to, CLAW.from] : [CLAW.from, CLAW.to];
  const head = from + (to - from) * (1 - (1 - t) ** 2);
  const at = { x: body.x - facing * 0.05, y: body.y - 0.05 };
  const width = CLAW.width * (heavy ? 1.5 : 1);
  for (const share of CLAW.lines) {
    const radius = reach * share;
    crescent(g, at, radius + 0.03, [from, head], width + 0.07, CLAW.edge, 0.75 * fade, { facing, taper: 1.6 });
    crescent(g, at, radius, [from, head], width, CLAW.core, fade, { facing, taper: 1.6 });
  }
}

/**
 * 꼬리가 바닥 가까이를 한 바퀴 쓰는 고리. feet는 발밑(m), reach는 몸 가운데에서 맞는 자리 끝까지(m), active는 쓰는 시간이다.
 * 뒤로 도는 반쪽은 흐리게, 앞으로 도는 반쪽은 또렷하게 그려 몸을 돌아 나오는 것으로 보인다.
 */
export function drawSpin(g: Phaser.GameObjects.Graphics, feet: Point, facing: number, reach: number, seconds: number, active: number): void {
  if (seconds < 0 || seconds >= active + SPIN.stay) return;
  const t = Math.min(1, seconds / active);
  const fade = seconds <= active ? 1 : 1 - (seconds - active) / SPIN.stay;
  const at = { x: feet.x, y: feet.y - 0.24 };
  const head = Math.PI + t * Math.PI * 2.3;
  const tail = Math.max(Math.PI, head - SPIN.trail);
  // 지나간 자리의 흙먼지
  for (let i = 0; i < 7; i += 1) {
    const angle = head - (i + 0.5) * 0.45;
    if (angle < Math.PI) break;
    const r = reach * (0.92 + 0.06 * Math.sin(i * 5.1));
    g.fillStyle(SPIN.dust, 0.2 * fade * (1 - i / 7));
    g.fillCircle(toPx(at.x + facing * Math.cos(angle) * r), toPx(feet.y - 0.08 - 0.05 * i + Math.sin(angle) * r * SPIN.flat * 0.5), toPx(0.1 + 0.035 * i));
  }
  crescent(g, at, reach + 0.04, [tail, head], SPIN.width + 0.09, SPIN.edge, 0.7 * fade, { facing, flat: SPIN.flat, taper: 2.2 });
  crescent(g, at, reach, [tail, head], SPIN.width, SPIN.core, 0.95 * fade, { facing, flat: SPIN.flat, taper: 2.2 });
}

/**
 * 무너뜨리는 칸. 체력바 위에 작은 마름모를 need개 띄우고, 맞는 무기로 친 만큼 그 무기의 색으로 채운다.
 * pop은 방금 채운 칸이 부푼 정도(0~1), lost는 토리가 맞아 비워진 칸이 하얗게 사라지는 정도(1에서 0)다.
 */
export function drawPips(
  g: Phaser.GameObjects.Graphics,
  x: number,
  top: number,
  { filled, need }: { filled: number; need: number },
  color: number,
  pop: number,
  lost: { count: number; left: number },
): void {
  const y = top - PIP.above;
  const diamond = (cx: number, size: number, fill: number, alpha: number): void => {
    g.fillStyle(fill, alpha);
    g.fillTriangle(toPx(cx - size), toPx(y), toPx(cx), toPx(y - size * 1.2), toPx(cx + size), toPx(y));
    g.fillTriangle(toPx(cx - size), toPx(y), toPx(cx), toPx(y + size * 1.2), toPx(cx + size), toPx(y));
  };
  for (let i = 0; i < need; i += 1) {
    const cx = x + (i - (need - 1) / 2) * PIP.gap;
    const on = i < filled;
    const size = PIP.size * (on && i === filled - 1 ? 1 + 0.9 * pop : 1);
    diamond(cx, size + 0.035, PIP.edge, 0.95);
    diamond(cx, size + 0.015, color, on ? 1 : 0.75);
    diamond(cx, size * (on ? 0.5 : 0.8), on ? mix(color, 0xffffff, 0.75) : PIP.empty, 1);
    if (!on && i < lost.count && lost.left > 0) diamond(cx, size * (1 + 1.4 * (1 - lost.left)), 0xffffff, lost.left);
  }
}

/** 방금 채운 칸이 부풀었다 돌아오는 시간(초) */
export const PIP_SECONDS = PIP.pop;
