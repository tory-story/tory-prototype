import type { GameConfig } from '../config/defaults';
import { LineCaption } from './introCaption';

/**
 * #2의 첫 덩굴에 처음 걸렸을 때의 연출(2026-12-16 연출 담당). 화면이 토리에게 다가가고 속말 둘이 차례로 뜬 뒤, 땅이 울리고
 * 카메라가 비탈 위의 바위로 옮겨 간다. 바위가 구르기 시작하면 카메라가 바위를 따라오고, 바위가 토리에게 닿거나 지나가면 화면이 원래대로 넓어진다.
 * 바위가 구르기 전(zoom~hold)에는 게임이 멈춰 있다. 시간과 배율은 config의 trapScene에 있다. 카메라를 옮기는 일은 RoomScene이 한다.
 */
export type TrapStage = 'zoom' | 'line1' | 'line2' | 'quake' | 'pan' | 'hold' | 'roll' | 'back' | 'done';

export class TrapScene {
  stage: TrapStage = 'zoom';
  /** 지금 단계에 들어선 뒤 지난 시간(초) */
  time = 0;
  private caption: LineCaption | null = null;
  private readonly lines: readonly string[];
  /** 이번 프레임에 들어선 단계. 들어서는 순간의 소리와 흔들림을 RoomScene이 붙인다 */
  entered: TrapStage | null = 'zoom';

  constructor(lines: readonly string[]) {
    this.lines = lines;
  }

  /** 바위가 구르기 전이라 게임을 멈춰 두는지 */
  get frozen(): boolean {
    return this.stage !== 'roll' && this.stage !== 'back' && this.stage !== 'done';
  }

  get finished(): boolean {
    return this.stage === 'done';
  }

  /** 단계 안에서 지난 몫(0~1)을 부드럽게 한 값 */
  eased(seconds: number): number {
    const t = Math.min(1, this.time / Math.max(seconds, 1e-3));
    return t * t * (3 - 2 * t);
  }

  /** rollOver는 바위가 토리에게 닿았거나 지나갔거나 사라졌는지다 */
  update(dt: number, config: GameConfig, rollOver: boolean): void {
    const { trapScene } = config;
    this.entered = null;
    this.time += dt;
    this.caption?.update(dt, config);
    switch (this.stage) {
      case 'zoom':
        if (this.time >= trapScene.zoomSeconds) this.go('line1');
        break;
      case 'line1':
      case 'line2':
        if (this.caption?.finished ?? true) this.go(this.stage === 'line1' ? 'line2' : 'quake');
        break;
      case 'quake':
        if (this.time >= trapScene.quakeSeconds) this.go('pan');
        break;
      case 'pan':
        if (this.time >= trapScene.panSeconds) this.go('hold');
        break;
      case 'hold':
        if (this.time >= trapScene.holdSeconds) this.go('roll');
        break;
      case 'roll':
        if (rollOver || this.time >= trapScene.rollMaxSeconds) this.go('back');
        break;
      case 'back':
        if (this.time >= trapScene.backSeconds) this.go('done');
        break;
      case 'done':
        break;
    }
  }

  private go(stage: TrapStage): void {
    this.stage = stage;
    this.time = 0;
    this.entered = stage;
    if (stage === 'line1' || stage === 'line2') {
      this.caption?.destroy();
      this.caption = new LineCaption(document.body, this.lines[stage === 'line1' ? 0 : 1] ?? '');
    }
  }

  destroy(): void {
    this.caption?.destroy();
    this.caption = null;
    this.stage = 'done';
  }
}
