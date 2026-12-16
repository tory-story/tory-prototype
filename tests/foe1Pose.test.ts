import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { foe1Pose, FOE1_FRAMES } from '../src/view/foe1Pose';
import type { Foe1State } from '../src/view/foe1Pose';

/** 첫 전투 상대의 그림을 고르는 계산(view/foe1Pose.ts). 공격마다 다른 그림이 나와야 무엇이 오는지 읽힌다. */
const state = (over: Partial<Foe1State>): Foe1State => ({
  phase: 'measure',
  elapsed: 0,
  attack: null,
  windupSeconds: 0.6,
  strike: 0,
  progress: null,
  speed: 0,
  travelled: 0,
  time: 0,
  ...over,
});

describe('첫 전투 상대의 그림', () => {
  it('쓰는 이름의 그림 파일이 모두 있고, 폴더에 쓰지 않는 그림이 없다', () => {
    const files = readdirSync('src/assets/foe1').filter((name) => name.endsWith('.png')).map((name) => name.replace('.png', ''));
    expect(files.sort()).toEqual(Object.keys(FOE1_FRAMES).sort());
  });

  it('예고는 공격마다 다른 그림이고, 꼬리로 칠 때만 등을 돌린다', () => {
    const windup = (attack: string) => foe1Pose(state({ phase: 'windup', attack, elapsed: 0.5 }));
    const frames = ['foe1Dash', 'foe1Shove', 'foe1Slam'].map((attack) => windup(attack).frame);
    expect(new Set(frames).size).toBe(3);
    expect(['foe1Dash', 'foe1Shove', 'foe1Slam', 'foe1Hop'].filter((attack) => windup(attack).turned)).toEqual(['foe1Shove']);
  });

  it('꼬리 후려치기는 친 쪽에서 다음 예고가 이어지고, 쉬기 시작한 뒤 곧 돌아선다', () => {
    const after = (strike: number) => foe1Pose(state({ phase: 'attack', attack: 'foe1Shove', strike, elapsed: 0.12 })).frame;
    const before = (strike: number) => foe1Pose(state({ phase: 'windup', attack: 'foe1Shove', strike, elapsed: 0.1 })).frame;
    expect(before(1)).toBe(after(0));
    expect(before(2)).toBe(after(1));
    expect(after(0)).not.toBe(before(0));
    const rest = (elapsed: number) => foe1Pose(state({ phase: 'recover', attack: 'foe1Shove', strike: 2, elapsed })).turned;
    expect(rest(0.05)).toBe(true);
    expect(rest(0.2)).toBe(false);
  });

  it('걸으면 여섯 장을 걸은 거리만큼 넘기고, 물러나면 거꾸로 넘긴다', () => {
    const walk = (travelled: number, speed = 1.6) => foe1Pose(state({ travelled, speed })).frame;
    const forward = Array.from({ length: 6 }, (_, i) => walk((i + 0.5) * (0.8 / 6)));
    expect(forward).toEqual(['lizard_01', 'lizard_02', 'lizard_03', 'lizard_04', 'lizard_05', 'lizard_06']);
    const back = Array.from({ length: 6 }, (_, i) => walk(-(i + 0.5) * (0.8 / 6), -1));
    expect(back).toEqual([...forward].reverse());
    // 서 있으면 걷는 그림이 아니다
    expect(walk(0.3, 0)).toMatch(/idle/);
  });

  it('웅크린 그림은 뛰기 전에만 나온다. 쉬는 동안 나오면 다시 뛰려는 것으로 보인다', () => {
    for (const phase of ['idle', 'measure', 'recover', 'stunned', 'stagger', 'retreat', 'roar', 'defeated'] as const) {
      for (let elapsed = 0; elapsed < 2; elapsed += 0.05) expect(foe1Pose(state({ phase, attack: 'foe1Slam', elapsed })).frame).not.toBe('lizard_L_pounce_01');
    }
  });
});
