// 界面：载入内容包、顶部开关、侧栏（手机上是底部抽屉）、HTML 标签层（年份、区域名）。
import { layout, testEvents } from './layout.js';
import { createBoard, regionBase, darken } from './board.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJSON = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}：${r.status}`); return r.json(); };

async function main() {
  const index = await getJSON('packs/index.json');
  const want = new URLSearchParams(location.search).get('pack') || index.default || index.packs[0].id;
  if (!/^[\w-]+$/.test(want)) throw new Error('包名不对');
  const base = `packs/${want}/`;
  const [pack, { events }] = await Promise.all([getJSON(base + 'pack.json'), getJSON(base + 'events.json')]);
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
  window.__board = board;

  let current = events;
  let L = null;
  const portrait = () => innerWidth < innerHeight;
  function build() {
    current = $('t-test').checked ? events.concat(tests) : events;
    L = layout(pack, current, { portrait: portrait() });
    board.setLayout(L);
    buildLabels();
    $('stat').textContent = `${current.length} 件 · 最高一摞 ${L.maxStack} 件`;
  }

  // ---------- 标签层：HTML，跟着相机投影，模型挡不住 ----------
  // 年份：每十年一个，写在路面朝环内一侧（环内是空的，不会和格子挤）；首尾两年也标出来。
  // 区域名：写在每一簇格子旁边的空位上；全景用单字简称，放大到能看见模型时用全名；放不下就不显示（规则四）。
  let sel = null;
  let years = [], regs = [], pds = [], nos = [];
  const regionOf = new Map(pack.regions.map(r => [r.id, r]));
  const ink = r => `rgb(${darken(darken(regionBase(r))).join(',')})`;
  function buildLabels() {
    const box = $('labels');
    years = [];
    for (let c = 0; c < L.ncol; c++) {
      const y = L.y0 + c;
      if (y % 10 === 0 || c === 0 || c === L.ncol - 1) { const m = L.yearMark(c); years.push({ text: String(y), p: [m.x, m.y, 0], edge: c === 0 || c === L.ncol - 1 }); }
    }
    regs = L.clusters.map(k => ({ k, r: regionOf.get(k.region), spots: k.spots.map(s => [s.x, s.y, 0.3]) }));
    // 时期名写在带子中间；起止年份小一号跟在后面，超出本包范围的一端加箭头
    pds = $('t-periods').checked ? L.periods.map(p => ({ spots: p.spots, name: p.name,
      span: `${p.cutStart ? '← ' : ''}${p.from}–${p.to}${p.cutEnd ? ' →' : ''}` })) : [];
    // 选中事件组时，每格头上一个编号，和侧栏列表、路线的先后一致
    nos = sel && sel.group ? board.groupCells(sel.group).map((d, i) => ({ d, n: i + 1, me: d.event.id === sel.eventId })) : [];
    box.innerHTML = nos.map(l => `<span class="lab seq${l.me ? ' me' : ''}">${l.n}</span>`).join('')
      + years.map(l => `<span class="lab yr${l.edge ? ' edge' : ''}">${esc(l.text)}</span>`).join('')
      + pds.map(l => `<span class="lab pd">${esc(l.name)}<small>${esc(l.span)}</small></span>`).join('')
      + regs.map(l => `<span class="lab rg" style="color:${ink(l.r)}"></span>`).join('');
    const spans = [...box.querySelectorAll('.lab')];
    nos.forEach((l, i) => { l.el = spans[i]; });
    const rest = spans.slice(nos.length);
    years.forEach((l, i) => { l.el = rest[i]; });
    pds.forEach((l, i) => { l.el = rest[years.length + i]; });
    regs.forEach((l, i) => { l.el = rest[years.length + pds.length + i]; l.text = ''; });
    placeLabels();
  }
  let raf = 0;
  function placeLabels() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const w = innerWidth, h = innerHeight, fs = w <= 640 ? 11 : 12, full = board.modelsVisible();
      // 屏幕上按 24px 分格记已占的矩形，用来判断两个标签会不会叠在一起
      const G = 24, grid = new Map();
      const cellsOf = (a) => { const out = []; for (let gx = Math.floor(a[0] / G); gx <= Math.floor(a[2] / G); gx++) for (let gy = Math.floor(a[1] / G); gy <= Math.floor(a[3] / G); gy++) out.push(gx + ',' + gy); return out; };
      const hit = a => cellsOf(a).some(k => (grid.get(k) || []).some(b => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]));
      const take = a => cellsOf(a).forEach(k => { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(a); });
      const onScreen = (x, y) => x > -40 && x < w + 40 && y > -20 && y < h + 20;
      const put = (el, x, y) => { el.style.display = ''; el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; };
      // 编号最先放、一定放（同一摞里挨得太近时上下错开一点），其他标签让着它
      for (const l of nos) {
        const [x, y] = board.project([l.d.x, l.d.y, board.heightOf(l.d) + 0.1]), a = [x - 10, y - 10, x + 10, y + 10];
        take(a); put(l.el, x, y);
      }
      for (const l of years) {
        const [x, y] = board.project(l.p), hw = 18, a = [x - hw, y - 9, x + hw, y + 9];
        if (!onScreen(x, y) || hit(a)) { l.el.style.display = 'none'; continue; }
        take(a); put(l.el, x, y);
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
          const a = [x - hw, y - hh, x + hw, y + hh];
          if (!onScreen(x, y) || hit(a)) continue;
          take(a); put(l.el, x, y); placed = true; break;
        }
        if (!placed) l.el.style.display = 'none';
      }
      for (const l of regs) {
        const text = full ? l.r.name : (l.r.short || l.r.name);
        if (text !== l.text) { l.el.textContent = text; l.text = text; }
        const hw = (text.length * fs) / 2 + 2, hh = fs / 2 + 2;
        let placed = false;
        for (const s of l.spots) {
          const [x, y] = board.project(s), a = [x - hw, y - hh, x + hw, y + hh];
          if (!onScreen(x, y) || hit(a)) continue;
          take(a); put(l.el, x, y); placed = true; break;
        }
        if (!placed) l.el.style.display = 'none';
      }
    });
  }

  // ---------- 选择与侧栏 ----------
  function select(e, { fly = false } = {}) {
    if (!e) { sel = null; board.select(null); renderSide(null); buildLabels(); return; }
    sel = { group: e.group || null, eventId: e.id };
    board.select(sel);
    renderSide(e);
    const cell = L.byEvent.get(e.id);
    // 侧栏（手机上是底部抽屉）以外能看见沙盘的那块区域
    const r = $('side').getBoundingClientRect(), wide = innerWidth > 640;
    const box = wide ? [30, 80, r.left - 30, innerHeight - 30] : [20, 100, innerWidth - 20, r.top - 50];
    if (fly) board.flyTo(cell);
    else if (e.group) board.frame(board.groupCells(e.group), box);   // 有事件组：整组都放进画面
    else board.showInside(cell, box);
    buildLabels();
  }
  function renderSide(e) {
    const side = $('side');
    if (!e) { side.hidden = true; document.body.classList.remove('has-side'); return; }
    side.hidden = false; document.body.classList.add('has-side');
    const when = e.month ? `${e.year} 年 ${e.month} 月` : `${e.year} 年`;
    const src = (e.sources || []).filter(s => s && s.name);
    let h = `<button class="close" aria-label="关闭">×</button>
      <h2>${esc(e.title)}</h2>
      <p class="meta">${esc(when)} · ${esc(e.place || '')}${e.place ? ' · ' : ''}${esc(regionName.get(e.region))}${e.kind ? ' · ' + esc(kindName.get(e.kind)) : ''}</p>
      ${e.verified ? '' : '<p class="todo">待核对</p>'}
      <p>${esc(e.text)}</p>
      ${src.length ? `<p class="src">出处：${src.map(s => s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>` : esc(s.name)).join('；')}</p>` : '<p class="src">出处：暂无</p>'}`;
    if (e.group) {
      const mates = board.groupCells(e.group).map(d => d.event);
      h += `<h3>${esc(groupName.get(e.group))} · ${mates.length} 件</h3><ol class="group">${mates.map((x, i) =>
        `<li><button data-id="${esc(x.id)}"${x.id === e.id ? ' aria-current="true"' : ''}><i class="seq">${i + 1}</i><b>${x.year}${x.month ? '.' + x.month : ''}</b> ${esc(x.title)}<small>${esc(regionName.get(x.region))}</small></button></li>`).join('')}</ol>`;
    }
    side.innerHTML = h;
    side.querySelector('.close').onclick = () => select(null);
    side.querySelectorAll('.group button').forEach(b => { b.onclick = () => select(current.find(x => x.id === b.dataset.id), { fly: true }); });
    side.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }

  addEventListener('keydown', ev => { if (ev.key === 'Escape') select(null); });
  $('t-ticks').onchange = ev => board.toggle('ticks', ev.target.checked);
  $('t-borders').onchange = ev => board.toggle('borders', ev.target.checked);
  $('t-periods').onchange = ev => { board.toggle('periods', ev.target.checked); buildLabels(); };
  $('t-test').onchange = () => { build(); if (sel && !L.byEvent.has(sel.eventId)) select(null); };
  $('reset').onclick = () => board.reset();
  let wasPortrait = portrait();
  addEventListener('resize', () => { if (portrait() !== wasPortrait) { wasPortrait = portrait(); build(); } else placeLabels(); });

  build();
  window.__app = { pack, get events() { return current; }, get layout() { return L; }, select: id => select(current.find(x => x.id === id), { fly: false }) };
  document.body.classList.add('ready');
}

main().catch(err => {
  console.error(err);
  $('msg').textContent = '载入失败：' + err.message;
  $('msg').hidden = false;
});
