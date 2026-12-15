import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/config/defaults';
import type { FoePhase } from '../src/sim/opponent';
import { bendPoint, createNaruMesh, PoseFollower, poseTarget, REST } from '../src/view/naruPose';
import type { NaruPose, NaruState } from '../src/view/naruPose';

/** 보스(나루)의 그림 한 장을 휘어 만드는 몸짓(view/naruPose.ts, 2026-12-15) */

const SIZE = { width: 537, height: 461, centerX: DEFAULTS.frames.naruCenterX };
const PHASES: readonly FoePhase[] = [
  'idle', 'measure', 'windup', 'attack', 'recover', 'stunned', 'stagger', 'retreat', 'crouch', 'leap', 'taunt', 'ride', 'hang', 'plunge', 'grounded', 'roar', 'defeated',
];
const ATTACKS = ['bossClaw', 'bossSpin', 'bossPounce', 'bossHop', 'bossShot', 'bossTrap', 'bossVolley'];

/**
 * 그림(src/assets/naru/idle.png)이 칠해진 구간(px). 그물의 가로줄마다 왼쪽 끝과 오른쪽 끝이고, 2026-12-15에 그림의 투명도에서 쟀다.
 * 그 밖의 칸은 투명해서 접혀도 보이지 않는다.
 */
const INK: readonly (readonly [number, number])[][] = [
  [[441, 453]], [[297, 505]], [[283, 526]], [[309, 535]], [[334, 527]], [[341, 499]], [[354, 461]], [[343, 466]], [[337, 473]],
  [[323, 474]], [[307, 465]], [[256, 456]], [[79, 457]], [[11, 466]], [[0, 97], [216, 357], [391, 480]], [[10, 76], [277, 339]], [],
];
/** 그물의 칸(왼쪽 위 점)에 칠해진 데가 있는지 */
const drawn = ({ x, y }: { x: number; y: number }): boolean => {
  const row = Math.round((y / SIZE.height) * 16);
  return [...(INK[row] ?? []), ...(INK[row + 1] ?? [])].some(([from, to]) => x + SIZE.width / 18 > from && x < to);
};

const state = (phase: FoePhase, attack: string | null, elapsed = 0.5, time = 1): NaruState => ({
  phase, elapsed, attack, windupSeconds: 0.75, strike: 0, speed: 0, rise: 0, dropping: false, time,
});
const targets = (): { name: string; pose: NaruPose }[] =>
  PHASES.flatMap((phase) => ATTACKS.map((attack) => ({ name: `${phase} ${attack}`, pose: poseTarget(state(phase, attack)) })));

describe('나루의 몸짓', () => {
  it('아무 자세도 없으면 그림 그대로다', () => {
    for (const { x, y } of createNaruMesh(SIZE.width, SIZE.height).rest) {
      const at = bendPoint(x, y, REST, SIZE);
      expect(at.x).toBeCloseTo(x - SIZE.centerX, 6);
      expect(at.y).toBeCloseTo(y - SIZE.height, 6);
    }
  });

  it('땅을 딛는 자세에서는 뒷발이 땅에서 떨어지지 않고, 몸이 땅 밑으로 꺼지지 않는다', () => {
    for (const { name, pose } of targets()) {
      if (/^(ride|hang|plunge|leap)/.test(name)) continue;
      const foot = bendPoint(305, 448, pose, SIZE);
      expect(Math.abs(foot.y - (448 - SIZE.height)), name).toBeLessThan(12);
      for (const { x, y } of createNaruMesh(SIZE.width, SIZE.height).rest) expect(bendPoint(x, y, pose, SIZE).y, `${name} (${x}, ${y})`).toBeLessThan(26);
    }
  });

  it('그물의 칸이 뒤집히지 않는다. 뒤집히면 그림이 접혀 보인다', () => {
    const mesh = createNaruMesh(SIZE.width, SIZE.height);
    const cols = 18;
    for (const { name, pose } of targets()) {
      const at = mesh.rest.map(({ x, y }) => bendPoint(x, y, pose, SIZE));
      for (let i = 0; i < mesh.rest.length; i += 1) {
        const right = at[i + 1];
        const below = at[i + cols + 1];
        if (!right || !below || mesh.rest[i + 1].y !== mesh.rest[i].y) continue;
        if (!drawn(mesh.rest[i])) continue;
        const cross = (right.x - at[i].x) * (below.y - at[i].y) - (right.y - at[i].y) * (below.x - at[i].x);
        expect(cross, `${name} ${JSON.stringify(mesh.rest[i])}`).toBeGreaterThan(0);
      }
    }
  });

  it('단계가 바뀌어도 자세가 끊기지 않고 이어지며, 0.6초 안에 자리를 잡는다', () => {
    const follower = new PoseFollower();
    const dt = 1 / 60;
    for (const { name, pose } of targets()) {
      for (let i = 0; i < 36; i += 1) {
        const before = { ...follower.pose };
        follower.step(pose, dt, name.startsWith('attack'));
        // 한 프레임에 몸이 0.3rad 넘게 꺾이면 끊겨 보인다
        expect(Math.abs(follower.pose.bend - before.bend), name).toBeLessThan(0.3);
        expect(Math.abs(follower.pose.squash - before.squash), name).toBeLessThan(0.12);
      }
      expect(Math.abs(follower.pose.bend - pose.bend), name).toBeLessThan(0.04);
    }
  });

  it('공격마다 예고하는 몸의 윤곽이 서로 다르다', () => {
    // 머리 꼭대기와 꼬리 끝과 앞발 끝. 셋 가운데 가장 크게 벌어진 거리를 본다
    const marks = [[415, 10], [20, 372], [470, 250]] as const;
    const shape = (attack: string): { x: number; y: number }[] => marks.map(([x, y]) => bendPoint(x, y, poseTarget(state('windup', attack, 0.75)), SIZE));
    const far = (a: string, b: string): number => {
      const [one, other] = [shape(a), shape(b)];
      return Math.max(...one.map((at, i) => Math.hypot(at.x - other[i].x, at.y - other[i].y)));
    };
    // 그림의 px. 50px이 화면의 28px쯤이다. 뒤로 뛰기는 치지 않는 동작이라 견주지 않는다
    const shown = ATTACKS.filter((attack) => attack !== 'bossHop');
    for (const a of shown) for (const b of shown) if (a < b) expect(far(a, b), `${a} ${b}`).toBeGreaterThan(35);
    expect(far('bossShot', 'bossTrap')).toBeGreaterThan(100);
    expect(far('bossTrap', 'bossVolley')).toBeGreaterThan(100);
  });
});
