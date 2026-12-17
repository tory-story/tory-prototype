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
  /**
   * 하얗게 드러난 빈틈(공격 뒤, 벽에 굳음, 무너져 굳음, 떨어져 굳음)이 풀리는 타수. 1이면 한 번 맞고 움찔한 뒤 다시 싸운다. 0이면 시간이 다 될 때까지 열려 있다.
   * 열려 있던 때는 첫 전투에서 돌진을 한 번 피하고 독니로 두 번 물면 상대의 체력이 60% 넘게 깎였다(2026-12-17 개발 담당 결정).
   */
  openingHits: number;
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
  /** 물러나는 속도(m/s). 토리의 걷는 속도(3.6m/s)보다 느려야 따라잡힌다. */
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
  /**
   * 같은 공격을 이어 쓰는 최대 횟수. 2면 같은 공격을 세 번 잇지 않는다. 0이면 제한하지 않는다(보스).
   * 할로우 나이트의 호넷처럼 거리에 맞는 공격 가운데 무게(AttackConfig.weight)로 고르고, 방금 쓴 공격은 무게를 반으로 줄인다(2026-12-15).
   */
  maxRepeat: number;
  /**
   * 토리를 맞힌 공격 뒤의 쉬는 틈도 빈틈으로 볼지. 끄면 맞으면서 붙어 연타하는 토리는 쉬는 틈에도 guardDamage배만 넣는다.
   * 빈틈은 공격을 피해서 얻는 것이다(known-issues 83번). 2026-12-15에 첫 전투 상대를 다시 짜며 더했다.
   */
  hitOpens: boolean;
  /** 공격할 때를 재는 동안 토리 쪽으로 다가오는 빠르기(m/s). 0이면 그 자리에 서서 잰다(첫 전투 상대). 간격이 prowlGap보다 좁으면 다가오지 않는다 */
  prowlSpeed: number;
  prowlGap: number;
  /** 뒤로 뛴 뒤 거리를 재지 않고 곧바로 다음 공격을 고른다. 첫 전투 상대는 2페이즈(foe1Rage.hopChains)에서만 그렇다 */
  hopChains: boolean;
  /**
   * 몸 뒤로 뻗은 꼬리에서 토리의 공격이 맞는 길이와 높이(m). 네 발로 선 긴 몸(첫 전투 상대)은 등 뒤에서 치면 그림의 꼬리부터 닿는데,
   * 판정이 몸통에만 있으면 꼬리를 친 것이 헛손질이 된다. 토리는 꼬리를 그냥 지나간다. 길이가 0이면 없다(보스).
   */
  tailLength: number;
  tailTop: number;
  /** CLOSE_ATTACKS의 공격을 등을 돌려 꼬리로 치는지. 끄면 토리를 보며 앞으로 친다 */
  tailSwipe: boolean;
  /** 토리가 몸 가운데에서 이 안(m)에 있으면 돌아서지 않는다. 긴 몸 속을 지나가는 토리를 보느라 좌우로 떨지 않게 한다. 0이면 늘 토리를 본다(보스) */
  turnGap: number;
  /**
   * 대시로 지나간 토리가 대시가 끝난 뒤에도 몸 안에 남아 있을 때, 공격에 맞지 않는 시간(초). 몸이 길면 그 안에 서서 맞지 않고 칠 수 있어 끝을 둔다.
   * 0이면 빠져나올 때까지 맞지 않는다(보스).
   */
  slipSeconds: number;
}

/**
 * 맞는 자리가 몸 가운데부터인 공격. 첫 전투 상대는 몸이 1.8m라, 몸 앞 끝부터 치면 대시로 파고들어 몸 안에 선 토리가 한 번도 맞지 않는다.
 * FoeConfig.tailSwipe를 켜면 이 공격을 등을 돌려 꼬리로 친다(분홍 L). 지금 나오는 보라 도마뱀은 토리를 보며 입으로 에너지파를 쏘므로 꺼 둔다
 */
export const CLOSE_ATTACKS: readonly AttackGroup[] = ['foe1Shove'];

/** 토리의 눈이 가려진 동안 새로 시작하지 않는 공격(cling.blindNoDash, sim/caterpillars.ts). 앞이 안 보이는데 가장 빠른 공격이 오면 피할 수가 없다 */
export const BLIND_SKIPS: readonly AttackGroup[] = ['foe1Dash'];

/**
 * 공격의 종류. body는 몸으로 치는 공격(돌진, 베기)이라 몸 앞에 판정 범위가 생긴다. shot은 예고 뒤 덩굴을 곧게 쏘고(bossVine),
 * trap은 예고 동안 토리가 있던 자리의 땅에 표시를 띄운 뒤 거기에 덩굴 덫을 깐다(bossSnare). 보스의 1페이즈 공격이다(PLAN 2.1).
 */
/**
 * 공격의 종류. body는 몸으로 치고(돌진, 베기), shot과 trap은 덩굴을 쏘거나 덫을 깔고, slam은 뛰어올라 내려찍으며 땅을 타는 충격파를 보내고,
 * hop은 치지 않고 뒤로 뛰어 거리를 벌린다(2026-12-15, 첫 전투 상대).
 */
/**
 * spin은 제자리에서 몸을 돌려 꼬리로 양옆을 낮게 쓴다(2026-12-16, 보스). 뛰어넘어야 한다.
 */
export type AttackKind = 'body' | 'shot' | 'trap' | 'slam' | 'hop' | 'spin';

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
  /** 거리에 맞는 공격 가운데 이 공격을 고르는 무게. 0이면 쓰지 않는다. 모든 공격의 무게가 같으면 고르게 고른다. */
  weight: number;
}

/**
 * 뛰는 공격(내려찍기, 뒤로 뛰기)의 곡선. 정해 둔 곡선을 따라 옮기고 물리로 던지지 않는다(CLAUDE.md 반드시 지킬 것 4번).
 * 내려찍기는 가장 높은 곳에서 잠깐 머문 뒤 빠르게 떨어져, 떨어지는 것이 보이고 나서 땅이 울린다(할로우 나이트의 거짓 기사).
 */
export interface LeapFields {
  /** 뛰는 곡선의 가장 높은 곳(발밑이 바닥에서 몇 m 위인지) */
  leapHeight: number;
  /** 뛰어서 내려설 때까지의 시간(초) */
  leapSeconds: number;
  /** 가로로 가는 가장 먼 거리(m). 내려찍기는 예고가 시작될 때 토리가 있던 자리로 가되 이보다 멀리 가지 않고, 뒤로 뛰기는 이만큼 물러난다 */
  leapDistance: number;
  /** 시간 가운데 올라가는 몫. 나머지 동안 떨어진다. 0.5보다 크면 천천히 올라 빠르게 떨어진다 */
  riseShare: number;
}

export type LeapAttackConfig = AttackConfig & LeapFields;

/** 내려찍은 자리에서 양쪽으로 땅을 타고 가는 충격파(첫 전투 상대의 내려찍기). 점프로 넘는다. 대시로는 지나가지 못한다. */
export interface WaveConfig {
  speed: number;
  /** 충격파의 높이(m). 바닥에서 이 높이까지가 맞는 자리다 */
  height: number;
  /** 충격파의 가로 폭(m) */
  width: number;
  /** 가는 거리(m). 결투장 벽에 닿아도 사라진다 */
  range: number;
  damage: number;
  knockback: number;
  lift: number;
}

/**
 * 체력이 절반 아래로 내려간 뒤의 2페이즈(첫 전투 상대, 2026-12-15). 보스처럼 다른 싸움으로 바뀌지 않고, 같은 공격이 빨라지고 이어 붙는다.
 * 할로우 나이트의 호넷과 거짓 기사가 체력이 줄면 쉬는 틈이 줄고 동작을 잇는 것을 본떴다. 값은 모두 자리값이다.
 */
export interface RageConfig {
  enabled: boolean;
  /** 넘어가는 체력 비율 */
  atHealth: number;
  /** 넘어갈 때 서서 포효하는 시간(초). 이 동안 맞아도 경직되지 않는다 */
  roarSeconds: number;
  /** 예고 시간에 곱하는 배율 */
  windupScale: number;
  /** 걷기, 돌진, 뛰는 빠르기에 곱하는 배율 */
  speedScale: number;
  /** 공격 사이에 거리를 재는 시간에 곱하는 배율 */
  measureScale: number;
  /** 토리가 받는 피해에 곱하는 배율. 처음 보는 공격이 이어지는 때라, 앞의 공격보다 아프게 해서 몰라서 진 것을 알고 다시 하게 한다(새 계획 6.5) */
  damageScale: number;
  /** 돌진이 벽에 닿으면 돌아서 다시 돌진하는 횟수. 마지막 돌진이 벽에 닿아야 굳는다 */
  chargeReturns: number;
  /** 내려찍은 뒤 쉬지 않고 한 번 더 뛰어 내려찍는 횟수 */
  slamRepeats: number;
  /** 뒤로 뛴 뒤 거리를 재지 않고 곧바로 다음 공격을 고른다 */
  hopChains: boolean;
}

/** 보스전 결투장의 장치가 언제 움직이는지(sim/arenaDevices.ts) */
export interface StageConfig {
  enabled: boolean;
  /** 보스의 체력이 이 비율 밑으로 내려가면 기계가 깨어난다. 첫 공격 몇 번은 장치 없이 익히게 한다 */
  fromHealth: number;
  /** 기계가 처음 깨어나는 모습을 보여 주는 시간(초). 카메라가 기계를 비추고 등이 하나씩 켜진다. 0이면 보여 주지 않는다 */
  wakeSeconds: number;
  /** 싸움의 부분(바닥, 매달림, 끝)이 넘어간 뒤 첫 장치까지의 시간과, 장치가 끝난 뒤 다음 장치까지의 시간(초) */
  firstSeconds: number;
  restSeconds: number;
  /** 싸움의 끝 부분에서 쉬는 시간에 곱하는 배율 */
  lastRestScale: number;
}

/** 기계의 등이 바닥을 훑고, 빛이 지나간 길을 따라 가시가 차례로 솟는다. 뛰어넘거나 대시로 지나간다 */
export interface BeamConfig {
  /** 등이 켜지고 가시가 솟기 시작할 때까지의 시간(초) */
  chargeSeconds: number;
  /** 빛이 가시보다 앞서가는 시간(초). 빛이 지나가고 이만큼 뒤에 그 자리에서 가시가 솟는다 */
  leadSeconds: number;
  /** 싸움의 끝 부분에서 둘째 가시 줄이 첫째를 뒤따르는 시간(초). 점프 한 번(0.85초)보다 길어야 두 번 뛰어 넘는다 */
  pairSeconds: number;
  /** 빛과 가시가 나아가는 빠르기(m/s)와 닿으면 다치는 자리의 폭과 높이(m) */
  speed: number;
  width: number;
  height: number;
  damage: number;
  knockback: number;
  lift: number;
}

/** 바닥에서 솟는 가시. 결투장 바닥을 zones개로 나눈 구역 가운데 토리가 선 곳에서 솟는다 */
export interface BedConfig {
  zones: number;
  warnSeconds: number;
  riseSeconds: number;
  upSeconds: number;
  sinkSeconds: number;
  height: number;
  damage: number;
  lift: number;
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
  /** 연사(bossVolley)의 둘째 발 높이(m). 서 있는 토리의 머리 위를 지나 땅에 붙어 있으면 맞지 않고, 뛰면 맞는다. */
  highHeight: number;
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
  /**
   * 매달리는 부분이 끝나는 체력의 비율(2026-12-16). 여기까지 깎인 보스는 다시 오르지 않고 바닥에서 포효한 뒤 끝까지 싸운다(bossRage).
   * 매달린 동안에는 체력을 이 밑으로 깎지 못한다. 0이면 예전처럼 매달린 부분에서 끝난다.
   */
  returnHealth: number;
  /**
   * 이 횟수만큼 떨어지면 체력이 덜 깎였어도 매달리는 부분을 끝낸다. 0이면 체력으로만 끝난다. 두세 번 떨어뜨려야 하던 때는 같은 바위 조각과
   * 같은 줄이 되풀이되어 지루했다(2026-12-16 개발 담당)
   */
  maxFalls: number;
  /** 넘어갈 때의 대사(DuelData.rally)가 없는 결투에서 올라가기 전에 서 있는 시간(초) */
  tauntSeconds: number;
  /**
   * 이 결투의 결투장 벽 높이(m). duel.wallHeight(4m)보다 낮으면 그 값을 쓴다. 위쪽 발판에서 대시 점프를 뛰면 몸통 가운데가 바닥에서
   * 4.76m까지 떠서 4m 벽을 넘어 결투장 밖에 내려섰다(2026-12-09 화면 없이 잼). 화면 위 끝(6.2m)보다 높게 둔다.
   * 2026-12-15에 대시 점프가 보통 점프 높이(1.33m)가 된 뒤로는 3.7m까지 뜬다.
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
   * 1타는 꼬리가 다 내려온 뒤(그림의 5번 장)부터 판정이 켜져서 맨꼬리로는 선 자리에서 0.6m 위까지만 닿고, 바닥에서 뛰어 2타(2026-12-15에 뺐다)를 치면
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
  /**
   * 토리가 보스가 매달린 쪽 발판(또는 그 밑이나 디딤판)에 와 있으면 다 떨어뜨려도 옮겨 가지 않고 그 자리에서 계속 떨어뜨린다.
   * 끄면 예전처럼 늘 옮겨 가서, 토리가 발판에 오를 때쯤 보스가 건너편으로 가 버려 2페이즈의 대부분이 쫓아다니는 시간이었다
   * (2026-12-15 측정, 정해 둔 입력으로 매달리기 일곱 번 가운데 줄을 끊은 것이 셋). 자리값이다.
   */
  stayWhileNear: boolean;
  /** 바위 조각 하나를 떨어뜨린 뒤 다음 예고까지 쉬는 시간(초) */
  dropWaitSeconds: number;
  /**
   * 줄이 버티는 꼬리 공격의 수. 덩굴을 끊는 무기(config/weapons.ts의 cutsVines)는 한 번에 절반을 끊는다. 0이면 덩굴을 끊는 무기로만 끊긴다
   * (정리의 "무기가 안 맞으면 #9로 회귀"를 그대로 따르는 값이다).
   */
  ropeHits: number;
  /** 줄이 끊겨 바닥에 떨어지는 시간(초) */
  fallSeconds: number;
  /** 떨어져 굳는 시간(초). 이 동안 피해를 다 받는다. */
  stunSeconds: number;
  /**
   * 한 번 떨어진 동안(굳기부터 다음에 줄이 끊길 때까지) 깎이는 체력의 상한. 최대 체력의 비율이고, 닿으면 굳기를 일찍 끝내고 다시 오른다.
   * 0이면 상한이 없다. 할로우 나이트의 보스가 쓰러진 동안 일정한 피해를 받으면 일찍 일어나는 것을 본떴다. 무기마다 굳은 보스에게
   * 넣는 피해가 크게 달라(숨은 무기는 한 번에 2페이즈를 끝냈고 근접 강타 무기는 네 번 넘게 떨어뜨려야 했다, 2026-12-15 측정)
   * 2페이즈의 길이를 떨어뜨린 횟수로 맞춘다. 자리값이다.
   */
  fallDamage: number;
}

/** 2페이즈의 보스가 떨어뜨리는 바위 조각(PLAN 2.1의 #10). 예고 표시가 뜬 자리에 곧게 떨어진다. 코드가 옮기고 꼬리로 부수지 못한다. */
export interface RockConfig {
  /** 떨어질 자리에 표시가 뜬 뒤 떨어지기 시작할 때까지(초). 표시는 예고가 시작될 때 토리가 있던 자리에 뜬다. */
  warnSeconds: number;
  /** 떨어지기 시작하는 높이(m, 결투장 바닥에서). 보스전의 고정 시야(view/arenaCamera.ts)의 위 끝(9.2m) 바로 위다. */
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

/**
 * 보스전의 무기 상성(2026-12-15 개발 담당의 "선택해서 가져간 보람이 있게", 허브의 방향). 길목이 가르친 말을 보스전에서 다시 쓴다.
 * 갈색 가시덤불은 불, 분홍 꽃망울 줄기는 독니, 하늘색 매듭 밧줄은 표창이 끊는다. 보스의 패턴 셋에 이 셋을 하나씩 짝지었다.
 * 덫 깔기(bossTrap)는 갈색 가시덤불로 몸을 감싸고 버티는 패턴이 되어 불에 타면 무너진다. 덩굴 연사(bossVolley)는 분홍 꽃망울 줄기를
 * 피워 쏘며 체력을 채우는 패턴이 되어 독니에 물리면 시들어 끊긴다. 2페이즈의 매달리기는 하늘색 매듭 밧줄이고 표창으로 끊으면 더 크게 다친다.
 * 맞는 무기로 치면 그 패턴이 큰 틈(굳기)이 되고, 다른 무기로 치면 그 패턴 동안 피해가 guard배로 줄어 피하며 넘기게 된다.
 * 덩굴 쏘기(bossShot)는 짝이 없어 어느 무기로든 그 뒤의 빈틈을 친다. 록맨의 약점 무기, 컵헤드의 보스마다 무기 고르기,
 * 몬스터 헌터의 속성 약점을 본떴다. 값은 모두 자리값이다.
 */
export interface MatchConfig {
  /** 끄면 상성 없이 예전처럼 싸운다(덫 깔기와 덩굴 연사가 보통 공격이고, 매듭 밧줄도 보통 줄이다) */
  enabled: boolean;
  /** 짝이 있는 패턴(예고, 공격, 빈틈) 동안 맞지 않는 무기로 준 피해에 곱한다 */
  guard: number;
  /**
   * 맞는 무기로 이만큼 쳐야 패턴이 무너진다. 무너질 때마다 breakHitsGrow만큼 늘어 breakHitsMax까지 간다(몬스터 헌터의 경직치처럼 같은 수가
   * 되풀이될수록 덜 통한다). 친 횟수는 무너질 때까지 쌓이지만, 토리가 맞으면 0으로 돌아간다. 2026-12-15까지는 한 번에 무너져, 예고하는 보스를
   * 한 대 치고 굳은 동안 때리기를 되풀이하면 맞으면서도 이겼다(2026-12-16 개발 담당의 지적).
   */
  breakHits: number;
  breakHitsGrow: number;
  breakHitsMax: number;
  /** 맞는 무기에 무너져 굳는 시간(초). 이 동안 피해를 다 받는다(굳은 보스와 같다) */
  breakSeconds: number;
  /** 무너지는 순간 깎이는 체력(최대 체력의 비율). 1페이즈의 바닥(boss2.atHealth) 밑으로는 깎지 않는다 */
  breakDamage: number;
  /**
   * 한 번 무너진 동안 깎이는 체력의 상한(최대 체력의 비율, 무너지는 순간의 것을 넣어). 닿으면 일찍 일어난다. 0이면 상한이 없다.
   * 2페이즈의 떨어지기(boss2.fallDamage)와 같다. 독니는 굳은 보스에게 넣는 피해가 커서 상한 없이는 한 번에 1페이즈를 끝냈다(2026-12-15 측정)
   */
  breakCap: number;
  /** 가시덤불 갑옷에 닿으면 토리가 받는 피해 */
  thornDamage: number;
  /** 가시덤불 갑옷이 몸 둘레로 뻗은 거리(m). 이 안에 토리의 몸통이나 머리가 들어오면 찔린다 */
  thornReach: number;
  /** 표창으로 매듭 밧줄을 끊어 떨어졌을 때 한 번에 깎이는 체력 상한. 다른 무기로 줄을 상하게 해 떨어지면 boss2.fallDamage다 */
  starFallDamage: number;
  /** 표창으로 끊어 떨어졌을 때 굳는 시간(초). 다른 무기면 boss2.stunSeconds다 */
  starStunSeconds: number;
}

/** 설정에 들어가는 상대 묶음. 상대를 더하면 여기와 OPPONENTS에 함께 적는다. */
export interface OpponentGroups {
  foe1: FoeConfig;
  foe1Dash: AttackConfig;
  foe1Shove: AttackConfig;
  foe1Slam: LeapAttackConfig;
  foe1Hop: LeapAttackConfig;
  foe1Wave: WaveConfig;
  foe1Rage: RageConfig;
  boss: FoeConfig;
  bossClaw: AttackConfig;
  bossSpin: AttackConfig;
  bossPounce: LeapAttackConfig;
  bossHop: LeapAttackConfig;
  bossWave: WaveConfig;
  bossRage: RageConfig;
  bossStage: StageConfig;
  bossBeam: BeamConfig;
  bossBed: BedConfig;
  bossShot: AttackConfig;
  bossTrap: AttackConfig;
  bossVolley: AttackConfig;
  bossVine: VineConfig;
  bossSnare: SnareConfig;
  boss2: SecondPhaseConfig;
  bossRock: RockConfig;
  bossMatch: MatchConfig;
}

export type FoeGroup = 'foe1' | 'boss';
export type AttackGroup =
  | 'foe1Dash'
  | 'foe1Shove'
  | 'foe1Slam'
  | 'foe1Hop'
  | 'bossClaw'
  | 'bossSpin'
  | 'bossPounce'
  | 'bossHop'
  | 'bossShot'
  | 'bossTrap'
  | 'bossVolley';

/** 공격 묶음마다의 종류 */
export const ATTACK_KINDS: Record<AttackGroup, AttackKind> = {
  foe1Dash: 'body',
  foe1Shove: 'body',
  foe1Slam: 'slam',
  foe1Hop: 'hop',
  bossClaw: 'body',
  bossSpin: 'spin',
  bossPounce: 'slam',
  bossHop: 'hop',
  bossShot: 'shot',
  bossTrap: 'trap',
  bossVolley: 'shot',
};

/**
 * 결투 1 상대, 곧 첫 전투(#8)의 상대(PLAN 2.1). 덩치가 크고 방어구를 둘렀다. 돌진하고 세 번 벤다. 넉백을 덜 받는다.
 * 세 번 베기의 묶음 이름은 예전 밀치기의 이름(foe1Shove)을 그대로 쓴다. 공유 링크의 cfg가 깨지지 않게 하려는 것이다.
 */
export const OPPONENT_DEFAULTS: OpponentGroups = {
  // 첫 전투 상대(#8의 번호 2). 2026-12-15에 돌진과 세 번 베기 둘만 되풀이해 지루하다는 지적을 받고 다시 짰다. 덩치 큰 몸으로 결투장 폭을 쓰며
  // 거리에 따라 네 동작을 섞는다. 멀면 돌진(대시로 지나간다)과 내려찍기(충격파를 뛰어넘는다), 붙으면 세 번 베기(물러선다)와 뒤로 뛰기다.
  // 동작마다 대응이 달라서 외운 한 가지로는 이기지 못한다. 체력을 늘리는 대신 동작과 2페이즈(foe1Rage)를 늘렸다. 값은 모두 자리값이다.
  foe1: {
    // 체력과 아래 공격들의 피해는 한 판의 회귀 횟수로 맞춘 자리값이다(2026-12-15 저녁, 새 계획 6.5). 회귀 없이 끝나는 판이 열에 하나를 넘지 않고
    // 가장 많은 사람이 두 번쯤 회귀하는 것을 목표로, 체력을 85에서, 피해를 돌진 22, 베기 9, 내려찍기 18, 충격파 12에서 올렸다.
    // 여기서 지면 처음부터 다시 해야 하므로 보스보다 쉽게 둔다. 사람처럼 늦고 틀리는 플레이어가 처음에 이기는 비율은 npm run balance로 잰다
    maxHealth: 140,
    // 2026-12-16에 네모에서 연출 담당의 분홍 도마뱀 그림(assets/foe1)으로 바꾸며 다시 쟀다. 그림은 키에 맞춰 커지므로, 키를 1.6m 그대로 두면 코끝에서
    // 꼬리 끝까지 3.5m가 된다. 조금 줄여 달라는 사용자의 말대로 1.4m(몸길이 3m, 토리의 두 배)로 하고, 폭은 코끝에서 뒷다리까지다. 예전 네모는 0.9 x 1.6
    // 같은 날 오후부터 나오는 보라 도마뱀(assets/midboss)은 앞뒤로 1m씩, 높이 1~1.3m라 폭과 키는 그대로 맞는다
    width: 1.8,
    height: 1.4,
    mass: 12, // kg. 토리(약 4.2kg)가 밀어도 밀리지 않는다
    walkSpeed: 1.6,
    accel: 12,
    slideDecel: 4,
    knockbackTaken: 0.5,
    staggerSeconds: 0.35,
    staggerCooldownSeconds: 0.8,
    armor: true,
    windupBreakable: true,
    windupBreakCooldownSeconds: 2.5,
    // 공격 뒤의 빈틈과 벽에 부딪혀 굳은 동안이 아니면 피해를 0.3배만 받는다. 1이던 때는 피하지 않고 다가가 공격만 연타해도
    // 맨꼬리와 무기 넷 모두 6.9~12.9초에 이겼다(2026-12-07 측정, known-issues 83번). 자리값이다.
    guardDamage: 0.3,
    staggerOpens: false,
    openingHits: 1,
    measureMinSeconds: 0.4,
    measureMaxSeconds: 0.9,
    retreatGap: 3.5,
    seed: 1,
    stunDamage: 1.5, // 자리값. 벽에 부딪혀 굳은 동안 받는 피해 배율. 2이던 때는 돌진 한 번을 피하면 체력이 거의 절반 깎였다
    keepAwayGap: 0, // 거리를 벌리는 것은 뒤로 뛰기(foe1Hop)가 한다
    backSpeed: 0,
    cornerSeconds: 0, // 물러나지 않으므로 몰리지도 않는다. 뛰어넘기 값은 쓰지 않는다
    leapWindupSeconds: 0.45,
    leapSeconds: 0.8,
    leapHeight: 2,
    leapGap: 4,
    maxRepeat: 2,
    hitOpens: false,
    prowlSpeed: 0,
    prowlGap: 0,
    hopChains: false,
    // 2026-12-16 오후에 그림이 보라 도마뱀으로 바뀌어 다시 쟀다. 서 있는 그림의 꼬리는 몸 가운데에서 1.32m 뒤까지, 높이 1.3m까지 말려 올라간다.
    // 움직이는 그림의 꼬리는 1m 뒤까지라 거의 몸의 폭 안에 든다. 분홍 L의 값은 길이 0.9, 높이 0.8이다(꼬리가 낮고 길다)
    tailLength: 0.35,
    tailTop: 1.3,
    tailSwipe: false,
    turnGap: 0.4,
    slipSeconds: 0.3, // 대시 하나(2.1m)로 몸을 다 지나지 못하면 0.2초쯤 더 걸어 나온다
  },
  // 아래 세 공격의 빈틈은 2026-12-16에 1, 0.9, 1.1초(벽에 굳기 1.5초)에서 늘렸다. 애벌레가 들어온 뒤 칠 시간이 모자라다는 개발 담당의 말에 따랐다.
  // 돌진. 예고(몸을 뒤로 젖히며 주황 깜빡임) 뒤 빠르게 곧장 달려 토리를 맞히거나 벽에 닿을 때까지 간다. 토리를 맞히지 못한 채 벽에 닿으면
  // 길게 굳는다. 대시로 상대를 지나가면(dash.passFoes) 상대가 토리 뒤의 벽까지 간다. 결투장 폭 14.4m를 1.6초 안에 건넌다.
  foe1Dash: {
    minRange: 3,
    maxRange: 12,
    windupSeconds: 0.6,
    activeSeconds: 2,
    lungeSpeed: 9,
    reach: 0.15,
    hitBottom: 0,
    hitTop: 1.4,
    damage: 36,
    knockback: 7,
    lift: 3,
    recoverSeconds: 1.3,
    stopOnHit: true,
    strikes: 1,
    strikeWindupSeconds: 0.35, // 2페이즈에서 벽에 닿고 돌아서 다시 달리기 전의 예고
    wallStunSeconds: 2,
    weight: 2,
  },
  // 세 번 연달아 베기. 베기마다 예고(주황 깜빡임)가 다시 보인다. 닿는 거리(0.7m) 밖으로 물러서면 셋 다 빗나가고, 그 뒤의 빈틈에 친다.
  foe1Shove: {
    minRange: 0,
    maxRange: 1.1,
    // 사람이 예고를 알아보고 움직이기까지는 0.35~0.5초가 걸린다. 첫 예고가 0.45초, 이어 베는 예고가 0.3초일 때는 보고 물러서도 늦어서, 실력과
    // 상관없이 한 싸움에 두세 번씩 베였다(2026-12-15 저녁에 잼, 새 계획 6.5). 보고 물러설 수 있게 늘리고 그만큼 피해를 올렸다
    windupSeconds: 0.6,
    activeSeconds: 0.15,
    lungeSpeed: 2,
    reach: 0.7,
    hitBottom: 0.15,
    hitTop: 1.3,
    damage: 14,
    knockback: 3.5,
    lift: 1.5,
    recoverSeconds: 1.2,
    stopOnHit: false,
    strikes: 3,
    strikeWindupSeconds: 0.4,
    wallStunSeconds: 0,
    weight: 3,
  },
  // 뛰어 내려찍기(2026-12-15). 깊이 웅크리며 깜빡이는 동안 토리가 있던 자리의 땅에 표시가 뜨고, 그 자리로 높이 뛰어 내려찍는다.
  // 내려선 자리에서 양쪽으로 충격파(foe1Wave)가 땅을 타고 간다. 표시에서 비키고 충격파를 뛰어넘은 뒤, 내려찍고 일어나는 빈틈에 친다.
  foe1Slam: {
    minRange: 1.5,
    maxRange: 8,
    windupSeconds: 0.6,
    activeSeconds: 0.8, // 뛰는 시간(leapSeconds)을 쓰고 이 값은 읽지 않는다
    lungeSpeed: 0,
    reach: -0.3, // 몸이 길어진 만큼 주둥이 끝과 뒷다리를 빼고, 앞발이 떨어지는 1.2m만 맞는 자리로 둔다(예전 네모는 1.1m)
    hitBottom: 0,
    hitTop: 1.4,
    damage: 34,
    knockback: 6,
    lift: 3,
    recoverSeconds: 1.4,
    stopOnHit: false,
    strikes: 1,
    strikeWindupSeconds: 0.35, // 2페이즈에서 이어 뛰기 전의 예고
    wallStunSeconds: 0,
    weight: 2,
    leapHeight: 2.4,
    leapSeconds: 0.8,
    leapDistance: 6,
    riseShare: 0.65,
  },
  // 뒤로 뛰기(2026-12-15). 토리가 붙어 있으면 짧게 웅크렸다가 뒤로 뛰어 거리를 벌린다. 치지 않으므로 주황으로 깜빡이지 않는다.
  // 붙어서 연타만 하는 토리를 떼어 내고, 내려선 거리에서 돌진이나 내려찍기를 고르게 된다. 등 뒤가 벽이면 토리를 뛰어넘어 반대편에 내려선다
  // (보스가 몰렸을 때와 같다). 그래서 붙은 거리에서는 늘 세 번 베기와 뒤로 뛰기 둘이 남아 같은 공격을 세 번 잇지 않는다.
  foe1Hop: {
    minRange: 0,
    maxRange: 1.6,
    windupSeconds: 0.25,
    activeSeconds: 0.5, // 뛰는 시간(leapSeconds)을 쓰고 이 값은 읽지 않는다
    lungeSpeed: 0,
    reach: 0,
    hitBottom: 0,
    hitTop: 0,
    damage: 0,
    knockback: 0,
    lift: 0,
    recoverSeconds: 0.15,
    stopOnHit: false,
    strikes: 1,
    strikeWindupSeconds: 0.25,
    wallStunSeconds: 0,
    weight: 1.5,
    leapHeight: 1.1,
    leapSeconds: 0.5,
    leapDistance: 4.5,
    riseShare: 0.5,
  },
  foe1Wave: {
    speed: 7,
    height: 0.5, // 서 있는 토리의 몸통에 닿고 보통 점프(1.3m)로 넘는다
    width: 0.5,
    range: 15,
    damage: 20,
    knockback: 4,
    lift: 4,
    // 대시로는 지나가지 못한다. 대시로 지나가는 돌진과 대응을 나누려는 것이다
  },
  foe1Rage: {
    enabled: true,
    atHealth: 0.5,
    roarSeconds: 0.9,
    windupScale: 0.75,
    speedScale: 1.2,
    measureScale: 0.6,
    damageScale: 1.6,
    chargeReturns: 1,
    slamRepeats: 1,
    hopChains: true,
  },
  // 보스(새 계획 8.1과 8.2의 #10). 토리와의 거리로 공격을 고른다. 붙어 있으면 할퀴고 꼬리를 휘두르거나 뒤로 뛰고, 멀면 덩굴을 쏘거나 뛰어
  // 덮치고, 덫은 어디서나 깐다. 공격 뒤의 빈틈과 굳은 동안에만 피해를 다 받는다(guardDamage는 그 밖의 때). 값은 모두 자리값이다.
  // 예고와 공격은 맞아도 끊기지 않는다(armor). 할로우 나이트의 보스가 칼에 맞을 때마다 움찔하지 않는 것을 본떴다.
  boss: {
    // 체력, 공격 사이의 쉬는 시간, 덩굴과 덫과 가시와 바위 조각의 피해도 한 판의 회귀 횟수로 맞춘 자리값이다(2026-12-15 저녁, 새 계획 6.5).
    // 체력 100에 피해가 8~12이던 때는 사람처럼 늦고 틀리는 플레이어가 게임을 거의 하지 않는 사람까지 모두 첫 판에 이겼다. 1페이즈가 9~18초에 끝나
    // 세 패턴을 한 번씩밖에 보지 못했다. 실수하지 않는 플레이어는 어느 무기 하나만 남아도 맞지 않고 이긴다
    // 2026-12-16에 공격을 일곱으로 늘리고 결투장의 장치와 끝 부분을 더한 뒤 다시 맞췄다. 공격 하나의 피해를 줄이는 대신 자주 맞을 일을 만들고,
    // 공격 뒤의 빈틈(recoverSeconds)을 늘려 피한 사람이 되갚을 틈을 준다. 처음 올린 값(체력 520, 피해 22~44)으로는 실수하지 않는 플레이어도
    // 2분을 넘겼고 보통 사람은 한 판도 이기지 못했다. 이 값으로는 맞기만 하며 휘두르는 사람은 이기지 못하고, 이긴 판이 90초 안팎이다.
    // 게임 전체를 150판씩 재면 회귀 없이 끝나는 판이 9%, 평균 회귀가 2.21번이다. 300이면 11%와 2.08번으로 차이가 작다(새 계획 6.5)
    // 2026-12-16에 340에서 300으로 내렸다. 매달리는 부분의 길이는 boss2.maxFalls가 정한다
    maxHealth: 300,
    width: 0.8,
    // 2026-12-17 연출 담당: 머리 높이까지로 줄였다(1.7에서). 그림의 키는 view/naruArt.ts의 NARU_ART_HEIGHT가 따로 정한다
    height: 1.45,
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
    openingHits: 1,
    measureMinSeconds: 0.35,
    measureMaxSeconds: 0.7,
    retreatGap: 3.5,
    seed: 7,
    stunDamage: 1,
    // 2026-12-15까지는 3.5m 안에 들어오면 치지 않고 물러나기만 하고, 벽에 몰리면 빈틈이었다. 붙어서 때리는 토리를 칠 수단이 없어 맞으면서도 이겼다.
    // 이제 물러나는 대신 가까이에서 쓰는 공격(할퀴기, 꼬리 휩쓸기)을 하고, 뒤로 뛰어(bossHop) 거리를 벌린다
    keepAwayGap: 0,
    backSpeed: 2.6,
    cornerSeconds: 1.5,
    leapWindupSeconds: 0.45,
    leapSeconds: 0.8,
    leapHeight: 2, // 결투장 벽(4m) 아래다. 결투장 위에는 천장이 없다
    leapGap: 4, // 내려선 자리가 물러나는 간격(keepAwayGap)보다 멀어 곧바로 쏘기 시작한다
    maxRepeat: 2, // 쏘기, 덫, 연사를 섞되 같은 것을 세 번 잇지 않는다(2026-12-15)
    hitOpens: false, // 토리를 맞힌 공격 뒤에는 빈틈이 없다. 빈틈은 피해서 얻는다(2026-12-16, known-issues 83번)
    prowlSpeed: 1.3,
    prowlGap: 1.2,
    hopChains: true, // 물러난 자리에서 곧바로 멀리서 쓰는 공격을 한다
    // 2026-12-17 연출 담당: 몸 뒤로 꼬리 가운데까지 맞게 했다(0에서). 그림의 꼬리는 몸 가운데에서 약 1.5m 뒤까지 낮게 뻗는다
    tailLength: 0.65,
    tailTop: 0.75, // 2026-12-17 연출 담당: 꼬리가 몸 옆에서 바닥 위 0.7m쯤까지 오른다
    tailSwipe: false,
    turnGap: 0,
    slipSeconds: 0,
  },
  // 가까이에서 쓰는 공격 둘(2026-12-16 개발 담당의 "근접 패턴이랑 원거리 패턴 구분해서 넣고"). 할로우 나이트의 보스처럼 토리와의 거리로
  // 쓸 공격을 고른다. 값은 모두 자리값이다.
  // 할퀴기. 짧게 파고들며 세 번 할퀸다. 대시로 지나가 등 뒤를 잡거나 물러나 피한다. 셋째는 조금 늦게 와서, 미리 대시한 토리를 잡는다
  bossClaw: {
    minRange: 0,
    maxRange: 1.3,
    windupSeconds: 0.5,
    activeSeconds: 0.14,
    lungeSpeed: 5.5,
    reach: 0.8,
    hitBottom: 0,
    hitTop: 1.35,
    damage: 10,
    knockback: 4,
    lift: 1.5,
    recoverSeconds: 1.2,
    stopOnHit: false,
    strikes: 3,
    strikeWindupSeconds: 0.36,
    wallStunSeconds: 0,
    weight: 3,
  },
  // 꼬리 휩쓸기. 몸을 한 바퀴 돌려 양옆을 낮게 쓴다. 등 뒤에 붙어 있어도 맞고, 뛰어넘으면 피한다. 굳었다 일어날 때 토리가 붙어 있으면 곧바로 이것을 쓴다
  bossSpin: {
    minRange: 0,
    maxRange: 1.5,
    windupSeconds: 0.55,
    activeSeconds: 0.34,
    lungeSpeed: 0,
    reach: 1.5,
    hitBottom: 0,
    hitTop: 0.5,
    damage: 12,
    knockback: 6,
    lift: 2.5,
    recoverSeconds: 1.2,
    stopOnHit: false,
    strikes: 1,
    strikeWindupSeconds: 0.55,
    wallStunSeconds: 0,
    weight: 2,
  },
  // 뛰어 덮치기. 토리가 있던 자리로 뛰어 내려찍고, 거기서 땅을 타고 가시가 양쪽으로 솟으며 번진다(bossWave). 자리를 비킨 뒤 번지는 가시를 뛰어넘는다
  bossPounce: {
    minRange: 1.8,
    maxRange: 20,
    windupSeconds: 0.6,
    activeSeconds: 0.8, // 뛰는 시간(leapSeconds)을 쓰고 이 값은 읽지 않는다
    lungeSpeed: 0,
    reach: 0.1,
    hitBottom: 0,
    hitTop: 1.6,
    damage: 16,
    knockback: 5,
    lift: 3,
    recoverSeconds: 1.5,
    stopOnHit: false,
    strikes: 1,
    strikeWindupSeconds: 0.45,
    wallStunSeconds: 0,
    weight: 1.8,
    leapHeight: 2.6,
    leapSeconds: 0.8,
    leapDistance: 9,
    riseShare: 0.6,
  },
  // 뒤로 뛰기. 치지 않고 물러나 멀리서 쓰는 공격으로 잇는다. 등 뒤가 벽이면 토리를 뛰어넘는다
  bossHop: {
    minRange: 0,
    maxRange: 1.6,
    windupSeconds: 0.22,
    activeSeconds: 0.5, // 뛰는 시간(leapSeconds)을 쓰고 이 값은 읽지 않는다
    lungeSpeed: 0,
    reach: 0,
    hitBottom: 0,
    hitTop: 0,
    damage: 0,
    knockback: 0,
    lift: 0,
    recoverSeconds: 0.1,
    stopOnHit: false,
    strikes: 1,
    strikeWindupSeconds: 0.22,
    wallStunSeconds: 0,
    weight: 1.6,
    leapHeight: 1.2,
    leapSeconds: 0.5,
    leapDistance: 4.8,
    riseShare: 0.5,
  },
  // 싸움의 끝 부분(매달림이 끝난 뒤). 예고와 쉬는 시간이 짧아지고 덮치기를 두 번 잇는다. 체력이 아니라 매달림이 끝날 때 들어선다(atHealth 0)
  bossRage: {
    enabled: true,
    atHealth: 0,
    roarSeconds: 1.4,
    windupScale: 0.85,
    speedScale: 1.12,
    measureScale: 0.7,
    damageScale: 1,
    chargeReturns: 0,
    slamRepeats: 1,
    hopChains: true,
  },
  // 결투장의 장치. 값은 모두 자리값이다
  bossStage: {
    enabled: true,
    fromHealth: 0.9,
    wakeSeconds: 2.6,
    firstSeconds: 2.5,
    restSeconds: 7,
    lastRestScale: 0.65,
  },
  bossBeam: {
    chargeSeconds: 1.5,
    leadSeconds: 0.75,
    pairSeconds: 1.05,
    speed: 5.5,
    width: 0.8,
    height: 0.6,
    damage: 12,
    knockback: 3,
    lift: 3.5,
  },
  bossBed: {
    zones: 3,
    warnSeconds: 1.1,
    riseSeconds: 0.1,
    upSeconds: 0.75,
    sinkSeconds: 0.3,
    height: 0.95,
    damage: 12,
    lift: 5,
  },
  // 덮친 자리에서 땅을 타고 번지는 가시. 첫 전투 상대의 충격파보다 느리고 짧게 간다
  bossWave: {
    speed: 5.5,
    height: 0.55,
    width: 0.6,
    range: 4.5,
    damage: 10,
    knockback: 4,
    lift: 4,
  },
  // 덩굴 쏘기. 예고(주황 깜빡임과 날아갈 줄의 표시) 뒤 덩굴 하나를 토리 쪽으로 곧게 쏜다. 공격 동작의 값은 쏘는 몸짓의 시간만 쓴다.
  bossShot: {
    minRange: 2.2,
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
    recoverSeconds: 1.1,
    stopOnHit: false,
    strikes: 1,
    strikeWindupSeconds: 0.75,
    wallStunSeconds: 0,
    weight: 1.4, // 짝이 없는 패턴이라 어느 무기로든 빈틈을 친다
  },
  // 덩굴 연사(2026-12-15). 낮게, 높게, 낮게 세 발을 쏜다. 발마다 예고의 점선이 그 높이에 뜬다. 낮은 덩굴은 뛰어넘거나 끊고,
  // 높은 덩굴은 땅에 붙어 머리 위로 지나보낸다. 셋을 다 대시로 지나가기에는 대시의 쉬는 틈이 모자라, 높이를 읽어야 한다.
  // 덩굴 쏘기와 덫 깔기만 번갈아 쓰던 1페이즈가 단조롭다는 지적을 받고 더했다. 값은 모두 자리값이다.
  // 무기 상성(bossMatch)이 켜져 있으면 예고부터 빈틈까지 몸 둘레와 덩굴이 독니의 분홍으로 빛난다(view/weaponArt.ts의 matchColor).
  // 독니로 물면 연사가 끊기고 굳는다. 다른 무기는 피해가 bossMatch.guard배다.
  bossVolley: {
    minRange: 2.2,
    maxRange: 20,
    windupSeconds: 0.95,
    activeSeconds: 0.2,
    lungeSpeed: 0,
    reach: 0,
    hitBottom: 0,
    hitTop: 0,
    damage: 0,
    knockback: 0,
    lift: 0,
    recoverSeconds: 1.4,
    stopOnHit: false,
    strikes: 3,
    // 뛰고, 서 있고, 다시 뛰는 박자가 손에 잡히게 0.6초로 벌렸다(2026-12-15). 0.45초에서는 첫 발을 늦게 뛰어넘으면 내려서기 전에 높은 둘째 발이 왔다.
    // 봇 120명씩 재면 처음 이기는 비율은 그대로이고(서툰 21에서 22%, 보통 50에서 53%) 두 번째에 이기는 비율이 올랐다(37에서 50%, 58에서 71%)
    strikeWindupSeconds: 0.6,
    wallStunSeconds: 0,
    weight: 1.6,
  },
  // 덫 깔기. 예고 동안 토리가 있던 자리의 땅에 표시가 깜빡이고, 예고가 끝나면 거기에 덩굴 덫이 생긴다.
  // 무기 상성(bossMatch)이 켜져 있으면 예고 동안 갈색 가시덤불이 몸을 감싸고, 공격 동작(activeSeconds) 동안 가시덤불 갑옷을 두르고 버틴다.
  // 불로 태우면 무너져 굳고, 다른 무기는 피해가 bossMatch.guard배다. 2026-12-15 전에는 0.2초였다. 상성을 끄면 갑옷 없이 서 있기만 한다.
  bossTrap: {
    minRange: 0,
    maxRange: 20,
    windupSeconds: 1,
    activeSeconds: 2,
    lungeSpeed: 0,
    reach: 0,
    hitBottom: 0,
    hitTop: 0,
    damage: 0,
    knockback: 0,
    lift: 0,
    recoverSeconds: 1.3,
    stopOnHit: false,
    strikes: 1,
    strikeWindupSeconds: 1,
    wallStunSeconds: 0,
    weight: 1.6,
  },
  bossVine: {
    speed: 7,
    length: 1.1,
    thickness: 0.14,
    height: 0.4, // 토리의 몸통 가운데 높이쯤이다. 보통 점프로 넘는다
    // 연사(bossVolley)의 둘째 발. 서 있는 토리의 머리 위(0.55m)를 지나고, 뛰면 맞는다
    highHeight: 1,
    range: 16,
    damage: 14, // 공격이 셋에서 일곱으로 늘고 싸움이 길어져, 한 번에 덜 아픈 대신 맞을 일이 많아졌다(2026-12-16)
    bindSeconds: 0.6,
  },
  bossSnare: {
    width: 1.8,
    lifeSeconds: 4,
    damage: 12,
    bindSeconds: 1.5,
  },
  // 2페이즈. 값은 모두 자리값이다. 결투장(폭 14m)의 양쪽에 발판이 하나씩 서고, 가운데 4.2m는 비어 있다.
  // 천장의 상대를 떨어뜨려야 칠 수 있는 싸움(젤다의 전설 시간의 오카리나의 고마)과 천장에서 떨어지는 것을 자리 표시로 예고하는
  // 싸움(할로우 나이트의 노스크)을 본떴다(PLAN 7.9).
  boss2: {
    enabled: true,
    // 싸움을 셋으로 나눈다. 바닥(100~75%), 매달림(75%에서 45~36%까지), 다시 바닥(끝까지)이다(2026-12-16)
    atHealth: 0.75,
    // 매달린 부분은 세 번 떨어지면 끝난다(2026-12-16 개발 담당). 한 번은 너무 짧았다. 세 번을 채우려면 한 번에 깎이는 상한(fallDamage와
    // bossMatch.starFallDamage)의 세 배가 atHealth와 returnHealth의 차이를 넘지 않아야 한다. 상한이 0.2와 0.3일 때 횟수만 3으로 올리면
    // 이긴 105판 가운데 85판이 한두 번 만에 끝났다
    returnHealth: 0.35,
    maxFalls: 3,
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
    stayWhileNear: true,
    // 예고(0.7초)와 떨어지는 시간(0.59초)을 더한 것보다 조금 길게 돌아와, 비킨 뒤 줄을 칠 틈이 남는다. 0.6~0.7초로 줄이면 불 하나만 가진 토리는
    // 실수가 없어도 줄을 칠 틈이 없어 졌다(2026-12-15에 잼)
    dropWaitSeconds: 0.8,
    ropeHits: 4,
    fallSeconds: 0.45,
    stunSeconds: 3, // 2026-12-15 무기 상성을 넣으며 2.5에서 올렸다. 불 하나만 가진 토리가 줄을 상하게 해 네 번 떨어뜨리다 세 판에 한 판 졌다
    fallDamage: 0.1, // 최대 체력의 비율이다. 표창으로 끊으면 bossMatch.starFallDamage다
  },
  bossMatch: {
    enabled: true,
    guard: 0.1,
    breakHits: 2,
    breakHitsGrow: 1,
    breakHitsMax: 4,
    breakSeconds: 2.2,
    breakDamage: 0.04,
    breakCap: 0.14,
    thornDamage: 12,
    thornReach: 0.35,
    starFallDamage: 0.13, // 세 번을 더해도 매달린 부분(75~35%)을 넘지 않는다. 표창은 줄을 절반씩 끊고 조금 더 깎는다
    starStunSeconds: 3.5,
  },
  bossRock: {
    warnSeconds: 0.7,
    // 2026-12-17에 보스전의 시야를 결투장 전체로 고정하며 6.4에서 올렸다. 그대로 두면 조각이 화면 가운데에서 생긴다. 바닥에 닿는 때는 그대로다
    dropHeight: 9.8,
    gravity: 39, // 바닥까지 0.72초, 발판까지 0.64초
    size: 0.6,
    damage: 18,
    knockback: 3,
    lift: 1.5,
  },
};

/** 상대 종류마다 설정에서 읽을 묶음. 공격 목록은 적은 순서대로 본다. */
export const OPPONENTS = {
  'opponent-1': { body: 'foe1', attacks: ['foe1Dash', 'foe1Shove', 'foe1Slam', 'foe1Hop'], second: null, rage: 'foe1Rage', wave: 'foe1Wave' },
  boss: {
    body: 'boss',
    attacks: ['bossClaw', 'bossSpin', 'bossHop', 'bossPounce', 'bossShot', 'bossTrap', 'bossVolley'],
    second: 'boss2',
    rage: 'bossRage',
    wave: 'bossWave',
  },
} as const satisfies Record<
  string,
  { body: FoeGroup; attacks: readonly AttackGroup[]; second: 'boss2' | null; rage: 'foe1Rage' | 'bossRage' | null; wave: 'foe1Wave' | 'bossWave' }
>;

export type OpponentKind = keyof typeof OPPONENTS;

/** 읽어 낸 공격 하나. group은 설정의 묶음 이름이다. */
export interface Attack extends AttackConfig, Partial<LeapFields> {
  group: AttackGroup;
  kind: AttackKind;
}

export interface OpponentData {
  body: FoeConfig;
  attacks: readonly Attack[];
  /** 2페이즈의 값. 2페이즈가 없는 상대(첫 전투 상대)는 null이다. */
  second: SecondPhaseConfig | null;
  /** 빨라지는 2페이즈의 값(첫 전투 상대). 없는 상대는 null이다. */
  rage: RageConfig | null;
  /** 내려찍은 자리에서 땅을 타고 번지는 것의 값 */
  wave: WaveConfig;
}

/**
 * 설정에서 상대 하나를 읽는다. 예고 시간이 0 이하인 공격이 있으면 오류다(PLAN 7.7).
 * 튜닝 패널은 예고 시간을 0으로 내리지 못하게 범위를 둔다.
 */
export function readOpponent(config: OpponentGroups, kind: OpponentKind): OpponentData {
  const { body, attacks, second, rage, wave } = OPPONENTS[kind];
  const read = attacks.map((group: AttackGroup) => ({ group, kind: ATTACK_KINDS[group], ...config[group] }));
  for (const attack of read) {
    if (!(attack.windupSeconds > 0)) throw new Error(`${kind}의 ${attack.group}: 예고 시간이 0이다. 예고 없는 공격은 만들지 않는다`);
    if (attack.strikes > 1 && !(attack.strikeWindupSeconds > 0)) {
      throw new Error(`${kind}의 ${attack.group}: 둘째 타부터의 예고 시간이 0이다. 베기마다 예고가 보여야 한다`);
    }
  }
  return { body: config[body], attacks: read, second: second ? config[second] : null, rage: rage ? config[rage] : null, wave: config[wave] };
}

const ATTACK_META: Record<keyof AttackConfig, ParamMeta> = {
  minRange: { label: '이 공격을 쓰는 거리 최소 (m)', min: 0, max: 25, step: 0.05 },
  maxRange: { label: '이 공격을 쓰는 거리 최대 (m)', min: 0, max: 25, step: 0.05 },
  windupSeconds: { label: '예고 시간 (초)', min: 0.1, max: 2, step: 0.01 },
  activeSeconds: { label: '공격 동작 시간 (초)', min: 0.02, max: 3, step: 0.01 },
  lungeSpeed: { label: '공격하며 나가는 속도 (m/s)', min: 0, max: 15, step: 0.1 },
  reach: { label: '맞는 범위 앞으로 (m)', min: -0.8, max: 2, step: 0.01 },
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
  weight: { label: '이 공격을 고르는 무게', min: 0, max: 10, step: 0.1 },
};

const LEAP_META: Record<keyof LeapAttackConfig, ParamMeta> = {
  ...ATTACK_META,
  leapHeight: { label: '뛰는 높이 (m)', min: 0.3, max: 5, step: 0.05 },
  leapSeconds: { label: '뛰어 내려설 때까지 (초)', min: 0.2, max: 2, step: 0.05 },
  leapDistance: { label: '가로로 가는 가장 먼 거리 (m)', min: 0.5, max: 14, step: 0.1 },
  riseShare: { label: '오르는 시간의 몫 (나머지는 떨어짐)', min: 0.2, max: 0.9, step: 0.05 },
};

const WAVE_META: Record<keyof WaveConfig, ParamMeta> = {
  speed: { label: '땅을 타고 가는 속도 (m/s)', min: 1, max: 20, step: 0.1 },
  height: { label: '충격파 높이 (m)', min: 0.1, max: 1.5, step: 0.05 },
  width: { label: '충격파 폭 (m)', min: 0.1, max: 2, step: 0.05 },
  range: { label: '가는 거리 (m)', min: 1, max: 30, step: 0.5 },
  damage: { label: '토리가 받는 피해', min: 0, max: 100, step: 1 },
  knockback: { label: '토리 밀려나는 속도 (m/s)', min: 0, max: 15, step: 0.1 },
  lift: { label: '토리 떠오르는 속도 (m/s)', min: 0, max: 10, step: 0.1 },
};

const RAGE_META: Record<keyof RageConfig, ParamMeta> = {
  enabled: { label: '2페이즈 켜기' },
  atHealth: { label: '2페이즈로 넘어가는 체력 비율', min: 0, max: 0.9, step: 0.05 },
  roarSeconds: { label: '넘어갈 때 포효하는 시간 (초)', min: 0, max: 3, step: 0.05 },
  windupScale: { label: '예고 시간 배율', min: 0.3, max: 1.5, step: 0.05 },
  speedScale: { label: '빠르기 배율 (걷기, 돌진, 뛰기)', min: 0.5, max: 2, step: 0.05 },
  measureScale: { label: '공격 사이 쉬는 시간 배율', min: 0, max: 2, step: 0.05 },
  damageScale: { label: '피해 배율', min: 0.5, max: 3, step: 0.05 },
  chargeReturns: { label: '돌진이 돌아서 다시 오는 횟수', min: 0, max: 3, step: 1 },
  slamRepeats: { label: '이어 내려찍는 횟수', min: 0, max: 3, step: 1 },
  hopChains: { label: '뒤로 뛴 뒤 곧바로 공격' },
};

const STAGE_META: Record<keyof StageConfig, ParamMeta> = {
  enabled: { label: '결투장 장치 켜기' },
  fromHealth: { label: '장치가 깨어나는 보스 체력 비율', min: 0, max: 1, step: 0.05 },
  wakeSeconds: { label: '기계가 깨어나는 장면 (초)', min: 0, max: 8, step: 0.1 },
  firstSeconds: { label: '부분이 넘어간 뒤 첫 장치까지 (초)', min: 0, max: 15, step: 0.1 },
  restSeconds: { label: '다음 장치까지 쉬는 시간 (초)', min: 0, max: 30, step: 0.1 },
  lastRestScale: { label: '끝 부분의 쉬는 시간 배율', min: 0.1, max: 2, step: 0.05 },
};

const BEAM_META: Record<keyof BeamConfig, ParamMeta> = {
  chargeSeconds: { label: '등이 켜지고 솟기까지 (초)', min: 0.2, max: 4, step: 0.05 },
  leadSeconds: { label: '빛이 앞서가는 시간 (초)', min: 0, max: 3, step: 0.05 },
  pairSeconds: { label: '끝 부분에서 둘째 줄까지 (초)', min: 0, max: 4, step: 0.05 },
  speed: { label: '빛과 가시가 가는 속도 (m/s)', min: 1, max: 15, step: 0.1 },
  width: { label: '닿는 자리의 폭 (m)', min: 0.2, max: 3, step: 0.05 },
  height: { label: '닿는 자리의 높이 (m)', min: 0.1, max: 3, step: 0.05 },
  damage: { label: '피해', min: 0, max: 100, step: 1 },
  knockback: { label: '밀려나는 속도 (m/s)', min: 0, max: 15, step: 0.1 },
  lift: { label: '떠오르는 속도 (m/s)', min: 0, max: 10, step: 0.1 },
};

const BED_META: Record<keyof BedConfig, ParamMeta> = {
  zones: { label: '바닥을 나누는 구역의 수', min: 1, max: 8, step: 1 },
  warnSeconds: { label: '솟기 전 예고 (초)', min: 0.1, max: 4, step: 0.05 },
  riseSeconds: { label: '솟는 시간 (초)', min: 0.02, max: 1, step: 0.01 },
  upSeconds: { label: '솟아 있는 시간 (초)', min: 0.05, max: 5, step: 0.05 },
  sinkSeconds: { label: '들어가는 시간 (초)', min: 0.02, max: 2, step: 0.02 },
  height: { label: '가시의 높이 (m)', min: 0.1, max: 3, step: 0.05 },
  damage: { label: '피해', min: 0, max: 100, step: 1 },
  lift: { label: '떠오르는 속도 (m/s)', min: 0, max: 10, step: 0.1 },
};

const FOE_META: Record<keyof FoeConfig, ParamMeta> = {
  maxHealth: { label: '상대 체력', min: 1, max: 1500, step: 1, rebuild: true },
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
  openingHits: { label: '약점 노출이 풀리는 타수 (0은 끝까지)', min: 0, max: 6, step: 1 },
  measureMinSeconds: { label: '공격 전 거리 재는 시간 최소 (초)', min: 0, max: 3, step: 0.05 },
  measureMaxSeconds: { label: '공격 전 거리 재는 시간 최대 (초)', min: 0, max: 3, step: 0.05 },
  retreatGap: { label: '토리가 쓰러지면 물러날 간격 (m)', min: 0, max: 10, step: 0.1 },
  seed: { label: '움직임 난수 씨앗', min: 1, max: 9999, step: 1, rebuild: true },
  maxRepeat: { label: '같은 공격 연속 최대 (0은 무제한)', min: 0, max: 5, step: 1 },
  hitOpens: { label: '토리를 맞힌 공격 뒤에도 빈틈' },
  prowlSpeed: { label: '거리 재며 다가오는 속도 (m/s)', min: 0, max: 5, step: 0.1 },
  prowlGap: { label: '이보다 가까우면 다가오지 않음 (m)', min: 0, max: 6, step: 0.1 },
  hopChains: { label: '뒤로 뛴 뒤 곧바로 공격' },
  tailLength: { label: '맞는 꼬리의 길이 (m)', min: 0, max: 2, step: 0.05 },
  tailTop: { label: '맞는 꼬리의 높이 (m)', min: 0, max: 2, step: 0.05 },
  tailSwipe: { label: '베기를 등 돌려 꼬리로 (분홍)' },
  turnGap: { label: '몸 가운데의 토리를 안 쫓는 거리 (m)', min: 0, max: 1, step: 0.05 },
  slipSeconds: { label: '대시 뒤 몸 안에서 안 맞는 시간 (초)', min: 0, max: 2, step: 0.05 },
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
  highHeight: { label: '연사의 높은 덩굴 (m)', min: 0.3, max: 2.5, step: 0.05 },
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
  returnHealth: { label: '바닥으로 내려오는 체력 비율', min: 0, max: 0.9, step: 0.05 },
  maxFalls: { label: '끝나기까지 떨어지는 횟수 (0이면 끔)', min: 0, max: 5, step: 1 },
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
  stayWhileNear: { label: '토리가 오면 옮겨 가지 않기' },
  dropWaitSeconds: { label: '바위 사이 쉬기 (초)', min: 0, max: 4, step: 0.05 },
  ropeHits: { label: '줄이 버티는 공격 수 (0은 무기만)', min: 0, max: 10, step: 1 },
  fallSeconds: { label: '떨어지는 시간 (초)', min: 0.1, max: 2, step: 0.05 },
  stunSeconds: { label: '떨어져 굳는 시간 (초)', min: 0.5, max: 6, step: 0.1 },
  fallDamage: { label: '한 번 떨어져 깎이는 체력 상한', min: 0, max: 1, step: 0.01 },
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

const MATCH_META: Record<keyof MatchConfig, ParamMeta> = {
  enabled: { label: '무기 상성 켜기' },
  guard: { label: '맞지 않는 무기 피해 배율', min: 0, max: 1, step: 0.01 },
  breakHits: { label: '무너뜨리는 데 맞는 무기로 칠 횟수', min: 1, max: 10, step: 1 },
  breakHitsGrow: { label: '무너질 때마다 더 쳐야 하는 횟수', min: 0, max: 5, step: 1 },
  breakHitsMax: { label: '무너뜨리는 횟수의 끝', min: 1, max: 15, step: 1 },
  breakSeconds: { label: '맞는 무기에 무너져 굳는 시간 (초)', min: 0.5, max: 6, step: 0.1 },
  breakDamage: { label: '무너질 때 깎이는 체력 비율', min: 0, max: 0.5, step: 0.01 },
  breakCap: { label: '한 번 무너져 깎이는 체력 상한', min: 0, max: 0.5, step: 0.01 },
  thornDamage: { label: '가시덤불에 찔린 피해', min: 0, max: 100, step: 1 },
  thornReach: { label: '가시덤불이 뻗은 거리 (m)', min: 0, max: 1.5, step: 0.05 },
  starFallDamage: { label: '표창으로 끊어 떨어질 때 체력 상한', min: 0, max: 1, step: 0.01 },
  starStunSeconds: { label: '표창으로 끊어 떨어져 굳는 시간 (초)', min: 0.5, max: 6, step: 0.1 },
};

const prefixed = (group: string, meta: Record<string, ParamMeta>): Record<string, ParamMeta> =>
  Object.fromEntries(Object.entries(meta).map(([key, value]) => [`${group}.${key}`, value]));

/** 튜닝 패널 항목. config/defaults.ts의 PARAM_META에 합친다. */
export const OPPONENT_META: Record<string, ParamMeta> = {
  ...prefixed('foe1', FOE_META),
  ...prefixed('foe1Dash', ATTACK_META),
  ...prefixed('foe1Shove', ATTACK_META),
  ...prefixed('foe1Slam', LEAP_META),
  ...prefixed('foe1Hop', LEAP_META),
  ...prefixed('foe1Wave', WAVE_META),
  ...prefixed('foe1Rage', RAGE_META),
  ...prefixed('boss', FOE_META),
  ...prefixed('bossClaw', ATTACK_META),
  ...prefixed('bossSpin', ATTACK_META),
  ...prefixed('bossPounce', LEAP_META),
  ...prefixed('bossHop', LEAP_META),
  ...prefixed('bossWave', WAVE_META),
  ...prefixed('bossRage', RAGE_META),
  ...prefixed('bossStage', STAGE_META),
  ...prefixed('bossBeam', BEAM_META),
  ...prefixed('bossBed', BED_META),
  ...prefixed('bossShot', ATTACK_META),
  ...prefixed('bossTrap', ATTACK_META),
  ...prefixed('bossVolley', ATTACK_META),
  ...prefixed('bossVine', VINE_META),
  ...prefixed('bossSnare', SNARE_META),
  ...prefixed('boss2', SECOND_META),
  ...prefixed('bossRock', ROCK_META),
  ...prefixed('bossMatch', MATCH_META),
};

/** 튜닝 패널의 묶음 이름. 상대는 번호로만 부른다(CLAUDE.md의 반드시 지킬 것 1번). */
export const OPPONENT_LABELS: Record<keyof OpponentGroups, string> = {
  foe1: '첫 전투 상대',
  foe1Dash: '첫 전투 상대: 몸통 박치기',
  foe1Shove: '첫 전투 상대: 꼬리 후려치기',
  foe1Slam: '첫 전투 상대: 뛰어내리기',
  foe1Hop: '첫 전투 상대: 뒤로 뛰기',
  foe1Wave: '첫 전투 상대: 지면 파동',
  foe1Rage: '첫 전투 상대: 2페이즈',
  boss: '보스',
  bossClaw: '보스: 할퀴기',
  bossSpin: '보스: 꼬리 휩쓸기',
  bossPounce: '보스: 뛰어 덮치기',
  bossHop: '보스: 뒤로 뛰기',
  bossWave: '보스: 번지는 가시',
  bossRage: '보스: 싸움의 끝 부분',
  bossStage: '결투장 장치: 움직이는 때',
  bossBeam: '결투장 장치: 빛을 따라 솟는 가시',
  bossBed: '결투장 장치: 솟는 가시 바닥',
  bossShot: '보스: 덩굴 쏘기',
  bossTrap: '보스: 덫 깔기',
  bossVolley: '보스: 덩굴 연사',
  bossVine: '보스: 날아가는 덩굴',
  bossSnare: '보스: 까는 덫',
  boss2: '보스: 2페이즈',
  bossRock: '보스: 바위 조각',
  bossMatch: '보스: 무기 상성',
};
