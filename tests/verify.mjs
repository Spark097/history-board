// 数据检查：对 packs/ 下每个包（含 _test）检查 events.json 是否合乎本包 pack.json 的定义。
//   node tests/verify.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
const root = new URL('../web/packs/', import.meta.url);
const errors = [];
const bad = (pack, msg) => errors.push(`[${pack}] ${msg}`);
const index = JSON.parse(readFileSync(new URL('index.json', root)));
const dirs = readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
for (const p of index.packs) if (!dirs.includes(p.id)) bad(p.id, 'index.json 列了这个包，但目录不存在');

for (const id of dirs) {
  const pack = JSON.parse(readFileSync(new URL(`${id}/pack.json`, root)));
  const { events } = JSON.parse(readFileSync(new URL(`${id}/events.json`, root)));
  if (pack.id !== id) bad(id, `pack.json 的 id 是 ${pack.id}，和目录名不一致`);
  const [y0, y1] = pack.range;
  if (!(Number.isInteger(y0) && Number.isInteger(y1) && y0 <= y1)) bad(id, 'range 不对');
  const defs = name => new Set((pack[name] || []).map(x => x.id));
  const R = defs('regions'), K = defs('kinds'), G = defs('groups');
  for (const name of ['regions', 'kinds', 'groups']) if (defs(name).size !== (pack[name] || []).length) bad(id, `${name} 里有重复的 id`);
  for (const k of pack.kinds) if (!existsSync(new URL(`${id}/${k.art}`, root))) bad(id, `类别 ${k.id} 的图 ${k.art} 不存在`);
  // 时期：id 以 p_ 开头，起止年份对，同一道里不重叠
  const P = pack.periods || [];
  if (new Set(P.map(p => p.id)).size !== P.length) bad(id, 'periods 里有重复的 id');
  for (const p of P) {
    const at = `时期 ${p.id}（${p.name}）`;
    if (!/^p_/.test(p.id)) bad(id, `${at}：id 要以 p_ 开头`);
    if (!p.name) bad(id, `${at}：没有名字`);
    if (!(Number.isInteger(p.from) && Number.isInteger(p.to) && p.from < p.to)) bad(id, `${at}：起止年份不对`);
    if (p.to < y0 || p.from > y1) bad(id, `${at}：完全在本包范围之外`);
    if (!(Number.isInteger(p.lane) && p.lane >= 0 && p.lane <= 2)) bad(id, `${at}：lane 要是 0–2`);
    if (typeof p.verified !== 'boolean' || !Array.isArray(p.sources)) bad(id, `${at}：缺 verified 或 sources`);
    if (p.verified === true && !p.sources.some(s => s && s.name)) bad(id, `${at}：标了已核对，但没有出处`);
    for (const q of P) if (q !== p && q.lane === p.lane && q.from < p.to && p.from < q.to) bad(id, `${at}：和 ${q.id} 在同一道里重叠`);
  }
  const seen = new Set();
  let unverified = 0;
  for (const e of events) {
    const at = `事件 ${e.id}（${e.title}）`;
    if (seen.has(e.id)) bad(id, `${at}：id 重复`); seen.add(e.id);
    if (!R.has(e.region)) bad(id, `${at}：区域 ${e.region} 不在 pack.json 里`);
    if (!K.has(e.kind)) bad(id, `${at}：类别 ${e.kind} 不在 pack.json 里`);
    if (e.group != null && !G.has(e.group)) bad(id, `${at}：事件组 ${e.group} 不在 pack.json 里`);
    if (!Number.isInteger(e.year) || e.year < y0 || e.year > y1) bad(id, `${at}：年份 ${e.year} 超出 ${y0}–${y1}`);
    if (e.month != null && !(Number.isInteger(e.month) && e.month >= 1 && e.month <= 12)) bad(id, `${at}：月份 ${e.month} 不对`);
    if (!e.title) bad(id, `${at}：没有标题`);
    if (!Array.isArray(e.sources)) bad(id, `${at}：sources 应该是数组`);
    if (e.verified === true && !(e.sources || []).some(s => s && s.name)) bad(id, `${at}：标了已核对，但没有出处`);
    if (typeof e.verified !== 'boolean') bad(id, `${at}：verified 应该是 true 或 false`);
    for (const f of ['problems', 'thinkers']) if (!Array.isArray(e[f])) bad(id, `${at}：缺少 ${f} 字段（本期留空数组）`);
    if (e.verified === false) unverified++;
  }
  console.log(`[${id}] ${events.length} 条事件，待核对 ${unverified} 条`);
}
if (errors.length) { console.error(errors.join('\n')); console.error(`数据检查：${errors.length} 处不通过`); process.exit(1); }
console.log('数据检查：通过');
