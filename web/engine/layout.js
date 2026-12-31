// 布局：事件 → 格子坐标。纯函数，不碰 DOM，Node 里也能跑（tests/layout_test.mjs）。
// 引擎不认识任何世纪：年份范围、区域、事件组都从内容包（pack.json）里来。
//
// 椭圆跑道环：时间是一条首尾相接的跑道（两条直道 + 两个半圆），顺时针走，一年一格路面。
//   起点在左边中间（竖屏时转 90°，起点在顶上中间），终点回到起点旁边，中间空 GAP 格作为接口。
// 只画有东西的格子：路面是年份刻度；事件从那一年的路面往环外叠，没有就是没有。
// 格子是六边形蜂窝"掰弯"：沿跑道第 c 列在路程 1.5·(c+1) 处，第 r 格离跑道中线 √3·r + (c%2)·√3/2，
//   每格转到跑道的切线方向。直道上就是标准的平顶六边形网格（odd-q）。
// 同一年里先按区域（pack.regions 的顺序）排，同区域挨在一起；区域内按事件组、月份。

export const R = 1;
export const S3 = Math.sqrt(3);
export const HEX_SCALE = 0.97; // 画的时候缩一点，留出描边的细缝
export const GAP = 2;          // 首尾接口空出的列数
export const STEP = 1.5;       // 相邻两列（两年）沿跑道的距离
const PERIOD_D = 5.4, LANE_W = 5.0, BAND = 2.2, END_GAP = 0.12;  // 时期带：离路面中线多远、每道宽、带子半宽、首尾留缝

export const decadeOf = year => Math.floor(year / 10) * 10;

// 六边形顶点（平顶，再转 rot 弧度），给 PolygonLayer 用。第 1、2 个顶点之间是朝环外的那条边
export function hexPolygon(x, y, scale = HEX_SCALE, rot = 0) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 3 * i + rot;
    pts.push([x + scale * R * Math.cos(a), y + scale * R * Math.sin(a)]);
  }
  return pts;
}

// 跑道中线：周长 P，直道长 S，半圆半径 rr。返回路程 s 处的位置、切线、朝外法线。
// minR：环内至少要留多大的半径（放时期带）；年数太少时把首尾接口拉长来凑够
export function track(ncol, minR = 0) {
  const P = Math.max(STEP * (ncol + GAP), minR * 2 * Math.PI / 0.6), S = 0.2 * P, rr = (P - 2 * S) / (2 * Math.PI);
  const q = Math.PI * rr / 2;                     // 四分之一圆的长度
  const arc = (cx, th) => ({ x: cx + rr * Math.cos(th), y: rr * Math.sin(th), nx: Math.cos(th), ny: Math.sin(th), tx: Math.sin(th), ty: -Math.cos(th) });
  function at(s) {
    s = ((s % P) + P) % P;
    if (s < q) return arc(-S / 2, Math.PI - s / rr);                                     // 左上四分之一圆
    if ((s -= q) < S) return { x: -S / 2 + s, y: rr, nx: 0, ny: 1, tx: 1, ty: 0 };     // 上直道，往右
    if ((s -= S) < 2 * q) return arc(S / 2, Math.PI / 2 - s / rr);                        // 右半圆
    if ((s -= 2 * q) < S) return { x: S / 2 - s, y: -rr, nx: 0, ny: -1, tx: -1, ty: 0 }; // 下直道，往左
    s -= S; return arc(-S / 2, -Math.PI / 2 - s / rr);                                   // 左下四分之一圆
  }
  return { P, S, rr, at };
}

// 同一年里的排序：区域 → 事件组（同组挨在一起）→ 月份
function sorter(pack) {
  const ri = new Map(pack.regions.map((r, i) => [r.id, i]));
  const gi = new Map((pack.groups || []).map((g, i) => [g.id, i]));
  const g = e => (e.group != null && gi.has(e.group) ? gi.get(e.group) : Infinity);
  const m = e => (e.month == null ? 13 : e.month);
  return (a, b) => (ri.get(a.region) - ri.get(b.region)) || (g(a) - g(b)) || (m(a) - m(b)) || String(a.id).localeCompare(String(b.id));
}

export function layout(pack, events, { portrait = false } = {}) {
  const [y0, y1] = pack.range;
  const ncol = y1 - y0 + 1;
  const regionOK = new Set(pack.regions.map(r => r.id));
  const maxLane = Math.max(-1, ...(pack.periods || []).map(p => p.lane || 0));
  const T = track(ncol, maxLane < 0 ? 0 : PERIOD_D + LANE_W * maxLane + BAND + 1.5);

  const by = new Map();
  for (const e of events) {
    if (!regionOK.has(e.region) || e.year < y0 || e.year > y1) throw new Error(`事件 ${e.id} 超出本包的区域或年份范围`);
    if (!by.has(e.year)) by.set(e.year, []);
    by.get(e.year).push(e);
  }
  const sort = sorter(pack);
  for (const list of by.values()) list.sort(sort);

  // 竖屏：整个环转 -90°，起点从左边中间转到顶上中间，仍是顺时针
  const turn = portrait ? ([x, y]) => [y, -x] : p => p;

  // 第 c 列第 r 格（r = 0 是路面）的位置。r 超过这一摞也能算，以后放思想家、问题零件用
  function slot(c, r) {
    const p = T.at(STEP * (c + 1)), off = S3 * R * r + (c % 2) * S3 / 2;
    const [x, y] = turn([p.x + p.nx * off, p.y + p.ny * off]);
    const [nx, ny] = turn([p.nx, p.ny]), [tx, ty] = turn([p.tx, p.ty]);
    return { c, r, x, y, nx, ny, tx, ty, rot: Math.atan2(ty, tx) };
  }

  const cells = [], byEvent = new Map(), stacks = [];
  let maxStack = 0;
  for (let c = 0; c < ncol; c++) {
    const year = y0 + c, ev = by.get(year) || [];
    const road = { ...slot(c, 0), year, road: true, event: null, region: null };
    cells.push(road);
    const col = [road];
    ev.forEach((e, k) => {
      const cell = { ...slot(c, k + 1), year, road: false, event: e, region: e.region };
      cells.push(cell); col.push(cell); byEvent.set(e.id, cell);
    });
    stacks.push(col);
    maxStack = Math.max(maxStack, ev.length);
  }

  // 区域簇：同一年、同一区域、连着的几格。区域名放在旁边：优先放在相邻年份同一高度的空位上，
  // 没有空位就放在这一摞的外端（只有最外面那一簇能放）
  const clusters = [];
  for (const col of stacks) {
    for (let k = 1; k < col.length;) {
      let j = k;
      while (j + 1 < col.length && col[j + 1].region === col[k].region) j++;
      const c = col[k].c, mid = (k + j) / 2;
      const free = (cc, r) => cc >= 0 && cc < ncol && stacks[cc].length <= r;
      const spots = [];
      const rr = Math.round(mid);  // 只取整格高度，半格会擦到相邻的格子
      for (const cc of [c - 1, c + 1]) if (free(cc, rr)) spots.push(slot(cc, rr));
      if (j === col.length - 1) spots.push(slot(c, j + 1));
      clusters.push({ year: col[k].year, region: col[k].region, cells: col.slice(k, j + 1), anchor: slot(c, mid), spots });
      k = j + 1;
    }
  }

  // 只有路面那一格的"摞"也算，年份标签放在路面朝环内一侧
  const yearMark = c => { const s = slot(c, 0); return { x: s.x - s.nx * 2.4, y: s.y - s.ny * 2.4 }; };

  // 时期：沿跑道内侧的一条带子，从 from 年那一格的中心到 to 年那一格的中心（超出本包范围的截掉）。
  // lane 是第几道（0 最靠近路面），同一道里的时期首尾相接、互不重叠。
  const along = (cf, off) => { const p = T.at(STEP * (cf + 1)); return turn([p.x - p.nx * off, p.y - p.ny * off]); };
  const periods = [];
  for (const p of pack.periods || []) {
    const a = Math.max(p.from, y0) - y0 + END_GAP, b = Math.min(p.to, y1) - y0 - END_GAP;
    if (b <= a) continue;
    const lane = p.lane || 0, d = PERIOD_D + LANE_W * lane, n = Math.max(2, Math.ceil((b - a) * 3));
    const inner = [], outer = [];
    const line = [];
    for (let i = 0; i <= n; i++) { const cf = a + (b - a) * i / n; outer.push(along(cf, d - BAND)); inner.push(along(cf, d + BAND)); line.push(along(cf, d)); }
    // 两端的分界线：最靠路面那一道从路面边上画起（指到分界的那一年），里面几道只画带子本身的宽度，不穿过外道
    const ends = [a - END_GAP, b + END_GAP].map(cf => [along(cf, lane === 0 ? 1.2 : d - BAND), along(cf, d + BAND)]);
    const [mx, my] = along((a + b) / 2, d);
    // 名字的候选位置：带子中间优先，放不下再往两头挪
    const spots = [0.5, 0.35, 0.65, 0.2, 0.8].map(f => {
      const cf = a + (b - a) * f, [x, y] = along(cf, d), q = T.at(STEP * (cf + 1)), [nx, ny] = turn([q.nx, q.ny]);
      return { x, y, nx, ny };  // n：朝环外的方向，标签往反方向（环内）伸
    });
    periods.push({ ...p, lane, polygon: outer.concat(inner.reverse()), line, ends, mid: { x: mx, y: my }, spots, cutStart: p.from < y0, cutEnd: p.to > y1 });
  }

  // 同一道里按先后编号（相邻两段深浅交替用）
  for (const lane of new Set(periods.map(p => p.lane))) periods.filter(p => p.lane === lane).sort((p, q) => p.from - q.from).forEach((p, k) => { p.k = k; });

  const xs = cells.map(d => d.x), ys = cells.map(d => d.y);
  const bounds = { minX: Math.min(...xs) - R, maxX: Math.max(...xs) + R, minY: Math.min(...ys) - R, maxY: Math.max(...ys) + R };
  const center = turn([0, 0]);

  // 任意年份第 k 格（k 从 1 起，0 是路面）的坐标
  const cellAt = (year, k = 1) => (year < y0 || year > y1 || k < 0 ? null : slot(year - y0, k));

  return { cells, byEvent, stacks, clusters, periods, maxStack, ncol, y0, y1, portrait, bounds, center, cellAt, slot, yearMark, track: T };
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
