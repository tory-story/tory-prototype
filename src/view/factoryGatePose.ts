import { FACTORY_GATE } from '../config/factoryGateLook';

/** 폐품공장 철문의 모습을 시간과 깎인 체력으로 셈한다. 그리기(view/factoryGateView.ts)와 나눠 Node에서 테스트한다(known-issues 203번). */

/** 문이 부서진 정도. 각은 도, drop은 그림 px */
export interface GateStep {
  open: number;
  lean: number;
  tilt: number;
  drop: number;
}

export interface LeafPose {
  /** 그림의 가로와 세로 배율 */
  scaleX: number;
  scaleY: number;
  /** 바깥 아래 모서리를 축으로 안쪽으로 기운 각(라디안) */
  lean: number;
  /** 1이면 그림 그대로, 0이면 검다 */
  shade: number;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const mixStep = (a: GateStep, b: GateStep, t: number): GateStep => ({
  open: lerp(a.open, b.open, t),
  lean: lerp(a.lean, b.lean, t),
  tilt: lerp(a.tilt, b.tilt, t),
  drop: lerp(a.drop, b.drop, t),
});

/** 깎인 체력의 몫(0이면 멀쩡, 1이면 부서짐)에 맞는 모습. 센 무기로 한 번에 많이 깎아도 그만큼 건너뛴다 */
export function stepAt(damage: number): GateStep {
  const { steps } = FACTORY_GATE;
  const at = Math.min(Math.max(damage, 0) * 4, steps.length - 1);
  const i = Math.min(Math.floor(at), steps.length - 2);
  return mixStep(steps[i], steps[i + 1], at - i);
}

/** 0에서 1로 가며 끝에서 조금 지나쳤다 돌아온다 */
export function settle(t: number, overshoot: number): number {
  const u = Math.min(Math.max(t, 0), 1) - 1;
  return 1 + (overshoot + 1) * u ** 3 + overshoot * u ** 2;
}

/** 서 있는 문짝. 안쪽으로 밀린 만큼 폭이 좁아 보이고 어두워진다 */
export function standingLeaf({ open, lean }: GateStep, right: boolean): LeafPose {
  const share = right ? FACTORY_GATE.rightShare : 1;
  return { scaleX: 1 - open * share, scaleY: 1, lean: (lean * share * Math.PI) / 180, shade: 1 - open * share * 0.7 };
}

/** 부서진 뒤 seconds초가 지난 문짝. 아래 끝을 축으로 안쪽(화면에서 멀어지는 쪽)으로 쓰러져 바닥에 눕는다 */
export function fallingLeaf(seconds: number, right: boolean): LeafPose {
  const { fall, steps } = FACTORY_GATE;
  const from = standingLeaf(steps[steps.length - 1], right);
  const t = Math.min(Math.max((seconds - (right ? fall.lag : 0)) / fall.seconds, 0), 1);
  // 넘어가기 시작할 때는 느리고 바닥에 닿을 때 가장 빠르다
  const angle = t ** 2.4 * Math.acos(fall.flat);
  return {
    scaleX: lerp(from.scaleX, 0.96, t),
    scaleY: Math.cos(angle),
    lean: from.lean * (1 - t),
    shade: lerp(from.shade, fall.shade, t),
  };
}
