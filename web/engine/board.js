// 沙盘：deck.gl 图层组装、相机、光照。不认识任何世纪，所有内容来自 pack 和 layout。
import { hexPolygon, R } from './layout.js';

const INK = [27, 31, 39];              // #1b1f27 描边
// 深色底（学台湾那一版的界面）：底色 #0e1116，路面是中灰，逢十那格亮一点
const BG = [14, 17, 22];
const ROAD = [74, 82, 94], ROAD_DECADE = [130, 140, 154];
const LINE = [200, 206, 216];             // 深底上的细线（分隔线、刻度）
const H_ROAD = 0.15, H_EVENT = 0.22, H_LIFT = 0.9;   // 事件格压低，棋子站在上面；选中的抬起
const MODEL_MIN_PX = 18;               // 选中一格时镜头至少放大到格子半径这么多像素
const MAX_ZOOM = 8;
// 问题的颜色：属于一个问题的事件染成它的颜色，不属于问题的是灰色（GOALS：事件属于哪个问题靠颜色一眼看出）。
// 避开街垒旗子的红和选中年份圈的金
const PROBLEM_COLORS = [[79, 195, 247], [129, 199, 132], [255, 167, 38], [179, 157, 219], [240, 98, 146], [77, 182, 172],
  [220, 231, 117], [121, 134, 203], [255, 138, 101], [188, 170, 164], [128, 222, 234], [206, 147, 216]];
const NO_PROBLEM = [150, 154, 160];
const WASH = 0.3;                        // 底图上的暗色遮罩

// HSL → RGB（0–255）
export function hsl(h, s, l) {
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)].map(v => Math.round(v * 255));
}
export const regionBase = r => hsl(r.hue, r.sat ?? 0.5, r.light ?? 0.62);
export const lighten = c => c.map(v => Math.round(v + (255 - v) * 0.38));
export const darken = c => c.map(v => Math.round(v * 0.78));

export function createBoard({ parent, pack, packBase, onSelect, onView }) {
  const { Deck, OrbitView, PolygonLayer, IconLayer, PathLayer, BitmapLayer, ScatterplotLayer, LightingEffect, AmbientLight, DirectionalLight, LinearInterpolator } = window.deck;

  const colors = new Map(pack.regions.map(r => [r.id, darken(regionBase(r))]));
  const art = new Map(pack.kinds.map(k => [k.id, packBase + k.art]));
  // 棋子的木座（SVG 里的 <g id="base">）按区域重新上色：形状说类别，底座颜色说区域
  const svgText = new Map(), tinted = new Map();
  const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  function pieceUrl(kind, region) {
    const key = kind + '|' + region;
    if (tinted.has(key)) return tinted.get(key);
    const src = svgText.get(kind), c = colors.get(region);
    if (!src || !c) return art.get(kind);
    const i = src.indexOf('<g id="base">'), j = src.indexOf('</g>', i);
    if (i < 0) return art.get(kind);
    // 原木色的各个面深浅不同：按它和最亮那面的比例，换成区域色的同样深浅
    const seg = src.slice(i, j), fills = [...seg.matchAll(/fill="#([0-9a-f]{6})"/g)].map(m => parseInt(m[1].slice(0, 2), 16));
    const top = Math.max(...fills), base = c;
    const out = seg.replace(/fill="#([0-9a-f]{6})"/g, (_, h) => `fill="${hex(base.map(v => Math.round(v * parseInt(h.slice(0, 2), 16) / top)))}"`);
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src.slice(0, i) + out + src.slice(j));
    tinted.set(key, url);
    return url;
  }
  const artReady = Promise.all([...art].map(([k, u]) => fetch(u).then(r => r.text()).then(t => svgText.set(k, t)).catch(() => {})));

  const state = { L: null, sel: null, ticks: true, borders: true, periods: false, view: null, fitZoom: 3, moved: false,
    size: [parent.clientWidth || 1, parent.clientHeight || 1] };
  const lighting = new LightingEffect({
    amb: new AmbientLight({ color: [255, 248, 235], intensity: 0.95 }),
    sun: new DirectionalLight({ color: [255, 240, 220], intensity: 1.25, direction: [-2, 3, -6] }),
  });
  const view = new OrbitView({ id: 'orbit', orbitAxis: 'Z', fovy: 35 });

  // 选中：{ group, eventId }、{ eventId, chain }、{ region } 或 { kind }。被选中的格子 = 同组全部，或没有组时就这一格
  const lit = cell => {
    const s = state.sel, e = cell.event;
    if (!s || !e) return false;
    if (s.region) return e.region === s.region;   // 图例里点了一个区域
    if (s.kind) return e.kind === s.kind;         // 图例里点了一类棋子
    if (s.chain) return s.chain.has(e.id);        // 点了问题或思想：这条链上的事、问题、思想
    if (s.period) return e.year >= s.from && (e.year < s.to || (s.end && e.year === s.to));   // 图例里点了一个时期：这段年份里的全部
    return s.group ? e.group === s.group : e.id === s.eventId;
  };
  // level：同一格往上叠的第几层（一国一行时同一年同一国的几件）
  const H_LEVEL = 2.2;
  const heightOf = cell => (cell.road ? H_ROAD : (lit(cell) ? H_LIFT : H_EVENT) + (cell.level || 0) * H_LEVEL);
  // 事件格本身只是淡淡的区域色，颜色主要由棋子底座来说
  // 深底上：扇形底色是区域色压暗（混 62% 底色），事件格稍亮一点
  const pale = c => c.map((v, i) => Math.round(v * 0.62 + BG[i] * 0.38));
  const deep = c => c.map((v, i) => Math.round(v * 0.38 + BG[i] * 0.62));
  const colorOf = cell => {
    const c = cell.road ? ((cell.year % 10 === 0) ? ROAD_DECADE : ROAD) : pale(colors.get(cell.region));
    return c;
  };

  // 区域交界：同一摞里相邻两格区域不同，就在里面那格朝外的边上画一道
  function borderPaths(L) {
    const out = [];
    for (const col of L.stacks) for (let k = 1; k + 1 < col.length; k++) if (col[k].region !== col[k + 1].region && Math.abs(col[k + 1].r - col[k].r - 1) < 1e-6) {
      const d = col[k], v = hexPolygon(d.x, d.y, 1, d.rot);
      out.push({ cell: d, path: [v[1], v[2]] });
    }
    return out;
  }
  // 十年刻度：从路面朝环内画一小段
  function decadeLines(L) {
    return L.stacks.map(col => col[0]).filter(d => d.year % 10 === 0)
      .map(d => ({ path: [[d.x - d.nx * 0.9, d.y - d.ny * 0.9, 0.02], [d.x - d.nx * 1.7, d.y - d.ny * 1.7, 0.02]] }));
  }

  // ---------- 国家 × 阶段底图 ----------
  // 所有格子的图合成到一张画布上，当一张贴图铺在盘面上。图按极坐标贴进扇形格子：
  // u = (θ − θ起) / (θ止 − θ起) 沿弧走，v = (r − r内) / (r外 − r内) 沿半径走，整幅图都在格子里（四个角对四个角）。
  // ① 先按格子"弧长 : 厚度"把图轻微裁一下，免得拉伸；裁的时候保住主体（focus），主体太宽就宁可留一点拉伸。
  // ② 图的上边朝屏幕上方：格子朝外的方向在屏幕上朝上（上半圈），图的上边就是外沿；朝下（下半圈）就倒过来，上边是内沿。
  //    盘面转过去、格子越过水平线时重新合成。
  const imgCache = new Map();
  const loadImg = url => { if (!imgCache.has(url)) imgCache.set(url, new Promise(ok => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = url; })); return imgCache.get(url); };
  const FOCUS = [0.32, 0.28, 0.68, 0.72];   // 没标主体时：图的中间那块
  const base = { canvas: null, E: 0, subjects: [], frames: [], seq: 0, flips: '' };
  const imageOf = st => (st.candidates || [])[st.image ?? 0] || null;
  const polW = (r, th) => [r * Math.cos(Math.PI - th), r * Math.sin(Math.PI - th)];   // 和 layout 的极坐标一致
  const thOfW = (x, y, mid) => { let t = Math.PI - Math.atan2(y, x); while (t - mid > Math.PI) t -= 2 * Math.PI; while (mid - t > Math.PI) t += 2 * Math.PI; return t; };
  // 格子的图上边朝外吗：格子中心往外挪一点，看屏幕上是不是往上走（按当前相机算，不用 deck 上一帧的视口）
  function topOut(c) {
    if (!state.view) return true;
    const vp = view.makeViewport({ width: state.size[0], height: state.size[1], viewState: state.view }), mid = (c.a0 + c.a1) / 2, rm = (c.r0 + c.r1) / 2;
    const a = vp.project([...polW(rm, mid), 0]), b = vp.project([...polW(rm + 1, mid), 0]);
    return b[1] - a[1] < 0;
  }
  const flipKey = L => (L.stageCells || []).filter(c => !c.small).map(c => (topOut(c) ? 1 : 0)).join('');
  // 图里的一点 (x 右, y 下，0–1) → 格子里的 (r, θ)
  const toPolar = (c, out, x, y) => (out ? [c.r1 - (c.r1 - c.r0) * y, c.a0 + (c.a1 - c.a0) * x] : [c.r0 + (c.r1 - c.r0) * y, c.a1 - (c.a1 - c.a0) * x]);
  // 画一个三角形：图上的三点 s 映射到画布上的三点 d（仿射），边上多描半个像素免得出缝
  function tri(g, im, s, d) {
    const [[x0, y0], [x1, y1], [x2, y2]] = s, [[u0, v0], [u1, v1], [u2, v2]] = d;
    const den = x0 * (y1 - y2) + x1 * (y2 - y0) + x2 * (y0 - y1); if (!den) return;
    const a = (u0 * (y1 - y2) + u1 * (y2 - y0) + u2 * (y0 - y1)) / den, b = (v0 * (y1 - y2) + v1 * (y2 - y0) + v2 * (y0 - y1)) / den;
    const c = (u0 * (x2 - x1) + u1 * (x0 - x2) + u2 * (x1 - x0)) / den, dd = (v0 * (x2 - x1) + v1 * (x0 - x2) + v2 * (x1 - x0)) / den;
    const e = (u0 * (x1 * y2 - x2 * y1) + u1 * (x2 * y0 - x0 * y2) + u2 * (x0 * y1 - x1 * y0)) / den, f = (v0 * (x1 * y2 - x2 * y1) + v1 * (x2 * y0 - x0 * y2) + v2 * (x0 * y1 - x1 * y0)) / den;
    const cx = (u0 + u1 + u2) / 3, cy = (v0 + v1 + v2) / 3, grow = p => { const dx = p[0] - cx, dy = p[1] - cy, n = Math.hypot(dx, dy) || 1; return [p[0] + dx / n * 0.6, p[1] + dy / n * 0.6]; };
    const q = d.map(grow);
    g.save(); g.beginPath(); g.moveTo(q[0][0], q[0][1]); g.lineTo(q[1][0], q[1][1]); g.lineTo(q[2][0], q[2][1]); g.closePath(); g.clip();
    g.setTransform(a, b, c, dd, e, f); g.drawImage(im, 0, 0); g.restore();
  }
  // 格子太窄的（layout 标了 small）不铺图：纯色＋这一格最多的那类事的图标
  async function composeBase(L) {
    const my = ++base.seq; base.busy = true; const all = L.stageCells || [], cells = all.filter(c => !c.small && imageOf(c)), plain = all.filter(c => c.small);
    if (!all.length) { base.canvas = null; base.subjects = []; base.frames = []; base.busy = false; return; }
    const imgs = await Promise.all(cells.map(c => loadImg(packBase + imageOf(c).src)));
    const icons = await Promise.all(plain.map(c => (c.icon && art.has(c.icon) ? loadImg(art.get(c.icon)) : null)));
    if (my !== base.seq) return;
    const E = L.RMAX + 2, N = innerWidth < 700 ? 1 << 11 : 1 << 12;   // 贴图边长：手机 2K，电脑 4K
    const cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d'), k = N / (2 * E);
    const toPx = (x, y) => [(x + E) * k, (E - y) * k];
    const clip = pts => { g.beginPath(); pts.forEach((p, j) => (j ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.clip(); };
    const subjects = [], frames = [];
    for (const d of data.icons || []) { d.x = d.cell.x; d.y = d.cell.y; d.inSub = false; }
    base.flips = flipKey(L);
    cells.forEach((c, i) => {
      const im = imgs[i]; if (!im) return;
      const out = topOut(c), f = imageOf(c).focus || FOCUS, iw = im.naturalWidth, ih = im.naturalHeight;
      // ① 按格子的 弧长 : 厚度 裁图，裁框以主体为中心、不切掉主体
      const rm = (c.r0 + c.r1) / 2, want = (c.a1 - c.a0) * rm / (c.r1 - c.r0);
      let cw = iw, ch = ih;
      if (iw / ih > want) cw = Math.min(iw, Math.max(ih * want, (f[2] - f[0]) * iw)); else ch = Math.min(ih, Math.max(iw / want, (f[3] - f[1]) * ih));
      const cx0 = Math.max(0, Math.min(iw - cw, (f[0] + f[2]) / 2 * iw - cw / 2)), cy0 = Math.max(0, Math.min(ih - ch, (f[1] + f[3]) / 2 * ih - ch / 2));
      // 网格：沿弧 nu 段、沿半径 nv 段，每段两个三角形
      const nu = Math.max(6, Math.min(40, Math.ceil((c.a1 - c.a0) * rm / 1.2))), nv = 3;
      const P = (x, y) => { const [r, th] = toPolar(c, out, x, y); return toPx(...polW(r, th)); };
      const S = (x, y) => [cx0 + x * cw, cy0 + y * ch];
      for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
        const x0 = a / nu, x1 = (a + 1) / nu, y0 = b / nv, y1 = (b + 1) / nv;
        tri(g, im, [S(x0, y0), S(x1, y0), S(x1, y1)], [P(x0, y0), P(x1, y0), P(x1, y1)]);
        tri(g, im, [S(x0, y0), S(x1, y1), S(x0, y1)], [P(x0, y0), P(x1, y1), P(x0, y1)]);
      }
      const pts = c.polygon.map(([x, y]) => toPx(x, y)), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      g.save(); clip(pts); g.fillStyle = `rgba(14,17,22,${WASH})`; g.fillRect(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); g.restore();
      // 图的四个角、上边中点、下边中点落在世界坐标的哪里（测试用：四角对四角，上边朝屏幕上方）
      const W = (x, y) => polW(...toPolar(c, out, x, y));
      frames.push({ id: c.id, out, tl: W(0, 0), tr: W(1, 0), bl: W(0, 1), br: W(1, 1), top: W(0.5, 0), bottom: W(0.5, 1), corners: [polW(c.r0, c.a0), polW(c.r0, c.a1), polW(c.r1, c.a0), polW(c.r1, c.a1)] });
      // 主体：focus 在裁框里的位置 → 格子里的一块 (r, θ)
      const fx0 = Math.max(0, (f[0] * iw - cx0) / cw), fx1 = Math.min(1, (f[2] * iw - cx0) / cw), fy0 = Math.max(0, (f[1] * ih - cy0) / ch), fy1 = Math.min(1, (f[3] * ih - cy0) / ch);
      const [ra, ta] = toPolar(c, out, fx0, fy0), [rb, tb] = toPolar(c, out, fx1, fy1);
      const sub = { id: c.id, region: c.region, cell: c, r0: Math.min(ra, rb), r1: Math.max(ra, rb), t0: Math.min(ta, tb), t1: Math.max(ta, tb), mid: (c.a0 + c.a1) / 2 };
      subjects.push(sub);
      // 压在主体上的圆点：沿自己那一年的圈（半径不变）挪到主体外，不出格子，也不挪到别的圆点身上
      const mine = (data.icons || []).filter(d => d.cell.region === c.region && inPoly(d.x, d.y, c.polygon));
      for (const d of mine) {
        if (!inSub(sub, d.x, d.y)) continue;
        const rr = Math.hypot(d.x, d.y), th = thOfW(d.x, d.y, sub.mid);
        let moved = false;
        for (const gap of [2, 1.7]) {
          // 从主体的两条边往外试，近的一边先试
          const sides = th - sub.t0 < sub.t1 - th ? [[sub.t0, -1], [sub.t1, 1]] : [[sub.t1, 1], [sub.t0, -1]];
          for (let s = 1; s < 60 && !moved; s++) for (const [edge, sg] of sides) {
            const t = edge + sg * s * 0.5 / rr;
            if (t < c.a0 + 0.6 / rr || t > c.a1 - 0.6 / rr) continue;
            const [x, y] = polW(rr, t);
            if (!mine.some(o => o !== d && Math.hypot(o.x - x, o.y - y) < gap)) { d.x = x; d.y = y; moved = true; break; }
          }
          if (moved) break;
        }
        if (!moved) d.inSub = true;   // 挪不出去（主体两边都挤满了）：全景先不画，放大换成模型时再出来
      }
    });
    plain.forEach((c, i) => {
      const pts = c.polygon.map(([x, y]) => toPx(x, y)), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      g.save(); clip(pts);
      g.fillStyle = `rgb(${pale(colors.get(c.region)).join(',')})`; g.fillRect(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      g.restore();
      // 图标放在格子中线上，离圆点最远的地方；边长取格子窄边
      const im = icons[i]; if (!im) return;
      const w = Math.min(c.r1 - c.r0, (c.a1 - c.a0) * (c.r0 + c.r1) / 2) * k * 1.05;
      const mine = (data.icons || []).filter(d => d.cell.region === c.region && inPoly(d.x, d.y, c.polygon));
      let spot = c.center, far = -1;
      for (let t = 0.15; t <= 0.86; t += 0.05) {
        const [x, y] = polW(c.r0 + (c.r1 - c.r0) * t, (c.a0 + c.a1) / 2);
        const dmin = Math.min(99, ...mine.map(d => Math.hypot(d.x - x, d.y - y)));
        if (dmin > far) { far = dmin; spot = { x, y }; }
      }
      const [px, py] = toPx(spot.x, spot.y);
      g.drawImage(im, px - w / 2, py - w / 2, w, w);
    });
    if (data.icons) nearest(data.icons);
    Object.assign(base, { canvas: cv, E, subjects, frames, busy: false });
    deckgl.setProps({ layers: layers() });
    api.onBase && api.onBase();
  }
  // 盘面转过以后：有格子越过了水平线（图的上边要换一头），就重新合成
  let flipTimer = 0;
  const checkFlips = () => { if (!state.L || !base.canvas) return; clearTimeout(flipTimer); flipTimer = setTimeout(() => { if (state.L && flipKey(state.L) !== base.flips) { base.busy = true; composeBase(state.L); } }, 80); };
  // 点在不在多边形里（射线法）
  const inPoly = (x, y, P) => { let o = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) o = !o; } return o; };
  // 世界坐标上的一点落在哪个格子的图像主体上（主体框和格子的交集）
  // 世界坐标上的一点在不在某格图像的主体上（主体是格子里的一块 r × θ）
  function inSub(s, x, y) { const r = Math.hypot(x, y); if (r < s.r0 || r > s.r1) return false; const t = thOfW(x, y, s.mid); return t >= s.t0 && t <= s.t1; }
  const subjectAt = (x, y) => base.subjects.find(s => inSub(s, x, y)) || null;
  const stageAt = (x, y) => (state.L && state.L.stageCells || []).find(c => inPoly(x, y, c.polygon)) || null;

  let data = { cells: [], icons: [], borders: [], decades: [], rings: [], periods: [], lanes: [] };
  // 棋子：远处的先画，近处的压在上面（不做深度遮挡，只靠先后）
  const iconsOf = L => {
    const list = L.cells.filter(d => d.event && art.has(d.event.kind)).sort((a, b) => b.y - a.y)
      .map(d => ({ cell: d, x: d.x, y: d.y, key: d.event.kind + '|' + d.region, url: pieceUrl(d.event.kind, d.region), key0: (d.event.level ?? (d.event.paths ? 0 : 1)) === 0 }));
    nearest(list);
    return list;
  };
  // 每颗棋子到最近一颗的距离（世界坐标，按圆点的显示位置 x, y），按格子分桶找
  function nearest(list) {
    const G = 3, grid = new Map(), k = (x, y) => Math.floor(x / G) + ',' + Math.floor(y / G);
    for (const d of list) { const q = k(d.x, d.y); if (!grid.has(q)) grid.set(q, []); grid.get(q).push(d); }
    for (const d of list) {
      let nn = Infinity; const gx = Math.floor(d.x / G), gy = Math.floor(d.y / G);
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const o of grid.get((gx + i) + ',' + (gy + j)) || []) if (o !== d) nn = Math.min(nn, Math.hypot(o.x - d.x, o.y - d.y));
      d.nn = Math.min(nn, 2 * G);
    }
    // 关键事件（圆章）之间的距离：圆章只让着别的圆章，普通圆点被圆章盖住时全景先不画
    const keys = list.filter(d => d.key0);
    for (const d of keys) d.nnKey = Math.min(12, ...keys.filter(o => o !== d).map(o => Math.hypot(o.x - d.x, o.y - d.y)));
  }
  // 事件 → 问题：问题自己、引出它的事（from）、出路里的事（paths.refs）、结局（outcomeRefs）、回应它的书（answers）。一件事属于几个问题时取第一个
  const probOf = new Map(), probColor = new Map();
  function problemsOf(L) {
    probOf.clear(); probColor.clear();
    const evs = L.cells.filter(d => d.event).map(d => d.event), order = new Map(pack.regions.map((r, i) => [r.id, i]));
    const qs = evs.filter(e => e.paths).sort((a, b) => (order.get(a.region) - order.get(b.region)) || a.year - b.year);
    qs.forEach((q, i) => {
      probColor.set(q.id, PROBLEM_COLORS[i % PROBLEM_COLORS.length]);
      for (const id of [q.id, ...(q.from || []), ...(q.outcomeRefs || []), ...(q.paths || []).flatMap(p => p.refs || [])]) if (!probOf.has(id)) probOf.set(id, q.id);
    });
    for (const e of evs) if (e.answers && !probOf.has(e.id)) { const q = e.answers.find(a => probColor.has(a)); if (q) probOf.set(e.id, q); }
  }
  const eventColor = e => probColor.get(probOf.get(e.id)) || NO_PROBLEM;

  // 同一事件组的格子，按时间先后排（同月的按在摞里的位置）
  const byTime = (a, b) => a.year - b.year || (a.event.month ?? 13) - (b.event.month ?? 13) || a.r - b.r;
  const groupCells = group => (state.L && group ? state.L.cells.filter(d => d.event && d.event.group === group).sort(byTime) : []);
  // 路线（借鉴 taiwan 项目的支线连线）：相邻两站之间一段拱起的曲线，从抬起的格子顶面出发，
  // 往上拱、再往一侧稍弯，来回的两段才不会叠成一条。路线只表示先后，不代表因果。
  const cellPx = () => (state.view ? Math.pow(2, state.view.zoom) * R : 10);
  const lineStep = () => Math.max(0, Math.min(5, Math.round((cellPx() - 2) / 3)));  // 0–5 档，格子太小时不描边
  const lineColor = () => [...INK, [0, 50, 90, 140, 200, 255][lineStep()]];
  const zoomedIn = () => cellPx() >= MODEL_MIN_PX;
  // 有底图时：全景只画小圆点（浮在图上），放大过全景 1.5 倍以上才换成模型
  const hasBase = () => !!(state.L && state.L.stageCells && state.L.stageCells.length);
  const withImage = region => !!(state.L && state.L.stageCells && state.L.stageCells.some(c => c.region === region && imageOf(c)));
  // 圆点半径（像素）：稀处 3.8，密处按和最近一颗的距离缩小，两颗圆点（连白边）不相碰
  // 屏幕上一个世界单位多少像素（按当前的相机量，不用 deck 上一帧的视口；按缩放档缓存）
  let ppuKey = null, ppuVal = 1;
  const ppu = () => { const k = zoomKey() + '|' + state.size.join('x'); if (k !== ppuKey && state.view) { try { const vp = view.makeViewport({ width: state.size[0], height: state.size[1], viewState: state.view }), a = vp.project([0, 0, 0]), b = vp.project([1, 0, 0]); ppuVal = Math.hypot(b[0] - a[0], b[1] - a[1]) || ppuVal; ppuKey = k; } catch { /* 还没有视口 */ } } return ppuVal; };
  const dotR = d => Math.max(1.8, Math.min(3.8, (d.nn ?? 99) * ppu() / 2 - 1.4));
  // 关键事件的圆章大一些（最大 9），密处也按邻居距离缩小；小到放不下图标（BADGE_MIN）就只是圆点
  const BADGE_MIN = 5;
  const badgeR = d => Math.max(1.8, Math.min(8, (d.nnKey ?? 12) * ppu() / 2.9 - 1));   // 屏幕上按方框算不相叠，斜着挨的也算
  const pieceR = d => (d.key0 ? badgeR(d) : dotR(d));
  // 全景时被圆章盖住的普通圆点不画（放大后换成模型，都看得见）；按缩放档缓存
  let coverKey = null;
  const covered = () => {
    const k = zoomKey() + '|' + base.seq + '|' + state.size.join('x'); if (k === coverKey) return; coverKey = k;
    const L = data.icons || [], keys = L.filter(d => d.key0), u = ppu();
    for (const d of L) d.hid = !d.key0 && keys.some(b => Math.hypot(b.x - d.x, b.y - d.y) * u < (badgeR(b) + dotR(d) + 1.4) * 1.42);
  };
  const visibleDots = () => { covered(); return (data.icons || []).filter(d => !d.hid && !d.inSub); };
  const modelsOn = () => !hasBase() || (state.view && state.view.zoom >= state.fitZoom + 0.58);
  // 棋子大小（像素）：按它和最近一颗棋子的距离定，密的地方缩小，两颗棋子的图在屏幕上不相叠；
  // 棋子图里实物约占宽 0.78、高 0.9，所以中心距 d 时边长取 d/1.2。稀的地方最大 PIECE_MAX
  const PIECE_MAX = 34, PIECE_MIN = 5;
  const zoomKey = () => (state.view ? Math.round(state.view.zoom * 16) : 0);
  const sizePx = d => Math.max(PIECE_MIN, Math.min(PIECE_MAX, (d.nn ?? 99) * Math.pow(2, state.view ? state.view.zoom : 0) / 1.2));  // 放大到这一档，标签才写全名、时期才带年份

  // 时期带：宽带子，同一道里相邻两段一深一浅，名字写在带子里；中性色（颜色只表示区域）
  function periodLayers() {
    const on = state.periods, P = data.periods;
    return [
      new PolygonLayer({ id: 'periods', data: P, visible: on, getPolygon: d => d.polygon, filled: true, stroked: true,
        getFillColor: d => (d.k % 2 ? [150, 160, 174, 255] : [70, 78, 90, 255]), getLineColor: [14, 17, 22, 230], getLineWidth: 1.2, lineWidthUnits: 'pixels' }),
      new PathLayer({ id: 'p-ends', data: P.flatMap(d => d.ends), visible: on, getPath: d => d.map(([x, y]) => [x, y, 0.03]),
        getColor: [...LINE, 200], getWidth: 2, widthUnits: 'pixels' }),
    ];
  }

  // 有高亮时：路面和亮着的格子照常画；其余的压平、褪成很淡的一层（看得见别国同期有什么，但不抢眼）
  const shown = (list, cellOf) => (state.sel ? list.filter(d => { const c = cellOf(d); return c.road || lit(c); }) : list);
  const dimmed = (list, cellOf) => (state.sel ? list.filter(d => { const c = cellOf(d); return !c.road && !lit(c); }) : []);
  const DIM_CELL = 50, DIM_PIECE = 48, DIM_LANE = 70;   // 褪掉的格子、棋子的不透明度（0–255）
  function layers() {
    const trig = [state.sel];
    return [
      // 车道底色：一个区域一圈，淡淡的区域色；图例点了区域时只留那一圈
      new PolygonLayer({ id: 'lanes', data: data.lanes,
        getPolygon: d => d.polygon, getFillColor: d => [...deep(colors.get(d.region)), withImage(d.region) ? 0 : state.sel && !(state.sel.region === d.region) ? DIM_LANE : 255], stroked: false, updateTriggers: { getFillColor: trig } }),
      // 底图：国家 × 阶段，每格一张历史图像
      base.canvas && new BitmapLayer({ id: 'base', image: base.canvas, bounds: [-base.E, -base.E, base.E, base.E], parameters: { depthTest: false } }),
      // 选中时压暗：图例点了国家，别国压暗；别的选法全盘稍压暗，亮着的棋子才跳出来。也用来拾取（悬停看阶段名）
      new PolygonLayer({ id: 'stages', data: (state.L && state.L.stageCells) || [], getPolygon: d => d.polygon, pickable: true, stroked: true,
        getFillColor: d => [...BG, !state.sel ? 1 : state.sel.region ? (state.sel.region === d.region ? 1 : 185) : 120],
        getLineColor: [...BG, 200], getLineWidth: 1, lineWidthUnits: 'pixels', updateTriggers: { getFillColor: trig }, parameters: { depthTest: false } }),
      // 扇形边框：区域色（颜色只表示区域）
      new PolygonLayer({ id: 'lane-edges', data: hasBase() ? data.lanes : [], getPolygon: d => d.polygon, filled: false, stroked: true,
        getLineColor: d => [...colors.get(d.region).map(v => Math.min(255, v + 30)), state.sel && state.sel.region && state.sel.region !== d.region ? 90 : 230], getLineWidth: 2, lineWidthUnits: 'pixels', updateTriggers: { getLineColor: trig }, parameters: { depthTest: false } }),   // 有高亮时扇形底色一律褪掉（图例点了国家时那一国除外），几种选法淡得一样
      new PolygonLayer({ id: 'hex-dim', data: hasBase() ? [] : dimmed(data.cells, d => d), getPolygon: d => d.poly, extruded: false, pickable: true,
        getFillColor: d => [...pale(colors.get(d.region)), DIM_CELL], stroked: false, updateTriggers: { getFillColor: trig } }),
      new PolygonLayer({
        id: 'hex', data: hasBase() ? data.cells.filter(d => d.road) : shown(data.cells, d => d), getPolygon: d => d.poly, extruded: true, wireframe: true,
        getElevation: heightOf, getFillColor: colorOf, getLineColor: lineColor(), lineWidthMinPixels: 1, pickable: true,
        material: { ambient: 0.55, diffuse: 0.55, shininess: 6, specularColor: [40, 40, 40] },
        transitions: { getElevation: 250 }, updateTriggers: { getElevation: trig, getFillColor: trig },
      }),
      new PathLayer({
        id: 'borders', data: shown(data.borders, d => d.cell), visible: state.borders && lineStep() > 0,
        getPath: d => d.path.map(p => [p[0], p[1], heightOf(d.cell) + 0.01]),
        getColor: [...BG, 200], getWidth: lineStep() > 2 ? 2 : 1, widthUnits: 'pixels', updateTriggers: { getPath: trig },
      }),
      // 子道分隔线（扇形里分了事件 / 问题 / 思想时）
      new PathLayer({ id: 'strand-lines', data: state.L && state.L.strandLines ? (state.sel && state.sel.region ? state.L.strandLines.filter(d => d.region === state.sel.region) : state.L.strandLines) : [],
        getPath: d => d.path.map(([x, y]) => [x, y, 0.03]), getColor: [...LINE, 70], getWidth: 1.5, widthUnits: 'pixels' }),
      // 时期带：画在地面上，中性色（颜色只表示区域）
      ...periodLayers(),
      // 合流 / 分裂：扇形里的细线（几道线收成一点 = 合流，一点分出几道 = 分裂）
      new PathLayer({ id: 'history', data: (state.L && state.L.history || []).flatMap(h => h.lines.map(path => ({ h, path }))), getPath: d => d.path.map(([x, y]) => [x, y, 0.035]),
        getColor: d => [...LINE, state.sel && !(state.sel.region === d.h.region) ? 40 : 150], getWidth: 1.5, widthUnits: 'pixels', updateTriggers: { getColor: trig } }),
      // 问题持续的时段：一道区域色的线，从起始年到 to 那一年
      // 问题那一道：问题的颜色
      new PathLayer({ id: 'bars', data: data.bars || [], getPath: d => d.path.map(([x, y]) => [x, y, 0.06]), pickable: true,
        getColor: d => { const c = probColor.get(d.id) || NO_PROBLEM, on = !state.sel || lit(d); return [...c, on ? 230 : 50]; },
        getWidth: d => (state.sel && state.sel.problem === d.id ? 7 : 4), widthUnits: 'pixels', capRounded: true, updateTriggers: { getColor: [trig, probColor.size], getWidth: trig } }),
      // 选中问题时：相关的事件、书沿着自己那一年的圈连到问题那一道上；跨国的同类问题之间连一道弧
      new PathLayer({ id: 'links', data: (state.sel && state.sel.links) || [], getPath: d => d.path.map(([x, y]) => [x, y, 0.07]),
        getColor: d => [...LINE, { theme: 235, cause: 235, answer: 200, path: 150 }[d.kind] ?? 160], getWidth: d => ({ theme: 3, cause: 2.2, answer: 1.8, path: 1.3 }[d.kind] ?? 1.4), widthUnits: 'pixels', parameters: { depthTest: false } }),   // 中性色（金色只给选中的年份圈）；事件 → 问题最粗，问题 → 书次之
      // 十年一道同心圆（全景也画），关键年份加粗
      new PathLayer({ id: 'rings', data: data.rings, visible: state.ticks, getPath: d => d.path.map(([x, y]) => [x, y, 0.04]), updateTriggers: { getColor: trig },
        getColor: d => (d.key ? [...LINE, state.sel ? 90 : 200] : [...LINE, state.sel ? 35 : 60]), getWidth: d => (d.key ? 3 : 1), parameters: { depthTest: false }, widthUnits: 'pixels' }),
      // 圆盘：点开一组时，这组事件所在的年份各画一道圈（按国家、按类别高亮时不画，圈太多）
      new PathLayer({ id: 'year-rings', data: !(state.sel && state.L && state.L.yearRing) ? [] : state.sel.period ? [state.sel.from, state.sel.to].map(y => state.L.yearRing(Math.max(state.L.y0, Math.min(state.L.y1, y)))).filter(Boolean)   // 时期：起止两道圈
        : state.sel.group ? [...new Set(state.L.cells.filter(c => c.event && lit(c)).map(c => c.year))].map(y => state.L.yearRing(y)).filter(Boolean) : [],
        getPath: d => d.map(([x, y]) => [x, y, 0.05]), getColor: [255, 212, 121, 255], getWidth: 4, widthUnits: 'pixels', parameters: { depthTest: false } }),   // 金色细圈（红色留给旗子）
      new PathLayer({ id: 'decades', data: data.decades, visible: state.ticks, getPath: d => d.path, getColor: [...LINE, 160], getWidth: 1.5, widthUnits: 'pixels' }),
      // 全景的小圆点：区域色，白边；亮着的大一点，褪掉的淡一点
      new ScatterplotLayer({ id: 'dots', data: visibleDots(), visible: !modelsOn(), pickable: true, radiusUnits: 'pixels', stroked: true, lineWidthUnits: 'pixels',
        getPosition: d => [d.x, d.y, 0.09], getRadius: d => pieceR(d) + (state.sel && lit(d.cell) ? 1.2 : 0), getLineWidth: d => (state.sel && lit(d.cell) ? 1.6 : 1.2),
        getFillColor: d => [...eventColor(d.cell.event), !state.sel || lit(d.cell) ? 255 : 90], getLineColor: d => [255, 255, 255, !state.sel || lit(d.cell) ? 240 : 70],
        updateTriggers: { getPosition: base.seq, getRadius: [trig, zoomKey(), base.seq], getFillColor: [trig, probColor.size], getLineColor: trig, getLineWidth: trig }, parameters: { depthTest: false } }),
      // 关键事件（level 0）：圆章，问题色的底上画类别图标
      new IconLayer({ id: 'badges', data: visibleDots().filter(d => d.key0 && badgeR(d) >= BADGE_MIN), visible: !modelsOn(), pickable: true, billboard: true, sizeUnits: 'pixels',
        parameters: { depthTest: false }, getPosition: d => [d.x, d.y, 0.1], getIcon: d => ({ url: art.get(d.cell.event.kind), id: 'b|' + d.cell.event.kind, width: 256, height: 256, anchorY: 150 }),
        getSize: d => pieceR(d) * 2.3, getColor: d => [255, 255, 255, !state.sel || lit(d.cell) ? 255 : 70], updateTriggers: { getPosition: base.seq, getSize: [zoomKey(), base.seq], getColor: trig } }),
      new IconLayer({
        id: 'models-dim', data: dimmed(data.icons || [], d => d.cell), visible: modelsOn(), pickable: true, billboard: true, sizeUnits: 'pixels',
        parameters: { depthCompare: 'always' },
        getPosition: d => [d.cell.x, d.cell.y, H_ROAD], getIcon: d => ({ url: d.url, id: d.key, width: 256, height: 256, anchorY: 236 }),
        getSize: sizePx, getColor: [235, 230, 220, DIM_PIECE], updateTriggers: { getIcon: tinted.size, getSize: zoomKey() },   // 略压暗一点，红旗褪成灰粉，不抢眼
      }),
      new IconLayer({
        id: 'models', data: shown(data.icons, d => d.cell), visible: modelsOn(), pickable: true, billboard: true, sizeUnits: 'pixels',
        parameters: { depthCompare: 'always' },  // 贴图底部会伸进格子顶面，不做深度遮挡，免得被切掉一截
        getPosition: d => [d.cell.x, d.cell.y, heightOf(d.cell) + 0.02],
        getIcon: d => ({ url: d.url, id: d.key, width: 256, height: 256, anchorY: 236 }),
        getSize: sizePx, getColor: [255, 255, 255, 255],
        transitions: { getPosition: 250 }, updateTriggers: { getPosition: trig, getColor: trig, getIcon: tinted.size, getSize: zoomKey() },
      }),
    ].filter(Boolean);
  }

  const regionName = new Map(pack.regions.map(r => [r.id, r.name]));
  const stageText = c => { const im = c.small ? null : imageOf(c); return `${regionName.get(c.region)} ${c.from}–${c.to} · ${c.name}` + (im ? `\n图：${im.title}` : ''); };
  const eventOf = o => o && (o.event || (o.cell && o.cell.event)) || null;
  const deckgl = new Deck({
    parent, views: view, effects: [lighting], controller: { dragMode: 'pan', dragPan: true, dragRotate: true, touchRotate: true, scrollZoom: true, touchZoom: true, inertia: true },   // 左键 / 单指拖动 = 平移；滚轮 / 捏合 = 缩放；Shift+拖动、右键拖动、双指转 = 旋转（俯仰角锁死，只转方向）
    viewState: { target: [0, 0, 0], zoom: 3, rotationX: 48, rotationOrbit: 0 },
    onViewStateChange: ({ viewState, interactionState }) => {
      if (interactionState && Object.values(interactionState).some(Boolean)) state.moved = true;
      home.rotationOrbit = viewState.rotationOrbit;   // 手动转过的方向，复位以外都保留
      setView(viewState); return state.view;
    },
    onResize: ({ width, height }) => { state.size = [width, height]; if (state.L) { refit(); if (!state.moved) api.reset(false); else setView(state.view); } },
    getTooltip: ({ object }) => { const e = eventOf(object); if (e) return { text: `${e.year} ${e.title}`, className: 'deck-tip' }; return object && object.polygon && object.from != null ? { text: stageText(object), className: 'deck-tip' } : null; },
    onClick: info => onSelect(eventOf(info.object)),
    layers: [],
  });

  function setView(v, transition) {
    const minZoom = state.fitZoom - 0.5;
    const zoom = Math.max(minZoom, Math.min(MAX_ZOOM, v.zoom));
    const wasStep = lineStep(), wasZoom = zoomKey(), wasModels = modelsOn();
    state.view = { ...v, zoom, minZoom, maxZoom: MAX_ZOOM, rotationX: state.L && state.L.tilt >= 90 ? 90 : Math.max(10, Math.min(89, v.rotationX)) };   // 圆盘：正俯视，俯仰角锁死
    state.view.target = keepCenter(state.view);
    const vs = transition ? { ...state.view, transitionDuration: 600, transitionInterpolator: new LinearInterpolator(['target', 'zoom', 'rotationX', 'rotationOrbit']) } : state.view;
    deckgl.setProps(wasStep !== lineStep() || wasZoom !== zoomKey() || wasModels !== modelsOn() ? { viewState: vs, layers: layers() } : { viewState: vs });
    checkFlips();
    onView && onView();
  }

  // 平移边界：相机对准的点（屏幕中心）不能离开盘面，即离盘心不超过盘的半径。
  // 全景时这就保证盘心留在视口里；放大后还能拖到外圈去看（只限"盘心在视口里"的话，放大后只看得到圆心的洞）
  function keepCenter(vs) {
    const L = state.L; if (!L || !vs.target) return vs.target;
    const c = L.center || [0, 0], lim = L.RMAX || Math.max(L.bounds.maxX - L.bounds.minX, L.bounds.maxY - L.bounds.minY) / 2;
    const dx = vs.target[0] - c[0], dy = vs.target[1] - c[1], d = Math.hypot(dx, dy);
    return d <= lim ? vs.target : [c[0] + dx * lim / d, c[1] + dy * lim / d, vs.target[2] || 0];
  }
  // 一堆点在屏幕上 box=[x0,y0,x1,y1] 里装得下的最大缩放（在 lo..hi 之间），以及让它们落在 box 正中的相机中心
  function fitBox(pts, box, lo, hi, vs) {
    const [w, h] = state.size, bw = box[2] - box[0], bh = box[3] - box[1];
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 0];
    const vpAt = zoom => view.makeViewport({ width: w, height: h, viewState: { ...vs, target: c, zoom } });
    const ext = vp => { const q = pts.map(p => vp.project(p)), qx = q.map(p => p[0]), qy = q.map(p => p[1]); return [Math.min(...qx), Math.min(...qy), Math.max(...qx), Math.max(...qy)]; };
    const fits = zoom => { const e = ext(vpAt(zoom)); return e[2] - e[0] <= bw && e[3] - e[1] <= bh; };
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; fits(m) ? (lo = m) : (hi = m); }
    const vp = vpAt(lo), e = ext(vp);
    const a = vp.unproject([(e[0] + e[2]) / 2, (e[1] + e[3]) / 2], { targetZ: 0 }), b = vp.unproject([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], { targetZ: 0 });
    return { zoom: lo, target: [c[0] + a[0] - b[0], c[1] + a[1] - b[1], 0] };
  }
  // 整个环装进画面（扣掉界面挡住的边：insets 由界面告诉引擎）
  const home = { rotationX: 48, rotationOrbit: 0 };
  let insets = { left: 8, top: 62, right: 8, bottom: 8 };
  function fitHome() {
    const [w, h] = state.size, b = state.L.bounds, m = 1.5;  // 留一点边给区域名
    const corners = [];
    if (state.L.mode === 'disc') { const r = b.maxX + m; for (let k = 0; k < 32; k++) for (const z of [0, H_LIFT]) corners.push([r * Math.cos(k * Math.PI / 16), r * Math.sin(k * Math.PI / 16), z]); }   // 圆盘：按圆框，转到哪个方向都一样大
    else for (const x of [b.minX - m, b.maxX + m]) for (const y of [b.minY - m, b.maxY + m]) for (const z of [0, H_LIFT]) corners.push([x, y, z]);
    return fitBox(corners, [insets.left, insets.top, w - insets.right, h - insets.bottom], -4, MAX_ZOOM, home);
  }
  function refit() { const f = fitHome(); state.fitZoom = f.zoom; state.home = f.target; }

  const api = {
    deck: deckgl,
    artReady: artReady.then(() => { if (state.L) { data.icons = iconsOf(state.L); deckgl.setProps({ layers: layers() }); composeBase(state.L); } }),   // 棋子换了一批对象：圆点避让主体要重算
    setLayout(L) {
      const first = !state.L, turned = state.L && state.L.portrait !== L.portrait;
      state.L = L;
      data = {
        cells: L.cells.map(d => Object.assign(d, { poly: hexPolygon(d.x, d.y, d.scale, d.rot) })),
        icons: iconsOf(L),
        borders: borderPaths(L), decades: L.rings ? [] : decadeLines(L), rings: L.rings || [], bars: (L.bars || []).map(b => ({ ...b, event: L.byEvent.get(b.id).event })), periods: L.periods, lanes: L.lanes || [],
      };
      problemsOf(L);
      if (state.sel && state.sel.eventId && !L.byEvent.has(state.sel.eventId)) state.sel = null;
      home.rotationX = L.tilt ?? 48;
      refit();
      if (first || turned || !state.moved) this.reset(false);
      deckgl.setProps({ layers: layers() });
      composeBase(L);
    },
    select(sel) {
      state.sel = sel;
      deckgl.setProps({ layers: layers() });
    },
    groupCells,
    // 让一组格子（抬起后的样子）都落进屏幕上 [x0, y0, x1, y1] 这块区域，并尽量放大
    frame(cells, box) {
      if (!cells.length) return;
      const pts = cells.flatMap(d => [[d.x - R, d.y - R, 0], [d.x + R, d.y + R, H_LIFT + 2]]);
      // 取装得下的最大缩放，但不超过"刚好看清棋子"的程度
      const lo = state.fitZoom - 0.5, f = fitBox(pts, box, lo, Math.max(lo, Math.log2(MODEL_MIN_PX * 2.2 / R)), state.view);
      setView({ ...state.view, ...f }, true);
    },
    setInsets(v) { insets = { ...insets, ...v }; if (state.L) { refit(); if (!state.moved) this.reset(false); } },
    toggle(name, on) { state[name] = on; deckgl.setProps({ layers: layers() }); },
    // 绕盘心转 deg 度（正数逆时针），转完整盘重新装进画面
    rotate(deg) { home.rotationOrbit = ((home.rotationOrbit || 0) + deg) % 360; refit(); state.moved = false; setView({ ...home, target: state.home, zoom: state.fitZoom }, true); },
    // 复位：方向也转回去
    resetAll() { home.rotationOrbit = 0; refit(); this.reset(); },
    reset(animate = true) { if (animate) state.moved = false; setView({ ...home, target: state.home, zoom: state.fitZoom }, animate); },
    flyTo(cell) {
      setView({ ...state.view, target: [cell.x, cell.y, 0], zoom: Math.max(state.view.zoom, Math.log2(MODEL_MIN_PX * 1.6 / R)) }, true);
    },
    // 格子落在 [x0, y0, x1, y1] 这块可见区域之外（被侧栏、抽屉挡住）时，把相机移到让它落在这块区域中间
    showInside(cell, box) {
      const [px, py] = this.project([cell.x, cell.y, heightOf(cell)]);
      if (px >= box[0] && px <= box[2] && py >= box[1] && py <= box[3]) return;
      const vp = deckgl.getViewports()[0], [w, h] = state.size;
      const want = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
      const a = vp.unproject([w / 2, h / 2], { targetZ: 0 }), b = vp.unproject(want, { targetZ: 0 });
      const t = state.view.target;
      setView({ ...state.view, target: [t[0] + cell.x - b[0] + (a[0] - t[0]), t[1] + cell.y - b[1] + (a[1] - t[1]), 0] }, true);
    },
    // 世界坐标 → 屏幕像素（标签层、测试用）
    project(p) { let vp = null; try { vp = deckgl.getViewports()[0]; } catch { /* deck 还没画第一帧 */ } vp = vp || view.makeViewport({ width: state.size[0], height: state.size[1], viewState: state.view }); return vp.project(p); },
    // 屏幕上每颗棋子大致占的矩形（标签避开棋子用）
    pieceBoxes() {
      if (!modelsOn()) return visibleDots().filter(d => !state.sel || lit(d.cell)).map(d => { const [x, y] = api.project([d.x, d.y, 0]), r = pieceR(d) + (state.sel ? 1.2 : 0) + 0.7; return [x - r, y - r, x + r, y + r]; });
      return shown(data.icons || [], d => d.cell).map(d => { const s = sizePx(d), [x, y] = api.project([d.cell.x, d.cell.y, heightOf(d.cell)]); return [x - 0.39 * s, y - 0.9 * s, x + 0.39 * s, y]; });
    },
    // 屏幕 → 世界（地面 z=0）
    unproject(p) { let vp = null; try { vp = deckgl.getViewports()[0]; } catch { /* deck 还没画第一帧 */ } vp = vp || view.makeViewport({ width: state.size[0], height: state.size[1], viewState: state.view }); return vp.unproject(p, { targetZ: 0 }); },
    // 屏幕上的矩形 [x0, y0, x1, y1] 有没有压到某张底图的主体（取 5×3 个点查）
    onSubject(a) { if (!base.subjects.length) return false; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 2; j++) { const [x, y] = this.unproject([a[0] + (a[2] - a[0]) * i / 4, a[1] + (a[3] - a[1]) * j / 2]); if (subjectAt(x, y)) return true; } return false; },
    // 屏幕上的矩形整个落在哪一格里（注脚要写在自己格子里）
    inStage(a, c) { for (const [px, py] of [[a[0], a[1]], [a[2], a[1]], [a[0], a[3]], [a[2], a[3]]]) { const [x, y] = this.unproject([px, py]); if (!inPoly(x, y, c.polygon)) return false; } return true; },
    stageAt(px, py) { const [x, y] = this.unproject([px, py]); return stageAt(x, y); },
    problemColor: id => probColor.get(id) || null, dotPositions: () => visibleDots().map(d => ({ id: d.cell.event.id, x: d.x, y: d.y, r: pieceR(d), key0: d.key0, color: eventColor(d.cell.event) })),
    stageText, get subjects() { return base.subjects; }, get frames() { return base.frames; }, onSubjectAt: (x, y) => !!subjectAt(x, y), get baseReady() { return !hasBase() || (!!base.canvas && !base.busy); },
    modelsOn, heightOf, lit, zoomedIn, cellPx, get view() { return state.view; }, get layout() { return state.L; }, get selection() { return state.sel; },
  };
  return api;
}
