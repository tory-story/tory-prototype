import type Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Opponent } from '../sim/opponent';
import { mix } from './hazardView';

/**
 * 보스전의 무기 상성(config/opponents.ts의 MatchConfig)을 글 없이 색과 모습으로 보여 준다. 길목에서 그 무기로 연 것과 같은 모습이다.
 * 가시덤불 갑옷은 #4의 갈색 가시덤불(불로 태운다), 꽃망울 줄기는 독니 문의 분홍 꽃망울(독니로 시들게 한다),
 * 매듭 밧줄은 #9 끝의 밧줄 발(표창으로 끊는다)이다. 연출 담당의 그림이 오면 바꾼다. 크기와 시간은 자리값이다.
 */

/** 갈색 가시덤불의 색. #4의 갈색 덤불 그림에서 어두운 테두리, 가지, 밝은 면을 골랐다 */
const THORN = { edge: 0x24160c, body: 0x6e4424, light: 0xb07a44, spike: 0xd8b07a, char: 0x2a2420, ember: 0xff7a2a };
/** 가지 수, 가지 굵기(m), 가시 간격(m)과 길이(m), 몸 밖으로 감는 폭(m), 타서 사라지는 시간(초) */
const THORN_SHAPE = { branches: 6, width: 0.06, spikeGap: 0.13, spike: 0.09, wrap: 0.16, burnSeconds: 0.9 };
/** 꽃망울 줄기의 줄기 색. 독니 문(view/breakableView.ts)의 줄기와 같다 */
const STEM = { edge: 0x2b1124, body: 0x5e2550, light: 0x9a4b80, dead: 0x4a4038 };
/** 줄기 수와 길이(m), 굵기(m), 꽃망울 반지름(m), 피어 있는 동안 부푸는 빠르기(번/초), 시드는 시간(초) */
const BUD_SHAPE = { stems: 3, length: 0.75, width: 0.05, bud: 0.11, pulseHz: 1.6, wiltSeconds: 1 };

/**
 * 보스의 몸 가운데(pose)와 키, 폭으로 가시덤불 갑옷이나 꽃망울 줄기를 그린다. time은 흔들림에 쓰는 지난 시간(초)이다.
 * back은 줄기가 돋는 등의 자리(m)다. 보스의 그림이 몸짓에 따라 휘므로 그림의 등에서 받는다(view/naruView.ts). 없으면 어깨 높이에서 돋는다.
 */
export function drawWeakness(g: Phaser.GameObjects.Graphics, foe: Opponent, pose: Point, time: number, pink: number, back: readonly Point[] = []): void {
  const weakness = foe.weakness;
  if (weakness === 'fire') drawThorns(g, foe, pose, time, grown(foe), 0);
  else if (weakness === 'fang') drawBuds(g, foe, pose, time, grown(foe), 0, pink, back);
  else if (foe.brokenBy === 'fire') drawThorns(g, foe, pose, time, 1, Math.min(1, foe.elapsed / THORN_SHAPE.burnSeconds));
  else if (foe.brokenBy === 'fang') drawBuds(g, foe, pose, time, 1, Math.min(1, foe.elapsed / BUD_SHAPE.wiltSeconds), pink, back);
}

/** 예고의 첫 타 동안 자라는 비율. 그 뒤는 다 자랐다 */
function grown(foe: Opponent): number {
  if (foe.phase !== 'windup' || foe.strike > 0) return 1;
  return Math.min(1, foe.elapsed / Math.max(foe.windupSeconds, 1e-3));
}

/**
 * 몸을 아래에서 위로 비스듬히 감아 오르는 갈색 가시 가지. grow만큼 아래부터 자라고, 가지마다 바깥으로 가시가 난다.
 * burn이 0보다 크면 숯빛으로 바래며 불씨가 튀고 주저앉아 사라진다.
 */
function drawThorns(g: Phaser.GameObjects.Graphics, foe: Opponent, pose: Point, time: number, grow: number, burn: number): void {
  if (grow <= 0 || burn >= 1) return;
  const { width, height } = foe;
  const { branches, width: thick, spikeGap, spike, wrap } = THORN_SHAPE;
  const alpha = 1 - burn * burn;
  const tone = (color: number): number => mix(color, THORN.char, burn);
  const feet = pose.y + height / 2;
  const sag = burn * 0.35;
  const quiver = burn > 0 ? 0 : 0.012 * Math.sin(time * 23);
  for (let b = 0; b < branches; b += 1) {
    const phase = (b / branches) * Math.PI * 2;
    const top = height * (0.55 + 0.4 * ((b * 37) % 10) / 10);
    const reach = top * grow;
    const points: Point[] = [];
    for (let s = 0; s <= 1.0001; s += 0.08) {
      const up = reach * s;
      const turn = phase + s * 2.4;
      const x = pose.x + Math.sin(turn) * (width / 2 + wrap * (0.6 + 0.4 * Math.cos(turn * 1.7))) + quiver;
      points.push({ x, y: feet - up * (1 - sag) });
    }
    const screen = points.map(({ x, y }) => ({ x: toPx(x), y: toPx(y) }));
    // 몸 뒤로 도는 쪽은 어둡게, 앞으로 오는 쪽은 밝게 그려 감긴 것이 보이게 한다
    for (let i = 1; i < screen.length; i += 1) {
      const front = Math.cos(phase + ((i - 0.5) / (screen.length - 1)) * 2.4) > 0;
      const [a, c] = [screen[i - 1], screen[i]];
      g.lineStyle(toPx(thick * 1.6), tone(THORN.edge), alpha).lineBetween(a.x, a.y, c.x, c.y);
      g.lineStyle(toPx(thick), tone(front ? THORN.body : mix(THORN.body, THORN.edge, 0.5)), alpha).lineBetween(a.x, a.y, c.x, c.y);
      if (front) g.lineStyle(toPx(thick * 0.3), tone(THORN.light), alpha).lineBetween(a.x - toPx(thick * 0.2), a.y, c.x - toPx(thick * 0.2), c.y);
    }
    // 가시. 가지를 따라 spikeGap마다 바깥쪽으로 짧은 세모
    const count = Math.floor(reach / spikeGap);
    for (let k = 1; k <= count; k += 1) {
      const i = Math.min(points.length - 1, Math.round((k * spikeGap) / Math.max(reach, 1e-3) / 0.08));
      const { x, y } = points[i];
      const out = Math.sign(x - pose.x) || 1;
      const base = { x: toPx(x), y: toPx(y) };
      const tip = { x: toPx(x + out * spike), y: toPx(y - spike * 0.45) };
      g.fillStyle(tone(THORN.spike), alpha);
      g.fillTriangle(base.x, base.y - toPx(0.025), base.x, base.y + toPx(0.025), tip.x, tip.y);
    }
  }
  // 타는 동안 불씨가 튄다
  if (burn > 0) {
    g.fillStyle(THORN.ember, 1 - burn);
    for (let i = 0; i < 10; i += 1) {
      const x = pose.x + Math.sin(i * 2.7) * (width / 2 + wrap);
      const y = feet - height * ((i * 0.37) % 1) - burn * 0.6 * (1 + (i % 3) * 0.3);
      g.fillCircle(toPx(x), toPx(y), toPx(0.025 * (1 - burn)));
    }
  }
}

/**
 * 어깨와 등에서 위로 휘어 오르는 분홍 꽃망울 줄기. grow만큼 자라고, 피어 있는 동안(blooming) 꽃망울이 부풀었다 줄며 빛난다.
 * wilt가 0보다 크면 회갈색으로 시들며 아래로 처지고 사라진다.
 */
function drawBuds(
  g: Phaser.GameObjects.Graphics,
  foe: Opponent,
  pose: Point,
  time: number,
  grow: number,
  wilt: number,
  pink: number,
  back: readonly Point[],
): void {
  if (grow <= 0 || wilt >= 1) return;
  const { height, width, facing } = foe;
  const { stems, length, width: thick, bud, pulseHz } = BUD_SHAPE;
  const alpha = 1 - wilt * wilt;
  const tone = (color: number): number => mix(color, STEM.dead, wilt);
  const swell = foe.blooming ? 1 + 0.18 * Math.sin(time * pulseHz * Math.PI * 2) : 1;
  const shoulder = pose.y - height * 0.28;
  for (let i = 0; i < stems; i += 1) {
    const side = (i - (stems - 1) / 2) * 0.6 - facing * 0.35;
    const from = back[i] ?? { x: pose.x + side * width * 0.4, y: shoulder };
    const reach = length * (0.8 + 0.2 * (i % 2)) * grow;
    const droop = wilt * 1.4;
    const points: Point[] = [];
    for (let s = 0; s <= 1.0001; s += 0.1) {
      // 등에서 돋으면 얼굴을 가리지 않게 모두 꼬리 쪽으로 휜다
      const curl = back[i] ? -facing * (0.14 + 0.2 * i) : side * 0.5;
      const lean = curl * s * s + droop * Math.sign(curl || -facing) * s * s;
      const rise = reach * s * (1 - droop * s * 0.9);
      points.push({ x: from.x + lean, y: from.y - rise });
    }
    const screen = points.map(({ x, y }) => ({ x: toPx(x), y: toPx(y) }));
    const stroke = (w: number, color: number, dx = 0): void => {
      g.lineStyle(toPx(w), tone(color), alpha);
      g.beginPath();
      g.moveTo(screen[0].x + dx, screen[0].y);
      for (const p of screen.slice(1)) g.lineTo(p.x + dx, p.y);
      g.strokePath();
    };
    stroke(thick * 1.5, STEM.edge);
    stroke(thick, STEM.body);
    stroke(thick * 0.3, STEM.light, -toPx(thick * 0.2));
    // 꽃망울. 테두리, 바탕, 밝은 면, 반짝임을 겹친다(독니 문의 꽃망울과 같다)
    const tip = screen[screen.length - 1];
    const r = toPx(bud * grow * swell);
    g.fillStyle(tone(0x3d1030), alpha).fillCircle(tip.x, tip.y, r * 1.18);
    g.fillStyle(tone(mix(pink, 0x000000, 0.3)), alpha).fillCircle(tip.x, tip.y, r);
    g.fillStyle(tone(mix(pink, 0xffffff, 0.45)), alpha).fillCircle(tip.x - r * 0.3, tip.y - r * 0.34, r * 0.32);
    if (foe.blooming) {
      // 체력을 채우는 동안 꽃망울 둘레가 은은히 빛난다
      g.fillStyle(pink, 0.18 * (swell - 0.82)).fillCircle(tip.x, tip.y, r * 2);
    }
  }
}

/**
 * 2페이즈의 보스가 잡고 오가는 매듭 밧줄. #9 끝의 밧줄 발처럼 갈색 꼰 밧줄에 하늘색 매듭을 감았다(표창으로 끊는다).
 * points는 천장에서 손까지의 자리(m)이고, thin은 상한 정도에 따른 굵기 비율이다.
 */
export function drawKnotRope(g: Phaser.GameObjects.Graphics, points: readonly Point[], thin: number, cyan: number): void {
  if (points.length < 2) return;
  const screen = points.map(({ x, y }) => ({ x: toPx(x), y: toPx(y) }));
  const line = (w: number, color: number, dx = 0): void => {
    g.lineStyle(toPx(w * thin), color, 1);
    g.beginPath();
    g.moveTo(screen[0].x + dx, screen[0].y);
    for (const p of screen.slice(1)) g.lineTo(p.x + dx, p.y);
    g.strokePath();
  };
  line(0.1, 0x3e2c18);
  line(0.072, 0x86653c);
  line(0.016, 0xc2a06c, -toPx(0.018));
  // 꼰 무늬
  g.lineStyle(toPx(0.014), 0x2e2012, 1);
  const [top, hand] = [screen[0], screen[screen.length - 1]];
  const step = toPx(0.11);
  for (let y = hand.y - step * 0.5; y > top.y; y -= step) {
    const t = (y - top.y) / Math.max(hand.y - top.y, 1);
    const x = top.x + (hand.x - top.x) * t;
    g.lineBetween(x - toPx(0.036 * thin), y + toPx(0.03), x + toPx(0.036 * thin), y - toPx(0.03));
  }
  // 손 위 0.25~0.6m에 감은 하늘색 매듭
  const knot = (from: number, to: number): void => {
    const at = (m: number): Point => ({ x: hand.x, y: hand.y - toPx(m) });
    const [a, b] = [at(to), at(from)];
    const half = toPx(0.09);
    g.fillStyle(mix(cyan, 0x000000, 0.55), 1).fillRect(a.x - half - toPx(0.015), a.y - toPx(0.015), half * 2 + toPx(0.03), b.y - a.y + toPx(0.03));
    g.fillStyle(mix(cyan, 0x000000, 0.2), 1).fillRect(a.x - half, a.y, half * 2, b.y - a.y);
    g.fillStyle(cyan, 1).fillRect(a.x - half, a.y + toPx(0.03), half * 0.9, b.y - a.y - toPx(0.06));
    g.lineStyle(toPx(0.014), mix(cyan, 0x000000, 0.5), 1);
    for (let i = 1; i < 5; i += 1) {
      const y = a.y + ((b.y - a.y) * i) / 5;
      g.lineBetween(a.x - half, y + toPx(0.02), a.x + half, y - toPx(0.02));
    }
  };
  knot(0.25, 0.6);
}
