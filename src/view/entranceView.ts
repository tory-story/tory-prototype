import type Phaser from 'phaser';
import { isMuted } from '../audio/mute';

/**
 * 보스전 결투장에 들어서는 통로 연출(2026-12-15, sim/arenaEntrance.ts). 화면이 깜깜한 동안 어두운 통로를 걷는다. 끝의 밝은 문이 점점 다가오고,
 * 양쪽 벽의 횃불이 지나간다. 관중 소리는 RoomScene이 되풀이하는 소리(crowd)로 낸다.
 *
 * 연출 담당이 장면을 영상으로 만들어 오면 src/assets/arena-entrance/에 passage.mp4(또는 .webm)로 넣는다. 그러면 이 그림 대신
 * 그 영상을 화면 가득 튼다(오프닝 영상과 같은 방법, ui/opening.ts). 영상의 길이에 맞추려면 튜닝 패널의 보스전 들어서기 > 통로를 걷는 시간을 바꾼다.
 */
const FILES = import.meta.glob<string>('../assets/arena-entrance/*.{mp4,webm}', { eager: true, query: '?url&no-inline', import: 'default' });
const VIDEO = Object.values(FILES)[0] ?? null;

/** 오프닝과 회귀 연출(view/wakeView.ts, 2001)보다 위에 그린다 */
const DEPTH = 2002;
/** 통로의 모습. 벽과 바닥의 색, 횃불 수, 끝의 문 크기(화면 높이에 대한 비율, 처음과 끝). 자리값이다 */
const LOOK = {
  wall: 0x15110e,
  floor: 0x1d1813,
  seam: 0x2a221b,
  torch: 0xffa040,
  light: 0xfff2d0,
  torches: 4,
  doorFrom: 0.12,
  doorTo: 0.95,
  /** 처음과 끝에 통로가 검은 화면에서 떠오르고 가라앉는 시간(통로 비율) */
  edge: 0.12,
};

export class EntranceView {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly scene: Phaser.Scene;
  private video: HTMLVideoElement | null = null;
  private time = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.graphics = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH);
  }

  /** 화면 크기(게임 px). 창 크기가 바뀌면 달라지므로 그릴 때마다 읽는다(ui/viewFit.ts) */
  private get width(): number {
    return this.scene.scale.width;
  }

  private get height(): number {
    return this.scene.scale.height;
  }

  /** passage는 통로를 걸은 비율(0~1)이고, 통로가 아니면 null이다 */
  update(passage: number | null, dt: number): void {
    this.time += dt;
    const g = this.graphics;
    g.clear();
    if (passage === null) {
      this.stopVideo();
      return;
    }
    if (VIDEO) {
      this.playVideo(passage);
      return;
    }
    this.drawPassage(passage);
  }

  /** 깜깜한 화면 위에 소실점이 가운데인 통로를 그린다. 걸을수록 끝의 문이 커지고 횃불이 화면 밖으로 지나간다. */
  private drawPassage(passage: number): void {
    const g = this.graphics;
    const { width: w, height: h } = this;
    const fade = Math.min(1, passage / LOOK.edge, (1 - passage) / LOOK.edge);
    const cx = w / 2;
    const cy = h * 0.52;
    const door = h * (LOOK.doorFrom + (LOOK.doorTo - LOOK.doorFrom) * passage * passage);
    const doorW = door * 0.55;
    // 바닥과 양쪽 벽(문 둘레에서 화면 가장자리로 벌어지는 사다리꼴)
    g.fillStyle(LOOK.wall, fade);
    g.fillTriangle(0, 0, cx - doorW / 2, cy - door / 2, 0, h);
    g.fillTriangle(cx - doorW / 2, cy - door / 2, cx - doorW / 2, cy + door / 2, 0, h);
    g.fillTriangle(w, 0, cx + doorW / 2, cy - door / 2, w, h);
    g.fillTriangle(cx + doorW / 2, cy - door / 2, cx + doorW / 2, cy + door / 2, w, h);
    g.fillStyle(LOOK.floor, fade);
    g.fillTriangle(0, h, cx - doorW / 2, cy + door / 2, cx + doorW / 2, cy + door / 2);
    g.fillTriangle(0, h, w, h, cx + doorW / 2, cy + door / 2);
    // 바닥의 이음매가 문 쪽으로 모인다
    g.lineStyle(2, LOOK.seam, fade);
    for (let i = -3; i <= 3; i += 1) g.lineBetween(cx + (i * doorW) / 6, cy + door / 2, cx + i * w * 0.22, h);
    // 양쪽 벽의 횃불. 걸을수록 문에서 화면 가장자리로 지나간다
    for (let i = 0; i < LOOK.torches; i += 1) {
      const depth = (((i / LOOK.torches + passage * 1.6) % 1) + 1) % 1;
      const s = depth * depth;
      for (const side of [-1, 1]) {
        const x = cx + side * (doorW / 2 + (w / 2 - doorW / 2) * s);
        const y = cy - door * 0.15 - h * 0.25 * s;
        const flicker = 0.75 + 0.25 * Math.sin(this.time * 17 + i * 3 + side);
        const r = 4 + 40 * s;
        g.fillStyle(LOOK.torch, 0.12 * fade * flicker);
        g.fillCircle(x, y, r * 3);
        g.fillStyle(LOOK.torch, 0.7 * fade * flicker);
        g.fillCircle(x, y, r * 0.35);
      }
    }
    // 끝의 밝은 문. 테두리에 빛이 번진다
    for (let i = 3; i >= 1; i -= 1) {
      g.fillStyle(LOOK.light, (0.08 * fade) / i);
      g.fillRect(cx - doorW / 2 - i * 14, cy - door / 2 - i * 14, doorW + i * 28, door + i * 28);
    }
    g.fillStyle(LOOK.light, 0.9 * fade);
    g.fillRect(cx - doorW / 2, cy - door / 2, doorW, door);
  }

  /** 연출 담당의 통로 영상을 화면 가득 튼다. 통로가 시작될 때 처음부터 튼다. */
  private playVideo(passage: number): void {
    if (!this.video && VIDEO) {
      const video = document.createElement('video');
      video.src = VIDEO;
      video.muted = isMuted();
      video.playsInline = true;
      Object.assign(video.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', objectFit: 'cover', background: '#000', zIndex: '50', pointerEvents: 'none' });
      document.body.appendChild(video);
      void video.play().catch(() => undefined);
      this.video = video;
    }
    if (this.video) this.video.style.opacity = String(Math.min(1, passage / LOOK.edge, (1 - passage) / LOOK.edge));
  }

  private stopVideo(): void {
    this.video?.remove();
    this.video = null;
  }

  destroy(): void {
    this.stopVideo();
    this.graphics.destroy();
  }
}
