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

/** 게임 화면의 한 점. 왼쪽 위에서 잰 비율(0~1)이다 */
export interface ScreenPoint {
  x: number;
  y: number;
}

type Slot = 'held' | 'next' | 'bite';

/**
 * 개발 담당이 준 무기 칸 그림(2026-12-16 밤의 새 그림, src/assets/hud/weapon-panel.webp)에서 잰 자리. 흰 바탕을 잘라 낸 원본 1409×678px의 왼쪽 위에서 잰 px이다.
 * 왼쪽 위 동그라미가 꼬리에 든 무기, 왼쪽 아래가 바꾸기 키를 누르면 들 무기, 오른쪽이 입의 독니다. r은 무기 그림을 놓는 반지름이고,
 * 칸의 매끈한 고리가 그대로 테두리가 되게 고리의 안쪽(149.3, 142.5, 189.1)에 맞췄다.
 */
const SOURCE = { width: 1409, height: 678 };
const CIRCLES: Record<Slot, { x: number; y: number; r: number }> = {
  held: { x: 265, y: 197.2, r: 151 },
  next: { x: 262.1, y: 507.2, r: 144 },
  bite: { x: 1188.8, y: 344.2, r: 190.6 },
};
/** 칸의 테두리 네모(원본 px)와 고리의 굵기. 동그라미 셋과 이 네모가 뒤의 것을 가린다. 위로 솟은 키와 빛살은 작아서 치지 않는다 */
const FRAME = { left: 34, right: 1390, top: 80, bottom: 612 };
const RING = 17;

/** 무기마다의 그림. 찢긴 테두리를 걷어 내고 동그란 안쪽만 네모의 네 변에 닿게 잘랐다 */
const PICTURES: readonly { kind: WeaponId; url: string }[] = [
  { kind: 'heavy', url: sprayUrl },
  { kind: 'cutter', url: starUrl },
  { kind: BITE_WEAPON, url: fangUrl },
];

/**
 * 그림의 키 셋(원본 px). box는 키의 네모고, letter는 그 위에 쓰는 글자의 크기다. 그림에는 X, V, C가 그려져 있었는데, 게임 화면에서는 높이가 7px뿐이라
 * 글자를 지우고 1.35배로 다시 쓴다. 그래서 처음의 키가 D, A, S로 바뀌었어도 그림은 그대로 쓰고, 설정 화면에서 키를 바꾸면 글자도 따라 바뀐다.
 * edge는 동그라미 위로 내려온 키의 테두리(장식까지)다. 무기 그림에 덮이지 않게 무기 그림 앞에 한 번 더 그린다. 바꾸기 키는 동그라미에 걸치지 않는다.
 */
const CAPS: readonly { action: GameAction; box: { x: number; y: number; w: number; h: number }; letter: number; edge: readonly (readonly [number, number])[] }[] = [
  {
    action: 'attack',
    box: { x: 224, y: 10, w: 92, h: 72 },
    letter: 78,
    edge: [[175, 53], [187, 41], [200, 31], [214, 24], [217, 14], [223, 6], [232, 2], [307, 2], [316, 6], [322, 14], [324, 24], [338, 31], [351, 41], [362, 53], [351, 66], [338, 76], [323, 82], [319, 87], [310, 90], [230, 90], [221, 87], [216, 82], [201, 76], [187, 66]],
  },
  { action: 'swap', box: { x: 41, y: 306, w: 78, h: 71 }, letter: 76, edge: [] },
  {
    action: 'bite',
    box: { x: 1143, y: 107, w: 103, h: 82 },
    letter: 90,
    edge: [[1100, 150], [1112, 137], [1125, 127], [1138, 120], [1140, 111], [1147, 105], [1155, 103], [1235, 103], [1243, 105], [1250, 111], [1252, 120], [1265, 127], [1278, 137], [1290, 150], [1278, 164], [1265, 174], [1252, 181], [1249, 189], [1242, 194], [1235, 196], [1155, 196], [1147, 194], [1140, 189], [1137, 181], [1125, 174], [1112, 164]],
  },
];

/** 칸에 들어가는 폭에 글자가 안 들어가는 키의 짧은 표시 */
const SHORT: Record<string, string> = { Space: '␣', Shift: '⇧' };

/** 새로 얻은 무기가 칸에 튀어나오는 시간(ms) */
const POP_MS = 520;
/** 토리가 칸 뒤에서 나온 뒤에도 이만큼(ms) 옅은 채로 둔다. 꼬리가 흔들리며 드나들 때 깜빡이지 않게 한다 */
const FAINT_HOLD_MS = 400;

const pct = (value: number, whole: number): string => `${((value / whole) * 100).toFixed(3)}%`;

/**
 * 왼쪽 아래의 무기 칸(2026-12-16 플레이테스트). 꼬리에 든 무기, 바꾸기 키로 들 무기, 독니를 그것을 쓰는 키와 함께 보인다. 비어 있는 칸은 그림의 + 그대로다.
 * 글과 숫자는 그림에 있는 것뿐이다. 크기와 자리는 style.css가 정하고(--weapon-hud-width), 여기서는 그 안의 비율만 안다.
 * 토리가 뒤로 들어가면(떨어질 때) 옅어지고, 대사와 장면을 보여 주는 동안과 쓰러져 회귀하는 동안에는 감춘다(show의 quiet, style.css).
 */
export class WeaponHud {
  readonly root = element('div', 'weapon-hud');
  private readonly badges = new Map<WeaponId, HTMLImageElement>();
  private readonly labels = new Map<GameAction, HTMLElement>();
  private shown = '';
  /** 옅은 채로 둘 마지막 시각(performance.now) */
  private faintUntil = 0;
  /** 창 크기가 바뀔 때까지 쓰는 이 칸과 게임 화면의 자리 */
  private rects: { panel: DOMRect; game: DOMRect } | null = null;

  /** 창 크기가 바뀌면 자리를 다시 잰다. signal은 화면을 닫을 때 듣기를 그친다 */
  constructor(signal: AbortSignal) {
    this.root.setAttribute('aria-hidden', 'true');
    this.root.append(this.panel());
    for (const { kind, url } of PICTURES) {
      const badge = element('img', 'weapon-hud-badge gone');
      badge.src = url;
      badge.alt = '';
      this.badges.set(kind, badge);
      this.root.append(badge);
      this.place(badge, kind === BITE_WEAPON ? 'bite' : 'next');
    }
    for (const { action, box, letter, edge } of CAPS) {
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
        fontSize: `calc(var(--weapon-hud-width) * ${(letter / SOURCE.width).toFixed(4)})`,
      });
      this.labels.set(action, label);
      this.root.append(label);
    }
    window.addEventListener('resize', () => (this.rects = null), { signal });
  }

  /** 프레임마다 불러도 바뀔 때만 고친다. quiet면 감추고, 토리의 몸과 꼬리(tori)가 이 칸 뒤에 있으면 옅게 한다. */
  show(slots: WeaponSlots, quiet: boolean, tori: readonly ScreenPoint[]): void {
    const { keys } = userSettings();
    const names = CAPS.map(({ action }) => keyName(hintCode(keys, action, 0)));
    const now = performance.now();
    if (this.covers(tori)) this.faintUntil = now + FAINT_HOLD_MS;
    const faint = !quiet && now < this.faintUntil;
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
    CAPS.forEach(({ action }, i) => {
      const label = this.labels.get(action);
      if (label) label.textContent = SHORT[names[i]] ?? names[i];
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

  private covers(points: readonly ScreenPoint[]): boolean {
    const box = document.getElementById('game');
    if (!box) return false;
    this.rects ??= { panel: this.root.getBoundingClientRect(), game: box.getBoundingClientRect() };
    const { panel, game } = this.rects;
    if (panel.width === 0) return false;
    const scale = SOURCE.width / panel.width;
    return points.some(({ x, y }) => hides((game.left + x * game.width - panel.left) * scale, (game.top + y * game.height - panel.top) * scale));
  }
}

/** 그림의 그 자리(원본 px)가 뒤의 것을 가리는지 */
function hides(x: number, y: number): boolean {
  if (x > FRAME.left && x < FRAME.right && y > FRAME.top && y < FRAME.bottom) return true;
  return Object.values(CIRCLES).some((circle) => Math.hypot(x - circle.x, y - circle.y) < circle.r + RING);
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
