import { TITLE } from '../config/title';

/** 잎 하나. 자리는 상자의 폭과 높이에 대한 비율이고, depth는 0(멀다)~1(가깝다)이다 */
interface Leaf {
  depth: number;
  x: number;
  y: number;
  phase: number;
  spin: number;
  turn: number;
}

/** 실루엣의 색. 배경 그림의 앞 실루엣 검정(src/art/ink.ts의 INK.black)과 같다 */
const SILHOUETTE = '#040803';
/** 미리 칠해 두는 잎 그림의 긴 변(px). 가까운 잎은 또렷하게, 먼 잎은 번지게 칠한다 */
const SPRITE = { near: 256, far: 128 } as const;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * 타이틀 화면에서 오프닝의 나뭇잎을 검은 실루엣으로 바람에 날린다(2026-12-15, 오프닝 씬에 맞춘 타이틀). 오프닝의 잎 전환과 같은 그림이다.
 * 잎은 왼쪽 밖에서 들어와 오른쪽 밖으로 나가며 위아래로 흔들리고 천천히 뒤집힌다. 먼 잎은 작고 느리고 흐리게 번진다.
 * 숫자는 config/title.ts의 leaves에 있고, 캔버스는 배경 그림과 로고 사이에 놓인다(startScreen.ts).
 * OS의 움직임 줄이기 설정이 켜져 있으면 날리지 않는다.
 */
export class TitleLeaves {
  readonly canvas = document.createElement('canvas');
  private readonly image = new Image();
  private sprites: { near: HTMLCanvasElement; far: HTMLCanvasElement } | null = null;
  private readonly leaves: Leaf[];
  private width = 0;
  private height = 0;
  private ratio = 1;
  private time = 0;
  private last = 0;
  private frame = 0;
  private running = false;

  constructor(leafUrl: string, className: string) {
    this.canvas.className = className;
    this.canvas.setAttribute('aria-hidden', 'true');
    this.image.addEventListener('load', () => (this.sprites = this.makeSprites()), { once: true });
    this.image.src = leafUrl;
    // 처음부터 화면 곳곳에 흩어 둬, 첫 잎이 들어올 때까지 빈 하늘을 기다리지 않게 한다
    const { count } = TITLE.leaves;
    this.leaves = Array.from({ length: count }, (_, i) => this.spawn((i + 0.5) / count, Math.random() * 1.2 - 0.1)).sort((a, b) => a.depth - b.depth);
  }

  /** 상자의 크기(CSS px)에 캔버스를 맞춘다 */
  resize(width: number, height: number): void {
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    this.width = width;
    this.height = height;
    this.canvas.width = Math.max(1, Math.round(width * this.ratio));
    this.canvas.height = Math.max(1, Math.round(height * this.ratio));
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.draw();
  }

  start(): void {
    if (this.running || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.running = true;
    this.last = performance.now();
    const tick = (now: number): void => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      this.step(dt);
      this.draw();
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.frame);
  }

  private spawn(depth: number, x: number): Leaf {
    return {
      depth,
      x,
      y: 0.06 + Math.random() * 0.62,
      phase: Math.random() * Math.PI * 2,
      spin: (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.5),
      turn: 0.5 + Math.random() * 0.9,
    };
  }

  /** 잎 그림을 검게 칠한 두 장. 먼 잎의 것은 화면에서 blur(px)만큼 번지도록 그림 크기에 맞춰 번지게 칠한다 */
  private makeSprites(): { near: HTMLCanvasElement; far: HTMLCanvasElement } {
    const { size, blur } = TITLE.leaves;
    const paint = (longest: number, spread: number): HTMLCanvasElement => {
      const { naturalWidth: w, naturalHeight: h } = this.image;
      const scale = longest / Math.max(w, h);
      const pad = Math.ceil(spread * 3);
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(w * scale) + pad * 2;
      canvas.height = Math.ceil(h * scale) + pad * 2;
      const g = canvas.getContext('2d');
      if (!g) return canvas;
      // 캔버스의 filter를 모르는 브라우저(사파리)에서는 번지지 않은 채로 칠한다
      if (spread > 0 && 'filter' in g) g.filter = `blur(${spread}px)`;
      g.drawImage(this.image, pad, pad, w * scale, h * scale);
      g.filter = 'none';
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = SILHOUETTE;
      g.fillRect(0, 0, canvas.width, canvas.height);
      return canvas;
    };
    // 1080px 높이에서 먼 잎의 긴 변은 size[0] × 1080px이고, 그만큼 줄여 그릴 때 blur px로 번지려면 그림에서는 그 배율로 나눈 만큼 번져야 한다
    const farOnScreen = size[0] * 1080;
    return { near: paint(SPRITE.near, 0), far: paint(SPRITE.far, (blur * SPRITE.far) / farOnScreen) };
  }

  private step(dt: number): void {
    const { speed } = TITLE.leaves;
    this.time += dt;
    // 바람이 세졌다 약해진다
    const gust = 1 + 0.35 * Math.sin(this.time * 0.45) + 0.15 * Math.sin(this.time * 1.7);
    let respawned = false;
    for (let i = 0; i < this.leaves.length; i += 1) {
      const leaf = this.leaves[i];
      leaf.x += lerp(speed[0], speed[1], leaf.depth) * gust * dt;
      leaf.y += 0.006 * dt;
      if (leaf.x > 1.12) {
        this.leaves[i] = this.spawn(Math.random(), -0.12 - Math.random() * 0.35);
        respawned = true;
      }
    }
    if (respawned) this.leaves.sort((a, b) => a.depth - b.depth);
  }

  private draw(): void {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.sprites || this.width <= 0) return;
    const { size, alpha } = TITLE.leaves;
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    for (const leaf of this.leaves) {
      const t = this.time;
      const near = leaf.depth >= 0.5;
      const sprite = near ? this.sprites.near : this.sprites.far;
      const longest = lerp(size[0], size[1], leaf.depth) * this.height;
      const scale = longest / (near ? SPRITE.near : SPRITE.far);
      const bob = Math.sin(t * (0.7 + leaf.turn * 0.3) + leaf.phase) * 0.025 * (0.5 + leaf.depth);
      // 잎이 뒤집히며 납작해진다. 다 납작해지면 사라져 보이므로 가장 얇을 때도 0.2는 남긴다
      const turning = Math.cos(t * leaf.turn + leaf.phase);
      const flat = Math.sign(turning || 1) * Math.max(0.2, Math.abs(turning));
      g.save();
      g.globalAlpha = lerp(alpha[0], alpha[1], leaf.depth);
      g.translate(leaf.x * this.width, (leaf.y + bob) * this.height);
      g.rotate(leaf.phase + t * leaf.spin + Math.sin(t * 1.3 + leaf.phase) * 0.35);
      g.scale(flat * scale, scale);
      g.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
      g.restore();
    }
  }
}
