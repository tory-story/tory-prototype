import Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import type { MoveName } from '../config/moves';
import type { Point } from '../rooms/rooms';
import type { Simulation } from '../sim/simulation';
import { dashShape } from '../tori/motion';
import { AutoTail } from '../tori/controllers/autoTail';
import { toriPaint } from '../tori/drawing';
import { firstLinkIndex, spotPlaces, tailSamples } from '../tori/look';
import type { TailLink } from '../tori/tail';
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
import { stampFrame, ToriFilm } from './toriFilm';
import type { FilmFrame } from './toriFilm';
import { TailLightView } from './tailLightView';
import type { Spine } from './tailLightView';

const DEPTH = { body: 20 };
/** 돌아서는 동안 그림 폭이 0이 되지 않게 남기는 비율 */
const MIN_FLIP = 0.2;
/** 캔버스 한 변(m). 토리는 꼬리를 어느 쪽으로 뻗어도 몸통 가운데에서 1.5m 안에 든다. */
const SURFACE = { body: 3.2 };
/** 바닥 그림자를 깔 바닥을 몸통 아래로 이만큼(m)까지 찾는다 */
const GROUND_SEARCH = 1.3;
/**
 * 대시의 모습이 따라가는 시간(초). 대시가 덫이나 쓰러짐에 끊겨도 늘이고 숙인 그림이 한 프레임에 돌아가지 않고 이만큼 걸려 돌아간다.
 */
const DASH_LOOK_SECONDS = 0.08;
/** 다시 선 토리가 하얗게 켜졌다 꺼지는 한 번의 길이(초). 0.6초 동안 네 번쯤 번쩍인다. */
const FLASH_BLINK_SECONDS = 0.075;
/** 맞아서 다 젖혀졌을 때 그림을 들어 올리는 높이(m)와, 폭을 줄이고 키를 늘리는 비율. 젖혀지며 꼬리 쪽이 땅에 묻히지 않게 조금 든다 */
const FLINCH = { rise: 0.05, narrow: 0.05, tall: 0.06 };

/**
 * 토리를 그린다. 디자인 담당이 그린 프레임이 있는 움직임(걷기, 걷기 프레임에 멈춰 서는 서 있기와 공중, 자르지 않은 꼬리의 1타,
 * 숨은 무기의 독니 공격)은 그 프레임을 놓고(view/toriFrames.ts), 프레임이 없는 움직임(그 밖의 공격, 쓰러짐, 깔림)은 코드로 그린다.
 * 코드로 그릴 때 무엇을 어디에 칠할지는 src/tori/drawing.ts가 디자인 담당의 그림에서 옮긴 도형과 명암으로 정하고,
 * 여기서는 걸음 계산(LegRig)을 돌리고 그 도형 목록을 캔버스(PaintSurface)에 칠해 화면에 올린다.
 * 어느 움직임을 프레임으로 그릴지는 설정값(config.frames)이 정하고, 통째로 끄면 언제나 코드로 그린다.
 */
export class ToriView {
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
  /** 꼬리 가시의 불빛과, 다시 켜질 때의 고리(PLAN 6.2) */
  private readonly lights: TailLightView;
  /** 지난 토리의 그림. 잔상과 되감기가 같은 장을 다시 놓는다(view/recallView.ts) */
  readonly film = new ToriFilm();
  /** 되감는 동안의 토리. 지난 그림을 거꾸로 넘긴다 */
  private readonly runner: Phaser.GameObjects.Image;
  /** 되감는 동안 runner로 놓은 장과 몸통 가운데의 자리 */
  private run: { frame: FilmFrame; at: Point } | null = null;
  /** 대시의 모습(0~1). 늘이고 숙이는 정도다. */
  private dashLook = 0;
  /** 위기 동안 지난 시간(초). 굳은 몸을 조금 떨게 하는 데 쓴다(PLAN 6.4). */
  private trembling = 0;
  /** 꼬리가 짧아진 그림을 모두 만들어 두었는지(prepareCuts) */
  private cutsReady = false;

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.sim = sim;
    this.config = config;
    this.body = new PaintSurface(scene, SURFACE.body, DEPTH.body);
    this.frames = new FrameSprite(scene, DEPTH.body);
    this.strike = new FrameSprite(scene, DEPTH.body, 'attack1');
    this.fang = new FrameSprite(scene, DEPTH.body, 'fang');
    this.lights = new TailLightView(scene, config);
    this.runner = scene.add.image(0, 0, '__DEFAULT').setDepth(DEPTH.body).setVisible(false);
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
      groundBelow: (x, y, maxDistance) => this.sim.groundUnderTori(x, y, maxDistance),
    });

    const { links } = tori.tail;
    const pointed = isPointed(config, links);
    // 프레임에서 끊어 그릴 구간 수. 2026-12-14부터 시뮬레이션의 꼬리는 잘려 짧아지지 않는다(PLAN 6.2). 2026-12-16 연출 담당의 말대로 그림만은
    // 꺼진 꼬리 불빛 수만큼 끊어 그려, 자를 때마다 꼬리가 짧아 보인다. 꼬리가 닿는 범위는 그대로다
    const cuts = this.cutsAt(this.sim.state.lights);
    // 자른 뒤 화면이 깜깜해질 때까지는 꺼진 불빛도 켜 보인다(10절 3단계)
    const lit = this.sim.shownLights;
    /** 프레임으로 그린 장의 가시 셋. 코드로 그리면 null이다 */
    let onFrame: Spine[] | null = null;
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
    this.clock.advance(this.sim.stopped ? 0 : dt, motion === 'walk' && strikeAt === null && fangAt === null, frames.fps);
    const strikeCanvas = this.strike.canvas;
    const fangCanvas = this.fang.canvas;
    if (bite && fangAt !== null && fangLine !== null && canvas && fangCanvas) {
      // 독니 공격 그림은 무는 쪽을 보는 모습이다. 동작이 시작될 때의 무는 쪽으로 뒤집는다
      const body = this.sim.poseOf(tori.torso);
      const settle = this.settleOn(dt, canvas, body, bite.side);
      const place = this.flinchPlace(this.dashPlace(placeFang(frames, fangCanvas, canvas.width, body, tori.standDistance, bite.side, fangAt, settle), dt));
      this.fang.draw(fangAt, place, config.look.detail, fangLine, fangSeed());
      onFrame = this.fang.spines();
      this.frames.hide();
      this.strike.hide();
      this.body.hide();
    } else if (swing && strikeAt !== null && strikeLine !== null && canvas && strikeCanvas) {
      // 1타 그림은 칠 쪽을 보는 모습에서 시작해 몸을 돌리므로, 돌아서기와 상관없이 동작이 시작될 때의 칠 쪽으로 뒤집는다
      const body = this.sim.poseOf(tori.torso);
      const settle = this.settleOn(dt, canvas, body, swing.side);
      const place = this.flinchPlace(this.dashPlace(placeStrike(frames, strikeCanvas, canvas.width, body, tori.standDistance, swing.side, settle), dt));
      this.strike.draw(strikeAt, place, config.look.detail, strikeLine, strikeSeed(strikeAt));
      onFrame = this.strike.spines();
      this.frames.hide();
      this.fang.hide();
      this.body.hide();
    } else if (canvas && drawsFrame(frames, motion, use)) {
      // 프레임은 보는 쪽이 바뀐 순간 한 번에 뒤집는다. frames.fold를 켜면 코드 그림처럼 돌아서기의 진행을 따라 접힌다.
      const body = this.sim.poseOf(tori.torso);
      const facing = frames.fold ? flip : tori.facing;
      const settle = this.settleOn(dt, canvas, body, facing);
      const index = this.clock.index(this.frames.count);
      const place = this.flinchPlace(this.tremble(this.dashPlace(placeFrame(frames, canvas, body, tori.standDistance, facing, index, settle), dt), dt));
      this.frames.draw(index, place, config.look.detail, cutLine(frames, cuts) ?? 0, this.walkSeed(index));
      onFrame = this.frames.spines();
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
        lights: lit,
        legs: this.rig.legs,
        ground: this.sim.groundUnderTori(pose.x, pose.y, GROUND_SEARCH),
      });
      this.body.draw(pose, paints, config.look.detail);
    }
    this.flash();
    const spots = onFrame ?? spotPlaces(config, tailSamples(config, look.tail, firstLinkIndex(config, links[0].section), pointed));
    this.lights.update(dt, lit, onFrame, spots);
    this.keepFilm();
    this.rewind();
  }

  /** 불빛이 lights개 남았을 때 그림에서 끊어 그릴 꼬리의 구간 수 */
  private cutsAt(lights: number): number {
    const { sections } = this.config.tail;
    const { links } = this.sim.tori.tail;
    return Math.max(0, sections - links[links.length - 1].section, sections - lights);
  }

  /** 걷기 프레임에서 꼬리를 끊은 뒤에 남길 몸 안의 한 점. 몸통 가운데 줄에서 발 줄보다 0.2m 위다(그림 px) */
  private walkSeed(index: number): Point {
    const { frames } = this.config;
    return { x: frames.centerX, y: footLine(frames, index) - (0.2 * (this.frames.canvas?.width ?? 0)) / frames.width };
  }

  /**
   * 꼬리 불빛이 꺼지면 토리는 꼬리가 짧아진 그림으로 바뀐다. 그 그림을 처음 보일 때 만들면 돌아가기 시작하는 순간과, 돌아온 뒤 처음 걷고 칠 때마다
   * 화면이 끊긴다(known-issues 202번). 그래서 첫 회귀에서 검은 화면에 글이 가만히 떠 있는 동안 RoomScene이 프레임마다 불러, 남은 불빛 수에 쓸 그림을
   * 한 장씩 다 만들어 둔다. 부르지 않아도 그림은 처음 보일 때 만들어지므로 틀린 것은 없고 그때 잠깐 끊길 뿐이다.
   */
  prepareCuts(): void {
    const { frames, look } = this.config;
    const { canvas } = this.frames;
    if (this.cutsReady || !canvas || !frames.cutTail) return;
    const perPx = frames.width / canvas.width;
    for (let { lights } = this.sim.state; lights >= 0; lights -= 1) {
      const cuts = this.cutsAt(lights);
      if (cuts === 0) continue;
      for (let i = 0; i < this.frames.count; i += 1) if (this.frames.prepare(i, cutLine(frames, cuts), this.walkSeed(i), perPx, look.detail)) return;
      for (let i = 0; i < this.strike.count; i += 1) if (this.strike.prepare(i, strikeCut(i, cuts), strikeSeed(i), perPx, look.detail)) return;
      for (let i = 0; i < this.fang.count; i += 1) if (this.fang.prepare(i, fangCut(frames, i, cuts), fangSeed(), perPx, look.detail)) return;
    }
    this.cutsReady = true;
  }

  /** 이번 장을 지난 토리의 그림으로 적는다. 코드로 그린 장이면 앞의 장을 이어 쓴다 */
  private keepFilm(): void {
    const { recall, tori } = this.sim;
    if (recall.active || recall.now < 0) return;
    const shot = this.frames.shot ?? this.strike.shot ?? this.fang.shot;
    const body = this.sim.poseOf(tori.torso);
    const ends = shot ? this.frameTailTip() : null;
    const from = (point: Point): Point => ({ x: point.x - body.x, y: point.y - body.y });
    this.film.record(recall.now, shot && { shot, offset: from(shot.place), tip: ends && { tip: from(ends.tip), back: from(ends.back) } });
  }

  /**
   * 고른 잔상까지 되감는 동안에는 진짜 토리 대신 지난 그림을 거꾸로 넘겨 그린다. 시뮬레이션의 토리는 닿는 순간에 한 번에 옮겨진다(sim/recall.ts).
   * 무기는 그 장의 꼬리 끝에 붙는다(frameTailTip).
   */
  private rewind(): void {
    const { recall } = this.sim;
    const at = recall.rewindSpot(this.config);
    const frame = at && this.film.at(at.index);
    this.run = at && frame ? { frame, at } : null;
    this.runner.setVisible(this.run !== null);
    if (!this.run || !stampFrame(this.runner, this.run.frame, this.run.at, this.config.look.detail)) return;
    this.runner.setAlpha(1);
    this.frames.hide();
    this.strike.hide();
    this.fang.hide();
    this.body.hide();
    this.lights.fade(0);
  }

  /**
   * 맞은 순간 토리를 하얗게 칠하고, 그 뒤 다시 맞지 않는 동안 옅어졌다 짙어지게 한다(sim/hurt.ts).
   * 땅의 위험에 맞아 다시 선 뒤에는 hazard.flashSeconds 동안 하얗게 깜빡인다(새 계획 6.1). 회귀의 어두워짐과 가르려고 밝게 번쩍인다.
   */
  private flash(): void {
    const since = this.sim.respawnFlash;
    const look = this.sim.hurtLook;
    const white = look?.white === true || (since !== null && Math.floor(since / FLASH_BLINK_SECONDS) % 2 === 0);
    for (const sprite of [this.frames, this.strike, this.fang, this.body]) {
      sprite.whiten(white, Phaser.TintModes.FILL, Phaser.TintModes.MULTIPLY);
      sprite.setAlpha(look?.alpha ?? 1);
    }
    this.lights.fade(look?.alpha ?? 1);
  }

  /**
   * 맞은 토리의 그림을 밀려나는 쪽으로 젖히고 떨게 한다(sim/hurt.ts). 맞는 모습의 그림을 받을 때까지의 자리표시라, 그리던 장을 그대로 기울인다.
   */
  private flinchPlace(place: FramePlace): FramePlace {
    const look = this.sim.hurtLook;
    if (!look) return place;
    const { side, lean, shake } = look;
    return {
      ...place,
      x: place.x + shake,
      y: place.y - FLINCH.rise * lean,
      width: place.width * (1 - FLINCH.narrow * lean),
      height: place.height * (1 + FLINCH.tall * lean),
      rotation: place.rotation + side * ((this.config.hurt.tiltDeg * Math.PI) / 180) * lean,
    };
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
    if (this.run) {
      const { frame, at } = this.run;
      const to = (point: Point): Point => ({ x: point.x + at.x, y: point.y + at.y });
      return frame.tip && { tip: to(frame.tip.tip), back: to(frame.tip.back) };
    }
    return this.strike.tailTip() ?? this.fang.tailTip() ?? this.frames.tailTip();
  }

  destroy(): void {
    this.body.destroy();
    this.runner.destroy();
    this.lights.destroy();
    this.frames.destroy();
    this.strike.destroy();
    this.fang.destroy();
  }

  /** 땅에 있으면 뒷발과 앞발 아래의 땅을 재서, 프레임을 땅의 기울기만큼 돌리고 땅까지 내리는 양(PLAN 10절 묶음 자). 걷기 캔버스의 발 자리로 잰다. */
  private settleOn(dt: number, canvas: { width: number; height: number }, body: Point, facing: number): Settle {
    const { tori } = this.sim;
    const { frames } = this.config;
    const footing = measureFooting(frames, canvas, body, tori.standDistance, facing, (x, y, max) => this.sim.groundUnderTori(x, y, max));
    return this.settle.update(dt, frames, footing, tori.grounded, body.y + tori.standDistance);
  }

  /** 재생 중인 공격 동작이 name이면 그 동작의 지난 시간과 칠 쪽. 다른 동작이거나 공격하지 않으면 null이다. */
  private playingMove(name: string): { elapsed: number; side: 1 | -1 } | null {
    const { controller } = this.sim;
    const playing = controller instanceof AutoTail ? controller.playing : null;
    return playing && playing.name === name ? playing : null;
  }

  /**
   * 쓰러졌거나 깔린 위기에는 토리가 그 자세로 굳은 채 조금 떤다(PLAN 6.4). 가로로 1.2cm 안팎을 두 빠르기를 섞어 흔든다.
   * 세상이 느려져도 떨림은 실제 시간으로 흔든다.
   */
  private tremble<T extends { x: number }>(place: T, dt: number): T {
    if (!this.sim.peril) {
      this.trembling = 0;
      return place;
    }
    this.trembling += dt;
    const t = this.trembling;
    const shake = 0.012 * (0.65 * Math.sin(t * 47) + 0.35 * Math.sin(t * 83 + 1.3)) * Math.min(1, t / 0.2);
    return { ...place, x: place.x + shake };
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
   * #2의 첫 절단에서 덫에 묶여 연타하는 동안은 2026-12-14부터 꼬리가 잘려 떨어지지 않고 버둥거리는 모습도 없앴으므로(10절 3단계)
   * 프레임으로 그린다.
   * 1타나 독니 공격을 프레임으로 그리면(strikeFramed) 꼬리는 그 그림에 있고, 마지막 장을 넘긴 뒤의 남은 동작은 평소의 프레임으로 그리므로 공격으로 치지 않는다.
   */
  private tailBusy(strikeFramed: boolean): boolean {
    const { controller, tori } = this.sim;
    const attacking = controller instanceof AutoTail && controller.move !== null && !strikeFramed;
    return attacking || controller.target !== null || tori.grab.hooked || tori.grab.holding !== null || this.sim.cutHoldProgress > 0;
  }
}

/** 맨 끝 마디가 자르지 않은 꼬리의 끝인지 */
function isPointed(config: GameConfig, links: readonly TailLink[]): boolean {
  return links[links.length - 1].section === config.tail.sections;
}
