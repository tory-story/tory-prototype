/**
 * Phaser 밖에서 도는 연출(영상, CSS 움직임, 따로 연 소리 장치)을 그 자리에 멈췄다가 이어 튼다.
 * 일시정지는 시뮬레이션과 Phaser의 소리만 멈춰서, 회귀 연출과 다리 영상과 오프닝은 이것으로 함께 멈춘다.
 * 소리 장치를 따로 열 때는 new AudioContext() 대신 openAudio()를 쓴다. 그래야 여기서 함께 멈춘다.
 */
const contexts = new Set<AudioContext>();
let frozen: { videos: HTMLVideoElement[]; animations: Animation[]; contexts: AudioContext[] } | null = null;

/** 소리 장치를 연다. 열 수 없으면 new AudioContext()처럼 오류를 던진다 */
export function openAudio(): AudioContext {
  const context = new AudioContext();
  contexts.add(context);
  context.addEventListener('statechange', () => context.state === 'closed' && contexts.delete(context));
  return context;
}

/** 지금 도는 것을 모두 멈춘다. 이미 멈춰 있으면 아무 일도 하지 않는다 */
export function freeze(): void {
  if (frozen) return;
  frozen = {
    videos: [...document.querySelectorAll('video')].filter((video) => !video.paused && !video.ended),
    animations: document.getAnimations().filter(({ playState }) => playState === 'running'),
    contexts: [...contexts].filter(({ state }) => state !== 'closed'),
  };
  for (const video of frozen.videos) video.pause();
  for (const animation of frozen.animations) animation.pause();
  for (const context of frozen.contexts) void context.suspend().catch(() => undefined);
}

/** 멈춘 것을 이어 튼다. 그사이 화면에서 치운 영상과 닫은 소리 장치는 건너뛴다 */
export function thaw(): void {
  if (!frozen) return;
  const { videos, animations, contexts: held } = frozen;
  frozen = null;
  for (const video of videos) if (video.isConnected) void video.play().catch(() => undefined);
  for (const animation of animations) if (animation.playState === 'paused') animation.play();
  for (const context of held) if (context.state !== 'closed') void context.resume().catch(() => undefined);
}

/** 영상을 틀자마자 멈춰서 play()가 거절된 것인지. 막힌 것이 아니므로 다시 틀지 않는다(이어 트는 것은 thaw가 한다) */
export const wasInterrupted = (error: unknown): boolean => error instanceof DOMException && error.name === 'AbortError';
