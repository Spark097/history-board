# 事件立体棋子样品：1848 年 6 月巴黎街垒

用 diorama 技能（github.com/sloemo01/diorama，MIT）的模块搭建：
- src/people.js   ← 技能的 templates/peopleModel-street.js（人物骨架）
- src/toon.js     ← 技能的 templates/stroked-toon.js（描边卡通渲染）
- src/core/geometry.js ← 技能的 templates/geometry.js
- src/main.js     ← 场景本身（全部用代码搭建，没有下载外部模型）

## 重新渲染
npm i three@0.170.0 esbuild
npx esbuild src/main.js --bundle --outfile=bundle.js --format=iife
google-chrome --headless=new --no-sandbox --use-angle=swiftshader --enable-unsafe-swiftshader \
  --hide-scrollbars --default-background-color=00000000 --window-size=1400,1150 \
  --virtual-time-budget=8000 --screenshot=out.png file://$PWD/index.html
然后裁掉透明边即可。

## 已知不足
- 人物姿势僵硬，没按技能的防穿模流程检查
- 楼房占比过大，做成棋子时应缩小楼房、放大街垒和人物
