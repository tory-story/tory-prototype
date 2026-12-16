import { expect } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT, setParam } from '../src/config/defaults';
import type { ParamValue } from '../src/config/defaults';
import type { Scheme } from '../src/config/presets';
import { BITE_WEAPON } from '../src/config/weapons';
import type { DuelData, Point, RoomData, ScriptedEventData, TalkerData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { SimEvent } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { ground, room } from './testRooms';

/** 결투 테스트에서 함께 쓰는 방과 진행 도우미. 결투(duel.test.ts)와 대본 사건(scripted.test.ts)이 쓴다. */

const FOE_HALF = DEFAULTS.foe1.width / 2;

/** 결투 시험 방의 대화하는 인물. 문이 없고, 말을 걸어도 저장하지 않는다. */
export const TALKER: TalkerData = { id: 'test-talker', role: 'boss', x: 3, y: 0, lines: 'scene-2-boss', door: null };

/** 결투 시험 방의 처음 자리(몸통 중심). 장면 목록이 없는 방이라 회귀하면 여기로 돌아온다. */
export const START: Point = { x: 1.9, y: -0.5 };

export interface DuelRoomOptions {
  opponentX?: number;
  startX?: number;
  spawnX?: number;
  /** 결투에 딸린 대본 사건 */
  events?: ScriptedEventData[];
}

/** 결투 시험 방. 바닥 윗면이 y = 0이다. 대화하는 인물(x 3) 오른쪽의 결투장(x 8~30)에 들어서면(x 11) 결투가 시작된다. */
export function duelRoom({ opponentX = 14, startX = 11, spawnX = START.x, events = [] }: DuelRoomOptions = {}): RoomData {
  const duel: DuelData = {
    id: 'duel-test',
    left: 8,
    right: 30,
    floorY: 0,
    startX,
    opponent: 'opponent-1',
    opponentX,
    numbers: ['번호 1', '번호 2'],
  };
  return { ...room([ground(0, 40)], [], [], [TALKER], [duel], events), spawn: { x: spawnX, y: -0.5 } };
}

/** 토리가 결투장 안(x 12)에서 시작하고 상대가 몸 앞 face(m)에 서 있는 방. 결투는 첫 스텝에 시작된다. */
export function faceToFace(face: number): RoomData {
  return duelRoom({ spawnX: 12, opponentX: 12 + face + FOE_HALF });
}

/** 상대가 거리를 재기만 하고 공격하지 않게 하는 설정. 튜닝 패널의 범위(3초)를 넘지만 테스트에서는 그대로 쓴다. */
export const PASSIVE = { 'foe1.measureMinSeconds': 20, 'foe1.measureMaxSeconds': 20 };

/**
 * 싸움에서도 예전 회귀(쓰러진 뒤 E를 꾹 눌러 꼬리를 자르고 저장한 자리에서 눈을 뜬다)를 하게 하는 설정. 2026-12-16부터 싸움에서는 잔상을 골라
 * 돌아가므로(sim/recall.ts, tests/recall.test.ts), 싸우다 쓰러져 자르는 것을 보는 테스트는 이것을 넣는다. 길에서는 지금도 이 규칙이다
 */
export const OLD_REWIND = { 'recall.enabled': false };

/** 토리가 맞아도 세상이 멈추지 않게 하는 설정(config의 hurt). 맞은 뒤의 시간을 스텝으로 세는 테스트에서 쓴다 */
export const NO_FREEZE = { 'hurt.freezeSmall': 0, 'hurt.freezeBig': 0 };

/**
 * 정해 둔 입력과 사람 흉내는 치는 순간을 모두 pressed.attack에 적는다. 독니로 치기로 했으면(biting) 스텝에 넘기기 전에 깨물기 키로 바꾼다.
 * 독니는 꼬리에 드는 무기가 아니라 깨물기 키로 늘 쓰는 것이라(2026-12-16) 무기를 바꿔 드는 대신 누르는 키를 고른다.
 */
export function pressBite(input: InputState, biting: boolean): void {
  if (!biting || !input.pressed.attack) return;
  input.pressed.attack = false;
  input.pressed.bite = true;
}

export class Duelist {
  readonly sim: Simulation;
  readonly input: InputState = createInputState();
  readonly events: SimEvent[] = [];
  /** 꼬리 대신 독니로 치는지(pressBite) */
  biting = false;

  constructor(scheme: Scheme, roomData: RoomData, config: Record<string, ParamValue> = {}, initial: Partial<GameState> = {}) {
    const values = cloneConfig(DEFAULTS);
    for (const [path, value] of Object.entries(config)) setParam(values, path, value);
    this.sim = new Simulation(values, roomData, scheme, initial);
  }

  seconds(seconds: number, each?: (time: number) => void): this {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
      each?.(i * FIXED_DT);
      pressBite(this.input, this.biting);
      this.sim.step(this.input);
      this.events.push(...this.sim.drainEvents());
    }
    return this;
  }

  /** 조건이 참이 될 때까지(최대 seconds) 돌린다 */
  until(done: () => boolean, seconds: number): this {
    for (let i = 0; i < Math.round(seconds / FIXED_DT) && !done(); i += 1) this.seconds(FIXED_DT);
    return this;
  }

  /** E를 한 번 누른다. 인물 앞이면 말을 건다. 대사는 넘기지 않는다(nextLine) */
  pressE(): this {
    this.input.pressed.interact = true;
    return this.seconds(FIXED_DT);
  }

  /** 대사를 넘길 수 있을 때까지(talk.lineHoldSeconds) 기다렸다가 Space나 Enter를 한 번 눌러 다음 줄로 넘긴다. 마지막 줄이면 닫힌다 */
  nextLine(): this {
    this.until(() => this.sim.dialogue === null || this.sim.lineReady, 2);
    this.input.pressed.nextLine = true;
    return this.seconds(FIXED_DT);
  }

  /** 대사가 닫힐 때까지 한 줄씩 넘긴다 */
  closeLines(): this {
    for (let i = 0; i < 40 && this.sim.dialogue; i += 1) this.nextLine();
    return this;
  }

  /**
   * 싸움 전 대사가 있는 결투(#8의 첫 전투 상대, #10의 보스)에서 시작 자리를 넘어 대사가 뜰 때까지 돌리고 닫는다.
   * 대사를 닫아야 결투가 시작된다. #8의 한 줄은 2026-12-15에 더했다(config/dialogue.ts의 scene-8-opponent-before).
   */
  closeIntro(): this {
    this.until(() => this.sim.dialogue !== null, 1);
    expect(this.sim.dialogue).not.toBeNull();
    return this.closeLines();
  }

  /** 몸통 중심에서 본 자리에 커서를 둔다 */
  point(dx: number, dy: number): this {
    const { x, y } = this.center;
    this.input.pointerActive = true;
    this.input.pointer = { x: x + dx, y: y + dy };
    return this;
  }

  /** 지금 치는 데 쓰는 무기. 독니로 치는 중이면 hidden이고, 아니면 꼬리에 든 무기다(없으면 null) */
  get using(): string | null {
    return this.biting ? BITE_WEAPON : this.sim.state.weapon;
  }

  get duel() {
    return this.sim.duels[0];
  }

  get foe() {
    return this.duel.opponent;
  }

  get center(): Point {
    return this.sim.tori.torso.translation();
  }
}

/**
 * 쓰러졌을 때 E로 자른다. E를 누른 채로 두고(PLAN 6.4의 꾹 누르기, duel.struggleHoldSeconds), 연타로 채우기(duel.struggleMash)를 켠
 * 테스트를 위해 0.1초마다 한 번씩 누른 순간도 넣는다.
 */
export const mashE = (run: Duelist) => (time: number): void => {
  run.input.held.interact = true;
  if (Math.round(time / FIXED_DT) % 6 === 0) run.input.pressed.interact = true;
};

/** 좌우 이동 키를 0.1초마다 번갈아 누른다. duel.struggleOneKey를 끈 때의 버둥거림이다. */
export const alternateKeys = (run: Duelist) => (time: number): void => {
  run.input.moveX = Math.floor(time / 0.1) % 2 === 0 ? 1 : -1;
};

/** 마우스를 0.1초마다 좌우로 번갈아 흔든다 */
export const shakeMouse = (run: Duelist) => (time: number): void => {
  const side = Math.floor(time / 0.1) % 2 === 0 ? 1 : -1;
  run.input.mouseMotion = { x: side * 0.05, y: 0 };
};
