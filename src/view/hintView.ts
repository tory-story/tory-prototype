import type Phaser from 'phaser';
import type { Point } from '../rooms/rooms';
import type { HintKey, HintMark } from '../sim/hints';
import type { Simulation } from '../sim/simulation';
import { hintCode, KEY_SLOTS } from '../config/keys';
import type { GameAction, KeyBindings, KeySlot } from '../config/keys';
import { userSettings } from '../config/userSettings';
import { capLabel, KEY, keyRow } from './keyCap';
import type { KeyLabel } from './keyCap';

/**
 * 조작 안내의 키 그림(PLAN 2.5). 무엇을 띄울지는 sim/hints.ts가 정하고, 여기서는 그 자리에 키 그림을 그린다. 글은 쓰지 않는다.
 * 키 하나는 톡톡 눌리고, 둘(대시 점프)은 sim/hints.ts가 정한 순서와 간격(mark.gap)대로 왼쪽 키부터 눌린다. 뜨고 사라질 때는 짧게 옅어진다.
 */

/** 연타 표시(48)와 같은 높이에 그린다. 말풍선(45)보다 앞이고 꼬리 조준 표시(50)보다 뒤다. */
const DEPTH = 48;
/** 안내하는 조작에 맞는 게임의 동작. move는 오른쪽으로 걷기다. */
const ACTIONS: Record<HintKey, GameAction> = { interact: 'interact', attack: 'attack', dash: 'dash', jump: 'jump', swap: 'swap', move: 'right' };

/**
 * 안내하는 조작에 그리는 키 그림의 줄들. 한 줄이 한 손의 키다. 설정 화면에서 바꾼 키를 따른다.
 * 화살표로 움직이는 사람에게는 X, Z, C, V를, A/D로 움직이는 사람에게는 J, SHIFT, SPACE, K를 그린다(2026-12-15 개발 담당 결정).
 * 아직 움직이지 않아 어느 손인지 모르면(slot이 null) 두 손의 키를 위아래로 함께 그린다. 위가 화살표 쪽이다(2026-12-16 사용자 결정).
 * 두 줄이 같으면(E처럼 키가 하나뿐이면) 한 줄만 그린다.
 */
export function hintRows(marks: readonly HintKey[], slot: KeySlot | null, keys: KeyBindings = userSettings().keys): KeyLabel[][] {
  const row = (each: KeySlot): KeyLabel[] => marks.map((key) => capLabel(hintCode(keys, ACTIONS[key], each)));
  if (slot !== null) return [row(slot)];
  const [main, sub] = KEY_SLOTS.map((each) => row(each.slot));
  return main.join() === sub.join() ? [main] : [main, sub];
}

/** 키 그림이 두 줄일 때 줄과 줄의 간격(m). 키의 옆면까지 겹치지 않는다 */
const ROW_STEP = KEY.size + KEY.depth + 0.09;

/**
 * 키 그림의 가운데까지의 높이(m). talker는 인물의 발밑에서 잰다. 말풍선의 위 끝이 발밑에서 1.97m라(view/roomView.ts의 drawBubble)
 * 그 위로 0.12m를 띄우고 키의 절반(0.13m)을 더했다. above는 가리킨 점에서, tori는 몸통 가운데에서 잰다.
 */
const LIFT = { talker: 2.22, above: 0.3, tori: 0.95 };
/** 키 하나가 눌렸다 떼어지는 주기(초)와 그 가운데 눌려 있는 비율. 연타 표시(1초에 네 번)보다 느려서 한 번 누르라는 뜻으로 읽힌다. */
const TAP = { seconds: 0.9, down: 0.3 };
/**
 * 키 둘을 차례로 누르는 주기(초). 앞의 키는 first초에, 뒤의 키는 그 뒤 mark.gap초에 눌리고 둘 다 release초에 떼어진다.
 * 2026-12-12까지는 두 키 사이를 주기의 비율로 정해 0.33초였는데, 그 박자로는 덫에 걸렸다(known-issues 108번).
 */
const COMBO = { seconds: 1.3, first: 0.2, release: 1.1 };
/** 뜨고 사라지는 데 걸리는 시간(초)과, 뜰 때 아래에서 올라오는 높이(m) */
const FADE = { seconds: 0.18, rise: 0.08 };

interface Shown {
  mark: HintMark;
  /** 0(안 보임)~1(다 보임) */
  alpha: number;
  /** 이번 프레임에도 띄우는지 */
  live: boolean;
}

export class HintView {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly shown = new Map<string, Shown>();
  private time = 0;

  /** moveSlot은 지금 움직이는 데 쓰는 키의 칸을 준다(view/inputReader.ts) */
  constructor(
    scene: Phaser.Scene,
    private readonly sim: Simulation,
    private readonly moveSlot: () => KeySlot | null = () => null,
  ) {
    this.graphics = scene.add.graphics().setDepth(DEPTH);
  }

  update(dt: number): void {
    this.time += dt;
    for (const entry of this.shown.values()) entry.live = false;
    for (const mark of this.sim.hintMarks) {
      const id = idOf(mark);
      const entry = this.shown.get(id);
      if (entry) Object.assign(entry, { mark, live: true });
      else this.shown.set(id, { mark, alpha: 0, live: true });
    }
    const g = this.graphics.clear();
    const step = dt / FADE.seconds;
    for (const [id, entry] of this.shown) {
      entry.alpha = Math.min(1, Math.max(0, entry.alpha + (entry.live ? step : -step)));
      if (!entry.live && entry.alpha <= 0) {
        this.shown.delete(id);
        continue;
      }
      this.draw(g, entry);
    }
  }

  private draw(g: Phaser.GameObjects.Graphics, { mark, alpha }: Shown): void {
    const rows = hintRows(mark.keys, this.moveSlot());
    const { x, y } = this.spot(mark);
    rows.forEach((labels, i) => {
      const center = { x, y: y + (1 - alpha) * FADE.rise - (rows.length - 1 - i) * ROW_STEP };
      // 두 줄은 번갈아 눌린다. 함께 눌리면 넷을 다 눌러야 하는 것으로 읽힌다
      const turn = (i * (labels.length === 1 ? TAP.seconds : COMBO.seconds)) / rows.length;
      keyRow(g, center, labels, pressedAt(this.time + turn, labels.length, mark.gap ?? 0), alpha);
    });
  }

  /** 키 그림의 가운데(m) */
  private spot({ at }: HintMark): Point {
    if (at.kind === 'tori') {
      const { torso } = this.sim.toriLook();
      return { x: torso.x, y: torso.y - LIFT.tori };
    }
    return { x: at.x, y: at.y - (at.kind === 'talker' ? LIFT.talker : LIFT.above) };
  }

  destroy(): void {
    this.graphics.destroy();
  }
}

/** 같은 자리의 같은 키면 같은 표시로 보고 이어서 그린다 */
function idOf({ keys, at }: HintMark): string {
  const place = at.kind === 'tori' ? 'tori' : `${at.kind}:${at.x.toFixed(2)}:${at.y.toFixed(2)}`;
  return `${place}:${keys.join('+')}`;
}

/** 키마다 지금 눌려 있는지. gap은 키가 둘 이상일 때 앞 키를 누르고 다음 키를 누르기까지(초)다. */
function pressedAt(time: number, count: number, gap: number): boolean[] {
  if (count === 1) return [(time % TAP.seconds) / TAP.seconds < TAP.down];
  const t = time % COMBO.seconds;
  return Array.from({ length: count }, (_, i) => t >= COMBO.first + i * gap && t < COMBO.release);
}
