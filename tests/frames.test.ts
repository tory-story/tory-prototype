import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import type { Point } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import { drawsFrame, FrameClock, FrameSettle, footLine, measureFooting, motionOf, orderFrames, placeFrame } from '../src/view/toriFrames';
import type { FramePlace, GroundProbe, MotionInput, ToriMotion } from '../src/view/toriFrames';
import { GI_SECTION } from '../src/rooms/giSection';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

// 디자인 담당이 그린 움직임 프레임을 고르고 놓는 계산(docs/art-spec.md의 "캐릭터 움직임 프레임", src/view/toriFrames.ts).
// 그림 파일의 장 수와 크기는 여기서 검사하지 않는다. 디자인 담당이 그림을 올리거나 바꿔도 테스트에 걸려 배포가 멈추지 않게 하려는 것이다.

const STANDING: MotionInput = { pinned: false, downed: false, tailBusy: false, grounded: true, speed: 0 };
const FULL_TAIL = { manualTail: false, cut: false };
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
    ];
    expect(orderFrames(paths, 'walk')).toEqual([
      '../assets/tori/walk-01.png',
      '../assets/tori/walk-02.png',
      '../assets/tori/walk-3.png',
      '../assets/tori/walk-10.png',
    ]);
    expect(orderFrames(paths, 'jump')).toEqual([]);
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

  it('걷기, 서 있기, 공중은 프레임으로, 공격과 쓰러짐과 깔림과 자른 꼬리는 코드로 그린다', () => {
    const { frames } = DEFAULTS;
    const drawn = MOTIONS.filter((motion) => drawsFrame(frames, motion, FULL_TAIL));
    expect(drawn).toEqual(['walk', 'idle', 'air']);
    // 프레임의 꼬리는 자르지 않은 길이라서, 자른 뒤에는 남은 길이와 회귀 비늘이 보이게 코드로 그린다
    expect(MOTIONS.filter((motion) => drawsFrame(frames, motion, { manualTail: false, cut: true }))).toEqual([]);
    // A 방식은 마우스로 움직이는 꼬리가 보여야 한다
    expect(MOTIONS.filter((motion) => drawsFrame(frames, motion, { manualTail: true, cut: false }))).toEqual([]);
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

    const { frames: keep } = cloneConfig(DEFAULTS);
    keep.cutTail = true;
    expect(drawsFrame(keep, 'walk', { manualTail: false, cut: true })).toBe(true);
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
    // 마을 첫째 장의 오른쪽 끝(피그마 -5400)에서 오르막을 지나 복도(-1400)까지 갔다가 돌아온다
    const sim = new Simulation(cloneConfig(DEFAULTS), { ...GI_SECTION, spawn: { x: -5400 / 150, y: 1813 / 150 - 0.5 } }, 'B');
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
