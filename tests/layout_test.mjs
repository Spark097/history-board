// 布局检查（纯函数，不开浏览器）。默认的放射盘每个包跑一遍；旧的跑道环（?layout=lanes）横、竖各跑一遍；c19 再加 1000 条测试数据。
//   node tests/layout_test.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { layout, testEvents, items, S3, R, STEP } from '../web/engine/layout.js';
const load = (id, f) => JSON.parse(readFileSync(new URL(`../web/packs/${id}/${f}`, import.meta.url)));
const errors = [];
const ok = (good, msg) => { if (!good) errors.push(msg); };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

function check(name, pack, events, portrait) {
  const L = layout(pack, events, { portrait, mode: 'lanes' });
  const tag = `${name}（${portrait ? '竖' : '横'}）`;
  const ri = new Map(pack.regions.map((r, i) => [r.id, i]));
  const gi = new Map((pack.groups || []).map((g, i) => [g.id, i]));

  // 1. 每年恰好一格路面；其余每一格都是一件事（没有就是没有）；每件事恰好一格，在它那一年
  ok(L.cells.filter(d => d.road).length === L.ncol, `${tag}：路面格数不等于年数`);
  ok(L.cells.every(d => d.road || d.event), `${tag}：有既不是路面也没有事件的空格`);
  const seen = new Map();
  for (const d of L.cells) if (d.event) { ok(!seen.has(d.event.id), `${tag}：事件 ${d.event.id} 占了两格`); seen.set(d.event.id, d); }
  ok(seen.size === events.length, `${tag}：${events.length} 条事件只放进了 ${seen.size} 格`);
  for (const e of events) { const d = seen.get(e.id); ok(d && d.year === e.year, `${tag}：事件 ${e.id} 不在 ${e.year} 年那一摞`); }

  // 2. 没有两格重叠：任意两格中心距离 ≥ √3（六边形外接圆半径 1 时正好贴边）
  const G = 4, grid = new Map(), key = (x, y) => Math.floor(x / G) + ',' + Math.floor(y / G);
  for (const d of L.cells) { const k = key(d.x, d.y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(d); }
  let minD = Infinity;
  for (const d of L.cells) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    for (const o of grid.get(Math.floor(d.x / G) + dx + ',' + (Math.floor(d.y / G) + dy)) || []) if (o !== d) minD = Math.min(minD, Math.hypot(d.x - o.x, d.y - o.y));
  }
  ok(minD >= S3 * R - 1e-6, `${tag}：有两格重叠，最近中心距 ${minD}`);

  // 3. 一摞里上下相邻两格中心距 = √3；4. 排序：区域 → 事件组 → 月份
  for (const col of L.stacks) {
    // 同一圈车道里相邻两行贴边；车道之间至少隔一格
    for (let k = 2; k < col.length; k++) if (col[k].region === col[k - 1].region) ok(near(Math.hypot(col[k].x - col[k - 1].x, col[k].y - col[k - 1].y), S3 * R), `${tag}：${col[0].year} 年第 ${k} 格和上一格不贴边`);
    for (let k = 1; k < col.length; k++) { const l = L.lanes.find(l => l.region === col[k].region); ok(col[k].r >= l.row0 - 1e-9 && col[k].r < l.row0 + l.rows - 1e-9, `${tag}：${col[0].year} 年 ${col[k].event.id} 不在 ${l.region} 那圈车道里`); }
    for (let k = 2; k < col.length; k++) {
      const a = col[k - 1].event, b = col[k].event;
      const ka = [ri.get(a.region), gi.get(a.group) ?? Infinity, a.month ?? 13], kb = [ri.get(b.region), gi.get(b.group) ?? Infinity, b.month ?? 13];
      const cmp = ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2];
      ok(cmp <= 0, `${tag}：${col[0].year} 年里 ${a.id} 和 ${b.id} 的先后不对`);
    }
  }
  // 5. 路面首尾相接成环：相邻年份的路面隔 1.5（弯道上偶数列在里圈正好 1.5，奇数列略宽），首尾之间留出接口
  const road = L.stacks.map(col => col[0]);
  for (let c = 1; c < road.length; c++) {
    const d = Math.hypot(road[c].x - road[c - 1].x, road[c].y - road[c - 1].y);
    ok(d > STEP && d < 2.2, `${tag}：${road[c].year} 年路面和上一年隔 ${d.toFixed(3)}`);
  }
  const seam = Math.hypot(road[0].x - road.at(-1).x, road[0].y - road.at(-1).y);
  ok(road.length < 3 || seam > 2 * STEP, `${tag}：首尾接口太窄（${seam.toFixed(2)}）`);
  // 顺时针：路面绕环心转的总角度 ≈ -2π（接口除外）
  let turn = 0;
  for (let c = 1; c < road.length; c++) {
    const a0 = Math.atan2(road[c - 1].y - L.center[1], road[c - 1].x - L.center[0]), a1 = Math.atan2(road[c].y - L.center[1], road[c].x - L.center[0]);
    turn += ((a1 - a0 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  }
  ok(road.length < 10 || (turn < -1.7 * Math.PI && turn > -2 * Math.PI), `${tag}：跑道不是顺时针走一圈（转了 ${(turn / Math.PI).toFixed(2)}π）`);
  // 起点：横屏在左边中间，竖屏在顶上中间
  const b = L.bounds, rx = road.map(d => d.x), ry = road.map(d => d.y);
  if (portrait) ok(road[0].y > Math.max(...ry) - 2 && Math.abs(road[0].x - L.center[0]) < 3, `${tag}：起点不在顶上中间`);
  else ok(road[0].x < Math.min(...rx) + 2 && Math.abs(road[0].y - L.center[1]) < 3, `${tag}：起点不在左边中间`);

  // 6. cellAt 和格子一致；超出这一摞的位置也能算（以后放思想家、问题零件）
  for (const col of L.stacks) for (const d of col) {
    const p = L.cellAt(d.year, d.r);
    ok(near(p.x, d.x) && near(p.y, d.y), `${tag}：cellAt(${d.year}, ${d.r}) 不对`);
  }
  ok(L.cellAt(L.y0 - 1) === null, `${tag}：范围外的 cellAt 应返回 null`);
  const extra = L.cellAt(L.y0, Math.ceil(L.maxRow) + 1);
  ok(extra && L.cells.every(d => Math.hypot(d.x - extra.x, d.y - extra.y) > 1e-6), `${tag}：摞外的下一个位置不该和已有格子重合`);
  // 7. 区域名的空位不能压在格子上
  for (const k of L.clusters) for (const s of k.spots) ok(L.cells.every(d => Math.hypot(d.x - s.x, d.y - s.y) > S3 * R * 0.99), `${tag}：${k.year} 年 ${k.region} 的区域名位置压在格子上`);
  // 时期带：在环内侧，不压格子（离任何格子中心都超过一个外接圆半径），也不压年份标签
  const nP = (pack.periods || []).filter(p => p.to > L.y0 && p.from < L.y1).length;
  ok(L.periods.length === nP, `${tag}：本包范围内有 ${nP} 个时期，只画出 ${L.periods.length} 个`);
  for (const p of L.periods) {
    ok(p.polygon.every(([x, y]) => L.cells.every(d => Math.hypot(d.x - x, d.y - y) > R * 1.05)), `${tag}：时期 ${p.id} 的带子压在格子上`);
    const marks = Array.from({ length: L.ncol }, (_, c) => L.yearMark(c));
    ok(p.polygon.every(([x, y]) => marks.every(m => Math.hypot(m.x - x, m.y - y) > 0.6)), `${tag}：时期 ${p.id} 的带子压在年份标签上`);
  }
  if (!portrait) console.log(`[${name}] ${events.length} 条，${L.ncol} 年，最高一摞 ${L.maxStack} 件，环 ${(b.maxX - b.minX).toFixed(0)}×${(b.maxY - b.minY).toFixed(0)}`);
}

// 放射盘：每件事一格、在它那一年的圈上、在它区域的扇形里；格子不重叠；时期条和区域名不压格子
function checkDisc(name, pack, events) {
  const L = layout(pack, events);
  const tag = `${name}（放射盘）`;
  ok(L.mode === 'disc', `${tag}：默认布局不是放射盘`);
  ok(L.cells.filter(d => d.road).length === L.ncol, `${tag}：年份路格数不等于年数`);
  const seen = new Map();
  for (const d of L.cells) if (d.event) { ok(!seen.has(d.event.id), `${tag}：事件 ${d.event.id} 占了两格`); seen.set(d.event.id, d); }
  ok(seen.size === events.length, `${tag}：${events.length} 条事件只放进了 ${seen.size} 格`);
  const road = new Map(L.cells.filter(d => d.road).map(d => [d.year, d]));
  const th = d => { let a = Math.PI - Math.atan2(d.y, d.x); return ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); };
  const inArc = (a, a0, a1) => { const w = x => ((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return w(a - a0) <= w(a1 - a0) + 1e-9; };
  for (const e of events) {
    const d = seen.get(e.id); if (!d) continue;
    ok(near(Math.hypot(d.x, d.y), Math.hypot(road.get(e.year).x, road.get(e.year).y), 1e-6), `${tag}：事件 ${e.id} 不在 ${e.year} 年那一圈上`);
    const s = L.sectors.find(s => s.region === e.region);
    ok(s && inArc(th(d), s.a0, s.a1), `${tag}：事件 ${e.id} 不在 ${e.region} 的扇形里`);
    // 扇形分了子道：事件、问题、思想各在自己那一份里
    const n = (pack.strands || []).length, split = events.some(x => x.region === e.region && x.strand && x.strand !== pack.strands[0].id);
    if (s && split) { const i = pack.strands.findIndex(x => x.id === (e.strand || pack.strands[0].id)), w = (s.a1 - s.a0) / n; ok(inArc(th(d), s.a0 + w * i, s.a0 + w * (i + 1)), `${tag}：${e.id} 不在 ${e.region} 扇形的第 ${i + 1} 条子道里`); }
  }
  const ev = L.cells.filter(d => d.event);
  let minD = Infinity;
  for (let i = 0; i < ev.length; i++) for (let j = i + 1; j < ev.length; j++) minD = Math.min(minD, Math.hypot(ev[i].x - ev[j].x, ev[i].y - ev[j].y));
  ok(ev.length < 2 || minD >= S3 * R - 1e-6, `${tag}：有两格重叠，最近中心距 ${minD.toFixed(3)}`);
  for (const k of L.clusters) for (const s of k.spots) ok(ev.every(d => Math.hypot(d.x - s.x, d.y - s.y) > S3 * R * 0.99), `${tag}：${k.region} 的区域名位置压在格子上`);
  const nP = (pack.periods || []).filter(p => p.to > L.y0 && p.from < L.y1).length;
  ok(L.periods.length === nP, `${tag}：本包范围内有 ${nP} 个时期，只画出 ${L.periods.length} 个`);
  for (const p of L.periods) ok(p.polygon.every(([x, y]) => ev.every(d => Math.hypot(d.x - x, d.y - y) > R * 1.05)), `${tag}：时期 ${p.id} 的条子压在格子上`);
  // ① 年份等距：相邻两年的圈厚都一样（误差 < 5%），半径 = R0 + (年 − 起始年)·K
  const rr = L.cells.filter(d => d.road).sort((a, b) => a.year - b.year).map(d => Math.hypot(d.x, d.y));
  const th0 = (rr[rr.length - 1] - rr[0]) / (rr.length - 1);
  ok(rr.every((r, i) => i === 0 || Math.abs((r - rr[i - 1]) - th0) < th0 * 0.05), `${tag}：每一年的圈厚不相等`);
  ok(Math.abs(rr[0] / (rr[rr.length - 1] + th0 / 2) - 1 / 3) < 0.05, `${tag}：圆心洞的半径不是盘径的 1/3（现在 ${(rr[0] / rr[rr.length - 1]).toFixed(2)}）`);
  // ③ 十年一道同心圆：范围里每个整十年都有一道，pack.keyYears 里的年份加粗
  const decs = []; for (let y = Math.ceil(L.y0 / 10) * 10; y <= L.y1; y += 10) decs.push(y);
  ok(L.rings && decs.every(y => L.rings.some(g => g.year === y)), `${tag}：缺十年同心圆`);
  for (const y of pack.keyYears || []) ok(L.rings.some(g => g.year === y && g.key), `${tag}：关键年份 ${y} 没有加粗的圈`);
  ok((L.rings || []).every(g => Math.abs(Math.hypot(g.path[0][0], g.path[0][1]) - rr[g.year - L.y0]) < 1e-6), `${tag}：同心圆不在那一年的圈上`);
  // ④ 同一扇区（子道）同一年的几件沿圆弧排开：半径差不到 1 格
  const grp = new Map();
  for (const d of ev) { const k = d.region + '|' + (d.event.strand || '') + '|' + d.year; if (!grp.has(k)) grp.set(k, []); grp.get(k).push(Math.hypot(d.x, d.y)); }
  for (const [k, list] of grp) ok(Math.max(...list) - Math.min(...list) < S3 * R, `${tag}：${k} 同年的几件沿半径叠开了`);
  // 问题线：有 to 的问题各有一道，从起始年那圈到 to 那圈，别的棋子不压在这一道上
  for (const e of events.filter(x => x.to > x.year)) {
    const bar = L.bars.find(x => x.id === e.id);
    ok(bar, `${tag}：问题 ${e.id} 没有画出时段`);
    if (bar) { const r1 = Math.hypot(...bar.path[1]), want = Math.hypot(road.get(Math.min(e.to, L.y1)).x, road.get(Math.min(e.to, L.y1)).y); ok(near(r1, want, 1e-6), `${tag}：问题 ${e.id} 的时段没有画到 ${e.to} 年`); }
  }
  // 合流、分裂：pack.regionHistory 每条都画出来
  ok(L.history.length === (pack.regionHistory || []).filter(h => L.sectors.some(s => s.region === h.region)).length, `${tag}：合流 / 分裂没有全画出来`);
  // 聚焦：被点的扇形至少占一半；盘的大小（K）不变；每件事仍在自己那一年的圈上、自己的扇形里
  const fr = L.sectors.slice().sort((a, b) => b.a1 - b.a0 - (a.a1 - a.a0))[L.sectors.length - 1].region;
  const F = layout(pack, events, { focus: fr }), fs = F.sectors.find(s => s.region === fr);
  ok(Math.abs(F.K - L.K) < 1e-9, `${tag}：聚焦后盘的大小变了`);
  ok(fs.a1 - fs.a0 >= (2 * Math.PI - 0.55) * 0.5 - 1e-6, `${tag}：聚焦的扇形不到一半`);
  ok(events.every(e => { const d = F.byEvent.get(e.id), s2 = F.sectors.find(s => s.region === e.region); return d && near(Math.hypot(d.x, d.y), Math.hypot(road.get(e.year).x, road.get(e.year).y), 1e-6) && inArc(th(d), s2.a0, s2.a1); }), `${tag}：聚焦后有事件跑出了自己的圈或扇形`);
  const b = L.bounds;
  console.log(`[${name}] 放射盘：${events.length} 条，${L.sectors.length} 个扇形，盘径 ${(b.maxX - b.minX).toFixed(0)}`);
}

for (const id of readdirSync(new URL('../web/packs/', import.meta.url), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name)) {
  const pack = load(id, 'pack.json'), events = items(pack, load(id, 'events.json'));
  checkDisc(id, pack, events);
  if (id === 'c19') checkDisc(id + ' + 测试数据', pack, events.concat(testEvents(pack)));
  for (const portrait of [false, true]) {
    check(id, pack, events, portrait);
    if (id === 'c19') check(id + ' + 测试数据', pack, events.concat(testEvents(pack)), portrait);
  }
}
const p = load('c19', 'pack.json');
ok(JSON.stringify(testEvents(p)) === JSON.stringify(testEvents(p)), '测试数据两次生成不一样');

// 引擎里不许写死任何世纪：不能出现四位数年份、c19 的区域 id 或名称、类别名
const words = [...p.regions.flatMap(r => [r.name, `'${r.id}'`, `"${r.id}"`]), ...p.kinds.map(k => k.name)];
for (const f of readdirSync(new URL('../web/engine/', import.meta.url))) {
  const src = readFileSync(new URL(`../web/engine/${f}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  const years = src.match(/\b(1[5-9][0-9]{2}|20[0-9]{2})\b/g);
  ok(!years, `engine/${f} 里出现了年份常量 ${years}`);
  for (const w of words) ok(!src.includes(w), `engine/${f} 里出现了内容包的字眼 ${w}`);
}

if (errors.length) { console.error(errors.slice(0, 30).join('\n')); console.error(`布局检查：${errors.length} 处不通过`); process.exit(1); }
console.log('布局检查：通过');
