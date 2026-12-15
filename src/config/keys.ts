/**
 * 게임을 하는 키와 그것을 바꾸는 규칙(2026-12-16). 키는 자리(KeyboardEvent.code)로 적는다. 글자로 적으면 한글 입력 상태에서 달라진다.
 * 설정 화면(ui/settingsPanel.ts)에서 바꾸고, 바꾼 값은 config/userSettings.ts가 저장한다.
 * 키를 읽는 곳(view/inputReader.ts), 키 그림(view/hintView.ts, view/mashMark.ts), 도움말(ui/controlsGuide.ts)이 모두 이 표를 본다.
 */
export type GameAction = 'left' | 'right' | 'jump' | 'attack' | 'dash' | 'swap' | 'interact';
export type KeyBindings = Readonly<Record<GameAction, readonly string[]>>;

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
 * 처음의 키. 앞의 것이 A/D로 움직이는 손, 뒤의 것이 방향키로 움직이는 손에 가까운 키다. 키 그림은 움직이는 키에 맞춰 고른다(hintCode).
 * X, C, Z는 Skul의 기본 배치다(공격, 점프, 대시). 2026-11-30 밤에 사용자가 지금 키와 함께 받기로 했다(PLAN 8절).
 * K와 V는 지닌 무기 바꾸기다(2026-12-15 팀 회의). 공격 키 바로 옆이다.
 */
export const DEFAULT_KEYS: KeyBindings = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space', 'KeyC'],
  attack: ['KeyJ', 'KeyX'],
  dash: ['ShiftLeft', 'ShiftRight', 'KeyZ'],
  swap: ['KeyK', 'KeyV'],
  interact: ['KeyE'],
};

const PUNCTUATION: Record<string, string> = { Semicolon: ';', Comma: ',', Period: '.', Slash: '/' };
const ARROWS: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };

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

/** 그 동작에 묶인 키의 이름들. 왼쪽과 오른쪽 Shift처럼 이름이 같은 것은 한 번만 준다. */
export function keyNames(keys: KeyBindings, action: GameAction): string[] {
  return [...new Set(keys[action].map(keyName))];
}

/** 그 키에 묶인 동작. 없으면 null이다. */
export function actionOf(keys: KeyBindings, code: string): GameAction | null {
  return GAME_ACTIONS.find(({ action }) => keys[action].includes(code))?.action ?? null;
}

/**
 * 동작의 키를 code 하나로 바꾼다. 다른 동작이 쓰던 키면 그 동작에서 떼고, 그래서 남은 키가 없으면 이 동작이 쓰던 키를 넘겨준다.
 * 그래서 키가 없는 동작이나 한 키에 묶인 두 동작이 생기지 않는다. moved는 키를 넘겨받은 동작이다.
 */
export function rebind(keys: KeyBindings, action: GameAction, code: string): { keys: KeyBindings; moved: GameAction | null } {
  const taken = code.startsWith('Shift') ? ['ShiftLeft', 'ShiftRight'] : [code];
  const next: Record<GameAction, readonly string[]> = { ...keys, [action]: taken };
  let moved: GameAction | null = null;
  for (const { action: other } of GAME_ACTIONS) {
    if (other === action) continue;
    const left = keys[other].filter((each) => !taken.includes(each));
    if (left.length === 0) moved = other;
    next[other] = left.length > 0 ? left : keys[action];
  }
  return { keys: next, moved };
}

/** 키 그림에 그릴 키. arrows는 방향키로 움직이는 중인지다. 점프와 대시는 늘 앞의 것(Space, Shift)을 그린다. */
export function hintCode(keys: KeyBindings, action: GameAction, arrows: boolean): string {
  const [first, second] = keys[action];
  const paired = action === 'left' || action === 'right' || action === 'attack' || action === 'swap';
  return arrows && paired && second ? second : first;
}

/** 저장된 값에서 키를 읽는다. 빠졌거나 쓸 수 없거나 겹친 키가 있으면 처음의 키로 돌린다. */
export function parseKeys(value: unknown): KeyBindings {
  if (typeof value !== 'object' || value === null) return DEFAULT_KEYS;
  const found = value as Record<string, unknown>;
  const seen = new Set<string>();
  for (const { action } of GAME_ACTIONS) {
    const codes = found[action];
    if (!Array.isArray(codes) || codes.length === 0) return DEFAULT_KEYS;
    for (const code of codes as unknown[]) {
      if (typeof code !== 'string' || !assignable(code) || seen.has(code)) return DEFAULT_KEYS;
      seen.add(code);
    }
  }
  return Object.fromEntries(GAME_ACTIONS.map(({ action }) => [action, found[action]])) as unknown as KeyBindings;
}
