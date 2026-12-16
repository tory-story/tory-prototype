import { BUSH_SHAPES } from '../config/caterpillars';
import type { BushShape } from '../config/caterpillars';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import type { BushData, Point } from '../rooms/rooms';
import type { Tori } from '../tori/body';
import { boxOverlaps } from './opponent';
import type { Box } from './opponent';
import { seededRandom } from './random';
import { boxesOverlap } from './strike';

/**
 * 첫 전투의 천장 덤불과 애벌레(2026-12-16 연출 담당의 설계 문서). 값은 모두 config/caterpillars.ts에 있다.
 *
 * - 싸움이 시작되면 덤불이 천장에서 자라 내려온다. 다 자란 뒤에야 불이 붙는다.
 * - 덤불마다 애벌레 한 마리가 얼굴을 내밀었다 숨는다. 내민 애벌레의 일부는 덤불이 흔들린 뒤 떨어진다.
 * - 첫 전투 상대가 내려앉으면 덤불이 모두 세 번 흔들리고, 그때 얼굴을 내밀고 있던 애벌레가 떨어진다.
 * - 떨어진 애벌레는 토리 쪽으로 기어오다 닿으면 눈, 다리, 몸 가운데 한 곳에 붙는다. 한 번에 한 마리만 붙는다.
 *   어디에 붙든 독이 체력을 조금 깎고, 눈이면 앞을 가리고 다리면 느려진다. 대시를 시작하면 바로 떨어진다.
 * - 불은 기어오는 애벌레를 닿는 대로 태우고 덤불에도 붙는다. 다 탄 덤불에서는 더 떨어지지 않는다. 독니는 한 번에 한 마리를 없앤다.
 *   꼬리와 표창은 듣지 않는다.
 *
 * 움직임은 정해 둔 빠르기로 옮기고 물리로 굴리지 않는다.
 */

/** 토리에게 붙는 자리 */
export type ClingSite = 'eyes' | 'legs' | 'body';

export type CaterpillarSignal =
  | 'bush-rustle'
  | 'bush-burn'
  | 'caterpillar-land'
  | 'caterpillar-cling'
  | 'caterpillar-poison'
  | 'caterpillar-off'
  | 'caterpillar-burn'
  | 'caterpillar-bitten';

/** 사라지는 모습과 그 시간(초). 이 동안은 그림만 남고 토리에게 붙지 않는다 */
const ENDINGS = { burnt: 1.1, bitten: 0.35, shaken: 0.6, left: 0.5 } as const;
export type CaterpillarEnding = keyof typeof ENDINGS;
export type CaterpillarPhase = 'falling' | 'landing' | 'crawling' | 'clinging' | CaterpillarEnding;

/** 매달린 애벌레의 머리 끝이 얼굴을 내미는 자리보다 이만큼(m) 아래에 있다. 떨어지기 시작하는 높이다 */
export const FACE_DROP = 0.38;
/** 떨어지는 동안 닿는 자리의 폭과 높이(m). 세로로 떨어지며 몸을 돌린다 */
const FALLING = { width: 0.35, height: 0.6 };
/** 꼬리에 눌린 애벌레가 펴지는 시간(초) */
export const SQUASH_SECONDS = 0.25;

export class Caterpillar {
  phase: CaterpillarPhase = 'falling';
  /** 이 단계가 된 뒤 지난 시간(초) */
  elapsed = 0;
  /** 떨어지는 빠르기(m/s) */
  speed = 0;
  /** 기어간 거리(m). 그림의 장을 고른다 */
  travelled = 0;
  /** 꼬리에 눌린 뒤 펴질 때까지 남은 시간(초) */
  squash = 0;
  site: ClingSite | null = null;
  /** 붙은 뒤 독으로 깎은 체력 */
  poisoned = 0;
  /** 다음 독까지(초) */
  private tick = 0;

  /** (x, y)는 배가 닿는 바닥의 가운데(m)다. 떨어지는 동안에는 몸의 맨 아래다 */
  constructor(
    readonly id: number,
    public x: number,
    public y: number,
    public facing: 1 | -1,
  ) {}

  /** 떨어지거나 기어다니는 중인지. 상한은 이것으로 센다 */
  get loose(): boolean {
    return this.phase === 'falling' || this.phase === 'landing' || this.phase === 'crawling';
  }

  /** 사라지는 중인지 */
  get ending(): boolean {
    return this.phase in ENDINGS;
  }

  enter(phase: CaterpillarPhase): void {
    this.phase = phase;
    this.elapsed = 0;
  }

  attach(site: ClingSite, poisonSeconds: number): void {
    this.enter('clinging');
    this.site = site;
    this.tick = poisonSeconds;
  }

  /** 붙어 있는 한 스텝. 이번 스텝에 깎을 체력을 준다 */
  poison({ poisonSeconds, poisonDamage, poisonMax }: GameConfig['cling']): number {
    this.tick -= FIXED_DT;
    if (this.tick > 1e-9 || this.poisoned >= poisonMax) return 0;
    this.tick += poisonSeconds;
    const damage = Math.min(poisonDamage, poisonMax - this.poisoned);
    this.poisoned += damage;
    return damage;
  }

  /** 닿는 자리. height를 주면 그 높이로 잰다(불과 독니) */
  box({ length, height }: GameConfig['caterpillar'], tall = height): Box {
    const size = this.phase === 'falling' ? FALLING : { width: length, height: tall };
    return { left: this.x - size.width / 2, right: this.x + size.width / 2, top: this.y - size.height, bottom: this.y };
  }
}

/** 덤불에 사는 애벌레. 숨어 있거나(hidden), 얼굴을 내밀었거나(peek), 흔들리는 덤불에서 떨어지기 직전이다(loose) */
export type NestPhase = 'hidden' | 'peek' | 'loose';

export class Bush {
  readonly shape: BushShape;
  /** 자라 내려온 정도(0~1). 0이면 보이지 않는다 */
  grown = 0;
  phase: NestPhase = 'hidden';
  /** 이 단계가 된 뒤 지난 시간과 이 단계의 길이(초) */
  elapsed = 0;
  seconds = 0;
  /** 얼굴을 내미는 자리의 번호(BushShape.faces)와 매달린 쪽 */
  face = 0;
  facing: 1 | -1 = 1;
  /** 흔들리는 중이면 어떻게 흔들리는지. rustle은 떨어지기 직전, quake는 상대가 내려앉았을 때다 */
  shake: { kind: 'rustle' | 'quake'; elapsed: number; seconds: number } | null = null;
  /** 불이 붙은 뒤 지난 몫(0~1)과 불이 붙은 자리(m). 붙지 않았으면 null이다 */
  burning: { share: number; at: Point } | null = null;
  /** 지금까지 떨어뜨린 수. 그리는 쪽이 바뀐 것을 보고, 떨어진 얼굴을 덤불에서 바로 치운다 */
  drops = 0;

  constructor(readonly data: BushData) {
    this.shape = BUSH_SHAPES[data.art];
  }

  /** 다 타서 없는지 */
  get burnt(): boolean {
    return (this.burning?.share ?? 0) >= 1;
  }

  /** 애벌레가 얼굴을 내밀고 있는지. 그리는 쪽과 테스트가 본다 */
  get showing(): boolean {
    return this.phase !== 'hidden';
  }

  /** 얼굴을 내미는 자리(m). 잎의 아래 끝이다 */
  get spot(): Point {
    const [x, y] = this.shape.faces[this.face] ?? [this.shape.width / 2, this.shape.height];
    return { x: this.data.left + x, y: this.data.top + y };
  }

  enter(phase: NestPhase, seconds: number): void {
    this.phase = phase;
    this.elapsed = 0;
    this.seconds = seconds;
  }

  /** 불이 닿은 자리. 닿지 않았거나 아직 다 자라지 않았으면 null이다 */
  lit(flame: Box): Point | null {
    if (this.grown < 1) return null;
    const { left, top } = this.data;
    for (const [l, t, r, b] of this.shape.tinder) {
      const box: Box = { left: left + l, top: top + t, right: left + r, bottom: top + b };
      if (!boxesOverlap(flame, box)) continue;
      const [x, y] = [(flame.left + flame.right) / 2, (flame.top + flame.bottom) / 2];
      return { x: Math.min(box.right, Math.max(box.left, x)), y: Math.min(box.bottom, Math.max(box.top, y)) };
    }
    return null;
  }
}

/** 무기가 이번 스텝에 닿는 자리. lash는 꼬리를 휘둘러 그 네모에 닿았는지 본다 */
export interface CaterpillarStrike {
  flame: Box | null;
  bite: Box | null;
  lash: (box: Box) => boolean;
}

export class Caterpillars {
  readonly bushes: readonly Bush[];
  /** 떨어졌거나 붙은 애벌레와, 사라지는 모습이 남은 애벌레 */
  list: Caterpillar[] = [];

  private readonly config: GameConfig;
  readonly floorY: number;
  private readonly left: number;
  private readonly right: number;
  private readonly random: () => number;
  private started = false;
  private count = 0;
  /** 마지막으로 덤불에서 떨어진 뒤 지난 시간(초) */
  private sinceDrop = Infinity;
  /** 털어 낸 뒤 다시 붙을 수 있을 때까지(초) */
  private again = 0;
  /** 이번에 무는 동안 이미 한 마리를 없앴는지 */
  private bitten = false;
  private signals: CaterpillarSignal[] = [];

  /** left와 right는 결투장 벽의 안쪽이다. grown이면 처음부터 다 자란 덤불이다(이긴 뒤의 방) */
  constructor(config: GameConfig, bushes: readonly BushData[], floorY: number, left: number, right: number, seed: number, grown = false) {
    this.config = config;
    this.bushes = bushes.map((data) => new Bush(data));
    if (grown) for (const bush of this.bushes) bush.grown = 1;
    this.floorY = floorY;
    this.left = left;
    this.right = right;
    this.random = seededRandom(seed);
  }

  /** 토리에게 붙은 애벌레 */
  get clinging(): Caterpillar | null {
    return this.list.find(({ phase }) => phase === 'clinging') ?? null;
  }

  /** 떨어지거나 기어다니는 애벌레의 수 */
  get crawling(): number {
    return this.list.filter(({ loose }) => loose).length;
  }

  /** 토리가 움직이는 속도의 배율. 다리에 붙으면 느려진다 */
  get toriPace(): number {
    return this.clinging?.site === 'legs' ? this.config.cling.legSpeed : 1;
  }

  /** 눈이 가려졌는지 */
  get blinding(): boolean {
    return this.clinging?.site === 'eyes';
  }

  /**
   * 물리 스텝 직전의 한 스텝. fighting이 아니면 덤불은 가만히 있고, 떨어진 애벌레는 사라진다. 불이 붙은 덤불은 언제나 마저 탄다.
   * 이번 스텝에 독으로 깎을 체력을 준다.
   */
  step(fighting: boolean, toriX: number): number {
    // 싸우기 전에도 난수를 돌려, 언제 들어섰는지에 따라 애벌레가 나오는 때가 달라진다. 같은 입력이면 늘 같다
    if (!this.started) this.random();
    for (const bush of this.bushes) this.stepBush(bush, fighting, toriX);
    if (fighting) {
      this.sinceDrop += FIXED_DT;
      this.again = Math.max(0, this.again - FIXED_DT);
    } else this.leave();
    this.started ||= fighting;
    let damage = 0;
    for (const each of this.list) damage += this.move(each, toriX);
    this.list = this.list.filter(({ phase, elapsed }) => !(phase in ENDINGS) || elapsed < ENDINGS[phase as CaterpillarEnding]);
    if (damage > 0) this.signals.push('caterpillar-poison');
    return damage;
  }

  /**
   * 물리 스텝 직후. 대시를 시작했으면 붙은 애벌레가 떨어지고, 아니면 토리에게 닿은 애벌레 한 마리가 붙는다.
   * safe는 맞은 직후처럼 새로 붙지 않는 때인지다.
   */
  touch(tori: Tori, safe: boolean): void {
    const { cling, caterpillar } = this.config;
    const held = this.clinging;
    if (held) {
      // 대시가 잠긴 설정에서는 털 방법이 없으므로 독이 끝나면 저절로 떨어진다
      const spent = !tori.canDash && held.poisoned >= cling.poisonMax;
      // 눈을 가린 애벌레는 털지 못해도 잠시 뒤 저절로 떨어진다
      const tired = held.site === 'eyes' && cling.blindSeconds > 0 && held.elapsed + 1e-9 >= cling.blindSeconds;
      if (tori.dashing || spent || tired) this.shakeOff(held, tori);
      return;
    }
    if (safe || this.again > 0 || tori.dashing) return;
    const near = this.list.find((each) => each.loose && tori.colliders.some((collider) => boxOverlaps(collider, each.box(caterpillar))));
    if (!near) return;
    near.attach(this.pickSite(), cling.poisonSeconds);
    this.signals.push('caterpillar-cling');
  }

  /** 토리가 지난 자리로 돌아간다(sim/recall.ts). 붙어 있던 애벌레는 떨어져 지금 자리에 남는다 */
  letGo(tori: Tori): void {
    const held = this.clinging;
    if (held) this.shakeOff(held, tori);
  }

  /** 첫 전투 상대가 내려앉았다. 덤불이 모두 세 번 흔들리고, 얼굴을 내밀고 있던 애벌레는 다 흔들린 뒤 떨어진다 */
  quake(): void {
    const { quakeSeconds } = this.config.caterpillar;
    const shaken = this.bushes.filter(({ burning }) => !burning);
    for (const bush of shaken) {
      bush.shake = { kind: 'quake', elapsed: 0, seconds: quakeSeconds };
      if (bush.showing) bush.enter('loose', quakeSeconds);
    }
    if (shaken.length > 0) this.signals.push('bush-rustle');
  }

  /** 무기가 닿은 것을 본다. 싸움 전후에도 불은 덤불에 붙는다 */
  strike({ flame, bite, lash }: CaterpillarStrike): void {
    const { caterpillar } = this.config;
    const body = (each: Caterpillar): Box => each.box(caterpillar, caterpillar.hitHeight);
    const loose = this.list.filter((each) => each.loose);
    if (flame) {
      for (const bush of this.bushes) {
        const at = bush.burning ? null : bush.lit(flame);
        if (!at) continue;
        bush.burning = { share: 0, at };
        bush.shake = null;
        bush.enter('hidden', Infinity);
        this.signals.push('bush-burn');
      }
      for (const each of loose.filter((one) => boxesOverlap(flame, body(one)))) {
        each.enter('burnt');
        this.signals.push('caterpillar-burn');
      }
    }
    if (!bite) this.bitten = false;
    else if (!this.bitten) {
      const middle = (bite.left + bite.right) / 2;
      const [met] = loose.filter((each) => each.loose && boxesOverlap(bite, body(each))).sort((a, b) => Math.abs(a.x - middle) - Math.abs(b.x - middle));
      if (met) {
        this.bitten = true;
        met.enter('bitten');
        this.signals.push('caterpillar-bitten');
      }
    }
    for (const each of loose) if (each.phase === 'crawling' && each.squash <= 0 && lash(body(each))) each.squash = SQUASH_SECONDS;
  }

  /** 지난번에 꺼낸 뒤 생긴 일 */
  takeSignals(): readonly CaterpillarSignal[] {
    const { signals } = this;
    this.signals = [];
    return signals;
  }

  /** 싸움이 끝났거나 토리가 쓰러졌다. 남은 애벌레는 사라지고 얼굴도 들어간다 */
  private leave(): void {
    for (const each of this.list) if (!each.ending) each.enter('left');
    for (const bush of this.bushes) if (bush.showing) bush.enter('hidden', Infinity);
  }

  private stepBush(bush: Bush, fighting: boolean, toriX: number): void {
    const { caterpillar } = this.config;
    if (fighting || bush.grown > 0) bush.grown = Math.min(1, bush.grown + FIXED_DT / Math.max(caterpillar.growSeconds, FIXED_DT));
    if (bush.shake) {
      bush.shake.elapsed += FIXED_DT;
      if (bush.shake.elapsed >= bush.shake.seconds) bush.shake = null;
    }
    if (bush.burning) {
      bush.burning.share = Math.min(1, bush.burning.share + FIXED_DT / Math.max(caterpillar.burnSeconds, FIXED_DT));
      return;
    }
    if (!fighting) return;
    if (!this.started) bush.enter('hidden', this.between(caterpillar.hideMinSeconds, caterpillar.hideMaxSeconds));
    bush.elapsed += FIXED_DT;
    if (bush.elapsed + 1e-9 < bush.seconds) return;
    const full = this.crawling >= caterpillar.maxCrawling;
    if (bush.phase === 'hidden') {
      bush.face = Math.min(bush.shape.faces.length - 1, Math.floor(this.random() * bush.shape.faces.length));
      bush.facing = this.random() < 0.5 ? -1 : 1;
      bush.enter('peek', this.between(caterpillar.peekMinSeconds, caterpillar.peekMaxSeconds));
      return;
    }
    if (bush.phase === 'peek' && !full && this.sinceDrop >= caterpillar.dropGapSeconds && this.random() < caterpillar.dropChance) {
      bush.enter('loose', caterpillar.rustleSeconds);
      bush.shake = { kind: 'rustle', elapsed: 0, seconds: caterpillar.rustleSeconds };
      this.sinceDrop = 0;
      this.signals.push('bush-rustle');
      return;
    }
    if (bush.phase === 'loose' && !full) this.drop(bush, toriX);
    bush.enter('hidden', this.between(caterpillar.hideMinSeconds, caterpillar.hideMaxSeconds));
  }

  /** 토리 쪽을 보며 떨어진다. 내려앉은 뒤에 몸을 홱 뒤집지 않는다 */
  private drop(bush: Bush, toriX: number): void {
    const { x, y } = bush.spot;
    bush.drops += 1;
    const half = this.config.caterpillar.length / 2;
    this.count += 1;
    const inside = Math.min(this.right - half, Math.max(this.left + half, x));
    this.list.push(new Caterpillar(this.count, inside, y + FACE_DROP, toriX < inside ? -1 : 1));
    this.sinceDrop = 0;
  }

  /** 애벌레 한 마리의 한 스텝. 붙어 있으면 독으로 깎을 체력을 준다 */
  private move(each: Caterpillar, toriX: number): number {
    const { caterpillar, cling, move } = this.config;
    each.elapsed += FIXED_DT;
    each.squash = Math.max(0, each.squash - FIXED_DT);
    switch (each.phase) {
      case 'falling':
        each.speed += caterpillar.fallAccel * FIXED_DT;
        each.y = Math.min(this.floorY, each.y + each.speed * FIXED_DT);
        if (each.y >= this.floorY) {
          each.enter('landing');
          each.facing = toriX < each.x ? -1 : 1;
          this.signals.push('caterpillar-land');
        }
        return 0;
      case 'landing':
        if (each.elapsed + 1e-9 >= caterpillar.landSeconds) each.enter('crawling');
        return 0;
      case 'crawling': {
        const gap = toriX - each.x;
        if (gap * each.facing < 0 && Math.abs(gap) > caterpillar.turnAfter) each.facing = gap < 0 ? -1 : 1;
        const half = caterpillar.length / 2;
        const was = each.x;
        each.x = Math.min(this.right - half, Math.max(this.left + half, was + each.facing * caterpillar.crawlShare * move.maxSpeed * FIXED_DT));
        each.travelled += Math.abs(each.x - was);
        return 0;
      }
      case 'clinging':
        each.x = toriX;
        return each.poison(cling);
      default:
        return 0;
    }
  }

  private shakeOff(held: Caterpillar, tori: Tori): void {
    const { x, y } = tori.position;
    held.x = x;
    held.y = y + tori.standDistance;
    // 대시하는 반대쪽으로 튕겨 나간다
    held.facing = tori.facing > 0 ? 1 : -1;
    held.enter('shaken');
    this.again = this.config.cling.againSeconds;
    this.signals.push('caterpillar-off');
  }

  private pickSite(): ClingSite {
    const { eyes, legs, body } = this.config.cling;
    const total = Math.max(eyes + legs + body, 1e-6);
    const roll = this.random() * total;
    if (roll < eyes) return 'eyes';
    return roll < eyes + legs ? 'legs' : 'body';
  }

  private between(min: number, max: number): number {
    return min + Math.max(0, max - min) * this.random();
  }
}
