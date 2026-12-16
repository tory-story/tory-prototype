import { getParam } from './defaults';
import type { GameConfig, ParamValue } from './defaults';

/**
 * 이지 모드(2026-12-16 개발 담당). 타이틀에서 "게임 시작"을 누른 뒤의 난이도 메뉴나 주소의 easy=1로 고른다.
 * 토리의 체력은 길과 싸움 모두 2배, 첫 전투 상대와 보스의 체력은 60%, 둘의 공격은 70%의 빠르기이고, #2의 구르는 바위가 없다.
 * 기본값에 곱하므로 보통의 값을 고치면 이지 모드도 따라 바뀐다. 길의 몬스터는 그대로 둔다.
 */
export const EASY = { toriHealth: 2, foeHealth: 0.6, attackSpeed: 0.7 };

const HEALTH: Record<string, number> = {
  'duel.toriHealth': EASY.toriHealth,
  'road.health': EASY.toriHealth,
  'foe1.maxHealth': EASY.foeHealth,
  'boss.maxHealth': EASY.foeHealth,
};

const ATTACKS = ['foe1Dash', 'foe1Shove', 'foe1Slam', 'foe1Hop', 'bossClaw', 'bossSpin', 'bossPounce', 'bossHop', 'bossShot', 'bossTrap', 'bossVolley'];
const LEAPS = ['foe1Slam', 'foe1Hop', 'bossPounce', 'bossHop'];

/** 공격의 시간(초). 예고부터 빈틈까지 한 공격을 통째로 느리게 트는 것이라 빈틈도 길어진다. 벽에 굳는 시간과 공격 사이의 쉬는 시간은 그대로다 */
const TIMES = [
  ...ATTACKS.flatMap((attack) => ['windupSeconds', 'activeSeconds', 'strikeWindupSeconds', 'recoverSeconds'].map((name) => `${attack}.${name}`)),
  ...LEAPS.map((attack) => `${attack}.leapSeconds`),
  // 결투장의 장치. 가시가 솟아 있는 시간(upSeconds)은 늘리지 않는다
  ...['chargeSeconds', 'leadSeconds', 'pairSeconds'].map((name) => `bossBeam.${name}`),
  ...['warnSeconds', 'riseSeconds'].map((name) => `bossBed.${name}`),
  // 매달린 보스의 바위 조각
  'bossRock.warnSeconds',
  'boss2.dropWaitSeconds',
];

/** 공격의 속도(m/s). 시간이 늘어난 만큼 줄여, 나가는 거리와 닿는 자리는 그대로 둔다 */
const SPEEDS = [...ATTACKS.map((attack) => `${attack}.lungeSpeed`), 'foe1Wave.speed', 'bossWave.speed', 'bossVine.speed', 'bossBeam.speed'];

/** 보통의 설정(base)에서 이지 모드가 바꾸는 항목(경로 → 값) */
export function easyValues(base: GameConfig): Record<string, ParamValue> {
  const values: Record<string, ParamValue> = { 'hazard.boulders': false };
  const scale = (path: string, by: number): void => {
    values[path] = (getParam(base, path) as number) * by;
  };
  for (const [path, by] of Object.entries(HEALTH)) scale(path, by);
  for (const path of TIMES) scale(path, 1 / EASY.attackSpeed);
  for (const path of SPEEDS) scale(path, EASY.attackSpeed);
  // 떨어지는 시간은 가속의 제곱근에 반비례한다
  scale('bossRock.gravity', EASY.attackSpeed ** 2);
  return values;
}
