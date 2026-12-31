# 画事件类别的棋子：每类一个立体小雕像，站在六角木座上（SVG，256×256，透明底）。
# 用法：python3 -I pipeline/draw_models.py 输出目录
# 棋子底座的接地点在 y≈236，board.js 的 anchorY 跟它一致。红色 #c0392b 只给街垒上的旗子。
import math, os, sys
OUT = sys.argv[1] if len(sys.argv) > 1 else 'art'
INK = '#1b1f27'
DX, DY = 18, -10          # 立体感：侧面、顶面往右上偏的量

def sh(c, f):             # 同色调深浅
    r, g, b = (int(c[i:i + 2], 16) for i in (1, 3, 5))
    return '#%02x%02x%02x' % tuple(max(0, min(255, round(v * f))) for v in (r, g, b))

def P(pts, fill, w=6):
    return f'<polygon points="{" ".join(f"{x:.0f},{y:.0f}" for x, y in pts)}" fill="{fill}" stroke="{INK}" stroke-width="{w}"/>'

def box(x, y, w, h, c, dx=DX, dy=DY, sw=6):   # 正面 + 顶面 + 右侧面
    return (P([(x, y), (x + dx, y + dy), (x + w + dx, y + dy), (x + w, y)], sh(c, 1.15), sw) +
            P([(x + w, y), (x + w + dx, y + dy), (x + w + dx, y + h + dy), (x + w, y + h)], sh(c, .72), sw) +
            P([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], c, sw))

def gable(x0, x1, y, top, c):                   # 正面三角山墙 + 斜屋面
    m = (x0 + x1) / 2
    return P([(m, top), (m + DX, top + DY), (x1 + DX, y + DY), (x1, y)], sh(c, .8)) + P([(x0, y), (m, top), (x1, y)], sh(c, 1.05))

def base():                                     # 六角木座 + 投影
    rx, ry, cx, cy, hgt, W = 74, 24, 128, 214, 14, '#b89a6a'
    pts = [(cx + rx * math.cos(math.pi / 3 * i), cy + ry * math.sin(math.pi / 3 * i)) for i in range(6)]
    down = lambda p: (p[0], p[1] + hgt)
    side = ''.join(P([pts[i], pts[i + 1], down(pts[i + 1]), down(pts[i])], sh(W, f)) for i, f in ((0, .7), (1, .82), (2, .7)))
    # 木座包在 <g id="base"> 里：引擎按区域把它重新上色（颜色只表示区域）
    return f'<ellipse cx="{cx + 4}" cy="{cy + hgt + 8}" rx="{rx + 6}" ry="{ry}" fill="#000" opacity=".18"/><g id="base">' + side + P(pts, W) + '</g>'

def book(x, y, w, h, c):                        # 平放的合上的书：正面是书口，顶面是封面
    return (P([(x, y), (x + DX, y + DY), (x + w + DX, y + DY), (x + w, y)], c) +
            P([(x + w, y), (x + w + DX, y + DY), (x + w + DX, y + h + DY), (x + w, y + h)], sh(c, .7)) +
            P([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], '#f4ecd8') +
            f'<path d="M{x} {y + 4} H{x + w} M{x} {y + h - 4} H{x + w}" stroke="{c}" stroke-width="7"/>'
            f'<path d="M{x + 8} {y + h / 2:.0f} H{x + w - 8}" stroke="#c9bfa8" stroke-width="4"/>')

def sword(rot):                                 # 绕剑身中点转，两把剑在中间交叉
    return (f'<g transform="rotate({rot} 128 112)"><path d="M116 52 L140 52 L140 172 L128 194 L116 172 Z" fill="#e2e6ea" stroke="{INK}" stroke-width="6"/>'
            f'<path d="M128 52 L140 52 L140 172 L128 194 Z" fill="#a9b0b8" stroke="{INK}" stroke-width="6"/>'
            f'<rect x="92" y="40" width="72" height="14" rx="4" fill="#b5873a" stroke="{INK}" stroke-width="6"/>'
            f'<rect x="120" y="14" width="16" height="26" fill="#5b4a3a" stroke="{INK}" stroke-width="5"/>'
            f'<circle cx="128" cy="12" r="9" fill="#b5873a" stroke="{INK}" stroke-width="5"/></g>')

def wheel(x, y, r):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="#6b6f78" stroke="{INK}" stroke-width="6"/><circle cx="{x}" cy="{y}" r="{r * .35:.0f}" fill="#b5873a" stroke="{INK}" stroke-width="4"/>'

def stick(x, y, h):                             # 一根炸药（牛皮纸色，红色留给旗子）
    return (f'<rect x="{x}" y="{y}" width="34" height="{h}" fill="#c8a66a" stroke="{INK}" stroke-width="6"/><path d="M{x + 22} {y} V{y + h}" stroke="#a5854f" stroke-width="8"/>'
            f'<ellipse cx="{x + 17}" cy="{y}" rx="17" ry="7" fill="#e2c88f" stroke="{INK}" stroke-width="5"/>')

smoke = lambda pts: ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#d9d9d4" stroke="{INK}" stroke-width="6"/>' for x, y, r in pts)

F = {}
# rev 革命与起义：街垒上插红旗
F['rev'] = (''.join(box(*a) for a in [(52, 184, 44, 22, '#8d8478'), (98, 188, 40, 18, '#a0968a'), (140, 184, 50, 22, '#8a6a45'),
                                       (74, 162, 42, 22, '#8a6a45'), (118, 166, 40, 20, '#8d8478'), (96, 146, 36, 18, '#a0968a')]) +
            f'<rect x="124" y="30" width="9" height="124" fill="#5b4a3a" stroke="{INK}" stroke-width="5"/>'
            f'<path d="M133 34 C156 22 176 50 204 38 L204 96 C176 108 156 80 133 92 Z" fill="#c0392b" stroke="{INK}" stroke-width="6"/>')
# war 战争：两把剑在中间交叉，剑尖插进石头
F['war'] = (sword(-30) + sword(30) +
            P([(48, 206), (58, 182), (84, 172), (128, 178), (172, 170), (198, 182), (208, 206)], '#8d8478') +
            P([(84, 172), (128, 178), (172, 170), (160, 186), (96, 188)], '#a0968a'))
# law 制度、宪法、议会：柱廊
F['law'] = (box(52, 188, 156, 14, '#c9bfa8') + box(60, 174, 140, 14, '#d9d2c3') +
            ''.join(box(x, 120, 16, 54, '#efe7d6', 6, -4, 5) for x in (70, 100, 134, 164)) +
            box(60, 106, 144, 14, '#e7dcc4') + gable(60, 204, 106, 64, '#d8ccb0'))
# dip 会议与条约：架子上一张盖了印的文书，旁边墨水瓶和羽毛笔
F['dip'] = (box(110, 150, 30, 50, '#7a5a3c') + P([(52, 152), (176, 152), (196, 74), (72, 74)], '#f4e6c4') +
            P([(176, 152), (196, 74), (204, 70), (184, 148)], sh('#f4e6c4', .75)) +
            f'<path d="M84 98 H176 M80 114 H172 M76 130 H140" stroke="#8b867b" stroke-width="6"/>'
            f'<polygon points="146,124 166,124 172,150 160,142 154,154 148,142" fill="#b5873a" stroke="{INK}" stroke-width="5"/>'
            f'<circle cx="156" cy="128" r="14" fill="#b5873a" stroke="{INK}" stroke-width="6"/>' +
            box(178, 178, 26, 22, '#2f3540') +
            f'<path d="M214 70 C196 92 188 128 190 176 L198 176 C200 130 206 98 224 78 Z" fill="#efe7d6" stroke="{INK}" stroke-width="5"/>')
# soc 工业与社会：蒸汽机车
F['soc'] = (box(142, 84, 56, 96, '#5b2f2a') + f'<rect x="154" y="96" width="30" height="26" fill="#f0d58a" stroke="{INK}" stroke-width="5"/>' +
            P([(142, 84), (136, 76), (204, 76), (198 + DX, 84 + DY)], '#3a2a26') +
            box(48, 120, 96, 56, '#3d4450') + box(64, 84, 22, 36, '#2b3038', 10, -6) + P([(58, 84), (92, 84), (96, 78), (62, 78)], '#2b3038') +
            P([(30, 200), (48, 170), (48, 200)], '#8d8478') + wheel(70, 190, 16) + wheel(112, 190, 16) + wheel(172, 186, 22) +
            smoke([(80, 58, 13), (98, 38, 15)]))
# idea 思想与著作：四本合上的书摞在一起
F['idea'] = (book(48, 172, 152, 30, '#2f5c6b') + book(64, 142, 128, 30, '#7a3b4a') +
             book(54, 114, 140, 28, '#4f6b3a') + book(72, 86, 116, 28, '#8a5a2c'))
# sci 科学与技术：一捆炸药，引线带火花
F['sci'] = (stick(70, 104, 92) + stick(140, 104, 92) + stick(105, 92, 108) +
            f'<rect x="64" y="150" width="116" height="16" fill="#3d4450" stroke="{INK}" stroke-width="5"/>'
            f'<path d="M122 92 C122 60 150 62 156 40" fill="none" stroke="{INK}" stroke-width="6"/>'
            f'<polygon points="158,14 164,30 180,26 168,38 178,50 162,46 156,62 150,46 136,48 146,36 138,24 152,30" fill="#f2b33d" stroke="{INK}" stroke-width="4"/>')
# rel 宗教与教会：十字架
F['rel'] = (box(114, 28, 28, 170, '#8a6a45') + box(66, 72, 124, 26, '#8a6a45') +
            P([(94, 206), (100, 190), (156, 190), (162, 206)], '#8d8478'))

# problem 问题：一块石碑，正面刻一个大问号（问题不是事件，放在问题道上）
QM = 'M104 124 C102 96 154 94 154 122 C154 142 128 142 128 164'
F['problem'] = (box(70, 82, 104, 118, '#8d8478') +
                f'<path d="{QM}" fill="none" stroke="{INK}" stroke-width="30"/><path d="{QM}" fill="none" stroke="#f4ecd8" stroke-width="16"/>'
                f'<circle cx="128" cy="184" r="11" fill="#f4ecd8" stroke="{INK}" stroke-width="6"/>')

os.makedirs(OUT, exist_ok=True)
for k, g in F.items():
    with open(f'{OUT}/{k}.svg', 'w') as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" stroke-linejoin="round" stroke-linecap="round">{base()}{g}</svg>\n')
print('画好', len(F), '个棋子 →', OUT)
