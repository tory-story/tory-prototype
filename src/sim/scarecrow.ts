import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import type { Point, ScarecrowData } from '../rooms/rooms';
import type { Box } from './opponent';

/**
 * 허수아비(#1, 2026-12-15). 공격하지 않는 연습 상대라 길을 막지 않고 쓰러지지도 않는다. 꼬리에 맞으면 맞은 쪽 반대로 크게 휘청였다가
 * 흔들리며 다시 서고, 맞은 자리에서 영혼 빛이 나온다(Simulation.releaseSoul의 'scarecrow'). 하데스의 연습용 해골과 언더테일의
 * 연습용 인형처럼 반응이 큰 안전한 표적이다. 친구 인물이 쳐 보일 때도 휘청이지만 빛은 나오지 않는다(sim/friendPlay.ts).
 * 흔들림은 기둥 밑을 축으로 도는 각 하나이고, 코드가 감쇠 진동으로 옮긴다(반드시 지킬 것 4번). Phaser 없이 테스트한다.
 */
export class Scarecrow {
  readonly data: ScarecrowData;
  /** 기둥이 기운 각(라디안). +면 오른쪽으로 기운다. */
  angle = 0;
  /** 기우는 빠르기(라디안/초) */
  private spin = 0;
  /** 맞아서 번쩍이는 남은 시간(초) */
  flash = 0;
  /** 토리의 꼬리에 맞은 수 */
  hits = 0;
  /** 토리의 2타(뒤로 내려치기)에 맞았는지 */
  comboLanded = false;
  /** 이번 휘두르기에서 아직 치지 않았는지. 꼬리를 쉬면 다시 열린다(sim/breakables.ts의 SwingGate와 같은 규칙). */
  private open = true;
  private wait = 0;

  constructor(data: ScarecrowData) {
    this.data = data;
  }

  /** 꼬리가 닿으면 맞는 네모. 몸보다 좌우와 위로 reach만큼 넓다. */
  hitBox({ scarecrow }: GameConfig): Box {
    const { x, y, width, height } = this.data;
    const reach = scarecrow.reach;
    return { left: x - width / 2 - reach, right: x + width / 2 + reach, top: y - height - reach, bottom: y };
  }

  /** 맞은 자리로 보는 점(가슴 높이) */
  get chest(): Point {
    return { x: this.data.x, y: this.data.y - this.data.height * 0.6 };
  }

  /** 한 스텝. 흔들림을 감쇠 진동으로 옮긴다. */
  step({ scarecrow }: GameConfig): void {
    this.flash = Math.max(0, this.flash - FIXED_DT);
    this.wait = Math.max(0, this.wait - FIXED_DT);
    const omega = 2 * Math.PI * Math.max(0.05, scarecrow.swayHz);
    const zeta = Math.min(1, Math.max(0, scarecrow.swayDamping));
    // 반암시적 오일러. 스텝이 1/60초라 2Hz 안팎에서는 흔들림이 커지지 않는다
    this.spin += (-omega * omega * this.angle - 2 * zeta * omega * this.spin) * FIXED_DT;
    this.angle += this.spin * FIXED_DT;
  }

  /**
   * side 쪽(+1이면 오른쪽)으로 밀려 휘청인다. 겹쳐 맞으면 더 기울지만 40도를 넘지 않는다.
   * 처음 기우는 빠르기는 swayDeg만큼 기울었다 돌아오는 진동의 빠르기다.
   */
  jolt(side: number, { scarecrow }: GameConfig): void {
    const omega = 2 * Math.PI * Math.max(0.05, scarecrow.swayHz);
    const push = ((scarecrow.swayDeg * Math.PI) / 180) * omega * Math.sign(side || 1);
    this.spin = Math.max(-MAX_SPIN * omega, Math.min(MAX_SPIN * omega, this.spin + push));
    this.flash = FLASH_SECONDS;
  }

  /**
   * 토리의 꼬리. touching은 꼬리가 맞는 네모에 닿았는지, swinging은 칠 수 있는 구간인지, combo는 지금 휘두르는 것이 2타인지다.
   * 한 번 휘두를 때 한 번 맞는다. 맞았으면 true다.
   */
  strike(touching: boolean, swinging: boolean, combo: boolean, from: Point, config: GameConfig): boolean {
    if (!swinging) this.open = true;
    if (!swinging || !this.open || this.wait > 0 || !touching) return false;
    this.open = false;
    this.wait = config.duel.strikeCooldownSeconds;
    this.hits += 1;
    if (combo) this.comboLanded = true;
    this.jolt(this.data.x - from.x, config);
    return true;
  }
}

/** 기우는 빠르기의 상한. 40도 기울었다 돌아오는 진동의 빠르기다(omega를 곱해 쓴다). */
const MAX_SPIN = (40 * Math.PI) / 180;
const FLASH_SECONDS = 0.12;
