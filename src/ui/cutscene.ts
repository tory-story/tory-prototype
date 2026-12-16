import { isMuted } from '../audio/mute';
import { gainOf, userSettings } from '../config/userSettings';
import type { CutsceneData } from '../config/cutscenes';
import { element } from './dom';
import { wasInterrupted } from './freeze';

/**
 * 게임 중의 연출 장면을 화면 위에 덮어 튼다(2026-12-15, config/cutscenes.ts). 오프닝(ui/opening.ts)과 같이 DOM 위에 영상을 올린다.
 * 영상이 끝나거나, 건너뛰거나(skip), 영상을 열지 못하면 검게 닫힌 뒤 치우고 돌아온다. 그동안 게임은 시뮬레이션이 기다린다.
 */

// 빌드할 때 있는 파일만 목록에 들어온다. 파일이 없으면 자리표시 장면이 나온다
const FILES = import.meta.glob<string>('../assets/cutscenes/*.{mp4,webm}', { eager: true, query: '?url&no-inline', import: 'default' });
const urlOf = (name: string): string | null => FILES[`../assets/cutscenes/${name}`] ?? null;

/** 그 장면의 영상 파일이 있는지 */
export function hasCutscene({ file }: CutsceneData): boolean {
  return urlOf(file) !== null;
}

export interface Cutscene {
  /** 영상이 끝나고 화면을 치우면 풀린다 */
  readonly done: Promise<void>;
  /** 검게 닫으며 건너뛴다. Esc는 scenes/RoomScene.ts가 받아 이것을 부른다 */
  skip(): void;
  /** 판을 떠날 때 바로 치운다 */
  remove(): void;
}

/** 영상을 튼다. 파일이 없으면 바로 끝난다 */
export function playCutscene(data: CutsceneData): Cutscene {
  const url = urlOf(data.file);
  let skip = (): void => undefined;
  let remove = (): void => undefined;
  const done = new Promise<void>((resolve) => {
    if (!url) {
      resolve();
      return;
    }
    const box = element('div', 'cutscene');
    Object.assign(box.style, { position: 'fixed', inset: '0', background: '#000', zIndex: '45', cursor: 'none', opacity: '0' });
    box.style.transition = `opacity ${data.fadeInSeconds}s linear`;
    const video = element('video', '');
    Object.assign(video, { playsInline: true, preload: 'auto', src: url, volume: Math.max(0, Math.min(1, data.volume * gainOf(userSettings().master))), muted: isMuted() });
    Object.assign(video.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: data.fit });
    box.append(video);
    document.body.append(box);
    let closing = false;
    const finish = (): void => {
      if (closing) return;
      closing = true;
      box.style.transition = `opacity ${data.fadeOutSeconds}s linear`;
      // 영상 위에 검은 막을 덮듯 영상만 흐리게 하고, 다 닫히면 치운다. 게임 화면은 이미 깜깜하다(sim/bridgeFall.ts)
      video.style.transition = `opacity ${data.fadeOutSeconds}s linear`;
      video.style.opacity = '0';
      window.setTimeout(() => {
        box.remove();
        resolve();
      }, data.fadeOutSeconds * 1000);
    };
    skip = finish;
    remove = () => {
      closing = true;
      video.pause();
      box.remove();
      resolve();
    };
    video.addEventListener('ended', finish);
    video.addEventListener('error', finish);
    requestAnimationFrame(() => (box.style.opacity = '1'));
    video.play().catch((error: unknown) => {
      if (wasInterrupted(error)) return;
      // 소리를 낼 수 없어 막혔으면 소리 없이 다시 튼다
      video.muted = true;
      video.play().catch((again: unknown) => !wasInterrupted(again) && finish());
    });
  });
  return { done, skip: () => skip(), remove: () => remove() };
}
