import { DEG } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { MOVES, REST_KEY } from '../config/moves';
import type { Move, MoveName } from '../config/moves';

/** 공격 동작이 몸에 시키는 것(pose.ts와 body.ts가 받는다) */
export interface BodyMove {
  /** 칠 쪽(누른 순간 보던 쪽) */
  side: 1 | -1;
  /** 방향 전환의 진행(-1~1). 동작이 몸을 돌린다. */
  turn: number;
  /** 몸통을 낮추는 거리(m), 코를 드는 각, 등이 솟는 각, 머리를 드는 각(도) */
  dy: number;
  pitch: number;
  arch: number;
  head: number;
  /** 이번 스텝에 칠 쪽으로 내미는 빠르기(m/s). 0이면 내밀지 않는다. */
  push: number;
  /** 이동 입력을 얼마나 받는지(0~1). 칠 쪽의 반대로는 움직이지도 돌아서지도 않는다. */
  steer: number;
}

/** 동작의 한 스텝 */
export interface MoveFrame {
  body: BodyMove;
  /** 꼬리 밑동이 등 뒤쪽 수평에서 든 각과 관절마다 말리는 각(도) */
  root: number;
  curl: number;
  /** 꼬리로 칠 수 있는 구간인지 */
  striking: boolean;
}

/** 0~1을 처음과 끝의 속도와 가속이 0이게 잇는다(최소 저크 곡선) */
function minJerk(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (10 - 15 * x + 6 * x * x);
}

type Channel = 'dy' | 'pitch' | 'arch' | 'head' | 'root' | 'curl';
/** 돌아서는 중에 쳤을 때 칠 쪽으로 다 돌아서는 데 쓰는 시간(반 바퀴 기준, 초). 평소의 돌아서기(move.turnSeconds)와 같다. */
const LEAD_SECONDS = 0.25;
const CHANNELS: readonly Channel[] = ['dy', 'pitch', 'arch', 'head', 'root', 'curl'];

/**
 * 공격 동작(src/config/moves.ts)을 재생한다(PLAN 7.3). Phaser도 Rapier도 쓰지 않는다.
 * 값마다 키 사이를 최소 저크 곡선(처음과 끝이 느린 곡선)으로 잇고, 받는 쪽(pose.ts, tail.ts)이 2차 추종으로 한 번 더 고른다. 콤보 구간에 공격 키를 다시 누르면 지금 동작의 잇는 자리에서 다음 동작으로 넘어간다.
 */
export class MovePlayer {
  readonly side: 1 | -1;
  private move: Move;
  private time = 0;
  /** 동작을 시작할 때 몸이 실제로 돌아 있던 정도. 돌아서는 중에 쳤으면 먼저 칠 쪽으로 다 돌아선 뒤 동작을 시작한다. */
  private startTurn: number;
  /** 다 돌아서는 데 쓰는 시간(초). 그동안 time은 음수다. */
  private lead: number;
  /** 콤보 구간에 공격 키를 다시 눌렀는지 */
  private queued = false;
  private fired = new Set<number>();
  name: MoveName;

  constructor(name: MoveName, side: 1 | -1, turn: number) {
    this.name = name;
    this.move = MOVES[name];
    this.side = side;
    this.startTurn = turn;
    this.lead = (Math.abs(side - turn) / 2) * LEAD_SECONDS;
    this.time = -this.lead;
  }

  /** 지금 동작이 시작된 뒤 지난 시간(초) */
  get elapsed(): number {
    return this.time;
  }

  /**
   * 꼬리가 방어구에 튕겼다. 남은 내밀기(push)와 예약한 다음 동작을 지워, 튕겨 밀려난 몸이 다시 앞으로 나가지 않게 한다.
   * 꼬리 자세는 끝까지 이어 그린다. 내밀기가 남아 있으면 튕겨 밀려난 속도를 덮어써 토리가 0.06m밖에 밀리지 않았다(2026-12-07).
   */
  recoil(): void {
    this.queued = false;
    this.move.keys.forEach((key, i) => {
      if (key.push) this.fired.add(i);
    });
  }

  /** 공격 키를 다시 눌렀다. 콤보 구간이면 다음 동작을 예약한다. */
  press(): void {
    const { chain } = this.move;
    if (chain && this.time >= chain.from && this.time <= chain.to) this.queued = true;
  }

  /** 스텝 하나를 진행한다. rate는 단 무기의 빠르기 배율이다(config/weapons.ts). 동작이 끝났으면 null이다. */
  step(dt: number, config: GameConfig, rate = 1): MoveFrame | null {
    const speed = Math.max(config.auto.attackSpeed * rate, 0.05);
    this.time += dt * speed;
    const { chain } = this.move;
    if (this.queued && chain && this.time >= chain.at) {
      // 앞 동작의 잇는 자리에서 다음 동작의 첫 키로 넘어간다. 다음 동작의 첫 키가 그 자세와 같게 적혀 있다.
      const over = this.time - chain.at;
      this.startTurn = this.turnAt(chain.at);
      this.lead = 0;
      this.name = chain.next;
      this.move = MOVES[chain.next];
      this.time = over;
      this.queued = false;
      this.fired = new Set();
    }
    const keys = this.move.keys;
    const last = keys[keys.length - 1];
    if (this.time > last.at) return null;

    let push = 0;
    keys.forEach((key, i) => {
      if (key.push && !this.fired.has(i) && this.time >= key.at) {
        this.fired.add(i);
        push = key.push * config.auto.lungeScale;
      }
    });
    const values = this.sample(this.time);
    const [from, to] = this.move.strike;
    return {
      body: {
        side: this.side,
        turn: this.turnAt(this.time),
        dy: values.dy,
        pitch: values.pitch,
        arch: values.arch,
        head: values.head,
        push,
        steer: config.auto.attackSteer,
      },
      root: values.root,
      curl: values.curl,
      striking: this.time >= from && this.time <= to,
    };
  }

  /** 꼬리 목표 자세(관절 각, 라디안). raisedPose와 같은 꼴이다. turn은 몸이 지금 돈 정도다. */
  static tailPose(frame: MoveFrame, links: number, turn: number): number[] {
    return Array.from({ length: links }, (_, i) => turn * (i === 0 ? frame.root - 90 : frame.curl) * DEG);
  }

  // ---- 키 ----

  /**
   * 값 하나(channel)가 정해진 키들 사이에서 time이 놓인 구간. 값마다 따로 이어서, 몸이 웅크리는 동안 돌기 시작하는 것처럼
   * 여러 값이 서로 다른 때에 움직일 수 있다. 첫 키에 없는 값은 쉬는 자세의 값에서 시작한다.
   */
  private span(channel: Channel | 'face', time: number): { from: number; to: number; t: number } {
    const points: { at: number; value: number }[] = [];
    this.move.keys.forEach((key, i) => {
      const value = key[channel];
      if (value !== undefined) points.push({ at: key.at, value });
      else if (i === 0) points.push({ at: key.at, value: REST_KEY[channel] });
    });
    let k = 0;
    while (k < points.length - 1 && time >= points[k + 1].at) k += 1;
    if (k === points.length - 1 || time <= points[0].at) {
      const held = time <= points[0].at ? points[0] : points[k];
      return { from: held.value, to: held.value, t: 0 };
    }
    const width = Math.max(points[k + 1].at - points[k].at, 1e-6);
    return { from: points[k].value, to: points[k + 1].value, t: (time - points[k].at) / width };
  }

  private sample(time: number): Record<Channel, number> {
    const out = {} as Record<Channel, number>;
    // 키 사이도 처음과 끝이 느린 곡선으로 잇는다. 곧게 이으면 키를 지나는 순간 빠르기가 꺾여 등뼈와 꼬리 끝이 튀었다(tests/motion.test.ts).
    for (const channel of CHANNELS) {
      const { from, to, t } = this.span(channel, time);
      out[channel] = from + (to - from) * minJerk(t);
    }
    return out;
  }

  /**
   * 몸이 돈 정도. 키 사이를 최소 저크 곡선으로 잇는다. 돌아서는 중에 쳤으면 먼저 그 자리에서 칠 쪽으로 다 돌아선다(time이 음수인 동안).
   * 콤보로 넘어온 동작의 첫 키는 앞 동작이 돌아 있던 자리에서 시작한다.
   */
  private turnAt(time: number): number {
    if (time < 0 && this.lead > 0) return this.startTurn + (this.side - this.startTurn) * minJerk((time + this.lead) / this.lead);
    const { from, to, t } = this.span('face', time);
    const first = this.move.keys[0].face === undefined || time < this.nextFaceKey();
    const start = first && this.lead === 0 ? this.startTurn : this.side * from;
    return start + (this.side * to - start) * minJerk(t);
  }

  /** 첫 키 다음으로 face가 정해진 키의 시간 */
  private nextFaceKey(): number {
    return this.move.keys.slice(1).find((key) => key.face !== undefined)?.at ?? Infinity;
  }
}
