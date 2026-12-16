/**
 * 판 기록을 쌓고 저장하는 묶음(2026-12-15). PlayRecorder가 쌓은 것을 바뀔 때마다, 그리고 플레이 시간으로 10초마다 localStorage에 적는다.
 * 창이 닫히는 때를 위해 flush()와 leave()를 따로 둔다. Phaser와 브라우저를 직접 쓰지 않고 저장소와 시계는 넣어 준다.
 */
import { PlayRecorder } from './playRecord';
import type { RecordEnd, Snapshot } from './playRecord';
import { browserStorage, saveRecord } from './recordStore';
import type { StorageLike } from './recordStore';

/** 바뀐 것이 없어도 플레이 시간이 이만큼(ms) 흐르면 한 번 적는다 */
const SAVE_EVERY_MS = 10_000;
/** 한 프레임이 길게 걸려도(탭을 떠났다 돌아옴) 플레이 시간에 이만큼(ms)까지만 더한다 */
const MAX_FRAME_MS = 1000;

export class PlayLog {
  private recorder: PlayRecorder;
  private sinceSave = 0;

  constructor(
    private readonly tainted: readonly string[],
    private readonly storage: StorageLike | null = browserStorage(),
    private readonly now: () => number = Date.now,
  ) {
    this.recorder = new PlayRecorder(this.now(), tainted);
    this.save();
  }

  get current(): PlayRecorder {
    return this.recorder;
  }

  /** 새 판을 시작한다. 끝나지 않은 판은 restart로 끝낸다 */
  begin(): void {
    this.recorder.finish({ kind: 'restart' }, this.now());
    this.save();
    this.recorder = new PlayRecorder(this.now(), this.tainted);
    this.sinceSave = 0;
    this.save();
  }

  advance(ms: number): void {
    const step = Math.min(ms, MAX_FRAME_MS);
    this.recorder.advance(step);
    this.sinceSave += step;
  }

  observe(snap: Snapshot, events: readonly string[]): void {
    this.recorder.observe(snap, events);
    if (this.recorder.takeChanged() || this.sinceSave >= SAVE_EVERY_MS) this.save();
  }

  chooseEnding(id: string): void {
    this.recorder.chooseEnding(id);
    this.save();
  }

  /** 판을 끝내고 적는다. 이미 끝난 판은 끝난 모습을 그대로 둔다 */
  leave(end: RecordEnd): void {
    this.recorder.finish(end, this.now());
    this.save();
  }

  /** 끝내지 않고 지금까지를 적는다(탭을 숨길 때) */
  flush(): void {
    this.save();
  }

  private save(): void {
    this.sinceSave = 0;
    saveRecord(this.recorder.record, this.storage);
  }
}

/** 이 주소로 연 판을 합친 표에서 뺄 까닭. 만들면서 한 판이 테스트 결과에 섞이지 않게 한다 */
export function taintOf(params: URLSearchParams, session: { debug: boolean; easy?: boolean; at?: unknown; scene?: number }): string[] {
  const reasons: string[] = [];
  if (session.debug) reasons.push('debug');
  // 이지 모드의 판은 보통 판의 난이도를 재는 표에 섞지 않는다
  if (session.easy) reasons.push('easy');
  if (session.at) reasons.push('at');
  if (session.scene !== undefined) reasons.push('scene');
  if (params.has('cfg')) reasons.push('cfg');
  return reasons;
}
