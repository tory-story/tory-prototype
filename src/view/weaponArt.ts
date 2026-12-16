import type Phaser from 'phaser';
import type { GameConfig } from '../config/defaults';
import type { WeaponId } from '../config/weapons';
import type { Point } from '../rooms/rooms';
import type { Weakness } from '../sim/opponent';

/**
 * 기획 담당이 색연필로 그려 스캔한 무기와 덤불 그림(2026-12-12). 받은 그림은 가로세로 1600~4400px이라, 바깥의 얼룩과
 * 덤불 고리 안, 스프레이 손잡이 고리 안의 흰 종이를 지우고, 스프레이는 노즐 끝에서 통과 불로 나눠, 게임의 1m가 200px
 * (게임 화면 px의 2배, 설정의 look.detail과 같다)이 되게 줄여 넣었다(src/assets/weapons/README.md).
 *
 * 근접 강타 무기(#5)는 스프레이 통으로, 덩굴을 끊는 무기(#9의 끝)는 표창으로 꼬리 끝과 길에 그린다. 근접 강타 무기로 치는 동안에는
 * 노즐에서 불 그림 세 장을 차례로 띄운다. 보스가 깐 덫은 덤불 두 장을 나란히 놓아 걸리는 폭을 채운다(view/hazardView.ts).
 * 숨은 무기(독니)는 2026-12-16에 개발 담당이 제미나이로 뽑은 송곳니 그림이다. 입으로 물어 쓰므로 꼬리 끝에는 그리지 않고,
 * 길에 놓인 것과 보스전에 떨어지는 것, 접수의 거치대에 걸린 것(view/receptionView.ts)에 쓴다.
 * 그림이 없는 무기는 지금처럼 코드로 그린 도형이다(view/guardView.ts). 설정의 frames.weaponArt와 frames.bushArt를 끄면 예전 도형으로 돌아간다.
 */

// 그림을 base64로 코드에 넣지 않고 따로 된 파일로 내보낸다(naruArt.ts와 같은 방식)
const FILES = import.meta.glob<string>(['../assets/weapons/*.png', '../assets/traps/*.png'], {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

/** 저장한 그림에서 게임의 1m가 몇 px인지 */
export const ART_PX_PER_M = 200;

/**
 * 그림 한 장. key는 src/assets 아래의 파일 경로이자 텍스처 키, width와 height는 그림의 크기(px), hold는 붙이는 자리(그림 px)다.
 * aim은 그림에서 무기가 hold에서 뻗는 쪽(rad, 오른쪽이 0이고 시계 방향)이다. 적지 않으면 오른쪽이다.
 */
export interface ArtPiece {
  key: string;
  width: number;
  height: number;
  hold: Point;
  aim?: number;
}

/**
 * 꼬리 끝에 다는 무기 그림. hold가 꼬리 끝에 온다. 스프레이는 손잡이 고리의 가운데, 표창은 가운데의 파란 점이다.
 * 그림의 오른쪽이 꼬리 끝 마디가 뻗는 쪽이다(스프레이는 노즐이 오른쪽을 본다). 독니는 이빨에 끼우는 빈 밑동이 붙는 자리이고,
 * 끝이 오른쪽 아래를 보게 그려져 있어 aim으로 그 방향을 적는다. 꼬리 끝에 다는 것은 설정의 weapon.ownMoves를 껐을 때뿐이다.
 * 스프레이 통은 세 장 가운데 첫 장의 것을 쓴다. 세 장의 통은 같은 것을 따로 그린 것이라 거의 같다.
 */
export const WEAPON_ART: Partial<Record<WeaponId, ArtPiece>> = {
  hidden: { key: 'weapons/fang.png', width: 39, height: 80, hold: { x: 11, y: 4 }, aim: 1.24 },
  heavy: { key: 'weapons/spray-1.png', width: 64, height: 74, hold: { x: 16.3, y: 32 } },
  cutter: { key: 'weapons/shuriken.png', width: 51, height: 60, hold: { x: 25.9, y: 22.1 } },
};

/** spray-1.png의 노즐 끝(그림 px). 불 그림이 여기서 나온다. */
export const NOZZLE: Point = { x: 63.1, y: 14.6 };

/**
 * 노즐에서 나오는 불 세 장. 작은 불, 더 큰 불, 가장 큰 불의 차례라 불이 붙어 커지는 것으로 읽고 이 차례로 넘긴다.
 * 1, 2번은 기획 담당이 12월 12일 낮에 다시 보낸 그림에서 잘랐다. 처음 그림의 불 끝에 있던 흰 연기가 지워져 왔다.
 * hold는 노즐에 닿는 자리다. 통과 같은 배율로 줄여, 통에 대한 불의 크기는 그린 그대로다(불 끝까지 0.32~0.55m).
 */
export const FLAME_ART: readonly ArtPiece[] = [
  { key: 'weapons/flame-1.png', width: 64, height: 43, hold: { x: 0.4, y: 22.9 } },
  { key: 'weapons/flame-2.png', width: 88, height: 60, hold: { x: 0.4, y: 30 } },
  { key: 'weapons/flame-3.png', width: 111, height: 75, hold: { x: 0.4, y: 41.8 } },
];

/** 불 그림 한 장을 띄우는 시간(초). 마지막 장은 치는 구간이 끝날 때까지 둔다. */
export const FLAME_STEP_SECONDS = 0.06;

/**
 * 보스가 깐 덫의 덤불 두 장(초록 덤불, 갈색 덤불). 같은 배율로 줄여 그린 크기의 비가 그대로이고, 덤불 1의 키가 0.6m다.
 * hold는 아래 끝의 가운데다. 두 장을 나란히 놓으면 1.86m라, 덫의 폭(설정의 bossSnare.width, 1.8m)에 맞춰 조금 줄인다.
 */
export const BUSH_ART: readonly ArtPiece[] = [
  // 2026-12-16에 연출 담당의 엉킨 덩굴 그림으로 둘 다 바꿨다(bush-2는 좌우를 뒤집은 것). 묶을 때 움직이는 그림(VINE_MOVE)과 같은 크기의 판에
  // 아래 끝을 맞춰 놓아서, 판의 위쪽(VINE_TOP px)은 비어 있다
  { key: 'traps/bush-1.png', width: 220, height: 110, hold: { x: 110, y: 106 } },
  { key: 'traps/bush-2.png', width: 220, height: 110, hold: { x: 110, y: 106 } },
];

/** 덩굴 그림(BUSH_ART)에서 덩굴의 위 끝(그림 px). 여기서 아래 끝(hold.y)까지가 가만히 있는 덩굴의 키다 */
export const VINE_TOP = 23;

/**
 * 토리가 걸리는 동안 덩굴이 꿈틀대는 그림 여덟 장(연출 담당의 움직이는 그림, 2026-12-16). BUSH_ART와 같은 크기의 판에 아래 끝을 맞췄다.
 * 한 장을 VINE_MOVE_SECONDS초씩 띄운다
 */
export const VINE_MOVE: readonly ArtPiece[] = Array.from({ length: 8 }, (_, i) => ({
  key: `traps/vine-move-${String(i + 1).padStart(2, '0')}.png`,
  width: 220,
  height: 110,
  hold: { x: 110, y: 106 },
}));

export const VINE_MOVE_SECONDS = 0.12;

/**
 * #1의 턱에 쓰는 이끼 낀 바위(연출 담당, 2026-12-16). 바위의 키가 0.8m가 되게 줄였다(1m가 200px). hold는 오른쪽 아래 끝이고,
 * 땅(look 'rock')의 오른쪽 아래 끝에 붙인다(view/roomView.ts)
 */
export const ROCK_ART: ArtPiece = { key: 'traps/ledge-rock.png', width: 445, height: 160, hold: { x: 445, y: 160 } };

/**
 * 마을 그림(gi-village-1)의 바위 바로 뒤에 그려진 큰 바위를 그림에서 그대로 오려 낸 조각(2026-12-16 연출 담당). 그림의 제자리(ROCK_FRONT_AT,
 * 마을 그림의 왼쪽 위에서 잰 그림 px, 1m가 100px)에 바위(ROCK_ART)보다 앞에 다시 얹어, 바위가 배경의 큰 바위 뒤에 놓인 것처럼 보이게 한다
 */
export const ROCK_FRONT_ART: ArtPiece = { key: 'traps/ledge-rock-front.png', width: 132, height: 120, hold: { x: 0, y: 0 } };
export const ROCK_FRONT_AT = { picture: 'gi-village-1', x: 279, y: 1168, pxPerM: 100 };
/** 바위 그림을 땅에 묻는 깊이(m). 아래 끝의 그림자가 땅에 떠 보이지 않게 한다 */
export const ROCK_SINK = 0.03;
/**
 * 세로 덩굴(연출 담당, 2026-12-16). 길을 막는 덩굴 벽(#4의 가시덤불)을 덤불을 쌓는 대신 이 한 장으로 그린다. 1m가 200px이고 키 4.2m(840px)다.
 * hold는 아래 끝의 가운데다. 벽의 키에 맞춰 늘이고 줄인다(view/breakableView.ts)
 */
export const VINE_COLUMN_ART: ArtPiece = { key: 'traps/vine-column.png', width: 236, height: 840, hold: { x: 118, y: 840 } };

/** #8의 덩굴 덫 그림(2026-12-16 연출 담당). 놓는 것은 view/hazardView.ts의 VINE_ART가 한다 */
export const VINE_TRAP_ART: readonly ArtPiece[] = [
  { key: 'traps/vine-ground-wide.png', width: 1300, height: 254, hold: { x: 650, y: 254 } },
  { key: 'traps/vine-hang-wide.png', width: 1100, height: 551, hold: { x: 550, y: 0 } },
  { key: 'traps/vine-hang-corner.png', width: 700, height: 694, hold: { x: 350, y: 0 } },
];

/** 바위 그림에 곱하는 색. 배경의 안개 낀 어두운 초록에 섞이게 조금 어둡고 푸르게 누른다(2026-12-16) */
export const ROCK_TINT = 0x8a9484;

/** 덩굴을 쏘는 장치(#9)의 층 수. 멀쩡하면 3이다 */
export const LAUNCHER_LAYERS = 3;

/**
 * 덩굴을 쏘는 장치의 그림. 개발 담당이 제미나이로 한 장에 네 상태를 그린 것을 나눴다(2026-12-16, tools/launcher-art.py). 번호가 남은 층 수이고 0은 시든 모습이다.
 * 꽃봉오리는 따로 움츠리고 부풀리려고 떼어 냈다. hold는 더미 가운데의 땅이다. 이 그림들만 1m가 300px이다(view/launcherView.ts)
 */
export const LAUNCHER_ART: readonly ArtPiece[] = Array.from({ length: LAUNCHER_LAYERS + 1 }, (_, i) => ({
  key: `traps/launcher-${i}.png`,
  width: 205,
  height: 260,
  hold: { x: 110.6, y: 254.4 },
}));
export const LAUNCHER_BUD: ArtPiece = { key: 'traps/launcher-bud.png', width: 54, height: 57, hold: { x: 54, y: 28.5 } };

/** 게임에서 쓰는 그림 전부 */
export const ART_PIECES: readonly ArtPiece[] = [...Object.values(WEAPON_ART), ...FLAME_ART, ...BUSH_ART, ...VINE_MOVE, ROCK_ART, ROCK_FRONT_ART, VINE_COLUMN_ART, ...VINE_TRAP_ART, ...LAUNCHER_ART, LAUNCHER_BUD];

/** 그림의 파일 주소. 없으면 null이다. */
export function artUrl(piece: ArtPiece): string | null {
  return FILES[`../assets/${piece.key}`] ?? null;
}

/** 그림을 불러오기 목록에 넣는다. 게임을 열 때 한 번 부른다(scenes/BootScene.ts). */
export function queueWeaponArt(scene: Phaser.Scene): void {
  for (const piece of ART_PIECES) {
    const url = artUrl(piece);
    if (url && !scene.textures.exists(piece.key)) scene.load.image(piece.key, url);
  }
}

/** 그림을 다 불러왔는지 */
export function artReady(scene: Phaser.Scene, pieces: readonly ArtPiece[]): boolean {
  return pieces.every(({ key }) => scene.textures.exists(key));
}

/**
 * 보스전의 무기 상성(config/opponents.ts의 MatchConfig)을 무기의 색으로 보여 준다. 패턴마다 통하는 무기의 색 하나가 보스의 둘레와 몸의 깜빡임,
 * 공격의 표시, 잡은 밧줄에 함께 나오고, 땅에 놓인 무기의 고리와 토리가 든 무기의 빛도 같은 색이다(설정의 weaponHeavy, weaponHidden, weaponCutter의 color).
 * 2026-12-15 저녁까지는 갈색 가시 가지와 등에서 돋는 보라 줄기로 그렸는데, 무엇인지도 어느 무기의 것인지도 읽히지 않는다는 지적을 받고 색으로 바꿨다.
 */
export function matchColor(config: GameConfig, weakness: Weakness): number {
  const { weaponHeavy, weaponHidden, weaponCutter } = config;
  return { fire: weaponHeavy.color, fang: weaponHidden.color, star: weaponCutter.color }[weakness];
}
