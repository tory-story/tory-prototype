import type { Point, SceneCutData } from './rooms';

/**
 * 맵 사이의 장면 전환(PLAN 10절 묶음 차, 2.9). 방 데이터와 시뮬레이션은 그대로 두고, 토리가 끊기는 선의 어느 쪽에 있는지만 따라가
 * 화면을 어둡게 했다 밝히고 카메라를 선의 한쪽에 가둔다. Phaser 없이 Node에서 테스트한다(CLAUDE.md 반드시 지킬 것 5번).
 */

/** 선의 왼쪽이 -1, 오른쪽이 1이다 */
export type Side = -1 | 1;

export interface SceneChangeSettings {
  /** 어두워지는 시간(초) */
  fadeOutSeconds: number;
  /** 밝아지는 시간(초) */
  fadeInSeconds: number;
  /** 몸통 중심이 선을 이만큼 넘어야 넘어간 것으로 본다(m). 선 위에서 왔다 갔다 해도 전환이 되풀이되지 않게 한다. */
  margin: number;
}

export const inCutRange = ({ top, bottom }: SceneCutData, y: number): boolean => y >= top && y <= bottom;

export const sideOf = ({ x }: SceneCutData, px: number): Side => (px < x ? -1 : 1);

/**
 * 카메라 화면 가운데의 x를, 토리가 높이 범위 안에 있는 선마다 shown 쪽에 가둔다. 화면의 가로 반폭이 halfWidth다.
 * 선의 왼쪽이면 화면 오른쪽 끝이 선에서 멈추고, 오른쪽이면 화면 왼쪽 끝이 선에서 멈춘다.
 */
export function clampViewX(
  cuts: readonly SceneCutData[],
  shown: readonly Side[],
  torsoY: number,
  centerX: number,
  halfWidth: number,
): number {
  let x = centerX;
  cuts.forEach((cut, i) => {
    if (!inCutRange(cut, torsoY)) return;
    x = shown[i] === -1 ? Math.min(x, cut.x - halfWidth) : Math.max(x, cut.x + halfWidth);
  });
  return x;
}

/**
 * 토리가 선을 넘었는지 따라가고, 화면의 어두운 정도와 카메라가 쓸 쪽(shown)을 정한다.
 * 넘으면 fadeOutSeconds 동안 어두워지고, 가장 어두울 때 카메라를 넘어간 쪽으로 옮긴 뒤 fadeInSeconds 동안 밝아진다.
 * 그동안 게임은 멈추지 않는다. 선의 높이 범위 밖에서는 어느 쪽에 있는지만 조용히 고친다.
 */
export class SceneChange {
  /** 토리가 실제로 있는 쪽 */
  sides: Side[] = [];
  /** 카메라가 보여 주는 쪽. 화면이 가장 어두울 때 sides를 따라간다. */
  shown: Side[] = [];
  /** 0이면 밝고 1이면 검다 */
  darkness = 0;
  /** 지금까지 시작한 전환의 수(테스트용) */
  changes = 0;
  private phase: 'idle' | 'out' | 'in' = 'idle';
  private cuts: readonly SceneCutData[] = [];

  /**
   * 전환이 끝나 화면이 토리(torso)가 있는 쪽을 밝게 보여 주는지(2026-12-16, 장면에 들어선 뒤의 연출이 기다린다).
   * sides는 선을 margin만큼 넘어야 바뀌므로 보지 않고 토리의 자리로 본다. sides를 보면 선을 막 넘어 전환이 아직 시작하지 않은 때도
   * 끝난 것으로 쳐서, 연출이 걷힌 뒤 화면이 앞 맵을 비춘다. 장면 번호를 보는 자리와 같은 자리를 넣는다(known-issues 205번).
   */
  settledAt(torso: Point): boolean {
    return this.phase === 'idle' && this.cuts.every((cut, i) => this.shown[i] === sideOf(cut, torso.x));
  }

  /** 방에 들어오거나 토리가 다른 자리로 옮겨졌을 때. 전환 없이 토리가 있는 쪽을 보여 준다. */
  reset(cuts: readonly SceneCutData[], torso: Point): void {
    this.cuts = cuts;
    this.sides = cuts.map((cut) => sideOf(cut, torso.x));
    this.shown = [...this.sides];
    this.darkness = 0;
    this.phase = 'idle';
  }

  /** 한 프레임 진행한다. 카메라를 이 프레임에 토리에게 바로 옮겨야 하면 true를 준다. */
  update(dt: number, torso: Point, { fadeOutSeconds, fadeInSeconds, margin }: SceneChangeSettings): boolean {
    let crossed = false;
    this.cuts.forEach((cut, i) => {
      if (!inCutRange(cut, torso.y)) {
        this.sides[i] = sideOf(cut, torso.x);
        if (this.phase === 'idle') this.shown[i] = this.sides[i];
        return;
      }
      const past = (torso.x - cut.x) * -this.sides[i];
      if (past > margin) {
        this.sides[i] = this.sides[i] === -1 ? 1 : -1;
        crossed = true;
      }
    });
    if (crossed && this.phase !== 'out') {
      this.phase = 'out';
      this.changes += 1;
    }

    let jump = false;
    if (this.phase === 'out') {
      this.darkness = fadeOutSeconds > 0 ? Math.min(1, this.darkness + dt / fadeOutSeconds) : 1;
      if (this.darkness >= 1) {
        jump = this.shown.some((side, i) => side !== this.sides[i]);
        this.shown = [...this.sides];
        this.phase = 'in';
      }
    } else if (this.phase === 'in') {
      this.darkness = fadeInSeconds > 0 ? Math.max(0, this.darkness - dt / fadeInSeconds) : 0;
      if (this.darkness <= 0) this.phase = 'idle';
    }
    return jump;
  }
}
