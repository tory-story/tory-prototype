/**
 * 폐품공장의 맨 앞 층(view/factoryFog.ts의 factory-front)이 붙어 있을 큰 바닥. 앞 층은 화면 아래에 붙은 그림이라, 공중 발판에 올라서도 발판 바로
 * 아래에 땅이 있는 것처럼 보였다(2026-12-16 플레이테스트의 "가짜 발판"). 화면이 이 바닥에서 올라간 만큼 앞 층을 아래로 내려 바닥에 붙은 것처럼 보이게 한다.
 * 자리는 피그마 px(150px이 1m)이고 모두 자리값이다. floor는 왼쪽 끝의 바닥 선이고, 바닥이 기울었으면 end가 오른쪽 끝의 바닥 선이다.
 */
export interface FrontFloor {
  left: number;
  right: number;
  floor: number;
  end?: number;
}

export const FRONT_FLOORS: readonly FrontFloor[] = [
  // 큰 방(gi-hall-2), 그 오른쪽 길목의 완만한 비탈, 등이 달린 방(gi-hall-3). 큰 방의 위쪽과 세로 통로도 아래에 있는 이 바닥을 쓴다
  { left: 1242, right: 1342, floor: 711, end: 719 },
  { left: 1342, right: 4138, floor: 719 },
  { left: 4138, right: 5076, floor: 719, end: 738 },
  { left: 5076, right: 8459, floor: 738 },
  // 위층 왼쪽 방(gi-west-1). 왼쪽의 계단과 지붕(3050~4835)에서도 아래층 바닥을 쓴다
  { left: 3050, right: 6672, floor: -2590 },
  // 위층 왼쪽 끝 방(gi-west-2)
  { left: -808, right: 3110, floor: -2215 },
  // 위층 복도(gi-upper-1, gi-upper-2)와 결투장 윗단
  { left: 7636, right: 15317, floor: -1889 },
  // 결투장 바닥
  { left: 15317, right: 17779, floor: -1452 },
];

const PX_PER_M = 150;
/** 바닥에 섰을 때 화면 아래 끝에서 바닥 선까지(m) */
const FLOOR_RISE = 1;
/** 기준 바닥이 바뀔 때 앞 층이 새 자리로 옮겨 가는 빠르기(초). 이 시간마다 남은 거리가 1/e로 준다 */
const SETTLE_SECONDS = 0.18;

/** (x, y)에 있는 토리의 아래에 있는 바닥 선 가운데 가장 가까운 것(m). 표에 없는 곳이면 null이다. x와 y는 방 좌표(m)다 */
export function frontFloorAt(x: number, y: number, floors: readonly FrontFloor[] = FRONT_FLOORS): number | null {
  let best: number | null = null;
  for (const row of floors) {
    const t = (x * PX_PER_M - row.left) / (row.right - row.left);
    if (t < 0 || t > 1) continue;
    const at = (row.floor + ((row.end ?? row.floor) - row.floor) * t) / PX_PER_M;
    if (at >= y && (best === null || at < best)) best = at;
  }
  return best;
}

/** 화면 아래 끝이 viewBottom(m)일 때 바닥 선 floorY(m)에 붙은 앞 층을 내릴 거리(m). 바닥에 서 있으면 0이다 */
export function frontDropOf(floorY: number | null, viewBottom: number): number {
  return floorY === null ? 0 : Math.max(0, floorY - (viewBottom - FLOOR_RISE));
}

/** 바닥 선이 한 번에 이만큼(m) 넘게 달라지면 이어진 비탈이 아니라 다른 바닥으로 바뀐 것이다 */
const OTHER_FLOOR = 0.5;

/** 앞 층을 내릴 거리를 프레임마다 정한다. 같은 바닥을 따라갈 때는 늦추지 않고, 다른 바닥으로 바뀔 때만 남은 거리를 부드럽게 줄인다 */
export class FrontSink {
  private floorY: number | null = null;
  /** 지난 drop()이 쓴 바닥과 준 값. 아직 부르지 않았으면 undefined다 */
  private before: number | null | undefined = undefined;
  private last = 0;
  /** 바닥이 바뀐 순간의 자리에서 새 자리까지 남은 거리(m) */
  private carry = 0;

  /** dt초 뒤 토리의 자리(m)로 기준 바닥을 다시 고른다 */
  step(dt: number, x: number, y: number): void {
    this.floorY = frontFloorAt(x, y);
    this.carry *= Math.exp(-dt / SETTLE_SECONDS);
  }

  /** 화면 아래 끝이 viewBottom(m)일 때 내릴 거리(m). hidden은 그림이 화면 밖으로 다 나가는 거리라 그보다 더 내리지 않는다 */
  drop(viewBottom: number, hidden: number): number {
    const { before, floorY } = this;
    const goal = Math.min(hidden, frontDropOf(floorY, viewBottom));
    const other = before === null || floorY === null ? before !== floorY : before !== undefined && Math.abs(floorY - before) > OTHER_FLOOR;
    if (other && before !== undefined) this.carry = this.last - goal;
    this.before = floorY;
    this.last = Math.max(0, Math.min(hidden, goal + this.carry));
    return this.last;
  }
}
