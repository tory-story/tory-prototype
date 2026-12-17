import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { toPx } from '../physics/world';
import { surfacesAt } from '../rooms/mapSheet';
import type { TalkerData } from '../rooms/rooms';
import type { Simulation } from '../sim/simulation';
import { NARU_BOMB_KEYS, NARU_BOMB_SIZE, NARU_EYE, NARU_RUN_KEYS, NARU_RUN_SIZE, NARU_TALK_KEYS, NARU_TALK_SIZE, NARU_WALK_KEYS, NARU_WALK_SIZE } from './naruArt';

/**
 * 말을 거는 나루(대화하는 인물 가운데 역할 boss)를 연출 담당의 그림으로 그린다(2026-12-15).
 * 앉아 있을 때는 말 거는 그림 여덟 장으로, 1번 장(꼬리를 아래에 둔 모습)으로 있다가 설정의 무작위 간격마다 1→8번 장으로 꼬리를 들어 올리고
 * 8→1번 장으로 내린다. 그림은 오른쪽을 보므로, 앉아 있을 때는 토리가 오는 쪽(왼쪽)을 보게 뒤집는다.
 *
 * #2의 나루(ACT_ID)만 두 가지를 더 한다(2026-12-15 밤 연출 담당).
 * 1. 처음 화면에 잡히면 왼쪽 frames.naruWalkIn(m)에 서 있다가 오른쪽으로 천천히 걸어 와 지금 자리에 앉는다.
 * 2. 토리가 오른쪽의 덩굴 덫에 처음 묶인 뒤 풀려 깨어나면(회귀한 뒤 눈을 뜬 때도), 화면 안에서 일어나 덩굴 위를 뛰어넘고
 *    오른쪽 길을 빠르게 달려 다음 맵 쪽으로 사라진다. 나루가 화면 왼쪽 밖에 있으면 화면 왼쪽 끝에서 달려 들어온다(2026-12-15 밤 연출 담당).
 * 둘 다 그림만 움직이고, 말을 거는 자리(방 데이터의 인물 자리)는 그대로다. 사라진 뒤에는 머리 위 말풍선을 띄우지 않는다.
 * 걸어 왔는지와 사라졌는지는 회귀해도 남고, 오프닝을 거쳐 새 판이 열리면 지운다(resetNaruActs).
 */
const ACT_ID = 'scene-2-boss';
/** 그 나루가 지켜보는 덩굴 덫(rooms/giSection.ts의 TRAPS) */
const ACT_TRAP = 'scene-2-trap';

/** 걸어 들어오기를 마친 인물과 사라진 인물 */
const walkedIn = new Set<string>();
const gone = new Set<string>();
/** 토리가 그 나루 오른쪽의 덩굴 덫에 한 번 묶였는지. 묶였다 풀려 깨어나면 나루가 달려 나간다 */
const trapped = new Set<string>();

/** 새 판(오프닝 뒤)이 열릴 때 부른다 */
export function resetNaruActs(): void {
  walkedIn.clear();
  gone.clear();
  trapped.clear();
}

type Act = 'wait' | 'walk' | 'sit' | 'run' | 'gone';

interface Figure {
  image: Phaser.GameObjects.Image;
  data: TalkerData;
  act: Act;
  /** 그림이 선 자리(m) */
  x: number;
  y: number;
  /** 달리기 시작한 자리와, 뛰어넘을 덩굴의 왼쪽과 오른쪽 끝(m) */
  jump: { from: number; to: number } | null;
  /** 다음에 꼬리를 들 때까지 남은 시간(초). 드는 동안은 null */
  wait: number | null;
  /** 꼬리를 들기 시작한 뒤 지난 시간(초) */
  played: number;
  /** 걷거나 달린 시간(초). 그림을 넘기는 데 쓴다 */
  moved: number;
}

/** 이 인물을 그림으로 그리는지. 그림을 불러오지 못했거나 설정에서 끄면 코드로 그린 자리표시를 쓴다 */
export function drawsNaruTalk(scene: Phaser.Scene, data: TalkerData): boolean {
  return data.role === 'boss' && NARU_TALK_KEYS.length > 0 && NARU_TALK_KEYS.every((key) => scene.textures.exists(key));
}

export class NaruTalkView {
  private readonly scene: Phaser.Scene;
  private readonly sim: Simulation;
  private readonly figures: Figure[];
  /** 폭탄 기폭 장치를 누르는 중인 인물과 그 뒤 지난 시간(초, 2026-12-16 연출 담당). 다 누르면 말 거는 그림으로 돌아간다 */
  private readonly bombing = new Map<string, number>();

  constructor(scene: Phaser.Scene, sim: Simulation, talkers: readonly TalkerData[], depth: number) {
    this.scene = scene;
    this.sim = sim;
    const moves = NARU_WALK_KEYS.length > 0 && NARU_RUN_KEYS.length > 0 && [...NARU_WALK_KEYS, ...NARU_RUN_KEYS].every((key) => scene.textures.exists(key));
    this.figures = talkers.map((data) => {
      const acting = moves && data.id === ACT_ID;
      const act: Act = !acting ? 'sit' : gone.has(data.id) ? 'gone' : walkedIn.has(data.id) ? 'sit' : 'wait';
      return {
        image: scene.add.image(0, 0, NARU_TALK_KEYS[0]).setDepth(depth),
        data,
        act,
        x: data.x,
        y: data.y,
        jump: null,
        wait: null,
        played: Infinity,
        moved: 0,
      };
    });
    for (const figure of this.figures) if (figure.act === 'gone') this.leave(figure.data.id);
  }

  /** 떠난 인물에게 말을 걸 수 없게 한다(E 키 그림도 사라진다) */
  private leave(id: string): void {
    for (const talker of this.sim.talkers) if (talker.id === id) talker.away = true;
  }

  /** 이 인물의 그림이 떠나 없는지. 없으면 말풍선을 띄우지 않는다 */
  isGone(id: string): boolean {
    return this.figures.some((figure) => figure.data.id === id && figure.act === 'gone');
  }

  /** 그 인물이 기폭 장치를 꺼내 누르는 그림을 처음부터 넘긴다. 그림이 없으면 false를 준다 */
  startBomb(id: string): boolean {
    if (NARU_BOMB_KEYS.length === 0 || !NARU_BOMB_KEYS.every((key) => this.scene.textures.exists(key))) return false;
    if (!this.figures.some(({ data }) => data.id === id)) return false;
    this.bombing.set(id, 0);
    return true;
  }

  /** 기폭 그림을 다 넘기는 데 걸리는 시간(초) */
  static get bombSeconds(): number {
    return NARU_BOMB_KEYS.length * NARU_BOMB_SIZE.frameSeconds;
  }

  /** 설정을 끄면 숨기고 자리표시가 보이게 false를 준다 */
  update(dt: number, config: GameConfig): boolean {
    const { frames } = config;
    const shown = frames.naruTalk;
    for (const figure of this.figures) {
      if (!shown) {
        figure.image.setVisible(false);
        continue;
      }
      if (!frames.naruMove && figure.act !== 'sit' && figure.act !== 'gone') figure.act = 'sit';
      this.act(figure, dt, frames);
      this.place(figure, dt, frames);
    }
    return shown;
  }

  /** 나루가 할 일을 정하고 자리를 옮긴다 */
  private act(figure: Figure, dt: number, frames: GameConfig['frames']): void {
    const { data } = figure;
    if (figure.act === 'wait') {
      figure.x = data.x - frames.naruWalkIn;
      figure.y = this.groundAt(figure.x, data.y);
      if (this.onScreen(figure.x, figure.y)) figure.act = 'walk';
    } else if (figure.act === 'walk') {
      figure.moved += dt;
      figure.x = Math.min(data.x, figure.x + frames.naruWalkInSpeed * dt);
      figure.y = this.groundAt(figure.x, data.y);
      if (figure.x >= data.x) {
        figure.act = 'sit';
        figure.x = data.x;
        figure.y = data.y;
        walkedIn.add(data.id);
      }
    }
    if (figure.act === 'sit' && data.id === ACT_ID && frames.naruMove) {
      // 토리가 나루 오른쪽의 덩굴 덫에 묶인 것을 기억해 두었다가, 풀려 깨어나면 달려 나간다. 그 덫 하나만 본다. 오른쪽의 덫을 모두 보았더니,
      // 그 덫을 뛰어넘은 토리가 첫 전투 방의 덤불에 묶였을 때 나루가 거기까지 달려 나왔다(known-issues 217번)
      const trap = this.sim.hazards.traps.find((t) => t.data.id === ACT_TRAP);
      if (trap?.phase === 'holding') trapped.add(data.id);
      const free = !this.sim.hazards.bound && !this.sim.waking;
      if (trapped.has(data.id) && free && trap) {
        figure.act = 'run';
        figure.moved = 0;
        figure.jump = { from: trap.data.x - trap.data.width / 2 - 0.6, to: trap.data.x + trap.data.width / 2 + 0.6 };
        const left = this.scene.cameras.main.worldView.x / toPx(1);
        if (figure.x < left) {
          figure.x = left - 0.5;
          figure.y = this.groundAt(figure.x, figure.y);
        }
      }
    } else if (figure.act === 'run') {
      figure.moved += dt;
      figure.x += frames.naruRunSpeed * dt;
      const ground = this.groundAt(figure.x, figure.y);
      const jump = figure.jump;
      // 덩굴 위에서는 포물선으로 뛰어넘는다
      const t = jump ? (figure.x - jump.from) / (jump.to - jump.from) : -1;
      figure.y = t > 0 && t < 1 ? ground - frames.naruRunJump * 4 * t * (1 - t) : ground;
      // 화면 오른쪽 끝을 넘어가거나(비탈을 올라 위로 벗어나거나) 오래 달리면 사라진다
      const view = this.scene.cameras.main.worldView;
      if (toPx(figure.x - 1.5) > view.right || toPx(figure.y + 1) < view.y || figure.moved > 8) {
        figure.act = 'gone';
        gone.add(data.id);
        this.leave(data.id);
      }
    }
  }

  /** 지금 할 일에 맞는 그림과 크기로 놓는다 */
  private place(figure: Figure, dt: number, frames: GameConfig['frames']): void {
    const { image } = figure;
    image.setVisible(figure.act !== 'gone');
    if (figure.act === 'gone') return;
    // 말 거는 그림의 1px이 몇 m인지. 걷기와 뛰기 그림은 눈의 크기를 맞춰 같은 크기로 보이게 한다
    const talkScale = toPx(frames.naruTalkHeight) / NARU_TALK_SIZE.height;
    const bomb = this.bombing.get(figure.data.id);
    if (figure.act === 'sit' && bomb !== undefined) {
      const index = Math.floor(bomb / NARU_BOMB_SIZE.frameSeconds);
      if (index >= NARU_BOMB_KEYS.length) this.bombing.delete(figure.data.id);
      else {
        this.bombing.set(figure.data.id, bomb + dt);
        // 몸의 키를 말 거는 그림과 같게 맞춘다. 말 거는 그림처럼 토리가 오는 쪽(왼쪽)을 보게 뒤집는다
        const scale = (talkScale * NARU_BOMB_SIZE.talkBody) / NARU_BOMB_SIZE.body;
        image
          .setTexture(NARU_BOMB_KEYS[index])
          .setOrigin(NARU_BOMB_SIZE.centerX / NARU_BOMB_SIZE.width, NARU_BOMB_SIZE.feet / NARU_BOMB_SIZE.height)
          .setScale(-scale, scale)
          .setPosition(toPx(figure.x), toPx(figure.y));
        return;
      }
    }
    if (figure.act === 'sit') {
      image
        .setTexture(NARU_TALK_KEYS[this.frameOf(figure, dt, frames)])
        .setOrigin(frames.naruTalkCenterX / NARU_TALK_SIZE.width, NARU_TALK_SIZE.feet / NARU_TALK_SIZE.height)
        .setScale(-talkScale, talkScale)
        .setPosition(toPx(figure.x), toPx(figure.y));
      return;
    }
    const running = figure.act === 'run';
    const [keys, size, fps] = running ? [NARU_RUN_KEYS, NARU_RUN_SIZE, frames.naruRunFps] : [NARU_WALK_KEYS, NARU_WALK_SIZE, frames.naruWalkFps];
    const scale = (talkScale * NARU_EYE.talk) / NARU_EYE.move;
    const frame = figure.act === 'wait' ? 0 : Math.floor(figure.moved * fps) % keys.length;
    image
      .setTexture(keys[frame])
      .setOrigin(frames.naruMoveCenterX / size.width, size.feet / size.height)
      .setScale(scale, scale)
      .setPosition(toPx(figure.x), toPx(figure.y));
  }

  /** x(m)에서 near(m)에 가장 가까운 땅의 높이 */
  private groundAt(x: number, near: number): number {
    const tops = surfacesAt(this.sim.roomData.terrain, x);
    if (tops.length === 0) return near;
    return tops.reduce((best, y) => (Math.abs(y - near) < Math.abs(best - near) ? y : best));
  }

  /** (x, y)(m)가 화면 안에 있는지. margin(m)만큼 안쪽으로 들어와야 참이다 */
  private onScreen(x: number, y: number, margin = 0.5): boolean {
    const view = this.scene.cameras.main.worldView;
    const [px, py, m] = [toPx(x), toPx(y), toPx(margin)];
    return px > view.x + m && px < view.right - m && py > view.y && py < view.bottom;
  }

  /** 앉아 있을 때 이번 프레임에 보일 장(0부터). 올렸다 내리는 데 (장 수 × 2 - 1)장이 든다 */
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
