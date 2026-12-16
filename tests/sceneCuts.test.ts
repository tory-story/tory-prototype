import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { Point, SceneCutData } from '../src/rooms/rooms';
import { clampViewX, SceneChange } from '../src/rooms/sceneCuts';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import { mendBridge } from './mendBridge';

beforeAll(() => initPhysics());

// 맵 사이의 장면 전환(PLAN 10절 묶음 차). 좌표는 피그마 px을 150으로 나눈 미터다.
const m = (px: number): number => px / 150;
const SETTINGS = DEFAULTS.sceneChange;
const ALL_CUTS = GI_SECTION.sceneCuts ?? [];
/**
 * 다리 그림의 왼쪽 끝(마을 둘째 그림과 만나는 곳)과 오른쪽 끝(큰 기계가 있는 방과 만나는 곳),
 * 위층 왼쪽 끝 방과 세로 통로 왼쪽 위 방의 경계(2026-12-05)
 */
const [LEFT, CUT, WEST] = ALL_CUTS;
/** 다리의 두 선. 다리 쪽 테스트는 이 둘만 따라간다. */
const CUTS = [LEFT, CUT];
/** 게임 화면의 가로 반폭(1920px, PPM 100) */
const HALF = 9.6;
/** 다리 복도 바닥의 높이에서 몸통 중심 */
const FLOOR_Y = m(690) - 0.5;
/** 위층 왼쪽 끝 방의 높이. 선과 같은 x를 지나지만 높이 범위 밖이다. */
const UPPER_Y = m(-3000);

/** 몸통 중심을 xs의 자리로 한 프레임씩 옮기며 전환을 진행한다. 카메라를 옮긴 프레임 수를 준다. */
function drive(change: SceneChange, xs: readonly number[], y = FLOOR_Y, dt = 1 / 60): number {
  let jumps = 0;
  for (const x of xs) if (change.update(dt, { x, y }, SETTINGS)) jumps += 1;
  return jumps;
}

/** from에서 to까지 한 프레임에 step씩 */
const path = (from: number, to: number, step = 0.03): number[] => {
  const n = Math.ceil(Math.abs(to - from) / step);
  return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
};

/** 화면 가운데 x와 반폭으로 본 화면이 선을 걸치는지 */
const straddles = (cut: SceneCutData, center: number, half: number): boolean =>
  center - half < cut.x - 1e-9 && center + half > cut.x + 1e-9;

describe('맵 사이의 장면 전환', () => {
  it('선을 막 넘어 전환이 시작하기 전에는 끝난 것으로 보지 않고, 넘어간 맵이 밝아진 뒤에야 끝난 것으로 본다', () => {
    for (const cut of CUTS) {
      const change = new SceneChange();
      change.reset(CUTS, { x: cut.x - 1, y: FLOOR_Y });
      const i = CUTS.indexOf(cut);
      let first: number | null = null;
      for (const x of path(cut.x - 1, cut.x + 6)) {
        // 그려지는 자리는 실제 자리보다 한 걸음(0.06m) 늦다. 전환은 그려지는 자리로 진행한다
        change.update(1 / 60, { x: x - 0.06, y: FLOOR_Y }, SETTINGS);
        if (x < cut.x || !change.settledAt({ x, y: FLOOR_Y })) continue;
        first ??= x;
        expect(change.shown[i]).toBe(1);
        expect(change.darkness).toBe(0);
      }
      expect(first).not.toBeNull();
      expect(first!).toBeGreaterThan(cut.x + SETTINGS.margin);
    }
  });

  it('기 구간의 끊기는 선은 다리 그림의 양쪽 끝과 위층 왼쪽 두 방의 경계이고, 높이 범위는 맞닿은 두 그림의 위와 아래 끝이다', () => {
    expect(ALL_CUTS).toHaveLength(3);
    const picture = (name: string) => GI_SECTION.backdrops!.find(({ file }) => file === name)!;
    const [far, near] = [picture('gi-west-2'), picture('gi-west-1')];
    // 왼쪽 방이 오른쪽 방의 왼쪽 끝 60px을 덮으므로, 보이는 경계는 왼쪽 방의 오른쪽 끝이다
    expect(WEST.x).toBeCloseTo(far.x + far.width, 6);
    expect(WEST.x).toBeGreaterThan(near.x);
    expect(WEST.top).toBeCloseTo(Math.min(far.y, near.y), 6);
    expect(WEST.bottom).toBeCloseTo(Math.max(far.y + far.height, near.y + near.height), 6);
    const [hall, village] = [picture('gi-hall-1'), picture('gi-village-2')];
    expect(LEFT.x).toBeCloseTo(hall.x, 6);
    expect(LEFT.x).toBeCloseTo(village.x + village.width, 6);
    expect(LEFT.top).toBeCloseTo(hall.y, 6);
    expect(LEFT.bottom).toBeCloseTo(village.y + village.height, 6);
    expect(CUT.x).toBeCloseTo(hall.x + hall.width, 6);
    expect(CUT.top).toBeCloseTo(hall.y, 6);
    expect(CUT.bottom).toBeCloseTo(hall.y + hall.height, 6);
  });

  it('몸통 중심이 선의 높이 범위 안에서 선을 넘으면 전환이 한 번 일어나고, 가장 어두울 때 카메라가 넘어간 쪽으로 옮겨 간다', () => {
    const change = new SceneChange();
    change.reset(CUTS, { x: CUT.x - 2, y: FLOOR_Y });
    expect(change.shown).toEqual([1, -1]);
    const jumps = drive(change, path(CUT.x - 2, CUT.x + 1));
    expect(change.changes).toBe(1);
    expect(jumps).toBe(1);
    expect(change.sides).toEqual([1, 1]);
    expect(change.shown).toEqual([1, 1]);
    // 어두워지고 밝아지는 데 0.5초. 그 뒤에는 밝다.
    drive(change, Array(40).fill(CUT.x + 1));
    expect(change.darkness).toBe(0);
    // 되돌아가도 한 번
    drive(change, path(CUT.x + 1, CUT.x - 2));
    expect(change.changes).toBe(2);
    expect(change.shown).toEqual([1, -1]);
  });

  it('어두워지는 동안에는 카메라가 옮겨 가지 않고, 0.2초 뒤 가장 어두울 때 옮겨 간 뒤 0.3초 동안 밝아진다', () => {
    const change = new SceneChange();
    change.reset(CUTS, { x: CUT.x - 1, y: FLOOR_Y });
    const x = CUT.x + SETTINGS.margin + 0.01;
    const dt = 0.01;
    const darkness: number[] = [];
    const shown: number[] = [];
    for (let i = 0; i < 60; i += 1) {
      change.update(dt, { x, y: FLOOR_Y }, SETTINGS);
      darkness.push(change.darkness);
      shown.push(change.shown[1]);
    }
    const black = darkness.findIndex((d) => d >= 1);
    expect((black + 1) * dt).toBeCloseTo(SETTINGS.fadeOutSeconds, 1);
    expect(shown.slice(0, black).every((side) => side === -1)).toBe(true);
    expect(shown[black]).toBe(1);
    const light = darkness.findIndex((d, i) => i > black && d <= 0);
    expect((light - black) * dt).toBeCloseTo(SETTINGS.fadeInSeconds, 1);
  });

  it('선에서 0.3m 안을 오가면 전환이 다시 일어나지 않는다', () => {
    const change = new SceneChange();
    change.reset(CUTS, { x: CUT.x - 2, y: FLOOR_Y });
    drive(change, path(CUT.x - 2, CUT.x + 0.5));
    expect(change.changes).toBe(1);
    for (let i = 0; i < 10; i += 1) drive(change, [...path(CUT.x + 0.29, CUT.x - 0.29), ...path(CUT.x - 0.29, CUT.x + 0.29)]);
    expect(change.changes).toBe(1);
    // 처음부터 선 위에서 오가도 일어나지 않는다
    const still = new SceneChange();
    still.reset(CUTS, { x: CUT.x - 0.2, y: FLOOR_Y });
    for (let i = 0; i < 10; i += 1) drive(still, [...path(CUT.x - 0.29, CUT.x + 0.29), ...path(CUT.x + 0.29, CUT.x - 0.29)]);
    expect(still.changes).toBe(0);
  });

  it('선의 높이 범위 밖에서 같은 x를 지나면 전환이 일어나지 않고, 카메라도 가두지 않는다', () => {
    const change = new SceneChange();
    change.reset(CUTS, { x: CUT.x + 3, y: UPPER_Y });
    drive(change, path(CUT.x + 3, CUT.x - 3), UPPER_Y);
    expect(change.changes).toBe(0);
    expect(change.darkness).toBe(0);
    expect(change.shown).toEqual([1, -1]);
    expect(clampViewX(CUTS, change.shown, UPPER_Y, CUT.x, 6)).toBe(CUT.x);
  });

  it('토리가 선의 어느 쪽에 있든, 전환하는 중이든 계산한 화면이 선을 걸치지 않고, 다리 그림 위에서는 두 선 사이에 있다', () => {
    for (const half of [3, 6.4, HALF]) {
      const change = new SceneChange();
      change.reset(CUTS, { x: LEFT.x - 4, y: FLOOR_Y });
      const there = path(LEFT.x - 4, CUT.x + 4, 0.05);
      for (const x of [...there, ...[...there].reverse()]) {
        change.update(1 / 60, { x, y: FLOOR_Y }, SETTINGS);
        for (const look of [-0.8, 0, 0.8]) {
          const center = clampViewX(CUTS, change.shown, FLOOR_Y, x + look, half);
          for (const cut of CUTS) expect(straddles(cut, center, half)).toBe(false);
          if (change.shown[0] === 1 && change.shown[1] === -1) {
            expect(center - half).toBeGreaterThanOrEqual(LEFT.x - 1e-9);
            expect(center + half).toBeLessThanOrEqual(CUT.x + 1e-9);
          }
        }
      }
    }
  });

  it('토리를 한 번에 옮기면 전환 없이 화면이 그 자리의 쪽에 놓인다', () => {
    const change = new SceneChange();
    change.reset(CUTS, { x: LEFT.x - 3, y: FLOOR_Y });
    for (const x of [CUT.x + 2, LEFT.x - 3, (LEFT.x + CUT.x) / 2, CUT.x + 0.1, LEFT.x + 0.1]) {
      change.reset(CUTS, { x, y: FLOOR_Y });
      expect(change.update(1 / 60, { x, y: FLOOR_Y }, SETTINGS)).toBe(false);
      expect(change.changes).toBe(0);
      expect(change.darkness).toBe(0);
      const center = clampViewX(CUTS, change.shown, FLOOR_Y, x, HALF);
      for (const cut of CUTS) expect(Math.sign(center - cut.x)).toBe(Math.sign(x - cut.x));
    }
  });

  it('토리를 걸리면 다리의 양쪽 끝에서 한 번씩 넘어가고, 넘어온 쪽을 보여 준다', () => {
    // 다리 끝의 덩굴 벽(묶음 너)은 연 것으로 둔다. 쳐서 여는 것은 tests/obstacles.test.ts가 본다.
    // 다리 위의 가시 띠(묶음 레-2)는 뺀다. 화면 전환만 본다
    const sim = new Simulation(cloneConfig(DEFAULTS), { ...mendBridge(GI_SECTION), spawn: { x: m(-1554), y: m(669) - 0.5 } }, 'B', { wallsOpened: ['scene-3-wall'] });
    const input = createInputState();
    const change = new SceneChange();
    const torso = (): Point => sim.tori.torso.translation();
    change.reset(CUTS, torso());
    const walk = (dir: number, until: () => boolean): boolean => {
      input.moveX = dir;
      for (let i = 0; i < Math.round(30 / FIXED_DT); i += 1) {
        sim.step(input);
        change.update(FIXED_DT, torso(), SETTINGS);
        if (until()) return true;
      }
      return false;
    };
    // 다리 왼쪽 끝에서 마을로 나갔다가 돌아와 다리를 건너 큰 기계가 있는 방에 들어가고, 다시 다리로 돌아온다
    expect(walk(-1, () => torso().x < LEFT.x - 1.5)).toBe(true);
    expect(change.changes).toBe(1);
    expect(change.shown).toEqual([-1, -1]);
    expect(walk(1, () => torso().x > CUT.x + 1.5)).toBe(true);
    expect(change.changes).toBe(3);
    expect(change.shown).toEqual([1, 1]);
    expect(walk(-1, () => torso().x < CUT.x - 1.5)).toBe(true);
    expect(change.changes).toBe(4);
    expect(change.shown).toEqual([1, -1]);
  });

  it('위층 왼쪽 끝 방의 바닥에서는 오른쪽 벽까지 걸어도 오른쪽 방이 화면에 들어오지 않고, 지붕 높이의 비탈로 오가면 한 번씩 넘어간다', () => {
    const cuts = [WEST];
    const start = (spawn: Point) => {
      // #8의 첫 전투(묶음 파)는 뺀다. 바닥을 걸으면 싸움이 시작되어 상대에 막힌다. 화면만 보는 테스트다.
      const sim = new Simulation(cloneConfig(DEFAULTS), { ...GI_SECTION, duels: [], spawn }, 'B');
      const input = createInputState();
      const change = new SceneChange();
      const torso = (): Point => sim.tori.torso.translation();
      change.reset(cuts, torso());
      /** dir 쪽으로 걸으며 스텝마다 화면이 선을 걸치지 않는지 본다. 3.84m는 토리를 화면 왼쪽 30%에 둔 화면 가운데다. */
      const walk = (dir: number, until: () => boolean, seconds = 30): boolean => {
        input.moveX = dir;
        for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
          sim.step(input);
          change.update(FIXED_DT, torso(), SETTINGS);
          const { x, y } = torso();
          for (const half of [6.4, HALF]) {
            for (const look of [-0.8, 0, 3.84]) expect(straddles(WEST, clampViewX(cuts, change.shown, y, x + look, half), half)).toBe(false);
          }
          if (until()) return true;
        }
        return false;
      };
      return { change, torso, walk };
    };
    // 바닥에서는 오른쪽 방의 건물 밑이 벽으로 막혀 있다. 벽 앞까지 가도 넘어가지 않고, 화면의 오른쪽 끝이 선에서 멈춘다.
    const floor = start({ x: m(2500), y: m(-2215) - 0.5 });
    expect(floor.walk(1, () => false, 3)).toBe(false);
    expect(floor.torso().x).toBeGreaterThan(WEST.x - 1.5);
    expect(floor.change.changes).toBe(0);
    expect(floor.change.shown).toEqual([-1]);
    expect(clampViewX(cuts, floor.change.shown, floor.torso().y, floor.torso().x + 3.84, HALF) + HALF).toBeCloseTo(WEST.x, 6);
    // 받침대에서 비탈을 올라 오른쪽 방의 지붕으로 넘어가고, 되돌아온다
    const roof = start({ x: m(2300), y: m(-3160) - 0.5 });
    expect(roof.walk(1, () => roof.torso().x > WEST.x + 1.5)).toBe(true);
    expect(roof.change.changes).toBe(1);
    expect(roof.change.shown).toEqual([1]);
    expect(roof.walk(-1, () => roof.torso().x < WEST.x - 1.5)).toBe(true);
    expect(roof.change.changes).toBe(2);
    expect(roof.change.shown).toEqual([-1]);
  });

  it('앞에 그리는 윤곽은 방의 배경 그림 가운데 하나를 가리키고, 점이 모두 그 그림의 네모 안에 있다', () => {
    const parts = GI_SECTION.foregrounds ?? [];
    expect(parts.length).toBeGreaterThan(0);
    for (const { file, outline } of parts) {
      const picture = GI_SECTION.backdrops?.find((backdrop) => backdrop.file === file);
      expect(picture).toBeDefined();
      expect(outline.length).toBeGreaterThanOrEqual(3);
      for (const { x, y } of outline) {
        expect(x).toBeGreaterThanOrEqual(picture!.x - 1e-9);
        expect(x).toBeLessThanOrEqual(picture!.x + picture!.width + 1e-9);
        expect(y).toBeGreaterThanOrEqual(picture!.y - 1e-9);
        expect(y).toBeLessThanOrEqual(picture!.y + picture!.height + 1e-9);
      }
    }
  });

  it('다리 오른쪽 끝의 바위는 선에서 왼쪽으로 3m 안에 있고, 토리가 선에 닿기 전에 몸통 높이를 덮는다', () => {
    const rock = (GI_SECTION.foregrounds ?? []).find(({ outline }) => outline.some(({ x }) => Math.abs(x - CUT.x) < 1e-9))!;
    const left = Math.min(...rock.outline.map(({ x }) => x));
    expect(CUT.x - left).toBeLessThan(3.5);
    // 선에서 1m 왼쪽에서 윤곽이 몸통 중심보다 0.5m 넘게 위까지 올라간다
    const top = Math.min(...rock.outline.filter(({ x }) => x >= CUT.x - 1).map(({ y }) => y));
    expect(top).toBeLessThan(FLOOR_Y - 0.5);
  });
  // 마을 쪽 바위 더미는 2026-12-15에 마을 그림을 새 그림(그 자리에 바위 더미가 없다)으로 바꾸며 뺐다
  it('다리 왼쪽 끝의 선 앞에는 다리 쪽 검은 바위가 있고, 선에서 2m 안에 있고 선 가까이에서 몸통 높이를 덮는다', () => {
    const parts = (GI_SECTION.foregrounds ?? []).filter(({ outline }) => outline.some(({ x }) => Math.abs(x - LEFT.x) < 1e-9));
    expect(parts.map(({ file }) => file).sort()).toEqual(['gi-hall-1']);
    const torsoY = m(690) - 0.5;
    for (const { outline } of parts) {
      const far = Math.max(...outline.map(({ x }) => Math.abs(x - LEFT.x)));
      expect(far).toBeLessThan(2);
      const near = outline.filter(({ x }) => Math.abs(x - LEFT.x) < 0.5);
      expect(Math.min(...near.map(({ y }) => y))).toBeLessThan(torsoY - 0.5);
    }
  });
});
