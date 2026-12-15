import type { GameConfig } from '../config/defaults';
import type { Point, RoomData } from '../rooms/rooms';
import { sceneAt } from '../rooms/scenes';
import type { Hazards } from './hazards';

/**
 * 길의 위험이 내는 조짐의 크기(2026-12-14 팀 회의). rumble은 땅 울림 소리의 크기(0~1)이고 shake는 화면 흔들림의 폭이다.
 * 토리(tori는 몸통 중심)가 있는 장면의 위험만 센다. 방의 위험을 모두 세었더니 굴러오는 바위를 두고 다음 맵으로 넘어가도 화면이
 * 계속 흔들리고 땅이 울렸다(2026-12-15 개발 담당, known-issues 129번).
 */
export function groundRumble(room: RoomData, hazards: Hazards, tori: Point, { hazard }: GameConfig): { rumble: number; shake: number } {
  const here = sceneAt(room, tori)?.number ?? null;
  const near = (point: Point): boolean => (sceneAt(room, point)?.number ?? null) === here;
  let rumble = 0;
  let shake = 0;
  for (const boulder of hazards.boulders) {
    if (!near(boulder)) continue;
    if (boulder.phase === 'warning') {
      const t = Math.min(1, boulder.warned / Math.max(hazard.boulderWarnSeconds, 1e-3));
      rumble = Math.max(rumble, 0.4 + 0.6 * t);
      shake = Math.max(shake, hazard.boulderWarnShake * (0.4 + 0.6 * t));
    } else if (boulder.phase === 'rolling' && !hazards.cut) {
      rumble = 1;
      shake = Math.max(shake, hazard.boulderRollShake);
    }
  }
  for (const trap of hazards.traps) {
    // 덫의 자리는 뿌리의 땅에서 조금 위로 잰다. 땅 윗면은 맵 그림의 아래 끝에 닿아 있을 수 있다
    if (!trap.stirring || !near({ x: trap.root.x, y: trap.root.y - 0.1 })) continue;
    rumble = Math.max(rumble, 0.35);
    shake = Math.max(shake, hazard.trapStirShake);
  }
  return { rumble, shake };
}
