import { element } from './dom';

/**
 * 게임을 불러오는 동안 화면을 덮는 "불러오는 중"(2026-12-17). 남색 화면만 떠 있으면 고장 난 것으로 보인다.
 * 처음 것은 자바스크립트를 받기 전부터 보이게 index.html에 적혀 있고, 첫 화면의 그림이 준비되면 치운다(ui/startScreen.ts).
 * 모양(.boot-note)도 index.html에 있다.
 */
const ID = 'boot-note';

/** 얼마나 받았는지(0~1)를 글에 붙인다 */
const label = (share: number): string => `불러오는 중 ${Math.floor(Math.min(1, share) * 100)}%`;

export function hideBootNote(): void {
  document.getElementById(ID)?.remove();
}

/** 떠 있으면 글을 고치고, 없으면 새로 띄운다 */
export function showBootNote(share: number): void {
  let note = document.getElementById(ID);
  if (!note) {
    note = element('div', 'boot-note');
    note.id = ID;
    note.setAttribute('role', 'status');
    note.append(element('p', ''), element('i', ''));
    document.body.append(note);
  }
  const text = note.querySelector('p');
  if (text) text.textContent = label(share);
}
