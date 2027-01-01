import * as THREE from 'three';
import { createStrokedToon } from './toon.js';
import { buildPerson, setPose } from './people.js';
import { roundedBoxGeometry, mulberry32 } from './core/geometry.js';

const W = 1400, H = 1150;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
document.body.appendChild(renderer.domElement);
const look = createStrokedToon(renderer, { dpr: 1, thickness: 0.0034 });
const T = (c, o) => look.toon(c, o);

const scene = new THREE.Scene();
const rand = mulberry32(1848);

const M = {
  soilTop: T(0x8a6a4a), soilMid: T(0x9c7a52), soilDeep: T(0x7b5c3e), rock: T(0x8c8578),
  cobble: T(0xb9ad97), cobbleDark: T(0x9d917c), street: T(0xcdbf9f),
  stone: T(0xeadbbd), stoneShade: T(0xd8c6a2), roof: T(0x6f7783), roofDark: T(0x59606b),
  window: T(0x3f5266), shutter: T(0x5d7a5a), iron: T(0x2d2b28), wood: T(0x8b5e3c), woodDark: T(0x6b4529),
  barrel: T(0x9a6a40), hoop: T(0x4a4540), red: T(0xc0392b), flagPole: T(0x5a3f2a),
  awning: T(0xb9473a), awningLight: T(0xe9ddc6), lamp: T(0x3a3a38), glass: T(0xf3e3a8),
  smoke: T(0xd9d4ca),
};
const cloth = {
  blue: T(0x4f6f9a), blueDark: T(0x3c5578), brown: T(0x7a5a3e), grey: T(0x6d6a66),
  black: T(0x2f2d2b), cream: T(0xe8dcc4), redShirt: T(0xa8443a), green: T(0x56684a),
};
const skinMats = [T(0xe9c19c), T(0xd9a77f), T(0xc99468)];
const hairMats = [T(0x3b2a1e), T(0x5a3e28), T(0x2a2420)];
const baseMats = { cloth, skin: skinMats[0], skinTones: skinMats, hair: hairMats, leather: T(0x4a3426), eye: T(0x1e1b18), bone: T(0xf0e6d2), paper: T(0xf0e6d2), steelDark: T(0x3a3a3a) };

function box(w, h, d, mat, x, y, z, r = 0.02, rot = null) {
  const m = new THREE.Mesh(roundedBoxGeometry(w, h, d, Math.min(r, Math.min(w, h, d) * 0.45), 2), mat);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(...rot);
  m.castShadow = true; m.receiveShadow = true;
  scene.add(m);
  return m;
}
function cyl(rt, rb, h, mat, x, y, z, rot = null, seg = 18) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(...rot);
  m.castShadow = true; m.receiveShadow = true;
  scene.add(m);
  return m;
}

const SX = 12, SZ = 9;
box(SX, 0.28, SZ, M.soilDeep, 0, -1.02, 0, 0.03);
box(SX, 0.34, SZ, M.soilMid, 0, -0.71, 0, 0.02);
box(SX, 0.22, SZ, M.soilTop, 0, -0.43, 0, 0.02);
box(SX, 0.16, SZ, M.rock, 0, -0.25, 0, 0.02);
for (let i = 0; i < 46; i++) {
  const side = rand() < 0.5;
  const s = 0.08 + rand() * 0.12;
  if (side) box(s * 1.4, s, 0.06, M.rock, -SX / 2 + 0.3 + rand() * (SX - 0.6), -1.1 + rand() * 0.75, SZ / 2 + 0.01, 0.03);
  else box(0.06, s, s * 1.4, M.rock, SX / 2 + 0.01, -1.1 + rand() * 0.75, -SZ / 2 + 0.3 + rand() * (SZ - 0.6), 0.03);
}
box(SX, 0.12, SZ, M.street, 0, -0.11, 0, 0.02);
for (let x = -5.8; x < 5.8; x += 0.34) {
  for (let z = -4.3; z < 4.3; z += 0.3) {
    if (rand() < 0.08) continue;
    box(0.28, 0.05, 0.24, rand() < 0.5 ? M.cobble : M.cobbleDark, x + (rand() - 0.5) * 0.05, -0.03, z + (rand() - 0.5) * 0.05, 0.03);
  }
}

function building(x0, x1, height, floors, zFront) {
  const w = x1 - x0, cx = (x0 + x1) / 2, d = 1.3, cz = zFront - d / 2;
  box(w, height, d, M.stone, cx, height / 2, cz, 0.04);
  box(w + 0.1, 0.12, d + 0.12, M.stoneShade, cx, height, cz, 0.03);
  const shape = new THREE.Shape();
  shape.moveTo(-d / 2 - 0.05, 0); shape.lineTo(d / 2 + 0.05, 0); shape.lineTo(d * 0.18, 1.1); shape.lineTo(-d * 0.18, 1.1); shape.closePath();
  const rg = new THREE.ExtrudeGeometry(shape, { depth: w + 0.1, bevelEnabled: false });
  const roof = new THREE.Mesh(rg, M.roof);
  roof.rotation.y = Math.PI / 2;
  roof.position.set(x0 - 0.05, height + 0.06, cz);
  roof.castShadow = true; roof.receiveShadow = true;
  scene.add(roof);
  for (let c = 0; c < Math.max(2, Math.round(w / 1.4)); c++) {
    const x = x0 + (c + 0.5) * (w / Math.max(2, Math.round(w / 1.4)));
    box(0.42, 0.5, 0.35, M.stone, x, height + 0.45, zFront - 0.22, 0.02);
    box(0.5, 0.08, 0.42, M.roofDark, x, height + 0.73, zFront - 0.22, 0.02);
    box(0.24, 0.28, 0.05, M.window, x, height + 0.43, zFront - 0.04, 0.02);
  }
  box(0.35, 0.7, 0.3, M.stoneShade, x0 + 0.5, height + 1.2, cz, 0.02);
  box(0.35, 0.7, 0.3, M.stoneShade, x1 - 0.6, height + 1.2, cz, 0.02);
  const cols = Math.max(3, Math.round(w / 1.05));
  const fh = (height - 1.4) / floors;
  for (let f = 0; f < floors; f++) {
    const y = 1.5 + fh * f + fh * 0.5;
    for (let c = 0; c < cols; c++) {
      const x = x0 + (c + 0.5) * (w / cols);
      box(0.42, fh * 0.6, 0.06, M.window, x, y, zFront + 0.02, 0.02);
      box(0.13, fh * 0.6, 0.05, M.shutter, x - 0.3, y, zFront + 0.04, 0.02);
      box(0.13, fh * 0.6, 0.05, M.shutter, x + 0.3, y, zFront + 0.04, 0.02);
      if (f === 0) box(0.62, 0.05, 0.22, M.iron, x, y - fh * 0.32, zFront + 0.12, 0.01);
    }
    box(w, 0.06, 0.08, M.stoneShade, cx, 1.5 + fh * f, zFront + 0.03, 0.02);
  }
  for (let c = 0; c < cols; c++) {
    const x = x0 + (c + 0.5) * (w / cols);
    box(0.7, 1.05, 0.06, M.woodDark, x, 0.55, zFront + 0.02, 0.02);
  }
  for (let i = 0; i < 6; i++) {
    const a = T(i % 2 ? 0xb9473a : 0xe9ddc6);
    const sw = w / 6;
    box(sw, 0.05, 0.55, a, x0 + sw * (i + 0.5), 1.28, zFront + 0.3, 0.01, [0.35, 0, 0]);
  }
}
building(-5.9, -0.3, 6.2, 4, -2.9);
building(0.0, 5.9, 5.4, 3, -3.3);

function cobbleRidge(xa, xb, z, peak) {
  for (let x = xa; x <= xb; x += 0.22) {
    const h = peak * (0.75 + 0.25 * Math.sin(x * 1.7));
    for (let layer = 0; layer < 7; layer++) {
      const y = layer * 0.17;
      if (y > h) break;
      const halfW = (1 - y / (h + 0.2)) * 0.75;
      for (let k = 0; k < 4; k++) {
        const zz = z + (rand() * 2 - 1) * halfW;
        box(0.24, 0.15, 0.2, rand() < 0.5 ? M.cobble : M.cobbleDark, x + (rand() - 0.5) * 0.1, 0.06 + y, zz, 0.04, [rand() * 0.4, rand() * 1.2, rand() * 0.4]);
      }
    }
  }
}
cobbleRidge(-4.8, 4.6, 0.2, 1.6);

const cartX = -2.4, cartY = 0.75, cartZ = 0.35;
box(1.9, 0.9, 0.12, M.wood, cartX, cartY + 0.15, cartZ + 0.42, 0.02, [0.1, 0, 0]);
box(1.9, 0.12, 0.85, M.woodDark, cartX, cartY - 0.25, cartZ, 0.02);
for (const dx of [-0.75, 0.75]) {
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 24), M.woodDark);
  wheel.position.set(cartX + dx, cartY + 0.55, cartZ - 0.1);
  wheel.rotation.x = -0.3;
  wheel.castShadow = true;
  scene.add(wheel);
  for (let s = 0; s < 6; s++) {
    const sp = cyl(0.018, 0.018, 0.8, M.woodDark, cartX + dx, cartY + 0.55, cartZ - 0.1, [-0.3, 0, s * Math.PI / 6], 6);
    sp.rotation.order = 'XZY';
  }
}
box(0.08, 0.08, 1.8, M.wood, cartX + 0.5, 1.15, 0.9, 0.02, [0.5, 0.4, 0]);

for (const [bx, bz, lying] of [[2.6, 0.55, false], [3.2, -0.1, true], [1.9, 0.9, true]]) {
  const b = cyl(0.3, 0.3, 0.75, M.barrel, bx, lying ? 1.0 : 1.05, bz, lying ? [0, 0.6, Math.PI / 2] : null);
  for (const o of [-0.25, 0.25]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.025, 6, 20), M.hoop);
    hoop.position.copy(b.position);
    if (lying) { hoop.rotation.set(0, 0.6 + Math.PI / 2, 0); hoop.position.x += Math.cos(0.6) * o; hoop.position.z -= Math.sin(0.6) * o; }
    else { hoop.rotation.x = Math.PI / 2; hoop.position.y += o; }
    scene.add(hoop);
  }
}
box(0.5, 0.06, 0.5, M.wood, 0.9, 1.45, 0.3, 0.02, [0.5, 0.3, 0.2]);
for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) cyl(0.025, 0.025, 0.5, M.woodDark, 0.9 + dx, 1.25, 0.3 + dz, [0.5, 0.3, 0.2], 6);
box(2.2, 0.06, 0.25, M.wood, -0.6, 1.2, 0.5, 0.02, [0, 0.3, 0.35]);

const poleX = 0.2, poleZ = 0.15;
cyl(0.045, 0.05, 4.2, M.flagPole, poleX, 3.2, poleZ);
const flagGeo = new THREE.PlaneGeometry(1.9, 1.2, 12, 4);
const pos = flagGeo.attributes.position;
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i);
  pos.setZ(i, Math.sin((x + 0.95) * 3.0) * 0.16 * ((x + 0.95) / 1.9));
}
flagGeo.computeVertexNormals();
const flag = new THREE.Mesh(flagGeo, T(0xc0392b, { side: THREE.DoubleSide }));
flag.position.set(poleX + 0.98, 4.6, poleZ);
flag.castShadow = true;
scene.add(flag);

function addTopHat(p, mat) {
  const head = p.joints.head;
  const g = new THREE.Group();
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 20), mat);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.108, 0.24, 20), mat);
  crown.position.y = 0.13;
  g.add(brim, crown);
  g.position.set(0, 0.2, -0.005);
  head.add(g);
}
function addCap(p, mat) {
  const head = p.joints.head;
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.118, 0.07, 20), mat);
  top.scale.set(1, 1, 1.08);
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.015, 16, 1, false, -Math.PI / 2, Math.PI), mat);
  visor.position.set(0, -0.03, 0.09);
  g.add(top, visor);
  g.position.set(0, 0.2, 0);
  head.add(g);
}
function rifle(parent, x, y, z, rot) {
  const g = new THREE.Group();
  const stock = new THREE.Mesh(roundedBoxGeometry(0.06, 0.1, 0.35, 0.02, 2), M.woodDark);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.95, 8), M.iron);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 0.6;
  g.add(stock, barrel);
  g.position.set(x, y, z);
  g.rotation.set(...rot);
  parent.add(g);
  return g;
}
function person(opts, x, z, yaw, pose, y = 0) {
  const p = buildPerson(baseMats, { sleeve: 'long', scale: [1.35, 1.35, 1.35], ...opts });
  p.group.position.set(x, y, z);
  p.group.rotation.y = yaw;
  setPose(p, pose);
  scene.add(p.group);
  return p;
}

const flagBearer = person({ top: cloth.redShirt, bottom: cloth.brown, skin: skinMats[1], hair: hairMats[0] }, poleX - 0.45, 0.0, 0.5,
  { shoulderR: [-2.6, 0, -0.2], elbowR: [-0.3, 0, 0], shoulderL: [-0.5, 0, 0.3], hipL: [-0.5, 0, 0], kneeL: [0.6, 0, 0], hipR: [0.2, 0, 0], head: [-0.15, 0, 0] }, 1.55);
addCap(flagBearer, cloth.black);

const shooter = person({ top: cloth.blue, bottom: cloth.grey, skin: skinMats[0], hair: hairMats[1], topStyle: 'jacket' }, -1.0, -0.75, 0.15,
  { torso: [0.35, 0, 0], shoulderL: [-1.35, 0, 0.1], elbowL: [-0.5, 0, 0], shoulderR: [-1.2, 0, -0.2], elbowR: [-1.1, 0, 0], hipL: [-0.4, 0, 0], kneeL: [0.5, 0, 0], hipR: [0.3, 0, 0], kneeR: [0.4, 0, 0] });
addTopHat(shooter, cloth.black);
rifle(shooter.joints.torso, 0.05, 0.36, 0.2, [0.15, 0, 0]);

const thrower = person({ top: cloth.blue, bottom: cloth.brown, skin: skinMats[2], hair: hairMats[2] }, 1.5, -0.85, -0.1,
  { shoulderR: [-2.9, 0, -0.3], elbowR: [-0.6, 0, 0], shoulderL: [-0.7, 0, 0.4], hipL: [-0.6, 0, 0], kneeL: [0.4, 0, 0], hipR: [0.35, 0, 0], torso: [-0.15, 0, 0.1] });
addCap(thrower, cloth.blueDark);
const stone = new THREE.Mesh(roundedBoxGeometry(0.16, 0.11, 0.14, 0.03, 2), M.cobbleDark);
stone.position.set(0, -0.3, 0.02);
thrower.joints.wristR?.add(stone) ?? thrower.joints.elbowR.add(stone);

const carrier = person({ top: cloth.cream, bottom: cloth.blueDark, skin: skinMats[1], hair: hairMats[0] }, -3.7, -1.2, 1.2,
  { torso: [0.5, 0, 0], shoulderL: [-1.1, 0, 0.2], shoulderR: [-1.1, 0, -0.2], elbowL: [-0.4, 0, 0], elbowR: [-0.4, 0, 0], hipL: [-0.3, 0, 0], kneeL: [0.6, 0, 0], hipR: [0.4, 0, 0], kneeR: [0.2, 0, 0] });
addCap(carrier, cloth.brown);
const carried = new THREE.Mesh(roundedBoxGeometry(0.28, 0.17, 0.22, 0.04, 2), M.cobble);
carried.position.set(0, 0.2, 0.42);
carrier.joints.torso.add(carried);

const student = person({ top: cloth.black, bottom: cloth.grey, skin: skinMats[0], hair: hairMats[1], topStyle: 'jacket' }, 3.7, -0.9, -0.4,
  { shoulderR: [-0.9, 0, -0.5], elbowR: [-1.4, 0, 0], shoulderL: [-0.2, 0, 0.15], head: [0.1, 0.3, 0] });
addTopHat(student, cloth.black);

cyl(0.05, 0.07, 3.0, M.lamp, 5.2, 1.5, 2.6);
box(0.32, 0.42, 0.32, M.glass, 5.2, 3.15, 2.6, 0.03);
cyl(0.0, 0.24, 0.2, M.lamp, 5.2, 3.47, 2.6, null, 4);
for (let i = 0; i < 16; i++) box(0.24, 0.15, 0.2, rand() < 0.5 ? M.cobble : M.cobbleDark, -4 + rand() * 8, 0.05, 1.2 + rand() * 2.8, 0.04, [0, rand() * 3, 0]);

scene.add(new THREE.HemisphereLight(0xfff6e6, 0x8d8474, 1.6));
const sun = new THREE.DirectionalLight(0xfff3dc, 2.6);
sun.position.set(-8, 14, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
sun.shadow.bias = -0.0004;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xdfe9f2, 0.7);
fill.position.set(10, 6, -6);
scene.add(fill);

const az = THREE.MathUtils.degToRad(38), el = THREE.MathUtils.degToRad(30);
const view = 7.9;
const cam = new THREE.OrthographicCamera(-view * W / H, view * W / H, view, -view, 0.1, 200);
const dist = 60;
cam.position.set(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist);
cam.lookAt(0.2, 2.3, 0);
cam.position.y += 0;
cam.updateProjectionMatrix();

look.render(scene, cam);
document.title = 'done';
