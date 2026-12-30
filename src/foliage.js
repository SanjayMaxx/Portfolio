// Trees. Blender only records where each canopy sits; the leaves are built here
// once and repeated, with normals that point out from the middle of the canopy so
// a clump of flat leaves shades like one soft, painted mass.
import * as THREE from 'three';
import { painted } from './kit.js';

export const LEAF_COLORS = [0x7fae6b, 0x9cc276, 0x5f9474, 0xf4b8c6, 0xe8874f, 0xeda95c, 0x8fbc7d, 0xe59bb0];

let seed = 5;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function geometry(positions, normals, colors, sway) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 2));
  return g;
}

/** A unit canopy: a dark core wrapped in small pointed leaves. */
function canopy(leaves) {
  const P = [];
  const N = [];
  const C = [];
  const S = [];
  const put = (p, n, shade, sway) => {
    P.push(p.x, p.y, p.z);
    N.push(n.x, n.y, n.z);
    C.push(shade, shade, shade);
    S.push(sway, 0);
  };
  const core = new THREE.IcosahedronGeometry(0.8, 2);
  const at = core.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    const n = v.clone().normalize();
    put(v, n, 0.52 + 0.3 * Math.max(0, n.y), 0.3);
  }
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < leaves; i++) {
    // spread evenly over the sphere
    const y = 1 - (2 * (((i * 29) % leaves) + 0.5)) / leaves;
    const r = Math.sqrt(1 - y * y);
    const a = ((i * 29) % leaves) * 2.39996;
    const n = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const side = new THREE.Vector3().crossVectors(n, up).normalize().applyAxisAngle(n, rand() * 6.28);
    const tip = new THREE.Vector3().crossVectors(n, side);
    const c = n.clone().multiplyScalar(0.84 + rand() * 0.2);
    const size = 0.2 + rand() * 0.13;
    const shade = 0.68 + 0.42 * Math.max(0, n.y + 0.25) + rand() * 0.14;
    const a0 = c.clone().addScaledVector(tip, size * 1.5).addScaledVector(n, 0.12);
    const b0 = c.clone().addScaledVector(side, size * 0.75);
    const c0 = c.clone().addScaledVector(tip, -size * 0.6);
    const d0 = c.clone().addScaledVector(side, -size * 0.75);
    for (const p of [a0, b0, c0, a0, c0, d0]) put(p, n, shade, 0.55);
  }
  const made = geometry(P, N, C, S);
  made.userData.core = at.count; // vertices before the first leaf
  return made;
}

/** One skirt of a pine: a ragged cone, darker underneath. */
function tier() {
  const P = [];
  const N = [];
  const C = [];
  const S = [];
  const SIDES = 14;
  const point = (k, r, y) => {
    const a = (k / SIDES) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  };
  const top = new THREE.Vector3(0, 1, 0);
  const under = new THREE.Vector3(0, 0.12, 0);
  for (let k = 0; k < SIDES; k++) {
    const a = point(k, k % 2 ? 1 : 0.76, k % 2 ? -0.08 : 0.1);
    const b = point(k + 1, (k + 1) % 2 ? 1 : 0.76, (k + 1) % 2 ? -0.08 : 0.1);
    for (const [p, q, r, shade, normalUp] of [[top, b, a, 1.06, 0.7], [under, a, b, 0.6, -0.2]]) {
      for (const [i, v] of [p, q, r].entries()) {
        const n = new THREE.Vector3(v.x, i ? normalUp : 1, v.z).normalize();
        P.push(v.x, v.y, v.z);
        N.push(n.x, n.y, n.z);
        const s = i ? shade * (0.92 + 0.08 * (k % 2)) : shade * 1.12;
        C.push(s, s, s);
        S.push(i ? 0.2 : 0.35, 0);
      }
    }
  }
  return geometry(P, N, C, S);
}

let shapes = null;
let keep = Infinity;
const trim = () => {
  if (shapes && keep !== Infinity) shapes.canopy.setDrawRange(0, shapes.canopy.userData.core + keep * 6);
};
/** Draw only this many leaves on each tree, now and on trees planted later. */
export function thinLeaves(count) {
  keep = count;
  trim();
}

export function plant(group, meta, { light }) {
  shapes ??= { canopy: canopy(light ? 70 : 120), tier: tier() };
  trim();
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const add = (shape, rows, place) => {
    if (!rows?.length) return;
    const mesh = new THREE.InstancedMesh(shape, painted, rows.length);
    rows.forEach((row, i) => {
      place(row);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.set(LEAF_COLORS[row.at(-1)]));
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
  };
  add(shapes.canopy, meta.leaves, ([x, y, z, r]) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, x * 7 + z * 3, 0);
    dummy.scale.set(r, r * 0.92, r);
  });
  add(shapes.tier, meta.pines, ([x, y, z, r, h]) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, x * 5 + y * 9, 0);
    dummy.scale.set(r, h, r);
  });
}
