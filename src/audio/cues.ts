import type { SimEvent } from '../sim/simulation';
import type { SoundName } from './sounds';

/**
 * 시뮬레이션의 사건마다 내는 효과음(PLAN 3.1의 효과음). 그리기 쪽(src/view/soundPlayer.ts)이 프레임마다 사건을 받아 이 표로 소리를 고른다.
 * null은 일부러 소리를 내지 않는 사건이고, 까닭은 SILENT에 적는다. 사건을 새로 더하면 여기에 적어야 타입 검사를 지난다.
 * 소리를 여럿 적으면 함께 낸다(떨어지기 시작한 바위 조각의 낮은 울림과 부스러기).
 * 한 프레임에 같은 소리가 여러 번 나오면 한 번만 낸다(soundsFor). 맞힘과 센 타처럼 서로 다른 소리는 겹쳐 난다.
 */
export const SOUND_OF: Record<SimEvent, SoundName | readonly SoundName[] | null> = {
  // 토리의 움직임(sim/moveCues.ts)
  swing: 'swing',
  'heavy-swing': 'swing-heavy',
  bite: 'bite',
  dash: 'dash',
  jump: 'jump',
  land: 'land',
  struggle: 'struggle',
  // 맞히고 맞음
  'foe-hit': 'hit',
  'guard-hit': 'hit',
  'heavy-hit': 'heavy',
  'guard-block': null,
  // 보스의 가시덤불 갑옷이나 꽃망울에 맞지 않는 무기가 막히거나, 첫 전투 상대를 빈틈이 아닐 때 쳐서 방어구에 막힘
  'foe-block': null,
  'tori-hurt': 'hurt',
  'road-hurt': 'hurt',
  'guard-shove': 'hurt',
  'boulder-hit': 'crush',
  'rock-hit': null,
  pinned: 'crush',
  down: 'down',
  cut: 'snap',
  // 꼬리 게이지가 가득 차 다음 불빛을 쓸 수 있게 됨(PLAN 6.2)
  'tail-full': null,
  // 길의 덫과 장치
  'trap-caught': 'bind',
  'vine-bind': 'bind',
  'trap-free': 'free',
  'trap-stir': 'rustle',
  'boulder-warn': null,
  'boulder-roll': 'tremor',
  'launcher-shot': 'shot',
  'launcher-hit': 'chop',
  'launcher-down': 'rustle',
  'vine-cut': 'slice',
  'crate-break': 'crate',
  'wall-hit': 'chop',
  'wall-open': 'rustle',
  'thorn-blocked': 'chop',
  'weapon-taken': 'equip',
  'weapon-swapped': 'equip',
  // 보스전에 고른 무기가 떨어지기 시작할 때. 땅에 닿아 붙을 때 weapon-taken이 소리를 낸다
  'weapon-drop': null,
  'weapon-handed': 'equip',
  'weapon-stowed': null,
  'arena-entrance': null,
  'key-taken': 'key',
  'key-door-open': 'door',
  // 경비 몬스터
  'guard-windup': 'hiss',
  'guard-lunge': 'lunge',
  'guard-down': 'thud',
  'guard-spit': 'shot',
  'guard-land': 'land',
  'guard-break': 'crumble',
  'spit-pop': 'slice',
  // 첫 전투와 보스전
  'duel-start': null,
  'foe-windup': 'tell',
  'foe-attack': 'lunge',
  'foe-leap': 'lunge',
  'foe-stunned': 'thud',
  // 보스의 패턴이 맞는 무기에 무너졌다(무기 상성). 가시덤불이 타 무너지거나 꽃망울이 시들어 주저앉는다
  'foe-break': ['crumble', 'thud'],
  // 맞는 무기로 쳐 무너뜨리는 칸이 하나 찼다
  'foe-crack': 'chop',
  // 첫 전투 상대가 뛰어 내려찍으면 땅이 울리며 충격파가 간다(2026-12-15)
  'foe-slam': ['thud', 'tremor'],
  // 결투장의 장치(2026-12-16). 기계가 깨어나며 등이 하나씩 켜진다. 등이 바닥을 비추고, 비춘 자리를 따라 가시가 줄지어 솟는다.
  // 바닥이 들썩이고 가시가 한꺼번에 솟는다. 매달리는 부분이 끝나면 발판이 떨어진다
  'machine-wake': 'quake',
  'machine-lamp': 'lamp-on',
  'beam-charge': 'lamp-hum',
  'beam-sweep': 'thorn-run',
  'bed-warn': ['tremor', 'rustle'],
  'bed-rise': ['crumble', 'slice'],
  'perch-fall': ['rope-snap', 'crumble'],
  // 첫 전투의 천장 덤불과 애벌레(2026-12-16 연출 담당). 덤불이 흔들리고, 떨어져 닿고, 붙고, 대시로 털리고, 불에 탄다
  'bush-rustle': 'leaf-shake',
  'bush-burn': 'sizzle',
  'caterpillar-land': 'plop',
  'caterpillar-cling': 'stick',
  // 독은 다칠 때의 소리를 그대로 쓴다(연출 담당의 지정)
  'caterpillar-poison': 'hurt',
  'caterpillar-off': 'shake-off',
  'caterpillar-burn': 'sizzle',
  'caterpillar-bitten': 'hit',
  'vine-shot': 'shot',
  'snare-laid': 'rustle',
  'phase-two': 'quake',
  'boss-climb': null,
  // 구르는 바위와 떨어지는 바위 조각이 움직이기 시작하면 땅이 한 번 낮게 울린다(10절 8단계)
  'rock-fall': ['tremor', 'pebbles'],
  'rock-break': 'crumble',
  'rope-hit': 'chop',
  'rope-cut': 'rope-snap',
  'boss-crash': 'thud',
  won: null,
  lost: null,
  // 대본 사건(방 4의 시험용 결투에만 있다)
  'event-warn': 'creak',
  'event-drop': 'lunge',
  'event-land': 'thud',
  // 회귀와 돌아감
  rewind: null,
  // 잔상을 골라 돌아가는 회귀(sim/recall.ts)
  'recall-open': null,
  'recall-move': null,
  'recall-go': null,
  'recall-arrive': null,
  'recall-lapse': null,
  'back-to-entry': null,
  respawn: null,
  'pit-fall': null,
  // 끊긴 다리에 빠지면 남은 다리가 무너지며 땅이 울린다(2026-12-15). 연출 담당의 장면이 오면 그 영상의 소리를 쓴다
  'bridge-fall': ['crumble', 'tremor'],
  'no-room': null,
};

/** 소리를 내지 않는 사건과 그 까닭 */
export const SILENT: Partial<Record<SimEvent, string>> = {
  'guard-block': '방어구에 튕길 때 나던 금속 소리가 거슬려 뺐다(2026-12-15 개발 담당). 막힌 것은 불꽃으로 보이고, 휘두르는 소리는 그대로 난다',
  'foe-block': 'guard-block과 같은 까닭이다. 막힌 것은 회색 번쩍임과 불꽃으로 보인다',
  'tail-full': '몬스터를 잡을 때마다 열쇠 소리가 나 게임과 어울리지 않아 뺐다(2026-12-16 개발 담당). 게이지가 찬 것은 토리에게서 퍼지는 고리로 보인다',
  'boss-climb': '보스가 덩굴을 타고 옮겨 다닐 때마다 삐걱이는 소리가 거슬려 뺐다(2026-12-16 개발 담당)',
  won: '이겼을 때의 오르는 세 음이 게임과 어울리지 않아 뺐다(2026-12-16 개발 담당). 전투 곡이 잦아드는 것으로 끝을 알린다',
  'duel-start': '호루라기 소리가 유치하게 들려 뺐다(2026-12-16 개발 담당). 전투 곡이 시작되는 것으로 싸움을 알린다',
  lost: '짐을 알리던 내려가는 세 음을 같은 까닭으로 뺐다',
  rewind: '회귀할 때 차오르던 소리를 같은 까닭으로 뺐다. 화면이 닫히고 눈을 뜨는 연출로 보인다',
  'recall-open': '잔상을 고르는 동안의 소리는 화면의 연출에 맞춰 RoomScene이 바로 낸다',
  'recall-move': 'recall-open과 같다',
  'recall-go': 'recall-open과 같다',
  'recall-arrive': 'recall-open과 같다',
  'recall-lapse': '세상이 다시 흐르며 멈춰 있던 공격이 닿는 소리가 난다',
  'back-to-entry': '회귀 소리와 닮은 차오르는 소리라 함께 뺐다',
  respawn: 'back-to-entry와 같다',
  'pit-fall': 'back-to-entry와 같다',
  'no-room': '디버그 키로 아직 없는 방의 출구에 들어선 알림이라 소리를 붙이지 않는다',
  'weapon-drop': '보스전의 무기가 떨어지기 시작한 때다. 싸움 시작 소리와 겹치고, 토리가 닿아 집을 때 weapon-taken이 소리를 낸다',
  'arena-entrance': '결투장에 들어서기 시작한 때다. 관중 소리(crowd)를 되풀이하는 소리로 점점 크게 낸다(heldLevels)',
  'weapon-stowed': '진행자가 남은 무기를 받기 시작한 때다. 같은 순간 결투장 칸에 건넨 소리가 나고, 보관 걸이에 걸 때 weapon-handed가 한 번 더 소리를 낸다',
  'rock-hit': '떨어지는 바위 조각에 맞은 때다. 같은 순간 조각이 부서지는 소리(rock-break)와 다치는 소리(road-hurt)가 난다',
  'boulder-warn': '바위가 구르기 전에 흔들리는 동안 rumble을 점점 크게 이어서 낸다(heldLevels)',
};

/** 한 프레임에 쌓인 사건에서 낼 소리. 같은 소리는 한 번만, 처음 나온 차례대로 준다. */
export function soundsFor(events: readonly SimEvent[]): SoundName[] {
  const names: SoundName[] = [];
  for (const event of events) {
    const found = SOUND_OF[event];
    for (const name of found === null ? [] : typeof found === 'string' ? [found] : found) if (!names.includes(name)) names.push(name);
  }
  return names;
}

/** 사건이 아니라 화면의 장면에 맞춰 RoomScene이 바로 내는 소리. 결투장에 들어서는 장면의 발소리와 등이 켜지는 소리다 */
export const VIEW_SOUNDS: readonly SoundName[] = ['step-echo', 'lamp-on', 'rack-hang', 'gate-lift', 'unlock', 'steam', 'blast'];

/**
 * 되풀이하는 소리의 지금 크기(0~1). rumble은 땅이 울리는 크기이고(바위가 구르는 동안 1, 구르기 전에 흔들리는 동안 0.4에서 1로,
 * 숨은 덫이 들썩이는 동안 0.35, RoomScene.playHeld). 예전처럼 참과 거짓을 주면 구르는 동안 1이다.
 */
export function heldLevels(rumble: boolean | number, crowd = 0): Partial<Record<SoundName, number>> {
  return { rumble: typeof rumble === 'number' ? Math.min(1, Math.max(0, rumble)) : rumble ? 1 : 0, crowd: Math.min(1, Math.max(0, crowd)) };
}
