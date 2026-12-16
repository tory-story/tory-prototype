/**
 * 창이 포커스를 잃었는지 본다(2026-12-16 개발 담당). 다른 창을 누르거나 탭을 옮기면 게임은 일시정지 창을 띄우고(scenes/RoomScene.ts),
 * 오프닝은 그 자리에 멈췄다가 돌아오면 이어진다(ui/opening.ts).
 *
 * document.hasFocus()로 묻지 않고 사건만 본다. Claude가 포커스 없는 탭에서 스크립트로 키를 보내 확인할 때 처음부터 멈춰 있지 않게 하려는 것이다.
 */
type Listener = (away: boolean) => void;

const listeners = new Set<Listener>();
let away = false;

function set(next: boolean): void {
  if (away === next) return;
  away = next;
  for (const listener of [...listeners]) listener(next);
}

if (typeof window !== 'undefined') {
  window.addEventListener('blur', () => set(true));
  window.addEventListener('focus', () => set(false));
  // 포커스가 돌아온 것을 놓쳤어도 키나 마우스를 누르면 돌아온 것으로 친다
  for (const type of ['keydown', 'pointerdown']) window.addEventListener(type, () => set(false), true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') set(true);
    else if (document.hasFocus()) set(false);
  });
}

export const isAway = (): boolean => away;

/** 포커스를 잃거나 되찾을 때 부른다. 돌려준 함수를 부르면 그만 듣는다 */
export function onAwayChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
