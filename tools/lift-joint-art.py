"""엘리베이터의 기초 구조물(lift-base)과 철골 지지대(lift-rail)가 맞닿는 자리에 대는 이음쇠 판(src/assets/lift/lift-joint.png)을 만든다(2026-12-17).

    python tools/lift-joint-art.py

두 그림은 기둥의 자리가 4~8px 다르고 사선도 이어지지 않아, 맞닿은 줄에서 기둥이 끊겨 보였다. 기초 구조물의 가로대에서 깨끗한 토막과
볼트가 박힌 판을 떠서 두 다리에 하나씩 댄다. 그림의 왼쪽 끝과 축척은 기초 구조물과 같다. Pillow가 있어야 한다.
"""
import os

from PIL import Image, ImageEnhance

LIFT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'assets', 'lift')
HEIGHT = 34
# 두 다리를 덮는 왼쪽과 오른쪽 끝(기초 구조물의 px). 어긋난 두 기둥보다 3px씩 넓다
LEGS = ((61, 158), (456, 558))
# 떠 올 자리(기초 구조물의 px): 볼트가 둘 박힌 판
BOLTS = (125, 106, 147, 133)
# 판의 바탕으로 늘일, 볼트 사이의 깨끗한 세로 토막
FILL = (152, 107, 182, 121)


def main() -> None:
    base = Image.open(os.path.join(LIFT, 'lift-base.png')).convert('RGBA')
    out = Image.new('RGBA', (base.width, HEIGHT), (0, 0, 0, 0))
    bolts = base.crop(BOLTS).resize((BOLTS[2] - BOLTS[0], HEIGHT), Image.LANCZOS)
    for left, right in LEGS:
        fill = base.crop(FILL).resize((right - left, HEIGHT), Image.LANCZOS)
        fill.putalpha(255)
        out.paste(fill, (left, 0))
        for x in (left, right - bolts.width):
            out.paste(bolts, (x, 0), bolts)
        # 위는 밝은 모서리, 아래와 양옆은 어두운 모서리로 눌러 앞으로 나온 판으로 보이게 한다
        for box, light in (((left, 0, right, 2), 1.35), ((left, HEIGHT - 3, right, HEIGHT), 0.45), ((left, 0, left + 1, HEIGHT), 0.6), ((right - 2, 0, right, HEIGHT), 0.45)):
            out.paste(ImageEnhance.Brightness(out.crop(box)).enhance(light), box[:2])
    path = os.path.join(LIFT, 'lift-joint.png')
    out.save(path, optimize=True)
    print(f'{out.width}x{out.height}  {os.path.getsize(path) // 1024}KB')


if __name__ == '__main__':
    main()
