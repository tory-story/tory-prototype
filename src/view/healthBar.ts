import type Phaser from 'phaser';
import { toPx } from '../physics/world';
import { OPEN_COLOR } from './openingMark';

/**
 * 적의 머리 위 얇은 체력바(PLAN 6.3). 큰 경비 몬스터, 첫 전투 상대, 보스가 처음 맞은 뒤부터 뜨고, 쓰러지면 사라진다.
 * 무기마다 깎이는 양이 보이게, 방금 깎인 만큼은 밝은 조각으로 잠깐 남았다가 줄어든다. 숫자는 띄우지 않는다.
 * 크기는 자리값이다. 폭 0.9m(화면 90px), 두께 0.07m(7px), 머리 위 0.25m에 뜬다.
 */
const BAR = { width: 0.9, height: 0.07, above: 0.25, edge: 0.015, openEdge: 0.03 };
/** 방금 깎인 조각이 머무는 시간(초)과 줄어드는 빠르기(1초에 체력 비율) */
const LAG = { holdSeconds: 0.35, perSecond: 0.9 };
const COLORS = { back: 0x14181d, edge: 0x0b0d10, fill: 0xd9503d, lag: 0xf4e3c4 };
/** 그림 위에 뜬다(토리 그림 20, 불빛 21~22보다 앞) */
const DEPTH = 30;

interface Lag {
  /** 밝은 조각의 끝(체력 비율) */
  value: number;
  /** 지난 프레임의 체력 비율 */
  last: number;
  /** 밝은 조각이 줄기 시작할 때까지 남은 시간(초) */
  hold: number;
  seen: boolean;
}

export class HealthBars {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly lags = new Map<string, Lag>();

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(DEPTH);
  }

  /** 프레임마다 그리기 전에 부른다 */
  begin(): void {
    this.g.clear();
    for (const lag of this.lags.values()) lag.seen = false;
  }

  /**
   * key의 적을 그린다. x는 머리 가운데, top은 머리 꼭대기(방 좌표, m)이고 ratio는 남은 체력 비율이다. 한 번도 맞지 않았으면 그리지 않는다.
   * width는 막대의 폭(m)이다. 작은 몬스터는 몸에 맞춰 좁게 띄운다. open이면 빈틈이라 테를 하얗고 두껍게 두른다(view/openingMark.ts).
   */
  draw(key: string, x: number, top: number, ratio: number, dt: number, width: number = BAR.width, open = false): void {
    const health = Math.max(0, Math.min(1, ratio));
    const lag = this.lags.get(key) ?? { value: health, last: health, hold: 0, seen: true };
    lag.seen = true;
    // 깎인 순간 조각이 잠깐 머물고, 그 뒤 체력까지 줄어든다. 체력이 다시 차면(싸움을 다시 하면) 조각도 따라 오른다
    if (health < lag.last - 1e-6) lag.hold = LAG.holdSeconds;
    if (lag.hold > 0) lag.hold -= dt;
    else lag.value = Math.max(health, lag.value - LAG.perSecond * dt);
    lag.value = Math.max(lag.value, health);
    lag.last = health;
    this.lags.set(key, lag);
    if (health >= 1 - 1e-6 || health <= 0) return;
    const g = this.g;
    const [left, y] = [x - width / 2, top - BAR.above - BAR.height];
    const edge = open ? BAR.openEdge : BAR.edge;
    g.fillStyle(open ? OPEN_COLOR : COLORS.edge, open ? 1 : 0.9).fillRect(toPx(left - edge), toPx(y - edge), toPx(width + edge * 2), toPx(BAR.height + edge * 2));
    g.fillStyle(COLORS.back, 0.85).fillRect(toPx(left), toPx(y), toPx(width), toPx(BAR.height));
    g.fillStyle(COLORS.lag, 0.9).fillRect(toPx(left), toPx(y), toPx(width * lag.value), toPx(BAR.height));
    g.fillStyle(COLORS.fill, 1).fillRect(toPx(left), toPx(y), toPx(width * health), toPx(BAR.height));
  }

  /** 이번 프레임에 그리지 않은 적의 기록을 지운다 */
  end(): void {
    for (const [key, lag] of this.lags) if (!lag.seen) this.lags.delete(key);
  }

  destroy(): void {
    this.g.destroy();
  }
}
