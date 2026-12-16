import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/config/defaults';
import { WEAPON_GRIP } from '../src/config/receptionLook';
import type { WeaponId } from '../src/config/weapons';
import { ART_PIECES, ART_PX_PER_M, artUrl, BUSH_ART, NOZZLE, VINE_TOP, WEAPON_ART } from '../src/view/weaponArt';

/** PNG 파일의 크기(px). IHDR 덩어리의 가로와 세로를 읽는다. */
function pngSize(key: string): { width: number; height: number } {
  const data = readFileSync(fileURLToPath(new URL(`../src/assets/${key}`, import.meta.url)));
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

describe('무기와 덤불 그림(2026-12-12)', () => {
  it('그림 파일의 크기가 놓는 계산에 쓰는 크기와 같고, 붙이는 자리가 그림 안에 있다', () => {
    for (const piece of ART_PIECES) {
      expect(pngSize(piece.key), piece.key).toEqual({ width: piece.width, height: piece.height });
      expect(piece.hold.x, piece.key).toBeGreaterThanOrEqual(0);
      expect(piece.hold.x, piece.key).toBeLessThanOrEqual(piece.width);
      expect(piece.hold.y, piece.key).toBeGreaterThanOrEqual(0);
      expect(piece.hold.y, piece.key).toBeLessThanOrEqual(piece.height);
    }
  });

  it('그림마다 불러올 파일 주소가 있다', () => {
    for (const piece of ART_PIECES) expect(artUrl(piece), piece.key).toBeTruthy();
  });

  it('접수의 쇠갈고리에 걸리는 점이 무기 그림 안에 있다', () => {
    for (const [kind, art] of Object.entries(WEAPON_ART)) {
      const grip = WEAPON_GRIP[kind as WeaponId];
      expect(Math.abs(grip.x) * ART_PX_PER_M, kind).toBeLessThanOrEqual(art.width / 2);
      expect(Math.abs(grip.y) * ART_PX_PER_M, kind).toBeLessThanOrEqual(art.height / 2);
    }
  });

  it('독니의 aim이 빈 밑동에서 그림의 오른쪽 아래에 있는 송곳니 끝을 가리킨다', () => {
    const fang = WEAPON_ART.hidden;
    expect(fang?.aim).toBeDefined();
    if (!fang?.aim) return;
    const across = fang.hold.x + (fang.height - fang.hold.y) / Math.tan(fang.aim);
    expect(across).toBeGreaterThan(fang.width * 0.85);
    expect(across).toBeLessThanOrEqual(fang.width);
  });

  it('스프레이 통의 노즐 끝이 통 그림의 오른쪽 끝에 있다', () => {
    const can = WEAPON_ART.heavy;
    expect(can).toBeDefined();
    if (!can) return;
    expect(NOZZLE.x).toBeGreaterThan(can.width * 0.9);
    expect(NOZZLE.x).toBeLessThanOrEqual(can.width);
    expect(NOZZLE.y).toBeLessThan(can.hold.y);
  });

  // 2026-12-16부터 덫 하나에 덩굴 한 덩이를 덫의 폭에 맞춰 늘여 놓는다(연출 담당, view/hazardView.ts의 drawBushes)
  it('보스가 까는 덫의 폭에 맞춰 늘인 덩굴이 뛰어넘을 수 있어 보인다. 키가 보통 점프의 3분의 2를 넘지 않는다', () => {
    const [vine] = BUSH_ART;
    const height = ((vine.hold.y - VINE_TOP) / vine.width) * DEFAULTS.bossSnare.width;
    expect(height).toBeLessThan((DEFAULTS.jump.height * 2) / 3);
  });
});
