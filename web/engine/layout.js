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

export function layout(pack, events, { portrait = false, mode = 'disc' } = {}) {
  if (mode === 'disc') return discLayout(pack, events);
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
export function discLayout(pack, events) {
  const [y0, y1] = pack.range, ncol = y1 - y0 + 1;
  const by = new Map();
  for (const e of events) { if (!by.has(e.year)) by.set(e.year, []); by.get(e.year).push(e); }
  const sort = sorter(pack);
  for (const list of by.values()) list.sort(sort);
  const count = new Map();
  for (const e of events) count.set(e.region, (count.get(e.region) || 0) + 1);
  // 半径：圆心留洞；有事件的年份那一圈按事件数加厚（事件多的年份把后面的圈往外推，早期密集的几年就摊得开），空年份只占一小段
  const WEDGE = 0.55, A = 2 * Math.PI - WEDGE, PITCH = 2.1;   // PITCH：同一圈上相邻两颗棋子沿圆周的距离
  const regs = pack.regions.filter(x => count.has(x.id));
  // 道：一个扇形里有问题、思想时，扇形再均分成几条子道（事件 / 问题 / 思想，顺时针），同一年的东西各走各的道
  const strands = (pack.strands || [{ id: 'event' }]).map(s => s.id), sOf = e => e.strand || strands[0];
  const split = new Set(events.filter(e => sOf(e) !== strands[0]).map(e => e.region));
  const nSub = reg => (split.has(reg) ? strands.length : 1);
  const perYear = new Map();                         // 年份 → (区域|道 → 件数)
  for (const e of events) { if (!perYear.has(e.year)) perYear.set(e.year, new Map()); const m = perYear.get(e.year), k = e.region + '|' + sOf(e); m.set(k, (m.get(k) || 0) + 1); }
  const radii = R0 => {
    const rad = []; let r = R0;
    for (let c = 0; c < ncol; c++) { const n = (by.get(y0 + c) || []).length, t = n ? 1.45 + 0.3 * n : 0.45; r += t / 2; rad.push(r); r += t / 2; }
    return { rad, RMAX: r };
  };
  // 扇形：先按事件数分；再保底，某国某年有几件，那一圈上它的弧长就要放得下几颗棋子
  const fit = rad => {
    const need = new Map(regs.map(x => [x.id, 0]));
    for (const [y, m] of perYear) for (const [k, n] of m) { const reg = k.split('|')[0]; need.set(reg, Math.max(need.get(reg), nSub(reg) * (n * PITCH + 0.2) / rad[y - y0])); }
    const ang = new Map(), fixed = new Set();
    for (let it = 0; it < regs.length + 1; it++) {
      const free = regs.filter(x => !fixed.has(x.id)), left = A - [...fixed].reduce((t, id) => t + need.get(id), 0);
      const tot = free.reduce((t, x) => t + count.get(x.id), 0);
      let changed = false;
      for (const x of free) { const v = left * count.get(x.id) / tot; ang.set(x.id, v); if (v < need.get(x.id)) { fixed.add(x.id); changed = true; } }
      for (const id of fixed) ang.set(id, need.get(id));
      if (!changed) break;
    }
    const sum = regs.reduce((t, x) => t + ang.get(x.id), 0);
    return sum <= A + 1e-9 ? ang : null;               // 保底加起来超过一圈：圆心的洞要再大
  };
  let R0 = 20, rad, RMAX, ang;   // 圆心留洞：洞越大，最早那几圈越长
  for (;; R0 += 1) { ({ rad, RMAX } = radii(R0)); ang = fit(rad); if (ang) break; }
  const start = Math.PI / 2 + WEDGE / 2;        // 缺口朝上（12 点方向），扇区顺时针排
  const sectors = [];
  let a = start;
  for (const x of regs) { const span = ang.get(x.id); sectors.push({ region: x.id, a0: a, a1: a + span }); a += span; }
  const secOf = new Map(sectors.map(s => [s.region, s]));
  const pol = (rr, th) => ({ x: rr * Math.cos(-th + Math.PI), y: rr * Math.sin(-th + Math.PI) });
  const at = (rr, th) => { const p = pol(rr, th); const nx = p.x / rr, ny = p.y / rr; return { x: p.x, y: p.y, nx, ny, tx: -ny, ty: nx, rot: Math.atan2(nx, -ny) }; };
  const cells = [], byEvent = new Map(), stacks = [];
  let maxStack = 0;
  const roadTh = Math.PI / 2;                    // 年份路在缺口正中
  for (let c = 0; c < ncol; c++) {
    const year = y0 + c, ev = by.get(year) || [];
    const road = { c, r: 0, ...at(rad[c], roadTh), year, road: true, event: null, region: null, scale: by.has(year) || year % 10 === 0 ? 0.9 : 0.3 };
    cells.push(road);
    const col = [road];
    const per = new Map();
    for (const e of ev) { const k = e.region + '|' + sOf(e); if (!per.has(k)) per.set(k, []); per.get(k).push(e); }
    for (const [k, list] of per) {
      const reg = list[0].region, s = secOf.get(reg), n = nSub(reg), i = n > 1 ? strands.indexOf(sOf(list[0])) : 0;
      const mid = s.a0 + (s.a1 - s.a0) * (i + 0.5) / n, gap = PITCH / rad[c];
      list.forEach((e, k) => {
        const th = mid + (k - (list.length - 1) / 2) * gap;
        const cell = { c, r: k + 1, ...at(rad[c], th), year, road: false, event: e, region: reg };
        cells.push(cell); col.push(cell); byEvent.set(e.id, cell);
      });
    }
    stacks.push(col);
    maxStack = Math.max(maxStack, ev.length);
  }
  // 扇形底色带 + 区域名（扇形外沿和内沿各一个）
  const ring = (r0, r1, a0, a1) => { const n = Math.max(4, Math.ceil((a1 - a0) * 24)), o = [], i = []; for (let k = 0; k <= n; k++) { const th = a0 + (a1 - a0) * k / n; const p = pol(r1, th), q = pol(r0, th); o.push([p.x, p.y]); i.push([q.x, q.y]); } return o.concat(i.reverse()); };
  const lanes = sectors.map(s => ({ region: s.region, polygon: ring(R0 - 1, RMAX + 1, s.a0 + 0.004, s.a1 - 0.004), cells: cells.filter(d => d.region === s.region) }));
  // 子道的分隔线和道名（道名写在扇形外沿，区域名的里侧）
  const strandLines = [], strandLabels = [];
  for (const s of sectors) if (split.has(s.region)) {
    const n = strands.length;
    for (let i = 1; i < n; i++) { const th = s.a0 + (s.a1 - s.a0) * i / n; const p = pol(R0 - 1, th), q = pol(RMAX + 1, th); strandLines.push({ region: s.region, path: [[p.x, p.y], [q.x, q.y]] }); }
    (pack.strands || []).forEach((st, i) => { const p = pol(RMAX + 1.2, s.a0 + (s.a1 - s.a0) * (i + 0.5) / n); strandLabels.push({ region: s.region, strand: st.id, name: st.name, x: p.x, y: p.y }); });
  }
  const clusters = [];
  // 每个扇形两个区域名：外沿一个、圆心洞边一个；各备几个候选位置（扇形中线和两侧、离边远一点近一点），压到棋子就换下一个
  for (const s of sectors) {
    const mid = (s.a0 + s.a1) / 2, w = s.a1 - s.a0, cells = lanes.find(l => l.region === s.region).cells;
    const out = RMAX + (split.has(s.region) ? 4.2 : 2.6);
    const outer = [out, out - 1.4].flatMap(rr => [0, -0.3, 0.3].map(f => pol(rr, mid + f * w)));
    const inner = [R0 - 2.2, R0 - 3.6].flatMap(rr => [0, -0.3, 0.3, -0.45, 0.45].map(f => pol(rr, mid + f * w))).filter(p => Math.hypot(p.x, p.y) > 2);
    clusters.push({ year: null, region: s.region, cells, spots: outer }, { year: null, region: s.region, cells, spots: inner });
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
  return { cells, byEvent, stacks, clusters, lanes, sectors, strandLines, strandLabels, maxRow: 0, periods, maxStack, ncol, y0, y1, portrait: false, bounds, center: [0, 0], cellAt, slot: null, yearMark, track: null, tilt: 62, mode: 'disc',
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
