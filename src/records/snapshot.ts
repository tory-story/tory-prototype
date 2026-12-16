import type { GameConfig } from '../config/defaults';
import { addressAt, standDistance } from '../rooms/mapSheet';
import type { Simulation } from '../sim/simulation';
import type { Snapshot } from './playRecord';

/**
 * 시뮬레이션에서 기록에 넘길 지금 상태를 읽는다. 읽기만 하고 규칙은 건드리지 않는다.
 * 자리는 주소의 at과 같은 쓰는 법(맵 그림의 이름과 그 그림의 왼쪽 위에서 잰 발밑 자리)이라, 기록의 자리를 at=<맵>:<x>,<y>로 바로 열 수 있다.
 */
export function snapshotOf(sim: Simulation, config: GameConfig): Snapshot {
  const { x, y } = sim.tori.position;
  const at = addressAt(sim.roomData, { x, y: y + standDistance(config.torso) });
  return {
    spot: at.picture === undefined ? { map: `방 ${sim.roomData.number}`, x: at.x, y: at.y, outside: true } : { map: at.picture, x: at.x, y: at.y },
    lights: sim.state.lights,
    weaponsHeld: sim.state.weaponsHeld,
    bossPicks: sim.state.bossPicks,
    duels: sim.duels.map((duel) => ({ id: duel.data.id, phase: duel.phase })),
    eliminated: sim.eliminatedOn,
    finale: sim.ending,
    echo: lastEcho(sim, config),
  };
}

/** 마지막으로 고른 잔상이 몇 초 전의 것이었는지(sim/recall.ts). 아직 고른 적이 없으면 없다 */
function lastEcho(sim: Simulation, { recall }: GameConfig): number | undefined {
  const slot = sim.state.echoesUsed.at(-1);
  return slot === undefined ? undefined : [recall.nearSeconds, recall.middleSeconds, recall.farSeconds][slot];
}
