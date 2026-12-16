import Phaser from 'phaser';
import { toPx } from '../physics/world';
import type { Opponent } from '../sim/opponent';
import { FigureMarks, flushTint } from './figureMarks';
import type { FigureTint } from './figureMarks';
import { drawOpenStars, openingLeft } from './openingMark';

/**
 * 첫 전투 상대(#8, 중간보스)의 그림(2026-12-16 연출 담당). 서 있는 그림 한 장과 GIF로 받은 움직임 다섯 벌이다.
 * 뛰기(run), 입을 벌려 소리치기(shout, 세 번 베기), 대시(dash, 돌진), 뛰어올라 내려찍기(jump, 내려찍기와 뒤로 뛰기), 입에서 나가는 에너지파(wave)다.
 * GIF의 장은 머리 크기가 서 있는 그림과 같게 줄이고 움직임마다 같은 네모로 잘랐다. 장마다의 기준점(anchors)은 땅에 선 장이면 몸 가운데의 발밑,
 * 공중의 장(air)이면 몸 가운데다. 모두 1m가 MID_BOSS_PX_PER_M px이고, 그림은 왼쪽을 본다.
 */
const stillUrl = Object.values(
  import.meta.glob<string>('../assets/midboss/still.png', { eager: true, query: '?url&no-inline', import: 'default' }),
)[0];
const FILES = import.meta.glob<string>('../assets/midboss/*-*.png', { eager: true, query: '?url&no-inline', import: 'default' });

type AnimName = 'run' | 'shout' | 'dash' | 'jump' | 'wave';

interface Anim {
  /** 장마다 그림의 크기(px)와 기준점(px). air인 장은 기준점이 몸 가운데다 */
  width: number;
  height: number;
  anchors: readonly (readonly [number, number])[];
  air?: readonly number[];
}

/** GIF에서 잰 크기와 기준점(그림 px, 2026-12-16) */
const ANIMS: Record<AnimName, Anim> = {
  run: { width: 410, height: 228, anchors: Array.from({ length: 6 }, () => [207, 222] as const) },
  shout: { width: 401, height: 262, anchors: Array.from({ length: 6 }, () => [203.3, 259.1] as const) },
  dash: {
    width: 421,
    height: 221,
    anchors: [
      [210.4, 217.5],
      [214, 217.5],
      [210.4, 217.5],
      [212.8, 217.5],
      [210.4, 217.5],
      [209.2, 217.5],
    ],
  },
  jump: {
    width: 396,
    height: 607,
    anchors: [
      [203.3, 568.2],
      [209.8, 303.7],
      [208.6, 212.2],
      [195.5, 260.3],
      [197.9, 568.2],
      [200.3, 568.2],
    ],
    air: [1, 2, 3],
  },
  wave: { width: 569, height: 378, anchors: Array.from({ length: 6 }, () => [326.2, 198] as const) },
};
/** 소리치는 그림에서 입의 자리(px). 에너지파가 여기서 모인다 */
const MOUTH = [26.2, 101] as const;

const STILL_KEY = 'midboss-still';
const keyOf = (name: AnimName, i: number): string => `midboss-${name}-${i + 1}`;
const urlOf = (name: AnimName, i: number): string | undefined => FILES[`../assets/midboss/${name}-${String(i + 1).padStart(2, '0')}.png`];

/** 그림의 해상도. 서 있는 그림의 키가 1.3m(260px)다 */
const MID_BOSS_PX_PER_M = 200;
const STILL = { centerX: 224, feet: 260, width: 490, height: 260 };
/** 한 장의 시간(초, GIF와 같다) */
const SECONDS = { run: 0.07, shout: 0.12, dash: 0.08, jump: 0.11, wave: 0.11 };
/** 이보다 빠르게 움직이면(m/s) 뛰는 그림을 띄운다 */
const MOVING_SPEED = 0.3;
/** 공중의 장에서 몸 가운데가 판정 상자의 밑변보다 높은 거리(m) */
const AIR_CENTER = 0.45;
/** 에너지파가 쏘아진 뒤 앞으로 나아가는 거리(m). 짧게 휙 나갔다 사라진다 */
const WAVE_TRAVEL = 1.2;
/** 빈틈 동안 별이 도는 머리의 자리(m). 몸 가운데에서 앞으로, 발밑에서 위로 잰다. 빈틈에는 거의 서 있는 그림이라 그 머리에 맞췄다(2026-12-16 측정) */
const HEAD = { ahead: 0.57, top: 1.12 };
/** 포효(2페이즈로 들어갈 때)에 입을 다 벌릴 때까지와 다물기 시작할 때(초) */
const ROAR = { open: 0.1, close: 0.72 };

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts) */
export function queueMidBossArt(scene: Phaser.Scene): void {
  if (stillUrl && !scene.textures.exists(STILL_KEY)) scene.load.image(STILL_KEY, stillUrl);
  for (const name of Object.keys(ANIMS) as AnimName[]) {
    ANIMS[name].anchors.forEach((_, i) => {
      const url = urlOf(name, i);
      if (url && !scene.textures.exists(keyOf(name, i))) scene.load.image(keyOf(name, i), url);
    });
  }
}

/** 판정 상자에 맞춰 중간보스 그림을 놓는다. 공격마다 그 움직임을 고른다 */
export class MidBossFigure {
  private readonly image: Phaser.GameObjects.Image;
  private readonly wave: Phaser.GameObjects.Image;
  private readonly marks: FigureMarks;
  private time = 0;
  /** 지난 프레임의 단계, 세 번 베기의 쏘기가 시작된 때, 공격 뒤 빈틈이 시작된 때(이 그림의 시간, 초) */
  private lastPhase = '';
  private shotAt: number | null = null;
  private recoverAt = 0;

  constructor(scene: Phaser.Scene, depth: number) {
    this.image = scene.add.image(0, 0, STILL_KEY).setDepth(depth).setVisible(false);
    this.wave = scene.add.image(0, 0, STILL_KEY).setDepth(depth + 0.2).setVisible(false);
    this.marks = new FigureMarks(scene, STILL_KEY, depth);
  }

  static ready(scene: Phaser.Scene): boolean {
    if (!scene.textures.exists(STILL_KEY)) return false;
    return (Object.keys(ANIMS) as AnimName[]).every((name) => ANIMS[name].anchors.every((_, i) => scene.textures.exists(keyOf(name, i))));
  }

  /**
   * center는 판정 상자의 가운데(m), speed는 옆으로 움직이는 빠르기(m/s)다. tint가 있으면 그 색을 더하거나(add, 맞은 순간) 곱한다(불, 독).
   * 쓰러졌으면 흐려진다(alpha). cover는 다른 상대와 같은 뜻으로 몸에 덮는 색(예고의 주황, 막힌 타의 회색, 빈틈의 흐린 색)이고,
   * 빈틈 동안에는 둘레에 하얀 테를 두르고 front에 머리 위의 별을 그린다(view/openingMark.ts). 2페이즈에는 몸이 붉어진다
   */
  draw(
    foe: Opponent,
    center: { x: number; y: number },
    speed: number,
    dt: number,
    tint: { color: number; add: boolean } | null,
    alpha: number,
    cover: FigureTint | null,
    front: Phaser.GameObjects.Graphics,
  ): void {
    this.time += dt;
    const group = foe.attack?.group ?? '';
    const { phase } = foe;
    if (phase !== this.lastPhase) {
      if (phase === 'attack' && group === 'foe1Shove') this.shotAt = this.time;
      if (phase === 'recover') this.recoverAt = this.time;
      this.lastPhase = phase;
    }
    const pick = this.pick(foe, group, speed);
    const scale = toPx(1) / MID_BOSS_PX_PER_M;
    const flip = foe.facing > 0;
    const feetY = center.y + foe.height / 2;
    if (pick === null) {
      const originX = (flip ? STILL.width - STILL.centerX : STILL.centerX) / STILL.width;
      this.image.setTexture(STILL_KEY).setOrigin(originX, STILL.feet / STILL.height).setPosition(toPx(center.x), toPx(feetY));
    } else {
      const anim = ANIMS[pick.name];
      const [ax, ay] = anim.anchors[pick.frame];
      const originX = (flip ? anim.width - ax : ax) / anim.width;
      const air = anim.air?.includes(pick.frame) ?? false;
      this.image
        .setTexture(keyOf(pick.name, pick.frame))
        .setOrigin(originX, ay / anim.height)
        .setPosition(toPx(center.x), toPx(air ? feetY - AIR_CENTER : feetY));
    }
    this.image.setFlipX(flip).setScale(scale).setAlpha(alpha).setVisible(true);
    if (tint) this.image.setTint(tint.color).setTintMode(tint.add ? Phaser.TintModes.ADD : Phaser.TintModes.MULTIPLY);
    else if (foe.enraged && !foe.defeated) this.image.setTint(flushTint(this.time)).setTintMode(Phaser.TintModes.MULTIPLY);
    else this.image.clearTint();
    const left = openingLeft(foe);
    this.marks.update(this.image, cover, left !== null);
    if (left !== null) drawOpenStars(front, { x: toPx(center.x + foe.facing * HEAD.ahead), y: toPx(feetY - HEAD.top) }, this.time, left);
    this.drawWave(foe, group, center, feetY, flip, scale, alpha);
  }

  /** 지금 띄울 움직임과 장. null이면 서 있는 그림이다 */
  private pick(foe: Opponent, group: string, speed: number): { name: AnimName; frame: number } | null {
    if (foe.defeated) return null;
    const { phase, elapsed } = foe;
    const windup = Math.min(1, elapsed / Math.max(foe.windupSeconds, 1e-3));
    const since = this.time - this.recoverAt;
    // 2페이즈로 들어가는 포효. 입을 크게 벌렸다(2번 장) 다문다
    if (phase === 'roar') return { name: 'shout', frame: elapsed < ROAR.open ? 1 : elapsed < ROAR.close ? 2 : 4 };
    if (group === 'foe1Shove') {
      // 입을 벌리며 에너지를 모으고(0~2번 장), 쏘면서 다문다(3~5번 장)
      if (phase === 'windup') return { name: 'shout', frame: Math.min(2, Math.floor(windup * 3)) };
      if (this.shotAt !== null) {
        const frame = 3 + Math.floor((this.time - this.shotAt) / SECONDS.shout);
        if (frame <= 5) return { name: 'shout', frame };
      }
    } else if (group === 'foe1Dash') {
      // 웅크렸다 박차고(0~1번 장), 달리는 동안 납작하게 내달리고(2~3번 장), 멈추며 미끄러진다(4~5번 장)
      if (phase === 'windup') return { name: 'dash', frame: Math.min(1, Math.floor(windup * 2)) };
      if (phase === 'attack') return { name: 'dash', frame: 2 + (Math.floor(this.time / SECONDS.dash) % 2) };
      if (phase === 'recover' && since < SECONDS.dash * 3) return { name: 'dash', frame: since < SECONDS.dash * 1.5 ? 4 : 5 };
    } else if (group === 'foe1Slam' || group === 'foe1Hop') {
      // 움찔하고(0번 장), 뛰어올라 돌고 떨어지고(1~3번 장), 내려찍은 뒤 찡그리며 충격파를 낸다(4~5번 장)
      if (phase === 'windup') return { name: 'jump', frame: 0 };
      const arc = foe.arcProgress;
      if (phase === 'attack') return { name: 'jump', frame: arc === null ? 2 : arc < 0.33 ? 1 : arc < 0.66 ? 2 : 3 };
      if (phase === 'recover' && group === 'foe1Slam' && since < SECONDS.jump * 4) return { name: 'jump', frame: since < SECONDS.jump * 2.5 ? 4 : 5 };
    }
    if (Math.abs(speed) > MOVING_SPEED) return { name: 'run', frame: Math.floor(this.time / SECONDS.run) % ANIMS.run.anchors.length };
    return null;
  }

  /** 세 번 베기의 에너지파. 입을 벌리는 동안 입 앞에 모였다가(0~1번 장), 쏘면 앞으로 휙 나갔다 사라진다(2~5번 장) */
  private drawWave(foe: Opponent, group: string, center: { x: number; y: number }, feetY: number, flip: boolean, scale: number, alpha: number): void {
    let frame = -1;
    let travel = 0;
    if (!foe.defeated && group === 'foe1Shove' && foe.phase === 'windup') {
      frame = foe.elapsed / Math.max(foe.windupSeconds, 1e-3) < 0.5 ? 0 : 1;
    } else if (!foe.defeated && this.shotAt !== null) {
      const t = (this.time - this.shotAt) / SECONDS.wave;
      if (t < 4) {
        frame = 2 + Math.floor(t);
        travel = WAVE_TRAVEL * Math.min(1, t / 4);
      } else this.shotAt = null;
    }
    if (frame < 0) {
      this.wave.setVisible(false);
      return;
    }
    // 입의 자리. 소리치는 그림의 기준점(발밑의 몸 가운데)에서 잰다
    const [ax, ay] = ANIMS.shout.anchors[0];
    const side = flip ? 1 : -1;
    const mouthX = center.x + (side * (ax - MOUTH[0])) / MID_BOSS_PX_PER_M + side * travel;
    const mouthY = feetY - (ay - MOUTH[1]) / MID_BOSS_PX_PER_M;
    const anim = ANIMS.wave;
    const [wx, wy] = anim.anchors[frame];
    this.wave
      .setTexture(keyOf('wave', frame))
      .setFlipX(flip)
      .setOrigin((flip ? anim.width - wx : wx) / anim.width, wy / anim.height)
      .setPosition(toPx(mouthX), toPx(mouthY))
      .setScale(scale)
      .setAlpha(alpha)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(true);
  }

  destroy(): void {
    this.image.destroy();
    this.wave.destroy();
    this.marks.destroy();
  }
}
