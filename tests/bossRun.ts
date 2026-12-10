import { expect } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { GI_SECTION } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import type { GameState } from '../src/state/gameState';
import type { Duelist } from './duelist';

/** #10의 보스전 2페이즈 테스트(tests/boss2.test.ts)가 함께 쓰는 방, 상태, 정해 둔 입력 */

export const BOSS = GI_SECTION.duels.find(({ id }) => id === 'scene-10-boss')!;
const TORSO_HALF = DEFAULTS.torso.length / 2;

/** 보스전만 남긴 기 구간. 결투장 바닥의 시작 자리 바로 오른쪽에서 시작해, 첫 스텝에 보스의 대사가 뜬다. */
export const AT_10: RoomData = { ...GI_SECTION, duels: [BOSS], spawn: { x: BOSS.startX + 0.5, y: BOSS.floorY - 0.5 } };

/** #10에 온 상태. #2, #7, #9를 지나 저장했고(대시가 열렸다), 첫 전투를 이겨 열쇠를 지녔고, 경기 진행자에게 말을 걸었다. */
export const ARRIVED: Partial<GameState> = {
  checkpoints: [2, 7, 9],
  talkedTo: ['scene-4-boss', 'scene-10-host'],
  keys: ['scene-8-key'],
  duelsWon: ['scene-8-duel'],
  rewinds: 1,
  sectionsLeft: DEFAULTS.tail.sections - 1,
};

/** 보스의 대사를 닫고 싸움이 시작될 때까지 돌린다 */
export function fighting(run: Duelist): Duelist {
  run.seconds(FIXED_DT);
  run.pressE();
  run.until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
  expect(run.duel.phase).toBe('fighting');
  return run;
}

/** 결투장 바닥에서 잰 높이(m). 위가 양수다. */
export const above = (y: number): number => BOSS.floorY - y;

/** 발판의 안쪽 끝에서 이만큼(m) 떨어진 바닥에서 대시 점프를 뛴다. 1.6~4m 떨어진 자리에서 뛰면 발판 위에 내려선다(2026-12-09 화면 없이 잼). */
const TAKEOFF = 2.7;

/** 보스가 1페이즈에 공격하지 않고 거리만 재게 하는 설정. 튜닝 패널의 범위를 넘지만 테스트에서는 그대로 쓴다. */
export const QUIET = { 'boss.measureMinSeconds': 600, 'boss.measureMaxSeconds': 600 };
/** 매달린 보스가 바위 조각을 떨어뜨리지 않게 하는 설정 */
export const NO_ROCKS = { 'boss2.dropWaitSeconds': 600 };

/** 보스의 체력을 넘어가는 체력까지 깎아 2페이즈로 넘기고, 넘어갈 때의 대사가 뜰 때까지 돌린다 */
export function rallied(run: Duelist): Duelist {
  for (let i = 0; i < 60 && !run.foe.second; i += 1) run.foe.hurt(50, 0, run.center.x);
  expect(run.foe.second).toBe(true);
  run.until(() => run.sim.dialogue !== null, 0.5);
  return run;
}

/** 2페이즈로 넘겨 대사를 닫고, 보스가 올라가 매달릴 때까지 돌린다. 보스는 토리에게서 먼 쪽 자리에 매달린다. */
export function hanging(run: Duelist): Duelist {
  rallied(run);
  if (run.sim.dialogue) run.pressE();
  run.until(() => run.foe.phase === 'hang', DEFAULTS.boss2.tauntSeconds + DEFAULTS.boss2.climbSeconds + 1);
  expect(run.foe.phase).toBe('hang');
  return run;
}

/** 토리가 i번째 위쪽 발판(0 왼쪽, 1 오른쪽) 위에 서 있는지 */
export function onPerch(run: Duelist, i: number): boolean {
  const { box } = run.duel.perches[i];
  const { x, y } = run.center;
  return run.sim.tori.grounded && y < box.top && x > box.left - 0.3 && x < box.right + 0.3;
}

/** 몸통 중심을 x까지 걸어서 옮긴다(최대 seconds) */
export function walkTo(run: Duelist, x: number, seconds = 8): Duelist {
  run.until(() => {
    const dx = x - run.center.x;
    run.input.moveX = Math.abs(dx) > 0.06 ? Math.sign(dx) : 0;
    return run.input.moveX === 0;
  }, seconds);
  run.input.moveX = 0;
  return run;
}

/**
 * i번째 위쪽 발판에 바닥에서 대시 점프로 올라, 바깥 끝에서 back(m) 안쪽에 바깥을 보고 선다.
 * 대시를 누른 다음 스텝에 점프를 누른다(같은 스텝에 눌러도, 점프를 먼저 눌러도 대시 점프가 된다, tori/motion.ts).
 */
export function mount(run: Duelist, i: number, back = 0.3): Duelist {
  const { box } = run.duel.perches[i];
  const inward = i === 0 ? 1 : -1;
  const [outer, inner] = i === 0 ? [box.left, box.right] : [box.right, box.left];
  walkTo(run, inner + inward * TAKEOFF);
  run.seconds(0.2);
  let step = 0;
  run.until(() => {
    run.input.moveX = -inward;
    if (step === 0) run.input.pressed.dash = true;
    if (step === 1) run.input.pressed.jump = true;
    step += 1;
    return step > 5 && run.sim.tori.grounded;
  }, 2);
  expect(onPerch(run, i)).toBe(true);
  walkTo(run, outer + inward * back, 3);
  // 바깥을 보게 한 걸음 디딘다
  run.input.moveX = -inward;
  run.seconds(FIXED_DT * 2);
  run.input.moveX = 0;
  run.seconds(0.3);
  expect(onPerch(run, i)).toBe(true);
  return run;
}

/** 날아오는 덩굴 가운데 토리에 가장 가까운 것의 끝에서 토리 몸통 끝까지의 거리. 없으면 무한대다. */
function nearestVine(run: Duelist): number {
  const x = run.center.x;
  return Math.min(Infinity, ...run.duel.vines.map((vine) => Math.max(0, Math.abs(vine.tipX - x) - TORSO_HALF)));
}

/** 떨어질 바위 조각이 몸 가운데에서 이만큼(m) 안이면 비킨다 */
const ROCK_NEAR = 1;

/**
 * 보스전을 끝까지 치르는 정해 둔 입력. run.seconds의 스텝마다 부른다.
 * 1페이즈: 덩굴은 가까이 오면 꼬리로 끊고, 덫 예고가 발밑에 뜨면 그 자리를 벗어나고, 나머지는 보스를 쫓아 벽에 몰고 친다.
 * 2페이즈: 보스가 매달린 쪽 발판에 가운데 바닥에서 대시 점프로 올라 바깥 끝에서 보스를 쳐 줄을 끊고,
 * 보스가 떨어지면 발판 끝에서 내려서 굳은 보스를 친다. 떨어질 바위 조각이 몸에 걸치면 비킨다. 대사가 뜨면 E로 닫는다.
 */
export function pilot(run: Duelist): (time: number) => void {
  let lastAttack = -1;
  let dodge = 0;
  let jumpAt = -1;
  let side = 0;
  return (time) => {
    const { input } = run;
    input.moveX = 0;
    if (run.sim.dialogue) {
      if (Math.round(time / FIXED_DT) % 20 === 0) input.pressed.interact = true;
      return;
    }
    if (run.duel.phase !== 'fighting') return;
    const { foe } = run;
    const { x } = run.center;
    const swing = (): void => {
      if (time - lastAttack <= 0.3) return;
      input.pressed.attack = true;
      lastAttack = time;
    };
    if (!foe.second) {
      const gap = foe.gapTo(x, TORSO_HALF);
      const toward = Math.sign(foe.x - x);
      input.moveX = toward;
      const warning = run.duel.snareWarning;
      // 덫 예고가 발밑에 뜨면 보스 반대쪽으로 비켜 선다
      if (warning && Math.abs(warning.x - x) < warning.width / 2 + 0.6) dodge = 0.5;
      if (dodge > 0) {
        dodge -= FIXED_DT;
        input.moveX = -toward;
        if (warning && warning.progress > 0.6) input.pressed.dash = true;
      }
      if (nearestVine(run) < 0.9 || (foe.cornered && gap < 0.6) || run.duel.bound) swing();
      if (foe.cornered && gap < 0.4) input.moveX = 0;
      return;
    }
    if (jumpAt >= 0) {
      // 대시 점프: 대시를 누른 다음 스텝에 점프를 누르고, 내려설 때까지 발판 쪽으로 간다
      const step = Math.round((time - jumpAt) / FIXED_DT);
      input.moveX = side;
      if (step === 1) input.pressed.jump = true;
      if ((step > 3 && run.sim.tori.grounded) || step > 90) jumpAt = -1;
      return;
    }
    const { perches } = run.duel;
    if (perches.length < 2 || foe.phase === 'taunt') return;
    const { grounded } = run.sim.tori;
    const on = (i: number): boolean => onPerch(run, i);
    const falling = run.duel.rocks.filter((rock) => rock.broken === null).map((rock) => rock.x);
    const threat = [...(run.duel.rockWarning ? [run.duel.rockWarning.x] : []), ...falling].find((at) => Math.abs(at - x) < ROCK_NEAR);
    if (foe.phase === 'grounded' || foe.phase === 'plunge') {
      // 발판 위면 보스가 떨어진 쪽 끝으로 걸어 내려서고, 바닥이면 다가가 친다
      const dx = foe.x - x;
      if (on(0) || on(1)) input.moveX = Math.sign(dx) || 1;
      else {
        input.moveX = Math.abs(dx) > 0.45 ? Math.sign(dx) : 0;
        if (foe.phase === 'grounded' && Math.abs(dx) < 0.9 && grounded) swing();
      }
      return;
    }
    const i = foe.perch < 0 ? 0 : 1;
    const { box } = perches[i];
    const inward = i === 0 ? 1 : -1;
    const [outer, inner] = i === 0 ? [box.left, box.right] : [box.right, box.left];
    if (on(i)) {
      // 발판의 바깥 끝에 서서 매달린 보스를 친다. 바위 조각이 오면 발판 안쪽으로 비킨다
      const dx = outer + inward * 0.25 - x;
      input.moveX = threat !== undefined ? inward : Math.abs(dx) > 0.12 ? Math.sign(dx) : 0;
      if (threat === undefined && foe.phase === 'hang' && Math.abs(dx) < 0.5) swing();
      return;
    }
    if (threat !== undefined && grounded) {
      input.moveX = Math.sign(x - threat) || 1;
      return;
    }
    const takeoff = inner + inward * TAKEOFF;
    if (on(1 - i) || !grounded || Math.abs(takeoff - x) > 0.15) {
      // 건너편 발판 위면 가운데 쪽으로 걸어 내려서고, 바닥이면 뛸 자리로 간다
      input.moveX = on(1 - i) ? -inward : Math.sign(takeoff - x);
      return;
    }
    side = -inward;
    input.moveX = side;
    input.pressed.dash = true;
    jumpAt = time;
  };
}
