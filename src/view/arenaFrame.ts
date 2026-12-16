import type Phaser from 'phaser';
import { ARENA_ART, PILLAR } from '../config/arenaLook';
import { toPx } from '../physics/world';
import type { BackdropData } from '../rooms/rooms';
import { stageOf } from './arenaCamera';
import { backdropSource } from './backdrops';

/**
 * 보스전 싸움터의 양옆을 막는 검은 철골(2026-12-17). 결투장 그림의 오른쪽 끝에 그려진 철골을 오려 양쪽에 마주 세우고, 그 바깥은 검게 덮는다.
 * 싸움터의 끝이 어디인지 보여 주면서, 왼쪽의 접수대와 경기 진행자와 옆문을 화면에서 가린다. 맵 끝의 검은 구조물이라 토리와 보스보다 앞에 그린다
 * (CLAUDE.md의 10번). 자리는 config/arenaLook.ts의 PILLAR에 있다.
 */
const KEY = 'arena-pillar';
/** 토리와 보스와 체력바(30)보다 앞, 들어서는 장면의 어둠(58)과 키 그림(48)보다 뒤다 */
const DEPTH = 31;
/** 철골 바깥을 덮는 폭과, 그림 위아래로 더 덮는 높이(m) */
const COVER = { width: 30, above: 3, below: 6 };

export class ArenaFrame {
  private readonly parts: Phaser.GameObjects.GameObject[] = [];
  private shown = true;

  constructor(scene: Phaser.Scene, picture: BackdropData | null, fight: { left: number; right: number; floorY: number } | null) {
    if (!picture || !fight || !paintPillar(scene)) return;
    const stage = stageOf(picture, fight);
    const tall = picture.height + COVER.above + COVER.below;
    for (const side of [-1, 1] as const) {
      const x = side < 0 ? stage.left : stage.right;
      this.parts.push(
        scene.add
          .rectangle(toPx(x), toPx(picture.y - COVER.above), toPx(COVER.width), toPx(tall), PILLAR.color)
          .setOrigin(side < 0 ? 1 : 0, 0)
          .setDepth(DEPTH),
        scene.add
          .image(toPx(x), toPx(picture.y), KEY)
          .setOrigin(side < 0 ? 0 : 1, 0)
          .setScale(toPx(picture.width) / ARENA_ART.width)
          .setFlipX(side < 0)
          .setDepth(DEPTH + 0.1),
      );
    }
    this.show(false);
  }

  /** 세울 수 있는지. 그림이 없으면 세우지 못하고, 그때는 예전처럼 쇠문을 벽으로 그린다(view/duelView.ts) */
  get ready(): boolean {
    return this.parts.length > 0;
  }

  show(on: boolean): void {
    if (on === this.shown) return;
    this.shown = on;
    for (const part of this.parts) (part as Phaser.GameObjects.Image).setVisible(on);
  }

  destroy(): void {
    for (const part of this.parts) part.destroy();
  }
}

/** 철골을 오려 실루엣으로 누른 그림을 만든다. 결투장 그림을 아직 불러오지 못했으면 false다 */
function paintPillar(scene: Phaser.Scene): boolean {
  const source = backdropSource(scene, 'gi-arena');
  if (!source) return false;
  if (scene.textures.exists(KEY)) scene.textures.remove(KEY);
  const { from, solid, shade, color } = PILLAR;
  const width = ARENA_ART.width - from;
  // 바닥 선 아래의 검은 자리까지 화면 끝을 넘겨 내려간다
  const height = ARENA_ART.height + 200;
  const texture = scene.textures.createCanvas(KEY, width, height);
  if (!texture) return false;
  const g = texture.getContext();
  const k = source.width / ARENA_ART.width;
  g.drawImage(source, from * k, 0, width * k, solid * k, 0, 0, width, solid);
  // 고철 더미에 가린 아래쪽은 위쪽을 거꾸로 이어 붙인다
  const rest = height - solid;
  g.save();
  g.translate(0, solid + rest);
  g.scale(1, -1);
  g.drawImage(source, from * k, (solid - rest) * k, width * k, rest * k, 0, 0, width, rest);
  g.restore();
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${shade})`;
  g.fillRect(0, 0, width, height);
  // 바깥 끝은 덮는 색과 이어지게 물들인다
  const fade = g.createLinearGradient(width * 0.55, 0, width, 0);
  const [r, gr, b] = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
  fade.addColorStop(0, `rgba(${r},${gr},${b},0)`);
  fade.addColorStop(1, `rgba(${r},${gr},${b},1)`);
  g.fillStyle = fade;
  g.fillRect(0, 0, width, height);
  texture.refresh();
  return true;
}
