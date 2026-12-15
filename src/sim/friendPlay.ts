import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import type { PlayLessonData, Point } from '../rooms/rooms';
import type { GameState } from '../state/gameState';
import { LEARNED, PLAYED } from '../state/memory';
import type { Tori } from '../tori/body';
import type { Crate } from './breakables';
import type { HintMark } from './hints';
import type { Scarecrow } from './scarecrow';
import type { Talker } from './talker';

/**
 * #1에서 친구 인물과 놀며 걷기, 점프, 꼬리 공격을 익힌다(2026-12-15 개발 담당 "친구 NPC랑 놀면서 배운다는 느낌으로").
 * 친구가 먼저 해 보이고 토리가 따라 할 때까지 기다리며, 해내면 폴짝이며 반긴다. 키 그림은 해 보인 뒤 한동안(friendPlay.hintSeconds)
 * 따라 하지 않을 때만 띄운다. 새 대사는 쓰지 않고(반드시 지킬 것 1번) 몸짓으로만 한다.
 * 오리와 도깨비불 2의 첫 장면(쿠와 놀며 익히기), 킹덤 하츠 1의 섬(친구와 달리기와 대련), 셀레스트의 새(필요한 때 입력을 보여 줌)를 본떴다.
 *
 * 차례는 아래와 같다. 토리가 먼저 앞서 가서 해내면 그 차례는 건너뛴다.
 * 1. start: 처음 자리에서 토리를 보고 서 있다. 토리가 움직이거나 말을 걸면 달려 나간다. 말은 이때만 걸 수 있다.
 * 2. lead → call: 돌담을 뛰어넘고 돌아서서 손짓으로 부른다. 토리가 돌담을 넘으면 반긴다.
 * 3. demoCrate → crate: 바로 앞의 상자를 꼬리로 깨 보이고, 남은 상자 너머에 서서 본다. 토리가 그 상자를 깨면 반긴다.
 * 4. toScarecrow → demoScarecrow → scarecrow: 허수아비를 1타와 2타로 쳐 보이고 물러나 본다. 토리가 2타까지 이어 치면 반긴다.
 * 5. foes: 허수아비 곁에서 토리가 몬스터 둘과 싸우는 것을 본다. 둘 다 쓰러뜨리면 반긴다.
 * 6. leave → gone: #2 쪽으로 달려 나가 옅어지며 사라진다. 떠난 것은 상태의 memory에 적어 회귀하거나 돌아와도 다시 나오지 않는다.
 *
 * 친구는 캐릭터라 물리로 움직이지 않는다(반드시 지킬 것 4번). 달리기는 일정한 빠르기로, 돌담 넘기는 포물선으로 코드가 옮기고,
 * 땅 높이는 Simulation이 주는 레이(ground)로 잰다. Phaser 없이 테스트한다.
 */

export type FriendStage =
  | 'start'
  | 'lead'
  | 'call'
  | 'demoCrate'
  | 'crate'
  | 'toScarecrow'
  | 'demoScarecrow'
  | 'scarecrow'
  | 'foes'
  | 'leave'
  | 'gone';

/** 그리는 쪽이 고르는 몸짓. hop은 돌담을 넘거나 물러날 때의 점프, swing은 꼬리 휘두르기다. */
export type FriendPose = 'stand' | 'run' | 'hop' | 'swing' | 'beckon' | 'cheer';

/** Simulation이 스텝마다 넘기는 것 */
export interface FriendContext {
  tori: Tori;
  state: GameState;
  crates: readonly Crate[];
  scarecrow: Scarecrow | null;
  /** 친구가 상자를 깬다. 깼으면 true다(sim/breakables.ts의 Breakables.breakCrate). */
  breakCrate: (id: string) => boolean;
  /** (x, y)에서 아래로 maxDistance 안의 땅의 y(Simulation.groundBelow) */
  ground: (x: number, y: number, maxDistance: number) => number | null;
  /** 조작을 받는 때인지(대화, 회귀 연출, 깨어나는 중이 아닌지). 아니면 친구도 멈춘다. */
  free: boolean;
}

/** 돌담을 넘는 포물선 하나 */
interface Hop {
  fromX: number;
  toX: number;
  /** 넘는 동안 지난 시간과 다 넘는 시간(초) */
  seconds: number;
  duration: number;
  /** 발이 가장 높이 뜨는 높이(m) */
  peak: number;
}

export class FriendPlay {
  readonly data: PlayLessonData;
  private readonly talker: Talker;
  private readonly config: GameConfig;
  /** 떠난 것을 적을 상태. 회귀하면 방과 함께 놀이도 새로 만들므로 그때의 상태를 쥔다. */
  private readonly state: GameState;
  stage: FriendStage = 'start';
  pose: FriendPose = 'stand';
  /** 지금 몸짓을 시작한 뒤 지난 시간(초). 그리는 쪽이 프레임을 고른다. */
  poseSeconds = 0;
  /** 지금 차례에 들어선 뒤 지난 시간(초) */
  private stageSeconds = 0;
  /** 몸의 가운데 x와 발밑 y. 공중이면 lift만큼 떠 있다. */
  x: number;
  y: number;
  lift = 0;
  facing: 1 | -1 = -1;
  /** 0(안 보임)~1. 떠날 때 옅어진다. */
  alpha = 1;
  /** 반기기나 휘두르기처럼 시간이 정해진 몸짓이 끝나기까지(초)와 끝나면 넘어갈 차례 */
  private hold = 0;
  private then: FriendStage | null = null;
  private hop: Hop | null = null;
  /** 휘두르는 중이면 칠 것, 휘두를 수, 이미 친 마지막 휘두르기(0부터) */
  private swingTarget: 'crate' | 'scarecrow' | null = null;
  private swingCount = 0;
  private swingDone = -1;
  /** 처음 차례에서 토리가 서 있던 x. 이만큼에서 움직이면 친구가 달려 나간다. */
  private toriStartX: number | null = null;

  constructor(data: PlayLessonData, talker: Talker, state: GameState, config: GameConfig) {
    this.data = data;
    this.talker = talker;
    this.config = config;
    this.state = state;
    this.x = talker.data.x;
    this.y = talker.data.y;
    if (state.memory[PLAYED.friendLeft]) this.enter('gone');
    this.place();
  }

  get present(): boolean {
    return this.stage !== 'gone';
  }

  /** 한 스텝 */
  step(context: FriendContext): void {
    if (this.stage === 'gone' || !context.free) {
      this.place();
      return;
    }
    if (!this.config.friendPlay.enabled) {
      this.place();
      return;
    }
    this.poseSeconds += FIXED_DT;
    this.stageSeconds += FIXED_DT;
    this.learn(context);
    if (this.hold > 0) {
      this.hold -= FIXED_DT;
      this.advanceSwing(context);
      if (this.hold <= 0 && this.then) {
        const next = this.then;
        this.then = null;
        this.enter(next);
      }
      this.place();
      return;
    }
    this.act(context);
    this.place();
  }

  /**
   * 지금 띄울 키 그림. 친구가 해 보인 뒤 friendPlay.hintSeconds 동안 따라 하지 않았을 때만 띄운다.
   * 걷기(D나 →)와 점프(SPACE)는 토리 위에, 꼬리 공격은 칠 상자나 허수아비 위에 뜬다.
   */
  marks({ tori, crates, scarecrow }: Pick<FriendContext, 'tori' | 'crates' | 'scarecrow'>): HintMark[] {
    const { friendPlay, hint } = this.config;
    if (!friendPlay.enabled || !hint.enabled || this.hold > 0 || this.stageSeconds < friendPlay.hintSeconds) return [];
    const { x, y } = tori.position;
    const { wall } = this.data;
    switch (this.stage) {
      case 'start':
        return [{ keys: ['move'], at: { kind: 'tori' } }];
      case 'call':
        // 돌담에서 먼 동안은 걷기를, 돌담 앞에 오면 점프를 알려 준다
        if (x > wall.left) return [];
        return [{ keys: [wall.left - x > 1.2 ? 'move' : 'jump'], at: { kind: 'tori' } }];
      case 'crate': {
        const crate = crates.find(({ data }) => data.id === this.data.toriCrate);
        if (!crate || crate.broken || Math.abs(crate.data.x - x) > hint.range || Math.abs(crate.data.y - y) > hint.range) return [];
        return [{ keys: ['attack'], at: { kind: 'above', x: crate.data.x, y: crate.data.y - crate.data.size } }];
      }
      case 'scarecrow': {
        if (!scarecrow || Math.abs(scarecrow.data.x - x) > hint.range) return [];
        const top = { x: scarecrow.data.x, y: scarecrow.data.y - scarecrow.data.height - 0.05 };
        // 1타와 2타. 앞 키를 누르고 0.3초 뒤에 같은 키를 누르는 모습이다. 1타의 이어 치기 구간(config/moves.ts의 chain) 안이다
        return [{ keys: ['attack', 'attack'], gap: COMBO_GAP, at: { kind: 'above', ...top } }];
      }
      default:
        return [];
    }
  }

  // ---- 차례마다 ----

  private act(context: FriendContext): void {
    const { tori, crates, scarecrow, state } = context;
    const { data } = this;
    const { friendPlay } = this.config;
    const toriX = tori.position.x;
    // 토리가 몬스터 구역 너머로 앞서 갔으면 어느 차례에서든 따라 떠난다
    if (this.stage !== 'start' && this.stage !== 'leave' && toriX > data.passX) {
      this.enter('leave');
      return;
    }
    switch (this.stage) {
      case 'start': {
        this.toriStartX ??= toriX;
        this.face(toriX);
        this.setPose('stand');
        if (Math.abs(toriX - this.toriStartX) > START_MOVE || state.talkedTo.includes(this.talker.id) || toriX > this.x) this.enter('lead');
        return;
      }
      case 'lead':
        if (this.runTo(data.callX, context)) this.enter(this.wallCrossed(tori) ? 'demoCrate' : 'call');
        return;
      case 'call':
        this.face(toriX);
        this.setPose('beckon');
        if (this.wallCrossed(tori)) this.cheer('demoCrate');
        return;
      case 'demoCrate': {
        const demo = crates.find(({ data: crate }) => crate.id === data.demoCrate);
        if (!demo || demo.broken) {
          this.enter('crate');
          return;
        }
        // 토리가 상자들을 지나 앞서 갔으면 깨 보이지 않고 허수아비로 간다
        if (toriX > data.crateWatchX + PASSED) {
          this.enter('toScarecrow');
          return;
        }
        this.facing = Math.sign(demo.data.x - this.x) >= 0 ? 1 : -1;
        this.setPose('stand');
        if (Math.abs(toriX - this.x) <= friendPlay.watchRange) this.swing('crate', 1, 'crate');
        return;
      }
      case 'crate': {
        const mine = crates.find(({ data: crate }) => crate.id === data.toriCrate);
        if (!mine || mine.broken) {
          this.cheer('toScarecrow');
          return;
        }
        if (toriX > data.crateWatchX + PASSED) {
          this.enter('toScarecrow');
          return;
        }
        if (!this.runTo(data.crateWatchX, context)) return;
        this.face(toriX);
        this.setPose('stand');
        return;
      }
      case 'toScarecrow':
        if (!scarecrow || this.scarecrowDone(scarecrow)) {
          this.enter('foes');
          return;
        }
        if (!this.runTo(data.scarecrowDemoX, context)) return;
        this.facing = scarecrow.data.x >= this.x ? 1 : -1;
        this.setPose('stand');
        if (Math.abs(toriX - this.x) <= friendPlay.watchRange) this.enter('demoScarecrow');
        return;
      case 'demoScarecrow':
        this.swing('scarecrow', 2, 'scarecrow');
        return;
      case 'scarecrow':
        if (!scarecrow || this.scarecrowDone(scarecrow)) {
          this.cheer('foes');
          return;
        }
        // 쳐 보인 자리에서 물러난다. 토리가 서서 칠 자리를 비우고, 허수아비 쪽을 보며 기다린다
        if (!this.backTo(data.scarecrowWatchX, scarecrow.data.x, context)) return;
        this.facing = scarecrow.data.x >= this.x ? 1 : -1;
        this.setPose('stand');
        return;
      case 'foes': {
        const down = data.foes.every((id) => state.guardsDown.includes(id));
        if (down) {
          this.cheer('leave');
          return;
        }
        if (!this.runTo(data.scarecrowWatchX, context)) return;
        this.face(toriX);
        // 몬스터와 싸우는 토리를 손짓으로 북돋운다
        this.setPose('beckon');
        return;
      }
      case 'leave': {
        const arrived = this.runTo(data.exitX, context);
        const left = data.exitX - this.x;
        this.alpha = Math.min(1, Math.max(0, left / Math.max(0.05, friendPlay.fadeDistance)));
        if (arrived) this.enter('gone');
        return;
      }
      default:
        return;
    }
  }

  /** 토리가 해낸 것을 배운 것으로 적는다. 꼬리 공격은 상자를 깨거나 허수아비를 치면 배운 것이다. */
  private learn({ state, crates, scarecrow }: FriendContext): void {
    if (state.memory[LEARNED.attack]) return;
    const mine = crates.find(({ data }) => data.id === this.data.toriCrate);
    if (mine?.broken || (scarecrow && scarecrow.hits > 0)) state.memory[LEARNED.attack] = true;
  }

  private scarecrowDone(scarecrow: Scarecrow): boolean {
    return scarecrow.comboLanded || scarecrow.hits >= this.config.friendPlay.comboHits;
  }

  /** 토리가 돌담을 넘어 그 너머 땅에 섰는지 */
  private wallCrossed(tori: Tori): boolean {
    return tori.position.x > this.data.wall.right && tori.grounded;
  }

  // ---- 몸짓 ----

  private enter(stage: FriendStage): void {
    this.stage = stage;
    this.stageSeconds = 0;
    // 떠나기 시작하면 적는다. 다 달려 나가기 전에 회귀해도 다시 나오지 않는다
    if (stage === 'leave') this.state.memory[PLAYED.friendLeft] = true;
    if (stage === 'gone') this.alpha = 0;
  }

  private setPose(pose: FriendPose): void {
    if (this.pose === pose) return;
    this.pose = pose;
    this.poseSeconds = 0;
  }

  private face(x: number): void {
    if (Math.abs(x - this.x) > 0.05) this.facing = x > this.x ? 1 : -1;
  }

  /** 폴짝이며 반긴 뒤 next로 간다 */
  private cheer(next: FriendStage): void {
    this.setPose('cheer');
    this.poseSeconds = 0;
    this.hold = Math.max(FIXED_DT, this.config.friendPlay.cheerSeconds);
    this.then = next;
  }

  /** count번 휘두른 뒤 next로 간다. 휘두를 때마다 target을 친다. */
  private swing(target: 'crate' | 'scarecrow', count: number, next: FriendStage): void {
    const { swingSeconds, swingGap } = this.config.friendPlay;
    this.swingTarget = target;
    this.swingCount = count;
    this.swingDone = -1;
    this.setPose('swing');
    this.poseSeconds = 0;
    this.hold = count * swingSeconds + (count - 1) * swingGap;
    this.then = next;
  }

  /** 휘두르는 동안 꼬리가 닿는 때에 상자를 깨거나 허수아비를 흔든다. 한 번 휘두를 때 한 번 친다. */
  private advanceSwing({ crates, scarecrow, breakCrate }: FriendContext): void {
    if (this.pose !== 'swing' || !this.swingTarget) return;
    const { swingSeconds, swingHitAt, swingGap } = this.config.friendPlay;
    const index = Math.floor(this.poseSeconds / (swingSeconds + swingGap));
    const within = this.poseSeconds - index * (swingSeconds + swingGap);
    if (index >= this.swingCount || index <= this.swingDone || within < swingHitAt) return;
    this.swingDone = index;
    if (this.swingTarget === 'crate') {
      const demo = crates.find(({ data }) => data.id === this.data.demoCrate);
      if (demo && !demo.broken) breakCrate(demo.data.id);
    } else if (scarecrow) scarecrow.jolt(this.facing, this.config);
  }

  /** x까지 달린다. 가는 길에 돌담이 있으면 뛰어넘는다. 닿았으면 true다. */
  private runTo(x: number, context: FriendContext): boolean {
    if (this.hop) return this.flyHop(context) && false;
    const gap = x - this.x;
    if (Math.abs(gap) < ARRIVE) {
      this.x = x;
      this.settle(context);
      return true;
    }
    const direction = gap > 0 ? 1 : -1;
    this.facing = direction;
    this.setPose('run');
    const { wall } = this.data;
    const { hopRun, runSpeed } = this.config.friendPlay;
    const take = direction > 0 ? wall.left - hopRun : wall.right + hopRun;
    const before = this.x;
    this.x += direction * Math.min(Math.abs(gap), runSpeed * FIXED_DT);
    // 돌담 앞의 뛰는 자리를 지나면 돌담 너머로 뛴다
    if ((before - take) * direction < 0 && (this.x - take) * direction >= 0 && (x - take) * direction > 0) {
      this.x = take;
      this.startHop(direction > 0 ? wall.right + hopRun : wall.left - hopRun);
      return false;
    }
    this.settle(context);
    return false;
  }

  /** 보는 쪽은 그대로 두고 x까지 뒤로 폴짝 물러난다. 닿았으면 true다. */
  private backTo(x: number, lookAt: number, context: FriendContext): boolean {
    if (this.hop) {
      this.flyHop(context);
      this.facing = lookAt >= this.x ? 1 : -1;
      return false;
    }
    if (Math.abs(x - this.x) < ARRIVE) return true;
    this.startHop(x, BACK_HOP);
    this.facing = lookAt >= this.x ? 1 : -1;
    return false;
  }

  private startHop(toX: number, peak?: number): void {
    const { wall } = this.data;
    const { hopClear, runSpeed } = this.config.friendPlay;
    const distance = Math.abs(toX - this.x);
    let height = peak ?? 0;
    if (peak === undefined) {
      // 돌담의 두 모서리 위로 hopClear를 비우는 포물선. 모서리는 뛴 자리에서 hopRun만큼 간 때(전체의 t)에 지난다
      const wallHeight = Math.max(0, this.y - wall.top);
      const t = Math.min(0.5, Math.abs(Math.min(Math.abs(wall.left - this.x), Math.abs(wall.right - this.x))) / Math.max(distance, 1e-3));
      height = (wallHeight + hopClear) / Math.max(4 * t * (1 - t), 0.2);
    }
    this.hop = { fromX: this.x, toX, seconds: 0, duration: Math.max(0.3, distance / Math.max(runSpeed, 0.5)), peak: height };
    this.setPose('hop');
    this.poseSeconds = 0;
  }

  /** 포물선을 한 스텝 날고, 내렸으면 true다 */
  private flyHop(context: FriendContext): boolean {
    const hop = this.hop;
    if (!hop) return true;
    hop.seconds += FIXED_DT;
    const t = Math.min(1, hop.seconds / hop.duration);
    this.x = hop.fromX + (hop.toX - hop.fromX) * t;
    this.lift = 4 * hop.peak * t * (1 - t);
    if (t < 1) return false;
    this.hop = null;
    this.lift = 0;
    this.settle(context);
    return true;
  }

  /** 발을 그 자리의 땅에 붙인다. 땅을 찾지 못하면 그대로 둔다. */
  private settle({ ground }: FriendContext): void {
    const y = ground(this.x, this.y - GROUND_PROBE, GROUND_PROBE * 2 + 1);
    if (y !== null) this.y = y;
  }

  /** 인물(말 걸기와 말풍선)을 친구의 자리에 옮긴다. 처음 자리에서 서 있을 때만 말을 걸 수 있다. */
  private place(): void {
    this.talker.moveTo({ x: this.x, y: this.y - this.lift });
    this.talker.silent = this.stage !== 'start';
  }

  /** 테스트와 디버그가 보는 자리 */
  get position(): Point {
    return { x: this.x, y: this.y - this.lift };
  }
}

/** 처음 차례에서 토리가 이만큼(m) 움직이면 친구가 달려 나간다. 다가가 말을 걸 만큼은 남긴다 */
const START_MOVE = 0.6;
/** 목표 자리에 이만큼(m) 가까우면 닿은 것으로 본다 */
const ARRIVE = 0.04;
/** 토리가 친구가 선 자리를 이만큼(m) 넘어가면 그 차례를 건너뛴다 */
const PASSED = 1;
/** 뒤로 물러나는 폴짝의 높이(m) */
const BACK_HOP = 0.35;
/** 땅을 찾는 레이를 발밑보다 이만큼(m) 위에서 쏜다 */
const GROUND_PROBE = 0.6;
/** 허수아비의 1타와 2타 키 그림에서 두 키 사이(초) */
const COMBO_GAP = 0.3;
