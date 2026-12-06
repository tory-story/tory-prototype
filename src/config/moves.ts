/**
 * B 방식의 공격 동작(PLAN 7.3). 동작 하나는 시간마다 몸과 꼬리의 자세를 적은 키의 목록이고, src/tori/moves.ts가 이 목록을 재생한다.
 * 2026-11-30 밤에 사용자가 "몸 돌려 후려치기"와 그 2타 "엉덩이 들어 내려찍기"를 골랐다. 무기는 꼬리 끝에 달고,
 * 무기마다 움직임이 달라야 하므로(사용자) 무기가 생기면 무기마다 이 목록을 따로 둔다. 숫자는 모두 자리값이다.
 *
 * 키의 값은 정해 둔 것만 바뀌고 나머지는 앞 키의 값을 이어 쓴다. 각은 도, 길이는 m다.
 * - face: 몸이 보는 쪽. 1이면 칠 쪽(누른 순간 보던 쪽), -1이면 등을 돌려 엉덩이와 꼬리가 칠 쪽을 본다. 키 사이를 천천히 출발해 천천히 멈추며 돈다.
 * - dy: 몸통을 낮추는 거리. 2026-12-02에 몸통 높이를 걷기 프레임에 맞추며 예전 값의 0.83배로 줄였다(torso.thickness 0.3에서 0.25). pitch: 코를 드는 각(숙이면 -). arch: 등이 솟는 각(꺼지면 -). head: 머리를 드는 각.
 * - root: 꼬리 밑동이 등 뒤쪽 수평에서 든 각(처지면 -). 쉬는 자세는 -18이다. curl: 관절마다 등 쪽으로 말리는 각.
 * - push: 이 키를 지날 때 칠 쪽으로 내미는 빠르기(m/s). 걸음을 내딛듯 몸이 따라 나간다.
 * dy, pitch, arch, head는 2차 추종으로, 꼬리는 꼬리의 추종으로 따라가서 키 사이의 꺾임이 부드럽게 이어진다.
 */
export interface MoveKey {
  at: number;
  face?: number;
  dy?: number;
  pitch?: number;
  arch?: number;
  head?: number;
  root?: number;
  curl?: number;
  push?: number;
}

export interface Move {
  keys: readonly MoveKey[];
  /** 꼬리로 칠 수 있는 구간(초). 이 밖에서는 꼬리가 빨리 움직여도 치지 않는다. */
  strike: readonly [number, number];
  /** from~to 사이에 공격 키를 누르면, at에 이르렀을 때 next로 넘어간다(콤보) */
  chain?: { from: number; to: number; at: number; next: MoveName };
}

export type MoveName = 'spinLash' | 'rearChop';

/**
 * 무기마다 공격 키를 눌렀을 때 시작하는 동작(PLAN 2.4, 7.9). 키는 무기의 종류(config/weapons.ts의 WeaponId)이고 bare는 맨꼬리다.
 * 지금은 넷이 모두 같은 동작을 가리킨다(2026-12-06 사용자 승인). 무기마다 동작을 따로 만들면 MOVES에 더하고 여기만 바꾼다.
 */
export const WEAPON_MOVES: Record<'bare' | 'hidden' | 'heavy' | 'quick' | 'cutter', MoveName> = {
  bare: 'spinLash',
  hidden: 'spinLash',
  heavy: 'spinLash',
  quick: 'spinLash',
  cutter: 'spinLash',
};

/** 쉬는 자세의 값. 동작의 첫 키와 끝 키에 쓴다. */
export const REST_KEY: Required<Omit<MoveKey, 'at' | 'push'>> = { face: 1, dy: 0, pitch: 0, arch: 0, head: 0, root: -18, curl: 2 };

export const MOVES: Record<MoveName, Move> = {
  // 1타. 몸을 C자로 말며 웅크리는 동안 반 바퀴 돌아 엉덩이를 칠 쪽으로 돌리고, 꼬리를 머리 위로 휘둘러 칠 쪽으로 곧게 내리친 뒤 되돌아선다.
  // 실제 왕도마뱀과 이구아나는 몸을 틀어 꼬리로 친다. 꼬리 밑동이 몸 뒤에 있어 머리 위로 넘겨서는 코끝을 넘지 못한다(2026-11-30 밤에 잰 것).
  // 도는 시간(0.24초)은 머리가 한 프레임에 0.18m 넘게 옮겨지지 않는 짧은 값이다(tests/motion.test.ts). 꼬리는 웅크릴 때 미리 들어 늦지 않게 한다.
  // 후려칠 때 꼬리를 6도 아래로 뻗어, 큰 상대의 몸과 바닥의 0.3m 상자를 함께 친다(꼬리 끝이 바닥에서 0.2m쯤).
  spinLash: {
    keys: [
      { at: 0, ...REST_KEY },
      { at: 0.08, dy: 0.033, pitch: -4, head: -10 },
      { at: 0.1, root: 25, curl: -2 },
      { at: 0.12, arch: 12 },
      { at: 0.24, face: -1, dy: 0.025, pitch: 0, arch: 4, head: 5, root: -6, curl: 0, push: 1.4 },
      { at: 0.42, face: -1, root: -2 },
      { at: 0.66, face: 1, dy: 0.008, arch: 0, head: 0, root: -18, curl: 2 },
      { at: 0.74, dy: 0 },
    ],
    strike: [0.12, 0.46],
    chain: { from: 0.1, to: 0.56, at: 0.42, next: 'rearChop' },
  },
  // 2타. 1타로 등을 돌린 채 엉덩이를 들어 등을 휘고, 꼬리를 치켜들었다가 칠 쪽 바닥으로 내려찍은 뒤 되돌아선다.
  rearChop: {
    keys: [
      { at: 0, face: -1, dy: 0.025, pitch: 0, arch: 4, head: 5, root: -2, curl: 0 },
      { at: 0.1, dy: 0.042, pitch: 5, arch: -5, head: 6, root: 20, curl: -2 },
      { at: 0.26, dy: 0, pitch: -12, arch: 15, head: -8, root: 60, curl: -6 },
      { at: 0.36, dy: 0.025, pitch: -6, head: -4, root: -12, curl: 0.5, push: 1.2 },
      { at: 0.4, arch: 6 },
      { at: 0.46, face: -1, root: -10 },
      { at: 0.7, face: 1, dy: 0.008, pitch: 0, arch: 0, head: 0, root: -18, curl: 2 },
      { at: 0.78, dy: 0 },
    ],
    strike: [0.28, 0.48],
  },
};
