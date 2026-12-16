"""첫 전투의 애벌레 그림을 게임에 넣을 크기로 만든다(src/assets/caterpillar/README.md).

    python tools/caterpillar-art.py <caterpillar_01.png ~ caterpillar_06.png이 있는 폴더> [--length 0.9]

1. 기어가는 그림 여섯 장(crawl-1.png ~ crawl-6.png). 여섯 장의 판을 그대로 두고 같은 배율로 줄여, 장을 넘겨도 머리와 발 줄이 흔들리지 않는다.
   몸길이(1번 장의 왼쪽 끝에서 오른쪽 끝)가 --length m가 되고, 게임의 1m가 200px이다(화면 px의 2배, src/view/weaponArt.ts의 ART_PX_PER_M).
2. 눈을 가리는 큰 그림 두 장(cover-1.png, cover-2.png). 몸을 구부린 4번과 5번 장을 받은 크기 그대로 쓴다.

색은 바꾸지 않는다. 줄일 때는 투명한 테두리에 검은 테가 생기지 않게 알파를 먼저 곱한다. Pillow와 numpy만 쓴다.
"""

import argparse
import os

import numpy as np
from PIL import Image

PX_PER_M = 200
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'caterpillar')


def shrink(image, scale):
    size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
    data = np.asarray(image).astype(np.float32) / 255
    data[..., :3] *= data[..., 3:]
    channels = [Image.fromarray(data[..., i], 'F').resize(size, Image.LANCZOS) for i in range(4)]
    small = np.stack([np.asarray(channel) for channel in channels], axis=-1)
    alpha = np.clip(small[..., 3:], 0, 1)
    small[..., :3] = np.where(alpha > 1e-3, small[..., :3] / np.maximum(alpha, 1e-3), 0)
    small[..., 3:] = alpha
    return Image.fromarray((np.clip(small, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('folder')
    parser.add_argument('--length', type=float, default=0.9)
    args = parser.parse_args()
    frames = [Image.open(os.path.join(args.folder, f'caterpillar_{i:02d}.png')).convert('RGBA') for i in range(1, 7)]
    if len({frame.size for frame in frames}) != 1:
        raise SystemExit('여섯 장의 크기가 서로 다르다')
    left, _, right, _ = frames[0].getchannel('A').point(lambda a: 255 if a > 32 else 0).getbbox()
    scale = args.length * PX_PER_M / (right - left)
    for i, frame in enumerate(frames, 1):
        small = shrink(frame, scale)
        small.save(os.path.join(OUT, f'crawl-{i}.png'), optimize=True)
    for i, frame in enumerate((frames[3], frames[4]), 1):
        frame.save(os.path.join(OUT, f'cover-{i}.png'), optimize=True)
    print(f'배율 {scale:.4f}, 기어가는 그림 {small.size}, 큰 그림 {frames[0].size}')


if __name__ == '__main__':
    main()
