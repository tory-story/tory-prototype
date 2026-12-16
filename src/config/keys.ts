/**
 * 게임을 하는 키와 그것을 바꾸는 규칙(2026-12-16). 키는 자리(KeyboardEvent.code)로 적는다. 글자로 적으면 한글 입력 상태에서 달라진다.
 * 설정 화면(ui/settingsPanel.ts)에서 바꾸고, 바꾼 값은 config/userSettings.ts가 저장한다.
 * 키를 읽는 곳(view/inputReader.ts), 키 그림(view/hintView.ts, view/mashMark.ts), 도움말(ui/controlsGuide.ts)이 모두 이 표를 본다.
 */
export type GameAction = 'left' | 'right' | 'jump' | 'attack' | 'dash' | 'swap' | 'interact';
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
  { action: 'swap', label: '무기 바꾸기' },
  { action: 'interact', label: '말 걸기, 꼬리 자르기' },
];

/**
 * 처음의 키. 기본 칸이 화살표와 Z, X, C, V로 하는 손, 보조 칸이 A/D와 J, K로 하는 손이다(2026-12-16 사용자 결정. 그전에는 A/D가 앞이었다).
 * X, C, Z는 Skul의 기본 배치다(공격, 점프, 대시). 2026-11-30 밤에 사용자가 지금 키와 함께 받기로 했다(옛 계획 8절).
 * V와 K는 지닌 무기 바꾸기다(2026-12-15 팀 회의). 공격 키 바로 옆이다. Shift는 왼쪽 것으로 적고 양쪽을 다 받는다(sameKey).
 */
export const DEFAULT_KEYS: KeyBindings = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['KeyC', 'Space'],
  attack: ['KeyX', 'KeyJ'],
  dash: ['KeyZ', 'ShiftLeft'],
  swap: ['KeyV', 'KeyK'],
  interact: ['KeyE', null],
};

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

/** 2026-12-16 낮까지의 처음 키. 앞의 것이 A/D로 움직이는 손이었고, 칸의 수가 정해져 있지 않았다. */
const OLD_DEFAULTS: Record<GameAction, readonly string[]> = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space', 'KeyC'],
  attack: ['KeyJ', 'KeyX'],
  dash: ['ShiftLeft', 'ShiftRight', 'KeyZ'],
  swap: ['KeyK', 'KeyV'],
  interact: ['KeyE'],
};

/**
 * 예전 모양으로 저장된 키를 두 칸으로 옮긴다. 소리 크기만 바꿔도 키가 함께 저장됐으므로, 바꾸지 않은 동작은 새 처음 키로 하고
 * 플레이어가 바꾼 동작은 그 키를 지킨다. 읽을 수 없는 값은 그대로 넘겨 parseKeys가 처음의 키로 돌리게 한다.
 */
export function upgradeKeys(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  const found = value as Record<string, unknown>;
  return Object.fromEntries(
    GAME_ACTIONS.map(({ action }) => {
      const codes = found[action];
      if (!Array.isArray(codes)) return [action, codes];
      if (codes.join() === OLD_DEFAULTS[action].join()) return [action, DEFAULT_KEYS[action]];
      const [main = null, sub = null] = (codes as unknown[]).filter((code) => code !== 'ShiftRight');
      return [action, [main, sub]];
    }),
  );
}
