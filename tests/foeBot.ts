import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { Guard } from '../src/sim/guards';
import { createInputState } from '../src/sim/inputState';
import type { Simulation } from '../src/sim/simulation';

/**
 * 경비 몬스터 무리를 보통 실력으로 상대하는 흉내(2026-12-15). 화면 없이 "한 무리를 15~30초에 끝내는가"를 잰다.
 * 몬스터마다 예고 하나에 대응 하나를 짝지은 대로 움직이고, 예고를 알아보는 데 reaction초가 걸린다.
 * - 날아오는 침과 달려오는 돌진: 가까워지면 뛰어넘는다.
 * - 뛰어들기의 예고: 몬스터에게서 멀어지는 쪽으로 걷는다(내린 뒤에 친다).
 * - 방패의 밀치기 예고: 밀치기가 닿지 않는 거리까지 물러난다.
 * - 그 밖에는 가장 가까운 몬스터에게 걸어가 0.25초마다 공격을 누른다. 방패의 목도리는 앞에서 쳐서 깎는다.
 */
export interface BotResult {
  /** 다 쓰러뜨리기까지(초). 못 쓰러뜨렸으면 Infinity */
  seconds: number;
  /** 몬스터의 공격에 맞은 횟수 */
  hurts: number;
  /** 맞힌 타와 튕긴 타 */
  hits: number;
  blocks: number;
}

export interface BotOptions {
  seconds?: number;
  /** 예고를 알아보는 데 걸리는 시간(초) */
  reaction?: number;
  /** 바닥 높이(m). 이보다 아래로 떨어지면 멈춘다(판에서 떨어졌다) */
  fallY?: number;
  /** 토리가 디딜 땅의 왼쪽 끝과 오른쪽 끝(m). 물러설 때 이 밖으로 걸어 나가지 않고, 몬스터 쪽으로 지나간다 */
  ground?: readonly [number, number];
  /** 맞을 때마다 부른다(무엇에 맞았는지 볼 때) */
  onHurt?: (sim: Simulation) => void;
  /** 스텝마다 부른다 */
  onStep?: (sim: Simulation) => void;
  /** 거짓이면 예고를 보지 않고 다가가 공격만 연타한다(견줄 때) */
  dodge?: boolean;
}

const ATTACK_EVERY = Math.round(0.25 / FIXED_DT);

export function clearGroup(sim: Simulation, ids: readonly string[], options: BotOptions = {}): BotResult {
  const { seconds = 60, reaction = 0.25, fallY = Infinity, ground = [-Infinity, Infinity], onHurt, onStep, dodge = true } = options;
  const input = createInputState();
  const result: BotResult = { seconds: Infinity, hurts: 0, hits: 0, blocks: 0 };
  let attackWait = 0;
  let jumpHold = 0;
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
    const alive = sim.guards.list.filter((guard) => ids.includes(guard.data.id) && guard.phase !== 'down');
    if (alive.length === 0) {
      result.seconds = i * FIXED_DT;
      break;
    }
    const at = sim.tori.position;
    if (at.y > fallY) break;
    input.pressed = createInputState().pressed;
    input.moveX = 0;
    attackWait = Math.max(0, attackWait - 1);
    jumpHold = Math.max(0, jumpHold - 1);
    input.held.jump = jumpHold > 0;
    const jump = (): void => {
      if (!sim.tori.grounded || jumpHold > 0) return;
      input.pressed.jump = true;
      input.held.jump = true;
      jumpHold = Math.round(0.3 / FIXED_DT);
    };
    const dx = (guard: Guard): number => guard.x - at.x;
    // 1. 날아오는 침
    const spit = dodge && sim.guards.spits.find((one) => (at.x - one.x) * one.direction > 0 && Math.abs(at.x - one.x) < 1.5);
    if (spit) jump();
    // 2. 달려오는 돌진
    const charge = dodge && alive.find((guard) => guard.kind === 'charger' && guard.phase === 'attack' && dx(guard) * guard.facing < 0 && Math.abs(dx(guard)) < 2.1);
    if (charge) jump();
    // 3. 뛰어들기의 예고를 보면 멀어진다
    const leap = dodge && alive.find(
      (guard) => guard.kind === 'leaper' && ((guard.phase === 'windup' && guard.elapsed >= reaction) || guard.phase === 'attack') && Math.abs(dx(guard)) < 4.5,
    );
    // 4. 방패와 제자리의 밀치기 예고를 보면 물러난다
    const shove = dodge && alive.find(
      (guard) =>
        (guard.kind === 'shield' || guard.kind === 'post') &&
        guard.phase === 'windup' &&
        guard.elapsed >= reaction &&
        (at.x - guard.front) * guard.facing < DEFAULTS.guard.shoveReach + 0.35,
    );
    /** 이쪽으로 가면 땅 끝에서 0.6m 안으로 들어가는지 */
    const edge = (side: number): boolean => (side < 0 ? at.x - 0.6 < ground[0] : at.x + 0.6 > ground[1]);
    if (leap) {
      const away = dx(leap) > 0 ? -1 : 1;
      input.moveX = edge(away) ? -away : away;
    } else if (shove) input.moveX = edge(shove.facing) ? 0 : shove.facing;
    else if (!spit && !charge) {
      // 가장 가까운 몬스터. 돌진이 예고하는 동안에는 그 자리에서 기다렸다가 뛰어넘는다
      const target = alive.reduce((best, guard) => (Math.abs(dx(guard)) < Math.abs(dx(best)) ? guard : best));
      const reach = target.data.width / 2 + 0.8;
      const waiting = dodge && alive.some((guard) => guard.kind === 'charger' && guard.phase === 'windup' && Math.abs(dx(guard)) > reach);
      // 몸이 겹치면 꼬리가 닿지 않으니 한 걸음 떨어진다
      const away = dx(target) > 0 ? -1 : 1;
      if (Math.abs(dx(target)) < target.data.width / 2 + 0.15) input.moveX = edge(away) ? -away : away;
      else if (Math.abs(dx(target)) > reach && !waiting) input.moveX = -away;
      else if (Math.abs(dx(target)) <= reach + 0.15 && attackWait === 0) {
        input.pressed.attack = true;
        attackWait = ATTACK_EVERY;
      }
    }
    sim.step(input);
    onStep?.(sim);
    for (const event of sim.drainEvents()) {
      if (event === 'guard-shove') {
        result.hurts += 1;
        onHurt?.(sim);
      }
      else if (event === 'guard-hit') result.hits += 1;
      else if (event === 'guard-block') result.blocks += 1;
    }
  }
  return result;
}
