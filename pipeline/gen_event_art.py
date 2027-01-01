"""把选定的事件立体棋子接进盘面，见 SPEC 第 21 节。

    python3 -I pipeline/gen_event_art.py web/packs/c19 --pick e009 e025     # review/art/<id>_1.webp → art/events/<id>.webp，写进 pack.json 的 eventArt
    python3 -I pipeline/gen_event_art.py web/packs/c19 --drop e009          # 从盘面撤下

棋子本身由 pipeline/diorama/ 用代码搭建、渲染（cd pipeline/diorama && npm i && node render.mjs），
渲染结果先放 review/art/ 给用户看，用户选定后才用这个脚本上线。
"""
import argparse, json, os, re, shutil
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def crop_anchor():
    """台面正中在棋子图里的高度比例（pipeline/diorama/crop.py 里的 ANCHOR）。"""
    src = open(os.path.join(ROOT, 'pipeline', 'diorama', 'crop.py'), encoding='utf-8').read()
    m = re.search(r'^ANCHOR = (.+)$', src, re.M)
    return round(eval(m.group(1), {'round': round}), 3)


def write_event_art(pp, arts):
    """只换掉 pack.json 里 eventArt 那一段，别的排版不动。"""
    txt = open(pp, encoding='utf-8').read(); i = txt.index('"eventArt"'); j = txt.index('[', i); d = 0
    for k in range(j, len(txt)):
        d += {'[': 1, ']': -1}.get(txt[k], 0)
        if d == 0: break
    body = '[\n' + ',\n'.join('    ' + json.dumps(x, ensure_ascii=False) for x in arts) + '\n  ]' if arts else '[]'
    txt = txt[:j] + body + txt[k + 1:]; json.loads(txt)
    open(pp, 'w', encoding='utf-8').write(txt)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pack'); ap.add_argument('--pick', nargs='*', default=[]); ap.add_argument('--drop', nargs='*', default=[])
    a = ap.parse_args()
    pack_dir = os.path.join(ROOT, a.pack) if not os.path.isabs(a.pack) else a.pack
    pack_id = os.path.basename(os.path.normpath(pack_dir))
    cfg = json.load(open(os.path.join(ROOT, 'pipeline', f'event_art_{pack_id}.json'), encoding='utf-8'))
    pp = os.path.join(pack_dir, 'pack.json'); pack = json.load(open(pp, encoding='utf-8'))
    arts = {x['event']: x for x in pack.get('eventArt', [])}
    anchor = crop_anchor()
    for ev in a.pick:
        src = os.path.join(ROOT, 'review', 'art', f'{ev}_1.webp')
        rel = f'art/events/{ev}.webp'; dst = os.path.join(pack_dir, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copyfile(src, dst)
        w, h = Image.open(dst).size
        e = next((x for x in cfg['events'] if x['event'] == ev), {})
        arts[ev] = {'event': ev, 'file': rel, 'w': w, 'h': h, 'anchor': anchor, 'scene': f'pipeline/diorama/scenes/{ev}.js',
                    'ref': e.get('ref_source'), 'note': '示意图，不是史料', 'verified': False}
        print('上盘', ev, w, h)
    for ev in a.drop:
        arts.pop(ev, None)
        f = os.path.join(pack_dir, 'art', 'events', f'{ev}.webp')
        if os.path.exists(f): os.remove(f)
        print('撤下', ev)
    write_event_art(pp, list(arts.values()))


if __name__ == '__main__':
    main()
