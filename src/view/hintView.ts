import type Phaser from 'phaser';
import type { Point } from '../rooms/rooms';
import type { HintKey, HintMark } from '../sim/hints';
import type { Simulation } from '../sim/simulation';
import type { MoveKeys } from './inputReader';
import { keyRow } from './keyCap';
import type { KeyLabel } from './keyCap';

/**
 * 조작 안내의 키 그림(PLAN 2.5). 무엇을 띄울지는 sim/hints.ts가 정하고, 여기서는 그 자리에 키 그림을 그린다. 글은 쓰지 않는다.
 * 키 하나는 톡톡 눌리고, 둘(대시 점프)은 sim/hints.ts가 정한 순서와 간격(mark.gap)대로 왼쪽 키부터 눌린다. 뜨고 사라질 때는 짧게 옅어진다.
 */

/** 연타 표시(48)와 같은 높이에 그린다. 말풍선(45)보다 앞이고 꼬리 조준 표시(50)보다 뒤다. */
const DEPTH = 48;
/** 조작마다 그리는 키. 대시는 정리가 적은 Shift를 그린다(Z로도 된다, ui/controlsGuide.ts). 공격은 attackLabel이 고른다. */
const LABELS: Record<HintKey, KeyLabel> = { interact: 'E', attack: 'J', dash: 'SHIFT', jump: 'SPACE', swap: 'K', move: 'D' };

/**
 * 공격 키 그림. 방향키로 움직이는 사람에게는 X를, A/D로 움직이는 사람에게는 J를 그린다. 둘 다 공격 키이고, 방향키를 쥔 손에서는 X가 가깝다
 * (2026-12-15 개발 담당 결정, PLAN 10절 8단계).
 */
export function attackLabel(keys: MoveKeys): KeyLabel {
  return keys === 'arrows' ? 'X' : 'J';
}

/** 오른쪽으로 걷는 키 그림. 방향키로 움직이는 사람에게는 →를, 아니면 D를 그린다. 처음에는 아무것도 누르지 않았으므로 D다. */
export function moveLabel(keys: MoveKeys): KeyLabel {
  return keys === 'arrows' ? 'right' : 'D';
}

/** 무기 바꾸기 키 그림. 공격 키 바로 옆의 키다. A/D로 움직이면 J 옆의 K, 방향키로 움직이면 X, C, Z 옆의 V를 그린다(2026-12-15). */
export function swapLabel(keys: MoveKeys): KeyLabel {
  return keys === 'arrows' ? 'V' : 'K';
}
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

  /** moveKeys는 지금 움직이는 데 쓰는 키의 묶음을 준다(view/inputReader.ts) */
  constructor(
    scene: Phaser.Scene,
    private readonly sim: Simulation,
    private readonly moveKeys: () => MoveKeys = () => 'letters',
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
    const labels = mark.keys.map((key) =>
      key === 'attack'
        ? attackLabel(this.moveKeys())
        : key === 'swap'
          ? swapLabel(this.moveKeys())
          : key === 'move'
            ? moveLabel(this.moveKeys())
            : LABELS[key],
    );
    const { x, y } = this.spot(mark);
    const center = { x, y: y + (1 - alpha) * FADE.rise };
    keyRow(g, center, labels, pressedAt(this.time, labels.length, mark.gap ?? 0), alpha);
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
