import Phaser from 'phaser';
import { boulderPaints, dustPaints } from '../art/boulder';
import { clamp01, INK } from '../art/ink';
import { creeperPaints, plantPaints, podPaints, wrapPaints } from '../art/plant';
import { vineShotPaints } from '../art/vineShot';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Duel } from '../sim/duel';
import type { Boulder, Launcher, Trap } from '../sim/hazards';
import { ROCK_BREAK_SECONDS } from '../sim/vines';
import type { Rock, Vine } from '../sim/vines';
import type { Simulation } from '../sim/simulation';
import type { Paint } from '../tori/paint';
import { BUSH_WALL, bushWallLayout, SHOOTER_HEIGHT } from './bushWall';
import type { BushWallPiece } from './bushWall';
import { drawMashMark, PULSE_SECONDS } from './mashMark';
import { PropSurface } from './propSurface';
import { swayInArtPx, VINE_MESH_INDICES, vineMeshVertices, windAt } from './vineSway';
import { ART_PX_PER_M, artReady, BUSH_ART, matchColor, VINE_MOVE, VINE_MOVE_SECONDS, VINE_TOP } from './weaponArt';

/**
 * 길의 위험을 그린다(PLAN 10절 묶음 타, 너). 덩굴 덫, 구르는 바위, #9의 덩굴을 쏘는 장치, 길에서 쓰러졌을 때 꼬리 위에 뜨는 연타 표시다.
 * 보스전의 덫, 덩굴, 떨어지는 바위 조각도 여기서 그린다.
 * 디자인 담당의 그림이 올 때까지 코드로 그린 자리표시다. 덫 식물, 감긴 줄기, 바위, 날아가는 덩굴의 그림은 src/art/가 도형 목록으로
 * 만들고(배경 그림의 검은 실루엣과 가장자리의 가는 빛을 따른다, known-issues 91번), 여기서는 단계마다의 움직임을 정해 캔버스에 올린다.
 * 장치의 몸은 기획 담당의 초록 덤불 그림이고, 예고 표시와 연타 표시는 Graphics로 그린다. 방을 다시 만들면 새로 만든다.
 */

/**
 * 서 있는 식물은 토리 뒤에 선다. 묶은 줄기는 몸통 뒤로 돌아가는 부분을 토리 뒤에, 앞으로 넘어오는 부분을 토리 앞에 그려 감긴 것으로
 * 보이게 한다(토리는 20). 바위와 날아가는 덩굴은 토리 앞에 온다. 연타 표시는 결투의 게이지와 같은 높이다.
 */
const DEPTH = { trap: 10, plant: 11, wrapBack: 19, wrap: 22, boulder: 24, mash: 48 };
/**
 * 덩굴 색. 배경의 앞 실루엣처럼 검은 몸에 안개 색의 밝은 줄을 얹는다. 장치의 뿌리와 덩굴 벽(breakableView)이 이 색으로 그린다.
 * 예전의 밝은 초록(#34501f, #7f9d43)은 배경과 따로 놀았다(known-issues 91번).
 */
export const VINE = { edge: INK.black, body: 0x16261a, light: 0x5d8468, thorn: INK.haze };
/** 덩굴 굵기(m). 테, 몸, 밝은 줄 */
const VINE_WIDTH = { edge: 0.11, body: 0.07, light: 0.022 };
/**
 * 덫 식물의 움직임. grow는 드러난 뒤 솟는 시간, wrap은 묶을 때 감아 오르는 시간, droop은 풀린 뒤 늘어지는 시간, rise는 다시 일어서는 시간(초)이다.
 * 기다리는 동안에는 바람에만 흔들리고 토리에게 반응하지 않는다(view/vineSway.ts). glow는 그동안 싹의 빛(0~1),
 * above는 걸리는 높이(TrapData.height) 위로 말린 끝이 더 솟은 높이(m)다.
 */
const PLANT = { grow: 0.3, wrap: 0.3, droop: 0.35, rise: 0.7, glow: 0.8, above: 0.1 };
/** 캔버스 한 변(m). 식물, 감긴 줄기, 보스가 깐 덫, 날아가는 덩굴, 장치의 꼬투리 */
const SURFACE = { plant: 2.6, wrap: 2.6, creeper: 3.2, dart: 2.4, pod: 2.4, chip: 2.4 };
/**
 * 가만히 기다리는 식물과 꼬투리를 1초에 다시 칠하는 번수. 흔들림이 느려(2~4초에 한 번) 이만큼이면 끊겨 보이지 않는다.
 * 예고가 시작되면 프레임마다 칠한다.
 */
const IDLE_HZ = 15;
/** 바위의 캔버스 한 변과 먼지가 이는 자리(바위 반지름에 대한 비). 구르기 시작해 먼지가 다 이는 데 걸리는 시간(초) */
const ROCK = { surface: 5.4, behind: 0.55, dustSeconds: 0.25 };
/**
 * 보스의 예고 표시(묶음 하). 상대의 예고 깜빡임과 같은 주황이다. 덫 깔기는 땅에 깜빡이는 띠와 위로 솟는 가시를, 덩굴 쏘기는
 * 덩굴이 날아갈 높이에 점선을 띄운다. 끝으로 갈수록 진해진다. dash와 gap은 점선 한 칸과 빈칸(m), reach는 점선의 길이(m)다.
 */
const WARN = { color: INK.ember, hz: 8, band: 0.07, spike: 0.22, dash: 0.3, gap: 0.2, reach: 4.5, line: 0.035 };
/**
 * 2페이즈의 보스가 떨어뜨리는 바위 조각(PLAN 7.9). 구르는 바위와 같은 그림을 작게 쓴다. 부서지면 조각 셋(pieces, 크기는 조각의 piece배)이
 * 옆으로 spread(m)까지 튀며 hop(m)만큼 솟았다 떨어지고, 닿은 자리에 먼지가 인다(dust는 먼지의 크기를 조각 반지름의 배수로).
 */
const CHIP = { piece: 0.42, spread: 0.45, hop: 0.25, dust: 1.6 };
/** 바위 조각이 떨어질 길에 띄우는 빛기둥의 진하기. 닿을 면의 띠에 대한 비율이다. */
const DROP_BEAM = 0.28;
/**
 * 첫 전투 상대의 내려찍기가 보내는 충격파(2026-12-15). 땅에서 솟은 흙 조각 shards개가 가는 쪽으로 기울어 늘어서고, 윗변에 배경의 빛(INK.rim)이
 * 돌며, 지나간 자리에 먼지(INK.haze)가 인다. 조각은 앞쪽이 가장 높다(높이는 설정의 충격파 높이). 그림이 올 때까지의 자리표시다.
 */
const WAVE = { shards: 3, lean: 0.12, jitter: 0.06, rimWidth: 0.025, dust: 0.16, dustAlpha: 0.35, flicker: 18 };
/**
 * 보스가 깐 덫의 덤불 그림(2026-12-12, view/weaponArt.ts). 아래 끝을 바닥에서 sink(m)만큼 묻고, 솟는 동안 가로는 from배에서 1배로 는다.
 * 풀린 뒤 늘어지면 키가 sag만큼 낮아지고 fade만큼 흐려진다.
 */
const BUSH = { sink: 0.03, from: 0.85, sag: 0.18, fade: 0.55 };
/**
 * 길의 덫을 덤불 그림으로 그릴 때(frames.trapBushArt, 2026-12-14). 초록 덤불만 층마다 둘씩 겹쳐 덫의 키만큼 쌓는다(PLAN 5절).
 * backShade는 뒷줄 덤불을 어둡게 하는 곱이고,
 * shiver는 묶은 동안 떠는 폭(m), from은 솟기 시작할 때 덤불 한 장의 크기다(다 솟으면 1). 덤불마다 기울어 있어
 * 높이만 줄이면 가는 막대처럼 눌려 보여서, 솟는 동안에는 가로세로를 같은 비율로 키운다.
 */
const ROAD_BUSH = { backShade: 0xb3b3b3, shiver: 0.015, from: 0.3 };
/**
 * 숨은 덫이 들썩일 때(Trap.stirring, 2026-12-14 팀 회의). 덤불 끝이 키의 peek만큼 땅 위로 나와 jitter(m) 폭으로 hz번 떨고,
 * 흙 알갱이 grains개가 뿌리 둘레 spread(m) 안에서 hop(m)까지 튀었다 떨어진다. ease초에 걸쳐 들썩임이 붙고 가라앉는다.
 */
const STIR = { peek: 0.22, jitter: 0.025, hz: 22, grains: 7, spread: 0.32, hop: 0.2, grain: 0.022, period: 0.5, ease: 0.15 };
/**
 * 바위가 구르기 전에 흔들릴 때(warning, 2026-12-14 팀 회의). 좌우로 amplitude(m) 폭, hz번 떨며 그만큼 제자리에서 구르다 말고,
 * 밑동 양옆에 먼지가 dust만큼 인다. 끝으로 갈수록 세진다.
 */
const ROCK_SHIVER = { amplitude: 0.035, hz: 16, dust: 0.55 };
/**
 * 덩굴을 쏘는 장치의 몸(새 계획 8.2의 #9). 길의 덫과 같은 초록 덤불을 더 높이(SHOOTER_HEIGHT) 쌓는다.
 * 예고하는 동안에는 보스처럼 쏘는 쪽의 반대로 lean(라디안)만큼 젖혀지고 swell만큼 부풀며 shiver(m) 폭으로 떤다. 뒷줄 덤불이 보스의 예고와
 * 같은 박자로 주황으로 번쩍이고, 덩굴이 나갈 자리에 mouth(m) 크기의 빛이 모인다. ease초에 걸쳐 제 모습으로 돌아온다.
 */
const SHOOTER = { lean: 0.16, swell: 0.1, shiver: 0.012, shiverHz: 18, mouth: 0.16, mouthAhead: 0.3, ease: 0.2 };
/** 덤불 무더기 하나의 배치와 그림 */
interface Clump {
  pieces: readonly BushWallPiece[];
  images: Phaser.GameObjects.Image[];
}
/** 덩굴을 쏘는 장치 하나의 그림 상태 */
interface ShooterLook {
  /** 덤불 그림을 껐을 때 그리는 꼬투리 */
  pod: PropSurface;
  clump?: Clump;
  /** 예고가 오른 정도(0~1). 쏜 뒤에는 조금씩 가라앉는다 */
  charge: number;
}

/** 덫 하나의 그림 상태 */
interface PlantLook {
  stand: PropSurface;
  back: PropSurface;
  front: PropSurface;
  /** 솟은 정도, 늘어진 정도(0~1) */
  grown: number;
  droop: number;
  /** 묶은 뒤 지난 시간(초)과 조이는 정도(0~1) */
  held: number;
  squeeze: number;
  /** 지난 프레임의 남은 묶임 시간과 묶고 있었는지 */
  remaining: number;
  holding: boolean;
  /** 말리는 쪽. 처음 보일 때 토리가 있는 쪽으로 정한다(0은 아직 정하지 않음). */
  curl: 1 | -1 | 0;
  /** 이번 프레임에 그렸는지. 보스가 깐 덫은 사라지므로, 그리지 않은 것은 치운다. */
  seen: boolean;
  /** 덩굴 그림 한 장(frames.bushArt, frames.trapBushArt). 바람에 휘도록 그물에 입힌다 */
  vine?: Phaser.GameObjects.Mesh2D;
  /** 숨은 덫이 들썩이는 정도(0~1) */
  stir: number;
}

/** 바위 하나의 그림 상태 */
interface RockLook {
  surface: PropSurface;
  dust: number;
  seed: number;
}

export class HazardView {
  private readonly scene: Phaser.Scene;
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly trap: Phaser.GameObjects.Graphics;
  private readonly wrap: Phaser.GameObjects.Graphics;
  private readonly mash: Phaser.GameObjects.Graphics;
  private time = 0;
  private pulse = 0;
  private pulses = 0;
  private readonly plants = new Map<Trap, PlantLook>();
  private readonly rocks = new Map<Boulder, RockLook>();
  private readonly shooters = new Map<Launcher, ShooterLook>();
  /** 날아가는 덩굴의 캔버스. 덩굴 수만큼 늘린다. */
  private readonly darts: PropSurface[] = [];
  private dartCount = 0;
  /** 떨어지는 바위 조각의 캔버스. 조각 수만큼 늘린다. */
  private readonly chips: PropSurface[] = [];
  private chipCount = 0;
  /** 날아온 덩굴에 묶였을 때 감긴 줄기 */
  private readonly bound: { back: PropSurface; front: PropSurface };
  private boundFor = 0;

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.scene = scene;
    this.sim = sim;
    this.config = config;
    this.trap = scene.add.graphics().setDepth(DEPTH.trap);
    this.wrap = scene.add.graphics().setDepth(DEPTH.wrap);
    this.mash = scene.add.graphics().setDepth(DEPTH.mash);
    this.bound = { back: new PropSurface(scene, SURFACE.wrap, DEPTH.wrapBack), front: new PropSurface(scene, SURFACE.wrap, DEPTH.wrap) };
  }

  update(dt: number): void {
    this.time += dt;
    for (const g of [this.trap, this.wrap, this.mash]) g.clear();
    const { hazards } = this.sim;
    for (const look of this.plants.values()) look.seen = false;
    this.dartCount = 0;
    this.chipCount = 0;
    for (const trap of hazards.traps) this.drawTrap(trap, dt);
    for (const launcher of hazards.launchers) this.drawLauncher(launcher, dt);
    for (const flying of hazards.vines) this.drawVine(flying);
    for (const drop of hazards.rockDrops) {
      if (drop.rock) this.drawRock(drop.rock);
      this.drawDropWarning(drop.warning(this.config), drop.data.y);
    }
    // 날아온 덩굴에 묶였을 때도 덫과 같게 감아 오른다. 덫에도 묶여 있으면 덫이 그린다.
    this.drawBound(hazards.vineBind > 0 && !hazards.traps.some(({ phase }) => phase === 'holding'), dt);
    for (const boulder of hazards.boulders) this.drawBoulder(boulder, dt);
    for (const duel of this.sim.duels) this.drawBossVines(duel, dt);
    this.drawMash(dt);
    // 이번 프레임에 없던 덫(보스의 덫이 사라졌다)과 남는 덩굴 캔버스를 치운다
    for (const [trap, look] of this.plants) {
      if (look.seen) continue;
      for (const surface of [look.stand, look.back, look.front]) surface.destroy();
      look.vine?.destroy();
      this.plants.delete(trap);
    }
    for (let i = this.dartCount; i < this.darts.length; i += 1) this.darts[i].hide();
    for (let i = this.chipCount; i < this.chips.length; i += 1) this.chips[i].hide();
  }

  // ---- 보스의 덩굴과 덫(묶음 하) ----

  /**
   * 보스가 깐 덫은 바닥을 기는 줄기 하나로 그린다(걸리는 폭이 넓어 선 식물로는 그 폭을 보여 줄 수 없다). 날아가는 덩굴, 2페이즈의 바위 조각,
   * 세 예고 표시를 더한다.
   */
  private drawBossVines(duel: Duel, dt: number): void {
    for (const snare of duel.snares) this.drawTrap(snare.trap, dt);
    for (const flying of duel.vines) this.drawVine(flying);
    for (const rock of duel.rocks) this.drawRock(rock);
    const on = Math.floor(this.time * WARN.hz * 2) % 2 === 0;
    this.drawDropWarning(duel.rockWarning, duel.data.floorY);
    // 첫 전투 상대가 내려설 자리. 위에서 떨어지는 바위 조각의 표시와 같은 띠와 빛기둥이다(위에서 무엇이 떨어진다는 같은 뜻)
    const slam = duel.slamWarning;
    if (slam) {
      const alpha = (0.35 + 0.55 * Math.min(1, slam.progress)) * (on ? 1 : 0.55);
      const y = duel.data.floorY;
      const top = y - (duel.opponent.attack?.leapHeight ?? 0) - duel.opponent.height;
      const left = slam.x - slam.width / 2;
      this.trap.fillStyle(WARN.color, alpha * DROP_BEAM);
      this.trap.fillRect(toPx(left), toPx(top), toPx(slam.width), toPx(y - top));
      this.trap.fillStyle(WARN.color, alpha);
      this.trap.fillRect(toPx(left), toPx(y - WARN.band), toPx(slam.width), toPx(WARN.band));
    }
    // 보스의 번지는 가시는 view/arenaView.ts가 그린다
    for (const wave of duel.devices ? [] : duel.waves) this.drawWave(wave.x, wave.direction, duel.data.floorY, wave.travelled, duel.opponent.data.wave);
    // 보스의 예고는 그 패턴의 색으로 띄운다. 짝이 없는 패턴이면 길의 장치와 같은 주황이다
    const { weakness } = duel.opponent;
    const theme = weakness ? matchColor(this.config, weakness) : WARN.color;
    const snare = duel.snareWarning;
    if (snare) {
      const alpha = (0.35 + 0.55 * Math.min(1, snare.progress)) * (on ? 1 : 0.55);
      const y = duel.data.floorY;
      const left = snare.x - snare.width / 2;
      this.trap.fillStyle(theme, alpha);
      this.trap.fillRect(toPx(left), toPx(y - WARN.band), toPx(snare.width), toPx(WARN.band));
      const spikes = Math.max(3, Math.round(snare.width / 0.3));
      const height = WARN.spike * Math.min(1, snare.progress);
      this.trap.lineStyle(toPx(WARN.line), theme, alpha);
      for (let i = 0; i < spikes; i += 1) {
        const x = left + ((i + 0.5) / spikes) * snare.width;
        strokeLine(this.trap, [px({ x, y }), px({ x, y: y - height })]);
      }
    }
    const shot = duel.shotWarning;
    if (shot) this.drawShotWarning(shot, shot.direction, WARN.reach, shot.progress, theme);
  }

  /**
   * 바위 조각이 떨어질 자리. 닿을 면(바닥이나 위쪽 발판)에 깜빡이는 띠를, 떨어질 길에 조각의 폭만 한 옅은 빛기둥과 위에서 내려오는
   * 점선을 띄운다(점선은 덩굴 쏘기와 같은 뜻이다). 빛기둥은 토리 뒤에, 점선은 토리 앞에 온다. 보스의 조각과 길의 조각이 함께 쓴다.
   */
  private drawDropWarning(drop: { x: number; y: number; width: number; progress: number } | null, floorY: number): void {
    if (!drop) return;
    const on = Math.floor(this.time * WARN.hz * 2) % 2 === 0;
    const alpha = (0.35 + 0.55 * Math.min(1, drop.progress)) * (on ? 1 : 0.55);
    const top = floorY - this.config.bossRock.dropHeight;
    const left = drop.x - drop.width / 2;
    this.trap.fillStyle(WARN.color, alpha * DROP_BEAM);
    this.trap.fillRect(toPx(left), toPx(top), toPx(drop.width), toPx(drop.y - top));
    this.trap.fillStyle(WARN.color, alpha);
    this.trap.fillRect(toPx(left), toPx(drop.y - WARN.band), toPx(drop.width), toPx(WARN.band));
    this.wrap.lineStyle(toPx(WARN.line), WARN.color, alpha);
    for (let y = drop.y - WARN.band - WARN.gap; y > top; y -= WARN.dash + WARN.gap) {
      strokeLine(this.wrap, [px({ x: drop.x, y }), px({ x: drop.x, y: Math.max(top, y - WARN.dash) })]);
    }
  }

  /** 덩굴이 날아갈 높이에 reach(m)만큼 깜빡이는 점선. 보스와 길의 장치가 함께 쓴다. */
  private drawShotWarning(from: Point, direction: 1 | -1, reach: number, progress: number, color: number = WARN.color): void {
    const on = Math.floor(this.time * WARN.hz * 2) % 2 === 0;
    const alpha = (0.3 + 0.6 * Math.min(1, progress)) * (on ? 1 : 0.5);
    this.wrap.lineStyle(toPx(WARN.line), color, alpha);
    for (let d = 0; d < reach; d += WARN.dash + WARN.gap) {
      const a = from.x + direction * d;
      const b = from.x + direction * Math.min(reach, d + WARN.dash);
      strokeLine(this.wrap, [px({ x: a, y: from.y }), px({ x: b, y: from.y })]);
    }
  }

  /** 땅을 타고 가는 충격파 하나. x는 가운데, direction은 가는 쪽, floorY는 바닥 윗면이다. 토리 앞에 그린다. */
  private drawWave(x: number, direction: 1 | -1, floorY: number, travelled: number, { width, height }: { width: number; height: number }): void {
    const g = this.wrap;
    const back = x - (direction * width) / 2;
    // 지나간 자리의 먼지. 뒤로 갈수록 흐리다
    for (let i = 0; i < 3; i += 1) {
      const at = back - direction * (i + 0.5) * WAVE.dust;
      g.fillStyle(INK.haze, WAVE.dustAlpha * (1 - i / 3));
      g.fillCircle(toPx(at), toPx(floorY - WAVE.dust * 0.6), toPx(WAVE.dust * (1 - i * 0.2)));
    }
    for (let i = 0; i < WAVE.shards; i += 1) {
      const share = (i + 1) / WAVE.shards;
      // 조각마다 높이가 조금씩 떨린다. 간 거리로 정해 그릴 때마다 같다
      const wobble = Math.sin(travelled * WAVE.flicker + i * 2.1) * WAVE.jitter;
      const top = floorY - height * (0.45 + 0.55 * share) - wobble;
      const left = back + direction * (width * (i / WAVE.shards));
      const right = left + direction * (width / WAVE.shards) * 1.3;
      const peak = { x: (left + right) / 2 + direction * WAVE.lean, y: top };
      const points = [{ x: left, y: floorY }, peak, { x: right, y: floorY }];
      g.fillStyle(INK.dark, 1);
      g.fillTriangle(toPx(points[0].x), toPx(points[0].y), toPx(peak.x), toPx(peak.y), toPx(points[2].x), toPx(points[2].y));
      g.lineStyle(toPx(WAVE.rimWidth), INK.rim, 0.9);
      strokeLine(g, [px(points[0]), px(peak), px(points[2])]);
    }
  }

  /** 날아가는 덩굴(art/vineShot.ts). 토리 앞에 그린다. 보스와 길의 장치가 같은 덩굴을 쏜다. */
  private drawVine(flying: Vine): void {
    const size = this.config.bossVine;
    const box = flying.box(size);
    const { direction } = flying;
    const [tail, head] = direction > 0 ? [box.left, box.right] : [box.right, box.left];
    if (this.dartCount >= this.darts.length) this.darts.push(new PropSurface(this.scene, SURFACE.dart, DEPTH.wrap));
    const surface = this.darts[this.dartCount];
    this.dartCount += 1;
    const center = { x: (box.left + box.right) / 2, y: flying.y };
    const light = flying.weakness ? matchColor(this.config, flying.weakness) : undefined;
    surface.show(center, () => vineShotPaints({ x: tail, y: flying.y }, { x: head, y: flying.y }, size.thickness, this.time, light), this.config.look.detail);
  }

  /**
   * 떨어지는 바위 조각. 구르는 바위의 그림을 조각의 크기로 그린다. 닿아 부서지면 작은 조각 셋이 튀고 먼지가 일며 흐려진다.
   * 토리 앞에 그린다.
   */
  private drawRock(rock: Rock): void {
    if (this.chipCount >= this.chips.length) this.chips.push(new PropSurface(this.scene, SURFACE.chip, DEPTH.boulder));
    const surface = this.chips[this.chipCount];
    this.chipCount += 1;
    const r = this.config.bossRock.size / 2;
    const { x, y, angle, seed } = rock;
    if (rock.broken === null) {
      surface.show({ x, y }, () => boulderPaints({ x, y, radius: r, angle, seed }), this.config.look.detail);
      return;
    }
    const t = clamp01(rock.broken / ROCK_BREAK_SECONDS);
    surface.show(
      { x, y },
      () => [
        ...dustPaints(x, y + r, r * CHIP.dust, 1 - t, this.time),
        ...[-1, 0, 1].flatMap((side) =>
          boulderPaints({
            x: x + side * t * CHIP.spread,
            y: y + r * 0.5 - Math.sin(Math.PI * t) * CHIP.hop * (1 + 0.4 * Math.abs(side)),
            radius: r * CHIP.piece * (1 - 0.4 * t),
            angle: angle + side * t * 3,
            seed: seed + side + 1,
          }),
        ),
      ],
      this.config.look.detail,
      1 - t * t,
    );
  }

  destroy(): void {
    for (const g of [this.trap, this.wrap, this.mash]) g.destroy();
    for (const look of this.plants.values()) {
      for (const surface of [look.stand, look.back, look.front]) surface.destroy();
      look.vine?.destroy();
    }
    for (const look of this.rocks.values()) look.surface.destroy();
    for (const surface of [...this.darts, ...this.chips, this.bound.back, this.bound.front]) surface.destroy();
    for (const look of this.shooters.values()) {
      look.pod.destroy();
      for (const image of look.clump?.images ?? []) image.destroy();
    }
    this.shooters.clear();
    this.plants.clear();
    this.rocks.clear();
  }

  // ---- #9의 덩굴을 쏘는 장치(묶음 너) ----

  /**
   * 길의 덫과 같은 초록 덤불을 더 크게 쌓은 몸(SHOOTER)이 예고하는 동안 젖혀지며 번쩍이고, 덩굴이 날아갈 높이에 날아갈 거리만큼
   * 점선을 띄운다(보스의 덩굴 쏘기와 같은 표시). 덤불 그림을 껐거나 불러오지 못했으면 코드로 그린 꼬투리(art/plant.ts의 podPaints)다.
   */
  private drawLauncher(launcher: Launcher, dt: number): void {
    const { x, y, direction, range } = launcher.data;
    const warning = launcher.warning(this.config);
    const muzzle = launcher.muzzle(this.config);
    let look = this.shooters.get(launcher);
    if (!look) {
      look = { pod: new PropSurface(this.scene, SURFACE.pod, DEPTH.plant), charge: 0 };
      this.shooters.set(launcher, look);
    }
    look.charge = warning ?? approach(look.charge, 0, dt / SHOOTER.ease);
    if (warning !== null) this.drawShotWarning({ x: x + direction * 0.4, y: muzzle.y }, direction, range - 0.4, warning);
    if (this.config.frames.trapBushArt && artReady(this.scene, BUSH_ART)) {
      look.pod.hide();
      this.drawShooter(look, launcher, warning);
      return;
    }
    for (const image of look.clump?.images ?? []) image.setVisible(false);
    look.pod.show(
      { x, y: y - 0.45 },
      () => podPaints({ x, y, direction, mouth: y - muzzle.y, warning: warning ?? 0, time: this.time }),
      this.config.look.detail,
      1,
      warning === null ? Math.floor(this.time * IDLE_HZ) : null,
    );
  }

  /** 장치의 덤불 몸. warning은 예고가 지나간 정도(예고가 아니면 null)다. */
  private drawShooter(look: ShooterLook, launcher: Launcher, warning: number | null): void {
    const { id, x, y, direction } = launcher.data;
    const { charge } = look;
    look.clump ??= this.makeClump(id, SHOOTER_HEIGHT);
    const sway = (this.config.hazard.vineSway / SHOOTER_HEIGHT) * windAt(this.time, x, this.config.hazard.vineSwayHz);
    const shake = SHOOTER.shiver * charge * Math.sin(this.time * SHOOTER.shiverHz * Math.PI * 2);
    placeClump(look.clump, { x, y }, { lean: sway - direction * SHOOTER.lean * charge, shake, size: 1 + SHOOTER.swell * charge });
    const on = warning !== null && Math.floor(this.time * WARN.hz * 2) % 2 === 0;
    look.clump.pieces.forEach(({ back }, i) => {
      if (!back) return;
      const image = look.clump!.images[i];
      if (on) image.setTint(mix(INK.dark, WARN.color, 0.35 + 0.65 * charge)).setTintMode(Phaser.TintModes.FILL);
      else image.setTint(ROAD_BUSH.backShade).setTintMode(Phaser.TintModes.MULTIPLY);
    });
    if (charge <= 0.01) return;
    const mouth = { x: x + direction * SHOOTER.mouthAhead, y: launcher.muzzle(this.config).y };
    for (const [size, alpha] of [[1, 0.25], [0.6, 0.4], [0.3, 0.8]] as const) {
      this.wrap.fillStyle(WARN.color, alpha * charge);
      this.wrap.fillCircle(toPx(mouth.x), toPx(mouth.y), toPx(SHOOTER.mouth * size * (0.5 + 0.5 * charge)));
    }
  }

  // ---- 덫 ----

  private plantOf(trap: Trap): PlantLook {
    let look = this.plants.get(trap);
    if (!look) {
      const { scene } = this;
      look = {
        // 기는 덩굴은 덫의 폭보다 양 끝의 말린 덩굴손만큼 더 뻗는다. 캔버스가 좁으면 끝이 잘린다
        stand: new PropSurface(scene, trap.standing ? SURFACE.plant : Math.max(SURFACE.creeper, trap.data.width + 0.8), DEPTH.plant),
        back: new PropSurface(scene, SURFACE.wrap, DEPTH.wrapBack),
        front: new PropSurface(scene, SURFACE.wrap, DEPTH.wrap),
        grown: 0,
        droop: 0,
        held: 0,
        squeeze: 0,
        remaining: 0,
        holding: false,
        curl: 0,
        seen: false,
        stir: 0,
      };
      this.plants.set(trap, look);
    }
    return look;
  }

  /**
   * 덫 하나. 길의 덫은 한 자리에 선 식물이고(TrapData.height), 보스가 깐 덫은 바닥을 기는 줄기다. 숨어 있던 덫은 드러날 때 솟아오른다.
   * 기다리는 동안에는 바람에 작게 흔들리기만 하고 토리가 다가와도 반응하지 않는다(2026-12-16 사용자 지시). 걸리면 줄기가 토리의 몸통을 감아 오르고,
   * 풀리면 늘어져 빛이 꺼졌다가 토리가 벗어나면 다시 일어선다.
   */
  private drawTrap(trap: Trap, dt: number): void {
    const look = this.plantOf(trap);
    look.seen = true;
    if (!trap.revealed) {
      for (const surface of [look.back, look.front]) surface.hide();
      // 숨은 덫에 토리가 다가오면 땅이 들썩이며 덤불 끝이 떨고 흙이 튄다(2026-12-14 팀 회의, 조짐). 묶을 때 다 솟는다
      look.stir = approach(look.stir, trap.stirring ? 1 : 0, dt / STIR.ease);
      if (look.stir > 0.001 && trap.standing) this.drawStir(look, trap);
      else {
        look.stand.hide();
        look.vine?.setVisible(false);
      }
      return;
    }
    // 들썩이던 덫이 묶으며 드러나면, 내밀었던 끝(STIR.peek)에서 이어 솟는다. grown 0.08이 솟은 정도 0.22다
    if (look.stir > 0) look.grown = Math.max(look.grown, 0.08 * look.stir);
    look.stir = 0;
    const { tori } = this.sim;
    const { detail } = this.config.look;
    const holding = trap.phase === 'holding';
    const spent = trap.phase === 'spent';
    look.grown = Math.min(1, look.grown + dt / PLANT.grow);
    // 풀리는 순간에는 감겨 있던 줄기가 반쯤 늘어진 데서 시작한다
    if (look.holding && !holding) look.droop = Math.max(look.droop, 0.4);
    look.droop = approach(look.droop, spent ? 1 : 0, dt / (spent ? PLANT.droop : PLANT.rise));
    // 막 묶었을 때와, 꼬리 공격으로 묶인 시간이 깎일 때 한 번 조인다
    if (holding && (!look.holding || look.remaining - trap.remaining > 0.1)) look.squeeze = 1;
    look.squeeze = Math.max(0, look.squeeze - dt / 0.25);
    look.held = holding ? look.held + dt : 0;
    look.remaining = trap.remaining;
    look.holding = holding;
    const root = trap.root;
    const away = tori.position.x - root.x;
    if (look.curl === 0) look.curl = away <= 0 ? -1 : 1;
    const time = this.time + root.x;
    const glow = spent ? 0.12 + 0.5 * (1 - look.droop) : PLANT.glow;

    if (!trap.standing) {
      if (this.drawBushes(look, trap)) look.stand.hide();
      else {
        const [first, last] = [trap.ground[0], trap.ground[trap.ground.length - 1]];
        const center = { x: (first.x + last.x) / 2, y: root.y - 0.5 };
        look.stand.show(center, () => creeperPaints({ ground: trap.ground, grow: look.grown, glow: holding ? 1 : glow, droop: look.droop, time }), detail);
      }
      if (holding) this.showWrap(look, { x: tori.position.x - tori.facing * 0.2, y: root.y }, false, 0.6);
      else for (const surface of [look.back, look.front]) surface.hide();
      return;
    }
    const height = (trap.data.height ?? 0.6) + PLANT.above;
    // 덤불 그림(frames.trapBushArt). 덤불은 묶는 동안에도 그 자리에 있고, 몸통을 감는 줄기만 덤불에서 올라온다
    const rise = 1 - (1 - clamp01(look.grown)) ** 3;
    const shiver = holding ? ROAD_BUSH.shiver * look.squeeze * Math.sin(this.time * 40) : 0;
    if (this.drawStanding(look, trap, rise, shiver)) {
      look.stand.hide();
      if (holding) this.showWrap(look, root, false, height);
      else for (const surface of [look.back, look.front]) surface.hide();
      return;
    }
    if (holding) {
      look.stand.hide();
      this.showWrap(look, root, true, height);
      return;
    }
    for (const surface of [look.back, look.front]) surface.hide();
    const [first, last] = [trap.ground[0], trap.ground[trap.ground.length - 1]];
    const slope = Math.atan2(last.y - first.y, last.x - first.x);
    const lean = this.config.hazard.vineSway * windAt(this.time, root.x, this.config.hazard.vineSwayHz);
    const coil = 1 + 0.03 * Math.sin(time * 2.3);
    const curl = look.curl || 1;
    // 다 자라 가만히 기다리는 동안에는 드문드문 칠한다
    const idle = look.grown >= 1 && look.droop <= 0;
    look.stand.show(
      { x: root.x, y: root.y - 0.75 },
      () => plantPaints({ root, height, curl, grow: look.grown, coil, lean, glow, droop: look.droop, time, slope }),
      detail,
      1,
      idle ? Math.floor(this.time * IDLE_HZ) : null,
    );
  }

  /**
   * 바닥에 눕은 덫(#2의 덫과 보스가 깐 덫)을 덩굴 한 덩이로 그린다(2026-12-16 연출 담당). 걸리는 폭에 맞춰 놓고, 덫마다 뒤집는 쪽을 바꾼다. 드러나면 바닥에서 솟고, 풀린 뒤에는 낮아지며 흐려진다.
   * 설정의 frames.bushArt를 껐거나 그림을 아직 불러오지 못했으면 그리지 않고 false를 내, 예전처럼 바닥을 기는 줄기로 그리게 한다.
   */
  private drawBushes(look: PlantLook, trap: Trap): boolean {
    if (!this.config.frames.bushArt || !artReady(this.scene, BUSH_ART) || !artReady(this.scene, VINE_MOVE)) {
      look.vine?.setVisible(false);
      return false;
    }
    const piece = BUSH_ART[0];
    const { data } = trap;
    const scale = toPx(data.width) / piece.width;
    const rise = 1 - (1 - clamp01(look.grown)) ** 3;
    // 그림의 왼쪽 끝이 덫의 왼쪽 끝에 온다. 뿌리(hold)가 그림의 가운데라 덫의 가운데에 놓는 것과 같다
    const x = data.x + data.width * (piece.hold.x / piece.width - 0.5);
    this.placeVine(look, trap, { x, y: data.y + BUSH.sink }, scale * (BUSH.from + (1 - BUSH.from) * rise), scale * rise);
    return true;
  }

  /**
   * 덩굴 그림 한 장을 뿌리(root)에 놓고 바람에 휘게 한다(view/vineSway.ts). 뿌리는 땅에 붙어 있고 꼭대기가 hazard.vineSway(m)만큼 흔들린다.
   * 풀린 뒤 늘어진 동안에는 낮아지며 흐려진다.
   */
  private placeVine(look: PlantLook, trap: Trap, root: Point, scaleX: number, scaleY: number): void {
    const number = Number(/(\d+)$/.exec(trap.data.id)?.[1] ?? 1);
    const { vineSway, vineSwayHz } = this.config.hazard;
    const vertices = vineMeshVertices(this.time, trap.root.x, vineSwayHz, swayInArtPx(vineSway, scaleX, toPx(1)), number % 2 === 0);
    const key = this.vineKey(trap);
    look.vine ??= this.scene.add.mesh2d(0, 0, key, vertices, [...VINE_MESH_INDICES], true).setDepth(DEPTH.plant);
    look.vine.vertices = vertices;
    look.vine
      .setTexture(key)
      .setPosition(toPx(root.x), toPx(root.y))
      .setScale(scaleX, scaleY * (1 - BUSH.sag * look.droop))
      .setAlpha(1 - BUSH.fade * look.droop)
      .setVisible(true);
  }

  /** 덩굴 그림의 텍스처. 토리를 묶는 동안에는 움직이는 그림(VINE_MOVE)을 차례로 띄운다(2026-12-16 연출 담당) */
  private vineKey(trap: Trap): string {
    if (trap.phase !== 'holding') return BUSH_ART[0].key;
    return VINE_MOVE[Math.floor(this.time / VINE_MOVE_SECONDS) % VINE_MOVE.length].key;
  }

  /**
   * 길의 덫(한 자리에 선 식물)을 덩굴 그림 한 장으로 그린다(frames.trapBushArt). 가만히 있는 덩굴의 키가 덫의 키(TrapData.height)에
   * PLANT.above를 더한 것과 같아서, 그 위로 뛰면 걸리지 않는다는 것이 보인다(2026-12-16 연출 담당). 묶는 동안에는 덩굴이 꿈틀댄다.
   * rise는 솟은 정도(0~1)라 뿌리에서 위로 펴지고, shake는 좌우로 떠는 거리(m)다.
   * 풀린 뒤에는 보스의 덤불처럼 낮아지며 흐려진다. 설정을 껐거나 그림을 불러오지 못했으면 그리지 않고 false를 낸다.
   */
  private drawStanding(look: PlantLook, trap: Trap, rise: number, shake: number): boolean {
    if (!this.config.frames.trapBushArt || !artReady(this.scene, BUSH_ART) || !artReady(this.scene, VINE_MOVE)) {
      look.vine?.setVisible(false);
      return false;
    }
    const piece = BUSH_ART[0];
    const height = (trap.data.height ?? 0.6) + PLANT.above;
    const scale = toPx(height) / (piece.hold.y - VINE_TOP);
    const grow = ROAD_BUSH.from + (1 - ROAD_BUSH.from) * rise;
    this.placeVine(look, trap, { x: trap.root.x + shake, y: trap.root.y + BUSH.sink }, scale * (BUSH.from + (1 - BUSH.from) * grow), scale * grow);
    return true;
  }

  /** 덩굴을 쏘는 장치의 덤불 그림을 만든다. 같은 깊이에서는 만든 차례로 그려지므로 배치의 차례(뒷줄 먼저)대로 만들어 앞줄이 앞에 온다. */
  private makeClump(id: string, height: number): Clump {
    const pieces = bushWallLayout(id, height, 0);
    const images = pieces.map((piece) => {
      const image = this.scene.add.image(0, 0, BUSH_ART[piece.art].key).setDepth(DEPTH.plant).setFlipX(piece.flip).setVisible(false);
      if (piece.back) image.setTint(ROAD_BUSH.backShade).setTintMode(Phaser.TintModes.MULTIPLY);
      return image;
    });
    return { pieces, images };
  }

  /**
   * 숨은 덫이 들썩이는 모습(Trap.stirring). 덤불 끝(덤불 그림을 끄면 식물 끝)이 키의 STIR.peek만큼 땅 위로 나와 좌우로 떨고,
   * 뿌리 둘레에서 흙 알갱이가 튀었다 떨어진다. 화면 흔들림과 땅 울림은 RoomScene이 맡는다.
   */
  private drawStir(look: PlantLook, trap: Trap): void {
    const { stir } = look;
    const root = trap.root;
    const jitter = STIR.jitter * stir * Math.sin(this.time * STIR.hz * Math.PI * 2);
    const peek = STIR.peek * stir * (0.85 + 0.15 * Math.sin(this.time * 9));
    if (this.drawStanding(look, trap, peek, jitter)) look.stand.hide();
    else {
      const height = (trap.data.height ?? 0.6) + PLANT.above;
      const curl = look.curl || 1;
      look.stand.show(
        { x: root.x, y: root.y - 0.75 },
        () => plantPaints({ root, height, curl, grow: peek, coil: 1, lean: jitter, glow: 0.62, droop: 0, time: this.time, slope: 0 }),
        this.config.look.detail,
      );
    }
    // 흙 알갱이. 알갱이마다 STIR.period초에 한 번 뿌리 둘레에서 튀어 오른다
    const g = this.wrap;
    for (let k = 0; k < STIR.grains; k += 1) {
      const age = (this.time / STIR.period + k / STIR.grains + 0.37 * ((k * 7) % 5)) % 1;
      const side = ((k * 5) % STIR.grains) / (STIR.grains - 1) - 0.5;
      const x = root.x + side * 2 * STIR.spread + side * 0.12 * age;
      const y = root.y - 4 * STIR.hop * stir * age * (1 - age);
      g.fillStyle(k % 2 === 0 ? INK.dark : INK.moss, (1 - age) * stir);
      g.fillCircle(toPx(x), toPx(y), toPx(STIR.grain * (1 - 0.4 * age)));
    }
  }

  /** 묶인 토리의 몸통을 감은 줄기. root는 줄기가 올라오는 자리(없으면 null), mound는 뿌리에 밑동을 그릴지다. */
  private showWrap(look: { back: PropSurface; front: PropSurface; held: number; squeeze: number }, root: Point | null, mound: boolean, height: number): void {
    const { torso } = this.sim.toriLook();
    const { detail } = this.config.look;
    const radius = this.config.torso.thickness / 2;
    let made: { back: Paint[]; front: Paint[] } | null = null;
    const make = (): { back: Paint[]; front: Paint[] } =>
      (made ??= wrapPaints({
        root,
        mound,
        body: { x: torso.x, y: torso.y },
        tilt: torso.angle,
        radius,
        from: -0.22,
        to: 0.22,
        height,
        grow: look.held / PLANT.wrap,
        squeeze: look.squeeze,
        glow: 1,
        time: this.time,
      }));
    const center = { x: torso.x, y: torso.y - 0.2 };
    look.back.show(center, () => make().back, detail);
    look.front.show(center, () => make().front, detail);
  }

  /** 날아온 덩굴에 묶인 동안. 땅에서 올라온 줄기 없이 몸통만 감는다. */
  private drawBound(on: boolean, dt: number): void {
    if (!on) {
      this.boundFor = 0;
      for (const surface of [this.bound.back, this.bound.front]) surface.hide();
      return;
    }
    const squeeze = Math.max(0, 1 - this.boundFor / 0.25);
    this.boundFor += dt;
    this.showWrap({ ...this.bound, held: this.boundFor, squeeze }, null, false, 0.7);
  }

  // ---- 바위 ----

  /**
   * 구르는 바위. 깎인 면이 구르는 각에 따라 빛을 받고, 구르는 동안 땅에 닿은 자리 뒤로 먼지와 돌 조각이 인다.
   * 토리를 깔고 멈추면 먼지가 가라앉는다. 구르기 직전(warning)에는 제자리에서 떨며 밑동 양옆에 먼지가 인다.
   */
  private drawBoulder(boulder: Boulder, dt: number): void {
    let look = this.rocks.get(boulder);
    if (!look) {
      look = { surface: new PropSurface(this.scene, ROCK.surface * boulder.radius, DEPTH.boulder), dust: 0, seed: this.rocks.size * 7 + 2 };
      this.rocks.set(boulder, look);
    }
    if (boulder.phase === 'gone') {
      look.surface.hide();
      return;
    }
    const rock = look;
    rock.dust = approach(rock.dust, boulder.phase === 'rolling' ? 1 : 0, dt / ROCK.dustSeconds);
    const r = boulder.radius;
    const back = boulder.data.direction > 0 ? -1 : 1;
    const ground = boulder.y + r;
    const warning = boulder.phase === 'warning';
    const warn = warning ? clamp01(boulder.warned / Math.max(this.config.hazard.boulderWarnSeconds, 1e-6)) : 0;
    const shiver = warning ? ROCK_SHIVER.amplitude * (0.3 + 0.7 * warn) * Math.sin(this.time * ROCK_SHIVER.hz * Math.PI * 2) : 0;
    const x = boulder.x + shiver;
    const stir = ROCK_SHIVER.dust * warn;
    // 구르지 않고 먼지도 가라앉은 바위는 자리와 각이 그대로인 동안 다시 칠하지 않는다
    const still = boulder.phase !== 'rolling' && !warning && rock.dust <= 0;
    const stamp = still ? `${boulder.x.toFixed(3)},${boulder.y.toFixed(3)},${boulder.angle.toFixed(3)}` : null;
    rock.surface.show(
      { x: boulder.x + back * r * 0.9, y: boulder.y - r * 0.15 },
      () => [
        // 땅에 닿은 자리의 그늘
        { kind: 'ellipse', x, y: ground - 0.01, rx: r * 0.95, ry: r * 0.14, fill: [[0, 0x000000, 0.5], [1, 0x000000, 0]] },
        ...dustPaints(boulder.x + back * r * ROCK.behind, ground, r, rock.dust, this.time, back),
        ...dustPaints(x - r * 0.45, ground, r * 0.6, stir, this.time, -1),
        ...dustPaints(x + r * 0.45, ground, r * 0.6, stir, this.time, 1),
        ...boulderPaints({ x, y: boulder.y, radius: r, angle: boulder.angle + shiver / r, seed: rock.seed }),
      ],
      this.config.look.detail,
      1,
      stamp,
    );
  }

  // ---- 연타 표시 ----

  /**
   * 길에서 쓰러진 동안 꼬리의 잘릴 자리 위에 고리 게이지와 E 키 그림을 띄운다(PLAN 6.4). 이때 토리는 계산한 꼬리로 그려지므로
   * (ToriView.tailBusy) 계산한 꼬리의 자리에 붙인다.
   */
  private drawMash(dt: number): void {
    const { hazards, tori } = this.sim;
    if (!hazards.mashing) {
      this.pulses = hazards.gauge.count;
      return;
    }
    if (hazards.gauge.count !== this.pulses) this.pulse = PULSE_SECONDS;
    this.pulses = hazards.gauge.count;
    this.pulse = Math.max(0, this.pulse - dt);
    const anchor = tori.tail.cutPoint;
    drawMashMark(this.mash, this.config, {
      at: anchor ?? tori.tail.tip,
      value: hazards.cut ? 1 : hazards.gauge.value,
      fillable: anchor !== null,
      pulse: this.pulse,
      keys: !hazards.cut,
      time: this.time,
    });
  }
}

/**
 * 덤불 무더기를 뿌리(root)에 놓는다. rise는 솟은 정도, shake는 좌우로 떠는 거리(m), lean은 뿌리를 축으로 기우는 각(라디안),
 * sink는 땅 밑으로 내린 깊이(m), droop은 늘어진 정도, size는 전체의 배율이다. 솟는 동안과 늘어진 동안에는 높이를 줄인다.
 */
function placeClump(
  { pieces, images }: Clump,
  root: Point,
  { rise = 1, shake = 0, lean = 0, sink = 0, droop = 0, size = 1 }: { rise?: number; shake?: number; lean?: number; sink?: number; droop?: number; size?: number },
): void {
  const scale = (toPx(1) / ART_PX_PER_M) * BUSH_WALL.scale * size * (ROAD_BUSH.from + (1 - ROAD_BUSH.from) * rise);
  const sag = 1 - BUSH.sag * droop;
  const [cos, sin] = [Math.cos(lean), Math.sin(lean)];
  pieces.forEach((piece, i) => {
    const across = piece.x * size;
    const up = piece.y * size * rise * sag;
    images[i]
      .setPosition(toPx(root.x + across * cos - up * sin + shake), toPx(root.y + across * sin + up * cos + sink))
      .setRotation(piece.angle + lean)
      .setScale(scale, scale * sag)
      .setAlpha(1 - BUSH.fade * droop)
      .setVisible(true);
  });
}

/** 값을 목표로 step만큼 옮긴다 */
function approach(value: number, target: number, step: number): number {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}

/** 방 좌표의 점을 화면 px로 */
export function px({ x, y }: Point): Point {
  return { x: toPx(x), y: toPx(y) };
}

/** 화면 px의 꺾은선을 지금 선 모양으로 긋는다 */
export function strokeLine(g: Phaser.GameObjects.Graphics, points: readonly Point[]): void {
  g.beginPath();
  g.moveTo(points[0].x, points[0].y);
  for (const { x, y } of points.slice(1)) g.lineTo(x, y);
  g.strokePath();
}

/** 덩굴 한 줄기. 어두운 테 위에 몸을 칠하고, 빛이 오는 왼쪽 위에 밝은 줄을 얹는다. scale은 굵기의 배수다. */
export function vine(g: Phaser.GameObjects.Graphics, points: readonly Point[], alpha: number, scale = 1): void {
  if (points.length < 2) return;
  const screen = points.map(px);
  g.lineStyle(toPx(VINE_WIDTH.edge * scale), VINE.edge, alpha);
  strokeLine(g, screen);
  g.lineStyle(toPx(VINE_WIDTH.body * scale), VINE.body, alpha);
  strokeLine(g, screen);
  g.lineStyle(toPx(VINE_WIDTH.light * scale), VINE.light, alpha * 0.9);
  const shift = VINE_WIDTH.body * scale * 0.18;
  strokeLine(
    g,
    points.map(({ x, y }) => px({ x: x - shift, y: y - shift })),
  );
}

/** 덩굴의 가시. 마디마다 바깥쪽으로 작은 세모를 세운다. */
export function thorns(g: Phaser.GameObjects.Graphics, points: readonly Point[], alpha: number): void {
  g.fillStyle(VINE.thorn, alpha);
  for (let i = 1; i < points.length - 1; i += 2) {
    const [a, b] = [points[i - 1], points[i + 1]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const length = Math.hypot(dx, dy) || 1;
    const [nx, ny] = [-dy / length, dx / length];
    const p = points[i];
    const side = i % 4 === 1 ? 1 : -1;
    const base = 0.025;
    const tip = 0.07;
    g.fillTriangle(
      toPx(p.x - (dx / length) * base),
      toPx(p.y - (dy / length) * base),
      toPx(p.x + (dx / length) * base),
      toPx(p.y + (dy / length) * base),
      toPx(p.x + nx * side * tip),
      toPx(p.y + ny * side * tip),
    );
  }
}

/** 두 색 사이 */
export function mix(a: number, b: number, t: number): number {
  const channel = (shift: number): number => {
    const [ca, cb] = [(a >> shift) & 0xff, (b >> shift) & 0xff];
    return Math.round(ca + (cb - ca) * t) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

