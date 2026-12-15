import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import type { WeaponId } from '../src/config/weapons';
import { clearGroup } from './foeBot';

beforeAll(() => initPhysics());

/**
 * 회귀한 뒤 길에서 꼬리 게이지가 얼마나 차는지 잰다(PLAN 6.2, 2026-12-15). 처음 값은 "회귀 뒤 #3에서 #7까지의 상자와 몬스터를
 * 거의 다 치면 한 번 찬다"로 잡았다. 빈 게이지로 #3의 나무상자 더미를 열고, 큰 방 아래층과 고리(#4), 등이 달린 방(#5), 위층 왼쪽 방(#7)의
 * 몬스터 무리를 보통 실력 흉내(tests/foeBot.ts)로 쓰러뜨린 뒤, 영혼 빛이 다 닿을 때까지 기다려 게이지를 읽는다.
 * #8의 첫 전투는 맞힐 때마다 tailGauge.firstFight만큼 차고, 맨꼬리로 이기는 데 6타쯤 든다(config/defaults.ts의 tailGauge 주석).
 */
const FULL = DEFAULTS.tail.sections;
const m = (px: number): number => px / 150;
/** 첫 회귀 뒤에 #2의 입구에서 저장한 상태. 게이지는 비었다 */
const AFTER_CUT: Partial<GameState> = { rewinds: 1, lights: FULL - 1, gauge: 0, checkpoints: [2] };
/** 몬스터 무리. tests/guards.test.ts의 GROUPS와 같은 자리다 */
const GROUPS = [
  { name: '큰 방 아래층(#4)', ids: ['scene-4-guard-first'], at: { x: m(1400), y: m(719) - 0.5 }, ground: [m(1342), m(2460)] as const },
  { name: '큰 방 고리(#4)', ids: ['scene-4-guard-1', 'scene-4-guard-2', 'scene-4-guard-3'], at: { x: m(4020), y: m(-1470) - 0.5 }, ground: [m(3940), m(5080)] as const },
  { name: '등이 달린 방(#5)', ids: ['scene-5-guard'], at: { x: m(5760), y: m(206) - 0.5 }, ground: [m(5686), m(6926)] as const },
  { name: '위층 왼쪽 방(#7)', ids: ['scene-7-guard', 'scene-7-guard-2'], at: { x: m(6640), y: m(-2590) - 0.5 }, ground: [m(4835), m(6672)] as const },
];
const PILE = GI_SECTION.vineWalls?.find(({ id }) => id === 'scene-3-wall');
const WEAPONS: readonly (WeaponId | null)[] = [null, 'hidden', 'heavy', 'cutter'];

/** 영혼 빛이 다 닿을 때까지 가만히 둔다 */
function settle(sim: Simulation): void {
  const input = createInputState();
  for (let i = 0; i < Math.round(2 / FIXED_DT) && sim.souls.length > 0; i += 1) sim.step(input);
}

/** #3의 나무상자 더미를 왼쪽에서 쳐서 연다. 찬 게이지를 준다 */
function pile(weapon: WeaponId | null): number {
  if (!PILE) throw new Error('#3의 나무상자 더미가 방 데이터에 없다');
  const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', { ...AFTER_CUT, weapon });
  // 더미에 막히면 몸통 중심이 앞면에서 0.71m 앞에 선다(tests/giSection.test.ts의 openWall)
  const face = PILE.x - PILE.width / 2;
  sim.enterRoom(GI_SECTION, { x: face - 1.5, y: PILE.y - 0.5 });
  const input = createInputState();
  for (let i = 0; i < Math.round(15 / FIXED_DT) && !sim.state.wallsOpened.includes(PILE.id); i += 1) {
    input.pressed = createInputState().pressed;
    const near = face - sim.tori.position.x < 0.8;
    input.moveX = near ? 0 : 1;
    input.pressed.attack = near && i % 15 === 0;
    sim.step(input);
  }
  expect(sim.state.wallsOpened).toContain(PILE.id);
  settle(sim);
  return sim.state.gauge;
}

/** 몬스터 무리 하나를 쓰러뜨린다. 찬 게이지를 준다 */
function group({ ids, at, ground }: (typeof GROUPS)[number], weapon: WeaponId | null): number {
  const sim = new Simulation(cloneConfig(DEFAULTS), GI_SECTION, 'B', { ...AFTER_CUT, weapon });
  sim.enterRoom(GI_SECTION, at);
  const result = clearGroup(sim, ids, { ground });
  expect(result.seconds).toBeLessThan(30);
  settle(sim);
  return sim.state.gauge;
}

describe('회귀 뒤 길에서 차는 꼬리 게이지', () => {
  it('#3에서 #7까지 상자 더미와 몬스터를 다 치면 맨꼬리와 무기 셋 모두 게이지 한 번(1)을 조금 넘게 모은다', () => {
    const rows: string[] = [];
    for (const weapon of WEAPONS) {
      const parts = [{ name: '나무상자 더미(#3)', gauge: pile(weapon) }, ...GROUPS.map((each) => ({ name: each.name, gauge: group(each, weapon) }))];
      const total = parts.reduce((sum, part) => sum + part.gauge, 0);
      rows.push(`${weapon ?? '맨꼬리'}: ${parts.map((part) => `${part.name} ${part.gauge.toFixed(2)}`).join(', ')}, 합 ${total.toFixed(2)}`);
      // 거의 다(85% 안팎) 치면 한 번 차고, 다 쳐도 두 번 넘게 차지는 않는다. 큰 방 아래층에 돌진 하나를 더해(2026-12-15) 두 타만큼 늘었다
      expect(total, `${weapon}`).toBeGreaterThan(1.0);
      expect(total, `${weapon}`).toBeLessThan(1.65);
    }
    console.log(rows.join('\n'));
  });
});
