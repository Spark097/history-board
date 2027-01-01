每次开工前先读 GOALS.md；所有取舍以它为准，没写到的写进 QUESTIONS.md。

# 历史沙盘（history-board）

六边形立体沙盘：放射盘，时间从圆心往外走，一年一圈；每个区域一个扇形，大小按事件数分；只画有东西的格子。规格见 `SPEC.md`（以它为准；第 14 节是开工前讨论定下的修改，第 15 节是跑道环时期的规则，第 16 节是改成放射盘之后的规则）。旧跑道环还在，`?layout=lanes` 打开。

## 引擎与内容包

- `web/engine/`：通用代码，不认识任何世纪。不许出现年份常量、区域名、类别名（`tests/layout_test.mjs` 会查）。
  - `layout.js`：纯函数，事件 → 格子坐标（默认放射盘 `discLayout`；旧跑道环 `mode: 'lanes'`；区域名空位、时期条），Node 里可测；`cellAt(年份, 第几格)` 给以后的思想家、问题零件用，摞外的位置也能算。
  - `board.js`：deck.gl 图层、相机、光照。`ui.js`：开关、侧栏、提示框、HTML 标签层。
- `web/packs/<id>/`：每个世纪一个包。`pack.json`（范围、区域及其单字简称 `short`、类别、事件组、时期 `periods`、配色）、`events.json`、`art/*.svg`。
  - `packs/index.json` 列出切换器里的包；`_test` 是验收用的假包，不列进去，只能 `?pack=_test` 打开。
- `web/vendor/`：第三方库原样放进仓库（deck.gl 9.4.2），没有构建步骤。

## 数据

- `events.json` 人工编辑。区域按**事件发生地**算，不按主导方。
- 没核对出处的事件 `verified: false`；`verified: true` 必须有出处。
- 事件组 id 一律 `g_` 开头，时期 id 一律 `p_` 开头，问题 `q_`、著作 `w_`、跨国主题 `t_`，免得和类别 id 混。时期和事件一样有 `sources`、`verified`。
- `events.json` 里除了 `events`，还有 `problems`（`q_` 开头，`from` 列出引出它的事件）和 `works`（著作，`w_` 开头，`answers` 列出它回应的问题），见 SPEC 第 17、19 节。问题线有起止（`to`）、困境 / 出路 / 后来怎样（`plight` / `paths` / `outcome`）。现在填了英、法、德、意，全部待核对。阶段（`s_` 开头）在 `pack.json` 的 `stages`，每张候选图要有来源、内容说明、年代；`python3 -I pipeline/review.py web/packs/c19 > REVIEW.md` 重新生成待选清单。目标和阶段见 `ROADMAP.md`。
- 事件立体棋子（试做）：`pack.json` 的 `eventArt` 列出哪件事有图；`pipeline/diorama/` 用代码搭场景、渲染到 `review/art/`（`cd pipeline/diorama && npm i && node render.mjs`），用户看过再 `python3 -I pipeline/gen_event_art.py web/packs/c19 --pick <事件>`。见 SPEC 第 21 节。
- `art/*.svg` 由 `pipeline/draw_models.py` 生成，要改就改脚本再跑：`python3 -I pipeline/draw_models.py web/packs/c19/art`

## 零件

地图上的任何符号，动手前先读 `PARTS.md`。扇形和底座的颜色表示区域，圆点的颜色表示它属于哪个问题（不属于的灰色）；事件类别靠模型形状或圆章上的图标。红色 #c0392b 只给街垒上的旗子。

## 工作流程

1. 开工前：把设计上没定的地方写进 `QUESTIONS.md`。涉及取舍的先停下来问用户，不要自己猜。
2. 实现之后：跑 `npm test`，它会把截图写到 `out/shots/`（全景、选中一组、选中一个问题、图例选中国家、图例选中时期、转过 135°）。
3. 只要改了布局或界面，就调用 `design-reviewer` 子代理，对照 `GOALS.md` 里"怎样算做好了"的 7 个问题评审截图；按评审意见修改，最多重复 2 轮。纯数据改动（补出处之类）不评审。
4. 测试和评审都过了，照常合并上线。最后向用户汇报评审结果，以及只能由人判断的问题。

禁止提交密钥：`.env`、令牌、API key 一律不进仓库（`.gitignore` 已排除 `.env`）。

## 检查

```bash
npm test          # 数据 + 布局 + 截图，全部跑完
npm run test:data # 只跑数据和布局（不开浏览器）
```

改完界面要亲眼看 `out/shots/` 里的截图，电脑和手机都看。

## 部署

GitHub Pages，`web/` 为站点根目录，由 `.github/workflows/pages.yml` 在推到 `main` 时发布。
