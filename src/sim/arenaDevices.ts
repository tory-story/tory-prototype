import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import type { Box } from './opponent';

/**
 * 보스전 결투장의 장치(2026-12-16 개발 담당의 "배경 기믹도 좀 넣고"). 결투장 뒤의 거대한 기계가 싸움에 끼어든다.
 * - 빛(Beam): 기계의 큰 등이 켜지고(예고), 바닥 한쪽 끝에 빛이 떨어진 뒤 반대쪽 끝까지 바닥을 쓸고 간다. 뛰어넘거나 대시로 지나간다.
 * - 가시 바닥(ThornBed): 바닥을 셋으로 나눈 구역 가운데 토리가 선 곳이 들썩이고(예고), 가시가 솟았다 들어간다. 그 구역에서 나간다.
 * 한 번에 하나씩, 보스의 공격과 따로 움직인다. 보스가 굳어 있거나 포효하는 동안, 토리가 묶인 동안에는 새로 시작하지 않는다. 빈틈은 피해서 얻은
 * 것이라 장치가 빼앗지 않는다. 값은 config/opponents.ts의 bossStage, bossBeam, bossBed다.
 */

/** 싸움의 어디인지. 1은 바닥에서 싸우는 앞부분, 2는 덩굴에 매달린 동안, 3은 다시 내려와 싸우는 끝이다 */
export type BossPart = 1 | 2 | 3;

/** 바닥을 쓸고 가는 빛 하나. lamp는 켜진 등(0이 왼쪽)이다 */
export class Beam {
  elapsed = 0;
  gone = false;
  x: number;
  constructor(
    readonly lamp: 0 | 1,
    readonly from: number,
    readonly to: number,
    private readonly config: GameConfig,
  ) {
    this.x = from;
  }

  get direction(): 1 | -1 {
    return this.to >= this.from ? 1 : -1;
  }

  /** 예고가 지난 몫(0~1). 1이면 바닥을 쓸고 있다 */
  get charge(): number {
    return Math.min(1, this.elapsed / Math.max(this.config.bossBeam.chargeSeconds, FIXED_DT));
  }

  get sweeping(): boolean {
    return this.charge >= 1 && !this.gone;
  }

  step(): void {
    const swept = this.sweeping;
    this.elapsed += FIXED_DT;
    if (!swept) return;
    this.x += this.direction * this.config.bossBeam.speed * FIXED_DT;
    if ((this.to - this.x) * this.direction <= 0) this.gone = true;
  }

  box(floorY: number): Box {
    const { width, height } = this.config.bossBeam;
    return { left: this.x - width / 2, right: this.x + width / 2, top: floorY - height, bottom: floorY };
  }
}

/** 가시가 솟는 바닥 한 구역 */
export class ThornBed {
  elapsed = 0;
  constructor(
    readonly left: number,
    readonly right: number,
    private readonly config: GameConfig,
  ) {}

  /** 예고가 지난 몫(0~1) */
  get warning(): number {
    return Math.min(1, this.elapsed / Math.max(this.config.bossBed.warnSeconds, FIXED_DT));
  }

  /** 가시가 솟은 정도(0~1). 예고가 끝나면 빠르게 솟고, upSeconds 뒤에 들어간다 */
  get grown(): number {
    const { warnSeconds, riseSeconds, upSeconds, sinkSeconds } = this.config.bossBed;
    const t = this.elapsed - warnSeconds;
    if (t <= 0) return 0;
    if (t < riseSeconds) return t / riseSeconds;
    if (t < riseSeconds + upSeconds) return 1;
    return Math.max(0, 1 - (t - riseSeconds - upSeconds) / Math.max(sinkSeconds, FIXED_DT));
  }

  /** 닿으면 찔리는 동안. 솟는 순간부터 들어가기 시작할 때까지다 */
  get sharp(): boolean {
    const { warnSeconds, riseSeconds, upSeconds } = this.config.bossBed;
    const t = this.elapsed - warnSeconds;
    return t > 0 && t < riseSeconds + upSeconds;
  }

  get gone(): boolean {
    const { warnSeconds, riseSeconds, upSeconds, sinkSeconds } = this.config.bossBed;
    return this.elapsed >= warnSeconds + riseSeconds + upSeconds + sinkSeconds;
  }

  step(): void {
    this.elapsed += FIXED_DT;
  }

  box(floorY: number): Box {
    return { left: this.left, right: this.right, top: floorY - this.config.bossBed.height * Math.min(1, this.grown), bottom: floorY };
  }
}

export type DeviceSignal = 'beam-charge' | 'beam-sweep' | 'bed-warn' | 'bed-rise';

/** 이번 스텝의 싸움의 모습 */
export interface StageView {
  part: BossPart;
  /** 남은 체력의 비율 */
  health: number;
  toriX: number;
  /** 새 장치를 시작하지 않고 기다릴 때(보스가 굳거나 포효하는 동안, 토리가 묶인 동안) */
  calm: boolean;
}

export class ArenaDevices {
  beams: Beam[] = [];
  beds: ThornBed[] = [];
  private rest: number;
  private count = 0;
  private part: BossPart = 1;
  private readonly signals: DeviceSignal[] = [];

  constructor(
    private readonly config: GameConfig,
    private readonly left: number,
    private readonly right: number,
  ) {
    this.rest = config.bossStage.firstSeconds;
  }

  step({ part, health, toriX, calm }: StageView): void {
    const { bossStage } = this.config;
    // 부분이 넘어가면 잠깐 쉬었다가 그 부분의 첫 장치를 쓴다
    if (part !== this.part) {
      this.part = part;
      this.count = 0;
      this.rest = bossStage.firstSeconds;
    }
    for (const beam of this.beams) {
      const was = beam.sweeping;
      beam.step();
      if (!was && beam.sweeping) this.signals.push('beam-sweep');
    }
    for (const bed of this.beds) {
      const was = bed.sharp;
      bed.step();
      if (!was && bed.sharp) this.signals.push('bed-rise');
    }
    this.beams = this.beams.filter(({ gone }) => !gone);
    this.beds = this.beds.filter(({ gone }) => !gone);
    if (!bossStage.enabled || health > bossStage.fromHealth || this.beams.length + this.beds.length > 0) return;
    this.rest -= FIXED_DT;
    if (this.rest > 0 || calm) return;
    this.rest = bossStage.restSeconds * (part === 3 ? bossStage.lastRestScale : 1);
    // 빛과 가시 바닥을 번갈아 쓴다. 매달린 동안에는 바위 조각이 자리를 비키게 하므로 빛만 쓴다
    const bed = part !== 2 && this.count % 2 === 1;
    this.count += 1;
    if (bed) this.raiseBed(toriX);
    else this.lightUp(toriX, part === 3);
  }

  /** 토리에게서 먼 쪽 끝에서 빛이 시작한다. both면 양쪽 끝에서 함께 시작해 엇갈려 지나간다 */
  private lightUp(toriX: number, both: boolean): void {
    const inset = this.config.bossBeam.width / 2;
    const [a, b] = [this.left + inset, this.right - inset];
    const far = toriX - a > b - toriX;
    this.beams.push(far ? new Beam(0, a, b, this.config) : new Beam(1, b, a, this.config));
    if (both) this.beams.push(far ? new Beam(1, b, a, this.config) : new Beam(0, a, b, this.config));
    this.signals.push('beam-charge');
  }

  private raiseBed(toriX: number): void {
    const { zones } = this.config.bossBed;
    const width = (this.right - this.left) / Math.max(1, zones);
    const at = Math.min(zones - 1, Math.max(0, Math.floor((toriX - this.left) / width)));
    this.beds.push(new ThornBed(this.left + at * width, this.left + (at + 1) * width, this.config));
    this.signals.push('bed-warn');
  }

  takeSignals(): DeviceSignal[] {
    return this.signals.splice(0);
  }

  clear(): void {
    this.beams = [];
    this.beds = [];
  }
}
