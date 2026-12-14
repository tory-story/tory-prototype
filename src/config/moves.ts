/**
 * B 방식의 공격 동작(PLAN 7.3). 동작 하나는 시간마다 몸과 꼬리의 자세를 적은 키의 목록이고, src/tori/moves.ts가 이 목록을 재생한다.
 * 2026-11-30 밤에 사용자가 "몸 돌려 후려치기"와 그 2타 "엉덩이 들어 내려찍기"를 골랐다. 무기는 꼬리 끝에 달고,
 * 무기마다 움직임이 달라야 하므로(사용자) 무기가 생기면 무기마다 이 목록을 따로 둔다. 숫자는 모두 자리값이다.
 * 숨은 무기(독니)만 입에 끼워 물어서 친다(2026-12-10 사용자 결정). 그 동작(fang)은 꼬리가 아니라 입 앞의 판정이 친다(Move.mouth).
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
  /**
   * 이 시간(초)의 자세에서 설정의 auto.lashHoldSeconds만큼 멈췄다가 이어 간다. 1타만 쓴다.
   * keys, strike, chain의 시간은 멈추는 시간을 뺀 것이라, 이 시간 뒤의 것은 모두 멈춘 만큼 늦게 온다(src/tori/moves.ts의 MovePlayer).
   */
  hold?: number;
  /**
   * 입으로 무는 동작인지. 그러면 strike 구간에 꼬리가 아니라 몸 앞의 사각형(설정의 fang)이 치고, 꼬리는 빨리 움직여도 치지 않는다.
   */
  mouth?: boolean;
}

export type MoveName = 'spinLash' | 'rearChop' | 'heavyChop' | 'quickFlick' | 'quickFlick2' | 'fang';

/**
 * 무기마다 공격 키를 눌렀을 때 시작하는 동작(PLAN 2.4, 7.9). 키는 무기의 종류(config/weapons.ts의 WeaponId)이고 bare는 맨꼬리다.
 * 2026-12-06에는 넷이 모두 같은 동작이었다(사용자 승인). 2026-12-07의 "싸움의 압박과 손맛" 2단계에서 근접 강타 무기는 느린 내리치기 한 번,
 * 빠른 무기는 짧고 빠른 여러 번 치기를 가리키게 했다. 설정의 weapon.ownMoves를 끄면 넷 모두 bare의 동작이다(attackMove).
 * 2026-12-10에 사용자가 숨은 무기(독니)를 물어서 치는 것으로 정해, 숨은 무기는 독니 공격(fang)을 가리킨다.
 */
export const WEAPON_MOVES: Record<'bare' | 'hidden' | 'heavy' | 'quick' | 'cutter', MoveName> = {
  bare: 'spinLash',
  hidden: 'fang',
  heavy: 'heavyChop',
  quick: 'quickFlick',
  cutter: 'spinLash',
};

/** 공격 키를 눌렀을 때 시작하는 동작. ownMoves는 설정의 weapon.ownMoves다. */
export function attackMove(weapon: keyof typeof WEAPON_MOVES | null, ownMoves: boolean): MoveName {
  return ownMoves ? WEAPON_MOVES[weapon ?? 'bare'] : WEAPON_MOVES.bare;
}

/** 이 무기로 공격하면 입으로 무는지(Move.mouth). 그러면 무기를 꼬리 끝에 그리지 않는다(view/guardView.ts). */
export function bitesWith(weapon: keyof typeof WEAPON_MOVES | null, ownMoves: boolean): boolean {
  return MOVES[attackMove(weapon, ownMoves)].mouth === true;
}

/** 쉬는 자세의 값. 동작의 첫 키와 끝 키에 쓴다. */
export const REST_KEY: Required<Omit<MoveKey, 'at' | 'push'>> = { face: 1, dy: 0, pitch: 0, arch: 0, head: 0, root: -18, curl: 2 };

export const MOVES: Record<MoveName, Move> = {
  // 1타. 몸을 C자로 말며 웅크렸다가 반 바퀴 돌아 엉덩이를 칠 쪽으로 돌리고, 꼬리를 머리 위로 휘둘러 칠 쪽으로 곧게 내리친 뒤 되돌아선다.
  // 실제 왕도마뱀과 이구아나는 몸을 틀어 꼬리로 친다. 꼬리 밑동이 몸 뒤에 있어 머리 위로 넘겨서는 코끝을 넘지 못한다(2026-11-30 밤에 잰 것).
  // 도는 시간(0.24초)은 머리가 한 프레임에 0.18m 넘게 옮겨지지 않는 짧은 값이다(tests/motion.test.ts). 꼬리는 웅크릴 때 미리 들어 늦지 않게 한다.
  // 후려칠 때 꼬리를 6도 아래로 뻗어, 큰 상대의 몸과 바닥의 0.3m 상자를 함께 친다(꼬리 끝이 바닥에서 0.2m쯤).
  // 2026-12-09에 1타 그림 여섯 장(1초에 10장)을 받으며 그림을 그린 팀원이 판정을 5번 장(0.4~0.5초)부터로 정했다(어색하면 4번 장).
  // 예전에는 웅크리면서 돌아 누르고 0.2초에 맞았다. 칠 수 있는 구간만 늦추면 꼬리가 그 전에 상대를 지나가 아예 맞지 않아서,
  // 웅크린 자세(0.12초)에서 auto.lashHoldSeconds(0.1초)만큼 멈췄다가 돈다. 맞는 것은 돌기 시작하고 약 0.2초 뒤라 누르고 약 0.42초에
  // 5번 장에서 맞는다. 멈추는 시간을 0으로 하면 약 0.32초에 4번 장에서 맞는다. 도는 빠르기는 예전과 같아 피해도 같다.
  // 아래 시간은 멈추는 시간을 뺀 것이다(Move.hold). 기본값이면 등을 다 돌리는 때가 0.46초, 되돌아서기 시작하는 때가 0.64초, 끝이 0.96초다.
  spinLash: {
    keys: [
      { at: 0, ...REST_KEY },
      { at: 0.08, dy: 0.033, pitch: -4, head: -10 },
      { at: 0.1, root: 25, curl: -2 },
      { at: 0.12, face: 1, dy: 0.033, pitch: -4, arch: 12, head: -10 },
      { at: 0.22, root: 25, curl: -2 },
      { at: 0.24, arch: 12 },
      { at: 0.36, face: -1, dy: 0.025, pitch: 0, arch: 4, head: 5, root: -6, curl: 0, push: 1.4 },
      { at: 0.54, face: -1, root: -2 },
      { at: 0.78, face: 1, dy: 0.008, arch: 0, head: 0, root: -18, curl: 2 },
      { at: 0.86, dy: 0 },
    ],
    hold: 0.12,
    strike: [0.3, 0.58],
    chain: { from: 0.1, to: 0.68, at: 0.54, next: 'rearChop' },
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
  // 근접 강타 무기(2026-12-07, PLAN 10절 "싸움의 압박과 손맛" 2단계). 왕도마뱀이 한 번 크게 후려치듯, 느리게 한 번 내려친다. 콤보는 없다.
  // 1타처럼 웅크리며 반 바퀴 돌고, 2타처럼 엉덩이를 들어 꼬리를 치켜드는데, 2타보다 높이 들어 잠깐 멈췄다가(0.34~0.4초) 칠 쪽 바닥으로
  // 내려찍고 꼬리를 바닥에 붙인 채 버틴 뒤 되돌아선다. 빠르기 배율(0.9)을 곱하면 누르고 약 0.55초 뒤에 내려찍고, 1.1초 뒤에 끝난다.
  // 내려찍는 동안(0.66초까지)은 등을 돌린 채로 둔다. 키 사이를 돌게 두었더니 내려찍는 중에 되돌아서며 꼬리 끝이 초속 6.8m밖에 나지 않았다.
  // 엉덩이를 드는 자세는 2타처럼 0.16초에 걸쳐 바꾼다. 0.08초에 바꾸면 몸이 한 프레임에 4도 넘게 기울었다(tests/motion.test.ts).
  heavyChop: {
    keys: [
      { at: 0, ...REST_KEY },
      { at: 0.06, dy: 0.033, pitch: -4, head: -10 },
      { at: 0.08, root: 22, curl: -2 },
      { at: 0.18, dy: 0.042, pitch: 5, arch: -5, head: 6 },
      { at: 0.24, face: -1 },
      { at: 0.34, dy: 0, pitch: -12, arch: 15, head: -8, root: 64, curl: -6 },
      { at: 0.4, root: 70, curl: -7 },
      { at: 0.5, dy: 0.03, pitch: -7, arch: 5, head: -5, root: -14, curl: 0.5, push: 1.2 },
      { at: 0.66, face: -1, root: -12 },
      { at: 0.92, face: 1, dy: 0.008, pitch: 0, arch: 0, head: 0, root: -18, curl: 2 },
      { at: 1, dy: 0 },
    ],
    strike: [0.4, 0.62],
  },
  // 빠른 무기의 첫 타(2026-12-07, 2단계). 왕도마뱀이 꼬리를 좌우로 빠르게 휘둘러 여러 번 치듯, 반 바퀴 돌며 꼬리를 짧게 내리쳤다가 곧바로 든다.
  // 1타보다 덜 웅크리고 덜 휜다. 다시 누르면 등을 돌린 채 짧게 다시 친다(quickFlick2). 이을 자리(0.4초)까지는 등을 돌린 채 꼬리를 40도로 치켜든다.
  quickFlick: {
    keys: [
      { at: 0, ...REST_KEY },
      { at: 0.05, dy: 0.02, pitch: -3, head: -6 },
      { at: 0.07, root: 24, curl: -1 },
      { at: 0.24, face: -1, dy: 0.018, pitch: 0, arch: 5, head: 3, root: -5, curl: 0, push: 0.6 },
      { at: 0.4, face: -1, root: 40, curl: -2 },
      { at: 0.64, face: 1, dy: 0.005, arch: 0, head: 0, root: -18, curl: 2 },
      { at: 0.7, dy: 0 },
    ],
    strike: [0.1, 0.3],
    chain: { from: 0.06, to: 0.46, at: 0.4, next: 'quickFlick2' },
  },
  // 빠른 무기의 이어 치기. 등을 돌린 채 든 꼬리를 짧게 내리쳤다가 다시 든다. 다시 누르면 같은 동작으로 이어진다.
  // 처음에는 꼬리를 16도에서 -6도로 내리치고 치는 동안 되돌아섰더니, 꼬리 끝이 초속 3.2~5.4m라 맞는 빠르기(hit.minSpeed 4)를 넘지 못했다.
  // 40도에서 -8도로 내리치고 0.4초까지 등을 돌린 채로 두어 초속 13m쯤 낸다(2026-12-07).
  // 한 번에 0.4초라 빠르기 배율(1.3)을 곱하면 약 0.31초마다 친다. 같은 상대를 다시 때리는 간격(duel.strikeCooldownSeconds 0.3초)보다 길어야 타마다 맞는다.
  quickFlick2: {
    keys: [
      { at: 0, face: -1, dy: 0.018, pitch: 0, arch: 5, head: 3, root: 40, curl: -2 },
      { at: 0.12, root: -8, curl: 0.3, push: 0.4 },
      { at: 0.22, root: -6 },
      { at: 0.4, face: -1, root: 40, curl: -2 },
      { at: 0.64, face: 1, dy: 0.005, arch: 0, head: 0, root: -18, curl: 2 },
      { at: 0.7, dy: 0 },
    ],
    strike: [0.04, 0.22],
    chain: { from: 0, to: 0.46, at: 0.4, next: 'quickFlick2' },
  },
  // 숨은 무기의 독니 공격(2026-12-10). 디자인 담당의 그림 여덟 장(1초에 10장, view/toriFrames.ts의 FANG_ORDER)을 따라 몸을 낮췄다가
  // 세우며 입을 크게 벌리고, 벌린 채 0.1초 멈춘 뒤 입을 다물고(8번 장, 12-14에 받음) 0.3초 머문 뒤 돌아온다. 무는 판정은 입을 다무는 8번 장(0.5~0.6초) 동안 몸 앞의 사각형이다(설정의 fang, 2026-12-14 사용자 결정).
  // 처음 받은 그림에 입을 다무는 장이 없었고 디자인 담당이 독니가 날아갈 수도 있다고 해서(팀이 아직 정하지 않음), 처음에는 입을 벌린 동안(0.4~0.7초) 물었다.
  // 몸을 세울 때 무는 쪽으로 조금 내민다. 꼬리는 그림처럼 위로 말아 올린다. 코드로 그릴 때(프레임을 끄면)는 머리를 드는 모습으로 보인다.
  fang: {
    keys: [
      { at: 0, ...REST_KEY },
      { at: 0.1, dy: 0.03, pitch: -4, head: -6, root: -10 },
      { at: 0.3, dy: -0.01, pitch: 12, arch: -4, head: 16, root: 24, curl: 6, push: 0.8 },
      { at: 0.4, dy: -0.01, pitch: 12, arch: -4, head: 16, root: 24, curl: 6 },
      { at: 0.52, dy: 0.02, pitch: 4, arch: 0, head: 4, root: 0, curl: 3 },
      { at: 0.9, ...REST_KEY },
    ],
    strike: [0.5, 0.6],
    mouth: true,
  },
};
