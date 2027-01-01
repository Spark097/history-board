// 事件立体棋子的共用部件：底座（土层剖面）、相机、光照、调色板、人物和道具、穿模检查。
// 每个场景（scenes/<事件 id>.js）只写"台面上放什么"，其余全部在这里统一，保证所有棋子画风、视角、底座、光照一致。
// 人物骨架、描边卡通渲染来自 diorama 技能（MIT，见 LICENSE-diorama）；穿模检查用技能的 action-clearance。
import * as THREE from 'three';
import { createStrokedToon } from './toon.js';
import { buildPerson, setPose, RIG } from './people.js';
import { roundedBoxGeometry, mulberry32 } from './core/geometry.js';
import { createActionClearance } from './core/action-clearance.mjs';

export const SIZE = 1200;          // 画布边长（像素）；所有棋子同一画布、同一相机，底座在图里一样大
export const BASE = 6;             // 台面边长（世界单位）
export const TOP = 0;              // 台面高度（人物脚底）
const AZ = 38, EL = 30, VIEW = 5.3, LOOK_Y = 2.0;   // 等距相机：方位 38°、仰角 30°、正交

export { THREE };

export function createKit(seed = 1) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE);
  document.body.appendChild(renderer.domElement);
  const look = createStrokedToon(renderer, { dpr: 1, thickness: 0.0034 });
  const T = (c, o) => look.toon(c, o);
  const scene = new THREE.Scene();
  const rand = mulberry32(seed);

  // ---------- 调色板（所有棋子共用；红色 #c0392b 只给街垒上的旗子） ----------
  const M = {
    soilTop: T(0x8a6a4a), soilMid: T(0x9c7a52), soilDeep: T(0x7b5c3e), rock: T(0x8c8578),
    cobble: T(0xb9ad97), cobbleDark: T(0x9d917c), street: T(0xcdbf9f),
    grass: T(0x8fa66a), grassDark: T(0x7a9158), dirt: T(0xb59a72),
    parquet: T(0xc08a55), parquetDark: T(0xa8743f), plank: T(0xb7875a),
    stone: T(0xeadbbd), stoneShade: T(0xd8c6a2), greyStone: T(0xa9a398), greyStoneDark: T(0x8e887d),
    brick: T(0xa5583f), brickDark: T(0x8a4733), roof: T(0x6f7783), roofDark: T(0x59606b),
    window: T(0x3f5266), shutter: T(0x5d7a5a), iron: T(0x2d2b28), wood: T(0x8b5e3c), woodDark: T(0x6b4529),
    barrel: T(0x9a6a40), hoop: T(0x4a4540), flagRed: T(0xc0392b, { side: THREE.DoubleSide }), flagPole: T(0x5a3f2a),
    gold: T(0xd4a945), mirror: T(0xb9cdd6), mirrorDark: T(0x9fb6c1), wall: T(0xe9dcc3), paper: T(0xf3ead6),
    smoke: T(0xdcd7cd), glass: T(0xcfe0e6), bronze: T(0x6e5a3a),
    horse: T(0x7a4e2d), horseDark: T(0x4d3220), horseGrey: T(0xb8b2a8),
  };
  const cloth = {
    blue: T(0x4f6f9a), blueDark: T(0x3c5578), navy: T(0x2e3c5a), brown: T(0x7a5a3e), grey: T(0x6d6a66),
    black: T(0x2f2d2b), cream: T(0xe8dcc4), white: T(0xf1ece2), green: T(0x56684a), olive: T(0x7b7a4a),
    rust: T(0x9c5a3c), ochre: T(0xb88a3e), plum: T(0x6a4a5a), tan: T(0xb49a74),
  };
  const skins = [T(0xe9c19c), T(0xd9a77f), T(0xc99468)];
  const hairs = [T(0x3b2a1e), T(0x5a3e28), T(0x2a2420), T(0xcfc8bc), T(0x9a9288)];   // 最后两个：白发、灰发
  const baseMats = { cloth, skin: skins[0], skinTones: skins, hair: hairs, leather: T(0x4a3426), eye: T(0x1e1b18), bone: T(0xf0e6d2), paper: T(0xf0e6d2), steelDark: T(0x3a3a3a) };

  const add = (m, cast = true) => { m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m; };
  function box(w, h, d, mat, x, y, z, r = 0.02, rot = null, parent = scene) {
    const m = new THREE.Mesh(roundedBoxGeometry(w, h, d, Math.min(r, Math.min(w, h, d) * 0.45), 2), mat);
    m.position.set(x, y, z); if (rot) m.rotation.set(...rot);
    m.castShadow = true; m.receiveShadow = true; parent.add(m); m.userData.size = [w, h, d]; return m;
  }
  function cyl(rt, rb, h, mat, x, y, z, rot = null, seg = 18, parent = scene) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z); if (rot) m.rotation.set(...rot);
    m.castShadow = true; m.receiveShadow = true; parent.add(m); m.userData.size = [Math.max(rt, rb) * 2, h, Math.max(rt, rb) * 2]; return m;
  }
  function sphere(r, mat, x, y, z, scale = [1, 1, 1], parent = scene) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), mat);
    m.position.set(x, y, z); m.scale.set(...scale); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }

  // ---------- 底座：四层土 + 石块剖面，所有棋子完全一样（固定种子） ----------
  function base(surface = 'cobble') {
    const S = BASE, r0 = mulberry32(7);
    box(S, 0.28, S, M.soilDeep, 0, -1.02, 0, 0.03);
    box(S, 0.34, S, M.soilMid, 0, -0.71, 0, 0.02);
    box(S, 0.22, S, M.soilTop, 0, -0.43, 0, 0.02);
    box(S, 0.16, S, M.rock, 0, -0.25, 0, 0.02);
    for (let i = 0; i < 26; i++) {
      const side = r0() < 0.5, s = 0.08 + r0() * 0.12;
      if (side) box(s * 1.4, s, 0.06, M.rock, -S / 2 + 0.3 + r0() * (S - 0.6), -1.1 + r0() * 0.75, S / 2 + 0.01, 0.03);
      else box(0.06, s, s * 1.4, M.rock, S / 2 + 0.01, -1.1 + r0() * 0.75, -S / 2 + 0.3 + r0() * (S - 0.6), 0.03);
    }
    // 台面：只有这一层随事件换（石板路 / 草地 / 泥地 / 木地板），厚度一样
    const top = { cobble: M.street, grass: M.grassDark, dirt: M.dirt, parquet: M.parquetDark }[surface] || M.street;
    box(S, 0.12, S, top, 0, -0.11, 0, 0.02);
    const tile = (w, d, a, b, step) => { for (let x = -S / 2 + 0.2; x < S / 2 - 0.1; x += step[0]) for (let z = -S / 2 + 0.17; z < S / 2 - 0.1; z += step[1]) { if (r0() < 0.08) continue; box(w, 0.05, d, r0() < 0.5 ? a : b, x + (r0() - 0.5) * 0.05, -0.03, z + (r0() - 0.5) * 0.05, 0.03); } };
    if (surface === 'cobble') tile(0.28, 0.24, M.cobble, M.cobbleDark, [0.34, 0.3]);
    if (surface === 'grass') tile(0.5, 0.42, M.grass, M.grassDark, [0.55, 0.47]);
    if (surface === 'dirt') tile(0.45, 0.4, M.dirt, M.grass, [0.6, 0.55]);
    if (surface === 'parquet') for (let x = -S / 2; x < S / 2 - 0.01; x += 0.5) for (let z = -S / 2; z < S / 2 - 0.01; z += 0.5) box(0.49, 0.05, 0.49, ((x + z) * 2 | 0) % 2 ? M.parquet : M.parquetDark, x + 0.25, -0.03, z + 0.25, 0.01);
  }

  // ---------- 穿模检查用的代理形状（diorama 技能 action-clearance） ----------
  const C = createActionClearance(THREE);
  const parts = [], contacts = [], feet = [];
  const wp = o => o.getWorldPosition(new THREE.Vector3());
  // 把一个网格（box/cyl 做的）登记成障碍物：按它的尺寸和世界姿态做 OBB
  // 物体在自己坐标系里的包围盒（含子网格；旗杆、刀、枪这种几何偏在一边的也算对）
  function localBox(obj) {
    obj.updateWorldMatrix(true, true); const inv = obj.matrixWorld.clone().invert(), b = new THREE.Box3();
    obj.traverse(m => { if (!m.geometry) return; m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld))); });
    return b;
  }
  function solid(id, obj, pad = 1) {
    let lb = null;
    parts.push({ id, owner: id.split('/')[0], prop: true, getShape: () => {
      if (!lb) lb = localBox(obj);
      obj.updateWorldMatrix(true, false); const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); obj.matrixWorld.decompose(p, q, s);
      const c = obj.localToWorld(lb.getCenter(new THREE.Vector3())), h = lb.getSize(new THREE.Vector3()).multiply(s).multiplyScalar(pad / 2);
      return C.obb(c, [Math.max(h.x, 0.01), Math.max(h.y, 0.01), Math.max(h.z, 0.01)], q); } });
    return obj;
  }
  const touch = (a, b, reason, maxPenetration = 0.06) => contacts.push({ a, b, start: 0, end: 0, maxPenetration, reason });

  // ---------- 人物 ----------
  const people = [];
  // opts 同 buildPerson；另有 support（脚底站的高度，默认台面）、airborne（脚不着地，如骑马、坐着）
  function person(id, opts, x, z, yaw, pose, { y = TOP, scale = 1.6, airborne = false } = {}) {
    const p = buildPerson(baseMats, { sleeve: 'long', scale: [scale, scale, scale], ...opts });
    p.group.position.set(x, y, z); p.group.rotation.y = yaw; setPose(p, pose); scene.add(p.group);
    p.id = id; p.s = scale; people.push(p);
    const J = p.joints, s = scale;
    const end = (j, len) => () => j.localToWorld(new THREE.Vector3(0, -len, 0));
    const seg = (name, a, b, r) => parts.push({ id: `${id}/${name}`, owner: id, getShape: () => C.capsule(a(), b(), r * s) });
    seg('torso', () => J.pelvis.localToWorld(new THREE.Vector3(0, 0.08, 0)), () => J.torso.localToWorld(new THREE.Vector3(0, 0.36, 0)), 0.15);
    parts.push({ id: `${id}/head`, owner: id, getShape: () => C.sphere(J.head.localToWorld(new THREE.Vector3(0, 0.1, 0)), 0.11 * s) });
    for (const S of ['L', 'R']) {
      seg('upperArm' + S, () => wp(J['shoulder' + S]), () => wp(J['elbow' + S]), 0.05);
      seg('foreArm' + S, () => wp(J['elbow' + S]), end(J['elbow' + S], RIG.foreArm + 0.06), 0.042);
      seg('thigh' + S, () => wp(J['hip' + S]), () => wp(J['knee' + S]), 0.07);
      seg('shin' + S, () => wp(J['knee' + S]), () => wp(J['ankle' + S]), 0.055);
      // 骨架上相邻的两节本来就接在一起
      touch(`${id}/upperArm${S}`, `${id}/torso`, '肩关节', 0.2 * s);
      touch(`${id}/foreArm${S}`, `${id}/upperArm${S}`, '肘关节', 0.2 * s);
      touch(`${id}/thigh${S}`, `${id}/torso`, '髋关节', 0.25 * s);
      touch(`${id}/shin${S}`, `${id}/thigh${S}`, '膝关节', 0.2 * s);
      touch(`${id}/foreArm${S}`, `${id}/torso`, '垂手贴着身侧（不能穿过身体）', 0.03 * s);
    }
    touch(`${id}/thighL`, `${id}/thighR`, '两腿根部相邻', 0.12 * s);
    touch(`${id}/head`, `${id}/torso`, '颈', 0.2 * s);
    if (!airborne) feet.push({ id, p, y });
    return p;
  }
  // 手里拿的东西：登记成道具并声明"手 ↔ 道具"接触
  function held(p, side, propId, mesh, reason = '手握', depth = 0.12) { solid(propId, mesh); touch(`${p.id}/foreArm${side}`, propId, reason, depth * p.s); return mesh; }
  // 手在世界里的位置（道具不挂在骨骼上、而是立在手边时用）
  function handPos(p, side) { scene.updateMatrixWorld(true); return p.joints['elbow' + side].localToWorld(new THREE.Vector3(0, -RIG.foreArm, 0)); }
  // 站在台子 / 台阶 / 石堆上：脚踩着它
  function standsOn(p, propId) { for (const S of ['L', 'R']) touch(`${p.id}/shin${S}`, propId, '脚踩在上面', 0.08 * p.s); }

  // ---------- 帽子、衣着 ----------
  function hatGroup(p, y = 0.2) { const g = new THREE.Group(); g.position.set(0, y, -0.005); p.joints.head.add(g); return g; }
  function topHat(p, mat = cloth.black) { const g = hatGroup(p); cyl(0.17, 0.17, 0.02, mat, 0, 0, 0, null, 20, g); cyl(0.115, 0.108, 0.26, mat, 0, 0.14, 0, null, 20, g); return g; }
  function cap(p, mat = cloth.brown) { const g = hatGroup(p); const t = cyl(0.135, 0.118, 0.07, mat, 0, 0, 0, null, 20, g); t.scale.set(1, 1, 1.08); const v = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.015, 16, 1, false, -Math.PI / 2, Math.PI), mat); v.position.set(0, -0.03, 0.09); g.add(v); return g; }
  function tricorn(p, mat = cloth.black) {   // 三角帽：低冠 + 三片上翻的帽檐
    const g = hatGroup(p, 0.19); cyl(0.11, 0.115, 0.1, mat, 0, 0.04, 0, null, 18, g);
    for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3 + Math.PI; const f = box(0.26, 0.09, 0.025, mat, Math.sin(a) * 0.12, 0.03, Math.cos(a) * 0.12, 0.01, null, g); f.rotation.set(0, a, 0); f.rotateX(-0.55); }
    return g;
  }
  function pickelhaube(p, mat = cloth.black, trim = M.gold) {   // 尖顶盔
    const g = hatGroup(p, 0.17); sphere(0.125, mat, 0, 0.02, 0, [1, 0.9, 1.08], g); box(0.2, 0.015, 0.08, mat, 0, -0.04, 0.11, 0.005, null, g);
    cyl(0.028, 0.035, 0.03, trim, 0, 0.13, 0, null, 10, g); cyl(0.0, 0.026, 0.13, trim, 0, 0.21, 0, null, 10, g); sphere(0.03, trim, 0, 0.03, 0.12, [1, 1.2, 0.4], g); return g;
  }
  function shako(p, mat = cloth.black, plume = cloth.white) {   // 筒帽（骑兵）
    const g = hatGroup(p, 0.19); cyl(0.125, 0.11, 0.24, mat, 0, 0.1, 0, null, 18, g); box(0.2, 0.015, 0.08, mat, 0, -0.015, 0.11, 0.005, null, g); sphere(0.04, plume, 0, 0.26, 0.05, [0.8, 1.6, 0.8], g); return g;
  }
  function bonnet(p, mat = cloth.cream) { const g = hatGroup(p, 0.13); const b = sphere(0.135, mat, 0, 0.02, -0.03, [1.05, 1.0, 1.0], g); const brim = cyl(0.15, 0.15, 0.02, mat, 0, 0.03, 0.06, [1.25, 0, 0], 18, g); return g; }
  function skirt(p, mat = cloth.white, len = 0.78) {   // 长裙：挂在骨盆上的锥筒，盖住腿
    const pts = [[0.33, -len], [0.27, -0.45], [0.2, -0.1], [0.17, 0.05]].map(([r, h]) => new THREE.Vector2(r, h));   // 从下往上排，法线朝外
    const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), mat); m.scale.set(1, 1, 0.85); m.castShadow = true; p.joints.pelvis.add(m); return m;
  }
  function whiskers(p, mat, { beard = false, moustache = false } = {}) {   // 络腮鬓角 / 胡子
    const h = p.joints.head;
    for (const s of [-1, 1]) box(0.03, 0.09, 0.05, mat, s * 0.092, 0.07, 0.04, 0.012, null, h);
    if (moustache) box(0.08, 0.018, 0.02, mat, 0, 0.06, 0.1, 0.008, null, h);
    if (beard) sphere(0.07, mat, 0, 0.02, 0.06, [1, 0.8, 0.7], h);
  }

  // ---------- 道具 ----------
  function rifle(parent, x, y, z, rot) {
    const g = new THREE.Group(); box(0.06, 0.1, 0.35, M.woodDark, 0, 0, 0, 0.02, null, g);
    const b = cyl(0.018, 0.018, 0.95, M.iron, 0, 0, 0.6, [Math.PI / 2, 0, 0], 8, g);
    g.position.set(x, y, z); g.rotation.set(...rot); parent.add(g); g.userData.size = [0.06, 0.1, 1.2]; return g;
  }
  function pike(parent, x, y, z, rot, len = 2.2) {   // 长矛
    const g = new THREE.Group(); cyl(0.02, 0.02, len, M.wood, 0, 0, 0, null, 6, g); cyl(0, 0.04, 0.2, M.iron, 0, len / 2 + 0.1, 0, null, 8, g);
    g.position.set(x, y, z); g.rotation.set(...rot); parent.add(g); g.userData.size = [0.05, len, 0.05]; return g;
  }
  function sabre(parent, x, y, z, rot) {
    const g = new THREE.Group(); box(0.02, 0.75, 0.05, M.greyStone, 0, 0.42, 0, 0.005, null, g); box(0.1, 0.02, 0.04, M.gold, 0, 0.04, 0, 0.005, null, g); box(0.025, 0.1, 0.03, M.woodDark, 0, -0.03, 0, 0.005, null, g);
    g.position.set(x, y, z); g.rotation.set(...rot); parent.add(g); g.userData.size = [0.05, 0.8, 0.05]; return g;
  }
  // 旗：stripes 是竖条颜色（从旗杆往外），一个颜色就是单色旗
  function flag(x, y, z, stripes, { w = 1.6, h = 1.05, pole = 3.8, yaw = 0 } = {}) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; scene.add(g);
    const p = cyl(0.045, 0.05, pole, M.flagPole, 0, y + pole / 2, 0, null, 12, g);
    stripes.forEach((mat, i) => {
      const sw = w / stripes.length, geo = new THREE.PlaneGeometry(sw, h, 4, 3), pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) { const xx = pos.getX(k) + sw * (i + 0.5); pos.setZ(k, Math.sin(xx * 3.0) * 0.14 * (xx / w)); }
      geo.computeVertexNormals(); const f = new THREE.Mesh(geo, mat.side === THREE.DoubleSide ? mat : T(mat.color.getHex(), { side: THREE.DoubleSide }));
      f.position.set(0.05 + sw * (i + 0.5), y + pole - h / 2 - 0.05, 0); f.castShadow = true; g.add(f);
    });
    p.userData.size = [0.1, pole, 0.1]; return p;
  }
  function cannon(x, z, yaw = 0) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; scene.add(g);
    const carriage = box(0.5, 0.25, 1.0, M.woodDark, 0, 0.42, -0.1, 0.02, [0.12, 0, 0], g);
    cyl(0.1, 0.14, 1.3, M.bronze, 0, 0.65, 0.2, [Math.PI / 2 - 0.12, 0, 0], 16, g);
    for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 20), M.woodDark); w.position.set(s * 0.32, 0.33, 0); w.rotation.y = Math.PI / 2; w.castShadow = true; g.add(w); }
    carriage.userData.size = [0.8, 0.7, 1.4]; return carriage;
  }
  // 马（几何体拼的）：朝 +z；返回 { group, saddleY }，骑手坐在 saddle 上
  function horse(id, x, z, yaw, { coat = M.horse, gallop = true, scale = 1.25 } = {}) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; g.scale.setScalar(scale); scene.add(g);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.9, 6, 14), coat); body.rotation.x = Math.PI / 2; body.position.set(0, 1.15, 0); body.castShadow = true; g.add(body);
    const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.5, 6, 12), coat); neck.position.set(0, 1.55, 0.62); neck.rotation.x = 0.7; neck.castShadow = true; g.add(neck);
    box(0.2, 0.22, 0.5, coat, 0, 1.78, 0.92, 0.06, [0.5, 0, 0], g);
    box(0.08, 0.22, 0.5, M.horseDark, 0, 1.72, 0.58, 0.03, [0.7, 0, 0], g);   // 鬃毛
    for (const s of [-1, 1]) box(0.04, 0.12, 0.04, coat, s * 0.07, 1.98, 0.8, 0.01, [0.2, 0, 0], g);   // 耳朵
    const leg = (lx, lz, a, b) => { const up = new THREE.Group(); up.position.set(lx, 1.0, lz); up.rotation.x = a; g.add(up); const t = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.38, 4, 8), coat); t.position.y = -0.25; t.castShadow = true; up.add(t); const lo = new THREE.Group(); lo.position.y = -0.48; lo.rotation.x = b; up.add(lo); const s2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.36, 4, 8), coat); s2.position.y = -0.22; s2.castShadow = true; lo.add(s2); box(0.12, 0.08, 0.14, M.horseDark, 0, -0.46, 0.02, 0.02, null, lo); };
    if (gallop) { leg(0.16, 0.5, -0.7, 0.9); leg(-0.16, 0.45, -0.3, 0.5); leg(0.16, -0.5, 0.5, -0.2); leg(-0.16, -0.5, 0.25, -0.1); }
    else { leg(0.16, 0.5, 0, 0); leg(-0.16, 0.5, 0, 0); leg(0.16, -0.5, 0, 0); leg(-0.16, -0.5, 0, 0); }
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.5, 4, 8), M.horseDark); tail.position.set(0, 1.1, -0.78); tail.rotation.x = -0.6; tail.castShadow = true; g.add(tail);
    box(0.5, 0.06, 0.55, M.leather || cloth.brown, 0, 1.44, 0, 0.02, null, g);   // 鞍
    body.userData.size = [0.56, 1.46, 0.56];
    parts.push({ id: `${id}/body`, owner: id, getShape: () => { body.updateWorldMatrix(true, false); const a = body.localToWorld(new THREE.Vector3(0, 0.45, 0)), b = body.localToWorld(new THREE.Vector3(0, -0.45, 0)); return C.capsule(a, b, 0.28 * scale); } });
    return { id, group: g, saddle: () => g.localToWorld(new THREE.Vector3(0, 1.47, 0)), scale };
  }
  // 骑手：腿分开跨在马上
  const RIDE = { hipL: [-1.25, 0, -0.38], hipR: [-1.25, 0, 0.38], kneeL: [1.45, 0, 0], kneeR: [1.45, 0, 0] };
  function rider(id, opts, h, pose, scale = 1.5) {
    const s = h.saddle(), p = person(id, opts, 0, 0, 0, { ...RIDE, ...pose }, { scale, airborne: true });
    scene.remove(p.group); h.group.add(p.group); p.group.scale.setScalar(scale / h.scale);
    p.group.position.set(0, 1.47 - RIG.hipY * scale / h.scale + 0.02, -0.05);
    for (const S of ['L', 'R']) { touch(`${id}/thigh${S}`, h.id + '/body', '骑在马背上（大腿夹住马身）', 0.14 * scale); touch(`${id}/shin${S}`, h.id + '/body', '小腿贴着马肚子', 0.1 * scale); }
    touch(`${id}/torso`, h.id + '/body', '坐在鞍上', 0.12 * scale);
    return p;
  }
  // 楼房（缩小的背景）：x0..x1 宽，height 高，zFront 是正面所在的 z
  function building(x0, x1, height, floors, zFront, { d = 1.0, mat = M.stone, roof = true } = {}) {
    const w = x1 - x0, cx = (x0 + x1) / 2, cz = zFront - d / 2;
    const b = box(w, height, d, mat, cx, height / 2, cz, 0.04);
    box(w + 0.08, 0.1, d + 0.1, M.stoneShade, cx, height, cz, 0.03);
    if (roof) { const sh = new THREE.Shape(); sh.moveTo(-d / 2 - 0.04, 0); sh.lineTo(d / 2 + 0.04, 0); sh.lineTo(d * 0.15, 0.7); sh.lineTo(-d * 0.15, 0.7); sh.closePath(); const r = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: w + 0.08, bevelEnabled: false }), M.roof); r.rotation.y = Math.PI / 2; r.position.set(x0 - 0.04, height + 0.05, cz); add(r); }
    const cols = Math.max(2, Math.round(w / 0.9)), fh = (height - 0.9) / floors;
    for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) { const x = x0 + (c + 0.5) * (w / cols), y = 1.0 + fh * f + fh * 0.45; box(0.32, fh * 0.55, 0.05, M.window, x, y, zFront + 0.02, 0.02); }
    return b;
  }
  function smoke(x, y, z, n = 4, r = 0.35) { for (let i = 0; i < n; i++) sphere(r * (1 + i * 0.35), M.smoke, x + i * 0.15, y + i * 0.45, z - i * 0.1, [1, 0.85, 1]); }

  // ---------- 光照、相机（所有棋子一样） ----------
  function lights() {
    scene.add(new THREE.HemisphereLight(0xfff6e6, 0x8d8474, 1.6));
    const sun = new THREE.DirectionalLight(0xfff3dc, 2.6); sun.position.set(-8, 14, 10); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 }); sun.shadow.bias = -0.0004; scene.add(sun);
    const fill = new THREE.DirectionalLight(0xdfe9f2, 0.7); fill.position.set(10, 6, -6); scene.add(fill);
  }
  function camera() {
    const az = THREE.MathUtils.degToRad(AZ), el = THREE.MathUtils.degToRad(EL), d = 60;
    const cam = new THREE.OrthographicCamera(-VIEW, VIEW, VIEW, -VIEW, 0.1, 200);
    cam.position.set(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d + LOOK_Y, Math.cos(az) * Math.cos(el) * d);
    cam.lookAt(0, LOOK_Y, 0); cam.updateProjectionMatrix(); return cam;
  }

  // ---------- 检查 + 渲染 ----------
  function audit() {
    scene.updateMatrixWorld(true);
    const ids = parts.map(p => p.id);
    const r = C.auditPose({ parts, requiredIds: ids, clearance: 0, contacts });
    const isProp = id => parts.find(p => p.id === id)?.prop;
    const bad = r.collisions.filter(c => !(isProp(c.a) && isProp(c.b))).map(c => ({ a: c.a, b: c.b, depth: +(c.penetration ?? -c.separation).toFixed(3), method: c.method }));
    // 脚底：站着的人，脚底离支撑面不超过 0.06、不陷进去超过 0.04
    const footBad = [];
    for (const f of feet) for (const S of ['L', 'R']) { const y = f.p.joints['ankle' + S].localToWorld(new THREE.Vector3(0, -0.027, 0.045)).y; if (y > f.y + 0.08 * f.p.s || y < f.y - 0.05 * f.p.s) footBad.push({ id: f.id, side: S, gap: +(y - f.y).toFixed(3) }); }
    return { parts: ids.length, collisions: bad, feet: footBad, clear: !bad.length && !footBad.length };
  }
  function render() { lights(); const cam = camera(); const qa = audit(); look.render(scene, cam); window.__qa = qa; document.title = 'done'; return qa; }

  return { THREE, scene, M, cloth, skins, hairs, T, rand, box, cyl, sphere, base, person, held, solid, touch, topHat, cap, tricorn, pickelhaube, shako, bonnet, skirt, whiskers, rifle, pike, sabre, flag, cannon, horse, rider, building, smoke, render, RIG, handPos, standsOn };
}
