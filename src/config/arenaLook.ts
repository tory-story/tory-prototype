/**
 * 보스전 결투장(#10)의 구도. 화면을 고정하고 싸움터만 담을 때(view/arenaCamera.ts) 뒤의 기계를 어디에 얼마나 크게 놓고, 기계의 등이 어디에 오고,
 * 양옆을 무엇으로 막는지 정한다. 들어서는 장면(view/arenaRevealView.ts)과 보스전의 장치(view/arenaView.ts)가 함께 읽는다.
 *
 * 2026-12-16에 결투장 배경이 겹으로 나뉘며(gi-arena는 속이 빈 앞 층, 기계는 먼 층 gi-upper-far-1과 gi-upper-far-2) 기계의 자리가 옮겨졌는데,
 * 등에 얹는 빛은 옛 그림의 자리에 남아 아무것도 없는 데서 빛이 나왔다(known-issues 212번). 그래서 기계를 놓는 자리와 등의 자리를 이 파일 하나에 둔다.
 * 배경 그림을 바꾸면 여기의 자리를 다시 잰다. 자리는 모두 결투장 그림(gi-arena)의 왼쪽 위에서 잰 px이고, 100px이 1m다.
 */

/** 결투장 그림(gi-arena)의 크기와, 1m가 그림의 몇 px인지 */
export const ARENA_ART = { width: 2248, height: 963, perMeter: 100 } as const;

/**
 * 결투장에 있는 동안 기계가 그려진 먼 층(slots)을 놓는 크기와 자리. scale은 피그마의 구도에서의 크기를 1로 잰 배율이고, left는 왼쪽 큰 등이 오는 자리다.
 * 구도대로 두면 기계가 싸움터의 왼쪽 끝에 치우치고 큰 등 하나가 앞의 비탈에 가린다. 줄여서 싸움터 한가운데에 놓으면 큰 등 둘이 비탈에 거의 가리지 않고
 * 싸움터의 양 끝에서 같은 거리에 온다.
 */
export const MACHINE = { slots: [1, 2], scale: 0.8, left: { x: 1063, y: 326 } } as const;

/** 기계의 등을 피그마의 구도대로 겹친 자리에서 잰 것. 먼 층의 그림에서 밝은 곳의 가운데를 쟀다 */
export const ON_MACHINE = { left: [540, 229], right: [1404, 235], top: [968, 27], middle: [965, 124], window: [968, 180], farLeft: [261, 169], farRight: [1603, 180] } as const;

/** 옮긴 기계 위의 자리 */
export function onMachine(part: keyof typeof ON_MACHINE): { x: number; y: number } {
  const [x, y] = ON_MACHINE[part];
  const [pinX, pinY] = ON_MACHINE.left;
  return { x: MACHINE.left.x + (x - pinX) * MACHINE.scale, y: MACHINE.left.y + (y - pinY) * MACHINE.scale };
}

/** 기계의 등 넷과 크기(m). 앞의 둘이 바닥을 비추는 큰 등이고 나머지는 함께 밝아진다 */
export const MACHINE_LAMPS: readonly { x: number; y: number; size: number }[] = [
  { ...onMachine('left'), size: 0.92 },
  { ...onMachine('right'), size: 0.92 },
  { ...onMachine('top'), size: 0.64 },
  { ...onMachine('middle'), size: 0.64 },
];

/**
 * 싸움터 양옆을 막는 검은 철골(view/arenaFrame.ts). 결투장 그림 오른쪽 끝의 철골(from부터 그림 끝까지)을 오려 토리 앞에 세우고, 왼쪽에는 뒤집어 세운다.
 * 그림의 아래쪽은 철골 앞에 고철이 쌓여 있어, solid까지만 쓰고 그 아래는 위쪽을 거꾸로 이어 붙인다. shade만큼 color로 눌러 앞에 선 실루엣으로 보이게 한다.
 */
export const PILLAR = { from: 2150, solid: 700, shade: 0.55, color: 0x020605 } as const;
