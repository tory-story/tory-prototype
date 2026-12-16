"""왼쪽 아래 무기 칸의 그림(흰 바탕 JPG)을 투명하게 풀고 키의 글자를 지워 게임에 넣는다(2026-12-16).

    python tools/weapon-panel-art.py <받은 그림.jpg>

src/assets/hud/weapon-panel.webp로 쓴다. 자른 원본의 크기를 찍어 주므로, 그림이 바뀌면 src/ui/weaponHud.ts의 SOURCE, CIRCLES, CAPS를 다시 잰다.
키의 글자(X, V, C)는 게임이 지금 쓰는 키로 다시 적으므로 여기서 지운다. 글자가 다른 자리에 있는 그림이면 KEYS를 고친다.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT_WIDTH = 1060
# 윤곽선의 어두운 갈색. 바깥 그림자는 이 색이 흰 바탕과 섞인 것으로 본다
SHADOW = np.array([40, 29, 25], np.float32)
# 키의 살구색 네모 안에서 글자를 비켜 간 한 점(자른 원본의 px)
KEYS = {'X': (232, 22), 'V': (49, 318), 'C': (1152, 122)}


def blur(values, radius):
    return np.asarray(Image.fromarray(values.round().clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius))).astype(np.float32)


def grow(mask):
    out = mask.copy()
    out[1:] |= mask[:-1]
    out[:-1] |= mask[1:]
    out[:, 1:] |= mask[:, :-1]
    out[:, :-1] |= mask[:, 1:]
    return out


def unmix(rgb):
    """바깥에서 안으로 들어가며 어두워지는 동안은 그림자로 보고 투명도를 풀고, 가장 어두운 곳을 넘으면 그림으로 보고 그대로 둔다.
    흰 바탕을 밝기로만 자르면 어두운 배경 위에서 테두리에 회색 줄이 남는다."""
    dark = blur(((255 - rgb) / (255 - SHADOW)).mean(2).clip(0, 1) * 255, 0.8) / 255
    white = dark < 0.05
    outside = white & False
    outside[[0, -1]] = white[[0, -1]]
    outside[:, [0, -1]] |= white[:, [0, -1]]
    while True:
        wider = grow(outside) & white
        if (wider == outside).all():
            break
        outside = wider
    alpha = np.where(outside, 0.0, -1.0).astype(np.float32)
    rising = outside.copy()
    peak = np.zeros_like(alpha)
    for _ in range(14):
        front = grow(rising) & (alpha < 0)
        if not front.any():
            break
        before = np.zeros_like(peak)
        for step, axis in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
            near = np.roll(rising, step, axis)
            before = np.where(near, np.maximum(before, np.roll(peak, step, axis)), before)
        up = front & (dark >= before - 0.015) & (before < 0.93)
        alpha = np.where(up, dark, np.where(front, 1.0, alpha))
        peak = np.where(up, np.maximum(before, dark), peak)
        rising |= up
    alpha = np.clip((np.where(alpha < 0, 1.0, alpha) - 0.06) / 0.94, 0, 1)
    share = np.maximum(alpha, 0.08)[..., None]
    shade = ((rgb - (1 - share) * 255) / share).clip(0, 255) * 0.35 + SHADOW * 0.65
    color = np.where(alpha[..., None] < 0.995, shade, rgb)
    # 빛살이 테두리와 만나는 구석에 남은 흰 점. 살구색 테두리는 빨강이 파랑보다 45 넘게 커서 걸리지 않는다
    edge = np.asarray(Image.fromarray((alpha < 0.5).astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(9))) > 0
    specks = edge & (color.min(2) > 120) & (color[..., 0] - color[..., 2] < 30)
    return np.where(specks[..., None], SHADOW, color), np.where(specks, 0.47, alpha)


def erase_letter(rgb, seed):
    """키의 네모에서 글자만 둘레의 살구색으로 메운다"""
    peach = (rgb[..., 0] > 200) & (rgb[..., 1] > 140) & (rgb[..., 2] > 95)

    def span(line, at):
        a = b = at
        while a > 0 and line[a - 1]:
            a -= 1
        while b < len(line) - 1 and line[b + 1]:
            b += 1
        return a, b

    x, y = seed
    top, bottom = span(peach[:, x], y)
    left = span(peach[(top + bottom) // 2], x)[0]
    right = max(span(peach[top + 10], x)[1], span(peach[bottom - 9], x)[1])
    zone = rgb[top + 6:bottom - 5, left + 6:right - 5]
    letter = np.asarray(Image.fromarray((zone.mean(2) < 158).astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(7))) > 0
    filled, known = zone.copy(), ~letter
    while not known.all():
        total, weight = np.zeros_like(filled), np.zeros(known.shape, np.float32)
        padded, seen = np.pad(filled, ((1, 1), (1, 1), (0, 0))), np.pad(known, 1).astype(np.float32)
        for dy in range(3):
            for dx in range(3):
                part = seen[dy:dy + known.shape[0], dx:dx + known.shape[1]]
                total += padded[dy:dy + known.shape[0], dx:dx + known.shape[1]] * part[..., None]
                weight += part
        new = ~known & (weight > 0)
        if not new.any():
            sys.exit('글자를 메우지 못했다. KEYS의 점이 키의 살구색 위에 있는지 본다.')
        filled[new] = total[new] / weight[new][:, None]
        known |= new
    grain = blur(np.random.default_rng(7).normal(128, 40, letter.shape), 1.2) - 128
    rgb[top + 6:bottom - 5, left + 6:right - 5] = np.where(letter[..., None], blur(filled, 3) + grain[..., None] * 0.35, zone)
    return left, top, right, bottom


def main(path):
    rgb, alpha = unmix(np.asarray(Image.open(path).convert('RGB')).astype(np.float32))
    ys, xs = np.where(alpha > 0.08)
    crop = np.s_[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    rgb, alpha = rgb[crop].copy(), alpha[crop]
    for name, seed in KEYS.items():
        print(name, '키의 네모', erase_letter(rgb, seed))
    picture = Image.fromarray(np.dstack([rgb, alpha * 255]).round().clip(0, 255).astype(np.uint8), 'RGBA')
    print('자른 원본', picture.size)
    height = round(picture.height * OUT_WIDTH / picture.width)
    picture.resize((OUT_WIDTH, height), Image.LANCZOS).save(os.path.join(ROOT, 'src/assets/hud/weapon-panel.webp'), quality=88, alpha_quality=92, method=6)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
