# 설정 창의 창틀(src/assets/hud/settings-frame.webp)을 만든다. 연출 담당의 대화창 그림에서 테두리만 떼어 네모로 잇고 안쪽을 어둡게 칠한다.
# 대화창 그림이 바뀌면 다시 돌린다. 셋째 값은 눈으로 볼 확인 그림의 자리다.
# python tools/settings-frame.py src/assets/hud/dialogue-panel.png src/assets/hud/settings-frame.webp <확인 그림.png>
import sys
import numpy as np
from PIL import Image, ImageFilter
src, out, preview = sys.argv[1:4]
im = np.asarray(Image.open(src).convert('RGBA')).astype(float) / 255
H, W = im.shape[:2]
N = W
a = im[..., 3:4]
p = np.concatenate([im[..., :3] * a, a], 2)  # 미리 곱한 색
def blank(h, w): return np.zeros((h, w, 4))
hor = blank(N, N); hor[:H // 2] = p[:H // 2]; hor[N - (H - H // 2):] = p[H // 2:]
ver = blank(N, N)
ver[:, :H // 2] = p[:H // 2].transpose(1, 0, 2)
ver[:, N - (H - H // 2):] = p[H // 2:].transpose(1, 0, 2)
# 모서리와 위아래는 원본, 옆은 위아래 띠를 세운 것. 46~72px에서 섞는다
y = np.arange(N); d = np.minimum(y, N - 1 - y)
t = np.clip((d - 46) / 26, 0, 1)[:, None, None]
side = np.minimum(np.arange(N), N - 1 - np.arange(N))[None, :, None]
frame = np.where(side < H // 2, hor * (1 - t) + ver * t, hor)
lum = (frame[..., :3] * [.3, .59, .11]).sum(2) / np.maximum(frame[..., 3], 1e-3)
paper = (lum > 0.42) & (frame[..., 3] > 0.5)
paper[72:-72, 72:-72] = True
m = Image.fromarray((paper * 255).astype('uint8')).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.0))
m = np.asarray(m).astype(float)[..., None] / 255
# 바깥 가장자리의 밝은 점은 종이로 치지 않는다
edge = np.minimum(side[..., 0], d[:, None])
m[edge < 9] = 0
fill = np.array([13, 17, 13, 255]) / 255
fill_a = 0.95
f = np.concatenate([np.tile(fill[:3] * fill_a, (N, N, 1)), np.full((N, N, 1), fill_a)], 2)
res = frame * (1 - m) + f * m
al = np.maximum(res[..., 3:4], 1e-6)
img = Image.fromarray((np.clip(np.concatenate([res[..., :3] / al, res[..., 3:4]], 2), 0, 1) * 255).round().astype('uint8'))
img.save(out, quality=88, alpha_quality=90, method=6)
bg = Image.new('RGBA', img.size, (90, 130, 90, 255)); bg.alpha_composite(img); bg.save(preview)
