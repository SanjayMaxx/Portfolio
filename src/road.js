// The yellow road through every island, its lamps and checkpoint rings, and the
// bridges that carry it between islands.
import * as THREE from 'three';
import { glowPoints } from './decor.js';
import { makeBridge } from './bridge.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const LANE = 3.4; // matches blender/build_world.py
export const radiusOf = (i) => (i === 0 ? 8 : 5.5);

export function makeRoad(scene, { count, centre }) {
  const last = count - 1;
  // Island i is crossed left to right when even and right to left when odd, so the
  // road passes each island's side instead of cutting through the next one's props.
  const way = (i) => (i % 2 ? -1 : 1);
  const standX = (i) => (i === 0 ? -1.6 : i % 2 ? -3.0 : 3.0);
  const points = [];
  const stopAt = [];
  for (let i = 0; i < count; i++) {
    const c = centre(i);
    const edge = radiusOf(i) + 1.1;
    const d = way(i);
    const z = c.z + LANE;
    points.push(V(c.x - d * edge, 0, z));
    const inner = [-2.2, standX(i), 2.2].map((x) => V(c.x + x, 0, z)).sort((a, b) => d * (a.x - b.x));
    inner.forEach((p) => {
      if (Math.abs(p.x - c.x - standX(i)) < 0.001) stopAt.push(points.length);
      points.push(p);
    });
    points.push(V(c.x + d * edge, 0, z));
    if (i < last) {
      const next = centre(i + 1);
      const entry = next.x - way(i + 1) * (radiusOf(i + 1) + 1.1);
      points.push(V((c.x + d * edge + entry) / 2 + d * 1.8, 0, (z + next.z + LANE) / 2));
    }
  }
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const PER = 24;
  const samples = curve.getPoints((points.length - 1) * PER);
  const lengths = [0];
  for (let s = 1; s < samples.length; s++) lengths.push(lengths[s - 1] + samples[s].distanceTo(samples[s - 1]));
  const stops = stopAt.map((k) => lengths[k * PER]);
  const total = lengths[lengths.length - 1];
  const pointAt = (s, out = new THREE.Vector3()) => {
    const v = THREE.MathUtils.clamp(s, 0, total);
    let lo = 0;
    let hi = lengths.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (lengths[mid] < v) lo = mid;
      else hi = mid;
    }
    return out.lerpVectors(samples[lo], samples[hi], (v - lengths[lo]) / (lengths[hi] - lengths[lo] || 1));
  };

  // The road starts just behind the first stop and ends just past the last one.
  const from = stops[0] - 5;
  const to = stops[last] + 2.6;
  const tmp = new THREE.Vector3();
  const ribbon = (offset, width, y, color, dash = 0) => {
    const pos = [];
    const index = [];
    samples.forEach((p, s) => {
      const q = samples[Math.min(s + 1, samples.length - 1)];
      const o = samples[Math.max(s - 1, 0)];
      const side = tmp.set(-(q.z - o.z), 0, q.x - o.x).normalize();
      for (const e of [offset - width / 2, offset + width / 2]) pos.push(p.x + side.x * e, y, p.z + side.z * e);
      if (s < samples.length - 1 && lengths[s] >= from && lengths[s] <= to && (!dash || (lengths[s] % dash) < dash * 0.55)) {
        const a = s * 2;
        index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(index);
    scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })));
  };
  ribbon(0, 1.5, 0.045, 0xc99645); // edge
  ribbon(0, 1.22, 0.06, 0xf6cf63); // yellow road
  ribbon(0, 0.14, 0.075, 0xfff6da, 1.1); // centre dashes
  for (const end of [from, to]) {
    for (const [radius, y, color] of [[0.75, 0.047, 0xc99645], [0.61, 0.062, 0xf6cf63], [0.2, 0.077, 0xfff6da]]) {
      const cap = new THREE.Mesh(new THREE.CircleGeometry(radius, 28), new THREE.MeshBasicMaterial({ color }));
      cap.rotation.x = -Math.PI / 2;
      pointAt(end, cap.position).setY(y);
      scene.add(cap);
    }
  }

  const clear = (p, margin) => {
    for (let i = 0; i < count; i++) {
      const c = centre(i);
      if (Math.hypot((p.x - c.x) / 1.06, p.z - c.z) < radiusOf(i) + margin) return false;
    }
    return true;
  };
  makeBridge(scene, { pointAt, from, to, overIsland: (p) => !clear(p, 0.1) });

  const lamps = [];
  for (let at = from + 2, n = 0; at < to; at += 3.4) {
    const p = pointAt(at);
    if (!clear(p, 1.4)) continue;
    const q = pointAt(at + 0.3);
    const side = new THREE.Vector3(-(q.z - p.z), 0, q.x - p.x).normalize();
    lamps.push(p.clone().addScaledVector(side, n++ % 2 ? 0.98 : -0.98));
  }
  const rows = (geo, color, y) => {
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color }), lamps.length);
    const m = new THREE.Matrix4();
    lamps.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, y, p.z)));
    mesh.computeBoundingSphere();
    scene.add(mesh);
  };
  rows(new THREE.CylinderGeometry(0.05, 0.08, 0.9, 6), 0x47557a, 0.45);
  rows(new THREE.IcosahedronGeometry(0.15, 1), 0xffe7a8, 1.02);
  rows(new THREE.ConeGeometry(0.22, 0.16, 6), 0x47557a, 1.22);
  rows(new THREE.CylinderGeometry(0.2, 0.24, 0.12, 8), 0xc99645, 0.06);
  scene.add(glowPoints(lamps.map((p) => [p.x, 1.02, p.z, 1.5]), 0xffc267, 0.9));

  // A ring over the road before each stop turns green once he has passed it.
  const gates = stops.slice(1).map((stop) => {
    const at = stop - 7.5;
    const gate = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.075, 8, 40, Math.PI), new THREE.MeshBasicMaterial({ color: 0x8b93a8 }));
    const p = pointAt(at);
    const q = pointAt(at + 0.4);
    gate.position.copy(p).setY(0.05);
    gate.rotation.y = Math.atan2(q.x - p.x, q.z - p.z);
    gate.visible = clear(p, 1.2);
    scene.add(gate);
    return { gate, at, passed: false };
  });

  return { pointAt, stops, gates };
}
