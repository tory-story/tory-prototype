import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { BoulderData, Point, RoomData } from '../src/rooms/rooms';
import { sceneAt } from '../src/rooms/scenes';
import { createInputState } from '../src/sim/inputState';
import type { SimEvent } from '../src/sim/simulation';
import type { Vine } from '../src/sim/vines';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';

// 길의 덫과 장애물(PLAN 10절 묶음 너): #7의 계단(덫을 뺌), #9의 덩굴을 쏘는 장치와 구르는 바위, #3의 덩굴 벽, #1의 나무상자.
// 좌표는 피그마 px을 150으로 나눈 미터다.

beforeAll(() => initPhysics());

const m = (px: number): number => px / 150;
const FULL = DEFAULTS.tail.sections;
/** 첫 절단을 겪고 대시가 열린 상태(#3부터) */
const AFTER_CUT: Partial<GameState> = { rewinds: 1, lights: FULL - 1 };
/** 몸통 길이의 반. 몸통 중심에서 몸 앞까지다. */
const TORSO_HALF = DEFAULTS.torso.length / 2;

function byId<T extends { id: string }>(list: readonly T[] | undefined, id: string): T {
  const found = list?.find((each) => each.id === id);
  if (!found) throw new Error(`${id}가 방 데이터에 없다`);
  return found;
}

class Run {
  readonly sim: Simulation;
  readonly input = createInputState();
  readonly events: SimEvent[] = [];

  constructor(room: RoomData, initial: Partial<GameState> = AFTER_CUT, config: GameConfig = cloneConfig(DEFAULTS)) {
    this.sim = new Simulation(config, room, 'B', initial);
  }

  /** 처음부터 걸어서 그 장면의 입구에 온 상태로 선다(디버그의 장면 건너뛰기와 같다) */
  static scene(number: number, room: RoomData = GI_SECTION, config = cloneConfig(DEFAULTS)): Run {
    const run = new Run(room, {}, config);
    if (!run.sim.skipToScene(number)) throw new Error(`장면 ${number}이 없다`);
    return run;
  }

  /** 땅 위의 점(ground)에 선다. 몸통 중심이 땅 위 0.5m다. */
  static on(room: RoomData, ground: Point, initial: Partial<GameState> = AFTER_CUT, config = cloneConfig(DEFAULTS)): Run {
    const run = new Run(room, initial, config);
    run.sim.enterRoom(room, { x: ground.x, y: ground.y - 0.5 });
    return run;
  }

  get x(): number {
    return this.sim.tori.position.x;
  }

  /** 발끝의 y */
  get foot(): number {
    return this.sim.tori.position.y + this.sim.tori.standDistance;
  }

  /** 한 스텝. 누른 것(pressed)은 시뮬레이션이 그 스텝에만 쓰고 지운다. */
  step(): void {
    this.sim.step(this.input);
    this.events.push(...this.sim.drainEvents());
  }

  /** until이 참이 되면 멈추고 참을 준다. seconds 안에 되지 않으면 거짓이다. */
  until(seconds: number, until: () => boolean): boolean {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
      this.step();
      if (until()) return true;
    }
    return false;
  }

  wait(seconds: number): void {
    this.until(seconds, () => false);
  }

  /** first를 누르고 after 스텝 뒤에 second를 누른다. after가 0이면 같은 스텝이다. */
  press(first: 'dash' | 'jump', second: 'dash' | 'jump', after: number): void {
    this.input.pressed[first] = true;
    if (after === 0) this.input.pressed[second] = true;
    this.step();
    if (after === 0) return;
    this.wait((after - 1) * FIXED_DT);
    this.input.pressed[second] = true;
    this.step();
  }

  /** dir 쪽으로 걷다가 jumpAt을 지나면 뛴다. dashFirst면 jumpAt보다 0.9m 앞에서 대시하고 뛴다(대시 점프). 내려설 때까지 기다린다. */
  leap(dir: 1 | -1, jumpAt: number, dashFirst: boolean): void {
    const passed = (at: number): boolean => (this.x - at) * dir >= 0;
    this.input.moveX = dir;
    if (dashFirst) {
      this.until(10, () => passed(jumpAt - dir * 0.9));
      this.input.pressed.dash = true;
      this.step();
    }
    this.until(10, () => passed(jumpAt));
    this.input.pressed.jump = true;
    this.step();
    this.until(3, () => this.sim.tori.grounded);
  }

  count(event: SimEvent): number {
    return this.events.filter((each) => each === event).length;
  }
}

describe('#7의 계단(2026-12-16에 덫을 뺌)', () => {
  it('길의 덫은 구르는 바위, 첫 전투, 덩굴을 쏘는 장치처럼 묶인 틈을 노리는 것 곁에만 있고, #7에는 없다', () => {
    expect((GI_SECTION.traps ?? []).map(({ id }) => id)).toEqual(['scene-2-trap', 'scene-9-trap', 'scene-8-vine-ground']);
  });

  it('뚜껑 위에서 왼쪽으로 걸으며 막힐 때마다 보통 점프로 뛰면, 묶이지 않고 지붕까지 오른다', () => {
    const down = (GI_SECTION.guards ?? []).filter(({ id }) => id.startsWith('scene-7')).map(({ id }) => id);
    const run = Run.on(GI_SECTION, { x: m(4968), y: m(-2590) }, { ...AFTER_CUT, guardsDown: down });
    run.wait(0.3);
    run.input.moveX = -1;
    let mark = run.x;
    for (let i = 0; i < Math.round(20 / FIXED_DT) && run.foot > m(-3238) + 0.05; i += 1) {
      if (i % 12 === 0) {
        if (Math.abs(run.x - mark) < 0.1 && run.sim.tori.grounded) run.input.pressed.jump = true;
        mark = run.x;
      }
      run.input.held.jump = true;
      run.step();
    }
    expect(run.foot).toBeLessThan(m(-3238) + 0.05);
    expect(run.events).not.toContain('trap-caught');
  });
});

describe('#9의 덩굴을 쏘는 장치', () => {
  const [first, second] = GI_SECTION.launchers ?? [];

  it('기획 담당이 짚은 위층 복도 첫 그림의 42%와 92%에 서서, 오른쪽에서 오는 토리 쪽(왼쪽)으로 #9의 저장 띠까지 닿지 않게 쏜다', () => {
    expect([first.x, second.x]).toEqual([m(9060), m(10750)]);
    expect([first.direction, second.direction]).toEqual([-1, -1]);
    expect([first.scene, second.scene]).toEqual([9, 9]);
    expect(first.x - first.range).toBeGreaterThan(m(8236));
    for (const each of [first, second]) expect(sceneAt(GI_SECTION, { x: each.x, y: each.y - 0.5 })?.number).toBe(9);
  });

  it('#9에 들어서면 쏘는 간격만큼 지나 처음 쏘고, 쏘기 전에는 늘 예고하며, 그 뒤로 간격마다 쏜다(설정값을 바꾸면 따른다)', () => {
    for (const [interval, windup] of [
      [DEFAULTS.launcher.intervalSeconds, DEFAULTS.launcher.windupSeconds],
      [4, 1.2],
    ]) {
      const config = cloneConfig(DEFAULTS);
      config.launcher.intervalSeconds = interval;
      config.launcher.windupSeconds = windup;
      const run = Run.scene(9, GI_SECTION, config);
      const launcher = run.sim.hazards.launchers[0];
      const shots: number[] = [];
      const windups: number[] = [];
      let warned = 0;
      for (let i = 1; i <= Math.round(10 / FIXED_DT); i += 1) {
        const before = launcher.phase;
        const vines = run.sim.hazards.vines.length;
        run.step();
        if (launcher.phase === 'windup') warned += 1;
        // 예고가 끝나 쉼으로 돌아가는 스텝에 덩굴이 하나 는다
        if (before === 'windup' && launcher.phase !== 'windup') {
          shots.push(i * FIXED_DT);
          windups.push(warned * FIXED_DT);
          warned = 0;
          expect(run.sim.hazards.vines.length).toBeGreaterThan(vines - 1);
        }
      }
      const expected = Array.from({ length: Math.floor(10 / interval) }, (_, k) => (k + 1) * interval);
      expect(shots.length).toBe(expected.length);
      shots.forEach((at, k) => expect(Math.abs(at - expected[k])).toBeLessThan(FIXED_DT * 1.5));
      for (const each of windups) expect(Math.abs(each - windup)).toBeLessThan(FIXED_DT * 1.5);
      // 쏜 횟수는 장치를 모두 합친 알림 수와 같다(모두 #9에 있어 같은 때에 쏜다)
      expect(run.count('launcher-shot')).toBe(expected.length * (GI_SECTION.launchers ?? []).length);
    }
  });

  it('토리가 #9의 그림 밖에 있으면 쏘지 않는다(위층 복도 바로 아래의 등이 달린 방 바닥에 서 있어도)', () => {
    const run = Run.on(GI_SECTION, { x: m(8200), y: m(738) });
    expect(sceneAt(GI_SECTION, run.sim.tori.position)?.number).not.toBe(9);
    run.wait(10);
    expect(run.events).not.toContain('launcher-shot');
    expect(run.sim.hazards.launchers.every(({ phase }) => phase === 'idle')).toBe(true);
  });

  it('날아온 덩굴에 맞으면 보스의 덩굴처럼 길의 체력이 깎이고 같은 시간만 묶인다. 꼬리 공격을 누를 때마다 빨리 풀리며, 꼬리는 그대로다', () => {
    const bound = (mash: boolean): number => {
      const run = Run.on(GI_SECTION, { x: m(8700), y: m(-1889) });
      expect(run.until(4, () => run.sim.hazards.bound)).toBe(true);
      expect(run.events).toContain('vine-bind');
      expect(run.sim.hazards.vineBind).toBeCloseTo(DEFAULTS.bossVine.bindSeconds, 6);
      expect(run.sim.roadHealth).toBe(DEFAULTS.road.health - DEFAULTS.road.vineDamage);
      let steps = 0;
      for (let i = 0; run.sim.hazards.bound && i < Math.round(5 / FIXED_DT); i += 1) {
        run.input.pressed.attack = mash && i % 15 === 0;
        run.step();
        steps += 1;
      }
      expect(run.sim.state.lights).toBe(FULL - 1);
      return steps * FIXED_DT;
    };
    // 맞은 순간 세상이 잠깐 멈추는 시간(hurt.freezeSmall~freezeBig)만큼은 더 걸린다
    const still = bound(false);
    expect(still).toBeGreaterThanOrEqual(DEFAULTS.bossVine.bindSeconds - FIXED_DT * 1.5);
    expect(still).toBeLessThan(DEFAULTS.bossVine.bindSeconds + DEFAULTS.hurt.freezeBig + FIXED_DT * 2);
    expect(bound(true)).toBeLessThan(still - 0.3);
  });

  it('날아오는 덩굴은 꼬리로 치면 끊기고, 대시로 지나가면 묶이지 않는다', () => {
    const cut = Run.on(GI_SECTION, { x: m(8700), y: m(-1889) });
    cut.input.moveX = 1;
    cut.step();
    cut.input.moveX = 0;
    // 1타는 누르고 0.4초 뒤(그림의 5번 장)부터 맞는다(2026-12-09). 이 자리의 덩굴은 몸 앞 약 2m에서 나와 0.3초 만에 닿아,
    // 나온 것을 보고 누르면 늦고 예고가 끝나 가는 때(나오기 0.07~0.17초 전)에 눌러야 끊긴다. 예전에는 나오고 0.03~0.2초 뒤였다
    const [launcher] = cut.sim.hazards.launchers;
    const { windupSeconds } = DEFAULTS.launcher;
    expect(cut.until(4, () => launcher.phase === 'windup' && launcher.elapsed + 1e-9 >= windupSeconds - 0.12)).toBe(true);
    cut.input.pressed.attack = true;
    cut.wait(0.6);
    expect(cut.events).toContain('vine-cut');
    expect(cut.events).not.toContain('vine-bind');

    // 장치의 3.7m 앞에 서서 덩굴이 0.9m 앞까지 오기를 기다렸다가 그쪽으로 대시한다
    const dash = Run.on(GI_SECTION, { x: m(8500), y: m(-1889) });
    const coming = (): Vine | undefined => dash.sim.hazards.vines.find(({ tipX }) => tipX > dash.x && tipX - dash.x - TORSO_HALF < 0.9);
    expect(dash.until(4, () => coming() !== undefined)).toBe(true);
    const vine = coming()!;
    expect(dash.events).not.toContain('vine-bind');
    dash.input.moveX = 1;
    dash.input.pressed.dash = true;
    dash.wait(DEFAULTS.dash.seconds);
    // 장치의 몸에 닿지 않게 멈춘다
    dash.input.moveX = 0;
    dash.wait(0.4);
    expect(dash.events).not.toContain('vine-bind');
    // 그 덩굴은 토리 뒤(왼쪽)로 지나갔다
    expect(vine.gone || vine.box(DEFAULTS.bossVine).right < dash.x).toBe(true);
  });
});

describe('장치의 몸(2026-12-16): 닿으면 묶이고, 꼬리로 세 번 치면 시든다', () => {
  const [first] = GI_SECTION.launchers ?? [];
  /** 장치 하나만 있고 쏘지 않는 방. 몸의 판정만 잰다. */
  const still = (): GameConfig => {
    const config = cloneConfig(DEFAULTS);
    config.launcher.intervalSeconds = 999;
    return config;
  };
  const beside = (ahead: number, config = still()): Run => Run.on(GI_SECTION, { x: first.x - ahead, y: first.y }, AFTER_CUT, config);
  const strikeUntilDead = (run: Run): void => {
    let frame = 0;
    expect(run.until(6, () => {
      if (frame % 30 === 0) run.input.pressed.attack = true;
      frame += 1;
      return run.sim.hazards.launchers[0].dead;
    })).toBe(true);
  };

  it('걸어서도 대시로도 닿으면 묶이고, 풀린 자리에서 벗어나기 전에는 다시 묶지 않으며, 체력은 깎이지 않는다', () => {
    for (const dash of [false, true]) {
      const run = beside(1.5);
      run.input.moveX = 1;
      run.input.pressed.dash = dash;
      expect(run.until(2, () => run.sim.hazards.bound)).toBe(true);
      expect(run.until(3, () => !run.sim.hazards.bound)).toBe(true);
      expect(run.until(3, () => run.x > first.x + 1)).toBe(true);
      expect(run.count('vine-bind')).toBe(1);
      expect(run.sim.roadHealth).toBe(DEFAULTS.road.health);
    }
  });

  it('보통 점프로 뛰어넘으면 묶이지 않는다', () => {
    const run = beside(2.5);
    run.leap(1, first.x - 1.4, false);
    run.wait(0.3);
    expect(run.x).toBeGreaterThan(first.x + DEFAULTS.launcher.bindWidth / 2);
    expect(run.events).not.toContain('vine-bind');
  });

  it('맨꼬리로 세 번 맞으면 시들고, 시든 장치는 쏘지도 묶지도 않으며, 상태(launchersDown)에 적혀 방을 다시 만들어도 그대로다', () => {
    const run = beside(0.8);
    run.input.moveX = 1;
    run.step();
    run.input.moveX = 0;
    strikeUntilDead(run);
    expect(run.count('launcher-hit')).toBe(3);
    expect(run.count('launcher-down')).toBe(1);
    expect(run.sim.state.launchersDown).toEqual([first.id]);

    const again = new Run({ ...GI_SECTION, launchers: [first] }, { ...AFTER_CUT, launchersDown: [first.id] });
    again.sim.enterRoom({ ...GI_SECTION, launchers: [first] }, { x: first.x - 1.5, y: first.y - 0.5 });
    again.wait(6);
    again.input.moveX = 1;
    expect(again.until(3, () => again.x > first.x + 1)).toBe(true);
    expect(again.events).not.toContain('launcher-shot');
    expect(again.events).not.toContain('vine-bind');
  });

  it('예고하는 동안 맞으면 쏘려던 것이 끊긴다', () => {
    const run = beside(0.8, cloneConfig(DEFAULTS));
    run.input.moveX = 1;
    run.step();
    run.input.moveX = 0;
    const [launcher] = run.sim.hazards.launchers;
    expect(run.until(4, () => launcher.phase === 'windup')).toBe(true);
    run.input.pressed.attack = true;
    expect(run.until(0.7, () => run.events.includes('launcher-hit'))).toBe(true);
    expect(launcher.phase).toBe('rest');
  });

  it('덩굴을 끊는 무기의 표창은 멀리서도 장치를 맞힌다', () => {
    const run = Run.on(GI_SECTION, { x: first.x - 2, y: first.y }, { ...AFTER_CUT, weapon: 'cutter', weaponsHeld: ['cutter'] }, still());
    run.input.moveX = 1;
    run.step();
    run.input.moveX = 0;
    strikeUntilDead(run);
    expect(run.x).toBeLessThan(first.x - 1.5);
  });
});

describe('계기 선으로 굴러오는 바위(#9의 구르는 바위는 10절 1단계에서 뺐다)', () => {
  const floor = m(-1889);
  /** 예전 #9의 첫째 바위와 같은 값으로 시험용 바위 하나만 둔 방. 계기 선을 장면 안에서만 보는 규칙(known-issues 80번)을 잰다. */
  const boulder: BoulderData = {
    id: 'test-boulder',
    x: m(10350),
    y: floor,
    direction: -1,
    endX: m(8236),
    diameter: 1.5,
    speed: 3,
    trigger: { pastX: m(9150), scene: 9 },
    scene: 9,
  };
  const alone = (rock: BoulderData): RoomData => ({ ...GI_SECTION, launchers: [], boulders: [rock] });

  it('#9의 구르는 바위가 없다', () => {
    expect((GI_SECTION.boulders ?? []).filter(({ scene }) => scene === 9)).toEqual([]);
  });

  it('같은 x의 다른 층에서 계기 선을 넘어도 굴러오지 않는다', () => {
    const pastX = boulder.trigger.pastX!;
    // 위층 복도 6m 아래에 임시 바닥을 깐 방. 그 바닥은 #9의 그림 밖이다.
    const below = floor + 6;
    const slab = { x: pastX - 2, right: pastX + 2 };
    const room: RoomData = {
      ...alone(boulder),
      terrain: [
        ...GI_SECTION.terrain,
        {
          points: [
            { x: slab.x, y: below },
            { x: slab.right, y: below },
            { x: slab.right, y: below + 0.4 },
            { x: slab.x, y: below + 0.4 },
          ],
          surface: 'normal',
        },
      ],
    };
    const walkPast = (y: number): string => {
      const run = Run.on(room, { x: pastX - 1, y });
      run.input.moveX = 1;
      run.until(2, () => run.x > pastX + 0.8);
      run.wait(0.3);
      return run.sim.hazards.boulders[0].phase;
    };
    expect(sceneAt(room, { x: pastX, y: below - 0.5 })?.number).not.toBe(9);
    expect(walkPast(below)).toBe('waiting');
    // 선을 넘으면 흔들리기 시작해 hazard.boulderWarnSeconds 뒤에 구른다
    expect(['warning', 'rolling']).toContain(walkPast(floor));
  });
});

describe('#9 지나가기', () => {
  it('#9의 입구에서 정해 둔 입력(대시와 꼬리 공격)으로 장치 둘을 시들게 하고 복도 끝의 덩굴을 끊는 무기에 닿는다', () => {
    const run = Run.scene(9);
    const { hazards } = run.sim;
    const cutter = byId(
      (GI_SECTION.weapons ?? []).map((weapon) => ({ ...weapon, id: weapon.kind })),
      'cutter',
    );
    let lastDash = -Infinity;
    let reached = false;
    for (let i = 0; i < Math.round(40 / FIXED_DT); i += 1) {
      const t = i * FIXED_DT;
      run.input.moveX = 1;
      const grounded = run.sim.tori.grounded;
      const rolling = hazards.boulders.find((rock) => rock.phase === 'rolling' && rock.x > run.x && rock.x - run.x <= 4);
      // 바위 조각의 표시가 뜨면 그 앞에 서서 기다리고, 덫은 뛰어넘는다
      if (hazards.rockDrops.some(({ data, phase }) => (phase === 'warning' || phase === 'falling') && data.x > run.x && data.x - run.x < 1.8)) run.input.moveX = 0;
      const trap = byId(GI_SECTION.traps, 'scene-9-trap');
      if (grounded && trap.x > run.x && trap.x - run.x < 0.9) run.input.pressed.jump = true;
      // 장치는 꼬리가 닿는 자리에 서서 쳐서 시들게 하고 지나간다
      if (grounded && hazards.launchers.some(({ data, dead }) => !dead && data.x > run.x && data.x - run.x < 0.85)) {
        run.input.moveX = 0;
        run.input.pressed.attack = i % 20 === 0;
        run.step();
        continue;
      }
      const vine = hazards.vines.find((each) => {
        const box = each.box(DEFAULTS.bossVine);
        return box.right > run.x && box.left - run.x < 1.5;
      });
      if (rolling && grounded && t - lastDash > DEFAULTS.dash.cooldownSeconds) {
        // 바위가 4m 안에 오면 대시 점프한다
        run.press('dash', 'jump', 1);
        lastDash = t;
        continue;
      }
      const close = hazards.launchers.some(({ data, dead }) => !dead && data.x > run.x && data.x - run.x < 3);
      if (vine && close) {
        // 장치가 가까우면 대시가 장치의 몸까지 가서 묶이므로, 제자리에서 뛰어 덩굴을 보낸다
        run.input.moveX = 0;
        if (grounded) run.input.pressed.jump = run.input.held.jump = true;
      } else if (vine && t - lastDash > DEFAULTS.dash.cooldownSeconds) {
        // 덩굴이 1.5m 안에 오면 대시로 지나간다
        run.input.pressed.dash = true;
        lastDash = t;
      }
      run.step();
      if (run.x >= cutter.x) {
        reached = true;
        break;
      }
    }
    expect(reached).toBe(true);
    expect(run.events).not.toContain('boulder-hit');
    expect(run.events).not.toContain('vine-bind');
    expect(run.sim.state.launchersDown).toHaveLength(2);
    expect(run.events).not.toContain('trap-caught');
    expect(run.events).not.toContain('rock-hit');
    expect(run.count('rock-fall')).toBe(2);
    expect(run.count('launcher-shot')).toBeGreaterThan(0);
  });
});

describe('#3의 덩굴 벽', () => {
  const wall = byId(GI_SECTION.vineWalls, 'scene-3-wall');
  const face = wall.x - wall.width / 2;
  /** 다리 위, 벽 앞 2.4m */
  const start = { x: face - 2.4, y: m(669) };

  it('다리 오른쪽 끝의 장면 전환 선(1242) 앞, 토리 앞에 그린 검은 둔덕이 솟기 시작하는 자리에 서 있고, 대시 점프로 넘지 못할 만큼 높다', () => {
    expect(wall.x).toBeGreaterThan(m(766));
    expect(wall.x + wall.width / 2).toBeLessThan(m(1242));
    expect(wall.height).toBeGreaterThanOrEqual(4);
    expect(wall.health).toBe(4);
    expect(sceneAt(GI_SECTION, { x: wall.x, y: wall.y - 0.5 })?.number).toBe(3);
  });

  it('열기 전에는 걸어서도, 대시와 대시 점프로도 지나가지 못한다', () => {
    for (const how of ['walk', 'dash', 'dashJump'] as const) {
      const run = Run.on(GI_SECTION, start);
      run.wait(0.2);
      let farthest = -Infinity;
      run.input.moveX = 1;
      for (let i = 0; i < Math.round(4 / FIXED_DT); i += 1) {
        const beat = i % 60;
        if (how !== 'walk' && beat === 0) run.input.pressed.dash = true;
        if (how === 'dashJump' && beat === 3) run.input.pressed.jump = true;
        run.input.held.jump = how === 'dashJump' && beat >= 3 && beat < 30;
        run.step();
        farthest = Math.max(farthest, run.x);
      }
      expect({ how, past: farthest > wall.x }).toEqual({ how, past: false });
      expect(run.sim.breakables.walls[0].closed).toBe(true);
    }
  });

  it('꼬리로 세 번 쳐도 닫혀 있고, 네 번째에 열려 지나갈 수 있으며, 연 것이 상태(wallsOpened)에 적힌다', () => {
    const run = Run.on(GI_SECTION, start);
    const target = run.sim.breakables.walls[0];
    run.input.moveX = 1;
    expect(run.until(3, () => run.x >= face - 0.8)).toBe(true);
    run.input.moveX = 0;
    for (let i = 0; i < Math.round(10 / FIXED_DT) && target.closed; i += 1) {
      run.input.pressed.attack = i % 15 === 0;
      run.step();
      if (run.count('gate-hit') === 3) expect(target.closed).toBe(true);
    }
    expect(run.count('gate-hit')).toBe(4);
    expect(run.count('gate-break')).toBe(1);
    expect(run.sim.state.wallsOpened).toEqual([wall.id]);
    run.input.moveX = 1;
    expect(run.until(3, () => run.x > wall.x + 1)).toBe(true);
  });

  it('#2에서 저장한 뒤에 연 벽은 회귀하면 다시 닫히고, 다시 만든 방에도 닫힌 채로 있다', () => {
    const run = Run.scene(3);
    run.sim.enterRoom(GI_SECTION, { x: start.x, y: start.y - 0.5 });
    run.input.moveX = 1;
    expect(run.until(3, () => run.x >= face - 0.8)).toBe(true);
    run.input.moveX = 0;
    for (let i = 0; i < Math.round(10 / FIXED_DT) && run.sim.state.wallsOpened.length === 0; i += 1) {
      run.input.pressed.attack = i % 15 === 0;
      run.step();
    }
    expect(run.sim.state.wallsOpened).toEqual([wall.id]);
    expect(run.sim.cutTail()).toBe(true);
    run.wait(DEFAULTS.cut.rewindSeconds + 0.2);
    expect(run.sim.rewinding).toBe(false);
    expect(run.sim.state.wallsOpened).toEqual([]);
    expect(run.sim.breakables.walls.filter(({ data }) => data.id === wall.id).map(({ closed }) => closed)).toEqual([true]);
  });
});

describe('#1의 나무상자', () => {
  const crates = GI_SECTION.crates ?? [];
  const floor = m(1813);

  it('마을 첫 그림의 평지에 둘이 있고, 길을 막지 않는다', () => {
    expect(crates.map(({ x }) => x)).toEqual([m(-6900), m(-6640)]);
    for (const crate of crates) {
      expect(crate.y).toBeCloseTo(floor, 6);
      expect(sceneAt(GI_SECTION, { x: crate.x, y: crate.y - 0.5 })?.number).toBe(1);
    }
    const run = Run.on(GI_SECTION, { x: crates[0].x - 1.5, y: floor });
    run.wait(0.2);
    run.input.moveX = 1;
    // 두 상자를 지나 걷는 데 걸리는 시간은 평지를 그만큼 걷는 시간과 같다
    expect(run.until(3, () => run.x > crates[1].x + 1.5)).toBe(true);
  });

  it('꼬리로 치면 그 상자만 부서져 사라지고, 다시 쳐도 한 번만 부서진다', () => {
    const [crate] = crates;
    const run = Run.on(GI_SECTION, { x: crate.x - 0.6, y: floor });
    run.wait(0.3);
    for (let i = 0; i < Math.round(2 / FIXED_DT); i += 1) {
      run.input.pressed.attack = i % 15 === 0;
      run.step();
    }
    const [first, other] = run.sim.breakables.crates;
    expect([first.broken, other.broken]).toEqual([true, false]);
    expect(run.count('crate-break')).toBe(1);
  });

  // 꼬리 공격은 코끝에서 약 0.1m 앞까지만 닿는다(상자 중심이 토리 중심에서 1.13m 안). 처음 공격을 해 보는 자리라 상자만 넉넉하게 맞는다
  const swingAt = (away: number, config: GameConfig = cloneConfig(DEFAULTS)): boolean => {
    const run = Run.on(GI_SECTION, { x: crates[0].x - away, y: floor }, {}, config);
    run.wait(0.3);
    run.input.pressed.attack = true;
    run.wait(1);
    return run.sim.breakables.crates[0].broken;
  };

  it('상자에서 반 걸음 떨어져 서서 쳐도 부서지고(breakable.crateReach), 한 걸음 넘게 떨어지면 닿지 않는다', () => {
    expect(DEFAULTS.breakable.crateReach).toBeGreaterThanOrEqual(0.3);
    expect(swingAt(1.45)).toBe(true);
    expect(swingAt(1.13 + DEFAULTS.breakable.crateReach + 0.3)).toBe(false);
    const exact = cloneConfig(DEFAULTS);
    exact.breakable.crateReach = 0;
    expect(swingAt(1.45, exact)).toBe(false);
    expect(swingAt(1.05, exact)).toBe(true);
  });
});
