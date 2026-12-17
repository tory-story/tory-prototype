import type { GameConfig } from '../config/defaults';
import { LineCaption } from './introCaption';

/** 이 속말이 하려는 말을 토리가 이미 해냈는지. 참이 되면 떠 있던 줄은 걷히고 기다리던 줄은 버린다 */
export type Done = () => boolean;

interface Line {
  text: string;
  done: Done;
}

/**
 * 길에서 화면 아래 대사창에 차례로 뜨는 토리의 속말. 게임은 멈추지 않으므로, 플레이어가 속말보다 먼저 움직여 그 일을 해 버릴 수 있다.
 * 보라 덤불을 이미 부쉈는데 "독을 묻힌 공격 수단이 있으면 사라질 것 같아"가 계속 떠 있던 것처럼(2026-12-17), 때가 지난 말은 띄우지 않는다.
 * 그래서 속말을 더할 때는 무엇을 하면 필요 없어지는 말인지(done)를 꼭 함께 적는다(known-issues 219번).
 * 인물의 대화창과 같은 자리라, 대화가 시작되면 떠 있던 줄을 걷고 남은 줄은 대화가 끝난 뒤로 미룬다.
 */
export class SelfTalk {
  private shown: { caption: LineCaption; line: Line } | null = null;
  private waiting: Line[] = [];

  /** 띄웠거나 기다리는 줄이 있는지 */
  get busy(): boolean {
    return this.shown !== null || this.waiting.length > 0;
  }

  /** 지금 떠 있는 줄이 있는지 */
  get showing(): boolean {
    return this.shown !== null;
  }

  /** 기다리던 줄을 새 줄들로 바꾼다. 떠 있는 줄이 사라지면 차례로 뜬다 */
  say(texts: readonly string[], done: Done): void {
    this.waiting = texts.map((text) => ({ text, done }));
  }

  /** 떠 있던 줄과 기다리던 줄을 치우고 바로 띄운다 */
  sayNow(text: string, done: Done): void {
    this.clear();
    this.show({ text, done });
  }

  /** dt는 게임 시간(초)이다. talking은 인물의 대화창이 열려 있는지다 */
  update(dt: number, config: GameConfig, talking: boolean): void {
    if (this.shown) {
      const { caption, line } = this.shown;
      if (talking || line.done()) caption.dismiss();
      caption.update(dt, config);
      if (caption.finished) this.shown = null;
    }
    this.waiting = this.waiting.filter(({ done }) => !done());
    if (!this.shown && !talking) {
      const next = this.waiting.shift();
      if (next) this.show(next);
    }
  }

  clear(): void {
    this.shown?.caption.destroy();
    this.shown = null;
    this.waiting = [];
  }

  private show(line: Line): void {
    this.shown = { caption: new LineCaption(document.body, line.text), line };
  }
}
