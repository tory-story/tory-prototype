"""패럴랙스 배경의 층 그림을 게임에 넣을 크기와 형식으로 바꾼다(2026-12-15, src/assets/parallax/README.md).

    python3 tools/parallax_layers.py --id gi-village --width 6285 \\
        --near gi-village-1:3097.5 gi-village-2:3187.5 \\
        --layers layer1.png layer2.png layer3.png layer4.png

층 그림은 먼 것부터 적고, 마지막 하나가 토리가 걷는 땅(가장 가까운 층)이다. 모두 같은 크기의 투명 PNG여야 한다.
--width는 게임에 놓을 폭(피그마 px)이고, --height를 주면 그 높이로 세로만 따로 늘린다(마을은 예전 땅에 비탈을 맞추려고 1.27배 더 늘렸다). --near는 가장 가까운 층을 왼쪽부터 자를 맵 그림의 이름과 폭(피그마 px)이다. 폭의 합이 --width다.
피그마 150px이 게임의 1m, 1m가 화면의 100px이라 그림은 화면에 보이는 크기(피그마 px의 2/3)로 줄여 넣는다.
먼 층은 흐려서 더 작게 넣는다(가장 먼 층 1/2, 중간 층 3/4). 모두 품질 90의 WebP다. 한 장이 2MB를 넘으면 알린다.
Pillow가 있어야 한다(pip install pillow).
"""
import argparse
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# 먼 층의 해상도 비율. 먼 것부터다. 층이 셋보다 적으면 앞에서부터 쓴다
FAR_SCALES = (0.5, 0.75, 1.0)
LIMIT = 2 * 1024 * 1024


def save(image: Image.Image, path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    image.save(path, 'WEBP', quality=90, method=6)
    size = os.path.getsize(path)
    print(f'{os.path.relpath(path, ROOT)}  {image.width}x{image.height}  {size // 1024}KB' + ('  2MB를 넘음' if size > LIMIT else ''))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--id', required=True, help='src/assets/parallax/의 폴더 이름이자 먼 층 파일 이름의 앞머리')
    parser.add_argument('--width', type=float, required=True, help='게임에 놓을 폭(피그마 px)')
    parser.add_argument('--height', type=float, help='게임에 놓을 높이(피그마 px). 없으면 폭과 같은 비율로 키운다')
    parser.add_argument('--near', nargs='+', required=True, help='가장 가까운 층을 자를 맵 그림 이름:폭(피그마 px)')
    parser.add_argument('--layers', nargs='+', required=True, help='층 그림(먼 것부터, 마지막이 땅)')
    args = parser.parse_args()

    layers = [Image.open(path).convert('RGBA') for path in args.layers]
    # 피그마에서 내보내면 1~2px 다를 수 있다(2026-12-15의 마을 네 층은 5103~5104px). 그보다 다르면 다른 그림이다
    if max(abs(layer.width - layers[0].width) + abs(layer.height - layers[0].height) for layer in layers) > 3:
        sys.exit('층 그림의 크기가 서로 다릅니다.')
    width_px = round(args.width * 2 / 3)
    height_px = round(args.height * 2 / 3) if args.height else round(layers[0].height * width_px / layers[0].width)

    near = layers[-1].resize((width_px, height_px), Image.LANCZOS)
    pieces = [(name, float(width)) for name, width in (item.split(':') for item in args.near)]
    if abs(sum(width for _, width in pieces) - args.width) > 1:
        sys.exit('--near의 폭을 더한 값이 --width와 다릅니다.')
    left = 0.0
    for name, width in pieces:
        u0, u1 = round(left * 2 / 3), round((left + width) * 2 / 3)
        save(near.crop((u0, 0, u1, height_px)), os.path.join(ROOT, 'src/assets/backdrops', f'{name}.webp'))
        left += width

    for i, layer in enumerate(layers[:-1]):
        scale = FAR_SCALES[i] if i < len(FAR_SCALES) else 1.0
        far = layer.resize((round(width_px * scale), round(height_px * scale)), Image.LANCZOS)
        save(far, os.path.join(ROOT, 'src/assets/parallax', args.id, f'{args.id}-far-{i + 1}.webp'))
    print(f'게임에 놓을 높이는 {height_px * 1.5:.1f} 피그마 px다(맵 그림의 height).')


if __name__ == '__main__':
    main()
