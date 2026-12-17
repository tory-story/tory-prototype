"""큰 방(#4) 오른쪽 끝 기둥(src/assets/props/edge-pillar.png)의 위를 어둠 속까지 잇는다(2026-12-17, known-issues 216번).

    python tools/edge-pillar-top.py

연출 담당이 준 그림은 복도 그림의 위 끝에서 곧게 잘려 있어, 옆의 엘리베이터를 타면 기둥과 전선이 허공에서 끊겨 보였다.
받은 그림(아래 ORIGINAL줄)은 옆 변에서 잘린 전선의 끝만 옅어지게 하고 나머지는 그대로 두며, 그 위에 같은 그림의 기둥 몸통과 이음쇠와 전선을 이어 붙인 뒤 위로 갈수록 옅어지게 한다.
지금 파일의 아래 ORIGINAL줄만 읽으므로 몇 번을 돌려도 결과가 같다. Pillow와 numpy가 있어야 한다.
"""
import os

import numpy as np
from PIL import Image, ImageDraw

FILE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'assets', 'props', 'edge-pillar.png')
# 받은 그림의 높이(px)
ORIGINAL = 1016
# 옆 변에서 잘린 전선이 있는 줄 수와, 옅어지는 열
SIDE = {'rows': 130, 'cols': (532, 577)}
# 위로 잇는 높이와, 그 가운데 다 보이는 아래쪽 높이. 긴 판(LOOP_DECK)의 밑에서 다 사라진다
EXTRA = 1000
SOLID = 380
# 되풀이할 몸통의 줄과 열. 덩굴 잎과 배전함이 없는 토막이다
SHAFT = {'rows': (256, 430), 'cols': (361, 478)}
# 이음쇠의 네모와, 그것을 놓을 자리(위 끝이 받은 그림에서 몇 px 위인지)와 폭
COLLAR = (344, 130, 484, 191)
COLLARS = ((61, 341, 512), (520, 344, 484))
# 이음쇠 쇠판의 꼭짓점과, 잎이 덮지 않아 색을 가져올 열
PLATE_SHAPE = ((344, 130), (484, 130), (484, 154), (431, 154), (412, 191), (344, 191))
PLATE_CLEAN = (400, 412)
# 받은 그림 맨 윗줄의 몸통 열
SHOULDER = (364, 508)
# 왼쪽으로 튀어나온 판의 열과, 뒤집어 위쪽 절반을 만들 줄 수
PLATE = {'cols': (240, 362), 'rows': 9}
# 잘린 전선마다 맨 윗줄의 왼쪽과 오른쪽 끝, 줄마다 왼쪽으로 가는 정도, 곧게 서기까지의 높이
CABLES = ((125, 148, 0.75, 70), (159, 170, 0.25, 120), (196, 210, 0.25, 160), (219, 229, 0.0, 1), (515, 531, 0.0, 1))


def pingpong(i: int, low: int, high: int) -> int:
    span = high - low - 1
    k = i % (2 * span)
    return low + (k if k <= span else 2 * span - k)


def clean_collar(art: np.ndarray) -> np.ndarray:
    """이음쇠의 쇠판만 떠낸다. 왼쪽은 잎과 덩굴이 덮고 있어, 바로 옆의 깨끗한 열에서 줄마다 색을 가져와 메운다"""
    x0, y0, x1, y1 = COLLAR
    part = art[y0:y1, x0:x1].copy()
    h, w = part.shape[:2]
    c0, c1 = PLATE_CLEAN
    rng = np.random.default_rng(4)
    for y in range(h):
        color = art[y0 + y, c0:c1, :3].mean(0)
        grain = 1 + rng.normal(0, 0.035, c0 - x0)
        part[y, : c0 - x0, :3] = (color[None] * grain[:, None]).clip(0, 255)
        part[y, :2, :3] = (color * 1.5).clip(0, 255)
    shape = Image.new('L', (w * 4, h * 4), 0)
    ImageDraw.Draw(shape).polygon([((x - x0) * 4, (y - y0) * 4) for x, y in PLATE_SHAPE], fill=255)
    part[..., 3] = np.asarray(shape.resize((w, h), Image.LANCZOS))
    return part


def over(canvas: np.ndarray, part: np.ndarray, x: int, y: int) -> None:
    top, left = max(0, y), x
    part = part[top - y:]
    h, w = part.shape[:2]
    under = canvas[top:top + h, left:left + w].astype(float)
    a = part[..., 3:].astype(float) / 255
    ua = under[..., 3:] / 255
    out = a + ua * (1 - a)
    rgb = (part[..., :3] * a + under[..., :3] * ua * (1 - a)) / np.maximum(out, 1e-6)
    canvas[top:top + h, left:left + w] = np.dstack([rgb, out * 255]).round().astype(np.uint8)


def main() -> None:
    art = np.array(Image.open(FILE).convert('RGBA'))[-ORIGINAL:]
    # 오른쪽 전선 둘은 그림의 옆 변에서 잘려 있어, 변에 닿기 전에 어둠 속으로 옅어지게 한다. 이미 옅어졌으면 그대로 둔다
    if art[: SIDE['rows'], -1, 3].any():
        start, end = SIDE['cols']
        fade = np.clip((end - np.arange(start, end) - 1) / (end - start - 1), 0, 1)
        art[: SIDE['rows'], start:end, 3] = (art[: SIDE['rows'], start:end, 3] * fade).round().astype(np.uint8)
    width = art.shape[1]
    top = np.zeros((EXTRA, width, 4), np.uint8)
    # 전선은 기둥 뒤에 깐다. 맨 윗줄의 기울기에서 시작해 점점 곧게 서고, 기운 만큼 넓던 폭도 줄어든다
    for left, right, slope, settle in CABLES:
        w0 = right - left
        for i in range(EXTRA):
            up = i + 1
            shift = slope * settle * (1 - np.exp(-up / settle))
            now = slope * np.exp(-up / settle)
            w = w0 * np.sqrt((1 + now * now) / (1 + slope * slope)) if slope else w0
            row = pingpong(up, 0, 10)
            source = art[row, :, :].astype(np.float32)
            center = (left + right) / 2 + slope * row
            xs = np.arange(int(center - shift - w0 - 30), int(center - shift + w0 + 30))
            xs = xs[(xs >= 0) & (xs < width)]
            middle = (left + right) / 2 - shift
            at = center + (xs - middle) * (w0 / w)
            inside = np.abs(xs - middle) <= w / 2 + 1
            lo = np.clip(np.floor(at).astype(int), 0, width - 2)
            t = (at - lo)[:, None]
            color = source[lo] * (1 - t) + source[lo + 1] * t
            edge = np.clip(w / 2 + 0.5 - np.abs(xs - middle), 0, 1)
            color[:, 3] = np.minimum(color[:, 3], 255) * edge
            line = color[inside].round().clip(0, 255).astype(np.uint8)[None]
            if line.size:
                over(top, line, int(xs[inside][0]), EXTRA - up)
    # 기둥의 몸통
    (r0, r1), (c0, c1) = SHAFT['rows'], SHAFT['cols']
    for i in range(EXTRA):
        over(top, art[pingpong(i, r0, r1)][None, c0:c1], c0, EXTRA - 1 - i)
    # 받은 그림의 몸통은 이어 붙인 몸통보다 넓다. 맨 윗줄을 이음쇠 밑까지 올려 넓은 어깨가 이음쇠에 물리게 한다
    s0, s1 = SHOULDER
    for i in range(COLLARS[0][0] - 20):
        over(top, art[0:1, s0:s1], s0, EXTRA - 1 - i)
    # 왼쪽 판의 위쪽 절반
    p0, p1 = PLATE['cols']
    over(top, art[0:PLATE['rows'], p0:p1][::-1], p0, EXTRA - PLATE['rows'])
    # 이음쇠. 맨 아래 것은 몸통의 폭이 바뀌는 자리를 덮는다
    collar = clean_collar(art)
    for up, left, right in COLLARS:
        part = np.asarray(Image.fromarray(collar).resize((right - left, collar.shape[0]), Image.BILINEAR))
        over(top, part, left, EXTRA - up)
    t = np.clip((np.arange(EXTRA) + 1) / (EXTRA - SOLID), 0, 1)
    top[..., 3] = (top[..., 3] * (t * t * (3 - 2 * t))[:, None]).round().astype(np.uint8)
    out = np.vstack([top, art])
    Image.fromarray(out).save(FILE, optimize=True)
    print(f'{out.shape[1]}x{out.shape[0]}  {os.path.getsize(FILE) // 1024}KB')


if __name__ == '__main__':
    main()
