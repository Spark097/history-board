// 沙盘：deck.gl 图层组装、相机、光照。不认识任何世纪，所有内容来自 pack 和 layout。
import { hexPolygon, S3, R } from './layout.js';

const INK = [27, 31, 39];              // #1b1f27 描边
const H_EMPTY = 0.3, H_EVENT = 0.9, H_LIFT = 1.4;
const MODEL_MIN_PX = 18;               // 格子在屏上的半径 ≥ 这么多像素才显示模型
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
  const { Deck, OrbitView, PolygonLayer, IconLayer, LineLayer, PathLayer, LightingEffect, AmbientLight, DirectionalLight, LinearInterpolator } = window.deck;

  const colors = new Map(pack.regions.map(r => { const b = regionBase(r); return [r.id, { empty: lighten(b), event: darken(b) }]; }));
  const art = new Map(pack.kinds.map(k => [k.id, packBase + k.art]));

  const state = { L: null, sel: null, ticks: true, borders: true, view: null, fitZoom: 3, leftPad: 110, moved: false, size: [parent.clientWidth || 1, parent.clientHeight || 1], fitted: false };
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
  const heightOf = cell => (cell.event ? (lit(cell) ? H_LIFT : H_EVENT) : H_EMPTY);
  const colorOf = cell => {
    const c = colors.get(cell.region)[cell.event ? 'event' : 'empty'];
    return state.sel && !lit(cell) ? dimmed(c) : c;
  };

  // 区域交界线：某格的一条边对面是别的区域，就在这格顶面画这条边
  function borderPaths(L) {
    const at = new Map(L.cells.map(d => [Math.round(d.x * 100) + ',' + Math.round(d.y * 100), d]));
    const out = [];
    for (const d of L.cells) {
      const v = hexPolygon(d.x, d.y, 1);
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + Math.PI / 3 * i;
        const n = at.get(Math.round((d.x + S3 * R * Math.cos(a)) * 100) + ',' + Math.round((d.y + S3 * R * Math.sin(a)) * 100));
        if (n && n.region !== d.region) out.push({ cell: d, path: [v[i], v[(i + 1) % 6]] });
      }
    }
    return out;
  }

  // 时间刻度：画在第一排格子上方；每年一根短线，每十年一根长线
  const TICK_Y = 1.5;
  function tickLines(L) {
    const out = [];
    for (let c = 0; c < L.ncol; c++) {
      const big = (L.y0 + c) % 10 === 0, x = 1.5 * c;
      out.push({ from: [x, TICK_Y, 0], to: [x, TICK_Y + (big ? 1.1 : 0.45), 0], big });
    }
    out.push({ from: [0, TICK_Y, 0], to: [1.5 * (L.ncol - 1), TICK_Y, 0], big: false });
    return out;
  }
  function decadeLines(L) {
    const out = [];
    const bottom = new Map();
    for (const d of L.cells) bottom.set(d.c, Math.min(bottom.get(d.c) ?? 0, d.y));
    for (let c = 1; c < L.ncol; c++) if ((L.y0 + c) % 10 === 0) {
      const x = 1.5 * c - 0.75, yb = Math.max(bottom.get(c), bottom.get(c - 1)) - S3 / 2;
      out.push({ path: [[x, 0.9, H_EMPTY + 0.01], [x, yb, H_EMPTY + 0.01]] });
    }
    return out;
  }

  let data = { cells: [], icons: [], borders: [], ticks: [], decades: [] };
  const cellPx = () => (state.view ? Math.pow(2, state.view.zoom) * R : 10);
  const lineStep = () => Math.max(0, Math.min(5, Math.round((cellPx() - 2) / 3)));  // 0–5 档，格子太小时不描边
  const lineColor = () => [...INK, [0, 50, 90, 140, 200, 255][lineStep()]];
  const modelsVisible = () => state.view && Math.pow(2, state.view.zoom) * R >= MODEL_MIN_PX;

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
        id: 'borders', data: data.borders, visible: state.borders && lineStep() > 0, getPath: d => d.path.map(p => [p[0], p[1], heightOf(d.cell) + 0.01]),
        getColor: [70, 62, 52], getWidth: lineStep() > 2 ? 2 : 1, widthUnits: 'pixels', updateTriggers: { getPath: trig },
      }),
      new PathLayer({ id: 'decades', data: data.decades, visible: state.ticks, getPath: d => d.path, getColor: [70, 62, 52, 150], getWidth: 1, widthUnits: 'pixels' }),
      new LineLayer({ id: 'ticks', data: data.ticks, getSourcePosition: d => d.from, getTargetPosition: d => d.to, getColor: [70, 62, 52], getWidth: d => (d.big ? 2 : 1), widthUnits: 'pixels' }),
      new IconLayer({
        id: 'models', data: data.icons, visible: modelsVisible(), pickable: true, billboard: true, sizeUnits: 'pixels',
        getPosition: d => [d.cell.x, d.cell.y, heightOf(d.cell) + 0.02],
        getIcon: d => ({ url: d.url, id: d.kind, width: 256, height: 256, anchorY: 196 }),
        getSize: 66, getColor: d => [255, 255, 255, state.sel && !lit(d.cell) ? 70 : 255],
        transitions: { getPosition: 250 }, updateTriggers: { getPosition: trig, getColor: trig },
      }),
    ];
  }

  const deckgl = new Deck({
    parent, views: view, effects: [lighting], controller: { dragMode: 'pan', touchRotate: true, inertia: true },
    viewState: { target: [0, 0, 0], zoom: 3, rotationX: 48, rotationOrbit: 0 },
    onViewStateChange: ({ viewState, interactionState }) => { if (interactionState && Object.values(interactionState).some(Boolean)) state.moved = true; setView(viewState); return state.view; },
    onResize: ({ width, height }) => { state.size = [width, height]; if (state.L) { refit(); setView(state.view); } },
    getTooltip: ({ object }) => {
      const e = object && (object.event || (object.cell && object.cell.event));
      return e ? { text: `${e.year} ${e.title}`, className: 'deck-tip' } : null;
    },
    onClick: info => {
      const e = info.object && (info.object.event || (info.object.cell && info.object.cell.event));
      onSelect(e || null);
    },
    layers: [],
  });

  function setView(v, transition) {
    const minZoom = state.fitZoom - 0.5;
    const zoom = Math.max(minZoom, Math.min(MAX_ZOOM, v.zoom));
    const wasModels = modelsVisible(), wasStep = lineStep();
    state.view = { ...v, zoom, minZoom, maxZoom: MAX_ZOOM, rotationX: Math.max(0, Math.min(89, v.rotationX)) };
    const vs = transition ? { ...state.view, transitionDuration: 600, transitionInterpolator: new LinearInterpolator(['target', 'zoom', 'rotationX', 'rotationOrbit']) } : state.view;
    deckgl.setProps(wasModels !== modelsVisible() || wasStep !== lineStep() ? { viewState: vs, layers: layers() } : { viewState: vs });
    onView && onView();
  }

  // 按包围盒算出"整个沙盘装进画面"的缩放值（含俯仰造成的透视）
  function fitZoom(rotationX = 48, rotationOrbit = 0) {
    const L = state.L, [w, h] = state.size, b = L.bounds;
    const corners = [];
    for (const x of [b.minX, b.maxX]) for (const y of [b.minY, TICK_Y + 2.5]) for (const z of [0, H_LIFT]) corners.push([x, y, z]);
    const target = center();
    const fits = zoom => {
      const vp = view.makeViewport({ width: w, height: h, viewState: { target, zoom, rotationX, rotationOrbit } });
      const pad = Math.min(state.leftPad, w * 0.45);
      return corners.every(p => { const [px, py] = vp.project(p); return px >= pad && px <= w - 12 && py >= 60 && py <= h - 12; });
    };
    let lo = -4, hi = MAX_ZOOM;
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; fits(m) ? (lo = m) : (hi = m); }
    return lo;
  }
  // 中心点要用到缩放值，算两遍收敛
  function refit() { state.fitZoom = fitZoom(); state.fitZoom = fitZoom(); }
  const center = () => { const b = state.L.bounds, w = state.size[0], pad = Math.min(state.leftPad, w * 0.45), shift = (pad - 12) / 2 / Math.pow(2, state.fitZoom); return [(b.minX + b.maxX) / 2 - shift, (b.minY + TICK_Y + 2.5) / 2, 0]; };

  return {
    deck: deckgl,
    setLayout(L) {
      state.L = L;
      data = {
        cells: L.cells.map(d => Object.assign(d, { poly: hexPolygon(d.x, d.y) })),
        icons: L.cells.filter(d => d.event && art.has(d.event.kind)).map(d => ({ cell: d, kind: d.event.kind, url: art.get(d.event.kind) })),
        borders: borderPaths(L), ticks: tickLines(L), decades: decadeLines(L),
      };
      if (state.sel && state.sel.eventId && !L.byEvent.has(state.sel.eventId)) state.sel = null;
      refit();
      if (!state.fitted) { state.fitted = true; this.reset(false); }
      deckgl.setProps({ layers: layers() });
    },
    select(sel) { state.sel = sel; deckgl.setProps({ layers: layers() }); },
    toggle(name, on) { state[name] = on; deckgl.setProps({ layers: layers() }); },
    // 左侧留给区域名的像素宽度（由界面量出来）；用户还没动过相机就重新取景
    setLeftPad(px) { state.leftPad = px; refit(); if (!state.moved) this.reset(false); },
    reset(animate = true) { setView({ target: center(), zoom: state.fitZoom, rotationX: 48, rotationOrbit: 0 }, animate); },
    flyTo(cell) {
      setView({ ...state.view, target: [cell.x, cell.y, 0], zoom: Math.max(state.view.zoom, Math.log2(MODEL_MIN_PX * 1.6 / R)) }, true);
    },
    // 世界坐标 → 屏幕像素（标签层、测试用）
    project(p) { const vp = deckgl.getViewports()[0] || view.makeViewport({ width: state.size[0], height: state.size[1], viewState: state.view }); return vp.project(p); },
    heightOf, modelsVisible, get view() { return state.view; }, get layout() { return state.L; }, TICK_Y,
  };
}
