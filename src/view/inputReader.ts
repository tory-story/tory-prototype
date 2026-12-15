import type Phaser from 'phaser';
import { toMeters } from '../physics/world';
import { clearMomentary, createInputState } from '../sim/inputState';
import type { Action } from '../sim/inputState';

/** 게임 진행과 상관없이 늘 먹는 키. 화면 단추도 같은 함수를 부른다. */
export interface SystemCommands {
  toggleDebug(): void;
  togglePanel(): void;
  toggleHelp(): void;
  restartRoom(): void;
  togglePause(): void;
  /** Esc 키. 전체 맵 보기, 일시정지, 대사의 차례로 닫고, 닫을 것이 없으면 멈춘다(2026-12-14 팀 회의). */
  escape(): void;
  pause(): void;
  goToRoom(room: number): void;
  toStart(): void;
  /** 지도를 열고 닫는다(scenes/MapScene.ts). 디버그 키가 켜져 있으면 개발자용 전체 맵 보기다(PLAN 2.10) */
  toggleMap(): void;
}

type SimpleCommand = Exclude<keyof SystemCommands, 'goToRoom'>;

/** 기능 키는 브라우저 기본 동작(F1 도움말, F3 찾기)을 막는다 */
const FUNCTION_KEYS: Record<string, SimpleCommand> = {
  F1: 'toggleDebug',
  F2: 'togglePanel',
  F3: 'toggleHelp',
};

const LETTER_COMMANDS: Record<string, SimpleCommand> = {
  KeyR: 'restartRoom',
  KeyM: 'toggleMap',
  Escape: 'escape',
};

/** 숫자 키로 가는 방. 방 1~3은 2026-12-05에 지웠고(rooms/rooms.ts), 남은 방의 키만 둔다. */
const ROOM_KEYS: Record<string, number> = { Digit4: 4, Digit5: 5 };

/** 플레이를 망칠 수 있는 디버그 키(PLAN 7.10). 디버그 키를 끄면 아무 일도 하지 않는다. */
const DEBUG_CODES = new Set(['KeyQ', 'KeyR', ...Object.keys(ROOM_KEYS)]);

/** 브라우저가 Esc로 포인터 잠금을 풀면서 Esc 키도 보낼 수 있어, 이 시간 안의 Esc는 버린다(ms) */
const UNLOCK_ESCAPE_MS = 300;

/**
 * 키 위치(KeyboardEvent.code) → 동작. 글자로 받으면 한글 입력 상태에서 달라질 수 있다.
 * X, C, Z는 Skul의 기본 배치다(공격, 점프, 대시). 2026-11-30 밤에 사용자가 지금 키와 함께 받기로 했다(PLAN 8절).
 * 대시는 Shift와 Z다(PLAN 10절 묶음 타). 그 전에 K와 Z에 묶여 있던 잡기는 꼬리를 공격에만 쓰기로 해서(PLAN 2.9) 뗐다.
 * 대사는 Space와 Enter로 넘기고 E로는 말만 건다(2026-12-14 팀 회의). Space는 점프와 대사 넘기기를 함께 누르고,
 * 대사를 넘기는 데 쓴 Space는 시뮬레이션이 점프로 쓰지 않는다(sim/simulation.ts의 handleTalk).
 */
const ACTION_KEYS: Record<string, readonly Action[]> = {
  Space: ['jump', 'nextLine'],
  KeyC: ['jump'],
  KeyE: ['interact'],
  Enter: ['nextLine'],
  NumpadEnter: ['nextLine'],
  KeyQ: ['cutTail'],
  KeyJ: ['attack'],
  KeyX: ['attack'],
  ShiftLeft: ['dash'],
  ShiftRight: ['dash'],
  KeyZ: ['dash'],
  // 지닌 무기 바꾸기(2026-12-15 팀 회의). 공격 키 바로 옆이다. A/D로 움직이면 J 옆의 K, 방향키로 움직이면 X, C, Z 옆의 V를 누른다
  KeyK: ['swap'],
  KeyV: ['swap'],
  Mouse0: ['pointerGrab'],
};

/** 단추에 초점이 있으면 브라우저가 이 키로 단추를 누르게 두고 게임 입력으로 받지 않는다(엔딩의 선택지, 일시정지 창의 단추) */
const BUTTON_KEYS = new Set(['Space', 'Enter', 'NumpadEnter']);

const LEFT_KEYS = ['KeyA', 'ArrowLeft'];
const RIGHT_KEYS = ['KeyD', 'ArrowRight'];
const GAME_KEYS = new Set([...Object.keys(ACTION_KEYS), ...LEFT_KEYS, ...RIGHT_KEYS]);

/** 키보드와 마우스를 읽어 InputState에 적는다 */
/** 움직이는 데 쓰는 키의 묶음. A/D면 letters, 방향키면 arrows다. 공격 키 그림을 여기에 맞춘다(view/hintView.ts의 attackLabel). */
export type MoveKeys = 'letters' | 'arrows';

export class InputReader {
  readonly state = createInputState();
  /** 마지막으로 누른 움직이는 키의 묶음. 아직 움직이지 않았으면 A/D로 본다 */
  moveKeys: MoveKeys = 'letters';
  private readonly down = new Set<string>();
  private readonly client = { x: 0, y: 0 };
  private readonly listeners = new AbortController();
  private readonly canvas: HTMLCanvasElement;
  private readonly commands: SystemCommands;
  private readonly wantsLock: () => boolean;
  private readonly debugKeys: boolean;
  private unlockedAt = -Infinity;

  /** wantsLock은 지금 포인터를 잠가야 하는지(상대 커서)를 알려 준다. debugKeys가 거짓이면 Q, R, 숫자 키를 받지 않는다. */
  constructor(canvas: HTMLCanvasElement, commands: SystemCommands, wantsLock: () => boolean, debugKeys: boolean) {
    this.canvas = canvas;
    this.commands = commands;
    this.wantsLock = wantsLock;
    this.debugKeys = debugKeys;

    const { signal } = this.listeners;
    // 튜닝 패널(lil-gui)이 키 이벤트를 안에서 멈추므로 먼저 받는다(capture)
    const early = { signal, capture: true };
    window.addEventListener('keydown', (e) => this.onKeyDown(e), early);
    window.addEventListener('keyup', (e) => this.release(e.code), early);
    window.addEventListener('blur', () => this.releaseAll(), { signal });
    window.addEventListener('mousemove', (e) => this.onMouseMove(e), { signal });
    window.addEventListener('mouseup', (e) => this.release(`Mouse${e.button}`), { signal });
    canvas.addEventListener('mousedown', (e) => this.onMouseDown(e), { signal });
    document.addEventListener('pointerlockchange', () => this.onLockChange(), { signal });

    // 단추나 패널을 마우스로 누른 뒤 초점이 남으면 Space가 그것을 다시 누른다
    document.addEventListener('click', (e) => e.detail > 0 && blurFocused('button, input[type="checkbox"]'), { signal });
    document.addEventListener('change', () => blurFocused('select'), { signal });
  }

  /** 프레임마다 시뮬레이션보다 먼저 부른다 */
  poll(camera: Phaser.Cameras.Scene2D.Camera): void {
    if (this.locked && !this.wantsLock()) document.exitPointerLock();
    const isDown = (code: string): boolean => this.down.has(code);
    this.state.moveX = Number(RIGHT_KEYS.some(isDown)) - Number(LEFT_KEYS.some(isDown));

    // 마우스가 가만히 있어도 카메라가 움직이면 가리키는 자리가 바뀐다
    const rect = this.canvas.getBoundingClientRect();
    const px = ((this.client.x - rect.left) / rect.width) * this.canvas.width;
    const py = ((this.client.y - rect.top) / rect.height) * this.canvas.height;
    const world = camera.getWorldPoint(px, py);
    this.state.pointer.x = toMeters(world.x);
    this.state.pointer.y = toMeters(world.y);
  }

  /** 누르고 있던 키와 눌린 순간을 지운다. 전체 맵 보기를 열고 닫을 때 불러, 닫은 뒤에 게임이 그동안 누른 키를 받지 않게 한다. */
  clear(): void {
    this.down.clear();
    clearMomentary(this.state);
    for (const action of Object.keys(this.state.held) as Action[]) this.state.held[action] = false;
    this.state.moveX = 0;
  }

  dispose(): void {
    this.listeners.abort();
    if (this.locked) document.exitPointerLock();
  }

  private get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** 잠금이 풀린 것을 일시정지 신호로 삼는다. 상대 커서를 꺼서 우리가 푼 것이면 멈추지 않는다. */
  private onLockChange(): void {
    if (this.locked) return;
    this.unlockedAt = performance.now();
    if (this.wantsLock()) this.commands.pause();
  }

  private onKeyDown(event: KeyboardEvent): void {
    // Ctrl+R 같은 브라우저 단축키는 건드리지 않는다
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const functionCommand = FUNCTION_KEYS[event.code];
    if (functionCommand) {
      event.preventDefault();
      if (!event.repeat) this.commands[functionCommand]();
      return;
    }

    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, textarea, select')) return;
    if (!this.debugKeys && DEBUG_CODES.has(event.code)) return;
    if (BUTTON_KEYS.has(event.code) && target?.closest('button')) return;

    const room = ROOM_KEYS[event.code];
    if (room) {
      if (!event.repeat) this.commands.goToRoom(room);
      return;
    }

    const letterCommand = LETTER_COMMANDS[event.code];
    if (letterCommand) {
      if (event.code === 'Escape' && performance.now() - this.unlockedAt < UNLOCK_ESCAPE_MS) return;
      if (!event.repeat) this.commands[letterCommand]();
      return;
    }

    if (!GAME_KEYS.has(event.code)) return;
    event.preventDefault();
    this.press(event.code);
  }

  private onMouseMove(event: MouseEvent): void {
    this.client.x = event.clientX;
    this.client.y = event.clientY;
    this.state.pointerActive = true;
    const scale = this.canvas.width / this.canvas.getBoundingClientRect().width;
    const [dx, dy] = [toMeters(event.movementX * scale), toMeters(event.movementY * scale)];
    this.state.mouseMotion.x += dx;
    this.state.mouseMotion.y += dy;
    if (!this.locked) return;
    this.state.pointerDelta.x += dx;
    this.state.pointerDelta.y += dy;
  }

  private onMouseDown(event: MouseEvent): void {
    // Phaser가 mousedown의 기본 동작을 막아서, 패널 입력 칸의 초점이 저절로 풀리지 않는다
    blurFocused('input, textarea, select, button');
    this.onMouseMove(event);
    if (this.wantsLock() && !this.locked) {
      // 이 클릭은 포인터를 잠그는 데 쓴다. 브라우저가 막으면 다음 클릭에서 다시 시도한다.
      void Promise.resolve(this.canvas.requestPointerLock()).catch(() => undefined);
      return;
    }
    this.press(`Mouse${event.button}`);
  }

  private press(code: string): void {
    // 누르고 있으면 keydown이 반복해서 온다. 눌린 순간은 한 번만 센다.
    if (this.down.has(code)) return;
    this.down.add(code);
    if (code === 'KeyA' || code === 'KeyD') this.moveKeys = 'letters';
    else if (code === 'ArrowLeft' || code === 'ArrowRight') this.moveKeys = 'arrows';
    for (const action of ACTION_KEYS[code] ?? []) {
      this.state.pressed[action] = true;
      this.state.held[action] = true;
    }
  }

  private release(code: string): void {
    if (!this.down.delete(code)) return;
    for (const action of ACTION_KEYS[code] ?? []) {
      this.state.held[action] = [...this.down].some((other) => ACTION_KEYS[other]?.includes(action) ?? false);
    }
  }

  private releaseAll(): void {
    for (const code of [...this.down]) this.release(code);
  }
}

function blurFocused(selector: string): void {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused.matches(selector)) focused.blur();
}
