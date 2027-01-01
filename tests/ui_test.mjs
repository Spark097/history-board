// 截图检查：开真的浏览器（软件 WebGL），截桌面和手机两张图，点一个 1848 年的事件格，
// 确认侧栏出现、同组格子抬高；再打开 _test 假包确认页面正常。截图放 out/shots/（不进 git），跑完要亲眼看。
//   node tests/ui_test.mjs
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let playwright;
try { playwright = createRequire(import.meta.url)('playwright'); }
catch { playwright = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright'); }
const { chromium, devices } = playwright;

const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = createServer((q, s) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (path.includes('..')) return s.writeHead(400).end();
  try { s.writeHead(200, { 'content-type': TYPE[extname(path)] || 'text/html' }).end(readFileSync(root + 'web' + (path === '/' ? '/index.html' : path))); }
  catch { s.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const IMG_FOCUS_MIN = 40;   // 聚焦一国后阶段图短边至少这么多像素（电脑）；不转盘面，横放的扇区放不大（用户定：不旋转优先）
const shots = root + 'out/shots/';
mkdirSync(shots, { recursive: true });

const errors = [];
const ok = (good, what) => { if (!good) errors.push(what); };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function open(name, ctxOpts, query = '') {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', m => { if (m.type() === 'error' && !/GPU stall/i.test(m.text())) logs.push(m.text()); });
  page.on('pageerror', e => logs.push(String(e)));
  // 网络字体拿不到时不算错（离线也要能跑）
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(url + query);
  await page.waitForFunction(() => document.body.classList.contains('ready') || !document.getElementById('msg').hidden, null, { timeout: 30000 });
  // 底图（每格一张历史图像）是异步合成的，等它好了再截图
  await page.waitForFunction(() => !window.__board || window.__board.baseReady, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return { page, ctx, logs, name };
}
const filterFontErrors = logs => logs.filter(t => !/fonts\.(googleapis|gstatic)|ERR_FAILED|net::/.test(t));

// 可见标签两两不重叠（按真实尺寸量）
const overlaps = page => page.evaluate(() => {
  const R = [...document.querySelectorAll('#labels > *')].filter(e => e.id !== 'leaders' && e.style.display !== 'none' && e.offsetWidth).map(e => ({ t: e.textContent.slice(0, 12), r: e.getBoundingClientRect() }));
  const bad = [];
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i].r, c = R[j].r; if (Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1) bad.push(R[i].t + '×' + R[j].t); }
  return bad;
});
const camOf = page => page.evaluate(() => { const v = __board.view; return [v.target[0], v.target[1], v.zoom, v.rotationOrbit || 0].map(x => +x.toFixed(4)).join(' '); });
// 点一件事的棋子（电脑用鼠标，手机用触屏）：镜头一点不动；棋子不被卡片盖住；标签不重叠
async function clickPieceCheck(page, id, tag, touch) {
  const p = await page.evaluate(id => { const q = __board.pieceOf(id); return q && { x: q.x, y: q.y }; }, id);
  if (!p) { ok(false, `${tag}：找不到 ${id} 的棋子`); return; }
  const before = await camOf(page);
  if (touch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(1200);
  const after = await camOf(page);
  ok(before === after, `${tag}：点 ${id} 后镜头动了（${before} → ${after}）`);
  const covered = await page.evaluate(id => { const q = __board.pieceOf(id), r = document.querySelector('#side').getBoundingClientRect(), b = q.box; return !document.querySelector('#side').hidden && b[0] < r.right && b[2] > r.left && b[1] < r.bottom && b[3] > r.top; }, id);
  ok(!covered, `${tag}：点 ${id} 后棋子被卡片盖住了`);
  const bad = await overlaps(page); ok(!bad.length, `${tag}：点 ${id} 后标签重叠：${bad.slice(0, 4).join('，')}`);
  const x = await page.evaluate(() => { const L = [...document.querySelectorAll('#leaders line')].map(l => ['x1', 'y1', 'x2', 'y2'].map(k => +l.getAttribute(k)));
    const d = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); let n = 0;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const [a, b] = [L[i], L[j]], A = a.slice(0, 2), B = a.slice(2), C = b.slice(0, 2), D = b.slice(2); if (d(A, B, C) * d(A, B, D) < 0 && d(C, D, A) * d(C, D, B) < 0) n++; }
    return n; });
  ok(x === 0, `${tag}：点 ${id} 后引线交叉 ${x} 处`);
}

// ---------- 桌面 ----------
{
  const { page, ctx, logs } = await open('desktop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  ok(await page.locator('#msg').isHidden(), '桌面：页面显示了载入失败');
  await page.screenshot({ path: shots + 'desktop.png' });
  // 年份标签（放射盘上空年份压得很短，十年刻度会互相让，至少 8 个）都在画面内
  const yrs = await page.$$eval('.lab.yr', els => els.filter(e => e.style.display !== 'none').map(e => e.getBoundingClientRect()).map(r => [r.left, r.top, r.right, r.bottom]));
  ok(yrs.length >= 8 && yrs.every(r => r[0] >= 0 && r[2] <= 1280 && r[1] >= 0 && r[3] <= 800), `桌面：首屏显示的年份标签只有 ${yrs.length} 个，或有的跑出了画面`);
  // 两个可见标签不能叠在一起
  const labs = await page.$$eval('.lab', els => els.filter(e => e.style.display !== 'none').map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
  const overlap = labs.some((a, i) => labs.some((b, j) => j > i && a[0] < b[2] - 1 && a[2] > b[0] + 1 && a[1] < b[3] - 1 && a[3] > b[1] + 1));
  ok(!overlap, '桌面：有两个标签叠在一起');
  // 区域名
  // 区域名：有底图时，格子注脚里已经写了国家简称，区域名就不再写；两者之一写出来就算
  const shown = await page.evaluate(() => { const ft = [...document.querySelectorAll('.lab.ft')].filter(e => e.style.display !== 'none').map(e => e.textContent.split(' ')[0]); return __app.layout.clusters.filter((k, i) => { const r = __app.pack.regions.find(x => x.id === k.region); return ft.includes(r.short) || [...document.querySelectorAll('.lab.sg')].some(e => e.style.display !== 'none' && e.querySelector('b').textContent === r.name) || [...document.querySelectorAll('.lab.rg')].some(e => e.style.display !== 'none' && (e.textContent === r.short || e.textContent === r.name)); }).length; });
  const total = await page.evaluate(() => __app.layout.clusters.length);
  ok(shown >= total * 0.6, `桌面：区域名只显示了 ${shown}/${total} 个`);
  // 底图：每个有阶段的国家都铺了图；全景时没有文字压在图像主体上；全景是圆点，放大后才是模型
  const base = await page.evaluate(() => ({ cells: (__board.layout.stageCells || []).length, big: __board.frames.filter(f => f.shown).length, subjects: __board.subjects.length, models: __board.modelsOn() }));
  ok(base.cells > 0 && base.big >= 6 && base.subjects === base.big, `桌面：放得下图的格子 ${base.big} 个，算了主体的 ${base.subjects} 个`);
  // 圆点不压图像主体（主体框里一个圆点都没有）
  const dotOnSub = await page.evaluate(() => __board.dotPositions().filter(d => __board.onSubjectAt(d.x, d.y)).map(d => d.id));
  ok(dotOnSub.length === 0, `桌面：有圆点压在图像主体上：${dotOnSub.join('、')}`);
  // 圆点按问题着色：属于问题的是问题色，不属于的是灰色
  const colorOk = await page.evaluate(() => { const D = __board.dotPositions(), gray = D.filter(d => d.color.join() === '150,154,160').length, cols = new Set(D.map(d => d.color.join())); return { gray, cols: cols.size, probs: __app.events ? 0 : 0 }; });
  ok(colorOk.gray > 0 && colorOk.cols >= 4, `桌面：圆点颜色不对（灰 ${colorOk.gray} 颗，${colorOk.cols} 种颜色）`);
  // 阶段名不用按住就看得到：一国一块，写在扇区外沿
  const sgShown = await page.$$eval('.lab.sg', els => els.filter(e => e.style.display !== 'none').length);
  ok(sgShown >= base.cells / 4, `桌面：阶段名只写出了 ${sgShown} 国`);
  console.log(`桌面首屏：阶段名 ${sgShown} 国`);
  ok(!base.models, '桌面：全景时棋子应该是小圆点，不是模型');
  const onSub = await page.evaluate(() => [...document.querySelectorAll('.lab')].filter(e => e.style.display !== 'none').filter(e => { const r = e.getBoundingClientRect(); return __board.onSubject([r.left, r.top, r.right, r.bottom]); }).map(e => e.textContent));
  ok(onSub.length === 0, `桌面：全景有文字压在图像主体上：${onSub.join('、')}`);
  const fts = await page.$$eval('.lab.ft', els => els.filter(e => e.style.display !== 'none').length);
  console.log(`桌面首屏：格子注脚 ${fts}/${base.cells} 个`);
  console.log(`桌面首屏：区域名显示 ${shown}/${total} 个`);
  // 合流 / 分裂的说明全景都写出来（扇形窄的挪到盘外沿）
  const hsHidden = await page.$$eval('.lab.hs', els => els.filter(e => e.style.display === 'none').map(e => e.textContent));
  ok(hsHidden.length === 0, `桌面：合流 / 分裂的说明没写出来：${hsHidden.join('、')}`);
  // 棋子在屏幕上不相叠（密的地方缩小）
  const pieceHit = await page.evaluate(() => { const B = __board.pieceBoxes(); let n = 0; for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const a = B[i], b = B[j]; if (a[0] + 0.5 < b[2] && a[2] - 0.5 > b[0] && a[1] + 0.5 < b[3] && a[3] - 0.5 > b[1]) n++; } return n; });
  const pairs = pieceHit ? await page.evaluate(() => { const D = __board.dotPositions(), B = __board.pieceBoxes(), o = []; for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const a = B[i], b = B[j]; if (a[0] + 0.5 < b[2] && a[2] - 0.5 > b[0] && a[1] + 0.5 < b[3] && a[3] - 0.5 > b[1]) o.push((D[i] || {}).id + "/" + (D[j] || {}).id + " r" + D[i].r.toFixed(1) + "," + D[j].r.toFixed(1) + " d" + Math.hypot(D[i].x - D[j].x, D[i].y - D[j].y).toFixed(2) + " " + JSON.stringify(a.map(Math.round)) + JSON.stringify(b.map(Math.round))); } return o.join(" "); }) : "";
  ok(pieceHit === 0, `桌面：全景有 ${pieceHit} 对棋子相叠 ${pairs}`);
  const pdShown = await page.$$eval('.lab.pd', els => els.filter(e => e.style.display !== 'none').length);
  const pdTotal = await page.evaluate(() => __app.layout.periods.length);
  // 地图上的时期名只贴着条子写、不压棋子，写不下就不写；图例里必须列全
  // 时期默认只在顶上的时间轴里（全列出来）；盘上写时期是"显示设置"里的开关
  ok(pdShown === 0, `桌面：默认盘上不写时期名，却写了 ${pdShown} 个`);
  ok(await page.locator('#era button[data-period]').count() === pdTotal, '桌面：时间轴里没有列出全部时期');
  // 时期按钮：每个都有字，字不被截断（电脑常见宽度都查一遍）
  for (const vw of [1280, 1100]) {
    await page.setViewportSize({ width: vw, height: 800 }); await page.waitForTimeout(500);
    const badEra = await page.$$eval('#era button[data-period]', bs => bs.filter(b => !b.textContent.trim() || b.scrollWidth > b.clientWidth + 1).map(b => b.getAttribute('aria-label') + '「' + b.textContent + '」'));
    ok(badEra.length === 0, `桌面 ${vw}px：时期按钮空白或被截断：${badEra.join('、')}`);
  }
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(600);
  const pdOnPiece = await page.evaluate(() => { const P = __board.pieceBoxes(); return [...document.querySelectorAll('.lab.pd')].filter(e => e.style.display !== 'none').filter(e => { const r = e.getBoundingClientRect(); return P.some(b => r.left + 2 < b[2] && r.right - 2 > b[0] && r.top + 2 < b[3] && r.bottom - 2 > b[1]); }).length; });
  ok(pdOnPiece === 0, `桌面：有 ${pdOnPiece} 个时期名压在棋子上`);
  // 区域名、道名也不压棋子
  const labOnPiece = await page.evaluate(() => { const P = __board.pieceBoxes(); return [...document.querySelectorAll('.lab.rg, .lab.st')].filter(e => e.style.display !== 'none').filter(e => { const r = e.getBoundingClientRect(); return P.some(b => r.left + 2 < b[2] && r.right - 2 > b[0] && r.top + 2 < b[3] && r.bottom - 2 > b[1]); }).map(e => e.textContent); });
  ok(labOnPiece.length === 0, `桌面：区域名或道名压在棋子上：${labOnPiece.join('、')}`);
  // 图例点一个时期：这段年份里的事全部亮起
  await page.click('#era button[data-period]');
  await page.waitForTimeout(500);
  const pr = await page.evaluate(() => { const id = document.querySelector('#era button[data-period]').dataset.period, p = __app.pack.periods.find(x => x.id === id), L = __board.layout; return L.cells.filter(x => x.event).every(x => __board.lit(x) === (x.year >= p.from && (x.year < p.to || (p.to >= L.y1 && x.year === p.to)))); });
  ok(pr, '桌面：点图例里的时期后，亮起的不是这段年份里的事');
  await page.waitForTimeout(400);
  await page.screenshot({ path: shots + 'desktop-period.png' });
  await page.click('#era button[data-period]');
  console.log(`桌面首屏：时期名显示 ${pdShown}/${pdTotal} 个`);

  // 图例：点一个区域，这个区域的格子全部抬起、其余不抬；再点一下取消；类别同理
  for (const key of ['region', 'kind']) {
    const btn = page.locator(`#legend button[data-${key}]`).first(), id = await btn.getAttribute(`data-${key}`);
    await btn.click();
    await page.waitForTimeout(400);
    const r = await page.evaluate(([key, id]) => {
      const cs = __app.layout.cells.filter(c => c.event);
      return { n: cs.filter(c => c.event[key] === id).length, up: cs.filter(c => c.event[key] === id).every(c => __board.heightOf(c) > 0.5), rest: cs.filter(c => c.event[key] !== id).every(c => __board.heightOf(c) < 0.5) };
    }, [key, id]);
    ok(r.n > 0 && r.up && r.rest, `桌面：图例点了 ${key}=${id}，抬起的格子不对`);
    ok(await btn.getAttribute('aria-pressed') === 'true', `桌面：图例按钮 ${id} 没显示按下`);
    if (key === 'region') {
      // 点了国家：镜头推近、扇形转到上方，它的阶段图整幅显示出来、变大
      await page.waitForTimeout(900); await page.waitForFunction(() => __board.baseReady, null, { timeout: 20000 }); await page.waitForTimeout(300);
      await page.screenshot({ path: shots + 'desktop-legend.png' });
      const sz = await page.evaluate(id => __board.frames.filter(f => f.id.startsWith('s_' + id + '_') || __board.layout.stageCells.find(c => c.id === f.id).region === id).map(f => { const P = q => __board.project([...q, 0]), a = P(f.tl), c = P(f.br); return { id: f.id, s: Math.min(c[0] - a[0], c[1] - a[1]), shown: f.shown }; }), id);
      // 推近以后：这国每件事、每本书都写出"年份＋短名"，标签两两不重叠
      const lab = await page.evaluate(id => { const want = __app.events.filter(x => x.region === id && !x.paths).length, els = [...document.querySelectorAll('.lab.ev')].filter(e => e.style.display !== 'none'), r = els.map(e => e.getBoundingClientRect());
        let over = 0; for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i].left < r[j].right - 1 && r[i].right > r[j].left + 1 && r[i].top < r[j].bottom - 1 && r[i].bottom > r[j].top + 1) over++;
        return { want, n: els.length, over }; }, id);
      ok(lab.n === lab.want && lab.over === 0, `桌面：聚焦 ${id} 后事件标签 ${lab.n}/${lab.want} 个，重叠 ${lab.over} 对`);
      ok(sz.length && sz.every(x => x.shown && x.s >= IMG_FOCUS_MIN), `桌面：聚焦 ${id} 后阶段图太小：${sz.map(x => x.id + ' ' + (x.s | 0) + 'px').join('、')}`);
    }
    await btn.click();
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => __app.layout.cells.every(c => !c.event || __board.heightOf(c) < 0.5)), `桌面：再点图例 ${id} 没有取消高亮`);
  }
  // 点扇区 → 点棋子 → 点空白处：盘面旋转角一直不变；点棋子前后镜头不动；卡片上有"在盘上显示整组"
  {
    const cam = () => page.evaluate(() => { const v = __board.view; return { rot: +(v.rotationOrbit || 0).toFixed(3), x: +v.target[0].toFixed(3), y: +v.target[1].toFixed(3), z: +v.zoom.toFixed(3) }; });
    const rot0 = (await cam()).rot;
    await page.evaluate(() => __board.onRegion('fr')); await page.waitForTimeout(1200);
    const a = await cam();
    const fr = await page.evaluate(() => { const p = __board.pieceOf('e057') || __board.pieceOf(__app.events.find(x => x.region === 'fr' && x.group && __board.pieceOf(x.id)).id); return p && { x: p.x, y: p.y }; });
    await page.mouse.click(fr.x, fr.y); await page.waitForTimeout(1200);
    const b = await cam(), card = await page.evaluate(() => ({ open: !document.querySelector('#side').hidden, all: !!document.querySelector('#side .showall') }));
    await page.evaluate(() => __board.deck.props.onClick({ object: null })); await page.waitForTimeout(1200);
    const c = await cam();
    ok(a.rot === rot0 && b.rot === rot0 && c.rot === rot0, `桌面：点扇区/棋子/空白时盘面转了（${rot0} → ${a.rot} → ${b.rot} → ${c.rot}）`);
    ok(card.open && b.x === a.x && b.y === a.y && b.z === a.z, `桌面：推近后点棋子镜头动了，或卡片没开（${JSON.stringify(a)} → ${JSON.stringify(b)}）`);
    ok(card.all, '桌面：卡片上没有"在盘上显示整组"按钮');
  }
  // 全景点棋子：镜头不动（不为卡片让位）；推近法国后点几颗棋子：镜头不动，被卡片盖住就换边，标签不重叠
  {
    await page.evaluate(() => __board.deck.props.onClick({ object: null })); await page.waitForTimeout(600);
    await page.click('#reset'); await page.waitForTimeout(1500);
    ok(!(await overlaps(page)).length, '桌面：全景标签重叠：' + (await overlaps(page)).slice(0, 4).join('，'));
    await clickPieceCheck(page, 'e059', '桌面全景', false);
    await page.evaluate(() => __board.deck.props.onClick({ object: null })); await page.waitForTimeout(600);
    await page.evaluate(() => __board.onRegion('fr')); await page.waitForTimeout(1500);
    ok(!(await overlaps(page)).length, '桌面：推近法国后标签重叠');
    // 最靠右的那颗法国棋子（多半在卡片底下）
    const right = await page.evaluate(() => __app.events.filter(e => e.region === 'fr' && __board.pieceOf(e.id)).map(e => [e.id, __board.pieceOf(e.id).x]).sort((a, b) => b[1] - a[1])[0][0]);
    for (const id of [right, 'e087', 'e059']) await clickPieceCheck(page, id, '桌面推近', false);
    await page.screenshot({ path: shots + 'fr-card.png' });
    await page.evaluate(() => __board.deck.props.onClick({ object: null })); await page.waitForTimeout(600);
    await page.click('#reset'); await page.waitForTimeout(1500);
  }
  // 电脑上图例整个放得下（不用滚动）
  ok(await page.$eval('#legend', e => e.scrollHeight <= e.clientHeight + 1), '桌面：图例放不下，要滚动才看得全');
  // 环不能被图例挡住
  const legendRight = await page.$eval('#legend', e => e.getBoundingClientRect().right);
  const ringLeft = await page.evaluate(() => Math.min(...__app.layout.cells.map(c => __board.project([c.x, c.y, 0])[0])));
  ok(ringLeft > legendRight, `桌面：环的左边（${ringLeft | 0}px）被图例（右边 ${legendRight | 0}px）挡住`);

  // 点 1848 年 "巴黎二月革命"（c19 里的 e049）：先找到格子的屏幕位置
  const target = await page.evaluate(() => {
    // 点的是圆点实际画的位置（压在图像主体上的圆点会沿年份圈挪开）
    const L = __app.layout, dots = __board.dotPositions(), e = __app.events.find(x => x.year === 1848 && x.group && dots.some(d => d.id === x.id));
    const d = dots.find(q => q.id === e.id), [x, y] = __board.project([d.x, d.y, 0.09]);
    return { id: e.id, group: e.group, x, y };
  });
  await page.mouse.click(target.x, target.y);
  await page.waitForTimeout(600);
  ok(await page.locator('#side').isVisible(), '桌面：点 1848 年的事件格后侧栏没出现');
  const lifted = await page.evaluate(g => {
    const L = __app.layout, mates = L.cells.filter(c => c.event && c.event.group === g);
    const others = L.cells.filter(c => c.event && c.event.group !== g);
    return { n: mates.length, up: mates.every(c => __board.heightOf(c) > 0.5), rest: others.every(c => __board.heightOf(c) < 0.5), items: document.querySelectorAll('#side ol.group li').length };
  }, target.group);
  ok(lifted.up && lifted.rest, '桌面：同组格子没有全部抬高，或别的格子也被抬高了');
  ok(lifted.items === lifted.n, `桌面：侧栏列了 ${lifted.items} 件，同组有 ${lifted.n} 件`);
  console.log(`点了 ${target.id}：同组 ${lifted.n} 格抬起`);
  await page.waitForTimeout(900);
  await page.screenshot({ path: shots + 'desktop-selected.png' });
  // 点侧栏列表里的另一件事：侧栏换成那件事，相机转过去
  await page.click('#side ol.group li:nth-child(3) button');
  await page.waitForTimeout(900);
  const cur = await page.evaluate(() => document.querySelector('#side h2').textContent);
  const third = await page.evaluate(() => document.querySelector('#side ol.group li:nth-child(3) button').getAttribute('aria-current'));
  ok(third === 'true', `桌面：点列表第 3 项后侧栏没有换成那件事（现在是 ${cur}）`);
  // 放射盘一屏就是全部：点列表项不放大（旧跑道环才放大）
  // Esc 取消
  await page.keyboard.press('Escape');
  ok(await page.locator('#side').isHidden(), '桌面：按 Esc 没有取消选择');
  // 链：点一个问题，它、引出它的事、回应它的思想一起亮；侧栏列出这几样
  // 样板用"有出路"的问题（如英国工人问题）；没有就用第一个有 from 的
  const q = await page.evaluate(() => (__app.events.find(x => x.paths && x.theme) || __app.events.find(x => x.from && x.from.length) || {}).id);
  if (q) {
    await page.evaluate(id => __app.select(id), q);
    await page.waitForTimeout(600);
    const want = await page.evaluate(id => { const e = __app.events, x = e.find(y => y.id === id);
      const ids = new Set([id, ...(x.from || []), ...(x.paths || []).flatMap(p => p.refs || []), ...(x.outcomeRefs || []), ...e.filter(y => (y.answers || []).includes(id)).map(y => y.id), ...(x.theme ? e.filter(y => y.theme === x.theme).map(y => y.id) : [])]);
      return [...ids].filter(k => e.some(y => y.id === k)); }, q);
    const got = await page.evaluate(() => __board.layout.cells.filter(c => c.event && __board.lit(c)).map(c => c.event.id));
    ok(got.length === want.length && want.every(k => got.includes(k)), `桌面：点问题 ${q} 后亮起 ${got.length} 格，应该 ${want.length} 格`);
    const listed = await page.$$eval('#side ol.chain button', bs => bs.map(b => b.dataset.id));
    ok(want.filter(k => k !== q).every(k => listed.includes(k)), '桌面：问题的侧栏没有列出整条链');
    const card = await page.evaluate(id => { const x = __app.events.find(y => y.id === id); return !x.paths || (document.querySelectorAll('#side .path').length === x.paths.length && /困境/.test(document.querySelector('#side').textContent) && /后来怎样/.test(document.querySelector('#side').textContent)); }, q);
    ok(card, '桌面：问题卡没有分成困境 / 出路 / 后来怎样');
    const nl = await page.evaluate(() => (__board.selection && __board.selection.links || []).length);
    ok(nl > 0, '桌面：选中问题后没有画出连线');
    // 事件 → 问题 → 思想：点引出问题的事件、点回应问题的书，也画出带方向的连线
    for (const pickId of await page.evaluate(id => { const x = __app.events.find(y => y.id === id); const w = __app.events.find(y => (y.answers || []).includes(id)); return [x.from[0], w && w.id].filter(Boolean); }, q)) {
      await page.evaluate(id => __app.select(id), pickId); await page.waitForTimeout(400);
      const kinds = await page.evaluate(() => [...new Set((__board.selection.links || []).map(l => l.kind))]);
      ok(kinds.includes('cause') && kinds.includes('answer'), `桌面：点 ${pickId} 后没有画出 事件 → 问题 → 思想 的连线（有 ${kinds.join('、')}）`);
    }
    await page.evaluate(id => __app.select(id), q); await page.waitForTimeout(400);
    await page.waitForTimeout(400);
    await page.screenshot({ path: shots + 'desktop-chain.png' });
    await page.keyboard.press('Escape');
  }
  // 拖动 = 平移：俯仰角不变、方向不变，盘心跟着走
  const v0 = await page.evaluate(() => ({ x: __board.view.rotationX, o: __board.view.rotationOrbit, c: __board.project([0, 0, 0]) }));
  await page.mouse.move(640, 600); await page.mouse.down(); await page.mouse.move(760, 520, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(800);
  const v1 = await page.evaluate(() => ({ x: __board.view.rotationX, o: __board.view.rotationOrbit, c: __board.project([0, 0, 0]) }));
  ok(Math.abs(v1.x - v0.x) < 0.01, `桌面：拖动后俯仰角变了（${v0.x} → ${v1.x}）`);
  ok(Math.abs(v1.o - v0.o) < 0.5, '桌面：左键拖动转了方向（应该是平移）');
  ok(Math.hypot(v1.c[0] - v0.c[0], v1.c[1] - v0.c[1]) > 40, '桌面：左键拖动没有平移圆盘');
  // 圆盘：Shift + 拖动也不转盘面（旋转只由 ↺↻ 按钮做），俯仰角不变
  await page.keyboard.down('Shift'); await page.mouse.move(640, 600); await page.mouse.down(); await page.mouse.move(840, 600, { steps: 8 }); await page.mouse.up(); await page.keyboard.up('Shift');
  await page.waitForTimeout(800);
  const v2 = await page.evaluate(() => ({ x: __board.view.rotationX, o: __board.view.rotationOrbit }));
  ok(Math.abs(v2.o - v1.o) < 0.01, '桌面：Shift + 拖动转动了圆盘');
  ok(Math.abs(v2.x - v0.x) < 0.01, '桌面：Shift + 拖动改了俯仰角');
  // 往各个方向使劲拖（全景缩放下）：盘心始终留在视口里
  for (const [dx, dy] of [[900, 0], [-1800, 0], [0, 900], [0, -1800], [1200, 1200]]) {
    await page.mouse.move(640, 400); await page.mouse.down(); await page.mouse.move(640 + dx, 400 + dy, { steps: 6 }); await page.mouse.up();
    await page.waitForTimeout(500);
    const c = await page.evaluate(() => __board.project([0, 0, 0]));
    ok(c[0] >= 0 && c[0] <= 1280 && c[1] >= 0 && c[1] <= 800, `桌面：拖动 (${dx}, ${dy}) 后盘心跑出了视口（${c.map(v => v | 0)}）`);
  }
  await page.click('#reset'); await page.waitForTimeout(800);
  // 旋转按钮：转 45°，复位转回来
  await page.click('#rot-r'); await page.waitForTimeout(800);
  ok(Math.abs(await page.evaluate(() => __board.view.rotationOrbit) - 45) < 1, '桌面：点 ↻ 后没有转 45°');
  // 转过以后，年份字仍然贴在年份路旁边（离路面中心不超过 40px）
  const far = await page.evaluate(() => { const L = __board.layout; return [...document.querySelectorAll('.lab.yr')].filter(e => e.style.display !== 'none').map(e => { const y = +e.textContent, m = L.yearMark(y - L.y0), [x0, y0] = __board.project([m.x, m.y, 0]), r = e.getBoundingClientRect(); return Math.hypot((r.left + r.right) / 2 - x0, (r.top + r.bottom) / 2 - y0); }).filter(d => d > 40).length; });
  ok(far === 0, `桌面：转 45° 后有 ${far} 个年份字离年份路太远`);
  await page.click('#rot-r'); await page.click('#rot-r'); await page.waitForTimeout(900);
  await page.screenshot({ path: shots + 'desktop-rotated.png' });   // 转过 135°，给设计评审看
  // 阶段图：任何旋转角度下都正立（旋转角 = 0）、宽高比和原图一致（误差 < 2%）、整幅落在格子里
  for (let k = 0; k <= 10; k++) {
    if (k) { await page.evaluate(() => __board.rotate(37)); await page.waitForTimeout(700); }
    await page.waitForFunction(() => __board.baseReady, null, { timeout: 20000 });
    await page.waitForTimeout(200);
    const bad = await page.evaluate(() => {
      const out = [], P = p => __board.project([...p, 0]);
      for (const f of __board.frames) {
        const tl = P(f.tl), tr = P(f.tr), bl = P(f.bl), br = P(f.br);
        const w = tr[0] - tl[0], h = bl[1] - tl[1], ang = Math.atan2(tr[1] - tl[1], tr[0] - tl[0]) * 180 / Math.PI;
        if (!(w > 0 && h > 0) || Math.abs(ang) > 0.5 || Math.abs(bl[0] - tl[0]) > 0.5) out.push(`${f.id} 不正（${ang.toFixed(1)}°）`);
        if (Math.abs((w / h) / (f.iw / f.ih) - 1) > 0.02) out.push(`${f.id} 宽高比 ${(w / h).toFixed(3)} ≠ ${(f.iw / f.ih).toFixed(3)}`);
        if (![f.tl, f.tr, f.bl, f.br].every(p => __board.inCellOf(f.id, p))) out.push(f.id + ' 出了格子');
      }
      return { out, n: __board.frames.length, rot: Math.round(__board.view.rotationOrbit) };
    });
    ok(bad.n > 0 && !bad.out.length, `桌面：转到 ${bad.rot}° 时阶段图不对：${bad.out.join('、')}`);
  }
  await page.click('#reset'); await page.waitForTimeout(800);
  await page.click('#reset'); await page.waitForTimeout(800);
  ok(Math.abs(await page.evaluate(() => __board.view.rotationOrbit)) < 1, '桌面：复位后方向没有转回来');
  // 放大到能看见模型
  await page.mouse.move(target.x, target.y);
  for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(150); }   // 盘越大，全景越小，要多滚几下
  await page.waitForTimeout(800);
  ok(await page.evaluate(() => __board.zoomedIn()), '桌面：放大后没有到放大档');
  await page.screenshot({ path: shots + 'desktop-zoomed.png' });
  // 测试数据
  const n0 = await page.evaluate(() => __app.events.length);
  await page.click('#opts summary'); await page.click('#t-test');
  await page.waitForTimeout(800);
  ok(await page.evaluate(() => __app.events.length) === n0 + 1000, '桌面：打开测试数据后没有多出 1000 件');
  await page.click('#reset');
  await page.waitForTimeout(900);
  await page.screenshot({ path: shots + 'desktop-test.png' });
  const errs = filterFontErrors(logs);
  ok(!errs.length, '桌面：控制台有错误：' + errs.join(' | '));
  await ctx.close();
}

// ---------- 手机 ----------
{
  const { page, ctx, logs } = await open('mobile', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } });
  ok(await page.locator('#msg').isHidden(), '手机：页面显示了载入失败');
  await page.screenshot({ path: shots + 'mobile.png' });
  const t = await page.evaluate(() => { const D = __board.dotPositions(), d = D.find(p => { const e = __app.events.find(x => x.id === p.id); return e && e.year === 1848 && e.group; }); return __board.project([d.x, d.y, 0]); });   // 点屏幕上看得见的那颗圆点（可能为了避开图像主体挪过）
  await page.touchscreen.tap(t[0], t[1]);
  await page.waitForTimeout(600);
  ok(await page.locator('#side').isVisible(), '手机：点选后底部抽屉没出现');
  const box = await page.locator('#side').boundingBox();
  ok(box && box.y > 844 * 0.4 && box.width >= 380, '手机：侧栏没有变成底部抽屉');
  await page.screenshot({ path: shots + 'mobile-selected.png' });
  // 全景点棋子、推近一国后点棋子：镜头都不动，标签不重叠
  await page.evaluate(() => __board.deck.props.onClick({ object: null })); await page.waitForTimeout(800);
  ok(!(await overlaps(page)).length, '手机：全景标签重叠：' + (await overlaps(page)).slice(0, 4).join('，'));
  await clickPieceCheck(page, 'e059', '手机全景', true);
  await page.evaluate(() => __board.deck.props.onClick({ object: null })); await page.waitForTimeout(800);
  await page.evaluate(() => __board.onRegion('fr')); await page.waitForTimeout(1500);
  ok(!(await overlaps(page)).length, '手机：推近法国后标签重叠');
  for (const id of ['e087', 'e059', 'e025']) await clickPieceCheck(page, id, '手机推近', true);
  await page.screenshot({ path: shots + 'mobile-fr-card.png' });
  const errs = filterFontErrors(logs);
  ok(!errs.length, '手机：控制台有错误：' + errs.join(' | '));
  await ctx.close();
}

// ---------- _test 假包 ----------
{
  const { page, ctx, logs } = await open('test-pack', { viewport: { width: 1280, height: 800 } }, '?pack=_test');
  ok(await page.locator('#msg').isHidden(), '_test 包：页面显示了载入失败');
  ok(await page.evaluate(() => __app.events.length) === 3, '_test 包：事件不是 3 条');
  ok(await page.$$eval('.lab.rg', els => els.filter(e => e.style.display !== 'none').length) >= 1, '_test 包：没有显示区域名');
  await page.screenshot({ path: shots + 'test-pack.png' });
  const errs = filterFontErrors(logs);
  // 有插画的事件：盘上画的是插画（正对镜头），不是圆点
  const art = await page.evaluate(() => { const L = __board.deck.props.layers.find(l => l.id === 'event-art'); return { n: L ? L.props.data.length : -1, want: __board.eventArt.size, dots: __board.dotPositions().filter(d => __board.eventArt.has(d.id)).length }; });
  ok(art.want === 1 && art.n === 1, `_test 包：插画层画了 ${art.n}/${art.want} 张`);
  await page.screenshot({ path: 'out/shots/test-pack-art.png' });
  ok(!errs.length, '_test 包：控制台有错误：' + errs.join(' | '));
  await ctx.close();
}

await browser.close();
server.close();
if (errors.length) { console.error(errors.join('\n')); console.error(`截图检查：${errors.length} 处不通过`); process.exit(1); }
console.log(`截图检查：通过。截图在 ${shots}，要亲眼看。`);
