import * as THREE from 'three';
import gsap from 'gsap';
import { loader, library, dotTexture, wind, marbleAt, poke } from './kit.js';
import { behaviours } from './scenes.js';
import { makeSky, makeDistance } from './sky.js';
import { decorate, glowPoints, shared } from './decor.js';
import { makeCatcher } from './catch.js';
import { bakeClouds, cloudField, WIDE } from './clouds.js';
import { makeRoad, radiusOf } from './road.js';
import { makeConfetti, makeRain, makeAlarm, makeFocus } from './fx.js';
import { makeBug, KINDS } from './bugs.js';
import { thinLeaves } from './foliage.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const GAP = 26;

// Each island gets its own shot: turn around it, camera height and distance.
const SHOTS = [
  [0, 1, 1], [0.17, 0.84, 0.9], [-0.15, 1.06, 0.97], [0.06, 1.18, 1.03], [-0.21, 0.78, 1.05], [0.18, 1, 0.93],
  [-0.1, 0.76, 0.92], [0.2, 1.2, 1.02], [0, 0.72, 0.96], [-0.19, 1.12, 1.05], [0.09, 0.62, 1.08],
];
// Where each island's clickable marker floats, in island coordinates.
const SPOTS = {
  tester: [0.2, 3.1, -0.65], toolbox: [-1.6, 2.6, -1.6], agents: [0, 3.5, -1.8], field: [1.9, 4.6, -2.2],
  workhub: [-1.4, 3.4, -2.4], testlab: [2.6, 3.7, -2.2], tickets: [-1.4, 3.6, -0.8], wall: [-3.4, 5.1, -1.4],
  journey: [2.2, 2.7, -0.6], contact: [-2.4, 3.6, -0.8],
};

// Graphics chips found in budget phones.
const WEAK_GPU = /Mali-(4|T|G3|G5)|Adreno \(TM\) ([3-5]\d\d|6[01]\d)|PowerVR|SwiftShader|llvmpipe/i;
function gpuName() {
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

export async function createWorld({ canvas, state, ids, spots, reduced, paused, on }) {
  await document.fonts.ready;
  const small = matchMedia('(max-width: 800px)').matches || matchMedia('(pointer: coarse)').matches;
  // Lite mode for weak phones: fewer pixels, leaves and islands, no blur, and a
  // steady 30 frames if needed. ?lite forces it on, ?full keeps it off.
  const query = new URLSearchParams(location.search);
  const full = query.has('full');
  let lite = !full && (query.has('lite') || (small && (sessionStorage.getItem('lite') === '1'
    || navigator.deviceMemory <= 4 || WEAK_GPU.test(gpuName())
    // iPhones report few cores even when fast, so they are left out of this one
    || (!/iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.hardwareConcurrency <= 4))));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: 'high-performance' });
  let maxRatio = lite ? 1 : Math.min(devicePixelRatio, small ? 1.5 : 1.75);
  let capped = false;
  let owed = 0;
  let ratio = maxRatio;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xdbe6ee, 46, 210);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 500);
  const fill = new THREE.HemisphereLight(0xfff6ea, 0xb9aec8, 2.15);
  scene.add(fill);
  const sun = new THREE.DirectionalLight(0xffe8c6, 1.45);
  sun.position.set(-4.5, 7.8, 4.3); // same direction as the baked shadows
  scene.add(sun);
  const sky = makeSky(scene, { sun, fill });
  bakeClouds(renderer);
  const burst = makeConfetti(scene);
  const focusPass = small || reduced ? null : makeFocus(renderer);

  const lib = library();
  const [gltf] = await Promise.all([loader.loadAsync('/avatar.glb'), lib.load('/world-first.glb')]);
  const distance = makeDistance(scene, lib, { light: small, sky });

  /* ---------- islands: index matches the scene index ---------- */
  const last = ids.length - 1;
  const centre = (i) => (i === 0 ? V(0, 0, GAP) : V(i % 2 ? -3.6 : 3.6, 0, -(i - 1) * GAP));
  const islands = ids.map((id, i) => {
    const group = new THREE.Group();
    group.position.copy(centre(i));
    scene.add(group);
    return { id, i, group, update: null, arrived: null };
  });
  let shake = 0;
  let launchedAt = -99;
  let bugs = [];
  // Low mist under some islands, and a shower over the ticket queue.
  let rain = null;
  const weather = (isle) => {
    if (['testlab', 'tickets', 'journey', 'agents'].includes(isle.id)) {
      const mist = cloudField(7, { order: -1, haze: 0 });
      for (let k = 0; k < 7; k++) {
        const a = k * 0.9 + 0.2;
        mist.set(k, Math.cos(a) * 6.5, -3.2 - (k % 3) * 0.6, Math.sin(a) * 4 + 0.5, 8 + (k % 3) * 2, 3.4, WIDE[k % 4], 0.42);
      }
      mist.commit();
      isle.group.add(mist);
    }
    if (isle.id === 'tickets') {
      rain = makeRain(small ? 60 : 130);
      const cloud = cloudField(3, { order: -1, haze: 0 });
      cloud.set(0, -2.6, 7.3, -4, 7, 3.4, WIDE[0], 0.95);
      cloud.set(1, 2.4, 7.6, -4.4, 8, 3.8, WIDE[1], 0.95);
      cloud.set(2, 0, 7.0, -3.4, 6, 3, WIDE[2], 0.95);
      cloud.commit();
      isle.group.add(rain.lines, cloud);
    }
  };
  const build = (s) => {
    if (s.built || !lib.has(`isle__${s.id}`)) return;
    s.built = true;
    s.group.add(lib.mesh(`isle__${s.id}`));
    decorate(s.group, lib, `isle__${s.id}`, { light: small });
    s.water = lib.meta(`isle__${s.id}`)?.falls.length ? 1 : 0;
    s.update = behaviours[s.id]?.(s.group, lib, {
      ...on,
      onLaunch: () => { on.onLaunch(); shake = 1.2; launchedAt = time; },
      bugAlive: (id) => bugs.some((b) => ids[b.i] === id && !b.bug.caught),
    }) ?? null;
    weather(s);
  };
  const populate = () => islands.forEach(build);

  // Add ?speed to the address to see frame rates on a phone.
  const meter = query.has('speed') ? document.body.appendChild(document.createElement('div')) : null;
  if (meter) meter.style.cssText = 'position:fixed;left:8px;top:64px;z-index:99;background:#000c;color:#fff;font:13px monospace;padding:6px 8px;border-radius:8px;white-space:pre;pointer-events:none';
  const gaps = [];
  let since = 0;

  const tmp = new THREE.Vector3();
  const { pointAt, stops, gates } = makeRoad(scene, { count: ids.length, centre });

  /* ---------- avatar and build marble ---------- */
  const avatar = gltf.scene;
  const lids = [];
  avatar.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.name.startsWith('lids')) { o.visible = false; lids.push(o); }
    o.material = new THREE.MeshLambertMaterial({ color: o.material.color });
    o.frustumCulled = false;
  });
  const BIG = 2.9;
  avatar.scale.setScalar(BIG);
  const dot = dotTexture();
  const blob = (size, opacity) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map: dot, color: 0x23304a, transparent: true, opacity, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    scene.add(m);
    return m;
  };
  const shadow = blob(2.5, 0.5);
  const marbleShadow = blob(1.3, 0.35);
  const marble = new THREE.Mesh(new THREE.IcosahedronGeometry(0.44, 3),
    new THREE.MeshLambertMaterial({ color: 0xffd873, emissive: 0xb07a18 }));
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.445, 0.05, 8, 40), new THREE.MeshBasicMaterial({ color: 0xfffaf0 }));
  marble.add(stripe);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dot, color: 0xffd45e, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  scene.add(avatar, marble, halo);
  // a few motes circle the marble
  const motes = glowPoints(Array.from({ length: 12 }, () => [0, 0, 0, 0.3]), 0xffe38a, 1.6);
  motes.frustumCulled = false;
  scene.add(motes);

  const head = avatar.getObjectByName('head');
  const chest = avatar.getObjectByName('chest');
  const posed = head?.quaternion.clone();
  const nod = new THREE.Quaternion();
  const angles = new THREE.Euler();

  const mixer = new THREE.AnimationMixer(avatar);
  const actions = Object.fromEntries(gltf.animations.map((a) => [a.name, mixer.clipAction(a)]));
  let current = actions.idle;
  current.play();
  const play = (name) => {
    const next = actions[name];
    if (next === current) return;
    next.reset().play();
    current.crossFadeTo(next, 0.3, false);
    current = next;
  };

  /* ---------- bugs ---------- */
  bugs = islands.slice(0, last).map((s) => {
    const z = s.i === 0 ? 5.6 : 4.5;
    const x = s.i === 0 ? 2.6 : s.i % 2 ? 0.6 : -0.6;
    const bug = makeBug(lib, s.group, V(x, 0.02, z), KINDS[s.i % KINDS.length]);
    const alarm = makeAlarm();
    bug.root.add(alarm);
    return { i: s.i, bug, alarm };
  });
  populate();
  let caught = 0;
  let available = null;
  const nearest = () => bugs.find((b) => !b.bug.caught && Math.abs(b.i - f) < 0.3);
  const catcher = makeCatcher(lib, scene, {
    onSwing: () => on.swing(),
    onDone: (bug) => on.bug(++caught, bugs.length, bug.kind),
    onHit: () => { shake = Math.max(shake, 0.7); },
    burst,
  });
  const squash = (b) => {
    if (!b || b.bug.caught || catcher.busy) return false;
    if (reduced) {
      b.bug.finish();
      on.bug(++caught, bugs.length, b.bug.kind);
      return true;
    }
    return catcher.start(b.bug, pointAt(stops[b.i]));
  };

  /* ---------- camera ---------- */
  let portrait = false;
  const resize = () => {
    const w = canvas.clientWidth;
    const hgt = canvas.clientHeight;
    portrait = w / hgt < 0.8 || (w <= 800 && hgt > 500); // same rule as style.css
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, hgt, false);
    camera.aspect = w / hgt;
    camera.updateProjectionMatrix();
    sky.aspect.value = camera.aspect;
    shared.pixels.value = (hgt * ratio) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  };
  addEventListener('resize', resize);
  resize();
  // Phones may drop the graphics chip while the page is in the background. The
  // baked clouds cannot be redrawn in place, so start afresh, but never in a loop.
  canvas.addEventListener('webglcontextlost', () => {
    gsap.ticker.remove(tick);
    on.lost();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    const before = Number(sessionStorage.getItem('restored'));
    if (Date.now() - before < 60000) return;
    sessionStorage.setItem('restored', String(Date.now()));
    location.reload();
  });
  const lighten = () => {
    lite = true;
    document.body.classList.add('lite');
    thinLeaves(30);
    maxRatio = 1;
    ratio = 1;
    resize();
  };
  if (lite) lighten();

  const turn = new THREE.Vector3();
  const view = (i) => {
    const shot = frame(i);
    if (portrait || i === 0) return shot;
    // turn and tilt around the island itself, so it stays put on screen
    const c = centre(i);
    const [yaw, height, reach] = SHOTS[i];
    shot.pos.sub(shot.look);
    shot.pos.y *= height;
    shot.pos.multiplyScalar(reach).add(shot.look);
    for (const v of [shot.pos, shot.look]) v.sub(c).applyAxisAngle(turn.set(0, 1, 0), yaw).add(c);
    return shot;
  };
  const frame = (i) => {
    const c = centre(i);
    if (i === 0) {
      if (portrait) return { pos: V(0, 10.5, c.z + 37), look: V(0, 7.6, c.z) };
      const d = Math.max(23, 38 / camera.aspect);
      return { pos: V(0, d * 0.36, c.z + d), look: V(0, d * 0.19, c.z) };
    }
    if (portrait) {
      // Fit the island to the narrow width and keep it above the text.
      const d = Math.max(24, 5.9 / (Math.tan(THREE.MathUtils.degToRad(18)) * camera.aspect));
      return { pos: V(c.x, d * 0.34, c.z + d), look: V(c.x, -d * 0.1, c.z) };
    }
    // Look beside the island so it sits opposite the text panel.
    const shift = (i % 2 ? -1 : 1) * Math.min(4.9, 2.75 * camera.aspect);
    const d = Math.max(21.5, 36 / camera.aspect);
    const height = i === last ? 2.5 : 1.35; // keep the rocket in view
    return { pos: V(c.x + shift, d * 0.42, c.z + d), look: V(c.x + shift, height, c.z) };
  };

  /* ---------- pointer ---------- */
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const lean = new THREE.Vector2();
  const bugAt = (e) => {
    pointer.set((e.clientX / canvas.clientWidth) * 2 - 1, -(e.clientY / canvas.clientHeight) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    return bugs.find((b) => !b.bug.caught && Math.abs(b.i - f) < 0.3 && ray.intersectObject(b.bug.hit, false).length);
  };
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.8);
  const hitPoint = new THREE.Vector3();
  let pokedAt = -9;
  const prod = (at) => {
    poke.at.value.copy(at);
    pokedAt = time;
    on.poke();
  };
  canvas.addEventListener('pointerdown', (e) => {
    const b = bugAt(e);
    if (b) { squash(b); return; }
    // anything else on the island gets a little bounce
    if (reduced || !ray.ray.intersectPlane(ground, hitPoint)) return;
    const c = centre(Math.round(f));
    if (Math.hypot(hitPoint.x - c.x, hitPoint.z - c.z) < radiusOf(Math.round(f))) prod(hitPoint);
  });

  /* ---------- markers that tell a little more ---------- */
  const layer = document.getElementById('spots');
  let openSpot = null;
  const showSpot = (spot) => {
    openSpot = openSpot === spot ? null : spot;
    markers.forEach((m) => {
      m.button.setAttribute('aria-expanded', String(m === openSpot));
      m.el.classList.toggle('open', m === openSpot);
    });
  };
  const markers = ids.flatMap((id, i) => {
    const text = spots[id];
    if (!text || !SPOTS[id]) return [];
    const el = document.createElement('div');
    el.className = 'spot';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'i';
    button.setAttribute('aria-label', text.title);
    button.setAttribute('aria-expanded', 'false');
    const bubble = document.createElement('p');
    bubble.className = 'bubble glassy';
    const title = document.createElement('strong');
    title.textContent = text.title;
    bubble.append(title, text.text);
    el.append(button, bubble);
    layer.append(el);
    const marker = { i, el, button, x: 0, y: 0, at: new THREE.Vector3(...SPOTS[id]).add(centre(i)) };
    button.addEventListener('click', () => {
      showSpot(marker);
      prod(tmp.copy(marker.at).setY(marker.at.y - 1));
      if (!reduced) burst(marker.at, 12, 0.6);
    });
    return [marker];
  });
  const screen = new THREE.Vector3();
  const placeSpots = () => markers.forEach((m) => {
    const here_ = Math.abs(m.i - f) < 0.2;
    screen.copy(m.at).project(camera);
    const on_ = here_ && Math.abs(screen.x) < 0.94 && screen.y < 0.82 && screen.y > -0.8;
    m.el.classList.toggle('show', on_);
    if (!on_) { if (openSpot === m) showSpot(m); return; }
    const x = (screen.x + 1) * 0.5 * canvas.clientWidth;
    m.el.classList.toggle('flip', x > canvas.clientWidth * 0.62);
    const y = (1 - screen.y) * 0.5 * canvas.clientHeight;
    // only move for real changes, so the marker is steady enough to click
    if (Math.abs(x - m.x) < 1.5 && Math.abs(y - m.y) < 1.5) return;
    m.x = x;
    m.y = y;
    m.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const near = bugAt(e);
    if (near && canvas.style.cursor !== 'pointer') near.bug.startle();
    canvas.style.cursor = near ? 'pointer' : '';
    if (!reduced) lean.set(e.clientX / canvas.clientWidth - 0.5, e.clientY / canvas.clientHeight - 0.5);
  });

  /* ---------- loop ---------- */
  let f = state.f;
  let time = 0;
  let warm = 0;
  let frames = 0;
  let spent = 0;
  let fast = 0;
  let heading = 0;
  let rolled = 0;
  let along = stops[0] + 2;
  let speedAlong = 0;
  let rise = 0;
  let fall = 0;
  let close = 0;
  let caughtAt = -99; // where on the road the last catch happened
  let finale = 0;
  const eased = new THREE.Vector2();
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const here = new THREE.Vector3();
  // Draw something once, unseen, so its shaders and shapes are on the graphics
  // chip before the visitor scrolls to it. The frame is redrawn right after.
  const prime = (object) => {
    const kept = [];
    object.traverse((o) => { kept.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, 1, 1);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    focusPass?.(scene, camera, 20, 0.01, shared.offscreen); // the soft-focus versions too
    for (const [o, visible, culled] of kept) { o.visible = visible; o.frustumCulled = culled; }
  };
  const jobs = [];
  let settle;
  const ready = new Promise((resolve) => { settle = resolve; });
  const tick = (_, deltaMs) => {
    if (paused()) return;
    if (capped) { // every other frame, evenly
      if ((owed += deltaMs) < 31) return;
      deltaMs = owed;
      owed = 0;
    }
    const dt = Math.min(deltaMs / 1000, 0.05);
    time += dt;
    const before = f;
    // Long jumps (menu clicks) travel at the same easing, so islands fly past.
    f = reduced ? Math.round(state.f) : f + (state.f - f) * (1 - Math.exp(-dt * 4.2));

    const a = THREE.MathUtils.clamp(Math.floor(f), 0, last - 1);
    const t = THREE.MathUtils.clamp(f - a, 0, 1);
    // Half straight, half eased: the view moves as soon as you scroll, and never rushes.
    const ease = (t + t * t * (3 - 2 * t)) / 2;
    const from = view(a);
    const to = view(a + 1);
    pos.lerpVectors(from.pos, to.pos, ease);
    look.lerpVectors(from.look, to.look, ease);
    pos.y += Math.sin(ease * Math.PI) * 4;
    eased.lerp(lean, 1 - Math.exp(-dt * 3));
    // Wide in the middle of a trip, closing in on arrival. It follows the scroll,
    // so the camera can never jump.
    if (!reduced) pos.sub(look).multiplyScalar(1 + 0.1 * Math.sin(ease * Math.PI)).add(look);
    // Move in for the catch, and look up after the rocket.
    const flying = time - launchedAt;
    const lifting = !reduced && f > last - 0.3 && flying < 10;
    // The upward look holds while the rocket climbs, then lets go gently.
    const want = catcher.busy ? 1 : lifting ? 1 - THREE.MathUtils.smoothstep(flying, 4.5, 10) : 0;
    close += (want - close) * (1 - Math.exp(-dt * (want > close ? 3.5 : 1.4))); // in briskly, out gently
    // The close-up stays on the catch while it lets go; scrolling away releases it.
    if (catcher.busy) caughtAt = f;
    const held = close * Math.max(0, 1 - Math.abs(f - caughtAt) * 2);
    if (held > 0.001) {
      tmp.copy(catcher.target).sub(look).multiplyScalar(held * 0.4);
      look.add(tmp);
      pos.add(tmp).sub(look).multiplyScalar(1 - held * 0.22).add(look);
    } else if (!reduced) look.y += close * 1.1 * THREE.MathUtils.smoothstep(f, last - 0.6, last - 0.1);
    camera.position.set(pos.x + eased.x * 1.6, pos.y - eased.y * 0.9, pos.z);
    camera.lookAt(look);
    shake = Math.max(0, shake - dt * 1.7);
    if (shake && !reduced) {
      camera.position.x += Math.sin(time * 61) * shake * shake * 0.1;
      camera.position.y += Math.sin(time * 47) * shake * shake * 0.08;
    }

    // Where the avatar is along the road.
    const s = THREE.MathUtils.lerp(stops[a], stops[a + 1], t);
    const speed = (THREE.MathUtils.lerp(stops[a], stops[a + 1], t)
      - THREE.MathUtils.lerp(stops[THREE.MathUtils.clamp(Math.floor(before), 0, last - 1)],
        stops[THREE.MathUtils.clamp(Math.floor(before), 0, last - 1) + 1],
        THREE.MathUtils.clamp(before - THREE.MathUtils.clamp(Math.floor(before), 0, last - 1), 0, 1))) / Math.max(dt, 0.001);
    pointAt(s, here);
    avatar.position.copy(here).setY(0.07);
    shadow.position.set(here.x, 0.085, here.z);
    const moving = !reduced && Math.abs(speed) > 0.5;
    let face;
    if (moving) {
      pointAt(s + 0.6, tmp);
      const ahead = pointAt(s - 0.6);
      face = Math.atan2((tmp.x - ahead.x) * Math.sign(speed), (tmp.z - ahead.z) * Math.sign(speed));
    } else {
      // Three-quarter view: toward the camera, turned a little to the island.
      face = Math.atan2(camera.position.x - here.x, camera.position.z - here.z)
        + (f > 0.5 && Math.round(f) % 2 === 0 ? -0.55 : 0.55);
    }
    heading += Math.atan2(Math.sin(face - heading), Math.cos(face - heading)) * Math.min(1, dt * 7);
    const net = catcher.apply(avatar);
    if (net) {
      heading = net.face;
      shadow.position.set(avatar.position.x, 0.085 + islands[Math.round(f)].group.position.y, avatar.position.z);
    }
    avatar.rotation.y = heading;
    const waving = f > last - 0.3 || (f < 0.2 && time % 9 > 1 && time % 9 < 4);
    play(net ? (net.hopping ? 'jump' : net.cheering ? 'wave' : 'idle')
      : moving ? (Math.abs(speed) > 16 ? 'run' : 'walk') : waving ? 'wave' : 'idle');
    if (posed) head.quaternion.copy(posed);
    if (reduced) mixer.setTime(0);
    else mixer.update(dt);
    if (head && !reduced) {
      posed.copy(head.quaternion);
      // Now and then he looks around, and toward the pointer when it moves.
      const calm = moving || net ? 0 : 1;
      angles.set(
        (Math.sin(time * 0.47) * 0.06 + eased.y * 0.25) * calm,
        (Math.sin(time * 0.31) * Math.max(0, Math.sin(time * 0.17)) * 0.55 + eased.x * 0.5) * calm,
        Math.sin(time * 0.23) * 0.05 * calm,
      );
      head.quaternion.multiply(nod.setFromEuler(angles));
      if (chest) chest.scale.set(1 + Math.sin(time * 2.1) * 0.012, 1 + Math.sin(time * 2.1) * 0.018, 1 + Math.sin(time * 2.1) * 0.03);
      const blink = time % 3.7 < 0.13 || (time % 11 > 0.3 && time % 11 < 0.42);
      lids.forEach((l) => { l.visible = blink; });
    }

    // The marble rolls ahead of him on a spring: it lags, overshoots and bounces.
    const goal = s + 2.0;
    const before_ = along;
    if (reduced) along = goal;
    else {
      speedAlong += ((goal - along) * 34 - speedAlong * 8.5) * dt;
      along += speedAlong * dt;
      if (Math.abs(goal - along) > 5) along = goal - Math.sign(goal - along) * 5;
    }
    gates.forEach((g) => {
      g.gate.material.color.setHex(s > g.at ? 0x3fbf85 : 0x8b93a8);
      if (reduced || g.passed || !g.gate.visible || !(before_ < g.at && along >= g.at)) return;
      g.passed = true;
      fall = 4.4;
      burst(tmp.copy(g.gate.position).setY(1.4), 30, 0.9);
      on.checkpoint();
    });
    // a happy little hop now and then while it waits
    if (!reduced && !moving && rise === 0 && Math.floor(time / 4.2) !== Math.floor((time - dt) / 4.2)) fall = 2.6;
    fall -= 15 * dt;
    rise += fall * dt;
    let squish = 0;
    if (rise < 0) {
      rise = 0;
      squish = Math.min(0.25, -fall * 0.05);
      fall = fall < -1.4 ? -fall * 0.42 : 0;
    }
    rolled += reduced ? 0 : (along - before_) / 0.44 + dt * 0.8;
    pointAt(along, tmp);
    marble.position.set(tmp.x, 0.52 + rise, tmp.z);
    marble.rotation.set(rolled * 0.6, rolled * 0.2, -rolled);
    marble.scale.set(1 + squish * 0.6, 1 - squish, 1 + squish * 0.6);
    halo.position.copy(marble.position);
    halo.scale.setScalar(2.1 + (reduced ? 0 : Math.sin(time * 3) * 0.18) + rise * 0.8);
    marbleShadow.position.set(tmp.x, 0.086, tmp.z);
    marbleShadow.scale.setScalar(1 / (1 + rise));
    if (!reduced) marbleAt.value.copy(marble.position);
    poke.since.value = time - pokedAt;
    const orbit = motes.geometry.attributes.position;
    for (let i = 0; i < orbit.count; i++) {
      const a = time * (0.9 + (i % 3) * 0.3) + i * 2.4;
      const r = 0.65 + (i % 4) * 0.13;
      orbit.setXYZ(i, marble.position.x + Math.cos(a) * r, marble.position.y + Math.sin(a * 1.6 + i) * 0.4, marble.position.z + Math.sin(a) * r);
    }
    orbit.needsUpdate = true;

    const reach = portrait ? 1.3 : 1.7;
    islands.forEach((isle) => {
      const gap = isle.i - f;
      // Lite draws this island and the next one only.
      isle.group.visible = lite ? (gap > -0.75 && gap < 1.05) || (f < 0.6 && isle.i <= 1)
        : Math.abs(gap) < reach || (f < 0.6 && isle.i <= 3);
      if (!isle.group.visible) { isle.arrived = null; return; }
      const off = Math.min(1, Math.abs(isle.i - f));
      // Other islands bob gently; the one in view holds still under the road.
      isle.group.position.y = reduced ? 0 : -off * (0.35 + 0.3 * Math.sin(time * 0.8 + isle.i * 2));
      if (off < 0.45) {
        if (isle.arrived === null) { isle.arrived = time; on.arrive(isle.i); }
      } else isle.arrived = null;
      // Reduced motion shows one finished, still frame.
      if (reduced) isle.update?.(2, 30);
      else isle.update?.(time, isle.arrived === null ? 0 : time - isle.arrived);
    });
    bugs.forEach((b, k) => {
      if (!islands[b.i].group.visible) return;
      if (!reduced) b.bug.update(time, dt, k);
      // flashes while the bug is tampering with the build
      const busy = (time * 0.45 + k * 0.7) % 2.4;
      b.alarm.visible = !b.bug.caught && !catcher.busy && busy < 1;
      b.alarm.position.set(0, b.bug.height + 1.0 + Math.sin(time * 7) * 0.05, 0);
      b.alarm.scale.setScalar(0.55 * Math.min(1, busy * 6) * (Math.sin(busy * 25) > -0.6 ? 1 : 0.8));
    });
    rain?.update(reduced ? 0 : time);
    // The release: fireworks after lift-off, then the good news.
    const sinceLaunch = time - launchedAt;
    if (f < last - 0.6) {
      if (finale) on.finale(false);
      finale = 0;
    } else if (!reduced && finale < 4 && sinceLaunch > 2.2 + finale * 0.45 && sinceLaunch < 9) {
      const c = centre(last);
      burst(tmp.set(c.x + [-3.4, 3, -1, 4][finale], [5.5, 6.4, 7.6, 4.6][finale], c.z - 1), 44, 1.5);
      shake = Math.max(shake, 0.5);
      if (finale++ === 0) on.finale(true);
    } else if (reduced && !finale) { finale = 4; on.finale(true); }
    const now = Boolean(nearest());
    if (now !== available) { available = now; on.bugHere(now); }

    const progress = f / last;
    sky.mood(progress);
    if (!reduced) {
      shared.time.value = time;
      wind.value = time;
    }
    distance.update(reduced ? 0 : time, look, progress);
    if ((frames & 15) === 0) {
      const id = ids[Math.round(f)];
      on.air(progress, {
        water: islands[Math.round(f)].water ?? 0,
        rain: id === 'tickets' ? 1 : 0,
        machine: ['toolbox', 'agents', 'field', 'testlab'].includes(id) ? 1 : 0,
      });
    }
    const job = jobs.shift();
    if (job) { job(); warm = 0; } // preparing frames say nothing about speed
    if (focusPass && close > 0.02) focusPass(scene, camera, camera.position.distanceTo(look), close, shared.offscreen);
    else renderer.render(scene, camera);
    placeSpots();
    if (meter) {
      gaps.push(deltaMs);
      if ((since += deltaMs) >= 1000) {
        meter.textContent = `${Math.round((gaps.length * 1000) / since)} fps\nslowest ${Math.round(Math.max(...gaps))} ms\n${Math.round(renderer.info.render.triangles / 1000)}k triangles${lite ? '\nlite' : ''}${capped ? ' 30' : ''}`;
        gaps.length = 0;
        since = 0;
      }
    }

    // Trade sharpness for speed only when needed, and take it back when there is room.
    if ((warm += dt) < 3) return;
    spent += Math.min(deltaMs, 100);
    if (++frames < (small ? 60 : 120)) return;
    const mean = spent / frames;
    // A phone that turns out slow switches to Lite, then to 30 frames.
    if (small && !full && !lite && mean > 24) { sessionStorage.setItem('lite', '1'); lighten(); }
    else if (lite && mean > 27) capped = true;
    else if (mean > 20 && ratio > 1) { ratio = Math.max(1, ratio - 0.25); resize(); fast = 0; }
    else if (mean < 17.4 && ratio < maxRatio && ++fast >= 3) { ratio = Math.min(maxRatio, ratio + 0.25); resize(); fast = 0; }
    frames = 0;
    spent = 0;
  };
  gsap.ticker.add(tick);
  tick(0, 16);

  for (const s of islands.filter((isle) => isle.built)) jobs.push(() => prime(s.group));
  lib.load('/world-rest.glb')
    .then(() => {
      for (const s of islands.filter((isle) => !isle.built)) jobs.push(() => build(s), () => prime(s.group));
      jobs.push(() => prime(scene), settle);
    })
    .catch((e) => { console.error(e); settle(); });
  on.bug(0, bugs.length);

  if (import.meta.env.DEV) window.__world = { renderer, scene, camera, get ratio() { return ratio; }, get at() { return f; }, get view() { return camera.position.toArray(); } };
  return { catchBug: () => squash(nearest()), ready };
}

