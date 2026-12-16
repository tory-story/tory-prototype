import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';

/**
 * 토리가 맞은 순간(2026-12-16 사용자 지시). 적을 때리면 멈추고 번쩍이고 튀는데, 토리가 맞으면 화면만 조금 흔들려 맞은 줄을 몰랐다.
 * 맞으면 세상이 잠깐 멈추고(Simulation.flinch), 그동안 토리가 하얗게 번쩍이며 뒤로 젖혀져 떤다. 그 뒤 다시 맞지 않는 동안 깜빡인다.
 * 값은 config의 hurt에 있고, 여기에는 지난 시간에서 모습을 내는 계산만 둔다. 그리는 것은 view/toriView.ts와 scenes/RoomScene.ts가 한다.
 */
export interface HurtMoment {
  /** 맞은 세기(0~1). 0이면 작은 타, 1이면 큰 타다(hurtStrengthOf) */
  strength: number;
  /** 밀려나는 쪽 */
  side: 1 | -1;
  /** 맞은 뒤 지난 시간(초). 세상이 멈춘 동안에도 흐른다 */
  seconds: number;
  /** 세상이 멈추는 시간(초) */
  freeze: number;
}

/** 맞은 토리의 모습 */
export interface HurtLook {
  /** 하얗게 칠할지 */
  white: boolean;
  /** 밀려나는 쪽과, 그쪽으로 젖혀진 정도(0~1). 1이면 config의 hurt.tiltDeg만큼이다 */
  side: 1 | -1;
  lean: number;
  /** 떨어서 옆으로 어긋난 거리(m) */
  shake: number;
  /** 투명도(0~1). 다시 맞지 않는 동안 옅어졌다 짙어지기를 되풀이한다 */
  alpha: number;
}

type HurtConfig = GameConfig['hurt'];

/** 한 번에 깎인 체력의 몫(0~1)을 맞은 세기(0~1)로 바꾼다. smallShare 이하면 0, bigShare 이상이면 1이고 그 사이는 비례한다 */
export function hurtStrengthOf(share: number, { smallShare, bigShare }: HurtConfig): number {
  if (bigShare <= smallShare) return share >= bigShare ? 1 : 0;
  return Math.max(0, Math.min(1, (share - smallShare) / (bigShare - smallShare)));
}

/** 작은 타의 값과 큰 타의 값 사이에서 맞은 세기만큼 간 값 */
export function byStrength(small: number, big: number, strength: number): number {
  return small + (big - small) * strength;
}

/** 맞은 뒤 지난 시간에 보일 모습. mercy는 다시 맞지 않는 남은 시간(초)이다 */
export function hurtLookOf({ strength, side, seconds, freeze }: HurtMoment, mercy: number, hurt: HurtConfig): HurtLook {
  const size = byStrength(hurt.smallLook, 1, strength);
  const since = seconds - freeze;
  const lean = since <= 0 ? 1 : Math.max(0, 1 - since / Math.max(hurt.recoverSeconds, FIXED_DT));
  // 멈춘 동안 스텝마다 좌우로 번갈아 떨고, 멈춤이 끝날 때까지 잦아든다
  const turn = Math.round(seconds / FIXED_DT) % 2 === 0 ? 1 : -1;
  const shiver = since < 0 ? turn * (1 - seconds / freeze) : 0;
  const dim = since >= 0 && mercy > 0 && hurt.blinkSeconds > 0 && Math.floor((since + 1e-9) / hurt.blinkSeconds) % 2 === 0;
  return { white: seconds < hurt.whiteSeconds, side, lean: lean * size, shake: hurt.tremble * size * shiver, alpha: dim ? hurt.blinkAlpha : 1 };
}

/** 젖혀진 몸이 다 돌아오고 깜빡임도 끝났는지 */
export function hurtOver({ seconds, freeze }: HurtMoment, mercy: number, hurt: HurtConfig): boolean {
  return mercy <= 0 && seconds >= Math.max(hurt.whiteSeconds, freeze + hurt.recoverSeconds);
}
