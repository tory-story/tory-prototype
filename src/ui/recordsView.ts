import { clearRecords, loadRecords } from '../records/recordStore';
import {
  causeCounts,
  causeLabel,
  countable,
  describeDown,
  endCounts,
  endLabel,
  formatDuration,
  mapTable,
  placeLabel,
  weaponLabel,
} from '../records/recordStats';
import type { GameRecord } from '../records/playRecord';
import { button, element } from './dom';
import './recordsView.css';

/**
 * 플레이테스트 기록 보기(주소에 ?records=1). 게임 대신 이 화면이 뜬다. 이 브라우저의 localStorage에 남은 최근 판을 읽어
 * 판마다 한 줄, 맵마다 모든 판을 합친 표를 보여 주고, 전체 기록을 JSON으로 복사하게 한다(2026-12-15 개발 담당 결정).
 * 합친 표에는 디버그 주소나 순간이동, 값을 바꾼 주소로 연 판을 넣지 않는다.
 * 게임의 style.css도 함께 걸리므로 클래스 이름은 모두 records로 시작하게 짓는다(known-issues 144번).
 */
export function showRecords(root: HTMLElement): void {
  document.documentElement.classList.add('records-page');
  document.title = '플레이테스트 기록';
  const host = element('div', '');
  root.append(host);
  render(host);
}

function render(root: HTMLElement): void {
  const records = loadRecords();
  const counted = countable(records);
  const page = element('main', 'records');
  page.append(element('h1', '', '플레이테스트 기록'));
  const excluded = records.length - counted.length;
  page.append(
    element(
      'p',
      'records-lead',
      records.length === 0
        ? '이 브라우저에 남은 기록이 없습니다. 게임을 한 판 하면 이곳에 쌓입니다.'
        : `이 브라우저에 최근 ${records.length}판이 남아 있습니다.${excluded > 0 ? ` 디버그나 주소 값을 바꿔 연 ${excluded}판은 전체 결과와 장소별 기록에서 뺐습니다.` : ''}`,
    ),
  );
  page.append(toolbar(root, records));
  if (records.length > 0) {
    page.append(summary(counted), mapSection(counted), gameSection(records));
  }
  root.replaceChildren(page);
}

function toolbar(root: HTMLElement, records: readonly GameRecord[]): HTMLElement {
  const bar = element('div', 'records-bar');
  const note = element('p', 'records-note');
  note.setAttribute('role', 'status');
  const copyBox = element('textarea', 'records-copy');
  copyBox.readOnly = true;
  copyBox.hidden = true;

  const copy = button('기록 JSON 복사', 'records-button', () => {
    const text = JSON.stringify(loadRecords(), null, 2);
    const done = (): void => {
      note.textContent = `${records.length}판의 기록을 복사했습니다.`;
    };
    const fallback = (): void => {
      copyBox.value = text;
      copyBox.hidden = false;
      copyBox.select();
      note.textContent = '복사하지 못했습니다. 아래 내용을 직접 복사해 주세요.';
    };
    if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  });
  copy.disabled = records.length === 0;

  const clear = button('기록 지우기', 'records-button records-clear', () => {
    bar.replaceChildren(confirmClear(root, records.length));
  });
  clear.disabled = records.length === 0;

  bar.append(copy, clear, note, copyBox);
  return bar;
}

function confirmClear(root: HTMLElement, count: number): HTMLElement {
  const row = element('div', 'records-confirm');
  row.append(
    element('p', '', `이 브라우저의 기록 ${count}판을 지웁니다. 되돌릴 수 없습니다.`),
    button('지우기', 'records-button records-clear', () => {
      clearRecords();
      render(root);
    }),
    button('그대로 두기', 'records-button', () => render(root)),
  );
  return row;
}

function summary(records: readonly GameRecord[]): HTMLElement {
  const section = element('section', 'records-section');
  section.append(element('h2', '', '전체 결과'));
  if (records.length === 0) {
    section.append(element('p', '', '합칠 판이 없습니다.'));
    return section;
  }
  const downs = records.reduce((sum, record) => sum + record.downs.length, 0);
  const falls = records.reduce((sum, record) => sum + record.bridgeFalls.length, 0);
  section.append(element('p', '', `${records.length}판에서 ${downs}번 쓰러졌고(한 판에 평균 ${(downs / records.length).toFixed(1)}번), 끊긴 다리에서 ${falls}번 빠졌습니다.`));
  const list = element('ul', 'records-list');
  for (const [label, count] of [...endCounts(records)].sort((a, b) => b[1] - a[1])) list.append(element('li', '', `${label} ${count}판`));
  section.append(element('h3', '', '끝난 모습'), list);
  const causes = element('ul', 'records-list');
  for (const [cause, count] of [...causeCounts(records)].sort((a, b) => b[1] - a[1])) causes.append(element('li', '', `${causeLabel(cause)} ${count}번`));
  if (causes.childElementCount > 0) section.append(element('h3', '', '쓰러진 이유'), causes);
  return section;
}

function mapSection(records: readonly GameRecord[]): HTMLElement {
  const section = element('section', 'records-section');
  section.append(element('h2', '', '장소별 기록'));
  const rows = mapTable(records);
  if (rows.length === 0) {
    section.append(element('p', '', '합칠 판이 없습니다.'));
    return section;
  }
  section.append(
    table(
      ['장소', '들어간 판', '머문 시간(중앙값)', '쓰러진 수', '다리에서 빠진 수'],
      rows.map((row) => [`${placeLabel(row.map)} (${row.map})`, String(row.games), formatDuration(row.medianDwellMs), String(row.downs), String(row.bridgeFalls)]),
    ),
  );
  return section;
}

function gameSection(records: readonly GameRecord[]): HTMLElement {
  const section = element('section', 'records-section');
  section.append(element('h2', '', '판별 기록'));
  const rows = [...records].reverse().map((record) => {
    const start = new Date(record.startedAt);
    const when = `${start.getMonth() + 1}월 ${start.getDate()}일 ${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`;
    const picks = record.picks?.kinds.map(weaponLabel).join(', ') || '없음';
    const downs = record.downs.length === 0 ? '없음' : `${record.downs.length}번: ${record.downs.map(describeDown).join(' / ')}`;
    const weapons = record.weapons.length === 0 ? '없음' : record.weapons.map((weapon) => weaponLabel(weapon.kind)).join(', ');
    const duels = record.duels.length === 0 ? '없음' : record.duels.map(duelText).join(' / ');
    const mark = record.tainted.length > 0 ? ` (결과에서 뺌: ${record.tainted.join(', ')})` : '';
    return [`${when}${mark}`, formatDuration(record.playMs), endLabel(record), downs, weapons, picks, duels];
  });
  section.append(table(['시작', '걸린 시간', '끝난 모습', '쓰러진 곳과 이유', '얻은 무기', '보스전에 맡긴 무기', '싸움'], rows));
  return section;
}

function duelText(duel: GameRecord['duels'][number]): string {
  const name = causeLabel(`duel:${duel.id}`);
  const result = { won: '이김', cut: '쓰러져 꼬리를 자름', lost: '탈락', reset: '끊김' }[duel.result ?? 'reset'];
  const seconds = duel.endT === null ? '' : ` ${formatDuration(duel.endT - duel.startT)}`;
  return `${name}${seconds} ${result}, 다친 수 ${duel.hurt}`;
}

function table(head: string[], rows: string[][]): HTMLElement {
  const wrap = element('div', 'records-table');
  const tableEl = element('table', '');
  const header = element('tr', '');
  for (const cell of head) header.append(element('th', '', cell));
  const thead = element('thead', '');
  thead.append(header);
  tableEl.append(thead);
  const body = element('tbody', '');
  for (const row of rows) {
    const tr = element('tr', '');
    for (const cell of row) tr.append(element('td', '', cell));
    body.append(tr);
  }
  tableEl.append(body);
  wrap.append(tableEl);
  return wrap;
}
