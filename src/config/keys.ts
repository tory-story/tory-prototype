/**
 * 게임을 하는 키와 그것을 바꾸는 규칙(2026-12-16). 키는 자리(KeyboardEvent.code)로 적는다. 글자로 적으면 한글 입력 상태에서 달라진다.
 * 설정 화면(ui/settingsPanel.ts)에서 바꾸고, 바꾼 값은 config/userSettings.ts가 저장한다.
 * 키를 읽는 곳(view/inputReader.ts), 키 그림(view/hintView.ts, view/mashMark.ts), 도움말(ui/controlsGuide.ts)이 모두 이 표를 본다.
 */
export type GameAction = 'left' | 'right' | 'jump' | 'attack' | 'bite' | 'dash' | 'swap' | 'interact';
/** 동작마다 칸이 둘이다. 0이 기본 키, 1이 보조 키다. */
export type KeySlot = 0 | 1;
export const KEY_SLOTS: readonly { slot: KeySlot; label: string }[] = [
  { slot: 0, label: '기본 키' },
  { slot: 1, label: '보조 키' },
];
/** 동작의 두 칸. 빈 칸은 null이고, 두 칸이 모두 비지는 않는다. */
export type KeyPair = readonly [string | null, string | null];
export type KeyBindings = Readonly<Record<GameAction, KeyPair>>;

/** 설정 화면에 늘어놓는 차례와 이름 */
export const GAME_ACTIONS: readonly { action: GameAction; label: string }[] = [
  { action: 'left', label: '왼쪽으로 이동' },
  { action: 'right', label: '오른쪽으로 이동' },
  { action: 'jump', label: '점프' },
  { action: 'dash', label: '대시' },
  { action: 'attack', label: '꼬리 공격' },
  // 무기의 이름은 화면에 띄우지 않아서(CLAUDE.md 말투 표) 동작으로 적는다
  { action: 'bite', label: '깨물기' },
  { action: 'swap', label: '무기 바꾸기' },
  // E는 말을 거는 키이고, 싸움의 위기에서 잔상을 고르는 키이자 길에서 쓰러졌을 때 꼬리를 자르는 키다. 뒤의 둘은 모두 시간을 돌린다
  { action: 'interact', label: '말 걸기, 시간 돌리기' },
];

/**
 * 처음의 키. 조작법은 하나다(2026-12-16 플레이테스트에서 정함). 오른손은 화살표, 왼손은 새끼손가락 Shift(대시), 약지부터 X(꼬리 공격), C(깨물기),
 * V(무기 바꾸기), 엄지 Space(점프)라 손가락마다 키가 하나씩이다. 무기 칸 그림(ui/weaponHud.ts)에 X, C, V가 그려져 있다.
 * 그전에는 A/D와 J, K로 하는 손을 보조 칸에 함께 두었고, 점프가 C, 대시가 Z였다. 보조 칸은 비워 두고 설정 화면에서 채울 수 있다.
 * Shift는 왼쪽 것으로 적고 양쪽을 다 받는다(sameKey). 다섯 번 연달아 누르면 윈도우의 고정 키 창이 뜬다(옛 계획 12절).
 */
export const DEFAULT_KEYS: KeyBindings = {
  left: ['ArrowLeft', null],
  right: ['ArrowRight', null],
  jump: ['Space', null],
  attack: ['KeyX', null],
  bite: ['KeyC', null],
  dash: ['ShiftLeft', null],
  swap: ['KeyV', null],
  interact: ['KeyE', null],
};

/**
 * 손 모양을 비교해 보려고 주소의 layout으로만 여는 배치(2026-12-16 밤). X, C, V를 누르며 Shift와 Space를 쓰면 새끼손가락, 엄지와 나머지 손가락이
 * 맨 아래 줄에 몰려 불편하다는 지적에서 만들었다. 설정에는 저장하지 않는다. 하나로 정하면 DEFAULT_KEYS로 옮기고 이 표를 지운다.
 */
export const TRIAL_KEYS: Readonly<Record<string, KeyBindings>> = {
  // 이동, 점프, 대시는 그대로 두고 왼손의 글자 키만 한 줄 올린다. WASD에 손을 얹는 모양 그대로라 검지 D, 중지 S, 약지 A, 새끼손가락 Shift, 엄지 Space다
  asd: { ...DEFAULT_KEYS, attack: ['KeyD', null], bite: ['KeyS', null], swap: ['KeyA', null] },
  // Space 점프와 Shift 대시를 쓰는 게임(블라스퍼머스, 데드 셀)처럼 왼손이 움직이고 오른손이 친다
  wasd: { ...DEFAULT_KEYS, left: ['KeyA', null], right: ['KeyD', null], attack: ['KeyJ', null], bite: ['KeyK', null], swap: ['KeyL', null] },
};

/** 주소의 layout(asd, wasd)이 가리키는 비교용 배치. 없거나 모르는 이름이면 null이다. */
export function trialKeys(search: string): KeyBindings | null {
  const name = new URLSearchParams(search).get('layout') ?? '';
  return Object.hasOwn(TRIAL_KEYS, name) ? TRIAL_KEYS[name] : null;
}

const PUNCTUATION: Record<string, string> = { Semicolon: ';', Comma: ',', Period: '.', Slash: '/' };
const ARROWS: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };

/** 왼쪽과 오른쪽 Shift는 한 키로 본다 */
const sameKey = (code: string): string => (code === 'ShiftRight' ? 'ShiftLeft' : code);

/**
 * 게임 키로 쓸 수 있는지. 글자, 숫자, 방향키, Space, Shift, 문장부호 넷만 받는다. 지도(M)는 정해 둔 키라 받지 않고,
 * Ctrl과 Alt는 다른 키와 함께 눌리면 브라우저 창이 닫힐 수 있어 받지 않는다. 저장된 값을 읽을 때도 이것으로 거른다.
 */
export function assignable(code: string): boolean {
  return (/^Key[A-Z]$/.test(code) && code !== 'KeyM') || /^Digit\d$/.test(code) || /^Shift(Left|Right)$/.test(code) || code === 'Space' || code in ARROWS || code in PUNCTUATION;
}

/** 글에 적는 키의 이름(도움말, 설정 화면) */
export function keyName(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Shift')) return 'Shift';
  return ARROWS[code] ?? PUNCTUATION[code] ?? code;
}

/** 그 동작에 묶인 키. 빈 칸은 뺀다. */
export const keysOf = (keys: KeyBindings, action: GameAction): string[] => keys[action].filter((code) => code !== null);

/** 그 동작에 묶인 키의 이름들 */
export const keyNames = (keys: KeyBindings, action: GameAction): string[] => keysOf(keys, action).map(keyName);

/** 그 키가 놓인 칸. 없으면 null이다. */
export function placeOf(keys: KeyBindings, code: string): { action: GameAction; slot: KeySlot } | null {
  const wanted = sameKey(code);
  for (const { action } of GAME_ACTIONS) {
    for (const { slot } of KEY_SLOTS) if (keys[action][slot] === wanted) return { action, slot };
  }
  return null;
}

/** 그 키에 묶인 동작. 없으면 null이다. */
export const actionOf = (keys: KeyBindings, code: string): GameAction | null => placeOf(keys, code)?.action ?? null;

function withKey(keys: KeyBindings, action: GameAction, slot: KeySlot, code: string | null): KeyBindings {
  const pair: KeyPair = slot === 0 ? [code, keys[action][1]] : [keys[action][0], code];
  return { ...keys, [action]: pair };
}

const isEmpty = (keys: KeyBindings, action: GameAction): boolean => keysOf(keys, action).length === 0;

/**
 * 칸 하나의 키를 code로 바꾼다. 다른 칸이 쓰던 키면 두 칸의 키를 서로 맞바꾼다. from은 키를 넘겨준 동작이고, 새 키였으면 null이다.
 * 맞바꾸면 키가 하나도 없는 동작이 생길 때는(빈 칸에 다른 동작의 하나뿐인 키를 넣을 때) 바꾸지 않고 changed가 거짓이다.
 * 그래서 키가 없는 동작이나 한 키에 묶인 두 동작이 생기지 않는다.
 */
export function rebind(keys: KeyBindings, action: GameAction, slot: KeySlot, code: string): { keys: KeyBindings; from: GameAction | null; changed: boolean } {
  const place = placeOf(keys, code);
  const old = keys[action][slot];
  let next = keys;
  if (place) next = withKey(next, place.action, place.slot, old);
  next = withKey(next, action, slot, sameKey(code));
  const from = place?.action ?? null;
  if (from && isEmpty(next, from)) return { keys, from, changed: false };
  return { keys: next, from, changed: true };
}

/** 칸 하나를 비운다. 그 동작의 하나뿐인 키면 비우지 않고 null을 준다. */
export function clearKey(keys: KeyBindings, action: GameAction, slot: KeySlot): KeyBindings | null {
  const next = withKey(keys, action, slot, null);
  return isEmpty(next, action) ? null : next;
}

/** 키 그림에 그릴 키. 그 손의 칸이 비었으면 다른 칸의 키다. */
export function hintCode(keys: KeyBindings, action: GameAction, slot: KeySlot): string {
  const [main, sub] = keys[action];
  return (slot === 0 ? (main ?? sub) : (sub ?? main)) ?? '';
}

/** 저장된 값에서 키를 읽는다. 빠졌거나 쓸 수 없거나 겹친 키가 있으면 처음의 키로 돌린다. */
export function parseKeys(value: unknown): KeyBindings {
  if (typeof value !== 'object' || value === null) return DEFAULT_KEYS;
  const found = value as Record<string, unknown>;
  const seen = new Set<string>();
  for (const { action } of GAME_ACTIONS) {
    const codes = found[action];
    if (!Array.isArray(codes) || codes.length !== KEY_SLOTS.length || codes.every((code) => code === null)) return DEFAULT_KEYS;
    for (const code of codes as unknown[]) {
      if (code === null) continue;
      if (typeof code !== 'string' || !assignable(code) || sameKey(code) !== code || seen.has(code)) return DEFAULT_KEYS;
      seen.add(code);
    }
  }
  return Object.fromEntries(GAME_ACTIONS.map(({ action }) => [action, found[action]])) as unknown as KeyBindings;
}
