import vineUrl from '../assets/hud/vine-deco.png';
import { element } from './dom';

/** 게임의 창이 함께 쓰는 창틀(menuBox.css). 왼쪽 위와 오른쪽 아래 모서리에 덩굴이 걸린다 */
export function menuBox(className = ''): HTMLDivElement {
  const box = element('div', `menu-box ${className}`.trim());
  for (const place of ['top', 'bottom']) {
    const vine = element('img', `menu-vine ${place}`);
    Object.assign(vine, { alt: '', draggable: false, src: vineUrl });
    box.append(vine);
  }
  return box;
}
