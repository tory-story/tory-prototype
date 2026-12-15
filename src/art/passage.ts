/**
 * 결투장에 들어서는 통로에 얹는 빛과 앞 실루엣(2026-12-16). 캔버스에 한 번 칠해 두고 view/entranceView.ts가 옮기고 색을 입힌다.
 * 벽과 창과 문은 처음에 여기서 코드로 칠했는데 배경 그림과 질감이 달라, 그림 파일로 바꿨다(config/entranceLook.ts의 PASSAGE.wall).
 */

type Ctx = CanvasRenderingContext2D;

/** 같은 씨앗이면 같은 그림이 나오는 난수 */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type FrontKind = 'pillar' | 'chains';
/** 앞 실루엣의 캔버스 크기(px)와 화면에 놓을 때 늘리는 배율. 작게 칠해 늘리면 초점이 맞지 않은 것처럼 번진다 */
export const FRONT_SIZE: Record<FrontKind, { width: number; height: number; grow: number }> = {
  pillar: { width: 150, height: 450, grow: 1.8 },
  chains: { width: 150, height: 270, grow: 3.1 },
};

/**
 * 화면 바로 앞을 스쳐 가는 것. 결투장 문과 사슬의 그림(art/propPictures.ts)을 어둡게 눌러 써서 벽 그림과 질감이 같다.
 * 문 쪽(오른쪽) 가장자리에만 빛이 조금 걸린다.
 */
export function paintFront(g: Ctx, kind: FrontKind, source: CanvasImageSource): void {
  const { width, height } = FRONT_SIZE[kind];
  g.save();
  g.filter = 'blur(1px)';
  // 문의 보강대 하나가 화면 위쪽에 걸리게 그림의 가운데를 잘라 쓴다
  if (kind === 'pillar') g.drawImage(source, 0, 130, 103, height, 23, 0, 103, height);
  else for (const [x, up] of [[18, 0], [66, 96], [108, 330]] as const) g.drawImage(source, x, height - 540 - up + (x === 18 ? 60 : 0));
  g.restore();
  g.globalCompositeOperation = 'source-atop';
  const shade = g.createLinearGradient(0, 0, width, 0);
  shade.addColorStop(0, 'rgba(2,6,7,0.9)');
  shade.addColorStop(0.7, 'rgba(2,6,7,0.84)');
  shade.addColorStop(0.86, 'rgba(24,48,46,0.62)');
  g.fillStyle = shade;
  g.fillRect(0, 0, width, height);
  g.globalCompositeOperation = 'source-over';
}

/** 위에서 아래로 떨어지는 빛줄기(흰색, 쓰는 쪽이 색을 입힌다). 아래로 갈수록 넓고 옅다 */
export function paintCone(g: Ctx, width: number, height: number): void {
  g.save();
  g.filter = 'blur(9px)';
  for (const [spread, alpha] of [[0.46, 0.34], [0.32, 0.4], [0.16, 0.45]] as const) {
    const fade = g.createLinearGradient(0, 0, 0, height);
    fade.addColorStop(0, `rgba(255,255,255,${alpha})`);
    fade.addColorStop(0.55, `rgba(255,255,255,${alpha * 0.42})`);
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fade;
    g.beginPath();
    g.moveTo(width / 2 - 13, 8);
    g.lineTo(width / 2 + 13, 8);
    g.lineTo(width / 2 + width * spread, height);
    g.lineTo(width / 2 - width * spread, height);
    g.fill();
  }
  g.restore();
}

/** 문에서 통로 쪽(왼쪽)으로 뻗는 빛줄기 여럿. 그림의 오른쪽 변이 문이다 */
export function paintShafts(g: Ctx, width: number, height: number): void {
  const rnd = seeded(7);
  g.save();
  g.filter = 'blur(12px)';
  for (let i = 0; i < 9; i += 1) {
    const y0 = height * (0.06 + (i / 9) * 0.62);
    const thick = height * (0.025 + rnd() * 0.05);
    const drop = height * (0.1 + (i / 9) * 0.34);
    const alpha = 0.16 + rnd() * 0.2;
    const fade = g.createLinearGradient(width, 0, 0, 0);
    fade.addColorStop(0, `rgba(255,255,255,${alpha})`);
    fade.addColorStop(0.5, `rgba(255,255,255,${alpha * 0.35})`);
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fade;
    g.beginPath();
    g.moveTo(width + 30, y0);
    g.lineTo(width + 30, y0 + thick);
    g.lineTo(0, y0 + drop + thick * 3.4);
    g.lineTo(0, y0 + drop);
    g.fill();
  }
  g.restore();
}

/** 가운데가 밝고 둘레로 옅어지는 빛(흰색) */
export function paintGlow(g: Ctx, size: number): void {
  const half = size / 2;
  const light = g.createRadialGradient(half, half, 0, half, half, half);
  for (const [at, alpha] of [[0, 1], [0.18, 0.62], [0.42, 0.22], [0.72, 0.05], [1, 0]] as const) light.addColorStop(at, `rgba(255,255,255,${alpha})`);
  g.fillStyle = light;
  g.fillRect(0, 0, size, size);
}

/** 화면 둘레를 어둡게 눌러 가운데를 보게 한다 */
export function paintVignette(g: Ctx, width: number, height: number): void {
  g.save();
  g.scale(width, height);
  const shade = g.createRadialGradient(0.54, 0.6, 0.24, 0.54, 0.56, 0.82);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(0.55, 'rgba(0,0,0,0.42)');
  shade.addColorStop(1, 'rgba(0,0,0,0.92)');
  g.fillStyle = shade;
  g.fillRect(0, 0, 1, 1);
  g.restore();
}

/**
 * 토리의 걷기 그림에서 빛을 받는 가장자리만 남긴다(흰색, 쓰는 쪽이 색을 입힌다). 빛이 오는 쪽으로 옮긴 그림을 빼면 그쪽 테만 남는다.
 * dx와 dy는 빛이 오는 반대쪽으로 그림을 옮기는 거리(그림 px)이고, cut의 왼쪽(잘린 꼬리)은 지운다.
 */
export function paintRim(g: Ctx, frame: CanvasImageSource, width: number, height: number, dx: number, dy: number, cut: number): void {
  g.drawImage(frame, 0, 0, width, height);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, width, height);
  g.globalCompositeOperation = 'destination-out';
  g.filter = 'blur(3px)';
  for (let i = 0; i < 3; i += 1) g.drawImage(frame, dx, dy, width, height);
  g.filter = 'none';
  if (cut > 0) g.clearRect(0, 0, cut, height);
  g.globalCompositeOperation = 'source-over';
}
