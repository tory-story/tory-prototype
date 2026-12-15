import { FIXED_DT } from '../config/defaults';
import type { RockConfig, SnareConfig, VineConfig } from '../config/opponents';
import type { TrapData } from '../rooms/rooms';
import { Trap } from './hazards';
import type { Box, Weakness } from './opponent';

/**
 * 보스의 공격이 남기는 것(PLAN 2.1의 보스전, 10절 묶음 하와 더). 1페이즈의 날아가는 덩굴과 보스가 깐 덩굴 덫, 2페이즈의 떨어지는 바위 조각이다.
 * 모두 물리 바디가 아니다. 덩굴과 바위 조각은 코드가 곧게 옮기고, 판정은 결투(sim/duel.ts)가 사각형으로 한다(CLAUDE.md 반드시 지킬 것 4번).
 */

/**
 * 쏜 덩굴 하나. 보스의 덩굴과 #9의 장치(묶음 너)가 함께 쓴다. 끝(tipX)이 앞장서고 꼬리가 length만큼 뒤따른다. y는 덩굴 가운데의 높이다.
 * 날아가는 빠르기와 굵기는 둘 다 보스의 설정(bossVine)이다.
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
  /** 쏠 때 보스의 약점. 그 패턴의 색으로 그린다(view/hazardView.ts). 짝이 없는 패턴과 길의 장치는 null이다 */
  weakness: Weakness | null = null;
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

/** 부서진 바위 조각이 먼지로 남아 있는 시간(초). 그리기 쪽이 이 동안 먼지를 그린다. */
export const ROCK_BREAK_SECONDS = 0.35;

/**
 * 2페이즈의 보스가 떨어뜨린 바위 조각 하나(PLAN 2.1의 #10). x는 가운데, y는 네모의 가운데 높이다. 예고 표시가 뜬 자리의 위에서 곧게 떨어져
 * 닿을 면(landY, 결투장 바닥이나 위쪽 발판의 윗면)에서 부서진다. 토리에 닿아도 그 자리에서 부서진다. 부서진 뒤에는 판정이 없고,
 * ROCK_BREAK_SECONDS 동안 먼지만 남는다.
 */
export class Rock {
  readonly x: number;
  y: number;
  /** 닿아 부서질 면의 y */
  readonly landY: number;
  /** 그림의 모양을 정하는 씨앗. 조각마다 다르다. */
  readonly seed: number;
  /** 떨어지는 속도(m/s) */
  speed = 0;
  /** 구른 각(라디안). 떨어지며 천천히 돈다. */
  angle = 0;
  /** 부서진 뒤 지난 시간(초). 떨어지는 동안은 null이다. */
  broken: number | null = null;
  gone = false;

  constructor(x: number, y: number, landY: number, seed: number) {
    this.x = x;
    this.y = y;
    this.landY = landY;
    this.seed = seed;
  }

  /** 한 스텝 떨어진다. 이번 스텝에 면에 닿아 부서졌으면 true를 준다. */
  fall({ gravity, size }: Pick<RockConfig, 'gravity' | 'size'>): boolean {
    if (this.broken !== null) {
      this.broken += FIXED_DT;
      if (this.broken >= ROCK_BREAK_SECONDS) this.gone = true;
      return false;
    }
    this.speed += gravity * FIXED_DT;
    this.y += this.speed * FIXED_DT;
    this.angle += (this.seed % 2 === 0 ? 1 : -1) * 3 * FIXED_DT;
    if (this.y + size / 2 < this.landY) return false;
    this.y = this.landY - size / 2;
    this.broken = 0;
    return true;
  }

  /** 토리에 닿았다. 그 자리에서 부서진다. */
  shatter(): void {
    if (this.broken === null) this.broken = 0;
  }

  /** 판정 네모. 부서진 뒤에는 없다. */
  box({ size }: Pick<RockConfig, 'size'>): Box | null {
    if (this.broken !== null) return null;
    const half = size / 2;
    return { left: this.x - half, right: this.x + half, top: this.y - half, bottom: this.y + half };
  }
}
