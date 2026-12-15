import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { Guard } from '../src/sim/guards';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import type { Simulation } from '../src/sim/simulation';
import type { Human } from './humanPlayer';

/**
 * 경비 몬스터 무리를 보통 실력으로 상대하는 흉내(2026-12-15). 화면 없이 "한 무리를 15~30초에 끝내는가"를 잰다.
 * 몬스터마다 예고 하나에 대응 하나를 짝지은 대로 움직이고, 예고를 알아보는 데 reaction초가 걸린다.
 * - 날아오는 침과 달려오는 돌진: 가까워지면 뛰어넘는다.
 * - 뛰어들기의 예고: 몬스터에게서 멀어지는 쪽으로 걷는다(내린 뒤에 친다).
 * - 방패의 밀치기 예고: 밀치기가 닿지 않는 거리까지 물러난다.
 * - 그 밖에는 가장 가까운 몬스터에게 걸어가, 등지고 있으면 돌아선 뒤 0.25초마다 공격을 누른다. 방패의 목도리는 앞에서 쳐서 깎는다.
 */
export interface BotResult {
  /** 다 쓰러뜨리기까지(초). 못 쓰러뜨렸으면 Infinity */
  seconds: number;
  /** 몬스터의 공격에 맞은 횟수 */
  hurts: number;
  /** 맞힌 타와 튕긴 타 */
  hits: number;
  blocks: number;
  /** 공격을 누른 횟수 */
  presses: number;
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
  /** 공격을 누르는 간격(초). 사람은 0.25초보다 띄엄띄엄 누른다 */
  attackEvery?: number;
  /** 누르는 간격이 흔들리는 폭(초). 간격에 0~jitter를 더한다 */
  jitter?: number;
  /** 예고 하나를 놓치고 대응하지 않을 확률(0~1). 놓친 예고는 그 공격이 끝날 때까지 보지 못한다 */
  miss?: number;
  /** 뛰는 때가 흔들리는 폭. 날아오는 침과 달려오는 돌진을 뛰어넘는 거리에 (1 - timing)~(1 + timing)을 곱한다 */
  timing?: number;
  /** 놓침과 흔들림의 난수 씨앗 */
  seed?: number;
  /** 사람처럼 늦고 틀리는 플레이어(tests/humanPlayer.ts). 주면 reaction, attackEvery, jitter, miss, timing 대신 이 사람의 값을 쓴다 */
  human?: Human;
}

/** 같은 씨앗이면 같은 수열을 내는 난수(mulberry32) */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 한 스텝의 입력을 정하는 함수를 만든다. 부를 때마다 input을 새로 적고, 무리가 다 쓰러졌으면 'clear', fallY 아래로 떨어졌으면 'fell'을 준다.
 * clearGroup과 처음부터 엔딩까지 걷는 봇(tests/playthrough.ts)이 함께 쓴다.
 */
export function groupPolicy(ids: readonly string[], options: BotOptions = {}, onPress: () => void = () => {}): (sim: Simulation, input: InputState) => 'go' | 'clear' | 'fell' {
  const { reaction = 0.25, fallY = Infinity, ground = [-Infinity, Infinity], dodge = true } = options;
  const { attackEvery = 0.25, jitter = 0, miss = 0, timing = 0, seed = 1, human } = options;
  const roll = random(seed);
  /** 공격 하나(예고에서 쉬기까지)마다 정한 것: 놓쳤는지, 뛰는 거리의 배율, 알아보는 데 걸리는 시간. 침은 침마다, 몬스터는 예고를 시작할 때마다 새로 정한다 */
  const seen = new Map<object, { missed: boolean; scale: number; late: number; phase?: string }>();
  /** kind는 무엇이 오는지, pace는 다가오는 빠르기를 뛰는 거리로 나눈 값(1/s)이다. 때가 0.1초 어긋나면 거리의 배율이 pace의 0.1배만큼 바뀐다 */
  const notice = (threat: object, kind: string, pace: number, phase?: string): { missed: boolean; scale: number; late: number } => {
    let entry = seen.get(threat);
    if (!entry || (phase !== undefined && entry.phase !== phase && phase === 'windup')) {
      entry = human
        ? { missed: !human.answers(kind), scale: 1 - human.slip() * pace, late: human.react(), phase }
        : { missed: roll() < miss, scale: 1 + (roll() * 2 - 1) * timing, late: reaction, phase };
      seen.set(threat, entry);
    }
    if (phase !== undefined) entry.phase = phase;
    return entry;
  };
  let attackWait = 0;
  let jumpHold = 0;
  return (sim, input) => {
    const alive = sim.guards.list.filter((guard) => ids.includes(guard.data.id) && guard.phase !== 'down');
    if (alive.length === 0) return 'clear';
    const at = sim.tori.position;
    if (at.y > fallY) return 'fell';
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
    for (const guard of alive) if (guard.phase === 'windup' || guard.phase === 'attack') notice(guard, guard.kind, DEFAULTS.foeCharge.chargeSpeed / 2.1, guard.phase);
    const known = (guard: Guard): boolean => !(seen.get(guard)?.missed ?? false);
    const scale = (guard: Guard): number => seen.get(guard)?.scale ?? 1;
    const late = (guard: Guard): number => seen.get(guard)?.late ?? reaction;
    const spit =
      dodge &&
      sim.guards.spits.find((one) => {
        const { missed, scale: far } = notice(one, 'spit', DEFAULTS.foeSpit.spitSpeed / 1.5);
        return !missed && (at.x - one.x) * one.direction > 0 && Math.abs(at.x - one.x) < 1.5 * far;
      });
    if (spit) jump();
    // 2. 달려오는 돌진
    const charge =
      dodge &&
      alive.find((guard) => guard.kind === 'charger' && guard.phase === 'attack' && known(guard) && dx(guard) * guard.facing < 0 && Math.abs(dx(guard)) < 2.1 * scale(guard));
    if (charge) jump();
    // 3. 뛰어들기의 예고를 보면 멀어진다
    const leap = dodge && alive.find(
      (guard) =>
        guard.kind === 'leaper' && known(guard) && ((guard.phase === 'windup' && guard.elapsed >= late(guard)) || guard.phase === 'attack') && Math.abs(dx(guard)) < 4.5,
    );
    // 4. 방패와 제자리의 밀치기 예고를 보면 물러난다
    const shove = dodge && alive.find(
      (guard) =>
        (guard.kind === 'shield' || guard.kind === 'post') &&
        guard.phase === 'windup' &&
        known(guard) &&
        guard.elapsed >= late(guard) &&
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
      const waiting = dodge && alive.some((guard) => guard.kind === 'charger' && guard.phase === 'windup' && known(guard) && Math.abs(dx(guard)) > reach);
      // 몸이 겹치면 꼬리가 닿지 않으니 한 걸음 떨어진다
      const away = dx(target) > 0 ? -1 : 1;
      if (Math.abs(dx(target)) < target.data.width / 2 + 0.15) input.moveX = edge(away) ? -away : away;
      else if (Math.abs(dx(target)) > reach && !waiting) input.moveX = -away;
      else if (Math.abs(dx(target)) <= reach + 0.15 && sim.tori.facing !== Math.sign(dx(target))) input.moveX = -away;
      else if (Math.abs(dx(target)) <= reach + 0.15 && attackWait === 0) {
        input.pressed.attack = true;
        onPress();
        attackWait = Math.round((human ? human.press() : attackEvery + roll() * jitter) / FIXED_DT);
      }
    }
    return 'go';
  };
}

export function clearGroup(sim: Simulation, ids: readonly string[], options: BotOptions = {}): BotResult {
  const { seconds = 60, onHurt, onStep } = options;
  const input = createInputState();
  const result: BotResult = { seconds: Infinity, hurts: 0, hits: 0, blocks: 0, presses: 0 };
  const policy = groupPolicy(ids, options, () => {
    result.presses += 1;
  });
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
    const now = policy(sim, input);
    if (now === 'clear') result.seconds = i * FIXED_DT;
    if (now !== 'go') break;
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
