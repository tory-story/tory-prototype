import { element } from './dom';
import { menuBox } from './menuBox';

/**
 * 전시장에서 오래 입력이 없으면 첫 화면으로 돌아간다(2026-12-16 개발 담당). 앞사람이 하다 만 게임을 다음 사람이 이어받지 않게 한다.
 * 주소에 expo가 있을 때만 켜진다. 값은 기다리는 시간(분)이고(?expo=2), 값이 없거나 수가 아니면 DEFAULT_MINUTES분이다.
 * 집에서 하는 사람이 잠깐 자리를 비웠다가 하던 게임을 잃지 않게, 보통 주소에서는 꺼 둔다.
 */
const DEFAULT_MINUTES = 2;
/** 돌아가기 전에 안내를 띄우는 시간(초). 이때 아무 키나 누르면 이어서 한다 */
const WARN_SECONDS = 15;
/** 이보다 작은 마우스 움직임은 책상이 흔들린 것으로 보고 입력으로 치지 않는다(px) */
const MOUSE_SLOP = 3;

/** 게임의 사건 이름. 지금 떠 있는 장면(RoomScene, StartScene)이 듣고 첫 화면으로 돌아간다. */
export const IDLE_EVENT = 'idle-reset';

/** 입력이 없을 때 첫 화면으로 돌아가기까지의 시간(초). 주소에 expo가 없거나 0이면 null이고, 돌아가지 않는다. */
export function idleSeconds(search: string): number | null {
  const value = new URLSearchParams(search).get('expo');
  if (value === null) return null;
  const minutes = value === '' ? DEFAULT_MINUTES : Number(value);
  if (minutes === 0) return null;
  // 안내를 띄울 틈은 있어야 하므로 0.5분보다 짧게 두지 않는다
  return (Number.isFinite(minutes) ? Math.min(60, Math.max(0.5, minutes)) : DEFAULT_MINUTES) * 60;
}

/** 안내에 띄울 남은 초. 아직 띄울 때가 아니면 null이다. */
export function secondsLeft(idle: number, limit: number): number | null {
  const left = limit - idle;
  return left > WARN_SECONDS ? null : Math.max(0, Math.ceil(left));
}

/**
 * 마지막 입력부터 시간을 잰다. 게임이 만들어지기 전에 불러, 안내를 닫는 데 쓴 키를 게임이 받지 않게 먼저 듣는다.
 * playing은 지금 게임을 하는 중인지다. 첫 화면과 오프닝에서는 안내를 띄우지 않는다.
 */
export function watchIdle(limit: number, playing: () => boolean, onIdle: () => void): void {
  let last = performance.now();
  let wasPlaying = false;
  const box = element('div', 'idle-notice');
  const count = element('p', 'idle-count');
  box.setAttribute('role', 'alert');
  const frame = menuBox('idle-box');
  frame.append(
    element('p', '', '입력이 없어 곧 첫 화면으로 돌아갑니다.'),
    count,
    element('p', '', '계속하려면 아무 키나 눌러 주세요.'),
  );
  box.append(frame);
  box.hidden = true;
  document.body.append(box);

  const active = (event: Event): void => {
    if (event instanceof KeyboardEvent && event.repeat) return;
    if (event.type === 'mousemove' && event instanceof MouseEvent && Math.hypot(event.movementX, event.movementY) < MOUSE_SLOP) return;
    last = performance.now();
    if (box.hidden) return;
    box.hidden = true;
    if (event.type === 'mousemove') return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  for (const type of ['keydown', 'mousedown', 'mousemove', 'wheel', 'touchstart']) window.addEventListener(type, active, { capture: true, passive: false });

  window.setInterval(() => {
    // 오프닝을 보는 동안은 입력이 없으므로, 게임이 시작될 때부터 다시 잰다
    const now = playing();
    if (now && !wasPlaying) last = performance.now();
    wasPlaying = now;
    const idle = (performance.now() - last) / 1000;
    const left = now ? secondsLeft(idle, limit) : null;
    box.hidden = left === null;
    if (left !== null) count.textContent = String(left);
    if (idle < limit) return;
    last = performance.now();
    box.hidden = true;
    onIdle();
  }, 250);
}
