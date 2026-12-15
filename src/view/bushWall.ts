import { seededRandom } from '../sim/random';
import { ART_PX_PER_M, BUSH_ART } from './weaponArt';

/**
 * 기획 담당의 덤불 그림(BUSH_ART)을 층층이 쌓는 배치. 2026-12-12에 #3의 덩굴 벽을 그리려고 만들었고, 지금은 #4의 갈색 가시덤불과
 * 길의 덩굴 덫, 보스 앞 위층 복도의 덩굴을 쏘는 장치가 쓴다. 같은 그림을 줄지어 쌓으면 장식 기둥처럼 보여서, 층마다 뒤와 앞에 하나씩 기울이고 뒤집어 40%쯤 겹친다.
 * 한 무더기에는 한 색의 덤불만 쓴다(PLAN 5절, 2026-12-14 결정). 초록 덤불은 묶는 덩굴(덫과 쏘는 장치)에만, 갈색 덤불은 가시덤불에만 쓴다(known-issues 120번).
 * 맞으면 깎인 체력만큼 앞줄 덤불이 꼬리가 닿는 높이 둘레부터 떨어지고, 뒷줄 덤불은 열릴 때까지 남아 길을 막는 것이 보인다.
 * 배치는 벽의 이름에서 정한 씨앗으로 늘 같다. Phaser를 쓰지 않아 테스트에서 부를 수 있다.
 */
export const BUSH_WALL = {
  /** 층의 간격(m). 덤불 키(0.6m에 배율을 곱한 것)보다 짧아 위아래 층이 겹친다 */
  row: 0.36,
  /** 덤불 그림의 배율. 보스 덫의 덤불(1.8m 폭에 맞춘 0.97배)과 거의 같은 크기다 */
  scale: 0.9,
  /** 덤불 가운데를 벽 가운데에서 가로로 흩는 폭(m, 양쪽으로) */
  spread: 0.08,
  /** 기울이는 각(도, 양쪽으로). 맨 아래층은 바닥에 얹히게 bottomTilt만 기울인다 */
  tilt: 35,
  bottomTilt: 8,
  /** 90도 세워 놓는 덤불의 몫. 세운 덤불이 섞여야 가로 덤불이 층층이 보이지 않는다 */
  upright: 0.25,
  /** 맨 아래층 덤불을 땅에 묻는 깊이(m). 보스 덫의 덤불과 같다 */
  sink: 0.03,
  /** 꼬리가 닿는 높이(m, 발밑에서). 맞으면 이 높이 둘레의 초록 덤불부터 떨어진다 */
  reach: 1.0,
  /** 떨어지는 차례를 섞는 폭(m). 0이면 꼬리 높이에서 가까운 차례대로만 떨어진다 */
  shuffle: 0.6,
};

/** 덩굴을 쏘는 장치의 덤불을 쌓는 키(m). 길의 덫(0.4m)보다 두 배쯤 커서 밟는 덫이 아니라 쏘는 것으로 보인다. */
export const SHOOTER_HEIGHT = 0.95;

/** 덩굴 벽을 이루는 덤불 한 장 */
export interface BushWallPiece {
  /** BUSH_ART의 몇 번째 그림인지. 0은 초록 덤불, 1은 갈색 덤불이다 */
  art: 0 | 1;
  /** 뒷줄 덤불인지. 뒷줄은 어둡게 칠해 앞줄과 겹이 나뉜다 */
  back: boolean;
  /** 그림 가운데의 자리(m). 벽 가운데의 발밑에서 잰 것이고, y는 위쪽이 음수다 */
  x: number;
  y: number;
  /** 돌린 각(라디안, 시계 방향)과 좌우 뒤집기 */
  angle: number;
  flip: boolean;
  /** 맞아서 떨어지는 차례(0부터). 뒷줄 덤불은 열릴 때까지 떨어지지 않아 -1이다 */
  drop: number;
}

/**
 * 키가 height(m)인 덤불 무더기의 배치. art는 쓸 그림(0은 초록 덤불, 1은 갈색 덤불)이다. 그리는 차례대로(뒷줄 모두, 그다음 앞줄 모두) 준다.
 * 맨 위층 덤불의 윗변이 키 가까이에 오도록 층 수를 정한다.
 */
export function bushWallLayout(id: string, height: number, art: 0 | 1): BushWallPiece[] {
  const random = seededRandom(nameSeed(id));
  const between = (from: number, to: number): number => from + (to - from) * random();
  const half = (BUSH_ART[art].height / ART_PX_PER_M) * BUSH_WALL.scale * 0.5;
  const rows = Math.max(1, Math.round((height - 2 * half) / BUSH_WALL.row) + 1);
  const behind: BushWallPiece[] = [];
  const front: BushWallPiece[] = [];
  for (let row = 0; row < rows; row += 1) {
    const y = -(half - BUSH_WALL.sink + row * BUSH_WALL.row);
    for (const back of [true, false]) {
      const bottom = row === 0;
      const tilt = bottom ? BUSH_WALL.bottomTilt : BUSH_WALL.tilt;
      const upright = !bottom && random() < BUSH_WALL.upright;
      const angle = ((between(-tilt, tilt) + (upright ? 90 : 0)) * Math.PI) / 180;
      const piece: BushWallPiece = { art, back, x: between(-BUSH_WALL.spread, BUSH_WALL.spread), y, angle, flip: random() < 0.5, drop: -1 };
      (back ? behind : front).push(piece);
    }
  }
  // 꼬리가 닿는 높이에 가까운 앞줄 덤불부터 떨어진다. 차례를 조금 섞어 한 줄로 비지 않게 한다
  const order = front
    .map((piece) => ({ piece, score: Math.abs(-piece.y - BUSH_WALL.reach) + random() * BUSH_WALL.shuffle }))
    .sort((a, b) => a.score - b.score);
  order.forEach(({ piece }, index) => {
    piece.drop = index;
  });
  return [...behind, ...front];
}

/** 체력이 full에서 health로 깎였을 때 떨어져 있어야 할 앞줄 덤불의 수. 열리기 전에는 dropShare만큼까지만 떨어진다. */
export function droppedCount(pieces: readonly BushWallPiece[], health: number, full: number, dropShare = 0.9): number {
  const fronts = pieces.filter(({ drop }) => drop >= 0).length;
  const lost = 1 - Math.max(0, Math.min(1, health / Math.max(full, 1e-6)));
  return Math.floor(lost * fronts * dropShare + 1e-6);
}

/** 이름에서 씨앗을 만든다(FNV-1a). 같은 이름의 벽은 늘 같은 모양이다. */
function nameSeed(id: string): number {
  let hash = 2166136261;
  for (const char of id) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
