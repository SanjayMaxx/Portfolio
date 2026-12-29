// The road between islands is a real bridge: a plank deck with railings, standing
// on stone piers and arches that run down into the clouds.
import * as THREE from 'three';
import { cloudColors, cloudField, WIDE } from './clouds.js';

export function makeBridge(scene, { pointAt, from, to, overIsland }) {
  const STEP = 0.6;
  const runs = [];
  let run = null;
  for (let s = from; s <= to; s += STEP) {
    const p = pointAt(s);
    if (overIsland(p)) { run = null; continue; }
    if (!run) runs.push((run = []));
    const q = pointAt(s + 0.3);
    const o = pointAt(s - 0.3);
    run.push({ p, side: new THREE.Vector3(-(q.z - o.z), 0, q.x - o.x).normalize(), dir: q.clone().sub(o).normalize() });
  }

  const fadeStone = new THREE.ShaderMaterial({
    uniforms: { haze: cloudColors.haze },
    transparent: true,
    vertexShader: `varying vec3 vWorld; varying vec3 vNormal2;
      void main() {
        vec4 w = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          w = instanceMatrix * w;
        #endif
        w = modelMatrix * w;
        vWorld = w.xyz;
        vNormal2 = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform vec3 haze; varying vec3 vWorld; varying vec3 vNormal2;
      void main() {
        float light = 0.55 + 0.45 * max(dot(vNormal2, normalize(vec3(-0.45, 0.75, 0.45))), 0.0);
        float row = floor(vWorld.y * 2.2);
        float course = 0.74 + 0.26 * step(0.14, fract(vWorld.y * 2.2)) * step(0.06, fract((vWorld.x + vWorld.z) * 1.4 + row * 0.5));
        course *= 0.92 + 0.14 * fract(sin(row * 12.9 + floor((vWorld.x + vWorld.z) * 1.4 + row * 0.5) * 78.2) * 43758.5);
        vec3 c = vec3(0.29, 0.22, 0.24) * light * course;
        float deep = smoothstep(-1.0, -10.0, vWorld.y);
        gl_FragColor = vec4(mix(c, haze, deep * 0.9), 1.0 - smoothstep(-4.0, -7.5, vWorld.y));
        #include <colorspace_fragment>
      }`,
  });
  const wood = new THREE.MeshLambertMaterial({ color: 0x9a6b4c });
  const plank = new THREE.MeshLambertMaterial({ color: 0xc79b74 });

  const planks = [];
  const posts = [];
  const piers = [];
  const spans = [];
  const rails = [];
  runs.forEach((list) => {
    if (list.length < 2) return;
    list.forEach((at, i) => {
      planks.push(at);
      if (i % 2 === 0) posts.push(at);
    });
    for (let i = 3; i < list.length; i += 9) piers.push(list[i]);
    for (let i = 3; i + 9 < list.length; i += 9) spans.push([list[i], list[i + 9]]);
    for (const e of [-1.18, 1.18]) {
      rails.push(new THREE.CatmullRomCurve3(list.map(({ p, side }) => p.clone().addScaledVector(side, e).setY(0.52))));
    }
  });

  // every pier stands in its own tuft of cloud
  if (piers.length) {
    const feet = cloudField(piers.length, { order: -1, haze: 0 });
    piers.map((pier, i) => ({ pier, i })).sort((a, b) => a.pier.p.z - b.pier.p.z)
      .forEach(({ pier, i }, k) => feet.set(k, pier.p.x + (i % 3 - 1) * 0.5, -5.4, pier.p.z + 0.8, 6.5, 3.2, WIDE[i % 4], 0.95));
    feet.commit();
    scene.add(feet);
  }

  const dummy = new THREE.Object3D();
  const instanced = (geometry, material, items, place) => {
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    items.forEach((item, i) => {
      dummy.scale.set(1, 1, 1);
      place(item);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.computeBoundingSphere();
    if (material === fadeStone) mesh.renderOrder = -3; // behind the clouds at their feet
    scene.add(mesh);
    return mesh;
  };
  instanced(new THREE.BoxGeometry(2.4, 0.2, STEP * 0.9), plank, planks, ({ p, dir }) => {
    dummy.position.set(p.x, -0.075, p.z);
    dummy.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
  });
  instanced(new THREE.BoxGeometry(2.0, 0.26, STEP * 1.05), wood, planks, ({ p, dir }) => {
    dummy.position.set(p.x, -0.27, p.z);
    dummy.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
  });
  const postAt = posts.flatMap(({ p, side }) => [-1.18, 1.18].map((e) => p.clone().addScaledVector(side, e)));
  instanced(new THREE.BoxGeometry(0.1, 0.62, 0.1), wood, postAt, (p) => {
    dummy.position.set(p.x, 0.22, p.z);
    dummy.rotation.set(0, 0, 0);
  });
  rails.forEach((curve) => scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.ceil(curve.getLength() * 2), 0.055, 5), wood)));
  if (piers.length) {
    instanced(new THREE.CylinderGeometry(0.42, 0.62, 26, 8), fadeStone, piers, ({ p, dir }) => {
      dummy.position.set(p.x, -13.35, p.z);
      dummy.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
    });
    instanced(new THREE.BoxGeometry(1.7, 0.28, 0.95), fadeStone, piers, ({ p, dir }) => {
      dummy.position.set(p.x, -0.52, p.z);
      dummy.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
    });
  }
  if (spans.length) {
    // half rings, stretched to reach from one pier to the next
    const ring = new THREE.TorusGeometry(1, 0.09, 6, 24, Math.PI);
    ring.scale(1, 1, 6);
    instanced(ring, fadeStone, spans, ([a, b]) => {
      const length = a.p.distanceTo(b.p);
      dummy.position.copy(a.p).lerp(b.p, 0.5).setY(-2.9);
      dummy.rotation.set(0, Math.atan2(b.p.x - a.p.x, b.p.z - a.p.z) - Math.PI / 2, 0);
      dummy.scale.set(length / 2, 2.3, 1);
    });
  }
}
