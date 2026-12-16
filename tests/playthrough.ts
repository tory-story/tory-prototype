import { DEFAULTS } from '../src/config/defaults';
import { BITE_WEAPON, tailWeapons } from '../src/config/weapons';
import { GI_BRIDGE_GAP, GI_CATWALK, GI_LOOP, GI_SECTION } from '../src/rooms/giSection';
import type { Point } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { Action, InputState } from '../src/sim/inputState';
import type { Simulation } from '../src/sim/simulation';
import { wantWeapon } from './bossRun';
import { pressBite } from './duelist';
import type { Duelist } from './duelist';
import { skilled } from './firstFightBot';
import { groupPolicy } from './foeBot';
import { Flawless, humanBoss, humanFirstFight } from './humanPlayer';
import type { Human } from './humanPlayer';

/**
 * #1의 처음 자리부터 엔딩까지 한 판을 잇는 봇(새 계획 10절 9단계). 문, 덫, 몬스터, 싸움을 하나도 빼지 않은 방을 상태만 보고 걷는다.
 * 할 일(GOALS)은 차례로 놓여 있고, 저마다 상태로 끝났는지 안다. 쓰러져 회귀하면 되돌아간 상태에서 끝나지 않은 첫 할 일부터 다시 한다.
 * 스텝마다 한 번 넘어가는 제너레이터라서, 테스트는 시뮬레이션을 직접 돌리고(tests/playthrough.test.ts) 배포된 빌드에서는 같은 봇이
 * 키 이벤트를 보낸다. 그래서 이 파일은 시뮬레이션의 상태를 읽기만 하고 입력(out)만 적는다.
 */
export interface PlayOptions {
  /** 대사 한 줄을 읽는 시간(초). 글자 수를 받는다 */
  readSeconds?: (letters: number) => number;
  /** 할 일을 시작하기 전에 서서 둘러보는 시간(초) */
  lookSeconds?: number;
  /**
   * 길을 어긋난 차례로 간다(2026-12-16에 독니를 #7의 쇠 다리로 옮기며 다시 나눴다).
   * wall은 쇠 다리의 독니를 지나쳐 줄기 벽에 먼저 막힌 뒤 되돌아와 집는다. fire는 불 무기를 끝까지 집지 않는다.
   * loop는 불을 지나쳐 줄기 벽에 막힌 뒤 #5까지 되돌아 내려가 불을 집고, 갈색 덤불을 태워 큰 방의 위쪽으로 #7에 다시 오른다.
   */
  detour?: 'wall' | 'fire' | 'loop';
  /** 보스전에 맡길 무기. 꼬리에 다는 무기 하나다(weapon.bossPicks) */
  picks?: readonly string[];
  /** 몬스터의 예고를 놓칠 확률과 반응하는 데 걸리는 시간(tests/foeBot.ts) */
  foes?: { miss?: number; reaction?: number; attackEvery?: number; jitter?: number; timing?: number; seed?: number };
  /** 사람처럼 늦고 틀리는 플레이어. 주면 몬스터, 첫 전투, 보스전, 다리와 바위에서 이 사람의 실수를 섞는다(tools/balance.ts) */
  human?: Human;
  /** 첫 전투에서 칠 무기. 주지 않았거나 아직 없으면 독니다 */
  duelWeapon?: string;
}

export interface PlayLog {
  goal: string;
  at: number;
  seconds: number;
  rewinds: number;
  lights: number;
  gauge: number;
  weapons: string[];
}

type Walk<T = void> = Generator<void, T, void>;
interface Box {
  left: number;
  right: number;
  top: number;
}
interface Goal {
  name: string;
  done: (play: Playthrough) => boolean;
  go: (play: Playthrough) => Walk;
}

/** 회귀해서 하던 일이 끊겼다 */
class Rewound extends Error {}
/** 더 나아가지 못했다. 어디서 무엇을 하다 막혔는지 담는다 */
export class Stuck extends Error {}

const DT = 1 / 60;
const m = (px: number): number => px / 150;
const box = (left: number, right: number, top: number): Box => ({ left: m(left), right: m(right), top: m(top) });
const byId = <T extends { id: string }>(list: readonly T[] | undefined, id: string): T => {
  const found = (list ?? []).find((each) => each.id === id);
  if (!found) throw new Error(`${id}가 방에 없다`);
  return found;
};

const TRAP_2 = byId(GI_SECTION.traps, 'scene-2-trap');
const TRAP_7 = byId(GI_SECTION.traps, 'scene-7-trap');
const TRAP_9 = byId(GI_SECTION.traps, 'scene-9-trap');
const WALL_3 = byId(GI_SECTION.vineWalls, 'scene-3-wall');
const THORN = byId(GI_SECTION.vineWalls, 'scene-4-thorn');
const FANG_WALL = byId(GI_SECTION.vineWalls, 'scene-7-fang-gate');
const STAR_WALL = byId(GI_SECTION.vineWalls, 'scene-9-star-gate');
const weaponSpot = (kind: string): Point => (GI_SECTION.weapons ?? []).find((each) => each.kind === kind)!;
const RUNGS = GI_LOOP.talkRungs.map(([left, right, top]) => box(left, right, top));
const LANDING: Box = { ...box(...GI_LOOP.landing), right: m(GI_LOOP.lift.right) };
const DECK = box(...GI_LOOP.deck);
const CHUTE = GI_LOOP.chute.map(([left, right, top]) => box(left, right, top));
const LID = box(GI_LOOP.lid.left, GI_LOOP.lid.right, GI_LOOP.lid.top);
/** #7의 건물 계단에서 쇠 다리의 계단참과 높이가 같은 칸. 여기서 오른쪽으로 걸으면 다리로 올라선다 */
const CATWALK_STEP = m(GI_CATWALK.left - 65);
const CATWALK_DECK = box(GI_CATWALK.stairTop, GI_CATWALK.end, GI_CATWALK.deck);
const STEPS_5 = [box(4546, 4906, 551), box(5116, 5476, 379), box(5686, 6926, 206)];
const SHAFT_UP = [box(7297, 7636, -2020), box(6550, 7087, -2174), box(7297, 7636, -2313), box(6672, 7087, -2451), box(4835, 6672, -2590)];
const [DUEL_8] = GI_SECTION.duels;
const FLOOR_4 = m(GI_LOOP.hallFloor);

export class Playthrough {
  readonly out: InputState = createInputState();
  readonly log: PlayLog[] = [];
  readonly notes: string[] = [];
  /** 쓴 시간(초). 히트스톱을 뺀 시뮬레이션의 시간이다 */
  time = 0;
  private readonly source: () => Simulation;
  readonly options: PlayOptions;
  /** 막힌 줄기 벽을 보고 왔는지(detour) */
  turnedBack = false;
  private rewinds = 0;
  /** 지난 스텝의 방(Simulation.generation). 방을 다시 만든 회귀면 바뀌고, 잔상으로 돌아간 회귀면 그대로다 */
  private generation = 0;
  /** 위기에서 고를 잔상과, 그것을 정하는 때. 위기가 아니면 null이다 */
  private choice: { at: number; index: number } | null = null;
  /** 조작이 막힌 동안 넣을 좌우 입력. 잔상을 옮길 때만 쓴다 */
  private steer = 0;
  private line: object | null = null;
  private lineAt = 0;
  private lastMash = 0;
  /** 꼬리 대신 독니로 치는지(equip, tests/duelist.ts의 pressBite) */
  biting = false;

  /** source는 지금 도는 시뮬레이션을 준다(배포된 빌드에서는 window.tori.sim이다) */
  constructor(source: () => Simulation, options: PlayOptions = {}) {
    this.source = source;
    this.options = options;
  }

  get sim(): Simulation {
    return this.source();
  }

  /** tests/bossRun.ts와 tests/firstFightBot.ts의 입력이 읽는 이름들 */
  get input(): InputState {
    return this.out;
  }

  get using(): string | null {
    return this.biting ? BITE_WEAPON : this.sim.state.weapon;
  }

  get center(): Point {
    return this.sim.tori.position;
  }

  get duel() {
    return this.sim.duels.find((duel) => duel.active) ?? this.sim.duels[0];
  }

  get foe() {
    return this.duel.opponent;
  }

  // ---- 한 판 ----

  *run(): Walk {
    this.rewinds = this.sim.state.rewinds;
    this.generation = this.sim.generation;
    for (let tries = 0; tries < 400; tries += 1) {
      const goal = GOALS.find((each) => !each.done(this));
      if (!goal) return;
      const { state } = this.sim;
      const entry: PlayLog = { goal: goal.name, at: this.time, seconds: 0, rewinds: state.rewinds, lights: state.lights, gauge: state.gauge, weapons: [...state.weaponsHeld] };
      this.log.push(entry);
      if (this.log.filter(({ goal: name }) => name === goal.name).length > 12) throw this.stuck(`${goal.name}을 열두 번 넘게 되풀이했다`);
      try {
        yield* this.rest(this.options.lookSeconds ?? 0);
        yield* goal.go(this);
      } catch (error) {
        if (!(error instanceof Rewound)) throw error;
        this.notes.push(`${this.time.toFixed(1)}초 ${goal.name}에서 회귀했다`);
      }
      entry.seconds = this.time - entry.at;
    }
    throw this.stuck('할 일을 400번 되풀이했다');
  }

  stuck(why: string): Stuck {
    const { x, y } = this.center;
    const { state } = this.sim;
    return new Stuck(`${why} (${x.toFixed(2)}, ${y.toFixed(2)}) ${this.time.toFixed(1)}초, 상태 ${JSON.stringify({ w: state.weapon, held: state.weaponsHeld, talked: state.talkedTo, walls: state.wallsOpened, saved: state.checkpoints, keys: state.keys, lights: state.lights, gauge: state.gauge, rewinds: state.rewinds })}`);
  }

  /** 한 스텝 넘긴다. 대사는 읽고 넘기고, 위기면 잔상을 고르고, 쓰러졌으면 E를 눌러 꼬리를 자르고, 묶였으면 연타한다 */
  *step(): Walk {
    pressBite(this.out, this.biting);
    yield;
    this.time += DT;
    for (const action of Object.keys(this.out.pressed) as Action[]) this.out.pressed[action] = false;
    for (let i = 0; this.blocked(); i += 1) {
      if (i > 120 / DT) throw this.stuck('조작이 2분 동안 막혔다');
      this.out.moveX = this.steer;
      this.out.held.jump = false;
      yield;
      this.time += DT;
      for (const action of Object.keys(this.out.pressed) as Action[]) this.out.pressed[action] = false;
    }
    this.out.held.interact = false;
    const { rewinds } = this.sim.state;
    const rebuilt = this.sim.generation !== this.generation;
    this.generation = this.sim.generation;
    if (rewinds !== this.rewinds) {
      this.rewinds = rewinds;
      // 잔상으로 돌아갔으면 싸움이 그대로 이어지므로 하던 일을 계속한다
      if (rebuilt) throw new Rewound();
    }
  }

  /** 조작이 막혀 있으면 그때 할 입력을 적고 참을 준다 */
  private blocked(): boolean {
    const { sim } = this;
    if (sim.eliminated) throw this.stuck('탈락했다');
    this.steer = 0;
    if (sim.recall.active) {
      this.chooseEcho();
      return true;
    }
    this.choice = null;
    const down = sim.hazards.collapsed || sim.duels.some((duel) => duel.phase === 'downed');
    this.out.held.interact = down;
    if (down) return true;
    const { dialogue } = sim;
    if (dialogue) {
      if (dialogue !== this.line) {
        this.line = dialogue;
        this.lineAt = this.time;
      }
      const letters = dialogue.text.length + (dialogue.aside?.length ?? 0);
      if (sim.lineReady && this.time - this.lineAt >= (this.options.readSeconds?.(letters) ?? 0)) this.out.pressed.nextLine = true;
      return true;
    }
    if (sim.hazards.bound || sim.duels.some((duel) => duel.bound)) {
      if (this.time - this.lastMash > 0.12) {
        this.out.pressed.attack = true;
        this.lastMash = this.time;
      }
      return sim.hazards.bound;
    }
    return sim.rewinding || sim.waking || sim.bridgeFall.active || sim.hazards.holdsTori || sim.stowing;
  }

  /** 위기에 뜬 잔상을 둘러본 뒤 하나로 옮겨 가서 E를 누른다. 사람이 없으면(human) 가장 가까운 것을 바로 고른다 */
  private chooseEcho(): void {
    const { recall, duel } = this.sim;
    if (recall.phase !== 'choosing') return;
    const { human } = this.options;
    const most = duel?.toriMaxHealth ?? 1;
    this.choice ??= {
      at: this.time + (human ? 0.6 + 2 * human.react() : 0.5),
      index: human ? human.pickEcho(recall.echoes.map(({ health }) => health / most)) : 0,
    };
    if (this.time < this.choice.at) return;
    const away = this.choice.index - recall.selected;
    if (away === 0) this.out.pressed.interact = true;
    // 키를 새로 눌러야 한 칸 옮겨 간다. 왼쪽이 먼 때다
    else if (this.out.moveX === 0) this.steer = away > 0 ? -1 : 1;
  }

  *rest(seconds: number): Walk {
    this.out.moveX = 0;
    const until = this.time + seconds;
    do yield* this.step();
    while (this.time < until);
  }

  /** 참이 될 때까지 each를 부르며 넘긴다. seconds 안에 되지 않으면 거짓이다 */
  *until(done: () => boolean, seconds: number, each?: () => void): Walk<boolean> {
    const end = this.time + seconds;
    while (this.time < end) {
      if (done()) return true;
      each?.();
      yield* this.step();
    }
    return done();
  }

  // ---- 걷기와 뛰기 ----

  jump(): void {
    this.out.pressed.jump = true;
    this.out.held.jump = true;
  }

  /** dir 쪽으로 걷고, 막혀 서면 뛴다. 덫과 날아오는 덩굴도 넘거나 끊는다 */
  *walk(dir: number, seconds: number, done: () => boolean): Walk<boolean> {
    let mark = this.center.x;
    let since = this.time;
    const reached = yield* this.until(done, seconds, () => {
      const { x } = this.center;
      this.out.moveX = dir;
      this.out.held.jump = !this.sim.tori.grounded;
      if (Math.abs(x - mark) > 0.1) {
        mark = x;
        since = this.time;
      } else if (this.time - since > 0.2 && this.sim.tori.grounded) {
        this.jump();
        since = this.time;
      }
      for (const trap of [TRAP_7, TRAP_9]) {
        const ahead = (trap.x - x) * dir;
        if (Math.abs(this.center.y - trap.y) < 1.5 && ahead > 0 && ahead < 0.95 && this.sim.tori.grounded) this.jump();
      }
      // 바위 조각의 표시가 뜨면 그 앞에 서서 떨어지기를 기다린다
      if (this.sim.hazards.rockDrops.some(({ data, phase }) => (phase === 'warning' || phase === 'falling') && (data.x - x) * dir > 0 && (data.x - x) * dir < 1.8)) {
        this.out.moveX = 0;
        since = this.time;
      }
      const vine = this.sim.hazards.vines.find(({ tipX }) => Math.abs(tipX - x) < 1.4);
      if (vine) this.out.pressed.attack = true;
    });
    this.out.held.jump = false;
    return reached;
  }

  *walkTo(x: number, seconds = 20): Walk<boolean> {
    for (let i = 0; i < 4; i += 1) {
      const dir = x > this.center.x ? 1 : -1;
      if (!(yield* this.walk(dir, seconds, () => (this.center.x - x) * dir >= 0))) return false;
      yield* this.rest(0.15);
      if (Math.abs(this.center.x - x) < 0.35) return true;
    }
    return true;
  }

  on({ left, right, top }: Box): boolean {
    const { x, y } = this.center;
    return this.sim.tori.grounded && x > left - 0.35 && x < right + 0.35 && y < top && y > top - 1;
  }

  /** dir 쪽으로 걷다가 jumpAt을 지나면 뛰어 to에 내려선다. dash면 대시 점프다 */
  *leap(to: Box, jumpAt: number, dir: number, dash = false): Walk<boolean> {
    let phase = 0;
    const landed = yield* this.until(
      () => phase > 1 && this.sim.tori.grounded,
      6,
      () => {
        const { x, y } = this.center;
        const ready = dir === 0 || (x - jumpAt) * dir >= 0;
        this.out.held.jump = phase > 0;
        this.out.moveX = phase > 1 && x > to.left + 0.2 && x < to.right - 0.2 && y < to.top ? 0 : dir;
        if (phase === 0 && ready && this.sim.tori.grounded) {
          if (dash) this.out.pressed.dash = true;
          this.jump();
          phase = 1;
        } else if (phase === 1 && !this.sim.tori.grounded) phase = 2;
      },
    );
    this.out.held.jump = false;
    yield* this.rest(0.15);
    return landed && this.on(to);
  }

  /** route를 차례로 오른다. 떨어졌으면 거짓이다 */
  *climb(route: readonly Box[], firstJumpAt: number): Walk<boolean> {
    const first = route[0];
    if (!(yield* this.walkTo(firstJumpAt - Math.sign((first.left + first.right) / 2 - firstJumpAt) * 0.4))) return false;
    if (!(yield* this.leap(first, firstJumpAt, Math.sign((first.left + first.right) / 2 - firstJumpAt)))) return false;
    for (let i = 1; i < route.length; i += 1) {
      const [from, to] = [route[i - 1], route[i]];
      const dir = to.left + to.right > from.left + from.right ? 1 : -1;
      const edge = dir > 0 ? from.right : from.left;
      if ((this.center.x - (edge - dir * 0.2)) * dir > -0.1) yield* this.walkTo(edge - dir * 0.8, 3);
      if (!(yield* this.leap(to, edge - dir * 0.2, dir))) return false;
    }
    return true;
  }

  /** 오른쪽으로 걷다가 jumpAt을 지나면 뛰고, dashAfter가 있으면 그만큼의 스텝 뒤에 대시를 붙인다(대시 점프). 내려설 때까지 기다린다 */
  *hop(jumpAt: number, dashAfter: number | null): Walk {
    yield* this.until(() => this.center.x >= jumpAt, 15, () => (this.out.moveX = 1));
    let steps = 0;
    yield* this.until(
      () => steps > 3 && this.sim.tori.grounded,
      3,
      () => {
        this.out.moveX = 1;
        if (steps === 0) this.jump();
        if (steps === dashAfter) this.out.pressed.dash = true;
        steps += 1;
      },
    );
    this.out.held.jump = false;
  }

  /** 리프트 가운데에 서서 반대쪽 끝까지 타고 간다 */
  *ride(id: string): Walk<boolean> {
    const lift = byId(this.sim.lifts.items.map((item) => ({ id: item.data.id, item })), id).item;
    if (!(yield* this.walkTo((lift.data.left + lift.data.right) / 2, 10))) return false;
    this.out.moveX = 0;
    // 반대쪽에 있던 리프트가 먼저 내려오거나 올라오기도 하므로, 토리가 옮겨진 뒤에 멈추는 것을 기다린다
    const from = this.center.y;
    return yield* this.until(() => !lift.moving && Math.abs(this.center.y - from) > 2, 25);
  }

  // ---- 손에 든 것 ----

  /** 그 무기로 치게 한다. 독니는 깨물기 키로 치고, 나머지는 바꾸기 키로 꼬리에 든다 */
  *equip(kind: string): Walk {
    this.biting = kind === BITE_WEAPON && this.sim.canBite;
    if (this.biting) return;
    for (let i = 0; i < 8 && this.sim.state.weapon !== kind; i += 1) {
      this.out.pressed.swap = true;
      yield* this.rest(0.25);
    }
    if (this.sim.state.weapon !== kind) throw this.stuck(`${kind}을 들지 못했다`);
  }

  *take(kind: string): Walk {
    const { x } = weaponSpot(kind);
    if (!(yield* this.walkTo(x, 8))) throw this.stuck(`${kind}에 닿지 못했다`);
    this.out.pressed.interact = true;
    yield* this.rest(0.3);
    if (!this.sim.state.weaponsHeld.includes(kind)) this.notes.push(`${this.time.toFixed(1)}초 ${kind}을 집지 못했다`);
  }

  *talkTo(id: string): Walk {
    if (!(yield* this.until(() => this.sim.nearTalker?.id === id, 3))) throw this.stuck(`${id}에게 말을 걸 수 없다`);
    this.out.moveX = 0;
    this.out.pressed.interact = true;
    yield* this.rest(0.2);
  }

  /** dir을 보고 done이 될 때까지 0.3초마다 친다 */
  *swing(dir: number, done: () => boolean, seconds = 8): Walk<boolean> {
    this.out.moveX = dir;
    yield* this.until(() => this.sim.tori.facing === dir, 0.5);
    this.out.moveX = 0;
    let last = -1;
    return yield* this.until(done, seconds, () => {
      this.out.moveX = 0;
      if (this.time - last < 0.3) return;
      this.out.pressed.attack = true;
      last = this.time;
    });
  }

  /** 몬스터 무리를 쓰러뜨린다. 판에서 떨어졌으면 거짓이다 */
  *clear(ids: readonly string[], ground: readonly [number, number], fallY: number, weapon?: string): Walk<boolean> {
    if (weapon) yield* this.equip(weapon);
    // 사람처럼 반응이 조금씩 흔들리게 한다. 똑같은 박자로 되풀이하면 두 몬스터 사이에서 같은 자리를 맴돌다 쓰러지기도 했다
    const policy = groupPolicy(ids, { jitter: 0.2, timing: 0.1, ...this.options.foes, human: this.options.human, ground, fallY });
    const end = this.time + 90;
    while (this.time < end) {
      const now = policy(this.sim, this.out);
      if (now !== 'go') return now === 'clear';
      yield* this.step();
    }
    throw this.stuck(`${ids.join(', ')}을 90초 안에 쓰러뜨리지 못했다`);
  }
}

// ---- 할 일 ----

const opened = (id: string) => ({ sim }: Playthrough): boolean => sim.state.wallsOpened.includes(id);
const has = (kind: string) => ({ sim }: Playthrough): boolean => sim.state.weaponsHeld.includes(kind);
const talked = (id: string) => ({ sim }: Playthrough): boolean => sim.state.talkedTo.includes(id);
const saved = (scene: number) => ({ sim }: Playthrough): boolean => sim.state.checkpoints.includes(scene);
const won = (id: string) => ({ sim }: Playthrough): boolean => sim.state.duelsWon.includes(id);
/** 앞의 할 일은 뒤의 할 일이 끝났으면 끝난 것이다 */
const past = (x: number, ...later: ((play: Playthrough) => boolean)[]) => (play: Playthrough): boolean => play.center.x > x || later.some((done) => done(play));
const upstairs = ({ center }: Playthrough): boolean => center.y < -5;
/** #7(위층 왼쪽 방)의 바닥과 그 위 */
const inWest = ({ center }: Playthrough): boolean => center.y < -16.9 && center.x < 44.5;
/** 큰 방의 위쪽(긴 판의 높이) */
const onLoop = (play: Playthrough): boolean => upstairs(play) && play.center.y > -11.5 && play.center.x < 34.5;

function* toThornRung(play: Playthrough): Walk<boolean> {
  return yield* play.climb(RUNGS, RUNGS[0].left - 1.5);
}

const bestWeapon = ({ sim }: Playthrough): string | undefined => ['heavy', 'hidden', 'cutter'].find((kind) => sim.state.weaponsHeld.includes(kind));

/** #5의 경비 몬스터 1이 서 있으면 쓰러뜨린다. 왼쪽에서도 오른쪽(리프트)에서도 온다 */
function* clearLanterns(play: Playthrough): Walk {
  if (play.sim.state.guardsDown.includes('scene-5-guard')) return;
  yield* play.clear(['scene-5-guard'], [38.2, 45.8], 3, bestWeapon(play));
}

/** 위층에 있으면 세로 통로와 리프트로 #5의 긴 발판까지 내려온다. 고리의 윗부분에서는 왼쪽으로 걸어 바닥에 내려선다 */
function* goDown(play: Playthrough): Walk {
  if (play.center.y > -5) return;
  if (onLoop(play)) {
    yield* play.walk(-1, 20, () => play.center.y > -5);
    return;
  }
  if (play.center.x < 34) yield* play.walk(1, 30, () => play.center.x > 32.5 && play.sim.tori.grounded && play.center.y > -18);
  yield* clearWest(play);
  // 왼쪽 판과 오른쪽 판 사이의 빈틈(x 47.9)으로 내려선다. 열쇠 문이 닫혀 있으면 오른쪽 판은 문에 막혀 왼쪽으로만 내려간다
  for (let i = 0; i < 6 && play.center.y < -13.5; i += 1) yield* play.walkTo(47.9, 8);
  if (play.center.y < -13.5) throw play.stuck('#7에서 세로 통로로 내려오지 못했다');
  if (!(yield* play.ride('scene-6-lift'))) throw play.stuck('세로 통로의 리프트로 내려오지 못했다');
  yield* clearLanterns(play);
}

/** 바닥에서 #5와 세로 통로를 지나 #7의 바닥 오른쪽 끝에 선다 */
function* climbShaft(play: Playthrough): Walk {
  if (play.center.y > -5) {
    if (play.center.x < 36) {
      if (play.center.y < FLOOR_4 - 1.2 && play.center.x < 27) yield* play.walk(-1, 8, () => play.sim.tori.grounded && play.center.y > FLOOR_4 - 1);
      if (!(yield* play.climb(STEPS_5, STEPS_5[0].left - 1.5))) return;
    }
    yield* clearLanterns(play);
    if (!(yield* play.ride('scene-6-lift'))) throw play.stuck('세로 통로의 리프트가 올라가지 않는다');
  }
  if (play.center.y > -13.5) {
    yield* play.walkTo(m(7000), 10);
    if (!(yield* play.climb(SHAFT_UP, SHAFT_UP[0].left - 1.4))) return;
  }
  if (play.center.x > 44.3) yield* play.walkTo(44, 5);
}

/** #7의 바닥에서 지붕까지 올라 독니 없이 줄기 벽을 쳐 본다 */
function* tryFangWall(play: Playthrough): Walk {
  if (!inWest(play)) yield* climbShaft(play);
  // 통로에서 떨어졌으면 이 할 일을 처음부터 다시 한다
  if (!inWest(play)) return;
  // 마지막 턱에서 두 몬스터가 앞을 막는다. 싸우지 않고 지나치면 둘 사이에 끼어 나아가지 못하므로 먼저 쓰러뜨린다.
  // 싸우다 세로 통로의 마지막 판으로 떨어졌으면 다시 올라와 이어 싸운다
  if (play.center.x > 33 && !(yield* clearWest(play))) return;
  if (!(yield* play.walk(-1, 30, () => play.center.x < FANG_WALL.x + 1.1))) throw play.stuck('#7의 지붕에 닿지 못했다');
  yield* play.swing(-1, () => false, 2);
  if (opened(FANG_WALL.id)(play)) throw play.stuck('줄기 벽이 독니 없이 열렸다');
  play.turnedBack = true;
}

/** #7의 바닥에 서 있으면 서 있는 몬스터를 쓰러뜨린다. 회귀하면 둘 사이의 입구에 선다. 바닥(-17.27)의 오른쪽 끝에서 떨어졌으면 거짓이다 */
function* clearWest(play: Playthrough): Walk<boolean> {
  const left = ['scene-7-guard', 'scene-7-guard-2'].filter((id) => !play.sim.state.guardsDown.includes(id));
  const { x, y } = play.center;
  if (left.length === 0 || y < -19 || y > -16 || x < 32 || x > 44.6) return true;
  return yield* play.clear(left, [32.5, 44.3], -17, bestWeapon(play));
}

/** 큰 방 바닥에서 승강장과 리프트로 고리의 윗부분에 선다 */
function* toLoop(play: Playthrough): Walk {
  for (let i = 0; i < 5; i += 1) {
    if (onLoop(play)) return;
    if (play.center.x > 27) yield* play.walk(-1, 20, () => play.center.x < RUNGS[0].left - 1.9);
    if (!(yield* toThornRung(play))) continue;
    if (!(yield* play.leap(LANDING, RUNGS[1].right - 0.2, 1))) continue;
    if (yield* play.ride('scene-4-lift')) return;
  }
  throw play.stuck('큰 방 고리에 오르지 못했다');
}

/** 큰 방의 위쪽에서 긴 판의 몬스터를 쓰러뜨리고 뚜껑을 뚫어 #7의 바닥에 선다 */
function* climbLoop(play: Playthrough): Walk {
  const lift = byId(GI_SECTION.lifts, 'scene-4-lift');
  yield* toLoop(play);
  if (!play.on(DECK)) {
    yield* play.walkTo(lift.right - 1, 4);
    if (!(yield* play.leap(DECK, lift.right - 0.2, 1))) return;
  }
  if (!(yield* play.clear(['scene-4-guard-1', 'scene-4-guard-2'], [DECK.left, DECK.right], DECK.top + 1, bestWeapon(play)))) return;
  yield* play.walkTo((CHUTE[0].left + CHUTE[0].right) / 2, 5);
  for (const to of [...CHUTE, LID]) if (!(yield* play.leap(to, 0, 0))) return;
  yield* play.rest(0.2);
}

const GOALS: readonly Goal[] = [
  {
    name: '#1 친구와 놀기',
    done: past(-34, saved(2)),
    *go(play) {
      const crate = () => play.sim.breakables.crates.find(({ data }) => data.id === 'scene-1-crate-2');
      yield* play.walk(1, 20, () => play.center.x > -45.1);
      yield* play.swing(1, () => !crate() || (crate() as unknown as { broken: unknown }).broken !== null, 4);
      yield* play.walk(1, 10, () => play.center.x > -42.6);
      yield* play.swing(1, () => false, 1.5);
      if (!(yield* play.walk(1, 30, () => play.center.x > -33.9))) throw play.stuck('#1을 지나지 못했다');
    },
  },
  {
    name: '#2 나루와 말하기',
    done: past(-28, talked('scene-2-boss')),
    *go(play) {
      if (!(yield* play.walkTo(byId(GI_SECTION.talkers, 'scene-2-boss').x - 0.5, 10))) throw play.stuck('#2의 인물에 닿지 못했다');
      yield* play.talkTo('scene-2-boss');
    },
  },
  {
    name: '#2 덩굴을 대시 점프로, 바위를 점프로 넘기',
    done: past(-13),
    *go(play) {
      const left = TRAP_2.x - TRAP_2.width / 2;
      if (play.center.x < left) yield* play.hop(left - 0.7, 8);
      // 이지 모드에는 바위가 없다
      const boulder = play.sim.hazards.boulders.at(0);
      if (boulder) yield* play.until(() => boulder.phase === 'rolling' || boulder.phase === 'gone', 4);
      if (boulder?.phase === 'rolling' && play.options.human?.fumbles('boulder', 0.6, 0.15)) {
        // 바위를 보고도 넘지 못하고 맞는다
        yield* play.until(() => boulder.phase !== 'rolling' || boulder.x < play.center.x - 1, 4);
        yield* play.rest(0.6);
      } else if (boulder?.phase === 'rolling') {
        // 서서 기다리다가 바위가 1.9m 앞에 오면 뛰어넘는다
        yield* play.until(() => boulder.x - play.center.x < 1.9, 5, () => (play.out.moveX = 0));
        yield* play.hop(-Infinity, null);
      }
      yield* play.walk(1, 10, () => play.center.x > -12.5 || play.center.x < -28);
    },
  },
  {
    name: '#3 끊긴 다리 넘기',
    done: past(m(GI_BRIDGE_GAP.right)),
    *go(play) {
      const left = m(GI_BRIDGE_GAP.left);
      // 실수하면 끝에서 보통 점프만 하거나 늦게 뛰어 빠진다
      if (play.options.human?.fumbles('bridge', 0.5, 0.08)) yield* play.walk(1, 10, () => play.sim.bridgeFall.active || play.center.x > m(GI_BRIDGE_GAP.right));
      else yield* play.hop(left - 0.3, 8);
    },
  },
  {
    name: '#3 나무상자 더미 부수기',
    done: past(WALL_3.x + 0.5, opened(WALL_3.id)),
    *go(play) {
      yield* play.walkTo(WALL_3.x - WALL_3.width / 2 - 0.8);
      if (!(yield* play.swing(1, () => opened(WALL_3.id)(play)))) throw play.stuck('상자 더미가 열리지 않는다');
    },
  },
  {
    name: '#4 아래층의 첫 적 쓰러뜨리기',
    done: (play) => play.sim.state.guardsDown.includes('scene-4-guard-first') || play.center.y < -2 || play.center.x > 18.8,
    *go(play) {
      yield* play.clear(['scene-4-guard-first'], [m(1342), RUNGS[0].left], 6, bestWeapon(play));
    },
  },
  {
    name: '#4 나루에게 말 걸고 문 열기',
    done: (play) => talked('scene-4-boss')(play),
    *go(play) {
      if (!(yield* toThornRung(play))) return;
      yield* play.walkTo(byId(GI_SECTION.talkers, 'scene-4-boss').x, 4);
      yield* play.talkTo('scene-4-boss');
    },
  },
  {
    name: '#7의 줄기 벽에 먼저 막히기(불도 독니도 없이)',
    done: (play) => play.options.detour !== 'loop' || play.turnedBack,
    go: tryFangWall,
  },
  {
    name: '#5 불 무기 얻기',
    // 불이 없어도 길은 이어진다. 불로 태우는 갈색 덤불은 큰 방 위쪽의 지름길만 막는다
    done: (play) => play.options.detour === 'fire' || has('heavy')(play),
    *go(play) {
      yield* goDown(play);
      if (play.center.x > 29) yield* play.walk(-1, 20, () => play.center.x < STEPS_5[0].left - 1.6);
      if (play.center.y < FLOOR_4 - 1.2) yield* play.walk(-1, 8, () => play.sim.tori.grounded && play.center.y > FLOOR_4 - 1);
      if (!(yield* play.climb(STEPS_5.slice(0, 2), STEPS_5[0].left - 1.5))) return;
      yield* play.take('heavy');
    },
  },
  {
    name: '#4 가시덤불 태우기',
    done: (play) => play.options.detour !== 'loop' || opened(THORN.id)(play),
    *go(play) {
      yield* goDown(play);
      if (play.center.x > 27) yield* play.walk(-1, 25, () => play.center.x < RUNGS[0].left - 1.9);
      if (!(yield* toThornRung(play))) return;
      yield* play.equip('heavy');
      yield* play.walkTo(THORN.x - 1.2, 4);
      if (!(yield* play.swing(1, () => opened(THORN.id)(play)))) throw play.stuck('가시덤불이 타지 않는다');
    },
  },
  {
    name: '#4 덤불 너머 큰 방의 위쪽을 지나 #7로 오르기',
    done: (play) => play.options.detour !== 'loop' || has('hidden')(play) || inWest(play),
    go: climbLoop,
  },
  {
    name: '#5에서 세로 통로를 지나 #7로 오르기',
    done: (play) => has('hidden')(play) || inWest(play),
    go: climbShaft,
  },
  {
    name: '#7의 줄기 벽에 먼저 막히기(독니를 지나쳐)',
    done: (play) => play.options.detour !== 'wall' || play.turnedBack,
    go: tryFangWall,
  },
  {
    name: '#7 쇠 다리에서 독니 얻기',
    done: has('hidden'),
    *go(play) {
      if (play.center.x > 33 && !play.on(CATWALK_DECK) && !(yield* clearWest(play))) return;
      // 오른쪽 바닥에서 왔으면 계단을 올라, 지붕에서 왔으면 내려서서 계단참과 높이가 같은 칸에 선 뒤, 오른쪽으로 걸어 다리에 오른다
      if (!play.on(CATWALK_DECK) && !(yield* play.walkTo(CATWALK_STEP, 15))) throw play.stuck('쇠 다리의 계단참에 닿지 못했다');
      yield* play.take('hidden');
    },
  },
  {
    name: '#7 지붕의 줄기 벽을 독니로 열기',
    done: opened(FANG_WALL.id),
    *go(play) {
      if (!inWest(play)) yield* climbShaft(play);
      if (!inWest(play)) return;
      if (play.center.x > 33 && !play.on(CATWALK_DECK) && !(yield* clearWest(play))) return;
      if (!(yield* play.walk(-1, 30, () => play.center.x < FANG_WALL.x + 1.1))) throw play.stuck('#7의 지붕에 닿지 못했다');
      yield* play.walkTo(FANG_WALL.x + 0.6 + 0.3, 2);
      yield* play.equip('hidden');
      if (!(yield* play.swing(-1, () => opened(FANG_WALL.id)(play)))) throw play.stuck('줄기 벽이 열리지 않는다');
    },
  },
  {
    name: '#8 첫 전투',
    done: won(DUEL_8.id),
    *go(play) {
      const lift = byId(play.sim.lifts.items.map((item) => ({ id: item.data.id, item })), 'scene-8-lift').item;
      if (play.center.y < DUEL_8.floorY - 2) {
        if (!(yield* play.walk(-1, 30, () => play.center.x <= (lift.data.left + lift.data.right) / 2 + 0.1))) throw play.stuck('#8의 리프트에 닿지 못했다');
        if (!(yield* play.ride('scene-8-lift'))) throw play.stuck('#8의 리프트가 내려가지 않는다');
      }
      const duel = play.sim.duels.find(({ data }) => data.id === DUEL_8.id)!;
      const { weaponsHeld } = play.sim.state;
      yield* play.equip([play.options.duelWeapon, 'hidden', ...weaponsHeld].find((kind) => kind !== undefined && weaponsHeld.includes(kind)) ?? 'hidden');
      yield* play.until(() => duel.phase === 'fighting', 12, () => (play.out.moveX = duel.phase === 'waiting' ? 1 : 0));
      const { human } = play.options;
      const run = play as unknown as Duelist;
      const bot = skilled(true);
      const fight = human ? humanFirstFight(run, human) : (time: number) => bot(run, time);
      const end = play.time + 180;
      const start = play.time;
      while (duel.phase === 'fighting' && play.time < end) {
        fight(play.time - start);
        yield* play.step();
      }
      if (duel.phase !== 'won') throw play.stuck(`첫 전투가 ${duel.phase}로 남았다`);
    },
  },
  {
    name: '#8 열쇠 얻고 리프트로 나오기',
    done: (play) => saved(9)(play) || (play.sim.state.keys.length > 0 && (play.center.x > 20 || play.center.y < -20)),
    *go(play) {
      const key = byId(GI_SECTION.keys, 'scene-8-key');
      yield* play.rest(1);
      // 열쇠는 상대가 쓰러진 자리의 바닥에 놓여 있다(sim/keys.ts)
      const x = play.sim.keys.shown(play.sim.state)[0]?.x ?? key.x;
      if (!play.sim.state.keys.includes(key.id)) yield* play.walk(x > play.center.x ? 1 : -1, 10, () => play.sim.state.keys.includes(key.id));
      if (!play.sim.state.keys.includes(key.id)) throw play.stuck('열쇠를 얻지 못했다');
      if (!(yield* play.ride('scene-8-lift'))) throw play.stuck('#8에서 올라가지 못했다');
    },
  },
  {
    name: '#7의 몬스터를 지나 세로 통로로',
    done: (play) => saved(9)(play) || (play.center.x > 44.6 && play.center.y < -11),
    *go(play) {
      yield* play.walk(1, 30, () => play.center.x > 32.5 && play.sim.tori.grounded && play.center.y > -18);
      yield* clearWest(play);
      if (!(yield* play.walk(1, 15, () => play.center.x > 44.7))) throw play.stuck('#7에서 나가지 못했다');
    },
  },
  {
    name: '#9 열쇠 문 열기',
    done: saved(9),
    *go(play) {
      if (!(yield* play.walk(1, 25, () => saved(9)(play)))) throw play.stuck('열쇠 문을 지나지 못했다');
    },
  },
  {
    name: '#9 복도를 지나 표창 얻기',
    done: has('cutter'),
    *go(play) {
      if (!(yield* play.walk(1, 60, () => play.center.x > weaponSpot('cutter').x - 0.3))) throw play.stuck('#9의 끝에 닿지 못했다');
      yield* play.take('cutter');
    },
  },
  {
    name: '#9 밧줄 발을 표창으로 끊기',
    done: opened(STAR_WALL.id),
    *go(play) {
      if (!(yield* play.walk(1, 60, () => play.center.x > STAR_WALL.x - 1.6))) throw play.stuck('밧줄 발에 닿지 못했다');
      yield* play.equip('cutter');
      if (!(yield* play.swing(1, () => opened(STAR_WALL.id)(play)))) throw play.stuck('밧줄 발이 끊기지 않는다');
    },
  },
  {
    name: '#10 접수에 무기 맡기기',
    done: ({ sim }) => sim.talkers.some(({ id, doorClosed }) => id === 'scene-10-host' && !doorClosed),
    *go(play) {
      const host = byId(GI_SECTION.talkers, 'scene-10-host');
      if (!(yield* play.walk(1, 20, () => play.center.x > host.x - 0.6))) throw play.stuck('진행자에게 닿지 못했다');
      yield* play.talkTo(host.id);
      const owned = tailWeapons(play.sim.state.weaponsHeld);
      const wish = (play.options.picks ?? ['cutter']).filter((kind) => owned.includes(kind));
      const picks = [...wish, ...owned.filter((kind) => !wish.includes(kind))].slice(0, DEFAULTS.weapon.bossPicks);
      for (const kind of picks) {
        yield* play.equip(kind);
        play.out.pressed.interact = true;
        yield* play.rest(0.5);
      }
      yield* play.rest(1.5);
    },
  },
  {
    name: '#10 보스전',
    done: ({ sim }) => sim.ending !== null,
    *go(play) {
      const duel = () => play.sim.duels.find(({ data }) => data.id === 'scene-10-boss')!;
      yield* play.until(() => duel().phase !== 'waiting', 30, () => (play.out.moveX = 1));
      yield* play.until(() => duel().phase === 'fighting', 10, () => (play.out.moveX = 0));
      const picks = [...play.sim.state.bossPicks];
      if (picks.length > 0) {
        yield* play.rest(DEFAULTS.weapon.dropSeconds + 0.05);
        yield* play.until(() => play.sim.droppingWeapons.length === 0, 4, () => (play.out.moveX = 1));
      }
      // 사람 흉내를 주지 않으면 실수하지 않는 플레이어로 싸운다. 예전의 정해 둔 입력(bossRun.ts의 pilot)은 가까이에서 쓰는 공격을 피할 줄 몰라 진다
      const { fly, weakness } = humanBoss(play as unknown as Duelist, play.options.human ?? new Flawless());
      const start = play.time;
      while (duel().phase === 'fighting' && play.time - start < 240) {
        play.biting = wantWeapon({ foe: { weakness: weakness() } } as unknown as Duelist, picks) === BITE_WEAPON;
        fly(play.time - start);
        yield* play.step();
      }
      if (duel().phase !== 'won') throw play.stuck(`보스전이 ${duel().phase}로 남았다`);
      yield* play.until(() => play.sim.ending !== null, 12);
    },
  },
];
