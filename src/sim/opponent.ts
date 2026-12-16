import RAPIER from '@dimforge/rapier2d-compat';
import { FIXED_DT } from '../config/defaults';
import type { GameConfig } from '../config/defaults';
import { BLIND_SKIPS, CLOSE_ATTACKS, readOpponent } from '../config/opponents';
import type { Attack, AttackGroup, OpponentData, OpponentKind, RageConfig, SecondPhaseConfig } from '../config/opponents';
import { NO_RULES } from '../config/weapons';
import type { HitRules } from '../config/weapons';
import { collisionGroups, Group } from '../physics/groups';
import type { PhysicsWorld } from '../physics/world';
import type { BossPart } from './arenaDevices';
import { seededRandom } from './random';

/**
 * 결투 상대의 단계(PLAN 7.7). 서 있기(결투 전) → 거리 재기 → 예고 → 공격 → 빈틈 → 거리 재기로 돈다.
 * 여러 번 치는 공격(세 번 베기)은 공격이 끝날 때마다 예고로 돌아가 다시 친다. 돌진이 토리를 맞히지 못한 채 벽에 부딪히면
 * 빈틈 대신 굳음(stunned)으로 간다(PLAN 2.1의 첫 전투). 맞으면 경직됐다가 거리 재기로 돌아온다. 토리가 쓰러지면 물러나고, 체력이 0이 되면 쓰러진다.
 * 거리를 벌리는 상대(보스)는 벽에 몰린 채 cornerSeconds가 지나면 웅크려 예고(crouch)한 뒤 토리를 뛰어넘어(leap) 빠져나온다.
 *
 * 첫 전투 상대는 뛰는 공격도 한다(2026-12-15). 내려찍기(slam)는 예고 뒤 토리가 있던 자리로 뛰어 내려찍고 결투가 거기서 충격파를 보내며,
 * 뒤로 뛰기(hop)는 치지 않고 물러난다. 둘 다 공격 단계 동안 정해 둔 곡선(Arc)을 따라 옮긴다. 체력이 foe1Rage.atHealth 아래로 내려가면
 * 포효(roar)한 뒤 예고와 쉬는 틈이 줄고, 돌진이 돌아서 다시 오고, 내려찍기를 잇는다(RageConfig).
 *
 * 2페이즈가 있는 상대(보스, config/opponents.ts의 SecondPhaseConfig)는 체력이 atHealth가 되면 아래 다섯 단계로만 돈다(PLAN 7.9).
 * 대사하며 서 있기(taunt) → 천장 덩굴을 타고 올라가거나 옮겨 가기(ride) → 위쪽 발판 옆에 매달려 바위 조각 떨어뜨리기(hang) →
 * 줄이 끊겨 떨어지기(plunge) → 바닥에서 굳기(grounded) → 다시 ride. 매달린 동안 맞으면 피해 대신 줄이 상하고, 굳은 동안만 피해를 받는다.
 */
export type FoePhase =
  | 'idle'
  | 'measure'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'stunned'
  | 'stagger'
  | 'retreat'
  | 'crouch'
  | 'leap'
  | 'taunt'
  | 'ride'
  | 'hang'
  | 'plunge'
  | 'grounded'
  | 'roar'
  | 'defeated';

/** 2페이즈의 상대가 결투에 알리는 일. 결투(sim/duel.ts)가 takeSignals로 꺼내 그리기 쪽에 넘긴다. */
export type FoeSignal = 'climb' | 'rope-hit' | 'rope-cut' | 'crash';

/** 결투가 상대에게 시키는 일. wait는 결투 전과 시작할 때, retreat는 토리가 쓰러졌을 때와 대본 사건이 예고하고 떨어지는 동안이다. */
export type FoeOrder = 'wait' | 'fight' | 'retreat';

/**
 * 상대를 맞힌 것이 붙이는 규칙. 꼬리 끝에 단 무기의 규칙(config/weapons.ts의 HitRules)에, 덩굴을 끊는지와 불 뿜기가 더하는 것을 붙인다.
 * freezeSeconds가 있으면 맞아서 경직될 때 body.staggerSeconds 대신 이만큼 굳고, burns가 켜져 있으면 독(poisonSeconds) 대신 불로 그린다.
 */
export type FoeHitRules = HitRules & { cutsVines?: boolean; freezeSeconds?: number; burns?: boolean; id?: string | null };

/**
 * 보스전의 무기 상성(config/opponents.ts의 MatchConfig). 지금 보스의 패턴이 어느 무기에 무너지는지다.
 * fire는 갈색 가시덤불 갑옷(덫 깔기), fang은 분홍 꽃망울 줄기(덩굴 연사), star는 하늘색 매듭 밧줄(2페이즈의 매달리기)이다.
 */
export type Weakness = 'fire' | 'fang' | 'star';

/** 약점마다 맞는 무기의 이름(config/weapons.ts). 불은 근접 강타 무기가 뿜는다 */
export const ANSWER: Record<Weakness, string> = { fire: 'heavy', fang: 'hidden', star: 'cutter' };

/** 맞힌 것이 그 약점에 맞는 무기인지. 불은 불 뿜기(burns), 독니는 숨은 무기, 표창은 덩굴을 끊는 무기다 */
export function matchesWeakness(weakness: Weakness, rules: FoeHitRules): boolean {
  if (weakness === 'fire') return rules.burns === true;
  return rules.id === ANSWER[weakness];
}

/** 방 좌표의 사각형 */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** 콜라이더가 방 좌표의 사각형과 겹치는지. 상대의 공격과 대본 사건의 구조물이 토리에 닿는지 볼 때 쓴다. */
export function boxOverlaps(collider: RAPIER.Collider, { left, right, top, bottom }: Box): boolean {
  const shape = new RAPIER.Cuboid((right - left) / 2, (bottom - top) / 2);
  return collider.intersectsShape(shape, { x: (left + right) / 2, y: (top + bottom) / 2 }, 0);
}

/** 돌진하다 이보다 느려지면 벽이나 토리에 막힌 것으로 본다(공격 속도에 대한 비율) */
const BLOCKED_RATIO = 0.3;
/** 공격을 시작하고 이 시간이 지나야 막힘을 본다(초). 막 출발했을 때는 아직 느리다. */
const BLOCKED_AFTER = 0.15;
/** 공격 판정 범위를 몸 앞쪽 끝에서 안쪽으로 이만큼 넓힌다(m). 몸이 토리에 붙어 있어도 맞게 한다. */
const HIT_INSET = 0.1;
/** 공격할 때 이 시간 안에 공격 속도에 닿게 가속한다(초) */
const LUNGE_RISE = 0.1;
/** 쓰러질 때 넘어지는 회전 속도(rad/s) */
const TOPPLE_SPIN = 2.5;
/** 쓰러진 몸이 미끄러지지 않고 모서리로 넘어가게 하는 마찰 */
const FALLEN_FRICTION = 0.8;
/** 몸 앞쪽 끝에서 이만큼 안에 지형이 있으면 벽에 닿은 것으로 본다(m) */
const WALL_PROBE = 0.15;
/**
 * 등 뒤의 벽이 몸 끝에서 이만큼 안에 있으면 몰린 것으로 본다(m). 벽에 닿았는지 보는 WALL_PROBE보다 넉넉하다.
 * 맞아 밀린 몸이 벽에서 0.15m 넘게 떠 몰림이 0.3초쯤 풀렸다 다시 걸리곤 했다(2026-12-07 측정).
 */
const CORNER_PROBE = 0.3;
/** 뛰어 내려설 때 반대쪽 벽과 몸 사이에 남기는 간격(m) */
const LAND_MARGIN = 0.3;
/** 내려설 자리의 몸 끝이 토리 몸통 끝에서 적어도 이만큼 떨어져야 뛴다(m). 토리 위에 내려서지 않게 한다. */
const LAND_CLEAR = 0.5;
/** 벽을 찾는 가로 레이의 길이(m). 이 안에 벽이 없으면 이 거리에 벽이 있는 것으로 본다. */
const FAR = 60;
/**
 * 바닥에서 덩굴을 타고 건너편 자리로 올라갈 때, 걸리는 시간 가운데 곧게 오르는 데 쓰는 몫. 먼저 넘어갈 높이까지 오른 뒤에 가로로 간다.
 * 가로와 세로를 함께 옮기면 몸이 위쪽 발판을 뚫고 지나갔다.
 */
const CLIMB_RISE = 0.35;
/** 매달릴 자리가 지금 자리에서 가로로 이 안이면 같은 쪽으로 본다(m). 넘어갈 높이까지 오르지 않고 곧게 오른다. */
const SAME_SIDE = 1;
/** 뒤로 뛰기는 등 뒤에 적어도 이만큼(m) 뛸 자리가 있을 때만 고른다 */
const HOP_ROOM = 1.5;
/** 등 뒤가 벽이라 토리를 뛰어넘을 때의 높이(m). 발밑이 토리의 머리 위를 지난다(보스의 뛰어넘기 leapHeight와 같다). */
const OVER_HOP_HEIGHT = 2;
/** 바위 조각을 떨어뜨릴 자리를 결투장 끝(벽 가운데)에서 이만큼 안으로 잡는다(m) */
const DROP_INSET = 0.6;
/** 디딤판 앞쪽 끝에서 이만큼 더 가까이 와 있으면 매달린 보스가 옮겨 가지 않는다(m, stayWhileNear). 디딤판으로 달려오는 걸음을 덮는다. */
const NEAR_MARGIN = 1;

/** 덩굴을 타고 가는 곡선. climb은 곧게 오른 뒤 가로로 가고, swing은 가운데가 가장 높은 호다. top은 넘어갈 때 몸 가운데의 y다. */
interface Ride {
  kind: 'climb' | 'swing';
  from: { x: number; y: number };
  to: { x: number; y: number };
  top: number;
  seconds: number;
}

/**
 * 뛰는 공격(내려찍기, 뒤로 뛰기)의 곡선. from과 to는 몸 가운데, height는 가장 높은 곳까지 오르는 높이(m), rise는 시간 가운데 오르는 몫이다.
 * 오를 때는 처음이 빠르고 꼭대기에서 느려지며, 떨어질 때는 꼭대기에서 느리다가 빨라진다.
 */
interface Arc {
  from: { x: number; y: number };
  to: number;
  height: number;
  rise: number;
  seconds: number;
}

/** 밀려나는 곡선. away는 밀려나는 쪽(1 오른쪽, -1 왼쪽), speed는 처음 빠르기(m/s), decel은 감속(m/s²), elapsed는 지난 시간(초)이다. */
interface Shove {
  away: number;
  speed: number;
  decel: number;
  elapsed: number;
}

/**
 * 결투 상대 하나. 회전을 잠근 상자 바디(충돌 그룹 Enemy)에 상대 전용 이동과 공격을 붙였다(PLAN 7.7의 가).
 * 값은 설정에서 스텝마다 읽어서 튜닝 패널에서 바꾼 것이 바로 반영된다. 크기와 질량만 방을 다시 만들 때 반영된다.
 * 공격은 예고를 거쳐야만 시작된다. 예고 단계가 끝나는 곳 말고는 공격 단계로 넘어가는 길이 없다.
 */
export class Opponent {
  readonly kind: OpponentKind;
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly width: number;
  readonly height: number;
  readonly maxHealth: number;
  health: number;
  /** 바라보는 쪽. 오른쪽 1, 왼쪽 -1 */
  facing: 1 | -1 = -1;
  phase: FoePhase = 'idle';
  /** 지금 단계에 들어온 뒤 지난 시간 */
  elapsed = 0;
  /** 예고하거나 치거나 빈틈을 보이는 공격. 다른 단계에서는 null이다. */
  attack: Attack | null = null;
  /** 이번 타로 토리를 맞혔는지. 여러 번 치는 공격은 타마다 다시 맞힐 수 있다. */
  landed = false;
  /** 이번 공격의 어느 타로든 토리를 맞혔는지. 세 번 베기는 첫 타에 맞은 토리가 잠깐 무적이라 뒤의 타가 빗나가므로, 피했는지는 이 값으로 본다. */
  landedAny = false;
  /** 이번 공격에서 몇 번째 타인지(0부터) */
  strike = 0;
  /** 체력이 이 밑으로 내려가지 않는다. 처음 한 번의 대본 사건이 일어나기 전에 1이 된다(PLAN 7.8). */
  minHealth = 0;
  /** 덫 깔기(trap)의 예고가 시작될 때 토리가 있던 x. 예고 동안 이 자리의 땅에 표시가 뜨고, 예고가 끝나면 여기에 덫이 생긴다. */
  aimX = 0;
  /**
   * 거리를 벌리는 상대(keepAwayGap)가 토리에게 가까이 붙었는데 등 뒤가 벽이라 물러나지 못하는지. 이때는 빈틈으로 보고 피해를 다 받는다
   * (PLAN 10절 묶음 하의 보스).
   */
  cornered = false;
  /** 독이 남은 시간(초). 빠른 무기에 맞으면 생긴다(config/weapons.ts의 poisonSeconds). 그리기 쪽은 이 동안 초록으로 번쩍인다. */
  poisoned = 0;
  /**
   * 남은 독이 불(근접 강타 무기의 불 뿜기, config/weapons.ts의 burnSeconds)인지. 깎는 코드는 독과 같고, 그리기 쪽은 이 동안 초록 대신 주황으로 번쩍인다.
   */
  burning = false;
  /** 꼬리에 맞아 체력이 준 횟수. 그리기 쪽은 이 값이 바뀌면 하얗게 번쩍인다. 독으로 준 체력은 세지 않는다. */
  struck = 0;
  /** 꼬리나 독니에 맞아 체력이 준 횟수. struck과 달리 매달린 줄이 상한 것(fray)은 세지 않는다. 결투가 바뀐 것을 보고 'foe-hit'을 알린다. */
  wounds = 0;
  /**
   * 막힌 타의 횟수. 빈틈이 아닐 때 맞아 방어구가 피해를 줄였을 때(guardDamage)와, 보스의 가시덤불 갑옷이나 꽃망울 줄기에 맞지 않는 무기가
   * 막혔을 때(config/opponents.ts의 MatchConfig) 센다. 결투가 바뀐 것을 보고
   * 'foe-hit' 대신 'foe-block'을 알리고, 그리기 쪽은 하양 대신 회색으로 번쩍이며 불꽃을 튀긴다
   */
  deflected = 0;
  /** 타로 깎인 체력의 합. 독과 불에 타서 깎인 것은 세지 않는다. 세게 친 타일수록 꼬리 게이지가 더 차게 하는 데 쓴다(duel.ts의 takeHits) */
  woundDamage = 0;
  /** 이번 스텝에 시작한 쏘기나 덫 깔기. 결투(sim/duel.ts)가 takeFired로 꺼내 덩굴이나 덫을 만든다. */
  private fired: Attack | null = null;
  /** 맞는 무기에 무너진 굳기의 길이(초). 벽에 부딪혀 굳은 것은 공격의 wallStunSeconds를 쓴다 */
  private stunFor: number | null = null;
  /** 맞는 무기에 무너진 약점. 결투가 takeBreak로 꺼내 그리기 쪽에 알린다 */
  private broke: Weakness | null = null;
  /** 맞는 무기에 무너져 굳어 있는 동안 그 약점. 그리기 쪽이 그 무기의 색으로 터지는 빛을 그린다 */
  brokenBy: Weakness | null = null;
  /**
   * 약점마다 맞는 무기로 친 횟수(config/opponents.ts의 bossMatch.breakHits). 다 차면 무너지고, 토리가 맞으면 0으로 돌아간다(mend).
   * 그리기 쪽이 체력바 밑의 칸으로 보여 준다.
   */
  private readonly cracks: Record<Weakness, number> = { fire: 0, fang: 0, star: 0 };
  /** 약점마다 무너진 횟수. 무너질수록 더 쳐야 한다 */
  private readonly broken: Record<Weakness, number> = { fire: 0, fang: 0, star: 0 };
  /** 매달리는 부분이 끝나 바닥에서 끝까지 싸우는 중인지(boss2.returnHealth). 이때 second는 다시 false다 */
  finale = false;
  /** 결투장의 장치가 움직이는 동안 새 공격을 시작하지 않고 기다린다(sim/duel.ts의 stepDevices) */
  waits = false;
  /** 애벌레가 토리의 눈을 가리고 있어 몸통 박치기(BLIND_SKIPS)를 새로 시작하지 않는지(sim/duel.ts의 stepCaterpillars) */
  toriBlind = false;
  /** 결투장의 기계를 부르는 중인지. 장치가 예고하는 동안 제자리에 서서 고개를 든다(view/naruView.ts) */
  calling = false;
  /** 기계가 깨어나는 동안 포효하는 시간(초). 2페이즈로 넘어갈 때의 포효(rage.roarSeconds)와 따로다 */
  private howlFor: number | null = null;
  /** 맞는 무기로 쳐 칸이 찬 횟수와, 토리가 맞아 칸이 빈 횟수. 결투와 그리기 쪽이 바뀐 것을 본다 */
  cracked = 0;
  mended = 0;
  /** 2페이즈에서 줄을 끊은 것이 표창이었는지. 떨어져 깎이는 상한과 굳는 시간이 달라진다 */
  starCut = false;
  /** 이번에 떨어져 굳는 시간(초) */
  private groundFor = 0;
  /** 줄이 끊겨 떨어진 횟수(boss2.maxFalls) */
  private falls = 0;
  /** 2페이즈에 들어섰는지. 한 번 들어서면 돌아가지 않는다. */
  second = false;
  /** 2페이즈에서 매달린(매달리러 가는) 쪽. 왼쪽 -1, 오른쪽 1 */
  perch: 1 | -1 = 1;
  /** 매달린 줄이 버티는 남은 타. 0이 되면 줄이 끊긴다. 올라갈 때마다 새 줄이다. */
  ropeLeft = 0;
  /** 빨라지는 2페이즈(foe1Rage)에 들어섰는지. 한 번 들어서면 돌아가지 않는다. */
  enraged = false;
  /** 독이 1초에 깎는 체력 */
  private poisonRate = 0;
  /** 2페이즈에서 이번에 떨어진 동안 깎이지 않는 체력(boss2.fallDamage). 줄이 끊길 때 0으로 돌아가고, 바닥에 닿을 때 정한다. */
  private fallFloor = 0;
  /** 최근에 고른 공격들(오래된 것부터). 같은 공격을 maxRepeat번 넘게 잇지 않게 본다. */
  private history: AttackGroup[] = [];
  /** 뛰는 공격의 곡선. 내려찍기와 뒤로 뛰기의 공격 단계에서만 있다. */
  private arc: Arc | null = null;
  /** 내려선 몸이 토리와 겹쳐 있어 아직 지형하고만 부딪히는지. 겹침이 풀리면 다시 토리를 막는다. */
  private phased = false;
  /** 이번 스텝에 내려찍은 자리(x). 결투가 takeSlam으로 꺼내 충격파를 보낸다. */
  private slammed: number | null = null;
  /** 지난 스텝에 받은 토리의 x와 몸통 길이의 절반. 돌진이 돌아서고 뒤로 뛸 자리를 잴 때 쓴다. */
  private toriX = 0;
  private toriHalf = 0.5;
  /** 근접 강타 무기에 밀려나는 곡선(PLAN 10절 "싸움의 압박과 손맛" 2단계). 밀려나지 않을 때는 null이다. */
  private shove: Shove | null = null;

  private readonly config: GameConfig;
  private readonly world: RAPIER.World;
  private readonly random: () => number;
  private measureFor = 0;
  /** 다시 경직될 수 있을 때까지 남은 시간 */
  private staggerWait = 0;
  /** 이번 경직의 길이(초). 보통은 body.staggerSeconds이고, 불에 맞아 굳으면 불이 정한 시간이다(FoeHitRules.freezeSeconds). */
  private staggerFor = 0;
  /** 하얗게 드러난 이번 빈틈에 들어간 타수. FoeConfig.openingHits에 닿으면 빈틈이 닫힌다(spent) */
  private openHits = 0;
  /** 무너져 굳었다가 맞아서 깼는지. 움찔한 뒤 붙어 선 토리에게 꼬리를 휘두른다(sweepUp) */
  private sweepNext = false;
  /** 예고를 끊는 무기에 예고가 다시 끊길 수 있을 때까지 남은 시간 */
  private breakWait = 0;
  /** 벽에 몰린 채 지난 시간. 몰리지 않으면 0으로 돌아간다. cornerSeconds에 닿으면 뛰어 빠져나온다. */
  private cornerTime = 0;
  /** 뛴 자리(몸 가운데)와 내려설 x. 뛰는 동안만 쓴다. */
  private leapFrom = { x: 0, y: 0 };
  private leapTo = 0;
  /** 바닥 윗면의 y와 결투장의 양 끝(벽 가운데). 2페이즈의 자리를 여기서 잰다. 끝을 받지 않은 상대는 2페이즈로 넘어가지 않는다. */
  private readonly floorY: number;
  private readonly arena: { left: number; right: number } | null;
  /** 덩굴을 타고 가는 곡선. ride 단계에서만 쓴다. */
  private ride: Ride | null = null;
  /** 줄이 끊긴 높이(몸 가운데의 y). plunge 단계에서만 쓴다. */
  private plungeFrom = 0;
  /** 이 자리에서 떨어뜨린 바위 조각의 수와 다음 예고까지 남은 시간 */
  private drops = 0;
  private dropWait = 0;
  /** 바위 조각의 예고가 시작된 뒤 지난 시간. 예고 중이 아니면 null이다. */
  private warnFor: number | null = null;
  /** 예고가 시작될 때 토리가 있던 x. 여기에 떨어진다. */
  private dropX = 0;
  /** 이번 스텝에 떨어뜨린 바위 조각의 x. 결투가 takeDropped로 꺼낸다. */
  private dropped: number | null = null;
  private signals: FoeSignal[] = [];

  /**
   * x는 발밑 가운데, floorY는 바닥 윗면이다. 설정을 읽어 공격의 예고 시간이 0이면 오류를 낸다.
   * arena는 결투장의 양 끝(벽 가운데)이고, 2페이즈가 있는 상대가 매달릴 자리를 여기서 잰다.
   */
  constructor(
    physics: PhysicsWorld,
    kind: OpponentKind,
    x: number,
    floorY: number,
    config: GameConfig,
    arena: { left: number; right: number } | null = null,
  ) {
    this.kind = kind;
    this.config = config;
    this.floorY = floorY;
    this.arena = arena;
    const { body } = readOpponent(config, kind);
    this.width = body.width;
    this.height = body.height;
    this.maxHealth = body.maxHealth;
    this.health = body.maxHealth;
    this.random = seededRandom(body.seed);

    const world = physics.raw;
    this.world = world;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, floorY - body.height / 2)
      .lockRotations()
      .setCanSleep(false);
    this.body = world.createRigidBody(desc);
    // 마찰 없이 미끄러지게 두고, 움직임은 아래의 drive가 모두 정한다
    const shape = RAPIER.ColliderDesc.cuboid(body.width / 2, body.height / 2)
      .setMass(body.mass)
      .setFriction(0)
      .setCollisionGroups(collisionGroups('Enemy'));
    this.collider = world.createCollider(shape, this.body);
    physics.track(this.body);
  }

  get data(): OpponentData {
    return readOpponent(this.config, this.kind);
  }

  get x(): number {
    return this.body.translation().x;
  }

  get defeated(): boolean {
    return this.phase === 'defeated';
  }

  /** 뛰는 동안 내려설 x(몸 가운데). 뛰는 중이 아니면 없다. */
  get landingX(): number | null {
    return this.phase === 'leap' ? this.leapTo : null;
  }

  /**
   * 공격 뒤의 빈틈, 벽에 부딪혀 굳음, 경직 중(staggerOpens일 때만), 몰림, 2페이즈에서 떨어져 굳음. 이때 말고는 방어구가 피해를 줄인다(guardDamage).
   * 그리기 쪽(view/duelView.ts)은 경직을 이 값으로 칠해서, 상대가 흐린 색일 때가 피해가 다 들어가는 때다.
   */
  get opening(): boolean {
    if (this.spent) return this.cornered;
    const { staggerOpens, hitOpens } = this.data.body;
    const staggered = this.phase === 'stagger' && staggerOpens;
    // 토리를 맞힌 공격 뒤의 쉬는 틈은 hitOpens가 켜진 상대만 빈틈이다
    const recovering = this.phase === 'recover' && (hitOpens || !this.landedAny);
    return recovering || this.phase === 'stunned' || this.phase === 'grounded' || staggered || this.cornered;
  }

  /** 하얗게 드러난 빈틈이 정한 타수(FoeConfig.openingHits)를 맞아 닫혔는지. 닫히며 움찔하는 동안(경직, 떨어진 자리)도 빈틈이 아니다 */
  private get spent(): boolean {
    const { openingHits } = this.data.body;
    return openingHits > 0 && this.openHits >= openingHits;
  }

  /**
   * 지금 빈틈의 전체 길이(초). 공격 뒤의 빈틈, 굳음, 떨어져 굳음일 때만 있고, 그 밖에는 null이다. 약점이 있는 패턴의 빈틈은 맞는 무기만
   * 들어가므로 뺀다. 맞은 순간의 짧은 경직도 뺀다. 그리기 쪽이 빈틈 표시(view/openingMark.ts)에 쓰고, 이 표시가 떠 있을 때 맞은 타가
   * 빈틈을 닫는다(hurt, closeOpening).
   */
  get openSeconds(): number | null {
    if (this.spent || !this.opening || this.weakness !== null) return null;
    if (this.phase === 'grounded') return this.groundFor;
    if (this.phase === 'stunned') return this.stunFor ?? this.attack?.wallStunSeconds ?? null;
    return this.phase === 'recover' ? (this.attack?.recoverSeconds ?? null) : null;
  }

  /** 2페이즈의 단계에 있는지. 이 단계들은 정해 둔 곡선과 시간으로만 움직이고, 거리 재기와 1페이즈의 공격을 하지 않는다. */
  /**
   * 지금 패턴의 약점. 상성이 꺼져 있거나 짝이 없는 패턴이면 null이다. 덫 깔기와 덩굴 연사는 예고부터 빈틈까지,
   * 매달리기는 줄을 타고 가거나 매달린 동안이다.
   */
  get weakness(): Weakness | null {
    if (!this.config.bossMatch.enabled || this.kind !== 'boss') return null;
    if (this.phase === 'ride' || this.phase === 'hang') return 'star';
    if (this.phase !== 'windup' && this.phase !== 'attack' && this.phase !== 'recover') return null;
    if (this.attack?.group === 'bossTrap') return 'fire';
    if (this.attack?.group === 'bossVolley') return 'fang';
    return null;
  }

  /** 이 약점을 무너뜨리는 데 드는 횟수 */
  private breakNeed(weakness: Weakness): number {
    const { breakHits, breakHitsGrow, breakHitsMax } = this.config.bossMatch;
    return Math.max(1, Math.min(breakHitsMax, breakHits + breakHitsGrow * this.broken[weakness]));
  }

  /** 지금 패턴을 무너뜨리는 칸(찬 수와 모두 몇 칸인지). 짝이 있는 1페이즈의 패턴일 때만 있다. 매달린 줄은 줄이 가늘어지는 것으로 보인다 */
  get crackMeter(): { filled: number; need: number; weakness: Weakness } | null {
    const { weakness } = this;
    if (!weakness || weakness === 'star') return null;
    return { filled: this.cracks[weakness], need: this.breakNeed(weakness), weakness };
  }

  /**
   * 토리가 보스의 공격에 맞았다. 쌓은 칸이 비고, 하던 공격 뒤에 빈틈을 보이지 않는다(hitOpens가 꺼져 있을 때). 덩굴, 덫, 가시처럼 몸에서 떨어진
   * 것에 맞아도 같다. 맞으면서 때리는 것으로는 무너뜨리지 못하게 한다(2026-12-16). own이 false면 결투장의 장치에 맞은 것이라 칸만 빈다.
   */
  mend(own = true): void {
    if (own && this.attack) this.landedAny = true;
    if (this.cracks.fire + this.cracks.fang === 0) return;
    this.cracks.fire = 0;
    this.cracks.fang = 0;
    this.mended += 1;
  }

  /** 가시덤불 갑옷을 두르고 버티는 동안. 닿은 토리가 찔린다(sim/duel.ts) */
  get thorny(): boolean {
    return this.weakness === 'fire' && this.phase === 'attack';
  }

  /** 가시덤불 갑옷이 찌르는 네모. 몸 둘레로 thornReach만큼 뻗는다 */
  get thornBox(): Box | null {
    if (!this.thorny) return null;
    const { x, y } = this.body.translation();
    const reach = this.config.bossMatch.thornReach;
    return { left: x - this.width / 2 - reach, right: x + this.width / 2 + reach, top: y - this.height / 2 - reach * 0.5, bottom: y + this.height / 2 };
  }

  /** 지난번에 꺼낸 뒤 맞는 무기에 무너졌으면 그 약점을 준다 */
  takeBreak(): Weakness | null {
    const broke = this.broke;
    this.broke = null;
    return broke;
  }

  get aloft(): boolean {
    return this.phase === 'taunt' || this.phase === 'ride' || this.phase === 'hang' || this.phase === 'plunge' || this.phase === 'grounded';
  }

  /** 줄에 매달려 있거나 줄을 타고 가는 중인지. 그리기 쪽이 이 동안 천장에서 몸까지 줄을 긋는다. */
  get roped(): boolean {
    return this.phase === 'ride' || this.phase === 'hang';
  }

  /** 바위 조각을 예고하는 동안 떨어질 자리(x)와 예고의 진행(0~1). 예고 중이 아니면 없다. */
  get dropWarning(): { x: number; progress: number } | null {
    if (this.phase !== 'hang' || this.warnFor === null) return null;
    return { x: this.dropX, progress: this.warnFor / Math.max(this.config.bossRock.warnSeconds, 1e-3) };
  }

  /** 이번 스텝에 떨어뜨린 바위 조각의 x를 꺼낸다. 한 번만 준다. */
  takeDropped(): number | null {
    const dropped = this.dropped;
    this.dropped = null;
    return dropped;
  }

  /** 2페이즈에서 일어난 일을 꺼낸다. 한 번만 준다. */
  takeSignals(): FoeSignal[] {
    return this.signals.splice(0);
  }

  /** 이번 스텝에 시작한 쏘기나 덫 깔기를 꺼낸다. 한 번만 준다. */
  takeFired(): Attack | null {
    const fired = this.fired;
    this.fired = null;
    return fired;
  }

  /** 이번 스텝에 내려찍은 자리를 꺼낸다. 한 번만 준다. */
  takeSlam(): number | null {
    const x = this.slammed;
    this.slammed = null;
    return x;
  }

  /** 들어선 2페이즈의 값. 아직 들어서지 않았거나 2페이즈가 없거나 꺼져 있으면 없다. */
  get rage(): RageConfig | null {
    const { rage } = this.data;
    return this.enraged && rage?.enabled ? rage : null;
  }

  /** 지금 예고의 길이. 여러 번 치는 공격은 둘째 타부터 strikeWindupSeconds다. 2페이즈에서는 windupScale을 곱한다. */
  get windupSeconds(): number {
    if (!this.attack) return 0;
    const seconds = this.strike === 0 ? this.attack.windupSeconds : this.attack.strikeWindupSeconds;
    return seconds * (this.rage?.windupScale ?? 1);
  }

  /** 이 공격을 몇 번 잇는지. 2페이즈에서는 돌진이 돌아서 다시 오고(chargeReturns) 내려찍기를 잇는다(slamRepeats). */
  private strikesOf(attack: Attack): number {
    const rage = this.rage;
    if (!rage) return attack.strikes;
    if (attack.kind === 'body' && attack.wallStunSeconds > 0) return attack.strikes + rage.chargeReturns;
    if (attack.kind === 'slam') return attack.strikes + rage.slamRepeats;
    return attack.strikes;
  }

  /** 뛰는 공격의 곡선 위에서 지난 몫(0~1). 뛰는 중이 아니면 없다. */
  get arcProgress(): number | null {
    const arc = this.arc;
    return this.phase === 'attack' && arc ? Math.min(1, this.elapsed / arc.seconds) : null;
  }

  /** 내려찍기가 떨어지는 중인지(꼭대기를 지났다). 이때만 몸에 판정이 있다. */
  get diving(): boolean {
    const progress = this.arcProgress;
    return progress !== null && this.attack?.kind === 'slam' && progress >= (this.arc as Arc).rise;
  }

  /** 공격 판정 범위. 공격 중에만 있다. */
  get hitBox(): Box | null {
    if (this.phase !== 'attack' || (this.attack?.kind === 'slam' && !this.diving)) return null;
    return this.strikeBox;
  }

  /**
   * 지금 나와 있거나 lead초 안에 나올 공격 판정 범위와 그때까지 남은 시간(sim/foresee.ts). 내려찍기는 뛰어올랐다 떨어지므로 예고가 끝나도 곧바로
   * 판정이 나오지 않아 미리 보지 않는다.
   */
  coming(lead: number): { box: Box; wait: number } | null {
    const now = this.hitBox;
    if (now) return { box: now, wait: 0 };
    if (this.phase !== 'windup' || !this.attack || this.attack.kind === 'slam') return null;
    const wait = Math.max(0, this.windupSeconds - this.elapsed);
    const box = wait <= lead ? this.strikeBox : null;
    return box && { box, wait };
  }

  /** 지금 자리에서 이 공격을 치면 맞는 범위. 몸에 판정이 없는 공격이면 null이다 */
  private get strikeBox(): Box | null {
    // 덩굴 쏘기와 덫 깔기는 몸에 판정이 없다. 덩굴과 덫이 따로 판정한다. 뒤로 뛰기도 치지 않는다.
    if (!this.attack) return null;
    const { x, y } = this.body.translation();
    // 내려찍기는 떨어지는 동안 몸 전체에 판정이 있다. 충격파는 결투가 따로 판정한다
    if (this.attack.kind === 'slam') {
      const feet = y + this.height / 2;
      const half = this.width / 2 + this.attack.reach;
      return { left: x - half, right: x + half, top: feet - this.attack.hitTop, bottom: feet - this.attack.hitBottom };
    }
    // 꼬리 휩쓸기는 몸 양옆을 낮게 쓴다
    if (this.attack.kind === 'spin') {
      const feet = y + this.height / 2;
      const half = this.width / 2 + this.attack.reach;
      return { left: x - half, right: x + half, top: feet - this.attack.hitTop, bottom: feet - this.attack.hitBottom };
    }
    if (this.attack.kind !== 'body') return null;
    const front = x + (this.facing * this.width) / 2;
    // 긴 몸 안에 남아 선 토리도 맞게, 몸 가운데부터 치는 공격이 있다(CLOSE_ATTACKS)
    const inner = CLOSE_ATTACKS.includes(this.attack.group) ? x : front - this.facing * HIT_INSET;
    const outer = front + this.facing * this.attack.reach;
    const feet = y + this.height / 2;
    return {
      left: Math.min(inner, outer),
      right: Math.max(inner, outer),
      top: feet - this.attack.hitTop,
      bottom: feet - this.attack.hitBottom,
    };
  }

  /**
   * 등을 돌려 꼬리로 치는 중인지(CLOSE_ATTACKS, FoeConfig.tailSwipe). facing은 그대로 토리 쪽이고, 그리기 쪽이 이때만 그림을 반대로 돌려 꼬리가 토리를 향하게 한다.
   * 연출 담당의 그림에서 꼬리는 몸 뒤에서 위로 휘둘러져, 토리를 보고 선 채로는 꼬리가 토리에게 닿지 않는다(2026-12-16).
   */
  get tailFirst(): boolean {
    if (!this.data.body.tailSwipe) return false;
    return (this.phase === 'windup' || this.phase === 'attack') && this.attack !== null && CLOSE_ATTACKS.includes(this.attack.group);
  }

  /** 몸 뒤로 뻗은 꼬리에서 토리의 공격이 맞는 네모(FoeConfig.tailLength). 꼬리로 치는 동안에는 꼬리가 토리 쪽에 있어 없다 */
  get tailBox(): Box | null {
    const { tailLength, tailTop } = this.data.body;
    if (tailLength <= 0 || tailTop <= 0 || this.tailFirst || this.defeated) return null;
    const { x, y } = this.body.translation();
    const root = x - (this.facing * this.width) / 2;
    const tip = root - this.facing * tailLength;
    const feet = y + this.height / 2;
    return { left: Math.min(root, tip), right: Math.max(root, tip), top: feet - tailTop, bottom: feet };
  }

  /** 토리가 휘두르거나 뿜거나 던진 것이 몸이나 꼬리에 닿았는지. 토리를 막는 것은 몸(collider)뿐이다 */
  touchedBy(shape: RAPIER.Shape, at: { x: number; y: number }, angle: number): boolean {
    if (this.collider.intersectsShape(shape, at, angle)) return true;
    const tail = this.tailBox;
    if (!tail) return false;
    const box = new RAPIER.Cuboid((tail.right - tail.left) / 2, (tail.bottom - tail.top) / 2);
    return box.intersectsShape({ x: (tail.left + tail.right) / 2, y: (tail.top + tail.bottom) / 2 }, 0, shape, at, angle);
  }

  /** touchedBy를 방 좌표의 사각형으로 본다 */
  touchedByBox({ left, right, top, bottom }: Box): boolean {
    return this.touchedBy(new RAPIER.Cuboid((right - left) / 2, (bottom - top) / 2), { x: (left + right) / 2, y: (top + bottom) / 2 }, 0);
  }

  /** 몸 앞쪽 끝에서 토리 몸통 끝까지의 간격. 겹치면 0이다. */
  gapTo(toriX: number, toriHalf: number): number {
    return Math.max(0, Math.abs(toriX - this.x) - this.width / 2 - toriHalf);
  }

  /** 물리 스텝 직전에 한 번 부른다. toriHalf는 토리 몸통 길이의 절반이다. */
  step(order: FoeOrder, toriX: number, toriHalf: number): void {
    const { body, attacks } = this.data;
    this.elapsed += FIXED_DT;
    this.staggerWait = Math.max(0, this.staggerWait - (this.phase === 'stagger' ? 0 : FIXED_DT));
    this.breakWait = Math.max(0, this.breakWait - FIXED_DT);
    const gap = this.gapTo(toriX, toriHalf);
    const toward = Math.sign(toriX - this.x) || this.facing;
    this.toriX = toriX;
    this.toriHalf = toriHalf;
    // 내려선 몸이 토리와 겹쳐 있던 동안은 지형하고만 부딪혔다. 겹침이 풀리면 다시 토리를 막는다
    if (this.phased && this.phase !== 'defeated' && gap > 0.05) {
      this.phased = false;
      this.collider.setCollisionGroups(collisionGroups('Enemy'));
    }

    if (this.phase === 'defeated') return;
    // 뛰는 공격도 내려설 때까지 곡선을 따라간다(뛰어넘기와 같다). 물러나라는 지시가 와 있으면 내려서자마자 물러난다.
    // 독은 뛰는 동안에도 깎는다(뛰기를 자주 해서 멈추면 독이 거의 들지 않는다)
    if (this.phase === 'attack' && this.arc) {
      if (this.poisoned > 0 && this.takePoison(toward)) return;
      this.flyArc();
      if (this.phase !== 'attack' && order === 'retreat') this.enter('retreat');
      return;
    }
    // 뛰는 동안은 물러나라는 지시도 받지 않고 내려설 때까지 곡선을 따라간다. 독도 내려설 때까지 멈춘다
    if (this.phase === 'leap') {
      this.flyLeap();
      return;
    }
    if (this.aloft) {
      this.stepSecond(order, toriX, toward);
      return;
    }
    if (this.poisoned > 0 && this.takePoison(toward)) return;
    const away = -toward;
    const crowded = order === 'fight' && body.keepAwayGap > 0 && gap < body.keepAwayGap;
    this.cornered = crowded && this.wallAt(away, CORNER_PROBE);
    // 잠깐 풀린 몰림에 몰린 시간이 처음부터 다시 세어지지 않게, 풀린 동안은 쌓인 시간을 같은 빠르기로 줄인다
    this.cornerTime = this.cornered ? this.cornerTime + FIXED_DT : Math.max(0, this.cornerTime - FIXED_DT);
    if (order === 'retreat' && this.phase !== 'stagger' && this.phase !== 'retreat') this.enter('retreat');
    if (order === 'fight' && (this.phase === 'idle' || this.phase === 'retreat')) this.enterMeasure();

    switch (this.phase) {
      case 'idle':
        this.faceTori(toward);
        this.drive(0, body.accel);
        break;
      case 'measure': {
        this.faceTori(toward);
        // 몰린 채 cornerSeconds가 지났으면 공격 대신 웅크려 뛸 준비를 한다
        if (body.cornerSeconds > 0 && this.cornerTime + 1e-9 >= body.cornerSeconds) {
          this.enter('crouch');
          this.drive(0, body.accel);
          break;
        }
        // 거리를 벌리는 상대는 토리가 가까이 오면 공격하지 않고 뒤로 물러난다. 등 뒤가 벽이면 그 자리에서 공격한다.
        if (crowded && !this.cornered) {
          this.drive(away * body.backSpeed, body.accel);
          break;
        }
        const choices = attacks.filter((attack) => this.usable(attack, gap, away));
        // 어느 공격의 거리도 아니면 다가간다. 거리에 맞는 공격이 이미 maxRepeat번 이은 것뿐이면, 다른 공격이 닿는 거리로 걷는다(known-issues 132번)
        const walk = body.walkSpeed * (this.rage?.speedScale ?? 1);
        // 쓸 수 있는 공격이 모두 더 먼 거리의 것이면 물러난다
        const tooNear = attacks.every(({ minRange, weight }) => weight <= 0 || minRange > gap) && !this.wallAt(away, CORNER_PROBE);
        const shift = choices.length > 0 ? this.shiftFor(choices, gap, away, walk) : tooNear ? away * walk : toward * walk;
        // 때를 재는 동안에도 서 있지 않고 다가온다(보스). 공격은 다가오는 중에도 시작한다
        const prowl = this.calling ? 0 : shift === 0 && body.prowlSpeed > 0 && gap > body.prowlGap ? toward * body.prowlSpeed : shift;
        this.drive(prowl, body.accel);
        if (choices.length > 0 && shift === 0 && this.elapsed >= this.measureFor && !this.waits) {
          this.attack = this.choose(choices);
          this.strike = 0;
          this.landedAny = false;
          this.aimX = this.attack.kind === 'slam' ? this.landingFor(toriX) : toriX;
          this.enter('windup');
        }
        break;
      }
      // 2페이즈로 넘어가며 서서 포효한다. 이 동안은 맞아도 경직되지 않는다
      case 'roar':
        this.faceTori(toward);
        this.drive(0, body.slideDecel);
        if (this.elapsed + 1e-9 >= (this.howlFor ?? this.data.rage?.roarSeconds ?? 0)) {
          this.howlFor = null;
          this.enterMeasure(body.measureMinSeconds * (this.rage?.measureScale ?? 1));
        }
        break;
      case 'windup':
        this.drive(0, body.accel);
        // 돌아서 다시 오는 돌진(2페이즈)과 이어 내려찍기는 예고하는 동안 토리 쪽을 본다
        if (this.strike > 0 && this.attack && (this.attack.kind === 'slam' || this.attack.wallStunSeconds > 0)) this.faceTori(toward);
        // 공격 단계로 넘어가는 곳은 여기 하나다
        if (this.attack && this.elapsed + 1e-9 >= this.windupSeconds) this.startAttack();
        break;
      case 'attack':
        this.lunge();
        break;
      case 'recover':
        this.drive(0, body.accel);
        // 몰린 채 cornerSeconds가 지났으면 빈틈을 끝까지 보이지 않고 웅크린다. 예고와 공격은 끝까지 하고(예고는 약속이다) 그 뒤의 빈틈만 끊는다.
        // 거리 재기에서만 웅크리던 때는 쏘던 공격과 빈틈을 다 마친 뒤라 3.6초쯤 몰려 있었고, 피해가 거의 다 그동안 들어갔다(2026-12-08 측정).
        if (this.cornered && body.cornerSeconds > 0 && this.cornerTime + 1e-9 >= body.cornerSeconds) this.enter('crouch');
        else if (this.elapsed + 1e-9 >= (this.attack?.recoverSeconds ?? 0)) this.enterMeasure();
        break;
      case 'stunned':
        this.drive(0, body.slideDecel);
        // 맞는 무기에 무너진 굳기는 breakCap만큼 깎이면 일찍 일어나고, 일어나면 바닥을 거둔다(무기 상성)
        if (this.stunFor !== null && this.fallFloor > 0 && this.health <= this.fallFloor + 1e-9) this.elapsed = this.stunFor;
        if (this.elapsed + 1e-9 >= (this.stunFor ?? this.attack?.wallStunSeconds ?? 0)) {
          const broken = this.stunFor !== null;
          if (broken) this.fallFloor = 0;
          if (!broken || !this.sweepUp(gap)) this.enterMeasure();
        }
        break;
      case 'stagger':
        this.drive(0, body.slideDecel);
        if (this.elapsed + 1e-9 >= this.staggerFor) {
          this.staggerWait = body.staggerCooldownSeconds;
          if (!this.sweepNext || !this.sweepUp(gap)) this.enterMeasure(body.measureMinSeconds);
        }
        break;
      case 'retreat':
        this.faceTori(toward);
        this.drive(gap < body.retreatGap ? -toward * body.walkSpeed : 0, body.accel);
        break;
      // 뛰기 예고. 예고가 시작되면 토리가 물러나도 뛴다(예고는 약속이다).
      case 'crouch':
        this.face(toward);
        this.drive(0, body.accel);
        if (this.elapsed + 1e-9 >= body.leapWindupSeconds && !this.startLeap(toriX, toriHalf)) this.enterMeasure();
        break;
    }
    if (this.shove) this.slide();
  }

  /**
   * 무너져 굳었다 일어날 때 토리가 붙어 있으면 거리를 재지 않고 꼬리 휩쓸기를 예고한다. 굳은 동안 끝까지 욕심내 치던 토리가 물러나거나 뛰게 한다.
   * 예고는 보통 때와 같은 길이다. 그 공격이 없거나 토리가 멀면 false다.
   */
  private sweepUp(gap: number): boolean {
    const sweep = this.data.attacks.find(({ kind, weight }) => kind === 'spin' && weight > 0);
    if (!sweep || gap > sweep.maxRange) return false;
    this.face(Math.sign(this.toriX - this.x) || this.facing);
    this.attack = sweep;
    this.strike = 0;
    this.landedAny = false;
    this.enter('windup');
    return true;
  }

  /**
   * 꼬리에 맞았다. 피해를 받고 토리 반대쪽으로 밀려나고, 경직될 수 있으면 경직된다. 실제로 받은 피해를 준다.
   * push는 밀려나는 속도(m/s)이고 넉백 배율(knockbackTaken)을 여기서 곱한다. rules는 꼬리 끝에 단 무기의 규칙이다(config/weapons.ts).
   */
  hurt(damage: number, push: number, fromX: number, rules: FoeHitRules = NO_RULES): number {
    // 뛰는 동안은 맞지 않는다. 몰린 자리에서 빠져나오는 움직임이다. 2페이즈에서 대사를 하거나, 덩굴을 타고 가거나, 떨어지는 동안에도 맞지 않는다.
    if (this.phase === 'defeated' || this.phase === 'leap' || this.phase === 'taunt' || this.phase === 'ride' || this.phase === 'plunge') return 0;
    // 매달린 동안에는 피해를 받지 않고 줄이 상한다
    if (this.phase === 'hang') return this.fray(damage, rules.cutsVines === true);
    const { body } = this.data;
    // 하얗게 드러나 있을 때 맞은 타만 빈틈을 닫는 데 센다. 패턴을 무너뜨리는 타는 아직 드러나기 전이라 세지 않는다(무너진 빈틈에 한 타가 남는다)
    const exposed = this.openSeconds !== null;
    // 무기 상성: 맞는 무기면 패턴이 무너져 굳고 이번 타부터 다 받는다. 맞지 않는 무기면 그 패턴 동안 피해가 guard배다
    const weakness = this.weakness;
    let factor = 1;
    if (weakness && matchesWeakness(weakness, rules)) {
      this.cracks[weakness] += 1;
      this.cracked += 1;
      if (this.cracks[weakness] >= this.breakNeed(weakness)) this.breakDown(weakness);
    } else if (weakness) {
      factor = this.config.bossMatch.guard;
      this.deflected += 1;
    }
    damage *= factor;
    // 무기의 빈틈 피해 배율(숨은 무기 1.5)은 공격 뒤의 빈틈, 굳음, 경직(staggerOpens)에만 더 곱한다. openingNeedsMiss가 켜진 무기는 토리를 맞힌
    // 공격 뒤의 빈틈에는 곱하지 않는다. 몰리기만 한 동안에는 피해는 다 받아도 이 배율은 곱하지 않는다. 몰린 동안에도 곱하던 때는 숨은 무기로
    // 걸어가 공격만 눌러 7.7초에 이기고 체력이 82 남았다(2026-12-08 측정). 몰린 보스는 토리가 공격을 피해서 얻은 빈틈이 아니다.
    const missed = !(this.phase === 'recover' && this.landedAny);
    const staggered = this.phase === 'stagger' && body.staggerOpens;
    const earned = !this.spent && ((this.phase === 'recover' && this.opening) || this.phase === 'stunned' || this.phase === 'grounded' || staggered);
    const bonus = earned && (missed || !rules.openingNeedsMiss) ? rules.openingDamage : 1;
    const scale = (this.phase === 'stunned' ? body.stunDamage : this.opening ? 1 : body.guardDamage) * bonus;
    // 빈틈이 아니면 막힌 타로 알린다. 하얗게 번쩍이면 같은 공격의 피해가 왜 들쭉날쭉한지 알 수 없었다(2026-12-16, known-issues 158번).
    // 약점이 있는 패턴은 맞지 않는 무기를 위에서 이미 셌고, 맞는 무기는 무너뜨리는 칸을 채우므로 막힌 타가 아니다
    if (weakness === null && !this.opening && body.guardDamage < 1) this.deflected += 1;
    const dealt = Math.max(0, Math.min(this.health - this.healthFloor, damage * scale));
    this.health -= dealt;
    if (dealt > 0) {
      this.struck += 1;
      this.wounds += 1;
      this.woundDamage += dealt;
    }
    const away = Math.sign(this.x - fromX) || -this.facing;
    if (rules.poisonSeconds > 0 && rules.poisonDamage > 0) {
      // 독도 타처럼 빈틈 밖에서는 guardDamage배만 든다. 그러지 않으면 독이 보스의 방어를 넘어 연타만 해도 이겼다(2026-12-07).
      // 다시 맞히면 남은 시간이 처음으로 돌아가고, 겹쳐 쌓이지 않는다. 빈틈에 맞혀 든 센 독이 남아 있으면 빈틈 밖의 약한 독이 덮어쓰지 않는다.
      const rate = rules.poisonDamage * (this.opening ? 1 : body.guardDamage) * factor;
      if (this.poisoned <= 0 || rate >= this.poisonRate) {
        this.poisoned = rules.poisonSeconds;
        this.poisonRate = rate;
        this.burning = rules.burns === true;
      }
    }
    if (rules.pushDistance > 0) this.startShove(away, rules.pushDistance);
    else {
      const speed = push * body.knockbackTaken;
      const { x: vx } = this.body.linvel();
      if (away * vx < speed) this.body.applyImpulse({ x: (away * speed - vx) * this.body.mass(), y: 0 }, true);
    }

    if (exposed) this.openHits += 1;
    if (this.health <= 0) this.fall(away);
    // 뛰어 덮치는 중이면 내려선 뒤에 넘어간다(flyArc)
    else if (this.rallies && !this.arc) this.startTaunt();
    else if (this.rages) this.startRoar();
    else if (exposed && this.spent) this.closeOpening(rules.freezeSeconds ?? body.staggerSeconds);
    else {
      const how = this.staggerBy(rules.breaksWindup);
      if (how === 'break') this.breakWait = body.windupBreakCooldownSeconds;
      if (how) {
        this.staggerFor = rules.freezeSeconds ?? body.staggerSeconds;
        this.enter('stagger');
      }
    }
    return dealt;
  }

  /**
   * 하얗게 드러난 빈틈이 맞아서 닫힌다(FoeConfig.openingHits, 2026-12-17). seconds만큼 움찔하고 싸움으로 돌아간다. 다시 경직되지 않는 시간
   * (staggerWait)에도 움찔한다. 피해서 얻은 빈틈마다 한 번뿐이라 묶어 둘 수 없다. 떨어져 굳은 보스는 그 자리에서 움찔한 뒤 일어난다(stepSecond).
   */
  private closeOpening(seconds: number): void {
    if (this.phase === 'grounded') {
      this.groundFor = Math.min(this.groundFor, this.elapsed + seconds);
      return;
    }
    const broken = this.phase === 'stunned' && this.stunFor !== null;
    if (broken) this.fallFloor = 0;
    this.staggerFor = seconds;
    this.enter('stagger');
    this.sweepNext = broken;
  }

  /**
   * 맞는 무기에 패턴이 무너졌다. 쏘려던 덩굴과 덫을 거두고 breakSeconds 동안 굳는다. 무너지는 순간 최대 체력의 breakDamage를 깎되
   * 1페이즈의 바닥(2페이즈로 넘어가는 체력) 밑으로는 깎지 않는다.
   */
  private breakDown(weakness: Weakness): void {
    const { bossMatch } = this.config;
    this.fired = null;
    this.cracks[weakness] = 0;
    this.broken[weakness] += 1;
    // 한 번 무너진 동안 깎이는 체력의 상한(breakCap). 2페이즈의 떨어지기(fallFloor)와 같은 바닥을 쓴다
    const floor = bossMatch.breakCap > 0 ? Math.max(0, this.health - this.maxHealth * bossMatch.breakCap) : 0;
    this.health -= Math.max(0, Math.min(this.health - Math.max(this.healthFloor, floor), this.maxHealth * bossMatch.breakDamage));
    this.fallFloor = floor;
    this.broke = weakness;
    this.enter('stunned');
    this.stunFor = bossMatch.breakSeconds;
    this.brokenBy = weakness;
  }

  /**
   * 맞아서 경직되는지. 방어구가 막는 예고를 예고를 끊는 무기(근접 강타, breaksWindup)가 끊었으면 'break'다.
   * 경직이 풀린 뒤 staggerCooldownSeconds 동안은 무엇에 맞아도 다시 경직되지 않고, 예고를 끊은 뒤 windupBreakCooldownSeconds 동안은 예고가 다시 끊기지 않는다.
   * 둘 다 연타로 상대를 묶어 두지 못하게 하는 것이다(Dead Cells의 기절 면역과 같은 까닭).
   */
  private staggerBy(breaksWindup: boolean): 'stagger' | 'break' | null {
    const { armor, windupBreakable } = this.data.body;
    // 벽에 부딪혀 굳은 동안은 맞아도 굳음이 풀리지 않는다. 뛰기 예고도 맞아서 끊기지 않는다. 떨어져 굳은 동안도 같다.
    if (this.phase === 'stagger' || this.phase === 'stunned' || this.phase === 'crouch' || this.phase === 'grounded' || this.phase === 'roar') return null;
    // 뛰는 동안은 경직되지 않는다(공중에서 멈추면 곡선을 벗어난다)
    if (this.arc) return null;
    if (this.staggerWait > 0) return null;
    if (!(armor && (this.phase === 'windup' || this.phase === 'attack'))) return 'stagger';
    if (this.phase === 'windup' && breaksWindup && windupBreakable && this.breakWait <= 0) return 'break';
    return null;
  }

  /**
   * 독(빠른 무기). 스텝마다 1초에 poisonRate씩 체력을 깎는다. 경직되거나 밀리지 않고, 히트스톱도 없다. 대본 사건 전의 바닥(minHealth)은 지킨다.
   * 독으로 쓰러지면 true를 준다. toward는 토리가 있는 쪽이다.
   */
  private takePoison(toward: number): boolean {
    const seconds = Math.min(FIXED_DT, this.poisoned);
    this.poisoned = Math.max(0, this.poisoned - FIXED_DT);
    this.health -= Math.max(0, Math.min(this.health - this.healthFloor, this.poisonRate * seconds));
    if (this.rallies && !this.arc) {
      this.startTaunt();
      return true;
    }
    if (this.rages && this.health > 1e-9 && !this.arc) {
      this.startRoar();
      return true;
    }
    if (this.health > 1e-9) return false;
    this.health = 0;
    this.fall(-toward);
    return true;
  }

  /**
   * 근접 강타 무기에 맞아 distance(m)만큼 밀려나기 시작한다. 캐릭터의 움직임은 물리로 만들지 않으므로(CLAUDE.md 반드시 지킬 것 4번)
   * 밀려날 때 감속(slideDecel)으로 고르게 느려지는 곡선을 정해 두고 따라간다. 공격하는 상대는 밀리지 않는다(돌진과 베기는 방어구로 버틴다).
   */
  private startShove(away: number, distance: number): void {
    if (this.phase === 'attack') return;
    const decel = Math.max(this.data.body.slideDecel, 0.1);
    this.shove = { away, speed: Math.sqrt(2 * decel * distance), decel, elapsed: 0 };
  }

  /**
   * 밀려나는 곡선을 한 스텝 따라간다. 이번 스텝에 곡선이 가는 거리만큼 가로 속도를 정해, 걷기나 거리 재기의 가속을 덮는다.
   * 벽에 막히면 그 자리에 선다(따라잡으려고 빨라지지 않는다). 공격을 시작하거나 뛰면 그만 밀린다.
   */
  private slide(): void {
    const shove = this.shove;
    if (!shove) return;
    if (this.phase === 'attack' || this.phase === 'leap' || this.phase === 'defeated' || (this.aloft && this.phase !== 'grounded')) {
      this.shove = null;
      return;
    }
    const end = shove.speed / shove.decel;
    const [t0, t1] = [shove.elapsed, Math.min(end, shove.elapsed + FIXED_DT)];
    const moved = shove.speed * (t1 - t0) - (shove.decel * (t1 * t1 - t0 * t0)) / 2;
    shove.elapsed = t1;
    this.body.setLinvel({ x: (shove.away * moved) / FIXED_DT, y: this.body.linvel().y }, true);
    if (t1 >= end - 1e-9) this.shove = null;
  }

  /** 근접 강타 무기에 밀려나는 중인지 */
  get sliding(): boolean {
    return this.shove !== null;
  }

  private enter(phase: FoePhase): void {
    this.phase = phase;
    this.elapsed = 0;
    this.stunFor = null;
    this.brokenBy = null;
    this.sweepNext = false;
    // 빈틈이 닫히며 움찔하는 동안은 닫힌 채로 둔다
    if (phase !== 'stagger') this.openHits = 0;
    if (phase !== 'attack') this.arc = null;
    if (phase !== 'windup' && phase !== 'attack' && phase !== 'recover' && phase !== 'stunned') this.attack = null;
  }

  private enterMeasure(seconds?: number): void {
    const { measureMinSeconds, measureMaxSeconds } = this.data.body;
    const span = Math.max(0, measureMaxSeconds - measureMinSeconds);
    this.measureFor = seconds ?? (measureMinSeconds + span * this.random()) * (this.rage?.measureScale ?? 1);
    this.enter('measure');
  }

  /** 지금 쓸 수 있는 공격인지. 무게가 있고 거리 안이어야 한다. 뒤로 뛰기는 내려설 자리가 있어야 한다(hopTarget). away는 토리 반대쪽이다. */
  private usable(attack: Attack, gap: number, away: number): boolean {
    if (!(attack.weight > 0) || gap < attack.minRange || gap > attack.maxRange) return false;
    if (this.toriBlind && BLIND_SKIPS.includes(attack.group)) return false;
    if (attack.kind === 'hop') return this.hopTarget(attack, away) !== null;
    return true;
  }

  /**
   * 뒤로 뛰어 내려설 자리(몸 가운데 x)와 넘는 높이. 등 뒤에 HOP_ROOM 넘게 자리가 있으면 그쪽으로 leapDistance까지 물러난다.
   * 없으면 토리를 뛰어넘어 토리 너머 HOP_ROOM 이상에 내려선다(높이는 leapHeight와 OVER_HOP_HEIGHT 가운데 큰 쪽). 그 자리도 없으면 null이다.
   */
  private hopTarget(attack: Attack, away: number): { x: number; height: number } | null {
    const half = this.width / 2;
    const distance = attack.leapDistance ?? 0;
    const behind = this.wallDistance(away) - half - LAND_MARGIN;
    if (behind >= HOP_ROOM) return { x: this.x + away * Math.min(distance, behind), height: attack.leapHeight ?? 1 };
    const toward = -away;
    const ahead = this.wallDistance(toward) - half - LAND_MARGIN;
    const clear = Math.abs(this.toriX - this.x) + this.toriHalf + half + HOP_ROOM;
    if (ahead < clear) return null;
    return { x: this.x + toward * Math.min(Math.max(distance, clear), ahead), height: Math.max(attack.leapHeight ?? 1, OVER_HOP_HEIGHT) };
  }

  /** 이미 maxRepeat번 이어서 이번에는 고르지 않을 공격 묶음. 없으면 null이다. */
  private repeated(): AttackGroup | null {
    const { maxRepeat } = this.data.body;
    const recent = this.history.slice(-Math.max(1, maxRepeat));
    return maxRepeat > 0 && recent.length >= maxRepeat && recent.every((group) => group === recent[0]) ? recent[0] : null;
  }

  /**
   * 거리에 맞는 공격(choices)이 모두 이미 maxRepeat번 이은 것이면, 다른 공격이 닿는 거리로 가는 가로 속도를 준다. 아니면 0이다.
   * 다가가는 쪽과 물러나는 쪽 가운데 덜 걸어도 되는 쪽으로 가고, 등 뒤가 벽이면 다가간다. 걷지 못하면(빠르기 0) 0이라 예전처럼 같은 공격을 고른다.
   * 2026-12-15 2타를 없앤 뒤 붙어서 1타만 치는 토리가 1.6~3m에 서면 닿는 공격이 내려찍기뿐이라, 내려찍기를 네 번 이었다.
   */
  private shiftFor(choices: readonly Attack[], gap: number, away: number, walk: number): number {
    const repeated = this.repeated();
    if (repeated === null || choices.some(({ group }) => group !== repeated)) return 0;
    const others = this.data.attacks.filter(({ group, weight }) => group !== repeated && weight > 0);
    const closer = others.filter(({ maxRange }) => maxRange < gap).map(({ maxRange }) => gap - maxRange + 0.1);
    const farther = this.wallAt(away, CORNER_PROBE) ? [] : others.filter(({ minRange }) => minRange > gap).map(({ minRange }) => minRange - gap + 0.1);
    const near = Math.min(Infinity, ...closer);
    const far = Math.min(Infinity, ...farther);
    if (!Number.isFinite(near) && !Number.isFinite(far)) return 0;
    const back = this.data.body.backSpeed > 0 ? this.data.body.backSpeed : walk;
    return near <= far ? -away * walk : away * back;
  }

  /**
   * 거리에 맞는 공격 가운데 하나를 무게(weight)로 고른다. 방금 쓴 공격은 무게를 반으로 줄이고, maxRepeat번 이은 공격은 빼다
   * (할로우 나이트의 호넷처럼 섞어 고르되 같은 것을 잇지 않는다, 2026-12-15). 모두 빠지면 거리에 맞는 것 전부에서 고른다. 무게가 0인 공격은 고르지 않는다.
   * 무게가 모두 같고 maxRepeat가 0이면 예전처럼 고르게 고른다(보스).
   */
  private choose(all: readonly Attack[]): Attack {
    const { maxRepeat } = this.data.body;
    // 무게가 0인 공격은 고르지 않는다(무게를 0으로 해 끈 공격이 같은 것을 잇지 않으려다 뽑히지 않게)
    const weighted = all.filter(({ weight }) => weight > 0);
    const choices = weighted.length > 0 ? weighted : all;
    const repeated = this.repeated();
    const allowed = choices.filter(({ group }) => group !== repeated);
    const pool = allowed.length > 0 ? allowed : choices;
    const last = this.history[this.history.length - 1];
    const weights = pool.map(({ group, weight }) => (maxRepeat > 0 && group === last ? weight / 2 : weight));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let pick = this.random() * total;
    let chosen = pool[pool.length - 1];
    for (let i = 0; i < pool.length; i += 1) {
      pick -= weights[i];
      if (pick < 0) {
        chosen = pool[i];
        break;
      }
    }
    this.history = [...this.history, chosen.group].slice(-5);
    return chosen;
  }

  /** 내려찍기가 내려설 자리(몸 가운데 x). 토리가 있던 자리로 가되 leapDistance보다 멀리 가지 않고, 결투장 벽 앞에서 멈춘다. */
  private landingFor(toriX: number): number {
    const attack = this.attack as Attack;
    const from = this.x;
    const direction = Math.sign(toriX - from) || this.facing;
    const reach = Math.min(Math.abs(toriX - from), attack.leapDistance ?? 0);
    const room = Math.max(0, this.wallDistance(direction) - this.width / 2 - LAND_MARGIN);
    return from + direction * Math.min(reach, room);
  }

  private startAttack(): void {
    this.landed = false;
    this.enter('attack');
    const attack = this.attack;
    if (attack && (attack.kind === 'shot' || attack.kind === 'trap')) this.fired = attack;
    if (attack && (attack.kind === 'slam' || attack.kind === 'hop')) this.startArc(attack);
  }

  /**
   * 뛰는 공격을 시작한다. 내려찍기는 예고에서 정한 자리(aimX)로, 뒤로 뛰기는 토리 반대쪽으로 leapDistance만큼(벽 앞까지) 뛴다.
   * 뛰는 동안은 중력을 끄고 지형하고만 부딪힌다(토리 위를 지나간다). 2페이즈에서는 speedScale만큼 빨리 뛴다.
   */
  private startArc(attack: Attack): void {
    const from = this.body.translation();
    let to = this.aimX;
    let height = attack.leapHeight ?? 1;
    if (attack.kind === 'hop') {
      const away = -(Math.sign(this.toriX - from.x) || this.facing);
      const target = this.hopTarget(attack, away);
      to = target?.x ?? from.x;
      height = target?.height ?? height;
    } else this.face(Math.sign(to - from.x) || this.facing);
    const seconds = Math.max((attack.leapSeconds ?? 0.5) / (this.rage?.speedScale ?? 1), FIXED_DT * 2);
    this.arc = { from: { x: from.x, y: from.y }, to, height, rise: attack.riseShare ?? 0.5, seconds };
    this.shove = null;
    this.body.setGravityScale(0, true);
    this.collider.setCollisionGroups(collisionGroups('Fallen'));
    this.steerArc();
  }

  /** 뛰는 곡선 위의 자리(몸 가운데). s는 0(뛴 자리)에서 1(내려설 자리)까지다. 가로는 천천히 떠나 천천히 닿는다. */
  private arcPoint(s: number): { x: number; y: number } {
    const { from, to, height, rise } = this.arc as Arc;
    const t = Math.min(1, Math.max(0, s));
    const k = t * t * (3 - 2 * t);
    let up: number;
    if (t < rise) {
      const u = t / rise;
      up = 1 - (1 - u) * (1 - u);
    } else {
      const u = (t - rise) / Math.max(1 - rise, 1e-6);
      up = 1 - u * u;
    }
    return { x: from.x + (to - from.x) * k, y: from.y - height * up };
  }

  private steerArc(): void {
    const arc = this.arc as Arc;
    const next = this.arcPoint((this.elapsed + FIXED_DT) / arc.seconds);
    const now = this.body.translation();
    this.body.setLinvel({ x: (next.x - now.x) / FIXED_DT, y: (next.y - now.y) / FIXED_DT }, true);
  }

  /**
   * 뛰는 중. 시간이 다 되면 내려선다. 토리와 겹쳐 내려섰으면 겹침이 풀릴 때까지 지형하고만 부딪힌다(phased).
   * 내려찍기는 내려선 자리를 결투에 알리고(충격파), 이을 것이 남았으면 다시 예고하고, 아니면 빈틈을 보인다.
   * 뒤로 뛰기는 짧게 서 있다가 거리를 재고, 2페이즈에서 hopChains가 켜져 있으면 곧바로 다음 공격을 고른다.
   */
  private flyArc(): void {
    const arc = this.arc as Arc;
    if (this.elapsed + 1e-9 < arc.seconds) {
      this.steerArc();
      return;
    }
    const attack = this.attack as Attack;
    this.body.setGravityScale(1, true);
    this.body.setLinvel({ x: 0, y: 0 }, true);
    this.phased = true;
    if (attack.kind === 'slam') this.slammed = this.x;
    // 뛰는 동안 넘어갈 체력이 됐으면 내려선 뒤에 넘어간다
    if (this.rallies) {
      this.arc = null;
      this.slammed = null;
      this.startTaunt();
      return;
    }
    if (this.rages) {
      this.arc = null;
      this.startRoar();
      return;
    }
    if (attack.kind === 'slam') {
      if (this.strike + 1 < this.strikesOf(attack)) {
        this.strike += 1;
        this.landed = false;
        this.aimX = this.landingFor(this.toriX);
        this.enter('windup');
      } else this.enter('recover');
      return;
    }
    if (this.rage?.hopChains || this.data.body.hopChains) this.enterMeasure(0);
    else this.enter('recover');
  }

  /**
   * 공격하는 동안 앞으로 나간다. 시간이 다 되거나, 맞히고 멈추는 공격이 맞혔거나, 막히면 이 타가 끝난다.
   * 칠 타가 남았으면 다시 예고하고, 아니면 빈틈으로 간다. 토리를 맞히지 못한 채 벽에 막혔고 굳는 공격이면 굳는다.
   */
  private lunge(): void {
    const attack = this.attack as Attack;
    const speed = attack.lungeSpeed * (this.rage?.speedScale ?? 1);
    this.drive(this.facing * speed, speed / LUNGE_RISE);
    const blocked = speed > 0 && this.elapsed > BLOCKED_AFTER && this.facing * this.body.linvel().x < speed * BLOCKED_RATIO;
    if (this.elapsed + 1e-9 < attack.activeSeconds && !(attack.stopOnHit && this.landed) && !blocked) return;
    const strikes = this.strikesOf(attack);
    if (blocked && !this.landed && attack.wallStunSeconds > 0 && this.againstWall()) {
      // 2페이즈의 돌진은 벽에 닿으면 돌아서 한 번 더 온다. 마지막 돌진이 벽에 닿아야 굳는다
      if (this.strike + 1 < strikes) {
        this.strike += 1;
        this.enter('windup');
      } else this.enter('stunned');
    } else if (this.strike + 1 < strikes && !(attack.wallStunSeconds > 0)) {
      this.strike += 1;
      this.enter('windup');
    } else {
      this.enter('recover');
    }
  }

  /** 바라보는 쪽 몸 앞쪽 끝 가까이에 지형(방의 벽, 결투장 벽)이 있는지 */
  private againstWall(): boolean {
    return this.wallAt(this.facing);
  }

  /** direction 쪽(1 오른쪽, -1 왼쪽) 몸 끝에서 probe(m) 안에 지형이 있는지 */
  private wallAt(direction: number, probe = WALL_PROBE): boolean {
    const { x, y } = this.body.translation();
    const filter = ((Group.Enemy << 16) | Group.Terrain) >>> 0;
    const ray = new RAPIER.Ray({ x, y }, { x: direction, y: 0 });
    return this.world.castRay(ray, this.width / 2 + probe, true, undefined, filter) !== null;
  }

  /** direction 쪽으로 몸 가운데에서 지형(방의 벽, 결투장 벽)까지의 거리(m). 없으면 FAR다. */
  private wallDistance(direction: number): number {
    const { x, y } = this.body.translation();
    const filter = ((Group.Enemy << 16) | Group.Terrain) >>> 0;
    const hit = this.world.castRay(new RAPIER.Ray({ x, y }, { x: direction, y: 0 }), FAR, true, undefined, filter);
    return hit ? hit.timeOfImpact : FAR;
  }

  /**
   * 토리 너머 leapGap에 내려설 자리를 정하고 뛴다. 반대쪽 벽이 더 가까우면 벽 앞에 내려선다.
   * 그래도 토리를 넘어 내려설 자리가 없으면 뛰지 않고 false를 준다(몰린 시간을 다시 센다).
   * 뛰는 동안은 중력을 끄고 지형하고만 부딪힌다(토리를 넘어가는 몸이 토리에 걸리지 않게).
   */
  private startLeap(toriX: number, toriHalf: number): boolean {
    const { leapGap } = this.data.body;
    const from = this.body.translation();
    const direction = Math.sign(toriX - from.x) || this.facing;
    const half = this.width / 2;
    const wanted = toriX + direction * (toriHalf + leapGap + half);
    const farthest = from.x + direction * Math.max(0, this.wallDistance(direction) - half - LAND_MARGIN);
    const to = direction > 0 ? Math.min(wanted, farthest) : Math.max(wanted, farthest);
    this.cornerTime = 0;
    if (direction * (to - toriX) < toriHalf + half + LAND_CLEAR) return false;
    this.leapFrom = { x: from.x, y: from.y };
    this.leapTo = to;
    this.cornered = false;
    this.face(direction);
    this.body.setGravityScale(0, true);
    this.collider.setCollisionGroups(collisionGroups('Fallen'));
    this.enter('leap');
    this.steerLeap();
    return true;
  }

  /**
   * 뛰는 곡선 위의 자리(몸 가운데). s는 0(뛴 자리)에서 1(내려설 자리)까지다. 세로는 포물선이고, 가로는 천천히 떠나 천천히 내려선다.
   * 붙어 있던 토리를 넘으므로 처음에는 거의 곧게 떠올라야 몸이 토리를 스치지 않는다(가로를 고르게 옮기면 0.4m 높이에서 토리 몸통에 겹쳤다).
   */
  private leapPoint(s: number): { x: number; y: number } {
    const t = Math.min(1, Math.max(0, s));
    return {
      x: this.leapFrom.x + (this.leapTo - this.leapFrom.x) * t * t * (3 - 2 * t),
      y: this.leapFrom.y - this.data.body.leapHeight * 4 * t * (1 - t),
    };
  }

  /** 다음 스텝에 곡선 위의 다음 자리에 닿게 속도를 정한다. 곡선에서 벗어났으면 그만큼 되돌아온다. */
  private steerLeap(): void {
    const seconds = Math.max(this.data.body.leapSeconds, FIXED_DT);
    const next = this.leapPoint((this.elapsed + FIXED_DT) / seconds);
    const now = this.body.translation();
    this.body.setLinvel({ x: (next.x - now.x) / FIXED_DT, y: (next.y - now.y) / FIXED_DT }, true);
  }

  /** 뛰는 중. 시간이 다 되면 내려선다. 중력과 충돌 그룹을 되돌리고 거리 재기로 간다. */
  private flyLeap(): void {
    if (this.elapsed + 1e-9 < this.data.body.leapSeconds) {
      this.steerLeap();
      return;
    }
    this.body.setGravityScale(1, true);
    this.collider.setCollisionGroups(collisionGroups('Enemy'));
    this.body.setLinvel({ x: 0, y: 0 }, true);
    this.enterMeasure();
  }

  // ---- 2페이즈(PLAN 7.9) ----

  /** 타와 독이 깎지 못하는 체력의 바닥. 대본 사건 전의 바닥(minHealth)과, 2페이즈가 있는 상대의 1페이즈 동안은 넘어가는 체력이다. */
  private get healthFloor(): number {
    const { second } = this.data;
    if (!second?.enabled || !this.arena || this.finale) return Math.max(this.minHealth, this.fallFloor);
    const part = this.maxHealth * (this.second ? second.returnHealth : second.atHealth);
    return Math.max(this.minHealth, part, this.fallFloor);
  }

  /** 2페이즈로 넘어갈 때가 됐는지. 체력이 넘어가는 체력에 닿았고 아직 넘어가지 않았다. */
  private get rallies(): boolean {
    const { second } = this.data;
    if (this.second || this.finale || !second?.enabled || !this.arena) return false;
    return this.health <= this.maxHealth * second.atHealth + 1e-9;
  }

  /** 빨라지는 2페이즈(foe1Rage)로 넘어갈 때가 됐는지 */
  private get rages(): boolean {
    const { rage } = this.data;
    return !this.enraged && rage !== null && rage.enabled && rage.atHealth > 0 && this.health <= this.maxHealth * rage.atHealth + 1e-9;
  }

  /**
   * 빨라지는 2페이즈로 넘어간다. 뛰는 중이면 내려선 뒤에 넘어간다(곡선을 끊지 않는다). 하던 공격과 밀려남을 그만두고 서서 포효한다.
   * 결투가 단계가 바뀐 것을 보고 'phase-two'를 알린다.
   */
  private startRoar(): void {
    if (this.arc) return;
    // 예고만 하다 포효에 끊긴 공격은 토리가 겪지 않았으니 이은 횟수에서 뺀다. 남겨 두었더니 보이지 않은 뒤로 뛰기가 사이에 낀 것으로 세어져
    // 포효 앞뒤로 세 번 베기를 세 번 이었다(known-issues 132번)
    if (this.phase === 'windup' && this.strike === 0) this.history = this.history.slice(0, -1);
    this.enraged = true;
    this.shove = null;
    this.enter('roar');
  }

  /** 2페이즈로 넘어간다. 하던 공격과 밀려남을 그만두고 서서 대사를 한다. 결투가 대사를 띄우고, 닫히면 climb을 부른다. */
  private startTaunt(): void {
    this.second = true;
    this.shove = null;
    this.poisoned = 0;
    this.cornered = false;
    this.cornerTime = 0;
    this.fired = null;
    this.enter('taunt');
  }

  /** 제자리에 서서 seconds만큼 포효한다. 결투장의 기계가 깨어나는 장면이다(sim/duel.ts의 stepDevices) */
  howl(seconds: number): void {
    if (this.phase !== 'measure') return;
    this.shove = null;
    this.howlFor = seconds;
    this.enter('roar');
  }

  /** 대사가 끝났다. 토리에게서 먼 쪽 자리로 천장 덩굴을 타고 올라간다. 결투(sim/duel.ts)가 부른다. */
  climb(toriX: number): void {
    if (this.phase === 'taunt') this.startClimb(toriX);
  }

  /** 2페이즈의 한 스텝. toward는 토리가 있는 쪽이다. */
  private stepSecond(order: FoeOrder, toriX: number, toward: number): void {
    const second = this.data.second as SecondPhaseConfig;
    if (this.poisoned > 0 && this.phase !== 'taunt' && this.takePoison(toward)) return;
    switch (this.phase) {
      case 'taunt':
        this.face(toward);
        this.drive(0, this.data.body.slideDecel);
        break;
      case 'ride':
        this.flyRide(second);
        break;
      case 'hang':
        this.face(toward);
        this.holdAt(this.hangPoint(this.perch, second));
        this.dropRocks(order, toriX, second);
        break;
      case 'plunge':
        this.flyPlunge(second);
        break;
      case 'grounded':
        this.drive(0, this.data.body.slideDecel);
        // 이번에 떨어져 깎일 만큼 깎였으면 굳기를 일찍 끝낸다(boss2.fallDamage)
        if (this.elapsed + 1e-9 < this.groundFor && !(this.fallFloor > 0 && this.health <= this.fallFloor + 1e-9) && !this.worn) break;
        if (this.worn || (second.maxFalls > 0 && this.falls >= second.maxFalls)) this.startFinale();
        else this.startClimb(toriX);
        break;
      default:
        break;
    }
    if (this.shove) this.slide();
  }

  /** 매달리는 부분에서 깎일 만큼 깎였는지(boss2.returnHealth) */
  private get worn(): boolean {
    const { returnHealth } = this.data.second as SecondPhaseConfig;
    return returnHealth > 0 && this.health <= this.maxHealth * returnHealth + 1e-9;
  }

  /** 더 오르지 않고 바닥에서 포효한다. 포효가 끝나면 1페이즈의 공격을 빨라진 박자로(bossRage) 끝까지 쓴다. 결투가 위쪽 발판을 치운다 */
  private startFinale(): void {
    this.finale = true;
    this.second = false;
    this.fallFloor = 0;
    this.poisoned = 0;
    // 떨어진 몸은 토리와 겹쳐 있을 수 있다. 겹침이 풀린 뒤에 다시 토리를 막는다
    this.phased = true;
    this.startRoar();
  }

  /** 싸움의 어디인지(sim/arenaDevices.ts). 1은 바닥, 2는 매달림, 3은 끝이다 */
  get part(): BossPart {
    return this.finale ? 3 : this.second ? 2 : 1;
  }

  /** 매달릴 자리(몸 가운데). 위쪽 발판의 바깥 끝에서 hangGap만큼 벽 쪽이고, 발밑이 바닥에서 hangHeight 위다. */
  private hangPoint(side: 1 | -1, second: SecondPhaseConfig): { x: number; y: number } {
    const { left, right } = this.arena as { left: number; right: number };
    const x = side < 0 ? left + second.platformInset - second.hangGap : right - second.platformInset + second.hangGap;
    return { x, y: this.floorY - second.hangHeight - this.height / 2 };
  }

  /** 토리가 보스가 매달린 쪽 발판 위나 그 밑, 디딤판과 그 앞(NEAR_MARGIN)에 있는지 */
  private nearPerch(toriX: number, second: SecondPhaseConfig): boolean {
    const { left, right } = this.arena as { left: number; right: number };
    const reach = second.platformInset + second.stepWidth / 3 + NEAR_MARGIN;
    return this.perch < 0 ? toriX <= left + reach : toriX >= right - reach;
  }

  /** 바닥에서 덩굴을 잡고 토리에게서 먼 쪽 자리로 올라간다. 올라갈 때마다 새 줄이다. */
  private startClimb(toriX: number): void {
    const second = this.data.second as SecondPhaseConfig;
    const points = ([-1, 1] as const).map((side) => ({ side, ...this.hangPoint(side, second) }));
    const far = Math.abs(points[0].x - toriX) >= Math.abs(points[1].x - toriX) ? points[0] : points[1];
    const from = this.body.translation();
    // 같은 쪽 자리로 오를 때는 넘어갈 높이까지 오르지 않고 매달릴 높이로 곧게 오른다
    const across = Math.abs(far.x - from.x) > SAME_SIDE;
    const top = across ? Math.min(far.y, this.floorY - second.rideHeight - this.height / 2) : far.y;
    this.perch = far.side;
    this.ropeLeft = Math.max(1, second.ropeHits);
    this.startRide({ kind: 'climb', from: { x: from.x, y: from.y }, to: { x: across ? far.x : from.x, y: far.y }, top, seconds: second.climbSeconds });
    this.signals.push('climb');
  }

  /** 바위 조각을 다 떨어뜨렸다. 건너편 자리로 옮겨 간다. 줄은 그대로다(상한 줄은 상한 채다). */
  private startSwing(second: SecondPhaseConfig): void {
    const side = this.perch < 0 ? 1 : -1;
    const from = this.body.translation();
    const to = this.hangPoint(side, second);
    this.perch = side;
    this.startRide({ kind: 'swing', from: { x: from.x, y: from.y }, to, top: this.floorY - second.rideHeight - this.height / 2, seconds: second.swingSeconds });
  }

  /** 곡선을 타기 시작한다. 타는 동안은 중력을 끄고 아무것과도 부딪히지 않는다(발판과 토리를 지나간다). */
  private startRide(ride: Ride): void {
    this.ride = { ...ride, seconds: Math.max(ride.seconds, FIXED_DT) };
    this.warnFor = null;
    this.face(Math.sign(ride.to.x - ride.from.x) || this.facing);
    this.body.setGravityScale(0, true);
    this.collider.setCollisionGroups(collisionGroups('Branch'));
    this.enter('ride');
    this.holdAt(this.ridePoint(FIXED_DT / this.ride.seconds));
  }

  /**
   * 덩굴을 타고 가는 곡선 위의 자리(몸 가운데). s는 0(떠난 자리)에서 1(매달릴 자리)까지다.
   * climb은 CLIMB_RISE까지 곧게 올라 넘어갈 높이에 닿은 뒤(끝에서 느려진다) 가로로 가며 매달릴 높이로 내려온다.
   * swing은 가로를 천천히 떠나 천천히 닿게 옮기고, 세로는 가운데가 넘어갈 높이인 호다. 어느 쪽이든 양 끝에서 속도가 0이다.
   */
  private ridePoint(s: number): { x: number; y: number } {
    const { kind, from, to, top } = this.ride as Ride;
    const t = Math.min(1, Math.max(0, s));
    if (kind === 'swing') {
      const k = t * t * (3 - 2 * t);
      const arc = Math.max(0, Math.min(from.y, to.y) - top) * Math.sin(Math.PI * t) ** 2;
      return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k - arc };
    }
    const rise = Math.abs(to.x - from.x) > 1e-6 ? CLIMB_RISE : 1;
    if (t < rise) {
      const u = t / rise;
      return { x: from.x, y: from.y + (top - from.y) * u * u * (3 - 2 * u) };
    }
    if (rise >= 1) return { x: to.x, y: to.y };
    const u = (t - rise) / (1 - rise);
    const k = u * u * (3 - 2 * u);
    return { x: from.x + (to.x - from.x) * k, y: top + (to.y - top) * k };
  }

  /** 다음 스텝에 at에 닿게 속도를 정한다. 곡선에서 벗어났으면 그만큼 되돌아온다. */
  private holdAt(at: { x: number; y: number }): void {
    const now = this.body.translation();
    this.body.setLinvel({ x: (at.x - now.x) / FIXED_DT, y: (at.y - now.y) / FIXED_DT }, true);
  }

  /** 덩굴을 타고 가는 중. 시간이 다 되면 그 자리에 매달려 바위 조각을 떨어뜨리기 시작한다. */
  private flyRide(second: SecondPhaseConfig): void {
    const ride = this.ride as Ride;
    if (this.elapsed + 1e-9 < ride.seconds) {
      this.holdAt(this.ridePoint((this.elapsed + FIXED_DT) / ride.seconds));
      return;
    }
    this.ride = null;
    this.drops = 0;
    this.dropWait = second.dropWaitSeconds;
    this.enter('hang');
    this.holdAt(this.hangPoint(this.perch, second));
  }

  /**
   * 매달린 동안 바위 조각을 떨어뜨린다. 쉬고(dropWaitSeconds), 토리가 있는 자리에 예고를 띄우고(bossRock.warnSeconds), 떨어뜨리기를
   * dropsPerSide번 한 뒤 건너편으로 옮겨 간다. 예고가 시작되면 토리가 비켜도 그 자리에 떨어뜨린다(예고는 약속이다).
   * 싸우는 중이 아니면(토리가 쓰러졌으면) 새 예고를 시작하지 않는다.
   */
  private dropRocks(order: FoeOrder, toriX: number, second: SecondPhaseConfig): void {
    if (this.warnFor !== null) {
      this.warnFor += FIXED_DT;
      if (this.warnFor + 1e-9 < this.config.bossRock.warnSeconds) return;
      this.warnFor = null;
      this.dropped = this.dropX;
      this.drops += 1;
      this.dropWait = second.dropWaitSeconds;
      return;
    }
    if (order !== 'fight') return;
    this.dropWait -= FIXED_DT;
    if (this.dropWait > 1e-9) return;
    if (this.drops >= second.dropsPerSide) {
      // 토리가 이쪽 발판에 오르는 중이면 건너편으로 가지 않는다. 가 버리면 줄을 칠 틈 없이 발판 사이를 쫓아다니게 된다
      if (!second.stayWhileNear || !this.nearPerch(toriX, second)) {
        this.startSwing(second);
        return;
      }
      this.drops = 0;
    }
    const { left, right } = this.arena as { left: number; right: number };
    this.dropX = Math.min(right - DROP_INSET, Math.max(left + DROP_INSET, toriX));
    this.warnFor = 0;
  }

  /**
   * 매달린 줄이 꼬리에 맞았다. 줄이 버티는 타가 하나 줄고, 덩굴을 끊는 무기(cuts)는 한 번에 끊는다. 다 줄면 떨어진다.
   * 체력은 깎이지 않지만 손맛(히트스톱과 타격 자국)이 빈틈에 친 타와 같게 그 타의 세기를 돌려준다.
   * ropeHits가 0이면 덩굴을 끊는 무기가 아닌 타는 줄을 상하게 하지 못하고 0을 준다.
   */
  private fray(damage: number, cuts: boolean): number {
    const second = this.data.second as SecondPhaseConfig;
    if (!cuts && second.ropeHits <= 0) return 0;
    // 표창은 보통 공격 둘의 몫을 끊는다. 한 번에 끊기던 때는 2페이즈가 표창 한 번에 끝났다(2026-12-16)
    this.ropeLeft = Math.max(0, this.ropeLeft - (cuts ? Math.max(1, Math.ceil(second.ropeHits / 2)) : 1));
    this.starCut = cuts;
    this.struck += 1;
    if (this.ropeLeft <= 0) this.startPlunge();
    else this.signals.push('rope-hit');
    return damage;
  }

  /** 줄이 끊겼다. 그 자리에서 바닥으로 곧게 떨어진다. 예고하던 바위 조각은 떨어뜨리지 않는다. */
  private startPlunge(): void {
    this.plungeFrom = this.body.translation().y;
    this.warnFor = null;
    this.ropeLeft = 0;
    this.fallFloor = 0;
    this.enter('plunge');
    this.signals.push('rope-cut');
  }

  /** 떨어지는 중. 갈수록 빨라지는 곡선(시간의 제곱)을 따라 바닥에 닿으면 굳는다. 굳은 동안은 바닥에만 닿아 토리가 겹쳐 서서 칠 수 있다. */
  private flyPlunge(second: SecondPhaseConfig): void {
    const seconds = Math.max(second.fallSeconds, FIXED_DT);
    const floor = this.floorY - this.height / 2;
    const { x } = this.body.translation();
    if (this.elapsed + 1e-9 < seconds) {
      const t = Math.min(1, (this.elapsed + FIXED_DT) / seconds);
      this.holdAt({ x, y: this.plungeFrom + (floor - this.plungeFrom) * t * t });
      return;
    }
    this.body.setLinvel({ x: 0, y: 0 }, true);
    this.body.setGravityScale(1, true);
    this.collider.setCollisionGroups(collisionGroups('Fallen'));
    // 표창으로 매듭 밧줄을 끊었으면 더 크게 다치고 오래 굳는다(무기 상성)
    const { bossMatch } = this.config;
    const star = bossMatch.enabled && this.starCut;
    const cap = star ? bossMatch.starFallDamage : second.fallDamage;
    if (cap > 0) this.fallFloor = Math.max(0, this.health - this.maxHealth * cap);
    this.groundFor = star ? bossMatch.starStunSeconds : second.stunSeconds;
    this.falls += 1;
    this.enter('grounded');
    this.signals.push('crash');
  }

  /** 체력이 0이 되면 토리 반대쪽으로 넘어진다. 바닥에만 닿아서 토리가 넘어 지나갈 수 있다. 키보다 긴 몸은 넘어지지 않고 그 자리에 주저앉는다 */
  private fall(away: number): void {
    this.enter('defeated');
    this.shove = null;
    this.poisoned = 0;
    this.body.setGravityScale(1, true);
    if (this.width < this.height) {
      this.body.lockRotations(false, true);
      this.body.setAngvel(away * TOPPLE_SPIN, true);
    }
    this.collider.setFriction(FALLEN_FRICTION);
    this.collider.setCollisionGroups(collisionGroups('Fallen'));
  }

  private face(direction: number): void {
    if (direction !== 0) this.facing = direction > 0 ? 1 : -1;
  }

  /** 토리 쪽을 본다. 토리가 몸 가운데에 겹쳐 있으면(turnGap) 보던 쪽을 그대로 본다 */
  private faceTori(toward: number): void {
    if (Math.abs(this.toriX - this.x) >= this.data.body.turnGap) this.face(toward);
  }

  /** 가로 속도를 accel(m/s²)을 넘지 않게 target으로 옮긴다 */
  private drive(target: number, accel: number): void {
    const { x: vx } = this.body.linvel();
    const limit = accel * FIXED_DT;
    const change = Math.min(limit, Math.max(-limit, target - vx));
    this.body.applyImpulse({ x: change * this.body.mass(), y: 0 }, true);
  }
}
