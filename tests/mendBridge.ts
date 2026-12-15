import { GI_BRIDGE_GAP } from '../src/rooms/giSection';
import type { RoomData } from '../src/rooms/rooms';

const m = (px: number): number => px / 150;

/**
 * #3 다리의 끊긴 자리(2026-12-15)를 메운 방. 다리를 건너는 일과 상관없는 것(장면 전환, 먼 곳까지 걷는 경로)을 보는 테스트가 쓴다.
 * 끊긴 자리를 넘는 것은 tests/bridge.test.ts와 tests/hazards.test.ts의 "처음부터 #4까지"가 본다.
 */
export function mendBridge(room: RoomData): RoomData {
  const { left, right, deck } = GI_BRIDGE_GAP;
  const patch = {
    points: [
      { x: m(left), y: m(deck) },
      { x: m(right), y: m(deck) },
      { x: m(right), y: m(1000) },
      { x: m(left), y: m(1000) },
    ],
    surface: 'normal' as const,
    look: 'picture' as const,
  };
  return { ...room, terrain: [...room.terrain, patch], pits: (room.pits ?? []).filter(({ collapse }) => !collapse) };
}
