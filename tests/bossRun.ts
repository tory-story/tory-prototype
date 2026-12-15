import { expect } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { weaponStats } from '../src/config/weapons';
import { GI_SECTION } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';
import type { FoeHitRules } from '../src/sim/opponent';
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
  lights: DEFAULTS.tail.sections - 1,
};

/**
 * 정해 둔 입력이 들 무기. 보스의 패턴에 맞는 무기(무기 상성)를 집었으면 그것을, 매달린 보스에는 표창을, 그 밖에는 독니, 표창, 불 차례로
 * 집은 것 가운데 앞의 것을 든다. 불은 가시덤불 갑옷을 벗길 때가 아니면 가장 느리게 깎는다. collected는 보스전에서 바닥에서 집은 무기다.
 */
export function wantWeapon(run: Duelist, collected: readonly string[]): string | null {
  const weak = run.foe.weakness;
  const match = weak === 'fire' ? 'heavy' : weak === 'fang' ? 'hidden' : weak === 'star' ? 'cutter' : null;
  if (match && collected.includes(match)) return match;
  return ['hidden', 'cutter', 'heavy'].find((kind) => collected.includes(kind)) ?? null;
}

/** 싸움이 시작되며 떨어진 무기가 바닥에 놓이면 걸어가 모두 집는다 */
export function collect(run: Duelist): Duelist {
  run.seconds(DEFAULTS.weapon.dropSeconds + FIXED_DT * 2);
  run.input.moveX = 1;
  run.until(() => run.sim.droppingWeapons.length === 0, 3);
  run.input.moveX = 0;
  return run;
}

/** 보스의 대사를 닫고 싸움이 시작될 때까지 돌린다 */
export function fighting(run: Duelist): Duelist {
  run.seconds(FIXED_DT);
  run.closeLines();
  run.until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
  expect(run.duel.phase).toBe('fighting');
  return run;
}

/** 가까이에서 쓰는 공격과 뛰는 공격을 끈다. 멀리서 쓰는 공격 하나만 볼 때 쓴다 */
export const FAR_ONLY = { 'bossClaw.weight': 0, 'bossSpin.weight': 0, 'bossHop.weight': 0, 'bossPounce.weight': 0 };

/** 결투장 바닥에서 잰 높이(m). 위가 양수다. */
export const above = (y: number): number => BOSS.floorY - y;

/**
 * 발판의 안쪽 끝에서 이만큼(m) 발판 밑 쪽의 바닥에 서서, 제자리에서 뛰어 디딤판에 내려서고 다시 뛰어 발판에 오른다.
 * 2026-12-14까지는 발판의 안쪽 끝에서 2.7m 떨어진 바닥에서 대시 점프로 올랐다. 대시 점프를 1.5m로 낮춘 뒤로는(10절 8단계) 닿지 않는다.
 */
const UNDER = 0.3;

/** 보스가 1페이즈에 공격하지 않고 거리만 재게 하고 결투장의 장치도 끄는 설정. 튜닝 패널의 범위를 넘지만 테스트에서는 그대로 쓴다. */
export const QUIET = { 'boss.measureMinSeconds': 600, 'boss.measureMaxSeconds': 600, 'bossStage.enabled': false };
/** 토리가 3.5m 안에 들어오면 물러나고, 벽에 몰리면 뛰어넘어 빠져나오는 옛 움직임. 2026-12-16부터 게임에서는 꺼 두었다(boss.keepAwayGap이 0) */
export const KEEP_AWAY = { 'boss.keepAwayGap': 3.5, 'boss.prowlSpeed': 0 };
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
  run.closeLines();
  run.until(() => run.foe.phase === 'hang', DEFAULTS.boss2.tauntSeconds + DEFAULTS.boss2.climbSeconds + 1);
  expect(run.foe.phase).toBe('hang');
  return run;
}

/** 매달린 보스의 줄을 끊어 떨어뜨린다. 표창은 한 번에 ropeHits의 절반을 끊는다 */
export function cutRope(run: Duelist, rules: FoeHitRules = weaponStats(DEFAULTS, 'cutter')): Duelist {
  for (let i = 0; i < 20 && run.foe.phase === 'hang'; i += 1) run.foe.hurt(10, 0, run.center.x, rules);
  expect(run.foe.phase).toBe('plunge');
  return run;
}

/** 토리가 i번째 위쪽 발판(0 왼쪽, 1 오른쪽) 위에 서 있는지 */
export function onPerch(run: Duelist, i: number): boolean {
  const { box } = run.duel.perches[i];
  const { x, y } = run.center;
  return run.sim.tori.grounded && y < box.top && x > box.left - 0.3 && x < box.right + 0.3;
}

/** 토리가 i번째 디딤판 위에 서 있는지 */
export function onStep(run: Duelist, i: number): boolean {
  const step = run.duel.steps[i];
  if (!step) return false;
  const { box } = step;
  const { x, y } = run.center;
  return run.sim.tori.grounded && y < box.top && y > box.top - 1 && x > box.left - 0.3 && x < box.right + 0.3;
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
 * i번째 위쪽 발판에 바닥에서 디딤판을 거쳐 보통 점프 두 번으로 올라, 바깥 끝에서 back(m) 안쪽에 바깥을 보고 선다.
 * 발판의 안쪽 끝에서 UNDER만큼 발판 밑에 서서 제자리에서 뛴다.
 */
export function mount(run: Duelist, i: number, back = 0.3): Duelist {
  const { box } = run.duel.perches[i];
  const inward = i === 0 ? 1 : -1;
  const [outer, inner] = i === 0 ? [box.left, box.right] : [box.right, box.left];
  walkTo(run, inner - inward * UNDER);
  run.seconds(0.2);
  for (const landed of [() => onStep(run, i), () => onPerch(run, i)]) {
    let step = 0;
    run.until(() => {
      if (step === 0) run.input.pressed.jump = true;
      step += 1;
      return step > 5 && run.sim.tori.grounded;
    }, 2);
    expect(landed()).toBe(true);
    run.seconds(0.1);
  }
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
/** 발판에서 바위 조각을 비켜 서는 거리(m). 조각과 몸통의 반폭을 더한 0.55보다 조금 크다 */
const ROCK_CLEAR = 0.72;

/**
 * 보스전을 끝까지 치르는 정해 둔 입력. run.seconds의 스텝마다 부른다.
 * 1페이즈: 덩굴은 가까이 오면 꼬리로 끊고, 덫 예고가 발밑에 뜨면 그 자리를 벗어나고, 나머지는 보스를 쫓아 벽에 몰고 친다.
 * 2페이즈: 보스가 매달린 쪽 발판 밑에서 제자리에서 두 번 뛰어 디딤판을 거쳐 발판에 오르고, 바깥 끝에서 보스를 쳐 줄을 끊고,
 * 보스가 떨어지면 발판 끝에서 내려서 굳은 보스를 친다. 떨어질 바위 조각이 몸에 걸치면 비킨다. 대사가 뜨면 E로 닫는다.
 */
export function pilot(run: Duelist): (time: number) => void {
  let lastAttack = -1;
  let dodge = 0;
  let jumpAt = -1;
  // 발판에서 바위 조각을 비키는 쪽. 한 번 정하면 그 조각이 떨어질 때까지 바꾸지 않는다. 자리마다 다시 정하던 때는 바깥쪽 끝 가까이에서
  // 안쪽과 바깥쪽을 번갈아 눌러 제자리에 서 있다가 맞았다(2026-12-15)
  let flee: { at: number; dir: number } | null = null;
  return (time) => {
    const { input } = run;
    input.moveX = 0;
    if (run.sim.dialogue) {
      if (Math.round(time / FIXED_DT) % 20 === 0) input.pressed.nextLine = true;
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
      // 무기 상성(config/opponents.ts의 MatchConfig): 패턴에 맞는 무기를 들었으면 다가가 친다. 불은 가시덤불이 찌르지 않는 거리에서 뿜고,
      // 독니는 붙어서 문다. 맞는 무기가 없으면 가시덤불 갑옷에 닿지 않게 물러서서 넘긴다
      const weak = foe.weakness;
      const held = run.sim.state.weapon;
      const matched = (weak === 'fire' && held === 'heavy') || (weak === 'fang' && held === 'hidden');
      if (matched) {
        const stop = weak === 'fire' ? 0.7 : 0.1;
        input.moveX = gap > stop ? toward : 0;
        if (gap < (weak === 'fire' ? 1.1 : 0.3) || nearestVine(run) < 0.9) swing();
        return;
      }
      if (foe.thorny && gap < 0.8) {
        input.moveX = gap < 0.6 ? -toward : 0;
        if (nearestVine(run) < 0.9) swing();
        return;
      }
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
      // 제자리에서 뛰고 내려설 때까지 기다린다
      const step = Math.round((time - jumpAt) / FIXED_DT);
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
      // 발판의 바깥 끝에 서서 매달린 보스를 친다. 바위 조각이 오면 조각과 바깥 끝 사이에 설 자리가 있을 때만 바깥쪽으로, 아니면 안쪽으로
      // ROCK_CLEAR만큼 비켜서 기다린다. 더 멀리 가면 발판에서 떨어져 다시 올라오느라 줄을 칠 틈이 없다
      const dx = outer + inward * 0.25 - x;
      if (threat === undefined) flee = null;
      else if (flee?.at !== threat) flee = { at: threat, dir: (outer - threat) * -inward > ROCK_CLEAR ? -inward : inward };
      const away = flee ? flee.at + flee.dir * ROCK_CLEAR - x : dx;
      input.moveX = Math.abs(away) > 0.12 ? Math.sign(away) : 0;
      if (threat === undefined && foe.phase === 'hang' && Math.abs(dx) < 0.3) swing();
      return;
    }
    if (threat !== undefined && grounded) {
      input.moveX = Math.sign(x - threat) || 1;
      return;
    }
    const takeoff = inner - inward * UNDER;
    if (on(1 - i) || !grounded || Math.abs(takeoff - x) > 0.15) {
      // 건너편 발판 위면 가운데 쪽으로 걸어 내려서고, 바닥이나 디딤판이면 뛸 자리로 간다
      input.moveX = on(1 - i) ? -inward : Math.sign(takeoff - x);
      return;
    }
    // 바닥에서 뛰면 디딤판에, 디딤판에서 뛰면 발판에 내려선다
    input.pressed.jump = true;
    jumpAt = time;
  };
}
