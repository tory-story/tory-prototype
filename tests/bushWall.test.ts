import { describe, expect, it } from 'vitest';
import { crateStackLayout, stackDamage } from '../src/art/crate';
import { GI_SECTION } from '../src/rooms/giSection';
import { BUSH_WALL, bushWallLayout, droppedCount } from '../src/view/bushWall';
import { ART_PX_PER_M, BUSH_ART } from '../src/view/weaponArt';

describe('덤불 그림으로 쌓은 #4의 갈색 가시덤불', () => {
  const wall = (GI_SECTION.vineWalls ?? []).find(({ burnOnly }) => burnOnly);
  if (!wall) throw new Error('#4의 가시덤불이 없다');
  const pieces = bushWallLayout(wall.id, wall.height, 1);
  const fronts = pieces.filter(({ back }) => !back);
  const backs = pieces.filter(({ back }) => back);

  it('같은 덤불은 늘 같은 모양이다', () => {
    expect(bushWallLayout(wall.id, wall.height, 1)).toEqual(pieces);
  });

  it('갈색 덤불 그림만 쓴다(PLAN 5절)', () => {
    expect(pieces.every(({ art }) => art === 1)).toBe(true);
  });

  it('층마다 뒷줄과 앞줄이 하나씩이고, 뒷줄이 먼저 그려져 앞줄이 앞에 온다', () => {
    expect(backs.length).toBe(fronts.length);
    expect(pieces.slice(0, backs.length).every(({ back }) => back)).toBe(true);
  });

  it('맨 위층 덤불의 윗변이 키에서 0.3m 안에 온다', () => {
    const half = (BUSH_ART[1].height / ART_PX_PER_M) * BUSH_WALL.scale * 0.5;
    const top = Math.max(...pieces.map(({ y }) => -y + half));
    expect(Math.abs(top - wall.height)).toBeLessThan(0.3);
  });

  it('앞줄 덤불이 차례로 떨어지고, 뒷줄 덤불은 떨어지지 않는다', () => {
    expect(fronts.map(({ drop }) => drop).sort((a, b) => a - b)).toEqual(fronts.map((_, index) => index));
    expect(backs.every(({ drop }) => drop === -1)).toBe(true);
    expect(droppedCount(pieces, wall.health, wall.health)).toBe(0);
  });

  it('덤불의 가운데가 모두 폭 안에 있다', () => {
    for (const { x } of pieces) expect(Math.abs(x)).toBeLessThanOrEqual(wall.width / 2);
  });
});

describe('길의 덩굴 덫은 초록 덤불만 쓴다', () => {
  for (const trap of GI_SECTION.traps ?? []) {
    it(trap.id, () => {
      expect(bushWallLayout(trap.id, (trap.height ?? 0.6) + 0.1, 0).every(({ art }) => art === 0)).toBe(true);
    });
  }
});

describe('#3의 나무상자 더미', () => {
  const wall = (GI_SECTION.vineWalls ?? []).find(({ id }) => id === 'scene-3-wall');
  if (!wall) throw new Error('#3의 상자 더미가 없다');
  const crates = crateStackLayout(wall.id, wall.width, wall.height);

  // 2026-12-16에 연출 담당이 철문 그림으로 바꿨다. 더미는 그 그림을 불러오지 못했을 때만 그린다(view/breakableView.ts)
  it('폐품공장 철문의 모습이고 체력만큼 쳐야 열린다', () => {
    expect(wall.look).toBe('gate');
    expect(wall.burnOnly).toBeFalsy();
    expect(wall.health).toBeGreaterThan(1);
  });

  it('같은 더미는 늘 같은 모양이다', () => {
    expect(crateStackLayout(wall.id, wall.width, wall.height)).toEqual(crates);
  });

  it('맨 위 상자의 윗변이 판정의 키에서 0.1m 안에 온다', () => {
    const top = Math.max(...crates.map(({ y, size }) => -y + size / 2));
    expect(Math.abs(top - wall.height)).toBeLessThan(0.1);
  });

  it('앞면(왼쪽)이 판정의 왼쪽 끝에 맞는다', () => {
    const left = Math.min(...crates.map(({ x, size }) => x - size / 2));
    expect(Math.abs(left + wall.width / 2)).toBeLessThan(0.01);
  });

  it('맞을수록 금이 늘고, 열리기 전에는 모든 상자의 판자가 빠지지는 않는다', () => {
    const totals = [4, 3, 2, 1, 0].map((health) => stackDamage(crates, health * (wall.health / 4), wall.health).reduce((a, b) => a + b, 0));
    expect(totals[0]).toBe(0);
    for (let i = 1; i < totals.length; i += 1) expect(totals[i]).toBeGreaterThan(totals[i - 1]);
    expect(totals[3]).toBeLessThan(crates.length * 2);
  });
});
