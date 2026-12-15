import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import type { TalkerData } from '../rooms/rooms';
import { NARU_TALK_KEYS, NARU_TALK_SIZE } from './naruArt';

/**
 * 말을 거는 나루(대화하는 인물 가운데 역할 boss)를 연출 담당의 그림 여덟 장으로 그린다(2026-12-15).
 * 1번 장(꼬리를 아래에 둔 모습)으로 서 있다가, 설정의 무작위 간격마다 1→8번 장으로 꼬리를 들어 올리고 8→1번 장으로 내린다.
 * 그림은 오른쪽을 보므로, 토리가 오는 쪽(왼쪽)을 보게 뒤집는다(자리표시 인물의 눈도 왼쪽을 봤다).
 */
interface Figure {
  image: Phaser.GameObjects.Image;
  data: TalkerData;
  /** 다음에 꼬리를 들 때까지 남은 시간(초). 드는 동안은 null */
  wait: number | null;
  /** 꼬리를 들기 시작한 뒤 지난 시간(초) */
  played: number;
}

/** 이 인물을 그림으로 그리는지. 그림을 불러오지 못했거나 설정에서 끄면 코드로 그린 자리표시를 쓴다 */
export function drawsNaruTalk(scene: Phaser.Scene, data: TalkerData): boolean {
  return data.role === 'boss' && NARU_TALK_KEYS.length > 0 && NARU_TALK_KEYS.every((key) => scene.textures.exists(key));
}

export class NaruTalkView {
  private readonly figures: Figure[];
  private placedFor = '';

  constructor(scene: Phaser.Scene, talkers: readonly TalkerData[], depth: number) {
    this.figures = talkers.map((data) => ({
      image: scene.add.image(0, 0, NARU_TALK_KEYS[0]).setDepth(depth),
      data,
      wait: null,
      played: Infinity,
    }));
  }

  get images(): Phaser.GameObjects.Image[] {
    return this.figures.map(({ image }) => image);
  }

  /** 설정을 끄면 숨기고 자리표시가 보이게 false를 준다 */
  update(dt: number, { frames }: GameConfig): boolean {
    const shown = frames.naruTalk;
    const place = `${frames.naruTalkHeight}|${frames.naruTalkCenterX}`;
    for (const figure of this.figures) {
      figure.image.setVisible(shown);
      if (!shown) continue;
      if (place !== this.placedFor) {
        const scale = toPx(frames.naruTalkHeight) / NARU_TALK_SIZE.height;
        figure.image
          .setOrigin(frames.naruTalkCenterX / NARU_TALK_SIZE.width, NARU_TALK_SIZE.feet / NARU_TALK_SIZE.height)
          .setScale(-scale, scale)
          .setPosition(toPx(figure.data.x), toPx(figure.data.y));
      }
      figure.image.setTexture(NARU_TALK_KEYS[this.frameOf(figure, dt, frames)]);
    }
    if (shown) this.placedFor = place;
    return shown;
  }

  /** 이번 프레임에 보일 장(0부터). 올렸다 내리는 데 (장 수 × 2 - 1)장이 든다 */
  private frameOf(figure: Figure, dt: number, frames: GameConfig['frames']): number {
    const count = NARU_TALK_KEYS.length;
    const steps = count * 2 - 1;
    const nextWait = (): number => {
      const [low, high] = [Math.min(frames.naruTalkMinSeconds, frames.naruTalkMaxSeconds), Math.max(frames.naruTalkMinSeconds, frames.naruTalkMaxSeconds)];
      return low + Math.random() * (high - low);
    };
    if (figure.wait === null && figure.played === Infinity) figure.wait = nextWait();
    if (figure.wait !== null) {
      figure.wait -= dt;
      if (figure.wait > 0) return 0;
      figure.wait = null;
      figure.played = 0;
    }
    figure.played += dt;
    const step = Math.floor(figure.played * frames.naruTalkFps);
    if (step >= steps) {
      figure.wait = nextWait();
      figure.played = Infinity;
      return 0;
    }
    return step < count ? step : steps - 1 - step;
  }

  destroy(): void {
    for (const { image } of this.figures) image.destroy();
  }
}
