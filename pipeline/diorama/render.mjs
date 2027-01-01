// 渲染事件立体棋子：node render.mjs [事件 id ...]（不写就全部）
// 每个 scenes/<id>.js 打包 → 无头 Chromium 透明底渲染 → 穿模检查结果 → 固定裁切（所有棋子底座一样大）→ review/art/<id>_1.webp
// 渲染结果先放 review/ 给用户看；用户选定后用 pipeline/gen_event_art.py --pick 接进盘面。
import { build } from 'esbuild';
import { execFileSync, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const tmp = join(here, '.build'), review = join(root, 'review', 'art');
mkdirSync(tmp, { recursive: true }); mkdirSync(review, { recursive: true });
const want = process.argv.slice(2);
const ids = readdirSync(join(here, 'scenes')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)).filter(id => !want.length || want.includes(id));

// playwright：本地装了用本地的，否则用全局的（和 tests/ui_test.mjs 一样）
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright'); }
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = {};
for (const id of ids) {
  const entry = join(tmp, id + '.entry.js');
  writeFileSync(entry, `import { createKit } from '../src/kit.js';\nimport scene from '../scenes/${id}.js';\nconst k = createKit(${[...id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7)});\nscene(k);\nk.render();\n`);
  await build({ entryPoints: [entry], bundle: true, format: 'iife', outfile: join(tmp, id + '.js'), logLevel: 'error' });
  writeFileSync(join(tmp, id + '.html'), `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}canvas{display:block}</style><body><script src="${id}.js"></script></body>`);
  const page = await browser.newPage({ viewport: { width: 1200, height: 1200 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto('file://' + join(tmp, id + '.html'));
  await page.waitForFunction(() => document.title === 'done' || window.__err, null, { timeout: 120000 }).catch(() => {});
  if (errs.length) { console.log(id, '出错：', errs.join(' | ')); await page.close(); continue; }
  const qa = await page.evaluate(() => window.__qa);
  await page.locator('canvas').screenshot({ path: join(tmp, id + '.png'), omitBackground: true });
  await page.close();
  execFileSync('python3', ['-I', join(here, 'crop.py'), join(tmp, id + '.png'), join(review, id + '_1.webp')]);
  report[id] = qa;
  const c = qa.collisions.map(x => `${x.a}↔${x.b} ${x.depth}`), f = qa.feet.map(x => `${x.id} ${x.side} 脚底差 ${x.gap}`);
  console.log(`${id}：${qa.parts} 个代理，${qa.clear ? '无穿模' : '有问题'}${c.length ? '\n  ' + c.join('\n  ') : ''}${f.length ? '\n  ' + f.join('\n  ') : ''}`);
}
await browser.close();
writeFileSync(join(review, 'qa.json'), JSON.stringify(report, null, 1) + '\n');
