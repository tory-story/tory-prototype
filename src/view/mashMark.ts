import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import { hintCode } from '../config/keys';
import { userSettings } from '../config/userSettings';
import { capLabel, keyRow } from './keyCap';
import type { KeyLabel } from './keyCap';

/**
 * 연타 표시(PLAN 2.2, 2.5). 꼬리에서 잘릴 자리 위에 고리 게이지를 띄우고, 그 위에 누를 키의 그림을 띄운다. 글은 쓰지 않는다.
 * 정리의 #2가 "꼬리 부분에 E 연타 UI"라고 적은 것이다. #2의 첫 절단(view/hazardView.ts)과 결투에서 쓰러졌을 때(view/duelView.ts)가 같이 쓴다.
 */

/** 고리는 잘릴 자리 위로 lift(m), 키 그림은 keyLift(m)만큼 띄운다. */
const GAUGE = { radius: 0.2, width: 0.07, lift: 0.5, keyLift: 0.95, back: 0x20262d, fill: 0xf2c14e, empty: 0x6a7480 };
/** 키 그림이 눌렸다 떼어지는 빠르기(1초에 바뀌는 번수). 연타하라는 뜻으로 빠르게 깜빡인다. */
const KEY_HZ = 4;
/** 한 번 누를 때 고리가 커졌다 돌아오는 시간(초) */
export const PULSE_SECONDS = 0.15;

export interface MashLook {
  /** 꼬리에서 잘릴 자리(m). 자를 구간이 없으면 꼬리 끝을 주고 fillable을 끈다. */
  at: Point;
  /** 게이지(0~1) */
  value: number;
  /** 자를 구간이 있어 게이지가 차는지. 아니면 빈 고리만 가늘게 그린다. */
  fillable: boolean;
  /** 방금 누른 뒤 남은 시간(초, PULSE_SECONDS부터 0까지) */
  pulse: number;
  /** 키 그림을 띄울지. 다 채워 자른 뒤에는 띄우지 않는다. */
  keys: boolean;
  /** 깜빡임의 박자를 재는 시간(초) */
  time: number;
}

/** 어느 키를 그릴지. E(설정 화면에서 바꿨으면 그 키)가 기본이고, 끈 때(duel.struggleOneKey)는 좌우 화살표 둘이 번갈아 눌린다. */
export function mashKeys({ duel }: GameConfig): readonly KeyLabel[] {
  return duel.struggleOneKey ? [capLabel(hintCode(userSettings().keys, 'interact', false))] : ['left', 'right'];
}

export function drawMashMark(g: Phaser.GameObjects.Graphics, config: GameConfig, look: MashLook): void {
  const { at, value, fillable, pulse, keys, time } = look;
  const radius = toPx(GAUGE.radius * (1 + 0.3 * (pulse / PULSE_SECONDS)));
  const [x, y] = [toPx(at.x), toPx(at.y - GAUGE.lift)];
  g.lineStyle(toPx(GAUGE.width), GAUGE.back, 0.75);
  g.strokeCircle(x, y, radius);
  if (!fillable || value <= 0) {
    g.lineStyle(toPx(GAUGE.width) * 0.4, GAUGE.empty, 0.9);
    g.strokeCircle(x, y, radius);
  } else {
    g.lineStyle(toPx(GAUGE.width), GAUGE.fill, 1);
    g.beginPath();
    g.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + value * Math.PI * 2, false);
    g.strokePath();
  }
  if (!keys || !fillable) return;
  const labels = mashKeys(config);
  const beat = Math.floor(time * KEY_HZ) % 2;
  // 꾹 눌러 자를 때(PLAN 6.4)는 눌린 채인 E 하나를 띄운다. 연타로 채울 때는 키 하나면 눌렸다 떼어지고, 둘이면 번갈아 눌린다
  const { duel } = config;
  const hold = duel.struggleOneKey && duel.struggleHoldSeconds > 0 && !duel.struggleMash;
  const pressed = labels.map((_, i) => (hold ? true : labels.length === 1 ? beat === 0 : beat === i));
  keyRow(g, { x: at.x, y: at.y - GAUGE.keyLift }, labels, pressed);
}
