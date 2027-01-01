"""生成 REVIEW.md：等用户打勾的解读性选择（阶段划分、每格用哪张图、哪些事件算关键事件）。

用法：python3 -I pipeline/review.py web/packs/c19 > REVIEW.md
内容全部来自 pack.json 和 events.json，要改就改数据再跑。
"""
import json
import os, sys, urllib.parse



def main(d):
    pack = json.load(open(f'{d}/pack.json', encoding='utf-8'))
    data = json.load(open(f'{d}/events.json', encoding='utf-8'))
    regions = {r['id']: r for r in pack['regions']}
    out = ['# REVIEW：等你打勾的选择', '',
           '> GOALS.md 说：解读性的选择（选哪些问题、阶段怎么划分、用哪张图）列在这里，由你打勾。改好后告诉我，我照着改数据。', '',
           '## 一、国家阶段底图', '',
           '每个"国家 × 阶段"格子铺一张图。先看阶段划分对不对，再在候选图里勾一张（盘上现在用的标了"在用"）。',
           '挑图的标准：优先选场景、不选单人肖像；主体一眼认得出；画的事落在本阶段里。图按极坐标整幅贴进扇形格子（只按格子比例轻裁），上边始终朝屏幕上方。"画的事"是画面里那件事的年份，"成画"是画或照片本身的年代。',
           '图全部来自维基共享资源，只收标为公共领域的；"依据"是维基共享资源页面上的标注，作者卒年没有逐张核对。', '']
    cur = None
    for st in pack.get('stages', []):
        if st['region'] != cur:
            cur = st['region']
            out += [f"### {regions[cur]['name']}", '']
        out += [f"**{st['from']}–{st['to']}　{st['name']}**　- [ ] 阶段划分同意", '']
        if st.get('note'):
            out += [st['note'], '']
        for k, c in enumerate(st['candidates']):
            use = ('（在用）' if k == st.get('image', 0) else '') + ('（单人像，不优先）' if c.get('portrait') else '')
            out += [f"- [ ] **{'ABCD'[k]}**{use}　{c['title']}",
                    f"  <br>画的是：{c.get('desc', '')}",
                    f"  <br>画的事：{c.get('depicts', '')} 年；成画：{c.get('made', '')}",
                    f"  <br><img src=\"web/packs/c19/{c['src']}\" height=\"150\">",
                    f"  <br>来源：[{c['file']}]({c['source']})",
                    f"  <br>依据：{c.get('basis') or c.get('license')}", '']
    # 关键事件
    evs = {e['id']: e for e in data['events']}
    key = [e for e in data['events'] if e.get('level') == 0]
    out += ['## 二、关键事件（全景画成圆章）', '',
            'GOALS 说全景只突出关键事件（level 0）。我先按一条规则挑：**引出某个问题的事件，加上问题的结局事件**。其余事件全景是小圆点，放大后才是模型。',
            '不同意的勾掉，或者告诉我要加哪件。', '']
    for e in sorted(key, key=lambda e: (e['region'], e['year'])):
        out.append(f"- [x] {e['year']}　{regions[e['region']]['short']}　{e['title']}")
    out.append('')
    # 事件插画（等距微缩场景）：提示词、参考图、候选图
    ap = os.path.join(os.path.dirname(os.path.abspath(__file__)), f"event_art_{pack['id']}.json")
    if os.path.exists(ap):
        cfg = json.load(open(ap, encoding='utf-8'))
        picked = {a['event'] for a in pack.get('eventArt', [])}
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        out += ['## 三、事件插画（等距微缩场景，试做 %d 件）' % len(cfg['events']), '',
                '插画是**示意图，不是史料**：服装、旗帜、建筑可能画错，卡片里的文字仍以史料为准。',
                f"生成：Replicate 上的 `{cfg['model']}`，加 LoRA `{cfg['lora']}`（触发词 \"Isometric 3D\"）；"
                f"每件 3 张候选，第 1、2 张只用提示词，第 3 张拿参考图图生图。预计每张 {cfg['price_usd']} 美元。",
                '选定：`python3 -I pipeline/gen_event_art.py web/packs/c19 --pick e009=2`。'
                '你在 ChatGPT 里自己生成的图：`--cutout 图.png e009` 去白底后当候选 1。', '',
                '许可摘要（未必还成立，公开前再看一遍原文）：',
                '- 基础模型 FLUX.1 [dev]：本身是非商用许可；通过 Replicate 调用时，该页面标明可商用（Replicate 与 BFL 有授权）。',
                '- LoRA strangerzonehf/Flux-Isometric-3D-LoRA：CreativeML OpenRAIL-M，允许使用和分发生成图，但不得用于许可里列出的有害用途。',
                '- 参考图都是维基共享资源上的公有领域图。', '',
                '提示词模板（只换 `{scene}`）：', '', '```', cfg['template'], '```', '']
        for e in cfg['events']:
            ev = evs.get(e['event'], {})
            out += [f"### {'☑' if e['event'] in picked else '☐'} {ev.get('year', '')}　{ev.get('title', e['event'])}", '',
                    f"scene：{e['scene']}", '', f"参考图：{e['ref_title']}　{e['ref_source']}", '']
            cands = [n for n in range(1, 4) if os.path.exists(os.path.join(root, 'review', 'art', f"{e['event']}_{n}.webp"))]
            out += [' '.join(f'<img src="review/art/{e["event"]}_{n}.webp" width="30%" alt="候选 {n}">' for n in cands) if cands else '（还没生成候选图）', '']
    # 内容阶段：1885–1914 的问题草稿（勾选后才写进数据）
    dp = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'drafts_c19.json')
    if os.path.exists(dp):
        dr = json.load(open(dp, encoding='utf-8'))
        out += ['## 四、1885–1914 年的问题（草稿，请勾选）', '', dr['note'], '']
        for q in dr['problems']:
            out += [f"- [ ] **{regions[q['region']]['name']} {q['from']}–{q['to']}　{q['title']}**　{q['line']}"]
        out.append('')
    print('\n'.join(out))


if __name__ == '__main__':
    main(sys.argv[1])
