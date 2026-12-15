import { beforeAll, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';

beforeAll(() => initPhysics());

// 배포하기 전에 GitHub가 보는 테스트는 이것 하나다(.github/workflows/deploy.yml). 나머지 테스트는 배포를 막지 않는다(2026-12-15).
// 맵 데이터를 잘못 적어 게임이 아예 켜지지 않는 것만 막는다. 맵을 바꿔도 깨지지 않게 자리나 숫자는 보지 않는다.
it('어느 장면에서 시작해도 게임이 켜지고, 오른쪽으로 2초 걸어도 멈추지 않는다', () => {
  const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B');
  const input = createInputState();
  for (const { number } of GI_SECTION.scenes ?? []) {
    expect(sim.skipToScene(number), `장면 ${number}`).toBe(true);
    input.moveX = 1;
    for (let i = 0; i < 120; i += 1) sim.step(input);
    const { x, y } = sim.tori.position;
    expect(Number.isFinite(x) && Number.isFinite(y), `장면 ${number}의 토리 자리`).toBe(true);
  }
});
