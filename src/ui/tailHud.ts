import { element } from './dom';

/** 왼쪽 위에 띄울 것(PLAN 6.2, 6.3). 숫자는 띄우지 않는다. */
export interface TailStatus {
  /** 켜진 꼬리 불빛 수와 꼬리 가시 수 */
  lights: number;
  maxLights: number;
  /** 꼬리 게이지(0~1). 꼬리 몸이 밑동부터 끝 쪽으로 이만큼 영혼 빛으로 차오른다. 가득 차고 켜진 불빛이 있으면 다음 회귀를 쓸 수 있다. */
  gauge: number;
  /** 남은 체력 비율(0~1). 체력이 없으면(길의 체력을 끈 채 길에 있으면) null이고 칸을 숨긴다. */
  health: number | null;
  /** 길의 체력(road.health). 0 이하면 체력 막대를 숨긴다. */
  cells: number;
  /**
   * 자르고 나서 지난 시간(초)과 화면이 다 깜깜해지는 때(Simulation.tailCut). 자른 뒤 회귀하기 전이 아니면 null이다.
   * lights는 이미 하나 꺼진 수라서, 깜깜해지기 전에는 하나 더 켜 보이다가 깜깜해진 뒤 꼬리가 끊기며 꺼진다(10절 3단계).
   */
  cut?: { seconds: number; darkAt: number } | null;
  /** 끊긴 꼬리 끝이 다시 보이는 정도(0~1). 회귀한 뒤 눈을 뜨는 만큼 돌아온다. 평소에는 1이다. */
  regrow?: number;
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
/**
 * 꼬리가 끊기는 금. 위에서 아래로 꼬리를 가로지르는 꺾은선이다. 이 왼쪽이 끊겨 떨어지는 꼬리 끝이고, 가시 셋은 모두 오른쪽에 있다.
 * PIVOT은 끝이 떨어지며 도는 가운데다.
 */
const CRACK = [
  [31, 22],
  [35, 34],
  [29, 42],
  [35, 50],
  [30, 58],
  [33, 70],
] as const;
const PIVOT = { x: 31, y: 50 };
/** 깜깜해진 뒤 끊기는 움직임의 시간표(초). 금이 가며 떨고, 끝이 떨어지고, 그 사이에 불빛 하나가 번쩍이고 꺼진다. 그림을 키워 눈에 띄게 한다. */
const BREAK = { crackAt: 0.15, fallSeconds: 0.7, offAt: 0.35, fadeSeconds: 0.35, zoomSeconds: 0.2, zoom: 1.35 };
/** 끊겨 떨어지는 꼬리 끝이 내려가는 거리와 도는 각(도) */
const FALL = { drop: 46, drift: -6, turn: -40 };

/** 불빛의 반지름과 가시 윗변에서 불빛 가운데까지의 높이 */
const LIGHT = { r: 5.2, rise: 8 };

/**
 * 빈 꼬리(어두운 그릇), 그림의 청록 가시, 켜진 불빛(look.colorSpot, colorSpotCore), 꺼진 불빛(colorSpotOff),
 * 꼬리를 채우는 영혼 빛(view/soulView.ts와 같은 푸른 빛). 경고의 주황(PLAN 5절)과 겹치지 않게 푸른 쪽에 둔다.
 */
const COLORS = {
  empty: '#1d2b2c',
  emptyShade: '#111a1b',
  outline: '#0d1d1f',
  spine: '#2a9c9a',
  lit: '#26c2e0',
  core: '#d8fdfd',
  off: '#24443d',
  soulDeep: '#2f8fd0',
  soul: '#7fd6ff',
  soulCore: '#eafaff',
};
/** 꼬리 게이지가 차오르는 가로 범위(SVG x). 밑동(오른쪽 끝)에서 말린 꼬리 끝(왼쪽 끝)까지다. */
const FILL = { base: 127, tip: 1 };
/** 게이지가 보이는 값을 따라가는 빠르기(1/초)와, 빛을 흡수했을 때 차오른 끝이 밝게 번쩍이는 시간(초) */
const EASE = { rate: 9, gulpSeconds: 0.35 };

function svg<K extends keyof SVGElementTagNameMap>(name: K, attributes: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
}

/**
 * 왼쪽 위의 꼬리 그림과 체력 칸(PLAN 6.2, 6.3). 꼬리 그림은 코드로 그린 SVG이고, 가시 셋의 불빛이 토리의 꼬리 가시와 같은 수만큼 켜진다.
 * 불빛은 남은 목숨이고 다시 켜지지 않는다. 꼬리 몸은 하나의 그릇이라, 회귀하면 비고 영혼 빛을 모으면 밑동부터 끝 쪽으로 푸르게 차오른다.
 * 가득 차고 켜진 불빛이 있으면 꼬리가 맥박처럼 빛나 다음 회귀를 쓸 수 있다는 것을 보인다(CSS의 .ready). 체력은 그 오른쪽의 빨간 막대다
 * (2026-12-15 사용자 결정. 그 전의 크림색 칸은 체력으로 읽히지 않았다).
 * 디자인 담당이 그림을 주면 꼬리 그림을 그 그림으로 바꾼다(PLAN 11절).
 */
export class TailHud {
  readonly root = element('div', 'tail-hud');
  private readonly lights: { glow: SVGCircleElement; core: SVGCircleElement; off: SVGCircleElement }[] = [];
  private readonly bar = element('div', 'health-bar');
  private readonly barLost = element('span', 'health-bar-lost');
  private readonly barFill = element('span', 'health-bar-fill');
  private shown = '';
  private readonly picture: SVGSVGElement;
  /** 끊겨 떨어지는 꼬리 끝 */
  private readonly tip: SVGGElement;
  /** 꼬리 몸과 끝에 하나씩 있는, 영혼 빛으로 찬 부분과 그 앞쪽 끝의 밝은 띠 */
  private readonly fills: { body: SVGRectElement; front: SVGRectElement }[] = [];
  /** 지금 보이는 게이지. 실제 값을 부드럽게 따라간다. */
  private level = -1;
  private target = 0;
  private lastTime: number | null = null;
  /** 빛을 흡수한 뒤 지난 시간(초) */
  private gulp = Infinity;

  constructor() {
    this.root.setAttribute('aria-hidden', 'true');
    const picture = svg('svg', { viewBox: '0 0 128 64', width: 128, height: 64, class: 'tail-picture' });
    const defs = svg('defs', {});
    const glow = svg('radialGradient', { id: 'tail-hud-glow' });
    glow.append(svg('stop', { offset: '0%', 'stop-color': COLORS.lit, 'stop-opacity': 0.75 }), svg('stop', { offset: '100%', 'stop-color': COLORS.lit, 'stop-opacity': 0 }));
    defs.append(glow);
    picture.append(defs);
    // 꼬리는 금을 따라 둘로 잘라 그린다. 평소에는 하나로 보이고, 자를 때 왼쪽의 끝만 떨어진다
    const crack = CRACK.map(([x, y]) => `${x} ${y}`);
    const bodyClip = svg('clipPath', { id: 'tail-hud-body' });
    bodyClip.append(svg('polygon', { points: [...crack, '140 70', '140 -10', `${CRACK[0][0]} -10`].join(' ') }));
    const tipClip = svg('clipPath', { id: 'tail-hud-tip' });
    tipClip.append(svg('polygon', { points: [...crack, '-10 70', '-10 -10', `${CRACK[0][0]} -10`].join(' ') }));
    defs.append(bodyClip, tipClip);
    // 영혼 빛의 색. 위가 밝고 아래가 짙다
    const soulFill = svg('linearGradient', { id: 'tail-hud-soul', x1: 0, y1: 0, x2: 0, y2: 1 });
    soulFill.append(
      svg('stop', { offset: '0%', 'stop-color': COLORS.soul }),
      svg('stop', { offset: '100%', 'stop-color': COLORS.soulDeep }),
    );
    const frontFill = svg('linearGradient', { id: 'tail-hud-front', x1: 0, y1: 0, x2: 1, y2: 0 });
    frontFill.append(
      svg('stop', { offset: '0%', 'stop-color': COLORS.soulCore, 'stop-opacity': 0 }),
      svg('stop', { offset: '45%', 'stop-color': COLORS.soulCore, 'stop-opacity': 1 }),
      svg('stop', { offset: '100%', 'stop-color': COLORS.soul, 'stop-opacity': 0 }),
    );
    const vessel = svg('clipPath', { id: 'tail-hud-vessel' });
    vessel.append(svg('path', { d: TAIL_PATH }));
    defs.append(soulFill, frontFill, vessel);
    // 꼬리는 빈 그릇이다. 영혼 빛이 밑동부터 끝 쪽으로 차오르고, 윤곽선은 그 위에 그린다
    const tailParts = (): SVGElement[] => {
      const filled = svg('g', { 'clip-path': 'url(#tail-hud-vessel)' });
      const body = svg('rect', { x: FILL.base, y: 0, width: 0, height: 64, fill: 'url(#tail-hud-soul)' });
      const front = svg('rect', { x: FILL.base, y: 0, width: 8, height: 64, fill: 'url(#tail-hud-front)' });
      filled.append(body, front);
      this.fills.push({ body, front });
      return [
        svg('path', { d: TAIL_PATH, fill: COLORS.empty }),
        // 빈 꼬리 아랫변의 그늘
        svg('path', { d: 'M126 49 C 100 55, 76 57, 52 55 C 30 54, 14 42, 9 24 C 8 40, 24 58, 52 60 C 76 62, 100 60, 126 55 Z', fill: COLORS.emptyShade, opacity: 0.8 }),
        filled,
        svg('path', { d: TAIL_PATH, fill: 'none', stroke: COLORS.outline, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }),
      ];
    };
    const body = svg('g', { 'clip-path': 'url(#tail-hud-body)' });
    body.append(...tailParts());
    const tipInner = svg('g', { 'clip-path': 'url(#tail-hud-tip)' });
    tipInner.append(...tailParts());
    this.tip = svg('g', {});
    this.tip.append(tipInner);
    picture.append(this.tip, body);
    this.picture = picture;
    SPINES.forEach((spine) => {
      const group = svg('g', { transform: `translate(${spine.x} ${spine.y}) rotate(${spine.tilt})` });
      group.append(svg('path', { d: 'M-9 1 L0 -17 L9 1 Z', fill: COLORS.spine, stroke: COLORS.outline, 'stroke-width': 1.8, 'stroke-linejoin': 'round' }));
      const cy = -LIGHT.rise + 2;
      const off = svg('circle', { cx: 0, cy, r: LIGHT.r, fill: COLORS.off, stroke: COLORS.outline, 'stroke-width': 1 });
      const halo = svg('circle', { cx: 0, cy, r: LIGHT.r * 2.4, fill: 'url(#tail-hud-glow)' });
      const core = svg('circle', { cx: 0, cy, r: LIGHT.r, fill: COLORS.core, stroke: COLORS.lit, 'stroke-width': 1.6 });
      group.append(halo, off, core);
      picture.append(group);
      this.lights.push({ glow: halo, core, off });
    });
    this.bar.append(this.barLost, this.barFill);
    this.root.append(picture, this.bar);
  }

  /** 프레임마다 불러도 바뀔 때만 고친다 */
  show(status: TailStatus): void {
    const since = status.cut ? status.cut.seconds - status.cut.darkAt : null;
    const regrow = status.regrow ?? 1;
    // 자른 뒤 꺼지는 불빛(이미 꺼진 수의 자리)은 깜깜해진 뒤 offAt까지 켜 있다가 번쩍이며 꺼진다
    const dying = status.cut ? status.lights : -1;
    const fade = since === null || since < BREAK.offAt ? 0 : Math.min(1, (since - BREAK.offAt) / BREAK.fadeSeconds);
    // 꼬리 게이지는 자르는 순간 이미 비었지만, 깜깜해진 뒤 불빛이 꺼질 때 함께 빠져나가는 것을 보여 준다
    const gauge = status.cut ? 1 - fade : Math.max(0, Math.min(1, status.gauge));
    const level = this.follow(gauge, !!status.cut);
    const ready = status.lights > 0 && status.gauge >= 1 - 1e-6 && !status.cut;
    const spent = status.lights <= 0 && !status.cut;
    const gulp = Math.max(0, 1 - this.gulp / EASE.gulpSeconds);
    const key = `${status.lights}|${status.maxLights}|${level.toFixed(3)}|${gulp.toFixed(2)}|${ready}|${status.health?.toFixed(3) ?? '-'}|${status.cells}|${since?.toFixed(3) ?? '-'}|${regrow.toFixed(3)}`;
    if (key === this.shown) return;
    this.shown = key;
    this.showBreak(since, regrow);
    this.root.classList.toggle('ready', ready);
    this.root.classList.toggle('spent', spent);
    this.showFill(level, gulp);
    this.lights.forEach((light, k) => {
      const present = k < status.maxLights;
      const going = k === dying && fade < 1;
      const lit = present && (k < status.lights || going);
      light.glow.style.display = lit ? '' : 'none';
      light.core.style.display = lit ? '' : 'none';
      light.off.style.display = present && (!lit || going) ? '' : 'none';
      // 꺼지는 불빛은 한 번 크게 번지며 옅어진다
      light.glow.style.opacity = going ? String(1 - fade) : '';
      light.core.style.opacity = going ? String(1 - fade) : '';
      light.glow.setAttribute('r', String(LIGHT.r * 2.4 * (going ? 1 + 1.2 * Math.sin(Math.PI * Math.min(1, fade * 1.5)) : 1)));
    });
    this.showBar(status);
  }

  /**
   * 보이는 게이지가 실제 값을 따라가게 한다. 오를 때는 빛이 스며들듯 부드럽게 오르고, 그때마다 차오른 끝이 잠깐 밝아진다.
   * 자르는 동안(instant)과 처음에는 바로 맞춘다.
   */
  private follow(target: number, instant: boolean): number {
    const now = typeof performance === 'undefined' ? 0 : performance.now() / 1000;
    const dt = this.lastTime === null ? 0 : Math.min(0.1, Math.max(0, now - this.lastTime));
    this.lastTime = now;
    this.gulp += dt;
    if (target > this.target + 1e-6 && this.level >= 0) this.gulp = 0;
    this.target = target;
    if (this.level < 0 || instant || target < this.level) this.level = target;
    else this.level += (target - this.level) * (1 - Math.exp(-EASE.rate * dt));
    if (Math.abs(target - this.level) < 0.002) this.level = target;
    return this.level;
  }

  /** 꼬리 몸을 밑동부터 level만큼 영혼 빛으로 채운다. 차오른 끝에는 밝은 띠를 두고, 방금 흡수했으면(gulp) 더 밝힌다. */
  private showFill(level: number, gulp: number): void {
    const front = FILL.base - (FILL.base - FILL.tip) * level;
    for (const fill of this.fills) {
      fill.body.setAttribute('x', front.toFixed(2));
      fill.body.setAttribute('width', (FILL.base + 2 - front).toFixed(2));
      fill.front.setAttribute('x', (front - 4).toFixed(2));
      fill.front.style.display = level > 0.001 && level < 0.999 ? '' : 'none';
      fill.front.style.opacity = String(0.55 + 0.45 * gulp);
    }
  }

  /**
   * 꼬리 끝이 끊겨 떨어지는 모습. since는 깜깜해진 뒤 지난 시간(초)이고, 자른 뒤가 아니면 null이다.
   * 금이 가면 떨다가 끝이 아래로 돌며 떨어져 사라지고, 회귀한 뒤 눈을 뜨는 만큼(regrow) 제자리에 다시 보인다.
   * 그동안 그림을 키워 깜깜한 화면에서 눈에 띄게 한다.
   */
  private showBreak(since: number | null, regrow: number): void {
    let transform = '';
    let opacity = 1;
    let zoom = 0;
    if (since !== null && since >= 0) {
      zoom = Math.min(1, since / BREAK.zoomSeconds);
      if (since < BREAK.crackAt) {
        transform = `translate(${(Math.sin(since * 90) * 1.2).toFixed(2)} 0)`;
      } else {
        const p = Math.min(1, (since - BREAK.crackAt) / BREAK.fallSeconds);
        const { x, y } = PIVOT;
        transform = `translate(${(FALL.drift * p).toFixed(2)} ${(FALL.drop * p * p).toFixed(2)}) rotate(${(FALL.turn * p).toFixed(2)} ${x} ${y})`;
        opacity = 1 - p;
      }
    } else if (since === null && regrow < 1) {
      // 회귀한 뒤 눈을 뜨는 동안. 끝이 제자리에 다시 보이고, 키운 그림이 원래 크기로 돌아온다
      opacity = regrow;
      zoom = 1 - regrow;
    }
    this.tip.setAttribute('transform', transform);
    this.tip.style.opacity = opacity >= 1 ? '' : String(Math.max(0, opacity));
    const scale = 1 + (BREAK.zoom - 1) * zoom * zoom * (3 - 2 * zoom);
    this.picture.style.transform = scale > 1.0001 ? `scale(${scale.toFixed(4)})` : '';
  }

  /**
   * 체력 막대. 남은 비율만큼 빨갛게 찬다. 길과 싸움 모두 같은 막대다. 방금 깎인 만큼은 밝게 잠깐 남았다가 줄어든다(CSS의 transition).
   */
  private showBar({ health, cells }: TailStatus): void {
    this.bar.hidden = health === null || cells <= 0;
    if (health === null || cells <= 0) return;
    const width = `${Math.round(Math.max(0, Math.min(1, health)) * 1000) / 10}%`;
    this.barFill.style.width = width;
    this.barLost.style.width = width;
  }
}
