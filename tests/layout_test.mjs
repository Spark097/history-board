// 布局检查（纯函数，不开浏览器）。对 c19 和 _test 两个包各跑一遍，c19 再加 1000 条测试数据跑一遍。
//   node tests/layout_test.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { layout, testEvents, decadeOf, S3, R } from '../web/engine/layout.js';
const load = (id, f) => JSON.parse(readFileSync(new URL(`../web/packs/${id}/${f}`, import.meta.url)));
const errors = [];
const ok = (good, msg) => { if (!good) errors.push(msg); };

function check(name, pack, events) {
  const L = layout(pack, events);
  const regions = pack.regions.map(r => r.id);
  // 1. 每条事件恰好一格，没有两条事件同格
  const used = new Map();
  for (const cell of L.cells) if (cell.event) {
    ok(!used.has(cell.event.id), `${name}：事件 ${cell.event.id} 占了两格`);
    used.set(cell.event.id, cell);
  }
  ok(used.size === events.length, `${name}：${events.length} 条事件只放进了 ${used.size} 格`);
  for (const e of events) {
    const cell = used.get(e.id);
    ok(cell && cell.year === e.year && cell.region === e.region, `${name}：事件 ${e.id} 放错了列或区域`);
  }
  const pos = new Set();
  for (const cell of L.cells) { const k = cell.c + ':' + cell.r; ok(!pos.has(k), `${name}：格子 ${k} 重复`); pos.add(k); }

  // 2–4. 按列检查
  const by = new Map();
  for (const e of events) by.set(e.region + '|' + e.year, (by.get(e.region + '|' + e.year) || 0) + 1);
  for (let c = 0; c < L.ncol; c++) {
    const col = L.cells.filter(d => d.c === c).sort((a, b) => a.r - b.r);
    const year = L.y0 + c;
    col.forEach((d, i) => ok(d.r === i, `${name}：${year} 列第 ${i} 格的行号是 ${d.r}（中间有空行）`));
    for (let i = 1; i < col.length; i++) {
      const dist = Math.hypot(col[i].x - col[i - 1].x, col[i].y - col[i - 1].y);
      ok(Math.abs(dist - S3 * R) < 1e-6, `${name}：${year} 列第 ${i} 格和上一格距离 ${dist}，应为 √3`);
    }
    // 区域顺序 = pack.regions 的顺序，每个区域连成一段
    const seq = col.map(d => d.region).filter((r, i, a) => i === 0 || a[i - 1] !== r);
    ok(seq.join() === regions.join(), `${name}：${year} 列的区域顺序是 ${seq.join()}`);
    // 厚度 = 本十年里该区域最忙那一年的件数，至少 1
    for (const id of regions) {
      let m = 0;
      for (let y = Math.max(decadeOf(year), L.y0); y <= Math.min(decadeOf(year) + 9, L.y1); y++) m = Math.max(m, by.get(id + '|' + y) || 0);
      const n = col.filter(d => d.region === id).length;
      ok(n === Math.max(1, m), `${name}：${year} 列 ${id} 厚 ${n} 格，应为 ${Math.max(1, m)}`);
    }
  }
  // 相邻列错开半格：列 c 和 c+1 第 0 行
  if (L.ncol > 1) ok(Math.abs(L.cells.find(d => d.c === 1 && d.r === 0).y - (-S3 / 2)) < 1e-9, `${name}：奇数列没有下移半格`);
  // cellAt 能给任意区域 × 年份返回坐标，并和格子一致
  for (const id of regions) for (const y of [L.y0, L.y1]) {
    const p = L.cellAt(id, y), cell = L.cells.find(d => d.c === p.c && d.r === p.r);
    ok(cell && cell.region === id && cell.year === y && cell.x === p.x && cell.y === p.y, `${name}：cellAt(${id}, ${y}) 不对`);
  }
  ok(L.cellAt(regions[0], L.y0 - 1) === null, `${name}：范围外的 cellAt 应返回 null`);
  console.log(`[${name}] ${events.length} 条，${L.ncol} 列，最高一列 ${L.maxRows} 格`);
  return L;
}

for (const id of readdirSync(new URL('../web/packs/', import.meta.url), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name)) {
  const pack = load(id, 'pack.json'), { events } = load(id, 'events.json');
  check(id, pack, events);
  if (id === 'c19') check(id + ' + 测试数据', pack, events.concat(testEvents(pack)));
}
// 测试数据可复现
const p = load('c19', 'pack.json');
ok(JSON.stringify(testEvents(p)) === JSON.stringify(testEvents(p)), '测试数据两次生成不一样');

// 引擎里不许写死任何世纪：不能出现四位数年份、c19 的区域 id 或区域名
import { readdirSync as ls } from 'node:fs';
const c19 = load('c19', 'pack.json');
const words = [...c19.regions.flatMap(r => [r.name]), ...c19.regions.map(r => `'${r.id}'`), ...c19.regions.map(r => `"${r.id}"`), ...c19.kinds.map(k => k.name)];
for (const f of ls(new URL('../web/engine/', import.meta.url))) {
  const src = readFileSync(new URL(`../web/engine/${f}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  const years = src.match(/\b(1[5-9][0-9]{2}|20[0-9]{2})\b/g);
  ok(!years, `engine/${f} 里出现了年份常量 ${years}`);
  for (const w of words) ok(!src.includes(w), `engine/${f} 里出现了内容包的字眼 ${w}`);
}

if (errors.length) { console.error(errors.slice(0, 30).join('\n')); console.error(`布局检查：${errors.length} 处不通过`); process.exit(1); }
console.log('布局检查：通过');
