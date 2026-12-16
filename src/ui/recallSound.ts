import { isMuted } from '../audio/mute';
import { OPENING } from '../config/opening';
import { fadeTick, openWatch, playTapeSound, startTick } from './rewindScene';
import type { Tick, WatchSound } from './rewindScene';

/** 되감는 소리의 가장 짧은 길이(초). 이보다 짧으면 처음과 끝의 잦아듦이 겹친다 */
const TAPE_SHORTEST = 0.35;

/**
 * 싸움의 위기와 되감기에서 코드로 만들어 트는 소리(sim/recall.ts). 시간을 재는 동안의 째깍 소리와 테이프를 감는 소리다.
 * 소리 장치를 여는 데 60~180ms가 걸려, 위기가 열리거나 잔상을 고른 순간에 열면 화면이 멈춘다(known-issues 202번). 그래서 장치 하나를 열어 두고 이어 쓴다.
 * prepare를 부르지 않았으면 처음 소리를 낼 때 연다. 소리를 낼 수 없으면 소리 없이 지나간다.
 */
export class RecallSound {
  /** 아직 열지 않았으면 undefined, 열 수 없으면 null */
  private opened: WatchSound | null | undefined;
  private ticking: Tick | null = null;

  /** 소리 장치를 열고 째깍 소리를 만들어 둔다. 화면이 잠깐 멈춰도 보이지 않을 때 부른다 */
  prepare(): void {
    if (this.opened === undefined) this.opened = open();
  }

  /** 째깍 소리를 켜고 끈다. 끄면 짧게 잦아든다 */
  tick(on: boolean, volume: number): void {
    if (on && !this.ticking) {
      const opened = this.wake();
      if (opened) this.ticking = startTick(volume, opened);
    } else if (!on && this.ticking) {
      fadeTick(this.ticking, 0.1);
      this.ticking = null;
    }
  }

  /** 테이프를 감는 소리를 seconds초 동안 낸다 */
  tape(seconds: number): void {
    const opened = this.wake();
    if (opened) playTapeSound(Math.max(TAPE_SHORTEST, seconds), OPENING.rewind.volume, opened.context);
  }

  destroy(): void {
    void this.opened?.context.close().catch(() => undefined);
    this.opened = null;
    this.ticking = null;
  }

  /** 키를 누르기 전에 연 장치는 브라우저가 재워 두므로 소리를 내기 전에 깨운다 */
  private wake(): WatchSound | null {
    this.prepare();
    const opened = this.opened ?? null;
    if (opened?.context.state === 'suspended') void opened.context.resume().catch(() => undefined);
    return opened;
  }
}

function open(): WatchSound | null {
  if (isMuted()) return null;
  try {
    return openWatch();
  } catch {
    return null;
  }
}
