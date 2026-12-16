import { PPM } from '../config/defaults';

/**
 * 보스전 동안 고정하는 시야(2026-12-17). 싸움터를 화면 한가운데에 두고 토리가 움직여도 따라가지 않는다. 배경의 기계와 바닥이 늘 함께 보인다.
 *
 * 처음에는 결투장 그림 전체를 담았는데, 왼쪽에 경기 진행자와 접수대가 들어오고 싸움터 양 끝의 벽이 허술하게 드러나 개발 담당이 "깔끔한 맵"을
 * 원했다고 짚었다. 그래서 싸움터만 담고, 그 밖은 양옆의 검은 철골(view/arenaFrame.ts)로 막는다. Phaser 없이 테스트한다(tests/arenaCamera.test.ts).
 */

/** 화면 가운데의 자리(m)와 배율 */
export interface Shot {
  x: number;
  y: number;
  zoom: number;
}

interface Picture {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Fight {
  left: number;
  right: number;
  floorY: number;
}

/** 그림 위 끝을 이만큼(m) 남기고 자른다. 화면이 흔들려도 그림 위의 빈자리가 드러나지 않는다 */
const SPARE = 0.08;
/** 옆으로 긴 창에서도 바닥에서 이만큼(m) 위까지는 보인다. 기계의 큰 등 둘이 잘리지 않는 높이다 */
const LOWEST = 7.2;

/** 싸움터의 가운데에서 잰 무대의 좌우 끝(m). 결투장 그림의 오른쪽 끝이 무대의 오른쪽 끝이고, 왼쪽 끝은 그것을 마주 놓은 자리다 */
export function stageOf(picture: Picture, { left, right }: Fight): { left: number; right: number } {
  const middle = (left + right) / 2;
  const half = picture.x + picture.width - middle;
  return { left: middle - half, right: middle + half };
}

/**
 * picture는 결투장 그림의 네모(m), arena는 싸우는 자리(m), view는 화면의 크기(게임 px), floorPx는 바닥 선에서 화면 아래 끝까지의 높이(화면 px)다.
 * 무대의 폭이 화면을 채우는 배율을 쓴다. 세로가 긴 창에서는 그림의 위 끝이 드러나지 않게 더 당기고(좌우의 철골이 화면 밖으로 나간다), 옆으로 긴 창에서는
 * 기계의 등이 잘리지 않을 만큼만 당긴다(좌우에 검은 자리가 남는다).
 * 바닥 선은 평소 화면과 같은 높이에 둔다. 그림의 아래 끝에 맞추면 대사 상자가 싸우는 둘의 발을 덮는다.
 */
export function arenaShot(picture: Picture, arena: Fight, view: { width: number; height: number }, floorPx: number): Shot {
  const stage = stageOf(picture, arena);
  const above = (view.height - floorPx) / PPM;
  const tall = above / (arena.floorY - picture.y - SPARE);
  const fill = view.width / PPM / (stage.right - stage.left);
  const zoom = Math.max(tall, Math.min(fill, above / LOWEST));
  return { x: (arena.left + arena.right) / 2, y: arena.floorY + (floorPx - view.height / 2) / zoom / PPM, zoom };
}
