/**
 * 플레이테스트 기록을 합치는 셈(2026-12-15). 보기 화면(ui/recordsView.ts)이 쓰고, Phaser와 브라우저를 쓰지 않는다.
 * 디버그 주소나 순간이동, 값 바꾼 주소로 연 판(tainted)은 합친 표에서 뺀다.
 */
import type { DownCause, GameRecord, MapVisit } from './playRecord';

/** 합친 표에 넣는 판. 정식으로 시작했고 끝난 판만이 아니라, 창을 닫은 판도 그때까지의 기록이 있으므로 넣는다 */
export function countable(records: readonly GameRecord[]): GameRecord[] {
  return records.filter((record) => record.tainted.length === 0);
}

/** 가운데 값. 비었으면 null이다 */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** 맵마다 머문 시간(ms). 들어간 때부터 다음 맵에 들어간 때(마지막 맵은 판이 끝난 때)까지를 더한다 */
export function dwellByMap(record: Pick<GameRecord, 'visits' | 'playMs'>): Map<string, number> {
  const result = new Map<string, number>();
  const { visits, playMs } = record;
  visits.forEach((visit: MapVisit, i) => {
    const until = visits[i + 1]?.t ?? Math.max(playMs, visit.t);
    result.set(visit.map, (result.get(visit.map) ?? 0) + Math.max(0, until - visit.t));
  });
  return result;
}

export interface MapRow {
  map: string;
  /** 이 맵에 들어간 판 수 */
  games: number;
  /** 판마다 이 맵에 머문 시간의 가운데 값(ms) */
  medianDwellMs: number;
  /** 모든 판을 합쳐 이 맵에서 쓰러진 수 */
  downs: number;
  /** 이 맵의 끊긴 다리에서 빠진 수 */
  bridgeFalls: number;
}

/** 맵마다 모든 판을 합친 표. 쓰러진 수가 많은 맵부터, 같으면 머문 시간이 긴 맵부터 놓는다 */
export function mapTable(records: readonly GameRecord[]): MapRow[] {
  const dwell = new Map<string, number[]>();
  const downs = new Map<string, number>();
  const falls = new Map<string, number>();
  for (const record of records) {
    for (const [map, ms] of dwellByMap(record)) dwell.set(map, [...(dwell.get(map) ?? []), ms]);
    for (const down of record.downs) downs.set(down.map, (downs.get(down.map) ?? 0) + 1);
    for (const fall of record.bridgeFalls) falls.set(fall.map, (falls.get(fall.map) ?? 0) + 1);
  }
  const maps = new Set([...dwell.keys(), ...downs.keys(), ...falls.keys()]);
  return [...maps]
    .map((map) => {
      const times = dwell.get(map) ?? [];
      return { map, games: times.length, medianDwellMs: median(times) ?? 0, downs: downs.get(map) ?? 0, bridgeFalls: falls.get(map) ?? 0 };
    })
    .sort((a, b) => b.downs - a.downs || b.medianDwellMs - a.medianDwellMs || a.map.localeCompare(b.map));
}

/** 원인마다 쓰러진 수 */
export function causeCounts(records: readonly GameRecord[]): Map<DownCause, number> {
  const counts = new Map<DownCause, number>();
  for (const record of records) for (const down of record.downs) counts.set(down.cause, (counts.get(down.cause) ?? 0) + 1);
  return counts;
}

/** 끝난 모습마다 판 수. 키는 endLabel이 쓰는 이름이다 */
export function endCounts(records: readonly GameRecord[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const record of records) {
    const key = endLabel(record);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

const CAUSE_NAMES: Readonly<Record<string, string>> = {
  boulder: '구르는 바위',
  trap: '덩굴 덫',
  vine: '날아오는 덩굴',
  guard: '경비 몬스터',
  pit: '구덩이',
  unknown: '알 수 없음',
  'duel:scene-8-duel': '첫 전투',
  'duel:scene-10-boss': '보스전',
};

export function causeLabel(cause: DownCause): string {
  return CAUSE_NAMES[cause] ?? (cause.startsWith('duel:') ? `싸움 ${cause.slice(5)}` : cause);
}

const WEAPON_NAMES: Readonly<Record<string, string>> = { hidden: '독니', heavy: '불', quick: '빠른 무기', cutter: '표창' };

export function weaponLabel(kind: string): string {
  return WEAPON_NAMES[kind] ?? kind;
}

/** 끝난 모습을 한 낱말로 */
export function endLabel(record: Pick<GameRecord, 'end' | 'finale'>): string {
  const { end } = record;
  if (!end) return '진행 중';
  switch (end.kind) {
    case 'ending':
      return `엔딩 ${end.id}`;
    case 'early':
      return end.where === 'duel' ? '빠른 엔딩(첫 전투)' : '빠른 엔딩(길)';
    case 'title':
      return '첫 화면으로 나감';
    case 'restart':
      return '처음부터 다시 함';
    case 'closed':
      return record.finale ? '엔딩 선택 전에 닫음' : '창을 닫음';
  }
}

/** 걸린 시간을 "12분 03초"로 */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes > 0 ? `${minutes}분 ${String(seconds).padStart(2, '0')}초` : `${seconds}초`;
}

/** 판 하나의 쓰러진 자리를 "gi-hall-3 (22.2, 8.1) 구르는 바위"로 */
export function describeDown(down: GameRecord['downs'][number]): string {
  return `${down.map} (${down.x.toFixed(1)}, ${down.y.toFixed(1)}) ${causeLabel(down.cause)}`;
}
