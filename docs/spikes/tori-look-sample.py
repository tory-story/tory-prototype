# 코드로 그린 토리 실루엣 견본을 SVG로 만든다. 게임의 치수(1m = 100px)를 따른다.
# 사용: python -I tori_mock.py <출력 svg 경로>
import math
import sys

W, H = 960, 420
GROUND = 318
DARK = "#07110c"
FAR_LEG = "#12261c"


def bez(p0, p1, p2, p3, t):
    u = 1 - t
    return (
        u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0],
        u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1],
    )


def polyline(segs, n=22):
    pts = []
    for s in segs:
        for i in range(n):
            pts.append(bez(*s, i / n))
    pts.append(segs[-1][3])
    return pts


def frames(pts):
    """점마다 (누적 길이 비율, 법선)을 준다."""
    d = [0.0]
    for i in range(1, len(pts)):
        d.append(d[-1] + math.dist(pts[i - 1], pts[i]))
    out = []
    for i in range(len(pts)):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, len(pts) - 1)]
        tx, ty = b[0] - a[0], b[1] - a[1]
        l = math.hypot(tx, ty) or 1.0
        out.append((d[i] / d[-1], (-ty / l, tx / l)))
    return out, d[-1]


def ribbon(pts, w0, w1):
    """가운데 선을 따라 폭이 w0에서 w1로 줄어드는 띠의 윤곽."""
    fr, _ = frames(pts)
    left, right = [], []
    for (x, y), (t, (nx, ny)) in zip(pts, fr):
        hw = (w0 + (w1 - w0) * t**0.85) / 2
        left.append((x + nx * hw, y + ny * hw))
        right.append((x - nx * hw, y - ny * hw))
    ring = left + right[::-1]
    return "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in ring) + " Z"


def limb(a, b, c, foot_dx, color):
    """윗다리, 아랫다리, 발가락 셋."""
    ax, ay = a
    bx, by = b
    cx, cy = c
    s = [
        f'<path d="M{ax} {ay} L{bx} {by}" stroke="{color}" stroke-width="12" stroke-linecap="round"/>',
        f'<path d="M{bx} {by} L{cx} {cy}" stroke="{color}" stroke-width="8.5" stroke-linecap="round"/>',
    ]
    for k, (dx, dy) in enumerate(((1.0, 0.0), (0.92, -0.28), (0.8, 0.22))):
        ex, ey = cx + foot_dx * dx, min(cy + 3 + 9 * dy, GROUND)
        s.append(f'<path d="M{cx} {cy + 2} L{ex:.1f} {ey:.1f}" stroke="{color}" stroke-width="{4.2 - k * 0.5}" stroke-linecap="round"/>')
    return "\n".join(s)


def lizard():
    cx, cy = 470, 274
    body = (
        f"M{cx - 58} {cy} C{cx - 58} {cy - 10},{cx - 54} {cy - 15},{cx - 44} {cy - 16} "
        f"C{cx - 25} {cy - 21},{cx + 15} {cy - 22},{cx + 40} {cy - 18} "
        f"C{cx + 52} {cy - 16},{cx + 60} {cy - 12},{cx + 62} {cy - 4} "
        f"C{cx + 63} {cy + 6},{cx + 56} {cy + 14},{cx + 44} {cy + 16} "
        f"C{cx + 20} {cy + 21},{cx - 25} {cy + 20},{cx - 46} {cy + 13} "
        f"C{cx - 54} {cy + 10},{cx - 58} {cy + 6},{cx - 58} {cy} Z"
    )
    hx, hy = cx + 80, cy - 19
    head = (
        f"M{hx - 24} {hy - 6} C{hx - 18} {hy - 13},{hx - 11} {hy - 14},{hx - 4} {hy - 13} "
        f"C{hx + 7} {hy - 12},{hx + 18} {hy - 7},{hx + 25} {hy - 2} "
        f"C{hx + 28} {hy},{hx + 28} {hy + 4},{hx + 25} {hy + 6} "
        f"C{hx + 15} {hy + 9},{hx + 5} {hy + 11},{hx - 4} {hy + 11} "
        f"C{hx - 12} {hy + 11},{hx - 19} {hy + 11},{hx - 24} {hy + 9} Z"
    )
    neck = f'<path d="M{cx + 48} {cy - 3} L{hx - 12} {hy + 1}" stroke="{DARK}" stroke-width="25" stroke-linecap="round"/>'
    tail_pts = polyline(
        [
            ((cx - 44, cy - 2), (cx - 78, cy - 4), (cx - 108, cy + 26), (cx - 140, cy + 18)),
            ((cx - 140, cy + 18), (cx - 164, cy + 12), (cx - 170, cy - 12), (cx - 156, cy - 30)),
        ]
    )
    tail = ribbon(tail_pts, 25, 4.5)
    tip = tail_pts[-1]

    fr, _ = frames(tail_pts)
    scales = []
    for want in (0.1, 0.21, 0.32):
        i = min(range(len(fr)), key=lambda k: abs(fr[k][0] - want))
        (x, y), (t, (nx, ny)) = tail_pts[i], fr[i]
        hw = (25 + (4.5 - 25) * t**0.85) / 2
        # 등 쪽은 화면 위쪽이다
        sgn = -1 if ny > 0 else 1
        scales.append((x + sgn * nx * hw * 0.42, y + sgn * ny * hw * 0.42))

    far = "\n".join(
        [
            limb((cx - 26, cy + 4), (cx - 40, cy + 21), (cx - 54, cy + 39), 15, FAR_LEG),
            limb((cx + 46, cy + 5), (cx + 60, cy + 19), (cx + 68, cy + 39), 15, FAR_LEG),
        ]
    )
    near = "\n".join(
        [
            limb((cx - 38, cy + 6), (cx - 20, cy + 23), (cx - 34, cy + 40), 16, DARK),
            limb((cx + 34, cy + 8), (cx + 24, cy + 25), (cx + 38, cy + 40), 16, DARK),
        ]
    )
    sil = (
        f'<path d="{tail}"/>\n<circle cx="{tip[0]:.1f}" cy="{tip[1]:.1f}" r="2.3"/>\n'
        f'<path d="{body}"/>\n{neck}\n<path d="{head}"/>'
    )
    glow = "\n".join(
        f'<circle cx="{x:.1f}" cy="{y:.1f}" r="7" fill="#35d9e8" opacity="0.55" filter="url(#soft)"/>'
        f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="3.4" ry="2.4" fill="#c9fbff"/>'
        for x, y in scales
    )
    eye = (
        f'<circle cx="{hx + 3}" cy="{hy - 5}" r="6" fill="#e8ffc4" opacity="0.5" filter="url(#soft)"/>'
        f'<ellipse cx="{hx + 3}" cy="{hy - 5}" rx="3.1" ry="2.7" fill="#f4ffd9"/>'
        f'<ellipse cx="{hx + 3.8}" cy="{hy - 5}" rx="1" ry="2.3" fill="{DARK}"/>'
    )
    return f"""
<ellipse cx="{cx - 20}" cy="{GROUND + 3}" rx="150" ry="7" fill="#000" opacity="0.35" filter="url(#soft)"/>
<g fill="none">{far}</g>
<g fill="#7fbf88" opacity="0.6" transform="translate(0 -1.6)">{sil.replace(DARK, '#7fbf88')}</g>
<g fill="{DARK}">{sil}</g>
<g fill="none">{near}</g>
{glow}
{eye}
"""


def house(x, base, w, h, lean, color, lit=()):
    """기울어진 집 실루엣과 불 켜진 창."""
    top = base - h
    pts = [
        (x, base), (x + lean, top + 14), (x + lean - 6, top + 10), (x + lean + w * 0.5, top - 16),
        (x + lean + w + 8, top + 8), (x + lean + w, top + 14), (x + w, base),
    ]
    s = f'<path d="M{" L".join(f"{a:.0f} {b:.0f}" for a, b in pts)} Z" fill="{color}"/>'
    s += f'<rect x="{x + lean + w * 0.68:.0f}" y="{top - 30:.0f}" width="9" height="30" fill="{color}"/>'
    for fx, fy in lit:
        wx, wy = x + lean * (1 - fy) + w * fx, top + 14 + (h - 14) * fy
        s += f'<rect x="{wx - 9:.0f}" y="{wy - 9:.0f}" width="18" height="18" fill="#ffb14a" opacity="0.5" filter="url(#soft)"/>'
        s += f'<rect x="{wx - 4:.0f}" y="{wy - 5:.0f}" width="8" height="10" fill="#ffd27a"/>'
    return s


def scene():
    far = "".join(
        f'<rect x="{x}" y="{y}" width="{w}" height="{GROUND - y}" fill="#86b383" opacity="{o}"/>'
        for x, y, w, o in ((40, 150, 70, 0.5), (130, 110, 46, 0.45), (640, 96, 60, 0.4), (720, 140, 92, 0.5), (860, 120, 50, 0.45), (300, 170, 40, 0.35))
    )
    mid = (
        house(18, GROUND, 150, 150, 14, "#2a5540", ((0.3, 0.45),))
        + house(704, GROUND, 170, 176, -16, "#2a5540", ((0.62, 0.35), (0.3, 0.7)))
        + house(868, GROUND, 120, 120, 10, "#234a38")
    )
    posts = "".join(
        f'<rect x="{x}" y="{GROUND - h}" width="{w}" height="{h + 6}" fill="{DARK}" transform="rotate({r} {x} {GROUND})"/>'
        for x, h, w, r in ((150, 62, 12, -9), (176, 48, 10, 7), (212, 70, 13, -3), (250, 40, 10, 12), (628, 56, 12, 8), (662, 72, 13, -6), (690, 44, 10, 4))
    )
    rails = (
        f'<path d="M146 {GROUND - 34} L262 {GROUND - 22}" stroke="{DARK}" stroke-width="6"/>'
        f'<path d="M624 {GROUND - 30} L700 {GROUND - 40}" stroke="{DARK}" stroke-width="6"/>'
    )
    ground = f'<path d="M0 {GROUND} L140 {GROUND - 2} L300 {GROUND + 1} L470 {GROUND} L640 {GROUND - 1} L800 {GROUND + 1} L{W} {GROUND - 2} L{W} {H} L0 {H} Z" fill="{DARK}"/>'
    lamp = (
        f'<path d="M318 0 L318 92" stroke="{DARK}" stroke-width="3"/>'
        f'<path d="M304 106 L310 92 L326 92 L332 106 Z" fill="{DARK}"/>'
        '<circle cx="318" cy="112" r="26" fill="#ffab3d" opacity="0.5" filter="url(#soft)"/>'
        '<ellipse cx="318" cy="108" rx="9" ry="4" fill="#ffe1a0"/>'
    )
    cables = f'<path d="M0 40 Q200 96 318 30 T700 60 T{W} 20" stroke="{DARK}" stroke-width="2.5" fill="none"/>'
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
<defs>
<radialGradient id="sky" cx="0.52" cy="0.62" r="0.75">
<stop offset="0" stop-color="#e9f4bd"/><stop offset="0.32" stop-color="#a9cf8f"/>
<stop offset="0.68" stop-color="#4d7d5c"/><stop offset="1" stop-color="#16302a"/>
</radialGradient>
<linearGradient id="fog" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#eaf6c8" stop-opacity="0"/><stop offset="1" stop-color="#eaf6c8" stop-opacity="0.38"/>
</linearGradient>
<filter id="soft" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="5"/></filter>
</defs>
<rect width="{W}" height="{H}" fill="url(#sky)"/>
{far}
<rect x="0" y="{GROUND - 130}" width="{W}" height="130" fill="url(#fog)"/>
{mid}
<rect x="0" y="{GROUND - 60}" width="{W}" height="60" fill="url(#fog)"/>
{cables}
{lamp}
{posts}
{rails}
{ground}
{lizard()}
</svg>
"""


with open(sys.argv[1], "w", encoding="utf-8") as f:
    f.write(scene())
print("ok")
