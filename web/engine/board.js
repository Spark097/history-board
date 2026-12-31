// 沙盘：deck.gl 图层组装、相机、光照。不认识任何世纪，所有内容来自 pack 和 layout。
import { hexPolygon, R } from './layout.js';

const INK = [27, 31, 39];              // #1b1f27 描边
const ROAD = [222, 214, 196], ROAD_DECADE = [176, 165, 140];
const H_ROAD = 0.15, H_EVENT = 0.22, H_LIFT = 0.9;   // 事件格压低，棋子站在上面；选中的抬起
const MODEL_MIN_PX = 18;               // 选中一格时镜头至少放大到格子半径这么多像素
const MAX_ZOOM = 8;

// HSL → RGB（0–255）
export function hsl(h, s, l) {
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)].map(v => Math.round(v * 255));
}
export const regionBase = r => hsl(r.hue, r.sat ?? 0.5, r.light ?? 0.62);
export const lighten = c => c.map(v => Math.round(v + (255 - v) * 0.38));
export const darken = c => c.map(v => Math.round(v * 0.78));
// 选中一组时，其余格子去饱和、调暗约 40%
export const dimmed = c => { const g = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; return c.map(v => Math.round((v * 0.4 + g * 0.6) * 0.6)); };

export function createBoard({ parent, pack, packBase, onSelect, onView }) {
  const { Deck, OrbitView, PolygonLayer, IconLayer, PathLayer, LightingEffect, AmbientLight, DirectionalLight, LinearInterpolator } = window.deck;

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

  const state = { L: null, sel: null, ticks: true, borders: true, periods: true, view: null, fitZoom: 3, moved: false,
    size: [parent.clientWidth || 1, parent.clientHeight || 1] };
  const lighting = new LightingEffect({
    amb: new AmbientLight({ color: [255, 248, 235], intensity: 0.95 }),
    sun: new DirectionalLight({ color: [255, 240, 220], intensity: 1.25, direction: [-2, 3, -6] }),
  });
  const view = new OrbitView({ id: 'orbit', orbitAxis: 'Z', fovy: 35 });

  // 选中：{ group, eventId }。被选中的格子 = 同组全部，或没有组时就这一格
  const lit = cell => {
    const s = state.sel, e = cell.event;
    if (!s || !e) return false;
    return s.group ? e.group === s.group : e.id === s.eventId;
  };
  const heightOf = cell => (cell.road ? H_ROAD : lit(cell) ? H_LIFT : H_EVENT);
  // 事件格本身只是淡淡的区域色，颜色主要由棋子底座来说
  const pale = c => c.map(v => Math.round(v + (255 - v) * 0.55));
  const colorOf = cell => {
    const c = cell.road ? ((cell.year % 10 === 0) ? ROAD_DECADE : ROAD) : pale(colors.get(cell.region));
    return state.sel && !lit(cell) ? dimmed(c) : c;
  };

  // 区域交界：同一摞里相邻两格区域不同，就在里面那格朝外的边上画一道
  function borderPaths(L) {
    const out = [];
    for (const col of L.stacks) for (let k = 1; k + 1 < col.length; k++) if (col[k].region !== col[k + 1].region) {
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

  let data = { cells: [], icons: [], borders: [], decades: [], periods: [] };
  // 棋子：远处的先画，近处的压在上面（不做深度遮挡，只靠先后）
  const iconsOf = L => L.cells.filter(d => d.event && art.has(d.event.kind)).sort((a, b) => b.y - a.y)
    .map(d => ({ cell: d, key: d.event.kind + '|' + d.region, url: pieceUrl(d.event.kind, d.region) }));

  // 同一事件组的格子，按时间先后排（同月的按在摞里的位置）
  const byTime = (a, b) => a.year - b.year || (a.event.month ?? 13) - (b.event.month ?? 13) || a.r - b.r;
  const groupCells = group => (state.L && group ? state.L.cells.filter(d => d.event && d.event.group === group).sort(byTime) : []);
  // 路线（借鉴 taiwan 项目的支线连线）：相邻两站之间一段拱起的曲线，从抬起的格子顶面出发，
  // 往上拱、再往一侧稍弯，来回的两段才不会叠成一条。路线只表示先后，不代表因果。
  const cellPx = () => (state.view ? Math.pow(2, state.view.zoom) * R : 10);
  const lineStep = () => Math.max(0, Math.min(5, Math.round((cellPx() - 2) / 3)));  // 0–5 档，格子太小时不描边
  const lineColor = () => [...INK, [0, 50, 90, 140, 200, 255][lineStep()]];
  const zoomedIn = () => cellPx() >= MODEL_MIN_PX;  // 放大到这一档，标签才写全名、时期才带年份

  // 时期带：宽带子，同一道里相邻两段一深一浅，名字写在带子里；中性色（颜色只表示区域）
  function periodLayers() {
    const on = state.periods, P = data.periods;
    return [
      new PolygonLayer({ id: 'periods', data: P, visible: on, getPolygon: d => d.polygon, filled: true, stroked: true,
        getFillColor: d => (d.k % 2 ? [228, 220, 200, 255] : [150, 136, 108, 255]), getLineColor: [61, 56, 47, 230], getLineWidth: 1.2, lineWidthUnits: 'pixels' }),
      new PathLayer({ id: 'p-ends', data: P.flatMap(d => d.ends), visible: on, getPath: d => d.map(([x, y]) => [x, y, 0.03]),
        getColor: [61, 56, 47], getWidth: 2, widthUnits: 'pixels' }),
    ];
  }

  function layers() {
    const trig = [state.sel];
    return [
      new PolygonLayer({
        id: 'hex', data: data.cells, getPolygon: d => d.poly, extruded: true, wireframe: true,
        getElevation: heightOf, getFillColor: colorOf, getLineColor: lineColor(), lineWidthMinPixels: 1, pickable: true,
        material: { ambient: 0.55, diffuse: 0.55, shininess: 6, specularColor: [40, 40, 40] },
        transitions: { getElevation: 250 }, updateTriggers: { getElevation: trig, getFillColor: trig },
      }),
      new PathLayer({
        id: 'borders', data: data.borders, visible: state.borders && lineStep() > 0,
        getPath: d => d.path.map(p => [p[0], p[1], heightOf(d.cell) + 0.01]),
        getColor: [70, 62, 52], getWidth: lineStep() > 2 ? 2 : 1, widthUnits: 'pixels', updateTriggers: { getPath: trig },
      }),
      // 时期带：画在地面上，中性色（颜色只表示区域）
      ...periodLayers(),
      new PathLayer({ id: 'decades', data: data.decades, visible: state.ticks, getPath: d => d.path, getColor: [70, 62, 52], getWidth: 1.5, widthUnits: 'pixels' }),
      new IconLayer({
        id: 'models', data: data.icons, pickable: true, billboard: true, sizeUnits: 'common', sizeMinPixels: 26, sizeMaxPixels: 220,
        parameters: { depthCompare: 'always' },  // 贴图底部会伸进格子顶面，不做深度遮挡，免得被切掉一截
        getPosition: d => [d.cell.x, d.cell.y, heightOf(d.cell) + 0.02],
        getIcon: d => ({ url: d.url, id: d.key, width: 256, height: 256, anchorY: 236 }),
        getSize: 2.2, getColor: d => [255, 255, 255, state.sel && !lit(d.cell) ? 45 : 255],
        transitions: { getPosition: 250 }, updateTriggers: { getPosition: trig, getColor: trig, getIcon: tinted.size },
      }),
    ];
  }

  const eventOf = o => o && (o.event || (o.cell && o.cell.event)) || null;
  const deckgl = new Deck({
    parent, views: view, effects: [lighting], controller: { dragMode: 'pan', touchRotate: true, inertia: true },
    viewState: { target: [0, 0, 0], zoom: 3, rotationX: 48, rotationOrbit: 0 },
    onViewStateChange: ({ viewState, interactionState }) => {
      if (interactionState && Object.values(interactionState).some(Boolean)) state.moved = true;
      setView(viewState); return state.view;
    },
    onResize: ({ width, height }) => { state.size = [width, height]; if (state.L) { refit(); if (!state.moved) api.reset(false); else setView(state.view); } },
    getTooltip: ({ object }) => { const e = eventOf(object); return e ? { text: `${e.year} ${e.title}`, className: 'deck-tip' } : null; },
    onClick: info => onSelect(eventOf(info.object)),
    layers: [],
  });

  function setView(v, transition) {
    const minZoom = state.fitZoom - 0.5;
    const zoom = Math.max(minZoom, Math.min(MAX_ZOOM, v.zoom));
    const wasStep = lineStep();
    state.view = { ...v, zoom, minZoom, maxZoom: MAX_ZOOM, rotationX: Math.max(0, Math.min(89, v.rotationX)) };
    const vs = transition ? { ...state.view, transitionDuration: 600, transitionInterpolator: new LinearInterpolator(['target', 'zoom', 'rotationX', 'rotationOrbit']) } : state.view;
    deckgl.setProps(wasStep !== lineStep() ? { viewState: vs, layers: layers() } : { viewState: vs });
    onView && onView();
  }

  // 按包围盒算出"整个环装进画面"的缩放值（含俯仰造成的透视）
  const center = () => { const b = state.L.bounds; return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, 0]; };
  function fitZoom(rotationX = 48, rotationOrbit = 0) {
    const [w, h] = state.size, b = state.L.bounds, m = 1.5;  // 留一点边给区域名
    const corners = [];
    for (const x of [b.minX - m, b.maxX + m]) for (const y of [b.minY - m, b.maxY + m]) for (const z of [0, H_LIFT]) corners.push([x, y, z]);
    const target = center(), top = w <= 640 ? 92 : 62;
    const fits = zoom => {
      const vp = view.makeViewport({ width: w, height: h, viewState: { target, zoom, rotationX, rotationOrbit } });
      return corners.every(p => { const [px, py] = vp.project(p); return px >= 8 && px <= w - 8 && py >= top && py <= h - 8; });
    };
    let lo = -4, hi = MAX_ZOOM;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; fits(mid) ? (lo = mid) : (hi = mid); }
    return lo;
  }
  function refit() { state.fitZoom = fitZoom(); }

  const api = {
    deck: deckgl,
    artReady: artReady.then(() => { if (state.L) { data.icons = iconsOf(state.L); deckgl.setProps({ layers: layers() }); } }),
    setLayout(L) {
      const first = !state.L, turned = state.L && state.L.portrait !== L.portrait;
      state.L = L;
      data = {
        cells: L.cells.map(d => Object.assign(d, { poly: hexPolygon(d.x, d.y, undefined, d.rot) })),
        icons: iconsOf(L),
        borders: borderPaths(L), decades: decadeLines(L), periods: L.periods,
      };
      if (state.sel && state.sel.eventId && !L.byEvent.has(state.sel.eventId)) state.sel = null;
      refit();
      if (first || turned || !state.moved) this.reset(false);
      deckgl.setProps({ layers: layers() });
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
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 0];
      const [w, h] = state.size, bw = box[2] - box[0], bh = box[3] - box[1];
      const spread = zoom => {
        const vp = view.makeViewport({ width: w, height: h, viewState: { ...state.view, target: c, zoom } });
        const q = pts.map(p => vp.project(p)), qx = q.map(p => p[0]), qy = q.map(p => p[1]);
        return Math.max(...qx) - Math.min(...qx) <= bw && Math.max(...qy) - Math.min(...qy) <= bh;
      };
      // 取装得下的最大缩放，但不超过"刚好看清棋子"的程度
      let lo = state.fitZoom - 0.5, hi = Math.max(lo, Math.log2(MODEL_MIN_PX * 2.2 / R));
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; spread(m) ? (lo = m) : (hi = m); }
      const zoom = lo;
      // 让这组格子的中心落在 box 中间
      const vp = view.makeViewport({ width: w, height: h, viewState: { ...state.view, target: c, zoom } });
      const q = pts.map(p => vp.project(p)), mid = [(Math.min(...q.map(p => p[0])) + Math.max(...q.map(p => p[0]))) / 2, (Math.min(...q.map(p => p[1])) + Math.max(...q.map(p => p[1]))) / 2];
      const want = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
      const a = vp.unproject(mid, { targetZ: 0 }), b = vp.unproject(want, { targetZ: 0 });
      setView({ ...state.view, zoom, target: [c[0] + a[0] - b[0], c[1] + a[1] - b[1], 0] }, true);
    },
    toggle(name, on) { state[name] = on; deckgl.setProps({ layers: layers() }); },
    reset(animate = true) { if (animate) state.moved = false; setView({ target: center(), zoom: state.fitZoom, rotationX: 48, rotationOrbit: 0 }, animate); },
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
    project(p) { const vp = deckgl.getViewports()[0] || view.makeViewport({ width: state.size[0], height: state.size[1], viewState: state.view }); return vp.project(p); },
    heightOf, zoomedIn, cellPx, get view() { return state.view; }, get layout() { return state.L; },
  };
  return api;
}
