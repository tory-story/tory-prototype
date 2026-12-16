import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import type { LessonsData, RoomData, TrapData } from '../rooms/rooms';
import { sceneAt } from '../rooms/scenes';
import type { GameState } from '../state/gameState';
import { LEARNED } from '../state/memory';
import type { Tori } from '../tori/body';
import type { Crate } from './breakables';
import type { Boulder, Hazards } from './hazards';
import type { InputState } from './inputState';
import type { Scarecrow } from './scarecrow';
import type { Talker } from './talker';
import type { GroundWeapon } from './weapons';

/**
 * 조작 안내(PLAN 2.5). 글 없이 키 그림만, 그 조작을 처음 사용해야 하는 자리에서 띄운다. 무엇을 언제 띄울지는 여기서 정하고
 * 그리는 것은 view/hintView.ts가 한다. Phaser 없이 테스트한다.
 *
 * 정리(기획 담당의 장면별 정리)가 적은 것은 둘이다.
 * - #1: 친구 인물이 대화와 간단한 인터랙션으로 꼬리 공격을 안내하고, 오른쪽 끝의 나무상자에 한 번 해 본다.
 *   팀이 2026-12-15에 친구 인물을 빼기로 해서, 나무상자나 허수아비에 다가가면 그 위에 공격 키를 띄우는 것으로 알려 준다.
 *   처음 자리나 돌담 앞에서 한동안(hint.waitSeconds) 나아가지 않으면 걷기와 점프의 키도 토리 위에 띄운다.
 * - #2: 회귀한 뒤 토리가 덫을 기억해 오르막 가운데에서 멈춰 서고, 대시(Shift)와 점프(높은 점프)가 열린다.
 * 2026-12-08까지는 "조작 키 안내는 도움말(F3)에만 둔다"는 예전 규칙을 앞세워 둘 다 화면에 없었다(known-issues 95번).
 *
 * 첫 전투의 애벌레가 처음 붙으면 토리 위에 대시 키를 띄운다(2026-12-16 연출 담당의 "Shift 대시로 털기" 안내). 한 번 털고 나면
 * 붙은 채 cling.hintSeconds가 지났을 때만 다시 띄운다.
 *
 * 독니를 집으면 한 번 깨물어 볼 때까지 토리 위에 깨물기 키를 띄운다(2026-12-16 플레이테스트에서 독니를 늘 쓰는 공격으로 정함).
 *
 * 말을 걸 수 있는 인물과 주울 수 있는 무기 앞에서는 상호작용 키를 띄운다. 말을 걸어야 인물이 알려 주는 것이 시작되기 때문이다.
 * 배운 것은 상태의 memory(회귀해도 남는다)에 적어, 한 번 해낸 조작은 다시 알려 주지 않는다.
 */

/** 안내하는 조작. 그리는 쪽이 설정 화면에서 정한 키의 그림으로 바꾼다(view/hintView.ts의 hintRows). */
export type HintKey = 'interact' | 'attack' | 'bite' | 'dash' | 'jump' | 'swap' | 'move';
/** 보스에게 맞는 무기를 쓰려면 누를 키. 꼬리에 단 것이면 attack, 독니면 bite, 바꿔 들 수 있는 것이면 swap이다. */
export type WeaponNudge = 'attack' | 'bite' | 'swap';

/** 키 그림을 붙일 자리. talker는 인물의 발밑(말풍선 위에 띄운다), above는 그 점의 바로 위, tori는 토리의 위다. */
export type HintAnchor = { kind: 'talker'; x: number; y: number } | { kind: 'above'; x: number; y: number } | { kind: 'tori' };

export interface HintMark {
  /** 누를 키. 둘이면 왼쪽부터 차례로 누른다(대시 점프). */
  keys: readonly HintKey[];
  /** 키가 둘일 때, 앞 키를 누르고 뒤 키를 누르기까지(초). 0이면 함께 누른다. 그리는 쪽이 이 박자로 키를 누른다. */
  gap?: number;
  at: HintAnchor;
}

/**
 * 점프에 대시를 붙이는 키 그림에서 두 키 사이(초). 오른쪽 키를 누른 채면 점프하고 0.6초 안의 어느 때에 대시를 눌러도 같은 거리를 간다
 * (tests/hints.test.ts). 두 키를 차례로 누르는 것으로 보일 만큼만 벌렸다.
 */
const DASH_AFTER = 0.15;

/**
 * 점프에 대시를 붙이는 키 그림(PLAN 2.5, 2.7). SPACE를 누르고 0.15초 뒤에 SHIFT를 누른다. 그림의 순서와 박자대로 누르면 #2의 덫 앞에
 * 멈춘 자리에서 덫을 넘어야 한다(tests/hints.test.ts). 대시를 먼저 눌러도 되지만, 점프가 늦을수록 땅에서 써 버린 만큼 덜 날아가서 점프부터 보여 준다.
 * 2026-12-15까지는 땅의 대시에 이은 점프만 따로 멀리 가는 대시 점프라 SHIFT부터 그렸다(known-issues 108번, 155번).
 */
export const DASH_JUMP_MARK: HintMark = { keys: ['jump', 'dash'], gap: DASH_AFTER, at: { kind: 'tori' } };
/** 덫 너머에서 굴러오는 바위는 보통 점프로 넘는다. 걸어 올라간 가파른 비탈에서 대시를 붙이면 발밑의 땅이 빨리 올라와 바위를 넘지 못한다. */
export const BOULDER_JUMP_MARK: HintMark = { keys: ['jump'], at: { kind: 'tori' } };

/** 안내를 정할 때 보는 것. Simulation이 스텝마다, 그리고 그리는 쪽이 물을 때 넘긴다. */
export interface HintContext {
  tori: Tori;
  state: GameState;
  hazards: Hazards;
  crates: readonly Crate[];
  scarecrows: readonly Scarecrow[];
  /** 지금 말을 걸 수 있는 인물과 주울 수 있는 무기 */
  nearTalker: Talker | null;
  nearWeapon: GroundWeapon | null;
  dashUnlocked: boolean;
  /** 바꿔 들 무기가 둘 이상인지(sim/weapons.ts의 swappable). 아직 한 번도 바꾸지 않았으면 토리 위에 바꾸기 키를 띄운다. */
  canSwap: boolean;
  /** 독니를 집었는지. 아직 한 번도 깨물지 않았으면 토리 위에 깨물기 키를 띄운다. */
  canBite: boolean;
  /** 맞지 않는 무기가 보스에게 막혔고 맞는 무기를 지니고 있어, 배운 뒤라도 띄울 그 무기의 키. 아니면 null이다 */
  nudge: WeaponNudge | null;
  /** 애벌레가 붙은 지 지난 시간(초, sim/caterpillars.ts). 붙어 있지 않으면 null이다 */
  clungFor: number | null;
}

/** 처음 자리에서 이만큼(m) 움직이면 걷기를 해낸 것으로 본다 */
const WALKED = 0.6;
/** 몸통 중심이 돌담 왼쪽 끝에서 이만큼(m) 안에 서면 돌담 앞에 온 것으로 본다. 코가 닿아 멈추는 자리는 0.7m 앞이다(known-issues 140번) */
const WALL_NEAR = 1.2;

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
  /** #1에 처음 선 x와, 거기서 걸어 나갔는지 */
  private startX: number | null = null;
  private walked = false;
  /** 걷기나 점프를 알려 줄 자리에서 나아가지 않고 머문 시간(초) */
  private waited = 0;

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
    const { state, tori } = context;
    const { dash } = this.lessons;
    if (free) this.stepBasics(context);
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
    // 덫 왼쪽 끝까지의 거리. #2의 덫은 폭 2.85m라 가운데에서 재면 멈추는 자리가 덫 안이 된다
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
    const { state, nearTalker, nearWeapon } = context;
    const marks: HintMark[] = [];

    // 아직 말을 걸지 않은 인물 앞에서는 상호작용 키를 띄운다
    if (nearTalker && !state.talkedTo.includes(nearTalker.id)) {
      marks.push({ keys: ['interact'], at: { kind: 'talker', x: nearTalker.x, y: nearTalker.y } });
    }
    const { clungFor, dashUnlocked } = context;
    // 애벌레를 터는 키가 먼저다. 같은 자리에 뜨는 바꾸기 키는 털 때까지 미룬다
    if (clungFor !== null && dashUnlocked && (!state.memory[LEARNED.shakeOff] || clungFor >= this.config.cling.hintSeconds)) {
      marks.push({ keys: ['dash'], at: { kind: 'tori' } });
    } else if (nearWeapon && !nearWeapon.onTouch) marks.push({ keys: ['interact'], at: { kind: 'above', x: nearWeapon.x, y: nearWeapon.y - hint.weaponLift } });
    else if (context.nudge) marks.push({ keys: [context.nudge], at: { kind: 'tori' } });
    // 독니를 집으면 한 번 깨물어 볼 때까지, 꼬리 무기를 둘 이상 지니면 한 번 바꿔 볼 때까지 토리 위에 그 키를 띄운다. 주울 무기 앞에서는 E를 먼저 띄운다
    else if (context.canBite && !state.memory[LEARNED.bite]) marks.push({ keys: ['bite'], at: { kind: 'tori' } });
    else if (context.canSwap && !state.memory[LEARNED.swap]) marks.push({ keys: ['swap'], at: { kind: 'tori' } });

    const basics = this.basicsMark(context);
    if (basics) marks.push(basics);
    if (this.showsDash(context)) marks.push(this.boulderComing(context) ? BOULDER_JUMP_MARK : DASH_JUMP_MARK);
    return marks;
  }

  /** #1에서 꼬리 공격을 해 본 것을 배운 것으로 적고, 걷기나 점프를 알려 줄 자리에 머문 시간을 잰다. */
  private stepBasics(context: HintContext): void {
    const { tori, state, crates, scarecrows } = context;
    const { basics } = this.lessons;
    if (!basics || state.memory[LEARNED.attack]) return;
    if (crates.some(({ data, broken }) => broken && basics.crates.includes(data.id)) || scarecrows.some(({ data, hits }) => hits > 0 && data.id === basics.scarecrow)) {
      state.memory[LEARNED.attack] = true;
      return;
    }
    const { x } = tori.position;
    this.startX ??= x;
    if (Math.abs(x - this.startX) > WALKED) this.walked = true;
    this.waited = this.basicsMove(context) ? this.waited + FIXED_DT : 0;
  }

  /** 지금 자리에서 알려 줄 걷기나 점프. 돌담 앞이면 점프, 처음 자리에서 아직 걷지 않았으면 걷기다. */
  private basicsMove({ tori, state }: HintContext): 'move' | 'jump' | null {
    const { basics } = this.lessons;
    if (!basics || state.memory[LEARNED.attack] || sceneAt(this.room, tori.position)?.number !== basics.scene) return null;
    const toWall = basics.wallLeft - tori.position.x;
    if (toWall > 0 && toWall <= WALL_NEAR) return 'jump';
    return this.walked || toWall <= 0 ? null : 'move';
  }

  /** #1의 키 그림. 쳐 볼 것이 가까우면 가장 가까운 것 위에 공격 키를, 아니면 한동안 머문 자리의 걷기나 점프 키를 띄운다. */
  private basicsMark(context: HintContext): HintMark | null {
    const { tori, state, crates, scarecrows } = context;
    const { basics } = this.lessons;
    const { hint } = this.config;
    if (!basics || state.memory[LEARNED.attack]) return null;
    const { x, y } = tori.position;
    const targets = [
      ...crates.filter(({ data, broken }) => !broken && basics.crates.includes(data.id)).map(({ data }) => ({ x: data.x, y: data.y, top: data.y - data.size })),
      ...scarecrows.filter(({ data }) => data.id === basics.scarecrow).map(({ data }) => ({ x: data.x, y: data.y, top: data.y - data.height - 0.05 })),
    ]
      .filter((target) => Math.abs(target.x - x) <= hint.range && Math.abs(target.y - y) <= hint.range)
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
    if (targets.length > 0) return { keys: ['attack'], at: { kind: 'above', x: targets[0].x, y: targets[0].top } };
    const move = this.basicsMove(context);
    return move && this.waited >= hint.waitSeconds ? { keys: [move], at: { kind: 'tori' } } : null;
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
    const boulder = this.boulder(hazards);
    if (!boulder || boulder.phase === 'gone') return true;
    return boulder.phase === 'rolling' && boulder.x + boulder.radius < x;
  }

  /** 덫에 걸렸거나 덫을 넘어서 바위가 흔들리거나 굴러오고 있는지 */
  private boulderComing({ hazards }: HintContext): boolean {
    const phase = this.boulder(hazards)?.phase;
    return phase === 'warning' || phase === 'rolling';
  }

  private boulder(hazards: Hazards): Boulder | undefined {
    const id = this.lessons.dash?.boulder;
    return id ? hazards.boulders.find(({ data }) => data.id === id) : undefined;
  }
}
