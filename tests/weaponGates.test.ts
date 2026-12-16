import { beforeAll, describe, expect, it } from 'vitest';
import { initPhysics } from '../src/physics/world';
import { FANG_GATE, GI_SECTION, STAR_GATE } from '../src/rooms/giSection';
import { sceneAt } from '../src/rooms/scenes';
import { Duelist } from './duelist';

beforeAll(() => initPhysics());

/**
 * 무기로만 여는 문(2026-12-15 팀 회의의 "표창이 필요한 구간, 독니가 필요한 구간", 새 계획 5절과 7.2).
 * #7 지붕의 줄기 벽은 독니로 물어야 시들고, #9 끝의 밧줄 발은 표창이 닿아야 끊긴다. 다른 것으로 치면 튕긴다.
 */
const gate = (id: string) => (GI_SECTION.vineWalls ?? []).find((wall) => wall.id === id)!;
const weaponAt = (kind: string) => (GI_SECTION.weapons ?? []).find((weapon) => weapon.kind === kind)!;

/** 문 옆 side쪽(m)에 서서 문을 보고 duration초 동안 0.3초마다 공격한다 */
function attackGate(id: string, weapon: string, side: 1 | -1, offset = 0.75, duration = 2): Duelist {
  const wall = gate(id);
  const run = new Duelist('B', { ...GI_SECTION, spawn: { x: wall.x + side * offset, y: wall.y - 0.5 } }, {}, { weapon, weaponsHeld: [weapon] });
  // 문 쪽으로 한 번 돌아선다
  run.input.moveX = -side;
  run.seconds(0.05);
  run.input.moveX = 0;
  run.seconds(0.4);
  run.seconds(duration, (time) => {
    if (Math.round(time * 60) % 18 === 0) run.input.pressed.attack = true;
  });
  return run;
}

describe('무기로만 여는 문', () => {
  it('줄기 벽은 #7의 지붕에 있고, 독니는 같은 방에서 그 벽보다 길의 앞쪽(오른쪽)에 있다. 밧줄 발은 #9의 표창 바로 뒤에 있다', () => {
    const at = (point: { x: number; y: number }) => sceneAt(GI_SECTION, { x: point.x, y: point.y - 0.5 })?.number;
    expect(at(gate(FANG_GATE))).toBe(7);
    // 2026-12-16까지는 #4 큰 방의 꼭대기에 있었다. 벽에 막힌 사람들이 가장 많이 헤매서 벽 앞에서 보이는 자리로 옮겼다(known-issues 190번)
    expect(at(weaponAt('hidden'))).toBe(7);
    expect(weaponAt('hidden').x).toBeGreaterThan(gate(FANG_GATE).x);
    expect(at(gate(STAR_GATE))).toBe(9);
    const star = weaponAt('cutter');
    expect(gate(STAR_GATE).x).toBeGreaterThan(star.x);
    expect(gate(STAR_GATE).x - star.x).toBeLessThan(3);
  });

  it('줄기 벽은 불이나 맨꼬리로 치면 튕기고, 독니로 물면 시든다', () => {
    for (const weapon of ['heavy', 'cutter']) {
      const run = attackGate(FANG_GATE, weapon, 1);
      expect(run.events, weapon).toContain('thorn-blocked');
      expect(run.sim.state.wallsOpened, weapon).not.toContain(FANG_GATE);
    }
    const run = attackGate(FANG_GATE, 'hidden', 1, 0.6);
    expect(run.sim.state.wallsOpened).toContain(FANG_GATE);
    expect(run.events).toContain('wall-open');
  });

  it('밧줄 발은 꼬리나 불로 치면 튕기고, 표창이 닿으면 끊긴다. 표창은 멀리서도 끊는다', () => {
    for (const weapon of ['heavy', 'hidden']) {
      const run = attackGate(STAR_GATE, weapon, -1);
      expect(run.sim.state.wallsOpened, weapon).not.toContain(STAR_GATE);
    }
    const near = attackGate(STAR_GATE, 'cutter', -1);
    expect(near.sim.state.wallsOpened).toContain(STAR_GATE);
    const far = attackGate(STAR_GATE, 'cutter', -1, 4);
    expect(far.sim.state.wallsOpened).toContain(STAR_GATE);
  });

  it('닫힌 문은 몸을 막는다. 열면 지나간다', () => {
    const wall = gate(STAR_GATE);
    const run = new Duelist('B', { ...GI_SECTION, spawn: { x: wall.x - 1.5, y: wall.y - 0.5 } }, {}, { weapon: 'heavy', weaponsHeld: ['heavy'] });
    run.input.moveX = 1;
    run.seconds(2);
    expect(run.center.x).toBeLessThan(wall.x);
    const opened = new Duelist('B', { ...GI_SECTION, spawn: { x: wall.x - 1.5, y: wall.y - 0.5 } }, {}, { wallsOpened: [STAR_GATE] });
    opened.input.moveX = 1;
    opened.seconds(2);
    expect(opened.center.x).toBeGreaterThan(wall.x + 0.5);
  });
});
