"""事件浮雕格子：离线给事件图片估深度图（Depth Anything V2 small，ONNX），和原图一起放进内容包。

网页不跑模型，只读这两张图：<id>.webp（原图，长边 384）和 <id>_d.png（深度，8 位灰度，长边 96，白 = 近）。

    python3 -I pipeline/depth_relief.py 模型.onnx web/packs/c19

要做哪几件事、用哪张图，写在 pack.json 的 reliefs 里：
    {"event": "e025", "src": "base/s_fr_3_a.webp", "medium": "油画", ...}

模型文件不进仓库（约 100 MB）：
    https://github.com/fabio-sim/Depth-Anything-ONNX/releases/download/v2.0.0/depth_anything_v2_vits.onnx
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

SIZE = 518                      # 模型输入边长
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)
IMG_LONG, DEPTH_LONG = 384, 96


def depth_of(sess, im):
    """整幅图缩到 518×518 估深度，再缩回原图比例。输出 0–1，1 = 近。"""
    x = np.asarray(im.convert('RGB').resize((SIZE, SIZE), Image.BICUBIC), np.float32) / 255
    x = ((x - MEAN) / STD).transpose(2, 0, 1)[None]
    d = sess.run(None, {sess.get_inputs()[0].name: x})[0][0]
    lo, hi = np.percentile(d, 2), np.percentile(d, 98)        # 去掉两头的极端值，免得一个亮点把整张压平
    d = np.clip((d - lo) / max(hi - lo, 1e-6), 0, 1)
    return Image.fromarray((d * 255).astype(np.uint8))


def fit(im, long):
    w, h = im.size
    k = long / max(w, h)
    return im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)


def main(model, pack_dir):
    import onnxruntime as ort
    sess = ort.InferenceSession(model, providers=['CPUExecutionProvider'])
    pack = json.load(open(os.path.join(pack_dir, 'pack.json'), encoding='utf-8'))
    out = os.path.join(pack_dir, 'relief')
    os.makedirs(out, exist_ok=True)
    for r in pack.get('reliefs', []):
        im = Image.open(os.path.join(pack_dir, r['src'])).convert('RGB')
        d = depth_of(sess, im).resize(im.size, Image.BICUBIC).filter(ImageFilter.GaussianBlur(max(im.size) / 200))
        fit(im, IMG_LONG).save(os.path.join(out, r['event'] + '.webp'), quality=82)
        fit(d, DEPTH_LONG).save(os.path.join(out, r['event'] + '_d.png'))
        print(r['event'], im.size, '→', os.path.join(out, r['event']))


if __name__ == '__main__':
    main(*sys.argv[1:3])
