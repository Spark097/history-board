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
  function build() {
    current = $('t-test').checked ? events.concat(tests) : events;
    L = layout(pack, current);
    board.setLayout(L);
    buildLabels();
    $('stat').textContent = `${current.length} 件 · 最高一列 ${L.maxRows} 格`;
  }

  // ---------- 标签层：年份（十年一标）和左侧区域名，HTML，跟着相机投影 ----------
  // 区域名在左侧排成一列：太挤时上下推开、保持顺序；名字前是该区域的颜色色块，靠颜色和顺序对上带子（不画连线）
  let years = [], regs = [];
  function buildLabels() {
    const box = $('labels');
    years = []; regs = [];
    for (let y = L.y0; y <= L.y1; y++) if (y % 10 === 0) years.push({ text: String(y), p: [1.5 * (y - L.y0), board.TICK_Y + 2.2, 0] });
    for (const r of pack.regions) {
      const b = L.band(r.id, L.y0);
      regs.push({ text: r.name, color: `rgb(${darken(regionBase(r)).join(',')})`, p: [b.x - 1.1, (b.yTop + b.yBottom) / 2, 0.3] });
    }
    box.innerHTML = years.map(l => `<span class="lab yr">${esc(l.text)}</span>`).join('') + regs.map(l => `<span class="lab rg"><svg class="sw" viewBox="-1 -0.9 2 1.8" aria-hidden="true"><polygon points="1,0 .5,.87 -.5,.87 -1,0 -.5,-.87 .5,-.87" fill="${l.color}"/></svg>${esc(l.text)}</span>`).join('');
    const spans = box.querySelectorAll('.lab');
    years.forEach((l, i) => { l.el = spans[i]; });
    regs.forEach((l, i) => { l.el = spans[years.length + i]; });
    // 整列左对齐：色块排成一条竖线，名字跟在后面
    const wmax = Math.max(...regs.map(l => l.el.offsetWidth));
    regs.forEach(l => { l.el.style.width = wmax + 'px'; });
    board.setLeftPad(wmax + 30);
    placeLabels();
  }
  let raf = 0;
  function placeLabels() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const w = innerWidth, h = innerHeight;
      const show = (l, x, y) => {
        const off = x < -80 || x > w + 80 || y < -20 || y > h + 20;
        l.el.style.display = off ? 'none' : '';
        if (!off) l.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      };
      // 年份：相邻两个太近就隔一个、隔四个显示
      const ys = years.map(l => board.project(l.p));
      const gap = ys.length > 1 ? Math.hypot(ys[1][0] - ys[0][0], ys[1][1] - ys[0][1]) : 99;
      const every = gap > 38 ? 1 : gap > 19 ? 2 : 5;
      years.forEach((l, i) => { if (i % every) l.el.style.display = 'none'; else show(l, ys[i][0], ys[i][1]); });
      // 区域名：一维推开
      const fs = w <= 640 ? 11 : 13, step = fs + 3;
      const pts = regs.map(l => board.project(l.p));
      const pos = pts.map(p => p[1]);
      for (let k = 0; k < 40; k++) {              // 反复推，直到相邻间距都 ≥ step
        let moved = false;
        for (let i = 1; i < pos.length; i++) {
          const d = pos[i] - pos[i - 1];
          if (d < step) { const m = (step - d) / 2; pos[i - 1] -= m; pos[i] += m; moved = true; }
        }
        if (!moved) break;
      }
      const lx = Math.min(...pts.map(p => p[0])) - 14;   // 名字右端对齐的竖线
      regs.forEach((l, i) => show(l, lx, pos[i]));
    });
  }

  // ---------- 选择与侧栏 ----------
  let sel = null;
  function select(e, { fly = false } = {}) {
    if (!e) { sel = null; board.select(null); renderSide(null); return; }
    sel = { group: e.group || null, eventId: e.id };
    board.select(sel);
    renderSide(e);
    if (fly) board.flyTo(L.byEvent.get(e.id));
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
      const mates = current.filter(x => x.group === e.group).sort((a, b) => a.year - b.year || (a.month ?? 13) - (b.month ?? 13));
      h += `<h3>${esc(groupName.get(e.group))} · ${mates.length} 件</h3><ol class="group">${mates.map(x =>
        `<li><button data-id="${esc(x.id)}"${x.id === e.id ? ' aria-current="true"' : ''}><b>${x.year}${x.month ? '.' + x.month : ''}</b> ${esc(x.title)}<small>${esc(regionName.get(x.region))}</small></button></li>`).join('')}</ol>`;
    }
    side.innerHTML = h;
    side.querySelector('.close').onclick = () => select(null);
    side.querySelectorAll('.group button').forEach(b => { b.onclick = () => select(current.find(x => x.id === b.dataset.id), { fly: true }); });
    side.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }

  addEventListener('keydown', ev => { if (ev.key === 'Escape') select(null); });
  $('t-ticks').onchange = ev => board.toggle('ticks', ev.target.checked);
  $('t-borders').onchange = ev => board.toggle('borders', ev.target.checked);
  $('t-test').onchange = () => { build(); if (sel && !L.byEvent.has(sel.eventId)) select(null); };
  $('reset').onclick = () => board.reset();
  addEventListener('resize', placeLabels);

  build();
  window.__app = { pack, get events() { return current; }, get layout() { return L; }, select: id => select(current.find(x => x.id === id), { fly: false }) };
  document.body.classList.add('ready');
}

main().catch(err => {
  console.error(err);
  $('msg').textContent = '载入失败：' + err.message;
  $('msg').hidden = false;
});
