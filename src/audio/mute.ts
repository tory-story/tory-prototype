/**
 * 게임의 모든 소리를 끄는 스위치. 주소 끝에 ?mute=1을 붙이면 처음부터 소리가 나지 않는다.
 * 디버그 모드(?debug=1)에서 스크립트가 보낸 키로 움직일 때도 꺼진다(main.ts). Claude가 사용자의 브라우저에서 배포된 게임을 확인할 때
 * 나는 소리가 거슬린다는 지적을 받았다(2026-12-15). 소리를 낼 곳은 모두 여기를 본다(RoomScene, ui/opening.ts, ui/cutscene.ts, view/entranceView.ts).
 */
let muted = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mute') === '1';

export const isMuted = (): boolean => muted;

/** 지금부터 소리를 끈다. 새로고침할 때까지 다시 켜지 않는다. */
export function mute(): void {
  muted = true;
}
