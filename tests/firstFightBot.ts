import { DEFAULTS } from '../src/config/defaults';
import { GI_SECTION } from '../src/rooms/giSection';
import type { Duelist } from './duelist';

const [DUEL] = GI_SECTION.duels;
const TORSO_HALF = DEFAULTS.torso.length / 2;

/** 치기 시작하는 거리와 다가가다 멈추는 거리(m, 몸 사이의 틈) */
export interface Reach {
  strike: number;
  stand: number;
}
const BARE_REACH: Reach = { strike: 0.6, stand: 0.3 };

/** 예고를 보고 대응하기까지 걸리는 시간(초). 사람처럼 늦게 반응한다(known-issues 84번) */
const REACT = 0.2;
/** 벽과 내려찍는 자리 사이에 서서 피하려면 있어야 하는 폭(m). 벽 두께의 반과 토리의 몸, 조금의 틈이다 */
const CORNER = 1;

/**
 * 예고를 보고 REACT초 뒤에 동작마다 맞는 대응을 하고, 빈틈(쉬는 틈, 굳음)에는 다가가 0.25초마다 친다. 거리를 재는 동안에는 aggressive면
 * 붙어서 치고, 아니면 2.5m 밖에서 기다린다. 돌진은 대시로 지나가고, 세 번 베기는 물러서고(등 뒤가 벽이면 상대 쪽으로 대시로 지나가고),
 * 내려찍기는 땅의 표시에서 비킨 뒤 다가오는 충격파를 뛰어넘는다.
 */
export function skilled(aggressive: boolean, reach: (run: Duelist) => Reach = () => BARE_REACH): (run: Duelist, time: number) => void {
  let lastAttack = -1;
  let jumpedFor: object | null = null;
  return (run, time) => {
    const { foe } = run;
    const x = run.center.x;
    const gap = foe.gapTo(x, TORSO_HALF);
    const toward = Math.sign(foe.x - x) || 1;
    const away = -toward;
    const roomAway = away > 0 ? DUEL.right - x : x - DUEL.left;
    const { strike: hits, stand } = reach(run);
    const strike = () => {
      if (gap < hits && time - lastAttack > 0.25) {
        run.input.pressed.attack = true;
        lastAttack = time;
      }
    };
    run.input.moveX = 0;
    run.input.held.jump = !run.sim.tori.grounded;
    for (const wave of run.duel.waves) {
      const coming = Math.sign(x - wave.x) === wave.direction;
      const far = Math.abs(x - wave.x) - DEFAULTS.foe1Wave.width / 2 - TORSO_HALF;
      if (coming && far < 0.9 && far > -0.3 && jumpedFor !== wave && run.sim.tori.grounded) {
        run.input.pressed.jump = true;
        run.input.held.jump = true;
        jumpedFor = wave;
      }
    }
    if (foe.phase === 'windup' && foe.elapsed < REACT) return;
    const group = foe.attack?.group;
    const busy = foe.phase === 'windup' || foe.phase === 'attack';
    if (busy && group === 'foe1Dash') {
      if (foe.phase === 'attack' && foe.facing !== toward && gap < 0.8) {
        run.input.moveX = toward;
        run.input.pressed.dash = true;
      } else if (foe.phase === 'attack' && foe.facing === toward) run.input.moveX = toward;
      else if (foe.phase === 'windup' && gap < 1.5 && roomAway > 2) run.input.moveX = away;
      return;
    }
    if (busy && group === 'foe1Shove') {
      if (gap < DEFAULTS.foe1Shove.maxRange) {
        run.input.moveX = roomAway > 1.2 ? away : toward;
        run.input.pressed.dash = roomAway <= 1.2;
      }
      return;
    }
    if (busy && group === 'foe1Slam') {
      // 내려설 몸에서 0.6m 넘게 비켜선다. 벽과 맞는 자리(땅의 표시) 사이에 들어갈 틈이 없으면 반대쪽으로 나간다
      const off = x - foe.aimX;
      if (Math.abs(off) < foe.width / 2 + TORSO_HALF + 0.6) {
        const side = Math.sign(off) || away;
        const corner = side > 0 ? DUEL.right - foe.aimX : foe.aimX - DUEL.left;
        const marked = foe.width / 2 + (foe.attack?.reach ?? 0);
        run.input.moveX = corner > marked + CORNER ? side : -side;
      }
      return;
    }
    if (foe.phase === 'recover' || foe.phase === 'stunned') {
      run.input.moveX = gap > stand ? toward : 0;
      if (gap > 2.4 && foe.phase === 'stunned') run.input.pressed.dash = true;
      strike();
      return;
    }
    if (aggressive) {
      run.input.moveX = gap > stand ? toward : 0;
      strike();
    } else if (gap < 2.5) {
      if (roomAway > 1.5) run.input.moveX = away;
    } else if (gap > 4) run.input.moveX = toward;
  };
}
