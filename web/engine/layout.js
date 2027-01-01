// 布局：事件 → 格子坐标。纯函数，不碰 DOM，Node 里也能跑（tests/layout_test.mjs）。
// 引擎不认识任何世纪：年份范围、区域、事件组都从内容包（pack.json）里来。
//
// 椭圆跑道环：时间是一条首尾相接的跑道（两条直道 + 两个半圆），顺时针走，一年一格路面。
//   起点在左边中间（竖屏时转 90°，起点在顶上中间），终点回到起点旁边，中间空 GAP 格作为接口。
// 只画有东西的格子：路面是年份刻度；事件从那一年的路面往环外放，没有就是没有。
// 一个区域一圈车道：有事件的区域按 pack.regions 的顺序从里往外各占几行（这个区域同一年最多几件就几行），
//   整圈都在，没事件的年份那一段空着。同一年的事落在同一个角度上，顺着一圈看就是这个区域的历史。
// 格子是六边形蜂窝"掰弯"：沿跑道第 c 列在路程 1.5·(c+1) 处，第 r 格离跑道中线 √3·r + (c%2)·√3/2，
//   每格转到跑道的切线方向。直道上就是标准的平顶六边形网格（odd-q）。
// 同一年里先按区域（pack.regions 的顺序）排，同区域挨在一起；区域内按事件组、月份。

export const R = 1;
export const S3 = Math.sqrt(3);
export const HEX_SCALE = 0.97; // 画的时候缩一点，留出描边的细缝
export const GAP = 2;          // 首尾接口空出的列数
export const STEP = 1.5;       // 相邻两列（两年）沿跑道的距离
const LANE_GAP = 0.25;          // 相邻两圈车道之间空出的行数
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

export function layout(pack, events, { portrait = false, mode = 'disc', focus = null } = {}) {
  if (mode === 'disc') return discLayout(pack, events, { focus });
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

  // 车道：只给有事件的区域；每圈的行数 = 这个区域同一年最多几件
  const cap = new Map();
  for (const list of by.values()) {
    const n = new Map();
    for (const e of list) n.set(e.region, (n.get(e.region) || 0) + 1);
    for (const [r, k] of n) cap.set(r, Math.max(cap.get(r) || 0, k));
  }
  const lanes = [];
  let next = 1;
  // mode 'row1'：每圈只留一行，同一年同一区域的几件往上叠（level）
  const one = mode === 'row1';
  for (const r of pack.regions) if (cap.has(r.id)) { const rows = one ? 1 : cap.get(r.id); lanes.push({ region: r.id, row0: next, rows }); next += rows + LANE_GAP; }
  const laneOf = new Map(lanes.map(l => [l.region, l]));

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
    const used = new Map();
    ev.forEach(e => {
      const l = laneOf.get(e.region), k = used.get(e.region) || 0;
      used.set(e.region, k + 1);
      const cell = { ...slot(c, l.row0 + (one ? 0 : k)), year, road: false, event: e, region: e.region, level: one ? k : 0 };
      cells.push(cell); col.push(cell); byEvent.set(e.id, cell);
    });
    stacks.push(col);
    maxStack = Math.max(maxStack, ev.length);
  }

  // 车道的底色带：整圈都画（从第一年前半格到最后一年后半格），区域名写在带上几处空的地方
  const along = (cf, off) => { const p = T.at(STEP * (cf + 1)); return turn([p.x - p.nx * off, p.y - p.ny * off]); };
  const strip = (a, b, d0, d1) => {
    const n = Math.max(2, Math.ceil((b - a) * 3)), o = [], i = [];
    for (let k = 0; k <= n; k++) { const cf = a + (b - a) * k / n; o.push(along(cf, -d0)); i.push(along(cf, -d1)); }
    return o.concat(i.reverse());
  };
  const clusters = [];
  for (const l of lanes) {
    const last = l.row0 + l.rows - 1, mid = l.row0 + Math.floor((l.rows - 1) / 2);
    l.polygon = strip(-0.5, ncol - 0.5, S3 * R * l.row0 - S3 / 2, S3 * R * last + S3);
    l.cells = cells.filter(d => d.region === l.region);
    const taken = new Set(l.cells.map(d => d.c));
    // 名字的位置：首尾接口的正中，再加环上四分之一、一半、四分之三处附近这一圈空着的年份
    const spots = [];
    const seam = T.at(STEP * (ncol + (GAP + 1) / 2)), off = S3 * R * mid + S3 / 4;
    { const [x, y] = turn([seam.x + seam.nx * off, seam.y + seam.ny * off]); spots.push({ x, y }); }
    for (const f of [0.25, 0.5, 0.75]) {
      const c0 = Math.round(ncol * f);
      for (let d = 0; d < ncol / 8; d++) {
        const c = [c0 + d, c0 - d].find(cc => cc > 0 && cc < ncol - 1 && !taken.has(cc) && !taken.has(cc - 1) && !taken.has(cc + 1));
        if (c != null) { spots.push(slot(c, mid)); break; }
      }
    }
    for (const s of spots) clusters.push({ year: null, region: l.region, cells: l.cells, spots: [s] });
  }

  // 只有路面那一格的"摞"也算，年份标签放在路面朝环内一侧
  const yearMark = c => { const s = slot(c, 0); return { x: s.x - s.nx * 2.4, y: s.y - s.ny * 2.4 }; };

  // 时期：沿跑道内侧的一条带子，从 from 年那一格的中心到 to 年那一格的中心（超出本包范围的截掉）。
  // lane 是第几道（0 最靠近路面），同一道里的时期首尾相接、互不重叠。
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

  const xs = cells.map(d => d.x).concat(lanes.flatMap(l => l.polygon.map(p => p[0]))), ys = cells.map(d => d.y).concat(lanes.flatMap(l => l.polygon.map(p => p[1])));
  const bounds = { minX: Math.min(...xs) - R, maxX: Math.max(...xs) + R, minY: Math.min(...ys) - R, maxY: Math.max(...ys) + R };
  const center = turn([0, 0]);

  // 任意年份第 k 格（k 从 1 起，0 是路面）的坐标
  const cellAt = (year, k = 1) => (year < y0 || year > y1 || k < 0 ? null : slot(year - y0, k));

  return { cells, byEvent, stacks, clusters, lanes, maxRow: next - LANE_GAP - 1, periods, maxStack, ncol, y0, y1, portrait, bounds, center, cellAt, slot, yearMark, track: T };
}

// 放射盘（样图）：时间沿半径往外走，每个区域占一块扇形；有事件的年份占一整格，空年份只占一小段。
// 留一块扇形缺口给年份刻度（一条从圆心往外的路）和时期带。
// 底图格子的最小尺寸（世界坐标，格子半径 1）：比这窄的格子不铺图
const SMALL_CELL = 10;

export function discLayout(pack, events, { focus = null, K: fixedK = null } = {}) {
  // 聚焦：先按平常排一遍定下 K（盘的大小不变），再让聚焦的扇形占一半，别的扇形压窄
  if (focus && fixedK == null) { const base = discLayout(pack, events); if (!base.sectors.some(s => s.region === focus)) return base; return discLayout(pack, events, { focus, K: base.K }); }
  const [y0, y1] = pack.range, ncol = y1 - y0 + 1;
  const by = new Map();
  for (const e of events) { if (!by.has(e.year)) by.set(e.year, []); by.get(e.year).push(e); }
  const sort = sorter(pack);
  for (const list of by.values()) list.sort(sort);
  const count = new Map();
  for (const e of events) count.set(e.region, (count.get(e.region) || 0) + 1);
  // 半径和年份成正比：r = R0 + (year − y0)·K，每一年的圈一样厚；圆心洞 R0 取盘径的 1/3（R0 = RMAX/3）。
  // 同一扇区（子道）里年份相近的几件，半径差不到一颗棋子，所以沿圆弧错开排：按时间先后一件件放，
  // 每件取子道里离中线最近、又不压到已放棋子的角度。放不下就把 K 调大（整盘放大）再排一遍。
  const WEDGE = 0.55, A = 2 * Math.PI - WEDGE, D = S3 * R * 1.02;   // D：两颗棋子中心的最小距离
  const regs = pack.regions.filter(x => count.has(x.id));
  // 道：一个扇形里有问题、思想时，扇形再均分成几条子道（事件 / 问题 / 思想，顺时针），同一年的东西各走各的道
  const strands = (pack.strands || [{ id: 'event' }]).map(s => s.id), sOf = e => e.strand || strands[0];
  const split = new Set(events.filter(e => sOf(e) !== strands[0]).map(e => e.region));
  const nSub = reg => (split.has(reg) ? strands.length : 1);
  // 扇形按事件数分，但每条子道至少宽 MIN_SUB 颗棋子（在它最里面那件事的半径上量）
  const firstYear = new Map();
  for (const e of events) { const k = e.region; firstYear.set(k, Math.min(firstYear.get(k) ?? Infinity, e.year)); }
  const sectorsFor = (R0, K) => {
    if (focus) {
      const ang = new Map(), fc = count.get(focus), tot = regs.reduce((t, x) => t + count.get(x.id), 0);
      const fa = Math.max(A * fc / tot, A * 0.5), rest = A - fa, ot = tot - fc;
      for (const x of regs) ang.set(x.id, x.id === focus ? fa : rest * count.get(x.id) / ot);
      return ang;
    }
    const need = new Map(regs.map(x => [x.id, nSub(x.id) * 1.6 * D / (R0 + (firstYear.get(x.id) - y0) * K)]));
    const ang = new Map(), fixed = new Set();
    for (let it = 0; it < regs.length + 1; it++) {
      const free = regs.filter(x => !fixed.has(x.id)), left = A - [...fixed].reduce((t, id) => t + need.get(id), 0);
      const tot = free.reduce((t, x) => t + count.get(x.id), 0);
      let changed = false;
      for (const x of free) { const v = left * count.get(x.id) / tot; ang.set(x.id, v); if (v < need.get(x.id)) { fixed.add(x.id); changed = true; } }
      for (const id of fixed) ang.set(id, need.get(id));
      if (!changed) break;
    }
    return regs.reduce((t, x) => t + ang.get(x.id), 0) <= A + 1e-9 ? ang : null;
  };
  const start = Math.PI / 2 + WEDGE / 2;        // 缺口朝上（12 点方向），扇区顺时针排
  const pol = (rr, th) => ({ x: rr * Math.cos(-th + Math.PI), y: rr * Math.sin(-th + Math.PI) });
  const at = (rr, th) => { const p = pol(rr, th); const nx = p.x / rr, ny = p.y / rr; return { x: p.x, y: p.y, nx, ny, tx: -ny, ty: nx, rot: Math.atan2(nx, -ny) }; };
  const order = events.slice().sort((a, b) => a.year - b.year || (a.month ?? 13) - (b.month ?? 13) || sort(a, b));
  const tryPack = (R0, K) => {
    const ang = sectorsFor(R0, K); if (!ang) return null;
    const sectors = []; let a = start;
    for (const x of regs) { const span = ang.get(x.id); sectors.push({ region: x.id, a0: a, a1: a + span }); a += span; }
    const secOf = new Map(sectors.map(s => [s.region, s]));
    const placed = [], grid = new Map(), key = (x, y) => Math.floor(x / D) + ',' + Math.floor(y / D);
    const clash = (x, y) => { const gx = Math.floor(x / D), gy = Math.floor(y / D); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.get((gx + i) + ',' + (gy + j)) || []) if (Math.hypot(q.x - x, q.y - y) < D) return true; return false; };
    for (const e of order) {
      const s = secOf.get(e.region), n = nSub(e.region), i = n > 1 ? strands.indexOf(sOf(e)) : 0;
      const rr = R0 + (e.year - y0) * K, b0 = s.a0 + (s.a1 - s.a0) * i / n, b1 = s.a0 + (s.a1 - s.a0) * (i + 1) / n;
      const m = Math.min((b1 - b0) / 2, 0.5 * D / rr), lo = b0 + m, hi = b1 - m, mid = (b0 + b1) / 2, step = D / rr / 4;
      // 在子道里所有不压别人的角度中，挑离已放棋子最远的那个（同样远就挑靠中线的），棋子才摊得开、画得大
      let th = null, best = -1;
      const room = (x, y) => { let m = 4 * D; const gx = Math.floor(x / D), gy = Math.floor(y / D); for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) for (const q of grid.get((gx + i) + ',' + (gy + j)) || []) m = Math.min(m, Math.hypot(q.x - x, q.y - y)); return m; };
      for (let k = 0; mid - k * step >= lo - 1e-9 || mid + k * step <= hi + 1e-9; k++) {
        for (const t of k ? [mid - k * step, mid + k * step] : [mid]) {
          if (t < lo - 1e-9 || t > hi + 1e-9) continue;
          const p = pol(rr, t); if (clash(p.x, p.y)) continue;
          const m = room(p.x, p.y); if (m > best + 1e-6) { best = m; th = t; }
        }
      }
      if (th === null) { if (focus && e.region !== focus) th = Math.max(lo, Math.min(hi, mid)); else return null; }   // 聚焦时被压窄的扇形允许叠
      const c = at(rr, th); placed.push({ e, th, c });
      const add = pt => { const g = key(pt.x, pt.y); if (!grid.has(g)) grid.set(g, []); grid.get(g).push(pt); };
      if (!focus || e.region === focus) add(c);
      // 持续一段时间的问题：从起始年到 to 那一年画一道，这一道上留空，后来的棋子不压上去
      if (e.to > e.year && (!focus || e.region === focus)) for (let r2 = rr + D; r2 <= R0 + (Math.min(e.to, y1) - y0) * K; r2 += D / 2) add(pol(r2, th));
    }
    return { sectors, secOf, placed };
  };
  let K = fixedK ?? 0.12, R0, packed;
  for (;; K *= 1.04) { R0 = (ncol - 1) * K / 2; packed = tryPack(R0, K); if (packed) break; if (fixedK != null) throw new Error('聚焦布局放不下'); }
  const RMAX = R0 + (ncol - 1) * K + 0.5 * K;
  const rad = Array.from({ length: ncol }, (_, c) => R0 + c * K);
  const { sectors, secOf, placed } = packed;
  const where = new Map(placed.map(p => [p.e.id, p]));
  const cells = [], byEvent = new Map(), stacks = [];
  let maxStack = 0;
  const roadTh = Math.PI / 2;                    // 年份路在缺口正中
  for (let c = 0; c < ncol; c++) {
    const year = y0 + c, ev = by.get(year) || [];
    const road = { c, r: 0, ...at(rad[c], roadTh), year, road: true, event: null, region: null, scale: Math.min(0.9, K * 0.9) };
    cells.push(road);
    const col = [road];
    ev.forEach((e, k) => {
      const p = where.get(e.id);
      const cell = { c, r: k + 1, ...p.c, year, road: false, event: e, region: e.region };
      cells.push(cell); col.push(cell); byEvent.set(e.id, cell);
    });
    stacks.push(col);
    maxStack = Math.max(maxStack, ev.length);
  }
  // 扇形底色带 + 区域名（扇形外沿和内沿各一个）
  const ring = (r0, r1, a0, a1) => { const n = Math.max(4, Math.ceil((a1 - a0) * 24)), o = [], i = []; for (let k = 0; k <= n; k++) { const th = a0 + (a1 - a0) * k / n; const p = pol(r1, th), q = pol(r0, th); o.push([p.x, p.y]); i.push([q.x, q.y]); } return o.concat(i.reverse()); };
  const lanes = sectors.map(s => ({ region: s.region, polygon: ring(R0 - 1, RMAX + 1, s.a0 + 0.004, s.a1 - 0.004), cells: cells.filter(d => d.region === s.region) }));
  // 国家 × 阶段的底图格子：扇形里从 from 那一圈到 to 那一圈的一段环（阶段含 from、不含 to，最后一段含末年）。
  // 注脚的候选位置：格子的四个角往里缩一点（图像主体放在格子中间，角上最不容易压到）
  const stageCells = [];
  for (const st of pack.stages || []) {
    const s = secOf.get(st.region); if (!s) continue;
    const r0 = st.from <= y0 ? R0 - 1 : R0 + (st.from - y0 - 0.5) * K, r1 = st.to >= y1 ? RMAX + 1 : R0 + (st.to - y0 - 0.5) * K;
    const a0 = s.a0 + 0.004, a1 = s.a1 - 0.004, mid = (a0 + a1) / 2, rm = (r0 + r1) / 2, c = pol(rm, mid);
    // 候选点：格子里撒一片（半径 5 档 × 角度 9 档），离格子中心越远越先试（图像主体在中间）
    const foot = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 9; j++) { const q = pol(r0 + (r1 - r0) * (0.08 + 0.84 * i / 4), a0 + (a1 - a0) * (0.06 + 0.88 * j / 8)); foot.push({ x: q.x, y: q.y }); }
    foot.sort((p, q) => Math.hypot(q.x - c.x, q.y - c.y) - Math.hypot(p.x - c.x, p.y - c.y));
    const label = pol(r0 + 1.6, mid);
    // 格子太窄（径向厚度或中线弧长不到 SMALL_CELL）：图裁出来认不出，不铺图，改成纯色＋这一格里最多的那类事的图标
    const small = Math.min(r1 - r0, (a1 - a0) * rm) < SMALL_CELL;
    const own = cells.filter(d => d.event && d.region === st.region && !d.event.paths && !d.event.answers && d.year >= st.from && (d.year < st.to || st.to >= y1));
    const tally = new Map(); own.forEach(d => tally.set(d.event.kind, (tally.get(d.event.kind) || 0) + 1));
    const icon = [...tally].sort((p, q) => q[1] - p[1])[0]?.[0] || null;
    stageCells.push({ ...st, r0, r1, a0, a1, polygon: ring(r0, r1, a0, a1), center: { x: c.x, y: c.y }, foot, labelAt: { x: label.x, y: label.y }, small, icon });
  }
  // 各国阶段名的列表写在扇区外沿（盘外）：候选位置是扇区外沿上的几点，n 是朝外的方向
  const stageRims = [...new Set(stageCells.map(c => c.region))].map(region => {
    const s = secOf.get(region);
    return { region, spots: [0.5, 0.35, 0.65, 0.2, 0.8, 0.05, 0.95].map(f => { const th = s.a0 + (s.a1 - s.a0) * f, q = pol(RMAX + 1.4, th), o = pol(RMAX + 2.4, th); return { x: q.x, y: q.y, nx: o.x - q.x, ny: o.y - q.y }; }) };
  });
  // 子道的分隔线和道名（道名写在扇形外沿，区域名的里侧）
  const strandLines = [], strandLabels = [];
  for (const s of sectors) if (split.has(s.region)) {
    const n = strands.length;
    for (let i = 1; i < n; i++) { const th = s.a0 + (s.a1 - s.a0) * i / n; const p = pol(R0 - 1, th), q = pol(RMAX + 1, th); strandLines.push({ region: s.region, path: [[p.x, p.y], [q.x, q.y]] }); }
    (pack.strands || []).forEach((st, i) => { const p = pol(RMAX + 1.2, s.a0 + (s.a1 - s.a0) * (i + 0.5) / n); strandLabels.push({ region: s.region, strand: st.id, name: st.name, x: p.x, y: p.y }); });
  }
  const clusters = [];
  // 每个扇形一个区域名，写在外沿；各备几个候选位置（扇形中线和两侧、离边远一点近一点），压到棋子就换下一个
  for (const s of sectors) {
    const mid = (s.a0 + s.a1) / 2, w = s.a1 - s.a0, cells = lanes.find(l => l.region === s.region).cells;
    const out = RMAX + (split.has(s.region) ? 4.2 : 2.6);
    const outer = [out, out + 1.4].flatMap(rr => [0, -0.3, 0.3].map(f => pol(rr, mid + f * w)));
    clusters.push({ year: null, region: s.region, cells, spots: outer });   // 圆心洞边不再写简称（和外沿重复）
  }
  const yearMark = c => { const p = pol(rad[c], roadTh); return { x: p.x, y: p.y }; };   // 路面中心；界面按路在屏幕上的方向把字推到路的一侧
  // 时期：缺口里贴着年份路右侧的直条，从 from 年那一圈到 to 年那一圈；lane 0 最靠路，往右一道一道排。
  // 名字写在条子右边（左对齐），全景只写名字
  const side = (rr, d) => { const p = pol(rr, roadTh), q = pol(1, roadTh + Math.PI / 2); return [p.x + q.x * d, p.y + q.y * d]; };
  const periods = [];
  for (const p of pack.periods || []) {
    const ca = Math.max(p.from, y0) - y0, cb = Math.min(p.to, y1) - y0;
    if (cb <= ca) continue;
    const lane = p.lane || 0, d0 = 1.4 + lane * 2.3, d1 = d0 + 1.9, ra = rad[ca] + 0.15, rb = rad[cb] - 0.15;
    const polygon = [side(ra, d0), side(rb, d0), side(rb, d1), side(ra, d1)];
    const q = pol(1, roadTh + Math.PI / 2);
    // 名字只贴着自己的条子写（不往远处挪，挪远了就认不出是哪一段）；写不下就不写，图例里有全部时期
    const spots = [0].flatMap(dx => [0.5, 0.3, 0.7, 0, 1].map(f => { const [x, y] = side(ra + (rb - ra) * f, d1 + 0.6); return { x, y, nx: q.x, ny: q.y, left: true, lane, extra: dx }; }));   // dx：屏幕上再往右挪几像素，第二道的名字排在第一道名字的右边
    periods.push({ ...p, lane, polygon, line: [], ends: [[side(ra, 0.6), side(ra, d1)], [side(rb, 0.6), side(rb, d1)]], mid: spots[0], spots, cutStart: p.from < y0, cutEnd: p.to > y1 });
  }
  for (const ln of new Set(periods.map(p => p.lane))) periods.filter(p => p.lane === ln).sort((p, q) => p.from - q.from).forEach((p, k) => { p.k = k; });
  const ext = RMAX + (split.size ? 5.5 : 4);
  const bounds = { minX: -ext, maxX: ext, minY: -ext, maxY: ext };
  const cellAt = (year, k = 1) => (year < y0 || year > y1 ? null : at(rad[year - y0], roadTh));
  // 十年一道同心圆（全景也画）；pack.keyYears 里的年份（如一场大革命那年）加粗
  const circle = rr => { const out = []; for (let k = 0; k <= 160; k++) { const p = pol(rr, k / 160 * 2 * Math.PI); out.push([p.x, p.y]); } return out; };
  // 问题那一道（起始年 → to）
  const bars = placed.filter(p => p.e.to > p.e.year).map(p => ({ id: p.e.id, region: p.e.region, th: p.th, from: p.e.year, to: Math.min(p.e.to, y1),
    path: [p.c, pol(R0 + (Math.min(p.e.to, y1) - y0) * K, p.th)].map(q => [q.x, q.y]) }));
  const thOf = new Map(placed.map(p => [p.e.id, p.th]));
  const arc = (rr, t0, t1) => { const n = Math.max(2, Math.ceil(Math.abs(t1 - t0) * rr / 0.6)), o = []; for (let k = 0; k <= n; k++) { const q = pol(rr, t0 + (t1 - t0) * k / n); o.push([q.x, q.y]); } return o; };
  // 连线：一件事 / 一部书沿它自己那一年的圈，弧线走到问题那一道上（年份在问题的时段外，就先走到最近的一端）
  const linkPath = (itemId, problemId) => {
    const a = where.get(itemId), b = bars.find(x => x.id === problemId) || (where.get(problemId) && { th: where.get(problemId).th, from: where.get(problemId).e.year, to: where.get(problemId).e.year });
    if (!a || !b) return null;
    const y = a.e.year, rr = R0 + (y - y0) * K, yy = Math.max(b.from, Math.min(b.to, y)), q = pol(R0 + (yy - y0) * K, b.th);
    // 别国扇形里的东西：直接拉一道直线（沿圈走要绕大半个盘，会被看成年份圈）
    const qe = where.get(problemId);
    if (qe && a.e.region !== qe.e.region) return [[a.c.x, a.c.y], [q.x, q.y]];
    const path = arc(rr, a.th, b.th);
    if (y !== yy) path.push([q.x, q.y]);
    return path;
  };
  // 跨国的同类问题：两个问题之间，沿较晚那一年的圈连一道弧（不穿过年份路的缺口）
  const themePath = (q1, q2) => {
    const a = where.get(q1), b = where.get(q2); if (!a || !b) return null;
    const y = Math.max(a.e.year, b.e.year), rr = R0 + (y - y0) * K;
    const p0 = pol(R0 + (a.e.year - y0) * K, a.th), p1 = pol(R0 + (b.e.year - y0) * K, b.th);
    return [[p0.x, p0.y], ...arc(rr, a.th, b.th), [p1.x, p1.y]];
  };
  // 合流、分裂：扇形里画几道细线。合流：几道线在那一年收成一点；分裂：从那一年的一点分出去，一直通到外沿
  const history = [];
  for (const h of pack.regionHistory || []) {
    const s = secOf.get(h.region); if (!s) continue;
    const ry = R0 + (h.year - y0) * K, span = 6 * K, mid = (s.a0 + s.a1) / 2, lines = [];
    for (let i = 1; i < h.parts; i++) {
      const t = s.a0 + (s.a1 - s.a0) * i / h.parts;
      if (h.type === 'merge') lines.push([...arc(R0, t, t), ...arc(Math.max(R0, ry - span), t, t), [pol(ry, mid).x, pol(ry, mid).y]]);
      else lines.push([[pol(ry, mid).x, pol(ry, mid).y], ...arc(ry + span, t, t), ...arc(RMAX, t, t)]);
    }
    const lp = pol(ry, mid);
    // 说明的候选位置：那一年的圈上（扇形中线和两侧）；扇形窄、写不下时，挪到盘的外沿（同一扇形的几条往外一层层排）
    const w = s.a1 - s.a0, out = RMAX + (split.has(h.region) ? 7 : 5.5);
    const spots = [...(pack.stages && pack.stages.some(x => x.region === h.region) ? [] : [[ry, mid], [ry, mid - w / 4], [ry, mid + w / 4]]), ...[0, 1, 2, 3, 4, 5].flatMap(k => [0, -0.04, 0.04, -0.09, 0.09, -0.14, 0.14, -0.2, 0.2].map(f => [out + k * 2.4, mid + f]))].map(([r2, t]) => { const q = pol(r2, t); return { x: q.x, y: q.y }; });
    history.push({ ...h, lines, at: { x: lp.x, y: lp.y }, spots });
  }
  const keys = new Set(pack.keyYears || []);
  const rings = [];
  for (let c = 0; c < ncol; c++) { const year = y0 + c; if (year % 10 === 0 || keys.has(year)) rings.push({ year, key: keys.has(year), path: circle(rad[c]) }); }
  return { cells, byEvent, stacks, clusters, lanes, sectors, stageCells, stageRims, rings, K, R0, RMAX, rad, bars, linkPath, themePath, history, focus, thetaOf: id => thOf.get(id), strandLines, strandLabels, maxRow: 0, periods, maxStack, ncol, y0, y1, portrait: false, bounds, center: [0, 0], cellAt, slot: null, yearMark, track: null, tilt: 90, mode: 'disc',
    roadPerp: (q => ({ x: q.x, y: q.y }))(pol(1, roadTh + Math.PI / 2)),   // 垂直于年份路、指向时期条一侧的单位向量（年份写在另一侧）
    // 某一年那一圈（高亮时画一道亮圈，同一年的事一眼连成一圈）
    yearRing: year => { if (year < y0 || year > y1) return null; const rr = rad[year - y0], out = []; for (let k = 0; k <= 96; k++) { const p = pol(rr, k / 96 * 2 * Math.PI); out.push([p.x, p.y]); } return out; } };
}

// 把 events.json 里的几道合成一张表：事件照旧；问题、思想（pack.strands 里带 list 的道）加上 strand 和棋子类别
export function items(pack, data) {
  const out = data.events.slice();
  for (const s of pack.strands || []) if (s.list) for (const x of data[s.list] || []) out.push({ ...x, strand: s.id, kind: s.kind, group: x.group ?? null });   // 著作也能属于一个事件组（如 1848 年革命）
  return out;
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
      sources: [], verified: false, test: true,
    });
  }
  return out;
}
