import { CRITTER_CANVAS } from '../art/critter';
import { ease } from '../art/ink';
import type { GuardData, Point } from '../rooms/rooms';

// 몬스터의 캔버스를 놓는 셈. 그리는 파일(guardView.ts)은 Phaser를 불러와 Node에서 열리지 않으므로, 테스트와 확인 그림 도구가 쓰는 것을 여기에 둔다.

/** 쓰러져 넘어가는 시간과 그 뒤 흐려져 사라지는 시간(초) */
export const GUARD_FALL = { topple: 0.5, fade: 1 };
/**
 * 몬스터의 캔버스 한 변(m)과 그 가운데의 자리. 몸 가운데에서 앞으로 ahead만큼, 발밑에서 위로 키의 up배만큼 옮긴 곳이 가운데이고,
 * 뒤로 넘어가면 가운데도 뒤로 back만큼 따라간다. 그림은 뒤로 꼬리 끝까지 1.5m, 앞으로 달려든 주둥이와 그 앞의 결까지 1.9m,
 * 위로 펼친 목도리의 빛까지 2.7m를 쓰고(키 1.8m일 때), 누우면 머리가 뒤로 1.8m까지 간다. 모든 단계를 잘게 훑어 재면
 * 어느 쪽이든 캔버스의 가장자리까지 0.2m 넘게 남는다(2026-12-07). 자세나 목도리의 크기를 고쳐 그림이 캔버스를 벗어나면 테스트가 잡는다.
 */
export const GUARD_CANVAS = { size: 3.8, ahead: 0.2, up: 0.58, back: 0.3 };

/** 몬스터의 캔버스가 놓이는 가운데(m). fall은 뒤로 넘어간 정도(0~1)다. 그림이 캔버스를 벗어나지 않는지도 이 자리로 잰다(tests/guardArt.test.ts). */
export function guardCanvasCenter(data: Pick<GuardData, 'x' | 'y' | 'height' | 'facing'>, fall: number): Point {
  return { x: data.x + data.facing * (GUARD_CANVAS.ahead - GUARD_CANVAS.back * ease(fall)), y: data.y - data.height * GUARD_CANVAS.up };
}

/**
 * 작은 몬스터의 캔버스 가운데(m). 그림은 몸 가운데에서 뒤로 꼬리 끝과 달릴 때의 흙먼지 결까지 1.1m, 앞으로 뿔 끝까지 0.7m,
 * 발밑에서 위로 1m 안쪽을 쓴다(설계 키일 때). 몸 가운데에서 뒤로 back, 발밑에서 위로 up만큼 옮긴 곳을 가운데로 둔다.
 * 그림이 캔버스 안에 드는지는 tests/critterArt.test.ts가 잰다.
 */
export function critterCanvasCenter(at: { x: number; y: number; facing: number }): Point {
  return { x: at.x - at.facing * CRITTER_CANVAS.back, y: at.y - CRITTER_CANVAS.up };
}
