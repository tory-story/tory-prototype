import { element } from './dom';

/** 왼쪽 위에 띄울 것(PLAN 6.2, 6.3). 숫자는 띄우지 않는다. */
export interface TailStatus {
  /** 켜진 꼬리 불빛 수와 꼬리 가시 수 */
  lights: number;
  maxLights: number;
  /** 꼬리 게이지(0~1). 다음에 켜질 불빛이 아래부터 이만큼 차오른다. */
  gauge: number;
  /** 남은 체력 비율(0~1). 체력이 없으면(길의 체력을 끈 채 길에 있으면) null이고 칸을 숨긴다. */
  health: number | null;
  /** 체력 칸 수. 길의 체력(road.health)이다. 싸움의 체력도 같은 칸 수로 나눠 보인다. */
  cells: number;
}

const SVG = 'http://www.w3.org/2000/svg';

/**
 * 꼬리 그림의 자리(SVG 좌표). 왼쪽 위로 말려 올라간 꼬리 끝에서 오른쪽의 몸 쪽 밑동까지다. 디자인 담당의 걷기 그림처럼 꼬리가 왼쪽에 있다.
 * 가시 셋은 꼬리 윗변에 몸 쪽부터 놓이고, 불빛은 가시의 가운데에 있다.
 */
const TAIL_PATH = 'M12 6 C 8 26, 26 42, 56 44 C 80 46, 102 42, 126 37 L 126 55 C 100 60, 76 62, 52 60 C 22 58, 0 36, 12 6 Z';
/** 몸 쪽부터. x와 윗변의 y, 가시의 기울기(도) */
const SPINES: readonly { x: number; y: number; tilt: number }[] = [
  { x: 104, y: 41, tilt: 8 },
  { x: 77, y: 45, tilt: 0 },
  { x: 47, y: 42, tilt: -18 },
];
/** 불빛의 반지름과 가시 윗변에서 불빛 가운데까지의 높이 */
const LIGHT = { r: 5.2, rise: 8 };

/** 게임의 꼬리 색(config.look.colorTail 0x62a157)과 그림의 청록 가시, 켜진 불빛(look.colorSpot, colorSpotCore), 꺼진 불빛(colorSpotOff) */
const COLORS = {
  tail: '#62a157',
  tailShade: '#2f6a33',
  outline: '#173a1c',
  spine: '#2a9c9a',
  lit: '#26c2e0',
  core: '#d8fdfd',
  off: '#24443d',
};

function svg<K extends keyof SVGElementTagNameMap>(name: K, attributes: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
}

/**
 * 왼쪽 위의 꼬리 그림과 체력 칸(PLAN 6.2, 6.3). 꼬리 그림은 코드로 그린 SVG이고, 가시 셋의 불빛이 토리의 꼬리 가시와 같은 수만큼 켜진다.
 * 꼬리 게이지는 다음에 켜질 불빛(몸 쪽부터 켜진 불빛 바로 다음)이 아래부터 차오르는 모습으로 보인다. 체력 칸은 그 오른쪽에 한 줄로 놓인다.
 * 디자인 담당이 그림을 주면 꼬리 그림을 그 그림으로 바꾼다(PLAN 11절).
 */
export class TailHud {
  readonly root = element('div', 'tail-hud');
  private readonly lights: { glow: SVGCircleElement; core: SVGCircleElement; off: SVGCircleElement; fill: SVGRectElement }[] = [];
  private readonly cellRow = element('div', 'health-cells');
  private cells: HTMLElement[] = [];
  private shown = '';

  constructor() {
    this.root.setAttribute('aria-hidden', 'true');
    const picture = svg('svg', { viewBox: '0 0 128 64', width: 128, height: 64, class: 'tail-picture' });
    const defs = svg('defs', {});
    const glow = svg('radialGradient', { id: 'tail-hud-glow' });
    glow.append(svg('stop', { offset: '0%', 'stop-color': COLORS.lit, 'stop-opacity': 0.75 }), svg('stop', { offset: '100%', 'stop-color': COLORS.lit, 'stop-opacity': 0 }));
    defs.append(glow);
    picture.append(defs);
    picture.append(svg('path', { d: TAIL_PATH, fill: COLORS.tail, stroke: COLORS.outline, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }));
    // 꼬리 아랫변의 그늘
    picture.append(svg('path', { d: 'M126 49 C 100 55, 76 57, 52 55 C 30 54, 14 42, 9 24 C 8 40, 24 58, 52 60 C 76 62, 100 60, 126 55 Z', fill: COLORS.tailShade, opacity: 0.7 }));
    SPINES.forEach((spine, k) => {
      const group = svg('g', { transform: `translate(${spine.x} ${spine.y}) rotate(${spine.tilt})` });
      group.append(svg('path', { d: 'M-9 1 L0 -17 L9 1 Z', fill: COLORS.spine, stroke: COLORS.outline, 'stroke-width': 1.8, 'stroke-linejoin': 'round' }));
      const cy = -LIGHT.rise + 2;
      const off = svg('circle', { cx: 0, cy, r: LIGHT.r, fill: COLORS.off, stroke: COLORS.outline, 'stroke-width': 1 });
      // 게이지: 아래부터 차오르는 빛. 원 안으로 자른다
      const clipId = `tail-hud-clip-${k}`;
      const clip = svg('clipPath', { id: clipId });
      clip.append(svg('circle', { cx: 0, cy, r: LIGHT.r - 0.6 }));
      defs.append(clip);
      const fill = svg('rect', { x: -LIGHT.r, y: cy + LIGHT.r, width: LIGHT.r * 2, height: 0, fill: COLORS.lit, 'clip-path': `url(#${clipId})` });
      const halo = svg('circle', { cx: 0, cy, r: LIGHT.r * 2.4, fill: 'url(#tail-hud-glow)' });
      const core = svg('circle', { cx: 0, cy, r: LIGHT.r, fill: COLORS.core, stroke: COLORS.lit, 'stroke-width': 1.6 });
      group.append(halo, off, fill, core);
      picture.append(group);
      this.lights.push({ glow: halo, core, off, fill });
    });
    this.root.append(picture, this.cellRow);
  }

  /** 프레임마다 불러도 바뀔 때만 고친다 */
  show(status: TailStatus): void {
    const key = `${status.lights}|${status.maxLights}|${status.gauge.toFixed(3)}|${status.health?.toFixed(3) ?? '-'}|${status.cells}`;
    if (key === this.shown) return;
    this.shown = key;
    const filling = status.lights < status.maxLights ? status.lights : -1;
    this.lights.forEach((light, k) => {
      const present = k < status.maxLights;
      const lit = present && k < status.lights;
      light.glow.style.display = lit ? '' : 'none';
      light.core.style.display = lit ? '' : 'none';
      light.off.style.display = present && !lit ? '' : 'none';
      const level = k === filling ? Math.max(0, Math.min(1, status.gauge)) : 0;
      const height = LIGHT.r * 2 * level;
      light.fill.setAttribute('height', String(height));
      light.fill.setAttribute('y', String(-LIGHT.rise + 2 + LIGHT.r - height));
      light.fill.style.display = level > 0 ? '' : 'none';
    });
    this.showCells(status);
  }

  private showCells({ health, cells }: TailStatus): void {
    this.cellRow.hidden = health === null || cells <= 0;
    if (health === null || cells <= 0) return;
    while (this.cells.length < cells) {
      const cell = element('span', 'health-cell');
      cell.append(element('span', 'health-cell-fill'));
      this.cells.push(cell);
      this.cellRow.append(cell);
    }
    while (this.cells.length > cells) this.cells.pop()?.remove();
    // 길의 체력은 칸 하나가 한 번 맞는 양이다. 싸움의 체력은 같은 칸 수로 나눠, 깎인 칸은 남은 만큼만 찬다
    const filled = health * cells;
    this.cells.forEach((cell, i) => {
      const part = Math.max(0, Math.min(1, filled - i));
      (cell.firstElementChild as HTMLElement).style.height = `${Math.round(part * 1000) / 10}%`;
      cell.classList.toggle('empty', part <= 0);
    });
  }
}
