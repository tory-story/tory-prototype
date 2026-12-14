import { DEFAULT_SCHEME } from '../src/config/presets';
import { describe, expect, it } from 'vitest';
import { cloneConfig, DEFAULTS, getParam, PARAM_META, paramPaths } from '../src/config/defaults';
import { LEGACY_SECTION, PANEL_LEGACY, PANEL_SECTIONS, PANEL_TOP, panelLayout } from '../src/config/panelLayout';
import { buildShareUrl, DEFAULT_ROOM, parseShare } from '../src/config/share';
import { systemKeys } from '../src/ui/controlsGuide';

const PAGE = 'https://example.test/tori/?scheme=B&cfg=old#top';
const cfg = (value: unknown): string => `?cfg=${btoa(JSON.stringify(value)).replace(/=+$/, '')}`;

describe('설정', () => {
  it('모든 설정값이 튜닝 패널 목록에 있고 기본값이 범위 안에 있다', () => {
    expect(Object.keys(PARAM_META).sort()).toEqual(paramPaths().sort());
    for (const path of paramPaths()) {
      const value = getParam(DEFAULTS, path);
      if (typeof value !== 'number') continue;
      const { min, max } = PARAM_META[path];
      expect(value, path).toBeGreaterThanOrEqual(min as number);
      expect(value, path).toBeLessThanOrEqual(max as number);
    }
  });
});

describe('튜닝 패널의 차례', () => {
  it('설정 경로가 모두 한 번씩 폴더에 들어간다', () => {
    const { top, sections } = panelLayout();
    const placed = [...top, ...sections.flatMap((section) => section.folders)].flatMap((folder) => folder.paths);
    expect(placed.sort()).toEqual(paramPaths().sort());
  });

  it('차례와 예전 기능 표에 적은 묶음과 경로가 설정에 있다', () => {
    const groups = new Set(Object.keys(DEFAULTS));
    for (const group of [...PANEL_TOP, ...PANEL_SECTIONS.flatMap((section) => section.groups)]) expect(groups.has(group), group).toBe(true);
    for (const { params } of PANEL_LEGACY) {
      for (const param of params) expect(param.includes('.') ? param in PARAM_META : groups.has(param), param).toBe(true);
    }
  });

  it('맨 위 첫 폴더가 꼬리 공격이고, 어디에도 적지 않은 새 묶음은 맨 위 묶음 뒤에 붙는다', () => {
    const { top } = panelLayout([...paramPaths(), 'newGroup.value']);
    expect(top[0].paths).toContain('auto.lashSpeed');
    expect(top[top.length - 1].paths).toEqual(['newGroup.value']);
  });

  it('A 방식의 값은 맨 아래 칸에서 A를 골랐을 때만 보이는 폴더에 들어간다', () => {
    const { sections } = panelLayout();
    const legacy = sections[sections.length - 1];
    expect(legacy.label).toBe(LEGACY_SECTION);
    expect(legacy.folders.find((folder) => folder.paths.includes('mouse.relative'))?.scheme).toBe('A');
  });
});

describe('공유 링크', () => {
  it('바꾼 값을 링크로 만들었다가 읽으면 그대로다', () => {
    const config = cloneConfig(DEFAULTS);
    config.physics.gravity = 3.5;
    config.view.interpolate = false;
    const session = { scheme: 'B' as const, room: 4, config, debug: true };
    const url = new URL(buildShareUrl(PAGE, session));
    expect(url.origin + url.pathname).toBe('https://example.test/tori/');
    expect(parseShare(url.search, false)).toEqual(session);
  });

  it('기본값과 다른 항목만 넣는다', () => {
    const config = cloneConfig(DEFAULTS);
    const plain = new URL(buildShareUrl(PAGE, { scheme: 'A', room: 1, config, debug: false }));
    expect(plain.searchParams.has('cfg')).toBe(false);
    expect(plain.searchParams.has('debug')).toBe(false);

    config.physics.gravity = 20;
    const changed = new URL(buildShareUrl(PAGE, { scheme: 'A', room: 1, config, debug: false }));
    expect(JSON.parse(atob(changed.searchParams.get('cfg') as string))).toEqual({ 'physics.gravity': 20 });
  });

  it('모르는 항목, 형이 다른 값, 깨진 값은 무시한다', () => {
    const search = cfg({ 'physics.gravity': 12, 'old.removed': 1, 'physics.solverIterations': 'many' });
    const expected = cloneConfig(DEFAULTS);
    expected.physics.gravity = 12;
    expect(parseShare(search).config).toEqual(expected);

    for (const broken of ['?cfg=%%%', '?cfg=abc', cfg(null), cfg([1]), cfg(7)]) {
      expect(parseShare(broken).config).toEqual(DEFAULTS);
    }
    expect(parseShare('?scheme=Z&room=9')).toMatchObject({ scheme: DEFAULT_SCHEME, room: DEFAULT_ROOM });
    // 지운 방(1~3)의 번호로 열면 처음 여는 방으로 간다
    for (const room of [1, 2, 3]) expect(parseShare(`?room=${room}`).room).toBe(DEFAULT_ROOM);
  });

  it('디버그 키는 주소의 debug가 정하고, 없으면 빌드마다의 기본값을 쓴다(PLAN 7.10)', () => {
    expect(parseShare('', false).debug).toBe(false);
    expect(parseShare('', true).debug).toBe(true);
    expect(parseShare('?debug=1', false).debug).toBe(true);
    expect(parseShare('?debug=0', true).debug).toBe(false);
  });

  it('디버그 키를 끄면 도움말에 Q, 숫자 키, R이 나오지 않고, 지도(M)는 늘 나온다(PLAN 2.10)', () => {
    const keys = (debug: boolean): string[] => systemKeys(debug).map(([key]) => key);
    expect(keys(true)).toEqual(expect.arrayContaining(['Q 1초 누르기', '4, 5', 'R', 'M']));
    expect(keys(false).filter((key) => /Q|R|^\d/.test(key))).toEqual([]);
    expect(keys(false)).toEqual(expect.arrayContaining(['M', 'Esc']));
  });

  it('범위를 벗어난 값은 범위 안으로 자른다', () => {
    const { config } = parseShare(cfg({ 'physics.solverIterations': 1e9, 'physics.maxStepsPerFrame': 2.4 }));
    expect(config.physics.solverIterations).toBe(PARAM_META['physics.solverIterations'].max);
    expect(config.physics.maxStepsPerFrame).toBe(2);
  });
});
