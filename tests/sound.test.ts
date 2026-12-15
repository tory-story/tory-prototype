import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { countTicked, heldLevels, SILENT, SOUND_OF, sirenLevel, soundsFor, VIEW_SOUNDS } from '../src/audio/cues';
import { MUSIC_NAMES, musicLevels } from '../src/audio/music';
import { fileVariants, SOUND_NAMES, SOUNDS, soundOfFile, soundVolume } from '../src/audio/sounds';
import { loudestPower, PEAK, render, seedOf, soundLength } from '../src/audio/synth';
import { cloneConfig, DEFAULTS, FIXED_DT } from '../src/config/defaults';
import type { GameConfig } from '../src/config/defaults';
import { initPhysics } from '../src/physics/world';
import { GI_SECTION } from '../src/rooms/giSection';
import type { GuardData, RoomData } from '../src/rooms/rooms';
import { createInputState } from '../src/sim/inputState';
import type { InputState } from '../src/sim/inputState';
import { Simulation } from '../src/sim/simulation';
import type { SimEvent } from '../src/sim/simulation';
import type { GameState } from '../src/state/gameState';
import { Duelist, faceToFace, PASSIVE } from './duelist';
import { ground, room } from './testRooms';

beforeAll(() => initPhysics());

/** 효과음(PLAN 3.1). 사건마다 소리가 정해져 있는지, 합성한 소리가 깨지지 않는지, 시뮬레이션이 소리를 붙일 사건을 내는지 본다. */

const RATE = 44100;
const SOUND_DIR = join(__dirname, '../src/assets/sounds');
/** 소리 파일 한 개의 크기 상한(byte). 내려받는 크기를 줄이려고 개발 쪽이 둔 자리값이다(CONTRIBUTING.md) */
const MAX_FILE_BYTES = 300 * 1024;
const AUDIO_FILE = /\.(ogg|wav|mp3|m4a)$/;

describe('사건과 소리의 표', () => {
  it('모든 사건에 소리가 있거나, 소리를 내지 않는 까닭이 적혀 있다', () => {
    for (const event of Object.keys(SOUND_OF) as SimEvent[]) {
      if (SOUND_OF[event] === null) expect(SILENT[event], event).toBeTruthy();
      else for (const name of soundsFor([event])) expect(SOUNDS[name], `${event} → ${name}`).toBeDefined();
    }
    for (const event of Object.keys(SILENT) as SimEvent[]) expect(SOUND_OF[event], event).toBeNull();
  });

  it('만든 소리는 모두 어느 사건이나 카운트, 되풀이하는 소리에서 쓰인다', () => {
    const fromEvents = soundsFor(Object.keys(SOUND_OF) as SimEvent[]);
    const used = new Set<string>([...fromEvents, ...VIEW_SOUNDS, ...Object.keys(heldLevels(true, 1))]);
    for (const name of SOUND_NAMES) expect(used.has(name), name).toBe(true);
  });

  it('바위가 구르기 시작할 때와 바위 조각이 떨어지기 시작할 때 땅이 낮게 울리고(tremor), 바위 조각은 부스러기 소리를 함께 낸다(10절 8단계)', () => {
    expect(soundsFor(['boulder-roll'])).toEqual(['tremor']);
    expect(soundsFor(['rock-fall'])).toEqual(['tremor', 'pebbles']);
    expect(soundsFor(['boulder-roll', 'rock-fall'])).toEqual(['tremor', 'pebbles']);
  });

  it('한 프레임에 같은 소리가 여러 번 나오면 한 번만, 처음 나온 차례대로 낸다', () => {
    expect(soundsFor(['foe-hit', 'heavy-hit', 'guard-hit', 'swing', 'no-room'])).toEqual(['hit', 'heavy', 'swing']);
  });

  it('소리의 크기는 전체 크기, 묶음의 크기, 소리마다의 크기를 곱한 것이다', () => {
    const settings = { ...DEFAULTS.sound, volume: 0.5, hitVolume: 0.8 };
    expect(soundVolume(SOUNDS.hit, settings)).toBeCloseTo(0.5 * 0.8 * SOUNDS.hit.volume);
    expect(soundVolume(SOUNDS.hit, { ...settings, volume: 0 })).toBe(0);
  });
});

describe('배경음악', () => {
  const { sound } = DEFAULTS;
  const ROAD = { fighting: false, downed: false, silent: false };

  it('길에서는 길의 곡만, 싸울 때는 전투 곡만 난다', () => {
    expect(musicLevels(ROAD, sound)).toMatchObject({ battle: 0 });
    expect(musicLevels(ROAD, sound).road).toBeGreaterThan(0);
    expect(musicLevels({ ...ROAD, fighting: true }, sound)).toMatchObject({ road: 0 });
    expect(musicLevels({ ...ROAD, fighting: true }, sound).battle).toBeGreaterThan(0);
  });

  it('쓰러지면 작아지고, 음악 없이 두는 장면이나 소리를 끄면 나지 않는다', () => {
    expect(musicLevels({ ...ROAD, downed: true }, sound).road).toBeCloseTo(musicLevels(ROAD, sound).road * sound.musicDowned);
    expect(musicLevels({ ...ROAD, silent: true }, sound)).toEqual({ road: 0, battle: 0 });
    expect(musicLevels(ROAD, { ...sound, enabled: false })).toEqual({ road: 0, battle: 0 });
  });

  it('곡마다 파일이 있고 한 개가 3MB를 넘지 않는다', () => {
    for (const name of MUSIC_NAMES) {
      const { size } = statSync(join(__dirname, `../src/assets/music/${name}.ogg`));
      expect(size, name).toBeGreaterThan(0);
      expect(size, name).toBeLessThanOrEqual(3 * 1024 * 1024);
    }
  });
});

describe('땅 울림', () => {
  it('참이면 1, 수를 주면 0과 1 사이로 자른 그 크기로 되풀이한다(바위가 구르기 전과 덫이 들썩일 때)', () => {
    expect(heldLevels(true, 0).rumble).toBe(1);
    expect(heldLevels(false, 0).rumble).toBe(0);
    expect(heldLevels(0.35, 0).rumble).toBeCloseTo(0.35, 9);
    expect(heldLevels(1.7, 0).rumble).toBe(1);
    expect(heldLevels(-0.2, 0).rumble).toBe(0);
  });
});

describe('합성한 소리', () => {
  it.each(SOUND_NAMES)('%s: 길이가 있고, 값이 깨지지 않고, 크기가 넘치지 않는다', (name) => {
    const { synth } = SOUNDS[name];
    const samples = render(synth, RATE, seedOf(name));
    // 되풀이하는 소리는 한 바퀴(loop초), 한 번 나는 소리는 겹(layer)마다의 시작과 길이에서 정한 길이다
    const seconds = synth.loop ?? soundLength(synth);
    expect(Math.abs(samples.length - seconds * RATE)).toBeLessThanOrEqual(1);
    expect(samples.length).toBeGreaterThan(RATE * 0.03);
    let peak = 0;
    for (const value of samples) {
      expect(Number.isFinite(value)).toBe(true);
      peak = Math.max(peak, Math.abs(value));
    }
    expect(peak).toBeGreaterThan(PEAK * 0.99);
    expect(peak).toBeLessThanOrEqual(PEAK + 1e-6);
    if (synth.loop) {
      // 되풀이하는 소리는 끝에서 처음으로 넘어갈 때 튀지 않는다. 이음매의 차이가 소리 안에서 이웃한 표본의 차이보다 크지 않아야 한다
      let step = 0;
      for (let i = 1; i < samples.length; i += 1) step = Math.max(step, Math.abs(samples[i] - samples[i - 1]));
      expect(Math.abs(samples[0] - samples[samples.length - 1])).toBeLessThanOrEqual(step);
    } else {
      // 한 번 나는 소리는 끝이 잦아든다(뚝 끊기는 소리가 나지 않는다)
      expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.01);
      expect(soundLength(synth)).toBeLessThan(3);
    }
  });

  it('소리의 크기는 가장 센 50ms 창의 제곱 평균이고, 채널을 평균해서 잰다', () => {
    const quiet = new Float32Array(RATE).fill(0.1);
    const loud = new Float32Array(RATE).fill(0.1);
    loud.fill(0.5, RATE / 2, RATE / 2 + RATE * 0.05);
    expect(loudestPower([quiet], RATE)).toBeCloseTo(0.01);
    expect(loudestPower([loud], RATE)).toBeCloseTo(0.25);
    // 왼쪽과 오른쪽이 반대면 모노로 합쳐 0이다
    expect(loudestPower([new Float32Array(100).fill(0.5), new Float32Array(100).fill(-0.5)], RATE)).toBe(0);
    expect(loudestPower([], RATE)).toBe(0);
  });

  it('같은 이름의 소리는 몇 번을 만들어도 같다(한 번 만들어 다시 쓴다)', () => {
    const a = render(SOUNDS.hit.synth, RATE, seedOf('hit'));
    const b = render(SOUNDS.hit.synth, RATE, seedOf('hit'));
    expect(Array.from(a)).toEqual(Array.from(b));
  });
});

describe('소리 폴더의 녹음 파일', () => {
  const files = readdirSync(SOUND_DIR);

  it('파일 이름이 모두 소리 이름이거나 소리 이름 뒤에 번호를 붙인 것이고, 한 개가 300KB를 넘지 않는다', () => {
    for (const file of files) {
      if (file === 'README.md') continue;
      expect(file, '소리 폴더에는 소리 파일과 README.md만 둔다').toMatch(AUDIO_FILE);
      const base = file.replace(AUDIO_FILE, '');
      expect(soundOfFile(base), `${file}의 이름에 맞는 소리가 없다`).not.toBeNull();
      expect(statSync(join(SOUND_DIR, file)).size, file).toBeLessThanOrEqual(MAX_FILE_BYTES);
    }
  });

  it('번호를 붙인 파일은 앞의 이름이 같은 소리에만 들어간다', () => {
    const names = ['swing-1', 'swing-2', 'swing-heavy-1', 'snap', 'rope-snap-1'];
    expect(fileVariants('swing', names)).toEqual(['swing-1', 'swing-2']);
    expect(fileVariants('swing-heavy', names)).toEqual(['swing-heavy-1']);
    expect(fileVariants('snap', names)).toEqual(['snap']);
    expect(fileVariants('rope-snap', names)).toEqual(['rope-snap-1']);
    expect(soundOfFile('swing-heavy-2')).toBe('swing-heavy');
    expect(soundOfFile('Swing-1')).toBeNull();
  });
});

describe('카운트와 사이렌', () => {
  it('카운트의 숫자가 새로 뜰 때마다 한 번 소리를 낸다', () => {
    expect(countTicked(null, 1)).toBe(true);
    expect(countTicked(1, 1)).toBe(false);
    expect(countTicked(1, 2)).toBe(true);
    expect(countTicked(2, null)).toBe(false);
  });

  it('사이렌은 탈락한 뒤 at초에 울리기 시작해 커지고, length초 뒤에 잦아들어 그친다', () => {
    const { sirenAt, sirenSeconds } = DEFAULTS.sound;
    expect(sirenLevel(null, sirenAt, sirenSeconds)).toBe(0);
    expect(sirenLevel(sirenAt - 0.1, sirenAt, sirenSeconds)).toBe(0);
    expect(sirenLevel(sirenAt + 0.3, sirenAt, sirenSeconds)).toBeCloseTo(0.5);
    expect(sirenLevel(sirenAt + sirenSeconds / 2, sirenAt, sirenSeconds)).toBe(1);
    expect(sirenLevel(sirenAt + sirenSeconds - 0.75, sirenAt, sirenSeconds)).toBeCloseTo(0.5);
    expect(sirenLevel(sirenAt + sirenSeconds + 0.1, sirenAt, sirenSeconds)).toBe(0);
    expect(sirenLevel(10, sirenAt, 0)).toBe(0);
  });
});

/** 바닥 윗면이 y = 0인 평지. 대시가 열린 상태로 시작한다. */
const FLAT: RoomData = { ...room([ground(0, 80)]), spawn: { x: 10, y: -0.5 } };
const UNLOCKED: Partial<GameState> = { rewinds: 1, lights: 2 };

function setup(initial: Partial<GameState> = UNLOCKED, config: GameConfig = cloneConfig(DEFAULTS)) {
  const sim = new Simulation(config, FLAT, 'B', initial);
  const input = createInputState();
  for (let i = 0; i < 20; i += 1) sim.step(input);
  sim.drainEvents();
  return { sim, input };
}

/** seconds초 동안 돌리며 사건을 모은다. script는 스텝마다 입력을 정한다 */
function collect(sim: Simulation, input: InputState, seconds: number, script: (frame: number) => void = () => undefined): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i += 1) {
    script(i);
    sim.step(input);
    events.push(...sim.drainEvents());
  }
  return events;
}

const countOf = (events: SimEvent[], event: SimEvent): number => events.filter((each) => each === event).length;

describe('시뮬레이션이 내는 움직임의 사건', () => {
  it('공격을 누르면 꼬리를 휘두를 때 swing이 한 번 나고, 상대를 맞히면 foe-hit이 난다', () => {
    const run = new Duelist('B', faceToFace(0.8), PASSIVE).seconds(1.5);
    const before = run.events.length;
    run.input.pressed.attack = true;
    run.seconds(0.6);
    const events = run.events.slice(before);
    expect(countOf(events, 'swing')).toBe(1);
    expect(events).toContain('foe-hit');
  });

  it('근접 강타 무기는 heavy-swing, 숨은 무기는 bite를 낸다. 무기마다의 동작을 끄면 강타 무기도 swing이다', () => {
    for (const [weapon, ownMoves, expected] of [
      ['heavy', true, 'heavy-swing'],
      ['hidden', true, 'bite'],
      ['heavy', false, 'swing'],
    ] as const) {
      const config = cloneConfig(DEFAULTS);
      config.weapon.ownMoves = ownMoves;
      const { sim, input } = setup({ ...UNLOCKED, weapon }, config);
      const events = collect(sim, input, 2, (i) => (input.pressed.attack = i === 0));
      expect(events, `${weapon} ${ownMoves}`).toContain(expected);
      expect(events.filter((event) => event === 'swing' || event === 'heavy-swing' || event === 'bite')).toEqual([expected]);
    }
  });

  it('대시를 누르면 dash가 한 번 난다', () => {
    const { sim, input } = setup();
    const events = collect(sim, input, 1, (i) => (input.pressed.dash = i === 0));
    expect(countOf(events, 'dash')).toBe(1);
  });

  it('점프하면 jump가 나고, 내려와 땅에 닿으면 land가 한 번 난다', () => {
    const { sim, input } = setup();
    const events = collect(sim, input, 2, (i) => {
      input.pressed.jump = i === 0;
      input.held.jump = i < 30;
    });
    expect(countOf(events, 'jump')).toBe(1);
    expect(countOf(events, 'land')).toBe(1);
    expect(events.indexOf('jump')).toBeLessThan(events.indexOf('land'));
  });

  it('평지를 걸을 때는 land가 나지 않는다', () => {
    const { sim, input } = setup();
    input.moveX = 1;
    expect(collect(sim, input, 2)).not.toContain('land');
  });
});

describe('경비 몬스터와 싸움 상대의 예고', () => {
  it('경비 몬스터 앞에 서 있으면 guard-windup, guard-lunge, guard-shove 차례로 난다', () => {
    const guard = GI_SECTION.guards?.find((each) => each.id === 'scene-7-guard') as GuardData;
    const config = cloneConfig(DEFAULTS);
    config.guard.sendBack = false;
    const sim = new Simulation(config, GI_SECTION, 'B', { rewinds: 1, lights: DEFAULTS.tail.sections - 1 });
    const front = guard.x + (guard.facing * guard.width) / 2;
    sim.enterRoom(GI_SECTION, { x: front + guard.facing * 0.5, y: guard.y - 0.5 });
    const events = collect(sim, createInputState(), 4);
    const windup = events.indexOf('guard-windup');
    const lunge = events.indexOf('guard-lunge');
    expect(windup).toBeGreaterThanOrEqual(0);
    expect(lunge).toBeGreaterThan(windup);
    expect(events.indexOf('guard-shove')).toBeGreaterThanOrEqual(lunge);
  });

  it('첫 전투의 상대는 공격하기 전에 foe-windup을 내고, 몸으로 덤빌 때 foe-attack을 낸다', () => {
    const run = new Duelist('B', faceToFace(2));
    run.until(() => run.events.includes('foe-attack'), 12);
    expect(run.events).toContain('duel-start');
    const attack = run.events.indexOf('foe-attack');
    expect(attack).toBeGreaterThan(0);
    expect(run.events.slice(0, attack)).toContain('foe-windup');
  });
});
