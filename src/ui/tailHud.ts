import backUrl from '../assets/hud/tail-back.png';
import frameUrl from '../assets/hud/tail-frame.png';
import gaugeUrl from '../assets/hud/tail-gauge.png';
import vineUrl from '../assets/hud/vine-deco.png';
import spineLit1Url from '../assets/hud/spine-lit-1.png';
import spineLit2Url from '../assets/hud/spine-lit-2.png';
import spineLit3Url from '../assets/hud/spine-lit-3.png';
import tailWindowUrl from '../assets/hud/tail-window.png';
import { element } from './dom';

/** 왼쪽 위에 띄울 것(PLAN 6.2, 6.3). 숫자는 띄우지 않는다. */
export interface TailStatus {
  /** 켜진 꼬리 불빛 수와 꼬리 가시 수 */
  lights: number;
  maxLights: number;
  /** 꼬리 게이지(0~1). 꼬리 칸이 꼬리 밑동(왼쪽 고리)부터 끝 쪽으로 이만큼 영혼 빛으로 차오른다. 가득 차고 켜진 불빛이 있으면 다음 회귀를 쓸 수 있다. */
  gauge: number;
  /** 남은 체력 비율(0~1). 체력이 없으면(길의 체력을 끈 채 길에 있으면) null이고 칸을 숨긴다. */
  health: number | null;
  /** 길의 체력(road.health). 0 이하면 체력 막대를 숨긴다. */
  cells: number;
  /**
   * 자르고 나서 지난 시간(초)과 화면이 다 깜깜해지는 때(Simulation.tailCut). 자른 뒤 회귀하기 전이 아니면 null이다.
   * lights는 이미 하나 꺼진 수라서, 깜깜해지기 전에는 하나 더 켜 보이다가 깜깜해진 뒤 꺼진다(10절 3단계).
   */
  cut?: { seconds: number; darkAt: number } | null;
  /** 불빛을 쓸 때 꼬리 게이지도 비는지. 끄면 자르는 동안에도 게이지는 그대로 보인다(cut.needGauge) */
  drains?: boolean;
  /** 고르고 있는 잔상으로 돌아갔을 때의 체력 비율(sim/recall.ts). 막대의 빈 칸에 옅게 미리 찬다 */
  preview?: number | null;
}

/**
 * 연출 담당이 그린 틀(2026-12-15, src/assets/hud/tail-frame.png, 원본 1994×789px)에서 잰 자리. 원본 픽셀을 틀의 폭과 높이에 대한 비율로 쓴다.
 * 꼬리 칸은 왼쪽 고리 안(162px)부터 오른쪽으로 말려 올라간 끝(1828px)까지, 체력 칸은 567~1798px, 576~667px이다.
 * 가시 셋은 몸 쪽(왼쪽 고리 쪽)부터이고, 불빛이 켜지면 연출 담당이 그린 빛나는 가시 그림(spine-lit-*.png)이 틀의 가시를 덮는다.
 * 빛나는 가시 그림은 틀의 가시 테두리에 맞춰 잘라 키웠고, 아래 자리(원본 px)에 놓는다.
 */
const SOURCE = { width: 1994, height: 789 };
const TAIL_SPAN = { from: 162, to: 1828, top: 247, bottom: 488 };
const HP_WINDOW = { left: 567, right: 1798, top: 576, bottom: 667 };
const SPINES: readonly { url: string; x: number; y: number; w: number; h: number }[] = [
  { url: spineLit1Url, x: 380, y: 95, w: 316, h: 178 },
  { url: spineLit2Url, x: 778, y: 99, w: 340, h: 170 },
  { url: spineLit3Url, x: 1217, y: 113, w: 333, h: 163 },
];

/**
 * 틀을 화면에 띄우는 폭과 높이(게임 px, 높이 720인 화면에서 잰 크기). 화면에는 --hud-scale을 곱해 놓아 창과 함께 커진다(ui/viewFit.ts의 hudScale).
 * 2026-12-15에 연출 담당이 가로를 10% 늘린 비율은 그대로다. 크기는 고정 247×89px이던 것을 2026-12-16에 키웠다(사용자 결정).
 * 1440×675 창에서 321×115px(예전의 1.3배), 1920×1080에서 513×185px이다
 */
export const FRAME_WIDTH = 342;
export const FRAME_HEIGHT = Math.round((FRAME_WIDTH / 1.1) * (SOURCE.height / SOURCE.width));

/** 꼬리 칸의 네모(원본 px, tail-window.png의 불투명한 범위). 꼬리 게이지 그림을 여기에 맞춰 늘린다 */
const GAUGE_BOX = { left: 152, top: 241, right: 1839, bottom: 499 };

/**
 * 덩굴 장식의 자리와 폭(원본 px, 틀의 왼쪽 위에서 잰다). 그림을 위아래로 뒤집어 HP 칸 아래에 가로로 둔다
 * (2026-12-15 밤 연출 담당). rotate(도)는 왼쪽 끝을 축으로 돌리는 각도다. 눈으로 맞춘 자리값이다
 */
const VINE = { x: 680, y: 640, width: 1000, rotate: 0 };

/**
 * 색. 꼬리 칸은 영혼 빛으로 흰색이 차오르고(색은 style.css의 .tail-soul), 차오른 끝에는 밝은 띠가 있다. 빈 꼬리 칸의 바탕은 연출 담당이 그린
 * 바탕 그림(tail-back.png, 틀과 같은 크기)이다. 체력은 밝은 빨강이고 빈 체력 칸은 검정에 가깝다(2026-12-16). 채도가 낮은 와인색(#8f4753, #733440)에
 * 바탕 그림의 갈색이던 때는 찬 곳과 빈 곳의 명암비가 1.5:1과 1.1:1이라 얼마나 남았는지 읽히지 않았다. 지금은 6.8:1과 4.1:1이다.
 * 영혼 빛은 맞은 자리에서 나와 토리에 닿고(view/soulView.ts), 닿을 때 게이지가 오른다(sim/souls.ts).
 */
const COLORS = {
  front: 'linear-gradient(90deg, rgb(234 250 255 / 0%) 0%, #eafaff 45%, rgb(127 214 255 / 0%) 100%)',
  hp: 'linear-gradient(#ec7482 0 35%, #cc4154 35% 100%)',
  hpEmpty: '#120e0c',
  hpLost: '#fff3e2',
  hpPreview: 'linear-gradient(#bff3ff 0 35%, #5fc9e6 35% 100%)',
};

/** 게이지가 보이는 값을 따라가는 빠르기(1/초)와, 빛을 흡수했을 때 차오른 끝이 밝게 번쩍이는 시간(초) */
const EASE = { rate: 9, gulpSeconds: 0.35 };
/** 차오른 끝의 밝은 띠 폭(원본 px) */
const FRONT_WIDTH = 60;

/** 자를 때 깜깜해진 뒤의 시간표(초). 그림이 떨고 커지며, 그 사이에 불빛 하나가 번쩍이고 꺼진다. 불빛이 꺼지면 backAt부터 원래 크기로 돌아온다 */
const BREAK = { shakeSeconds: 0.5, offAt: 0.35, fadeSeconds: 0.35, zoomSeconds: 0.2, zoom: 1.35, backAt: 0.8, backSeconds: 0.4 };

/**
 * 자를 때 그림을 키우는 배율. since는 깜깜해진 뒤 지난 시간(초)이고, 자르는 중이 아니면 null이다.
 * 한 번 커졌다가 아직 깜깜할 때 원래 크기로 돌아온다. 눈을 깜빡이며 깨는 동안에는 늘 1이라 그림이 눈꺼풀을 따라 울렁이지 않는다(known-issues 149번).
 */
export function cutZoom(since: number | null): number {
  if (since === null || since <= 0) return 1;
  const grown = Math.min(1, since / BREAK.zoomSeconds);
  const back = Math.max(0, Math.min(1, (since - BREAK.backAt) / BREAK.backSeconds));
  const p = Math.min(grown, 1 - back);
  return 1 + (BREAK.zoom - 1) * p * p * (3 - 2 * p);
}

const pct = (value: number, whole: number): string => `${(value / whole) * 100}%`;

/**
 * 왼쪽 위의 꼬리 칸과 체력 칸(PLAN 6.2, 6.3). 2026-12-15에 연출 담당이 그린 틀로 바꿨다.
 * 겹의 순서는 아래부터 바탕 그림, 영혼(꼬리, 흰색)과 체력(빨강), 칸이 뚫린 틀 그림, 빛나는 가시다. 틀의 칸 자리만 뚫려 있어서 그 안에만 보인다.
 * 불빛(빛나는 가시)은 남은 목숨이고 다시 켜지지 않는다. 꼬리 칸은 하나의 그릇이라, 회귀하면 비고 영혼 빛을 모으면 왼쪽 고리부터 끝 쪽으로 차오른다.
 * 가득 차고 켜진 불빛이 있으면 꼬리 칸이 맥박처럼 빛나 다음 회귀를 쓸 수 있다는 것을 보인다(CSS의 .ready). 차는 규칙은 개발 담당이 정한 그대로다(PLAN 6.2).
 */
export class TailHud {
  readonly root = element('div', 'tail-hud');
  private readonly frame = element('div', 'tail-frame');
  private readonly soulFill = element('div', 'tail-soul');
  private readonly front = element('div', '');
  private readonly bar = element('div', 'health-bar');
  private readonly barPreview = element('span', 'health-bar-preview');
  private readonly barLost = element('span', 'health-bar-lost');
  private readonly barFill = element('span', 'health-bar-fill');
  private readonly lights: HTMLImageElement[] = [];
  private shown = '';
  /** 지금 보이는 게이지. 실제 값을 부드럽게 따라간다. */
  private level = -1;
  private target = 0;
  private lastTime: number | null = null;
  /** 빛을 흡수한 뒤 지난 시간(초) */
  private gulp = Infinity;

  constructor() {
    this.root.setAttribute('aria-hidden', 'true');
    Object.assign(this.frame.style, { width: `calc(var(--hud-scale, 1) * ${FRAME_WIDTH}px)`, height: `calc(var(--hud-scale, 1) * ${FRAME_HEIGHT}px)` });
    const layer = (node: HTMLElement, mask: string | null): HTMLElement => {
      Object.assign(node.style, { position: 'absolute', inset: '0' });
      if (mask) {
        node.style.maskImage = `url(${mask})`;
        node.style.maskSize = '100% 100%';
        node.style.webkitMaskImage = `url(${mask})`;
        node.style.webkitMaskSize = '100% 100%';
      }
      return node;
    };
    // 1. 바탕 그림(빈 칸의 갈색 바탕까지 그려져 있다)
    const back = element('img', 'tail-frame-art');
    back.src = backUrl;
    back.alt = '';
    layer(back, null);
    Object.assign(back.style, { width: '100%', height: '100%' });
    // 2. 영혼으로 차는 꼬리 칸. 연출 담당의 꼬리 게이지 그림(2026-12-15 밤)을 꼬리 칸의 네모(GAUGE_BOX)에 맞춰 깔고,
    // 왼쪽 고리부터 오른쪽으로 자른 만큼만 보인다
    layer(this.soulFill, tailWindowUrl);
    Object.assign(this.soulFill.style, {
      backgroundImage: `url(${gaugeUrl})`,
      backgroundSize: `${pct(GAUGE_BOX.right - GAUGE_BOX.left, SOURCE.width)} ${pct(GAUGE_BOX.bottom - GAUGE_BOX.top, SOURCE.height)}`,
      backgroundPosition: `${pct(GAUGE_BOX.left, SOURCE.width - (GAUGE_BOX.right - GAUGE_BOX.left))} ${pct(GAUGE_BOX.top, SOURCE.height - (GAUGE_BOX.bottom - GAUGE_BOX.top))}`,
    });
    // 차오른 끝의 밝은 띠. 꼬리 칸 모양으로 잘려 보인다
    layer(this.front, tailWindowUrl);
    this.front.style.background = COLORS.front;
    this.front.style.backgroundRepeat = 'no-repeat';
    // 2. 체력 칸. 칸 자리에 맞춰 놓고 남은 만큼 왼쪽부터 찬다
    Object.assign(this.bar.style, {
      position: 'absolute',
      left: pct(HP_WINDOW.left - 4, SOURCE.width),
      top: pct(HP_WINDOW.top - 4, SOURCE.height),
      width: pct(HP_WINDOW.right - HP_WINDOW.left + 8, SOURCE.width),
      height: pct(HP_WINDOW.bottom - HP_WINDOW.top + 8, SOURCE.height),
      background: COLORS.hpEmpty,
    });
    this.barFill.style.background = COLORS.hp;
    this.barLost.style.background = COLORS.hpLost;
    this.barPreview.style.background = COLORS.hpPreview;
    this.bar.append(this.barPreview, this.barLost, this.barFill);
    // 3. 틀
    const picture = element('img', 'tail-frame-art');
    picture.src = frameUrl;
    picture.alt = '';
    layer(picture, null);
    Object.assign(picture.style, { width: '100%', height: '100%' });
    // 4. 빛나는 가시. 불빛이 켜진 가시만 보인다
    for (const spine of SPINES) {
      const lit = element('img', 'tail-lit');
      lit.src = spine.url;
      lit.alt = '';
      Object.assign(lit.style, {
        position: 'absolute',
        left: pct(spine.x, SOURCE.width),
        top: pct(spine.y, SOURCE.height),
        width: pct(spine.w, SOURCE.width),
        height: pct(spine.h, SOURCE.height),
        transformOrigin: '50% 70%',
      });
      this.frame.append(lit);
      this.lights.push(lit);
    }
    // 5. 꼬리 게이지 위의 덩굴 장식(연출 담당, 2026-12-15 밤). 틀 위에 얹고 빛나는 가시는 덩굴 위에 온다
    const vine = element('img', 'tail-vine');
    vine.src = vineUrl;
    vine.alt = '';
    Object.assign(vine.style, {
      left: pct(VINE.x, SOURCE.width),
      top: pct(VINE.y, SOURCE.height),
      width: pct(VINE.width, SOURCE.width),
      transformOrigin: '0% 50%',
      transform: `rotate(${VINE.rotate}deg) scaleY(-1)`,
    });
    this.frame.prepend(back, this.soulFill, this.front, this.bar, picture, vine);
    this.root.append(this.frame);
    this.showFill(0, 0);
  }

  /** 프레임마다 불러도 바뀔 때만 고친다 */
  show(status: TailStatus): void {
    const since = status.cut ? status.cut.seconds - status.cut.darkAt : null;
    // 자른 뒤 꺼지는 불빛(이미 꺼진 수의 자리)은 깜깜해진 뒤 offAt까지 켜 있다가 번쩍이며 꺼진다
    const dying = status.cut ? status.lights : -1;
    const fade = since === null || since < BREAK.offAt ? 0 : Math.min(1, (since - BREAK.offAt) / BREAK.fadeSeconds);
    // 꼬리 게이지는 자르는 순간 이미 비었지만, 깜깜해진 뒤 불빛이 꺼질 때 함께 빠져나가는 것을 보여 준다
    const drains = !!status.cut && status.drains !== false;
    const gauge = drains ? 1 - fade : Math.max(0, Math.min(1, status.gauge));
    const level = this.follow(gauge, drains);
    const ready = status.lights > 0 && status.gauge >= 1 - 1e-6 && !status.cut;
    const spent = status.lights <= 0 && !status.cut;
    const gulp = Math.max(0, 1 - this.gulp / EASE.gulpSeconds);
    const key = `${status.lights}|${status.maxLights}|${level.toFixed(3)}|${gulp.toFixed(2)}|${ready}|${status.health?.toFixed(3) ?? '-'}|${status.cells}|${since?.toFixed(3) ?? '-'}|${status.preview?.toFixed(3) ?? '-'}`;
    if (key === this.shown) return;
    this.shown = key;
    this.showBreak(since);
    this.root.classList.toggle('ready', ready);
    this.root.classList.toggle('spent', spent);
    this.showFill(level, gulp);
    this.lights.forEach((light, k) => {
      const present = k < status.maxLights;
      const going = k === dying && fade < 1;
      const lit = present && (k < status.lights || going);
      light.style.display = lit ? '' : 'none';
      // 꺼지는 가시는 한 번 크게 번쩍이며 옅어진다
      light.style.opacity = going ? String(1 - fade) : '';
      light.style.transform = going ? `scale(${(1 + 0.35 * Math.sin(Math.PI * Math.min(1, fade * 1.5))).toFixed(3)})` : '';
      light.style.filter = going ? `brightness(${(1.4 + 1.5 * (1 - fade)).toFixed(2)}) saturate(1.8) drop-shadow(0 0 8px #3dffd0)` : '';
      light.style.animation = going ? 'none' : '';
    });
    this.showBar(status);
  }

  /**
   * 보이는 게이지가 실제 값을 따라가게 한다. 오를 때는 빛이 스며들듯 부드럽게 오르고, 그때마다 차오른 끝이 잠깐 밝아진다.
   * 자르는 동안(instant)과 처음, 줄어들 때는 바로 맞춘다.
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

  /** 꼬리 칸을 왼쪽 고리부터 level(0~1)만큼 채운다. 차오른 끝에는 밝은 띠를 두고, 방금 흡수했으면(gulp) 더 밝힌다. */
  private showFill(level: number, gulp: number): void {
    const left = TAIL_SPAN.from - 6;
    const edge = TAIL_SPAN.from + (TAIL_SPAN.to - TAIL_SPAN.from) * level;
    const right = level >= 1 ? 0 : Math.max(0, ((SOURCE.width - edge) / SOURCE.width) * 100);
    this.soulFill.style.clipPath = level <= 0 ? 'inset(0 100% 0 0)' : `inset(0 ${right}% 0 ${(left / SOURCE.width) * 100}%)`;
    this.front.style.display = level > 0.001 && level < 0.999 ? '' : 'none';
    this.front.style.backgroundSize = `${pct(FRONT_WIDTH, SOURCE.width)} 100%`;
    this.front.style.backgroundPosition = `${(((edge - FRONT_WIDTH / 2) / (SOURCE.width - FRONT_WIDTH)) * 100).toFixed(2)}% 0`;
    this.front.style.opacity = String(0.55 + 0.45 * gulp);
  }

  /**
   * 자를 때의 그림. since는 깜깜해진 뒤 지난 시간(초)이고, 자른 뒤가 아니면 null이다.
   * 깜깜해지면 그림이 커지며 떨고, 눈을 뜨기 전에 원래 크기로 돌아온다(cutZoom).
   */
  private showBreak(since: number | null): void {
    const shake = since !== null && since >= 0 && since < BREAK.shakeSeconds ? Math.sin(since * 90) * 2 : 0;
    const scale = cutZoom(since);
    this.frame.style.transform = scale > 1.0001 || shake ? `translateX(${shake.toFixed(2)}px) scale(${scale.toFixed(4)})` : '';
  }

  /**
   * 체력 막대. 가득 찬 상태에서 남은 비율만큼 빨강으로 찬다. 길과 싸움 모두 같은 막대다. 방금 깎인 만큼은 밝게 0.8초 남았다가 줄어든다(CSS의 transition).
   */
  private showBar({ health, cells, preview }: TailStatus): void {
    const ahead = preview ?? null;
    this.barPreview.style.width = ahead === null ? '0' : `${Math.round(Math.max(0, Math.min(1, ahead)) * 1000) / 10}%`;
    this.bar.classList.toggle('previewing', ahead !== null);
    this.bar.hidden = health === null || cells <= 0;
    if (health === null || cells <= 0) return;
    const width = `${Math.round(Math.max(0, Math.min(1, health)) * 1000) / 10}%`;
    this.barFill.style.width = width;
    this.barLost.style.width = width;
  }
}
