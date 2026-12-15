import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import type { LessonsData, Point, RoomData, TalkerData, TrapData } from '../rooms/rooms';
import { sceneAt } from '../rooms/scenes';
import type { GameState } from '../state/gameState';
import { LEARNED, TRIED } from '../state/memory';
import type { Tori } from '../tori/body';
import type { Crate } from './breakables';
import type { Hazards } from './hazards';
import type { InputState } from './inputState';
import type { Talker } from './talker';
import type { GroundWeapon } from './weapons';

/**
 * 조작 안내(PLAN 2.5). 글 없이 키 그림만, 그 조작을 처음 사용해야 하는 자리에서 띄운다. 무엇을 언제 띄울지는 여기서 정하고
 * 그리는 것은 view/hintView.ts가 한다. Phaser 없이 테스트한다.
 *
 * 정리(기획 담당의 장면별 정리)가 적은 것은 둘이다.
 * - #1: 친구 인물이 대화와 간단한 인터랙션으로 꼬리 공격을 안내하고, 오른쪽 끝의 나무상자에 한 번 해 본다.
 *   구르기(뒤로 피하기)는 대시와 합쳤으므로(PLAN 2.7) 여기서는 꼬리 공격만 알려 준다.
 * - #2: 회귀한 뒤 토리가 덫을 기억해 오르막 가운데에서 멈춰 서고, 대시(Shift)와 점프(높은 점프)가 열린다.
 * 2026-12-08까지는 "조작 키 안내는 도움말(F3)에만 둔다"는 예전 규칙을 앞세워 둘 다 화면에 없었다(known-issues 95번).
 *
 * 말을 걸 수 있는 인물과 주울 수 있는 무기 앞에서는 상호작용 키를 띄운다. 말을 걸어야 인물이 알려 주는 것이 시작되기 때문이다.
 * 배운 것은 상태의 memory(회귀해도 남는다)에 적어, 한 번 해낸 조작은 다시 알려 주지 않는다.
 */

/** 안내하는 조작. 그리는 쪽이 키 그림으로 바꾼다(interact는 E, attack은 J나 X(view/hintView.ts의 attackLabel), dash는 SHIFT, jump는 SPACE). */
export type HintKey = 'interact' | 'attack' | 'dash' | 'jump' | 'swap';

/** 키 그림을 붙일 자리. talker는 인물의 발밑(말풍선 위에 띄운다), above는 그 점의 바로 위, tori는 토리의 위다. */
export type HintAnchor = { kind: 'talker'; x: number; y: number } | { kind: 'above'; x: number; y: number } | { kind: 'tori' };

export interface HintMark {
  /** 누를 키. 둘이면 왼쪽부터 차례로 누른다(대시 점프). */
  keys: readonly HintKey[];
  /** 키가 둘일 때, 앞 키를 누르고 뒤 키를 누르기까지(초). 0이면 함께 누른다. 그리는 쪽이 이 박자로 키를 누른다. */
  gap?: number;
  at: HintAnchor;
}

/** 점프를 먼저 누르는 대시 점프의 키 그림에서 두 키 사이(초). 넘는 간격(서서 0~0.32초, 오른쪽 키를 누른 채 0~0.45초)의 가운데쯤이다. */
const JUMP_FIRST_GAP = 0.15;
/**
 * 대시를 먼저 누르는 대시 점프의 키 그림에서 두 키 사이(초). 덫 왼쪽 끝의 2.3m 앞(hint.dashStopAhead)에 멈춘 자리에서는 0~0.18초 사이
 * 어느 때 Space를 눌러도 넘는다(2026-12-15 측정, tests/hints.test.ts).
 */
const DASH_FIRST_GAP = 0.1;

/**
 * 대시 점프의 키 그림(PLAN 2.5, 2.7). 그림의 순서와 박자대로 누르면 #2의 덫 앞에 멈춘 자리에서 덫을 넘어야 한다(tests/hints.test.ts).
 * hint.jumpFirstKeys를 켜면 SPACE를 누르고 0.15초 뒤에 SHIFT를 누른다. 점프를 먼저 누르면 dash.jumpFirstSeconds 안이면
 * 대시 점프로 바뀌던 때(2026-12-14 전, 0.45초)의 그림이다. 끄면(기본) SHIFT를 누르고 0.15초 뒤에 SPACE를 누른다.
 * 2026-12-15에 #2의 덫을 폭 3.2m의 눕은 덩굴로 바꾸며 멈추는 자리를 덫 왼쪽 끝에서 재게 했다.
 * 2026-12-12까지는 SHIFT를 누르고 0.33초 뒤에 SPACE를 누르는 모습이라, 오른쪽 키를 누른 채 그대로 따라 누르면 덫에 걸렸다(known-issues 108번).
 */
export function dashJumpMark(config: GameConfig): HintMark {
  const at: HintAnchor = { kind: 'tori' };
  return config.hint.jumpFirstKeys ? { keys: ['jump', 'dash'], gap: JUMP_FIRST_GAP, at } : { keys: ['dash', 'jump'], gap: DASH_FIRST_GAP, at };
}

/** 안내를 정할 때 보는 것. Simulation이 스텝마다, 그리고 그리는 쪽이 물을 때 넘긴다. */
export interface HintContext {
  tori: Tori;
  state: GameState;
  hazards: Hazards;
  crates: readonly Crate[];
  /** 지금 말을 걸 수 있는 인물과 주울 수 있는 무기 */
  nearTalker: Talker | null;
  nearWeapon: GroundWeapon | null;
  dashUnlocked: boolean;
  /** 바꿔 들 무기가 둘 이상인지(sim/weapons.ts의 swappable). 아직 한 번도 바꾸지 않았으면 토리 위에 바꾸기 키를 띄운다. */
  canSwap: boolean;
}

export class Hints {
  private readonly room: RoomData;
  private readonly config: GameConfig;
  private readonly lessons: LessonsData;
  private readonly dashTrap: TrapData | null;
  /** 대시 점프를 알려 주는 자리에서 멈춰 서는 남은 시간(초) */
  private halt = 0;
  /** 그 자리에 오면 멈출지. 한 번 멈췄거나 대시나 점프를 누른 뒤에는 키 그림이 뜨는 범위 밖으로 물러났다 와야 다시 멈춘다. */
  private haltArmed = true;
  /** 지난 스텝의 좌우 입력. 멈춰 선 동안 방향 키를 새로 누르면 멈춤을 푼다. */
  private lastMoveX = 0;

  constructor(room: RoomData, config: GameConfig) {
    this.room = room;
    this.config = config;
    this.lessons = room.lessons ?? {};
    const { dash } = this.lessons;
    // 덫을 뺀 방(길만 보는 테스트)에서는 알려 줄 것이 없다. 방 데이터의 이름이 맞는지는 tests/hints.test.ts가 본다
    this.dashTrap = dash ? ((room.traps ?? []).find(({ id }) => id === dash.trap) ?? null) : null;
  }

  /**
   * 멈춰 서 있는 중인지. Simulation이 그동안 좌우 이동만 막는다(대시, 점프, 꼬리 공격은 그대로 받는다).
   * 누르고 있던 방향 키로는 나아가지 않고, 대시나 점프를 누르거나 방향 키를 뗐다가 다시 누르거나 hint.dashStopSeconds가 지나면 풀린다.
   */
  get halting(): boolean {
    return this.halt > 0;
  }

  /**
   * 한 스텝. 배운 것을 적고, 대시 점프를 알려 주는 자리에 닿으면 잠깐 멈춰 세운다. input은 막기 전의 입력이고,
   * free는 조작을 받는 때인지다(대화, 회귀 연출, 묶였거나 쓰러진 때가 아닌지).
   */
  step(context: HintContext, input: InputState, free: boolean): void {
    const freshMove = input.moveX !== 0 && Math.sign(input.moveX) !== Math.sign(this.lastMoveX);
    this.lastMoveX = input.moveX;
    const { state, crates, tori } = context;
    const { attack, dash } = this.lessons;
    if (attack && !state.memory[LEARNED.attack] && crates.some(({ data, broken }) => broken && attack.crates.includes(data.id))) {
      state.memory[LEARNED.attack] = true;
    }
    // 인물이 알려 준 키를 그 앞에서 눌러 봤으면 인물 위의 키 그림은 내린다
    if (free && input.pressed.attack && this.teacher(context)) state.memory[TRIED.attack] = true;
    this.halt = Math.max(0, this.halt - FIXED_DT);
    const trap = this.dashTrap;
    if (!dash || !trap || state.memory[LEARNED.dashJump]) {
      this.halt = 0;
      return;
    }
    const { x } = tori.position;
    const inScene = sceneAt(this.room, tori.position)?.number === dash.scene;
    if (inScene && tori.grounded && context.dashUnlocked && (x > dash.doneX || this.cleared(context, trap))) {
      state.memory[LEARNED.dashJump] = true;
      this.halt = 0;
      return;
    }
    const { hint } = this.config;
    // 덫 왼쪽 끝까지의 거리. #2의 덫은 폭 3.6m라 가운데에서 재면 멈추는 자리가 덫 안이 된다
    const ahead = trap.x - trap.width / 2 - x;
    if (!inScene || ahead > hint.dashShowAhead) this.haltArmed = true;
    if (!free || !this.showsDash(context)) {
      this.halt = 0;
      return;
    }
    // 대시나 점프를 누르면 멈춤을 바로 풀고, 이번에 다가온 동안에는 다시 멈추지 않는다. 누른 것은 그대로 토리에게 간다.
    // 뛰는 동안 멈춤이 걸리면 좌우 이동이 막혀 덫을 넘지 못한다
    if (input.pressed.dash || input.pressed.jump) {
      this.halt = 0;
      this.haltArmed = false;
      return;
    }
    if (freshMove) this.halt = 0;
    if (this.haltArmed && hint.dashStopSeconds > 0 && tori.grounded && ahead <= hint.dashStopAhead && ahead > 0) {
      this.haltArmed = false;
      this.halt = hint.dashStopSeconds;
    }
  }

  /** 지금 띄울 키 그림. 조작을 받지 않는 때(대화, 회귀 연출)에는 Simulation이 부르지 않는다. */
  marks(context: HintContext): HintMark[] {
    const { hint } = this.config;
    if (!hint.enabled) return [];
    const { state, tori, crates, nearTalker, nearWeapon } = context;
    const marks: HintMark[] = [];
    const { attack } = this.lessons;
    const { x, y } = tori.position;
    const near = (point: Point): boolean => Math.abs(point.x - x) <= hint.range && Math.abs(point.y - y) <= hint.range;

    // 아직 말을 걸지 않은 인물 앞에서는 상호작용 키를 띄운다
    if (nearTalker && !state.talkedTo.includes(nearTalker.id)) {
      marks.push({ keys: ['interact'], at: { kind: 'talker', x: nearTalker.data.x, y: nearTalker.data.y } });
    }
    if (nearWeapon) marks.push({ keys: ['interact'], at: { kind: 'above', x: nearWeapon.x, y: nearWeapon.y - hint.weaponLift } });
    // 무기를 둘 이상 지니면 한 번 바꿔 볼 때까지 토리 위에 바꾸기 키를 띄운다(2026-12-15). 주울 무기 앞에서는 E를 먼저 띄운다
    else if (context.canSwap && !state.memory[LEARNED.swap]) marks.push({ keys: ['swap'], at: { kind: 'tori' } });

    // 말을 걸고 난 인물이 꼬리 공격의 키를 알려 준다
    const teacher = this.teacher(context);
    if (teacher) marks.push({ keys: ['attack'], at: { kind: 'talker', x: teacher.x, y: teacher.y } });
    if (attack && !state.memory[LEARNED.attack]) {
      // 쳐 볼 나무상자 위에도 띄운다
      for (const crate of crates) {
        if (crate.broken || !attack.crates.includes(crate.data.id) || !near(crate.data)) continue;
        marks.push({ keys: ['attack'], at: { kind: 'above', x: crate.data.x, y: crate.data.y - crate.data.size } });
      }
    }
    if (this.showsDash(context)) marks.push(dashJumpMark(this.config));
    return marks;
  }

  /**
   * 꼬리 공격의 키를 머리 위에 띄울 인물. 말을 걸고 난 뒤 가까이 있는 동안이고, 그 앞에서 한 번 눌러 봤거나 나무상자를 부쉈으면 없다.
   */
  private teacher({ tori, state }: HintContext): TalkerData | null {
    const { attack } = this.lessons;
    if (!this.config.hint.enabled || !attack || state.memory[LEARNED.attack] || state.memory[TRIED.attack]) return null;
    const talker = this.room.talkers.find(({ id }) => id === attack.talker);
    if (!talker || !state.talkedTo.includes(talker.id)) return null;
    const { range } = this.config.hint;
    const { x, y } = tori.position;
    return Math.abs(talker.x - x) <= range && Math.abs(talker.y - y) <= range ? talker : null;
  }

  /**
   * 대시 점프의 키를 띄울 때인지. 대시가 열렸고(첫 회귀 뒤), 아직 덫과 바위를 넘어 본 적이 없고, 그 장면에서 덫의 앞(dashShowAhead)부터
   * 다 넘은 자리(doneX)까지다. 덫에 묶였거나 바위에 맞아 돌아가는 동안에는 띄우지 않는다.
   */
  private showsDash({ tori, state, hazards, dashUnlocked }: HintContext): boolean {
    const { dash } = this.lessons;
    const trap = this.dashTrap;
    if (!this.config.hint.enabled || !dash || !trap || !dashUnlocked || state.memory[LEARNED.dashJump]) return false;
    if (hazards.bound || hazards.holdsTori || tori.downed) return false;
    const { x } = tori.position;
    if (x < trap.x - trap.width / 2 - this.config.hint.dashShowAhead || x > dash.doneX) return false;
    return sceneAt(this.room, tori.position)?.number === dash.scene;
  }

  /** 덫을 넘었고, 그 뒤에 굴러온 바위도 토리의 뒤로 지나갔는지. 바위가 없는 자리면 덫만 본다. */
  private cleared({ tori, hazards }: HintContext, trap: TrapData): boolean {
    const { x } = tori.position;
    if (x <= trap.x + trap.width / 2) return false;
    const id = this.lessons.dash?.boulder;
    const boulder = id ? hazards.boulders.find(({ data }) => data.id === id) : undefined;
    if (!boulder || boulder.phase === 'gone') return true;
    return boulder.phase === 'rolling' && boulder.x + boulder.radius < x;
  }
}
