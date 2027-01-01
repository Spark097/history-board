// 1859 年 达尔文《物种起源》：唐恩宅的书房。半秃、灰白鬓角、还没留大胡子（大胡子是 1866 年以后）的达尔文
// 站在写字台旁，手拿手稿；桌上有标本瓶、书，旁边是甲虫标本柜和鸽笼（他养鸽子研究人工选择）。
// 房间只搭两面矮墙（一面书架、一面窗），人物放大放中间。
export default function (k) {
  const { M, cloth, skins, hairs, box, cyl, sphere } = k;
  k.base('parquet');
  // 两面矮墙
  box(6.0, 2.2, 0.16, M.wall, 0, 1.1, -2.92, 0.02);
  box(0.16, 2.2, 6.0, M.wall, -2.92, 1.1, 0, 0.02);
  // 书架（后墙）
  const shelf = box(2.6, 1.9, 0.4, M.woodDark, 0.9, 0.95, -2.6, 0.02); k.solid('shelf', shelf);
  const books = [cloth.rust, cloth.green, cloth.navy, cloth.ochre, cloth.plum, cloth.brown];
  for (let r = 0; r < 4; r++) for (let i = 0; i < 11; i++) box(0.18, 0.34, 0.26, books[(i + r) % books.length], -0.25 + i * 0.22, 0.3 + r * 0.44, -2.45, 0.01);
  // 窗（左墙）
  box(0.06, 1.0, 1.2, M.glass, -2.82, 1.35, -0.6, 0.01); box(0.08, 1.1, 0.08, M.wood, -2.8, 1.35, -0.6, 0.01); box(0.08, 0.08, 1.3, M.wood, -2.8, 1.35, -0.6, 0.01);
  // 写字台 + 手稿 + 标本瓶
  const desk = box(1.7, 0.1, 0.9, M.wood, -0.9, 0.82, -1.1, 0.02); k.solid('desk', desk);
  for (const [dx, dz] of [[-0.75, -0.38], [0.75, -0.38], [-0.75, 0.38], [0.75, 0.38]]) cyl(0.04, 0.04, 0.8, M.woodDark, -0.9 + dx, 0.4, -1.1 + dz, null, 8);
  for (let i = 0; i < 5; i++) box(0.36, 0.015 + i * 0.01, 0.48, M.paper, -1.25 + i * 0.03, 0.88 + i * 0.012, -1.15, 0.005, [0, 0.1 * i, 0]);
  for (const [x, c] of [[-0.35, 0xc9d9b0], [-0.15, 0xd8caa0]]) { cyl(0.08, 0.08, 0.26, M.glass, x, 1.0, -1.35, null, 12); cyl(0.065, 0.065, 0.16, k.T(c), x, 0.97, -1.35, null, 12); }
  box(0.36, 0.08, 0.26, cloth.rust, -0.55, 0.91, -0.85, 0.01);   // 一本书
  // 椅子
  const chair = box(0.55, 0.08, 0.55, M.woodDark, -1.1, 0.5, -0.2, 0.02); k.solid('chair', chair);
  box(0.55, 0.7, 0.07, M.woodDark, -1.1, 0.9, 0.05, 0.02);
  for (const [dx, dz] of [[-0.23, -0.23], [0.23, -0.23], [-0.23, 0.23], [0.23, 0.23]]) cyl(0.03, 0.03, 0.5, M.woodDark, -1.1 + dx, 0.25, -0.2 + dz, null, 6);
  // 甲虫标本柜（右前）
  const cab = box(0.8, 1.2, 0.5, M.wood, 2.2, 0.6, -1.3, 0.02); k.solid('cabinet', cab);
  for (let r = 0; r < 5; r++) box(0.66, 0.16, 0.03, M.woodDark, 2.2, 0.2 + r * 0.22, -1.04, 0.01);
  // 鸽笼（右侧），笼里两只鸽子
  const cage = box(1.0, 0.8, 0.7, M.plank, 2.2, 0.4, 1.7, 0.02); k.solid('cage', cage);
  for (let i = 0; i < 7; i++) cyl(0.012, 0.012, 0.7, M.iron, 1.75 + i * 0.15, 1.15, 2.06, null, 6);
  box(1.02, 0.05, 0.72, M.woodDark, 2.2, 1.52, 1.7, 0.01);
  for (const [x, c] of [[1.95, 0xd9d4ca], [2.45, 0x8e8a94]]) { sphere(0.13, k.T(c), x, 0.95, 1.75, [1.3, 1, 1]); sphere(0.07, k.T(c), x + 0.13, 1.07, 1.75); }

  // 画架上的"生命之树"分支图（达尔文 1837 年笔记本里的草图，《物种起源》里唯一的插图也是分支图）
  const ez = 0.2, ex = -1.7;
  for (const s2 of [-1, 1]) cyl(0.03, 0.03, 2.2, M.woodDark, ex + s2 * 0.45, 1.05, ez, [0.12, 0, 0], 6);
  const board = box(1.25, 1.1, 0.05, M.paper, ex, 1.55, ez - 0.03, 0.01, [0.12, 0, 0]); k.solid('easel', board);
  const ink = k.T(0x3a3026);
  const branch = (x, y, a, len, d) => { if (d > 3) return; const x2 = x + Math.sin(a) * len, y2 = y + Math.cos(a) * len; const m = cyl(0.014, 0.014, len, ink, (x + x2) / 2, (y + y2) / 2, 0.035, [0, 0, -a], 5, board); branch(x2, y2, a - 0.5, len * 0.68, d + 1); branch(x2, y2, a + 0.45, len * 0.68, d + 1); };
  branch(0, -0.48, 0, 0.32, 0);
  // 达尔文：站在桌旁，左手拿手稿，右手比划
  const darwin = k.person('darwin', { top: cloth.black, bottom: cloth.grey, skin: skins[0], hair: hairs[4], hairStyle: 'bald', topStyle: 'jacket' }, 0.45, 0.25, 0.4,
    { shoulderL: [-0.9, 0, 0.2], elbowL: [-1.1, 0, 0], shoulderR: [-0.5, 0, 0.45], elbowR: [-0.9, 0, 0], head: [0.15, -0.1, 0] },
    { scale: 2.5 });
  k.whiskers(darwin, hairs[4]);   // 灰白鬓角，没有大胡子
  // 后脑一圈灰发（半秃）
  const h = darwin.joints.head; box(0.2, 0.08, 0.1, hairs[4], 0, 0.11, -0.09, 0.03, null, h);
  const ms = box(0.24, 0.02, 0.32, M.paper, 0, -0.33, 0.06, 0.005, [1.2, 0, 0], darwin.joints.elbowL);
  k.held(darwin, 'L', 'manuscript', ms);
}
