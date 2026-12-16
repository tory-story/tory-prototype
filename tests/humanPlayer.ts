import { DEFAULTS } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import type { Beam } from '../src/sim/arenaDevices';
import type { Vine } from '../src/sim/vines';
import { pilot } from './bossRun';
import type { Duelist } from './duelist';
import { shakeOff, skilled } from './firstFightBot';
import type { Reach } from './firstFightBot';

const TORSO_HALF = DEFAULTS.torso.length / 2;
/**
 * 무기마다 치기 시작하는 거리와 멈춰 서는 거리(m, gapTo에 TORSO_HALF를 넣어 잰 틈). 굳은 첫 전투 상대를 거리마다 쳐서 잰 닿는 거리는
 * 맨꼬리 0.63~0.77, 독니 0.77~0.97, 불 2.0~2.7, 표창 5.7~6.7 사이이고, 몸이 서로 닿으면 틈이 0.46이다(2026-12-15).
 * 어림으로 적었을 때는 독니로 거의 물지 못하고 불로 붙어 싸워서, 무기를 든 판이 맨꼬리보다 어렵게 재였다.
 * 표창은 멀리서도 닿지만 구석에 몰아야 피해를 다 주므로 다가가며 날린다.
 */
const REACH: Record<string, Reach> = {
  none: { strike: 0.68, stand: 0.5 },
  hidden: { strike: 0.82, stand: 0.55 },
  heavy: { strike: 1.9, stand: 1.4 },
  cutter: { strike: 2.7, stand: 0.6 },
};
const reachOf = (run: Duelist): Reach => REACH[run.using ?? 'none'] ?? REACH.none;

/**
 * 사람처럼 늦고 틀리는 플레이어(2026-12-15). 한 판에 회귀를 몇 번 하는지 재려고(tools/balance.mjs) 만들었다.
 * 정해 둔 입력(tests/firstFightBot.ts, bossRun.ts, foeBot.ts)은 예고를 늘 곧바로 알아보고 늘 맞는 대응을 골라서, 어려운 정도를 재는 데 쓸 수 없었다.
 * 여기서는 그 입력에 사람의 한계 넷을 씌운다. 할 줄 아는 일은 그대로 두고, 늦게 보고, 모르면 틀리고, 때를 어긋나게 맞추고, 띄엄띄엄 누른다.
 *
 * - 반응: 둘 가운데 하나를 고르는 과제에서 사람은 평균 0.325초(게임을 잘하는 사람)~0.35초(서툰 사람)가 걸리고 고를 것이 늘면 더 걸린다
 *   (Claypool 외, 게임 속 반응 시간의 정리). 첫 전투 상대는 넷, 보스는 여섯 가지를 하므로 가운데 값을 0.5초(실력 0)에서 0.34초(실력 1.3) 사이로 둔다.
 *   사람 사이의 차이는 반응보다 아는 것과 손의 정확함에서 더 크다.
 * - 배움: 처음 보는 공격에는 무엇을 해야 하는지 모른다. 볼 때마다 배워 맞는 대응을 고르는 비율이 오른다. 회귀한 뒤에도 잊지 않는다.
 *   Roohi 외(2021)는 봇의 성적이 사람보다 들쭉날쭉해서, 봇의 평균보다 잘된 판이 사람의 성적을 더 잘 맞힌다고 했다. 그래서 다 배운 뒤에는
 *   거의 틀리지 않게 했다(0.86~1). 처음에는 0.8~0.97이었고, 개발 담당이 "봇이 사람보다 못하지 않을까" 하고 짚어 고쳤다.
 * - 때 맞추기: 뛰어넘거나 대시로 지나가는 때가 0.03~0.12초(표준편차)만큼 어긋난다.
 * - 누르기: 공격을 0.2~0.65초마다 누른다.
 * - 몸 사리기: 붙어 있다 맞으면 덜 붙는다. 처음에는 이것이 없어서, 물러서면 그만인 베기에 회귀한 뒤에도 똑같이 맞았다.
 *
 * Isaksen 외(2018)가 사람의 손의 정확도와 1초에 누르는 수로 만든 봇으로 난이도를 잰 것을 본떴다. Gudmundsson 외(2018)처럼 사람의 기록이 있어야
 * 봇의 성적을 사람의 성적으로 바꿀 수 있으므로, 여기서 나온 숫자는 플레이테스트의 기록(src/records/)으로 고칠 때까지 어림이다.
 */
export class Human {
  private readonly seen = new Map<string, number>();
  private state: number;
  /** 붙어서 치려는 정도(0~1). 나머지 때에는 거리를 두고 기다린다. 붙어 있다 맞으면 준다(wary) */
  bold: number;

  /** skill은 실력이다. 0은 게임을 거의 하지 않는 사람, 1은 액션 게임을 잘하는 사람, 1.3은 아주 잘하는 사람이다 */
  constructor(
    readonly skill: number,
    seed: number,
  ) {
    this.state = seed >>> 0;
    this.bold = 0.4 + 0.5 * this.roll();
  }

  /** 0~1의 난수(mulberry32) */
  roll(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** 평균 0, 표준편차 1 */
  private gauss(): number {
    return Math.sqrt(-2 * Math.log(1 - this.roll())) * Math.cos(2 * Math.PI * this.roll());
  }

  /** 예고를 알아보고 몸을 움직이기까지(초). expected는 올 것을 알고 기다린 때다(빈틈처럼 고를 것이 하나뿐이다) */
  react(expected = false): number {
    const middle = expected ? 0.33 - 0.07 * this.skill : 0.5 - 0.12 * this.skill;
    return middle * Math.exp(0.2 * this.gauss());
  }

  /** 이 공격에 맞는 대응을 고르는지. 부를 때마다 한 번 본 것으로 친다 */
  answers(kind: string): boolean {
    const times = this.seen.get(kind) ?? 0;
    this.seen.set(kind, times + 1);
    const first = 0.3 + 0.35 * this.skill;
    const best = Math.min(1, 0.86 + 0.12 * this.skill);
    const pace = 3.2 - 1.5 * this.skill;
    return this.roll() < best - (best - first) * Math.exp(-times / pace);
  }

  /** 뛰는 자리에서 실수하는지. low는 실력이 0일 때, high는 1일 때 처음 실수할 비율이고(그 위로는 0까지 준다), 한 번 해 볼 때마다 반으로 준다 */
  fumbles(kind: string, low: number, high: number): boolean {
    const times = this.seen.get(kind) ?? 0;
    this.seen.set(kind, times + 1);
    return this.roll() < (low + (high - low) * this.skill) * 0.5 ** times;
  }

  /** 붙어 있다 맞은 사람은 덜 붙는다. 회귀한 뒤에도 그대로다 */
  wary(): void {
    this.bold = Math.max(0.15, this.bold * 0.8);
  }

  /** 때를 맞추는 어긋남(초). 양수면 늦다 */
  slip(): number {
    return (0.12 - 0.07 * this.skill) * this.gauss();
  }

  /** 다음 공격을 누르기까지(초) */
  press(): number {
    return 0.4 - 0.15 * this.skill + 0.25 * this.roll();
  }

  /**
   * 위기에서 고를 잔상의 번호(sim/recall.ts). 가까운 때부터 적힌 체력의 몫(0~1)을 보고 고른다. 거리마다 한 번씩만 쓸 수 있으므로 넉넉한(60%) 것
   * 가운데 가장 가까운 것을, 넉넉한 것이 없으면 체력이 가장 많은 것을 고른다. 서툰 사람은 막대를 읽지 못하고 처음 켜진 가장 가까운 잔상을 그대로
   * 고르는 일이 잦다. 모두 어림이다
   */
  pickEcho(shares: readonly number[]): number {
    if (this.roll() < 0.35 - 0.25 * this.skill) return 0;
    const best = Math.max(...shares);
    return Math.max(0, shares.findIndex((share) => share >= Math.min(0.6, best - 0.02)));
  }

  /** 보스의 낮은 덩굴을 뛰어넘는 사람과 대시로 지나가는 사람이 반씩이다 */
  vineWay(): 'jump' | 'dash' {
    return this.roll() < 0.5 ? 'jump' : 'dash';
  }
}

/**
 * 실수하지 않는 플레이어. 예고를 0.25초 만에 알아보고, 늘 맞는 대응을 하고, 때가 어긋나지 않는다. 싸움의 공격을 모두 피할 수 있는지,
 * 그리고 봇의 대응이 맞는지 본다. 이 플레이어가 어떤 공격에 자꾸 맞으면 피할 수 없는 공격이거나 봇이 그 공격을 잘못 피하는 것이다.
 */
export class Flawless extends Human {
  constructor(seed = 1) {
    super(1, seed);
    this.bold = 0.4;
  }
  override react(): number {
    return 0.25;
  }
  override answers(): boolean {
    return true;
  }
  override fumbles(): boolean {
    return false;
  }
  override slip(): number {
    return 0;
  }
  override press(): number {
    return 0.3;
  }
  /** 가까이에서 뛰어넘으면 내려서기 전에 높은 둘째 덩굴이 온다 */
  override vineWay(): 'jump' | 'dash' {
    return 'dash';
  }
}

/** target의 몇 가지 값만 바꿔 읽는다. 나머지는 target의 것이다 */
function view<T extends object>(target: T, changed: { [K in keyof T]?: () => unknown }): T {
  return new Proxy(target, {
    get(from, key) {
      const read = changed[key as keyof T];
      if (read) return read();
      const value: unknown = Reflect.get(from, key, from);
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(from) : value;
    },
  });
}

/** 공격 하나를 알아본 때와 대응 */
interface Notice {
  at: number;
  right: boolean;
  slip: number;
}

/** 물건마다(날아오는 덩굴, 충격파, 바위 조각) 언제 알아보고 얼마나 어긋나는지를 한 번 정해 둔다 */
class Notices {
  private readonly known = new WeakMap<object, Notice>();
  constructor(private readonly human: Human) {}

  of(thing: object, kind: string, time: number, expected = false): Notice {
    let notice = this.known.get(thing);
    if (!notice) {
      notice = { at: time + this.human.react(expected), right: this.human.answers(kind), slip: this.human.slip() };
      this.known.set(thing, notice);
    }
    return notice;
  }
}

/** 공격을 누르는 간격을 사람처럼 벌린다. 정해 둔 입력이 더 자주 눌러도 그만큼만 나간다 */
function sparse(run: Duelist, human: Human): (time: number) => void {
  let ready = 0;
  return (time) => {
    if (!run.input.pressed.attack) return;
    if (time < ready) run.input.pressed.attack = false;
    else ready = time + human.press();
  };
}

const BUSY = new Set(['windup', 'attack']);
const OPEN = new Set(['recover', 'stunned', 'grounded']);

/** 충격파가 닿기까지 이만큼(초) 남았을 때 뛴다. 0.07~0.43초에 뛰면 넘는다(2026-12-15에 거리마다 잼) */
const WAVE_LEAD = 0.25;
/**
 * 붙은 애벌레를 알아본 뒤 대시로 털기까지(초). 무엇을 해야 하는지 아는 사람은 싸우던 손을 거기로 옮기는 만큼만 늦고, 모르는 사람은 머리 위에
 * 뜬 대시 키를 읽고 누른다. 2026-12-16의 어림이다
 */
const SHAKE = { known: 0.3, lost: 1.3 } as const;
/** 눈을 가리는 그림(cling.coverWidth, 화면 폭의 60%)이 토리에게서 양쪽으로 덮는 거리(m). 이 안에 선 상대의 예고와 빈틈은 보이지 않는다 */
const COVERED = (DEFAULTS.cling.coverWidth * 12.8) / 2;

/**
 * 첫 전투를 사람처럼 치른다. 예고는 알아볼 때까지 보이지 않고(그동안은 하던 대로 다가가 치거나 기다린다), 무엇을 해야 하는지 모르는 공격은
 * 끝날 때까지 보지 못한 것과 같다. 빈틈도 알아본 뒤에야 다가간다.
 * 충격파는 나온 뒤에 보고 뛰지 않는다. 상대가 뛰어오르는 동안(0.8초) 내려설 때를 가늠해 미리 뛴다. 나온 뒤에야 알아보게 하던 때는 다른 실수가 없어도
 * 한 판에 네 번 넘게 맞아, 첫 전투가 실제보다 훨씬 어렵게 재였다.
 * 기어오는 애벌레는 피하지 않는다(불을 뿜는 앞에 있으면 저절로 탄다). 붙은 것을 알아보면 대시로 털고, 눈이 가려진 동안에는 가까운 상대가
 * 무엇을 하는지 보지 못한다(2026-12-16).
 */
export function humanFirstFight(run: Duelist, human: Human): (time: number) => void {
  const press = sparse(run, human);
  // 애벌레는 여기서 사람처럼 늦게 턴다
  const close = skilled(true, reachOf, Infinity);
  const far = skilled(false, reachOf, Infinity);
  const clings = new Notices(human);
  let was = '';
  let attack: Notice & { group: string } = { at: Infinity, right: false, slip: 0, group: '' };
  let openAt = Infinity;
  let mood = true;
  let moodUntil = 0;
  let now = 0;
  let wave: { right: boolean; slip: number; tried: boolean; jumped: boolean } | null = null;
  const { duel } = run;
  const foe = duel.opponent;
  let health = duel.toriHealth;
  const covered = (): boolean => (duel.caterpillars?.blinding ?? false) && Math.abs(foe.x - run.center.x) < COVERED;
  const seen = view(foe, {
    phase: () => {
      if (covered() && (BUSY.has(foe.phase) || OPEN.has(foe.phase))) return 'measure';
      if (BUSY.has(foe.phase)) return now >= attack.at && attack.right ? foe.phase : 'measure';
      if (OPEN.has(foe.phase)) return now >= openAt ? foe.phase : 'measure';
      return foe.phase;
    },
    // 이미 늦게 알아봤으므로, 정해 둔 입력이 기다리는 시간을 다시 두지 않는다
    elapsed: () => Infinity,
    // 돌진을 대시로 지나가는 때가 어긋난다
    gapTo: () => (x: number, half: number) => foe.gapTo(x, half) + (foe.phase === 'attack' && foe.attack?.group === 'foe1Dash' ? attack.slip * foe.attack.lungeSpeed - 0.9 : 0),
  });
  const shown = view(run, { foe: () => seen, duel: () => view(duel, { waves: () => [] }) });
  const { speed, width } = DEFAULTS.foe1Wave;
  /** 다가오는 충격파가 닿기까지 남은 시간. 아직 뛰어오른 상대면 내려설 때까지의 시간을 더한다 */
  const waveArrives = (): number => {
    const { x } = run.center;
    const reach = (at: number): number => Math.max(0, Math.abs(x - at) - width / 2 - TORSO_HALF) / speed;
    const coming = duel.waves.filter((each) => Math.sign(x - each.x) === each.direction).map((each) => reach(each.x));
    if (foe.phase === 'attack' && foe.attack?.kind === 'slam') coming.push((foe.attack.leapSeconds ?? 0) / (foe.rage?.speedScale ?? 1) - foe.elapsed + reach(foe.aimX));
    return Math.min(Infinity, ...coming);
  };
  return (time) => {
    now = time;
    const { phase } = foe;
    if (phase === 'attack' && was === 'windup' && foe.attack?.kind === 'slam') wave = { right: human.answers('wave'), slip: human.slip(), tried: false, jumped: false };
    const group = foe.attack?.group ?? '';
    if (phase === 'windup' && (!BUSY.has(was) || attack.group !== group)) attack = { at: time + human.react(), right: human.answers(group), slip: human.slip(), group };
    // 화가 난 뒤에는 벽에 닿은 돌진이 되돌아오고 내려찍기가 이어진다. 처음 보는 사람은 앞에서 배운 대로 빈틈인 줄 알고 다가가므로 따로 배운다
    else if (phase === 'windup' && was === 'attack' && foe.strike > 0 && group !== 'foe1Shove') attack = { at: time + human.react(), right: human.answers(`${group}-again`), slip: human.slip(), group };
    else if (phase === 'attack' && was === 'windup') attack.slip = human.slip();
    if (OPEN.has(phase) && !OPEN.has(was)) openAt = time + human.react(true);
    was = phase;
    // 베기에 맞은 사람은 이어지는 베기에서는 물러서고, 다음부터는 덜 붙어 있는다
    if (duel.toriHealth < health - 0.01 && group === 'foe1Shove') {
      human.wary();
      if (!attack.right) attack = { ...attack, at: time + human.react(true), right: true };
    }
    health = duel.toriHealth;
    if (time > moodUntil) {
      mood = human.roll() < human.bold;
      moodUntil = time + 1.5 + 2 * human.roll();
    }
    (mood ? close : far)(shown, time);
    const { grounded } = run.sim.tori;
    if (wave && wave.tried && !grounded) wave.jumped = true;
    if (wave?.right && !wave.jumped && grounded && now >= attack.at && waveArrives() <= WAVE_LEAD + wave.slip) {
      run.input.pressed.attack = false;
      run.input.pressed.dash = false;
      run.input.pressed.jump = true;
      run.input.held.jump = true;
      wave.tried = true;
    }
    const held = duel.caterpillars?.clinging;
    if (held) {
      const notice = clings.of(held, 'cling', time);
      if (time >= notice.at + (notice.right ? SHAKE.known : SHAKE.lost)) shakeOff(run, 0);
    }
    press(time);
  };
}

/** 보스의 덩굴 한 발을 피하는 대응 */
interface Shot extends Notice {
  strike: number;
  high: boolean;
  way: 'jump' | 'dash';
  vine: Vine | null;
  done: boolean;
}

/** 덩굴이 닿기까지 이만큼(초) 남았을 때 누른다. 0.17~0.47초에 뛰면 넘고, 0.1~0.6초에 대시하면 지나간다(2026-12-15에 거리마다 잼) */
const DODGE_LEAD = { jump: 0.32, dash: 0.3 } as const;

/** 꼬리 휩쓸기가 나오기 이만큼(초) 전에 뛴다. 뛰어올라 0.1초부터 0.75초까지 발이 쓸리는 높이(0.5m) 위에 있다 */
const SPIN_LEAD = 0.24;
/** 바닥을 쓰는 빛이 닿기 이만큼(초) 전에 뛴다 */
const BEAM_LEAD = 0.28;
/** 보스의 몸으로 치는 공격. 알아본 뒤 저마다 다르게 피한다 */
const BLOWS = new Set(['bossClaw', 'bossSpin', 'bossPounce']);
/** 몸 가운데에서 맞는 판정의 앞 끝(머리)과 뒤 끝까지(m) */
const FRONT = 0.7;
const BACK = 0.3;
/** 몸을 사리는 동안 보스와 벌리는 거리(m) */
const WATCH = { near: 1.9, far: 2.7 } as const;

/**
 * 결투장의 장치(sim/arenaDevices.ts)를 피하는 사람(2026-12-16). 빛은 때를 맞춰 뛰어넘고, 들썩이는 바닥에서는 가까운 끝으로 나간다.
 * 피하느라 다른 입력을 덮었으면 true를 준다. 처음 보는 사람은 무엇을 해야 하는지 모르고, 볼 때마다 배운다.
 */
function humanDevices(run: Duelist, human: Human): (time: number) => boolean {
  const { duel, input } = run;
  const notices = new Notices(human);
  const { devices } = duel;
  const { bossBeam, bossBed } = (run.sim as unknown as { config: GameConfig }).config;
  let over: { beam: Beam; left: boolean } | null = null;
  return (time) => {
    if (!devices || duel.bound) return false;
    const { x, y } = run.center;
    const { grounded } = run.sim.tori;
    // 뛰어넘는 동안에는 빛이 오는 쪽으로 간다. 빛과 같은 쪽으로 가면 오래 겹쳐 있어 넘지 못한다
    if (over) {
      if (!grounded) over.left = true;
      if (over.beam.gone || (grounded && over.left) || (x - over.beam.x) * over.beam.direction < -bossBeam.width - BACK) over = null;
      else {
        input.moveX = -over.beam.direction;
        input.pressed.attack = false;
        if (!over.left) input.pressed.jump = true;
        return true;
      }
    }
    // 발판 위에는 빛도 가시도 닿지 않는다
    if (y < duel.data.floorY - 0.9 && grounded) return false;
    for (const beam of devices.beams) {
      const notice = notices.of(beam, 'beam', time);
      const ahead = (x - beam.x) * beam.direction;
      if (time < notice.at || !notice.right || ahead < 0) continue;
      // 마주 걸어가면 그만큼 일찍 닿고, 머리가 빛 쪽을 보고 있으면 머리부터 닿는다
      const meeting = input.moveX * beam.direction < 0;
      const speed = bossBeam.speed + (meeting ? DEFAULTS.move.maxSpeed : 0);
      const reach = bossBeam.width / 2 + (meeting || Math.sign(duel.opponent.x - x) === -beam.direction ? FRONT : BACK);
      const arrives = (beam.sweeping ? 0 : bossBeam.chargeSeconds - beam.elapsed) + Math.max(0, ahead - reach) / speed;
      // 휘두르는 동안에는 뛰지 못하므로 다가오면 치지 않고 기다린다
      if (arrives < 0.75) input.pressed.attack = false;
      if (arrives > BEAM_LEAD + notice.slip || !grounded) continue;
      input.pressed.attack = false;
      input.pressed.dash = false;
      input.pressed.jump = true;
      over = { beam, left: false };
      return true;
    }
    for (const bed of devices.beds) {
      const notice = notices.of(bed, 'bed', time);
      if (time < notice.at || !notice.right) continue;
      const margin = FRONT + 0.12;
      const inside = x > bed.left - margin && x < bed.right + margin;
      if (!inside) {
        // 솟을 자리로 되돌아가지 않는다
        if (input.moveX !== 0 && Math.sign((bed.left + bed.right) / 2 - x) === Math.sign(input.moveX) && Math.min(Math.abs(x - bed.left), Math.abs(x - bed.right)) < margin + 0.4) input.moveX = 0;
        continue;
      }
      const toLeft = bed.left <= duel.data.left + 0.5 ? Infinity : x - bed.left + margin;
      const toRight = bed.right >= duel.data.right - 0.5 ? Infinity : bed.right - x + margin;
      input.moveX = toLeft < toRight ? -1 : 1;
      input.pressed.attack = false;
      if (Math.min(toLeft, toRight) / DEFAULTS.move.maxSpeed > bossBed.warnSeconds - bed.elapsed) input.pressed.dash = true;
      return true;
    }
    return false;
  };
}

/**
 * 보스전 1페이즈를 치르는 사람. 덩굴은 예고를 보고 때를 맞춰 뛰어넘거나 대시로 지나가고, 연사의 높은 덩굴은 뛰지 않고 넘긴다. 덫 예고는 벗어나고,
 * 깔린 덫은 뛰어넘고, 알아본 패턴은 맞는 무기로 무너뜨린다. 나머지 때에는 쫓아가 친다.
 */
function humanPhaseOne(run: Duelist, human: Human, weakness: () => string | null, snareSeen: () => boolean, opened: () => boolean): (time: number) => void {
  const { duel, input } = run;
  const foe = duel.opponent;
  const { bossWave } = (run.sim as unknown as { config: GameConfig }).config;
  /** 깔린 덫이 가려는 쪽 바로 앞에 있으면 뛰어넘는다. 휘두르는 동안에는 뛰지 못하므로 덫을 넘을 때는 치지 않는다 */
  let hop: { x: number; dir: number; width: number } | null = null;
  const hopSnare = (x: number): void => {
    const { grounded } = run.sim.tori;
    // 덫 위로 뛴 동안에는 다 넘을 때까지 그쪽으로 간다
    if (hop && !grounded) {
      if ((x - hop.x) * hop.dir < hop.width / 2 + 0.3) input.moveX = hop.dir;
      return;
    }
    hop = null;
    const dir = Math.sign(input.moveX);
    if (dir === 0 || !grounded) return;
    const ahead = duel.snares.find(({ trap }) => trap.phase === 'armed' && (trap.data.x - x) * dir > 0 && (trap.data.x - x) * dir < trap.data.width / 2 + 0.6);
    if (!ahead) return;
    if (!jumps.has(ahead)) jumps.set(ahead, human.answers('snare-jump'));
    if (!jumps.get(ahead)) return;
    const edge = (ahead.trap.data.x - x) * dir - ahead.trap.data.width / 2;
    // 보스가 가시덤불 갑옷을 두르고 있거나 덫 바로 뒤에 서 있어 내려설 자리가 없으면 넘어가지 않고 덫 앞에 선다
    const beyond = ahead.trap.data.x + (dir * ahead.trap.data.width) / 2;
    const blocked = (foe.x - beyond) * dir < 2.4;
    if ((foe.thorny || blocked) && dir === Math.sign(foe.x - x)) {
      if (edge < 0.4) input.moveX = 0;
      return;
    }
    input.pressed.attack = false;
    input.pressed.dash = false;
    input.pressed.jump = true;
    hop = { x: ahead.trap.data.x, dir, width: ahead.trap.data.width };
    // 휘두르던 중이라 뛰지 못했으면 덫 앞에서 멈춘다
    if (edge < 0.25) input.moveX = 0;
  };
  let blow: (Notice & { group: string; tried: boolean; done: boolean; way: number }) | null = null;
  let wave: { right: boolean; slip: number; jumped: boolean } | null = null;
  let mood = true;
  let moodUntil = 0;
  // 날아오는 빠르기는 눈에 보이는 것이라 설정에서 읽는다
  const { speed } = (run.sim as unknown as { config: GameConfig }).config.bossVine;
  const way = human.vineWay();
  const jumps = new WeakMap<object, boolean>();
  // 이미 짝지은 덩굴. 지나간 덩굴이 아직 날아가는 동안 새로 쏘면, 지나간 것을 새 덩굴로 잘못 알아 피하지 않았다
  const paired = new WeakSet<object>();
  let shots: Shot[] = [];
  let was = '';
  let strike = -1;
  let pressAt = 0;
  let health = duel.toriHealth;
  const decide = (time: number): void => {
    const { x } = run.center;
    const toward = Math.sign(foe.x - x) || 1;
    const gap = foe.gapTo(x, TORSO_HALF);
    const { grounded } = run.sim.tori;
    const group = foe.attack?.group ?? '';
    const shooting = group === 'bossShot' || group === 'bossVolley';
    if (duel.toriHealth < health - 0.01) human.wary();
    health = duel.toriHealth;
    if (foe.phase === 'windup' && shooting && (was !== 'windup' || foe.strike !== strike)) {
      const high = group === 'bossVolley' && foe.strike % 2 === 1;
      shots.push({ at: time + human.react(foe.strike > 0), right: human.answers(high ? 'vine-high' : 'vine-low'), slip: human.slip(), strike: foe.strike, high, way, vine: null, done: false });
    }
    // 몸으로 치는 공격. 할퀴기의 둘째와 셋째는 첫째를 알아본 사람에게는 이미 아는 것이다
    const fresh = foe.phase === 'windup' && BLOWS.has(group) && (was !== 'windup' || foe.strike !== strike);
    if (fresh && (foe.strike === 0 || group !== 'bossClaw' || (blow && !blow.right))) {
      const room = (side: number): number => (side > 0 ? duel.data.right - x : x - duel.data.left);
      // 대담하거나 등 뒤가 벽이면 보스를 지나 등 뒤로 간다
      const through = human.roll() < human.bold * 0.8 || room(-toward) < 2.6;
      blow = { at: time + human.react(foe.strike > 0), right: human.answers(group), slip: human.slip(), group, tried: false, done: false, way: through ? toward : -toward };
    }
    if (group === 'bossPounce' && foe.phase === 'attack' && was === 'windup') wave = { right: human.answers('thorn-wave'), slip: human.slip(), jumped: false };
    if (!BLOWS.has(group)) blow = null;
    was = foe.phase;
    strike = foe.strike;
    for (const vine of duel.vines) {
      if (paired.has(vine)) continue;
      paired.add(vine);
      const shot = shots.find((each) => each.vine === null);
      if (shot) shot.vine = vine;
    }
    // 지나갔거나 사라진 덩굴, 쏘기 전에 끊긴 예고는 잊는다
    shots = shots.filter(({ vine }) => (vine ? !vine.gone && duel.vines.includes(vine) && (x - vine.tipX) * vine.direction > -0.4 : foe.phase === 'windup' || foe.phase === 'attack'));
    const arrival = ({ vine }: Shot): number => (vine ? Math.max(0, (x - vine.tipX) * vine.direction - TORSO_HALF) / speed : Math.max(0, foe.windupSeconds - foe.elapsed) + gap / speed);

    input.moveX = toward;
    const swing = (): void => {
      input.pressed.attack = true;
    };
    if (duel.bound) {
      swing();
      return;
    }
    // 덫 예고가 발밑이면 가까운 쪽으로 벗어난다
    const warning = duel.snareWarning;
    if (warning && snareSeen() && Math.abs(warning.x - x) < warning.width / 2 + 0.3) {
      const out = Math.abs(warning.x - x) < 0.3 ? -toward : Math.sign(x - warning.x);
      // 벽에 막혀 벗어날 수 없으면 반대쪽으로 나간다
      const room = out > 0 ? duel.data.right - warning.x : warning.x - duel.data.left;
      input.moveX = room < warning.width / 2 + 0.6 ? -out : out;
      if (warning.progress > 0.55) input.pressed.dash = true;
      return;
    }
    const weak = weakness();
    const held = run.using ?? '';
    const reach = reachOf(run);
    // 덮친 자리에서 번지는 가시는 첫 전투의 충격파처럼 내려설 때를 가늠해 뛴다
    if (wave) {
      const span = (at: number): number => Math.abs(x - at);
      const reachIn = (at: number): number => Math.max(0, span(at) - bossWave.width / 2 - TORSO_HALF) / bossWave.speed;
      const coming = duel.waves.filter((each) => Math.sign(x - each.x) === each.direction).map((each) => reachIn(each.x));
      const flying = foe.phase === 'attack' && foe.attack?.kind === 'slam';
      if (flying && span(foe.aimX) < bossWave.range + TORSO_HALF) coming.push((foe.attack?.leapSeconds ?? 0) / (foe.rage?.speedScale ?? 1) - foe.elapsed + reachIn(foe.aimX));
      const left = Math.min(Infinity, ...coming);
      if (wave.right && !wave.jumped && grounded && left <= WAVE_LEAD + wave.slip) {
        input.pressed.jump = true;
        wave.jumped = true;
        return;
      }
      if (!flying && coming.length === 0) wave = null;
    }
    const swinging = foe.phase === 'windup' || foe.phase === 'attack';
    if (blow && swinging && blow.right && time >= blow.at) {
      if (blow.group === 'bossPounce') {
        // 보스가 내려설 자리를 비킨다
        const off = x - foe.aimX;
        const side = Math.sign(off) || toward;
        const blocked = side > 0 ? duel.data.right - foe.aimX < 1.6 : foe.aimX - duel.data.left < 1.6;
        input.moveX = Math.abs(off) < 1.25 || blocked ? (blocked ? -side : side) : 0;
        return;
      }
      if (blow.group === 'bossSpin') {
        input.moveX = -toward;
        const before = foe.phase === 'windup' ? foe.windupSeconds - foe.elapsed : 0;
        if (!blow.done && before <= SPIN_LEAD + blow.slip) {
          if (grounded) input.pressed.jump = blow.tried = true;
          else if (blow.tried) blow.done = true;
        }
        return;
      }
      if (!blow.done) {
        input.moveX = blow.way;
        input.pressed.dash = true;
        if (run.sim.tori.dashing) blow.done = true;
        return;
      }
      // 등 뒤로 지나갔으면 남은 할퀴기 동안 등을 친다. 앞이면 계속 물러난다
      if (Math.sign(x - foe.x) === foe.facing) {
        input.moveX = -toward;
        return;
      }
      input.moveX = gap > reach.stand ? toward : 0;
      if (gap < reach.strike) swing();
      return;
    }
    // 가시덤불 갑옷을 두르는 것을 알아봤는데 불이 없으면, 갑옷이 풀릴 때까지 떨어져서 기다린다
    if (weak === 'fire' && held !== 'heavy' && shots.length === 0) {
      input.moveX = gap < 1.5 ? -toward : gap > 2.2 ? toward : 0;
      return;
    }
    const due = shots.find((shot) => !shot.done && time >= shot.at && shot.right !== shot.high && arrival(shot) <= DODGE_LEAD[shot.way] + shot.slip);
    if (due && time >= pressAt) {
      pressAt = time + 0.08;
      if (due.way === 'dash') input.pressed.dash = true;
      else input.pressed.jump = true;
      // 휘두르는 중이라 나가지 않았으면 다시 누른다
      if (due.way === 'dash' ? run.sim.tori.dashing : !grounded) due.done = true;
      return;
    }
    // 피할 덩굴을 기다리는 동안에는 몸을 사리는 사람이 있다
    const holding = human.bold < 0.65 && shots.some((shot) => !shot.done && time >= shot.at);
    if ((weak === 'fire' && held === 'heavy') || (weak === 'fang' && held === 'hidden')) {
      input.moveX = gap > reach.stand ? toward : 0;
      if (gap < reach.strike && !holding) swing();
      return;
    }
    // 몸을 사리는 동안에는 떨어져서 빈틈을 기다린다. 얼마나 자주 사리는지는 사람마다 다르다(bold)
    if (time > moodUntil) {
      mood = human.roll() < human.bold;
      moodUntil = time + 1.5 + 2 * human.roll();
    }
    if (!mood && !opened()) {
      input.moveX = gap < WATCH.near ? -toward : gap > WATCH.far ? toward : 0;
      if (gap < reach.strike && !holding) swing();
      return;
    }
    if (gap < 0.15) input.moveX = 0;
    if (gap < reach.strike && !holding) swing();
  };
  return (time) => {
    decide(time);
    if (!duel.bound) hopSnare(run.center.x);
  };
}

/**
 * 보스전을 사람처럼 치른다. 덫 예고와 떨어지는 바위 조각은 알아본 뒤에야 보이고, 모르는 것은 끝까지 보지 못한 것과 같다.
 * 지금 어느 무기의 차례인지(무기 상성)도 패턴이 바뀔 때마다 늦게, 배운 만큼만 알아본다.
 * 2페이즈에는 매달린 보스를 어떻게 떨어뜨리는지 처음에 헤매고, 발판에 오르는 점프를 가끔 헛디딘다.
 */
export function humanBoss(run: Duelist, human: Human): { fly: (time: number) => void; weakness: () => string | null } {
  const notices = new Notices(human);
  const press = sparse(run, human);
  let now = 0;
  const { duel } = run;
  const foe = duel.opponent;
  let pattern: string | null = null;
  let patternSeen: Notice = { at: Infinity, right: false, slip: 0 };
  let snare: Notice | null = null;
  let rock: Notice | null = null;
  let openAt = Infinity;
  let was = '';
  let lostUntil = -1;
  let idleUntil = -1;
  const weakness = (): string | null => (foe.weakness && now >= patternSeen.at && patternSeen.right ? foe.weakness : null);
  const seen = view(foe, {
    phase: () => (OPEN.has(foe.phase) && now < openAt ? (foe.phase === 'grounded' ? 'plunge' : 'measure') : foe.phase),
  });
  const shown = view(run, {
    foe: () => seen,
    duel: () =>
      view(duel, {
        rockWarning: () => (rock && now >= rock.at && rock.right ? duel.rockWarning : null),
        rocks: () => duel.rocks.filter((each) => notices.of(each, 'rock', now, true).right),
      }),
  });
  const first = humanPhaseOne(run, human, weakness, () => snare !== null && now >= snare.at && snare.right, () => OPEN.has(foe.phase) && now >= openAt);
  const second = pilot(shown);
  const avoid = humanDevices(run, human);
  return {
    weakness,
    fly: (time) => {
      now = time;
      if (foe.weakness !== pattern) {
        pattern = foe.weakness;
        if (pattern) patternSeen = { at: time + human.react() + 0.3, right: human.answers(`weak-${pattern}`), slip: 0 };
      }
      if (duel.snareWarning && !snare) snare = { at: time + human.react(), right: human.answers('snare'), slip: 0 };
      if (!duel.snareWarning) snare = null;
      if (duel.rockWarning && !rock) rock = { at: time + human.react(), right: human.answers('rock'), slip: 0 };
      if (!duel.rockWarning) rock = null;
      if (OPEN.has(foe.phase) && !OPEN.has(was)) openAt = time + human.react(true);
      if (foe.phase === 'hang' && was !== 'hang' && human.fumbles('hang', 1, 0.5)) lostUntil = time + (5 - 3 * human.skill) * (0.5 + human.roll());
      was = foe.phase;
      if (run.sim.dialogue || duel.phase !== 'fighting' || foe.second) {
        second(time);
        if (foe.second && !run.sim.dialogue) stumble(time);
      } else {
        run.input.moveX = 0;
        first(time);
      }
      if (!run.sim.dialogue && duel.phase === 'fighting') avoid(time);
      if (!duel.bound) press(time);
      else if (Math.round(time * 60) % 11 !== 0) run.input.pressed.attack = false;
    },
  };

  /** 어떻게 해야 하는지 헤매거나 점프를 헛디딘 동안에는 떨어지는 조각만 피한다 */
  function stumble(time: number): void {
    const { input } = run;
    if (input.pressed.jump && human.fumbles('climb', 0.5, 0.12)) idleUntil = time + 0.9;
    if (time >= lostUntil && time >= idleUntil) return;
    input.pressed.jump = false;
    input.pressed.attack = false;
    const warning = shown.duel.rockWarning;
    const away = warning && Math.abs(warning.x - run.center.x) < 1 ? Math.sign(run.center.x - warning.x) || 1 : 0;
    if (run.sim.tori.grounded) input.moveX = away;
  }
}
