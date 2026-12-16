"""제미나이로 뽑은 발사 장치 그림 한 장(네 상태가 나란한 것)을 게임에 넣을 조각 다섯 장으로 나눈다(src/assets/traps/README.md).

    python tools/launcher-art.py <원본.png> src/assets/traps

1. 오른쪽 아래의 별을 지운다(tools/prop-art.py와 같은 방법).
2. 꽃봉오리를 셋째 상태에서 떼어 launcher-bud.png로 내보낸다. 셋째 상태의 꽃봉오리 둘레에는 다른 줄기가 없다.
   앞의 세 상태에서는 같은 자리의 꽃봉오리를 지운다. 게임에서 꽃봉오리만 따로 움츠리고 부풀린다.
3. 네 상태를 같은 크기의 판에 뿌리 자리를 맞춰 launcher-3.png(멀쩡함)부터 launcher-0.png(시듦)까지 내보낸다. 이름의 숫자가 남은 층 수다.

색은 바꾸지 않는다. 배율은 게임의 1m가 300px이다.
"""

import importlib.util
import pathlib
import sys

import numpy as np
from PIL import Image, ImageFilter

spec = importlib.util.spec_from_file_location('prop_art', pathlib.Path(__file__).with_name('prop-art.py'))
prop = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prop)

# 원본 1m의 px. 멀쩡한 더미의 키가 0.82m, 꽃봉오리의 가운데가 땅에서 0.44m 높이가 된다
SOURCE_PX_PER_M = 1085
PX_PER_M = 300
# 원본에서 상태마다 뿌리(더미 가운데)의 x와, 모두 같은 땅의 y
ROOTS = {3: 429, 2: 1171, 1: 1911, 0: 2649}
GROUND = 1176
# 뿌리에서 왼쪽, 오른쪽, 위, 아래로 담는 범위(원본 px)
LEFT, RIGHT, UP, DOWN = 400, 340, 920, 20
# 셋째 상태에서 꽃봉오리가 든 네모(원본 px). 오른쪽 변이 목과 이어지는 자리다
BUD = (1515, 600, 1712, 806)


def load(path):
    rgba = np.array(Image.open(path).convert('RGBA'))
    print('지운 별', prop.remove_star(rgba))
    return rgba


def shift_of(rgba, root):
    """셋째 상태의 꽃봉오리와 가장 잘 겹치는 옮김(dx, dy)을 찾는다."""
    x0, y0, x1, y1 = BUD
    want = rgba[y0:y1, x0:x1].astype(float)
    solid = want[:, :, 3] > 200
    base = ROOTS[root] - ROOTS[1]
    best = None
    for dy in range(-12, 13):
        for dx in range(base - 30, base + 31):
            if x0 + dx < 0:
                continue
            got = rgba[y0 + dy:y1 + dy, x0 + dx:x1 + dx].astype(float)
            error = np.abs(got - want)[solid].mean()
            if best is None or error < best[0]:
                best = (error, dx, dy)
    print('상태', root, '꽃봉오리 옮김', best)
    return best[1], best[2]


def save(rgba, size, path):
    """알파를 곱한 채로 줄여 가장자리에 빈 곳의 색이 번지지 않게 한다."""
    a = rgba.astype(np.float32)
    a[:, :, :3] *= a[:, :, 3:4] / 255
    small = np.stack([np.array(Image.fromarray(a[:, :, c]).resize(size, Image.LANCZOS)) for c in range(4)], axis=2)
    alpha = np.clip(small[:, :, 3:4], 0, 255)
    rgb = np.where(alpha > 0.5, small[:, :, :3] * 255 / np.maximum(alpha, 1), 0)
    out = np.concatenate([np.clip(rgb, 0, 255), alpha], axis=2)
    Image.fromarray(np.round(out).astype(np.uint8), 'RGBA').save(path, optimize=True)
    print(path, size)


def main(source, folder):
    rgba = load(source)
    folder = pathlib.Path(folder)
    scale = PX_PER_M / SOURCE_PX_PER_M
    x0, y0, x1, y1 = BUD
    bud = rgba[y0:y1, x0:x1].copy()
    mask = Image.fromarray(np.where(bud[:, :, 3] > 0, 255, 0).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
    mask = np.array(mask) > 0
    shifts = {root: (0, 0) if root == 1 else shift_of(rgba, root) for root in (3, 2, 1)}
    for dx, dy in shifts.values():
        region = rgba[y0 + dy:y1 + dy, x0 + dx:x1 + dx]
        # 목과 이어지는 마지막 몇 줄은 남겨, 꽃봉오리를 겹쳐 놓았을 때 이음매가 비지 않게 한다
        region[:, :-14][mask[:, :-14]] = 0
    for root, x in ROOTS.items():
        piece = np.zeros((UP + DOWN, LEFT + RIGHT, 4), np.uint8)
        left, right = max(0, x - LEFT), min(rgba.shape[1], x + RIGHT)
        # 옆 상태가 들어오지 않게 가운데 빈 곳에서 자른다
        part = rgba[GROUND - UP:GROUND + DOWN, left:right]
        piece[:, left - (x - LEFT):left - (x - LEFT) + part.shape[1]] = part
        save(piece, (round((LEFT + RIGHT) * scale), round((UP + DOWN) * scale)), folder / f'launcher-{root}.png')
    save(bud, (round((x1 - x0) * scale), round((y1 - y0) * scale)), folder / 'launcher-bud.png')
    # 꽃봉오리를 목에 붙이는 자리(오른쪽 변의 가운데)를 뿌리에서 잰 m
    for root, (dx, dy) in shifts.items():
        print('상태', root, '꽃봉오리 자리(m)', round((x1 + dx - ROOTS[root]) / SOURCE_PX_PER_M, 3), round((GROUND - (y0 + y1) / 2 - dy) / SOURCE_PX_PER_M, 3))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
