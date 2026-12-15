import { cloneConfig, DEFAULTS, setParam } from '../src/config/defaults';
import type { ParamValue } from '../src/config/defaults';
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

/** 회귀한 횟수마다 상대의 피해에 곱할 값(--ease). 게임에는 아직 없는 규칙이라 재 보기만 한다 */
const EASED = ['foe1Dash', 'foe1Shove', 'foe1Slam', 'foe1Wave', 'bossVine', 'bossSnare', 'bossRock'] as const;

const pick = <T>(list: readonly T[], at: number): T => list[Math.min(list.length - 1, Math.floor(at * list.length))];

export function playOne(skill: number, seed: number, values: Record<string, ParamValue> = {}, ease: readonly number[] = []): GameResult {
  const config = cloneConfig(DEFAULTS);
  for (const [path, value] of Object.entries(values)) setParam(config, path, value);
  const damages = EASED.map((group) => config[group].damage);
  const soften = (times: number): void => {
    if (ease.length > 0) EASED.forEach((group, i) => (config[group].damage = damages[i] * ease[Math.min(times, ease.length - 1)]));
  };
  soften(0);
  const sim = new Simulation(config, GI_SECTION, 'B');
  const human = new Human(skill, seed * 7919 + 13);
  // 첫 전투 바로 앞의 줄기 벽을 독니로 열고 들어가므로 그대로 독니를 들고 싸우는 사람이 많다. 셋에 한 사람은 불로 바꿔 든다고 본다
  const duelWeapon = human.roll() < 0.65 ? 'hidden' : 'heavy';
  const picks = pick([['hidden', 'heavy'], ['hidden', 'cutter'], ['heavy', 'cutter']], human.roll());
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
        soften(rewinds);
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
