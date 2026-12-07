import { FIXED_DT } from '../config/defaults';
import type { SnareConfig, VineConfig } from '../config/opponents';
import type { TrapData } from '../rooms/rooms';
import { Trap } from './hazards';
import type { Box } from './opponent';

/**
 * 보스의 1페이즈 공격이 남기는 것(PLAN 2.1의 보스전, 10절 묶음 하). 날아가는 덩굴과 보스가 깐 덩굴 덫이다.
 * 둘 다 물리 바디가 아니다. 덩굴은 코드가 곧게 옮기고, 판정은 결투(sim/duel.ts)가 사각형으로 한다(CLAUDE.md 반드시 지킬 것 4번).
 */

/**
 * 쏜 덩굴 하나. 보스의 덩굴과 #9의 장치(묶음 너)가 함께 쓴다. 끝(tipX)이 앞장서고 꼬리가 length만큼 뒤따른다. y는 덩굴 가운데의 높이다.
 * 날아가는 빠르기와 굵기는 쏜 쪽의 설정(보스는 bossVine, 장치는 launcher)을 받는다.
 */
export class Vine {
  tipX: number;
  readonly y: number;
  /** 날아가는 쪽. 오른쪽 1, 왼쪽 -1 */
  readonly direction: 1 | -1;
  /** 이만큼(m) 날아가면 사라진다. 없으면 설정의 range다(보스). 장치는 자리마다 방 데이터의 range를 준다. */
  readonly range: number | null;
  /** 쏜 뒤 간 거리(m) */
  traveled = 0;
  /** 꼬리에 맞아 끊어졌거나 토리에 닿아 사라졌는지 */
  gone = false;

  constructor(x: number, y: number, direction: 1 | -1, range: number | null = null) {
    this.tipX = x;
    this.y = y;
    this.direction = direction;
    this.range = range;
  }

  /** 한 스텝 날아간다. 정한 거리를 다 가면 사라진다. */
  fly(config: Pick<VineConfig, 'speed'> & Partial<Pick<VineConfig, 'range'>>): void {
    const dx = config.speed * FIXED_DT;
    this.tipX += this.direction * dx;
    this.traveled += dx;
    if (this.traveled >= (this.range ?? config.range ?? Infinity)) this.gone = true;
  }

  /** 판정 사각형. 쏜 자리에서 아직 length만큼 나가지 않았으면 나간 만큼만이다. */
  box(config: Pick<VineConfig, 'length' | 'thickness'>): Box {
    const length = Math.min(config.length, this.traveled);
    const tail = this.tipX - this.direction * length;
    const half = config.thickness / 2;
    return { left: Math.min(tail, this.tipX), right: Math.max(tail, this.tipX), top: this.y - half, bottom: this.y + half };
  }
}

/**
 * 보스가 깐 덩굴 덫 하나. #2의 덫(sim/hazards.ts의 Trap)과 같은 모양과 단계를 쓰고, 그리기도 같다.
 * 깔린 뒤 lifeSeconds가 지나도록 밟지 않으면 사라진다. 밟으면 묶고 피해를 주며, 풀리면 사라진다.
 */
export class Snare {
  readonly trap: Trap;
  /** 깔린 뒤 지난 시간 */
  age = 0;
  /** 사라졌는지 */
  gone = false;

  constructor(id: string, x: number, floorY: number, config: SnareConfig) {
    const data: TrapData = { id, x, y: floorY, width: config.width };
    // 결투장 바닥은 평평해서 땅을 재지 않고 바닥 높이를 그대로 쓴다
    this.trap = new Trap(data, 0, []);
  }

  /** 가로 폭 안인지 */
  covers(x: number): boolean {
    return this.trap.covers(x);
  }
}
