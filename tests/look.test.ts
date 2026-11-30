import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { Scheme } from '../src/config/presets';
import { initPhysics } from '../src/physics/world';
import type { Point, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import {
  bodySamples,
  emptyShapes,
  firstLinkIndex,
  headLook,
  outlineContrast,
  pathLength,
  spotPlaces,
  tailSamples,
  tailWidth,
  totalLinks,
  tube,
} from '../src/tori/look';
import type { TailLink } from '../src/tori/tail';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

const FLAT: RoomData = { ...room([ground(0, 60)]), spawn: { x: 30, y: -0.5 } };
const config = cloneConfig(DEFAULTS);

function joints(sim: Simulation, links: readonly TailLink[]): Point[] {
  const half = config.tail.linkLength / 2;
  return [sim.pointOf(links[0].body, { x: 0, y: half }), ...links.map(({ body }) => sim.pointOf(body, { x: 0, y: -half }))];
}

describe('토리 겉모습의 윤곽', () => {
  it('윤곽 계산 파일은 Phaser를 가져오지 않는다', () => {
    const source = readFileSync(new URL('../src/tori/look.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/from 'phaser'/);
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
    expect(tailWidth(config, last, true)).toBeCloseTo(0);
    expect(tailWidth(config, config.tail.baseLinks, false)).toBeGreaterThan(config.look.tailTip);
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
          input.pointer = { x: sim.tori.torso.translation().x + Math.cos(i / 10), y: sim.tori.torso.translation().y - 1.2 };
          sim.step(input);
          if (i % 10 !== 0) continue;
          const { links } = sim.tori.tail;
          const pointed = links[links.length - 1].section === config.tail.sections;
          const samples = tailSamples(config, joints(sim, links), firstLinkIndex(config, links[0].section), pointed);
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

  it('몸통, 목, 머리가 이어지고 모든 점과 꼭짓점이 유한하다', () => {
    const sim = new Simulation(cloneConfig(DEFAULTS), FLAT, 'B');
    const input = createInputState();
    for (let i = 0; i < 30; i += 1) sim.step(input);
    for (const flip of [1, -1, 0.2]) {
      const head = headLook(config, sim.poseOf(sim.tori.head), flip, config.look.outline);
      const body = bodySamples(config, sim.poseOf(sim.tori.torso), flip, head);
      // 목의 끝이 머리가 목에 닿는 점이다
      expect(body[body.length - 1]).toMatchObject({ x: head.neck.x, y: head.neck.y });
      const shapes = emptyShapes();
      tube(body, config.look.outline, shapes);
      for (const point of [...shapes.polys.flat(), ...shapes.circles, ...head.crown, ...head.snout, ...head.throat]) {
        expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true);
      }
    }
  });

  it('그림대로 그린 머리는 충돌 구보다 크고, 머리를 든 높이를 0으로 하면 키가 낮아진다', () => {
    const pose = { x: 0, y: 0, angle: 0 };
    const top = (lift: number): number => {
      const look = cloneConfig(DEFAULTS);
      look.look.headLift = lift;
      return Math.min(...headLook(look, pose, 1).crown.map((p) => p.y));
    };
    expect(config.look.headHeight / (config.head.radius * 2)).toBeGreaterThan(1.2);
    expect(top(0) - top(config.look.headLift)).toBeCloseTo(config.look.headLift);
  });

  it('회귀 비늘 셋은 자를 수 없는 밑동 위에 몸 쪽부터 놓인다', () => {
    const joints = Array.from({ length: totalLinks(config) + 1 }, (_, i) => ({ x: -i * config.tail.linkLength, y: 0 }));
    const samples = tailSamples(config, joints, 0, true);
    const spots = spotPlaces(config, samples);
    expect(spots).toHaveLength(config.tail.sections);
    const base = config.tail.baseLinks * config.tail.linkLength;
    spots.forEach((spot, k) => {
      expect(-spot.x).toBeGreaterThan(0);
      expect(-spot.x).toBeLessThan(base);
      if (k > 0) expect(spot.x).toBeLessThan(spots[k - 1].x);
    });
  });

  it('어떤 밝기의 배경 앞에서도 외곽선이나 밝은 테 가운데 하나는 배경과 3:1 이상 차이 난다(WCAG 1.4.11)', () => {
    for (let background = 0; background <= 1; background += 0.005) {
      expect(outlineContrast(config, background), `배경 밝기 ${background.toFixed(3)}`).toBeGreaterThanOrEqual(3);
    }
  });
});
