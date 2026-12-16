/**
 * 플레이테스트 기록(2026-12-15 개발 담당 결정). 한 판은 타이틀에서 시작해 엔딩이나 탈락까지, 또는 창을 닫을 때까지다.
 * 이 파일은 Phaser와 브라우저를 쓰지 않는다. RoomScene이 프레임마다 시뮬레이션의 상태를 Snapshot으로 만들어 넣고,
 * 시뮬레이션이 내는 사건(SimEvent의 이름)을 함께 넘기면 판 하나의 기록(GameRecord)이 쌓인다. 시뮬레이션의 규칙은 건드리지 않는다.
 * 시각 t는 일시정지와 전체 맵 보기를 뺀 플레이 시간(ms)이다. 이름 같은 개인 정보는 담지 않는다.
 */

/** 판이 끝난 모습 */
export type RecordEnd =
  /** 엔딩 넷 가운데 하나를 골랐다 */
  | { kind: 'ending'; id: string }
  /** 빠른 엔딩(길 road, 첫 전투 duel)으로 탈락했다 */
  | { kind: 'early'; where: 'road' | 'duel' }
  /** 창을 닫았거나 탭을 떠났다 */
  | { kind: 'closed' }
  /** 일시정지 창이나 엔딩 글에서 첫 화면으로 나갔다 */
  | { kind: 'title' }
  /** 디버그 키(R)로 처음부터 다시 시작했다 */
  | { kind: 'restart' };

/** 쓰러진 원인. duel:<싸움 이름>은 싸우는 중에 쓰러진 것이다 */
export type DownCause = 'boulder' | 'rock' | 'trap' | 'vine' | 'guard' | 'pit' | 'unknown' | `duel:${string}`;

export interface MapVisit {
  /** 맵 그림의 이름(그림 밖이면 "방 N") */
  map: string;
  t: number;
}

export interface SpotRecord {
  t: number;
  map: string;
  /** 그 맵 그림의 왼쪽 위에서 잰 자리(m) */
  x: number;
  y: number;
}

export interface DownRecord extends SpotRecord {
  cause: DownCause;
  /** 꼬리를 자르고 회귀한 뒤 남은 불빛 수. 아직 회귀하지 않았거나 탈락했으면 null이다 */
  lightsLeft: number | null;
  eliminated: boolean;
  /** 쓰러지기 직전에 잔상을 골라 돌아갔으면(sim/recall.ts) 몇 초 전의 잔상이었는지. 꼬리를 잘랐거나 탈락했으면 없다 */
  echo?: number;
}

export interface WeaponRecord {
  t: number;
  kind: string;
}

export interface PicksRecord {
  t: number;
  kinds: string[];
}

export type DuelResult = 'won' | 'cut' | 'lost' | 'reset';

export interface DuelRecord {
  id: string;
  startT: number;
  endT: number | null;
  /** 이김, 쓰러져 꼬리를 자름, 쓰러진 채 탈락, 회귀나 처음부터로 끊김. 아직 진행 중이면 null이다 */
  result: DuelResult | null;
  /** 싸우는 동안 토리가 다친 횟수 */
  hurt: number;
}

export interface GameRecord {
  version: 1;
  id: string;
  /** 시작한 때와 끝난 때(Date.now(), ms). 끝나지 않았으면 endedAt이 null이다 */
  startedAt: number;
  endedAt: number | null;
  /** 끝날 때까지의 플레이 시간(ms) */
  playMs: number;
  /** 합친 표에서 뺄 까닭. debug, at, scene, cfg 가운데 해당하는 것. 비었으면 정식 판이다 */
  tainted: string[];
  end: RecordEnd | null;
  /** 엔딩 선택지 단추가 떴으나 고르지 않은 채 끝난 경우의 쪽 */
  finale: 'won' | 'lost' | null;
  visits: MapVisit[];
  downs: DownRecord[];
  bridgeFalls: SpotRecord[];
  weapons: WeaponRecord[];
  /** 보스전 접수에서 결투장 칸에 맡긴 무기. 결투장에 들어설 때의 목록이고, 한 번도 들어서지 않았으면 null이다 */
  picks: PicksRecord | null;
  duels: DuelRecord[];
}

/** 프레임마다 시뮬레이션에서 읽는 값 */
export interface Snapshot {
  /** 토리가 선 맵 그림의 이름과 그 그림 안의 자리. 어느 그림에도 없으면 map이 "방 N"이고 outside다 */
  spot: { map: string; x: number; y: number; outside?: boolean };
  /** 켜진 꼬리 불빛 수 */
  lights: number;
  weaponsHeld: readonly string[];
  bossPicks: readonly string[];
  duels: readonly { id: string; phase: string }[];
  eliminated: 'road' | 'duel' | null;
  finale: 'won' | 'lost' | null;
  /** 마지막으로 고른 잔상이 몇 초 전의 것이었는지(sim/recall.ts). 아직 고른 적이 없으면 없다 */
  echo?: number;
}

/** 시뮬레이션의 사건 가운데 쓰러진 원인을 알려 주는 것 */
const CAUSE_EVENTS: Readonly<Record<string, DownCause>> = {
  'boulder-hit': 'boulder',
  'rock-hit': 'rock',
  'trap-caught': 'trap',
  'vine-bind': 'vine',
  'launcher-shot': 'vine',
  'guard-shove': 'guard',
  'pit-fall': 'pit',
};
/** 원인이 된 사건이 쓰러지기 얼마 전(ms)까지면 그 원인으로 본다. 길의 체력은 여러 번 맞아 깎이므로 넉넉히 잡는다 */
const CAUSE_WINDOW_MS = 4000;
/** 같은 쓰러짐을 두 번 세지 않으려는 간격(ms) */
const DOWN_GAP_MS = 500;
/** 싸움이 진행 중인 단계 */
const DUEL_LIVE = new Set(['starting', 'fighting', 'downed']);

/** 쓰러진 원인. 싸우는 중이면 그 싸움이고, 아니면 가장 가까운 원인 사건이다 */
export function causeOf(live: string | null, last: { cause: DownCause; t: number } | null, t: number): DownCause {
  if (live !== null) return `duel:${live}`;
  if (last && t - last.t <= CAUSE_WINDOW_MS) return last.cause;
  return 'unknown';
}

export function newGameId(startedAt: number, random: () => number = Math.random): string {
  return `${startedAt.toString(36)}${Math.floor(random() * 36 ** 4).toString(36).padStart(4, '0')}`;
}

/** 판 하나의 기록을 쌓는다 */
export class PlayRecorder {
  readonly record: GameRecord;
  private t = 0;
  private lastCause: { cause: DownCause; t: number } | null = null;
  private lastDownT = -Infinity;
  private pendingDown: DownRecord | null = null;
  private lastPhase = new Map<string, string>();
  private openDuel = new Map<string, DuelRecord>();
  private weaponsSeen: Set<string> | null = null;
  private changed = true;

  constructor(startedAt: number, tainted: readonly string[], id: string = newGameId(startedAt)) {
    this.record = {
      version: 1,
      id,
      startedAt,
      endedAt: null,
      playMs: 0,
      tainted: [...tainted],
      end: null,
      finale: null,
      visits: [],
      downs: [],
      bridgeFalls: [],
      weapons: [],
      picks: null,
      duels: [],
    };
  }

  get ended(): boolean {
    return this.record.end !== null;
  }

  /** 플레이 시간(ms)을 더한다. 일시정지와 전체 맵 보기 중에는 부르지 않는다 */
  advance(ms: number): void {
    if (this.ended || !(ms > 0)) return;
    this.t += ms;
    this.record.playMs = Math.round(this.t);
  }

  /** 마지막으로 저장한 뒤 바뀐 것이 있는지. 한 번 읽으면 내려간다 */
  takeChanged(): boolean {
    const changed = this.changed;
    this.changed = false;
    return changed;
  }

  /** 프레임마다 지금 상태와 그 프레임에 시뮬레이션이 낸 사건을 넣는다 */
  observe(snap: Snapshot, events: readonly string[]): void {
    if (this.ended) return;
    const { record } = this;
    const t = Math.round(this.t);
    const { spot } = snap;

    // 끊긴 다리 아래로 떨어지는 동안처럼 어느 그림에도 없으면 방금 있던 맵에 머문 것으로 본다
    const lastVisit = record.visits.at(-1);
    if (!lastVisit || (lastVisit.map !== spot.map && !spot.outside)) {
      record.visits.push({ map: spot.map, t });
      this.changed = true;
    }

    this.noteDuels(snap, t);
    this.noteWeapons(snap, t);

    const live = this.liveDuel(snap);
    for (const event of events) {
      const cause = CAUSE_EVENTS[event];
      if (cause) this.lastCause = { cause, t };
      if (event === 'down' && t - this.lastDownT >= DOWN_GAP_MS) this.noteDown(snap, t, live);
      // 쓰러질 타가 닿기 직전에 열리는 위기도 쓰러진 것과 같이 적는다. 잔상을 골라 돌아가면 남은 불빛과 거리를 적고, 고르지 않고 흘려보냈으면
      // 적은 것을 거둔다. 그 타에 정말 쓰러지면 바로 뒤의 'down'이 다시 적고, 빗나갔으면 쓰러진 적이 없는 것이다
      else if (event === 'recall-open') this.noteDown(snap, t, live);
      else if (event === 'recall-arrive' && this.pendingDown) {
        this.pendingDown.lightsLeft = snap.lights;
        if (snap.echo !== undefined) this.pendingDown.echo = snap.echo;
        this.pendingDown = null;
        this.changed = true;
      } else if (event === 'recall-lapse' && this.pendingDown) {
        record.downs.pop();
        this.pendingDown = null;
        this.lastDownT = -Infinity;
        this.changed = true;
      }
      else if (event === 'bridge-fall') {
        record.bridgeFalls.push({ t, map: spot.map, x: round2(spot.x), y: round2(spot.y) });
        this.changed = true;
      } else if (event === 'rewind' && this.pendingDown) {
        this.pendingDown.lightsLeft = snap.lights;
        this.pendingDown = null;
        this.changed = true;
      } else if (event === 'tori-hurt') {
        for (const duel of this.openDuel.values()) duel.hurt += 1;
        this.changed = true;
      } else if (event === 'arena-entrance') {
        record.picks = { t, kinds: [...snap.bossPicks] };
        this.changed = true;
      }
    }

    if (snap.finale !== record.finale && snap.finale !== null) {
      record.finale = snap.finale;
      this.changed = true;
    }
    if (snap.eliminated !== null) {
      const last = this.pendingDown ?? record.downs.at(-1);
      if (last && !last.eliminated && last.lightsLeft === null) last.eliminated = true;
      this.finish({ kind: 'early', where: snap.eliminated });
    }
  }

  /** 엔딩 선택지를 골랐다 */
  chooseEnding(id: string): void {
    this.finish({ kind: 'ending', id });
  }

  /** 판을 끝낸다. 이미 끝났으면 그대로 둔다 */
  finish(end: RecordEnd, endedAt: number = Date.now()): void {
    if (this.ended) return;
    const t = Math.round(this.t);
    for (const duel of this.openDuel.values()) {
      duel.endT = t;
      duel.result = 'reset';
    }
    this.openDuel.clear();
    this.record.end = end;
    this.record.endedAt = endedAt;
    this.changed = true;
  }

  private liveDuel(snap: Snapshot): string | null {
    return snap.duels.find((duel) => DUEL_LIVE.has(duel.phase))?.id ?? null;
  }

  private noteDown(snap: Snapshot, t: number, live: string | null): void {
    this.lastDownT = t;
    const { spot } = snap;
    const down: DownRecord = {
      t,
      map: spot.map,
      x: round2(spot.x),
      y: round2(spot.y),
      cause: causeOf(live, this.lastCause, t),
      lightsLeft: null,
      eliminated: false,
    };
    this.record.downs.push(down);
    this.pendingDown = down;
    this.changed = true;
  }

  /** 싸움의 단계가 바뀐 것을 보고 시작과 끝을 적는다 */
  private noteDuels(snap: Snapshot, t: number): void {
    for (const { id, phase } of snap.duels) {
      const before = this.lastPhase.get(id) ?? 'waiting';
      this.lastPhase.set(id, phase);
      if (before === phase) continue;
      const open = this.openDuel.get(id);
      if (!open && (phase === 'starting' || phase === 'fighting')) {
        const duel: DuelRecord = { id, startT: t, endT: null, result: null, hurt: 0 };
        this.record.duels.push(duel);
        this.openDuel.set(id, duel);
        this.changed = true;
      } else if (open) {
        const result: DuelResult | null = phase === 'won' ? 'won' : phase === 'cut' ? 'cut' : phase === 'lost' ? 'lost' : phase === 'waiting' ? 'reset' : null;
        if (result) {
          open.endT = t;
          open.result = result;
          this.openDuel.delete(id);
          this.changed = true;
        }
      }
    }
  }

  /** 지닌 무기가 늘어난 것을 무기를 얻은 때로 적는다. 첫 프레임에 이미 지닌 것은 적지 않는다 */
  private noteWeapons(snap: Snapshot, t: number): void {
    if (this.weaponsSeen === null) {
      this.weaponsSeen = new Set(snap.weaponsHeld);
      return;
    }
    for (const kind of snap.weaponsHeld) {
      if (this.weaponsSeen.has(kind)) continue;
      this.weaponsSeen.add(kind);
      this.record.weapons.push({ t, kind });
      this.changed = true;
    }
  }
}

const round2 = (value: number): number => Math.round(value * 100) / 100;
