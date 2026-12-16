import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS, FIXED_DT } from '../src/config/defaults';
import { DIALOGUES, dialogueLines, EARLY_ENDINGS, ENDINGS, INTRO_MONOLOGUE, TALKER_NAMES } from '../src/config/dialogue';
import type { DialogueKey, DialogueLine } from '../src/config/dialogue';
import { OPENING } from '../src/config/opening';
import { initPhysics } from '../src/physics/world';
import { ROOMS } from '../src/rooms/rooms';
import { ARRIVED, AT_10, fighting, NO_ROCKS, QUIET, rallied } from './bossRun';
import { phrasesOf, sentencesOf } from '../src/ui/sentences';
import { Duelist, duelRoom, TALKER } from './duelist';

beforeAll(() => initPhysics());

/**
 * 대사를 넘기고 닫는 키(2026-12-14 팀 회의). Space와 Enter로 넘기고 E로는 말만 건다. Esc(Simulation.closeDialogue)는 남은 줄을
 * 끝까지 넘긴 것과 같게 닫는다. 줄이 뜨고 talk.lineHoldSeconds 안에 누른 것은 받지 않는다.
 * 줄이 둘인 대화 아무것으로나 잰다. 결투 시험 방의 인물(x 3m)은 처음 자리(x 1.9m)에서 말을 걸 수 있다.
 */
const CONVERSATIONS = Object.entries(DIALOGUES) as [DialogueKey, readonly DialogueLine[]][];
const TWO_LINES = CONVERSATIONS.find(([, lines]) => lines.length === 2)![0];
const LINES = dialogueLines(TWO_LINES);
const HOLD = DEFAULTS.talk.lineHoldSeconds;
const talkRoom = () => ({ ...duelRoom(), talkers: [{ ...TALKER, lines: TWO_LINES }] });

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

/** 오프닝의 대사. 덩이로 나오는 마지막 대사는 이어 붙여 한 줄로 본다 */
const OPENING_LINES = [OPENING.lines.start, OPENING.lines.leaf, OPENING.lines.fan, OPENING.lines.toll.join(' ')];

/** 글의 길이. 한글 한 글자를 1, 빈칸과 문장부호를 0.5로 센다 */
const units = (text: string): number => [...text].reduce((sum, char) => sum + (char.codePointAt(0)! > 0x7f ? 1 : 0.5), 0);

/**
 * 이야기 글의 분량과 말투(2026-12-16 개발 담당의 "너무 한 번에 다 담으려고 하지 마"). 규칙은 config/dialogue.ts의 머리말에 있다.
 * 넷플릭스의 한국어 자막 규칙(한 줄 16자, 두 줄까지)을 대화 상자 하나에 맞췄다.
 */
describe('대사의 분량과 말투', () => {
  const BOX = 32;
  /** 상자 하나에 들어가지 않는 글. 어느 글이 얼마나 긴지 함께 보인다 */
  const tooLong = (texts: readonly string[], limit = BOX): string[] =>
    texts.filter((text) => units(text) > limit || sentencesOf(text).length > 2).map((text) => `${units(text)}: ${text}`);

  it('한 상자에 두 문장, 32자까지이고, 한 번의 대화는 네 상자, 싸우는 도중에는 한 상자까지다', () => {
    expect(tooLong([INTRO_MONOLOGUE, ...CONVERSATIONS.flatMap(([, lines]) => lines.flatMap(({ text, aside }) => [text, aside ?? '']))])).toEqual([]);
    expect(CONVERSATIONS.filter(([, lines]) => lines.length > 4).map(([key]) => key)).toEqual([]);
    const rallies = ROOMS.flatMap(({ duels }) => duels.flatMap(({ rally }) => (rally ? [rally] : [])));
    expect(rallies.filter((key) => dialogueLines(key).length > 1)).toEqual([]);
  });

  it('오프닝의 대사는 한 줄(16자)이고, 엔딩의 선택지는 한 줄 반, 대답은 한 상자, 그 뒤의 글은 한 문장씩 세 줄까지다', () => {
    expect(tooLong(OPENING_LINES, 16)).toEqual([]);
    expect(tooLong(ENDINGS.map(({ choice }) => choice), 24)).toEqual([]);
    expect(tooLong(ENDINGS.flatMap(({ reply, scene }) => [reply, ...scene]))).toEqual([]);
    expect(ENDINGS.filter(({ scene }) => scene.length > 3 || scene.some((line) => sentencesOf(line).length > 1)).map(({ id }) => id)).toEqual([]);
  });

  it('빠른 엔딩의 글은 두 문장까지이고, 묶음 하나는 폭 320px 화면의 한 줄(18px 글자 15자)에 들어간다', () => {
    for (const { story, note } of Object.values(EARLY_ENDINGS)) {
      for (const text of [story, note]) expect(sentencesOf(text.join(' ')).length).toBeLessThanOrEqual(2);
      expect([...story, ...note].filter((phrase) => units(phrase) > 15)).toEqual([]);
    }
  });

  it('드라코 게임에서 우승하면 날개를 받는다는 것이 첫 전투(#8) 전에 나온다', () => {
    // 2026-12-16에 #2의 글이 바뀌며 이 말이 게임에서 통째로 사라졌다. 어느 자리로 옮기든 한 번은 나와야 왜 싸우는지 안다
    const early = CONVERSATIONS.filter(([key]) => /^scene-[1-7]-/.test(key)).flatMap(([, lines]) => lines.map(({ text }) => text)).join(' ');
    for (const word of ['드라코 게임', '우승', '날개']) expect(early).toContain(word);
  });

  it('경기 진행자는 공식 행사를 진행하는 사람이라 모든 문장을 합쇼체로 끝낸다', () => {
    const spoken = CONVERSATIONS.filter(([key]) => key.startsWith('scene-10-host')).flatMap(([, lines]) => lines.flatMap(({ text }) => sentencesOf(text)));
    expect(spoken.length).toBeGreaterThan(0);
    expect(spoken.filter((sentence) => !/(니다|니까|십시오)[.?]$/.test(sentence))).toEqual([]);
  });

  it('기계가 쓴 티가 나는 말버릇이 없다', () => {
    const texts = [
      ...OPENING_LINES,
      INTRO_MONOLOGUE,
      ...CONVERSATIONS.flatMap(([, lines]) => lines.flatMap(({ text, aside }) => [text, aside ?? ''])),
      ...ENDINGS.flatMap(({ title, choice, reply, scene }) => [title, choice, reply, ...scene]),
      ...Object.values(EARLY_ENDINGS).flatMap(({ story, note }) => [story.join(' '), note.join(' ')]),
    ];
    const habits = [
      /[\u2014·~]/, // 줄표, 가운데 점, 물결
      /!!|\?!|!\?|\.{4,}/, // 느낌표와 물음표 겹치기, 긴 말줄임표
      /, (토리|나루)[.!?]/, // 말끝에 붙인 이름(번역투)
      /비록|존중할게|단 하나|단 한|라는 이름|무의미|후후|쿨럭/, // 글에서만 쓰는 말, 웃음이나 기침을 적은 글
      /자리표시|인물 대사|엔딩 글/, // 채우지 않은 자리
    ];
    expect(texts.filter((text) => habits.some((habit) => habit.test(text)))).toEqual([]);
    // 말줄임표는 한 대화에 한 번까지다
    const pauses = CONVERSATIONS.filter(([, lines]) => lines.flatMap(({ text, aside }) => `${text} ${aside ?? ''}`.match(/\.{2,}/g) ?? []).length > 1);
    expect(pauses.map(([key]) => key)).toEqual([]);
  });
});

/**
 * 대사는 오프닝과 같은 송명 글꼴로 띄운다(2026-12-15, ui/style.css의 ToryStory). 글꼴 파일에는 KS X 1001 한글 2350자와 영문, 문장부호만 들어 있어서
 * 그 밖의 글자는 다른 글꼴로 섞여 나온다. 대사를 더하거나 바꾸면 이 테스트가 빠진 글자를 알려 준다.
 */
describe('대사 글꼴', () => {
  it('오프닝의 대사와 인물의 이름, 대사, 속마음의 글자가 모두 송명 글꼴에 들어 있다', () => {
    const decoder = new TextDecoder('euc-kr');
    const hangul = new Set<string>();
    for (let lead = 0xb0; lead <= 0xc8; lead += 1) {
      for (let trail = 0xa1; trail <= 0xfe; trail += 1) hangul.add(decoder.decode(new Uint8Array([lead, trail])));
    }
    expect(hangul.size).toBe(2350);
    const texts = [...OPENING_LINES, INTRO_MONOLOGUE, ...Object.values(TALKER_NAMES), ...CONVERSATIONS.flatMap(([, lines]) => lines.flatMap((line) => [line.text, line.aside ?? '']))];
    const missing = [...new Set(texts.join(''))].filter((char) => {
      const code = char.codePointAt(0)!;
      if (code >= 0xac00 && code <= 0xd7a3) return !hangul.has(char);
      return code < 0x20 || code > 0x7e;
    });
    expect(missing).toEqual([]);
  });
});

describe('대사 줄바꿈', () => {
  it('문장 끝(마침표, 물음표, 느낌표, 말줄임표) 뒤의 띄어쓰기에서 나누고, 빈칸으로 이으면 원문과 같다', () => {
    expect(sentencesOf('토리는 꼬리가 길어서 잘 뛸 수 있잖아? 저 언덕만 넘으면 드라코 게임 시작이야!')).toEqual([
      '토리는 꼬리가 길어서 잘 뛸 수 있잖아?',
      '저 언덕만 넘으면 드라코 게임 시작이야!',
    ]);
    for (const lines of Object.values(DIALOGUES)) for (const { text } of lines) expect(sentencesOf(text).join(' ')).toBe(text);
  });

  it('꾸미는 말은 뒤 낱말과, 매인 말과 문장 끝의 서술어는 앞 낱말과 묶이고, 묶음을 빈칸으로 이으면 문장과 같다', () => {
    const split = (sentence: string): string => phrasesOf(sentence).join(' | ');
    expect(split('토리는 꼬리가 길어서 잘 뛸 수 있잖아?')).toBe('토리는 | 꼬리가 | 길어서 | 잘 뛸 수 있잖아?');
    expect(split('저 언덕만 넘으면 드라코 게임이야.')).toBe('저 언덕만 | 넘으면 | 드라코 게임이야.');
    expect(split('토리 선수, 결승 진출을 축하드립니다.')).toBe('토리 선수, | 결승 진출을 축하드립니다.');
    expect(split('저 위에 쓸 만한 게 있을 것 같은데, 덤불이 막고 있네.')).toBe('저 위에 | 쓸 만한 게 있을 것 같은데, | 덤불이 | 막고 있네.');
    expect(split('토리는 날개를 달고 드라코의 도시로 올라갔다.')).toBe('토리는 | 날개를 | 달고 | 드라코의 도시로 올라갔다.');
    expect(split('바닥에 누운 토리 위로 깃털 하나가 내려앉았다.')).toBe('바닥에 | 누운 | 토리 | 위로 | 깃털 하나가 내려앉았다.');
    // 화면이 묶음 사이에서만 줄을 바꾸는 글. 묶음이 너무 길면 폭 320px에서 글 상자를 넘친다
    const texts = [...CONVERSATIONS.flatMap(([, lines]) => lines.map(({ text }) => text)), ...ENDINGS.flatMap(({ scene }) => scene)];
    const written = texts.flatMap(sentencesOf);
    for (const sentence of written) expect(phrasesOf(sentence).join(' ')).toBe(sentence);
    expect(written.flatMap(phrasesOf).filter((phrase) => units(phrase) > 13)).toEqual([]);
  });
});
