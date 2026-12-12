import { describe, expect, it } from 'vitest';
import { GI_SECTION } from '../src/rooms/giSection';
import { BUSH_WALL, bushWallLayout, droppedCount } from '../src/view/bushWall';
import { ART_PX_PER_M, BUSH_ART } from '../src/view/weaponArt';

describe('덤불 그림으로 쌓은 #3의 덩굴 벽', () => {
  const wall = (GI_SECTION.vineWalls ?? []).find(({ id }) => id === 'scene-3-wall');
  if (!wall) throw new Error('#3의 덩굴 벽이 없다');
  const pieces = bushWallLayout(wall.id, wall.height);
  const fronts = pieces.filter(({ art }) => art === 0);
  const backs = pieces.filter(({ art }) => art === 1);

  it('같은 벽은 늘 같은 모양이다', () => {
    expect(bushWallLayout(wall.id, wall.height)).toEqual(pieces);
  });

  it('층마다 갈색 덤불과 초록 덤불이 하나씩이고, 갈색 덤불이 먼저 그려져 초록 덤불이 앞에 온다', () => {
    expect(backs.length).toBe(fronts.length);
    expect(pieces.slice(0, backs.length).every(({ art }) => art === 1)).toBe(true);
  });

  it('맨 위층 덤불의 윗변이 벽의 키에서 0.3m 안에 온다', () => {
    const half = (BUSH_ART[0].height / ART_PX_PER_M) * BUSH_WALL.scale * 0.5;
    const top = Math.max(...pieces.map(({ y }) => -y + half));
    expect(Math.abs(top - wall.height)).toBeLessThan(0.3);
  });

  it('맞을수록 초록 덤불이 더 떨어지고, 열리기 전에는 다 떨어지지 않으며, 갈색 덤불은 떨어지지 않는다', () => {
    expect(fronts.map(({ drop }) => drop).sort((a, b) => a - b)).toEqual(fronts.map((_, index) => index));
    expect(backs.every(({ drop }) => drop === -1)).toBe(true);
    const counts = [4, 3, 2, 1].map((health) => droppedCount(pieces, health * (wall.health / 4), wall.health));
    expect(counts[0]).toBe(0);
    for (let i = 1; i < counts.length; i += 1) expect(counts[i]).toBeGreaterThan(counts[i - 1]);
    expect(counts[3]).toBeLessThan(fronts.length);
  });

  it('덤불의 가운데가 모두 벽의 폭 안에 있다', () => {
    for (const { x } of pieces) expect(Math.abs(x)).toBeLessThanOrEqual(wall.width / 2);
  });
});
