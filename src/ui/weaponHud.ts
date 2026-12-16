import panelUrl from '../assets/hud/weapon-panel.webp';
import fangUrl from '../assets/hud/weapon-fang.webp';
import sprayUrl from '../assets/hud/weapon-spray.webp';
import starUrl from '../assets/hud/weapon-star.webp';
import { hintCode, keyName } from '../config/keys';
import type { GameAction } from '../config/keys';
import { userSettings } from '../config/userSettings';
import { BITE_WEAPON } from '../config/weapons';
import type { WeaponId } from '../config/weapons';
import { element } from './dom';

/** 무기 칸에 보일 것(Simulation.weaponSlots). held는 꼬리에 든 무기, next는 바꾸기 키를 누르면 들 무기, bite는 독니를 집었는지다. */
export interface WeaponSlots {
  held: string | null;
  next: string | null;
  bite: boolean;
}

/** 게임 화면에서 토리가 있는 네모. 왼쪽 위에서 잰 비율(0~1)이다 */
export interface ScreenArea {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

type Slot = 'held' | 'next' | 'bite';

/**
 * 개발 담당이 준 무기 칸 그림(2026-12-16, src/assets/hud/weapon-panel.webp)에서 잰 자리. 흰 바탕을 잘라 낸 원본 1421×602px의 왼쪽 위에서 잰 px이다.
 * 왼쪽 위 동그라미가 꼬리에 든 무기(X), 왼쪽 아래가 바꾸기 키를 누르면 들 무기(V), 오른쪽이 입의 독니(C)다. r은 무기 그림을 놓는 반지름이다.
 * 든 무기와 독니는 칸의 고리(바깥 반지름 110.7과 127)까지 덮고, 다음 무기는 고리 안(97)에 작게 두어 지금 쓰는 것이 먼저 보이게 한다.
 */
const SOURCE = { width: 1421, height: 602 };
const CIRCLES: Record<Slot, { x: number; y: number; r: number }> = {
  held: { x: 292.8, y: 172, r: 112.5 },
  next: { x: 291, y: 380.5, r: 95 },
  bite: { x: 1194.5, y: 284.7, r: 129 },
};

/** 무기마다의 그림. 동그란 테두리가 네모의 네 변에 닿게 잘랐다 */
const PICTURES: readonly { kind: WeaponId; url: string }[] = [
  { kind: 'heavy', url: sprayUrl },
  { kind: 'cutter', url: starUrl },
  { kind: BITE_WEAPON, url: fangUrl },
];

/**
 * 그림에 그려진 키 셋(원본 px). box는 키의 네모다. 설정 화면에서 키를 바꾸면 drawn 대신 바꾼 키를 그 위에 새로 적는다.
 * edge는 동그라미 위로 내려온 키의 테두리(장식까지)다. 무기 그림이 고리를 덮으므로 그만큼을 무기 그림 앞에 한 번 더 그린다. V는 동그라미에 걸치지 않는다.
 */
const CAPS: readonly { action: GameAction; drawn: string; box: { x: number; y: number; w: number; h: number }; edge: readonly (readonly [number, number])[] }[] = [
  {
    action: 'attack',
    drawn: 'X',
    box: { x: 264, y: 49, w: 62, h: 54 },
    edge: [[230, 77], [238, 87], [247, 97], [256, 103.5], [262, 106], [266, 107.5], [322, 107.5], [328, 105.5], [333, 103.5], [342, 97], [351, 87], [359, 77], [347, 58], [321, 46], [267, 46], [242, 58]],
  },
  { action: 'swap', drawn: 'V', box: { x: 118, y: 249, w: 58, h: 54 }, edge: [] },
  {
    action: 'bite',
    drawn: 'C',
    box: { x: 1153, y: 135, w: 68, h: 62 },
    edge: [[1118, 168], [1127, 181], [1139, 192], [1149, 196.5], [1157, 200], [1217, 200], [1224, 197], [1236, 192], [1247, 181], [1256, 168], [1243, 148], [1219, 133], [1155, 133], [1131, 148]],
  },
];

/** 칸에 들어가는 폭에 글자가 안 들어가는 키의 짧은 표시 */
const SHORT: Record<string, string> = { Space: '␣', Shift: '⇧' };

/**
 * 화면에 띄우는 폭과 높이(게임 px, 높이 720인 화면에서 잰 크기). 왼쪽 위의 꼬리 그림처럼 --hud-scale을 곱해 창과 함께 커진다(ui/tailHud.ts).
 * 1440×810 창에서 338×143px이다.
 */
const WIDTH = 300;
const HEIGHT = Math.round((WIDTH * SOURCE.height) / SOURCE.width);

/** 토리가 이만큼(화면 px) 안으로 다가오면 칸을 옅게 한다 */
const NEAR = 8;
/** 새로 얻은 무기가 칸에 튀어나오는 시간(ms) */
const POP_MS = 520;

const pct = (value: number, whole: number): string => `${((value / whole) * 100).toFixed(3)}%`;

/**
 * 왼쪽 아래의 무기 칸(2026-12-16 플레이테스트). 꼬리에 든 무기, 바꾸기 키로 들 무기, 독니를 그것을 쓰는 키와 함께 보인다. 비어 있는 칸은 그림의 + 그대로다.
 * 글과 숫자는 그림에 있는 것뿐이다. 토리가 뒤로 들어가면 옅어지고, 대사와 장면을 보여 주는 동안과 쓰러져 회귀하는 동안에는 감춘다(show의 quiet, style.css).
 */
export class WeaponHud {
  readonly root = element('div', 'weapon-hud');
  private readonly badges = new Map<WeaponId, HTMLImageElement>();
  private readonly labels = new Map<GameAction, HTMLElement>();
  private shown = '';
  /** 창 크기가 바뀔 때까지 쓰는 이 칸과 게임 화면의 자리 */
  private rects: { panel: DOMRect; game: DOMRect } | null = null;

  /** 창 크기가 바뀌면 자리를 다시 잰다. signal은 화면을 닫을 때 듣기를 그친다 */
  constructor(signal: AbortSignal) {
    this.root.setAttribute('aria-hidden', 'true');
    Object.assign(this.root.style, { width: `calc(var(--hud-scale, 1) * ${WIDTH}px)`, height: `calc(var(--hud-scale, 1) * ${HEIGHT}px)` });
    this.root.append(this.panel());
    for (const { kind, url } of PICTURES) {
      const badge = element('img', 'weapon-hud-badge gone');
      badge.src = url;
      badge.alt = '';
      this.badges.set(kind, badge);
      this.root.append(badge);
      this.place(badge, kind === BITE_WEAPON ? 'bite' : 'next');
    }
    for (const { action, box, edge } of CAPS) {
      if (edge.length > 0) {
        const cap = this.panel();
        cap.style.clipPath = `polygon(${edge.map(([x, y]) => `${pct(x, SOURCE.width)} ${pct(y, SOURCE.height)}`).join(', ')})`;
        this.root.append(cap);
      }
      const label = element('span', 'weapon-hud-key');
      Object.assign(label.style, {
        left: pct(box.x, SOURCE.width),
        top: pct(box.y, SOURCE.height),
        width: pct(box.w, SOURCE.width),
        height: pct(box.h, SOURCE.height),
        fontSize: `calc(var(--hud-scale, 1) * ${((box.h * 0.72 * WIDTH) / SOURCE.width).toFixed(2)}px)`,
      });
      this.labels.set(action, label);
      this.root.append(label);
    }
    window.addEventListener('resize', () => (this.rects = null), { signal });
  }

  /** 프레임마다 불러도 바뀔 때만 고친다. quiet면 감추고, 토리(tori)가 이 칸 뒤에 있으면 옅게 한다. */
  show(slots: WeaponSlots, quiet: boolean, tori: ScreenArea): void {
    const { keys } = userSettings();
    const names = CAPS.map(({ action }) => keyName(hintCode(keys, action, 0)));
    const faint = !quiet && this.covers(tori);
    const key = [slots.held, slots.next, slots.bite, quiet, faint, ...names].join('|');
    if (key === this.shown) return;
    const first = this.shown === '';
    this.shown = key;
    this.root.classList.toggle('quiet', quiet);
    this.root.classList.toggle('faint', faint);
    for (const [kind, badge] of this.badges) {
      const slot = slotOf(kind, slots);
      const gone = badge.classList.contains('gone');
      badge.classList.toggle('gone', slot === null);
      badge.classList.toggle('next', slot === 'next');
      if (slot === null) continue;
      this.place(badge, slot);
      if (gone && !first) pop(badge);
    }
    CAPS.forEach(({ action, drawn }, i) => {
      const label = this.labels.get(action);
      if (!label) return;
      label.hidden = names[i] === drawn;
      label.textContent = SHORT[names[i]] ?? names[i];
    });
  }

  private panel(): HTMLImageElement {
    const picture = element('img', 'weapon-hud-panel');
    picture.src = panelUrl;
    picture.alt = '';
    return picture;
  }

  private place(badge: HTMLImageElement, slot: Slot): void {
    const { x, y, r } = CIRCLES[slot];
    Object.assign(badge.style, { left: pct(x, SOURCE.width), top: pct(y, SOURCE.height), width: pct(2 * r, SOURCE.width) });
  }

  private covers({ left, right, top, bottom }: ScreenArea): boolean {
    const box = document.getElementById('game');
    if (!box) return false;
    this.rects ??= { panel: this.root.getBoundingClientRect(), game: box.getBoundingClientRect() };
    const { panel, game } = this.rects;
    return (
      game.left + right * game.width > panel.left - NEAR &&
      game.left + left * game.width < panel.right + NEAR &&
      game.top + bottom * game.height > panel.top - NEAR &&
      game.top + top * game.height < panel.bottom + NEAR
    );
  }
}

function slotOf(kind: WeaponId, { held, next, bite }: WeaponSlots): Slot | null {
  if (kind === BITE_WEAPON) return bite ? 'bite' : null;
  if (kind === held) return 'held';
  return kind === next ? 'next' : null;
}

/** 새로 얻은 무기가 밝게 튀어나온다 */
function pop(badge: HTMLElement): void {
  const at = (scale: number, brightness: number): Keyframe => ({ transform: `translate(-50%, -50%) scale(${scale})`, filter: `brightness(${brightness})` });
  badge.animate([{ ...at(0.3, 2.6), opacity: 0 }, { ...at(1.28, 1.7), opacity: 1, offset: 0.4 }, at(1, 1)], { duration: POP_MS, easing: 'ease-out' });
}
