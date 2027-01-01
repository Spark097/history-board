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
    # 浮雕格子（试做）
    rel = pack.get('reliefs', [])
    if rel:
        out += ['## 三、事件浮雕格子（试做 %d 块）' % len(rel), '',
                '做法：Depth Anything V2 small 离线估深度图（`pipeline/depth_relief.py`），网页按深度把图顶成浮雕、四边垂成一块砖，'
                '明暗按深度算的法线和斜光烘进贴图。只给 level 0 事件用，其余仍是圆点。',
                '上排是正俯视（盘面的实际视角），下排是斜看（看得出挤出的高度）：',
                '', '<img src="review/relief/sheet.png" width="100%">', '',
                '盘上的样子（聚焦法国，放大到模型那一级；左边两块是七月革命和攻占巴士底狱）：',
                '', '<img src="review/relief/board-fr.png" width="100%">', '']
        for r in rel:
            e = evs.get(r['event'], {})
            out += [f"- [ ] {e.get('year', '')}　{e.get('title', r['event'])}　←　{r['title']}（{r['medium']}）",
                    f"  <br>来源：{r.get('source', '')}" + (f"；{r['note']}" if r.get('note') else ''), '']
        out += ['要你判断：正俯视时立体感够不够（凸起靠明暗表现，高低本身看不出）；油画、版画的深度估得对不对；要不要推广到全部 level 0 事件。', '']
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
