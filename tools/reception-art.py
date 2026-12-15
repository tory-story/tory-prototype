"""보스전 접수와 통로의 그림 네 장(제미나이로 뽑은 것, 2026-12-16)을 게임에 넣을 조각으로 만든다.

    python tools/reception-art.py <거치대.png> <벽걸이.png> <문.png> <통로 벽.png>

내보내는 것(src/assets/props/README.md와 src/assets/arena-entrance/README.md):
- props/weapon-rack.png: 거치대. 무기와 함께 흔들리도록 쇠갈고리 둘을 떼어 낸다
- props/weapon-hook.png: 떼어 낸 쇠갈고리 하나. 거치대의 두 칸과 벽걸이가 함께 쓴다
- props/weapon-hanger.png: 벽걸이의 나무 판(갈고리를 뗀 것)
- props/chain.png: 벽걸이 갈고리의 고리 하나를 위아래로 이어 붙인 사슬. 결투장 문과 벽걸이를 매단다
- props/hall-lamp.png: 통로 벽에 그려진 등 하나를 잘라 접수의 천장 등으로 쓴다. 붉은빛을 등불 색으로 바꾼다
- props/arena-gate.png: 결투장 문. 가장 위와 가장 아래의 가로 보강대에서 자르고, 보강대 바깥의 철판은 지워 쇠발 둘만 남긴다
- props/arena-doorway.png: 결투장의 옆문. 통로 벽에 그려진 밝은 문의 쇠 문틀을 잘라, 안쪽에 통로의 벽과 붉은 등을 어둡게 비춘다
- arena-entrance/wall.jpg: 통로의 벽. 자르지 않는다

구석의 별 표시는 지운다. 투명한 자리의 별은 물건 밖이라 그대로 버려지고, 벽 그림의 별은 거치대 그림에서 별의 짙기를 읽어
덧칠하기 전의 색으로 되돌린다(네 장의 별은 크기와 자리가 같다). 색은 바꾸지 않는다. 어둡기는 게임에서 정한다(config/receptionLook.ts).
자르는 자리는 이 네 장에서 잰 값이라, 그림을 다시 뽑으면 다시 재야 한다. Pillow와 numpy만 쓴다.
"""

import os
import sys

import numpy as np
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'assets')
# 게임의 1m가 그림의 몇 px인지(src/art/propPictures.ts의 PICTURE_PX_PER_M)
PX_PER_M = 200
# 별의 크기와, 그림의 오른쪽과 아래 끝에서 떨어진 거리(원본 px)
STAR, STAR_MARGIN = 96, 64

# 거치대: 두 갈고리 사이(원본 613px)가 게임의 0.5m가 되게 줄인다(src/sim/weapons.ts의 RACK.gap)
RACK_PX_PER_M = 613 / 0.5
# 갈고리 둘이 있는 네모(원본 px). 가로대의 쇠판 아래 끝(417)에서 자른다
RACK_HOOKS = [(652, 417, 792, 668), (1256, 417, 1396, 668)]
# 벽걸이: 나무 판의 폭(원본 1741px)이 0.62m가 되게 줄이고, 쇠판 아래 끝에서 자른다
HANGER_PX_PER_M = 1741 / 0.62
HANGER_HOOK_TOP = 1052
# 사슬: 벽걸이 갈고리의 고리에서 되풀이할 네모(원본 px)와, 이음매를 섞는 길이. 고리의 폭(190px)이 0.1m가 되게 줄인다
CHAIN_BOX, CHAIN_BLEND, CHAIN_PX_PER_M, CHAIN_LINKS = (926, 1066, 1121, 1276), 14, 190 / 0.1, 24
# 옆에서 본 고리의 아래 끝(왼쪽, 오른쪽, 아래, 원본 px)
CHAIN_END = (994, 1053, 1155)
# 등: 통로 벽에서 가운데 등의 둘레를 딴 각형(원본 px). 갓의 폭(86px)이 0.42m가 되게 줄인다
LAMP = [(1216, 240), (1225, 240), (1226, 255), (1229, 260), (1237, 278), (1249, 284), (1257, 293), (1263, 304), (1261, 308), (1252, 311), (1238, 314), (1221, 316),
        (1204, 315), (1189, 311), (1179, 308), (1177, 304), (1182, 295), (1190, 285), (1204, 279), (1207, 268), (1212, 257), (1215, 254)]
LAMP_PX_PER_M = 86 / 0.42
# 문: 가장 위 보강대의 윗발에서 가장 아래 보강대의 아랫발까지가 4.2m다(src/rooms/giSection.ts의 DOOR)
GATE_BOX = (60, 443, 644, 5197)
GATE_HEIGHT = 4.2
# 문에서 지우는 자리. 보강대 바깥에 남은 철판이고, 양옆의 쇠발과 삼각 받침은 남긴다
GATE_ERASE = [
    [(196, 430), (250, 494), (250, 514), (452, 514), (452, 494), (506, 430)],
    [(250, 5123), (452, 5123), (452, 5139), (510, 5210), (192, 5210), (250, 5139)],
]

# 결투장 옆문: 통로 벽의 밝은 문에서 쇠 문틀의 오른쪽 반만 쓴다(왼쪽 반은 붉은 등에 물들었다). 원본 px로 둥근 부분의 중심,
# 문틀의 바깥과 안쪽 반지름, 아래 끝이고, 곧은 부분에서 리벳 셋만큼(DOORWAY_CUT의 두 줄 사이)을 들어내 높이를 줄인다
DOORWAY_CENTER, DOORWAY_OUTER, DOORWAY_INNER, DOORWAY_FOOT = (1932.5, 464), 211, 171, 1033
DOORWAY_CUT, DOORWAY_BLEND = (700, 891), 26
# 문틀의 폭이 1.1m가 되게 줄인다. 둘레에는 벽에 드리우는 그늘(원본 px)을 두른다
DOORWAY_PX_PER_M, DOORWAY_SHADE = 422 / 1.1, 26
# 문 안으로 비치는 통로: 통로 벽의 가운데 등이 오는 x, 문 위 끝에 오는 y(원본 px), 줄이는 배율, 어둡기
DOORWAY_VIEW, DOORWAY_VIEW_SCALE, DOORWAY_VIEW_LIGHT = (1220, 236), 0.62, 0.62


def load(path):
    return np.array(Image.open(path).convert('RGBA'))


def star_corner(rgba):
    h, w = rgba.shape[:2]
    return h - STAR_MARGIN - STAR, w - STAR_MARGIN - STAR


def main_piece(rgba):
    """불투명한 픽셀의 테두리 상자(별은 뺀다)."""
    solid = rgba[:, :, 3] > 8
    y, x = star_corner(rgba)
    # 별의 픽셀만 뺀다. 물건이 별의 네모에 걸쳐도 불투명한 곳은 남는다
    corner = rgba[y - 8:y + STAR + 8, x - 8:x + STAR + 8]
    solid[y - 8:y + STAR + 8, x - 8:x + STAR + 8] &= ~((corner[:, :, 3] <= 130) & (corner[:, :, :3].min(axis=2) >= 245))
    ys, xs = np.nonzero(solid)
    out = rgba.copy()
    out[~solid] = 0
    return out, (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)


def save(rgba, box, px_per_m, name):
    """상자로 잘라 1m가 PX_PER_M이 되게 줄여 저장한다. 투명한 자리의 색이 가장자리로 번지지 않게 알파를 곱해 줄인다."""
    crop = rgba[box[1]:box[3], box[0]:box[2]].astype(np.float32) / 255
    crop[:, :, :3] *= crop[:, :, 3:4]
    h, w = crop.shape[:2]
    size = (max(1, round(w * PX_PER_M / px_per_m)), max(1, round(h * PX_PER_M / px_per_m)))
    planes = [np.array(Image.fromarray(crop[:, :, i]).resize(size, Image.LANCZOS)) for i in range(4)]
    alpha = np.clip(planes[3], 0, 1)
    rgb = np.stack([np.where(alpha > 1e-3, np.clip(p / np.maximum(alpha, 1e-3), 0, 1), 0) for p in planes[:3]], axis=2)
    out = np.round(np.dstack([rgb, alpha]) * 255).astype(np.uint8)
    path = os.path.join(OUT, name)
    Image.fromarray(out).save(path, optimize=True)
    print(f'{name}: 원본 {box} -> {size[0]}x{size[1]}px ({size[0] / PX_PER_M:.3f} x {size[1] / PX_PER_M:.3f}m), {os.path.getsize(path) // 1024}KB')


def chain(hanger):
    """고리 하나를 되풀이한 사슬. 한 마디마다 좌우를 뒤집어 같은 그림이 되풀이되는 것을 덜 보이게 한다."""
    x0, y0, x1, y1 = CHAIN_BOX
    link = hanger[y0:y1, x0:x1].astype(np.float32)
    # 위 끝과 아래 끝이 이어지게, 아래 끝의 몇 줄을 위 끝 바로 앞의 줄과 섞는다
    before = hanger[y0 - CHAIN_BLEND:y0, x0:x1].astype(np.float32)
    k = np.linspace(0, 1, CHAIN_BLEND)[:, None, None]
    link[-CHAIN_BLEND:] = link[-CHAIN_BLEND:] * (1 - k) + before * k
    links = [link if i % 2 == 0 else link[:, ::-1] for i in range(CHAIN_LINKS)]
    # 맨 아래는 옆에서 본 고리의 둥근 끝으로 마무리한다. 위로 한 장을 더 이으면 이 끝이 아래 장의 같은 고리와 겹친다
    cx0, cx1, cy1 = CHAIN_END
    end = np.zeros((cy1 - y0, x1 - x0, 4), np.float32)
    end[:, cx0 - x0:cx1 - x0] = hanger[y0:cy1, cx0:cx1]
    return np.vstack([*links, end]).round().astype(np.uint8)


def lamp(wall):
    """벽에서 등을 오려 낸다. 붉은빛은 같은 밝기의 등불 색으로 바꾼다."""
    xs, ys = [p[0] for p in LAMP], [p[1] for p in LAMP]
    x0, y0, x1, y1 = min(xs) - 1, min(ys) - 1, max(xs) + 2, max(ys) + 2
    mask = Image.new('L', ((x1 - x0) * 8, (y1 - y0) * 8), 0)
    ImageDraw.Draw(mask).polygon([((x - x0 + 0.5) * 8, (y - y0 + 0.5) * 8) for x, y in LAMP], fill=255)
    alpha = np.array(mask.resize((x1 - x0, y1 - y0), Image.BOX))
    rgb = wall[y0:y1, x0:x1, :3].astype(np.float32)
    light = rgb.max(axis=2, keepdims=True)
    # 전구의 흰빛은 남기고, 붉은 만큼 등불 색으로 옮긴다
    red = np.clip((light - rgb[:, :, 1:2]) / np.maximum(light, 1), 0, 1)
    warm = np.concatenate([light, light * (1 - red * 0.42), light * (1 - red * 0.8)], axis=2)
    return np.dstack([np.round(warm).astype(np.uint8), alpha])


def doorway(wall):
    """결투장 옆문. 쇠 문틀의 오른쪽 반을 좌우로 뒤집어 잇고, 안쪽에 통로를 비춘다."""
    (cx, cy), outer, inner = DOORWAY_CENTER, DOORWAY_OUTER, DOORWAY_INNER
    cut = DOORWAY_CUT[1] - DOORWAY_CUT[0]
    pad = DOORWAY_SHADE
    top = cy - outer - pad
    height, half = DOORWAY_FOOT - cut - top, outer + pad
    rows, cols = np.mgrid[0:height, 0:2 * half].astype(np.float32)
    dx, y = np.abs(cols + 0.5 - half), rows + top + 0.5
    rgb = wall[:, :, :3].astype(np.float32)

    def sample(ys, xs):
        ys, xs = np.clip(ys, 0, rgb.shape[0] - 1.001), np.clip(xs, 0, rgb.shape[1] - 1.001)
        y0, x0 = ys.astype(int), xs.astype(int)
        fy, fx = (ys - y0)[:, :, None], (xs - x0)[:, :, None]
        return (rgb[y0, x0] * (1 - fx) + rgb[y0, x0 + 1] * fx) * (1 - fy) + (rgb[y0 + 1, x0] * (1 - fx) + rgb[y0 + 1, x0 + 1] * fx) * fy

    # 들어낸 줄의 아래쪽은 문에서 쏟아진 빛을 받아 밝다. 이음매 위아래 문틀의 평균 색이 같아지게 눌러 잇는다
    x0, x1 = int(cx + inner + 8), int(cx + outer - 8)
    above, below = rgb[DOORWAY_CUT[0] - 34:DOORWAY_CUT[0], x0:x1], rgb[DOORWAY_CUT[1]:DOORWAY_CUT[1] + 34, x0:x1]
    gain = above.mean(axis=(0, 1)) / below.mean(axis=(0, 1))
    lower = np.clip((y - DOORWAY_CUT[0]) / DOORWAY_BLEND + 0.5, 0, 1)[:, :, None]
    frame = sample(y - 0.5, cx + dx - 0.5) * (1 - lower) + sample(y + cut - 0.5, cx + dx - 0.5) * gain * lower
    # 문틀의 가운데 줄에서 잰 거리. 둥근 부분은 중심에서, 곧은 부분은 옆으로 잰다
    reach = np.where(y < cy, np.hypot(dx, y - cy), dx)
    # 안쪽: 통로의 벽을 작게 비추고, 위와 옆의 가장자리로 갈수록 어둡게 누른다
    vx, vy = DOORWAY_VIEW
    inside = sample(vy + (y - (cy - inner)) / DOORWAY_VIEW_SCALE, vx + (cols + 0.5 - half) / DOORWAY_VIEW_SCALE)
    deep = 1 - 0.85 * np.exp(-np.clip(inner - reach, 0, None) / 34)
    # 붉은빛은 옆의 붉은 창과 견줄 만큼 살린다
    red = np.clip((inside[:, :, 0] - inside[:, :, 1:].max(axis=2)) / np.maximum(inside[:, :, 0], 1), 0, 1)
    inside[:, :, 0] *= 1 + 1.1 * red
    inside = inside * (DOORWAY_VIEW_LIGHT * deep)[:, :, None]
    band = np.clip(reach - inner + 0.5, 0, 1)[:, :, None]
    color = inside * (1 - band) + frame * band
    # 바깥: 벽에 드리운 그늘
    out = np.clip(reach - outer + 0.5, 0, 1)
    color = color * (1 - out)[:, :, None]
    alpha = np.where(out > 0, (1 - out) + out * 0.6 * np.clip(1 - (reach - outer) / pad, 0, 1) ** 1.6, 1)
    return np.round(np.dstack([np.clip(color, 0, 255), alpha * 255])).astype(np.uint8)


def erase(rgba, polygons):
    """여러 각형의 자리를 지운다. 가장자리는 4배로 그려 줄여 매끈하게 한다."""
    h, w = rgba.shape[:2]
    for points in polygons:
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        x0, y0, x1, y1 = max(0, min(xs)), max(0, min(ys)), min(w, max(xs) + 1), min(h, max(ys) + 1)
        mask = Image.new('L', ((x1 - x0) * 4, (y1 - y0) * 4), 0)
        ImageDraw.Draw(mask).polygon([((x - x0) * 4, (y - y0) * 4) for x, y in points], fill=255)
        keep = 1 - np.array(mask.resize((x1 - x0, y1 - y0), Image.BOX)).astype(np.float32) / 255
        part = rgba[y0:y1, x0:x1, 3]
        part[:] = np.round(part * keep).astype(np.uint8)


def clean_wall(wall, star):
    """불투명한 그림 위의 별을 지운다. star는 별의 짙기(0~1)다. 덧칠은 out = 흰색 x star + 원래 색 x (1 - star)다."""
    y, x = star_corner(wall)
    part = wall[y:y + STAR, x:x + STAR, :3].astype(np.float32)
    part = (part - 255 * star[:, :, None]) / (1 - star[:, :, None])
    wall[y:y + STAR, x:x + STAR, :3] = np.clip(np.round(part), 0, 255).astype(np.uint8)


def main():
    if len(sys.argv) != 5:
        print(__doc__)
        return 1
    rack, hanger, gate, wall = (load(path) for path in sys.argv[1:])
    y, x = star_corner(rack)
    star = rack[y:y + STAR, x:x + STAR, 3].astype(np.float32) / 255

    body, box = main_piece(rack)
    hook_box = RACK_HOOKS[0]
    hook = np.zeros_like(body)
    hook[hook_box[1]:hook_box[3], hook_box[0]:hook_box[2]] = body[hook_box[1]:hook_box[3], hook_box[0]:hook_box[2]]
    for x0, y0, x1, y1 in RACK_HOOKS:
        body[y0:y1, x0:x1] = 0
    save(body, box, RACK_PX_PER_M, 'props/weapon-rack.png')
    _, tight = main_piece(hook)
    save(hook, tight, RACK_PX_PER_M, 'props/weapon-hook.png')

    body, _ = main_piece(hanger)
    links = chain(body)
    save(links, (0, 0, links.shape[1], links.shape[0]), CHAIN_PX_PER_M, 'props/chain.png')
    body[HANGER_HOOK_TOP:] = 0
    body, box = main_piece(body)
    save(body, box, HANGER_PX_PER_M, 'props/weapon-hanger.png')

    body = gate.copy()
    erase(body, GATE_ERASE)
    save(body, GATE_BOX, (GATE_BOX[3] - GATE_BOX[1]) / GATE_HEIGHT, 'props/arena-gate.png')

    clean_wall(wall, star)
    shade = lamp(wall)
    save(shade, (0, 0, shade.shape[1], shade.shape[0]), LAMP_PX_PER_M, 'props/hall-lamp.png')
    door = doorway(wall)
    save(door, (0, 0, door.shape[1], door.shape[0]), DOORWAY_PX_PER_M, 'props/arena-doorway.png')
    path = os.path.join(OUT, 'arena-entrance', 'wall.jpg')
    Image.fromarray(wall[:, :, :3]).save(path, quality=87, subsampling=0, optimize=True)
    print(f'arena-entrance/wall.jpg: {wall.shape[1]}x{wall.shape[0]}px, {os.path.getsize(path) // 1024}KB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
