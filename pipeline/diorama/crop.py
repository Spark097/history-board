"""固定裁切 + 缩小：所有棋子用同一个裁切框（不按内容裁），底座在每张图里一样大、一样位置。

    python3 -I crop.py 渲染.png 输出.webp
"""
import sys
from PIL import Image

BOX = (110 / 1200, 0.0, 1090 / 1200, 1160 / 1200)   # 裁切框（占画布的比例）：左右、下边贴着底座留 10px，上边留给高的场景（旗杆、刀）
# 台面正中（世界原点）在裁切后图里的高度比例：相机对准 (0, 2.0, 0)，1 单位 = 1200/10.6 px，原点在画面中心下方 2.0·cos30° 单位
ANCHOR = round((600 + 2.0 * 0.866 * 1200 / 10.6) / 1160, 3)
OUT_W = 384                   # 棋子图宽（盘面上最大 76px，留足清晰度）

src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGBA')
w, h = im.size
im = im.crop((round(BOX[0] * w), round(BOX[1] * h), round(BOX[2] * w), round(BOX[3] * h)))
im = im.resize((OUT_W, round(im.height * OUT_W / im.width)), Image.LANCZOS)
im.save(dst, 'WEBP', quality=84, method=6)
