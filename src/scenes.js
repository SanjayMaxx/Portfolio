// The moving parts of each island. Each entry adds them to the island group and
// returns update(time, secondsSinceArrival). Keys match the scene ids.
import * as THREE from 'three';
import { painted, canvasTexture, smooth } from './kit.js';
import { cloudField, WIDE } from './clouds.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const flat = (map) => new THREE.MeshBasicMaterial({ map, toneMapped: false });
const SAGE = new THREE.Color(0x6daa85);
const GREY = new THREE.Color(0x8b93a8);

/** Adds the named Blender parts to the island and returns their meshes. */
function parts(group, lib, ...names) {
  return names.map((name) => {
    const mesh = lib.mesh(name);
    mesh.userData.home = mesh.position.clone();
    group.add(mesh);
    return mesh;
  });
}

function hero(group, lib) {
  const [blades] = parts(group, lib, 'hero__blades');
  return (t) => { blades.rotation.z = -t * 0.8; };
}

function tester(group, lib) {
  const [glass] = parts(group, lib, 'tester__glass');
  // A tiny test run on the monitor: one line passes at a time.
  let shown = -1;
  const paint = (x, n) => {
    x.fillStyle = '#23304a';
    x.fillRect(0, 0, 310, 224);
    for (let i = 0; i < 5; i++) {
      const y = 34 + i * 39;
      x.fillStyle = i < n ? '#f6eedf' : '#47557a';
      x.fillRect(70, y - 6, 205 - ((i * 37) % 70), 12);
      if (i >= n) continue;
      x.strokeStyle = '#8fd0a6';
      x.lineWidth = 8;
      x.beginPath();
      x.moveTo(24, y);
      x.lineTo(34, y + 10);
      x.lineTo(52, y - 11);
      x.stroke();
    }
  };
  const map = canvasTexture(310, 224, (x) => paint(x, 5));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.12), flat(map));
  screen.position.set(0.22, 2.24, -0.655);
  group.add(screen);
  return (t) => {
    glass.position.y = glass.userData.home.y + Math.sin(t * 1.2) * 0.18;
    glass.rotation.y = Math.sin(t * 0.7) * 0.35;
    const n = Math.min(5, Math.floor((t * 1.3) % 8));
    if (n !== shown) {
      shown = n;
      paint(map.image.getContext('2d'), n);
      map.needsUpdate = true;
    }
  };
}

function toolbox(group, lib) {
  const [needle] = parts(group, lib, 'toolbox__needle');
  return (t) => { needle.rotation.z = Math.sin(t * 0.9) * 0.85; };
}

function agents(group, lib) {
  const workers = parts(group, lib, 'agents__doctor', 'agents__healer', 'agents__explorer');
  const [manager, packet] = parts(group, lib, 'agents__manager', 'agents__packet');
  const hub = V(0, 0.34, -1.75);
  const routes = workers.map((w) => new THREE.CatmullRomCurve3([
    hub, V(w.position.x * 0.5, 0.34, -1.1 + w.position.z * 0.4), V(w.position.x, 0.34, w.position.z - 0.5),
  ]));
  const packets = [packet, packet.clone(), packet.clone()];
  packets.slice(1).forEach((p) => group.add(p));
  const lamps = workers.map((w) => {
    const lamp = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 2), new THREE.MeshBasicMaterial({ color: GREY }));
    lamp.position.set(w.position.x, 2.85, w.position.z);
    group.add(lamp);
    return lamp;
  });
  return (t, since) => {
    manager.position.y = manager.userData.home.y + Math.sin(t * 1.6) * 0.07;
    manager.rotation.y = Math.sin(t * 0.6) * 0.45;
    workers.forEach((w, i) => {
      w.position.y = w.userData.home.y + Math.max(0, Math.sin(t * 2.2 - i * 2)) * 0.22;
      w.rotation.y = Math.sin(t * 0.8 + i * 2) * 0.25;
    });
    packets.forEach((p, i) => {
      const u = (t * 0.45 + i / 3) % 1;
      routes[i].getPoint(u, p.position);
      p.position.y += Math.sin(u * Math.PI) * 0.45;
      p.rotation.y = t * 3;
    });
    lamps.forEach((l, i) => l.material.color.copy(since > 0.8 + i * 0.7 ? SAGE : GREY));
  };
}

function field(group, lib) {
  const [packet] = parts(group, lib, 'field__packet');
  const path = new THREE.CatmullRomCurve3([V(-3.1, 3.3, -0.9), V(0, 5.5, -2.1), V(3.1, 3.85, -0.9)]);
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(path.getPoints(60)),
    new THREE.LineDashedMaterial({ color: 0x47557a, dashSize: 0.22, gapSize: 0.16 }),
  );
  line.computeLineDistances();
  group.add(line);
  const packets = [packet, packet.clone(), packet.clone()];
  packets.slice(1).forEach((p) => group.add(p));
  const waves = [0, 1, 2].map(() => {
    const wave = new THREE.Mesh(new THREE.TorusGeometry(1, 0.025, 6, 48),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
    wave.position.set(0, 5.45, -2.3);
    group.add(wave);
    return wave;
  });
  return (t) => {
    packets.forEach((p, i) => {
      const u = (t * 0.22 + i / 3) % 1;
      path.getPoint(u, p.position);
      p.rotation.z = Math.sin(t * 4 + i) * 0.12;
      p.scale.setScalar(Math.min(1, Math.sin(u * Math.PI) * 3));
    });
    waves.forEach((w, i) => {
      const u = (t * 0.45 + i / 3) % 1;
      w.scale.setScalar(0.2 + u * 1.5);
      w.material.opacity = (1 - u) * 0.8;
    });
  };
}

function workhub(group, lib) {
  const gates = [0, 1, 2].map((i) => parts(group, lib, `workhub__bar${i}`, `workhub__key${i}`));
  return (t) => gates.forEach(([bar, key], i) => {
    const open = smooth(0.1, 0.6, Math.sin(t * 1.1 - i * 2.1));
    bar.position.y = bar.userData.home.y + open * 0.95;
    key.rotation.y = t * 0.8 + i;
    key.position.y = key.userData.home.y + Math.sin(t * 1.7 + i) * 0.08 + open * 0.15;
  });
}

function testlab(group, lib) {
  const sheets = parts(group, lib, 'testlab__sheet0', 'testlab__sheet1', 'testlab__sheet2');
  const face = (name, passed) => flat(canvasTexture(256, 192, (x) => {
    x.fillStyle = passed ? '#e3f0e4' : '#f6eedf';
    x.fillRect(0, 0, 256, 192);
    x.fillStyle = '#23304a';
    x.fillRect(0, 0, 256, 34);
    ['#d9806f', '#edcb84', '#93b29a'].forEach((c, i) => {
      x.fillStyle = c;
      x.beginPath();
      x.arc(20 + i * 20, 17, 6, 0, 7);
      x.fill();
    });
    x.fillStyle = '#23304a';
    x.textAlign = 'center';
    x.font = "600 44px 'Fredoka', sans-serif";
    x.fillText(name, 128, 92);
    x.fillStyle = passed ? '#2f7d5b' : '#8b93a8';
    x.font = "600 30px 'DM Sans', sans-serif";
    x.fillText(passed ? '✓ passed' : 'running…', 128, 150);
  }));
  const screens = ['Chrome', 'Edge', 'Firefox', 'Safari'].map((name, i) => {
    const running = face(name, false);
    const passed = face(name, true);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.99), running);
    screen.position.set(-2.7 + i * 1.75, 2.82, -2.2);
    screen.userData = { running, passed };
    group.add(screen);
    return screen;
  });
  return (t) => {
    sheets.forEach((s, i) => {
      s.position.set(-3.2 + ((t * 0.6 + i * 1.4) % 4.2), 0.9, 0.3);
    });
    screens.forEach((s, i) => {
      s.material = (t * 1.2) % 6 > i + 1 ? s.userData.passed : s.userData.running;
    });
  };
}

function tickets(group, lib) {
  const [ticket] = parts(group, lib, 'tickets__ticket');
  const steps = [0, 1, 2, 3, 4].map((i) => V(-3.2 + i * 1.6, 2.9 - i * 0.55 + 0.42, -0.6));
  return (t) => {
    const u = (t * 0.6) % 5;
    const i = Math.min(Math.floor(u), 3);
    const s = smooth(0.35, 1, Math.min(u - i, 1));
    ticket.position.lerpVectors(steps[i], steps[i + 1], s);
    ticket.position.y += Math.sin(s * Math.PI) * 0.7;
    ticket.rotation.z = -Math.sin(s * Math.PI) * 0.5;
    ticket.rotation.y = Math.sin(t) * 0.2;
  };
}

function wall(group, _lib, { onCount, bugAlive }) {
  const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.26, 0.09), new THREE.MeshLambertMaterial(), 250);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 250; i++) {
    m.setPosition(-3.6 + (i % 25) * 0.3, 4.22 - Math.floor(i / 25) * 0.34, -1.4);
    tiles.setMatrixAt(i, m);
    tiles.setColorAt(i, GREY);
  }
  tiles.frustumCulled = false;
  group.add(tiles);
  let lit = 0;
  const RED = new THREE.Color(0xd9695a);
  const broken = [31, 57, 84, 112, 139, 168, 193, 221];
  let state = '';
  return (t, since) => {
    // while its bug is loose a few tests keep failing; catching it turns them green
    const next = lit < 250 ? '' : bugAlive('wall') ? `red${Math.floor(t * 2.5) % 2}` : 'clean';
    if (next !== state) {
      state = next;
      if (next) {
        broken.forEach((i, k) => tiles.setColorAt(i, next === 'clean' || (k + Number(next.at(-1))) % 5 === 0 ? SAGE : RED));
        tiles.instanceColor.needsUpdate = true;
      }
    }
    const want = Math.round(250 * smooth(0.2, 3.2, since));
    if (want === lit) return;
    for (let i = Math.min(want, lit); i < Math.max(want, lit); i++) tiles.setColorAt(i, i < want ? SAGE : GREY);
    lit = want;
    tiles.instanceColor.needsUpdate = true;
    onCount(lit);
  };
}

function contact(group, lib, { onLaunch }) {
  const [rocket] = parts(group, lib, 'contact__rocket');
  const flame = lib.mesh('contact__flame', new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  const pad = rocket.position.clone();
  group.add(flame);
  // Smoke: painted puffs that billow from the pad and drift up.
  const PUFFS = 34;
  const smoke = cloudField(PUFFS, { order: 1, haze: 0 });
  group.add(smoke);
  const seeds = Array.from({ length: PUFFS }, (_, i) => ({
    angle: i * 2.39996, speed: 0.8 + ((i * 37) % 10) / 14, offset: i / PUFFS, trail: i % 3 === 0,
  }));
  let fired = false;
  return (t, since) => {
    const burn = smooth(0.9, 1.6, since);
    if (burn > 0.05 && !fired && since < 4) onLaunch();
    fired = burn > 0.05;
    const lift = smooth(1.9, 4.6, since) * 2.6;
    const shake = since > 1.1 && since < 2.2 ? Math.sin(t * 60) * 0.025 : 0;
    const hover = since > 4.6 ? Math.sin(t * 1.8) * 0.12 : 0;
    rocket.position.set(pad.x + shake, pad.y + lift + hover, pad.z);
    rocket.rotation.y = Math.sin(t * 0.5) * 0.25;
    flame.visible = burn > 0.02;
    flame.position.set(rocket.position.x, rocket.position.y + 0.08, rocket.position.z);
    flame.scale.set(burn, burn * (0.85 + Math.sin(t * 37) * 0.1 + Math.sin(t * 23) * 0.08), burn);
    seeds.forEach((s, i) => {
      const u = (t * 0.34 * s.speed + s.offset) % 1;
      let x, y, z, size;
      if (s.trail) {
        x = pad.x + Math.cos(s.angle) * u * 0.5;
        y = rocket.position.y - 0.5 - u * Math.max(lift, 0.3);
        z = pad.z + Math.sin(s.angle) * u * 0.5;
        size = burn * (0.6 + u * 1.6);
      } else {
        const reach = 0.5 + u * 2.6;
        x = pad.x + Math.cos(s.angle) * reach;
        y = 0.45 + u * u * 0.9;
        z = pad.z - 0.4 + Math.sin(s.angle) * reach * 0.55;
        size = burn * (1.0 + u * 2.4);
      }
      smoke.set(i, x, y, z, size * 1.3, size * 0.75, WIDE[i % 4], burn * (1 - smooth(0.55, 1, u)));
    });
    smoke.visible = burn > 0.01;
    smoke.commit();
  };
}

export const behaviours = { hero, tester, toolbox, agents, field, workhub, testlab, tickets, wall, contact };
