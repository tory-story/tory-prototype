"""두 발로 걷는 주황 몬스터의 걷기 그림 여덟 장을 게임에 맞게 줄인다(2026-12-16).

    python tools/walker-art.py <여덟 장이 든 폴더>

폴더의 PNG를 이름 순서대로 읽어 발이 닿는 줄을 맞추고 줄인 뒤 src/assets/walker/walk-1.png ~ walk-8.png로 쓴다.
기울인 몸이 땅 밑으로 들어가지 않게 하는 데 쓰는 장마다의 바깥 윤곽(볼록 껍질)은 src/view/walkerShape.ts에 쓴다.
"""
import glob
import os
import sys

from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
# 줄인 판의 크기와 발이 닿는 줄(px). 원본은 315x311이고 두 발의 가운데가 x 157이다
SCALE = 0.7
WIDTH, HEIGHT, FEET = 222, 212, 206
CENTER = 157


def hull(points):
    points = sorted(set(points))

    def half(line):
        out = []
        for p in line:
            while len(out) > 1 and (out[-1][0] - out[-2][0]) * (p[1] - out[-2][1]) - (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0]) <= 0:
                out.pop()
            out.append(p)
        return out[:-1]

    return half(points) + half(points[::-1])


def main(folder):
    files = sorted(glob.glob(os.path.join(folder, '*.png')))
    if len(files) != 8:
        sys.exit(f'PNG 여덟 장이 있어야 한다. 지금은 {len(files)}장이다.')
    shapes = []
    for i, file in enumerate(files, 1):
        source = Image.open(file).convert('RGBA')
        bottom = source.getchannel('A').point(lambda a: 255 if a > 128 else 0).getbbox()[3]
        # 투명한 곳의 검정이 테두리에 섞이지 않게 알파를 곱한 채로 줄인다
        small = source.convert('RGBa').resize((round(source.width * SCALE), round(source.height * SCALE)), Image.LANCZOS).convert('RGBA')
        out = Image.new('RGBA', (WIDTH, HEIGHT))
        out.paste(small, (round(WIDTH / 2 - CENTER * SCALE), round(FEET - bottom * SCALE)))
        out.save(os.path.join(ROOT, 'src/assets/walker', f'walk-{i}.png'), optimize=True)
        alpha = out.getchannel('A').load()
        solid = [(x, y) for y in range(HEIGHT) for x in range(WIDTH) if alpha[x, y] > 128]
        # 4px 칸으로 뭉쳐 점을 줄인다
        shapes.append([(x - WIDTH // 2, y - FEET) for x, y in hull([(round(x / 4) * 4, min(FEET, round(y / 4) * 4)) for x, y in solid])])
        print(f'walk-{i}', out.getbbox(), len(shapes[-1]), '점')
    rows = ',\n'.join('  [' + ', '.join(f'[{x}, {y}]' for x, y in shape) + ']' for shape in shapes)
    with open(os.path.join(ROOT, 'src/view/walkerShape.ts'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(
            '/**\n * 두 발로 걷는 몬스터 그림(src/assets/walker)의 판 크기와 장마다의 바깥 윤곽. tools/walker-art.py가 만든다. 손으로 고치지 않는다.\n'
            ' * 윤곽은 발밑 가운데에서 잰 그림 px이고 위가 -다. 그림은 왼쪽을 본다.\n */\n'
            f'export const WALKER_PICTURE = {{ width: {WIDTH}, height: {HEIGHT}, centerX: {WIDTH // 2}, feet: {FEET}, bodyHeight: {round((289 - 17) * SCALE)} }};\n\n'
            f'export const WALKER_HULLS: readonly (readonly (readonly [number, number])[])[] = [\n{rows},\n];\n'
        )


main(sys.argv[1])
