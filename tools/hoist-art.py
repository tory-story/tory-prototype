"""
트랩도어를 밀고 올라오는 화물 승강기의 그림 넷을 만든다(2026-12-16). 놓는 코드는 src/view/hoistArt.ts에 있다.
축척은 엘리베이터 칸 그림(lift-cab.png)과 같다. 칸의 폭 327px이 승강기 판의 폭(1.6m)이다.

- lift/hoist-winch.png: 쇠 다리 밑에 매단 윈치. 연출 담당의 기초 구조물(lift-base.png)에서 윈치와 그 밑의 보를 오리고, 양 끝에 도르래를 단다
- lift/hoist-rope.png: 칸을 매단 쇠밧줄 한 가닥. 세로로 길고, 칸에 붙어 함께 움직이므로 꼬인 무늬가 감기는 것처럼 보인다
- lift/hoist-bow.png: 칸의 지붕 위에 얹는 쇠 활과 밧줄 고리. 활이 뚜껑 두 짝을 밑에서 밀어 연다
- lift/hoist-shaft.png: 바닥 구멍의 안쪽. 쇠판을 댄 벽, 양옆의 테, 독니를 놓는 선반이다

  python tools/hoist-art.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent / 'src' / 'assets' / 'lift'
# 쇠의 색. 칸과 기초 구조물에서 쟀다(어두운 10%, 가운데, 밝은 10%)
DARK, BODY, LIGHT = (18, 20, 16), (70, 70, 52), (146, 126, 90)
ROPE = {'dark': (44, 37, 26), 'body': (108, 91, 64), 'light': (166, 143, 103)}
# 매끄럽게 그리려고 네 배로 그려 줄인다
OVER = 4
SEED = 20261216


def canvas(width, height):
    return Image.new('RGBA', (width * OVER, height * OVER), (0, 0, 0, 0))


def down(image):
    return image.resize((image.width // OVER, image.height // OVER), Image.LANCZOS)


def mix(a, b, t):
    return tuple(int(round(x + (y - x) * t)) for x, y in zip(a, b))


def rope():
    """꼬인 쇠밧줄. 폭 9px, 빗금 하나가 12px 높이다. 왼쪽이 밝고 오른쪽이 어둡다"""
    width, height, twist = 11, 2040, 12
    ys, xs = np.mgrid[0:height * OVER, 0:width * OVER] / OVER
    across = (xs + 0.5 / OVER - width / 2) / (9 / 2)
    strand = ((ys + xs * 0.9) % twist) / twist
    groove = np.clip(np.abs(strand - 0.5) * 2, 0, 1) ** 3
    shade = np.clip(0.62 - 0.5 * across - 0.55 * groove + 0.1 * np.sin(strand * np.pi * 2), 0, 1)[..., None]
    low, mid, high = (np.array(ROPE[name], float) for name in ('dark', 'body', 'light'))
    color = np.where(shade < 0.5, low + (mid - low) * shade * 2, mid + (high - mid) * (shade - 0.5) * 2)
    alpha = np.where(np.abs(across) <= 1, 255, 0)
    out = np.dstack([color, alpha]).astype(np.uint8)
    down(Image.fromarray(out)).save(ROOT / 'hoist-rope.png', optimize=True)


def pipe(draw, points, width):
    """둥근 쇠 파이프. 어두운 테 위에 몸을 긋고, 왼쪽 위에 가는 빛을 얹는다"""
    scaled = [(x * OVER, y * OVER) for x, y in points]
    draw.line(scaled, fill=(*DARK, 255), width=round((width + 2.5) * OVER), joint='curve')
    draw.line(scaled, fill=(*BODY, 255), width=round(width * OVER), joint='curve')
    off = width * 0.2 * OVER
    draw.line([(x - off, y - off) for x, y in scaled], fill=(*LIGHT, 255), width=round(width * 0.26 * OVER), joint='curve')


def bow():
    """칸의 지붕 위에 얹는 활. 그림의 아래 끝이 지붕의 윗면이다. 밧줄은 양 끝의 고리에 건다"""
    width, height, rise = 327, 76, 62
    image = canvas(width, height)
    draw = ImageDraw.Draw(image)
    left, right = 34, width - 34
    mid, half = (left + right) / 2, (right - left) / 2
    base = height - 2
    # 활을 받치는 짧은 기둥 둘
    for x in (mid - half * 0.45, mid + half * 0.45):
        pipe(draw, [(x, base - rise * 0.88), (x, base + 4)], 4.5)
    arch = [(mid - half * np.cos(a), base - rise * np.sin(a)) for a in np.linspace(0, np.pi, 64)]
    pipe(draw, arch, 8)
    # 밧줄을 거는 고리와 그 밑의 판
    for x in (20.5, width - 20.5):
        draw.rounded_rectangle([(x - 13) * OVER, (base - 9) * OVER, (x + 13) * OVER, (base + 2) * OVER], 3 * OVER, fill=(*DARK, 255))
        draw.rounded_rectangle([(x - 11.5) * OVER, (base - 7.5) * OVER, (x + 11.5) * OVER, (base + 2) * OVER], 2 * OVER, fill=(*BODY, 255))
        draw.line([((x - 10) * OVER, (base - 6.5) * OVER), ((x + 10) * OVER, (base - 6.5) * OVER)], fill=(*LIGHT, 255), width=round(1.6 * OVER))
        box = [(x - 9) * OVER, (base - 27) * OVER, (x + 9) * OVER, (base - 7) * OVER]
        draw.ellipse(box, outline=(*DARK, 255), width=round(6.4 * OVER))
        draw.ellipse([box[0] + OVER, box[1] + OVER, box[2] - OVER, box[3] - OVER], outline=(*mix(BODY, LIGHT, 0.45), 255), width=round(4 * OVER))
    down(image).save(ROOT / 'hoist-bow.png', optimize=True)


def grain(height, width, cells, rng):
    """부드러운 얼룩(-1~1). cells는 한 변에 놓는 얼룩의 수다"""
    small = rng.normal(size=(max(2, round(cells * height / width)), cells))
    small = (small - small.min()) / (small.max() - small.min())
    big = Image.fromarray((small * 255).astype(np.uint8)).resize((width, height), Image.BICUBIC)
    return np.asarray(big, float) / 127.5 - 1


def shaft():
    """
    바닥 구멍(폭 265, 높이 188 피그마 px)의 안쪽. 빛은 위의 격자에서 오므로 위가 밝고 아래로 갈수록 어둠에 묻힌다.
    아래 끝은 긴 판에서 올려다보는 천장의 구멍이라, 테가 천장 밑으로 조금 내려온다(그림의 맨 아래 LIP px).
    """
    width, height, lip, frame = 361, 270, 14, 15
    hole = height - lip
    rng = np.random.default_rng(SEED)
    ys, xs = np.mgrid[0:height, 0:width].astype(float)
    depth = np.clip(ys / hole, 0, 1)
    tone = 1.0 - 0.72 * depth ** 0.9
    tone *= 1 + 0.16 * grain(height, width, 9, rng) + 0.1 * grain(height, width, 40, rng)
    wall = np.array([40, 45, 39], float)[None, None] * tone[..., None]
    # 녹이 흘러내린 자국
    rust = np.clip(grain(height, width, 26, rng) * 1.4 - 0.55, 0, 1) * np.clip(1.1 - depth, 0, 1)
    wall += (np.array([78, 50, 32], float) - wall) * (rust * 0.42)[..., None]
    image = Image.fromarray(np.dstack([np.clip(wall, 0, 255), np.full((height, width), 255.0)]).astype(np.uint8))
    draw = ImageDraw.Draw(image, 'RGBA')
    # 쇠판의 이음매와 리벳
    for x in (frame + 78, width / 2 + 24, width - frame - 70):
        draw.line([(x, 0), (x, hole)], fill=(0, 0, 0, 120), width=2)
        draw.line([(x + 2, 0), (x + 2, hole)], fill=(120, 124, 104, 26), width=1)
    for y in (74, 206):
        draw.line([(frame, y), (width - frame, y)], fill=(0, 0, 0, 130), width=2)
        draw.line([(frame, y + 2), (width - frame, y + 2)], fill=(120, 124, 104, 30), width=1)
        for x in range(frame + 12, width - frame, 24):
            draw.ellipse([x - 2, y - 9, x + 2, y - 5], fill=(0, 0, 0, 110))
            draw.point([(x - 1, y - 8)], fill=(150, 150, 124, 70))
    # 선반: 얇은 쇠판과 받침 둘. 윗면이 피그마로 뚜껑 밑 112px이다
    top, half = 152.6, 52
    mid = width / 2
    for side in (-1, 1):
        x = mid + side * (half - 14)
        draw.polygon([(x - 4, top + 6), (x + 4, top + 6), (x + 4 * side * -1, top + 30)], fill=(16, 18, 15, 255))
        draw.line([(x + 4 * side, top + 6), (x - 4 * side, top + 30)], fill=(84, 80, 60, 255), width=2)
    draw.rectangle([mid - half, top, mid + half, top + 7], fill=(58, 58, 44, 255))
    draw.rectangle([mid - half, top, mid + half, top + 1.4], fill=(128, 114, 84, 255))
    draw.rectangle([mid - half, top + 6, mid + half, top + 8], fill=(12, 13, 11, 255))
    # 양옆의 테와 볼트
    for x0, x1, lit in ((0, frame, 1), (width - frame, width, 0)):
        for x in range(x0, x1):
            t = (x - x0) / (frame - 1)
            edge = t if lit else 1 - t
            base = mix((16, 18, 15), (74, 72, 54), edge)
            for y in range(height):
                fade = 1 - 0.62 * min(1, y / hole)
                image.putpixel((x, y), (*[int(c * fade) for c in base], 255))
        inner = x1 - 1 if lit else x0
        draw.line([(inner, 0), (inner, height)], fill=(140, 122, 88, 110), width=1)
        for y in range(18, hole, 44):
            cx = (x0 + x1) / 2
            draw.ellipse([cx - 3.2, y - 3.2, cx + 3.2, y + 3.2], fill=(10, 11, 9, 255))
            draw.ellipse([cx - 2.4, y - 2.6, cx + 1.6, y + 1.4], fill=(98, 88, 64, 200))
    # 천장 밑으로 나온 테의 가운데는 뚫려 있다. 안쪽 벽의 아래 끝에는 가로 보가 지나간다
    pixels = np.asarray(image).copy()
    pixels[hole:, frame:width - frame] = 0
    image = Image.fromarray(pixels)
    draw = ImageDraw.Draw(image)
    draw.rectangle([frame, hole - 9, width - frame - 1, hole - 1], fill=(20, 21, 17, 255))
    draw.line([(frame, hole - 9), (width - frame - 1, hole - 9)], fill=(70, 66, 50, 255), width=1)
    image.save(ROOT / 'hoist-shaft.png', optimize=True)


def sheave(draw, x, y, radius):
    """도르래. 홈이 파인 테, 살, 가운데 축"""
    def disc(r, color):
        draw.ellipse([(x - r) * OVER, (y - r) * OVER, (x + r) * OVER, (y + r) * OVER], fill=(*color, 255))

    disc(radius + 2, DARK)
    disc(radius, BODY)
    disc(radius - 3, mix(DARK, BODY, 0.35))
    disc(radius - 5, mix(BODY, LIGHT, 0.25))
    for a in np.linspace(0, np.pi * 2, 6, endpoint=False) + 0.3:
        hx, hy = x + np.cos(a) * radius * 0.5, y + np.sin(a) * radius * 0.5
        draw.ellipse([(hx - 2.6) * OVER, (hy - 2.6) * OVER, (hx + 2.6) * OVER, (hy + 2.6) * OVER], fill=(*DARK, 255))
    disc(4.6, DARK)
    disc(3.2, LIGHT)


def winch():
    """
    기초 구조물(lift-base.png)의 윈치와 가로 보. 탑의 기둥 가운데 안쪽 부재만 남겨 쇠 다리에 매다는 대로 쓴다.
    원래 그림에서 드럼 앞으로 늘어져 잘린 밧줄 두 가닥은 지우고, 보 위를 지나 양 끝의 도르래를 감고 내려가게 한다.
    """
    base = Image.open(ROOT / 'lift-base.png').convert('RGBA')
    pixels = np.asarray(base).copy()
    # 드럼 앞의 밧줄: 보 위에 겹친 부분은 바로 옆의 보로 덮고, 보 밑으로 나온 부분은 지운다
    for x0, x1, source in ((269, 282, 285), (311, 324, 298)):
        pixels[104:134, x0:x1] = pixels[104:134, source:source + (x1 - x0)]
        pixels[134:150, x0:x1] = 0
    keep = np.zeros(pixels.shape[:2], bool)
    keep[0:134, 128:151] = True
    keep[0:134, 465:485] = True
    keep[57:134, 142:466] = True
    keep[28:57, 186:466] = True
    keep[134:163, 232:432] = True
    # 오른쪽 기둥을 감은 담쟁이 잎은 자르지 않고 통째로 남긴다
    red, green, blue = (pixels[:, :, i].astype(int) for i in range(3))
    leaf = (green > red) & (green - blue > 34) & (green > 60)
    leaf[:, :438] = leaf[:, 516:] = leaf[:50] = leaf[136:] = False
    keep |= leaf
    pixels[~keep] = 0
    left, right, bottom = 122, 517, 172
    out = Image.fromarray(pixels).crop((left, 0, right, bottom))
    over = out.resize((out.width * OVER, out.height * OVER), Image.LANCZOS)
    draw = ImageDraw.Draw(over)
    center = 302.5
    # 칸의 고리(가운데에서 143px)에 똑바로 내려가게 도르래의 바깥쪽을 맞춘다
    reach, radius, axle = 143, 19, 121
    for side in (-1, 1):
        x = center + side * (reach - radius)
        run = [(center + side * 40 - left, axle - radius), (x - left, axle - radius)]
        for width, color in ((8, ROPE['dark']), (5.5, ROPE['body']), (2, ROPE['light'])):
            lift = 0 if width > 3 else -1.2
            draw.line([(px * OVER, (py + lift) * OVER) for px, py in run], fill=(*color, 255), width=round(width * OVER))
        sheave(draw, x - left, axle, radius)
    down(over).save(ROOT / 'hoist-winch.png', optimize=True)
    print('winch', out.size, 'center', center - left, 'axle', axle, 'beam 107~133')


rope()
bow()
shaft()
winch()
for path in sorted(ROOT.glob('hoist-*.png')):
    print(path.name, Image.open(path).size, path.stat().st_size)
