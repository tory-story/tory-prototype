import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { Scheme } from '../src/config/presets';
import { initPhysics } from '../src/physics/world';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import { DRAWING_PX_PER_M, HEAD_AT, headOutline, HIP_AT, severedPaint, TORSO_AT, toriPaint, trunkOutline } from '../src/tori/drawing';
import type { LegPose, ToriPose } from '../src/tori/drawing';
import { bendLocal, firstLinkIndex, outlineContrast, pathLength, SPINE_SPAN, spineTurn, spotPlaces, tailSamples, tailWidth, totalLinks } from '../src/tori/look';
import type { Paint } from '../src/tori/paint';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

const FLAT: RoomData = { ...room([ground(0, 60)]), spawn: { x: 30, y: -0.5 } };
const config = cloneConfig(DEFAULTS);
/**
 * 그림 배율이 1인 설정. 그림에서 옮긴 윤곽이 그림에서 잰 자리에 그대로 오는지 보는 테스트에 쓴다.
 * 2026-12-02에 몸 치수를 걷기 프레임에 맞추며 기본값으로 그리면 몸통과 머리가 줄어들게 됐다(src/tori/drawing.ts의 drawScale).
 */
const native = cloneConfig(DEFAULTS);
native.legs.frontX = 0.3;
native.legs.hindX = 0.3;
native.torso.thickness = 0.3;
native.look.headScale = 1;
native.tail.hipX = 0.37;

/** 그리는 쪽이 받는 꼬리 관절 자리(스텝 사이를 보간한 것). 꼬리는 2026-11-30부터 자세로 움직인다(PLAN 2.9). */
function joints(sim: Simulation): Point[] {
  return sim.toriLook().tail;
}

describe('토리 겉모습의 윤곽', () => {
  it('윤곽 계산 파일은 Phaser를 가져오지 않는다', () => {
    for (const file of ['look.ts', 'drawing.ts', 'paint.ts']) {
      const source = readFileSync(new URL(`../src/tori/${file}`, import.meta.url), 'utf8');
      expect(source).not.toMatch(/from 'phaser'/);
    }
  });

  it('꼬리 띠의 폭은 밑동에서 끝으로 가며 늘지 않고, 자르지 않은 끝은 뾰족하고 자른 끝은 뭉툭하다', () => {
    const last = totalLinks(config);
    for (const pointed of [true, false]) {
      let previous = Infinity;
      for (let u = 0; u <= last; u += 0.05) {
        const width = tailWidth(config, u, pointed);
        expect(width).toBeLessThanOrEqual(previous + 1e-9);
        previous = width;
      }
    }
    expect(tailWidth(config, 0, true)).toBeCloseTo(config.look.tailBase);
    expect(tailWidth(config, last, true)).toBeCloseTo(0);
    expect(tailWidth(config, config.tail.baseLinks, false)).toBeGreaterThan(config.look.tailBase * 0.5);
  });

  for (const scheme of ['A', 'B'] as Scheme[]) {
    it(`${scheme} 방식에서 남은 구간 3, 2, 1, 0의 꼬리 띠 길이가 사슬 길이와 5% 안으로 맞는다`, () => {
      for (let sectionsLeft = config.tail.sections; sectionsLeft >= 0; sectionsLeft -= 1) {
        const sim = new Simulation(cloneConfig(DEFAULTS), FLAT, scheme, { sectionsLeft });
        const input = createInputState();
        let checked = 0;
        for (let i = 0; i < Math.round(2 / FIXED_DT); i += 1) {
          // 걷다가 돌아서고, 휘두르고, 마우스를 위로 들어 꼬리를 크게 굽힌다
          input.moveX = i < 50 ? 1 : i < 100 ? -1 : 0;
          input.pressed.attack = i === 60;
          input.pointerActive = true;
          input.pointer = { x: sim.tori.position.x + Math.cos(i / 10), y: sim.tori.position.y - 1.2 };
          sim.step(input);
          if (i % 10 !== 0) continue;
          const { links } = sim.tori.tail;
          const pointed = links[links.length - 1].section === config.tail.sections;
          const samples = tailSamples(config, joints(sim), firstLinkIndex(config, links[0].section), pointed);
          const chain = links.length * config.tail.linkLength;
          const band = pathLength(samples);
          expect(Math.abs(band - chain) / chain, `남은 구간 ${sectionsLeft}, ${i}번째 스텝`).toBeLessThan(0.05);
          for (let k = 1; k < samples.length; k += 1) expect(samples[k].r).toBeLessThanOrEqual(samples[k - 1].r + 1e-9);
          expect(samples[samples.length - 1].r > 0).toBe(!pointed);
          checked += 1;
        }
        expect(checked).toBeGreaterThan(10);
      }
    });
  }

  /** 그림의 px 좌표를 그대로 세계 좌표로 쓰는 자세(왼쪽을 본다). 쉬는 자세면 도형이 그림과 같은 자리에 온다. */
  const at = ([x, y]: readonly [number, number]): Point => ({ x: x / DRAWING_PX_PER_M, y: y / DRAWING_PX_PER_M });
  const legs: LegPose[] = [true, false].flatMap((front) =>
    [true, false].map((near) => {
      const hip = at([front ? 430 : 880, 640]);
      return { front, near, hip, knee: { x: hip.x + 0.05, y: hip.y + 0.15 }, foot: { x: hip.x, y: hip.y + 0.32 } };
    }),
  );
  function restPose(headDeg = 0, tailDownDeg = 18): ToriPose {
    const hip = at(HIP_AT);
    const a = (tailDownDeg * Math.PI) / 180;
    const { linkLength } = config.tail;
    const tailJoints = Array.from({ length: totalLinks(config) + 1 }, (_, i) => ({ x: hip.x + Math.cos(a) * linkLength * i, y: hip.y + Math.sin(a) * linkLength * i }));
    return {
      torso: { ...at(TORSO_AT), angle: 0 },
      head: { ...at(HEAD_AT), angle: (headDeg * Math.PI) / 180 },
      flip: -1,
      tailJoints,
      tailFirst: 0,
      pointed: true,
      legs,
    };
  }
  /** 도형 목록에 들어 있는 모든 수(꼭짓점, 그라데이션의 양 끝, 타원의 자리와 반지름) */
  const numbersOf = (paints: readonly Paint[]): number[] =>
    paints.flatMap((p) => {
      if (p.kind === 'clip') return [...p.points.flatMap(({ x, y }) => [x, y]), ...numbersOf(p.paints)];
      if (p.kind === 'ellipse') return [p.x, p.y, p.rx, p.ry, p.angle ?? 0];
      const fill = p.kind === 'poly' && typeof p.fill !== 'number' ? [p.fill.from.x, p.fill.from.y, p.fill.to.x, p.fill.to.y] : [];
      return [...p.points.flatMap(({ x, y }) => [x, y]), ...fill];
    });
  const box = (points: readonly Point[]): { left: number; right: number; top: number; bottom: number } => ({
    left: Math.min(...points.map((p) => p.x)) * DRAWING_PX_PER_M,
    right: Math.max(...points.map((p) => p.x)) * DRAWING_PX_PER_M,
    top: Math.min(...points.map((p) => p.y)) * DRAWING_PX_PER_M,
    bottom: Math.max(...points.map((p) => p.y)) * DRAWING_PX_PER_M,
  });

  it('쉬는 자세에서 머리와 몸통이 디자인 담당 그림에서 잰 자리에 온다', () => {
    // 머리는 그림에서 x 66~367, y 292~535의 둥근 공이다
    const head = box(headOutline(native, restPose()));
    expect(head.left).toBeGreaterThan(60);
    expect(head.left).toBeLessThan(72);
    expect(head.right).toBeGreaterThan(362);
    expect(head.right).toBeLessThan(374);
    expect(head.top).toBeGreaterThan(286);
    expect(head.top).toBeLessThan(298);
    expect(head.bottom).toBeGreaterThan(528);
    expect(head.bottom).toBeLessThan(542);
    // 몸통은 가운데(x 590)에서 등 562, 배 785로 두께가 0.3m다
    const trunk = box(trunkOutline(native, restPose()));
    expect(trunk.bottom).toBeGreaterThan(778);
    expect(trunk.bottom).toBeLessThan(792);
    expect(trunk.right).toBeGreaterThan(990);
  });

  it('기본 치수로 그린 토리는 디자인 담당의 걷기 프레임과 크기가 같다', () => {
    // 걷기 프레임(src/assets/tori/walk-01~04.png)은 코끝에서 꼬리 끝까지 화면 210~224px(1080p, 150px이 1m)이고,
    // 코끝은 몸 가운데에서 0.71m 앞, 머리 위는 바닥에서 80~84px이다(docs/art-spec.md). 공격하면 코드 그림으로 바뀌므로
    // 쉬는 자세의 코드 그림이 이와 10px 넘게 다르면 공격할 때 토리가 커지거나 작아져 보인다.
    const sim = new Simulation(config, FLAT, 'B');
    const input = createInputState();
    for (let i = 0; i < 90; i += 1) sim.step(input);
    const look = sim.toriLook();
    const { position, standDistance } = sim.tori;
    const paints = toriPaint(config, { torso: look.torso, head: look.head, arch: look.arch, flip: 1, tailJoints: look.tail, tailFirst: 0, pointed: true, legs: [] });
    const points = paints.flatMap((p) => (p.kind === 'poly' || p.kind === 'line' ? p.points : []));
    const px = (m: number): number => m * 150;
    const nose = Math.max(...points.map((p) => p.x)) - position.x;
    const tail = Math.min(...points.map((p) => p.x)) - position.x;
    const top = position.y + standDistance - Math.min(...points.map((p) => p.y));
    sim.free();
    expect(Math.abs(px(nose - tail) - 220)).toBeLessThan(10);
    expect(Math.abs(nose - 0.71)).toBeLessThan(0.03);
    expect(px(top)).toBeGreaterThan(76);
    expect(px(top)).toBeLessThan(88);
  });

  it('머리를 돌리거나 꼬리를 들거나 돌아서는 중에도 칠할 도형의 모든 수가 유한하다', () => {
    const poses = [restPose(), restPose(25), restPose(-25), restPose(0, -90), { ...restPose(10), flip: 0.2 }, { ...restPose(10), flip: 1 }, { ...restPose(), ground: 1.2 }];
    for (const pose of poses) {
      const numbers = numbersOf(toriPaint(config, pose));
      expect(numbers.length).toBeGreaterThan(1000);
      expect(numbers.every(Number.isFinite)).toBe(true);
    }
    // 잘려 나간 조각(3구간과 4구간)도 같다
    const first = firstLinkIndex(config, config.tail.sections - 1);
    const piece = restPose().tailJoints.slice(first);
    for (const side of [1, -1]) expect(numbersOf(severedPaint(config, piece, first, true, side)).every(Number.isFinite)).toBe(true);
  });

  it('목과 엉덩이가 뼈대를 따라가 이음매가 벌어지지 않는다', () => {
    const rest = trunkOutline(native, restPose());
    const x = rest.map((p) => p.x * DRAWING_PX_PER_M);
    // 머리를 25도 돌리면 목 앞쪽(그림의 x 350 앞)은 머리 구 둘레로 같이 돌고, 몸통 가운데는 그대로다
    const turned = trunkOutline(native, restPose(25));
    const moved = rest.map((p, i) => Math.hypot(turned[i].x - p.x, turned[i].y - p.y));
    expect(Math.max(...moved.filter((_, i) => x[i] < 340))).toBeGreaterThan(0.02);
    expect(Math.max(...moved.filter((_, i) => x[i] > 560 && x[i] < 780))).toBeLessThan(1e-9);
    // 꼬리를 위로 들면 엉덩이 뒤쪽(x 990 뒤)이 밑동 관절 둘레로 따라 돈다
    const raised = trunkOutline(native, restPose(0, -90));
    const lifted = rest.map((p, i) => Math.hypot(raised[i].x - p.x, raised[i].y - p.y));
    expect(Math.max(...lifted.filter((_, i) => x[i] > 985))).toBeGreaterThan(0.02);
    expect(Math.max(...lifted.filter((_, i) => x[i] > 560 && x[i] < 780))).toBeLessThan(1e-9);
  });

  it('등뼈가 솟으면 몸통 윤곽의 가운데가 들리고 양 끝이 내려가며, 휨이 0이면 단단한 몸통과 같다', () => {
    const rest = trunkOutline(native, restPose());
    expect(trunkOutline(native, { ...restPose(), arch: 0 })).toEqual(rest);
    const x = rest.map((p) => p.x * DRAWING_PX_PER_M);
    const arched = trunkOutline(native, { ...restPose(), arch: (14 * Math.PI) / 180 });
    const rise = (from: number, to: number): number[] => rest.map((p, i) => p.y - arched[i].y).filter((_, i) => x[i] > from && x[i] < to);
    // 몸통 가운데(그림 x 600~700)는 거의 그대로이고, 어깨(x 450~520)와 엉덩이 뒤(x 900 뒤)는 내려간다. y는 아래가 +다.
    // 목 앞(x 450 앞)은 머리에 묶여 머리 자세를 따른다.
    expect(Math.max(...rise(600, 700).map(Math.abs))).toBeLessThan(0.004);
    expect(Math.max(...rise(450, 520))).toBeLessThan(-0.005);
    expect(Math.max(...rise(900, 1000))).toBeLessThan(-0.005);
  });

  it('등뼈를 휘는 계산은 몸통 가운데를 그대로 두고, 등뼈를 따라 잰 길이를 지킨다', () => {
    const arch = 0.4;
    expect(bendLocal(0, { x: 0.3, y: 0.1 })).toEqual({ x: 0.3, y: 0.1 });
    expect(bendLocal(arch, { x: 0, y: 0.1 })).toEqual({ x: 0, y: 0.1 });
    // 등뼈 위의 점을 촘촘히 이은 길이가 곧은 몸의 길이와 같다
    let length = 0;
    let last = bendLocal(arch, { x: -0.4, y: 0 });
    for (let i = 1; i <= 80; i += 1) {
      const next = bendLocal(arch, { x: -0.4 + i * 0.01, y: 0 });
      length += Math.hypot(next.x - last.x, next.y - last.y);
      last = next;
    }
    expect(length).toBeCloseTo(0.8, 4);
    // 등뼈 방향은 앞으로 갈수록 휜 만큼 돈다(어깨와 엉덩이 사이에서 arch만큼)
    expect(spineTurn(arch, SPINE_SPAN / 2) - spineTurn(arch, -SPINE_SPAN / 2)).toBeCloseTo(arch, 9);
  });

  it('먼 쪽 눈은 머리보다 먼저 칠해 이마 뒤로 가려지고, 가까운 쪽 다리는 머리와 몸통보다 나중에 칠한다', () => {
    const paints = toriPaint(config, restPose());
    const headClip = paints.findIndex((p) => p.kind === 'clip' && p.paints.some((q) => q.kind === 'line'));
    const trunkClip = paints.findIndex((p) => p.kind === 'clip');
    expect(trunkClip).toBeGreaterThan(-1);
    const headAt = paints.findIndex((p, i) => i > trunkClip && p.kind === 'clip');
    expect(headAt).toBeGreaterThan(trunkClip);
    expect(headClip).toBeGreaterThan(-1);
    // 머리 바로 앞의 타원 넷이 먼 쪽 눈이다(검은 테, 흰자, 눈동자, 반짝임)
    const before = paints.slice(headAt - 4, headAt);
    expect(before.every((p) => p.kind === 'ellipse')).toBe(true);
    // 머리 뒤에는 가까운 쪽 눈과 가까운 쪽 다리가 온다
    expect(paints.length - headAt).toBeGreaterThan(20);
  });

  it('회귀 비늘은 자를 수 있는 구간마다 하나씩 그 구간 위에 놓이고, 잘린 조각이 제 비늘을 가져간다', () => {
    const { baseLinks, linksPerSection, sections, linkLength } = config.tail;
    const joints = (first: number, count: number): Point[] => Array.from({ length: count + 1 }, (_, i) => ({ x: -(first + i) * linkLength, y: 0 }));
    const full = spotPlaces(config, tailSamples(config, joints(0, totalLinks(config)), 0, true));
    expect(full).toHaveLength(sections);
    full.forEach((spot, k) => {
      const from = (baseLinks + k * linksPerSection) * linkLength;
      expect(-spot.x).toBeGreaterThan(from);
      expect(-spot.x).toBeLessThan(from + linksPerSection * linkLength);
    });
    // 두 구간을 자르면 몸에는 둘이 남고, 잘린 조각(3구간과 4구간)이 둘을 가져간다
    const kept = baseLinks + (sections - 2) * linksPerSection;
    expect(spotPlaces(config, tailSamples(config, joints(0, kept), 0, false))).toHaveLength(sections - 2);
    const first = firstLinkIndex(config, sections - 1);
    expect(spotPlaces(config, tailSamples(config, joints(first, 2 * linksPerSection), first, true))).toHaveLength(2);
    // 밑동만 남으면 비늘이 없다
    expect(spotPlaces(config, tailSamples(config, joints(0, baseLinks), 0, false))).toHaveLength(0);
  });

  it('어떤 밝기의 배경 앞에서도 외곽선이나 밝은 테 가운데 하나는 배경과 3:1 이상 차이 난다(WCAG 1.4.11)', () => {
    for (let background = 0; background <= 1; background += 0.005) {
      expect(outlineContrast(config, background), `배경 밝기 ${background.toFixed(3)}`).toBeGreaterThanOrEqual(3);
    }
  });
});
