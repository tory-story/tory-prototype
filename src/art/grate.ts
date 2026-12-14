import type { Point } from '../rooms/rooms';
import type { Paint } from '../tori/paint';
import { mix } from '../tori/paint';
import { gradient, INK } from './ink';

/**
 * 바닥의 격자 뚜껑(PLAN 5절의 "격자 뚜껑", #7 바닥). 아래에서만 밀고 올라오는 한쪽 발판이라, 임시 땅의 주황 빗금 대신 쇠 격자로 그려
 * 밑이 뚫려 있다는 것이 보이게 한다. 쇠틀 안에 세로 살을 촘촘히 세우고 가운데에 가로 살 하나를 지른다. 살 사이로 뚜껑 밑의 어둠이 보인다.
 * 빛은 왼쪽 위에서 와서 윗변에 배경의 윗변 빛을 가늘게 얹고, 녹슨 면(#9b614c)을 쇠에 조금 섞는다. 왼쪽 끝에는 경첩을 단다.
 */

/**
 * 쇠의 색. 배경의 녹슨 면(#9b614c)에 안개 낀 면을 조금 섞은 것이 밝은 쪽이고, 앞 실루엣의 검정이 어두운 쪽이다.
 * 처음에는 이끼 낀 면에 녹을 섞은 어두운 색이라, 게임 화면 크기에서 살이 보이지 않고 검은 띠로만 읽혔다.
 */
const IRON = { light: mix(INK.rust, INK.haze, 0.25), body: mix(INK.rust, INK.dark, 0.5), dark: mix(INK.dark, INK.black, 0.5), hole: 0x000000 } as const;
/** 치수(m). 틀의 굵기, 살의 굵기와 간격, 리벳의 반지름, 경첩의 폭 */
export const GRATE = { frame: 0.045, bar: 0.026, pitch: 0.11, rivet: 0.014, hinge: 0.09 } as const;

/** 왼쪽 위 끝이 (left, top)이고 폭과 두께가 width, thick(m)인 격자 뚜껑 */
export function grateLidPaints({ left, top, width, thick }: { left: number; top: number; width: number; thick: number }): Paint[] {
  const right = left + width;
  const bottom = top + thick;
  const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  const { frame, bar, pitch, rivet, hinge } = GRATE;
  const paints: Paint[] = [];
  // 뚫린 속
  paints.push({ kind: 'poly', points: rect(left, top, right, bottom), fill: IRON.hole });
  // 세로 살. 살마다 왼쪽이 밝고 오른쪽이 어둡다
  const inside = { left: left + frame + hinge * 0.5, right: right - frame };
  const count = Math.max(2, Math.round((inside.right - inside.left) / pitch));
  for (let i = 0; i <= count; i += 1) {
    const x = inside.left + ((inside.right - inside.left) * i) / count;
    paints.push({
      kind: 'poly',
      points: rect(x - bar / 2, top + frame * 0.5, x + bar / 2, bottom - frame * 0.5),
      fill: gradient({ x: x - bar / 2, y: 0 }, { x: x + bar / 2, y: 0 }, [0, IRON.light], [0.45, IRON.body], [1, IRON.dark]),
    });
  }
  // 가운데 가로 살
  const mid = (top + bottom) / 2;
  paints.push({
    kind: 'poly',
    points: rect(left, mid - bar * 0.55, right, mid + bar * 0.55),
    fill: gradient({ x: 0, y: mid - bar * 0.55 }, { x: 0, y: mid + bar * 0.55 }, [0, IRON.light], [0.5, IRON.body], [1, IRON.dark]),
  });
  // 틀: 위는 빛을 받고 아래는 그늘이다
  paints.push({ kind: 'poly', points: rect(left, top, right, top + frame), fill: gradient({ x: 0, y: top }, { x: 0, y: top + frame }, [0, IRON.light], [1, IRON.body]) });
  paints.push({ kind: 'poly', points: rect(left, bottom - frame, right, bottom), fill: gradient({ x: 0, y: bottom - frame }, { x: 0, y: bottom }, [0, IRON.body], [1, IRON.dark]) });
  paints.push({ kind: 'poly', points: rect(left, top, left + frame, bottom), fill: IRON.body });
  paints.push({ kind: 'poly', points: rect(right - frame, top, right, bottom), fill: IRON.dark });
  // 윗변의 가는 빛과 녹
  paints.push({ kind: 'poly', points: rect(left, top, right, top + 0.012), fill: INK.rim, alpha: 0.4 });
  paints.push({ kind: 'line', points: [{ x: left + width * 0.3, y: top + frame * 0.6 }, { x: left + width * 0.42, y: top + frame * 0.55 }], width: 0.012, color: INK.rust, alpha: 0.55 });
  paints.push({ kind: 'line', points: [{ x: left + width * 0.71, y: bottom - frame * 0.5 }, { x: left + width * 0.8, y: bottom - frame * 0.45 }], width: 0.01, color: INK.rust, alpha: 0.4 });
  // 왼쪽 끝의 경첩: 틀에 감긴 둥근 통과 판
  const hx = left + frame + hinge * 0.25;
  paints.push({ kind: 'poly', points: rect(left, top - 0.012, left + frame + hinge * 0.5, bottom + 0.012), fill: IRON.dark });
  paints.push({ kind: 'ellipse', x: hx, y: mid, rx: hinge * 0.32, ry: thick * 0.34, fill: [[0, IRON.light], [1, IRON.dark]] });
  // 틀의 리벳
  const rivets = Math.max(2, Math.round(width / 0.35));
  for (let i = 0; i <= rivets; i += 1) {
    const x = left + frame + hinge * 0.5 + ((width - frame * 2 - hinge * 0.5) * i) / rivets;
    for (const y of [top + frame / 2, bottom - frame / 2]) {
      paints.push({ kind: 'ellipse', x, y, rx: rivet, ry: rivet, fill: IRON.dark });
      paints.push({ kind: 'ellipse', x: x - rivet * 0.35, y: y - rivet * 0.35, rx: rivet * 0.45, ry: rivet * 0.45, fill: IRON.light, alpha: 0.8 });
    }
  }
  return paints;
}
