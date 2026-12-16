import { describe, expect, it } from 'vitest';
import { ARENA_ART, MACHINE, MACHINE_LAMPS, ON_MACHINE, PILLAR } from '../src/config/arenaLook';
import { DEFAULTS, PPM } from '../src/config/defaults';
import { REVEAL } from '../src/config/entranceLook';
import { PARALLAX_SETS } from '../src/config/parallax';
import { GI_ARENA, GI_SECTION } from '../src/rooms/giSection';
import { fitView } from '../src/ui/viewFit';
import { arenaShot, stageOf } from '../src/view/arenaCamera';
import { stillArea } from '../src/view/parallax';

const picture = (GI_SECTION.backdrops ?? []).find(({ file }) => file === 'gi-arena')!;
const { arenaFloor } = DEFAULTS.camera;
const stage = stageOf(picture, GI_ARENA);
/** 양옆에 세운 철골의 안쪽 끝(m). 이 밖은 철골과 검은 바탕이 덮는다(view/arenaFrame.ts) */
const PILLAR_WIDE = ((ARENA_ART.width - PILLAR.from) / ARENA_ART.width) * picture.width;
const opening = { left: stage.left + PILLAR_WIDE, right: stage.right - PILLAR_WIDE };
/** 창의 크기(px)와 이름. 16:9, 주소 줄이 있는 브라우저 창, 16:10, 4:3, 옆으로 아주 긴 창이다 */
const WINDOWS = [
  ['16:9', 1920, 1080],
  ['브라우저 창', 1900, 940],
  ['16:10', 1280, 800],
  ['4:3', 1024, 768],
  ['옆으로 긴 창', 2400, 1000],
] as const;

/** 창에서 보이는 네모(m)와 배율 */
function seen(width: number, height: number): { left: number; right: number; top: number; bottom: number; zoom: number } {
  const { view } = fitView(width, height);
  const { x, y, zoom } = arenaShot(picture, GI_ARENA, view, arenaFloor);
  const half = { x: view.width / 2 / zoom / PPM, y: view.height / 2 / zoom / PPM };
  return { left: x - half.x, right: x + half.x, top: y - half.y, bottom: y + half.y, zoom };
}

/** 결투장 그림의 px을 방의 자리(m)로 바꾼다 */
const place = ({ x, y }: { x: number; y: number }): { x: number; y: number } => ({ x: picture.x + x / ARENA_ART.perMeter, y: picture.y + y / ARENA_ART.perMeter });

describe('보스전의 고정 시야(view/arenaCamera.ts)', () => {
  it.each(WINDOWS)('%s에서 싸우는 자리가 화면 한가운데에 다 들어오고 그림 위의 빈자리가 보이지 않는다', (_, width, height) => {
    const { left, right, top } = seen(width, height);
    expect((left + right) / 2).toBeCloseTo((GI_ARENA.left + GI_ARENA.right) / 2, 6);
    expect(left).toBeLessThanOrEqual(GI_ARENA.left);
    expect(right).toBeGreaterThanOrEqual(GI_ARENA.right);
    expect(top).toBeGreaterThanOrEqual(picture.y);
  });

  it.each(WINDOWS)('%s에서 바닥 선이 화면 아래 끝에서 정한 높이에 있어 무기 칸과 대사 상자가 바닥을 덮지 않는다', (_, width, height) => {
    const { bottom, zoom } = seen(width, height);
    expect((bottom - GI_ARENA.floorY) * zoom * PPM).toBeCloseTo(arenaFloor, 6);
  });

  it('흔한 창에서는 무대가 화면을 채워 양옆에 빈자리가 거의 남지 않는다', () => {
    for (const [name, width, height] of WINDOWS.slice(0, 4)) {
      const { left, right } = seen(width, height);
      expect(Math.max(0, stage.left - left, right - stage.right) / (right - left), name).toBeLessThan(0.04);
    }
  });

  it('위에서 떨어지는 것은 화면 위 끝 밖에서 시작한다', () => {
    const highest = GI_ARENA.floorY - picture.y;
    const { bossRock, weapon } = DEFAULTS;
    expect(bossRock.dropHeight - bossRock.size / 2).toBeGreaterThan(highest);
    expect(weapon.dropHeight).toBeGreaterThan(highest);
  });
});

describe('싸움터 양옆의 철골(view/arenaFrame.ts)', () => {
  it('경기 진행자와 접수대의 문을 가리고, 싸우는 자리는 가리지 않는다', () => {
    const host = (GI_SECTION.talkers ?? []).find(({ role }) => role === 'host')!;
    expect(host.x + 0.6).toBeLessThan(opening.left);
    expect(host.door!.x + 0.4).toBeLessThan(opening.left);
    expect(opening.left).toBeLessThan(GI_ARENA.left);
    expect(opening.right).toBeGreaterThan(GI_ARENA.right);
  });

  it('싸우는 자리의 끝에서 0.6m 이내에 서서 어디까지 갈 수 있는지 보인다', () => {
    expect(GI_ARENA.left - opening.left).toBeLessThan(0.6);
    expect(opening.right - GI_ARENA.right).toBeLessThan(0.6);
  });

  it('고철에 가린 아래쪽을 위쪽으로 이어 붙일 만큼 오려 쓰는 부분이 길다', () => {
    expect(ARENA_ART.height + 200 - PILLAR.solid).toBeLessThanOrEqual(PILLAR.solid);
  });
});

describe('결투장 배경의 기계와 등(config/arenaLook.ts)', () => {
  const set = PARALLAX_SETS.find(({ pictures }) => pictures.includes('gi-arena'))!;
  const pictures = (GI_SECTION.backdrops ?? []).filter(({ file }) => set.pictures.includes(file));
  const left = Math.min(...pictures.map(({ x }) => x));
  const top = Math.min(...pictures.map(({ y }) => y));
  const whole = { x: left, y: top, width: Math.max(...pictures.map(({ x, width }) => x + width)) - left, height: Math.max(...pictures.map(({ y, height }) => y + height)) - top };

  it('결투장 그림의 크기가 맞다', () => {
    expect(picture.width * ARENA_ART.perMeter).toBeCloseTo(ARENA_ART.width, 0);
    expect(picture.height * ARENA_ART.perMeter).toBeCloseTo(ARENA_ART.height, 0);
  });

  it('기계를 줄여 옮겨도 먼 층이 무대를 다 덮는다', () => {
    const { still } = set;
    expect(still?.picture).toBe('gi-arena');
    for (const slot of MACHINE.slots) {
      const box = stillArea(whole, picture, slot, still!);
      expect(box.width).toBeCloseTo(whole.width * MACHINE.scale, 6);
      expect(box.x).toBeLessThanOrEqual(opening.left);
      expect(box.x + box.width).toBeGreaterThanOrEqual(opening.right);
      expect(box.y).toBeLessThanOrEqual(picture.y);
      // 아래는 앞 층의 바닥 판(바닥 선 위 0.3m부터)이 가린다
      expect(box.y + box.height).toBeGreaterThanOrEqual(GI_ARENA.floorY - 0.3);
    }
    expect(stillArea(whole, picture, 3, still!)).toEqual(whole);
  });

  it('줄여 옮긴 먼 층에 그려진 등이 빛을 얹는 자리와 같다', () => {
    const box = stillArea(whole, picture, 1, set.still!);
    for (const [i, part] of (['left', 'right', 'top', 'middle'] as const).entries()) {
      const [x, y] = ON_MACHINE[part];
      // 먼 층 안에서의 자리(m)를 줄여 옮긴 네모에 얹는다
      const drawn = { x: box.x + (picture.x + x / ARENA_ART.perMeter - whole.x) * MACHINE.scale, y: box.y + (picture.y + y / ARENA_ART.perMeter - whole.y) * MACHINE.scale };
      const lit = place(MACHINE_LAMPS[i]);
      expect(drawn.x, part).toBeCloseTo(lit.x, 6);
      expect(drawn.y, part).toBeCloseTo(lit.y, 6);
    }
  });

  it('바닥을 비추는 큰 등 둘이 어느 창에서나 보이고, 싸우는 자리의 양 끝에서 같은 거리에 있다', () => {
    const [a, b] = MACHINE_LAMPS.slice(0, 2).map(place);
    for (const [name, width, height] of WINDOWS) {
      const view = seen(width, height);
      for (const { x, y } of [a, b]) {
        expect(x - 0.4, name).toBeGreaterThan(view.left);
        expect(x + 0.4, name).toBeLessThan(view.right);
        expect(y - 0.4, name).toBeGreaterThan(view.top);
      }
    }
    expect(Math.abs(a.x - GI_ARENA.left - (GI_ARENA.right - b.x))).toBeLessThan(0.1);
  });

  it('들어서는 장면에서 켜지는 기계의 등이 싸울 때 빛나는 등과 같은 자리다', () => {
    const lens = REVEAL.lamps.slice(0, 2).flatMap((lamp) => lamp.lens.map(([x, y]) => `${x},${y}`));
    expect(lens.sort()).toEqual(MACHINE_LAMPS.map(({ x, y }) => `${x},${y}`).sort());
  });

  it('들어서는 장면에서 켜지는 등이 모두 철골 사이에 있다', () => {
    for (const { lens } of REVEAL.lamps) {
      for (const [x] of lens) {
        expect(picture.x + x / ARENA_ART.perMeter).toBeGreaterThan(opening.left);
        expect(picture.x + x / ARENA_ART.perMeter).toBeLessThan(opening.right);
      }
    }
  });
});
