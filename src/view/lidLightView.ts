import Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { LidLightData } from '../rooms/rooms';
import type { Simulation } from '../sim/simulation';
import { glowTexture, WEAPON_LOOK, weaponGroup } from './guardView';

/**
 * 뚜껑 밑의 무기가 내는 빛(2026-12-16 플레이테스트). 위층에서 격자 뚜껑을 내려다본 사람이 밑에 무엇이 있다는 것을 알아보게, 무기의 색으로 구멍 속을
 * 밝히고 뚜껑의 살 사이로 빛줄기와 빛 티끌을 올린다. 무기를 집으면 fadeSeconds에 걸쳐 꺼진다.
 * 빛은 구멍 밑으로도 길게 떨어져, 아래층에서 승강기를 타러 온 사람에게 위에 무엇이 있다는 것을 알린다.
 * 무기는 view/guardView.ts가, 뚜껑과 구멍 안쪽은 view/hoistArt.ts가 그린다.
 */
const LOOK = {
  /**
   * 구멍 속을 채우는 빛: 반지름(m)과 짙기. 반지름이 구멍의 반폭(0.88m)을 조금 넘어 옆벽에 닿을 때 거의 꺼진다. 1.15m였을 때는 구멍의 네 변에서
   * 빛이 뚝 잘려, 구멍이 보라색 상자를 붙인 것으로 보였다(2026-12-16 플레이테스트)
   */
  pool: { radius: 0.98, alpha: 0.62 },
  /** 무기 바로 뒤의 밝은 빛 */
  core: { radius: 0.42, alpha: 0.75 },
  /** 구멍 밑으로 떨어지는 빛: 구멍의 폭에 대한 폭, 길이(m), 짙기 */
  fall: { width: 1.25, height: 4.6, alpha: 0.3 },
  /** 뚜껑 위로 오르는 빛줄기: 수, 높이(m), 뚜껑 폭을 줄기 수로 나눈 칸에 대한 폭, 양 끝 줄기가 바깥으로 기우는 각(라디안), 짙기 */
  beam: { count: 6, height: 2.1, width: 2.2, lean: 0.12, alpha: 0.75 },
  /** 빛줄기를 타고 오르는 티끌: 수, 지름(m), 오르는 빠르기(m/s), 짙기. 색은 무기의 색에 흰빛을 섞는다 */
  mote: { count: 10, size: 0.13, speed: 0.42, alpha: 0.9, white: 0.45 },
  /** 숨 쉬듯 밝아졌다 어두워지는 빠르기(초에 몇 번)와 폭 */
  pulse: { hz: 0.45, depth: 0.22 },
  fadeSeconds: 0.5,
} as const;
/** 구멍 속의 빛은 구멍 안쪽과 승강기의 칸(view/hoistArt.ts)의 앞, 빛줄기는 뚜껑(-8.5)의 앞이자 인물과 토리의 뒤다. 떨어지는 빛은 칸의 뒤다 */
const DEPTH = { pool: -10.3, fall: -10.7, beam: -8.3 };
const BEAM = { key: 'lid-beam', width: 32, height: 128 };

interface Light {
  data: LidLightData;
  pool: Phaser.GameObjects.Image;
  core: Phaser.GameObjects.Image;
  fall: Phaser.GameObjects.Image;
  beams: Phaser.GameObjects.Image[];
  motes: Phaser.GameObjects.Image[];
  /** 켜진 정도(0~1) */
  shown: number;
}

/** 줄기와 티끌마다 자리와 때를 어긋나게 하는 값(0~1). 같은 번호에는 늘 같은 값이 나온다 */
const scatter = (i: number, salt: number): number => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** 아래가 밝고 위와 양옆으로 옅어지는 빛줄기 그림. 처음 쓸 때 한 번 만든다 */
function beamTexture(scene: Phaser.Scene): string {
  const { key, width, height } = BEAM;
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, width, height);
  const context = texture?.getContext();
  if (!texture || !context) return key;
  const up = context.createLinearGradient(0, 0, 0, height);
  for (const [at, alpha] of [[0, 0], [0.45, 0.2], [0.8, 0.62], [1, 1]] as const) up.addColorStop(at, `rgba(255,255,255,${alpha})`);
  context.fillStyle = up;
  context.fillRect(0, 0, width, height);
  const across = context.createLinearGradient(0, 0, width, 0);
  for (const [at, alpha] of [[0, 0], [0.5, 1], [1, 0]] as const) across.addColorStop(at, `rgba(255,255,255,${alpha})`);
  context.globalCompositeOperation = 'destination-in';
  context.fillStyle = across;
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = 'source-over';
  texture.refresh();
  return key;
}

export class LidLightView {
  private readonly sim: Simulation;
  private readonly lights: Light[];
  private time = 0;

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.sim = sim;
    const add = (key: string, depth: number): Phaser.GameObjects.Image =>
      scene.add.image(0, 0, key).setDepth(depth).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.lights = (sim.roomData.lidLights ?? []).map((data) => {
      const color = config[weaponGroup(data.weapon)].color;
      const center = { x: toPx(data.x + data.width / 2), y: toPx(data.shelf - WEAPON_LOOK.lift) };
      const glow = (): Phaser.GameObjects.Image => add(glowTexture(scene), DEPTH.pool).setPosition(center.x, center.y).setTint(color);
      const beams = Array.from({ length: LOOK.beam.count }, () => add(beamTexture(scene), DEPTH.beam).setOrigin(0.5, 1).setTint(color));
      const motes = Array.from({ length: LOOK.mote.count }, () => add(glowTexture(scene), DEPTH.beam).setTint(whiten(color, LOOK.mote.white)));
      const { fall } = LOOK;
      const below = add(beamTexture(scene), DEPTH.fall)
        .setOrigin(0.5, 0)
        .setFlipY(true)
        .setPosition(center.x, toPx(data.y + data.height))
        .setDisplaySize(toPx(data.width * fall.width), toPx(fall.height))
        .setTint(color);
      return { data, pool: glow(), core: glow(), fall: below, beams, motes, shown: this.waiting(data) ? 1 : 0 };
    });
  }

  /** 무기가 아직 뚜껑 밑에 놓여 있는지 */
  private waiting({ weapon }: LidLightData): boolean {
    return !this.sim.state.weaponsHeld.includes(weapon);
  }

  update(dt: number): void {
    this.time += dt;
    const pulse = 1 - LOOK.pulse.depth * (0.5 + 0.5 * Math.sin(this.time * LOOK.pulse.hz * Math.PI * 2));
    const step = dt / LOOK.fadeSeconds;
    for (const light of this.lights) {
      light.shown = Math.max(0, Math.min(1, light.shown + (this.waiting(light.data) ? step : -step)));
      placeGlow(light.pool, light.data, LOOK.pool.radius, LOOK.pool.alpha * light.shown * pulse);
      placeGlow(light.core, light.data, LOOK.core.radius, LOOK.core.alpha * light.shown * pulse);
      light.fall.setAlpha(LOOK.fall.alpha * light.shown * pulse).setVisible(light.shown > 0);
      this.placeBeams(light, light.shown * pulse);
      this.placeMotes(light);
    }
  }

  /** 뚜껑의 살 사이로 새어 오르는 빛줄기. 줄기마다 폭과 높이와 밝기를 어긋나게 하고, 가장자리로 갈수록 옅고 바깥으로 기운다 */
  private placeBeams({ data, beams }: Light, alpha: number): void {
    const { width, height, lean } = LOOK.beam;
    const slot = data.width / beams.length;
    beams.forEach((beam, i) => {
      const off = ((i + 0.5) / beams.length) * 2 - 1;
      const sway = 0.7 + 0.3 * Math.sin(this.time * (0.35 + 0.3 * scatter(i, 1)) * Math.PI * 2 + i * 2.1);
      beam
        .setPosition(toPx(data.x + slot * (i + 0.5)), toPx(data.lidTop))
        .setDisplaySize(toPx(slot * width * (0.8 + 0.4 * scatter(i, 2))), toPx(height * (0.72 + 0.28 * scatter(i, 3)) * (1 - 0.25 * Math.abs(off))))
        .setRotation(off * lean)
        .setAlpha(LOOK.beam.alpha * alpha * sway * (1 - 0.5 * Math.abs(off)))
        .setVisible(alpha > 0);
    });
  }

  /** 무기에서 뚜껑 위까지 떠오르며 나타났다 사라지는 빛 티끌 */
  private placeMotes({ data, motes, shown }: Light): void {
    const { size, speed, alpha } = LOOK.mote;
    const from = data.shelf - WEAPON_LOOK.lift;
    const way = from - (data.lidTop - LOOK.beam.height);
    motes.forEach((mote, i) => {
      const t = ((this.time * speed * (0.7 + 0.6 * scatter(i, 4))) / way + scatter(i, 5)) % 1;
      const x = data.x + data.width * (0.2 + 0.6 * scatter(i, 6)) + 0.05 * Math.sin(this.time * 1.7 + i * 1.9);
      mote
        .setPosition(toPx(x), toPx(from - t * way))
        .setScale((toPx(size) * (0.7 + 0.6 * scatter(i, 7))) / mote.frame.width)
        .setAlpha(alpha * Math.sin(Math.PI * t) * shown)
        .setVisible(shown > 0);
    });
  }

  destroy(): void {
    for (const { pool, core, fall, beams, motes } of this.lights) for (const image of [pool, core, fall, ...beams, ...motes]) image.destroy();
    this.lights.length = 0;
  }
}

/** 색에 흰빛을 share만큼 섞는다 */
function whiten(color: number, share: number): number {
  const mix = (v: number): number => Math.round(v + (255 - v) * share);
  return (mix((color >> 16) & 255) << 16) | (mix((color >> 8) & 255) << 8) | mix(color & 255);
}

/** 둥근 빛의 크기를 맞추고, 구멍 밖으로 번지는 부분을 잘라 낸다. 구멍 둘레의 땅까지 물들면 뚫린 자리로 보이지 않는다 */
function placeGlow(image: Phaser.GameObjects.Image, data: LidLightData, radius: number, alpha: number): void {
  const size = image.frame.width;
  const scale = toPx(radius * 2) / size;
  const left = image.x - toPx(radius);
  const top = image.y - toPx(radius);
  const inside = (v: number): number => Math.max(0, Math.min(size, v / scale));
  const [x0, x1] = [inside(toPx(data.x) - left), inside(toPx(data.x + data.width) - left)];
  const [y0, y1] = [inside(toPx(data.y) - top), inside(toPx(data.y + data.height) - top)];
  image.setScale(scale).setCrop(x0, y0, x1 - x0, y1 - y0).setAlpha(alpha).setVisible(alpha > 0);
}
