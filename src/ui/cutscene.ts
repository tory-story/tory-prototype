import { isMuted } from '../audio/mute';
import { gainOf, userSettings } from '../config/userSettings';
import type { CutsceneData } from '../config/cutscenes';
import { element } from './dom';

/**
 * 게임 중의 연출 장면을 화면 위에 덮어 튼다(2026-12-15, config/cutscenes.ts). 오프닝(ui/opening.ts)과 같이 DOM 위에 영상을 올린다.
 * 영상이 끝나거나, Esc를 누르거나, 영상을 열지 못하면 검게 닫힌 뒤 치우고 돌아온다. 그동안 게임은 시뮬레이션이 기다린다.
 */

// 빌드할 때 있는 파일만 목록에 들어온다. 파일이 없으면 자리표시 장면이 나온다
const FILES = import.meta.glob<string>('../assets/cutscenes/*.{mp4,webm}', { eager: true, query: '?url&no-inline', import: 'default' });
const urlOf = (name: string): string | null => FILES[`../assets/cutscenes/${name}`] ?? null;

/** 그 장면의 영상 파일이 있는지 */
export function hasCutscene({ file }: CutsceneData): boolean {
  return urlOf(file) !== null;
}

/** 영상을 틀고, 끝나면 돌아온다. 파일이 없으면 바로 돌아온다 */
export function playCutscene(data: CutsceneData): Promise<void> {
  const url = urlOf(data.file);
  if (!url) return Promise.resolve();
  return new Promise((resolve) => {
    const box = element('div', 'cutscene');
    Object.assign(box.style, { position: 'fixed', inset: '0', background: '#000', zIndex: '45', cursor: 'none', opacity: '0' });
    box.style.transition = `opacity ${data.fadeInSeconds}s linear`;
    const video = element('video', '');
    Object.assign(video, { playsInline: true, preload: 'auto', src: url, volume: Math.max(0, Math.min(1, data.volume * gainOf(userSettings().master))), muted: isMuted() });
    Object.assign(video.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: data.fit });
    box.append(video);
    document.body.append(box);
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      window.removeEventListener('keydown', onKey, true);
      box.style.transition = `opacity ${data.fadeOutSeconds}s linear`;
      // 영상 위에 검은 막을 덮듯 영상만 흐리게 하고, 다 닫히면 치운다. 게임 화면은 이미 깜깜하다(sim/bridgeFall.ts)
      video.style.transition = `opacity ${data.fadeOutSeconds}s linear`;
      video.style.opacity = '0';
      window.setTimeout(() => {
        box.remove();
        resolve();
      }, data.fadeOutSeconds * 1000);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      finish();
    };
    window.addEventListener('keydown', onKey, true);
    video.addEventListener('ended', finish);
    video.addEventListener('error', finish);
    requestAnimationFrame(() => (box.style.opacity = '1'));
    video.play().catch(() => {
      // 소리를 낼 수 없어 막혔으면 소리 없이 다시 튼다
      video.muted = true;
      video.play().catch(finish);
    });
  });
}
