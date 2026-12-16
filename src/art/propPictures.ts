import type { Point } from '../rooms/rooms';
import { mix } from '../tori/paint';

/**
 * 그림 파일로 그리는 길의 물건(2026-12-15). #1의 허수아비, #7 지붕의 줄기 벽, #9 끝의 밧줄 발은 개발 담당이 나노바나나3로 만든 그림으로
 * 그린다(src/assets/props/README.md). 여기는 Phaser를 쓰지 않고 그림의 치수와 놓는 자리, 색을 바꾸는 셈만 둔다. 게임은
 * view/propPictures.ts가 이 셈대로 그림을 놓고, npm run props(tools/propSheet.ts의 art 장)는 같은 셈으로 배경 그림 위에 찍는다.
 * 그림을 아직 불러오지 못했으면 게임은 예전처럼 코드로 그린다(art/scarecrow.ts, view/breakableView.ts).
 * 보스전 접수의 물건(2026-12-16)은 view/receptionView.ts가 놓고, 코드로 그린 예비가 없다.
 * 맞으면 번쩍이고 흔들리는 것, 줄기 벽이 시들며 주저앉는 것, 밧줄 발이 매듭에서 갈라지는 것은 예전 코드 그림의 움직임과 수를 그대로 옮겼다.
 */

/** 저장한 그림에서 게임의 1m가 몇 px인지. 무기와 덤불 그림과 같다(view/weaponArt.ts의 ART_PX_PER_M). */
export const PICTURE_PX_PER_M = 200;

/** 물건 그림 한 장. key는 src/assets 아래의 파일 경로이자 텍스처 키, width와 height는 그림의 크기(px), foot은 땅에 닿는 점(그림 px)이다. */
export interface PropPicture {
  key: string;
  width: number;
  height: number;
  foot: Point;
}

/**
 * #1의 허수아비. 그림의 키(기둥 위 끝에서 아래 끝까지)가 ScarecrowData.height(1.1m)이고, 두 팔 끝 사이는 0.78m로 예전 코드 그림(0.75m)과 같다.
 * foot은 기둥 아래 끝의 가운데다. 맞으면 이 점을 축으로 기운다(sim/scarecrow.ts의 angle).
 */
export const SCARECROW_PICTURE: PropPicture = { key: 'props/scarecrow.png', width: 157, height: 220, foot: { x: 79, y: 220 } };

/**
 * #7 지붕의 줄기 벽(opensWith 'hidden'). 판정은 폭 0.6m, 높이 4.2m이고 그림은 폭 0.705m, 높이 3.825m다. 지붕에서 그 위 배경 그림(gi-west-1)의
 * 위 끝까지가 3.83m라 그림의 위 끝이 배경 그림의 위 끝에 닿게 줄였다. 그 위는 그림이 없는 검은 자리라 판정만 0.37m 더 높다.
 * 받은 그림은 1:4였고 둘레의 빈 곳을 잘라 1:5.4가 되어, 한 장으로 위아래를 다 덮는다(이어 붙인 자리가 없다). foot은 아래 끝의 가운데다.
 */
export const STEM_WALL_PICTURE: PropPicture = { key: 'props/stem-wall.png', width: 141, height: 765, foot: { x: 70.5, y: 765 } };

/**
 * #9 끝의 밧줄 발(opensWith 'cutter'). band는 하늘색 매듭 띠의 위 끝과 아래 끝 줄(그림 px)로, 땅에서 0.52~0.66m에 온다.
 * 표창이 땅에서 0.58m 높이로 날아가(꼬리 끝 관절의 높이, 2026-12-15 측정) 띠의 가운데에 맞게 줄였다. 그러면 밧줄 끝의 보풀이 땅에 닿고
 * 폭은 0.475m가 된다(판정은 0.6m). 받은 그림은 이 크기로 높이 3.85m라 화면 위 끝에 못 미쳐서, 위쪽 밧줄을 되풀이해 5.15m를 더 이었다
 * (tools/prop-art.py의 --extend-top, 0.5m마다 이음매가 있다). foot은 아래 끝에서 매듭 띠의 가로 가운데다.
 */
export const ROPE_CURTAIN_PICTURE: PropPicture & { band: readonly [number, number] } = {
  key: 'props/rope-curtain.png',
  width: 95,
  height: 1800,
  foot: { x: 47, y: 1800 },
  band: [1669, 1696],
};

/**
 * 보스전 접수와 결투장 문의 그림(2026-12-16, tools/reception-art.py). 놓는 자리와 어둡기는 config/receptionLook.ts에 있다.
 * 거치대의 slotY는 쇠갈고리가 달리는 줄이고, 두 칸 사이는 0.504m다(sim/weapons.ts의 RACK). 쇠갈고리는 거치대와 벽걸이에서 떼어 내 한 장으로
 * 함께 쓰고, loop가 매달린 점, hang이 무기가 걸리는 안쪽 바닥이다. 벽걸이의 bolts는 사슬을 거는 볼트, 문의 feet는 사슬을 거는 위쪽 쇠발이다.
 * 사슬은 repeat px마다 위로 이어 붙인다. 등의 neck은 줄에 매달린 위 끝, bulb는 전구의 가운데다.
 */
export const RACK_PICTURE: PropPicture & { slotY: number } = { key: 'props/weapon-rack.png', width: 305, height: 278, foot: { x: 152.4, y: 278 }, slotY: 36.4 };
export const HOOK_PICTURE: PropPicture & { loop: Point; hang: Point } = {
  key: 'props/weapon-hook.png',
  width: 21,
  height: 40,
  foot: { x: 10, y: 40 },
  loop: { x: 9.5, y: 0 },
  hang: { x: 10, y: 35 },
};
export const HANGER_PICTURE: PropPicture & { bolts: readonly Point[] } = {
  key: 'props/weapon-hanger.png',
  width: 125,
  height: 46,
  foot: { x: 62.2, y: 46 },
  bolts: [{ x: 15.3, y: 22 }, { x: 108.7, y: 22 }],
};
export const GATE_PICTURE: PropPicture & { feet: readonly number[] } = { key: 'props/arena-gate.png', width: 103, height: 840, foot: { x: 51.5, y: 840 }, feet: [14.5, 88.5] };
export const CHAIN_PICTURE: PropPicture & { repeat: number } = { key: 'props/chain.png', width: 21, height: 540, foot: { x: 10.5, y: 540 }, repeat: 530.5 };
export const HALL_LAMP_PICTURE: PropPicture & { neck: Point; bulb: Point } = {
  key: 'props/hall-lamp.png',
  width: 87,
  height: 77,
  foot: { x: 43.5, y: 77 },
  neck: { x: 43.5, y: 1 },
  bulb: { x: 43.5, y: 65 },
};

/** 결투장의 옆문. 통로 벽에 그려진 문과 같은 쇠 문틀이고, 문 안으로 붉은 등이 켜진 통로가 보인다. 둘레에 벽에 드리우는 그늘이 있다 */
export const DOORWAY_PICTURE: PropPicture = { key: 'props/arena-doorway.png', width: 247, height: 321, foot: { x: 123.5, y: 321 } };

/**
 * 임시 발판(주황과 흰 빗금)을 대신하는 쇠 발판 그림(2026-12-16 연출 담당). 발판의 길이는 설정 그대로 두고 그림을 가로로만 늘이고 줄인다.
 * 그림의 위 끝이 발판 윗면이다. 높이는 설정의 frames.platformArtHeight(m)다(view/platformArt.ts)
 */
export const PLATFORM_PICTURE: PropPicture = { key: 'props/platform-slab.png', width: 1200, height: 77, foot: { x: 600, y: 0 } };

export const PROP_PICTURES: readonly PropPicture[] = [
  PLATFORM_PICTURE,
  SCARECROW_PICTURE,
  STEM_WALL_PICTURE,
  ROPE_CURTAIN_PICTURE,
  RACK_PICTURE,
  HOOK_PICTURE,
  HANGER_PICTURE,
  GATE_PICTURE,
  CHAIN_PICTURE,
  HALL_LAMP_PICTURE,
  DOORWAY_PICTURE,
];

/**
 * 그림의 색 c를 mix(mix(c, dead, wither), 흰색, flash)로 바꾸는 두 색. 바뀐 색은 c × multiply + (1 - c) × lift다
 * (Phaser의 TintModes.MULTIPLY_TWO, setTint와 setTint2). 예전 코드 그림이 도형마다 색을 섞던 셈과 같다.
 */
export interface PictureTint {
  multiply: number;
  lift: number;
}

export function pictureTint(flash: number, wither = 0, dead = 0x000000): PictureTint {
  const [f, w] = [clamp01(flash), clamp01(wither)];
  return {
    multiply: mix(mix(0xffffff, dead, w), 0xffffff, f),
    lift: mix(mix(0x000000, dead, w), 0xffffff, f),
  };
}

/** 그림 한 장을 놓는 자리 */
export interface PicturePlace {
  picture: PropPicture;
  /** 그림에서 쓰는 줄의 범위(그림 px, 위 끝과 아래 끝) */
  rows: readonly [number, number];
  /** 축이 놓이는 자리(방 좌표, m) */
  at: Point;
  /** 그림 안의 축(그림 px). 늘고 줄거나 돌 때 이 점이 at에 머문다 */
  pivot: Point;
  /** 1이면 1m가 200px인 그림 그대로다 */
  scaleX: number;
  scaleY: number;
  /** 기운 각(라디안, 시계 방향이 +) */
  rotation: number;
  alpha: number;
  tint: PictureTint;
}

/** 맞은 동안 밝아지는 정도(예전 코드 그림의 값). 허수아비와 줄기 벽은 흰색으로 45%, 밧줄 발은 40% 다가간다. */
const FLASH = { scarecrow: 0.45, stem: 0.45, rope: 0.4 };
/** 독니에 물려 시든 줄기의 색. 시드는 동안 이 색으로 다가가며 위 끝이 15% 높이까지 내려앉고 흐려진다. */
const WITHER = { color: 0x4a4038, sink: 0.85 };
/** 밧줄 발이 끊기면 매듭 띠의 가운데에서 갈라진다. 위는 rise(m)만큼 감겨 올라가고, 아래는 땅으로 주저앉으며 spread만큼 옆으로 퍼진다. */
const CUT = { rise: 5, slump: 0.9, spread: 0.5 };

/** 허수아비 하나. 키(height)에 맞춰 늘리고, 기둥 밑을 축으로 angle만큼 기울인다. flash는 맞은 동안 1이다. */
export function scarecrowPlace(pose: { x: number; y: number; height: number; angle: number; flash: number }): PicturePlace {
  const picture = SCARECROW_PICTURE;
  const scale = pose.height / (picture.height / PICTURE_PX_PER_M);
  return {
    picture,
    rows: [0, picture.height],
    at: { x: pose.x, y: pose.y },
    pivot: picture.foot,
    scaleX: scale,
    scaleY: scale,
    rotation: pose.angle,
    alpha: 1,
    tint: pictureTint(FLASH.scarecrow * pose.flash),
  };
}

/** 줄기 벽 하나. wither는 시든 정도(0~1), hit은 맞아 번쩍이는 정도(0~1), shake는 옆으로 흔들린 거리(m), lean은 바람에 기운 각(라디안)이다. */
export function stemWallPlace(wall: { x: number; y: number }, wither: number, hit: number, shake: number, lean = 0): PicturePlace {
  const picture = STEM_WALL_PICTURE;
  return {
    picture,
    rows: [0, picture.height],
    at: { x: wall.x + shake, y: wall.y },
    pivot: picture.foot,
    scaleX: 1,
    scaleY: 1 - WITHER.sink * wither,
    rotation: lean,
    alpha: 1 - wither * wither,
    tint: pictureTint(FLASH.stem * hit, wither, WITHER.color),
  };
}

/** 밧줄 발 하나. 매듭 띠의 가운데 위와 아래 두 장이다. cut은 끊긴 뒤 지난 정도(0~1), hit과 shake는 줄기 벽과 같다. */
export function ropeCurtainPlaces(wall: { x: number; y: number }, cut: number, hit: number, shake: number): PicturePlace[] {
  const picture = ROPE_CURTAIN_PICTURE;
  const split = (picture.band[0] + picture.band[1]) / 2;
  const alpha = 1 - cut * cut;
  const tint = pictureTint(FLASH.rope * hit);
  const x = wall.x + shake;
  const upper: PicturePlace = {
    picture,
    rows: [0, split],
    at: { x, y: wall.y - (picture.foot.y - split) / PICTURE_PX_PER_M - CUT.rise * cut * cut },
    pivot: { x: picture.foot.x, y: split },
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    alpha,
    tint,
  };
  const lower: PicturePlace = {
    picture,
    rows: [split, picture.height],
    at: { x, y: wall.y },
    pivot: picture.foot,
    scaleX: 1 + CUT.spread * cut,
    scaleY: 1 - CUT.slump * cut,
    rotation: 0,
    alpha,
    tint,
  };
  return [upper, lower];
}

/** 매듭 띠의 높이(땅에서 m, 아래 끝과 위 끝) */
export function ropeBandHeight(): readonly [number, number] {
  const { band, foot } = ROPE_CURTAIN_PICTURE;
  return [(foot.y - band[1]) / PICTURE_PX_PER_M, (foot.y - band[0]) / PICTURE_PX_PER_M];
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}
