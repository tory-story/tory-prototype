import type { AreaData, CameraAreaData, Point, RoomData } from './rooms';

/**
 * 카메라가 갈 데 없는 쪽을 따라가지 않게 하는 계산(2026-12-05 사용자 지시). Phaser 없이 Node에서 테스트한다(CLAUDE.md 반드시 지킬 것 5번).
 *
 * 카메라가 보여 줄 곳은 디자인 담당이 그린 맵 그림과, 그림은 없지만 토리가 지나가는 곳(방 데이터의 cameraAreas)이다.
 * 본보기는 할로우 나이트와 슈퍼 메트로이드다. 할로우 나이트는 카메라가 방의 끝에서 멈추고, 방 안에서도 정해 둔 구역 밖을 보여 주지 않는다.
 * 슈퍼 메트로이드는 방을 화면 크기의 칸으로 나눠 칸마다 보여 줄지 정하고, 숨긴 칸 쪽으로는 화면을 밀지 않는다.
 * 그 원리를 그림 단위로 옮겨, 그림이 끝나는 쪽으로는 화면을 밀지 않는다.
 *
 * - 가로: 토리가 마지막으로 땅에 섰던 몸통 높이를 지나는 가로줄에서, 그림이 이어지는 끝까지만 화면이 간다.
 *   그 폭이 화면보다 좁으면(세로 통로) 화면을 그 가운데에 둔다. 점프하는 동안에는 줄을 바꾸지 않는다.
 *   그림의 위아래 끝 근처에서 뛸 때마다 가둘 범위가 바뀌어 화면이 좌우로 흔들리지 않게 하려는 것이다.
 * - 위: 화면 폭 안 어디에든 위로 이어진 그림이 있으면 그 끝까지 올라간다. 오르는 길이 그림 밖에 놓인 곳(폐품 방의 임시 발판)에서도
 *   가는 곳이 보이게, 토리가 선 칸만 보지 않고 화면 폭 전체를 본다. 화면 가장자리에 minWidth보다 좁게 걸친 그림은 세지 않는다.
 * - 잠금 구역(2026-12-05): cameraAreas 가운데 stand가 있는 네모다. 토리가 stand 안에 서 있는 동안에는 위의 두 규칙 대신 그 네모 하나로
 *   가로와 위를 가둔다. 큰 기계가 있는 복도와 그 윗부분은 가로로 1094px 어긋나 있고 사이에 107px의 검은 띠가 있다. 그림만으로 가두면
 *   복도 바닥에서 뛸 때마다 띠가 비치거나(띠를 빈자리로 적었을 때), 발판을 오르는 동안 윗부분의 왼쪽 바깥이 화면 폭의 30%(572px)까지 검게 비친다.
 *   오르면서 오른쪽이 열리는 구역(opens, 2026-12-16)은 토리가 오른 만큼 오른쪽 끝을 넓힌다. 큰 방의 리프트가 꼭대기에 닿기 전에 긴 판의
 *   몬스터를 보여 준다.
 * - 아래: 가두지 않는다. 토리는 바닥 아래로 가지 않고, 바닥 선을 화면 아래 끝에서 1.0m 위에 두는 지정(PLAN 9.1)을 그림 끝보다 앞세운다.
 *   그림이 바닥 선 아래로 1.0m가 안 되는 곳(결투장, 위층 복도)은 그림을 고쳐 받기로 했다(PLAN 9.3).
 */

/** 한 축의 이어진 구간 */
export interface Span {
  low: number;
  high: number;
}

const EPS = 1e-6;

/** 점이 네모 안에 있는지. 테두리도 안으로 센다. */
function inside({ x, y, width, height }: AreaData, point: Point): boolean {
  return point.x >= x - EPS && point.x <= x + width + EPS && point.y >= y - EPS && point.y <= y + height + EPS;
}

/** 카메라가 보여 줄 수 있는 곳. 방의 맵 그림과 cameraAreas다. 그림이 없는 방은 비어 있고, 그때는 카메라를 가두지 않는다. */
export function viewAreas(room: RoomData): CameraAreaData[] {
  const pictures = (room.backdrops ?? []).map(({ x, y, width, height }): CameraAreaData => ({ x, y, width, height }));
  return [...pictures, ...(room.cameraAreas ?? []).map((area) => ({ ...area }))];
}

/** [low, high]가 band와 겹치는지. band가 한 점이면 그 점을 품는지 본다. 넓이가 있으면 minWidth보다 넓게 겹쳐야 센다. */
function meets(low: number, high: number, [from, to]: readonly [number, number], minWidth: number): boolean {
  if (to - from <= EPS) return from >= low - EPS && from <= high + EPS;
  return Math.min(high, to) - Math.max(low, from) > Math.max(minWidth, EPS);
}

/**
 * areas를 axis 축으로 비춘 그림자 가운데 at을 품는 이어진 구간. 맞닿은 네모는 이어진 것으로 본다.
 * band는 다른 축에서 볼 범위이고, 그 범위와 minWidth보다 넓게 겹치는 네모만 센다. at을 품는 구간이 없으면 null이다.
 */
export function spanThrough(
  areas: readonly AreaData[],
  axis: 'x' | 'y',
  band: readonly [number, number],
  at: number,
  minWidth = 0,
): Span | null {
  const pieces = areas
    .filter((a) => (axis === 'x' ? meets(a.y, a.y + a.height, band, minWidth) : meets(a.x, a.x + a.width, band, minWidth)))
    .map((a): Span => (axis === 'x' ? { low: a.x, high: a.x + a.width } : { low: a.y, high: a.y + a.height }))
    .sort((p, q) => p.low - q.low);
  const holds = (span: Span): boolean => at >= span.low - EPS && at <= span.high + EPS;
  let span: Span | null = null;
  for (const piece of pieces) {
    if (span && piece.low <= span.high + EPS) {
      span.high = Math.max(span.high, piece.high);
      continue;
    }
    if (span && holds(span)) return span;
    span = { ...piece };
  }
  return span && holds(span) ? span : null;
}

/** 화면 가운데(center)를 반폭 half의 화면이 span 밖으로 나가지 않게 옮긴다. span이 화면보다 좁으면 span의 가운데에 둔다. */
function fit(center: number, { low, high }: Span, half: number): number {
  if (high - low <= 2 * half) return (low + high) / 2;
  return Math.min(high - half, Math.max(low + half, center));
}

/** 잠금 구역의 오른쪽 끝. 오르면서 열리는 구역이면 몸통 높이 y가 오른 만큼 넓힌다. */
function rightEnd({ x, width, opens }: CameraAreaData, y: number): number {
  const right = x + width;
  if (!opens) return right;
  const climbed = Math.min(1, Math.max(0, (opens.fromY - y) / (opens.fromY - opens.toY)));
  return right + (opens.right - right) * climbed;
}

/**
 * 토리가 선 자리(anchor, confineView의 것과 같다)에서 화면의 아래 끝이 더 올라가지 말아야 할 높이(y, m). 없으면 null이다.
 * 그 자리가 보여 주려는 무기를 이미 지녔으면(held) 붙잡지 않는다.
 */
export function viewFloorAt({ viewFloors }: Pick<RoomData, 'viewFloors'>, anchor: Point, held: readonly string[]): number | null {
  return viewFloors?.find((area) => inside(area, anchor) && !held.includes(area.weapon))?.bottom ?? null;
}

/**
 * 카메라가 가려던 화면 가운데(goal)를 보여 줄 수 있는 곳(viewAreas) 안으로 옮긴다. half는 화면의 가로 반폭과 세로 반높이(m)다.
 * anchor는 토리의 몸통 x와 마지막으로 땅에 섰던 몸통 y다. 가로는 anchor를 지나는 가로줄로, 위는 옮긴 화면의 가로 범위로 잰다.
 * anchor가 보여 줄 수 있는 곳 밖에 있으면 그 축은 그대로 둔다. minWidth(m)보다 좁게 걸친 그림은 위로 따라갈 곳으로 세지 않는다.
 * 가로는 anchor가 든 구간 안에서만 옮기고, 위는 화면의 위 끝이 그 구간의 위 끝보다 위로 가지 않게만 가둔다.
 * anchor가 잠금 구역(stand가 있는 네모)의 stand 안에 있으면 그 네모 하나로 가로와 위를 가두고, 밖에 있으면 잠금 구역은 세지 않는다.
 * opened는 연 줄기 벽의 이름들이다(GameState.wallsOpened). 벽이 닫힌 동안에만 세는 구역(wall)은 그 벽을 열면 세지 않는다.
 */
export function confineView(areas: readonly CameraAreaData[], anchor: Point, goal: Point, half: Point, minWidth = 0, opened: readonly string[] = []): Point {
  if (areas.length === 0) return goal;
  const zone = areas.find(({ stand, wall }) => stand !== undefined && inside(stand, anchor) && (wall === undefined || !opened.includes(wall)));
  if (zone) return { x: fit(goal.x, { low: zone.x, high: rightEnd(zone, anchor.y) }, half.x), y: Math.max(goal.y, zone.y + half.y) };
  const open = areas.filter(({ stand }) => stand === undefined);
  const row = spanThrough(open, 'x', [anchor.y, anchor.y], anchor.x);
  const x = row ? fit(goal.x, row, half.x) : goal.x;
  const column = spanThrough(open, 'y', [x - half.x, x + half.x], anchor.y, minWidth);
  const y = column ? Math.max(goal.y, column.low + half.y) : goal.y;
  return { x, y };
}
