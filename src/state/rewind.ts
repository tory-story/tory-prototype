import { smoothstep } from '../tori/follow';
import { restoreCheckpoint } from './checkpoints';
import type { Checkpoint } from './checkpoints';
import type { GameState } from './schema';

/** 꼬리 게이지가 가득 찼다고 볼 값. 빛 여러 줄기로 나눠 더하면 0.9999...에서 멈출 수 있다. */
const FULL = 1 - 1e-6;

/**
 * 자를 수 있는지(PLAN 6.2, 2026-12-15 개발 담당 결정). 켜진 꼬리 불빛이 남아 있고 꼬리 게이지가 가득 차 있어야 한다.
 * 어느 하나라도 아니면 자르기 계기가 와도 아무 일도 일어나지 않고, 쓰러진 채 다 세면 탈락한다.
 */
export function canCut(state: GameState): boolean {
  return state.lights > 0 && state.gauge >= FULL;
}

/**
 * 자르는 순간 꼬리 불빛 하나가 꺼지고 꼬리 게이지가 빈다(PLAN 6.2). 꺼진 불빛은 다시 켜지지 않는다. 꼬리는 짧아지지 않는다.
 * keepGauge는 끊긴 다리에서 쓴다(config의 bridge.keepGauge). 불빛이 남아 있으면 게이지를 비우지 않는다.
 */
export function spendLight(state: GameState, keepGauge = false): void {
  state.lights = Math.max(0, state.lights - 1);
  if (!keepGauge || state.lights === 0) state.gauge = 0;
}

/** 꼬리 게이지에 빛을 더 받을 자리가 있는지. 켜진 불빛이 없으면 다음 회귀가 없으므로 받지 않는다. */
export function gaugeOpen(state: GameState): boolean {
  return state.lights > 0 && state.gauge < FULL;
}

/**
 * 꼬리 게이지를 amount(게이지 전체가 1)만큼 채운다(PLAN 6.2). 영혼 빛이 토리에 닿을 때 부른다(sim/souls.ts).
 * 켜진 불빛이 없으면 차지 않는다. 이번에 가득 찼으면 true를 준다. 넘친 양은 버린다.
 */
export function fillGauge(state: GameState, amount: number): boolean {
  if (amount <= 0 || !gaugeOpen(state)) return false;
  state.gauge = Math.min(1, state.gauge + amount);
  if (state.gauge < FULL) return false;
  state.gauge = 1;
  return true;
}

/**
 * 회귀의 상태 부분. meta를 고친 뒤(회귀 횟수 +1) 체크포인트의 timeline을 복원한다. 불빛은 자르는 순간에 이미 꺼졌다(spendLight).
 * loseWeapon(설정의 weapon.loseMostUsed)이 켜져 있으면 방금 전투에서 가장 많이 맞힌 무기를 잃는다(PLAN 11.10). 꺼져 있어도 센 횟수는 비운다.
 * 다만 keys에 든 무기는 잃지 않는다. 되돌린 때에 아직 닫힌 길을 여는 무기라서, 잃으면 그 길이 영영 막힌다(sim/simulation.ts의 gateKeys).
 * 그 앞의 자르기와 꿈틀거림, 그 뒤의 방 다시 만들기는 sim/simulation.ts가 한다.
 */
export function rewindState(state: GameState, checkpoint: Checkpoint, loseWeapon = false, keys: readonly string[] = []): void {
  state.rewinds += 1;
  const used = loseWeapon ? mostUsedWeapon(state.weaponHits) : null;
  const lost = used !== null && !keys.includes(used) ? used : null;
  if (lost !== null && !state.weaponsLost.includes(lost)) state.weaponsLost = [...state.weaponsLost, lost];
  if (lost !== null) {
    // 지닌 무기에서 빼고, 들고 있던 것이면 남은 것 가운데 처음 것을 든다
    state.weaponsHeld = state.weaponsHeld.filter((kind) => kind !== lost);
    if (state.weapon === lost) state.weapon = state.weaponsHeld[0] ?? null;
  }
  state.weaponHits = { duel: null, hits: {}, last: null };
  restoreCheckpoint(state, checkpoint);
}

/**
 * 가장 많이 맞힌 무기. 한 번도 맞히지 못했으면 null이다. 횟수가 같으면 마지막으로 맞힌 무기이고, 그것도 아니면 먼저 센 무기다.
 * 무기를 하나만 지니므로 한 싸움에서 둘 이상을 쓰는 일은 드물고, 같은 횟수는 거의 늘 마지막에 든 무기를 잃는 것이 된다.
 */
export function mostUsedWeapon({ hits, last }: GameState['weaponHits']): string | null {
  let best: string | null = null;
  for (const [kind, count] of Object.entries(hits)) {
    if (count <= 0) continue;
    const top = best === null ? 0 : hits[best];
    if (count > top || (count === top && kind === last)) best = kind;
  }
  return best;
}

/**
 * 자르기에서 회귀까지의 연출 시간. 꼬리 불빛이 꺼진 순간 시작해 자리값 2초 동안 이어진다.
 * 시간만 센다. 연출 중에 무엇을 할지는 Simulation이 정한다.
 */
export class RewindSequence {
  private elapsed: number | null = null;

  get active(): boolean {
    return this.elapsed !== null;
  }

  /** 자르고 나서 지난 시간(초). 연출 중이 아니면 0이다. */
  get seconds(): number {
    return this.elapsed ?? 0;
  }

  /** 지나간 비율(0~1). 연출 중이 아니면 0이다. */
  progress(seconds: number): number {
    return this.elapsed === null ? 0 : Math.min(1, this.elapsed / Math.max(seconds, 1e-6));
  }

  start(): void {
    this.elapsed = 0;
  }

  stop(): void {
    this.elapsed = null;
  }

  /** dt만큼 진행한다. 연출이 끝난 스텝에 true를 주고 멈춘다. */
  advance(dt: number, seconds: number): boolean {
    if (this.elapsed === null) return false;
    this.elapsed += dt;
    if (this.elapsed + 1e-9 < seconds) return false;
    this.elapsed = null;
    return true;
  }
}

// ---- 화면 연출의 시간표 ----

/**
 * 회귀 연출이 화면에 그릴 것. darkness는 화면 전체를 덮는 검은 정도(0~1), eyes는 눈을 뜬 정도(0이면 감았고 1이면 눈꺼풀이 없다),
 * iris는 토리를 가운데로 동그랗게 열린 정도(1이면 화면이 다 보이고 0이면 다 닫혀 깜깜하다)다.
 */
export interface Blackout {
  darkness: number;
  eyes: number;
  iris: number;
}

/** 연출이 없을 때 */
export const CLEAR: Blackout = { darkness: 0, eyes: 1, iris: 1 };

/** 연출의 시간 설정(config.cut에서 쓰는 것만) */
export interface BlackoutTiming {
  rewindSeconds: number;
  fadeSeconds: number;
  darkSeconds: number;
  wakeSeconds: number;
  blinks: number;
  peek: number;
}

/** 떴다 감는 한 번과 마지막으로 다 뜨는 것의 시간 비. 뜨는 데 1, 뜬 채 0.35, 감는 데 0.6, 다 뜨는 데 1.8이다. */
const BLINK_SHAPE = { open: 1, hold: 0.35, close: 0.6, final: 1.8 };

/** 자르고 나서 elapsed초 뒤 화면이 어두운 정도. 꿈틀거림이 끝나기 fadeSeconds 전부터 어두워져 회귀하는 순간 깜깜하다. */
export function fadeDarkness(elapsed: number, timing: BlackoutTiming): number {
  const start = Math.max(0, timing.rewindSeconds - timing.fadeSeconds);
  const span = timing.rewindSeconds - start;
  if (span <= 1e-9) return 0;
  return smoothstep((elapsed - start) / span);
}

/**
 * 자르고 나서 elapsed초 뒤 화면이 토리 쪽으로 열린 정도(10절 3단계). irisSeconds 동안 1에서 0으로 닫히고, 그 뒤로는 깜깜하다(darkness 1).
 * 처음에는 천천히, 끝에서 빨리 닫힌다(가속). irisSeconds가 0이면 쓰지 않고 fadeDarkness로 어두워진다.
 */
export function irisBlackout(elapsed: number, irisSeconds: number): Blackout {
  const t = Math.min(1, Math.max(0, elapsed / Math.max(irisSeconds, 1e-6)));
  if (t >= 1) return { darkness: 1, eyes: 1, iris: 0 };
  return { darkness: 0, eyes: 1, iris: 1 - t * t * (2 - t) };
}

/** 회귀한 뒤 눈을 다 뜰 때까지(초). 그동안 조작을 막는다. */
export function wakeTotal(timing: BlackoutTiming): number {
  return Math.max(0, timing.darkSeconds) + Math.max(0, timing.wakeSeconds);
}

/**
 * 회귀하고 나서 elapsed초 뒤 눈을 뜬 정도(0~1).
 * darkSeconds 동안 감고 있다가, wakeSeconds 동안 blinks번 떴다 감은 뒤 끝까지 뜬다. 뜰 때마다 peek까지 고르게 더 크게 뜬다.
 * 모든 구간을 smoothstep으로 이어 눈꺼풀이 한 프레임에 튀지 않는다.
 */
export function eyeOpening(elapsed: number, timing: BlackoutTiming): number {
  const since = elapsed - Math.max(0, timing.darkSeconds);
  if (since <= 0) return 0;
  const total = Math.max(0, timing.wakeSeconds);
  if (since >= total) return 1;
  const blinks = Math.max(0, Math.round(timing.blinks));
  const { open, hold, close, final } = BLINK_SHAPE;
  let at = (since / total) * (blinks * (open + hold + close) + final);
  for (let i = 1; i <= blinks; i += 1) {
    const peak = (timing.peek * i) / blinks;
    if (at < open) return peak * smoothstep(at / open);
    at -= open;
    if (at < hold) return peak;
    at -= hold;
    if (at < close) return peak * (1 - smoothstep(at / close));
    at -= close;
  }
  return smoothstep(at / final);
}
