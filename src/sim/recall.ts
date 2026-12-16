import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import type { Point } from '../rooms/rooms';
import type { InputState } from './inputState';

/** 한 스텝의 토리 */
export interface Moment {
  /** 몸통 가운데 */
  at: Point;
  facing: 1 | -1;
  health: number;
  grounded: boolean;
}

/** 돌아갈 수 있는 지난 토리 하나(잔상) */
export interface Echo {
  /** 몇 번째 거리인지(0이 가장 가까운 때). 한 번 쓴 거리는 그 판에서 다시 나오지 않는다(recall.oncePerGhost) */
  slot: number;
  /** 돌아갈 순간이 기록의 몇 번째 스텝인지. 체력은 이 순간의 것이다 */
  index: number;
  /** 설 자리를 가져온 순간. 공중이던 순간이면 그 앞에 마지막으로 디딘 순간이고, 아니면 index와 같다. 돌아가면 기록도 여기까지만 남는다 */
  stand: number;
  /** 돌아가서 설 자리(몸통 가운데). stand의 자리이고, 디딜 것이 사라졌으면 아래 바닥이다 */
  at: Point;
  facing: 1 | -1;
  health: number;
}

/** idle은 평소, choosing은 세상이 거의 멈추고 잔상을 고르는 위기, returning은 고른 자리로 되감는 동안이다 */
export type RecallPhase = 'idle' | 'choosing' | 'returning';

/** 한 스텝에 일어난 일. move는 다른 잔상으로 옮김, go는 고름, lapse는 고르지 않은 채 시간이 다 됨, arrive는 지난 자리에 닿음 */
export type RecallEvent = 'move' | 'go' | 'lapse' | 'arrive';

/** 이만큼(초) 안에 있는 두 잔상은 같은 때로 보고 가까운 거리 하나만 남긴다. 싸움이 막 10초를 넘겼을 때 10초 전과 싸움의 시작이 나란히 서지 않게 한다 */
const SAME_SECONDS = 1;
/** 고르지 않아 시간이 다 된 뒤 이만큼(초)은 위기를 다시 열지 않는다. 멈춰 있던 그 공격이 그대로 들어온다 */
const LAPSE_SECONDS = 0.5;

/**
 * 잔상을 골라 돌아가는 회귀(2026-12-16 개발 담당, PLAN 6절). 맞으면 쓰러질 공격이 닿기 직전에 세상이 거의 멈추고, 10초, 20초, 30초 전 토리의
 * 자리에 잔상이 켜진다. 하나를 고르면 토리만 그때의 자리와 체력으로 돌아가고 상대, 장치, 문, 무기는 지금 그대로다.
 * 여기에는 토리의 기록과 고르는 차례만 있다. 들어오는 타를 붙잡는 것은 sim/duel.ts가, 토리를 옮기는 것은 Simulation이 한다. Phaser 없이 돈다.
 *
 * 위기의 시간은 실제 시간이다. 세상은 그동안 recall.slow만큼만 흐르므로, 쌓인 몫(creep)이 한 스텝이 될 때마다 Simulation이 세상을 한 스텝 보낸다.
 */
export class Recall {
  phase: RecallPhase = 'idle';
  /** 고를 수 있는 잔상. 가까운 때부터다 */
  echoes: readonly Echo[] = [];
  /** 고르고 있는 잔상이 echoes의 몇 번째인지 */
  selected = 0;
  /** 지금 단계에 들어온 뒤 실제로 지난 시간(초) */
  elapsed = 0;
  /** 시간을 재지 않고 기다리는지(맨 처음 위기) */
  patient = false;
  /** 세상을 한 스텝 보낼 때까지 쌓인 몫(0~1). 위기 동안 그리는 자리도 이만큼 나아간다 */
  creep = 0;

  private readonly moments: Moment[] = [];
  /** 지난 스텝에 누르고 있던 쪽. 새로 누른 것만 받는다 */
  private side = 0;
  /** 위기를 다시 열지 않는 남은 시간(초) */
  private quiet = 0;

  get active(): boolean {
    return this.phase !== 'idle';
  }

  /** 마지막으로 적은 스텝. 적은 것이 없으면 -1이다 */
  get now(): number {
    return this.moments.length - 1;
  }

  /** 고르고 있거나 고른 잔상 */
  get echo(): Echo | null {
    return this.echoes[this.selected] ?? null;
  }

  /** 위기를 열 수 있는지. 방금 고르지 않고 흘려보냈으면 잠시 열지 않는다 */
  get ready(): boolean {
    return this.phase === 'idle' && this.quiet <= 0 && this.moments.length > 0;
  }

  /** 적어 둔 순간. 범위를 벗어나면 양 끝의 것을 준다 */
  momentAt(index: number): Moment | null {
    return this.moments[Math.max(0, Math.min(this.now, Math.round(index)))] ?? null;
  }

  /** 세상의 한 스텝이 끝난 토리를 적는다 */
  record(moment: Moment): void {
    this.moments.push(moment);
    this.quiet = Math.max(0, this.quiet - FIXED_DT);
  }

  /** 기록을 지운다. 싸움이 시작되거나 끝났을 때, 방을 다시 만들 때 부른다 */
  forget(): void {
    this.moments.length = 0;
    this.quiet = 0;
    this.close();
  }

  /**
   * 위기를 연다. used는 이미 쓴 거리이고, land는 그 자리에 섰을 때의 몸통 가운데를 준다(디딜 것이 사라졌으면 아래 바닥).
   * 고를 잔상이 없으면 열지 않고 false를 준다.
   */
  open(used: readonly number[], patient: boolean, { recall }: GameConfig, land: (at: Point) => Point): boolean {
    const spans = [recall.nearSeconds, recall.middleSeconds, recall.farSeconds];
    const echoes: Echo[] = [];
    spans.forEach((seconds, slot) => {
      if (recall.oncePerGhost && used.includes(slot)) return;
      // 싸움이 시작되기 전이면 싸움이 시작된 순간이다
      const index = Math.max(0, this.now - Math.round(seconds / FIXED_DT));
      if (echoes.some((echo) => Math.abs(echo.index - index) * FIXED_DT < SAME_SECONDS)) return;
      const moment = this.moments[index];
      if (!moment) return;
      let stand = index;
      while (stand > 0 && !this.moments[stand].grounded) stand -= 1;
      const { at, facing } = this.moments[stand];
      echoes.push({ slot, index, stand, at: land(at), facing, health: moment.health });
    });
    if (echoes.length === 0) return false;
    this.echoes = echoes;
    this.selected = 0;
    this.patient = patient;
    this.creep = 0;
    // 위기 앞에서부터 누르고 있던 이동 키는 새로 누른 것으로 치지 않는다
    this.side = Number.NaN;
    this.enter('choosing');
    return true;
  }

  /** 위기나 되감기의 한 스텝(실제 시간). 왼쪽은 더 먼 때, 오른쪽은 가까운 때로 가고 E로 정한다 */
  step(input: InputState, { recall }: GameConfig): RecallEvent | null {
    this.elapsed += FIXED_DT;
    if (this.phase === 'returning') return this.elapsed + 1e-9 >= this.returnSeconds(recall) ? 'arrive' : null;
    if (this.phase !== 'choosing') return null;
    // 다가오는 공격은 고를 시간만큼만 다가온다. 시간을 재지 않는 위기에서는 코앞에서 멈춘 채 기다린다
    if (this.elapsed <= recall.chooseSeconds + 1e-9) this.creep += Math.max(0, recall.slow);

    const side = Math.abs(input.moveX) > 0.5 ? Math.sign(input.moveX) : 0;
    const fresh = side !== 0 && side !== this.side && !Number.isNaN(this.side);
    this.side = side;
    if (this.elapsed + 1e-9 >= recall.lockSeconds) {
      if (input.pressed.interact) {
        this.enter('returning');
        return 'go';
      }
      const next = Math.max(0, Math.min(this.echoes.length - 1, this.selected - side));
      if (fresh && next !== this.selected) {
        this.selected = next;
        return 'move';
      }
    }
    if (this.patient || this.elapsed + 1e-9 < recall.chooseSeconds) return null;
    this.quiet = LAPSE_SECONDS;
    this.close();
    return 'lapse';
  }

  /** 세상을 한 스텝 보낼 때가 됐으면 쌓인 몫에서 빼고 true를 준다 */
  takeWorldStep(): boolean {
    if (this.phase !== 'choosing' || this.creep < 1 - 1e-9) return false;
    this.creep = Math.max(0, this.creep - 1);
    return true;
  }

  /** 고른 자리에 닿았다. 기록을 그 순간까지만 남겨, 다음 위기의 10초 전이 토리가 실제로 겪은 10초 전이 되게 한다 */
  arrive(): void {
    const { echo } = this;
    if (echo) this.moments.length = Math.min(this.moments.length, echo.stand + 1);
    this.close();
  }

  /** 고른 때까지 되감는 데 걸리는 시간(초). 먼 때일수록 오래 걸리지만 거리만큼 길어지지는 않는다 */
  returnSeconds({ returnSeconds }: GameConfig['recall']): number {
    const { echo } = this;
    const span = echo ? (this.now - echo.index) * FIXED_DT : 0;
    return returnSeconds * Math.sqrt(Math.max(1, span) / 10);
  }

  /**
   * 되감는 동안 토리가 지나는 자리(몸통 가운데)와 그 순간의 번호. 되감지 않으면 null이다. 디딜 발판이 사라져 잔상이 아래로 내려앉았으면(Echo.at)
   * 끝에 가서 그 자리로 모인다.
   */
  rewindSpot(config: GameConfig): (Point & { index: number }) | null {
    const { echo } = this;
    const share = this.rewound(config);
    if (share === null || !echo) return null;
    return this.spotBetween(this.now, echo, share);
  }

  /** 순간 from에서 잔상까지 지나온 길을 share(0~1)만큼 거꾸로 간 자리 */
  spotBetween(from: number, echo: Echo, share: number): Point & { index: number } {
    const index = Math.round(from + (echo.stand - from) * share);
    const { at } = this.moments[Math.max(0, Math.min(this.now, index))];
    const end = this.moments[echo.stand].at;
    const settle = share ** 4;
    return { index, x: at.x + (echo.at.x - end.x) * settle, y: at.y + (echo.at.y - end.y) * settle };
  }

  /** 되감기가 얼마나 왔는지(0~1). 천천히 떠나 빠르게 지나고 천천히 닿는다. 되감지 않으면 null이다 */
  rewound({ recall }: GameConfig): number | null {
    if (this.phase !== 'returning') return null;
    const t = Math.min(1, this.elapsed / Math.max(this.returnSeconds(recall), 1e-3));
    return t * t * (3 - 2 * t);
  }

  private enter(phase: RecallPhase): void {
    this.phase = phase;
    this.elapsed = 0;
  }

  private close(): void {
    this.enter('idle');
    this.echoes = [];
    this.selected = 0;
    this.patient = false;
    this.creep = 0;
  }
}
