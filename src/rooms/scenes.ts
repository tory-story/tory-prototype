import { LEARNED } from '../state/memory';
import type { GameState } from '../state/schema';
import { backdropAt } from './mapSheet';
import type { Point, RoomData, SceneData } from './rooms';

/**
 * 장면 목록을 읽는 계산(PLAN 2.8, 10절 묶음 카). 장면은 저장, 배치, 디버그의 단위이고 방 데이터(RoomData.scenes)에 적혀 있다.
 * Phaser 없이 Node에서 테스트한다(CLAUDE.md 반드시 지킬 것 5번). 길이는 미터이고 y는 아래로 커진다.
 */

/** 그 번호의 장면. 장면 목록이 없는 방이거나 없는 번호면 undefined다. */
export function findScene(room: RoomData, number: number): SceneData | undefined {
  return room.scenes?.find((scene) => scene.number === number);
}

/** 방 좌표의 한 점이 든 장면. 그 자리의 맵 그림(겹치면 위에 그려진 그림)이 어느 장면의 것인지로 정한다. 길에 들지 않는 그림이나 그림 밖이면 null이다. */
export function sceneAt(room: RoomData, point: Point): SceneData | null {
  const picture = backdropAt(room, point);
  if (!picture) return null;
  return room.scenes?.find(({ pictures }) => pictures.includes(picture.file)) ?? null;
}

/** 몸통 중심이 저장 지점의 네모 안에 있는지 */
export function inSaveArea({ save, alsoSave = [] }: SceneData, { x, y }: Point): boolean {
  if (!save) return false;
  return [save, ...alsoSave].some((area) => x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height);
}

/** 걸어서 장면에 왔을 때의 상태에서 장면 목록이 정하는 부분 */
export type ArrivalState = Pick<
  GameState,
  | 'room'
  | 'checkpoints'
  | 'talkedTo'
  | 'duelsWon'
  | 'keys'
  | 'weapon'
  | 'weaponSpots'
  | 'guardsDown'
  | 'wallsOpened'
  | 'rewinds'
  | 'lights'
  | 'memory'
>;

/**
 * 처음부터 걸어서 그 장면의 입구에 왔을 때의 상태(디버그의 장면 건너뛰기, PLAN 10절 묶음 카). 없는 장면이면 null이다.
 * 장면 번호가 길을 가는 순서라서, 번호가 그 장면 이하인 저장 지점은 모두 지난 것으로 적고, 앞 장면에서 문을 여는 인물에게는 말을 건 것으로 적는다.
 * 문이 없는 인물에게 말을 걸었는지는 길을 가는 데 상관이 없어 적지 않는다. 회귀 횟수는 장면의 arrivalRewinds이고, 켜진 꼬리 불빛은
 * 처음 불빛 수(fullSections, 꼬리 가시 수)에서 그만큼 뺀 값이다. 꼬리 게이지는 비어 있다. 대시가 열렸는지는 회귀 횟수에서 읽으므로(묶음 타) 따로 채우지 않는다.
 * 앞 장면의 결투는 이긴 것으로, 앞 장면의 열쇠는 얻은 것으로 적는다(묶음 파. #9부터는 #8의 결투를 이기고 열쇠를 지닌 상태다).
 * 앞 장면의 경비 몬스터는 쓰러뜨린 것으로, 앞 장면의 덩굴 벽은 연 것으로 적는다(묶음 거, 너). 무기는 앞 장면의 것을 길을 가는 순서대로 집은 것으로 본다. 마지막에 집은 것을
 * 달고 있고, 그 앞의 것은 다음 무기를 집을 때 그 자리에 놓고 왔다(바꿔 달면 달고 있던 것이 집은 무기의 자리에 놓인다).
 * 앞 장면에서 알려 주는 조작(RoomData.lessons)은 배운 것으로 적어, 건너뛴 뒤에 되돌아가도 키 그림이 다시 뜨지 않는다.
 */
export function arrivalState(room: RoomData, number: number, fullSections: number): ArrivalState | null {
  const scene = findScene(room, number);
  if (!scene) return null;
  const rewinds = Math.min(scene.arrivalRewinds, fullSections);
  // 그 자리가 이 장면보다 앞 장면에 있는지. 길에 들지 않는 그림이나 그림 밖이면 앞이 아니다.
  const before = (point: Point): boolean => (sceneAt(room, point)?.number ?? Infinity) < number;
  return {
    room: room.number,
    checkpoints: (room.scenes ?? []).filter((each) => each.save && each.number <= number).map((each) => each.number),
    talkedTo: room.talkers.filter((talker) => talker.door && before(talker)).map(({ id }) => id),
    duelsWon: room.duels.filter((duel) => before({ x: duel.opponentX, y: duel.floorY - 0.5 })).map(({ id }) => id),
    keys: (room.keys ?? []).filter((key) => before({ x: key.x, y: key.y - 0.5 })).map(({ id }) => id),
    ...carriedWeapons(room, number),
    guardsDown: (room.guards ?? []).filter((guard) => before({ x: guard.x, y: guard.y - 0.5 })).map(({ id }) => id),
    wallsOpened: (room.vineWalls ?? []).filter((wall) => before({ x: wall.x, y: wall.y - 0.5 })).map(({ id }) => id),
    rewinds,
    lights: fullSections - rewinds,
    memory: learnedBefore(room, number),
  };
}

/** 그 장면에 걸어서 왔을 때 이미 배운 조작. 알려 주는 자리가 그 장면보다 앞이면 배운 것이다(sim/hints.ts). */
function learnedBefore(room: RoomData, number: number): GameState['memory'] {
  const { attack, dash } = room.lessons ?? {};
  const memory: GameState['memory'] = {};
  const talker = attack && room.talkers.find(({ id }) => id === attack.talker);
  if (talker && (sceneAt(room, { x: talker.x, y: talker.y - 0.5 })?.number ?? Infinity) < number) memory[LEARNED.attack] = true;
  if (dash && dash.scene < number) memory[LEARNED.dashJump] = true;
  return memory;
}

/**
 * 장면에 건너뛴 뒤의 회귀 지점에 담을 상태. 그 장면까지 오며 마지막으로 지난 저장 지점에 왔을 때의 상태다.
 * 저장 지점을 하나도 지나지 않았으면 null이고, 그때는 게임의 시작 상태가 회귀 지점이다.
 */
export function savedArrival(room: RoomData, number: number, fullSections: number): ArrivalState | null {
  const last = arrivalState(room, number, fullSections)?.checkpoints.at(-1);
  return last === undefined ? null : arrivalState(room, last, fullSections);
}

/** 그 장면에 걸어서 왔을 때 단 무기와 놓고 온 무기의 자리. 앞 장면의 무기를 장면 순서대로 모두 집은 것으로 본다. */
function carriedWeapons(room: RoomData, number: number): Pick<GameState, 'weapon' | 'weaponSpots'> {
  const order = (room.weapons ?? [])
    .map((weapon, i) => ({ weapon, i, scene: sceneAt(room, { x: weapon.x, y: weapon.y - 0.5 })?.number ?? Infinity }))
    .filter(({ scene }) => scene < number)
    .sort((a, b) => a.scene - b.scene || a.i - b.i)
    .map(({ weapon }) => weapon);
  const weaponSpots: GameState['weaponSpots'] = {};
  order.forEach(({ kind }, i) => {
    const next = order[i + 1];
    if (next) weaponSpots[kind] = { room: room.number, x: next.x, y: next.y };
  });
  return { weapon: order.at(-1)?.kind ?? null, weaponSpots };
}
