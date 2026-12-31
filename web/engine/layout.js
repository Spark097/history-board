// 布局：事件 → 格子坐标。纯函数，不碰 DOM，Node 里也能跑（tests/layout_test.mjs）。
// 引擎不认识任何世纪：年份范围、区域、事件组都从内容包（pack.json）里来。
//
// 格子：平顶六边形，奇数列下移半格（odd-q）。一列 = 一年，外接圆半径 R = 1。
//   列 c 的中心 x = 1.5·c；第 r 行的中心 y = -(√3·r + (c%2)·√3/2)，向下为负。
// 每列从上到下依次排各区域（顺序 = pack.regions 的顺序），区域之间不留空。
// 区域厚度按"区域 × 十年"定：这十年里事件最多的那一年的件数，至少 1 格。

export const R = 1;
export const S3 = Math.sqrt(3);
export const HEX_SCALE = 0.97; // 画的时候缩一点，留出描边的细缝

export const decadeOf = year => Math.floor(year / 10) * 10;
export const colX = c => 1.5 * c * R;
export const cellY = (c, r) => -(S3 * r + (c % 2) * S3 / 2) * R;

// 六边形顶点（平顶），给 PolygonLayer 用
export function hexPolygon(x, y, scale = HEX_SCALE) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 3 * i;
    pts.push([x + scale * R * Math.cos(a), y + scale * R * Math.sin(a)]);
  }
  return pts;
}

// 同一格列内的排序：先按事件组（pack.groups 的顺序，同组挨在一起），组内按月份；没有组的排最后
function sorter(pack) {
  const gi = new Map((pack.groups || []).map((g, i) => [g.id, i]));
  const g = e => (e.group != null && gi.has(e.group) ? gi.get(e.group) : Infinity);
  const m = e => (e.month == null ? 13 : e.month);
  return (a, b) => (g(a) - g(b)) || (m(a) - m(b)) || String(a.id).localeCompare(String(b.id));
}

export function layout(pack, events) {
  const [y0, y1] = pack.range;
  const ncol = y1 - y0 + 1;
  const regions = pack.regions.map(r => r.id);
  const rIndex = new Map(regions.map((id, i) => [id, i]));

  // 按"区域|年份"分桶
  const by = new Map();
  for (const e of events) {
    if (!rIndex.has(e.region) || e.year < y0 || e.year > y1) throw new Error(`事件 ${e.id} 超出本包的区域或年份范围`);
    const k = e.region + '|' + e.year;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(e);
  }
  const sort = sorter(pack);
  for (const list of by.values()) list.sort(sort);

  // 区域厚度：区域 × 十年
  const thick = new Map();
  for (const id of regions) {
    for (let d = decadeOf(y0); d <= decadeOf(y1); d += 10) {
      let m = 0;
      for (let y = Math.max(d, y0); y <= Math.min(d + 9, y1); y++) m = Math.max(m, (by.get(id + '|' + y) || []).length);
      thick.set(id + '|' + d, Math.max(1, m));
    }
  }
  const thickness = (region, year) => thick.get(region + '|' + decadeOf(year));

  const cells = [];
  const byEvent = new Map();
  const start = new Map(); // "区域|列" → 该区域在这一列的第一行
  let maxRows = 0;
  for (let c = 0; c < ncol; c++) {
    const year = y0 + c;
    let r = 0;
    for (const id of regions) {
      const n = thickness(id, year), ev = by.get(id + '|' + year) || [];
      start.set(id + '|' + c, r);
      for (let k = 0; k < n; k++, r++) {
        const cell = { c, r, k, year, region: id, ri: rIndex.get(id), x: colX(c), y: cellY(c, r), event: ev[k] || null };
        cells.push(cell);
        if (cell.event) byEvent.set(cell.event.id, cell);
      }
    }
    maxRows = Math.max(maxRows, r);
  }

  // 任意"区域 × 年份"的格子坐标（k = 该区域内第几格，从 0 起），以后放思想家、问题零件都用它
  function cellAt(region, year, k = 0) {
    if (!rIndex.has(region) || year < y0 || year > y1) return null;
    const c = year - y0, n = thickness(region, year);
    if (k < 0 || k >= n) return null;
    const r = start.get(region + '|' + c) + k;
    return { c, r, x: colX(c), y: cellY(c, r) };
  }

  // 每个区域在某一列的上下范围（画区域名、边框用）
  function band(region, year) {
    const c = year - y0, r0 = start.get(region + '|' + c), n = thickness(region, year);
    return { c, r0, n, x: colX(c), yTop: cellY(c, r0), yBottom: cellY(c, r0 + n - 1) };
  }

  const xs = cells.map(d => d.x), ys = cells.map(d => d.y);
  const bounds = { minX: Math.min(...xs) - R, maxX: Math.max(...xs) + R, minY: Math.min(...ys) - S3 / 2, maxY: Math.max(...ys) + S3 / 2 };

  return { cells, byEvent, maxRows, ncol, y0, y1, thickness, cellAt, band, bounds };
}

// 测试数据：可复现的随机事件，用来测容量。种子 7，Park–Miller 随机数；
// 各区域的权重来自 pack.testWeights（没有就均分）。
export function testEvents(pack, n = 1000, seed = 7) {
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const [y0, y1] = pack.range, ny = y1 - y0 + 1;
  const w = pack.testWeights || Object.fromEntries(pack.regions.map(r => [r.id, 1]));
  const ks = Object.keys(w), tot = ks.reduce((a, k) => a + w[k], 0);
  const out = [];
  for (let i = 0; i < n; i++) {
    let x = rnd() * tot, k = ks[0];
    for (const q of ks) { if ((x -= w[q]) < 0) { k = q; break; } }
    out.push({
      id: 't' + (i + 1), year: y0 + Math.floor(rnd() * ny), month: 1 + Math.floor(rnd() * 12), region: k, kind: null,
      title: '测试事件 ' + (i + 1), text: '随机生成，只用来测试底图容量。', place: '', group: null,
      sources: [], verified: false, problems: [], thinkers: [], test: true,
    });
  }
  return out;
}
