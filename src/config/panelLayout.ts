import { CATERPILLAR_DEFAULTS } from './caterpillars';
import { GROUP_LABELS, paramPaths } from './defaults';
import type { GameConfig } from './defaults';
import { OPPONENT_DEFAULTS } from './opponents';
import type { Scheme } from './presets';
import { WEAPON_DEFAULTS } from './weapons';

/**
 * 튜닝 패널의 차례(2026-12-10). 항목은 지금처럼 DEFAULTS와 PARAM_META에서 저절로 생기고, 여기서는 어느 폴더를 어디에 둘지만 정한다.
 * 패널을 열면 폴더가 모두 접혀 있다. 맨 위에는 지금 자주 만지는 싸움의 묶음이 폴더째 오고, 나머지는 칸(접힌 폴더)으로 묶인다.
 * 1440×731 창에서 맨 위 묶음이 스크롤 없이 보이게 하려는 것이다. 자주 만지는 묶음이 바뀌면 PANEL_TOP을 고친다.
 */

type Group = keyof GameConfig;

/**
 * 맨 위에 둘 묶음의 차례. 결투 상대와 무기의 묶음은 config/opponents.ts와 config/weapons.ts에 더하면 저절로 들어온다.
 * 여기와 PANEL_SECTIONS 어디에도 없는 묶음(새로 더한 묶음)은 이 묶음들 바로 뒤에 DEFAULTS 차례로 붙는다. 적지 않아도 패널에 나온다.
 */
export const PANEL_TOP: readonly Group[] = [
  'auto',
  'hit',
  'fang',
  'duel',
  'hurt',
  'recall',
  ...(Object.keys(OPPONENT_DEFAULTS) as Group[]),
  ...(Object.keys(CATERPILLAR_DEFAULTS) as Group[]),
  'guard',
  'foeShield',
  'foeCharge',
  ...(Object.keys(WEAPON_DEFAULTS) as Group[]),
  'launcher',
];

/** 맨 위 묶음 아래에 접어 두는 칸. 칸 이름과 그 안의 묶음 차례다. */
export const PANEL_SECTIONS: readonly { label: string; groups: readonly Group[] }[] = [
  // 12월 9일~14일에 소리를 맞추는 동안 자주 연다(PLAN 10절)
  { label: '소리', groups: ['sound'] },
  { label: '길의 장치와 진행', groups: ['scarecrow', 'hazard', 'road', 'bridge', 'tailGauge', 'soul', 'crisis', 'breakable', 'key', 'lift', 'hint', 'talk', 'entrance'] },
  { label: '토리의 움직임', groups: ['move', 'jump', 'dash', 'cut', 'tail', 'pose'] },
  { label: '토리의 몸과 그림', groups: ['frames', 'look', 'torso', 'head', 'legs'] },
  { label: '화면과 물리', groups: ['camera', 'sceneChange', 'view', 'intro', 'rewindScene', 'bridgeLook', 'fangLook', 'trapScene', 'naruBomb', 'factoryMood', 'areaTitle', 'villageLeaves', 'parallax', 'physics', 'ground'] },
];

/** 맨 아래 칸의 이름. 패널은 꼬리 조작 방식(A, B)을 고르는 칸도 여기에 둔다. */
export const LEGACY_SECTION = '예전 기능 (지금 게임에 없음)';

/**
 * 지금 게임(방 5, 기 구간)에서는 아무 일도 하지 않지만 코드가 아직 읽는 값(2026-12-10 정리). 지우지 않고 맨 아래 칸에 폴더로 모은다.
 * params에 묶음 이름만 적으면 그 묶음 전체다. scheme을 적은 폴더는 그 꼬리 조작 방식을 골랐을 때만 보인다.
 * 코드 어디에서도 읽지 않던 잡기와 걸기(grab)의 값은 이때 지웠다.
 */
export const PANEL_LEGACY: readonly { label: string; params: readonly string[]; scheme?: Scheme }[] = [
  // A 방식(마우스로 꼬리 끝 옮기기)은 튜닝 패널과 주소의 ?scheme=A로만 고른다(CLAUDE.md 반드시 지킬 것 3번)
  { label: 'A 방식 (마우스)', params: ['mouse'], scheme: 'A' },
  // 꼬리 공격(auto)이 잡을 것을 골라 꼬리를 뻗고 들 때만 읽는다. 잡기 키는 꼬리를 공격에만 쓰기로 해서 뗐다(반드시 지킬 것 9번)
  { label: '꼬리로 잡기와 들기', params: ['auto.reachFactor', 'auto.behindPenalty', 'auto.switchMargin', 'auto.carryBack', 'auto.carryUp'] },
  // 2026-12-08에 기획 담당이 #7의 빠른 무기를 뺐다. 값과 동작은 다시 넣을 때를 위해 남겼다(rooms/giSection.ts)
  { label: '빠른 무기 (길에서 뺌)', params: ['weaponQuick'] },
  // 2026-12-16에 개발 담당이 #4 고리의 침 몬스터를 뺐다. 길에서 거기에만 나왔고, 동작과 값은 남겼다(sim/guards.ts)
  { label: '침 몬스터 (길에서 뺌)', params: ['foeSpit'] },
  // 뛰어들기 몬스터도 고리에만 하나 있어서 같은 날 작은 몬스터를 돌진 하나로 통일하며 뺐다(개발 담당). 동작, 그림, 값은 남겼다
  { label: '뛰어들기 몬스터 (길에서 뺌)', params: ['foeLeap', 'frames.leaperHeight'] },
  // 꼬리로 친 물건(열매, 폐품)이 튕기는 값과 물건의 재질. 물건은 디버그 키 4로 가는 시험용 방 4에만 있다
  { label: '방 4의 물건', params: ['hit.power', 'hit.maxLaunch', 'hit.lift', 'hit.pushMass', 'hit.cooldownSeconds', 'props'] },
  // 위쪽 인물이 구조물을 떨어뜨리는 대본 사건은 방 4의 결투에만 있다
  { label: '방 4의 대본 사건', params: ['scripted'] },
  // 물러나다가 벽에 몰리면 토리를 뛰어넘는 움직임은 keepAwayGap이 0이면 일어나지 않는다. 보스는 2026-12-16에 가까이에서 쓰는 공격과 뒤로 뛰기로
  // 바꾸며 껐고, 첫 전투 상대는 처음부터 쓰지 않았다
  ...(['boss', 'foe1'] as const).map((body) => ({
    label: `${body === 'boss' ? '보스' : '첫 전투 상대'}의 물러나기와 뛰어넘기`,
    params: ['keepAwayGap', 'cornerSeconds', 'leapWindupSeconds', 'leapSeconds', 'leapHeight', 'leapGap'].map((key) => `${body}.${key}`),
  })),
  // 미끄러운 바닥(rooms.ts의 Surface)은 어느 방에도 없다
  { label: '미끄러운 바닥', params: ['ground.slipperyAccel', 'ground.slipperyDecel'] },
  // 2026-12-14부터 꼬리는 잘려 짧아지지 않아(PLAN 6.2) 프레임의 꼬리를 끊어 그리는 일이 없다. 끊어 그리는 코드는 남겼다(view/toriFrames.ts)
  { label: '프레임의 꼬리 끊어 그리기', params: ['frames.cutTail', 'frames.cutX1', 'frames.cutX2', 'frames.cutX3'] },
];

export interface PanelFolder {
  label: string;
  /** 설정 경로('auto.lashSpeed'). DEFAULTS 차례다. */
  paths: string[];
  /** 이 꼬리 조작 방식일 때만 보인다 */
  scheme?: Scheme;
}

export interface PanelSection {
  label: string;
  folders: PanelFolder[];
}

export interface PanelLayout {
  top: PanelFolder[];
  sections: PanelSection[];
}

/** 설정 경로 전부를 폴더와 칸으로 나눈다. 경로는 꼭 한 번씩 나온다(tests/config.test.ts). */
export function panelLayout(paths: readonly string[] = paramPaths()): PanelLayout {
  const groupOf = (path: string): Group => path.split('.')[0] as Group;
  const expand = (param: string): string[] => (param.includes('.') ? [param] : paths.filter((path) => groupOf(path) === param));
  const legacy = PANEL_LEGACY.map(({ label, params, scheme }) => ({ label, scheme, paths: params.flatMap(expand) }));
  const retired = new Set(legacy.flatMap((folder) => folder.paths));

  const groups = [...new Set(paths.map(groupOf))];
  const folder = (group: Group): PanelFolder => ({
    label: GROUP_LABELS[group] ?? group,
    paths: paths.filter((path) => groupOf(path) === group && !retired.has(path)),
  });
  const placed = new Set<Group>([...PANEL_TOP, ...PANEL_SECTIONS.flatMap((section) => section.groups)]);
  const shown = (folders: PanelFolder[]): PanelFolder[] => folders.filter((entry) => entry.paths.length > 0);

  const top = shown([...PANEL_TOP.filter((group) => groups.includes(group)), ...groups.filter((group) => !placed.has(group))].map(folder));
  const sections = PANEL_SECTIONS.map(({ label, groups: list }) => ({ label, folders: shown(list.filter((group) => groups.includes(group)).map(folder)) }));
  // 맨 아래 칸은 비어도 둔다. 꼬리 조작 방식을 고르는 칸이 여기에 있다
  return { top, sections: [...sections.filter((section) => section.folders.length > 0), { label: LEGACY_SECTION, folders: shown(legacy) }] };
}
