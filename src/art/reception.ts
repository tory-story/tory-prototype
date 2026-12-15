import { paintShafts } from './passage';

/**
 * 접수와 결투장 문의 빛과 어둠을 캔버스에 칠한다(2026-12-16). 거치대, 벽걸이, 문처럼 모양이 있는 것은 코드로 그리니 배경 그림과 질감이 달라
 * 그림 파일로 바꿨고(art/propPictures.ts), 여기에는 번지고 흐려지는 것만 남겼다.
 */
type Ctx = CanvasRenderingContext2D;

/** 접수 둘레의 어둠. 등 아래는 남기고 둘레로 짙어졌다가, 캔버스의 가장자리에서는 다시 사라져 네모난 끝이 보이지 않는다 */
export function paintDim(g: Ctx, width: number, height: number): void {
  g.save();
  g.translate(width / 2, height / 2);
  g.scale(width / 2, height / 2);
  const light = g.createRadialGradient(0, 0.1, 0.12, 0, 0, 1);
  light.addColorStop(0, 'rgba(2,6,8,0)');
  light.addColorStop(0.35, 'rgba(2,6,8,0.7)');
  light.addColorStop(0.6, 'rgba(2,6,8,1)');
  light.addColorStop(1, 'rgba(2,6,8,0)');
  g.fillStyle = light;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

/** 문 너머를 덮는 어둠. 문 쪽 끝에서 조금씩 짙어진다 */
export function paintBeyondDark(g: Ctx, width: number, height: number): void {
  const side = g.createLinearGradient(0, 0, width, 0);
  side.addColorStop(0, 'rgba(1,4,5,0)');
  side.addColorStop(0.08, 'rgba(1,4,5,1)');
  side.addColorStop(1, 'rgba(1,4,5,1)');
  g.fillStyle = side;
  g.fillRect(0, 0, width, height);
}

/** 문에서 왼쪽으로 쏟아지는 빛줄기. 오른쪽 끝은 문 너머로 번지며 사라져 세로로 잘려 보이지 않는다 */
export function paintGateLight(g: Ctx, width: number, height: number): void {
  paintShafts(g, width, height);
  const fade = g.createLinearGradient(0, 0, width, 0);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(0.72, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = fade;
  g.fillRect(0, 0, width, height);
  g.globalCompositeOperation = 'source-over';
}
