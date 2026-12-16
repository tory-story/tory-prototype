import { describe, expect, it } from 'vitest';
import type { GuardPhase } from '../src/sim/guards';
import { walkerPose, walkerSink } from '../src/view/walkerPose';
import type { WalkerKind, WalkerState } from '../src/view/walkerPose';
import { WALKER_HULLS } from '../src/view/walkerShape';

/** 두 발로 걷는 몬스터의 자세. 보기에 좋은지는 게임에서 보고, 여기서는 그림 번호와 땅에 닿는 높이와 예고만 본다. */
const KINDS: readonly WalkerKind[] = ['charger', 'leaper'];
const PHASES: readonly GuardPhase[] = ['idle', 'windup', 'attack', 'recover', 'down'];
const state = (over: Partial<WalkerState>): WalkerState => ({ kind: 'charger', phase: 'idle', progress: 0, elapsed: 0, stride: 0, pace: 0, time: 0, fall: 0, ...over });

describe('두 발로 걷는 몬스터의 자세', () => {
  it('어느 단계에서든 있는 그림을 쓰고, 기울어도 몸이 땅 밑으로 키의 0.6배 넘게 내려가지 않는다', () => {
    for (const kind of KINDS)
      for (const phase of PHASES)
        for (let i = 0; i <= 60; i++) {
          const t = i / 60;
          const pose = walkerPose(state({ kind, phase, progress: t, elapsed: t, fall: t, time: t * 3, stride: t * 5, pace: i % 2 ? 0.9 : -0.9 }), 0.45);
          expect(WALKER_HULLS[pose.frame]).toBeDefined();
          const sink = walkerSink(pose);
          expect(sink).toBeGreaterThanOrEqual(0);
          expect(sink).toBeLessThan(190 * 0.6);
        }
  });

  it('한 바퀴 거리를 걷는 동안 여덟 장을 차례로 넘긴다', () => {
    const frames = Array.from({ length: 8 }, (_, i) => walkerPose(state({ pace: 0.9, stride: (0.45 * (i + 0.5)) / 8 }), 0.45).frame);
    expect(frames).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('예고는 시작하고 10% 안에 다 달아오르고, 서 있거나 쉬는 동안에는 달아오르지 않는다', () => {
    for (const kind of KINDS) {
      expect(walkerPose(state({ kind, phase: 'windup', progress: 0.1 }), 0.45).warn).toBeCloseTo(1);
      for (const phase of ['idle', 'recover', 'down'] as const) expect(walkerPose(state({ kind, phase, progress: 0.5, fall: 0.5 }), 0.45).warn).toBe(0);
    }
  });
});
