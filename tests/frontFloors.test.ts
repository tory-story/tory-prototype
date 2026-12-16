import { describe, expect, it } from 'vitest';
import { frontDropOf, frontFloorAt, FrontSink } from '../src/config/frontFloors';

// 화면 맨 앞 층이 공중 발판 밑에서 가짜 바닥으로 보이지 않게, 큰 바닥에 붙은 것처럼 내려간다(2026-12-16). 숫자는 피그마 px이고 150px이 1m다
const m = (px: number): number => px / 150;
/** 바닥 선 floor에 선 토리를 따라간 화면의 아래 끝(m). 바닥 선이 화면 아래에서 1m 위다 */
const restBottom = (floor: number): number => m(floor) + 1;
const HIDDEN = 4.27;

describe('앞 층이 붙는 큰 바닥', () => {
  it('큰 바닥에 서 있으면 내려가지 않는다', () => {
    for (const [x, floor] of [[2000, 719], [7000, 738], [5700, -2590], [300, -2215], [9000, -1889], [16500, -1452]]) {
      const at = frontFloorAt(m(x), m(floor) - 0.25);
      expect(at, `x ${x}`).toBeCloseTo(m(floor), 6);
      expect(frontDropOf(at, restBottom(floor))).toBeCloseTo(0, 6);
    }
  });

  it('같은 x에 바닥이 둘이면 토리 아래의 가까운 것을 쓴다', () => {
    expect(frontFloorAt(m(5700), m(-2700))).toBeCloseTo(m(-2590), 6);
    expect(frontFloorAt(m(5700), m(-1500))).toBeCloseTo(m(738), 6);
    expect(frontFloorAt(m(-3000), m(1000))).toBeNull();
  });

  it('공중 발판에 오르면 올라간 만큼 내려가 사라진다', () => {
    expect(frontDropOf(m(719), restBottom(719 - 300))).toBeCloseTo(2, 6);
    const sink = new FrontSink();
    // 큰 방 위쪽의 긴 판(-1470)과 세로 통로의 발판(-1460)
    for (const [x, y] of [[4500, -1470], [6300, -1460]]) {
      sink.step(1 / 60, m(x), m(y) - 0.25);
      expect(sink.drop(restBottom(y), HIDDEN)).toBeCloseTo(HIDDEN, 6);
    }
  });

  it('기준 바닥이 바뀌면 툭 튀지 않고 1초 안에 새 자리로 간다', () => {
    const sink = new FrontSink();
    const y = m(-1889) - 0.25;
    sink.step(1 / 60, m(7600), y);
    let last = sink.drop(restBottom(-1889), HIDDEN);
    expect(last).toBeCloseTo(HIDDEN, 6);
    for (let i = 0; i < 60; i += 1) {
      sink.step(1 / 60, m(7650), y);
      const next = sink.drop(restBottom(-1889), HIDDEN);
      expect(last - next).toBeLessThan(0.45);
      expect(next).toBeLessThanOrEqual(last);
      last = next;
    }
    expect(last).toBeLessThan(0.05);
  });

  it('완만한 비탈에서는 앞 층이 바닥을 따라가 내려가지 않는다', () => {
    const sink = new FrontSink();
    for (let x = 4000; x < 5200; x += 8) {
      const floor = x < 4138 ? 719 : x < 5076 ? 719 + ((x - 4138) / 938) * 19 : 738;
      sink.step(1 / 60, m(x), m(floor) - 0.25);
      expect(sink.drop(restBottom(floor), HIDDEN)).toBeLessThan(0.01);
    }
  });
});
