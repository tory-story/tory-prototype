import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import { PARALLAX_SETS } from '../config/parallax';
import { toPx } from '../physics/world';
import type { RoomData } from '../rooms/rooms';

/** 맵 그림의 네모(px) */
export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 오프닝 뒤 첫 판의 줌(2026-12-15 연출 담당). 판이 열리면 화면을 토리 쪽으로 당겨(설정의 intro.zoom) 시작하고,
 * 토리가 시작 자리에서 오른쪽으로 intro.zoomOutAfter(m)만큼 가면(허수아비 조금 앞) intro.zoomOutSeconds초에 걸쳐 원래 화면으로 넓힌다.
 * 카메라가 토리를 따라가는 방식(view/camera.ts)은 그대로이고 화면의 배율만 바뀐다. 당긴 화면은 맵 그림(bounds) 밖으로 나가지 않게 민다.
 * 넓히기 시작하면 왼쪽으로 돌아가도 다시 당기지 않고, 원래 화면이 되면 끝난다.
 */
export class IntroZoom {
  private readonly camera: Phaser.Cameras.Scene2D.Camera;
  private readonly bounds: PixelRect | null;
  private startX: number | null = null;
  /** 넓히기 시작한 뒤 지난 시간(초). 시작 전에는 null */
  private outFor: number | null = null;
  private done = false;

  constructor(camera: Phaser.Cameras.Scene2D.Camera, bounds: PixelRect | null) {
    this.camera = camera;
    this.bounds = bounds;
  }

  /** 끝났으면(원래 화면이 됐으면) true */
  get finished(): boolean {
    return this.done;
  }

  /** x는 토리 몸통의 가로 자리(m), dt는 게임 시간(초)이다 */
  update(x: number, dt: number, { intro }: GameConfig): void {
    if (this.done) return;
    if (!intro.enabled) {
      this.finish();
      return;
    }
    if (this.startX === null) this.startX = x;
    if (this.outFor === null && x - this.startX >= intro.zoomOutAfter) this.outFor = 0;
    if (this.outFor !== null) this.outFor += dt;
    const t = this.outFor === null ? 0 : Math.min(1, this.outFor / Math.max(intro.zoomOutSeconds, 1e-3));
    const eased = t * t * (3 - 2 * t);
    this.camera.setZoom(1 + (Math.max(1, intro.zoom) - 1) * (1 - eased));
    if (t >= 1) this.finish();
  }

  /**
   * 카메라가 토리를 따라간 뒤에 부른다. 당긴 화면(worldView)이 맵 그림 밖으로 나가면 안쪽으로 민다.
   * 카메라는 프레임마다 따라갈 자리에 다시 놓이므로(centerOn) 민 것이 쌓이지 않는다.
   */
  confine(): void {
    if (this.done || !this.bounds) return;
    const { camera, bounds } = this;
    const w = camera.width / camera.zoom;
    const h = camera.height / camera.zoom;
    const cx = camera.scrollX + camera.width / 2;
    const cy = camera.scrollY + camera.height / 2;
    const clamp = (v: number, low: number, high: number): number => (low > high ? (low + high) / 2 : Math.min(high, Math.max(low, v)));
    const nx = clamp(cx, bounds.x + w / 2, bounds.x + bounds.width - w / 2);
    const ny = clamp(cy, bounds.y + h / 2, bounds.y + bounds.height - h / 2);
    camera.setScroll(camera.scrollX + nx - cx, camera.scrollY + ny - cy);
  }

  private finish(): void {
    this.done = true;
    this.camera.setZoom(1);
  }
}

/**
 * 시작 자리(m)가 든 맵 그림의 네모(px). 그 그림이 패럴랙스 세트(config/parallax.ts)에 들면 세트의 그림을 모두 합친 네모다.
 * 맵 그림이 없으면 null이고, 그러면 당긴 화면을 밀지 않는다.
 */
export function introBounds(room: RoomData, at: { x: number; y: number }): PixelRect | null {
  const pictures = room.backdrops ?? [];
  const here = pictures.find(({ x, y, width, height }) => at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height);
  if (!here) return null;
  const set = PARALLAX_SETS.find(({ pictures: files }) => files.includes(here.file));
  const parts = set ? pictures.filter(({ file }) => set.pictures.includes(file)) : [here];
  const left = Math.min(...parts.map(({ x }) => x));
  const top = Math.min(...parts.map(({ y }) => y));
  const right = Math.max(...parts.map(({ x, width }) => x + width));
  const bottom = Math.max(...parts.map(({ y, height }) => y + height));
  return { x: toPx(left), y: toPx(top), width: toPx(right - left), height: toPx(bottom - top) };
}

/**
 * 오프닝 뒤 눈을 뜰 때의 흐림과 흔들림(2026-12-16 연출 담당). 게임 화면(canvas)이 흐렸다가 intro.blurSeconds초에 걸쳐 선명해지고,
 * 그동안 천천히 흔들거리며 기운다. 흔들림도 흐림과 함께 잦아든다. 끝나면 화면의 모양을 원래대로 돌린다.
 */
export class IntroWake {
  private readonly canvas: HTMLCanvasElement;
  private time = 0;
  private done = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  get finished(): boolean {
    return this.done;
  }

  /** dt는 게임 시간(초)이다 */
  update(dt: number, { intro }: GameConfig): void {
    if (this.done) return;
    this.time += dt;
    const seconds = Math.max(intro.blurSeconds, 1e-3);
    const left = intro.enabled ? Math.max(0, 1 - this.time / seconds) : 0;
    if (left <= 0) {
      this.reset();
      return;
    }
    // 처음에는 오래 흐리다가 끝에서 빨리 걷힌다
    const fade = left * left * (3 - 2 * left);
    const phase = this.time * intro.swayHz * Math.PI * 2;
    const x = intro.swayPx * fade * Math.sin(phase);
    const y = intro.swayPx * 0.4 * fade * Math.sin(phase * 0.7 + 1);
    const angle = intro.swayDegrees * fade * Math.sin(phase * 0.8 + 0.5);
    this.canvas.style.filter = `blur(${(intro.blurPx * fade).toFixed(2)}px)`;
    this.canvas.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${angle.toFixed(3)}deg) scale(${(1 + 0.03 * fade).toFixed(4)})`;
  }

  reset(): void {
    this.done = true;
    this.canvas.style.filter = '';
    this.canvas.style.transform = '';
  }
}
