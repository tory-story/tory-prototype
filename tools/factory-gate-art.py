"""폐품공장 입구 철문의 문짝 그림을 부서지는 조각으로 나눈다(2026-12-16, view/factoryGateView.ts).

연출 담당이 준 문짝(assets/props/factory-gate-door.png)과 문틀(factory-gate.png)에서 네 장을 만든다. 원본은 고치지 않는다.
- factory-gate-leaf-left.png, factory-gate-leaf-right.png: 빗장을 걷어 낸 왼쪽과 오른쪽 문짝. 빗장이 있던 자리는 위아래의 결을 이어 메운다
- factory-gate-bar.png: 두 문짝을 가로지르던 빗장과 가운데 판
- factory-gate-lock-off.png: 문틀 오른쪽의 자물쇠 표시를 끈 것. 문틀 그림의 LOCK 자리에 덮는다

자리는 그림에서 눈으로 읽은 px이다. 바꾸면 config/factoryGateLook.ts의 자리도 함께 고친다.
쓰는 법: python -I tools/factory-gate-art.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

PROPS = Path(__file__).resolve().parent.parent / 'src' / 'assets' / 'props'
# 빗장의 네모(왼쪽, 위, 오른쪽, 아래)와 그 안에서 남길 모양
BAR = (14, 312, 176, 376)
ROD = (17, 330, 172, 359)
PLATE = [(70, 314), (76, 314), (77, 317), (112, 317), (113, 314), (119, 314), (123, 322), (136, 322), (136, 333), (124, 334),
         (124, 355), (136, 355), (136, 365), (123, 365), (119, 373), (112, 373), (111, 370), (78, 370), (77, 373), (70, 373),
         (65, 365), (53, 365), (53, 355), (65, 355), (65, 334), (53, 333), (53, 322), (65, 322)]
# 두 문짝 사이의 검은 틈
SEAM = (92, 97)
# 문틀의 자물쇠 표시
LOCK = (362, 574, 392, 642)


def main() -> None:
    door = Image.open(PROPS / 'factory-gate-door.png').convert('RGBA')
    mask = Image.new('L', (door.width * 4, door.height * 4), 0)
    draw = ImageDraw.Draw(mask)
    draw.rectangle([v * 4 for v in ROD], fill=255)
    draw.polygon([(x * 4, y * 4) for x, y in PLATE], fill=255)
    bar = door.copy()
    bar.putalpha(mask.resize(door.size, Image.LANCZOS))
    bar.crop(BAR).save(PROPS / 'factory-gate-bar.png', optimize=True)

    # 문짝의 널과 쇠틀은 세로로 곧으므로, 빗장 위와 아래의 줄을 늘여 서로 섞으면 이어진다
    pixels = np.asarray(door).astype(float).copy()
    left, top, right, bottom = BAR
    rows = bottom - top
    above = pixels[top - 8:top, left:right].mean(axis=0)
    below = pixels[bottom:bottom + 8, left:right].mean(axis=0)
    t = np.linspace(0, 1, rows)[:, None, None]
    grain = np.random.default_rng(3).normal(0, 2.5, (rows, right - left, 1))
    fill = above * (1 - t) + below * t
    fill[..., :3] += grain
    # 빗장에 눌려 있던 자리라 가운데가 조금 어둡다
    fill[..., :3] *= 1 - 0.18 * np.sin(np.pi * t)
    pixels[top:bottom, left:right] = fill
    plain = Image.fromarray(np.clip(pixels, 0, 255).astype('uint8'), 'RGBA')
    plain.crop((0, 0, SEAM[0], door.height)).save(PROPS / 'factory-gate-leaf-left.png', optimize=True)
    plain.crop((SEAM[1], 0, door.width, door.height)).save(PROPS / 'factory-gate-leaf-right.png', optimize=True)

    lock = np.asarray(Image.open(PROPS / 'factory-gate.png').convert('RGBA').crop(LOCK)).astype(float).copy()
    # 불빛은 판보다 붉은 몫이 훨씬 크다. 판의 색으로 되돌리고 글자 자리만 희미하게 남긴다
    plate = np.median(lock[4:20, 6:24, :3].reshape(-1, 3), axis=0)
    lit = np.clip((lock[..., 0] - lock[..., 2] - 14) / 40, 0, 1)[..., None]
    dead = plate + (lock[..., :3].mean(axis=2, keepdims=True) - plate.mean()) * 0.16
    lock[..., :3] = lock[..., :3] * (1 - lit) + dead * lit
    Image.fromarray(np.clip(lock, 0, 255).astype('uint8'), 'RGBA').save(PROPS / 'factory-gate-lock-off.png', optimize=True)


if __name__ == '__main__':
    main()
