import { BUSH_ART, VINE_TOP } from './weaponArt';

/**
 * 바람에 흔들리는 덩굴(2026-12-16 사용자 지시). 길의 덫, 보스가 깐 덫, 덩굴을 쏘는 장치, 가시덤불, 줄기 벽이 모두 이 바람 하나를 따른다.
 * 덩굴은 토리의 자리를 보지 않는다. 전에는 길에 선 덫만 토리 쪽으로 기울어, 몇 개만 토리를 따라 움직이는 것처럼 보였다(known-issues 171번).
 * Phaser를 쓰지 않아 테스트에서 부를 수 있다.
 */

/** 바람의 세기(-1~1). 빠르기가 다른 물결 둘을 겹쳐 박자가 똑같이 되풀이되지 않고, x(m)가 다르면 조금 늦게 흔들려 바람이 지나가는 것처럼 보인다. */
export function windAt(time: number, x: number, hz: number): number {
  const turn = Math.PI * 2;
  return 0.7 * Math.sin(turn * (time * hz - x * 0.08)) + 0.3 * Math.sin(turn * (time * hz * 1.7 - x * 0.13) + 1.3);
}

/** 덩굴 그림을 가로로 나눈 칸의 수. 칸마다 흔들린 거리가 달라 뿌리는 땅에 붙어 있고 위로 갈수록 휜다. */
const ROWS = 6;
/** 끝이 뿌리보다 늦게 흔들리는 시간(초) */
const LAG = 0.25;

/** 그물의 세모. 한 줄에 꼭짓점이 둘(왼쪽, 오른쪽)이다. Mesh2D의 꼴대로 꼭짓점 셋과 그림 번호(0)를 적는다. */
export const VINE_MESH_INDICES: readonly number[] = Array.from({ length: ROWS }, (_, row) => {
  const [a, b, c, d] = [row * 2, row * 2 + 1, row * 2 + 2, row * 2 + 3];
  return [a, b, c, 0, b, c, d, 0];
}).flat();

/**
 * 덩굴 그림 한 장(BUSH_ART)의 그물 꼭짓점(x, y, u, v). 그림 px로 재고 원점은 뿌리(hold)다.
 * sway는 꼭대기가 옆으로 흔들리는 폭(그림 px)이고, flip이면 좌우를 뒤집는다. v는 위가 0이라 Mesh2D를 만들 때 flipV를 켠다.
 */
export function vineMeshVertices(time: number, x: number, hz: number, sway: number, flip: boolean): number[] {
  const { width, height, hold } = BUSH_ART[0];
  const out: number[] = [];
  for (let row = 0; row <= ROWS; row += 1) {
    const v = row / ROWS;
    const y = v * height - hold.y;
    const up = Math.max(0, -y / (hold.y - VINE_TOP));
    const shift = up === 0 ? 0 : sway * Math.min(1, up) ** 1.5 * windAt(time - LAG * up, x, hz);
    for (const side of [0, 1]) out.push(side * width - hold.x + shift, y, flip ? 1 - side : side, v);
  }
  return out;
}

/** 흔들리는 폭(m)을 배율이 scale인 덩굴 그림의 px로 바꾼다. scale은 화면 px를 그림 px로 나눈 것이고 pxPerM은 화면 1m의 px다. */
export function swayInArtPx(sway: number, scale: number, pxPerM: number): number {
  return (sway * pxPerM) / Math.max(scale, 1e-6);
}
