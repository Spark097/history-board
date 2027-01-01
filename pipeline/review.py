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
    # 事件立体棋子：pipeline/diorama 用代码搭的等距微缩场景
    ap = os.path.join(os.path.dirname(os.path.abspath(__file__)), f"event_art_{pack['id']}.json")
    if os.path.exists(ap):
        cfg = json.load(open(ap, encoding='utf-8'))
        picked = {a['event'] for a in pack.get('eventArt', [])}
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        qp = os.path.join(root, 'review', 'art', 'qa.json'); qa = json.load(open(qp, encoding='utf-8')) if os.path.exists(qp) else {}
        out += ['## 三、事件立体棋子（试做 %d 件，还没上线）' % len(cfg['events']), '',
                '全部用代码搭建（`pipeline/diorama/`，基于你给的街垒样品和 diorama 技能的人物骨架、描边卡通渲染），不下载外部模型。'
                '所有棋子用同一个底座（土层剖面）、同一个相机（方位 38°、仰角 30°、正交）、同一套光照和调色板；背景建筑压低贴后边，主角放大放中间。',
                '棋子是**示意图，不是史料**：请顺便核对下面每件的细节。', '',
                '每件左边是棋子原图（384px 宽），右边是缩到 120px 宽的样子。穿模检查按 diorama 技能的 action-clearance：'
                '每个人的躯干、头、上臂、前臂、大腿、小腿做成胶囊体，和别人、和道具两两检查；相邻关节、手握道具、脚踩台子这些接触逐条声明、限定深度；站着的人还查脚底是否贴地。', '',
                '重新出图：`cd pipeline/diorama && npm i && node render.mjs`。你勾选后：`python3 -I pipeline/gen_event_art.py web/packs/c19 --pick e009 …` 接进盘面。', '']
        for e in cfg['events']:
            ev = evs.get(e['event'], {}); q = qa.get(e['event'])
            qline = ('穿模检查：%d 个代理，通过' % q['parts']) if q and q['clear'] else ('穿模检查：有问题，见 review/art/qa.json' if q else '穿模检查：还没跑')
            out += [f"### {'☑' if e['event'] in picked else '☐'} {ev.get('year', '')}　{ev.get('title', e['event'])}", '',
                    f"搭了什么：{e['desc']}", '', f"核对用的图：{e['ref_title']}　{e['ref_source']}", '', qline, '']
            f = f"review/art/{e['event']}_1.webp"
            out += [f'<img src="{f}" width="300"> <img src="{f}" width="120">' if os.path.exists(os.path.join(root, f)) else '（还没渲染）', '']
        if os.path.exists(os.path.join(root, 'review', 'art', 'board-fr.png')):
            out += ['放在盘上的样子（临时接进去截的图，没有上线）：推近法国时，1789 攻占巴士底狱和 1830 七月革命两块，约 45px 宽（和同格的模型一个尺寸体系，比 120px 小得多）：', '',
                    '<img src="review/art/board-fr.jpg" width="100%">', '']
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
