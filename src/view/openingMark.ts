import type Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Opponent } from '../sim/opponent';

/**
 * 상대의 빈틈을 알리는 표시(2026-12-16). 빈틈이 아니면 피해가 30%나 25%만 들어가는데, 몸 색이 옅어지는 것만으로는 그때를 알아보지 못했다.
 * 하양은 제대로 들어가는 때, 회색은 막힌 때라는 뜻을 첫 전투 상대와 보스에게 똑같이 쓴다. 빈틈 동안 몸 둘레와 체력바에 하얀 테를 두르고,
 * 머리 위에 별 셋을 돌린다. 별은 빈틈이 지나는 만큼 하나씩 줄어 남은 시간을 알린다. 예고(주황, 노랑)와 달리 깜빡이지 않는다.
 */
export const OPEN_COLOR = 0xffffff;
/** 이보다 짧은 빈틈(초)에는 표시하지 않는다. 뒤로 뛰기 뒤의 0.15초처럼 보고 칠 수 없는 틈이 번쩍이기만 하는 것을 막는다 */
const SHORTEST = 0.4;
/** 별. radius는 크기, round와 flat은 도는 길의 가로와 세로 반지름, above는 머리 위로 뜬 높이(m), hz는 1초에 도는 바퀴다 */
const STARS = { count: 3, hz: 0.8, radius: 0.12, round: 0.42, flat: 0.1, above: 0.14, color: 0xffe98a, edge: 0x2a2418 };

/** 빈틈이 남은 비율(0~1). 무엇으로 쳐도 피해가 다 들어가는 때만이고, 맞는 무기가 따로 있는 패턴(weakness)의 빈틈이면 null이다 */
export function openingLeft(foe: Opponent): number | null {
  const { openSeconds } = foe;
  if (openSeconds === null || openSeconds < SHORTEST) return null;
  return Math.max(0, 1 - foe.elapsed / openSeconds);
}

/** 머리(화면 px) 위를 도는 별. left는 빈틈이 남은 비율이고, 마지막 별까지 차례로 작아지며 사라진다 */
export function drawOpenStars(g: Phaser.GameObjects.Graphics, head: { x: number; y: number }, time: number, left: number): void {
  for (let i = 0; i < STARS.count; i += 1) {
    const size = Math.min(1, Math.max(0, left * STARS.count - i) * 3);
    if (size <= 0.02) continue;
    const turn = (time * STARS.hz + i / STARS.count) * Math.PI * 2;
    const at = { x: head.x + toPx(Math.cos(turn) * STARS.round), y: head.y + toPx(Math.sin(turn) * STARS.flat - STARS.above) };
    // 뒤로 도는 별은 작게 그린다
    const radius = STARS.radius * size * (0.8 + 0.2 * Math.sin(turn));
    star(g, at, toPx(radius + 0.025), STARS.edge);
    star(g, at, toPx(radius), STARS.color);
  }
}

/** 다섯 모 별 */
function star(g: Phaser.GameObjects.Graphics, { x, y }: { x: number; y: number }, radius: number, color: number): void {
  g.fillStyle(color, 1).beginPath();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? radius : radius * 0.48;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) g.moveTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
    else g.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  g.closePath().fillPath();
}
