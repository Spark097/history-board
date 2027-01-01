// 1819 年 8 月 16 日 彼得卢屠杀（曼彻斯特圣彼得广场）：和平集会的纺织工人（女人穿白裙），
// 讲台大车上戴白色高帽的演说者（亨特），一名义勇骑兵举着马刀冲进人群。背景只留一座矮砖厂和烟囱。
export default function (k) {
  const { M, cloth, skins, hairs, box, cyl } = k;
  k.base('dirt');
  // 背景：砖厂 + 烟囱，压低贴在后边
  const mill = box(2.6, 1.5, 0.7, M.brick, 1.5, 0.75, -2.55, 0.03);
  box(2.7, 0.1, 0.8, M.brickDark, 1.5, 1.52, -2.55, 0.02);
  for (let i = 0; i < 5; i++) box(0.24, 0.32, 0.05, M.window, 0.45 + i * 0.52, 0.95, -2.18, 0.01);
  cyl(0.18, 0.24, 2.8, M.brickDark, 2.55, 1.4, -2.55, null, 14);

  // 讲台大车（后左）
  const H = 0.75;
  const cart = box(1.6, 0.14, 1.0, M.plank, -1.35, H, -1.45, 0.02); k.solid('hustings', cart);
  for (const [dx, dz] of [[-0.65, -0.4], [0.65, -0.4], [-0.65, 0.4], [0.65, 0.4]]) cyl(0.05, 0.05, H, M.woodDark, -1.35 + dx, H / 2, -1.45 + dz, null, 8);
  for (const s of [-1, 1]) { const w = new k.THREE.Mesh(new k.THREE.TorusGeometry(0.32, 0.05, 8, 20), M.woodDark); w.position.set(-1.35 + s * 0.55, 0.33, -0.92); w.castShadow = true; k.scene.add(w); }
  const hunt = k.person('hunt', { top: cloth.navy, bottom: cloth.cream, skin: skins[0], hair: hairs[1], topStyle: 'jacket' }, -1.35, -1.45, 0.7,
    { shoulderR: [-2.5, 0, 0.5], elbowR: [-0.3, 0, 0], shoulderL: [-2.2, 0, -0.5], elbowL: [-0.3, 0, 0], head: [-0.2, 0, 0] },
    { y: H + 0.07, scale: 2.0 });
  k.topHat(hunt, cloth.white);
  k.standsOn(hunt, 'hustings');   // 亨特的白色高帽（激进派的标志）

  // 横幅：两根杆子撑着的素色布（不写字）
  for (const x of [-2.45, -0.3]) cyl(0.03, 0.03, 2.6, M.flagPole, x, 1.3, -0.35, null, 8);
  const banner = box(2.1, 0.6, 0.03, cloth.green, -1.37, 2.2, -0.35, 0.01);

  // 人群：女人穿白裙、戴帽子，男人戴便帽，都朝讲台
  const crowd = [
    ['w1', -2.4, 0.15, 'woman'], ['m1', -1.35, -0.4, 'man'], ['w2', -0.55, 0.15, 'woman'], ['m2', -2.5, 1.45, 'man'], ['w3', -1.4, 1.2, 'woman'],
  ];
  for (const [id, x, z, kind] of crowd) {
    const woman = kind === 'woman';
    const p = k.person(id, { top: woman ? cloth.white : cloth.brown, bottom: woman ? cloth.white : cloth.grey, skin: skins[(x * 10 | 0) % 3 < 0 ? 0 : (x * 10 | 0) % 3], hair: hairs[woman ? 1 : 2], hairStyle: woman ? 'bun' : 'short' }, x, z, x > -1 ? 1.2 : 3.9,
      x > -1 ? { shoulderL: [-2.2, 0, -0.4], shoulderR: [-2.0, 0, 0.5], elbowL: [-0.6, 0, 0], elbowR: [-0.6, 0, 0], head: [-0.1, 0, 0] }   // 离骑兵最近的人转过身、举手挡
        : { shoulderL: [-0.2, 0, -0.15], shoulderR: [-0.2, 0, 0.15], elbowL: [-0.3, 0, 0], elbowR: [-0.3, 0, 0], head: [-0.1, 0, 0] }, { scale: 1.9 });
    if (woman) { k.skirt(p, cloth.white); k.bonnet(p, cloth.cream); } else k.cap(p, cloth.black);
  }

  // 义勇骑兵：骑马举刀，从右前方冲向人群
  const horse = k.horse('horse', 1.2, 1.2, -1.75, { coat: M.horseGrey, gallop: true, scale: 1.45 });
  const yeoman = k.rider('yeoman', { top: cloth.blue, bottom: cloth.white, skin: skins[0], hair: hairs[0], topStyle: 'jacket' }, horse,
    { shoulderR: [-2.9, 0, 0.3], elbowR: [-0.4, 0, 0], shoulderL: [-0.9, 0, -0.1], elbowL: [-0.9, 0, 0], torso: [0.15, 0, 0] }, 1.9);
  k.shako(yeoman, cloth.black, cloth.white);
  k.held(yeoman, 'R', 'sabre', k.sabre(yeoman.joints.elbowR, 0, -0.31, 0.03, [Math.PI, 0, 0]));
  k.touch('yeoman/foreArmL', 'horse/body', '左手握缰绳，贴着马脖子', 0.1);
}
