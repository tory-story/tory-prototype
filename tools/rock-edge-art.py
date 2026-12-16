"""
막힌 자리를 보여 주는 바위벽 그림 둘을 만든다(2026-12-16). 세로 통로 그림(backdrops/gi-shaft.webp)의 오른쪽 바위벽을 오려 쓴다.
- props/rock-edge.png: 왼쪽을 보는 바위벽. 방 끝의 막힌 자리에 세운다
- props/rock-pillar.png: 양쪽을 보는 바위 기둥. 위가 다른 길로 막혀 천장까지 세울 수 없는 자리에 선다
둘 다 놓는 자리는 src/config/edgeProps.ts에 있다.

  python tools/rock-edge-art.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent / 'src' / 'assets'
# 오려 낼 세로 범위 둘(그림 px). 사이의 턱(560~690)은 밟힐 것처럼 보여서 뺀다
UPPER = (60, 545)
LOWER = (690, 1034)
BLEND = 34
LEFT, RIGHT = 880, 1089
# 바위벽 그림의 왼쪽 끝과 폭
CROP = (30, 185)


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def solid(rgba):
    """바위에 붙은 전선, 풀, 발판을 지운다. 가는 것은 줄였다 늘리면 사라진다. 발판은 왼쪽 끝에서 이어진 곳이라 바위 면의 자리로 지운다"""
    alpha = Image.fromarray(rgba[:, :, 3]).filter(ImageFilter.MinFilter(11)).filter(ImageFilter.MaxFilter(13)).filter(ImageFilter.GaussianBlur(0.7))
    out = rgba.copy()
    out[:, :, 3] = np.minimum(rgba[:, :, 3], np.asarray(alpha))
    return out


def face(rgba):
    """줄마다 바위 면의 x"""
    return np.array([np.argmax(row > 128) for row in rgba[:, :, 3]])


def calm(rgba, keep):
    """바위 면의 느린 굴곡을 keep배로 줄인다. 작은 모서리는 그대로 남긴다. 굴곡이 크면 세로로 곧은 충돌과 그림이 높이마다 어긋난다"""
    at = face(rgba).astype(float)
    slow = np.convolve(np.pad(at, 40, mode='edge'), np.hanning(83)[1:-1] / np.hanning(83).sum(), mode='valid')
    out = np.zeros_like(rgba)
    for y, move in enumerate(np.round((slow - np.median(slow)) * (1 - keep)).astype(int)):
        row = np.roll(rgba[y], -move, axis=0)
        if move < 0:
            row[:-move] = 0
        elif move > 0:
            row[-move:] = rgba[y, -1]
        out[y] = row
    return out


source = np.asarray(Image.open(ROOT / 'backdrops' / 'gi-shaft.webp').convert('RGBA')).copy()
# 위쪽 천장의 청록 띠는 바위가 아니다. 바위 면(눈으로 잰 자리)의 왼쪽을 비운다
for y, edge in zip(range(40, 130), np.interp(range(40, 130), [40, 60, 85, 129], [924, 934, 948, 972])):
    source[y, : int(edge), 3] = 0
rock = solid(source[:, LEFT:RIGHT])
upper, lower = rock[slice(*UPPER)].astype(float), rock[slice(*LOWER)].astype(float)
shift = int(round(np.median(face(upper)[-BLEND:]) - np.median(face(lower)[:BLEND])))
lower = np.roll(lower, shift, axis=1)
if shift > 0:
    lower[:, :shift] = 0
t = smooth(np.linspace(0, 1, BLEND))[:, None, None]
joint = upper[-BLEND:] * (1 - t) + lower[:BLEND] * t
wall = calm(np.concatenate([upper[:-BLEND], joint, lower[BLEND:]]), 0.45)
# 줄을 옮기며 생긴 톱니와, 이음매에서 반쯤 비치는 조각을 다듬는다
soft = np.asarray(Image.fromarray(wall[:, :, 3].clip(0, 255).astype('uint8')).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(1.2))).astype(float)
wall[:, :, 3] = np.clip((soft - 120) * 255 / 100, 0, 255)
# 위 끝은 검은 천장으로 스며들고, 아래 끝은 땅에 묻힌다
h = len(wall)
wall[:, :, 3] *= (smooth(np.arange(h) / 70) * smooth((h - np.arange(h)) / 12))[:, None]
edge = wall[:, CROP[0] : CROP[1]]
Image.fromarray(edge.clip(0, 255).astype('uint8')).save(ROOT / 'props' / 'rock-edge.png', optimize=True)
faces = face(edge)
print('rock-edge', edge.shape[1], 'x', h, '바위 면:', {f'{h - y}px 위': int(faces[y]) for y in (h - 30, h - 60, h - 120, h - 240, h - 400, h - 600)})

# 양쪽을 보는 기둥. 왼쪽 면은 벽의 아래쪽, 오른쪽 면은 벽의 위쪽을 뒤집은 것이라 두 면의 윤곽이 다르다
HALF, TALL, SEAM = 104, 610, 30
start = int(np.median(face(wall))) - 16
left = wall[h - 14 - TALL : h - 14, start : start + HALF].copy()
right = wall[72 : 72 + TALL, start : start + HALF][:, ::-1].copy()
ramp = smooth(np.linspace(0, 1, SEAM))[None, :, None]
pillar = np.concatenate([left[:, :-SEAM], left[:, -SEAM:] * (1 - ramp) + right[:, :SEAM] * ramp, right[:, SEAM:]], axis=1)
pillar[:, :, 3] *= smooth((TALL - np.arange(TALL)) / 10)[:, None]
Image.fromarray(pillar.clip(0, 255).astype('uint8')).save(ROOT / 'props' / 'rock-pillar.png', optimize=True)
print('rock-pillar', pillar.shape[1], 'x', TALL)
