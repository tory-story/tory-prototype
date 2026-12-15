import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_BRIDGE_GAP, GI_SECTION } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { SimEvent } from '../src/sim/simulation';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';

// #3의 끊긴 다리(2026-12-15 개발 담당, 새 계획 6.1과 8.2의 #3). 끊긴 자리는 폭 4m(600px)이고, 보통 점프로는 넘지 못하며 #2에서 익힌
// 대시 점프(점프에 대시를 붙인 것)로 넘는다. 빠지면 남은 다리가 무너지는 장면 뒤에 꼬리 게이지가 차 있으면 불빛 하나를 써서 다리 앞에 다시 서고, 덜 찼으면 탈락한다.

beforeAll(async () => {
  await initPhysics();
});

const m = (px: number): number => px / 150;
const LEFT = m(GI_BRIDGE_GAP.left);
const RIGHT = m(GI_BRIDGE_GAP.right);
const DECK = m(GI_BRIDGE_GAP.deck);
const PIT = (GI_SECTION.pits ?? []).find(({ id }) => id === 'scene-3-bridge-gap')!;
/** 다리 앞에서 오른쪽으로 걸어 끊긴 자리에 이른다. 경비 몬스터와 덫은 없다 */
const BRIDGE: RoomData = { ...GI_SECTION, guards: [], traps: [], boulders: [], spawn: { x: LEFT - 6, y: DECK - 0.6 } };

/** bridge.keepGauge를 켠 설정(2026-12-15 밤 연출 담당이 기본값을 껐다) */
const keeping = (): GameConfig => {
  const config = cloneConfig(DEFAULTS);
  config.bridge.keepGauge = true;
  return config;
};

class Run {
  readonly sim: Simulation;
  readonly input = createInputState();
  readonly events: SimEvent[] = [];

  constructor(initial: Partial<GameState> = {}, config = cloneConfig(DEFAULTS)) {
    this.sim = new Simulation(config, BRIDGE, 'B', { checkpoints: [2], ...initial });
    this.wait(1);
  }

  get x(): number {
    return this.sim.tori.position.x;
  }

  step(): void {
    this.sim.step(this.input);
    this.events.push(...this.sim.drainEvents());
  }

  wait(seconds: number): void {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) this.step();
  }

  until(seconds: number, done: () => boolean): boolean {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
      this.step();
      if (done()) return true;
    }
    return false;
  }

  /** 오른쪽으로 걸어 x가 at을 넘으면 first를 누르고, after 스텝 뒤에 second를 누른다(없으면 하나만, 0이면 함께). 점프는 꾹 누른다 */
  leap(at: number, first: 'jump' | 'dash', second: 'jump' | 'dash' | null, after = 4): void {
    this.input.moveX = 1;
    this.until(10, () => this.x >= at);
    this.input.held.jump = true;
    this.input.pressed[first] = true;
    if (second && after === 0) this.input.pressed[second] = true;
    this.step();
    if (second && after > 0) {
      this.wait((after - 1) * FIXED_DT);
      this.input.pressed[second] = true;
      this.step();
    }
  }

  /** 끊긴 자리 너머에 내려섰는지, 빠졌는지 */
  outcome(): 'across' | 'fell' | 'short' {
    for (let i = 0; i < 300; i += 1) {
      this.step();
      if (this.sim.bridgeFall.active) return 'fell';
      if (this.sim.tori.grounded && this.x > RIGHT) return 'across';
    }
    return 'short';
  }
}

describe('#3 끊긴 다리: 대시 점프로 넘는다', () => {
  it('끊긴 자리는 다리 그림의 왼쪽 끝에서 1100~1700px, 폭 600px이다(그림을 그리는 팀원에게 전하는 숫자)', () => {
    const picture = GI_SECTION.backdrops!.find(({ file }) => file === 'gi-hall-1')!;
    expect(Math.round((LEFT - picture.x) * 150)).toBe(1100);
    expect(Math.round((RIGHT - picture.x) * 150)).toBe(1700);
    expect(PIT.x).toBeCloseTo(LEFT, 6);
    expect(PIT.width).toBeCloseTo(RIGHT - LEFT, 6);
  });

  it('보통 점프는 다리 끝 어디에서 뛰어도 넘지 못한다', () => {
    for (let d = -0.4; d <= 1.2 + 1e-9; d += 0.2) {
      const run = new Run();
      run.leap(LEFT - d, 'jump', null);
      expect(run.outcome(), `끝에서 ${d.toFixed(1)}m 앞`).toBe('fell');
    }
  });

  it('점프에 대시를 붙이면 끝의 0.9m 앞부터 끝을 0.6m 지난 자리까지 어디서 뛰어도 넘는다(걸어서 0.4초)', () => {
    const { maxSpeed } = DEFAULTS.move;
    // 함께 누르거나, 뛰고 0.5초 안의 어느 때에 대시를 눌러도 된다. 끝을 지난 자리는 떨어진 직후의 점프(코요테 시간)다
    for (const after of [0, 6, 18, 30]) {
      for (let d = -0.6; d <= 0.9 + 1e-9; d += 0.3) {
        const run = new Run();
        run.leap(LEFT - d, 'jump', 'dash', after);
        expect(run.outcome(), `끝에서 ${d.toFixed(1)}m 앞, ${after}스텝 뒤 대시`).toBe('across');
      }
    }
    expect((0.9 + 0.6) / maxSpeed).toBeGreaterThan(0.4);
  });

  it('대시를 먼저 누르고 0.1초 뒤에 뛰어도 끝의 0.2~1.2m 앞에서는 넘는다', () => {
    for (let d = 0.2; d <= 1.2 + 1e-9; d += 0.2) {
      const run = new Run();
      run.leap(LEFT - d, 'dash', 'jump', 6);
      expect(run.outcome(), `끝에서 ${d.toFixed(1)}m 앞`).toBe('across');
    }
  });
});

describe('#3 끊긴 다리: 빠지면 무너지고 회귀하거나 탈락한다', () => {
  const fall = (run: Run): void => {
    run.input.moveX = 1;
    expect(run.until(10, () => run.sim.bridgeFall.active)).toBe(true);
    run.input.moveX = 0;
  };

  it('꼬리 게이지가 차 있으면 장면 뒤에 불빛 하나를 쓰고 다리 앞에 다시 선다. bridge.keepGauge를 켜면 게이지는 찬 채로 남는다', () => {
    const run = new Run({}, keeping());
    const lights = run.sim.state.lights;
    const rewinds = run.sim.state.rewinds;
    fall(run);
    expect(run.events).toContain('bridge-fall');
    // 장면 동안에는 조작이 막히고 화면이 끝에서 검게 닫힌다
    run.wait(DEFAULTS.bridge.sceneSeconds - 0.1);
    expect(run.sim.bridgeFall.active).toBe(true);
    expect(run.sim.blackout.darkness).toBeGreaterThan(0.5);
    expect(run.until(DEFAULTS.cut.rewindSeconds + 1, () => run.events.includes('rewind'))).toBe(true);
    expect(run.events).toContain('cut');
    expect(run.sim.state.lights).toBe(lights - 1);
    expect(run.sim.state.gauge).toBe(1);
    expect(run.sim.state.rewinds).toBe(rewinds + 1);
    expect(run.sim.eliminated).toBe(false);
    const { back } = PIT.collapse!;
    expect(Math.abs(run.x - back.x)).toBeLessThan(0.5);
    expect(run.x).toBeLessThan(LEFT - 3);
    run.wait(3);
    expect(run.sim.tori.grounded).toBe(true);
    expect(run.sim.waking).toBe(false);
  });

  it('이어서 빠져도 켜진 불빛을 다 쓸 때까지 다리 앞에서 다시 하고, 다 쓴 뒤에 빠지면 탈락한다(bridge.keepGauge를 켰을 때)', () => {
    const run = new Run({}, keeping());
    const full = run.sim.state.lights;
    for (let left = full - 1; left >= 0; left -= 1) {
      fall(run);
      run.events.length = 0;
      expect(run.until(DEFAULTS.bridge.sceneSeconds + DEFAULTS.cut.rewindSeconds + 1, () => run.events.includes('rewind'))).toBe(true);
      expect(run.sim.state.lights).toBe(left);
      // 마지막 불빛을 쓰면 다음 회귀가 없으므로 게이지도 빈다
      expect(run.sim.state.gauge).toBe(left > 0 ? 1 : 0);
      expect(run.sim.eliminated).toBe(false);
      run.wait(3);
    }
    fall(run);
    run.wait(DEFAULTS.bridge.sceneSeconds + 0.2);
    expect(run.sim.eliminatedOn).toBe('road');
  });

  it('bridge.keepGauge를 끄면 회귀하며 게이지가 빈다', () => {
    const config = cloneConfig(DEFAULTS);
    config.bridge.keepGauge = false;
    const run = new Run({}, config);
    fall(run);
    expect(run.until(DEFAULTS.bridge.sceneSeconds + DEFAULTS.cut.rewindSeconds + 1, () => run.events.includes('rewind'))).toBe(true);
    expect(run.sim.state.gauge).toBe(0);
  });

  it('꼬리 게이지가 덜 찼으면 장면 뒤에 탈락해 빠른 엔딩으로 간다', () => {
    const run = new Run({ gauge: 0.5 });
    fall(run);
    run.wait(DEFAULTS.bridge.sceneSeconds + 0.2);
    expect(run.sim.eliminatedOn).toBe('road');
    expect(run.events).not.toContain('cut');
    expect(run.sim.blackout.darkness).toBe(1);
  });

  it('켜진 불빛이 없으면 게이지가 차 있어도 탈락한다', () => {
    const run = new Run({ lights: 0 });
    fall(run);
    run.wait(DEFAULTS.bridge.sceneSeconds + 0.2);
    expect(run.sim.eliminatedOn).toBe('road');
  });

  it('그리기 쪽이 영상을 트는 동안(held)에는 장면이 끝나지 않는다', () => {
    const run = new Run();
    fall(run);
    run.sim.bridgeFall.held = true;
    run.wait(DEFAULTS.bridge.sceneSeconds + 2);
    expect(run.sim.bridgeFall.active).toBe(true);
    run.sim.bridgeFall.held = false;
    run.wait(0.1);
    expect(run.sim.bridgeFall.active).toBe(false);
  });

  it('bridge.rewindOnFall을 끄면 보통 구덩이처럼 마지막으로 디딘 자리로 돌아간다', () => {
    const config = cloneConfig(DEFAULTS);
    config.bridge.rewindOnFall = false;
    const run = new Run({}, config);
    run.input.moveX = 1;
    expect(run.until(10, () => run.events.includes('pit-fall'))).toBe(true);
    expect(run.sim.bridgeFall.active).toBe(false);
    expect(run.x).toBeLessThan(LEFT);
  });
});
