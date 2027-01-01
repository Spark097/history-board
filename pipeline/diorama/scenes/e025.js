// 1830 年 7 月 巴黎七月革命：窄街上的石块街垒，顶上插蓝白红三色旗；
// 穿罩衫的工人站在街垒上挥刀，戴高帽的市民在前面端枪，一个少年。背景楼房压低、贴后边，主角放大居中。
// 姿势约定：左臂往外张 shoulderL 的 z 为负，右臂往外张 shoulderR 的 z 为正；x 为负是往前 / 往上抬。
// 朝向：yaw 0.66 正对镜头，2.24 朝画面右，-0.9 朝画面左。
export default function (k) {
  const { M, cloth, skins, hairs, box, cyl, rand } = k;
  k.base('cobble');
  k.building(-2.9, 0.3, 2.3, 2, -2.35, { d: 0.6 });
  k.building(0.5, 2.9, 2.0, 2, -2.5, { d: 0.5 });

  // 街垒：一道石块脊横在台面中间
  const RZ = -0.3;
  for (let x = -2.5; x <= 2.5; x += 0.18) {
    const h = 1.05 * (0.85 + 0.15 * Math.sin(x * 2.3)) * (1 - (x / 3.2) ** 2);
    for (let layer = 0; layer < 8; layer++) {
      const y = layer * 0.15; if (y > h) break;
      const hw = (1 - y / (h + 0.25)) * 0.6;
      for (let n = 0; n < 3; n++) box(0.24, 0.15, 0.2, rand() < 0.5 ? M.cobble : M.cobbleDark, x + (rand() - 0.5) * 0.1, 0.06 + y, RZ + (rand() * 2 - 1) * hw, 0.04, [rand() * 0.4, rand() * 1.2, rand() * 0.4]);
    }
  }
  const ridge = box(5.0, 0.9, 0.8, M.cobble, 0, 0.45, RZ, 0.02); ridge.visible = false; k.solid('barricade', ridge);   // 只参与检查
  const cart = box(1.3, 0.7, 0.12, M.wood, -1.75, 0.95, RZ - 0.2, 0.02, [0.2, 0, 0.12]); k.solid('cart', cart);
  const wheel = new k.THREE.Mesh(new k.THREE.TorusGeometry(0.34, 0.05, 8, 22), M.woodDark); wheel.position.set(-2.15, 1.2, RZ); wheel.rotation.set(-0.2, 0.2, 0); wheel.castShadow = true; k.scene.add(wheel);
  for (const [bx, bz] of [[1.85, RZ + 0.1], [2.3, RZ - 0.2]]) k.solid('barrel' + bx, cyl(0.24, 0.24, 0.58, M.barrel, bx, 0.95, bz));

  // 三色旗：街垒正中，高出楼房
  k.solid('flagpole', k.flag(0.7, 0.9, RZ, [cloth.blueDark, cloth.white, M.flagRed], { w: 1.9, h: 1.2, pole: 3.6 }));

  // 站在街垒顶上的工人：右手举刀，左手扶旗杆方向
  const worker = k.person('worker', { top: cloth.blue, bottom: cloth.brown, skin: skins[2], hair: hairs[2] }, -0.5, RZ + 0.05, 0.5,
    { shoulderR: [-2.75, 0, 0.3], elbowR: [-0.35, 0, 0], shoulderL: [-0.35, 0, -0.35], elbowL: [-0.35, 0, 0], hipL: [-0.4, 0, 0], kneeL: [0.4, 0, 0], hipR: [0.25, 0, 0], kneeR: [0.1, 0, 0], head: [-0.2, 0.2, 0] },
    { y: 0.98, scale: 2.4 });
  k.cap(worker, cloth.blueDark);
  k.held(worker, 'R', 'sabre', k.sabre(worker.joints.elbowR, 0, -0.31, 0.03, [Math.PI, 0, 0]));
  k.touch('worker/shinL', 'barricade', '脚踩在街垒石块上', 0.2); k.touch('worker/shinR', 'barricade', '脚踩在街垒石块上', 0.2);

  // 前面：戴高帽的市民端枪瞄准（朝右前方）
  const bourgeois = k.person('bourgeois', { top: cloth.black, bottom: cloth.grey, skin: skins[0], hair: hairs[1], topStyle: 'jacket' }, -1.35, 1.2, 0.15,
    { shoulderL: [-1.4, 0, 0.32], elbowL: [-0.2, 0, 0], shoulderR: [-0.75, 0, 0.1], elbowR: [-1.5, 0, 0], hipL: [-0.3, 0, 0], kneeL: [0.35, 0, 0], hipR: [0.2, 0, 0], kneeR: [0.1, 0, 0], head: [0.1, 0, 0] },
    { scale: 2.3 });
  k.topHat(bourgeois);
  const gun = k.rifle(bourgeois.joints.torso, 0.1, 0.38, 0.3, [-0.06, -0.05, 0]);
  k.held(bourgeois, 'L', 'musket', gun, '左手托枪');
  k.touch('bourgeois/foreArmR', 'musket', '右手扣扳机', 0.12); k.touch('bourgeois/torso', 'musket', '枪托抵肩', 0.12); k.touch('bourgeois/upperArmR', 'musket', '枪托夹在右臂下', 0.08);

  // 少年：举起手臂呼喊
  const boy = k.person('boy', { top: cloth.rust, bottom: cloth.grey, skin: skins[1], hair: hairs[0] }, 1.15, 1.5, -0.1,
    { shoulderR: [-2.3, 0, 0.75], elbowR: [-0.3, 0, 0], shoulderL: [-0.3, 0, -0.3], elbowL: [-0.35, 0, 0], hipL: [-0.35, 0, 0], kneeL: [0.35, 0, 0], hipR: [0.25, 0, 0], head: [-0.15, 0, 0] },
    { scale: 1.8 });
  k.cap(boy, cloth.black);
}
