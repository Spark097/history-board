"""事件插画（等距微缩场景）批量生成，见 SPEC 第 21 节。

    python3 -I pipeline/gen_event_art.py web/packs/c19 --dry-run      # 只打印提示词和预计费用
    python3 -I pipeline/gen_event_art.py web/packs/c19                # 每件 3 张候选 → review/art/<id>_<n>.webp
    python3 -I pipeline/gen_event_art.py web/packs/c19 --pick e009=2  # 选定 → art/events/e009.webp，写进 pack.json 的 eventArt
    python3 -I pipeline/gen_event_art.py web/packs/c19 --cutout 图.png e009   # 你在别处生成的图：去白底后当候选 1

提示词在 pipeline/event_art_<包名>.json（模板固定，只换 scene）。调用 Replicate 上的
black-forest-labs/flux-dev-lora，加等距微缩场景的 LoRA；第 1、2 张只用提示词，第 3 张拿参考图图生图。
模型画不出透明底：让它画纯白底，这里从四边把白底抠掉，裁到内容，缩到 384px，存成带透明的 webp。

API key：环境变量 REPLICATE_API_TOKEN，或仓库根目录的 .env（不进 git）；都没有时发一个占位值，
由云端会话的网络密钥替换。预计费用超过 --budget（默认 5 美元）就不跑。
"""
import argparse, base64, io, json, os, sys, time, urllib.request
from collections import deque

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = 'https://api.replicate.com/v1'
N_CAND = 3
OUT_PX = 384


def token():
    t = os.environ.get('REPLICATE_API_TOKEN')
    env = os.path.join(ROOT, '.env')
    if not t and os.path.exists(env):
        for line in open(env, encoding='utf-8'):
            k, _, v = line.strip().partition('=')
            if k == 'REPLICATE_API_TOKEN': t = v.strip().strip('"\'')
    return t or 'r8_placeholder_replaced_by_network_secret'


def call(url, body=None):
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None, method='POST' if body is not None else 'GET',
                                 headers={'Authorization': 'Bearer ' + token(), 'Content-Type': 'application/json', 'Prefer': 'wait=60', 'User-Agent': 'event-art-script/1.0'})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)


def data_uri(path):
    im = Image.open(os.path.join(ROOT, path)).convert('RGB')
    im.thumbnail((768, 768))
    b = io.BytesIO(); im.save(b, 'JPEG', quality=85)
    return 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()


def generate(cfg, e, seed, use_ref):
    inp = {'prompt': cfg['template'].format(scene=e['scene']), 'lora_weights': cfg['lora'], 'lora_scale': cfg['lora_scale'],
           'aspect_ratio': '1:1', 'num_outputs': 1, 'output_format': 'png', 'seed': seed, 'go_fast': False}
    if use_ref and e.get('ref'):
        inp.update(image=data_uri(e['ref']), prompt_strength=0.88)   # 0.88：只借构图和服色，画风仍由提示词定
    p = call(f"{API}/models/{cfg['model']}/predictions", {'input': inp})
    while p.get('status') not in ('succeeded', 'failed', 'canceled'):
        time.sleep(2); p = call(p['urls']['get'])
    if p['status'] != 'succeeded': raise RuntimeError(f"{e['event']}：{p.get('error')}")
    url = p['output'][0] if isinstance(p['output'], list) else p['output']
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'event-art-script/1.0'}), timeout=120) as r:
        return Image.open(io.BytesIO(r.read()))


def cutout(im, tol=22):
    """从四边漫水填充，把和白底相近、连着边的像素变透明；边缘羽化一像素。"""
    a = np.asarray(im.convert('RGB')).astype(np.int16)
    h, w, _ = a.shape
    bg = np.median(np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]]), axis=0)
    near = np.abs(a - bg).max(axis=2) <= tol
    seen = np.zeros((h, w), bool); q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if near[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= yy < h and 0 <= xx < w and near[yy, xx] and not seen[yy, xx]: seen[yy, xx] = True; q.append((yy, xx))
    alpha = np.where(seen, 0, 255).astype(np.uint8)
    edge = np.zeros_like(seen)   # 挨着背景的前景像素半透明，免得锯齿
    edge[1:-1, 1:-1] = ~seen[1:-1, 1:-1] & (seen[:-2, 1:-1] | seen[2:, 1:-1] | seen[1:-1, :-2] | seen[1:-1, 2:])
    alpha[edge] = 150
    out = Image.fromarray(np.dstack([a.astype(np.uint8), alpha]), 'RGBA')
    box = out.getbbox() or (0, 0, w, h)
    out = out.crop(box); out.thumbnail((OUT_PX, OUT_PX), Image.LANCZOS)
    return out


def save(im, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, 'WEBP', quality=82, method=6)
    return im.size


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pack'); ap.add_argument('--dry-run', action='store_true'); ap.add_argument('--only', nargs='*')
    ap.add_argument('--budget', type=float, default=5.0); ap.add_argument('--pick', nargs='*', default=[]); ap.add_argument('--cutout', nargs=2)
    a = ap.parse_args()
    pack_dir = os.path.join(ROOT, a.pack) if not os.path.isabs(a.pack) else a.pack
    pack_id = os.path.basename(os.path.normpath(pack_dir))
    review = os.path.join(ROOT, 'review', 'art')
    if a.cutout:   # 别处生成的图（如 ChatGPT）：去白底后当候选 1
        src, ev = a.cutout
        print(ev, save(cutout(Image.open(src)), os.path.join(review, f'{ev}_1.webp'))); return
    cfg = json.load(open(os.path.join(ROOT, 'pipeline', f'event_art_{pack_id}.json'), encoding='utf-8'))

    if a.pick:
        pp = os.path.join(pack_dir, 'pack.json'); pack = json.load(open(pp, encoding='utf-8'))
        arts = {x['event']: x for x in pack.get('eventArt', [])}
        for s in a.pick:
            ev, n = s.split('=')
            im = Image.open(os.path.join(review, f'{ev}_{n}.webp'))
            rel = f'art/events/{ev}.webp'; w, h = save(im, os.path.join(pack_dir, rel))
            e = next(x for x in cfg['events'] if x['event'] == ev)
            arts[ev] = {'event': ev, 'file': rel, 'w': w, 'h': h, 'model': cfg['model'], 'lora': cfg['lora'],
                        'ref': e.get('ref_source'), 'note': '示意图，不是史料', 'verified': False}
            print('选定', ev, n, w, h)
        # 只换掉 pack.json 里 eventArt 那一段，别的排版不动
        txt = open(pp, encoding='utf-8').read(); i = txt.index('"eventArt"'); j = txt.index('[', i); d = 0
        for k in range(j, len(txt)):
            d += {'[': 1, ']': -1}.get(txt[k], 0)
            if d == 0: break
        body = '[\n' + ',\n'.join('    ' + json.dumps(x, ensure_ascii=False) for x in arts.values()) + '\n  ]' if arts else '[]'
        txt = txt[:j] + body + txt[k + 1:]; json.loads(txt)
        open(pp, 'w', encoding='utf-8').write(txt)
        return

    evs = [e for e in cfg['events'] if not a.only or e['event'] in a.only]
    cost = len(evs) * N_CAND * cfg['price_usd']
    print(f'{len(evs)} 件 × {N_CAND} 张，预计 {cost:.2f} 美元（按每张 {cfg["price_usd"]} 美元估）')
    if a.dry_run:
        for e in evs: print('\n' + e['event'], cfg['template'].format(scene=e['scene']))
        return
    if cost > a.budget: sys.exit(f'超过预算 {a.budget} 美元，先问用户')
    for e in evs:
        for n in range(1, N_CAND + 1):
            out = os.path.join(review, f"{e['event']}_{n}.webp")
            if os.path.exists(out): continue   # 已经有的不重画（重画就先删掉那张）
            im = generate(cfg, e, seed=1000 + n, use_ref=(n == N_CAND))
            print(e['event'], n, save(cutout(im), out))


if __name__ == '__main__':
    main()
