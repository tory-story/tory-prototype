import type { ParamMeta } from './defaults';

/**
 * 결투 상대의 데이터(PLAN 7.7). 몸과 움직임, 공격 목록을 여기에 둔다. 값은 모두 자리값이고,
 * 공격의 내용(어떤 동작인지, 무엇으로 예고하는지, 얼마나 아픈지, 빈틈이 얼마인지)은 11월 29일 회의에서 받는다(PLAN 11.1의 3번).
 * 결투 손맛을 배포된 주소에서 맞출 수 있게, 묶음 하나가 설정(config/defaults.ts)의 한 갈래가 되어 튜닝 패널에 나온다.
 * 상대의 행동은 sim/opponent.ts의 상태 기계가 정한다.
 */

/** 상대의 몸과 움직임 */
export interface FoeConfig {
  maxHealth: number;
  /** 몸의 폭과 키(m) */
  width: number;
  height: number;
  mass: number;
  walkSpeed: number;
  accel: number;
  /** 경직 중에 미끄러지다 멈추는 감속(m/s²) */
  slideDecel: number;
  /** 넉백을 받는 정도. 꼬리에 맞아 밀려나는 속도에 곱한다. */
  knockbackTaken: number;
  /** 맞으면 경직되는 시간 */
  staggerSeconds: number;
  /** 경직이 끝난 뒤 다시 경직되지 않는 시간. 계속 때려 묶어 두지 못하게 한다. */
  staggerCooldownSeconds: number;
  /** 켜면 예고와 공격 중에는 맞아도 경직되지 않는다(피해는 받는다) */
  armor: boolean;
  /**
   * 예고를 끊는 무기(config/weapons.ts의 breaksWindup, 근접 강타 무기)에 맞으면 방어구(armor)가 있어도 예고하는 동안 경직된다.
   * 정리의 근접 강타 무기가 끊는 것은 첫 전투 상대의 예고라 보스는 끈다(PLAN 10절 "싸움의 압박과 손맛" 2단계). 자리값이다.
   */
  windupBreakable: boolean;
  /**
   * 예고를 끊는 무기로 예고를 끊은 뒤, 이 시간 동안은 예고가 다시 끊기지 않는다. 경직 뒤 다시 경직되지 않는 시간(staggerCooldownSeconds)만으로는
   * 근접 강타 무기로 연타만 해도 예고 14번 중 13번이 끊겨 상대가 한 번도 치지 못하고 졌다(2026-12-07 측정). 자리값이다.
   */
  windupBreakCooldownSeconds: number;
  /** 빈틈(공격 뒤와 경직 중)이 아닐 때 받는 피해 배율. 방어구가 얼마나 막는지의 자리다(PLAN 7.7). 1이면 효과 없음 */
  guardDamage: number;
  /**
   * 맞아서 경직된 동안도 빈틈으로 볼지. 켜면 한 번 맞혀 경직시킨 뒤 이어 친 타가 피해를 다 받아, 다가가 공격만 연타해도 이긴다.
   * 첫 전투 상대는 끈다(2026-12-07 사용자 지적 "적이 다 무력하다", known-issues 81번). 자리값이다.
   */
  staggerOpens: boolean;
  /** 거리를 재는 시간의 범위. 이 사이에서 씨앗을 고정한 난수로 고른다. */
  measureMinSeconds: number;
  measureMaxSeconds: number;
  /** 토리가 쓰러지면 이만큼(몸 사이 간격, m) 물러난다 */
  retreatGap: number;
  /** 난수 씨앗. 같은 입력이면 같은 결투가 나온다(PLAN 7.7). */
  seed: number;
  /** 돌진하다 벽에 부딪혀 굳은 동안 받는 피해 배율(PLAN 2.1의 첫 전투, 자리값 2) */
  stunDamage: number;
  /**
   * 거리를 벌리는 간격(m). 토리가 이보다 가까이 오면 공격하지 않고 뒤로 물러난다. 등 뒤가 벽이라 물러나지 못하면(몰림) 빈틈으로 보고
   * 받는 피해를 줄이지 않는다(PLAN 10절 묶음 하의 보스). 0이면 물러나지 않는다(첫 전투 상대).
   */
  keepAwayGap: number;
  /** 물러나는 속도(m/s). 토리의 걷는 속도(4m/s)보다 느려야 따라잡힌다. */
  backSpeed: number;
  /**
   * 벽에 몰린 채 이만큼(초) 지나면 토리를 뛰어넘어 반대쪽으로 빠져나온다. 0이면 빠져나오지 않는다(첫 전투 상대).
   * 몰린 동안 붙어서 공격만 눌러도 이기던 것을 막는다(2026-12-07 사용자 지적). 정리에 없는 움직임이라 [제안]이다(PLAN 7.9).
   */
  cornerSeconds: number;
  /** 뛰기 전에 웅크리며 깜빡이는 예고(초). 이 동안은 맞아도 경직되지 않는다. */
  leapWindupSeconds: number;
  /** 뛰어서 내려설 때까지의 시간(초). 정해 둔 곡선(가로는 고르게, 세로는 포물선)을 따라 옮긴다. 뛰는 동안은 맞지 않는다. */
  leapSeconds: number;
  /** 뛰는 곡선의 가장 높은 곳(m). 발밑이 토리의 머리 위를 지나게 둔다. */
  leapHeight: number;
  /** 토리 몸통 끝에서 이만큼(m) 너머에 내려선다. 반대쪽 벽이 더 가까우면 벽 앞에 내려선다. */
  leapGap: number;
}

/**
 * 공격의 종류. body는 몸으로 치는 공격(돌진, 베기)이라 몸 앞에 판정 범위가 생긴다. shot은 예고 뒤 덩굴을 곧게 쏘고(bossVine),
 * trap은 예고 동안 토리가 있던 자리의 땅에 표시를 띄운 뒤 거기에 덩굴 덫을 깐다(bossSnare). 보스의 1페이즈 공격이다(PLAN 2.1).
 */
export type AttackKind = 'body' | 'shot' | 'trap';

/**
 * 공격 하나. 거리는 상대의 몸 앞쪽 끝에서 토리 몸통 끝까지의 간격(m)이다.
 * 예고(windup) → 공격(active) → 빈틈(recover) 순서로 지나간다. 예고 시간이 0이면 데이터를 읽을 때 오류다.
 */
export interface AttackConfig {
  /** 간격이 이 범위 안일 때 쓴다 */
  minRange: number;
  maxRange: number;
  windupSeconds: number;
  /** 공격 동작의 시간. 돌진은 토리를 맞히거나 벽에 막히면 일찍 끝난다. */
  activeSeconds: number;
  /** 공격하는 동안 앞으로 나가는 속도(m/s) */
  lungeSpeed: number;
  /** 판정 범위. 몸 앞쪽 끝에서 앞으로 reach만큼, 발밑에서 hitBottom부터 hitTop까지(m) */
  reach: number;
  hitBottom: number;
  hitTop: number;
  damage: number;
  /** 맞은 토리가 밀려나는 속도(m/s). 능력표의 poise로 나눈다. */
  knockback: number;
  /** 맞은 토리가 떠오르는 속도(m/s) */
  lift: number;
  /** 공격 뒤 빈틈. B 방식 휘두르기가 맞는 시간(0.25초 안팎)의 두 배보다 길게 둔다(PLAN 7.7). */
  recoverSeconds: number;
  /** 맞히면 공격 동작을 바로 멈추는지. 돌진은 부딪히면 멈춘다. */
  stopOnHit: boolean;
  /**
   * 한 번 공격에 치는 횟수. 2 이상이면 공격 동작이 끝날 때마다 다시 예고(strikeWindupSeconds)하고 친다.
   * 첫 전투의 세 번 베기가 3이다(PLAN 2.1). 베기마다 예고가 보이게 둘째부터의 예고도 0이면 데이터를 읽을 때 오류다.
   */
  strikes: number;
  /** 둘째 타부터의 예고(초) */
  strikeWindupSeconds: number;
  /**
   * 토리를 맞히지 못한 채 벽(지형)에 부딪히면 굳는 시간(초). 0이면 굳지 않고 보통 빈틈으로 간다.
   * 첫 전투의 돌진이 이렇다(PLAN 2.1). 굳은 동안은 받는 피해에 stunDamage를 곱한다.
   */
  wallStunSeconds: number;
}

/** 보스가 쏘는 덩굴(PLAN 2.1의 보스전). 코드가 곧게 옮긴다. 꼬리 공격이 닿으면 끊어지고, 대시하는 동안에는 지나간다. */
export interface VineConfig {
  /** 날아가는 속도(m/s) */
  speed: number;
  /** 덩굴의 길이와 굵기(m) */
  length: number;
  thickness: number;
  /** 바닥에서 덩굴 가운데까지의 높이(m). 토리의 몸통 높이에 맞춰 두어 뛰면 넘는다. */
  height: number;
  /** 쏜 뒤 이 거리를 가면 사라진다(m) */
  range: number;
  damage: number;
  /** 맞으면 묶이는 시간(초). 묶인 동안은 꼬리 공격만 된다. */
  bindSeconds: number;
}

/** 보스가 까는 덩굴 덫(PLAN 2.1의 보스전). #2의 덫(hazard)처럼 밟으면 묶이고, 꼬리 공격을 누를 때마다 빨리 풀린다. 피해가 있다. */
export interface SnareConfig {
  /** 덫의 폭(m). 예고 동안 토리가 있던 자리를 가운데로 깐다. */
  width: number;
  /** 깔린 뒤 사라질 때까지(초). 그동안 밟으면 묶인다. */
  lifeSeconds: number;
  damage: number;
  /** 묶이는 시간(초) */
  bindSeconds: number;
}

/**
 * 보스전 2페이즈(PLAN 2.1의 #10, 7.9). 정리의 말은 "천장 덩굴을 타고 상단 발판을 오가며 바위 파편을 떨어뜨림, 플레이어는 대시 점프로
 * 상단 발판에 올라가서 덩굴 줄을 끊어 추락시키고 집중공격함"이다. 보스의 체력이 atHealth가 되면 정리의 대사를 하고 천장 덩굴을 타고 올라가
 * 위쪽 발판의 바깥 끝 옆에 매달린다. 매달린 동안은 피해를 받지 않고, 꼬리 공격이 닿으면 줄이 상한다. 줄이 끊기면 바닥에 떨어져 굳고,
 * 굳은 동안만 피해를 받는다. 굳음이 풀리면 토리에게서 먼 쪽 자리로 다시 올라간다. 움직임은 모두 정해 둔 곡선이다(CLAUDE.md 반드시 지킬 것 4번).
 * 넘어가는 체력, 발판의 자리와 높이, 줄이 버티는 횟수, 시간은 정리에 없어 모두 자리값이고 [제안]이다. 길이는 m, 높이는 결투장 바닥에서 잰다.
 */
export interface SecondPhaseConfig {
  /** 끄면 2페이즈 없이 1페이즈로 체력 0까지 싸운다 */
  enabled: boolean;
  /** 체력이 처음의 이 비율이 되면 2페이즈로 넘어간다. 1페이즈의 타는 체력을 이 밑으로 깎지 못한다. */
  atHealth: number;
  /** 넘어갈 때의 대사(DuelData.rally)가 없는 결투에서 올라가기 전에 서 있는 시간(초) */
  tauntSeconds: number;
  /**
   * 이 결투의 결투장 벽 높이(m). duel.wallHeight(4m)보다 낮으면 그 값을 쓴다. 위쪽 발판에서 대시 점프를 뛰면 몸통 가운데가 바닥에서
   * 4.76m까지 떠서 4m 벽을 넘어 결투장 밖에 내려섰다(2026-12-09 화면 없이 잼). 화면 위 끝(6.2m)보다 높게 둔다.
   * 2026-12-15에 대시 점프를 1.5m로 낮춘 뒤로는(10절 8단계) 3.85m까지 뜬다.
   */
  wallHeight: number;
  /** 결투장 끝(벽 가운데)에서 위쪽 발판의 바깥 끝까지. 이 사이가 줄이 끊긴 보스가 떨어지는 자리다. */
  platformInset: number;
  platformWidth: number;
  /**
   * 발판 윗면의 높이. 2026-12-14까지는 보통 점프(1.33m)로는 못 오르고 대시 점프(발이 2.4m까지 뜬다)로 오르는 높이였다. 2026-12-15에
   * 대시 점프를 1.5m로 낮춘 뒤로는(10절 8단계) 디딤판(stepHeight)을 거쳐 오른다. 매달린 보스의 높이(hangHeight)가 이 값에 묶여 있어 낮추지 않는다.
   */
  platformHeight: number;
  /**
   * 위쪽 발판으로 오르는 디딤판의 높이(m). 0이면 디딤판이 없다. 대시 점프를 낮추자 바닥에서 2.1m 위의 발판에 오르지 못하게 되어 더했다.
   * 발판의 반쯤 높이라 바닥에서 디딤판으로, 디딤판에서 발판으로 보통 점프로 오른다. 발판과 함께 나타나고, 발판처럼 아래에서 뚫고 오른다.
   */
  stepHeight: number;
  /** 디딤판의 폭(m). 발판의 안쪽 끝을 사이에 두고 3분의 2는 발판 밑에, 3분의 1은 결투장 가운데 쪽으로 나온다. */
  stepWidth: number;
  /** 발판의 바깥 끝에서 매달린 몸의 가운데까지 */
  hangGap: number;
  /**
   * 매달린 동안 발밑의 높이. 바닥에서 뛰어 친 꼬리가 닿지 않고, 발판 위에 선 토리의 1타는 닿는 높이로 둔다. 두 조건 사이의 틈이 좁다.
   * 1타는 꼬리가 다 내려온 뒤(그림의 5번 장)부터 판정이 켜져서 맨꼬리로는 선 자리에서 0.6m 위까지만 닿고, 바닥에서 뛰어 2타를 치면
   * 닿는 거리가 긴 무기는 2.4m까지 닿는다(2026-12-09 화면 없이 잼). 그래서 발판 윗면보다 0.5m 높게, 바닥에서는 2.6m로 둔다.
   * 길에 놓이지 않은 빠른 무기는 꼬리를 치켜드는 동안에도 판정이 켜져 있어 바닥에서 뛰어 쳐도 2.8m까지 닿는다.
   */
  hangHeight: number;
  /** 한쪽 자리에서 다른 쪽으로 옮겨 갈 때 발밑이 지나는 가장 높은 곳. 화면에 보이는 높이(6.2m)에서 키를 뺀 것보다 낮아야 한다. */
  rideHeight: number;
  /** 바닥에서 덩굴을 잡고 매달릴 자리까지 올라가는 시간(초). 이 동안은 맞지 않는다. */
  climbSeconds: number;
  /** 한쪽 자리에서 다른 쪽 자리로 옮겨 가는 시간(초). 이 동안은 맞지 않는다. */
  swingSeconds: number;
  /** 한 자리에서 떨어뜨리는 바위 조각의 수. 다 떨어뜨리면 다른 쪽으로 옮겨 간다. */
  dropsPerSide: number;
  /** 바위 조각 하나를 떨어뜨린 뒤 다음 예고까지 쉬는 시간(초) */
  dropWaitSeconds: number;
  /**
   * 줄이 버티는 꼬리 공격의 수. 덩굴을 끊는 무기(config/weapons.ts의 cutsVines)는 한 번에 끊는다. 0이면 덩굴을 끊는 무기로만 끊긴다
   * (정리의 "무기가 안 맞으면 #9로 회귀"를 그대로 따르는 값이다).
   */
  ropeHits: number;
  /** 줄이 끊겨 바닥에 떨어지는 시간(초) */
  fallSeconds: number;
  /** 떨어져 굳는 시간(초). 이 동안 피해를 다 받는다. */
  stunSeconds: number;
}

/** 2페이즈의 보스가 떨어뜨리는 바위 조각(PLAN 2.1의 #10). 예고 표시가 뜬 자리에 곧게 떨어진다. 코드가 옮기고 꼬리로 부수지 못한다. */
export interface RockConfig {
  /** 떨어질 자리에 표시가 뜬 뒤 떨어지기 시작할 때까지(초). 표시는 예고가 시작될 때 토리가 있던 자리에 뜬다. */
  warnSeconds: number;
  /** 떨어지기 시작하는 높이(m, 결투장 바닥에서). 화면 위 끝(6.2m) 바로 위다. */
  dropHeight: number;
  /** 떨어지는 가속(m/s²) */
  gravity: number;
  /** 판정 네모의 한 변(m) */
  size: number;
  damage: number;
  /** 맞은 토리가 밀려나는 속도와 떠오르는 속도(m/s). 능력표의 poise로 나눈다. */
  knockback: number;
  lift: number;
}

/** 설정에 들어가는 상대 묶음. 상대를 더하면 여기와 OPPONENTS에 함께 적는다. */
export interface OpponentGroups {
  foe1: FoeConfig;
  foe1Dash: AttackConfig;
  foe1Shove: AttackConfig;
  boss: FoeConfig;
  bossShot: AttackConfig;
  bossTrap: AttackConfig;
  bossVine: VineConfig;
  bossSnare: SnareConfig;
  boss2: SecondPhaseConfig;
  bossRock: RockConfig;
}

export type FoeGroup = 'foe1' | 'boss';
export type AttackGroup = 'foe1Dash' | 'foe1Shove' | 'bossShot' | 'bossTrap';

/** 공격 묶음마다의 종류 */
export const ATTACK_KINDS: Record<AttackGroup, AttackKind> = {
  foe1Dash: 'body',
  foe1Shove: 'body',
  bossShot: 'shot',
  bossTrap: 'trap',
};

/**
 * 결투 1 상대, 곧 첫 전투(#8)의 상대(PLAN 2.1). 덩치가 크고 방어구를 둘렀다. 돌진하고 세 번 벤다. 넉백을 덜 받는다.
 * 세 번 베기의 묶음 이름은 예전 밀치기의 이름(foe1Shove)을 그대로 쓴다. 공유 링크의 cfg가 깨지지 않게 하려는 것이다.
 */
export const OPPONENT_DEFAULTS: OpponentGroups = {
  foe1: {
    maxHealth: 100,
    width: 0.9, // 토리 몸통(길이 1m, 굵기 0.4m)보다 크다
    height: 1.6,
    mass: 12, // kg. 토리(약 4.2kg)가 밀어도 밀리지 않는다
    walkSpeed: 1.4,
    accel: 12,
    slideDecel: 4,
    knockbackTaken: 0.5,
    staggerSeconds: 0.35,
    staggerCooldownSeconds: 0.8,
    armor: true,
    windupBreakable: true,
    windupBreakCooldownSeconds: 2.5,
    // 공격 뒤의 빈틈과 벽에 부딪혀 굳은 동안이 아니면 피해를 0.3배만 받는다. 1이던 때는 피하지 않고 다가가 공격만 연타해도
    // 맨꼬리와 무기 넷 모두 6.9~12.9초에 이겼다(2026-12-07 측정, known-issues 83번). 돌진을 대시로 지나가 벽에 부딪히게 한 뒤 치는 것이 이기는 길이 된다. 자리값이다.
    guardDamage: 0.3,
    staggerOpens: false,
    measureMinSeconds: 0.5,
    measureMaxSeconds: 1.2,
    retreatGap: 3.5,
    seed: 1,
    stunDamage: 2, // 자리값. 벽에 부딪혀 굳은 동안 받는 피해 배율(PLAN 10절 묶음 파)
    keepAwayGap: 0, // 첫 전투 상대는 물러나지 않는다
    backSpeed: 0,
    cornerSeconds: 0, // 물러나지 않으므로 몰리지도 않는다. 뛰기 값은 쓰지 않는다
    leapWindupSeconds: 0.45,
    leapSeconds: 0.8,
    leapHeight: 2,
    leapGap: 4,
  },
  // 돌진(PLAN 2.1의 첫 전투). 예고 뒤 빠르게 곧장 달려 토리를 맞히거나 벽에 닿을 때까지 간다. 토리를 맞히지 못한 채 벽에 닿으면
  // 길게 굳는다. 곧장 달려드는 돌진은 물러나서는 피하기 어렵고, 대시로 상대를 지나가면(dash.passFoes) 상대가 토리 뒤의 벽까지 간다.
  // 뛰어 넘어도 된다. 값은 모두 자리값이다(묶음 파). 결투장 폭 14.4m를 1.6초 안에 건넌다.
  foe1Dash: {
    minRange: 2.5,
    maxRange: 9,
    windupSeconds: 0.6,
    activeSeconds: 2,
    lungeSpeed: 9,
    reach: 0.15,
    hitBottom: 0,
    hitTop: 1.6,
    damage: 25,
    knockback: 7,
    lift: 3,
    recoverSeconds: 1,
    stopOnHit: true,
    strikes: 1,
    strikeWindupSeconds: 0.6,
    wallStunSeconds: 1.5,
  },
  // 세 번 연달아 베기(PLAN 2.1의 첫 전투). 12월 6일 전에는 한 번 밀치기였다. 베기마다 예고(주황 깜빡임)가 다시 보인다.
  // 한 번 베고 다음 예고까지 0.45초라, 물러나거나 대시로 지나가 피할 수 있다. 값은 모두 자리값이다(묶음 파).
  foe1Shove: {
    minRange: 0,
    maxRange: 1.2,
    windupSeconds: 0.45,
    activeSeconds: 0.15,
    lungeSpeed: 2,
    reach: 0.7,
    hitBottom: 0.15,
    hitTop: 1.3,
    damage: 9,
    knockback: 3.5,
    lift: 1.5,
    recoverSeconds: 0.8,
    stopOnHit: false,
    strikes: 3,
    strikeWindupSeconds: 0.3,
    wallStunSeconds: 0,
  },
  // 보스(PLAN 2.1의 보스전 1페이즈, 10절 묶음 하). 멀리서 덩굴을 쏘고 토리 둘레에 덫을 깐다. 토리가 가까이 오면 물러나고,
  // 벽에 몰려 물러나지 못할 때만 피해를 다 받는다(guardDamage는 그 밖의 때). 몸으로 치는 공격은 없다. 값은 모두 자리값이다.
  // 예고와 공격은 맞아도 끊기지 않고(armor), 몰린 채 cornerSeconds가 지나면 토리를 뛰어넘어 빠져나온다(2026-12-07, PLAN 7.9).
  // 할로우 나이트의 보스가 칼에 맞을 때마다 움찔하지 않고, 멀리서 쏘는 보스가 붙어 오면 몸을 빼는 것을 본떴다.
  boss: {
    maxHealth: 100,
    width: 0.8,
    height: 1.7,
    mass: 10,
    walkSpeed: 1.6,
    accel: 14,
    slideDecel: 5,
    knockbackTaken: 0.6,
    staggerSeconds: 0.3,
    staggerCooldownSeconds: 0.8,
    armor: true, // 붙어서 공격만 눌러도 쏘기와 덫 깔기의 예고가 끊기지 않게 한다
    windupBreakable: false,
    windupBreakCooldownSeconds: 2.5,
    guardDamage: 0.25,
    staggerOpens: true, // 경직(0.3초)이 다시 때리는 간격(0.3초)과 같아 경직 중에 둘째 타가 들어가는 일이 거의 없다(묶음 하 세션이 잼)
    measureMinSeconds: 0.6,
    measureMaxSeconds: 1.2,
    retreatGap: 3.5,
    seed: 7,
    stunDamage: 1,
    keepAwayGap: 3.5,
    backSpeed: 2.6,
    cornerSeconds: 1.5,
    leapWindupSeconds: 0.45,
    leapSeconds: 0.8,
    leapHeight: 2, // 결투장 벽(4m) 아래다. 결투장 위에는 천장이 없다
    leapGap: 4, // 내려선 자리가 물러나는 간격(keepAwayGap)보다 멀어 곧바로 쏘기 시작한다
  },
  // 덩굴 쏘기. 예고(주황 깜빡임과 날아갈 줄의 표시) 뒤 덩굴 하나를 토리 쪽으로 곧게 쏜다. 공격 동작의 값은 쏘는 몸짓의 시간만 쓴다.
  bossShot: {
    minRange: 0,
    maxRange: 20,
    windupSeconds: 0.75,
    activeSeconds: 0.2,
    lungeSpeed: 0,
    reach: 0,
    hitBottom: 0,
    hitTop: 0,
    damage: 0,
    knockback: 0,
    lift: 0,
    recoverSeconds: 0.7,
    stopOnHit: false,
    strikes: 1,
    strikeWindupSeconds: 0.75,
    wallStunSeconds: 0,
  },
  // 덫 깔기. 예고 동안 토리가 있던 자리의 땅에 표시가 깜빡이고, 예고가 끝나면 거기에 덩굴 덫이 생긴다.
  bossTrap: {
    minRange: 0,
    maxRange: 20,
    windupSeconds: 1,
    activeSeconds: 0.2,
    lungeSpeed: 0,
    reach: 0,
    hitBottom: 0,
    hitTop: 0,
    damage: 0,
    knockback: 0,
    lift: 0,
    recoverSeconds: 0.9,
    stopOnHit: false,
    strikes: 1,
    strikeWindupSeconds: 1,
    wallStunSeconds: 0,
  },
  bossVine: {
    speed: 7,
    length: 1.1,
    thickness: 0.14,
    height: 0.4, // 토리의 몸통 가운데 높이쯤이다. 보통 점프로 넘는다
    range: 16,
    damage: 10,
    bindSeconds: 0.6,
  },
  bossSnare: {
    width: 1.8,
    lifeSeconds: 4,
    damage: 8,
    bindSeconds: 1.5,
  },
  // 2페이즈. 값은 모두 자리값이다. 결투장(폭 14m)의 양쪽에 발판이 하나씩 서고, 가운데 4.2m가 대시 점프를 뛰는 자리가 된다.
  // 천장의 상대를 떨어뜨려야 칠 수 있는 싸움(젤다의 전설 시간의 오카리나의 고마)과 천장에서 떨어지는 것을 자리 표시로 예고하는
  // 싸움(할로우 나이트의 노스크)을 본떴다(PLAN 7.9).
  boss2: {
    enabled: true,
    atHealth: 0.5,
    tauntSeconds: 0.8,
    wallHeight: 7,
    platformInset: 2.3,
    platformWidth: 2.6,
    platformHeight: 2.1,
    stepHeight: 1.05,
    stepWidth: 1.8,
    hangGap: 0.55,
    hangHeight: 2.6,
    rideHeight: 4.2, // 키 1.7m를 더하면 5.9m라 화면 위 끝(6.2m) 안이다
    climbSeconds: 1.2,
    swingSeconds: 1.4,
    dropsPerSide: 3,
    dropWaitSeconds: 0.9,
    ropeHits: 3,
    fallSeconds: 0.45,
    stunSeconds: 2.5,
  },
  bossRock: {
    warnSeconds: 0.7,
    dropHeight: 6.4,
    gravity: 25, // 바닥까지 0.72초, 발판까지 0.59초
    size: 0.6,
    damage: 12,
    knockback: 3,
    lift: 1.5,
  },
};

/** 상대 종류마다 설정에서 읽을 묶음. 공격 목록은 적은 순서대로 본다. */
export const OPPONENTS = {
  'opponent-1': { body: 'foe1', attacks: ['foe1Dash', 'foe1Shove'], second: null },
  boss: { body: 'boss', attacks: ['bossShot', 'bossTrap'], second: 'boss2' },
} as const satisfies Record<string, { body: FoeGroup; attacks: readonly AttackGroup[]; second: 'boss2' | null }>;

export type OpponentKind = keyof typeof OPPONENTS;

/** 읽어 낸 공격 하나. group은 설정의 묶음 이름이다. */
export interface Attack extends AttackConfig {
  group: AttackGroup;
  kind: AttackKind;
}

export interface OpponentData {
  body: FoeConfig;
  attacks: readonly Attack[];
  /** 2페이즈의 값. 2페이즈가 없는 상대(첫 전투 상대)는 null이다. */
  second: SecondPhaseConfig | null;
}

/**
 * 설정에서 상대 하나를 읽는다. 예고 시간이 0 이하인 공격이 있으면 오류다(PLAN 7.7).
 * 튜닝 패널은 예고 시간을 0으로 내리지 못하게 범위를 둔다.
 */
export function readOpponent(config: OpponentGroups, kind: OpponentKind): OpponentData {
  const { body, attacks, second } = OPPONENTS[kind];
  const read = attacks.map((group: AttackGroup) => ({ group, kind: ATTACK_KINDS[group], ...config[group] }));
  for (const attack of read) {
    if (!(attack.windupSeconds > 0)) throw new Error(`${kind}의 ${attack.group}: 예고 시간이 0이다. 예고 없는 공격은 만들지 않는다`);
    if (attack.strikes > 1 && !(attack.strikeWindupSeconds > 0)) {
      throw new Error(`${kind}의 ${attack.group}: 둘째 타부터의 예고 시간이 0이다. 베기마다 예고가 보여야 한다`);
    }
  }
  return { body: config[body], attacks: read, second: second ? config[second] : null };
}

const ATTACK_META: Record<keyof AttackConfig, ParamMeta> = {
  minRange: { label: '이 공격을 쓰는 거리 최소 (m)', min: 0, max: 25, step: 0.05 },
  maxRange: { label: '이 공격을 쓰는 거리 최대 (m)', min: 0, max: 25, step: 0.05 },
  windupSeconds: { label: '예고 시간 (초)', min: 0.1, max: 2, step: 0.01 },
  activeSeconds: { label: '공격 동작 시간 (초)', min: 0.02, max: 2, step: 0.01 },
  lungeSpeed: { label: '공격하며 나가는 속도 (m/s)', min: 0, max: 15, step: 0.1 },
  reach: { label: '맞는 범위 앞으로 (m)', min: 0, max: 2, step: 0.01 },
  hitBottom: { label: '맞는 범위 아래 끝 높이 (m)', min: 0, max: 3, step: 0.01 },
  hitTop: { label: '맞는 범위 위 끝 높이 (m)', min: 0, max: 3, step: 0.01 },
  damage: { label: '토리가 받는 피해', min: 0, max: 100, step: 1 },
  knockback: { label: '토리 밀려나는 속도 (m/s)', min: 0, max: 15, step: 0.1 },
  lift: { label: '토리 떠오르는 속도 (m/s)', min: 0, max: 10, step: 0.1 },
  recoverSeconds: { label: '공격 뒤 빈틈 (초)', min: 0, max: 3, step: 0.01 },
  stopOnHit: { label: '맞히면 공격 멈추기' },
  strikes: { label: '한 번에 치는 횟수', min: 1, max: 5, step: 1 },
  strikeWindupSeconds: { label: '둘째 타부터 예고 (초)', min: 0.1, max: 2, step: 0.01 },
  wallStunSeconds: { label: '벽에 부딪히면 굳는 시간 (초)', min: 0, max: 4, step: 0.05 },
};

const FOE_META: Record<keyof FoeConfig, ParamMeta> = {
  maxHealth: { label: '상대 체력', min: 1, max: 500, step: 1, rebuild: true },
  width: { label: '몸 폭 (m)', min: 0.3, max: 2, step: 0.05, rebuild: true },
  height: { label: '몸 키 (m)', min: 0.5, max: 3, step: 0.05, rebuild: true },
  mass: { label: '몸무게 (kg)', min: 1, max: 60, step: 0.5, rebuild: true },
  walkSpeed: { label: '걷는 속도 (m/s)', min: 0, max: 6, step: 0.1 },
  accel: { label: '가속 (m/s²)', min: 1, max: 60, step: 0.5 },
  slideDecel: { label: '밀려나다 멈추는 감속 (m/s²)', min: 0.5, max: 30, step: 0.5 },
  knockbackTaken: { label: '꼬리에 밀려나는 배율', min: 0, max: 2, step: 0.05 },
  staggerSeconds: { label: '맞고 경직되는 시간 (초)', min: 0, max: 2, step: 0.01 },
  staggerCooldownSeconds: { label: '다시 경직될 때까지 (초)', min: 0, max: 3, step: 0.05 },
  armor: { label: '예고와 공격 중 경직 안 됨' },
  windupBreakable: { label: '근접 강타 무기에 예고 끊김' },
  windupBreakCooldownSeconds: { label: '예고가 다시 끊길 때까지 (초)', min: 0, max: 10, step: 0.1 },
  guardDamage: { label: '빈틈이 아닐 때 피해 배율', min: 0, max: 1, step: 0.05 },
  staggerOpens: { label: '경직도 빈틈으로 보기' },
  measureMinSeconds: { label: '공격 전 거리 재는 시간 최소 (초)', min: 0, max: 3, step: 0.05 },
  measureMaxSeconds: { label: '공격 전 거리 재는 시간 최대 (초)', min: 0, max: 3, step: 0.05 },
  retreatGap: { label: '토리가 쓰러지면 물러날 간격 (m)', min: 0, max: 10, step: 0.1 },
  seed: { label: '움직임 난수 씨앗', min: 1, max: 9999, step: 1, rebuild: true },
  stunDamage: { label: '굳은 동안 받는 피해 배율', min: 1, max: 5, step: 0.1 },
  keepAwayGap: { label: '토리가 이보다 가까우면 물러남 (m)', min: 0, max: 10, step: 0.1 },
  backSpeed: { label: '물러나는 속도 (m/s)', min: 0, max: 6, step: 0.1 },
  cornerSeconds: { label: '벽에 몰리면 뛰어넘기까지 (초)', min: 0, max: 10, step: 0.1 },
  leapWindupSeconds: { label: '뛰어넘기 예고 (초)', min: 0.1, max: 2, step: 0.01 },
  leapSeconds: { label: '뛰어넘는 시간 (초)', min: 0.2, max: 2, step: 0.05 },
  leapHeight: { label: '뛰어넘는 높이 (m)', min: 0.5, max: 4, step: 0.1 },
  leapGap: { label: '토리 너머 내려설 간격 (m)', min: 0.5, max: 10, step: 0.1 },
};

const VINE_META: Record<keyof VineConfig, ParamMeta> = {
  speed: { label: '날아가는 속도 (m/s)', min: 1, max: 20, step: 0.1 },
  length: { label: '덩굴 길이 (m)', min: 0.2, max: 3, step: 0.05 },
  thickness: { label: '덩굴 굵기 (m)', min: 0.04, max: 0.5, step: 0.01 },
  height: { label: '바닥에서 높이 (m)', min: 0.1, max: 2, step: 0.05 },
  range: { label: '날아가는 거리 (m)', min: 2, max: 30, step: 0.5 },
  damage: { label: '토리가 받는 피해', min: 0, max: 100, step: 1 },
  bindSeconds: { label: '묶이는 시간 (초)', min: 0, max: 3, step: 0.05 },
};

const SNARE_META: Record<keyof SnareConfig, ParamMeta> = {
  width: { label: '덫 폭 (m)', min: 0.4, max: 5, step: 0.05 },
  lifeSeconds: { label: '덫이 남는 시간 (초)', min: 0.5, max: 15, step: 0.1 },
  damage: { label: '토리가 받는 피해', min: 0, max: 100, step: 1 },
  bindSeconds: { label: '묶이는 시간 (초)', min: 0.1, max: 6, step: 0.1 },
};

const SECOND_META: Record<keyof SecondPhaseConfig, ParamMeta> = {
  enabled: { label: '2페이즈 켜기' },
  atHealth: { label: '2페이즈로 넘어가는 체력 비율', min: 0.1, max: 0.9, step: 0.05 },
  tauntSeconds: { label: '대사 없을 때 서 있기 (초)', min: 0, max: 3, step: 0.05 },
  wallHeight: { label: '2페이즈 결투장 벽 높이 (m)', min: 4, max: 10, step: 0.1, rebuild: true },
  platformInset: { label: '벽에서 발판까지 (m)', min: 1, max: 5, step: 0.05, rebuild: true },
  platformWidth: { label: '발판 폭 (m)', min: 1, max: 4, step: 0.05, rebuild: true },
  platformHeight: { label: '발판 높이 (m)', min: 1, max: 3, step: 0.05, rebuild: true },
  stepHeight: { label: '디딤판 높이 (m)', min: 0, max: 2, step: 0.05, rebuild: true },
  stepWidth: { label: '디딤판 폭 (m)', min: 0.6, max: 3, step: 0.05, rebuild: true },
  hangGap: { label: '발판 끝에서 매달린 몸 (m)', min: 0.3, max: 1.5, step: 0.05 },
  hangHeight: { label: '매달린 발밑 높이 (m)', min: 1.5, max: 4, step: 0.05 },
  rideHeight: { label: '옮겨 갈 때 높이 (m)', min: 2, max: 4.5, step: 0.05 },
  climbSeconds: { label: '올라가는 시간 (초)', min: 0.3, max: 4, step: 0.05 },
  swingSeconds: { label: '옮겨 가는 시간 (초)', min: 0.3, max: 4, step: 0.05 },
  dropsPerSide: { label: '한 자리에서 떨어뜨리는 바위 수', min: 1, max: 10, step: 1 },
  dropWaitSeconds: { label: '바위 사이 쉬기 (초)', min: 0, max: 4, step: 0.05 },
  ropeHits: { label: '줄이 버티는 공격 수 (0은 무기만)', min: 0, max: 10, step: 1 },
  fallSeconds: { label: '떨어지는 시간 (초)', min: 0.1, max: 2, step: 0.05 },
  stunSeconds: { label: '떨어져 굳는 시간 (초)', min: 0.5, max: 6, step: 0.1 },
};

const ROCK_META: Record<keyof RockConfig, ParamMeta> = {
  warnSeconds: { label: '떨어지기 전 예고 (초)', min: 0.2, max: 2, step: 0.05 },
  dropHeight: { label: '떨어지는 높이 (m)', min: 3, max: 10, step: 0.1 },
  gravity: { label: '떨어지는 가속 (m/s²)', min: 5, max: 60, step: 1 },
  size: { label: '바위 조각 한 변 (m)', min: 0.2, max: 1.5, step: 0.05 },
  damage: { label: '토리가 받는 피해', min: 0, max: 100, step: 1 },
  knockback: { label: '토리 밀려나는 속도 (m/s)', min: 0, max: 15, step: 0.1 },
  lift: { label: '토리 떠오르는 속도 (m/s)', min: 0, max: 10, step: 0.1 },
};

const prefixed = (group: string, meta: Record<string, ParamMeta>): Record<string, ParamMeta> =>
  Object.fromEntries(Object.entries(meta).map(([key, value]) => [`${group}.${key}`, value]));

/** 튜닝 패널 항목. config/defaults.ts의 PARAM_META에 합친다. */
export const OPPONENT_META: Record<string, ParamMeta> = {
  ...prefixed('foe1', FOE_META),
  ...prefixed('foe1Dash', ATTACK_META),
  ...prefixed('foe1Shove', ATTACK_META),
  ...prefixed('boss', FOE_META),
  ...prefixed('bossShot', ATTACK_META),
  ...prefixed('bossTrap', ATTACK_META),
  ...prefixed('bossVine', VINE_META),
  ...prefixed('bossSnare', SNARE_META),
  ...prefixed('boss2', SECOND_META),
  ...prefixed('bossRock', ROCK_META),
};

/** 튜닝 패널의 묶음 이름. 상대는 번호로만 부른다(CLAUDE.md의 반드시 지킬 것 1번). */
export const OPPONENT_LABELS: Record<keyof OpponentGroups, string> = {
  foe1: '첫 전투 상대',
  foe1Dash: '첫 전투 상대: 돌진',
  foe1Shove: '첫 전투 상대: 세 번 베기',
  boss: '보스',
  bossShot: '보스: 덩굴 쏘기',
  bossTrap: '보스: 덫 깔기',
  bossVine: '보스: 날아가는 덩굴',
  bossSnare: '보스: 까는 덫',
  boss2: '보스: 2페이즈',
  bossRock: '보스: 바위 조각',
};
