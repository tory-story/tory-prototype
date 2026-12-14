import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { dialogueLines } from '../src/config/dialogue';
import { initPhysics } from '../src/physics/world';
import { ARRIVED, AT_10, fighting, NO_ROCKS, QUIET, rallied } from './bossRun';
import { Duelist, duelRoom, TALKER } from './duelist';

beforeAll(() => initPhysics());

/**
 * 대사를 넘기고 닫는 키(2026-12-14 팀 회의). Space와 Enter로 넘기고 E로는 말만 건다. Esc(Simulation.closeDialogue)는 남은 줄을
 * 끝까지 넘긴 것과 같게 닫는다. 줄이 뜨고 talk.lineHoldSeconds 안에 누른 것은 받지 않는다.
 * 줄이 둘인 #4 보스의 대사로 잰다(#2는 2026-12-15에 한 줄이 되었다). 결투 시험 방의 인물(x 3m)은 처음 자리(x 1.9m)에서 말을 걸 수 있다.
 */
const LINES = dialogueLines('scene-4-boss');
const HOLD = DEFAULTS.talk.lineHoldSeconds;
const talkRoom = () => ({ ...duelRoom(), talkers: [{ ...TALKER, lines: 'scene-4-boss' as const }] });

/** 땅에 서서 말을 건다. 첫 줄이 뜬 채로 준다 */
function talking(): Duelist {
  const run = new Duelist('B', talkRoom()).seconds(0.5);
  expect(run.sim.tori.grounded).toBe(true);
  run.pressE();
  expect(run.sim.dialogue?.text).toBe(LINES[0].text);
  return run;
}

/** Space를 한 번 누른다. 점프와 대사 넘기기가 함께 눌린다(view/inputReader.ts) */
function pressSpace(run: Duelist): void {
  run.input.pressed.jump = true;
  run.input.pressed.nextLine = true;
  run.seconds(FIXED_DT);
}

/** seconds 동안 몸통 중심이 가장 높이 올라간 거리(m). 위가 양수다 */
function rise(run: Duelist, seconds: number): number {
  const ground = run.center.y;
  let highest = 0;
  run.seconds(seconds, () => {
    highest = Math.max(highest, ground - run.center.y);
  });
  return Math.max(highest, ground - run.center.y);
}

describe('대사 넘기기', () => {
  it('E로는 넘어가지 않고, Space와 Enter로 한 줄씩 넘어간다', () => {
    const run = talking();
    run.seconds(HOLD + 0.1);
    run.pressE();
    expect(run.sim.dialogue?.text).toBe(LINES[0].text);
    // Enter는 대사 넘기기만 누른다
    run.input.pressed.nextLine = true;
    run.seconds(FIXED_DT);
    expect(run.sim.dialogue?.text).toBe(LINES[1].text);
    run.seconds(HOLD + 0.1);
    pressSpace(run);
    expect(run.sim.dialogue).toBeNull();
  });

  it('줄이 뜨고 talk.lineHoldSeconds가 지나기 전에 누른 것은 받지 않고, 넘김 표시도 그 뒤에 뜬다', () => {
    const run = talking();
    expect(run.sim.lineReady).toBe(false);
    pressSpace(run);
    run.seconds(HOLD - 0.1);
    expect(run.sim.lineReady).toBe(false);
    pressSpace(run);
    expect(run.sim.dialogue?.text).toBe(LINES[0].text);
    run.until(() => run.sim.lineReady, 0.2);
    expect(run.sim.lineReady).toBe(true);
    pressSpace(run);
    // 다음 줄이 뜨면 다시 기다린다
    expect(run.sim.dialogue?.text).toBe(LINES[1].text);
    expect(run.sim.lineReady).toBe(false);
  });

  it('마지막 줄을 Space로 닫아도 토리가 뛰지 않는다. 대사가 없을 때의 Space는 점프다', () => {
    const run = talking();
    run.nextLine();
    run.until(() => run.sim.lineReady, 1);
    pressSpace(run);
    expect(run.sim.dialogue).toBeNull();
    expect(rise(run, 0.6)).toBeLessThan(0.05);
    expect(run.sim.tori.grounded).toBe(true);
    // 견줄 것: 대사가 없으면 같은 입력에 뛰어오른다
    pressSpace(run);
    expect(rise(run, 0.6)).toBeGreaterThan(0.5);
  });

  it('대사가 떠 있는 동안 누른 Space는 점프로 남지 않는다', () => {
    const run = talking();
    pressSpace(run);
    run.until(() => run.sim.lineReady, 1);
    run.nextLine();
    expect(run.sim.dialogue?.text).toBe(LINES[1].text);
    run.seconds(HOLD + 0.1);
    run.input.pressed.nextLine = true;
    run.seconds(FIXED_DT);
    expect(run.sim.dialogue).toBeNull();
    expect(rise(run, 0.6)).toBeLessThan(0.05);
  });
});

describe('Esc로 대사 닫기(Simulation.closeDialogue)', () => {
  it('남은 줄과 함께 닫고 바로 움직일 수 있다. 대사가 없으면 아무 일도 하지 않는다', () => {
    const run = talking();
    expect(run.sim.closeDialogue()).toBe(true);
    expect(run.sim.dialogue).toBeNull();
    expect(run.sim.closeDialogue()).toBe(false);
    // 남은 줄이 다음에 다시 뜨지 않는다
    run.seconds(HOLD + 0.1);
    run.input.pressed.nextLine = true;
    run.seconds(FIXED_DT);
    expect(run.sim.dialogue).toBeNull();
    expect(run.sim.state.talkedTo).toEqual([TALKER.id]);
    const x = run.center.x;
    run.input.moveX = 1;
    run.seconds(0.5);
    expect(run.center.x).toBeGreaterThan(x + 0.5);
  });

  it('보스전 앞 대사를 닫으면 끝까지 넘긴 것과 같이 싸움이 시작된다', () => {
    const run = new Duelist('B', AT_10, QUIET, ARRIVED).seconds(FIXED_DT);
    expect(run.sim.dialogue).not.toBeNull();
    expect(run.duel.phase).toBe('waiting');
    run.sim.closeDialogue();
    run.until(() => run.duel.phase === 'fighting', DEFAULTS.duel.startSeconds + 1);
    expect(run.duel.phase).toBe('fighting');
  });

  it('보스가 2페이즈로 넘어갈 때의 대사를 닫으면 보스가 올라간다', () => {
    const run = rallied(fighting(new Duelist('B', AT_10, { ...QUIET, ...NO_ROCKS }, ARRIVED)));
    expect(run.sim.dialogue).not.toBeNull();
    run.sim.closeDialogue();
    run.until(() => run.foe.phase === 'ride', DEFAULTS.boss2.tauntSeconds + 0.2);
    expect(run.foe.phase).toBe('ride');
  });
});
