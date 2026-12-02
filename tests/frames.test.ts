import { describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS } from '../src/config/defaults';
import { drawsFrame, FrameClock, motionOf, orderFrames, placeFrame } from '../src/view/toriFrames';
import type { MotionInput, ToriMotion } from '../src/view/toriFrames';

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
    expect(place.originY).toBeCloseTo(frames.footY / CANVAS.height, 9);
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
