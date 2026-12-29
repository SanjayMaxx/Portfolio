// The bugs that live on the islands: beetles walk, flies hover and swoop,
// caterpillars inch along. Each one dodges a little when the pointer comes close.
import * as THREE from 'three';
import { painted, smooth } from './kit.js';

export const KINDS = ['beetle', 'fly', 'caterpillar'];

function beetle(lib, body) {
  body.add(lib.mesh('bug__body'));
  const wings = ['bug__wingL', 'bug__wingR'].map((n) => {
    const wing = lib.mesh(n);
    body.add(wing);
    return wing;
  });
  const legs = [];
  for (const side of [1, -1]) {
    [0.3, 0.06, -0.2].forEach((z, k) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.19, 0.22, z);
      hip.add(new THREE.Mesh(lib.geometry('bug__leg'), painted));
      body.add(hip);
      legs.push({ hip, side, k, phase: (k + (side > 0 ? 0 : 1)) % 2 ? Math.PI : 0 });
    });
  }
  body.scale.setScalar(1.25);
  return (t, gait, busy, seed) => {
    legs.forEach(({ hip, side, k, phase }) => {
      const step = gait * 13 + phase;
      const base = side > 0 ? (1 - k) * -0.5 : Math.PI + (1 - k) * 0.5;
      // Lift (z) happens first in the leg's own frame, then swing (y).
      hip.rotation.set(0, base + Math.sin(step) * 0.38 * busy * side, Math.max(0, Math.cos(step)) * 0.3 * busy);
    });
    body.position.y = Math.abs(Math.sin(gait * 13)) * 0.025 * busy;
    const flick = (1 - busy) * Math.max(0, Math.sin(t * 9 + seed)) * 0.45;
    wings[0].rotation.set(-flick, 0, flick);
    wings[1].rotation.set(-flick, 0, -flick);
  };
}

function fly(lib, body) {
  body.add(lib.mesh('fly__body'));
  const wings = [1, -1].map((side) => {
    const hinge = new THREE.Group();
    hinge.position.set(side * 0.08, 0.48, -0.08);
    const wing = new THREE.Mesh(lib.geometry('fly__wing'),
      new THREE.MeshBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0.72, side: THREE.DoubleSide }));
    wing.scale.x = side;
    hinge.add(wing);
    body.add(hinge);
    return { hinge, side };
  });
  body.scale.setScalar(1.3);
  return (t, _gait, _busy, seed) => {
    wings.forEach(({ hinge, side }) => { hinge.rotation.z = side * (0.35 + Math.sin(t * 42 + seed) * 0.55); });
    body.position.y = 0.85 + Math.sin(t * 2.1 + seed) * 0.25 + Math.sin(t * 5.3) * 0.05;
    body.rotation.x = Math.sin(t * 1.7 + seed) * 0.15;
  };
}

function caterpillar(lib, body) {
  const head = lib.mesh('crawl__head');
  head.position.z = 0.34;
  body.add(head);
  const rings = [0, 1, 2, 3].map((i) => {
    const ring = lib.mesh('crawl__seg');
    ring.scale.setScalar(1 - i * 0.09);
    body.add(ring);
    return ring;
  });
  body.scale.setScalar(1.3);
  return (t, gait) => {
    rings.forEach((ring, i) => {
      const wave = Math.max(0, Math.sin(gait * 9 - i * 1.1));
      ring.position.set(Math.sin(gait * 4 - i * 0.9) * 0.04, wave * 0.09, 0.12 - i * 0.21 + wave * 0.04);
    });
    head.position.y = Math.max(0, Math.sin(gait * 9 + 1.1)) * 0.04;
    head.rotation.z = Math.sin(t * 2.2) * 0.12;
  };
}

const BUILD = { beetle, fly, caterpillar };
const PACE = { beetle: 0.75, fly: 1.15, caterpillar: 0.42 };

export function makeBug(lib, scene, home, kind) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const animate = BUILD[kind](lib, body);
  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = kind === 'fly' ? 1.1 : 0.35;
  root.add(hit);
  root.position.copy(home);
  scene.add(root);

  let gait = 0;
  let fright = 0;
  let held = false;
  let caught = false;
  return {
    root,
    body,
    hit,
    kind,
    get caught() { return caught; },
    /** Height of its middle above the island, for aiming the net. */
    get height() { return body.position.y + (kind === 'fly' ? 0.35 : 0.28); },
    startle() { if (!held) fright = 1; },
    grab() { held = true; },
    finish() { caught = true; root.visible = false; },
    update(t, dt, seed) {
      if (caught) return;
      if (held) { animate(t, gait, 1, seed); return; }
      fright = Math.max(0, fright - dt * 1.4);
      // Walk a figure of eight, stopping now and then to look around.
      const busy = Math.max(fright, kind === 'fly' ? 1 : smooth(-0.5, -0.1, Math.sin(t * 0.55 + seed * 1.7)));
      gait += dt * busy * (1 + fright * 2.2);
      const w = gait * PACE[kind] + seed * 2;
      root.position.set(home.x + Math.sin(w) * 1.0, home.y, home.z + Math.sin(w * 2) * 0.26);
      body.rotation.y = Math.atan2(Math.cos(w), Math.cos(w * 2) * 0.52) + Math.sin(t * 2.4 + seed) * 0.25 * (1 - busy);
      animate(t, gait, busy, seed);
    },
  };
}
