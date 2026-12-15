"""제미나이(나노바나나)로 뽑은 물건 그림을 게임에 넣을 크기로 만든다(src/assets/props/README.md).

    python tools/prop-art.py <원본.png> <내보낼.png> --height 1.1
    python tools/prop-art.py <원본.png> <내보낼.png> --width 0.7
    python tools/prop-art.py <원본.png> <내보낼.png> --height 3.85 --extend-top 5.15 --find 5aa0d8

1. 오른쪽 아래의 반투명한 흰 별(제미나이가 붙이는 표시)을 찾아 지운다. 별이 물건에 겹친 픽셀은 별을 덧칠하기 전의 색으로 되돌린다.
   별은 위아래와 좌우가 같은 모양이라, 물건에 가린 쪽의 별 모양은 반대쪽에서 읽는다.
2. 불투명한 가장 큰 덩어리의 테두리 상자로 자른다. 상자 밖의 먼지 같은 점은 함께 잘려 나간다.
3. 잘라 낸 그림의 폭(--width)이나 높이(--height)를 m로 받아, 게임의 1m가 200px이 되게 줄인다
   (src/view/weaponArt.ts의 ART_PX_PER_M, 게임 화면 px의 2배다).
4. --extend-top을 주면 위 끝을 그만큼(m) 늘인다. 위쪽 절반에서 가장 잘 이어지는 세로 주기를 찾아 그 주기로 되풀이하고,
   이음매는 몇 줄에 걸쳐 섞는다. 밧줄처럼 위아래로 같은 무늬가 이어지는 그림에만 쓴다.
5. --find RRGGBB를 주면 내보낸 그림에서 그 색이 많은 줄의 범위를 알려 준다(밧줄 발의 하늘색 매듭 띠를 잴 때 쓴다).

색은 바꾸지 않는다. 원본에 색 정보(iCCP)가 있으면 그대로 붙인다(known-issues 45, 111번). Pillow와 numpy만 쓴다.
"""

import argparse
import sys

import numpy as np
from PIL import Image

PX_PER_M = 200
# 별로 보는 픽셀: 거의 흰색이고 반투명하다. 제미나이의 별은 알파가 128을 넘지 않는다
STAR_ALPHA_MAX = 140
STAR_WHITE_MIN = 245
# 별을 찾는 오른쪽 아래 구석의 크기(px)
STAR_CORNER = 320


def components(mask):
    """8방향으로 이어진 덩어리를 줄의 구간으로 묶는다. 넓이가 큰 차례로 [넓이, x0, x1, y0, y1, 구간 목록]을 돌려준다."""
    parent = []

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    runs = []
    previous = []
    for y in range(mask.shape[0]):
        row = mask[y]
        if not row.any():
            previous = []
            continue
        edges = np.diff(np.concatenate(([0], row.astype(np.int8), [0])))
        starts = np.nonzero(edges == 1)[0].tolist()
        ends = np.nonzero(edges == -1)[0].tolist()
        current = []
        j = 0
        for start, end in zip(starts, ends):
            index = len(runs)
            runs.append((y, start, end))
            parent.append(index)
            while j < len(previous) and runs[previous[j]][2] < start:
                j += 1
            k = j
            while k < len(previous) and runs[previous[k]][1] <= end:
                a, b = find(index), find(previous[k])
                if a != b:
                    parent[b] = a
                k += 1
            current.append(index)
        previous = current
    groups = {}
    for index, (y, start, end) in enumerate(runs):
        root = find(index)
        g = groups.setdefault(root, [0, start, end - 1, y, y, []])
        g[0] += end - start
        g[1] = min(g[1], start)
        g[2] = max(g[2], end - 1)
        g[3] = min(g[3], y)
        g[4] = max(g[4], y)
        g[5].append((y, start, end))
    return sorted(groups.values(), key=lambda g: -g[0])


def remove_star(rgba):
    """오른쪽 아래 구석의 반투명한 흰 별을 지운다. 지운 별의 상자(x0, y0, 한 변)를 돌려준다. 없으면 None이다."""
    h, w = rgba.shape[:2]
    top, left = max(0, h - STAR_CORNER), max(0, w - STAR_CORNER)
    corner = rgba[top:, left:]
    alpha = corner[:, :, 3]
    white = corner[:, :, :3].min(axis=2) >= STAR_WHITE_MIN
    clean = white & (alpha > 0) & (alpha <= STAR_ALPHA_MAX)
    groups = components(clean)
    if not groups or groups[0][0] < 64:
        return None
    _, x0, x1, y0, y1, _ = groups[0]
    # 별은 정사각형이다. 물건은 별의 위나 왼쪽에 있으므로 오른쪽 아래 끝을 기준으로 한 변을 잡는다
    side = max(x1 - x0 + 1, y1 - y0 + 1)
    bx, by = left + x1 - side + 1, top + y1 - side + 1
    if bx < 0 or by < 0:
        return None
    box = rgba[by:by + side, bx:bx + side].astype(np.float64)
    a = box[:, :, 3]
    known_white = (box[:, :, :3].min(axis=2) >= STAR_WHITE_MIN) & (a > 0) & (a <= STAR_ALPHA_MAX)
    # 별의 알파. 빈 곳(알파 0)은 별도 물건도 없고, 흰 반투명 픽셀은 별만 있다. 나머지(물건이 있는 곳)는 모른다
    shape = np.full((side, side), np.nan)
    shape[a == 0] = 0
    shape[known_white] = a[known_white]
    for mirror in (shape[::-1, :], shape[:, ::-1], shape[::-1, ::-1], shape.T):
        missing = np.isnan(shape)
        shape[missing] = mirror[missing]
    shape = np.nan_to_num(shape, nan=0.0) / 255
    # 별을 덧칠하기 전으로 되돌린다: 덧칠은 out = 별(흰색, shape) 위에 원래 그림을 깐 것이다
    star = shape > 0
    out_a = a / 255
    base_a = np.where(star, (out_a - shape) / np.maximum(1 - shape, 1e-6), out_a)
    base_a = np.clip(base_a, 0, 1)
    rgb = box[:, :, :3] / 255
    with np.errstate(invalid='ignore', divide='ignore'):
        base_rgb = (rgb * out_a[:, :, None] - shape[:, :, None]) / (base_a[:, :, None] * (1 - shape[:, :, None]))
    base_rgb = np.clip(np.nan_to_num(base_rgb, nan=0.0), 0, 1)
    gone = star & (base_a < 1.5 / 255)
    fixed = box.copy()
    fixed[star, :3] = base_rgb[star] * 255
    fixed[star, 3] = base_a[star] * 255
    fixed[gone] = 0
    rgba[by:by + side, bx:bx + side] = np.round(fixed).astype(np.uint8)
    restored = int((star & ~gone).sum())
    return bx, by, side, restored


def premultiplied(rgba):
    f = rgba.astype(np.float64)
    f[:, :, :3] *= f[:, :, 3:4] / 255
    return f


def straight(f):
    out = f.copy()
    a = out[:, :, 3:4]
    with np.errstate(invalid='ignore', divide='ignore'):
        out[:, :, :3] = np.where(a > 0, out[:, :, :3] * 255 / a, 0)
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def extend_top(rgba, rows):
    """위 끝에 rows줄을 더한다. 맨 위 blend줄이 아래쪽 어디와 가장 닮았는지 찾아 그 거리를 주기로 되풀이하고, 이음매는 blend줄에 걸쳐 섞는다."""
    h = rgba.shape[0]
    f = premultiplied(rgba)
    blend = max(8, h // 40)

    def mismatch(image, period, band):
        return np.abs(image[:band] - image[period:period + band]).mean()

    # 4분의 1로 줄인 그림에서 주기를 고른 뒤 원래 크기에서 앞뒤 4px 안을 다시 본다. 주기는 그림 높이의 8분의 1에서 2분의 1 사이다
    small = f[::4, ::4]
    coarse = min(range(h // 32, h // 8), key=lambda p: mismatch(small, p, blend // 4))
    period = min(range(max(blend, coarse * 4 - 4), coarse * 4 + 5), key=lambda p: mismatch(f, p, blend))
    diff = mismatch(f, period, blend)
    near = np.abs(f[1:blend + 1] - f[:blend]).mean()
    tile = f[:period].copy()
    for r in range(blend):
        t = r / blend
        tile[r] = (1 - t) * f[r + period] + t * f[r]
    f[:blend] = tile[:blend]
    extra = np.stack([tile[(y - rows) % period] for y in range(rows)])
    out = straight(np.concatenate([extra, f]))
    print(f'  위로 늘이기: 주기 {period}px, 이음매 차이 {diff:.1f} (이웃한 줄끼리의 차이 {near:.1f}), {rows}줄 더함')
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('source')
    parser.add_argument('target')
    size = parser.add_mutually_exclusive_group(required=True)
    size.add_argument('--width', type=float, help='잘라 낸 그림의 폭(m)')
    size.add_argument('--height', type=float, help='잘라 낸 그림의 높이(m)')
    parser.add_argument('--extend-top', type=float, default=0, help='위 끝에 더 이을 길이(m)')
    parser.add_argument('--alpha', type=int, default=8, help='덩어리로 보는 알파의 아래 끝(0~255)')
    parser.add_argument('--find', help='내보낸 그림에서 이 색(RRGGBB)이 많은 줄을 알려 준다')
    args = parser.parse_args()

    source = Image.open(args.source)
    icc = source.info.get('icc_profile')
    rgba = np.array(source.convert('RGBA'))
    h, w = rgba.shape[:2]
    print(f'{args.source}: {w}x{h}px, 색 정보 {"있음" if icc else "없음"}')

    star = remove_star(rgba)
    if star:
        bx, by, side, restored = star
        print(f'  별: ({bx}, {by})에서 한 변 {side}px. 물건에 겹친 {restored}px은 덧칠하기 전의 색으로 되돌림')
    else:
        print('  별을 찾지 못함')

    groups = components(rgba[:, :, 3] > args.alpha)
    _, x0, x1, y0, y1, _ = groups[0]
    margin = 2
    x0, y0 = max(0, x0 - margin), max(0, y0 - margin)
    x1, y1 = min(w - 1, x1 + margin), min(h - 1, y1 + margin)
    crop = rgba[y0:y1 + 1, x0:x1 + 1]
    ch, cw = crop.shape[:2]
    others = sum(1 for g in groups[1:] if g[0] >= 50)
    print(f'  가장 큰 덩어리: x {x0}~{x1}, y {y0}~{y1} ({cw}x{ch}px). 넓이 50px 넘는 다른 덩어리 {others}개')

    per_m = ch / args.height if args.height else cw / args.width
    print(f'  잘라 낸 그림: {cw / per_m:.3f} x {ch / per_m:.3f}m (원본 {per_m:.1f}px이 1m)')
    if args.extend_top > 0:
        crop = extend_top(crop, int(round(args.extend_top * per_m)))
        ch = crop.shape[0]
    scale = PX_PER_M / per_m
    size = (max(1, round(cw * scale)), max(1, round(ch * scale)))
    out = Image.fromarray(crop, 'RGBA').resize(size, Image.LANCZOS)
    extra = {'icc_profile': icc} if icc else {}
    out.save(args.target, optimize=True, **extra)
    print(f'  내보냄: {args.target} {size[0]}x{size[1]}px ({size[0] / PX_PER_M:.3f} x {size[1] / PX_PER_M:.3f}m, 1m가 {PX_PER_M}px)')

    if args.find:
        target = np.array([int(args.find[i:i + 2], 16) for i in (0, 2, 4)])
        a = np.array(out)
        near = (np.abs(a[:, :, :3].astype(int) - target).sum(axis=2) < 90) & (a[:, :, 3] > 128)
        rows = near.sum(axis=1)
        dense = np.nonzero(rows >= max(1, 0.25 * rows.max()))[0]
        if len(dense) == 0:
            print(f'  #{args.find} 색을 찾지 못함')
        else:
            weight = (rows * np.arange(len(rows))).sum() / max(1, rows.sum())
            print(f'  #{args.find} 색이 많은 줄: {dense.min()}~{dense.max()}px, 가운데 {weight:.1f}px (그림 높이 {size[1]}px)')


if __name__ == '__main__':
    sys.exit(main())
