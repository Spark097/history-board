// 1789 年 7 月 14 日 攻占巴士底狱：灰色的中世纪要塞（两座圆塔夹一段城墙，吊桥放下），冒着烟；
// 前面戴三角帽的市民端枪、举长矛，一门小炮对着要塞。要塞放在后角、压低，人物放大放前面。
// （1789 年 7 月还没有三色旗，不插旗。）
export default function (k) {
  const { M, cloth, skins, hairs, box, cyl, rand } = k;
  k.base('cobble');
  // 要塞：后左角两座圆塔 + 城墙
  const wallZ = -2.2;
  const wall = box(3.6, 2.2, 0.8, M.greyStone, -0.6, 1.1, wallZ, 0.03); k.solid('wall', wall);
  for (let x = -2.3; x <= 1.1; x += 0.42) box(0.26, 0.26, 0.82, M.greyStoneDark, x, 2.3, wallZ, 0.02);   // 城垛
  for (const tx of [-2.45, 1.25]) {
    const t = cyl(0.78, 0.82, 2.9, M.greyStone, tx, 1.45, wallZ + 0.05, null, 22); k.solid('tower' + tx, t);
    cyl(0.84, 0.84, 0.22, M.greyStoneDark, tx, 2.98, wallZ + 0.05, null, 22);
    for (let a = 0; a < 8; a++) box(0.22, 0.24, 0.22, M.greyStoneDark, tx + Math.cos(a * Math.PI / 4) * 0.72, 3.18, wallZ + 0.05 + Math.sin(a * Math.PI / 4) * 0.72, 0.02);
    for (const y of [1.2, 2.1]) box(0.12, 0.3, 0.05, M.window, tx + 0.35, y, wallZ + 0.78, 0.01, [0, 0.5, 0]);
  }
  // 城门和放下的吊桥
  box(0.9, 1.2, 0.1, M.iron, -0.6, 0.6, wallZ + 0.41, 0.03);
  const bridge = box(0.95, 0.08, 1.2, M.woodDark, -0.6, 0.06, wallZ + 1.0, 0.02); k.solid('bridge', bridge);
  for (const s of [-1, 1]) cyl(0.015, 0.015, 1.5, M.iron, -0.6 + s * 0.42, 0.8, wallZ + 1.0, [0.9, 0, 0], 6);
  k.smoke(1.3, 3.5, wallZ, 4, 0.32); k.smoke(-2.0, 3.0, wallZ + 0.3, 3, 0.26);

  // 小炮：对着城门
  const gun = k.cannon(0.9, 0.35, Math.PI + 0.35); k.solid('cannon', gun);

  // 人群（朝要塞，背对或侧对镜头）
  const pikeman = k.person('pikeman', { top: cloth.brown, bottom: cloth.tan, skin: skins[1], hair: hairs[0] }, -1.15, 0.4, 3.6,
    { shoulderR: [-0.55, 0, 0.45], elbowR: [-1.3, 0, 0], shoulderL: [-0.3, 0, -0.3], elbowL: [-0.4, 0, 0], hipL: [-0.45, 0, 0], kneeL: [0.4, 0, 0], hipR: [0.35, 0, 0], kneeR: [0.2, 0, 0] },
    { scale: 2.3 });
  k.tricorn(pikeman, cloth.black);
  // 长矛竖着立在右手边（矛尖朝天），手握在杆子下三分之一处
  const hp = k.handPos(pikeman, 'R'), L = 3.0;
  k.held(pikeman, 'R', 'pike', k.pike(k.scene, hp.x, hp.y + L / 2 - 0.9, hp.z, [0, 0, 0], L));

  const musketeer = k.person('musketeer', { top: cloth.blueDark, bottom: cloth.cream, skin: skins[0], hair: hairs[1], topStyle: 'jacket' }, 0.05, 1.45, 3.3,
    { shoulderL: [-1.4, 0, 0.3], elbowL: [-0.2, 0, 0], shoulderR: [-0.75, 0, 0.1], elbowR: [-1.5, 0, 0], hipL: [-0.35, 0, 0], kneeL: [0.4, 0, 0], hipR: [0.25, 0, 0], kneeR: [0.1, 0, 0] },
    { scale: 2.3 });
  k.tricorn(musketeer, cloth.navy);
  const m = k.rifle(musketeer.joints.torso, 0.1, 0.38, 0.3, [-0.2, -0.05, 0]);
  k.held(musketeer, 'L', 'musket', m, '左手托枪'); k.touch('musketeer/foreArmR', 'musket', '右手扣扳机', 0.12); k.touch('musketeer/torso', 'musket', '枪托抵肩', 0.12); k.touch('musketeer/upperArmR', 'musket', '枪托夹在右臂下', 0.08);

  const shouter = k.person('shouter', { top: cloth.cream, bottom: cloth.brown, skin: skins[2], hair: hairs[2] }, 2.0, 1.35, 3.9,
    { shoulderR: [-2.8, 0, 0.35], elbowR: [-0.3, 0, 0], shoulderL: [-0.3, 0, -0.35], elbowL: [-0.3, 0, 0], hipL: [-0.3, 0, 0], kneeL: [0.35, 0, 0], hipR: [0.25, 0, 0], head: [-0.2, 0, 0] },
    { scale: 2.1 });
  k.tricorn(shouter, cloth.brown);
}
