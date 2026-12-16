import { setParam } from '../src/config/defaults';
import type { ParamValue } from '../src/config/defaults';
import { presetConfig } from '../src/config/presets';
import { GI_SECTION } from '../src/rooms/giSection';
import { Simulation } from '../src/sim/simulation';
import { Human } from './humanPlayer';
import { Playthrough, Stuck } from './playthrough';

/**
 * 사람처럼 늦고 틀리는 플레이어(tests/humanPlayer.ts)로 처음부터 끝까지 한 판을 하고, 어디에서 몇 번 회귀했고 어떻게 끝났는지를 준다.
 * 여러 판을 모아 세는 것은 tools/balance.mjs다(npm run balance).
 */
export interface GameResult {
  skill: number;
  seed: number;
  /** 이긴 쪽 엔딩, 진 쪽 엔딩(보스전에서 자르지 못함), 길이나 첫 전투에서 탈락, 봇이 길을 잃음(셈에서 뺀다) */
  end: 'won' | 'lost' | 'over' | 'stuck';
  rewinds: number;
  /** 회귀할 때마다 하던 일 */
  places: string[];
  /** 탈락했을 때 하던 일 */
  overAt: string | null;
  /** 걸린 시간(초). 대사를 읽고 둘러보는 시간은 뺐다 */
  seconds: number;
  /** 싸움마다 이기거나 쓰러질 때까지 걸린 시간과 남은 체력(0이면 쓰러졌다) */
  fights: { id: string; seconds: number; health: number; won: boolean }[];
  /** 탈락하거나 진 쪽 엔딩으로 간 까닭. 켜진 불빛이 없었거나 꼬리 게이지가 덜 찼다 */
  short?: 'lights' | 'gauge';
  why?: string;
}

const pick = <T>(list: readonly T[], at: number): T => list[Math.min(list.length - 1, Math.floor(at * list.length))];

export function playOne(skill: number, seed: number, values: Record<string, ParamValue> = {}, easy = false): GameResult {
  const config = presetConfig('B', easy);
  for (const [path, value] of Object.entries(values)) setParam(config, path, value);
  const sim = new Simulation(config, GI_SECTION, 'B');
  const human = new Human(skill, seed * 7919 + 13);
  // 첫 전투 바로 앞의 줄기 벽을 독니로 물어 열고 들어가므로 그대로 깨물며 싸우는 사람이 많다. 셋에 한 사람은 꼬리에 단 불로 싸운다고 본다
  const duelWeapon = human.roll() < 0.65 ? 'hidden' : 'heavy';
  // 보스전에는 꼬리 무기를 하나만 맡긴다(2026-12-16). 독니는 늘 지녀, 패턴에 맞는 무기가 없을 때에도 깨문다고 본다
  const picks = pick([['heavy'], ['cutter']], human.roll());
  const play = new Playthrough(() => sim, { human, duelWeapon, picks });
  const result: GameResult = { skill, seed, end: 'stuck', rewinds: 0, places: [], overAt: null, seconds: 0, fights: [] };
  const walk = play.run();
  const phases = new Map<string, { phase: string; from: number }>();
  let rewinds = 0;
  try {
    while (!walk.next().done) {
      sim.step(play.out);
      if (sim.state.rewinds !== rewinds) {
        rewinds = sim.state.rewinds;
        result.places.push(play.log.at(-1)?.goal ?? '처음');
      }
      for (const duel of sim.duels) {
        const last = phases.get(duel.data.id);
        if (last?.phase === duel.phase) continue;
        if (last?.phase === 'fighting' && (duel.phase === 'won' || duel.phase === 'downed'))
          result.fights.push({ id: duel.data.id, seconds: play.time - last.from, health: duel.toriHealth, won: duel.phase === 'won' });
        phases.set(duel.data.id, { phase: duel.phase, from: play.time });
      }
      if (sim.ending !== null || sim.eliminated) break;
    }
    result.end = sim.ending ?? (sim.eliminated ? 'over' : 'stuck');
  } catch (error) {
    if (!(error instanceof Stuck)) throw error;
    result.why = error.message;
    result.end = sim.ending ?? (sim.eliminated ? 'over' : 'stuck');
  }
  if (result.end === 'over') result.overAt = play.log.at(-1)?.goal ?? null;
  if (result.end === 'over' || result.end === 'lost') result.short = sim.state.lights > 0 ? 'gauge' : 'lights';
  result.rewinds = sim.state.rewinds;
  result.seconds = play.time;
  return result;
}
