import type { ParamMeta } from './defaults';

/**
 * 무기 넷의 값(PLAN 2.4, 7.9, 10절 묶음 거와 "싸움의 압박과 손맛" 2단계). 무기는 꼬리 끝에 하나만 달고, 독니(hidden)는 입에 늘 끼운다(BITE_WEAPON).
 * 묶음 거(2026-12-06)에서는 피해, 닿는 거리, 빠르기, 덩굴을 한 번에 끊는지, 꼬리 끝 그림의 색만 달랐다. 2026-12-07 사용자가
 * 무기끼리 무엇이 다른지 모르겠다고 해서, 데드 셀처럼 정리의 무기 설명에서 규칙을 하나씩 끌어내 붙였다(2단계).
 * 숫자와 규칙은 모두 자리값이고 튜닝 패널에 나온다. 규칙은 값을 1, 0, 꺼짐으로 두면 꺼진다. 무기의 이름은 화면에 띄우지 않는다
 * (CLAUDE.md 말투 표). 코드에서는 PLAN 2.4의 이름으로 부른다.
 *
 * | 무기 | 얻는 곳 | 피해 | 닿는 거리 | 빠르기 | 히트스톱 | 규칙 |
 * | 없음(맨꼬리) | | 1 | 그대로 | 1 | 0.05초(auto.hitStopSeconds) | |
 * | 숨은 무기(hidden) | #7 | 1.6배 | 0.2m 더 | 1 | 0.08초 | 결투 상대가 굳은 동안과 피한 공격 뒤의 빈틈에 피해 1.5배 |
 * | 근접 강타 무기(heavy) | #5 | 1.4배 | 0.1m 더 | 0.9배 | 0.12초 | 경비 몬스터의 방어구를 뚫음, 예고를 끊음, 맞힌 결투 상대를 0.8m 밀어냄, 느린 내리치기 한 번 |
 * |   (불 뿜기, 2026-12-12) | | 꼬리 한 타의 0.5배와 2초 동안 1초에 3씩 불 | 노즐에서 1.2m | 0.9배 | 0.12초 | 방어구를 뚫음, 맞은 상대가 0.6초 굳음(예고 끊김), 밀어내지 않음 |
 * | 빠른 무기(quick) | #7 | 0.7배 | 0.6m 더 | 1.3배 | 0.03초 | 결투 상대에게 3초 동안 1초에 3씩 독, 짧고 빠른 여러 번 치기 |
 * | 덩굴을 끊는 무기(cutter) | #9 | 1.2배 | 0.2m 더 | 1 | 0.06초 | 덩굴을 한 번에 끊음 |
 *
 * 2026-12-07에 PLAN 10절의 시작값(숨은 무기 빈틈 2배, 빠른 무기 피해 0.8배)에서 바꿨다. 그대로 두면 다가가 공격만 연타해도 숨은 무기는
 * 토리 체력을 55~64, 빠른 무기는 55 남기고 이겼다(known-issues 81번의 기준은 절반 이하). 빠른 무기는 이어 치기로 1초에 맨꼬리의 두 배 가까이
 * 치므로 한 타를 줄였다. 바꾼 값으로는 상대의 난수 시드 1~3에서 연타하면 모두 지거나 체력을 46 이하로 남긴다.
 *
 * 공격 동작은 config/moves.ts의 WEAPON_MOVES가 무기마다 가리킨다. weapon.ownMoves를 끄면 넷 모두 맨꼬리의 동작으로 친다(묶음 거).
 */

export type WeaponId = 'hidden' | 'heavy' | 'quick' | 'cutter';
export const WEAPON_IDS: readonly WeaponId[] = ['hidden', 'heavy', 'quick', 'cutter'];

/**
 * 입으로 무는 무기(독니). 한 번 집으면 늘 지니고, 꼬리에 무엇을 달았든 깨물기 키(C)로 문다(2026-12-16 플레이테스트에서 정함).
 * 꼬리 끝에 다는 무기가 아니라서 든 무기(state.weapon)가 되지 않고, 바꾸기 키의 차례와 보스전 접수에서 빠진다.
 */
export const BITE_WEAPON: WeaponId = 'hidden';
/** 지닌 무기 가운데 꼬리 끝에 다는 것. 집은 차례 그대로다. */
export const tailWeapons = (held: readonly string[]): string[] => held.filter((kind) => kind !== BITE_WEAPON);

/**
 * 꼬리 타격이 상대에게 붙이는 규칙(2단계). 결투 상대(sim/opponent.ts)와 경비 몬스터(sim/guards.ts)가 읽는다.
 * 덩굴 벽과 나무상자는 규칙을 읽지 않는다. 체력이 숫자로 있는 상대는 결투 상대뿐이라, 독과 빈틈 피해는 결투 상대에게만 붙는다.
 */
export interface HitRules {
  /**
   * 결투 상대의 빈틈(공격 뒤, 굳음, 경직, 2페이즈에서 떨어져 굳음)에 준 피해에 더 곱한다. 1이면 끈다. 벽에 몰리기만 한 상대에는 곱하지 않는다.
   * 몰린 동안에도 곱하던 때는 숨은 무기로 걸어가 공격만 눌러 7.7초에 이기고 체력이 82 남았다(2026-12-08 측정, sim/opponent.ts의 hurt).
   */
  openingDamage: number;
  /**
   * 켜면 openingDamage를 토리가 피한 공격 뒤의 빈틈과 굳은 동안에만 곱한다. 토리를 맞힌 공격 뒤의 빈틈에는 곱하지 않는다.
   * 모든 빈틈에 곱했더니 숨은 무기로 다가가 연타만 해도 체력을 55~64 남기고 이겼다(2026-12-07 측정). 맞고도 붙어서 치는 연타는 상대의 공격을 피하지 않는다.
   */
  openingNeedsMiss: boolean;
  /** 경비 몬스터의 방어구를 뚫는다. 쉬는 틈이 아니어도 꼬리가 들어간다. */
  piercesArmor: boolean;
  /**
   * 예고를 끊는다. 예고하는 동안 맞으면 결투 상대는 경직되고(opponents.ts의 windupBreakable이 켜진 상대만), 경비 몬스터는 밀치지 않고
   * 쉬는 틈으로 간다. 결투 상대가 다시 경직될 수 없는 동안(staggerCooldownSeconds)과 예고를 끊은 뒤 windupBreakCooldownSeconds 동안은 끊지 못한다.
   */
  breaksWindup: boolean;
  /** m. 맞힌 결투 상대를 정해 둔 곡선으로 이만큼 밀어낸다. 0이면 보통 밀기(마디 속도에 비례, duel.strikePush)다. 공격하거나 뛰는 상대는 밀리지 않는다. */
  pushDistance: number;
  /**
   * 초. 결투 상대를 맞히면 이 시간 동안 독이 들어 체력이 준다. 다시 맞히면 남은 시간이 처음으로 돌아간다(겹치지 않는다). 0이면 끈다.
   * 경비 몬스터는 체력이 타의 수로 정해져 있어 독이 들지 않는다.
   */
  poisonSeconds: number;
  /** 독이 1초에 깎는 체력. 빈틈 밖에서 맞히면 타처럼 상대의 guardDamage를 곱한다(sim/opponent.ts) */
  poisonDamage: number;
}

/** 무기 하나의 값 */
export interface WeaponParams extends HitRules {
  /** 꼬리 공격의 피해에 곱한다(결투 상대, 보스, 경비 몬스터) */
  damage: number;
  /** m. 꼬리 끝의 판정을 이만큼 늘인다. 꼬리 끝 그림도 이 길이다. */
  reach: number;
  /** 공격 동작의 재생 빠르기에 곱한다. 동작의 길이는 이것으로 나눈 값이 된다. */
  speed: number;
  /** 덫의 덩굴(묶인 동안 꼬리 공격 한 번에 풀린다)과 보스의 덩굴에 묶인 것을 한 번에 끊는다 */
  cutsVines: boolean;
  /**
   * 초. 이 무기로 빈틈에 친 보통 타의 히트스톱이다. 한 타의 세기를 무기의 피해 배율로 나눈 값에 곱해서, 줄어든 타는 짧게, 굳은 상대를 친 타는
   * 길게 멈춘다(auto.hitStopMin과 auto.hitStopMax 사이). 사쿠라이 마사히로와 스트리트 파이터 5처럼 무거운 무기일수록 오래 멈춘다.
   */
  hitStop: number;
  /** 꼬리 끝과 땅에 놓인 모습의 색. 디자인 담당의 그림이 올 때까지 몸의 실루엣과 구분되는 밝은 색이다. */
  color: number;
}

/** 무기 공통. 줍는 거리(E 키)와 무기마다의 동작을 쓸지. */
export interface WeaponCommon {
  range: number;
  height: number;
  /**
   * 근접 강타 무기와 빠른 무기가 자기 동작(느린 내리치기, 짧고 빠른 여러 번 치기)으로 치는지(2단계, [제안]). 끄면 넷 모두 맨꼬리의 동작
   * (몸 돌려 후려치기와 엉덩이 들어 내려찍기)으로 친다. 2026-12-06에 사용자가 승인한 "무기 넷은 공격 동작이 같다"(PLAN 2.4)와 달라 팀에 알린다(11.6).
   */
  ownMoves: boolean;
  /**
   * 보스전에 가져가는 꼬리 무기 수. 2026-12-15 팀 회의에서는 둘이었고, 2026-12-16 플레이테스트에서 독니를 늘 지니게 되며 하나가 되었다.
   * 경기 진행자 옆 거치대의 칸 수이고, 이만큼 맡기면 결투장 문이 열린다. 독니는 세지 않는다. 지닌 꼬리 무기가 이 수보다 적으면 지닌 것을 다 맡기면 열린다.
   */
  bossPicks: number;
  /** 초. 싸움이 시작되면 맡긴 무기가 결투장 위에서 토리 앞 바닥으로 떨어지는 데 걸리는 시간. 자리값이다. */
  dropSeconds: number;
  /** m. 맡긴 무기가 떨어지기 시작하는 높이(결투장 바닥에서). 보스전의 고정 시야의 위 끝(9.2m)보다 높아야 화면 가운데에서 생기지 않는다 */
  dropHeight: number;
  /** m. 떨어진 무기 가운데 가까운 것이 토리 몸통 중심에서 앞으로 이만큼 떨어진 바닥에 떨어진다. 둘째는 dropGap만큼 더 앞이다. 자리값이다. */
  dropAhead: number;
  dropGap: number;
  /**
   * 초. 떨어진 무기를 토리가 다 집을 때까지 보스가 공격하지 않고 서서 기다리는 시간의 상한. 먼저 보스를 치면 바로 싸운다.
   * 이것이 없을 때는 무기가 바닥에 닿기도 전에 보스가 첫 덩굴을 준비해, 싸움이 시작되고 2.1초에 첫 덩굴이 맞았다(2026-12-15).
   */
  dropWaitSeconds: number;
  /**
   * 초. 결투장 칸을 다 채우면 진행자가 토리에게 남은 무기를 받아 보관 걸이에 거는 데 걸리는 시간. 앞의 절반은 토리에게서 진행자의 손으로,
   * 뒤의 절반은 손에서 보관 걸이로 옮겨 가고, 다 걸면 문이 열린다(2026-12-15 개발 담당). 자리값이다.
   */
  stowSeconds: number;
}

/**
 * 덩굴을 끊는 무기(표창)를 날리는 값(PLAN 2.4, 11.10의 [제안] 기본값). 꼬리를 휘두르면 꼬리 끝 높이에서 칠 쪽으로 곧게 날아가고,
 * 결투 상대, 보스, 경비 몬스터에 닿거나 벽이나 땅에 닿으면 멈춘다. 날아가며 덩굴(날아오는 덩굴, 보스가 쏜 덩굴)을 끊고 지나가고,
 * 매달린 보스를 맞히면 덩굴 줄을 한 번에 끊는다(cutsVines). 물리 엔진으로 날리지 않고 sim/shuriken.ts가 옮긴다. 모두 자리값이다.
 */
export interface ThrowParams {
  /** 켜면 공격할 때 표창이 날아간다. 끄면 예전처럼 꼬리 끝의 표창으로만 친다. */
  throwStar: boolean;
  /** 초. 공격 동작의 칠 수 있는 구간(config/moves.ts의 strike)이 시작되고 이만큼 뒤에 날린다. 0이면 구간이 시작될 때다. */
  throwDelay: number;
  /** m/s. 날아가는 빠르기 */
  starSpeed: number;
  /** m. 이만큼 날아가면 사라진다 */
  starRange: number;
  /** 초. 한 번 날린 뒤 이 시간 안에 시작한 공격은 날리지 않고 꼬리로만 친다 */
  starCooldown: number;
  /** 맞힌 상대에게 주는 피해. 꼬리로 친 한 타의 상한(duel.maxDamage)에 곱하고, 꼬리처럼 무기의 피해 배율(damage)과 능력표의 whipPower를 더 곱한다 */
  starDamage: number;
  /** m. 판정 네모의 반폭. 그림의 긴 변(0.3m)의 절반이다 */
  starRadius: number;
  /**
   * m. 경비 몬스터와 결투 상대, 보스를 맞힐 때만 판정 네모의 아랫변을 이만큼 더 내린다. 표창은 꼬리의 휘두르는 자세에 따라 바닥에서
   * 0.55~0.70m 높이로 날아가는데, 2026-12-15에 길의 몬스터를 키 0.5m(돌진)와 0.6m(뛰어들기)로 낮추자 두 번에 한 번은 돌진 몬스터의
   * 머리 위로 지나갔다(known-issues 141번). 덩굴과 밧줄 발은 내리지 않는다. 자리값이다.
   */
  starReachDown: number;
  /** 1초에 도는 바퀴 수. 그림만 돈다 */
  starSpin: number;
  /** 켜면 표창이 날아가는 동안 꼬리 끝에 표창을 그리지 않는다 */
  starHidesTip: boolean;
}

/**
 * 근접 강타 무기(스프레이 통)의 불 뿜기(PLAN 11.10의 [제안] 기본값, 2026-12-12). 치는 구간(config/moves.ts의 heavyChop의 strike) 동안
 * 칠 쪽으로 곧게 불을 뿜는다. 불이 닿는 사각형(sim/flame.ts의 flameBox)에 든 결투 상대와 경비 몬스터, 덩굴, 나무상자를 한 번 맞힌다.
 * 맞은 결투 상대는 잠시 굳고(예고가 끊긴다) 불에 타서 한동안 깎인다. 타는 피해는 숨은 무기의 독과 같은 코드다(sim/opponent.ts의 takePoison).
 * flame을 끄면 예전처럼 꼬리 끝으로 내려친다. 거리와 시간은 모두 자리값이다.
 */
export interface FlameParams {
  /** 켜면 치는 동안 불을 뿜는다. 끄면 꼬리 끝으로 내려친다. */
  flame: boolean;
  /**
   * m. 몸통 가운데에서 칠 쪽으로 불이 나오는 자리(노즐)까지. 1타 그림의 4~6번 장에서 꼬리 끝에 단 통을 앞으로 눕힌 노즐 끝의 자리다
   * (꼬리 끝이 몸통 가운데에서 0.90m 앞, 발에서 0.68m 위이고, 통의 노즐은 그보다 0.23m 앞, 0.09m 위다. view/toriFrames.ts의 ATTACK1_TIPS).
   */
  flameFrom: number;
  /** m. 노즐에서 불 끝까지. 불 그림도 이 길이로 그린다. */
  flameRange: number;
  /**
   * m. 노즐 뒤로도 맞는 거리. 기본값은 노즐에서 몸통 가운데까지(flameFrom과 같다)라, 통과 꼬리 끝에 닿거나 몸에 겹쳐 붙은 상대도 맞는다.
   * 0이면 노즐 앞의 불만 맞는다. 노즐 앞만 맞혔더니, 2페이즈에 매달린 보스(발판 바깥 끝에 선 토리의 앞 위, 몸통 가운데에서 0.98m까지)와
   * 떨어져 토리와 겹친 보스를 불이 지나쳐 맞히지 못했다(2026-12-12).
   */
  flameBack: number;
  /** m. 발에서 불의 가운데까지 */
  flameHeight: number;
  /** m. 불의 굵기(위아래). 불 그림도 이 굵기로 그린다. */
  flameThickness: number;
  /**
   * m. 경비 몬스터를 맞힐 때만 불의 아랫변을 이만큼 더 내린다. 불은 발에서 0.57~0.97m 높이로 뻗어, 키 0.5m인 돌진 몬스터에는 닿지 않고
   * 키 0.6m인 뛰어들기 몬스터에는 0.03m만 닿았다(2026-12-15 측정). 그래서 불을 든 토리는 꼬리가 닿는 1m 안에서만 낮은 몬스터를 잡았다.
   * 표창의 starReachDown과 같은 방법이다. 결투 상대, 덩굴, 나무상자는 내리지 않는다. 자리값이다.
   */
  flameReachDown: number;
  /** 한 번 뿜어 맞힌 피해. 꼬리로 친 한 타의 상한(duel.maxDamage)의 몇 배인지이고, 무기의 피해 배율(damage)을 또 곱한다. */
  flameStrength: number;
  /** 초. 맞은 결투 상대가 굳는 시간. 다시 경직될 수 없는 동안(staggerCooldownSeconds)에는 굳지 않는다. */
  flameFreezeSeconds: number;
  /** 초. 맞은 결투 상대가 불에 타는 시간. 다시 맞히면 처음으로 돌아간다(겹치지 않는다). 0이면 타지 않는다. */
  burnSeconds: number;
  /** 불에 타서 1초에 깎이는 체력. 빈틈 밖에서는 상대의 guardDamage를 곱한다(독과 같다). */
  burnDamage: number;
}

export interface WeaponGroups {
  weapon: WeaponCommon;
  weaponHidden: WeaponParams;
  weaponHeavy: WeaponParams & FlameParams;
  weaponQuick: WeaponParams;
  weaponCutter: WeaponParams & ThrowParams;
}

/** 무기마다의 설정 묶음 이름 */
export const WEAPON_GROUP: Record<WeaponId, Exclude<keyof WeaponGroups, 'weapon'>> = {
  hidden: 'weaponHidden',
  heavy: 'weaponHeavy',
  quick: 'weaponQuick',
  cutter: 'weaponCutter',
};

/** 규칙이 모두 꺼진 값 */
export const NO_RULES: HitRules = {
  openingDamage: 1,
  openingNeedsMiss: false,
  piercesArmor: false,
  breaksWindup: false,
  pushDistance: 0,
  poisonSeconds: 0,
  poisonDamage: 0,
};

export const WEAPON_DEFAULTS: WeaponGroups = {
  weapon: {
    range: 0.8, // m. 토리의 몸통 중심이 무기에서 가로로 이 안에 오면 E로 줍는다
    height: 1.2, // m. 몸통 중심과 무기의 발밑 사이의 높이가 이 안이어야 줍는다
    ownMoves: true,
    bossPicks: 1,
    dropSeconds: 0.7,
    dropHeight: 9.8,
    dropAhead: 1,
    dropGap: 0.7,
    dropWaitSeconds: 5,
    stowSeconds: 1.2,
  },
  // 정리의 말 "첫 전투에서 사용할 수 있는 숨은 강한 무기". 돌진을 피해 굳은 상대를 칠 때 가장 세다.
  // 2026-12-16부터 집으면 늘 지니고 깨물기 키로 문다(BITE_WEAPON).
  // 2026-12-10 정리의 이름표는 "이빨에 끼울 수 있는 독침, 독사의 송곳니"이고, 사용자가 물어서 치는 것으로 정했다. 꼬리 끝에 달지 않고
  // 독니 공격(moves.ts의 fang)으로 입 앞을 문다. 닿는 거리(reach)는 꼬리 끝에 달 때의 값이라 무는 동안에는 쓰지 않고, 무는 자리는 설정의 fang이 정한다.
  // 독(3초 동안 1초에 3)은 PLAN 11.10의 기본값대로 빠른 무기의 것을 옮겨 붙였다. 자리값이다
  weaponHidden: {
    damage: 1.6,
    reach: 0.2,
    speed: 1,
    cutsVines: false,
    hitStop: 0.08,
    ...NO_RULES,
    // 독니를 집고 뚜껑으로 올라서면 바로 앞이 목도리 방패다. 막 얻은 무기가 첫 타부터 튕겨 나서, 불처럼 목도리를 뚫게 했다(2026-12-16 개발 담당)
    piercesArmor: true,
    openingDamage: 1.5,
    openingNeedsMiss: true,
    poisonSeconds: 3,
    poisonDamage: 3,
    color: 0xff5fa2,
  },
  // 정리의 말 "꼬리 칼날, 근접 강타". 방어구를 뚫고 예고를 끊으며 상대를 밀어낸다. 느리게 한 번 내리친다(moves.ts의 heavyChop).
  // 2026-12-10 이름표가 "중거리 fire발사 spray"로 바뀌어, 2026-12-12부터 내려치는 대신 같은 동작의 치는 구간에 불을 뿜는다(아래 flame, sim/flame.ts)
  weaponHeavy: {
    damage: 1.4,
    reach: 0.1,
    speed: 0.9,
    cutsVines: false,
    hitStop: 0.12,
    ...NO_RULES,
    piercesArmor: true,
    breaksWindup: true,
    pushDistance: 0.8,
    // 불 그림의 빨강. 보스의 불에 약한 패턴과 땅의 고리가 이 색이다. 크림색이었을 때는 불의 무기로 읽히지 않았다(2026-12-15)
    color: 0xff4a26,
    // 불 뿜기(PLAN 11.10의 기본값, 2026-12-12). 자리값이다. 한 번 피해 0.6, 1초에 4로 두었더니 첫 전투 상대와 1~2m 떨어져 서서 0.25초마다
    // 공격만 눌러도 체력을 55 남기고 이겨서(known-issues 81번의 기준은 절반 이하) 0.5와 3으로 줄였다. 줄인 값으로 걷기, 0.5~2m에서 멈추기와
    // 0.1~0.7초 간격을 섞은 16가지 입력 가운데 4가지만 이기고 가장 많이 남긴 체력이 46이다. 2페이즈가 있는 보스전은 연타로 이기지 못한다.
    // 2026-12-15 저녁에 첫 전투 상대와 보스를 세게 바꾸며(새 계획 6.5) 0.8과 5로 올렸다. 0.5와 3으로는 사람처럼 늦고 틀리는 플레이어가 첫 전투에서
    // 불로 처음에 이기는 비율이 독니의 절반이 되지 않았다. 올린 값으로도 연타만 해서는 체력을 절반 넘게 남기고 이기지 못한다(tests/firstFight.test.ts)
    flame: true,
    flameFrom: 1.13,
    flameRange: 1.2,
    flameBack: 1.13,
    flameHeight: 0.77,
    flameThickness: 0.4,
    flameReachDown: 0.35,
    flameStrength: 0.8,
    flameFreezeSeconds: 0.6,
    burnSeconds: 2,
    burnDamage: 5,
  },
  // 정리의 말 "독침 느낌, 원거리와 속도형". 쏘지 않고 멀리 닿으며, 짧고 빠르게 여러 번 친다(moves.ts의 quickFlick). 닿는 거리는 0.3m에서 늘렸다
  weaponQuick: {
    damage: 0.7,
    reach: 0.6,
    speed: 1.3,
    cutsVines: false,
    hitStop: 0.03,
    ...NO_RULES,
    poisonSeconds: 3,
    poisonDamage: 3,
    color: 0x9dff5c,
  },
  // 2단계에서 바꾸지 않는다. 히트스톱은 2단계 전에 맨꼬리의 0.05초에 피해 배율을 곱해 멈추던 0.06초 그대로다.
  // 2026-12-12에 PLAN 11.10의 기본값대로 표창을 날리게 했다(ThrowParams). 빠르기 14m/s면 6m를 0.43초에 간다.
  // 간격 0.4초는 1타 한 번에 한 번 날리게 잡은 값이다(이어 치던 2타는 2026-12-15에 뺐다)
  weaponCutter: {
    damage: 1.2,
    reach: 0.2,
    speed: 1,
    cutsVines: true,
    hitStop: 0.06,
    ...NO_RULES,
    color: 0x5ad8ff,
    throwStar: true,
    throwDelay: 0,
    starSpeed: 14,
    starRange: 6,
    starCooldown: 0.4,
    starDamage: 1,
    starRadius: 0.15,
    starReachDown: 0.3,
    starSpin: 3,
    starHidesTip: true,
  },
};

/** 맨꼬리. 값을 바꾸지 않는 기준이다. 히트스톱은 auto.hitStopSeconds를 쓴다(weaponStats). */
export const BARE: WeaponParams = { damage: 1, reach: 0, speed: 1, cutsVines: false, hitStop: 0.05, ...NO_RULES, color: 0xffffff };

/** 지금 꼬리 끝에 단 무기의 값. 무기가 없으면 맨꼬리다. */
export interface WeaponStats extends WeaponParams {
  id: WeaponId | null;
}

export function isWeaponId(value: unknown): value is WeaponId {
  return typeof value === 'string' && (WEAPON_IDS as readonly string[]).includes(value);
}

/** hitStopSeconds는 맨꼬리의 히트스톱(config의 auto.hitStopSeconds)이다 */
export function weaponStats(config: WeaponGroups & { auto: { hitStopSeconds: number } }, id: string | null): WeaponStats {
  if (!isWeaponId(id)) return { ...BARE, hitStop: config.auto.hitStopSeconds, id: null };
  return { ...config[WEAPON_GROUP[id]], id };
}

const PARAMS_META: Record<keyof WeaponParams, ParamMeta> = {
  damage: { label: '꼬리 피해 배율', min: 0.1, max: 4, step: 0.05 },
  reach: { label: '꼬리 끝에서 더 닿는 거리 (m)', min: 0, max: 1, step: 0.01 },
  speed: { label: '공격 빠르기 배율', min: 0.3, max: 3, step: 0.05 },
  cutsVines: { label: '덩굴을 한 번에 끊기' },
  hitStop: { label: '맞힌 순간 멈춤 (초)', min: 0, max: 0.3, step: 0.005 },
  openingDamage: { label: '상대 빈틈에 피해 배율', min: 1, max: 5, step: 0.1 },
  openingNeedsMiss: { label: '피한 공격 뒤에만 빈틈 배율' },
  piercesArmor: { label: '경비 몬스터 방어구 뚫기' },
  breaksWindup: { label: '상대 예고 끊기' },
  pushDistance: { label: '맞힌 상대 밀어내는 거리 (m)', min: 0, max: 3, step: 0.05 },
  poisonSeconds: { label: '독이 드는 시간 (초)', min: 0, max: 10, step: 0.1 },
  poisonDamage: { label: '독 피해 (1초마다)', min: 0, max: 30, step: 0.5 },
  color: { label: '꼬리 끝 무기 색', min: 0, max: 0xffffff, step: 1, color: true },
};

const FLAME_META: Record<keyof FlameParams, ParamMeta> = {
  flame: { label: '불 뿜기 (끄면 내려치기)' },
  flameFrom: { label: '몸에서 불 나오는 자리 (m)', min: 0, max: 2, step: 0.01 },
  flameRange: { label: '불이 닿는 거리 (m)', min: 0.1, max: 4, step: 0.05 },
  flameBack: { label: '노즐 뒤로도 맞는 거리 (m)', min: 0, max: 1.5, step: 0.01 },
  flameHeight: { label: '불 높이 (발에서 m)', min: 0, max: 2, step: 0.01 },
  flameThickness: { label: '불 굵기 (m)', min: 0.05, max: 1.5, step: 0.01 },
  flameReachDown: { label: '불이 몬스터를 맞히는 아래쪽 여유 (m)', min: 0, max: 0.8, step: 0.05 },
  flameStrength: { label: '불 한 번 피해 (꼬리 최대의 배)', min: 0, max: 3, step: 0.05 },
  flameFreezeSeconds: { label: '불 맞은 상대 굳는 시간 (초)', min: 0, max: 3, step: 0.05 },
  burnSeconds: { label: '불타는 시간 (초)', min: 0, max: 10, step: 0.1 },
  burnDamage: { label: '불타는 피해 (1초마다)', min: 0, max: 30, step: 0.5 },
};

const prefixed = (group: string, meta: Record<string, ParamMeta>): Record<string, ParamMeta> =>
  Object.fromEntries(Object.entries(meta).map(([key, value]) => [`${group}.${key}`, value]));

/** 튜닝 패널 항목. config/defaults.ts의 PARAM_META에 합친다. */
export const WEAPON_META: Record<string, ParamMeta> = {
  'weapon.range': { label: '무기 줍는 가로 거리 (m)', min: 0.2, max: 3, step: 0.05 },
  'weapon.height': { label: '무기 줍는 높이 (m)', min: 0.2, max: 3, step: 0.05 },
  'weapon.ownMoves': { label: '무기마다 공격 동작 따로' },
  'weapon.bossPicks': { label: '보스전에 가져가는 무기 수', min: 1, max: 2, step: 1 },
  'weapon.dropSeconds': { label: '보스전 무기 떨어지는 시간 (초)', min: 0.1, max: 3, step: 0.05 },
  'weapon.dropHeight': { label: '보스전 무기 떨어지는 높이 (m)', min: 3, max: 12, step: 0.1 },
  'weapon.dropAhead': { label: '보스전 무기 떨어지는 거리 (m)', min: 0.3, max: 4, step: 0.05 },
  'weapon.dropGap': { label: '보스전 두 무기 사이 (m)', min: 0.2, max: 2, step: 0.05 },
  'weapon.dropWaitSeconds': { label: '무기 집기를 기다리기 (초)', min: 0, max: 15, step: 0.5 },
  'weapon.stowSeconds': { label: '남은 무기 보관하는 시간 (초)', min: 0.2, max: 4, step: 0.1 },
  ...prefixed('weaponHidden', PARAMS_META),
  ...prefixed('weaponHeavy', PARAMS_META),
  ...prefixed('weaponHeavy', FLAME_META),
  ...prefixed('weaponQuick', PARAMS_META),
  ...prefixed('weaponCutter', PARAMS_META),
  'weaponCutter.throwStar': { label: '휘두르면 표창 날리기' },
  'weaponCutter.throwDelay': { label: '표창 날리는 때 (치기 시작 뒤 초)', min: 0, max: 0.4, step: 0.01 },
  'weaponCutter.starSpeed': { label: '표창 날아가는 빠르기 (m/s)', min: 2, max: 40, step: 0.5 },
  'weaponCutter.starRange': { label: '표창 날아가는 거리 (m)', min: 1, max: 15, step: 0.1 },
  'weaponCutter.starCooldown': { label: '표창 다시 날리는 간격 (초)', min: 0, max: 3, step: 0.05 },
  'weaponCutter.starDamage': { label: '표창 피해 (꼬리 한 타에 곱함)', min: 0, max: 3, step: 0.05 },
  'weaponCutter.starRadius': { label: '표창 맞는 크기 반폭 (m)', min: 0.03, max: 0.5, step: 0.01 },
  'weaponCutter.starReachDown': { label: '표창이 몬스터를 맞히는 아래쪽 여유 (m)', min: 0, max: 0.8, step: 0.05 },
  'weaponCutter.starSpin': { label: '표창 도는 빠르기 (바퀴/초)', min: 0, max: 10, step: 0.5 },
  'weaponCutter.starHidesTip': { label: '날아가는 동안 꼬리 끝 표창 숨기기' },
};

/** 튜닝 패널의 묶음 이름. 패널은 개발 도구라 PLAN 2.4의 이름을 쓴다. */
export const WEAPON_LABELS: Record<keyof WeaponGroups, string> = {
  weapon: '무기 공통',
  weaponHidden: '무기: 숨은 무기',
  weaponHeavy: '무기: 근접 강타 무기',
  weaponQuick: '무기: 빠른 무기',
  weaponCutter: '무기: 덩굴을 끊는 무기',
};
