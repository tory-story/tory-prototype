/**
 * 게임 상태의 항목과, 항목마다 회귀하면 되돌아가는지(timeline) 남는지(meta)를 정한다(PLAN 7.4).
 * 어느 쪽인지는 아래 SCHEMA 한 곳에서만 정한다. 기획이 바뀌면 timeline(...)과 meta(...)만 바꿔 적는다.
 * 다른 코드는 쪽을 가리지 않고 state.room, state.lights처럼 읽고 쓰므로 함께 고칠 곳이 없다.
 * 값은 JSON으로 적을 수 있는 것(숫자, 글자, 참거짓, null, 배열, 객체)만 둔다. 체크포인트를 JSON으로 저장하기 때문이다.
 * 이 폴더는 Phaser와 물리를 쓰지 않는다.
 */

/** timeline: 회귀하면 체크포인트 시점 값으로 돌아간다. meta: 회귀해도 남는다. */
export type Side = 'timeline' | 'meta';

interface Field<T, S extends Side> {
  readonly side: S;
  readonly initial: T;
}

const timeline = <T>(initial: T): Field<T, 'timeline'> => ({ side: 'timeline', initial });
const meta = <T>(initial: T): Field<T, 'meta'> => ({ side: 'meta', initial });

/** 항목 이름, 쪽, 처음 값. 3단계 이후에 쓰는 항목은 자리만 있다. */
export const SCHEMA = {
  /** 지금 있는 방 번호 */
  room: timeline<number>(1),
  /**
   * 이 타임라인에서 저장한 장면의 번호(지난 순서, PLAN 2.2). 마지막 것이 회귀하면 서는 장면이고, 비어 있으면 게임의 시작 자리다.
   * 여기에 있는 저장 지점은 다시 지나가도 저장하지 않는다.
   */
  checkpoints: timeline<number[]>([]),
  /** 말을 건 적이 있는 인물. 말을 걸어야 지나갈 수 있는 인물의 문이 이것으로 열린다. */
  talkedTo: timeline<string[]>([]),
  /** 손 칸에 든 것(3단계) */
  hand: timeline<string | null>(null),
  /**
   * 지금 든 무기의 종류(config/weapons.ts의 WeaponId). 없으면 맨꼬리다. 지닌 무기(weaponsHeld) 가운데 하나이고, 바꾸기 키(K, V)로 다음 것으로 바꾼다.
   * 2026-12-15 팀 회의에서 무기를 여럿 지니기로 해서(새 계획 6.1, 9절) 지닌 무기와 함께 meta로 옮겼다. 그 전에는 timeline이라 회귀하면
   * 저장한 때의 무기로 돌아가고, 저장한 뒤에 집은 무기는 원래 자리에 다시 놓였다. 무기가 길을 여는 열쇠가 된 뒤로는 다시 주우러 가게 되어 뺐다.
   */
  weapon: meta<string | null>(null),
  /**
   * 지닌 무기(집은 차례). 길에서 집은 무기는 모두 지니고 다니고, 회귀해도 남는다. 잃은 무기(weaponsLost)는 여기서 빠진다.
   * 땅에 놓인 무기는 방 데이터의 무기 가운데 여기에 없는 것이다(sim/weapons.ts의 groundWeapons).
   */
  weaponsHeld: meta<string[]>([]),
  /**
   * 보스전에 가져갈 무기(새 계획 8.2의 #10). 경기 진행자에게 말을 건 뒤 든 무기를 E로 건네 거치대에 건 차례다(sim/weapons.ts의 handOver).
   * 다 맡기면 남은 무기는 진행자가 보관 걸이에 걸고(storedWeapons) 문이 열린다. 싸움이 시작되면 맡긴 것이 위에서 떨어지고 닿으면 집는다.
   * 회귀하면 저장한 때(#9 입구)로 돌아가 빈 목록이 되므로, 맡긴 것과 보관한 것을 모두 돌려받고 다시 고른다.
   */
  bossPicks: timeline<string[]>([]),
  /** 쓰러뜨린 경비 몬스터(PLAN 2.3, 묶음 거). 저장한 뒤에 쓰러뜨렸으면 회귀하면 되돌아온다. */
  guardsDown: timeline<string[]>([]),
  /** 꼬리로 쳐서 연 덩굴 벽(PLAN 2.7, 묶음 너). 저장한 뒤에 열었으면 회귀하면 다시 닫힌다. */
  wallsOpened: timeline<string[]>([]),
  /** NPC마다의 상태(2단계) */
  npcs: timeline<Record<string, string>>({}),
  /** 갈림길에서 고른 길(3단계) */
  routes: timeline<Record<string, string>>({}),
  /** 이긴 결투(묶음 나) */
  duelsWon: timeline<string[]>([]),
  /** 얻은 열쇠(PLAN 2.4, 묶음 파). 회귀하면 저장한 때의 것으로 돌아간다. 저장한 뒤에 얻었으면 원래 자리에 다시 놓인다. */
  keys: timeline<string[]>([]),
  /** 버릇 기록(3단계, PLAN 7.9) */
  habits: timeline<Record<string, number>>({}),
  /**
   * 켜진 꼬리 불빛의 수(PLAN 6.2). 남은 목숨이다. 새 판의 값은 설정의 tail.sections(꼬리 가시 수)다.
   * 쓰러진 뒤 꼬리를 자르면 하나가 꺼지고, 꺼진 것은 다시 켜지지 않는다. 꼬리는 짧아지지 않는다.
   */
  lights: meta<number>(3),
  /**
   * 꼬리 게이지(0~1, PLAN 6.2). 꼬리 전체가 하나의 그릇이다. 새 판에는 가득 차 있고, 자르면 빈다.
   * 공격이 맞은 자리에서 나온 영혼 빛이 토리에 닿을 때 찬다(config의 tailGauge, sim/souls.ts). 가득 차야 다음 불빛을 쓸 수 있다.
   */
  gauge: meta<number>(1),
  /** 회귀한 횟수 */
  rewinds: meta<number>(0),
  /**
   * 첫 전투와 보스전에서 상대를 맞힌 횟수(PLAN 11.10). hits는 무기마다의 횟수이고 맨꼬리는 세지 않는다. 상대의 몸과 2페이즈에 매달린 줄을 맞힌 것을 센다.
   * duel은 센 싸움의 id다. 다른 싸움에서 맞히기 시작하면 처음부터 다시 세고, 싸움을 이기거나 회귀하면 비운다. 그래서 회귀할 때 남아 있는 것은
   * 마지막 회귀 뒤에 싸우다 진 싸움("방금 전투")의 횟수이고, 길에서 쓰러져 회귀하면 잃는 무기가 없다. last는 마지막으로 맞힌 무기로, 횟수가 같으면 이것을 잃는다(state/rewind.ts).
   */
  weaponHits: meta<{ duel: string | null; hits: Record<string, number>; last: string | null }>({ duel: null, hits: {}, last: null }),
  /**
   * 회귀해서 잃은 무기(PLAN 11.10, 설정의 weapon.loseMostUsed). 회귀해도 돌아오지 않는다. 지닌 무기(weaponsHeld)에서 빠지고,
   * 길에 놓인 것은 흐리게 그려 집지 못한다(state/rewind.ts의 rewindState).
   */
  weaponsLost: meta<string[]>([]),
  /**
   * 플레이어 지도(M, PLAN 2.10)에 그릴 것. pictures는 토리가 들어선 맵 그림의 파일 이름, marks는 화면에 들어온 적 있는 잠긴 문과
   * 가시덤불의 id다(sim/simulation.ts의 noteMap). 회귀해도 지도는 남는다.
   */
  mapSeen: meta<{ pictures: string[]; marks: string[] }>({ pictures: [], marks: [] }),
  /** 회귀를 넘어 기억되는 플래그(토리의 기억) */
  memory: meta<Record<string, boolean>>({}),
};

type Schema = typeof SCHEMA;
export type StateKey = keyof Schema;
export type GameState = { [K in StateKey]: Schema[K]['initial'] };

type KeysOn<S extends Side> = { [K in StateKey]: Schema[K]['side'] extends S ? K : never }[StateKey];
export type TimelineKey = KeysOn<'timeline'>;
export type MetaKey = KeysOn<'meta'>;
/** 체크포인트에 담기는 부분 */
export type Timeline = Pick<GameState, TimelineKey>;
export type Meta = Pick<GameState, MetaKey>;

export const STATE_KEYS = Object.keys(SCHEMA) as StateKey[];
export const TIMELINE_KEYS = STATE_KEYS.filter((key) => SCHEMA[key].side === 'timeline') as TimelineKey[];
export const META_KEYS = STATE_KEYS.filter((key) => SCHEMA[key].side === 'meta') as MetaKey[];
