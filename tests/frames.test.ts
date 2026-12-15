import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import type { Point } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import {
  ATTACK1_CUTS,
  ATTACK1_TIPS,
  cutLine,
  drawsFang,
  drawsFrame,
  drawsStrike,
  FANG_FRAMES,
  FANG_MOVE,
  FANG_ORDER,
  fangCut,
  fangIndex,
  FrameClock,
  FrameSettle,
  footLine,
  measureFooting,
  motionOf,
  orderFrames,
  placeFang,
  placeFrame,
  placeStrike,
  STRIKE_MOVE,
  strikeCut,
  strikeIndex,
  strikeSeed,
  strikeShown,
  strikeStartOf,
  strikeTrack,
} from '../src/view/toriFrames';
import { cutAway, polygonMask } from '../src/view/frameCut';
import { MOVES, WEAPON_MOVES } from '../src/config/moves';
import { playSeconds } from '../src/tori/moves';
import { AutoTail } from '../src/tori/controllers/autoTail';
import type { FramePlace, GroundProbe, MotionInput, ToriMotion } from '../src/view/toriFrames';
import { GI_SECTION } from '../src/rooms/giSection';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

// 디자인 담당이 그린 움직임 프레임을 고르고 놓는 계산(docs/art-spec.md의 "캐릭터 움직임 프레임", src/view/toriFrames.ts).
// 그림 파일의 장 수와 크기는 여기서 검사하지 않는다. 디자인 담당이 그림을 올리거나 바꿔도 테스트에 걸려 배포가 멈추지 않게 하려는 것이다.

const STANDING: MotionInput = { pinned: false, downed: false, tailBusy: false, grounded: true, speed: 0 };
const FULL_TAIL = { manualTail: false, cuts: 0 };
const MOTIONS: readonly ToriMotion[] = ['walk', 'idle', 'air', 'attack', 'downed', 'pinned'];
/** 디자인 담당이 2026-12-02에 준 걷기 프레임의 캔버스(px)와, 그 안에서 토리가 차지하는 가로(px) */
const CANVAS = { width: 868, height: 425 };
const DRAWN_LENGTH = 810;
/** 맵 그림의 축척. 150px이 1m다. */
const MAP_PX_PER_M = 150;
const STEP = 1 / 60;

describe('움직임 프레임', () => {
  it('프레임 파일을 번호 순서로 고르고, 이름이 다른 파일은 넣지 않는다', () => {
    const paths = [
      '../assets/tori/walk-10.png',
      '../assets/tori/walk-02.png',
      '../assets/tori/walk-old.png',
      '../assets/tori/walk-01.png',
      '../assets/tori/idle-01.png',
      '../assets/tori/walk-3.png',
      '../assets/tori/walk-01-copy.png',
      '../assets/tori/attack1-02.png',
      '../assets/tori/attack1-01.png',
      '../assets/tori/attack2-01.png',
    ];
    expect(orderFrames(paths, 'walk')).toEqual([
      '../assets/tori/walk-01.png',
      '../assets/tori/walk-02.png',
      '../assets/tori/walk-3.png',
      '../assets/tori/walk-10.png',
    ]);
    expect(orderFrames(paths, 'jump')).toEqual([]);
    // 1타와 2타는 이름이 다른 움직임이다
    expect(orderFrames(paths, 'attack1')).toEqual(['../assets/tori/attack1-01.png', '../assets/tori/attack1-02.png']);
  });

  it('땅에서 움직이면 걷기, 멈추면 서 있기, 발이 떨어지면 공중이고, 꼬리가 일하거나 쓰러지면 그쪽이 먼저다', () => {
    const { walkSpeed, fps } = DEFAULTS.frames;
    expect(motionOf(STANDING, walkSpeed)).toBe('idle');
    expect(motionOf({ ...STANDING, speed: walkSpeed / 2 }, walkSpeed)).toBe('idle');
    // 걷는 빠르기는 걷기인지만 가르고, 프레임을 넘기는 빠르기에는 들어가지 않는다
    for (const speed of [0.5, DEFAULTS.move.maxSpeed]) expect(motionOf({ ...STANDING, speed }, walkSpeed)).toBe('walk');
    expect(fps).toBe(6);
    expect(motionOf({ ...STANDING, speed: 4, grounded: false }, walkSpeed)).toBe('air');
    expect(motionOf({ ...STANDING, speed: 4, tailBusy: true }, walkSpeed)).toBe('attack');
    expect(motionOf({ ...STANDING, grounded: false, tailBusy: true }, walkSpeed)).toBe('attack');
    expect(motionOf({ ...STANDING, tailBusy: true, downed: true }, walkSpeed)).toBe('downed');
    expect(motionOf({ ...STANDING, downed: true, pinned: true }, walkSpeed)).toBe('pinned');
  });

  it('걷는 동안 네 장이 순서대로 1초에 6장씩 넘어가고, 멈추면 보던 장에 머물렀다가 그 장에서 잇는다', () => {
    const { fps } = DEFAULTS.frames;
    const clock = new FrameClock();
    expect(clock.index(4)).toBe(0);
    // 장마다 가운데쯤(6분의 1초의 절반)에서 본다. 넘어가는 순간은 소수 오차로 한 스텝 앞뒤가 될 수 있다.
    const seen: number[] = [];
    for (let step = 1; step <= 120; step += 1) {
      clock.advance(STEP, true, fps);
      if (step % 10 === 5) seen.push(clock.index(4));
    }
    expect(seen).toEqual([0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3]);

    // 2초를 걸어 열두 장을 넘긴 뒤 반 장을 더 가서 멈춘다
    for (let step = 0; step < 5; step += 1) clock.advance(STEP, true, fps);
    const held = clock.index(4);
    for (let step = 0; step < 90; step += 1) clock.advance(STEP, false, fps);
    expect(clock.index(4)).toBe(held);
    for (let step = 0; step < 10; step += 1) clock.advance(STEP, true, fps);
    expect(clock.index(4)).toBe((held + 1) % 4);

    // 일시정지(dt 0)에서는 넘어가지 않고, 장이 없으면 0번이다
    clock.advance(0, true, fps);
    expect(clock.index(4)).toBe((held + 1) % 4);
    expect(clock.index(0)).toBe(0);
  });

  it('걷기, 서 있기, 공중, 쓰러짐, 깔림은 프레임으로, 공격은 코드로 그린다. 꼬리를 세 번까지 잘라도 프레임으로 그린다', () => {
    // 쓰러짐과 깔림은 2026-12-14부터 버둥거리는 코드 그림 대신 프레임으로 그린다(10절 3단계)
    const { frames } = DEFAULTS;
    const drawn = MOTIONS.filter((motion) => drawsFrame(frames, motion, FULL_TAIL));
    expect([...drawn].sort()).toEqual(['air', 'downed', 'idle', 'pinned', 'walk']);
    // 자른 뒤에는 프레임에서 그 횟수의 세로선(frames.cutX1~3) 왼쪽 꼬리를 지워 그린다(2026-12-04)
    for (const cuts of [1, 2, 3]) {
      expect(MOTIONS.filter((motion) => drawsFrame(frames, motion, { manualTail: false, cuts })), String(cuts)).toEqual(drawn);
    }
    // 자르는 자리가 없는 횟수(설정에서 구간을 늘렸을 때)는 코드로 그린다
    expect(MOTIONS.filter((motion) => drawsFrame(frames, motion, { manualTail: false, cuts: 4 }))).toEqual([]);
    // A 방식은 마우스로 움직이는 꼬리가 보여야 한다
    expect(MOTIONS.filter((motion) => drawsFrame(frames, motion, { manualTail: true, cuts: 0 }))).toEqual([]);
  });

  it('꼬리를 끊는 세로선은 자를수록 몸 쪽으로 오고, 자르지 않았으면 0이다', () => {
    const { frames } = DEFAULTS;
    expect(cutLine(frames, 0)).toBe(0);
    const lines = [1, 2, 3].map((cuts) => cutLine(frames, cuts) as number);
    expect(lines[0]).toBeGreaterThan(0);
    expect(lines[1]).toBeGreaterThan(lines[0]);
    expect(lines[2]).toBeGreaterThan(lines[1]);
    // 몸통 가운데(frames.centerX)보다 왼쪽, 곧 꼬리 쪽이다
    expect(lines[2]).toBeLessThan(frames.centerX);
    expect(cutLine(frames, 4)).toBeNull();
  });

  it('움직임마다 켜고 끌 수 있고, 통째로 끄면 예전처럼 언제나 코드로 그린다', () => {
    for (const motion of MOTIONS) {
      const { frames } = cloneConfig(DEFAULTS);
      frames[motion] = !frames[motion];
      expect(drawsFrame(frames, motion, FULL_TAIL), motion).toBe(frames[motion]);
      // 다른 움직임은 그대로다
      for (const other of MOTIONS.filter((name) => name !== motion)) {
        expect(drawsFrame(frames, other, FULL_TAIL), `${motion} ${other}`).toBe(DEFAULTS.frames[other]);
      }
    }
    const { frames: off } = cloneConfig(DEFAULTS);
    off.enabled = false;
    expect(MOTIONS.filter((motion) => drawsFrame(off, motion, FULL_TAIL))).toEqual([]);

    // 자른 꼬리의 프레임을 끄면 예전처럼 자른 뒤에는 코드로 그린다
    const { frames: plain } = cloneConfig(DEFAULTS);
    plain.cutTail = false;
    expect(drawsFrame(plain, 'walk', { manualTail: false, cuts: 1 })).toBe(false);
    expect(drawsFrame(plain, 'walk', FULL_TAIL)).toBe(true);
  });

  it('캔버스의 발바닥 줄이 땅에, 가로 가운데가 몸통 가운데에 오고, 그림 속 토리의 가로가 지정한 220px이 된다', () => {
    const { frames, torso } = DEFAULTS;
    const stand = torso.thickness / 2 + torso.clearance;
    const body = { x: 3, y: 2 };
    const place = placeFrame(frames, CANVAS, body, stand, -1);

    // 기준점(캔버스의 centerX, footY)이 몸통 가운데 바로 아래의 땅에 놓인다
    expect(place.x).toBe(body.x);
    expect(place.y).toBeCloseTo(body.y + stand, 9);
    expect(place.originX).toBeCloseTo(0.5, 9);
    expect(place.originY).toBeCloseTo(frames.footY1 / CANVAS.height, 9);
    // 그림의 가로세로 비는 그대로이고, 뒤집는 쪽은 크기와 따로 간다
    expect(place.height / place.width).toBeCloseTo(CANVAS.height / CANVAS.width, 9);
    expect(place.width).toBe(frames.width);
    expect(place.flip).toBe(-1);

    // 디자인 담당 지정: 화면 1920×1080(150px이 1m)에서 캐릭터의 가로가 220px
    const perPx = place.width / CANVAS.width;
    expect(Math.abs(DRAWN_LENGTH * perPx * MAP_PX_PER_M - 220)).toBeLessThan(1);
    // 공중에서도 같은 식으로 몸을 따라간다(땅을 찾지 않는다)
    expect(placeFrame(frames, CANVAS, { x: 3, y: -5 }, stand, 1).y).toBeCloseTo(-5 + stand, 9);
  });
});

/*
 * 걷기 프레임을 수평에 맞추고 땅의 기울기만큼 돌리기(PLAN 10절 묶음 자).
 * 아래 점은 2026-12-04에 src/assets/tori/walk-01~04.png에서 잰 디딘 발끝이다(그림 px, 칸마다 불투명한 맨 아래 줄).
 * 그림 파일을 바꾸면 이 표도 다시 잰다. 2번 장은 앞발 둘이 들린 장이라 뒷발만 디딘다.
 */
const PLANTED: readonly (readonly Point[])[] = [
  [{ x: 455, y: 382 }, { x: 658, y: 364 }],
  [{ x: 397, y: 387 }],
  [{ x: 372, y: 389 }, { x: 633, y: 358 }],
  [{ x: 447, y: 394 }, { x: 576, y: 375 }],
];
const STAND = DEFAULTS.torso.thickness / 2 + DEFAULTS.torso.clearance;

/** 그림 위의 점(px)이 화면에 놓이는 방 좌표(m) */
function onScreen(place: FramePlace, frames: typeof DEFAULTS.frames, index: number, point: Point): Point {
  const perPx = place.width / CANVAS.width;
  const lx = (point.x - frames.centerX) * perPx * place.flip;
  const ly = (point.y - footLine(frames, index)) * perPx;
  const [c, s] = [Math.cos(place.rotation), Math.sin(place.rotation)];
  return { x: place.x + lx * c - ly * s, y: place.y + lx * s + ly * c };
}

/** 높이가 surface(x)인 땅을 재는 레이 */
function probeOf(surface: (x: number) => number): GroundProbe {
  return (x, y, max) => {
    const ground = surface(x);
    return ground >= y && ground - y <= max ? ground : null;
  };
}

describe('프레임을 땅에 붙이기', () => {
  it('평지에서 네 장 모두 디딘 앞발과 뒷발의 맨 아래가 땅에서 1cm 안이고, 어느 발도 땅에 묻히지 않는다', () => {
    const { frames } = DEFAULTS;
    for (const facing of [1, -1]) {
      const body = { x: 5, y: -STAND };
      const footing = measureFooting(frames, CANVAS, body, STAND, facing, probeOf(() => 0));
      expect(footing).toEqual({ y: 0, angle: 0 });
      PLANTED.forEach((points, index) => {
        const place = placeFrame(frames, CANVAS, body, STAND, facing, index, { offset: 0, angle: 0 });
        for (const point of points) {
          const foot = onScreen(place, frames, index, point);
          expect(Math.abs(foot.y), `${index + 1}번 장 ${point.x}px`).toBeLessThan(0.01);
          expect(foot.y, `${index + 1}번 장 ${point.x}px`).toBeLessThan(0.002);
        }
      });
    }
  });

  it('숙이는 각을 0으로 하면 예전처럼 그림이 돌지 않고, 땅 기울기를 끄면 판정 몸 아래에 수평으로 놓인다', () => {
    const frames = { ...DEFAULTS.frames, levelDeg: 0, slope: false };
    const settle = new FrameSettle();
    const body = { x: 5, y: -1 };
    const footing = measureFooting(frames, CANVAS, body, STAND, 1, probeOf((x) => -x * 0.4));
    for (let i = 0; i < 30; i += 1) {
      const place = placeFrame(frames, CANVAS, body, STAND, 1, 0, settle.update(FIXED_DT, frames, footing, true, body.y + STAND));
      expect(place.rotation).toBe(0);
      expect(place.y).toBeCloseTo(body.y + STAND, 9);
    }
  });

  /** 평지(x 0~4), 비탈(4~4+run), 윗단으로 된 방. 비탈의 높이는 deg도로 오른다. */
  function slopeRoom(deg: number, run: number) {
    const rise = Math.tan((deg * Math.PI) / 180) * run;
    const surface = (x: number): number => (x < 4 ? 0 : x < 4 + run ? -(x - 4) * (rise / run) : -rise);
    return { data: room([ground(0, 4), ground(4, 4 + run, 0, rise), ground(4 + run, 4 + run + 6, rise)]), surface, top: 4 + run };
  }

  /** 판정 몸으로 걸으며 스텝마다 화면에 놓일 프레임을 구한다(view/toriView.ts와 같은 계산) */
  function walkFrames(sim: Simulation, moveX: number, seconds: number, each: (place: FramePlace, index: number, body: Point) => void, jumpAt = -1) {
    const { frames } = DEFAULTS;
    const input = createInputState();
    const settle = new FrameSettle();
    const clock = new FrameClock();
    const { tori } = sim;
    input.moveX = moveX;
    for (let step = 0; step < Math.round(seconds / FIXED_DT); step += 1) {
      if (step === jumpAt) input.pressed.jump = true;
      sim.step(input);
      const body = tori.torso.translation();
      const footing = measureFooting(frames, CANVAS, body, tori.standDistance, tori.facing, (x, y, max) => sim.groundBelow(x, y, max));
      const offset = settle.update(FIXED_DT, frames, footing, tori.grounded, body.y + tori.standDistance);
      clock.advance(FIXED_DT, tori.grounded && Math.abs(tori.velocity.x) > frames.walkSpeed, frames.fps);
      const index = clock.index(4);
      each(placeFrame(frames, CANVAS, body, tori.standDistance, tori.facing, index, offset), index, { x: body.x, y: body.y });
    }
  }

  for (const deg of [10, 22, 29]) {
    it(`${deg}도 비탈에서 오르막 쪽과 내리막 쪽을 보고 걸을 때 디딘 발이 땅에서 2cm 안이다`, () => {
      const { data, surface, top } = slopeRoom(deg, 6);
      const sim = new Simulation(cloneConfig(DEFAULTS), { ...data, spawn: { x: 1.5, y: -0.5 } }, 'B');
      let worst = 0;
      let checked = 0;
      const check = (place: FramePlace, index: number, body: Point) => {
        // 꼭짓점에서 0.6m 넘게 떨어진 비탈 위에서만 발을 잰다(꼭짓점 근처는 기울기를 따라가는 중이다)
        if (!sim.tori.grounded || body.x < 4.6 || body.x > top - 0.6) return;
        for (const point of PLANTED[index]) {
          const foot = onScreen(place, DEFAULTS.frames, index, point);
          worst = Math.max(worst, Math.abs(foot.y - surface(foot.x)));
        }
        checked += 1;
      };
      // 오르막 쪽을 보고 올라갔다가, 돌아서서 내리막 쪽을 보고 내려온다
      walkFrames(sim, 1, 3.5, check);
      expect(sim.tori.torso.translation().x).toBeGreaterThan(top + 0.5);
      walkFrames(sim, -1, 3.5, check);
      expect(sim.tori.torso.translation().x).toBeLessThan(3.5);
      expect(checked).toBeGreaterThan(40);
      expect(worst).toBeLessThan(0.02);
    });
  }

  it('비탈에서 뛰고 내려앉을 때 그림의 높이와 각도가 판정 몸보다 크게 튀지 않는다', () => {
    const { data } = slopeRoom(29, 6);
    const sim = new Simulation(cloneConfig(DEFAULTS), { ...data, spawn: { x: 6, y: -1.6 } }, 'B');
    const frame: number[] = [];
    const body: number[] = [];
    const rotation: number[] = [];
    let airborne = 0;
    walkFrames(
      sim,
      1,
      2.5,
      (place, _index, at) => {
        if (!sim.tori.grounded) airborne += 1;
        frame.push(place.y);
        body.push(at.y);
        rotation.push((place.rotation * 180) / Math.PI);
      },
      40,
    );
    expect(airborne).toBeGreaterThan(20);
    const jerk = (values: number[]) => Math.max(...values.slice(2).map((v, i) => Math.abs(v - 2 * values[i + 1] + values[i])));
    const turn = Math.max(...rotation.slice(1).map((v, i) => Math.abs(v - rotation[i])));
    // 그림의 높이가 한 스텝에 바뀌는 빠르기의 변화는 판정 몸이 뛰고 내려앉을 때의 것보다 크지 않다
    expect(jerk(frame)).toBeLessThan(jerk(body) + 0.005);
    expect(turn).toBeLessThan(3.5);
    expect(jerk(rotation)).toBeLessThan(0.6);
  });

  it('마을 오르막을 오르내릴 때 꺾은선의 꼭짓점에서 그림이 한 스텝에 2도 넘게 돌지 않는다', () => {
    // 마을 첫째 장의 오른쪽 끝(피그마 -5400)에서 오르막을 지나 복도(-1400)까지 갔다가 돌아온다. 길만 보므로 #2의 덫과 바위는 뺀다(known-issues 72번).
    const sim = new Simulation(
      cloneConfig(DEFAULTS),
      { ...GI_SECTION, traps: [], boulders: [], guards: [], pits: [], spawn: { x: -5400 / 150, y: 1813 / 150 - 0.5 } },
      'B',
    );
    let turn = 0;
    let where = '';
    let previous: FramePlace | null = null;
    const check = (place: FramePlace) => {
      if (previous && previous.flip === place.flip) {
        const d = (Math.abs(place.rotation - previous.rotation) * 180) / Math.PI;
        if (d > turn) where = `${Math.round(place.x * 150)} ${place.flip} ${sim.tori.grounded} ${((place.rotation * 180) / Math.PI).toFixed(1)}`;
        turn = Math.max(turn, d);
      }
      previous = place;
    };
    walkFrames(sim, 1, 9, check);
    expect(sim.tori.torso.translation().x).toBeGreaterThan(-1400 / 150);
    walkFrames(sim, -1, 9, check);
    expect(sim.tori.torso.translation().x).toBeLessThan(-5000 / 150);
    expect(turn, where).toBeLessThan(2);
  });
});

// 자른 꼬리를 프레임에서 지우는 계산(src/view/frameCut.ts). 그림 파일 대신 작은 도형으로 잰다(위의 주석과 같은 까닭이다).
describe('꼬리 공격 1타의 프레임', () => {
  /** 2026-12-09에 받은 1타 프레임의 캔버스(px) */
  const STRIKE_CANVAS = { width: 1030, height: 425 };

  it('여섯 장은 지난 시간으로 1초에 attack1Fps장씩 넘어가고, 다 넘긴 뒤에는 몸이 칠 쪽을 등진 동안만 마지막 장에 머문다', () => {
    const fps = 10;
    // 돌아서는 중에 쳐서 칠 쪽으로 먼저 돌아서는 동안은 첫 장이다
    expect(strikeIndex(-0.1, fps, 6, false)).toBe(0);
    expect(strikeIndex(0, fps, 6, false)).toBe(0);
    expect(strikeIndex(0.09, fps, 6, false)).toBe(0);
    expect(strikeIndex(0.11, fps, 6, false)).toBe(1);
    expect(strikeIndex(0.41, fps, 6, true)).toBe(4);
    expect(strikeIndex(0.55, fps, 6, true)).toBe(5);
    expect(strikeIndex(0.7, fps, 6, true)).toBe(5);
    expect(strikeIndex(0.7, fps, 6, false)).toBeNull();
    // 1초에 넘기는 장 수가 적어 여섯 장이 동작보다 길면, 몸이 되돌아서도 여섯 장을 다 넘길 때까지 그린다
    expect(strikeIndex(0.7, 4, 6, false)).toBe(2);
    expect(strikeIndex(0.3, 2, 6, false)).toBe(0);
    expect(strikeIndex(0.2, fps, 0, true)).toBeNull();
  });

  it('1타 그림은 자른 꼬리도 세 번까지 그림에서 끊어 그리고, 끄거나 A 방식이면 코드로 그린다. 독니 공격 말고는 모든 꼬리 공격을 1타 그림으로 그린다', () => {
    const { frames } = DEFAULTS;
    expect(drawsStrike(frames, FULL_TAIL)).toBe(true);
    // 꼬리를 자른 뒤에는 장마다 재 둔 자리에서 그림의 꼬리를 끊는다(2026-12-12). 전에는 코드로 그려 #2 뒤로 옛 그림이 나왔다
    for (const cuts of [1, 2, 3]) expect(drawsStrike(frames, { manualTail: false, cuts }), String(cuts)).toBe(true);
    expect(drawsStrike(frames, { manualTail: false, cuts: 4 })).toBe(false);
    expect(drawsStrike({ ...frames, cutTail: false }, { manualTail: false, cuts: 1 })).toBe(false);
    expect(drawsStrike(frames, { manualTail: true, cuts: 0 })).toBe(false);
    expect(drawsStrike({ ...frames, attack1: false }, FULL_TAIL)).toBe(false);
    expect(drawsStrike({ ...frames, enabled: false }, FULL_TAIL)).toBe(false);
    // 2타와 무기의 동작도 1타 그림으로 그린다. 독니 공격(숨은 무기)은 따로 받은 그림이 있다. 끄면 1타로 치는 맨꼬리와 덩굴을 끊는 무기만 그린다
    const drawn = (all: boolean) =>
      Object.entries(WEAPON_MOVES)
        .filter(([, move]) => strikeTrack({ ...frames, attack1AllMoves: all }, move) !== null)
        .map(([weapon]) => weapon);
    expect(drawn(true)).toEqual(['bare', 'heavy', 'quick', 'cutter']);
    expect(drawn(false)).toEqual(['bare', 'cutter']);
    expect(strikeTrack(frames, STRIKE_MOVE)).toBe('spin');
    expect(strikeTrack(frames, 'rearChop')).toBe('turned');
    expect(strikeTrack({ ...frames, attack1AllMoves: false }, 'rearChop')).toBeNull();
  });

  it('2타와 무기의 동작도 판정이 시작되는 5번 장이 그 동작의 칠 수 있는 때에 오고, 등을 돌린 채 치는 동작은 등을 돌린 마지막 장에서 시작한다', () => {
    const fps = 10;
    // 1타는 원래의 장 넘기기와 같다
    const lash = strikeStartOf('spinLash', DEFAULTS);
    expect(lash).toBeCloseTo(MOVES.spinLash.strike[0] + DEFAULTS.auto.lashHoldSeconds, 9);
    for (const t of [-0.05, 0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.75]) {
      for (const back of [true, false]) expect(strikeShown('spin', t, lash, fps, 6, back), `${t} ${back}`).toBe(strikeIndex(t, fps, 6, back));
    }
    // 빠른 무기의 첫 타는 0.1초에 칠 수 있어 앞의 네 장을 0.1초 안에 넘기고, 그 뒤로는 1초에 fps장이다
    const flick = strikeStartOf('quickFlick', DEFAULTS);
    expect(flick).toBeCloseTo(MOVES.quickFlick.strike[0], 9);
    expect(strikeShown('spin', 0.01, flick, fps, 6, false)).toBe(0);
    expect(strikeShown('spin', 0.08, flick, fps, 6, false)).toBe(3);
    expect(strikeShown('spin', flick + 0.01, flick, fps, 6, true)).toBe(4);
    expect(strikeShown('spin', flick + 0.11, flick, fps, 6, true)).toBe(5);
    expect(strikeShown('spin', flick + 0.3, flick, fps, 6, false)).toBeNull();
    // 근접 강타 무기는 칠 수 있는 때가 1타와 같은 0.4초라 장도 1타와 같다
    const heavy = strikeStartOf('heavyChop', DEFAULTS);
    expect(strikeShown('spin', heavy + 0.01, heavy, fps, 6, true)).toBe(4);
    // 2타는 등을 돌린 마지막 장에 있다가, 칠 수 있는 때의 한 장 앞부터 4~6번 장을 넘기고, 되돌아서면 평소의 프레임이다
    const chop = strikeStartOf('rearChop', DEFAULTS);
    expect(strikeShown('turned', 0, chop, fps, 6, true)).toBe(5);
    expect(strikeShown('turned', chop - 0.05, chop, fps, 6, true)).toBe(3);
    expect(strikeShown('turned', chop + 0.01, chop, fps, 6, true)).toBe(4);
    expect(strikeShown('turned', chop + 0.11, chop, fps, 6, true)).toBe(5);
    expect(strikeShown('turned', chop + 0.5, chop, fps, 6, true)).toBe(5);
    expect(strikeShown('turned', chop + 0.5, chop, fps, 6, false)).toBeNull();
  });

  it('자른 꼬리를 끊는 자리는 장마다 세 번까지 있고, 자르지 않은 꼬리 끝을 덮고 몸 안의 점은 비키며, 자를수록 넓다', () => {
    const { width, height } = STRIKE_CANVAS;
    expect(ATTACK1_CUTS).toHaveLength(ATTACK1_TIPS.length);
    ATTACK1_CUTS.forEach((cuts, index) => {
      expect(cuts).toHaveLength(3);
      expect(strikeCut(index, 0)).toBe(0);
      expect(strikeCut(index, 4)).toBeNull();
      const seed = strikeSeed(index);
      const end = ATTACK1_TIPS[index].tip;
      let previous = 0;
      cuts.forEach((cut, k) => {
        const name = `${index + 1}번 장 ${k + 1}번째`;
        expect(strikeCut(index, k + 1)).toBe(cut);
        const mask = polygonMask(cut.area, width, height);
        expect(mask[seed.y * width + seed.x], name).toBe(0);
        expect(mask[end.y * width + end.x], name).toBe(1);
        const size = mask.reduce((sum, value) => sum + value, 0);
        expect(size, name).toBeGreaterThan(previous);
        previous = size;
        // 끊긴 끝은 무기를 다는 자리라 그림 안에 있고, 꼬리를 따라 40px쯤 들어간 점과 짝이다
        for (const point of [cut.tip.tip, cut.tip.back]) {
          expect(point.x).toBeGreaterThanOrEqual(0);
          expect(point.x).toBeLessThan(width);
          expect(point.y).toBeGreaterThanOrEqual(0);
          expect(point.y).toBeLessThan(height);
        }
        const gap = Math.hypot(cut.tip.tip.x - cut.tip.back.x, cut.tip.tip.y - cut.tip.back.y);
        expect(gap, name).toBeGreaterThan(30);
        expect(gap, name).toBeLessThan(50);
      });
    });
  });

  it('1타 그림은 걷기 그림과 같은 축척으로, 발 줄이 땅에 오고 숙이지 않으며, 왼쪽을 치면 뒤집힌다', () => {
    const { frames } = DEFAULTS;
    const body = { x: 3, y: -1 };
    const place = placeStrike(frames, STRIKE_CANVAS, CANVAS.width, body, STAND, 1);
    // 두 그림의 같은 px가 같은 m다(1px이 약 0.00181m). 눈의 흰자 높이가 두 그림에서 모두 약 80px이다(2026-12-09 측정)
    expect(place.width / STRIKE_CANVAS.width).toBeCloseTo(frames.width / CANVAS.width, 9);
    expect(place.height / STRIKE_CANVAS.height).toBeCloseTo(frames.width / CANVAS.width, 9);
    expect(place.x).toBe(body.x);
    expect(place.y).toBeCloseTo(body.y + STAND, 9);
    expect(place.originX * STRIKE_CANVAS.width).toBeCloseTo(frames.attack1CenterX, 6);
    expect(place.originY * STRIKE_CANVAS.height).toBeCloseTo(frames.attack1FootY, 6);
    expect(place.rotation).toBe(0);
    expect(place.flip).toBe(1);
    expect(placeStrike(frames, STRIKE_CANVAS, CANVAS.width, body, STAND, -1).flip).toBe(-1);
    // 땅에 붙일 때는 걷기 그림처럼 땅의 기울기만큼 돌리고 땅까지 내린다
    const settled = placeStrike(frames, STRIKE_CANVAS, CANVAS.width, body, STAND, 1, { offset: 0.02, angle: 0.3 });
    expect(settled.rotation).toBeCloseTo(0.3, 9);
    expect(settled.y).toBeCloseTo(body.y + STAND + 0.02, 9);
  });

  it('장마다 재 둔 꼬리 끝은 그림 안에 있고, 끝에서 꼬리를 따라 30~50px 들어간 점과 짝이다', () => {
    expect(ATTACK1_TIPS).toHaveLength(6);
    for (const { tip, back } of ATTACK1_TIPS) {
      for (const point of [tip, back]) {
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.x).toBeLessThan(STRIKE_CANVAS.width);
        expect(point.y).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeLessThan(STRIKE_CANVAS.height);
      }
      const gap = Math.hypot(tip.x - back.x, tip.y - back.y);
      expect(gap).toBeGreaterThan(30);
      expect(gap).toBeLessThan(50);
    }
  });

  it('맨꼬리로 1타를 치면 여섯 장이 차례로 나오고, 꼬리가 칠 수 있는 때는 5번 장부터이며, 동작이 끝나기 전에 평소 프레임으로 돌아온다', () => {
    const sim = new Simulation(cloneConfig(DEFAULTS), { ...room([ground(0, 12)]), spawn: { x: 6, y: -0.5 } }, 'B');
    const input = createInputState();
    for (let step = 0; step < 60; step += 1) sim.step(input);
    const controller = sim.controller as AutoTail;
    const shown: (number | null)[] = [];
    const striking = new Set<number | null>();
    for (let step = 0; step < 90; step += 1) {
      input.pressed.attack = step === 0;
      sim.step(input);
      const swing = controller.playing;
      if (!swing) break;
      expect(swing.name).toBe(STRIKE_MOVE);
      const index = strikeIndex(swing.elapsed, DEFAULTS.frames.attack1Fps, ATTACK1_TIPS.length, sim.toriLook().turn * swing.side < 0);
      shown.push(index);
      if (controller.swinging) striking.add(index);
    }
    // 같은 장이 이어지는 것을 하나로 접으면 1번부터 6번 장, 평소 프레임 순서다
    const order = shown.filter((index, i) => i === 0 || index !== shown[i - 1]);
    expect(order).toEqual([0, 1, 2, 3, 4, 5, null]);
    // 동작은 MOVES의 길이에 웅크려 멈추는 시간을 더하고 빠르기 배율로 나눈 만큼 이어진다. 평소 프레임으로 돌아온 뒤에도 남은 동작이 있다
    expect(shown.length * FIXED_DT).toBeCloseTo(playSeconds(MOVES[STRIKE_MOVE], DEFAULTS), 1);
    // 판정은 그림을 그린 팀원이 정한 5번 장부터다(2026-12-09)
    expect(striking).toEqual(new Set([4, 5]));
  });

  it('1타에 이어 2타를 치면 2타도 1타 그림으로 그리고, 2타가 칠 수 있는 동안은 휘두른 자국이 있는 5번과 6번 장이다', () => {
    const sim = new Simulation(cloneConfig(DEFAULTS), { ...room([ground(0, 12)]), spawn: { x: 6, y: -0.5 } }, 'B');
    const input = createInputState();
    for (let step = 0; step < 60; step += 1) sim.step(input);
    const controller = sim.controller as AutoTail;
    const shown: (number | null)[] = [];
    const striking = new Set<number | null>();
    for (let step = 0; step < 160; step += 1) {
      // 1타의 이을 자리 전에 다시 누르면 2타로 넘어간다(config/moves.ts의 chain)
      input.pressed.attack = step === 0 || step === 20;
      sim.step(input);
      const swing = controller.playing;
      if (!swing) break;
      if (swing.name !== 'rearChop') continue;
      expect(strikeTrack(DEFAULTS.frames, swing.name)).toBe('turned');
      const backTurned = sim.toriLook().turn * swing.side < 0;
      const index = strikeShown('turned', swing.elapsed, strikeStartOf(swing.name, DEFAULTS), DEFAULTS.frames.attack1Fps, ATTACK1_TIPS.length, backTurned);
      shown.push(index);
      if (controller.swinging) striking.add(index);
    }
    const order = shown.filter((index, i) => i === 0 || index !== shown[i - 1]);
    expect(order.slice(0, 4)).toEqual([5, 3, 4, 5]);
    expect(striking.size).toBeGreaterThan(0);
    for (const index of striking) expect([4, 5]).toContain(index);
  });
});

describe('숨은 무기의 독니 공격 프레임', () => {
  const FANG_CANVAS = { width: 1030, height: 823 };
  /** 놓은 그림 속 한 점(그림 px)의 방 좌표. FrameSprite.tailTip과 같은 계산이다 */
  const toRoom = (place: FramePlace, canvas: { width: number; height: number }, x: number, y: number): Point => {
    const dx = (x / canvas.width - place.originX) * place.width * place.flip;
    const dy = (y / canvas.height - place.originY) * place.height;
    const [cos, sin] = [Math.cos(place.rotation), Math.sin(place.rotation)];
    return { x: place.x + dx * cos - dy * sin, y: place.y + dx * sin + dy * cos };
  };

  it('숨은 무기가 독니 공격으로 물고, 자른 꼬리도 프레임에서 끊어 그리며, 끄거나 A 방식이면 코드로 그린다', () => {
    expect(WEAPON_MOVES.hidden).toBe(FANG_MOVE);
    expect(MOVES[FANG_MOVE].mouth).toBe(true);
    const { frames } = DEFAULTS;
    for (const cuts of [0, 1, 2, 3]) expect(drawsFang(frames, { manualTail: false, cuts }), String(cuts)).toBe(true);
    expect(drawsFang(frames, { manualTail: false, cuts: 4 })).toBe(false);
    expect(drawsFang(frames, { manualTail: true, cuts: 0 })).toBe(false);
    expect(drawsFang({ ...frames, fang: false }, FULL_TAIL)).toBe(false);
    expect(drawsFang({ ...frames, enabled: false }, FULL_TAIL)).toBe(false);
    expect(drawsFang({ ...frames, cutTail: false }, { manualTail: false, cuts: 1 })).toBe(false);
  });

  it('몸을 세워 입을 벌리고 8번 장에서 다문 뒤 2번 장을 거쳐 돌아오는 차례로 넘기고, 차례의 길이가 동작의 길이와 같다', () => {
    const fps = DEFAULTS.frames.fangFps;
    expect([0, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85].map((t) => fangIndex(t, fps, 8))).toEqual([0, 1, 2, 3, 4, 7, 7, 7, 1]);
    expect(fangIndex(0.95, fps, 8)).toBeNull();
    expect(fangIndex(-0.1, fps, 8)).toBe(0);
    // 장이 모자라면 자르는 선과 장이 어긋나므로 그리지 않는다
    expect(fangIndex(0.3, fps, 7)).toBeNull();
    expect(FANG_ORDER.length / fps).toBeCloseTo(playSeconds(MOVES[FANG_MOVE], DEFAULTS), 9);
    // 무는 판정은 입을 다무는 8번 장(차례의 여섯째) 동안이다
    const [from, to] = MOVES[FANG_MOVE].strike;
    expect([fangIndex(from + 0.01, fps, 8), fangIndex(to - 0.01, fps, 8)]).toEqual([7, 7]);
  });

  it('첫 장은 걷기 1번 장과 같은 축척과 자리에 놓이고 같은 선으로 꼬리를 끊으며, 왼쪽을 물면 뒤집힌다', () => {
    const { frames } = DEFAULTS;
    const body = { x: 3, y: -1 };
    const walk = placeFrame(frames, CANVAS, body, STAND, 1, 0);
    const fang = placeFang(frames, FANG_CANVAS, CANVAS.width, body, STAND, 1, 0);
    expect(fang.width / FANG_CANVAS.width).toBeCloseTo(walk.width / CANVAS.width, 9);
    // 독니 캔버스는 걷기 캔버스를 위로 398px 넓힌 것이라, 걷기 그림의 점을 398px 내린 점이 같은 자리에 온다
    for (const [x, y] of [
      [700, 202],
      [120, 160],
    ]) {
      const [a, b] = [toRoom(fang, FANG_CANVAS, x, y + 398), toRoom(walk, CANVAS, x, y)];
      expect(a.x).toBeCloseTo(b.x, 6);
      expect(a.y).toBeCloseTo(b.y, 6);
    }
    expect(fangCut(frames, 0, 2)).toBe(frames.cutX2);
    expect(fangCut(frames, 4, 0)).toBe(0);
    expect(fangCut(frames, 4, 4)).toBeNull();
    expect(fangCut(frames, 4, 1)).toBe(FANG_FRAMES[4].cuts?.[0]);
    const right = placeFang(frames, FANG_CANVAS, CANVAS.width, body, STAND, 1, 4);
    const left = placeFang(frames, FANG_CANVAS, CANVAS.width, body, STAND, -1, 4);
    expect([right.flip, left.flip]).toEqual([1, -1]);
    expect(left.rotation).toBeCloseTo(-right.rotation, 9);
  });
});

describe('자른 꼬리를 프레임에서 지우기', () => {
  const [W, H] = [60, 30];
  /** 오른쪽을 보는 작은 토리. 몸통, 왼쪽으로 뻗은 꼬리, 꼬리 끝에서 말려 올라가 오른쪽으로 꺾인 끝, 몸에서 내려와 왼쪽으로 뻗은 발, 따로 떨어진 점 */
  function lizard(): Uint8Array {
    const alpha = new Uint8Array(W * H);
    const paint = (x0: number, x1: number, y0: number, y1: number, value = 255) => {
      for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) alpha[y * W + x] = value;
    };
    paint(30, 55, 8, 20); // 몸통
    paint(2, 29, 12, 17); // 꼬리
    paint(2, 5, 2, 11); // 말려 올라간 꼬리
    paint(6, 12, 2, 3); // 오른쪽으로 꺾인 꼬리 끝(세로선 10을 넘는다)
    paint(30, 33, 21, 28); // 다리
    paint(20, 29, 26, 28); // 왼쪽으로 뻗은 발(세로선 25를 지난다)
    paint(3, 4, 24, 25); // 따로 떨어진 점
    paint(6, 29, 11, 11, 20); // 꼬리 윗변의 반투명한 가장자리(말려 올라간 꼬리와 이어진 곳은 비운다)
    return alpha;
  }
  const SEED = { x: 45, y: 14 };
  const at = (mask: Uint8Array, x: number, y: number) => mask[y * W + x];

  it('세로선 왼쪽의 꼬리를 지우고, 몸과 같은 세로선을 지나는 발과 떨어진 점은 남긴다', () => {
    const erase = cutAway(lizard(), W, H, 25, SEED);
    expect(at(erase, 10, 14)).toBe(1); // 꼬리
    expect(at(erase, 3, 6)).toBe(1); // 말려 올라간 꼬리
    expect(at(erase, 12, 2)).toBe(1); // 꼬리 끝
    expect(at(erase, 26, 14)).toBe(0); // 남는 꼬리 밑동
    expect(at(erase, 45, 14)).toBe(0); // 몸통
    expect(at(erase, 21, 27)).toBe(0); // 세로선 왼쪽까지 뻗은 발
    expect(at(erase, 3, 24)).toBe(0); // 따로 떨어진 점
  });

  it('말려 올라간 꼬리 끝이 세로선 오른쪽으로 넘어와 있어도 함께 지운다', () => {
    const erase = cutAway(lizard(), W, H, 10, SEED);
    expect(at(erase, 11, 2)).toBe(1);
    expect(at(erase, 12, 3)).toBe(1);
    expect(at(erase, 5, 14)).toBe(1);
    expect(at(erase, 15, 14)).toBe(0);
  });

  it('반투명한 가장자리는 지운 꼬리 곁의 것만 지우고 남은 꼬리 곁의 것은 남긴다', () => {
    const erase = cutAway(lizard(), W, H, 25, SEED);
    expect(at(erase, 8, 11)).toBe(1);
    expect(at(erase, 28, 11)).toBe(0);
  });

  it('돌린 선은 비스듬히 올라간 꼬리를 꼬리 방향에 맞춰 끊고, 몸에서 이어진 다른 곳이 선 너머에 있어도 지우지 않는다', () => {
    // 꼬리가 몸에서 왼쪽으로 가다 왼쪽 위로 비스듬히 올라간다. 세로에서 45도 돈 선(x + y = 33)으로 비스듬한 곳을 끊는다.
    // 몸에서 위로 솟은 뿔은 끝(30, 2)이 선의 꼬리 끝 쪽에 있지만 꼬리 끝과 이어지지 않아 남는다
    const [w, h] = [60, 40];
    const alpha = new Uint8Array(w * h);
    const paint = (x0: number, x1: number, y0: number, y1: number) => {
      for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) alpha[y * w + x] = 255;
    };
    paint(30, 55, 25, 35); // 몸통
    paint(15, 29, 28, 33); // 꼬리 밑동
    for (let k = 0; k <= 10; k += 1) paint(12 - k, 16 - k, 25 - k, 29 - k); // 왼쪽 위로 올라간 꼬리
    paint(30, 31, 2, 24); // 뿔
    const erase = cutAway(alpha, w, h, { x: 10, y: 23, deg: 45 }, { x: 45, y: 30 });
    const on = (x: number, y: number) => erase[y * w + x];
    expect([on(3, 16), on(7, 20)]).toEqual([1, 1]); // 선 너머의 꼬리
    expect([on(13, 27), on(20, 30), on(45, 30)]).toEqual([0, 0, 0]); // 선 앞의 꼬리, 밑동, 몸통
    expect(on(30, 2)).toBe(0); // 뿔 끝
  });

  it('꼬리를 끊으면 사각형 안의 떨어진 획도 지우되, 사각형 안이라도 남길 몸은 지우지 않는다', () => {
    const strays = [
      { left: 2, top: 23, right: 5, bottom: 26 },
      { left: 44, top: 13, right: 46, bottom: 15 },
    ];
    const erase = cutAway(lizard(), W, H, { x: 25, strays }, SEED);
    expect(at(erase, 3, 24)).toBe(1); // 따로 떨어진 점
    expect(at(erase, 45, 14)).toBe(0); // 몸통
    expect(cutAway(lizard(), W, H, { x: 0, strays }, SEED).some((v) => v === 1)).toBe(false);
  });

  it('다각형으로 끊으면 다각형 안의 보이는 픽셀과 그 때문에 몸에서 끊긴 조각을 지우고, 다각형 밖의 떨어진 점은 남긴다', () => {
    // 꼬리(x 2~29)를 x 10~20에서 가로지르는 다각형. 다각형 밖이지만 몸에서 끊긴 꼬리 끝(x 2~9)과 말려 올라간 꼬리도 지운다
    const area = [
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 19 },
      { x: 10, y: 19 },
    ];
    const erase = cutAway(lizard(), W, H, { area }, SEED);
    expect([at(erase, 15, 14), at(erase, 3, 14), at(erase, 3, 5), at(erase, 8, 2)]).toEqual([1, 1, 1, 1]);
    expect([at(erase, 25, 14), at(erase, 45, 14), at(erase, 31, 25), at(erase, 25, 27)]).toEqual([0, 0, 0, 0]);
    expect(at(erase, 3, 24)).toBe(0); // 따로 떨어진 점
    // 몸 안의 점이 다각형 안에 들거나 비어 있으면 아무것도 지우지 않는다
    expect(cutAway(lizard(), W, H, { area }, { x: 15, y: 14 }).some((v) => v === 1)).toBe(false);
    expect(cutAway(lizard(), W, H, { area }, { x: 58, y: 2 }).some((v) => v === 1)).toBe(false);
  });

  it('몸 안의 점이 비어 있거나 세로선이 그림 밖이면 아무것도 지우지 않는다', () => {
    expect(cutAway(lizard(), W, H, 25, { x: 58, y: 2 }).some((v) => v === 1)).toBe(false);
    expect(cutAway(lizard(), W, H, 0, SEED).some((v) => v === 1)).toBe(false);
    expect(cutAway(lizard(), W, H, W, SEED).some((v) => v === 1)).toBe(false);
  });
});
