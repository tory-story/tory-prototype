import Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Launcher } from '../sim/hazards';
import { mix } from '../tori/paint';
import { VINE_MESH_INDICES, windAt } from './vineSway';
import { LAUNCHER_ART, LAUNCHER_BUD, LAUNCHER_LAYERS } from './weaponArt';

/** 그림의 배율. 장치 그림만 1m가 300px이다(tools/launcher-art.py) */
const PX_PER_M = 300;
/** 꽃봉오리를 목에 붙이는 자리. 뿌리에서 쏘는 쪽으로 x(m), 위로 y(m) */
const BUD_AT = { x: 0.187, y: 0.436 };
/** 그물을 가로로 나눈 칸의 수. VINE_MESH_INDICES와 같아야 한다 */
const ROWS = VINE_MESH_INDICES.length / 8;
/**
 * 예고하는 동안 몸은 lean(m)만큼 뒤로 젖혀지며 crouch만큼 웅크리고, 꽃봉오리는 pull(m)만큼 움츠리며 swell만큼 부풀어 달아오른다(빛의 반지름 light m).
 * 쏘면 ease초에 걸쳐 제 모습으로 돌아온다. 가만히 있는 꽃봉오리는 rest를 곱해 어둡게 둔다. 예고의 주황과 헷갈리지 않게 한다.
 */
const CHARGE = { lean: 0.05, crouch: 0.06, pull: 0.035, swell: 0.22, light: 0.2, veil: 0.35, ease: 0.2, rest: 0xb59a9a };
/** 맞으면 shake(m) 폭으로 떤다. 풀린 층은 좌우 두 조각으로 갈라져 seconds초 동안 옆으로 spread(m), 위로 hop(m) 튀었다가 떨어지며 흐려진다. */
const HURT = { shake: 0.025, hz: 22, flash: 0.55, seconds: 0.5, spread: 0.55, hop: 0.35, fall: 0.9, spin: 1.1 };
/** 시드는 시간(초)과, 마지막 더미가 주저앉는 정도 */
const WILT = { seconds: 0.5, sink: 0.7 };
/** 층이 풀릴 때 떨어져 나가는 윗부분(그림 px의 위 끝과 아래 끝). 풀리기 전의 층 수로 찾는다 */
const TORN: Readonly<Record<number, readonly [number, number]>> = { 3: [0, 105], 2: [60, 150] };

/** Mesh2D에는 색을 입히는 함수가 있는데(Phaser 4.2.1) 타입에는 빠져 있다 */
type TintedMesh = Phaser.GameObjects.Mesh2D & { setTint(color: number): TintedMesh; setTintMode(mode: number): TintedMesh };

/** 덩굴을 쏘는 장치 하나의 그림(새 계획 8.2의 #9). 개발 담당이 제미나이로 만든 네 상태의 그림을 층 수에 맞춰 띄우고, 움직임은 여기서 붙인다. */
export class LauncherLook {
  private readonly body: Phaser.GameObjects.Mesh2D;
  /** 몸을 한 색으로 덮는 그림. 맞으면 하얗게, 예고하는 동안에는 주황으로 번쩍인다 */
  private readonly veil: TintedMesh;
  private readonly bud: Phaser.GameObjects.Image;
  private readonly torn: readonly Phaser.GameObjects.Image[];
  private charge = 0;
  private layers: number;
  private since = HURT.seconds;
  private wilt: number;
  private tornFrom = 0;

  constructor(scene: Phaser.Scene, launcher: Launcher, config: GameConfig, depth: number) {
    this.layers = layersOf(launcher, config);
    this.wilt = launcher.dead ? 1 : 0;
    const key = LAUNCHER_ART[this.layers].key;
    const mesh = (): Phaser.GameObjects.Mesh2D => scene.add.mesh2d(0, 0, key, meshVertices(() => 0), [...VINE_MESH_INDICES], true).setDepth(depth);
    this.body = mesh();
    this.veil = mesh() as TintedMesh;
    // 원점은 목에 닿는 오른쪽 변의 가운데다. 부풀 때 목에서 떨어지지 않는다
    this.bud = scene.add.image(0, 0, LAUNCHER_BUD.key).setOrigin(1, 0.5).setDepth(depth);
    this.torn = [0, 1].map(() => scene.add.image(0, 0, key).setDepth(depth).setVisible(false));
  }

  /** 한 프레임 그린다. glow는 빛을 칠하는 Graphics, ember는 예고의 색, blink는 예고의 깜빡임이 켜진 때인지다. */
  update(launcher: Launcher, config: GameConfig, time: number, dt: number, glow: Phaser.GameObjects.Graphics, ember: number, blink: boolean): void {
    const { x, y, direction } = launcher.data;
    const layers = layersOf(launcher, config);
    if (layers < this.layers) {
      this.since = 0;
      this.tornFrom = this.layers;
    } else this.since += dt;
    this.layers = layers;
    const warning = launcher.warning(config);
    this.charge = warning ?? Math.max(0, this.charge - dt / CHARGE.ease);
    this.wilt = launcher.dead ? Math.min(1, this.wilt + dt / WILT.seconds) : 0;
    const { charge, wilt } = this;
    const hurt = launcher.flash / Math.max(config.breakable.flashSeconds, 1e-3);
    const shake = HURT.shake * hurt * Math.sin(time * HURT.hz * Math.PI * 2);

    // 시드는 동안 앞의 절반은 마지막 더미가 주저앉고, 뒤의 절반은 시든 그림이 남는다
    const fallen = launcher.dead && wilt >= 0.5;
    const sink = launcher.dead && !fallen ? 1 - WILT.sink * wilt * 2 : 1;
    const key = LAUNCHER_ART[launcher.dead && !fallen ? 1 : layers].key;
    const lean = -direction * CHARGE.lean * charge;
    const height = sink * (1 - CHARGE.crouch * charge);
    const wind = (up: number): number => (launcher.dead ? 0 : (config.hazard.vineSway * windAt(time - 0.25 * up, x, config.hazard.vineSwayHz) + lean) * Math.min(1, up) ** 1.5);
    // 그림은 왼쪽을 본다. 오른쪽으로 쏘는 장치는 좌우를 뒤집는다
    const scale = toPx(1) / PX_PER_M;
    const vertices = meshVertices((up) => -direction * wind(up) * PX_PER_M);
    for (const mesh of [this.body, this.veil]) {
      mesh.vertices = vertices;
      mesh.setTexture(key).setPosition(toPx(x + shake), toPx(y)).setScale(-direction * scale * (2 - height) ** 0.5, scale * height);
    }
    const flashing = warning !== null && blink;
    this.veil.setVisible(hurt > 0 || flashing).setAlpha(hurt > 0 ? HURT.flash * hurt : CHARGE.veil * charge);
    this.veil.setTint(hurt > 0 ? 0xffffff : ember).setTintMode(Phaser.TintModes.FILL);

    const at = {
      x: x + shake + wind(BUD_AT.y / LAUNCHER_HEIGHT) + direction * (BUD_AT.x - CHARGE.pull * charge),
      y: y - BUD_AT.y * height,
    };
    this.bud
      .setVisible(!fallen)
      .setPosition(toPx(at.x), toPx(at.y))
      .setScale(-direction * scale * (1 + CHARGE.swell * charge), scale * (1 + CHARGE.swell * charge) * Math.max(0.6, sink))
      .setTint(mix(CHARGE.rest, 0xffffff, Math.max(charge, hurt)))
      .setTintMode(Phaser.TintModes.MULTIPLY);
    if (charge > 0.01) {
      const tip = { x: at.x + direction * 0.15, y: at.y };
      for (const [size, alpha] of [[1, 0.14], [0.65, 0.2], [0.32, 0.45]] as const) {
        glow.fillStyle(ember, alpha * charge);
        glow.fillCircle(toPx(tip.x), toPx(tip.y), toPx(CHARGE.light * size * (0.5 + 0.5 * charge)));
      }
    }
    this.drawTorn(x, y, direction, scale);
  }

  destroy(): void {
    for (const each of [this.body, this.veil, this.bud, ...this.torn]) each.destroy();
  }

  /** 방금 풀린 층. 앞 상태의 그림에서 윗부분만 오려 좌우 두 조각으로 날린다. */
  private drawTorn(x: number, y: number, direction: 1 | -1, scale: number): void {
    const range = TORN[this.tornFrom];
    const t = this.since / HURT.seconds;
    if (!range || t >= 1) {
      for (const image of this.torn) image.setVisible(false);
      return;
    }
    const { key, width, height, hold } = LAUNCHER_ART[this.tornFrom];
    const [top, bottom] = range;
    this.torn.forEach((image, i) => {
      const side = i === 0 ? -1 : 1;
      const left = i === 0 ? 0 : hold.x;
      const wide = i === 0 ? hold.x : width - hold.x;
      const middle = { x: left + wide / 2, y: (top + bottom) / 2 };
      const flip = -direction;
      image
        .setTexture(key)
        .setCrop(left, top, wide, bottom - top)
        .setOrigin(middle.x / width, middle.y / height)
        .setPosition(
          toPx(x + (flip * (middle.x - hold.x)) / PX_PER_M + flip * side * HURT.spread * t),
          toPx(y + (middle.y - hold.y) / PX_PER_M - HURT.hop * 4 * t * (1 - t) + HURT.fall * t * t),
        )
        .setScale(flip * scale, scale)
        .setRotation(flip * side * HURT.spin * t)
        .setAlpha(1 - t * t)
        .setVisible(true);
    });
  }
}

/** 멀쩡한 더미의 키(m) */
const LAUNCHER_HEIGHT = 0.82;

/** 남은 체력에 맞는 층 수(0~LAUNCHER_LAYERS). 시들기 전에는 한 층은 남는다. */
export function layersOf(launcher: Launcher, { launcher: { health } }: GameConfig): number {
  if (launcher.dead) return 0;
  return Math.max(1, Math.min(LAUNCHER_LAYERS, Math.ceil((launcher.health / Math.max(health, 1e-6)) * LAUNCHER_LAYERS - 1e-6)));
}

/** 장치 그림의 그물 꼭짓점(그림 px, 원점은 뿌리). shift(up)는 높이 up(땅 0, 꼭대기 1)의 가로 옮김이다. 뿌리는 움직이지 않는다. */
export function meshVertices(shift: (up: number) => number): number[] {
  const { width, height, hold } = LAUNCHER_ART[LAUNCHER_LAYERS];
  const out: number[] = [];
  for (let row = 0; row <= ROWS; row += 1) {
    const v = row / ROWS;
    const y = v * height - hold.y;
    const up = Math.max(0, -y / (LAUNCHER_HEIGHT * PX_PER_M));
    const moved = up === 0 ? 0 : shift(up);
    for (const side of [0, 1]) out.push(side * width - hold.x + moved, y, side, v);
  }
  return out;
}
