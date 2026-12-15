import type { GameConfig } from '../config/defaults';

/**
 * 보스전 결투장에 들어서는 연출(2026-12-15 개발 담당의 "냅다 투기장에 떨어져서 전투하지 말고, 맵 이동이든 뭐든 연출 한 번 넣고").
 * 할로우 나이트의 투기장과 킹덤 하츠 1의 콜로세움처럼, 접수를 마치고 문을 지나면 장면을 끊고 어두운 통로를 걸어 결투장에 들어선다.
 *
 * 차례: out(어두워짐) → passage(깜깜한 통로, 끝의 밝은 문이 다가오고 관중 소리가 커짐) → in(결투장 옆문 앞에서 밝아짐) → walk(옆문에서 걸어 나옴).
 * 통로는 끝의 빛이 화면을 하얗게 덮으며 끝나고, in 동안 그 빛이 걷히며 결투장이 보인다(view/entranceView.ts, 2026-12-16).
 * 한 번 본 뒤(회귀해서 다시 들어설 때)에는 짧게 하고(quick), 스페이스로 지금 단계를 넘길 수 있다(skip).
 * out이 끝나는 순간 시뮬레이션이 토리를 옆문으로 옮긴다. out, passage, in 동안은 조작을 막고, walk 동안은 오른쪽으로 저절로 걷는다.
 * 어두워졌다 밝아지는 화면은 장면 전환에만 쓴다는 규칙(새 계획 6.1)에 맞는 장면 전환이다. Phaser 없이 테스트한다.
 */
export type EntrancePhase = 'out' | 'passage' | 'in' | 'walk';

export class ArenaEntrance {
  phase: EntrancePhase | null = null;
  /** 이번 단계에서 지난 시간(초) */
  elapsed = 0;

  /** 한 번 본 뒤의 짧은 들어서기인지 */
  quick = false;

  get active(): boolean {
    return this.phase !== null;
  }

  /** 조작을 막는 동안(걸어 나오는 동안은 저절로 걸으므로 막는 것과 따로 본다) */
  get blocking(): boolean {
    return this.phase === 'out' || this.phase === 'passage' || this.phase === 'in';
  }

  start(quick = false): void {
    this.quick = quick;
    this.phase = 'out';
    this.elapsed = 0;
  }

  stop(): void {
    this.phase = null;
    this.elapsed = 0;
  }

  /** 단계가 걸리는 시간(초). 한 번 본 뒤에는 어두워지기, 통로, 밝아지기를 짧게 한다 */
  seconds(phase: EntrancePhase, { entrance }: GameConfig): number {
    switch (phase) {
      case 'out':
        return this.quick ? entrance.quickOutSeconds : entrance.fadeOutSeconds;
      case 'passage':
        return this.quick ? entrance.quickPassageSeconds : entrance.passageSeconds;
      case 'in':
        return this.quick ? entrance.quickInSeconds : entrance.fadeInSeconds;
      case 'walk':
        return entrance.walkSeconds;
    }
  }

  /** 스페이스를 누르면 통로와 결투장이 드러나는 장면을 넘긴다. 통로에서는 끝의 빛이 덮는 때로 옮겨, 장면이 툭 끊기지 않게 한다. */
  skip(config: GameConfig): void {
    if (this.phase !== 'passage' && this.phase !== 'in') return;
    const left = this.phase === 'passage' ? config.entrance.skipSeconds : 0;
    this.elapsed = Math.max(this.elapsed, this.seconds(this.phase, config) - left);
  }

  /**
   * 한 스텝 진행한다. 'arrive'는 화면이 다 어두워져 토리를 옆문으로 옮길 때이고, 'done'은 연출이 끝났을 때다.
   * arrived는 토리가 싸움이 시작되는 자리를 넘었는지다(걸어 나오기를 일찍 끝낸다).
   */
  step(dt: number, config: GameConfig, arrived: boolean): 'arrive' | 'done' | null {
    if (this.phase === null) return null;
    this.elapsed += dt;
    const over = this.elapsed + 1e-9 >= this.seconds(this.phase, config);
    const next = (phase: EntrancePhase | null): void => {
      this.phase = phase;
      this.elapsed = 0;
    };
    switch (this.phase) {
      case 'out':
        if (!over) return null;
        next('passage');
        return 'arrive';
      case 'passage':
        if (over) next('in');
        return null;
      case 'in':
        if (over) next('walk');
        return null;
      case 'walk':
        if (!arrived && !over) return null;
        next(null);
        return 'done';
    }
  }

  /** 지금 단계가 지난 비율(0~1) */
  private progress(config: GameConfig): number {
    if (this.phase === null) return 0;
    const seconds = this.seconds(this.phase, config);
    return seconds > 0 ? Math.min(1, this.elapsed / seconds) : 1;
  }

  /** 화면의 어두운 정도(0이면 밝고 1이면 검다). 통로가 끝나면 검은 화면이 아니라 빛이 걷히며 결투장이 보이므로 in부터는 0이다 */
  darkness(config: GameConfig): number {
    if (this.phase === 'out') return this.progress(config);
    return this.phase === 'passage' ? 1 : 0;
  }

  /** 통로를 걸은 비율(0~1). 통로가 아니면 null이다. 그리기 쪽이 통로의 겹을 이만큼 옮긴다. */
  passage(config: GameConfig): number | null {
    return this.phase === 'passage' ? this.progress(config) : null;
  }

  /** 결투장이 드러난 비율(0~1). 드러나는 때가 아니면 null이다. */
  reveal(config: GameConfig): number | null {
    return this.phase === 'in' ? this.progress(config) : null;
  }

  /** 들어서는 동안의 관중 소리 크기(0~1). 어두워지며 crowdStart까지 커지고, 통로에서 crowdPeak까지 커진 뒤 밝아지며 crowdFight로 내려온다. */
  crowd(config: GameConfig): number {
    const { crowdStart, crowdPeak, crowdFight } = config.entrance;
    const t = this.progress(config);
    switch (this.phase) {
      case 'out':
        return crowdStart * t;
      case 'passage':
        return crowdStart + (crowdPeak - crowdStart) * t * t;
      case 'in':
        return crowdPeak + (crowdFight - crowdPeak) * t;
      case 'walk':
        return crowdFight;
      default:
        return 0;
    }
  }
}
