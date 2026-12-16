/**
 * 패럴랙스 배경(2026-12-15, 연출 담당). 맵 그림 하나를 멀고 가까운 여러 층으로 나눠, 먼 층일수록 카메라를 덜 따라가게 해 깊이를 낸다.
 *
 * 가장 가까운 층(토리가 걷는 땅)은 보통 맵 그림처럼 src/assets/backdrops/에 넣고 방 데이터(rooms/giSection.ts의 BACKDROPS)에 놓는다.
 * 땅의 충돌 선은 이 층에만 맞춘다. 먼 층은 src/assets/parallax/<id>/에 넣고 아래 PARALLAX_SETS에 적는다.
 * 먼 층은 pictures에 적은 맵 그림들을 합친 네모에 같은 크기로 깔리고, 화면이 anchor 자리(설정의 parallax.anchorX, anchorY)를 볼 때
 * 피그마에서 짠 구도와 똑같이 겹친다. 그 밖의 자리에서는 먼 층이 덜 움직여 그림의 일부만 보인다.
 * 층마다 카메라를 따라가는 비율은 설정의 parallax.far1X~far3Y다(1이면 땅과 똑같이, 0이면 화면에 붙어 움직이지 않는다).
 *
 * 새 배경을 넣는 순서는 src/assets/parallax/README.md에 있다.
 */
import { ARENA_ART, MACHINE, ON_MACHINE } from './arenaLook';

export interface ParallaxLayer {
  /** src/assets/parallax/<id>/의 파일 이름(확장자 뺌). 배포하면 파일 이름만 남으므로 세트의 id로 시작해 다른 세트와 겹치지 않게 짓는다 */
  file: string;
  /** 따라가는 비율을 가져올 칸. 1이 가장 멀다(설정의 far1X, far1Y). */
  slot: 1 | 2 | 3;
}

export interface StillView {
  picture: string;
  slots: readonly ParallaxLayer['slot'][];
  scale: number;
  from: { readonly x: number; readonly y: number };
  to: { readonly x: number; readonly y: number };
}

export interface ParallaxSet {
  /** src/assets/parallax/의 폴더 이름 */
  id: string;
  /** 먼 층을 깔 자리가 되는 맵 그림(가장 가까운 층)들. 이 그림들을 합친 네모에 먼 층을 깐다. */
  pictures: readonly string[];
  /** 먼 것부터 */
  layers: readonly ParallaxLayer[];
  /**
   * 맨 앞 층(src/assets/parallax/<id>/의 파일 이름, 확장자 뺌). 토리와 인물, 몬스터, 덫까지 모든 것보다 앞에 그리고, 카메라를 따라 화면 아래에
   * 화면 폭으로 붙는다. 세트의 맵 그림이 화면에 들어올 때만 보인다. 크기와 내림은 설정의 parallax.frontScale, frontDrop이다.
   */
  front?: string;
  /**
   * 화면을 고정해 두고 보는 맵 그림(보스전 결투장). 토리가 거기 있는 동안 먼 층은 카메라를 따라 움직이지 않는다. slots의 층은 scale배로 줄이고,
   * 구도대로 겹쳤을 때 picture의 왼쪽 위에서 from(m)에 있던 점이 to(m)에 오게 놓는다. 배경의 등에 얹는 빛(config/arenaLook.ts)이 그림의 등과 어긋나지 않는다.
   */
  still?: StillView;
}

export const PARALLAX_SETS: readonly ParallaxSet[] = [
  // #1~#2 마을. 연출 담당이 2026-12-15에 피그마에 올린 네 층(먼 것부터 하늘과 동굴, 흐린 마을과 동굴, 마을 집들, 땅)이다.
  // 넷째 층(땅)이 맵 그림 gi-village-1, gi-village-2다.
  {
    id: 'gi-village',
    pictures: ['gi-village-1', 'gi-village-2'],
    layers: [
      { file: 'gi-village-far-1', slot: 1 },
      { file: 'gi-village-far-2', slot: 2 },
      { file: 'gi-village-far-3', slot: 3 },
    ],
    // 2026-12-16 연출 담당이 준 화면 아래의 풀숲 실루엣
    front: 'gi-village-front',
  },
  // 연출 담당이 2026-12-16에 준 층 그림(먼 것부터 셋, 마지막이 땅). 땅은 예전 맵 그림과 구도가 같아 땅 선을 그대로 쓴다. AI 로고를 지운 판이다
  {
    id: 'gi-hall-1',
    pictures: ['gi-hall-1'],
    layers: [
      { file: 'gi-hall-1-far-1', slot: 1 },
      { file: 'gi-hall-1-far-2', slot: 2 },
      { file: 'gi-hall-1-far-3', slot: 3 },
    ],
  },
  {
    id: 'gi-west-1',
    pictures: ['gi-west-1'],
    layers: [
      { file: 'gi-west-1-far-1', slot: 1 },
      { file: 'gi-west-1-far-2', slot: 2 },
      { file: 'gi-west-1-far-3', slot: 3 },
    ],
  },
  {
    id: 'gi-west-2',
    pictures: ['gi-west-2'],
    layers: [
      { file: 'gi-west-2-far-1', slot: 1 },
      { file: 'gi-west-2-far-2', slot: 2 },
      { file: 'gi-west-2-far-3', slot: 3 },
    ],
  },
  // 아래 셋은 예전 맵 그림과 구도가 달라, 연출 담당의 뜻대로 새 그림을 예전 맵 그림 자리에 늘려 맞췄다(2026-12-16). 땅 층은 그림마다 바닥 줄을 땅 선에 맞췄다
  {
    id: 'gi-hall-2',
    pictures: ['gi-hall-2', 'gi-hall-2-upper'],
    layers: [
      { file: 'gi-hall-2-far-1', slot: 1 },
      { file: 'gi-hall-2-far-2', slot: 2 },
      { file: 'gi-hall-2-far-3', slot: 3 },
    ],
  },
  {
    id: 'gi-shaft',
    pictures: ['gi-shaft'],
    layers: [
      { file: 'gi-shaft-far-1', slot: 1 },
      { file: 'gi-shaft-far-2', slot: 2 },
      { file: 'gi-shaft-far-3', slot: 3 },
    ],
  },
  {
    id: 'gi-upper',
    pictures: ['gi-upper-1', 'gi-upper-2', 'gi-arena'],
    layers: [
      { file: 'gi-upper-far-1', slot: 1 },
      { file: 'gi-upper-far-2', slot: 2 },
      { file: 'gi-upper-far-3', slot: 3 },
    ],
    // 기계는 1층과 2층에 나뉘어 그려져 있다. 3층의 철골은 앞 층의 비탈과 이어져 있어 옮기지 않는다
    still: {
      picture: 'gi-arena',
      slots: MACHINE.slots,
      scale: MACHINE.scale,
      from: { x: ON_MACHINE.left[0] / ARENA_ART.perMeter, y: ON_MACHINE.left[1] / ARENA_ART.perMeter },
      to: { x: MACHINE.left.x / ARENA_ART.perMeter, y: MACHINE.left.y / ARENA_ART.perMeter },
    },
  },
];
