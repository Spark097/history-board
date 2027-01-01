"""国家 × 阶段底图：按 pack.json 里每张候选图的 source（维基共享资源文件页）重新下载、压成 webp（≤ 80KB）。

用法：python3 -I pipeline/stage_images.py web/packs/c19
只收维基共享资源标为公共领域（Public domain / PDM / CC0）的图；不是的会报出来，不下载。
慢慢下（每张隔几秒），维基媒体对批量请求限流。缩略图在 thumb.wikimedia.org。
"""
import io, json, re, sys, time, html, urllib.request, urllib.parse
from PIL import Image

UA = {'User-Agent': 'image-fetch-script/1.0 (public-domain art; low volume)'}
MAX = 80 * 1024


def get(u, binary=False):
    for k in range(3):
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40).read()
            return r if binary else r.decode('utf-8', 'replace')
        except Exception as e:
            print('  重试', e, u[:80], file=sys.stderr)
            time.sleep(15 * (k + 1))
    return None


def licenses(page):
    return [html.unescape(re.sub(r'<[^>]+>', '', x)).strip()
            for x in re.findall(r'licensetpl(?:_|&#95;)short"[^>]*>(.*?)</span>', page, re.S)]


def is_pd(lics):
    low = [x.lower() for x in lics if x]
    return bool(low) and all('public domain' in x or x.startswith(('pd', 'cc0')) for x in low)


def thumb_url(page):
    og = re.search(r'og:image" content="([^"]+)"', page)
    if not og:
        return None
    t = html.unescape(og.group(1))
    m = re.match(r'https://upload\.wikimedia\.org/wikipedia/commons/([0-9a-f]/[0-9a-f]{2})/([^?]+)', t)
    return f'https://thumb.wikimedia.org/wikipedia/commons/thumb/{m.group(1)}/{m.group(2)}/960px-{m.group(2)}' if m else t


def webp(raw):
    im = Image.open(io.BytesIO(raw)).convert('RGB')
    im.thumbnail((1100, 1100))
    for size in (1100, 880, 700):
        im.thumbnail((size, size))
        for q in (70, 60, 50, 42, 35, 28):
            b = io.BytesIO()
            im.save(b, 'WEBP', quality=q, method=6)
            if b.tell() <= MAX:
                return b.getvalue()
    return b.getvalue()


def main(pack_dir):
    pack = json.load(open(f'{pack_dir}/pack.json', encoding='utf-8'))
    for st in pack.get('stages', []):
        for c in st['candidates']:
            page = get(c['source'])
            time.sleep(2)
            if not page:
                print(st['id'], '文件页打不开', c['source'])
                continue
            lic = licenses(page)
            if not is_pd(lic):
                print(st['id'], '不是公共领域，跳过', c['source'], lic)
                continue
            raw = get(thumb_url(page), True)
            time.sleep(3)
            if raw:
                open(f"{pack_dir}/{c['src']}", 'wb').write(webp(raw))
                print(st['id'], c['src'], '; '.join(lic))


if __name__ == '__main__':
    main(sys.argv[1])
