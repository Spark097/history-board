// 界面：载入内容包、顶部开关、侧栏（手机上是底部抽屉）、HTML 标签层（年份、区域名）。
import { layout, testEvents, items } from './layout.js';
import { createBoard, regionBase, darken } from './board.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJSON = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}：${r.status}`); return r.json(); };

async function main() {
  const index = await getJSON('packs/index.json');
  const want = new URLSearchParams(location.search).get('pack') || index.default || index.packs[0].id;
  if (!/^[\w-]+$/.test(want)) throw new Error('包名不对');
  const base = `packs/${want}/`;
  const [pack, data] = await Promise.all([getJSON(base + 'pack.json'), getJSON(base + 'events.json')]);
  const events = items(pack, data);   // 事件 + 问题 + 思想，合成一张表
  document.title = `${pack.name} · 历史沙盘`;
  $('title').textContent = pack.name;

  // 切换器：列 index.json 里的包；用网址直接打开的包（如 _test）也放进去
  const sw = $('pack');
  const list = index.packs.some(p => p.id === pack.id) ? index.packs : [...index.packs, { id: pack.id, name: pack.name }];
  sw.innerHTML = list.map(p => `<option value="${esc(p.id)}"${p.id === pack.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
  sw.onchange = () => { location.search = '?pack=' + encodeURIComponent(sw.value); };

  const regionName = new Map(pack.regions.map(r => [r.id, r.name]));
  const kindName = new Map(pack.kinds.map(k => [k.id, k.name]));
  const groupName = new Map((pack.groups || []).map(g => [g.id, g.name]));
  const tests = testEvents(pack);

  const board = createBoard({ parent: $('stage'), pack, packBase: base, onSelect: select, onView: placeLabels });
  board.onRegion = r => pick(sel && sel.region === r ? null : { region: r });
  board.onBase = () => placeLabels();
  // 手机上按住一格（半秒）看这一格的阶段名和图的来历；手指一动或松开就收起
  {
    const tip = document.createElement('div'); tip.id = 'hold'; tip.className = 'deck-tip'; tip.hidden = true; document.body.appendChild(tip);
    let timer = 0, at = null;
    const stop = () => { clearTimeout(timer); timer = 0; tip.hidden = true; };
    $('stage').addEventListener('pointerdown', ev => {
      if (ev.pointerType === 'mouse') return;
      stop(); at = [ev.clientX, ev.clientY];
      timer = setTimeout(() => { const c = board.stageAt(at[0], at[1]); if (!c) return; tip.textContent = board.stageText(c); tip.hidden = false; tip.style.left = Math.min(innerWidth - 270, Math.max(8, at[0] - 120)) + 'px'; tip.style.top = Math.max(8, at[1] - 70) + 'px'; }, 500);
    });
    $('stage').addEventListener('pointermove', ev => { if (at && Math.hypot(ev.clientX - at[0], ev.clientY - at[1]) > 8) stop(); });
    for (const t of ['pointerup', 'pointercancel']) $('stage').addEventListener(t, stop);
  }
  window.__board = board;
  window.__pick = id => select(current.find(x => x.id === id));   // 给截图脚本用

  let current = events;
  let L = null;
  const portrait = () => innerWidth < innerHeight;
  let focusRegion = null;
  function build() {
    current = $('t-test').checked ? events.concat(tests) : events;
    L = layout(pack, current, { portrait: portrait(), mode: new URLSearchParams(location.search).get('layout') || 'disc', focus: focusRegion });
    board.setLayout(L);
    buildLabels();
    $('stat').textContent = `${L.y0}–${L.y1} · ${pack.regions.filter(r => current.some(e => e.region === r.id)).length} 个区域 · ${current.length} 件`;
    renderLegend();
  }

  // ---------- 标签层：HTML，跟着相机投影，模型挡不住 ----------
  // 年份：每十年一个，写在路面朝环内一侧（环内是空的，不会和格子挤）；首尾两年也标出来。
  // 区域名：写在每一簇格子旁边的空位上；全景用单字简称，放大到能看见模型时用全名；放不下就不显示（规则四）。
  let sel = null;
  let years = [], regs = [], pds = [], sts = [], hss = [], qls = [], fts = [], sgs = [], evs = [];
  const regionOf = new Map(pack.regions.map(r => [r.id, r]));
  const ink = r => `rgb(${darken(darken(regionBase(r))).join(',')})`;
  function buildLabels() {
    const box = $('labels');
    years = [];
    for (let c = 0; c < L.ncol; c++) {
      const y = L.y0 + c;
      // 离首尾年份不到 5 年的整十年不写（如 1789 旁边的 1790），免得两个字挤在路两边
      if ((y % 10 === 0 && c >= 5 && c <= L.ncol - 6) || c === 0 || c === L.ncol - 1) { const m = L.yearMark(c); years.push({ text: String(y), p: [m.x, m.y, 0], edge: c === 0 || c === L.ncol - 1 }); }
    }
    regs = L.clusters.map(k => ({ k, r: regionOf.get(k.region), spots: k.spots.map(s => [s.x, s.y, 0.3]) }));
    // 时期名写在带子中间；起止年份小一号跟在后面，超出本包范围的一端加箭头
    pds = $('t-periods').checked ? L.periods.map(p => ({ spots: p.spots, name: p.name,
      span: `${p.cutStart ? '← ' : ''}${p.from}–${p.to}${p.cutEnd ? ' →' : ''}` })) : [];
    // 子道名（事件 / 问题 / 思想）写在扇形外沿
    sts = (L.strandLabels || []).map(t => ({ t, r: regionOf.get(t.region), p: [t.x, t.y, 0.05] }));
    // 合流 / 分裂的说明：写在那一年的圈上（如"1871 德意志帝国"）
    hss = (L.history || []).map(h => ({ h, text: `${h.year} ${h.label}`, p: [h.at.x, h.at.y, 0.05] }));
    // 问题名：聚焦一个国家或选中一个问题时，写在问题那一道的中段旁边
    qls = (L.bars || []).map(b => { const q = current.find(x => x.id === b.id); return { b, text: `${q.title} ${b.from}–${b.to}` }; });
    // 阶段名：起始年＋名字，横写在格子外沿，全景也写（不用按住）；写不下时退成注脚（国家简称＋起始年）
    fts = (L.stageCells || []).map(c => ({ c, text: `${regionOf.get(c.region).short || ''}·${c.short || c.from}` }));   // 格子里的注脚：国家简称·阶段简称（按住格子看全名）
    // 一国的阶段名列成一块，写在扇区外沿（盘外）：第一行国名，下面每行"起始年 阶段名"
    const narrow = innerWidth < 700;
    sgs = (L.stageRims || []).map(rim => ({ rim, r: regionOf.get(rim.region), list: L.stageCells.filter(c => c.region === rim.region).sort((a, b) => a.from - b.from) }));
    box.innerHTML = years.map(l => `<span class="lab yr${l.edge ? ' edge' : ''}">${esc(l.text)}</span>`).join('')
      + pds.map(l => `<span class="lab pd">${esc(l.name)}<small>${esc(l.span)}</small></span>`).join('')
      + regs.map(l => `<span class="lab rg" style="color:${ink(l.r)}"></span>`).join('')
      + sts.map(l => `<span class="lab st" style="color:${ink(l.r)}">${esc(l.t.name)}</span>`).join('')
      + hss.map(l => `<span class="lab hs">${esc(l.text)}</span>`).join('')
      + qls.map(l => { const c = board.problemColor(l.b.id); return `<span class="lab ql">${c ? `<i style="background:rgb(${c.join(',')})"></i>` : ''}${esc(l.text)}</span>`; }).join('')   // 问题名前一个色点，和它的色带对上
      + fts.map(l => `<span class="lab ft">${esc(l.text)}</span>`).join('')
      + sgs.map(l => `<span class="lab sg"><b style="color:${ink(l.r)}">${esc(l.r.name)}</b>${l.list.map(c => `<br><i>${c.from}</i> ${esc(narrow ? c.short || c.name : c.name)}`).join('')}</span>`).join('');   // 手机上写阶段简称，按住格子看全名
    // 推近到一个国家时：这国所有事件和思想的"年份＋短名"（问题的名字另有 qls）
    const short = x => { const t = x.short || (x.author ? ([...`${x.author}${x.title}`].length <= 12 ? `${x.author}${x.title}` : x.title) : x.title.replace(regionOf.get(x.region)?.name || '@@', '')); return [...t].length > 12 ? [...t].slice(0, 11).join('') + '…' : t; };
    evs = framed ? current.filter(x => x.region === framed && !x.paths && L.byEvent.has(x.id)).map(x => ({ x, text: `${x.year} ${short(x)}` })) : [];
    box.insertAdjacentHTML('beforeend', evs.map(l => `<span class="lab ev"><i>${l.x.year}</i> ${esc(l.text.slice(String(l.x.year).length + 1))}</span>`).join(''));
    const spans = [...box.querySelectorAll('.lab')];
    const rest = spans;
    years.forEach((l, i) => { l.el = rest[i]; });
    pds.forEach((l, i) => { l.el = rest[years.length + i]; });
    regs.forEach((l, i) => { l.el = rest[years.length + pds.length + i]; l.text = ''; });
    sts.forEach((l, i) => { l.el = rest[years.length + pds.length + regs.length + i]; });
    hss.forEach((l, i) => { l.el = rest[years.length + pds.length + regs.length + sts.length + i]; });
    qls.forEach((l, i) => { l.el = rest[years.length + pds.length + regs.length + sts.length + hss.length + i]; });
    const n0 = years.length + pds.length + regs.length + sts.length + hss.length + qls.length;
    fts.forEach((l, i) => { l.el = rest[n0 + i]; });
    sgs.forEach((l, i) => { l.el = rest[n0 + fts.length + i]; });
    evs.forEach((l, i) => { l.el = rest[n0 + fts.length + sgs.length + i]; });
    placeLabels();
  }
  let raf = 0;
  const leaders = () => { let g = $('leaders'); if (!g) { $('labels').insertAdjacentHTML('afterbegin', '<svg id="leaders" width="100%" height="100%"></svg>'); g = $('leaders'); } return g; };
  function placeLabels() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const w = innerWidth, h = innerHeight, fs = w <= 640 ? 11 : 12, full = board.zoomedIn();
      // 屏幕上按 24px 分格记已占的矩形，用来判断两个标签会不会叠在一起
      const G = 24, grid = new Map();
      const cellsOf = (a) => { const out = []; for (let gx = Math.floor(a[0] / G); gx <= Math.floor(a[2] / G); gx++) for (let gy = Math.floor(a[1] / G); gy <= Math.floor(a[3] / G); gy++) out.push(gx + ',' + gy); return out; };
      const hit = a => cellsOf(a).some(k => (grid.get(k) || []).some(b => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]));
      const take = a => cellsOf(a).forEach(k => { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(a); });
      const onScreen = (x, y) => x > -40 && x < w + 40 && y > -20 && y < h + 20;
      const card = document.body.classList.contains('has-side') ? $('side').getBoundingClientRect() : null;
      const offCard = a => !card || a[2] < card.left - 4 || a[0] > card.right + 4 || a[3] < card.top - 4 || a[1] > card.bottom + 4;
      const put = (el, x, y) => { el.style.display = ''; el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; };
      // 沿屏幕方向 u 把一个 w×h 的标签推出去，让它的边贴着 (x, y) 外 gap 像素
      const push = (x, y, u, w, h, gap) => { const e = Math.abs(u[0]) * w / 2 + Math.abs(u[1]) * h / 2 + gap; return [x + u[0] * e, y + u[1] * e]; };
      const dirOf = (p, v) => { const [x0, y0] = board.project(p), [x1, y1] = board.project([p[0] + v[0], p[1] + v[1], p[2] || 0]); const n = Math.hypot(x1 - x0, y1 - y0) || 1; return [(x1 - x0) / n, (y1 - y0) / n]; };
      // 标签都不压（亮着的）棋子：压到就换下一个位置，都压到就不写（图例里有全部时期）
      const models = board.modelsOn();
      // 全景时（底图是主角）字也不压图像主体
      const pieces = board.pieceBoxes(), onPiece = a => pieces.some(b => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]) || (!models && board.onSubject(a));
      // 界面面板挡住的地方不写字
      for (const id of ['left', 'bar', 'era', 'side']) { const el = $(id); if (el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden') { const r = el.getBoundingClientRect(); if (r.width && r.height) take([r.left, r.top, r.right, r.bottom]); } }
      for (const l of hss) {
        if (sel && sel.region !== l.h.region) { l.el.style.display = 'none'; continue; }   // 有选中时，只写选中国家的合流 / 分裂
        const hw = l.text.length * 5.5 + 3;
        let done = false;
        for (const sp of l.h.spots || [l.h.at]) {
          const [x, y] = board.project([sp.x, sp.y, 0.05]), a = [x - hw, y - 8, x + hw, y + 8];
          if (!onScreen(x, y) || a[0] < 2 || a[2] > w - 2 || hit(a) || onPiece(a)) continue;   // 整个写在屏幕里，不被切掉
          take(a); put(l.el, x, y); done = true; break;
        }
        if (!done) l.el.style.display = 'none';
      }
      // 阶段名：一国一块，横写在扇区外沿（盘外），整块在屏幕里，不压别的字和圆点。选中国家时只写那一国
      const named = new Set();
      for (const l of sgs) {
        let done = false;
        if (!(sel && sel.region && sel.region !== l.r.id)) {
          l.el.style.display = ''; const bw = l.el.offsetWidth, bh = l.el.offsetHeight;
          for (const sp of l.rim.spots) {
            const p = [sp.x, sp.y, 0.05], [x0, y0] = board.project(p), [x, y] = push(x0, y0, dirOf(p, [sp.nx, sp.ny]), bw, bh, 2), a = [x - bw / 2, y - bh / 2, x + bw / 2, y + bh / 2];
            if (a[0] < 2 || a[2] > w - 2 || a[1] < 2 || a[3] > h - 2 || hit(a) || onPiece(a)) continue;
            take(a); put(l.el, x, y); done = true; named.add(l.r.id); break;
          }
        }
        if (!done) l.el.style.display = 'none';
      }
      // 注脚：阶段名那一块写不下的国家，退一步在格子里写国家简称＋起始年
      for (const l of fts) {
        let done = false;
        if (!named.has(l.c.region) && !(sel && sel.region && sel.region !== l.c.region)) {
          const hw = l.text.length * 3.2 + 6, hh = 7;
          for (const sp of l.c.foot) {
            const [x, y] = board.project([sp.x, sp.y, 0.05]), a = [x - hw, y - hh, x + hw, y + hh];
            if (!onScreen(x, y) || hit(a) || !board.inStage(a, l.c) || onPiece(a)) continue;
            take(a); put(l.el, x, y); done = true; break;
          }
        }
        if (!done) l.el.style.display = 'none';
      }
      // 时期名：全景只写名字，放大后再跟上起止年份
      for (const l of pds) {
        l.el.classList.toggle('full', full);
        let placed = false;
        for (const s of l.spots) {
          const [x, y] = board.project([s.x, s.y, 0.05]);
          // 带子在屏幕上竖着走（竖屏时环的左右两侧）就竖排，名字才放得进带子里
          const [ex, ey] = board.project([s.x + s.nx, s.y + s.ny, 0.05]);
          l.el.classList.toggle('v', L.portrait && Math.abs(ex - x) > Math.abs(ey - y));
          l.el.style.display = '';
          const r = l.el.getBoundingClientRect(), hw = r.width / 2 + 2, hh = r.height / 2 + 2;
          // left：名字贴在条子外侧，沿屏幕上"离开年份路"的方向推出去（盘怎么转都一样）
          let cx = x, cy = y;
          if (s.left) {
            const n = Math.hypot(ex - x, ey - y) || 1, u = [(ex - x) / n, (ey - y) / n], side = Math.abs(u[0]) > 0.7;
            // 路在屏幕上竖着（名字横着往外排）：第二道的名字排在第一道右边，挤不下再往外挪；路横过来时只按道错开一行，放不下就不写
            if (!side && s.extra) continue;
            const gap = side ? s.lane * 118 + s.extra : s.lane * 22;
            [cx, cy] = push(x, y, u, 2 * hw - 4, 2 * hh - 4, 2 + gap);
          }
          const a = [cx - hw, cy - hh, cx + hw, cy + hh];
          if (!onScreen(cx, cy) || hit(a) || onPiece(a)) continue;
          take(a); put(l.el, cx, cy); placed = true; break;
        }
        if (!placed) l.el.style.display = 'none';
      }
      for (const l of years) {
        const [x0, y0] = board.project(l.p), hw = 18;   // 年份字 36×20
        // 圆盘：年份贴在路的外侧（转到哪个方向都一样）；压到棋子就改贴路的另一侧（时期条那边），再不行就不写
        const tries = L.roadPerp ? [-1, 1].map(k => push(x0, y0, dirOf(l.p, [k * L.roadPerp.x, k * L.roadPerp.y]), 36, 20, k < 0 ? 4 : 2)) : [[x0, y0]];
        let done = false;
        for (const [x, y] of tries) {
          const a = [x - hw, y - 10.5, x + hw, y + 10.5];
          if (!onScreen(x, y) || hit(a) || (!l.edge && onPiece(a)) || (!models && board.onSubject(a))) continue;
          take(a); put(l.el, x, y); done = true; break;
        }
        if (!done) l.el.style.display = 'none';
      }
      for (const l of sts) {
        if ((sel && sel.region && sel.region !== l.t.region) || (!models && L.stageCells && L.stageCells.length)) { l.el.style.display = 'none'; continue; }
        const [x, y] = board.project(l.p), hw = l.t.name.length * 6 + 3, a = [x - hw, y - 9, x + hw, y + 9];
        if (!onScreen(x, y) || hit(a) || onPiece(a)) { l.el.style.display = 'none'; continue; }
        take(a); put(l.el, x, y);
      }
      // 推近一国时的事件标签：先找棋子旁边不压字、不压棋子、不压图的地方；找不到就放宽到只不压字（离棋子远一点）
      const lines = [];
      if (evs.length && board.zoomOverFit() < 0.5) { for (const l of evs) { l.el.style.display = 'none'; l.el.dataset.shown = ''; } }
      else if (evs.length) {
        const imgs = board.imageBoxes(), onImg = a => imgs.some(b => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]);
        // 卡片挡住的地方不写（卡片可能在右边、左边、底部或顶部）
        const inView = a => a[0] >= 2 && a[2] <= w - 2 && a[1] >= 2 && a[3] <= h - 2 && offCard(a);
        const P = evs.map(l => ({ l, p: board.pieceOf(l.x.id) })).filter(o => o.p).sort((a, b) => a.p.y - b.p.y);
        for (const { p } of P) take(p.box);   // 棋子本身先占上
        const ring = []; for (const r of [0, 14, 28, 44, 62, 84, 110, 140, 175]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]]) ring.push([dx, dy, r]);
        const segs0 = [], xing = (a, b) => { const d = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
          return d([a[0], a[1]], [a[2], a[3]], [b[0], b[1]]) * d([a[0], a[1]], [a[2], a[3]], [b[2], b[3]]) < 0 && d([b[0], b[1]], [b[2], b[3]], [a[0], a[1]]) * d([b[0], b[1]], [b[2], b[3]], [a[2], a[3]]) < 0; };
        for (const { l, p } of P) {
          l.el.style.display = ''; const bw = l.el.offsetWidth, bh = l.el.offsetHeight; let done = false;
          for (const strict of [2, 1, 0]) {
            for (const [dx, dy, r] of ring) {
              const gx = (p.box[2] - p.box[0]) / 2 + 3 + r, gy = (p.box[3] - p.box[1]) / 2 + 2 + r * 0.6;
              const x = p.x + dx * (gx + (dx ? bw / 2 : 0)), y = p.y + dy * (gy + (dy ? bh / 2 : 0)), a = [x - bw / 2, y - bh / 2, x + bw / 2, y + bh / 2];
              if (!inView(a) || hit(a) || (strict >= 1 && onPiece(a)) || (strict >= 2 && onImg(a))) continue;
              // 要画引线的位置：引线不能和已有的引线交叉
              const sg = r >= 28 ? [Math.max(a[0], Math.min(a[2], p.x)), Math.max(a[1], Math.min(a[3], p.y)), p.x, p.y] : null;
              if (sg && segs0.some(t => xing(sg, t))) continue;
              if (sg) segs0.push(sg);
              take(a); put(l.el, x, y); done = true;
              // 离棋子远的标签画一根细引线，从标签边连到棋子
              if (r >= 28) { const ex = Math.max(a[0], Math.min(a[2], p.x)), ey = Math.max(a[1], Math.min(a[3], p.y)); lines.push([l.el, `<line x1="${ex.toFixed(1)}" y1="${ey.toFixed(1)}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}"/>`, [ex, ey, p.x, p.y]]); }
              break;
            }
            if (done) break;
          }
          l.el.dataset.shown = done ? '1' : ''; if (!done) l.el.style.display = 'none';
        }
      }
      for (const l of qls) {
        const show = sel && (sel.region === l.b.region || sel.problem === l.b.id);
        let done = false;
        if (show) {
          // 写在问题那一道外端的延长线上（中段两旁常有问号棋子）；压到了就往两侧错开
          const [x0, y0] = board.project([...l.b.path[0], 0.1]), [x1, y1] = board.project([...l.b.path[1], 0.1]);
          const n = Math.hypot(x1 - x0, y1 - y0) || 1, u = [(x1 - x0) / n, (y1 - y0) / n], v = [-u[1], u[0]];
          const hw = l.text.length * 6 + 10, hh = 9;   // 多出色点的宽度
          for (const off of [0, 18, -18, 36, -36]) {
            const [x, y] = push(x1 + v[0] * off, y1 + v[1] * off, u, hw * 2, hh * 2, 6), a = [x - hw, y - hh, x + hw, y + hh];
            if (!onScreen(x, y) || a[0] < 0 || a[2] > w || !offCard(a) || hit(a) || onPiece(a)) continue;   // 不写在卡片底下
            take(a); put(l.el, x, y); done = true; break;
          }
        }
        if (!done) l.el.style.display = 'none';
      }
      for (const l of regs) {
        // 有高亮时，没有亮着的格子的那一簇区域名变淡（不隐藏：淡掉的扇形也要认得出是哪国）
        l.el.classList.toggle('dim', !!sel && !l.k.cells.some(c => board.lit(c)));
        if (named.has(l.r.id)) { l.el.style.display = 'none'; continue; }   // 阶段名那一块第一行就是国名
        const text = full ? l.r.name : (l.r.short || l.r.name);
        if (text !== l.text) { l.el.textContent = text; l.text = text; }
        const hw = (text.length * fs) / 2 + 2, hh = fs / 2 + 2;
        let placed = false;
        for (const s of l.spots) {
          const [x, y] = board.project(s), a = [x - hw, y - hh, x + hw, y + hh];
          if (!onScreen(x, y) || hit(a) || onPiece(a)) continue;
          take(a); put(l.el, x, y); placed = true; break;
        }
        if (!placed) l.el.style.display = 'none';
      }
      // 最后按真实尺寸再量一遍：估算的字宽有几像素误差，两两压到的，藏掉后放的那个
      const shown = [...$('labels').children].filter(el => el.id !== 'leaders' && el.style.display !== 'none' && el.offsetWidth);
      // 引线也一样：和已画的引线交叉的，连标签一起藏掉（交叉了就分不清哪根指哪颗棋子）
      const kept = [], segOf = new Map(lines.map(x => [x[0], x[2]])), segs = [];
      const cross = (a, b) => { const d = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        const A = [a[0], a[1]], B = [a[2], a[3]], C = [b[0], b[1]], D = [b[2], b[3]];
        return d(A, B, C) * d(A, B, D) < 0 && d(C, D, A) * d(C, D, B) < 0; };
      for (const el of shown) {
        const r = el.getBoundingClientRect(), sg = segOf.get(el);
        if (kept.some(q => r.left < q.right - 0.5 && r.right > q.left + 0.5 && r.top < q.bottom - 0.5 && r.bottom > q.top + 0.5) || (sg && segs.some(t => cross(sg, t)))) { el.style.display = 'none'; el.dataset.shown = ''; }
        else { kept.push(r); if (sg) segs.push(sg); }
      }
      leaders().innerHTML = lines.filter(([el]) => el.style.display !== 'none').map(x => x[1]).join('');
    });
  }

  // ---------- 图例：区域和类别，点一下把这一类全部亮出来，再点一下取消 ----------
  const ui = { legend: $('legend') };
  function renderLegend() {
    const n = (key, id) => current.filter(e => e[key] === id).length;
    const on = (key, id) => (sel && sel[key] === id ? 'true' : 'false');
    const regs = pack.regions.map(r => ({ r, c: n('region', r.id) })).filter(x => x.c);
    const kinds = pack.kinds.map(k => ({ k, c: n('kind', k.id) })).filter(x => x.c);
    const probs = current.filter(e => e.paths && board.problemColor(e.id));
    const themes = (pack.themes || []).map(t => ({ t, qs: probs.filter(q => q.theme === t.id) })).filter(x => x.qs.length && board.themeColor(x.t.id));
    const pers = (pack.periods || []).filter(p => p.to >= L.y0 && p.from <= L.y1).sort((a, b) => a.from - b.from || a.lane - b.lane);
    ui.legend.innerHTML = `<h3>区域</h3><p>颜色 = 发生地</p>`
      + regs.map(({ r, c }) => `<button data-region="${esc(r.id)}" aria-pressed="${on('region', r.id)}"><i style="background:rgb(${darken(regionBase(r)).join(',')})"></i><span>${esc(r.name)}</span><small>${c}</small></button>`).join('')
      + `<h3>类别</h3><p>棋子形状 = 哪一类事</p>`
      + kinds.map(({ k, c }) => `<button data-kind="${esc(k.id)}" aria-pressed="${on('kind', k.id)}"><img src="${esc(base + k.art)}" alt=""><span>${esc(k.name)}</span><small>${c}</small></button>`).join('')
      // 主题图例：颜色 = 属于哪个主题（同一主题的几个问题同色）；点一下亮出这个主题下所有问题的链
      + (themes.length ? `<h3>主题</h3><p>圆点颜色 = 主题，灰 = 都不属于</p>` + themes.map(({ t, qs }) => `<button data-theme="${esc(t.id)}" aria-pressed="${sel && sel.theme === t.id ? 'true' : 'false'}"><i style="background:rgb(${board.themeColor(t.id).join(',')});border-radius:50%"></i><span>${esc(t.name)}</span><small>${qs.length}</small></button>`).join('') : '')
      ;
    ui.legend.innerHTML = ui.legend.innerHTML.replace('<h3>类别</h3>', '</div><h3>类别</h3>').replace('<p>颜色 = 发生地</p>', '<p>颜色 = 发生地</p><div class="grid">');
    renderEra(pers);
    [...ui.legend.querySelectorAll('button'), ...$('era').querySelectorAll('button')].forEach(b => {
      b.onclick = () => {
        if (b.dataset.problem) { const q = current.find(x => x.id === b.dataset.problem); if (sel && sel.problem === q.id) pick(null); else select(q); return; }
        if (b.dataset.theme) {
          const id = b.dataset.theme; if (sel && sel.theme === id) { pick(null); return; }
          const qs = current.filter(q => q.paths && q.theme === id), chain = new Set(qs.flatMap(q => (chainOf(q) || [q]).map(x => x.id)));
          pick({ theme: id, chain, links: qs.flatMap(q => linksOf(q)) }); return;
        }
        if (b.dataset.period) { const p = pack.periods.find(x => x.id === b.dataset.period); pick(sel && sel.period === p.id ? null : { period: p.id, from: p.from, to: p.to, end: p.to >= L.y1 }); return; }
        const key = b.dataset.region ? 'region' : 'kind', id = b.dataset[key];
        pick(sel && sel[key] === id ? null : { [key]: id });
      };
    });
  }
  // 时间轴：时期按 lane 一行一行排开，宽度按年份；点一段 = 亮出这段时间。上面一行写"现在看的是什么"
  function renderEra(pers) {
    const x = y => ((y - L.y0) / (L.y1 - L.y0) * 100).toFixed(2) + '%';
    const lanes = [...new Set(pers.map(p => p.lane ?? 0))].sort();
    const p = sel && sel.period ? pack.periods.find(q => q.id === sel.period) : null;
    const e = sel && sel.eventId ? current.find(q => q.id === sel.eventId) : null;
    const reg = sel && sel.region ? pack.regions.find(r => r.id === sel.region) : null, kind = sel && sel.kind ? pack.kinds.find(k => k.id === sel.kind) : null;
    const now = p ? `<span class="when">时期</span><b>${esc(p.name)}</b><span>${p.from}–${p.to}</span>`
      : e ? `<span class="when">${e.year} 年</span><b>${esc(e.title)}</b>`
      : reg ? `<span class="when">区域</span><b>${esc(reg.name)}</b><span>${current.filter(q => q.region === reg.id).length} 件</span>`
      : kind ? `<span class="when">类别</span><b>${esc(kind.name)}</b><span>${current.filter(q => q.kind === kind.id).length} 件</span>`
      : `<span class="when">全景</span><b>${esc(pack.name)}</b><span>点一段时期，看这段时间各国都发生了什么</span>`;
    const ticks = []; for (let y = Math.ceil(L.y0 / 25) * 25; y <= L.y1; y += 25) ticks.push(y);
    $('era').innerHTML = `<div class="now">${now}</div><div class="rows">`
      + lanes.map(l => `<div class="row">` + pers.filter(q => (q.lane ?? 0) === l).map(q => `<button data-period="${esc(q.id)}" aria-pressed="${on2(q.id)}" title="${esc(q.name)} ${q.from}–${q.to}" aria-label="${esc(q.name)}" style="left:${x(Math.max(q.from, L.y0))};width:calc(${x(Math.min(q.to, L.y1))} - ${x(Math.max(q.from, L.y0))})">${esc(label(q))}</button>`).join('') + `</div>`).join('')
      + `</div><div class="ticks">` + [L.y0, ...ticks.filter(y => y - L.y0 > 8 && L.y1 - y > 8), L.y1].map(y => `<i style="left:${x(y)}">${y}</i>`).join('') + `</div>`;
    function on2(id) { return sel && sel.period === id ? 'true' : 'false'; }
    function label(q) { return q.name; }
    fitEra();

  }
  // 时期按钮的字：先写全名，量一下放不下就换缩写（pack 里的 short）；还放不下就往同一行左右的空隙里伸；
  // 再不行才把字号缩到 10px。字不截断、不留空白；悬停（title）看全名
  function fitEra() {
    for (const row of $('era').querySelectorAll('.row')) {
      const rw = row.clientWidth, bs = [...row.querySelectorAll('button')];
      if (!rw) continue;
      const box = bs.map(b => ({ b, l: b.offsetLeft, w: b.offsetWidth, q: pack.periods.find(x => x.id === b.dataset.period) }));
      box.forEach((x, k) => {
        const over = () => x.b.scrollWidth > x.b.clientWidth + 1;
        if (!over()) return;
        if (x.q.short) { x.b.textContent = x.q.short; if (!over()) return; }
        const need = x.b.scrollWidth + 10 - x.w;
        const leftFree = x.l - (k ? box[k - 1].l + box[k - 1].w : 0), rightFree = (k + 1 < box.length ? box[k + 1].l : rw) - (x.l + x.w);
        const r = Math.max(0, Math.min(rightFree - 2, need)), l = Math.max(0, Math.min(leftFree - 2, need - r));
        x.l -= l; x.w += l + r;
        x.b.style.left = x.l + 'px'; x.b.style.width = x.w + 'px';
        if (over()) x.b.style.fontSize = '10px';
      });
    }
  }
  // 图例选中：换高亮、不开侧栏；选的是国家时镜头推近到它的扇形
  let framed = null;   // 镜头推近到了哪个国家
  function pick(p) {
    const had = document.body.classList.contains('has-side'), wasFramed = framed; framed = null;
    sel = p;
    const f = (p && p.region) || null;
    // 不再把扇形拉宽（格子只变宽不变厚，图不会变大）：聚焦靠推近镜头
    if (focusRegion) { focusRegion = null; build(); }
    board.select(p); renderSide(null); renderLegend(); buildLabels();
    // 聚焦一个国家：镜头推近，让它的扇形占满屏幕（扇形只拉宽不加厚，图要靠推近才变大）；取消就退回全景
    if (L.mode === 'disc' && f) { framed = f; buildLabels(); const wide = innerWidth > 640; board.frameRegion(f, wide ? [ui.legend.getBoundingClientRect().right + 20, 130, innerWidth - 20, innerHeight - 20] : [8, 96, innerWidth - 8, innerHeight - 8]); }
    else if (L.mode === 'disc' && wasFramed) { board.unframe(); }
    else if (L.mode === 'disc' && had) board.reset();
  }

  // ---------- 选择与侧栏 ----------
  function select(e, { fly = false } = {}) {
    if (!e) { pick(null); return; }
    if (focusRegion) { focusRegion = null; build(); }
    const chain = chainOf(e);
    sel = chain ? { eventId: e.id, chain: new Set(chain.map(x => x.id)), problem: e.from ? e.id : null, links: linksOf(e) } : { group: e.group || null, eventId: e.id };
    renderLegend();
    board.select(sel);
    renderSide(e);
    const cell = L.byEvent.get(e.id);
    // 侧栏（手机上是底部抽屉）以外能看见沙盘的那块区域
    const r = $('side').getBoundingClientRect(), wide = innerWidth > 640;
    const box = wide ? [ui.legend.getBoundingClientRect().right + 30, 80, r.left - 30, innerHeight - 30] : [20, 100, innerWidth - 20, r.top - 50];
    // 圆盘：点棋子镜头不动（推近了也不拉远），只开卡片、亮同组；要看整组，点卡片上的"在盘上显示整组"
    if (L.mode === 'disc' && !fly) placeCard(e.id);
    else if (fly) board.flyTo(cell);
    else if (sel.chain) board.frame([...sel.chain].map(id => L.byEvent.get(id)).filter(Boolean), box);
    else if (e.group) board.frame(board.groupCells(e.group), box);   // 有事件组：整组都放进画面
    else board.showInside(cell, box);
    buildLabels();
  }
  // 卡片盖住了选中的棋子：只把卡片换到另一侧（电脑：右 → 左；手机：底 → 顶），镜头不动
  function placeCard(id) {
    const side = $('side'); side.classList.remove('flip');
    const p = board.pieceOf(id); if (!p) return;
    const r = side.getBoundingClientRect(), b = p.box;
    if (b[0] < r.right && b[2] > r.left && b[1] < r.bottom && b[3] > r.top) side.classList.add('flip');
  }
  // 链：问题记"由哪些事引出"(from)，思想记"回应哪些问题"(answers)。点问题或思想时，整条链亮起来
  const byId = id => current.find(x => x.id === id);
  const answersOf = q => current.filter(x => (x.answers || []).includes(q.id));
  const problemsFrom = e => current.filter(x => (x.from || []).includes(e.id));
  // 问题线：引出它的事（from）、各条出路里的事和书（paths[].refs）、后来怎样（outcomeRefs）、回应它的书，
  // 以及别国的同类问题（theme 相同）
  const refsOf = q => [...(q.from || []), ...(q.paths || []).flatMap(p => p.refs || []), ...(q.outcomeRefs || []), ...answersOf(q).map(x => x.id)];
  const themeMates = q => (q.theme ? current.filter(x => x.theme === q.theme && x.id !== q.id) : []);
  // 点问题：它和整条链；点书：它回应的问题和引出问题的事；点引出过问题的事件：它引出的问题和回应这些问题的书
  function chainOf(e) {
    if (e.from) return [...new Set([e.id, ...refsOf(e), ...themeMates(e).map(x => x.id)])].map(byId).filter(Boolean);
    if (e.answers) { const qs = e.answers.map(byId).filter(Boolean); return [...new Set([e, ...qs, ...qs.flatMap(q => (q.from || []).map(byId))])].filter(Boolean); }
    const qs = problemsFrom(e);
    if (qs.length) return [...new Set([e, ...qs, ...qs.flatMap(answersOf)])];
    return null;
  }
  // 连线带方向：事件 → 问题 → 思想。引出问题的事（from）箭头指向问题；出路里的事和书、回应它的书，箭头从问题指出去
  const D_ARROW = () => 1.6 * (L.K ? Math.max(1, L.K / 0.4) : 1);   // 箭头长度（世界坐标），盘越大箭头跟着大
  function arrowize(path, reverse, kind) {
    const pts = reverse ? path.slice().reverse() : path.slice();
    // 末端让出棋子的位置，箭头才不被棋子挡住
    let trim = 1.2;
    while (pts.length > 2 && trim > 0) { const [a, b] = [pts[pts.length - 2], pts[pts.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > trim) { pts[pts.length - 1] = [b[0] + (a[0] - b[0]) * trim / l, b[1] + (a[1] - b[1]) * trim / l]; trim = 0; } else { pts.pop(); trim -= l; } }
    const [a, b] = [pts[pts.length - 2], pts[pts.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], v = [-u[1], u[0]];
    const head = [[b[0] - u[0] * D_ARROW() + v[0] * D_ARROW() * 0.6, b[1] - u[1] * D_ARROW() + v[1] * D_ARROW() * 0.6], b, [b[0] - u[0] * D_ARROW() - v[0] * D_ARROW() * 0.6, b[1] - u[1] * D_ARROW() - v[1] * D_ARROW() * 0.6]];
    return [{ path: pts, kind }, { path: head, kind, head: true }];
  }
  function linksOf(e) {
    const out = [], seen = new Set();
    const add = (itemId, q, kind) => { const k = itemId + '>' + q.id; if (seen.has(k)) return; seen.add(k); const path = L.linkPath && L.linkPath(itemId, q.id); if (path) out.push(...arrowize(path, kind !== 'cause', kind)); };
    const whole = q => { (q.from || []).forEach(id => add(id, q, 'cause')); (q.paths || []).flatMap(p => p.refs || []).forEach(id => { if (!(q.from || []).includes(id)) add(id, q, 'path'); }); (q.outcomeRefs || []).forEach(id => add(id, q, 'path')); answersOf(q).forEach(w => add(w.id, q, 'answer')); };
    if (e.from) {
      whole(e);
      for (const m of themeMates(e)) { const path = L.themePath && L.themePath(e.id, m.id); if (path) out.push({ path, kind: 'theme' }); }
    } else if (e.answers) e.answers.map(byId).filter(Boolean).forEach(q => { (q.from || []).forEach(id => add(id, q, 'cause')); add(e.id, q, 'answer'); });
    else problemsFrom(e).forEach(q => { add(e.id, q, 'cause'); answersOf(q).forEach(w => add(w.id, q, 'answer')); });
    return out;
  }
  const strandName = new Map((pack.strands || []).map(s => [s.id, s.name]));
  const SN = (pack.strands || []).map(s => s.name);   // 道名（如 事件 / 问题 / 思想），侧栏标题用
  const itemBtn = (x, cur) => `<li><button data-id="${esc(x.id)}"${x.id === cur ? ' aria-current="true"' : ''}><b>${x.year}</b> ${esc(x.author ? x.author + x.title : x.title)}<small>${esc(regionName.get(x.region))}</small></button></li>`;
  const listOf = (title, xs, cur) => (xs.length ? `<h3>${esc(title)}</h3><ol class="group chain">${xs.map(x => itemBtn(x, cur)).join('')}</ol>` : '');
  // 问题卡：困境（具体人的境况）/ 出路（几条并列，各写走没走通）/ 后来怎样；另列引出它的事、别国的同类问题
  const RESULT = { yes: '走通了', part: '走通一半', no: '没走通' };
  const themeName = new Map((pack.themes || []).map(t => [t.id, t.name]));
  function problemCard(e, when, src) {
    const ids = xs => (xs || []).map(byId).filter(Boolean);
    const others = answersOf(e).filter(w => !(e.paths || []).some(p => (p.refs || []).includes(w.id)));
    return `<button class="close" aria-label="关闭">×</button>
      <h2>${esc(e.title)}</h2>
      <p class="meta">${e.year}${e.to ? '–' + e.to : ''} 年 · ${esc(regionName.get(e.region))} · ${esc(strandName.get(e.strand) || '')}</p>
      ${e.verified ? '' : '<p class="todo">待核对</p>'}
      <h3 class="sec">困境</h3><p class="plight">${esc(e.plight)}</p>
      <h3 class="sec">出路</h3>
      ${e.paths.slice().sort((a, b) => (parseInt(a.years) || 0) - (parseInt(b.years) || 0)).map(p => `<div class="path r-${esc(p.result)}"><p class="ph"><b>${esc(p.name)}</b><span class="res">${RESULT[p.result] || ''}</span></p><p class="py">${esc(p.years || '')}</p><p>${esc(p.text || '')}</p>${ids(p.refs).length ? `<ol class="group chain">${ids(p.refs).map(x => itemBtn(x)).join('')}</ol>` : ''}</div>`).join('')}
      <h3 class="sec">后来怎样</h3><p>${esc(e.outcome)}</p>${ids(e.outcomeRefs).length ? `<ol class="group chain">${ids(e.outcomeRefs).map(x => itemBtn(x)).join('')}</ol>` : ''}
      ${listOf(`由这些${SN[0]}引出`, ids(e.from))}
      ${listOf(`其他回应它的${SN[2]}`, others)}
      ${themeMates(e).length ? listOf(`别国的同类${SN[1]}（${themeName.get(e.theme) || ''}）`, themeMates(e)) : ''}
      ${src.length ? `<p class="src">参考：${src.map(s => esc(s.name)).join('；')}（未逐条核对）</p>` : '<p class="src">出处：暂无</p>'}`;
  }
  function renderSide(e) {
    const side = $('side');
    if (!e) { side.hidden = true; side.classList.remove('flip'); document.body.classList.remove('has-side'); return; }
    side.hidden = false; document.body.classList.add('has-side');
    const when = e.month ? `${e.year} 年 ${e.month} 月` : `${e.year} 年`;
    const src = (e.sources || []).filter(s => s && s.name);
    let h = `<button class="close" aria-label="关闭">×</button>
      <h2>${esc(e.author ? e.author + e.title : e.title)}</h2>
      <p class="meta">${esc(when)} · ${esc(e.place || '')}${e.place ? ' · ' : ''}${esc(regionName.get(e.region))}${e.strand ? ' · ' + esc(strandName.get(e.strand)) : e.kind ? ' · ' + esc(kindName.get(e.kind)) : ''}</p>
      ${e.verified ? '' : '<p class="todo">待核对</p>'}
      <p>${esc(e.text)}</p>
      ${src.length ? `<p class="src">出处：${src.map(s => s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>` : esc(s.name)).join('；')}</p>` : '<p class="src">出处：暂无</p>'}`;
    if (e.paths) h = problemCard(e, when, src);
    else if (e.from) h += listOf(`由这些${SN[0]}引出`, e.from.map(byId).filter(Boolean)) + listOf(`回应它的${SN[2]}`, answersOf(e));
    else if (e.answers) { const qs = e.answers.map(byId).filter(Boolean); h += listOf(`回应的${SN[1]}`, qs) + listOf(`${SN[1]}由这些${SN[0]}引出`, qs.flatMap(q => (q.from || []).map(byId)).filter(Boolean)); }
    else if (problemsFrom(e).length) h += listOf(`引出的${SN[1]}`, problemsFrom(e));
    if (e.group) {
      const mates = board.groupCells(e.group).map(d => d.event);
      h += `<h3>${esc(groupName.get(e.group))} · ${mates.length} 件</h3><ol class="group">${mates.map((x, i) =>
        `<li><button data-id="${esc(x.id)}"${x.id === e.id ? ' aria-current="true"' : ''}><i class="seq">${i + 1}</i><b>${x.year}${x.month ? '.' + x.month : ''}</b> ${esc(x.title)}<small>${esc(regionName.get(x.region))}</small></button></li>`).join('')}</ol>`;
    }
    // 圆盘上点棋子镜头不动：同组或同链的事不在画面里时，由用户决定要不要拉远看整组
    const mates = L.mode === 'disc' ? (sel && sel.chain ? [...sel.chain].map(id => L.byEvent.get(id)).filter(Boolean) : e.group ? board.groupCells(e.group) : []) : [];
    if (mates.length > 1) h = h.replace('</h2>', '</h2><button class="showall">在盘上显示整组（' + mates.length + ' 件）</button>');
    side.innerHTML = h;
    side.querySelector('.close').onclick = () => select(null);
    const sa = side.querySelector('.showall');
    if (sa) sa.onclick = () => { framed = null; buildLabels(); const r = side.getBoundingClientRect(), wide = innerWidth > 640;
      const top = ($('era') && $('era').getClientRects().length ? $('era').getBoundingClientRect().bottom : 100) + 16;   // 时期条下面
      const flip = side.classList.contains('flip');
      board.frame(mates, wide ? (flip ? [r.right + 30, top, innerWidth - 30, innerHeight - 30] : [ui.legend.getBoundingClientRect().right + 30, top, r.left - 30, innerHeight - 30])
        : (flip ? [20, r.bottom + 20, innerWidth - 20, innerHeight - 20] : [20, 150, innerWidth - 20, r.top - 20])); };
    side.querySelectorAll('.group button').forEach(b => { b.onclick = () => select(current.find(x => x.id === b.dataset.id), { fly: L.mode !== 'disc' }); });
    // 手机的底部抽屉：新开的卡片从顶上看起（标题、说明、按钮）；电脑侧栏里把当前这件滚进来
    if (innerWidth <= 640) side.scrollTop = 0; else side.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }

  addEventListener('keydown', ev => { if (ev.key === 'Escape') select(null); });
  $('t-ticks').onchange = ev => board.toggle('ticks', ev.target.checked);
  $('t-borders').onchange = ev => board.toggle('borders', ev.target.checked);
  $('t-periods').onchange = ev => { board.toggle('periods', ev.target.checked); buildLabels(); };
  $('t-test').onchange = () => { build(); if (sel && sel.eventId && !L.byEvent.has(sel.eventId)) select(null); };
  $('reset').onclick = () => board.resetAll();
  $('rot-l').onclick = () => board.rotate(-45);
  $('rot-r').onclick = () => board.rotate(45);
  let wasPortrait = portrait();
  addEventListener('resize', () => { if (portrait() !== wasPortrait) { wasPortrait = portrait(); build(); } else placeLabels(); });

  // 告诉引擎界面挡住了哪几条边，"整个环"就摆在剩下的地方
  // 侧栏开着时右边也让出来（圆盘整个挪到侧栏左边）
  const setInsets = () => board.setInsets(innerWidth > 640 ? { left: 262, top: 120, right: 8 } : { left: 8, top: 92, right: 8 });
  setInsets();
  addEventListener('resize', setInsets);
  addEventListener('resize', () => fitEra && renderLegend());   // 时间轴宽度变了，重新量字
  build();
  window.__app = { pack, get events() { return current; }, get layout() { return L; }, select: id => select(current.find(x => x.id === id), { fly: false }) };
  board.artReady.then(() => document.body.classList.add('ready'));  // 棋子底座上好色再算就绪
}

main().catch(err => {
  console.error(err);
  $('msg').textContent = '载入失败：' + err.message;
  $('msg').hidden = false;
});
