import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import type { Box } from './opponent';

/**
 * 보스전 결투장의 장치(2026-12-16 개발 담당의 "배경 기믹도 좀 넣고"). 결투장 뒤의 거대한 기계에 달린 큰 등이 바닥을 비추고, 비춘 자리에서 가시가 솟는다.
 * 규칙은 이것 하나다. 빛은 다치지 않는 예고이고, 다치는 것은 가시다.
 * - 훑는 빛(Beam): 빛이 바닥 한쪽 끝에서 반대쪽 끝까지 훑고, leadSeconds 뒤에 가시가 같은 길을 따라 차례로 솟는다. 뛰어넘거나 대시로 지나간다.
 * - 멈춘 빛(ThornBed): 바닥을 셋으로 나눈 구역 가운데 토리가 선 곳을 비추고, 그 구역 전체에서 가시가 솟았다 들어간다. 그 구역에서 나간다.
 * 처음에는 빛 자체가 바닥을 태우는 강한 빛줄기였다. 개발 담당이 "저 강렬한 레이저는 갑자기 어디서 튀어나온 거야, 너무 갑작스러워서 당황스럽네" 하고
 * 짚어, 빛은 예고로만 쓰고 싸움에서 처음 나오기 전에 기계가 깨어나는 모습(waking)을 보여 준다.
 * 한 번에 하나씩, 보스와 차례를 나눠 움직인다. 보스가 공격하는 동안에는 시작하지 않고, 장치가 토리를 지나갈 때까지 보스가 새 공격을 시작하지
 * 않는다(busy). 겹치게 두었을 때는 실수하지 않는 봇도 빛과 번지는 가시를 함께 뛰어넘지 못해 자꾸 맞았다(2026-12-16에 잼).
 * 값은 config/opponents.ts의 bossStage, bossBeam, bossBed다.
 */

/** 빛이 토리를 이만큼(m) 지나가면 보스가 다시 공격한다 */
const PASSED = 1;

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
    /** 이만큼(초) 뒤에 차오르기 시작한다. 잇따라 오는 둘째 빛이다 */
    delay = 0,
  ) {
    this.x = from;
    this.elapsed = -delay;
  }

  get direction(): 1 | -1 {
    return this.to >= this.from ? 1 : -1;
  }

  /** 예고가 지난 몫(0~1). 1이면 바닥을 쓸고 있다 */
  get charge(): number {
    return Math.min(1, Math.max(0, this.elapsed / Math.max(this.config.bossBeam.chargeSeconds, FIXED_DT)));
  }

  get sweeping(): boolean {
    return this.charge >= 1 && !this.gone;
  }

  /** 빛이 비추는 자리. 솟는 가시(x)보다 leadSeconds만큼 앞서 같은 길을 훑고, 끝에 닿으면 거기서 기다린다 */
  get light(): number {
    const { chargeSeconds, leadSeconds, speed } = this.config.bossBeam;
    const run = Math.max(0, this.elapsed - chargeSeconds + leadSeconds) * speed;
    return this.direction > 0 ? Math.min(this.to, this.from + run) : Math.max(this.to, this.from - run);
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

export type DeviceSignal = 'machine-wake' | 'machine-lamp' | 'beam-charge' | 'beam-sweep' | 'bed-warn' | 'bed-rise';

/** 기계가 깨어나는 동안 등이 켜지는 때(지난 몫). 가운데, 왼쪽, 오른쪽 차례다(view/arenaView.ts) */
export const WAKE_LAMPS = [0.26, 0.42, 0.56] as const;

/** 이번 스텝의 싸움의 모습 */
export interface StageView {
  part: BossPart;
  /** 남은 체력의 비율 */
  health: number;
  toriX: number;
  /** 새 장치를 시작하지 않고 기다릴 때(보스가 공격하거나 굳은 동안, 토리가 묶인 동안) */
  calm: boolean;
}

export class ArenaDevices {
  beams: Beam[] = [];
  beds: ThornBed[] = [];
  /** 기계가 깨어나는 동안 지난 몫(0~1). 깨어나는 때가 아니면 null이다. 이 동안 보스는 공격하지 않고 다치는 것도 없다 */
  waking: number | null = null;
  private woke = false;
  private seen = false;
  private wakeTime = 0;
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

  /** 기계가 깨어나는 모습을 이미 본 사람에게는 다시 보여 주지 않는다(회귀해서 다시 싸울 때, state/memory.ts) */
  recall(seen: boolean): void {
    this.seen = seen;
  }

  /** 기계가 깨어나 등이 켜져 있는지 */
  get awake(): boolean {
    return this.woke;
  }

  /** 장치가 예고하는 동안. 보스가 고개를 들고 기계를 부른다(sim/opponent.ts의 calling) */
  get calling(): boolean {
    return this.beams.some(({ charge, elapsed }) => elapsed >= 0 && charge < 1) || this.beds.some(({ grown, warning }) => grown === 0 && warning < 1);
  }

  /** 깨어나는 동안이면 한 스텝 나아가고 true를 준다 */
  private wake(): boolean {
    if (this.waking === null) return false;
    const was = this.waking;
    this.wakeTime += FIXED_DT;
    this.waking = Math.min(1, this.wakeTime / Math.max(this.config.bossStage.wakeSeconds, FIXED_DT));
    for (const at of WAKE_LAMPS) if (was < at && this.waking >= at) this.signals.push('machine-lamp');
    if (this.waking < 1) return true;
    this.waking = null;
    this.rest = 0;
    return false;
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
    if (this.wake()) return;
    if (!bossStage.enabled || health > bossStage.fromHealth || this.beams.length + this.beds.length > 0) return;
    if (!this.woke) {
      if (calm) return;
      this.woke = true;
      if (bossStage.wakeSeconds > 0 && !this.seen) {
        this.waking = 0;
        this.wakeTime = 0;
        this.signals.push('machine-wake');
        return;
      }
    }
    this.rest -= FIXED_DT;
    if (this.rest > 0 || calm) return;
    this.rest = bossStage.restSeconds * (part === 3 ? bossStage.lastRestScale : 1);
    // 빛과 가시 바닥을 번갈아 쓴다. 매달린 동안에는 바위 조각이 자리를 비키게 하므로 빛만 쓴다
    const bed = part !== 2 && this.count % 2 === 1;
    this.count += 1;
    if (bed) this.raiseBed(toriX);
    else this.lightUp(toriX, part === 3);
  }

  /** 장치가 아직 토리를 지나가지 않았는지. 이 동안 보스는 새 공격을 시작하지 않는다 */
  busy(toriX: number): boolean {
    return this.waking !== null || this.beams.some(({ x, direction }) => (x - toriX) * direction < PASSED) || this.beds.some(({ grown, sharp }) => grown === 0 || sharp);
  }

  /**
   * 토리에게서 먼 쪽 끝에서 빛이 시작한다. both면 다른 등이 같은 쪽에서 pairSeconds 뒤에 한 번 더 쓴다. 어디에 서 있어도 두 빛의 사이가 같아
   * 뛰고 내려서서 다시 뛰는 박자가 된다. 양쪽 끝에서 함께 시작하게 했을 때는 서 있는 자리에 따라 한 번 뛰어서도, 두 번 뛰어서도 넘지 못했다.
   */
  private lightUp(toriX: number, both: boolean): void {
    const inset = this.config.bossBeam.width / 2;
    const [a, b] = [this.left + inset, this.right - inset];
    const far = toriX - a > b - toriX;
    this.beams.push(far ? new Beam(0, a, b, this.config) : new Beam(1, b, a, this.config));
    const { pairSeconds } = this.config.bossBeam;
    if (both) this.beams.push(far ? new Beam(1, a, b, this.config, pairSeconds) : new Beam(0, b, a, this.config, pairSeconds));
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
    this.waking = null;
  }
}
