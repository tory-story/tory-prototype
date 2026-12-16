import { EARLY_ENDINGS, endingsFor, TALKER_NAMES } from '../config/dialogue';
import { ENDING_SCENE, EndingScene } from './endingScene';
import type { EarlyEndingKind, EndingData, EndingSide } from '../config/dialogue';
import type { Scheme } from '../config/presets';
import type { VolumeName } from '../config/userSettings';
import type { CrisisStage } from '../sim/crisis';
import type { Dialogue } from '../sim/talker';
import type { SystemCommands } from '../view/inputReader';
import { commonKeys, keyList, SCHEME_GUIDES, systemKeys } from './controlsGuide';
import { button as makeButton, element } from './dom';
import { phrasesOf, sentencesOf } from './sentences';
import { menuBox } from './menuBox';
import { SettingsPanel } from './settingsPanel';
import { TailHud } from './tailHud';
import type { TailStatus } from './tailHud';
import { WeaponHud } from './weaponHud';
import type { ScreenPoint, WeaponSlots } from './weaponHud';

const TOAST_MS = 2500;

/** 전광판에 띄울 것. 앞이 토리, 뒤가 상대다. 체력(0~1)은 디버그 모드에서만 있다(scoreboardFor). */
export interface Scoreboard {
  numbers: readonly [string, string];
  health: readonly [number, number] | null;
}

/**
 * 싸우는 동안 띄울 전광판. 디버그 모드(주소의 ?debug=1)에서는 두 참가자의 번호와 체력바를 띄운다. 디버그 모드가 아니면 띄우지 않고,
 * 튜닝 값 duel.scoreboard를 켰을 때만 번호를 띄운다. 번호는 자리표시라, 체력바 없는 전광판은 내용 없는 띠로만 보였다(2026-12-09 사용자 결정).
 * 2026-12-14부터 체력은 왼쪽 위의 체력 칸과 상대의 머리 위 체력바로 늘 보인다(PLAN 6.3).
 */
export function scoreboardFor(
  numbers: readonly [string, string],
  health: readonly [number, number],
  shown: boolean,
  debug: boolean,
): Scoreboard | null {
  if (debug) return { numbers, health };
  return shown ? { numbers, health: null } : null;
}

type ToggleName = 'debug' | 'panel' | 'help';

const BUTTONS: { name: ToggleName; command: 'toggleDebug' | 'togglePanel' | 'toggleHelp'; label: string; key: string; tooltip: string }[] = [
  { name: 'debug', command: 'toggleDebug', label: '디버그', key: 'F1', tooltip: '물리 디버그 그리기' },
  { name: 'panel', command: 'togglePanel', label: '패널', key: 'F2', tooltip: '튜닝 패널 열고 닫기' },
  { name: 'help', command: 'toggleHelp', label: '도움말', key: 'F3', tooltip: '조작 도움말 열고 닫기' },
];

/** 화면 구석의 단추, 빌드 버전, 도움말, 일시정지 창, 짧은 알림, 대화 상자. 게임 화면 위에 DOM으로 올린다. */
export class Hud {
  /** 엔딩의 선택지를 골랐을 때 부른다(플레이테스트 기록, src/records/) */
  onEndingChosen?: (id: EndingData['id']) => void;
  /** 설정 화면을 열고 닫을 때(참이면 열림), 설정 화면에서 소리 크기를 바꿀 때 부른다 */
  onSettings?: (open: boolean) => void;
  onVolume?: (name: VolumeName) => void;
  private settings: SettingsPanel | null = null;
  private readonly root: HTMLElement;
  private readonly debug: boolean;
  private readonly pausePanel = element('div', 'hud-pause');
  /** 일시정지 창의 버튼. 위아래 키로 옮겨 다닌다 */
  private readonly pauseButtons: HTMLButtonElement[] = [];
  private paused = false;
  private readonly detach = new AbortController();
  private readonly buttons = new Map<ToggleName, HTMLButtonElement>();
  private readonly status = element('div', 'hud-status');
  private readonly help = element('div', 'menu-box hud-help');
  private readonly toast = element('div', 'hud-toast');
  private readonly copyBox = element('div', 'menu-box hud-copy');
  private readonly copyText = element('textarea', '');
  private readonly dialogue = element('div', 'dialogue');
  private readonly speaker = element('p', 'dialogue-speaker');
  private readonly line = element('p', 'dialogue-line');
  /** 줄 끝에 작게 붙는 속마음(Dialogue.aside) */
  private readonly aside = element('p', 'dialogue-aside');
  private readonly lineNext = element('span', 'dialogue-next', '▼');
  private readonly board = element('div', 'scoreboard');
  private readonly boardNumbers = [element('p', 'score-number'), element('p', 'score-number')] as const;
  private readonly boardFills = [element('div', 'score-fill'), element('div', 'score-fill')] as const;
  private readonly boardBars = [element('div', 'score-bar'), element('div', 'score-bar')] as const;
  private readonly danger = element('div', 'danger');
  /** 토리가 맞은 순간 한 번 붉어졌다 걷히는 가장자리 */
  private readonly hurtEdge = element('div', 'hurt-edge');
  /** 왼쪽 위의 꼬리 그림(불빛과 게이지)과 체력 칸(PLAN 6.2, 6.3) */
  private readonly tail = new TailHud();
  /** 왼쪽 아래의 무기 칸 */
  private readonly weapons = new WeaponHud(this.detach.signal);
  private readonly ending = element('div', 'bad-ending early');
  private readonly finale = element('div', 'bad-ending finale');
  private readonly commands: SystemCommands;
  /** 띄운 엔딩 화면의 쪽. 고른 뒤에도 같은 쪽이면 다시 그리지 않는다. */
  private shownFinale: EndingSide | null = null;
  /** 엔딩을 고른 뒤의 장면 */
  private endingScene: EndingScene | null = null;
  /** 엔딩 장면이 보스전 승리로 뜬 것인지 */
  private finaleScene = false;
  private shownEnding: EarlyEndingKind | null = null;
  private shownDanger: CrisisStage = 0;
  private shownDialogue: Dialogue | null = null;
  private shownBoard = '';
  private toastTimer = 0;

  /** debug가 꺼져 있으면 왼쪽 위의 버튼 셋(F1~F3 키는 그대로 듣는다), 도움말의 디버그 키, 일시정지 창의 "처음부터"를 뺀다(PLAN 7.10) */
  constructor(root: HTMLElement, commands: SystemCommands, debug: boolean) {
    this.root = root;
    this.debug = debug;
    this.commands = commands;
    const bar = element('div', 'hud-bar');
    for (const { name, command, label, key, tooltip } of BUTTONS) {
      const button = element('button', 'hud-button');
      button.type = 'button';
      button.title = tooltip;
      button.append(label, element('kbd', '', key));
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => commands[command]());
      this.buttons.set(name, button);
      bar.append(button);
    }

    this.pauseButtons.push(makeButton('계속하기', 'hud-button', () => commands.togglePause()));
    this.pauseButtons.push(makeButton('설정', 'hud-button', () => this.openSettings()));
    if (debug) this.pauseButtons.push(makeButton('처음부터', 'hud-button', () => commands.restartRoom()));
    this.pauseButtons.push(makeButton('첫 화면으로', 'hud-button', () => commands.toStart()));
    const pauseBox = menuBox();
    pauseBox.append(element('h2', '', '일시정지'), ...this.pauseButtons, element('p', 'menu-hint', '↑↓ 이동   Enter 선택   Esc 계속하기'));
    this.pausePanel.setAttribute('role', 'dialog');
    this.pausePanel.setAttribute('aria-label', '일시정지');
    this.pausePanel.append(pauseBox);
    // 게임의 InputReader보다 먼저 등록해, 메뉴를 옮기는 키를 게임이 받지 않게 한다
    window.addEventListener('keydown', (event) => this.onPauseKey(event), { capture: true, signal: this.detach.signal });
    this.pausePanel.hidden = true;
    this.help.hidden = true;
    this.toast.hidden = true;
    this.toast.setAttribute('role', 'status');

    const close = element('button', 'hud-button', '닫기');
    close.type = 'button';
    close.addEventListener('click', () => {
      this.copyBox.hidden = true;
    });
    this.copyText.readOnly = true;
    this.copyText.rows = 6;
    this.copyBox.append(
      element('p', '', '복사하지 못했습니다.'),
      element('p', '', '아래 내용을 직접 복사해 주세요.'),
      this.copyText,
      close,
    );
    this.copyBox.hidden = true;

    // 대사를 넘기는 키(Space, Enter)와 닫는 키(Esc)는 도움말에만 적고, 상자에는 넘길 수 있다는 표시만 둔다(PLAN 2.5).
    // 표시는 줄이 뜨고 talk.lineHoldSeconds가 지나 넘길 수 있게 된 뒤에 뜬다
    this.dialogue.append(this.speaker, this.line, this.aside, this.lineNext);
    // 대사 글꼴(style.css의 ToryStory)을 미리 받아 둔다. 첫 대사가 다른 글꼴로 떴다가 바뀌지 않게 한다
    void document.fonts?.load('21px ToryStory').catch(() => undefined);
    this.dialogue.setAttribute('aria-live', 'polite');
    this.dialogue.hidden = true;

    // 전광판은 두 참가자의 번호만 보여 준다. 문장은 넣지 않는다(PLAN 7.6). 체력바는 개발자가 켤 때만 뜬다(PLAN 2.3).
    this.boardNumbers.forEach((number, i) => {
      const side = element('div', 'score');
      const bar = this.boardBars[i];
      bar.append(this.boardFills[i]);
      side.append(number, bar);
      this.board.append(side);
    });
    this.board.hidden = true;
    this.ending.hidden = true;
    this.ending.setAttribute('aria-live', 'polite');
    // 붉은 가장자리는 보기만 하는 장식이라 화면 읽기 프로그램에는 알리지 않는다
    this.danger.setAttribute('aria-hidden', 'true');
    this.hurtEdge.setAttribute('aria-hidden', 'true');
    this.finale.hidden = true;
    this.finale.setAttribute('aria-live', 'polite');

    root.replaceChildren(
      this.danger,
      this.hurtEdge,
      this.tail.root,
      this.weapons.root,
      ...(debug ? [bar] : []),
      this.board,
      this.help,
      this.dialogue,
      this.ending,
      this.finale,
      this.pausePanel,
      this.toast,
      this.copyBox,
      this.status,
    );
  }

  /** 결투 중에만 화면 위쪽에 전광판을 띄운다. 프레임마다 불러도 바뀔 때만 고친다. */
  showScoreboard(board: Scoreboard | null): void {
    const key = board ? `${board.numbers.join('|')}|${board.health?.map((h) => h.toFixed(3)).join('|') ?? '-'}` : '';
    if (key === this.shownBoard) return;
    this.shownBoard = key;
    this.board.hidden = board === null;
    if (!board) return;
    const { health } = board;
    board.numbers.forEach((number, i) => {
      this.boardNumbers[i].textContent = number;
      this.boardBars[i].hidden = health === null;
      if (health) this.boardFills[i].style.width = `${Math.round(Math.min(1, Math.max(0, health[i])) * 1000) / 10}%`;
    });
  }

  /** 왼쪽 위의 꼬리 불빛, 꼬리 게이지, 체력 칸. 프레임마다 불러도 바뀔 때만 고친다. */
  showTail(status: TailStatus): void {
    this.tail.show(status);
  }

  /**
   * 왼쪽 아래의 무기 칸. 프레임마다 불러도 바뀔 때만 고친다. quiet면 감추고(쓰러지거나 회귀하는 동안), 토리가 칸 뒤로 들어가면 옅어진다.
   * 대사와 장면을 보여 주는 동안에는 저절로 감춘다(style.css의 .talking, .cinema).
   */
  showWeapons(slots: WeaponSlots, quiet: boolean, tori: readonly ScreenPoint[]): void {
    this.weapons.show(slots, quiet || this.helpReaches(), tori);
  }

  /** 펴 둔 도움말이 무기 칸까지 내려왔는지. 도움말의 길이는 창 크기와 지닌 것에 따라 달라서 펴 둔 동안에만 잰다 */
  private helpReaches(): boolean {
    return !this.help.hidden && this.help.getBoundingClientRect().bottom > this.weapons.root.getBoundingClientRect().top;
  }

  /** 장면을 보여 주는 동안 왼쪽 위의 꼬리와 체력 그림, 왼쪽 아래의 무기 칸을 감춘다(결투장에 들어설 때, 2026-12-16) */
  setCinema(on: boolean): void {
    this.root.classList.toggle('cinema', on);
  }

  /** 화면 가장자리가 opacity(0~1)만큼 붉어졌다가 seconds초에 걸쳐 걷힌다. 걷히기 전에 또 맞으면 처음부터 다시 붉어진다 */
  flashHurt(opacity: number, seconds: number): void {
    for (const running of this.hurtEdge.getAnimations()) running.cancel();
    if (opacity <= 0 || seconds <= 0) return;
    this.hurtEdge.animate([{ opacity }, { opacity: 0 }], { duration: seconds * 1000, easing: 'ease-out' });
  }

  /**
   * 토리의 위기 단계(PLAN 2.3). 1이면 화면 가장자리가 옅게 붉어지고, 2면 짙어져 천천히 뛴다. 0이면 걷힌다.
   * 프레임마다 불러도 단계가 바뀔 때만 고친다.
   */
  showDanger(stage: CrisisStage): void {
    if (stage === this.shownDanger) return;
    this.shownDanger = stage;
    this.danger.dataset.stage = String(stage);
  }

  /**
   * 탈락했을 때의 빠른 엔딩 화면(PLAN 2.2, 7.6). 제목이 큰 글씨로 깜빡인 뒤 화면이 어두워지고, 글과 "처음부터" 단추가 차례로 뜬다.
   * 차례는 style.css의 .early 아래에 있다. kind가 null이면 닫는다. 프레임마다 불러도 바뀔 때만 다시 그린다.
   */
  showEnding(kind: EarlyEndingKind | null, rewindsSpent = false): void {
    if (kind === this.shownEnding) return;
    this.shownEnding = kind;
    this.ending.hidden = kind === null;
    if (!kind) {
      this.endingScene?.destroy();
      this.endingScene = null;
      this.ending.replaceChildren();
      return;
    }
    // 2026-12-16 연출 담당: 회귀 셋을 다 쓴 뒤 다시 쓰러지면(다리에 빠지거나 체력을 다 잃어도) game over 글 대신 엔딩 장면을 처음부터 튼다(ui/endingScene.ts).
    // 장면이 끝나 검은 화면이 되면 처음부터 버튼을 얹는다. 예전 글은 장면을 끄면(ENDING_SCENE.enabled) 다시 쓴다
    if (ENDING_SCENE.enabled && rewindsSpent) {
      this.ending.replaceChildren();
      this.ending.hidden = true;
      this.endingScene?.destroy();
      this.endingScene = new EndingScene(() => {
        const restart = makeButton('처음부터', 'hud-button', () => {
          this.endingScene?.destroy();
          this.endingScene = null;
          this.commands.restartRoom();
        });
        Object.assign(restart.style, { position: 'absolute', left: '50%', bottom: '12vh', transform: 'translateX(-50%)' });
        this.endingScene?.add(restart);
        restart.focus();
      });
      return;
    }
    const { title, story, note } = EARLY_ENDINGS[kind];
    const restart = makeButton('처음부터', 'hud-button early-restart', () => this.commands.restartRoom());
    // 단추가 다 뜬 뒤에 포커스를 줘서, 뜨기 전에 누르고 있던 키로 눌리지 않게 한다
    restart.addEventListener('animationend', () => restart.focus(), { once: true });
    const text = element('div', 'early-text');
    text.append(phrased('early-story', story));
    if (note.length > 0) text.append(phrased('early-note', note));
    // 흰 글씨의 글이 있으면 단추는 그 글과 함께 뜬다(style.css의 --early-last-at)
    this.ending.classList.toggle('has-note', note.length > 0);
    this.ending.replaceChildren(element('p', 'early-title', title), text, restart);
  }


  /**
   * 엔딩 화면(PLAN 2.1의 #11, 10절 묶음 하). side가 있으면 그 쪽 엔딩 둘의 선택지 단추를 띄우고, 고르면 그 엔딩의 글을 띄운다.
   * null이면 닫는다. 프레임마다 불러도 쪽이 바뀔 때만 다시 그린다.
   */
  showFinale(side: EndingSide | null): void {
    if (side === this.shownFinale) return;
    this.shownFinale = side;
    this.finale.hidden = side === null;
    if (!side) {
      this.finale.replaceChildren();
      if (this.finaleScene) {
        this.endingScene?.destroy();
        this.endingScene = null;
        this.finaleScene = false;
      }
      return;
    }
    // 2026-12-16 연출 담당: 보스전을 이겨도 탈락할 때와 같은 엔딩 장면을 튼다(ui/endingScene.ts). 끝나면 첫 화면으로 버튼을 얹는다
    if (side === 'won' && ENDING_SCENE.enabled) {
      this.finale.replaceChildren();
      this.finale.hidden = true;
      this.endingScene?.destroy();
      this.finaleScene = true;
      this.endingScene = new EndingScene(() => {
        const toStart = makeButton('첫 화면으로', 'hud-button', () => {
          this.endingScene?.destroy();
          this.endingScene = null;
          this.commands.toStart();
        });
        Object.assign(toStart.style, { position: 'absolute', left: '50%', bottom: '12vh', transform: 'translateX(-50%)' });
        this.endingScene?.add(toStart);
        toStart.focus();
      });
      return;
    }
    // 선택지는 플레이어가 고르는 토리의 말이다
    const choices = endingsFor(side).map((ending) =>
      makeButton(ending.choice, 'hud-button ending-choice', () => this.showEndingText(ending)),
    );
    const list = element('div', 'ending-choices');
    list.append(...choices);
    this.finale.replaceChildren(list);
    choices[0]?.focus();
  }

  /**
   * 고른 엔딩의 글. 제목, 보스의 대답, 그 뒤의 일을 적은 글(문장마다 한 줄) 순서다. 그 뒤에 "첫 화면으로" 버튼을 둔다.
   * 글은 이 순서로 한 줄씩 나타나고, 버튼은 마지막 줄 뒤에 뜬다(10절 8단계, style.css의 .ending-line).
   */
  private showEndingText(ending: EndingData): void {
    this.onEndingChosen?.(ending.id);
    const reply = element('div', 'ending-reply');
    reply.append(element('p', 'ending-speaker', TALKER_NAMES.boss), element('p', '', ending.reply));
    const toStart = makeButton('첫 화면으로', 'hud-button', () => this.commands.toStart());
    const scene = ending.scene.map((line) => {
      const paragraph = element('p', 'ending-scene');
      paragraph.append(...sentences([phrasesOf(line)]));
      return paragraph;
    });
    const parts: HTMLElement[] = [element('h2', 'ending-title', ending.title), reply, ...scene, toStart];
    // 몇째로 나타나는지
    parts.forEach((part, i) => {
      part.classList.add('ending-line');
      part.style.setProperty('--line', String(i));
    });
    this.finale.replaceChildren(...parts);
  }

  /**
   * 인물의 대사 한 줄을 띄우거나 닫는다. 프레임마다 불러도 바뀔 때만 고친다. 이름이 빈 줄은 이름 칸을 숨긴다.
   * ready는 지금 줄을 넘길 수 있는지다(Simulation.lineReady). 넘길 수 있을 때만 넘김 표시(▼)를 띄운다.
   */
  showDialogue(dialogue: Dialogue | null, ready: boolean): void {
    this.lineNext.hidden = !ready;
    if (dialogue === this.shownDialogue) return;
    const opened = this.shownDialogue === null;
    this.shownDialogue = dialogue;
    this.dialogue.hidden = dialogue === null;
    this.root.classList.toggle('talking', dialogue !== null);
    if (!dialogue) return;
    this.speaker.textContent = dialogue.speaker;
    this.speaker.hidden = dialogue.speaker === '';
    this.line.replaceChildren(...sentences(sentencesOf(dialogue.text).map(phrasesOf)));
    this.aside.textContent = dialogue.aside;
    this.aside.hidden = dialogue.aside === '';
    // 오프닝의 대사처럼 줄마다 흐릿하게 떠오르고, 속마음은 조금 늦게 떠오른다(style.css의 dialogue-in).
    // 상자는 처음 열릴 때만 떠오른다. 클래스를 뗐다 붙여 애니메이션을 처음부터 다시 튼다
    this.dialogue.classList.remove('line-in');
    if (opened) this.dialogue.classList.remove('box-in');
    void this.dialogue.offsetWidth;
    this.dialogue.classList.add('line-in');
    if (opened) this.dialogue.classList.add('box-in');
  }

  /** 일시정지 창에서 설정 화면을 연다. 닫으면 일시정지 창으로 돌아온다. */
  private openSettings(): void {
    if (this.settings) return;
    this.settings = new SettingsPanel(
      () => {
        this.settings = null;
        this.onSettings?.(false);
        this.pausePanel.hidden = !this.paused;
        this.pauseButtons.find(({ textContent }) => textContent === '설정')?.focus();
      },
      (name) => this.onVolume?.(name),
    );
    this.root.append(this.settings.root);
    // 설정 화면 뒤로 일시정지 창이 비치지 않게 감춘다
    this.pausePanel.hidden = true;
    this.settings.focus();
    this.onSettings?.(true);
  }

  /** 일시정지 창의 버튼을 위아래 키로 고른다. Enter와 Space는 브라우저가 고른 버튼을 누른다 */
  private onPauseKey(event: KeyboardEvent): void {
    if (this.pausePanel.hidden || event.ctrlKey || event.metaKey || event.altKey) return;
    // 멈춘 채로 튜닝 패널의 칸을 고치는 중이면 건드리지 않는다
    if (event.target instanceof Element && event.target.closest('input, textarea, select, .lil-gui')) return;
    const up = event.code === 'ArrowUp' || event.code === 'KeyW';
    if (!up && event.code !== 'ArrowDown' && event.code !== 'KeyS') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const { pauseButtons } = this;
    const at = pauseButtons.findIndex((button) => button === document.activeElement);
    const next = at < 0 ? 0 : (at + (up ? -1 : 1) + pauseButtons.length) % pauseButtons.length;
    pauseButtons[next].focus();
  }

  destroy(): void {
    this.detach.abort();
    this.settings?.destroy();
    this.settings = null;
    window.clearTimeout(this.toastTimer);
    this.root.classList.remove('map-open', 'talking');
    this.root.replaceChildren();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.pausePanel.hidden = !paused || this.settings !== null;
    if (paused && !this.settings) this.pauseButtons[0].focus();
  }

  setToggle(name: ToggleName, on: boolean): void {
    this.buttons.get(name)?.setAttribute('aria-pressed', String(on));
  }

  /**
   * 팀원이 어느 버전을 해 봤는지 말할 수 있게 늘 보여 준다. 방과 조작 방식은 디버그 모드에서만 붙인다.
   * dash는 대시가 열렸는지, bite는 독니를 집었는지다(도움말에 그 키를 넣는다).
   */
  setStatus(version: string, scheme: Scheme, room: number, dash = false, bite = false): void {
    this.status.textContent = this.debug ? `${version} · 방 ${room} · 조작 ${scheme}` : version;
    const { title, summary, keys } = SCHEME_GUIDES[scheme];
    this.help.replaceChildren(
      element('h2', '', '조작 도움말'),
      keyList(commonKeys(dash)),
      element('h3', '', `꼬리 ${scheme}. ${title}`),
      element('p', '', summary),
      keyList(keys(bite)),
      element('h3', '', '화면'),
      keyList(systemKeys(this.debug)),
    );
  }

  /** 전체 맵 보기가 열려 있는 동안 단추, 도움말, 대사, 전광판, 일시정지 창을 가린다. 알림과 버전은 남긴다. */
  setMapOpen(open: boolean): void {
    this.root.classList.toggle('map-open', open);
  }

  toggleHelp(): void {
    this.help.hidden = !this.help.hidden;
    this.setToggle('help', !this.help.hidden);
  }

  /** 클립보드가 막혔을 때 직접 복사할 수 있게 내용을 골라 놓은 채로 보여 준다 */
  showCopyFallback(text: string): void {
    this.copyText.value = text;
    this.copyBox.hidden = false;
    this.copyText.select();
  }

  notify(message: string): void {
    this.toast.textContent = message;
    this.toast.hidden = false;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast.hidden = true;
    }, TOAST_MS);
  }
}

/**
 * 문장마다 나눈 묶음을 화면의 글로 만든다. 문장마다 한 덩이(.sentence)라 줄이 넘치면 문장 사이에서 먼저 꺾이고, 한 줄에 들지 않는 문장은
 * 그 안의 묶음(.phrase) 사이에서만 꺾인다. 빈칸까지 그대로 이어져 글을 읽어 주는 프로그램에는 원래 문장으로 들린다.
 */
function sentences(split: readonly (readonly string[])[]): (HTMLElement | string)[] {
  return split.flatMap((phrases, i) => {
    const sentence = element('span', 'sentence');
    phrases.forEach((phrase, j) => {
      if (j > 0) sentence.append(' ');
      sentence.append(element('span', 'phrase', phrase));
    });
    return i > 0 ? [' ', sentence] : [sentence];
  });
}

/** 줄이 꺾여도 되는 자리에서 사람이 나눠 적은 글(config/dialogue.ts의 EARLY_ENDINGS). 마침표로 끝나는 묶음에서 문장을 나눈다 */
function phrased(className: string, phrases: readonly string[]): HTMLParagraphElement {
  const split: string[][] = [[]];
  phrases.forEach((phrase, i) => {
    split[split.length - 1].push(phrase);
    if (/[.?!]$/.test(phrase) && i < phrases.length - 1) split.push([]);
  });
  const paragraph = element('p', className);
  paragraph.append(...sentences(split));
  return paragraph;
}
