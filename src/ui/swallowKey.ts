/**
 * 눌린 채인 키를 뗄 때까지, 그 키가 되풀이해 들어오는 것을 게임(Phaser의 키보드)이 받지 못하게 한다.
 * Phaser는 window에서 키를 듣는다. 캡처 단계에서 먼저 받아 멈춘다
 */
export function swallowUntilRelease(code: string): void {
  const block = (event: KeyboardEvent): void => {
    if (event.code !== code) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const release = (event: KeyboardEvent): void => {
    if (event.code !== code) return;
    block(event);
    done();
  };
  const done = (): void => {
    window.removeEventListener('keydown', block, true);
    window.removeEventListener('keyup', release, true);
    window.removeEventListener('blur', done);
  };
  window.addEventListener('keydown', block, true);
  window.addEventListener('keyup', release, true);
  window.addEventListener('blur', done);
}
