/**
 * 플레이테스트 기록을 브라우저의 localStorage에 둔다(2026-12-15). 판마다 한 항목이고 최근 50판만 남긴다.
 * localStorage를 쓸 수 없거나(시크릿 창, 차단, 가득 참) 깨진 값이 있어도 게임은 그대로 돌아야 하므로 모든 오류를 삼킨다.
 * 저장소는 넣어 줄 수 있어서(StorageLike) Node에서 테스트한다.
 */
import type { GameRecord } from './playRecord';

export const RECORDS_KEY = 'tory.playRecords.v1';
export const MAX_RECORDS = 50;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** 이 브라우저의 localStorage. 꺼내는 것부터 막혀 있으면 null이다 */
export function browserStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is GameRecord {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Partial<GameRecord>;
  return v.version === 1 && typeof v.id === 'string' && typeof v.startedAt === 'number' && Array.isArray(v.visits) && Array.isArray(v.downs) && Array.isArray(v.tainted);
}

/** 저장된 기록을 오래된 판부터 읽는다. 없거나 깨졌으면 빈 목록이다 */
export function loadRecords(storage: StorageLike | null = browserStorage()): GameRecord[] {
  if (!storage) return [];
  try {
    const parsed: unknown = JSON.parse(storage.getItem(RECORDS_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isRecord) : [];
  } catch {
    return [];
  }
}

/** 목록에서 같은 id의 판을 바꾸고(없으면 뒤에 더하고) 최근 50판만 남긴다 */
export function upsert(records: readonly GameRecord[], record: GameRecord): GameRecord[] {
  const next = records.some((each) => each.id === record.id) ? records.map((each) => (each.id === record.id ? record : each)) : [...records, record];
  return next.slice(-MAX_RECORDS);
}

/** 판 하나를 저장한다. 저장하지 못하면 false다 */
export function saveRecord(record: GameRecord, storage: StorageLike | null = browserStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(RECORDS_KEY, JSON.stringify(upsert(loadRecords(storage), record)));
    return true;
  } catch {
    return false;
  }
}

/** 모든 기록을 지운다 */
export function clearRecords(storage: StorageLike | null = browserStorage()): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(RECORDS_KEY);
    return true;
  } catch {
    return false;
  }
}
