import type { GameConfig } from '../config/defaults';
import { OPENING } from '../config/opening';
import { element } from './dom';
import { CAPTION_FONT, loadCaptionFont } from './opening';

/** 이름 둘레에 까는 어두운 바탕이 퍼지는 크기. 화면 폭에 대한 비율(vw)로 잰 가로와 세로 반지름이다. 자리값이다 */
const SHADE = { x: 26, y: 8 };

/**
 * 구역에 들어섰을 때 뜨는 이름(2026-12-17 개발 담당). 게임은 멈추지 않고 조작도 그대로라서, 토리와 몬스터를 가리지 않게 화면 위쪽에 띄우고
 * 이름 둘레만 어둡게 한다. 바탕과 글이 함께 나타났다가 함께 사라진다. 값은 config의 areaTitle에, 이름은 config/dialogue.ts의 AREA_TITLES에 있다.
 * 처음에는 새까만 화면에서 게임을 5초 남짓 멈추고 띄웠다(2026-12-16). 화면이 비치게 하자 멈춘 것이 드러나, 멈추지 않게 바꿨다
 */
export class AreaTitle {
  private readonly text = element('div', 'area-title');
  private time = 0;
  private done = false;

  constructor(name: string, { areaTitle }: GameConfig) {
    void loadCaptionFont();
    const t = OPENING.captions;
    const stop = (share: number, at: number): string => `rgba(0, 0, 0, ${(areaTitle.shade * share).toFixed(3)}) ${at}%`;
    this.text.textContent = name;
    Object.assign(this.text.style, {
      position: 'fixed',
      left: '50%',
      top: `${areaTitle.height * 100}vh`,
      transform: 'translate(-50%, -50%)',
      width: `${SHADE.x * 2}vw`,
      height: `${SHADE.y * 2}vw`,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: `radial-gradient(closest-side, ${stop(1, 0)}, ${stop(0.92, 30)}, ${stop(0.5, 62)}, ${stop(0.14, 86)}, ${stop(0, 100)})`,
      pointerEvents: 'none',
      zIndex: '4',
      fontFamily: `${CAPTION_FONT}, serif`,
      fontSize: `${t.size * 100}vw`,
      color: t.color,
      letterSpacing: '0.02em',
      textShadow: '0 0 0.6em #000, 0 0 0.25em #000',
      opacity: '0',
    });
    document.body.append(this.text);
  }

  get finished(): boolean {
    return this.done;
  }

  /** dt는 실제 시간(초)이다. 일시정지한 동안에는 0을 준다 */
  update(dt: number, { areaTitle }: GameConfig): void {
    if (this.done) return;
    this.time += dt;
    const { fadeInSeconds, fadeOutSeconds } = OPENING.captions;
    const left = fadeInSeconds + areaTitle.seconds + fadeOutSeconds - this.time;
    if (left <= 0) {
      this.finish();
      return;
    }
    this.text.style.opacity = Math.max(0, Math.min(1, this.time / fadeInSeconds, left / fadeOutSeconds)).toFixed(3);
  }

  finish(): void {
    this.done = true;
    this.text.remove();
  }
}
