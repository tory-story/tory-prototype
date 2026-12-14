import RAPIER from '@dimforge/rapier2d-compat';
import { FIXED_DT } from '../config/defaults';
import type { ThrowParams } from '../config/weapons';
import { groundProbeGroups } from '../physics/groups';
import type { Point } from '../rooms/rooms';
import type { Tori } from '../tori/body';
import type { TailCommand } from '../tori/tail';
import type { Box } from './opponent';

/**
 * 날아가는 표창(PLAN 2.4, 11.10의 [제안] 기본값). 덩굴을 끊는 무기(#9의 끝)를 달고 꼬리를 휘두르면, 칠 수 있는 구간이 시작될 때
 * 꼬리 끝 높이에서 칠 쪽으로 곧게 날아간다. 위로 겨누지 않는다. 물리 엔진으로 날리지 않고 스텝마다 코드가 옮긴다(CLAUDE.md 4번).
 * 무엇에 닿았는지는 Simulation이 넘기는 hits가 정하고(결투 상대, 보스, 경비 몬스터, 덩굴), 벽과 땅은 여기서 레이캐스트로 본다.
 * Phaser 없이 테스트한다(tests/shuriken.test.ts).
 */

/** 날아가는 표창 하나. (x, y)는 그림의 가운데(파란 점)다. */
export interface Star {
  x: number;
  y: number;
  /** 한 스텝 앞의 x와 도는 각. 그리는 쪽이 스텝 사이를 보간한다. */
  previousX: number;
  previousSpin: number;
  /** 날아가는 쪽. 오른쪽 1, 왼쪽 -1 */
  direction: 1 | -1;
  /** 날린 뒤 간 거리(m) */
  travelled: number;
  /** 그림이 돈 각(라디안). 날아가는 쪽으로 구르듯 돈다. */
  spin: number;
  gone: boolean;
}

/**
 * 날아가는 표창이 닿는 것을 본다. sweep은 이번 스텝에 지나간 자리를 덮는 네모(방 좌표)다.
 * 'stop'이면 표창이 거기서 멈추고, 'pass'면 끊고 지나간다(덩굴), null이면 닿은 것이 없다.
 */
export type StarHits = (star: Star, sweep: Box) => 'stop' | 'pass' | null;

export class Shurikens {
  readonly stars: Star[] = [];
  /** 다시 날릴 수 있기까지 남은 시간(초) */
  private wait = 0;
  /** 칠 수 있는 구간이 시작되어 날리기를 기다리는 중이면 남은 시간과 칠 쪽 */
  private pending: { left: number; side: 1 | -1 } | null = null;
  private striking = false;

  /** 지금 날아가는 표창이 있는지. 그리는 쪽이 꼬리 끝의 표창을 숨길 때 본다. */
  get flying(): boolean {
    return this.stars.length > 0;
  }

  /** 방을 다시 만들면(회귀, 방 이동) 날아가던 것을 지운다 */
  clear(): void {
    this.stars.length = 0;
    this.wait = 0;
    this.pending = null;
    this.striking = false;
  }

  /**
   * 토리를 한 스텝 옮긴 뒤 부른다. 덩굴을 끊는 무기를 달고 공격 동작의 칠 수 있는 구간이 시작되면(command.strike가 켜지는 순간)
   * params.throwDelay 뒤에 표창을 날린다. side는 칠 쪽(공격 키를 누른 순간 보던 쪽)이다. 입으로 무는 동작과 A 방식(command.strike가 없다)은 날리지 않는다.
   * 다시 날릴 수 있는 간격(starCooldown) 안에 시작한 공격은 날리지 않고 꼬리로만 친다.
   */
  launch(tori: Tori, command: TailCommand, side: 1 | -1, params: ThrowParams): void {
    this.wait = Math.max(0, this.wait - FIXED_DT);
    const armed = params.throwStar && tori.weapon.id === 'cutter' && tori.tail.links.length > 0;
    const striking = command.strike === true && !command.mouth;
    if (armed && striking && !this.striking && this.wait <= 0) this.pending = { left: params.throwDelay, side };
    this.striking = striking;
    if (!this.pending) return;
    if (!armed) {
      this.pending = null;
      return;
    }
    if (this.pending.left > 1e-9) {
      this.pending.left -= FIXED_DT;
      if (this.pending.left > 1e-9) return;
    }
    // 꼬리 끝 구간이 붙는 관절(가장 바깥 가시 자리)에서 날린다. 2026-12-14까지는 #2에서 처음 자른 뒤 그 관절이 꼬리 끝이었고, #9와 보스전의
    // 표창은 그 높이로 맞췄다. 꼬리가 짧아지지 않게 된 뒤 맨 끝에서 날리면 발밑에서 0.5m 넘게 떠서 땅을 기는 보스의 덩굴 위로 지나갔다
    const { x, y } = tori.tail.cutPoint ?? tori.tail.tip;
    this.stars.push({ x, y, previousX: x, previousSpin: 0, direction: this.pending.side, travelled: 0, spin: 0, gone: false });
    this.pending = null;
    this.wait = params.starCooldown;
  }

  /**
   * 표창을 한 스텝 옮긴다. 지나간 자리에서 hits가 멈추라고 하면 멈추고, 그렇지 않으면 벽과 땅(지형과 물건)에 닿는지 레이캐스트로 본다.
   * 정한 거리(starRange)를 다 가면 사라진다. 날린 스텝에도 부른다(꼬리 끝이 상대 몸 안이면 바로 맞는다).
   */
  fly(world: RAPIER.World, params: ThrowParams, hits: StarHits): void {
    for (const star of this.stars) {
      if (star.gone) continue;
      star.previousX = star.x;
      star.previousSpin = star.spin;
      const dx = Math.min(params.starSpeed * FIXED_DT, Math.max(0, params.starRange - star.travelled));
      const sweep = sweepBox(star, dx, params.starRadius);
      const outcome = hits(star, sweep);
      if (outcome === 'stop') {
        star.gone = true;
        continue;
      }
      const wall = wallDistance(world, star, dx);
      star.x += star.direction * (wall ?? dx);
      star.travelled += wall ?? dx;
      star.spin += star.direction * params.starSpin * 2 * Math.PI * FIXED_DT;
      if (wall !== null || star.travelled >= params.starRange - 1e-9) star.gone = true;
    }
    for (let i = this.stars.length - 1; i >= 0; i -= 1) if (this.stars[i].gone) this.stars.splice(i, 1);
  }
}

/** 이번 스텝에 지나갈 자리를 덮는 네모. 지금 자리에서 dx만큼 앞까지이고, 위아래와 앞뒤로 radius만큼 두껍다. */
export function sweepBox(star: Pick<Star, 'x' | 'y' | 'direction'>, dx: number, radius: number): Box {
  const ahead = star.x + star.direction * dx;
  return {
    left: Math.min(star.x, ahead) - radius,
    right: Math.max(star.x, ahead) + radius,
    top: star.y - radius,
    bottom: star.y + radius,
  };
}

/**
 * 표창의 가운데에서 날아가는 쪽으로 dx 안에 벽이나 땅(지형과 물건)이 있으면 그 거리, 없으면 null이다.
 * 가운데가 이미 벽 속이면 0이다(꼬리 끝이 벽 너머에 있을 때). 경비 몬스터의 몸도 지형이라 여기 걸리지만, hits가 먼저 본다.
 */
function wallDistance(world: RAPIER.World, star: Point & { direction: 1 | -1 }, dx: number): number | null {
  const ray = new RAPIER.Ray({ x: star.x, y: star.y }, { x: star.direction, y: 0 });
  const hit = world.castRay(ray, dx, true, undefined, groundProbeGroups());
  return hit ? hit.timeOfImpact : null;
}
