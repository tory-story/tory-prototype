import Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import type { MoveName } from '../config/moves';
import type { Point } from '../rooms/rooms';
import type { Simulation } from '../sim/simulation';
import { dashShape } from '../tori/motion';
import { AutoTail } from '../tori/controllers/autoTail';
import { severedPaint, toriPaint } from '../tori/drawing';
import { firstLinkIndex } from '../tori/look';
import type { SeveredLink, TailLink } from '../tori/tail';
import { LegRig } from './legs';
import { PaintSurface } from './paintSurface';
import {
  cutLine,
  drawsFang,
  drawsFrame,
  drawsStrike,
  FANG_MOVE,
  fangCut,
  fangIndex,
  fangSeed,
  footLine,
  FrameClock,
  FrameSettle,
  FrameSprite,
  measureFooting,
  motionOf,
  placeFang,
  placeFrame,
  placeStrike,
  strikeCut,
  strikeSeed,
  strikeShown,
  strikeStartOf,
  strikeTrack,
} from './toriFrames';
import type { FramePlace, Settle, StrikeTrack } from './toriFrames';

/** 잘린 꼬리는 토리 뒤에 온다 */
const DEPTH = { severed: 12, body: 20 };
/** 돌아서는 동안 그림 폭이 0이 되지 않게 남기는 비율 */
const MIN_FLIP = 0.2;
/** 캔버스 한 변(m). 토리는 꼬리를 어느 쪽으로 뻗어도 몸통 가운데에서 1.5m 안에 들고, 잘린 조각은 0.5m 안에 든다. */
const SURFACE = { body: 3.2, severed: 1.4 };
/** 바닥 그림자를 깔 바닥을 몸통 아래로 이만큼(m)까지 찾는다 */
const GROUND_SEARCH = 1.3;
/**
 * 대시의 모습이 따라가는 시간(초). 대시 점프로 대시가 끊겨도 늘이고 숙인 그림이 한 프레임에 돌아가지 않고 이만큼 걸려 돌아간다.
 */
const DASH_LOOK_SECONDS = 0.08;
/** 다시 선 토리가 하얗게 켜졌다 꺼지는 한 번의 길이(초). 0.6초 동안 네 번쯤 번쩍인다. */
const FLASH_BLINK_SECONDS = 0.075;

/**
 * 토리를 그린다. 디자인 담당이 그린 프레임이 있는 움직임(걷기, 걷기 프레임에 멈춰 서는 서 있기와 공중, 자르지 않은 꼬리의 1타,
 * 숨은 무기의 독니 공격)은 그 프레임을 놓고(view/toriFrames.ts), 프레임이 없는 움직임(그 밖의 공격, 쓰러짐, 깔림)은 코드로 그린다.
 * 코드로 그릴 때 무엇을 어디에 칠할지는 src/tori/drawing.ts가 디자인 담당의 그림에서 옮긴 도형과 명암으로 정하고,
 * 여기서는 걸음 계산(LegRig)을 돌리고 그 도형 목록을 캔버스(PaintSurface)에 칠해 화면에 올린다.
 * 어느 움직임을 프레임으로 그릴지는 설정값(config.frames)이 정하고, 통째로 끄면 언제나 코드로 그린다.
 */
export class ToriView {
  private readonly scene: Phaser.Scene;
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly rig = new LegRig();
  private readonly body: PaintSurface;
  private readonly frames: FrameSprite;
  /** 꼬리 공격 1타의 프레임 */
  private readonly strike: FrameSprite;
  /** 숨은 무기의 독니 공격 프레임 */
  private readonly fang: FrameSprite;
  private readonly clock = new FrameClock();
  private readonly settle = new FrameSettle();
  private readonly severed: PaintSurface[] = [];
  /** 대시의 모습(0~1). 늘이고 숙이는 정도다. */
  private dashLook = 0;

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.scene = scene;
    this.sim = sim;
    this.config = config;
    this.body = new PaintSurface(scene, SURFACE.body, DEPTH.body);
    this.frames = new FrameSprite(scene, DEPTH.body);
    this.strike = new FrameSprite(scene, DEPTH.body, 'attack1');
    this.fang = new FrameSprite(scene, DEPTH.body, 'fang');
  }

  update(dt: number): void {
    const { tori } = this.sim;
    const { config } = this;
    // 몸통, 머리, 꼬리의 자세는 시뮬레이션(src/tori/pose.ts)이 만들고, 여기서는 스텝 사이를 보간한 것을 받는다
    const look = this.sim.toriLook();
    const pose = look.torso;
    const side = look.turn >= 0 ? 1 : -1;
    const flip = side * Math.max(MIN_FLIP, Math.abs(look.turn));

    this.rig.update(dt, config, {
      pose,
      arch: look.arch,
      gait: look.gait,
      velocityX: tori.velocity.x,
      turn: look.turn,
      grounded: tori.grounded && !tori.downed,
      downed: tori.downed,
      pinned: tori.pinned,
      groundBelow: (x, y, maxDistance) => this.sim.groundBelow(x, y, maxDistance),
    });

    const { links } = tori.tail;
    const pointed = isPointed(config, links);
    // 잘라 낸 구간 수. 맨 끝 마디의 구간이 자르지 않은 꼬리의 마지막 구간보다 모자란 만큼이다
    const cuts = Math.max(0, config.tail.sections - links[links.length - 1].section);
    const { frames } = config;
    const canvas = this.frames.canvas;
    const manualTail = !(this.sim.controller instanceof AutoTail);
    const use = { manualTail, cuts };
    // 꼬리 공격을 1타 그림으로 그리는 중이면 그 동작과 지난 시간, 칠 쪽, 그림을 넘기는 방식. 1타 그림으로 그리지 않는 동작이거나 그림을 끄면 null이다
    const swing = canvas && this.strike.count > 0 && drawsStrike(frames, use) ? this.strikeMove(frames) : null;
    // 1타 그림의 장. 마지막 장까지 넘기고 몸이 되돌아섰으면 null이고, 남은 동작 동안은 평소의 프레임으로 그린다
    const strikeAt = swing
      ? strikeShown(swing.track, swing.elapsed, strikeStartOf(swing.name, config), frames.attack1Fps, this.strike.count, look.turn * swing.side < 0)
      : null;
    // 자른 꼬리는 그림에서 그 횟수만큼 끊어 그린다(ATTACK1_CUTS)
    const strikeLine = strikeAt === null ? null : strikeCut(strikeAt, cuts);
    // 독니 공격을 프레임으로 그리는 중이면 그 동작의 지난 시간과 무는 쪽, 그리고 지금 보일 장. 자른 꼬리도 프레임에서 끊어 그린다
    const bite = canvas && this.fang.count > 0 && drawsFang(frames, use) ? this.playingMove(FANG_MOVE) : null;
    const fangAt = bite ? fangIndex(bite.elapsed, frames.fangFps, this.fang.count) : null;
    const fangLine = fangAt === null ? null : fangCut(frames, fangAt, cuts);
    const motion = motionOf(
      {
        pinned: tori.pinned,
        downed: tori.downed,
        tailBusy: this.tailBusy(swing !== null || bite !== null),
        grounded: tori.grounded,
        speed: Math.abs(tori.velocity.x),
      },
      frames.walkSpeed,
    );
    // 걷는 동안에만 걷기 프레임을 넘긴다. 코드나 1타 프레임으로 그리는 동안에는 넘기지 않아, 돌아왔을 때 보던 장에서 잇는다.
    this.clock.advance(dt, motion === 'walk' && strikeAt === null && fangAt === null, frames.fps);
    const strikeCanvas = this.strike.canvas;
    const fangCanvas = this.fang.canvas;
    if (bite && fangAt !== null && fangLine !== null && canvas && fangCanvas) {
      // 독니 공격 그림은 무는 쪽을 보는 모습이다. 동작이 시작될 때의 무는 쪽으로 뒤집는다
      const body = this.sim.poseOf(tori.torso);
      const settle = this.settleOn(dt, canvas, body, bite.side);
      const place = this.dashPlace(placeFang(frames, fangCanvas, canvas.width, body, tori.standDistance, bite.side, fangAt, settle), dt);
      this.fang.draw(fangAt, place, config.look.detail, fangLine, fangSeed());
      this.frames.hide();
      this.strike.hide();
      this.body.hide();
    } else if (swing && strikeAt !== null && strikeLine !== null && canvas && strikeCanvas) {
      // 1타 그림은 칠 쪽을 보는 모습에서 시작해 몸을 돌리므로, 돌아서기와 상관없이 동작이 시작될 때의 칠 쪽으로 뒤집는다
      const body = this.sim.poseOf(tori.torso);
      const settle = this.settleOn(dt, canvas, body, swing.side);
      const place = this.dashPlace(placeStrike(frames, strikeCanvas, canvas.width, body, tori.standDistance, swing.side, settle), dt);
      this.strike.draw(strikeAt, place, config.look.detail, strikeLine, strikeSeed(strikeAt));
      this.frames.hide();
      this.fang.hide();
      this.body.hide();
    } else if (canvas && drawsFrame(frames, motion, use)) {
      // 프레임은 보는 쪽이 바뀐 순간 한 번에 뒤집는다. frames.fold를 켜면 코드 그림처럼 돌아서기의 진행을 따라 접힌다.
      const body = this.sim.poseOf(tori.torso);
      const facing = frames.fold ? flip : tori.facing;
      const settle = this.settleOn(dt, canvas, body, facing);
      const index = this.clock.index(this.frames.count);
      const place = this.dashPlace(placeFrame(frames, canvas, body, tori.standDistance, facing, index, settle), dt);
      // 꼬리를 끊은 뒤에 남길 몸 안의 한 점. 몸통 가운데 줄에서 발 줄보다 0.2m 위다(그림 px)
      const seed = { x: frames.centerX, y: footLine(frames, index) - (0.2 * canvas.width) / frames.width };
      this.frames.draw(index, place, config.look.detail, cutLine(frames, cuts) ?? 0, seed);
      this.strike.hide();
      this.fang.hide();
      this.body.hide();
    } else {
      this.frames.hide();
      this.strike.hide();
      this.fang.hide();
      const paints = toriPaint(config, {
        torso: pose,
        head: look.head,
        arch: look.arch,
        flip,
        tailJoints: look.tail,
        tailFirst: firstLinkIndex(config, links[0].section),
        pointed,
        legs: this.rig.legs,
        ground: this.sim.groundBelow(pose.x, pose.y, GROUND_SEARCH),
      });
      this.body.draw(pose, paints, config.look.detail);
    }
    this.flash();
    this.drawSevered();
  }

  /** 땅의 위험에 맞아 다시 선 뒤 hazard.flashSeconds 동안 토리를 하얗게 깜빡인다(새 계획 6.1). 회귀의 어두워짐과 가르려고 밝게 번쩍인다. */
  private flash(): void {
    const since = this.sim.respawnFlash;
    const white = since !== null && Math.floor(since / FLASH_BLINK_SECONDS) % 2 === 0;
    for (const sprite of [this.frames, this.strike, this.fang, this.body]) sprite.whiten(white, Phaser.TintModes.FILL, Phaser.TintModes.MULTIPLY);
  }

  /**
   * 대시하는 동안 걷기 프레임을 앞으로 늘이고 숙인다(PLAN 10절 묶음 타). 대시 프레임이 올 때까지의 자리표시다.
   * 늘이는 정도는 대시의 속도 곡선을 따르고, 키 높이는 넓이가 그대로이게 줄인다.
   */
  private dashPlace(place: FramePlace, dt: number): FramePlace {
    const { motion, facing } = this.sim.tori;
    const { dash } = this.config;
    const target = motion.dashing ? dashShape(motion.dashProgress, this.config) : 0;
    this.dashLook += (target - this.dashLook) * Math.min(1, dt / DASH_LOOK_SECONDS);
    if (this.dashLook < 1e-3) return place;
    const stretch = 1 + dash.stretch * this.dashLook;
    return {
      ...place,
      width: place.width * stretch,
      height: place.height / stretch,
      rotation: place.rotation + facing * ((dash.tiltDeg * Math.PI) / 180) * this.dashLook,
    };
  }

  /**
   * 프레임으로 그리는 동안 그림 속 꼬리 끝(방 좌표, m). 걷기 프레임은 그림에서 잰 끝, 1타 프레임은 장마다 재 둔 끝이다(toriFrames.ts의 ATTACK1_TIPS).
   * 코드로 그리는 동안에는 null이고, 그때는 계산한 꼬리의 끝이 보이는 꼬리 끝이다.
   */
  frameTailTip(): { tip: Point; back: Point } | null {
    return this.strike.tailTip() ?? this.fang.tailTip() ?? this.frames.tailTip();
  }

  destroy(): void {
    for (const surface of [this.body, ...this.severed]) surface.destroy();
    this.frames.destroy();
    this.strike.destroy();
    this.fang.destroy();
  }

  /** 땅에 있으면 뒷발과 앞발 아래의 땅을 재서, 프레임을 땅의 기울기만큼 돌리고 땅까지 내리는 양(PLAN 10절 묶음 자). 걷기 캔버스의 발 자리로 잰다. */
  private settleOn(dt: number, canvas: { width: number; height: number }, body: Point, facing: number): Settle {
    const { tori } = this.sim;
    const { frames } = this.config;
    const footing = measureFooting(frames, canvas, body, tori.standDistance, facing, (x, y, max) => this.sim.groundBelow(x, y, max));
    return this.settle.update(dt, frames, footing, tori.grounded, body.y + tori.standDistance);
  }

  /** 재생 중인 공격 동작이 name이면 그 동작의 지난 시간과 칠 쪽. 다른 동작이거나 공격하지 않으면 null이다. */
  private playingMove(name: string): { elapsed: number; side: 1 | -1 } | null {
    const { controller } = this.sim;
    const playing = controller instanceof AutoTail ? controller.playing : null;
    return playing && playing.name === name ? playing : null;
  }

  /** 재생 중인 꼬리 공격을 1타 그림으로 그린다면 그 동작과 지난 시간, 칠 쪽, 그림을 넘기는 방식(strikeTrack). 아니면 null이다. */
  private strikeMove(frames: GameConfig['frames']): { name: MoveName; elapsed: number; side: 1 | -1; track: StrikeTrack } | null {
    const { controller } = this.sim;
    const playing = controller instanceof AutoTail ? controller.playing : null;
    const track = playing ? strikeTrack(frames, playing.name) : null;
    return playing && track ? { ...playing, track } : null;
  }

  /**
   * 꼬리가 일하는 중인지. 공격 동작을 재생하거나, 무언가를 노리거나 잡고 있거나, 자르려고 키를 누르고 있을 때다.
   * 프레임에는 쉬는 꼬리가 그려져 있어서, 이때는 계산한 꼬리가 보이도록 코드로 그린다(frames.attack을 켜지 않았다면).
   * #2의 첫 절단에서 덫에 묶여 연타하는 동안도 그렇다. 잘리는 것은 계산한 꼬리라, 그림 속 꼬리를 보여 주면 잘린 조각이
   * 엉뚱한 자리에서 떨어진다(known-issues 78번).
   * 1타나 독니 공격을 프레임으로 그리면(strikeFramed) 꼬리는 그 그림에 있고, 마지막 장을 넘긴 뒤의 남은 동작은 평소의 프레임으로 그리므로 공격으로 치지 않는다.
   */
  private tailBusy(strikeFramed: boolean): boolean {
    const { controller, tori } = this.sim;
    const attacking = controller instanceof AutoTail && controller.move !== null && !strikeFramed;
    if (this.sim.hazards.mashing) return true;
    return attacking || controller.target !== null || tori.grab.hooked || tori.grab.holding !== null || this.sim.cutHoldProgress > 0;
  }

  /** 잘린 조각의 관절 자리. 몸 쪽 관절부터 마디마다 먼 끝까지. 마디의 -y가 꼬리 끝 쪽이다. */
  private joints(links: readonly SeveredLink[]): Point[] {
    const half = this.config.tail.linkLength / 2;
    return [this.sim.pointOf(links[0].body, { x: 0, y: half }), ...links.map(({ body }) => this.sim.pointOf(body, { x: 0, y: -half }))];
  }

  /**
   * 잘린 꼬리는 조각마다 캔버스 한 장에, 잘린 순간 보던 쪽 그대로 그린다. 잘린 자리는 평평하고,
   * 조각에 실려 간 회귀 비늘은 꺼진 채로 남는다.
   */
  private drawSevered(): void {
    const { config } = this;
    const pieces = this.sim.severed;
    while (this.severed.length < pieces.length) this.severed.push(new PaintSurface(this.scene, SURFACE.severed, DEPTH.severed));
    this.severed.forEach((surface, i) => {
      const piece = pieces[i];
      if (!piece) {
        surface.hide();
        return;
      }
      const joints = this.joints(piece.links);
      const center = joints[Math.floor(joints.length / 2)];
      const paints = severedPaint(config, joints, firstLinkIndex(config, piece.links[0].section), isPointed(config, piece.links), piece.side);
      surface.draw(center, paints, config.look.detail);
    });
  }
}

/** 맨 끝 마디가 자르지 않은 꼬리의 끝인지 */
function isPointed(config: GameConfig, links: readonly TailLink[]): boolean {
  return links[links.length - 1].section === config.tail.sections;
}
