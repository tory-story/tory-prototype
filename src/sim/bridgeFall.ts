import type { GameConfig } from '../config/defaults';
import type { PitData, Point } from '../rooms/rooms';

/**
 * #3의 끊긴 다리에 빠진 뒤(2026-12-15 개발 담당, 새 계획 6.1과 8.2의 #3). 빠진 순간부터 남은 다리가 무너지는 장면이 끝날 때까지 센다.
 * 그동안 조작을 막고, 장면 끝의 bridge.darkSeconds 동안 화면이 검게 닫힌다. 장면이 끝나면 시뮬레이션이 꼬리 게이지를 보고
 * 회귀하거나(불빛 하나를 써서 다리 앞에 다시 선다) 탈락시킨다.
 * 연출 담당의 영상을 트는 동안에는 그리기 쪽이 held를 켜 두어, 영상이 끝날 때까지 장면을 끝내지 않는다(ui/cutscene.ts).
 */
export class BridgeFall {
  /** 빠진 구덩이. 장면 중이 아니면 null이다. */
  pit: PitData | null = null;
  /** 빠지고 나서 지난 시간(초) */
  seconds = 0;
  /** 빠진 순간 토리의 몸통 자리. 카메라가 이 자리에 멈춘다. */
  at: Point = { x: 0, y: 0 };
  /** 영상을 트는 동안 그리기 쪽이 켠다. 켜 있는 동안은 장면이 끝나지 않는다. */
  held = false;
  /** 영상이 끝났다. 자리표시의 길이(bridge.sceneSeconds)를 기다리지 않고 장면을 끝낸다. 화면은 깜깜한 채다. */
  ended = false;

  get active(): boolean {
    return this.pit !== null;
  }

  start(pit: PitData, at: Point): void {
    this.pit = pit;
    this.seconds = 0;
    this.at = { ...at };
    this.held = false;
    this.ended = false;
  }

  /** 시간을 더하고, 장면이 끝났으면 true를 준다. */
  advance(dt: number, { bridge }: GameConfig): boolean {
    if (!this.pit) return false;
    this.seconds += dt;
    return !this.held && (this.ended || this.seconds + 1e-9 >= bridge.sceneSeconds);
  }

  /** 장면 끝에서 화면이 닫힌 정도(0~1). 영상을 트는 동안에는 영상이 화면을 덮으므로 그대로 둔다. */
  darkness({ bridge }: GameConfig): number {
    if (!this.pit) return 0;
    if (this.ended) return 1;
    const from = bridge.sceneSeconds - bridge.darkSeconds;
    if (bridge.darkSeconds <= 1e-6) return this.seconds >= bridge.sceneSeconds ? 1 : 0;
    return Math.max(0, Math.min(1, (this.seconds - from) / bridge.darkSeconds));
  }

  stop(): void {
    this.pit = null;
    this.seconds = 0;
    this.held = false;
    this.ended = false;
  }
}
