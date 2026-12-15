import type { GameConfig } from '../config/defaults';

/**
 * 보스전 결투장에 들어서는 연출(2026-12-15 개발 담당의 "냅다 투기장에 떨어져서 전투하지 말고, 맵 이동이든 뭐든 연출 한 번 넣고").
 * 할로우 나이트의 투기장과 킹덤 하츠 1의 콜로세움처럼, 접수를 마치고 문을 지나면 장면을 끊고 어두운 통로를 걸어 결투장에 들어선다.
 *
 * 차례: out(어두워짐) → passage(깜깜한 통로, 끝의 밝은 문이 다가오고 관중 소리가 커짐) → in(결투장 옆문 앞에서 밝아짐) → walk(옆문에서 걸어 나옴).
 * out이 끝나는 순간 시뮬레이션이 토리를 옆문으로 옮긴다. out, passage, in 동안은 조작을 막고, walk 동안은 오른쪽으로 저절로 걷는다.
 * 어두워졌다 밝아지는 화면은 장면 전환에만 쓴다는 규칙(새 계획 6.1)에 맞는 장면 전환이다. Phaser 없이 테스트한다.
 */
export type EntrancePhase = 'out' | 'passage' | 'in' | 'walk';

export class ArenaEntrance {
  phase: EntrancePhase | null = null;
  /** 이번 단계에서 지난 시간(초) */
  elapsed = 0;

  get active(): boolean {
    return this.phase !== null;
  }

  /** 조작을 막는 동안(걸어 나오는 동안은 저절로 걸으므로 막는 것과 따로 본다) */
  get blocking(): boolean {
    return this.phase === 'out' || this.phase === 'passage' || this.phase === 'in';
  }

  start(): void {
    this.phase = 'out';
    this.elapsed = 0;
  }

  stop(): void {
    this.phase = null;
    this.elapsed = 0;
  }

  /**
   * 한 스텝 진행한다. 'arrive'는 화면이 다 어두워져 토리를 옆문으로 옮길 때이고, 'done'은 연출이 끝났을 때다.
   * arrived는 토리가 싸움이 시작되는 자리를 넘었는지다(걸어 나오기를 일찍 끝낸다).
   */
  step(dt: number, { entrance }: GameConfig, arrived: boolean): 'arrive' | 'done' | null {
    if (this.phase === null) return null;
    this.elapsed += dt;
    const next = (phase: EntrancePhase | null): void => {
      this.phase = phase;
      this.elapsed = 0;
    };
    switch (this.phase) {
      case 'out':
        if (this.elapsed + 1e-9 < entrance.fadeOutSeconds) return null;
        next('passage');
        return 'arrive';
      case 'passage':
        if (this.elapsed + 1e-9 >= entrance.passageSeconds) next('in');
        return null;
      case 'in':
        if (this.elapsed + 1e-9 >= entrance.fadeInSeconds) next('walk');
        return null;
      case 'walk':
        if (!arrived && this.elapsed + 1e-9 < entrance.walkSeconds) return null;
        next(null);
        return 'done';
    }
  }

  /** 화면의 어두운 정도(0이면 밝고 1이면 검다) */
  darkness({ entrance }: GameConfig): number {
    switch (this.phase) {
      case 'out':
        return entrance.fadeOutSeconds > 0 ? Math.min(1, this.elapsed / entrance.fadeOutSeconds) : 1;
      case 'passage':
        return 1;
      case 'in':
        return entrance.fadeInSeconds > 0 ? Math.max(0, 1 - this.elapsed / entrance.fadeInSeconds) : 0;
      default:
        return 0;
    }
  }

  /** 통로를 걸은 비율(0~1). 통로가 아니면 null이다. 그리기 쪽이 끝의 밝은 문을 이만큼 키운다. */
  passage({ entrance }: GameConfig): number | null {
    if (this.phase !== 'passage') return null;
    return entrance.passageSeconds > 0 ? Math.min(1, this.elapsed / entrance.passageSeconds) : 1;
  }

  /** 들어서는 동안의 관중 소리 크기(0~1). 어두워지며 crowdStart까지 커지고, 통로에서 crowdPeak까지 커진 뒤 밝아지며 crowdFight로 내려온다. */
  crowd({ entrance }: GameConfig): number {
    const { crowdStart, crowdPeak, crowdFight } = entrance;
    switch (this.phase) {
      case 'out':
        return crowdStart * (entrance.fadeOutSeconds > 0 ? Math.min(1, this.elapsed / entrance.fadeOutSeconds) : 1);
      case 'passage': {
        const t = entrance.passageSeconds > 0 ? Math.min(1, this.elapsed / entrance.passageSeconds) : 1;
        return crowdStart + (crowdPeak - crowdStart) * t * t;
      }
      case 'in': {
        const t = entrance.fadeInSeconds > 0 ? Math.min(1, this.elapsed / entrance.fadeInSeconds) : 1;
        return crowdPeak + (crowdFight - crowdPeak) * t;
      }
      case 'walk':
        return crowdFight;
      default:
        return 0;
    }
  }
}
