import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { Point, RoomData } from '../src/rooms/rooms';
import { sceneAt } from '../src/rooms/scenes';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { SimEvent } from '../src/sim/simulation';

// 보스 앞 위층 복도(새 계획 8.2의 #9, 10절 7단계): 떨어지는 바위 조각 둘, 보스와 같은 덩굴을 쏘는 장치 둘, 둘째 장치 앞의 덫.

beforeAll(() => initPhysics());

const m = (px: number): number => px / 150;
const FLOOR = m(-1889);
const DROPS = GI_SECTION.rockDrops ?? [];
const LAUNCHERS = GI_SECTION.launchers ?? [];
const TRAP = (GI_SECTION.traps ?? []).find(({ id }) => id === 'scene-9-trap')!;
const { rockAhead } = DEFAULTS.hazard;

class Run {
  readonly sim: Simulation;
  readonly input = createInputState();
  readonly events: SimEvent[] = [];
  constructor(ground: Point, room: RoomData = GI_SECTION) {
    this.sim = new Simulation(cloneConfig(DEFAULTS), room, 'B', { rewinds: 1, lights: DEFAULTS.tail.sections - 1 });
    this.sim.enterRoom(room, { x: ground.x, y: ground.y - 0.5 });
  }
  get x(): number {
    return this.sim.tori.position.x;
  }
  step(): void {
    this.sim.step(this.input);
    this.events.push(...this.sim.drainEvents());
  }
  until(seconds: number, done: () => boolean): boolean {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
      this.step();
      if (done()) return true;
    }
    return false;
  }
  wait(seconds: number): void {
    this.until(seconds, () => false);
  }
  count(event: SimEvent): number {
    return this.events.filter((each) => each === event).length;
  }
}

describe('떨어지는 바위 조각', () => {
  // 장치와 덫을 빼고 조각만 잰다
  const room: RoomData = { ...GI_SECTION, launchers: [], traps: [], boulders: [] };

  it('정리가 바위를 표시한 첫 그림의 68%와 둘째 그림의 29%에 있고, 첫째는 둘째 장치의 덩굴이 닿지 않는 자리다', () => {
    expect(DROPS.map(({ x }) => Math.round(x * 150))).toEqual([9938, 12004]);
    for (const { x, y } of DROPS) expect(sceneAt(GI_SECTION, { x, y: y - 0.5 })?.number).toBe(9);
    expect(DROPS[0].x).toBeLessThan(LAUNCHERS[1].x - LAUNCHERS[1].range);
  });

  for (const [i, { x: at }] of DROPS.entries()) {
    it(`${i + 1}째: 표시를 보고도 그대로 걸으면 맞아 체력이 한 칸 깎이고, 표시가 뜨기 전의 땅에 다시 선다`, () => {
      const run = new Run({ x: at - rockAhead - 1.5, y: FLOOR }, room);
      run.input.moveX = 1;
      expect(run.until(4, () => run.events.includes('rock-hit'))).toBe(true);
      run.input.moveX = 0;
      expect(run.sim.roadHealth).toBe(DEFAULTS.road.health - DEFAULTS.road.rockDamage);
      expect(run.until(2, () => run.events.includes('respawn'))).toBe(true);
      run.wait(0.3);
      expect(at - run.x).toBeGreaterThan(rockAhead - 0.05);
      expect(at - run.x).toBeLessThan(rockAhead + 0.5);
      // 다시 섰을 때 조각이 곧바로 떨어지지 않고, 꼬리 불빛은 그대로다
      expect(run.sim.hazards.rockDrops[i].phase).toBe('waiting');
      expect(run.sim.state.lights).toBe(DEFAULTS.tail.sections - 1);
    });

    it(`${i + 1}째: 표시가 뜨고 0.8초 안에 멈추면 맞지 않고, 떨어진 뒤에는 지나가도 다시 떨어지지 않는다`, () => {
      const run = new Run({ x: at - rockAhead - 1.5, y: FLOOR }, room);
      const drop = run.sim.hazards.rockDrops[i];
      run.input.moveX = 1;
      expect(run.until(4, () => drop.phase === 'warning')).toBe(true);
      run.wait(0.8);
      run.input.moveX = 0;
      expect(run.until(2, () => drop.phase === 'spent')).toBe(true);
      run.input.moveX = 1;
      expect(run.until(4, () => run.x > at + 2)).toBe(true);
      expect(run.events).not.toContain('rock-hit');
      expect(run.count('rock-fall')).toBe(1);
    });
  }

  it('멀어졌다가 다시 오면 또 떨어지고, 아래층을 지날 때는 떨어지지 않는다', () => {
    const run = new Run({ x: DROPS[0].x - rockAhead + 0.3, y: FLOOR }, room);
    run.wait(2.5);
    run.input.moveX = -1;
    run.wait(0.6);
    run.input.moveX = 1;
    run.wait(0.6);
    run.input.moveX = 0;
    run.wait(1.5);
    expect(run.count('rock-fall')).toBe(2);

    const below = new Run({ x: DROPS[0].x, y: FLOOR + 4 }, room);
    below.wait(0.5);
    expect(sceneAt(room, below.sim.tori.position)?.number).not.toBe(9);
    expect(below.sim.hazards.rockDrops.every(({ phase }) => phase === 'waiting')).toBe(true);
  });

  it('마지막 한 칸에서 맞으면 돌아가지 않고 쓰러진다', () => {
    const run = new Run({ x: DROPS[0].x - rockAhead - 1.5, y: FLOOR }, room);
    run.sim.roadHealth = DEFAULTS.road.rockDamage;
    run.input.moveX = 1;
    expect(run.until(4, () => run.events.includes('rock-hit'))).toBe(true);
    run.wait(1);
    expect(run.sim.hazards.collapsed).toBe(true);
    expect(run.events).not.toContain('respawn');
  });
});

describe('둘째 장치와 그 앞의 덫', () => {
  const [, shooter] = LAUNCHERS;
  const left = TRAP.x - TRAP.width / 2;
  const room: RoomData = { ...GI_SECTION, rockDrops: [] };

  it('덫은 폭 0.4m, 키 0.3m의 줄기이고, 둘째 장치의 덩굴이 지나가는 줄 위에 있다', () => {
    expect([TRAP.width, TRAP.height]).toEqual([0.4, 0.3]);
    expect(TRAP.x).toBeCloseTo(m(10250), 6);
    expect(shooter.x - TRAP.x).toBeLessThan(shooter.range);
    // 첫째 장치 둘레에는 덫이 없어 덩굴만 먼저 만난다
    expect((GI_SECTION.traps ?? []).filter(({ x, y }) => y === TRAP.y && Math.abs(x - LAUNCHERS[0].x) < LAUNCHERS[0].range)).toEqual([]);
  });

  it('보통 점프로 덫을 넘으면 장치에 묶이지 않고 내려서고, 거기서 다가가 치면 장치가 시든다', () => {
    for (const ahead of [0.3, 0.6, 0.9]) {
      const run = new Run({ x: left - 1.5, y: FLOOR }, room);
      const launcher = run.sim.hazards.launchers[1];
      run.input.moveX = 1;
      expect(run.until(3, () => run.x >= left - ahead)).toBe(true);
      run.input.pressed.jump = true;
      run.input.held.jump = true;
      run.wait(0.2);
      expect(run.until(2, () => run.sim.tori.grounded)).toBe(true);
      expect(run.x, `${ahead}m 앞`).toBeLessThan(shooter.x - DEFAULTS.launcher.bindWidth / 2);
      let frame = 0;
      const struck = run.until(6, () => {
        const near = shooter.x - run.x < 0.85;
        run.input.moveX = near ? 0 : 1;
        if (near && frame % 20 === 0) run.input.pressed.attack = true;
        frame += 1;
        return launcher.dead;
      });
      expect(struck, `${ahead}m 앞`).toBe(true);
      expect(launcher.clung).toBe(false);
      expect(run.events).not.toContain('trap-caught');
      expect(run.count('launcher-hit')).toBe(DEFAULTS.launcher.health);
    }
  });

  it('덫에 묶인 채 가만히 있으면 언제 걸렸든 둘째 장치의 덩굴을 맞는다(묶기만 하는 덫은 묶인 틈을 노리는 것 곁에만 둔다, known-issues 207번)', () => {
    for (const late of [0, 0.5, 1, 1.5, 2]) {
      // 덩굴이 닿지 않는 곳에서 장치가 쏘기 시작할 때까지 기다렸다가 걸어 들어간다. 게임에서는 복도 입구에서 걸어오는 동안 이미 쏘고 있다
      const run = new Run({ x: shooter.x - shooter.range - 1.5, y: FLOOR }, room);
      run.wait(DEFAULTS.launcher.intervalSeconds + late);
      run.input.moveX = 1;
      expect(run.until(5, () => run.events.includes('trap-caught')), `${late}초 뒤`).toBe(true);
      run.input.moveX = 0;
      const before = run.sim.roadHealth;
      run.until(4, () => run.events.includes('trap-free'));
      expect(before - run.sim.roadHealth, `${late}초 뒤`).toBeGreaterThanOrEqual(DEFAULTS.road.vineDamage);
    }
  });

  it('덫만으로는 묶이기만 하고 체력은 깎이지 않는다', () => {
    const run = new Run({ x: left - 1, y: FLOOR }, { ...room, launchers: [] });
    run.input.moveX = 1;
    expect(run.until(2, () => run.events.includes('trap-caught'))).toBe(true);
    expect(run.sim.roadHealth).toBe(DEFAULTS.road.health);
  });
});

describe('장치가 쏘는 덩굴', () => {
  it('예고 시간이 보스의 덩굴 쏘기와 같고, 날아가는 빠르기와 높이, 맞아서 깎이는 몫도 보스의 덩굴과 같다(몫은 5% 안에서)', () => {
    const { bossVine, bossShot, duel, launcher, road } = DEFAULTS;
    expect(launcher.windupSeconds).toBe(bossShot.windupSeconds);
    expect(Math.abs(road.vineDamage / road.health - bossVine.damage / duel.toriHealth)).toBeLessThan(0.05);
    const run = new Run({ x: LAUNCHERS[0].x + 1, y: FLOOR });
    expect(run.until(4, () => run.sim.hazards.vines.length > 0)).toBe(true);
    const [vine] = run.sim.hazards.vines;
    expect(vine.y).toBeCloseTo(FLOOR - bossVine.height, 6);
    const from = vine.tipX;
    run.wait(0.2);
    expect(from - vine.tipX).toBeCloseTo(bossVine.speed * 0.2, 2);
  });
});
