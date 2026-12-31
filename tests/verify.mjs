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
  const data = JSON.parse(readFileSync(new URL(`${id}/events.json`, root))), { events } = data;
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
    if (e.verified === false) unverified++;
  }
  // 问题和思想（pack.strands 里除了事件以外的几道）：id 前缀、区域、年份、出处；链条指向的东西要存在
  const S = (pack.strands || []).filter(s => s.list);
  const lists = Object.fromEntries(S.map(s => [s.id, data[s.list] || []]));
  for (const s of S) if (!K.has(s.kind)) bad(id, `道 ${s.id}：棋子类别 ${s.kind} 不在 pack.json 里`);
  const pre = { problem: /^q_/, work: /^w_/ };
  const allIds = new Set(events.map(e => e.id));
  for (const s of S) for (const x of lists[s.id]) {
    const at = `${s.name} ${x.id}（${x.title}）`;
    if (allIds.has(x.id)) bad(id, `${at}：id 和别的条目重复`); allIds.add(x.id);
    if (pre[s.id] && !pre[s.id].test(x.id)) bad(id, `${at}：id 要以 ${pre[s.id].source.slice(1)} 开头`);
    if (!R.has(x.region)) bad(id, `${at}：区域 ${x.region} 不在 pack.json 里`);
    if (!Number.isInteger(x.year) || x.year < y0 || x.year > y1) bad(id, `${at}：年份 ${x.year} 超出 ${y0}–${y1}`);
    if (!x.title) bad(id, `${at}：没有标题`);
    if (x.group != null && !G.has(x.group)) bad(id, `${at}：事件组 ${x.group} 不在 pack.json 里`);
    if (typeof x.verified !== 'boolean' || !Array.isArray(x.sources)) bad(id, `${at}：缺 verified 或 sources`);
    if (x.verified === true && !x.sources.some(q => q && q.name)) bad(id, `${at}：标了已核对，但没有出处`);
    if (x.verified === false) unverified++;
  }
  const evIds = new Set(events.map(e => e.id)), qIds = new Set((lists.problem || []).map(x => x.id));
  for (const x of lists.problem || []) {
    if (!Array.isArray(x.from) || !x.from.length) bad(id, `问题 ${x.id}：from 要列出引出它的事件`);
    for (const r of x.from || []) if (!evIds.has(r)) bad(id, `问题 ${x.id}：from 里的 ${r} 不是本包的事件`);
  }
  for (const x of lists.work || []) {
    if (!Array.isArray(x.answers) || !x.answers.length) bad(id, `思想 ${x.id}：answers 要列出它回应的问题`);
    for (const r of x.answers || []) if (!qIds.has(r)) bad(id, `思想 ${x.id}：answers 里的 ${r} 不是本包的问题`);
  }
  // 问题线：持续一段时间（to）、困境 / 出路 / 后来怎样；出路里引用的东西要存在；主题要在 pack.themes 里
  const anyIds = new Set([...evIds, ...Object.values(lists).flat().map(x => x.id)]);
  const T = new Set((pack.themes || []).map(t => t.id));
  for (const t of pack.themes || []) if (!/^t_/.test(t.id)) bad(id, `主题 ${t.id}：id 要以 t_ 开头`);
  for (const x of lists.problem || []) {
    const at = `问题 ${x.id}`;
    if (x.to != null && !(Number.isInteger(x.to) && x.to >= x.year)) bad(id, `${at}：to（${x.to}）要是不早于起始年的整数`);
    if (!x.paths) bad(id, `${at}：没有出路（paths）`);
    if (x.paths) {
      if (!x.plight || !x.outcome) bad(id, `${at}：有出路就要写困境（plight）和后来怎样（outcome）`);
      // 出路是互相竞争的几种选择：至少 3 条，而且不能全都走通了（至少一条 no 或 part）
      if (x.paths.length < 3) bad(id, `${at}：出路只有 ${x.paths.length} 条，至少要 3 条`);
      if (x.paths.every(pa => pa.result === 'yes')) bad(id, `${at}：出路全都"走通了"，至少要有一条 no 或 part`);
      for (const pa of x.paths) {
        if (!pa.name || !['yes', 'part', 'no'].includes(pa.result)) bad(id, `${at}：出路"${pa.name}"缺名字或 result 不是 yes/part/no`);
        for (const r of pa.refs || []) if (!anyIds.has(r)) bad(id, `${at}：出路"${pa.name}"引用的 ${r} 不存在`);
      }
    }
    for (const r of x.outcomeRefs || []) if (!anyIds.has(r)) bad(id, `${at}：outcomeRefs 里的 ${r} 不存在`);
    if (x.theme != null && !T.has(x.theme)) bad(id, `${at}：主题 ${x.theme} 不在 pack.themes 里`);
  }
  for (const h of pack.regionHistory || []) {
    if (!R.has(h.region) || !['merge', 'split'].includes(h.type) || !(h.year >= y0 && h.year <= y1) || !(h.parts >= 2)) bad(id, `regionHistory：${JSON.stringify(h)} 不对`);
  }
  const nx = S.map(s => `${s.name} ${lists[s.id].length} 条`).join('，');
  console.log(`[${id}] ${events.length} 条事件${nx ? '，' + nx : ''}，待核对 ${unverified} 条`);
}
if (errors.length) { console.error(errors.join('\n')); console.error(`数据检查：${errors.length} 处不通过`); process.exit(1); }
console.log('数据检查：通过');
