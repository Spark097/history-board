// 1871 年 1 月 18 日 德意志帝国成立（凡尔赛宫镜厅）：后墙是一排拱形镜子和金框，吊着水晶灯；
// 台阶上站着威廉一世（尖顶盔、白鬓角和唇须），台下穿白色胸甲骑兵制服的俾斯麦拿着宣言，
// 军官们举刀、举盔欢呼，后面是团旗。墙压低，人物放大放中间。
export default function (k) {
  const { M, cloth, skins, hairs, box, cyl, sphere } = k;
  k.base('parquet');
  // 镜厅后墙：拱形镜子 + 金框
  box(6.0, 2.5, 0.2, M.wall, 0, 1.25, -2.9, 0.02);
  for (let i = 0; i < 4; i++) {
    const x = -2.2 + i * 1.45;
    box(0.95, 1.5, 0.05, M.mirror, x, 1.05, -2.78, 0.01);
    box(1.05, 0.08, 0.07, M.gold, x, 1.82, -2.77, 0.01); box(1.05, 0.08, 0.07, M.gold, x, 0.28, -2.77, 0.01);
    for (const s of [-1, 1]) box(0.08, 1.6, 0.07, M.gold, x + s * 0.5, 1.05, -2.77, 0.01);
    for (let p = 0; p < 3; p++) box(0.02, 1.45, 0.06, M.mirrorDark, x - 0.3 + p * 0.3, 1.05, -2.76, 0.005);
  }
  box(6.0, 0.14, 0.26, M.gold, 0, 2.45, -2.85, 0.02);
  // 两盏水晶灯（吊在半空）
  for (const x of [-0.4, 2.7]) { cyl(0.01, 0.01, 0.6, M.gold, x, 3.3, -1.6, null, 4); sphere(0.22, M.glass, x, 2.9, -1.6, [1, 0.8, 1]); for (let a = 0; a < 6; a++) sphere(0.05, M.gold, x + Math.cos(a) * 0.26, 2.85, -1.6 + Math.sin(a) * 0.26); }

  // 台阶（后左）+ 威廉一世
  const dais = box(1.8, 0.35, 1.2, k.T(0x8a3a3a), 1.3, 0.17, -1.9, 0.02); k.solid('dais', dais);   // 暗红地毯台阶
  box(1.9, 0.05, 1.3, M.gold, 1.3, 0.36, -1.9, 0.01);
  const kaiser = k.person('kaiser', { top: cloth.navy, bottom: cloth.black, skin: skins[0], hair: hairs[3], topStyle: 'jacket' }, 1.3, -1.95, 0.2,
    { shoulderR: [-0.6, 0, 0.2], elbowR: [-0.8, 0, 0], shoulderL: [-0.2, 0, -0.15], elbowL: [-0.3, 0, 0], head: [-0.05, 0, 0] },
    { y: 0.38, scale: 2.1 });
  k.standsOn(kaiser, 'dais'); k.pickelhaube(kaiser); k.whiskers(kaiser, hairs[3], { moustache: true });

  // 团旗：黑白（普鲁士），插在台阶两侧
  k.flag(0.25, 0.0, -2.3, [cloth.black, cloth.white], { w: 0.8, h: 0.6, pole: 2.5 });
  k.flag(2.45, 0.0, -2.45, [cloth.white, cloth.black], { w: 0.8, h: 0.6, pole: 2.5 });

  // 俾斯麦：白色胸甲骑兵制服，站在台前正中，手拿宣言
  const bismarck = k.person('bismarck', { top: cloth.white, bottom: cloth.white, skin: skins[0], hair: hairs[4], hairStyle: 'bald', topStyle: 'jacket' }, 0.35, 0.55, 0.3,
    { shoulderL: [-0.9, 0, 0.15], elbowL: [-1.0, 0, 0], shoulderR: [-0.15, 0, 0.12], elbowR: [-0.2, 0, 0], head: [0.05, -0.2, 0] },
    { scale: 2.5 });
  k.pickelhaube(bismarck, k.T(0x9aa0a6)); k.whiskers(bismarck, hairs[4], { moustache: true });
  const decree = box(0.26, 0.02, 0.34, M.paper, 0, -0.33, 0.06, 0.005, [1.2, 0, 0], bismarck.joints.elbowL);
  k.held(bismarck, 'L', 'decree', decree);

  // 军官们：举刀、举盔欢呼（朝皇帝）
  const officers = [['o1', -1.9, -1.4, 'sword'], ['o2', -2.2, -0.1, 'helmet'], ['o3', -1.05, 0.5, 'sword']];
  for (const [id, x, z, what] of officers) {
    const p = k.person(id, { top: cloth.navy, bottom: cloth.black, skin: skins[1], hair: hairs[0], topStyle: 'jacket' }, x, z, 2.0,
      { shoulderR: [-2.85, 0, 0.3], elbowR: [-0.25, 0, 0], shoulderL: [-0.25, 0, -0.25], elbowL: [-0.3, 0, 0], head: [-0.25, 0, 0] }, { scale: 2.2 });
    if (what === 'sword') { k.pickelhaube(p); k.held(p, 'R', id + '/sword', k.sabre(p.joints.elbowR, 0, -0.31, 0.03, [Math.PI, 0, 0])); }
    else { const g = new k.THREE.Group(); g.position.set(0, -0.33, 0.02); p.joints.elbowR.add(g); sphere(0.13, cloth.black, 0, 0, 0, [1, 0.9, 1.08], g); cyl(0, 0.03, 0.13, M.gold, 0, -0.14, 0, [Math.PI, 0, 0], 8, g); k.held(p, 'R', id + '/helmet', g, '手攥着举起的头盔', 0.2); }
  }
}
