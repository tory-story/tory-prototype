import { DEG } from '../../config/defaults';
import type { GameConfig } from '../../config/defaults';
import type { Point } from '../../rooms/rooms';
import type { InputState } from '../../sim/inputState';
import type { Tori } from '../body';
import type { Grabbable } from '../grab';
import { toPoseLocal } from '../pose';
import type { TailCommand } from '../tail';
import { arcToPose, solveArc } from '../tailIk';

export interface TailContext {
  tori: Tori;
  config: GameConfig;
  grabbables: readonly Grabbable[];
}

/** 조작 방식 하나. 입력을 읽어 꼬리의 목표 자세를 정한다. */
export interface TailController {
  /** 지금 노리는 자리. 그리기 쪽에서 보여 준다. */
  readonly target: Point | null;
  update(input: InputState, context: TailContext): TailCommand;
  /** 꼬리가 방어구에 튕겼다. 지금 동작이 몸을 더 내밀지 않게 한다. 없으면 아무 일도 하지 않는다. */
  recoil?(): void;
  /** 조작이 막혔다(맞아 굳음, 대화, 회귀 연출). 미리 눌러 둔 공격 키를 잊어, 막힌 동안이나 풀리자마자 저절로 휘두르지 않게 한다. */
  forget?(): void;
}

/** 꼬리 끝이 target에 닿는 자세. 그려지는 몸통을 기준으로 잰다. */
export function aimPose({ tori, config }: TailContext, target: Point): number[] {
  const { tail, turn } = tori;
  const torso = tori.rig.torso;
  const hip = toPoseLocal(torso, tail.hip);
  const local = toPoseLocal(torso, target);
  const links = tail.links.length;
  const { min, max } = tail.rootRange(turn);
  const bends = tail.links.slice(1).map((_, i) => tail.jointAngle(i + 1));
  const pose = solveArc({
    links,
    linkLength: config.tail.linkLength,
    target: { x: local.x - hip.x, y: local.y - hip.y },
    rootMin: min,
    rootMax: max,
    bendMax: config.tail.jointLimitDeg * DEG,
    floor: tori.grounded ? tori.standDistance + config.tail.hipY : Infinity,
    current: {
      root: tail.jointAngle(0),
      bend: bends.length === 0 ? 0 : bends.reduce((sum, bend) => sum + bend, 0) / bends.length,
    },
  });
  return arcToPose(pose, links);
}

/**
 * 밑동을 뒤쪽 수평에서 raiseDeg만큼 들고 관절마다 curlDeg만큼 만 자세.
 * 왼쪽을 보면 부호가 뒤집히고, 돌아서는 동안에는 위를 지나 반대쪽으로 넘어간다.
 */
export function raisedPose({ tori }: TailContext, raiseDeg: number, curlDeg: number): number[] {
  const { turn, tail } = tori;
  return tail.links.map((_, i) => turn * (i === 0 ? raiseDeg - 90 : curlDeg) * DEG);
}

/** 쉬는 자세(그림의 자세). 살랑임과 걸음의 물결은 꼬리가 더한다. */
export function restCommand({ tori }: TailContext, grab: boolean): TailCommand {
  return { pose: tori.tail.restPose(tori.turn), strength: 1, grab, idle: true };
}

/** 밑동에서 꼬리 길이 안으로 자른 자리 */
export function withinReach({ tori }: TailContext, target: Point): Point {
  const { hip } = tori.tail;
  const [dx, dy] = [target.x - hip.x, target.y - hip.y];
  const scale = Math.min(1, tori.tail.length / Math.max(Math.hypot(dx, dy), 1e-6));
  return { x: hip.x + dx * scale, y: hip.y + dy * scale };
}
