// 数据检查：对 packs/ 下每个包（含 _test）检查 events.json 是否合乎本包 pack.json 的定义。
//   node tests/verify.mjs
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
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
  // 国家 × 阶段底图：id 以 s_ 开头；同一国的阶段首尾相接、盖满本包年份；每张候选图都有来源、版权依据，文件是 webp 且 ≤ 80KB
  const stages = pack.stages || [];
  for (const st of stages) {
    if (!st.short || [...st.short].length > 3) bad(id, `阶段 ${st.id} 缺简称 short（手机上用，最多 3 个字）`);
    const at = `阶段 ${st.id}`;
    if (!/^s_/.test(st.id || '')) bad(id, `${at}：id 要以 s_ 开头`);
    if (!R.has(st.region)) bad(id, `${at}：区域 ${st.region} 不存在`);
    if (!st.name) bad(id, `${at}：没有阶段名`);
    if (!(st.from < st.to)) bad(id, `${at}：from 要小于 to`);
    if (!Array.isArray(st.candidates) || !st.candidates.length) { bad(id, `${at}：没有候选图`); continue; }
    if (!(st.image >= 0 && st.image < st.candidates.length)) bad(id, `${at}：image 要指向一张候选图`);
    for (const [k, c] of st.candidates.entries()) {
      const w = `${at} 候选 ${k}`;
      if (!c.source || !/^https:\/\//.test(c.source)) bad(id, `${w}：没有来源（source）`);
      if (!c.license) bad(id, `${w}：没有版权依据（license）`);
      if (!c.title) bad(id, `${w}：没有图名`);
      if (!c.desc) bad(id, `${w}：没有内容说明（desc，画的是什么）`);
      if (!c.made) bad(id, `${w}：没有成画 / 拍摄年代（made）`);
      if (!(c.depicts >= st.from && c.depicts <= st.to)) bad(id, `${w}：画的事（${c.depicts}）不在本阶段 ${st.from}–${st.to} 里`);   // 画的事的年份；首尾两年算在内
      if (c.focus && !(c.focus.length === 4 && c.focus[0] < c.focus[2] && c.focus[1] < c.focus[3] && c.focus.every(v => v >= 0 && v <= 1))) bad(id, `${w}：focus 要是 [x0, y0, x1, y1]，0–1`);
      const f = new URL(`${id}/${c.src}`, root);
      if (!/\.webp$/.test(c.src || '')) bad(id, `${w}：图片要是 webp`);
      else if (!existsSync(f)) bad(id, `${w}：图片 ${c.src} 不存在`);
      else if (statSync(f).size > 80 * 1024) bad(id, `${w}：图片 ${c.src} 超过 80KB（${Math.round(statSync(f).size / 1024)}KB）`);
    }
  }
  // 事件插画（等距微缩场景）：事件存在，透明底 webp 在，宽高写对，不超过 60KB；插画是示意图，verified 只有用户能改
  for (const a of pack.eventArt || []) {
    if (!events.find(x => x.id === a.event)) bad(id, `插画 ${a.event} 找不到这件事`);
    const f = new URL(`${id}/${a.file}`, root);
    if (!/^art\/events\/[^/]+\.webp$/.test(a.file || '')) bad(id, `插画 ${a.event}：文件要放在 art/events/ 下、是 webp`);
    else if (!existsSync(f)) bad(id, `插画 ${a.event}：${a.file} 不存在（跑 pipeline/gen_event_art.py --pick）`);
    else if (statSync(f).size > 60 * 1024) bad(id, `插画 ${a.event} 超过 60KB`);
    if (!(a.w > 0 && a.h > 0)) bad(id, `插画 ${a.event} 缺宽高 w / h`);
  }
  // 主题：图例一屏放得下（≤ 6 项），问题的 theme 都要在 pack.themes 里
  const themeIds = new Set((pack.themes || []).map(t => t.id));
  if (themeIds.size > 6) bad(id, `主题 ${themeIds.size} 个，图例放不下（最多 6 个）`);
  for (const q of data.problems || []) if (q.theme && !themeIds.has(q.theme)) bad(id, `问题 ${q.id} 的主题 ${q.theme} 不在 pack.themes 里`);
  const stReg = [...new Set(stages.map(s => s.region))];
  for (const r of stReg) {
    const list = stages.filter(s => s.region === r).sort((a, b) => a.from - b.from);
    if (list[0].from > y0 || list[list.length - 1].to < y1) bad(id, `区域 ${r} 的阶段没有盖满 ${y0}–${y1}`);
    for (let i = 1; i < list.length; i++) if (list[i].from !== list[i - 1].to) bad(id, `区域 ${r} 的阶段 ${list[i - 1].id} 和 ${list[i].id} 没有首尾相接`);
  }
  if (stages.length) for (const r of new Set(events.map(e => e.region))) if (!stReg.includes(r)) bad(id, `区域 ${r} 有事件，但没有阶段底图`);
  const nx = S.map(s => `${s.name} ${lists[s.id].length} 条`).join('，');
  console.log(`[${id}] ${events.length} 条事件${nx ? '，' + nx : ''}，待核对 ${unverified} 条`);
}
if (errors.length) { console.error(errors.join('\n')); console.error(`数据检查：${errors.length} 处不通过`); process.exit(1); }
console.log('数据检查：通过');
