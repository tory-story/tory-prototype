/**
 * 시뮬레이션이 받는 입력. 조작 방식 A와 B가 같은 형식을 쓴다.
 * 장치를 읽는 일은 view/inputReader.ts가 하고, 테스트는 이 객체를 직접 만들어 넣는다.
 */
export interface InputState {
  /** 왼쪽 -1, 오른쪽 1 */
  moveX: number;
  /** 아래 방향키를 누르고 있는지. 점프와 함께 누르면 한쪽 발판 아래로 내려간다(2026-12-17 연출 담당). 테스트가 만드는 입력에는 없어도 된다 */
  down?: boolean;
  /** 누르고 있는 동안 true */
  held: Record<Action, boolean>;
  /** 눌린 순간 true가 되고, 물리 스텝이 한 번 돌면 지워진다 */
  pressed: Record<Action, boolean>;
  /** 마우스가 가리키는 자리(미터, 방 좌표) */
  pointer: { x: number; y: number };
  /** 마우스를 한 번이라도 움직였는지. 그 전에는 pointer를 쓰지 않는다. */
  pointerActive: boolean;
  /** 포인터를 잠근 동안 마우스가 움직인 거리(미터). 물리 스텝이 한 번 돌면 지워진다. */
  pointerDelta: { x: number; y: number };
  /**
   * 마우스가 움직인 거리(미터, 화면 기준). 포인터 잠금과 상관없이 쌓이고 물리 스텝이 한 번 돌면 지워진다.
   * 카메라가 움직여도 바뀌지 않아서, 마우스를 흔드는 버둥거림이 이것을 본다.
   */
  mouseMotion: { x: number; y: number };
}

/**
 * pointerGrab은 A 방식, grab과 attack은 B 방식이 쓴다. dash는 두 방식이 같이 쓴다(PLAN 2.7).
 * nextLine은 대사를 다음 줄로 넘기는 키(Space, Enter)다. Space는 jump와 함께 누른다(PLAN 8절, 2026-12-14 팀 회의).
 * swap은 지닌 무기를 다음 것으로 바꿔 드는 키(V)다(2026-12-15 팀 회의). bite는 독니로 무는 키(C)이고, 독니를 집기 전에는
 * 눌러도 아무 일이 없다(2026-12-16 플레이테스트, sim/simulation.ts의 step).
 */
export type Action = 'jump' | 'interact' | 'nextLine' | 'cutTail' | 'pointerGrab' | 'grab' | 'attack' | 'bite' | 'dash' | 'swap';

const ACTIONS: readonly Action[] = ['jump', 'interact', 'nextLine', 'cutTail', 'pointerGrab', 'grab', 'attack', 'bite', 'dash', 'swap'];

function emptyActions(): Record<Action, boolean> {
  return { jump: false, interact: false, nextLine: false, cutTail: false, pointerGrab: false, grab: false, attack: false, bite: false, dash: false, swap: false };
}

export function createInputState(): InputState {
  return {
    moveX: 0,
    down: false,
    held: emptyActions(),
    pressed: emptyActions(),
    pointer: { x: 0, y: 0 },
    pointerActive: false,
    pointerDelta: { x: 0, y: 0 },
    mouseMotion: { x: 0, y: 0 },
  };
}

/** 이번 스텝에 공격 키(꼬리 공격이나 깨물기)를 눌렀는지. 덩굴에 묶였을 때 둘 다 같은 만큼 줄인다(sim/hazards.ts, sim/duel.ts). */
export const pressedStrike = ({ pressed }: InputState): boolean => pressed.attack || pressed.bite;

/** 한 스텝만 쓰는 입력을 지운다 */
export function clearMomentary(input: InputState): void {
  for (const action of ACTIONS) input.pressed[action] = false;
  input.pointerDelta.x = 0;
  input.pointerDelta.y = 0;
  input.mouseMotion.x = 0;
  input.mouseMotion.y = 0;
}
