// Everything far away, and the time of day: the journey starts on a bright morning,
// passes a golden afternoon and ends in a violet evening.
import * as THREE from 'three';
import { painted, dotTexture, canvasTexture, smooth } from './kit.js';
import { shared, glowPoints } from './decor.js';
import { cloudField, cloudColors, WIDE, TALL } from './clouds.js';

// cloud light and shade for each mood
const CLOUD_TONES = [[0xffffff, 0xb7c9e8], [0xffffff, 0xaecaee], [0xfff1d6, 0xd2a7b4], [0xffdcce, 0x9a86c4]];
// sky top, middle, horizon (sRGB), haze, sunlight, sky light, ground light, cloud glow, sun height
const MOODS = [
  [0x7fa8da, 0xc3dcee, 0xf6e4da, 0xdbe6ee, 0xffe8c6, 0xfff6ea, 0xb9aec8, 0x6f6a72, 0.9],
  [0x6c9fdc, 0xb4d6f0, 0xf3ecdf, 0xd6e5f0, 0xfff1d8, 0xf6f8ff, 0xb4b8cc, 0x70727c, 0.94],
  [0x8a9bd0, 0xf2cfae, 0xfbe0b4, 0xecd6c4, 0xffc884, 0xffeed8, 0xbfa0ac, 0x7c665c, 0.72],
  [0x7b74b4, 0xc9a5cc, 0xf8c4ac, 0xc9b2cf, 0xffad86, 0xeadcf6, 0x9c8cb8, 0x6d5678, 0.56],
].map((m, k) => [...m, ...CLOUD_TONES[k]].map((v, i) => (i !== 8 ? new THREE.Color(v) : v)));
const AT = [0, 0.3, 0.66, 1]; // where along the journey each mood sits

export function makeSky(scene, lights) {
  const uniforms = {
    time: shared.time,
    dusk: shared.dusk,
    aspect: { value: 1 },
    sunAt: { value: new THREE.Vector2(0.14, 0.9) },
    top: { value: new THREE.Color() },
    mid: { value: new THREE.Color() },
    low: { value: new THREE.Color() },
    offscreen: shared.offscreen,
  };
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform float time; uniform float aspect; uniform float dusk; uniform vec2 sunAt;
      uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform float offscreen; varying vec2 vUv;
      void main() {
        vec3 c = mix(low, mid, smoothstep(0.08, 0.52, vUv.y));
        c = mix(c, top, smoothstep(0.5, 1.0, vUv.y));
        vec2 d = (vUv - sunAt) * vec2(aspect, 1.0);
        float r = length(d), a = atan(d.y, d.x);
        float rays = pow(0.5 + 0.5 * sin(a * 17.0 + sin(a * 5.0 + time * 0.12) * 2.0), 3.0)
                   * pow(0.5 + 0.5 * sin(a * 9.0 - time * 0.07), 2.0)
                   + 0.5 * pow(0.5 + 0.5 * sin(a * 31.0 + time * 0.1), 6.0);
        vec3 warm = mix(vec3(1.0, 0.95, 0.82), vec3(1.0, 0.80, 0.62), dusk);
        c = mix(c, warm, clamp(rays * exp(-r * 1.2) * 0.6, 0.0, 1.0));
        c = mix(c, warm, exp(-r * 4.0) * 0.88);
        c = mix(c, vec3(1.0, 0.98, 0.92), smoothstep(0.056, 0.046, r));
        // the first stars
        vec2 cell = floor(gl_FragCoord.xy / 3.0);
        float n = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        c += step(0.9988, n) * smoothstep(0.55, 0.95, vUv.y) * smoothstep(0.6, 1.0, dusk) * (0.5 + 0.5 * sin(time * 2.0 + n * 900.0)) * 0.7;
        // a touch of noise stops banding
        c += (n - 0.5) / 255.0;
        if (offscreen > 0.5) c = pow(c, vec3(2.2)); // the blur pass converts back
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  const cloudGlow = new THREE.Color();
  const haze = new THREE.Color();
  const linear = (out, c) => out.copy(c);
  // The sky shader writes sRGB directly, so its colours skip the colour management.
  const raw = (out, c) => out.copyLinearToSRGB(c);
  let done = -1;
  return {
    aspect: uniforms.aspect,
    cloudGlow,
    haze,
    mood(p) {
      if (Math.abs(p - done) < 0.001) return;
      done = p;
      let k = 0;
      while (k < AT.length - 2 && p > AT[k + 1]) k++;
      const t = smooth(AT[k], AT[k + 1], p);
      const [a, b] = [MOODS[k], MOODS[k + 1]];
      const blend = (out, i, write = linear) => write(out, lerped.copy(a[i]).lerp(b[i], t));
      blend(uniforms.top.value, 0, raw);
      blend(uniforms.mid.value, 1, raw);
      blend(uniforms.low.value, 2, raw);
      blend(haze, 3);
      blend(lights.sun.color, 4);
      blend(lights.fill.color, 5);
      blend(lights.fill.groundColor, 6);
      blend(cloudGlow, 7);
      blend(cloudColors.lit.value, 9);
      blend(cloudColors.shade.value, 10);
      cloudColors.haze.value.copy(haze);
      scene.fog.color.copy(haze);
      shared.sky.value.copy(haze);
      shared.dusk.value = smooth(0.42, 0.95, p);
      uniforms.sunAt.value.y = THREE.MathUtils.lerp(a[8], b[8], t);
    },
  };
}
const lerped = new THREE.Color();

export function makeDistance(scene, lib, { light, sky }) {
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const between = (a, b) => a + rand() * (b - a);
  const place = (name, [x, y, z], s = 1, turn = 0) => {
    const mesh = lib.mesh(name);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(s);
    mesh.rotation.y = turn;
    scene.add(mesh);
    return mesh;
  };

  // Three ridges of peaks rise out of mist.
  const mountains = lib.mesh('far__mountains', new THREE.ShaderMaterial({
    vertexColors: true,
    transparent: true,
    uniforms: { haze: { value: sky.haze } },
    vertexShader: `varying vec3 vColor; varying float vHeight; varying float vDepth;
      void main() { vColor = color; vHeight = position.y; vDepth = -position.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 haze; varying vec3 vColor; varying float vHeight; varying float vDepth;
      void main() {
        vec3 c = mix(vColor, haze, clamp(vDepth / 75.0, 0.0, 0.7) + 0.08);
        c = mix(haze, c, smoothstep(-12.0, 8.0, vHeight));
        gl_FragColor = vec4(c, smoothstep(-15.0, -3.0, vHeight));
        #include <colorspace_fragment>
      }`,
  }));
  mountains.renderOrder = -5;
  scene.add(mountains);

  // Floating villages, gates, towers and plain islets down both sides of the road.
  const drifting = [
    ['far__village', [-31, -4, -8], 1.25, 0.5], ['far__isle', [-52, 9, -40], 0.8, 1], ['far__gate', [34, 1, -46], 1.2, -0.5],
    ['far__beacon', [26, 8, -22], 0.8, 0], ['far__isle', [-30, -9, -66], 1.1, 2], ['far__beacon', [-36, 6, -100], 1.3, 0.6],
    ['far__village', [38, -6, -112], 1.1, -0.7], ['far__isle', [52, 10, -90], 0.9, 4], ['far__gate', [-34, -2, -150], 1.2, 0.6],
    ['far__isle', [30, 9, -160], 0.7, 1], ['far__village', [-44, 5, -205], 1.2, 0.4], ['far__beacon', [36, -3, -196], 1.5, -0.4],
    ['far__gate', [40, 4, -245], 1.3, -0.6], ['far__isle', [-32, -7, -250], 1.2, 3], ['far__village', [30, -5, -285], 1.3, -0.4],
    ['far__isle', [-24, 11, -285], 0.8, 5],
  ].slice(0, light ? 10 : 16).map(([name, at, s, turn], i) => ({ mesh: place(name, at, s, turn), y: at[1], i }));

  // Tall rock pillars standing in the cloud sea.
  [[-58, -34, -30], [52, -32, -75], [-46, -36, -125], [60, -30, -150], [-62, -34, -215], [48, -36, -230], [-40, -38, -300], [42, -34, -310]]
    .forEach((at, i) => place('far__spire', at, 1 + (i % 3) * 0.2, i * 2.1));

  // Two stone viaducts cross the cloud sea, each with a little tram.
  const arches = [[-91, -23], [-195, -20]];
  const arch = new THREE.InstancedMesh(lib.geometry('far__viaduct'), painted, arches.length * 22);
  const dummy = new THREE.Object3D();
  arches.forEach(([z, y], row) => {
    for (let k = 0; k < 22; k++) {
      dummy.position.set(-84 + k * 8, y, z);
      dummy.updateMatrix();
      arch.setMatrixAt(row * 22 + k, dummy.matrix);
    }
  });
  arch.frustumCulled = false;
  scene.add(arch);
  const trams = arches.map(([z, y], i) => place('far__tram', [0, y + 0.25, z], 1, i ? Math.PI : 0));

  const balloons = [[-22, 7, -34], [25, 11, -140], [-24, 9, -226]].map((at, i) => ({ mesh: place('far__balloon', at, 0.9, i), y: at[1] }));

  // Painted clouds, placed once and sorted far to near. Each row: how many, the
  // box they live in, width, and how fast they drift.
  const layers = [
    { count: light ? 34 : 60, x: [0, 62], y: [-20, -11], z: [30, -320], w: [13, 24], speed: 0.5 }, // the sea below
    { count: light ? 14 : 28, x: [17, 62], y: [-5, 10], z: [0, -300], w: [9, 17], speed: 0.9 },
    { count: light ? 6 : 12, x: [0, 70], y: [15, 26], z: [-40, -320], w: [12, 22], speed: 0.3 },
    { count: light ? 6 : 10, x: [44, 80], y: [-9, -2], z: [-30, -340], w: [34, 52], speed: 0.15, tall: true }, // thunderheads
  ];
  const puffList = layers.flatMap((layer) => Array.from({ length: layer.count }, (_, i) => {
    const w = between(...layer.w);
    return {
      x: (i % 2 ? 1 : -1) * between(...layer.x),
      y: layer.y[0] + rand() * (layer.y[1] - layer.y[0]) + (layer.tall ? w * 0.38 : 0),
      z: between(...layer.z),
      w,
      h: w * (layer.tall ? 1 : 0.5),
      cell: (layer.tall ? TALL : WIDE)[Math.floor(rand() * (layer.tall ? 2 : 4))],
      speed: layer.speed,
      span: layer.x[1] + 20,
      alpha: 1,
    };
  }));
  // a passage of cloud between one island and the next
  for (let k = 0; k < 10; k++) {
    for (const side of [-1, 1]) {
      puffList.push({
        x: side * between(11, 15), y: between(-5, 0), z: 13 - k * 26 - between(-3, 3), w: between(8, 12), h: between(4, 6),
        cell: WIDE[(k + (side > 0 ? 2 : 0)) % 4], speed: 0.12, span: 40, alpha: 0.9,
      });
    }
  }
  // cloud banks around the feet of the two viaducts
  for (const [z, y] of [[-91, -23], [-195, -20]]) {
    for (let k = 0; k < (light ? 12 : 20); k++) {
      puffList.push({
        x: -76 + k * (light ? 13 : 8), y: y - 5.5 - (k % 3), z: z + 1.5 + (k % 2), w: 17, h: 8,
        cell: WIDE[k % 4], speed: 0, span: 200, alpha: 1,
      });
    }
  }
  puffList.sort((a, b) => a.z - b.z);
  const clouds = cloudField(puffList.length);
  scene.add(clouds);

  // Thin wispy clouds, painted once and drifting.
  const streaks = canvasTexture(512, 128, (x) => {
    for (let i = 0; i < 70; i++) {
      const cx = 70 + rand() * 372;
      const cy = 40 + rand() * 48 + Math.sin(cx / 60) * 10;
      const rx = 30 + rand() * 90;
      const g = x.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, 'rgba(255,255,255,0.17)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.setTransform(Math.min(rx, cx, 512 - cx), 0, 0, 4 + rand() * 9, cx, cy);
      x.fillStyle = g;
      x.beginPath();
      x.arc(0, 0, 1, 0, 7);
      x.fill();
    }
  });
  const wisps = Array.from({ length: light ? 9 : 18 }, (_, i) => {
    const wisp = new THREE.Sprite(new THREE.SpriteMaterial({ map: streaks, transparent: true, depthWrite: false, opacity: between(0.5, 0.95) }));
    wisp.position.set(between(-55, 55), between(5, 20), -i * (light ? 34 : 17) - 20);
    wisp.scale.set(between(20, 38), between(3, 6), 1);
    scene.add(wisp);
    return { wisp, x: wisp.position.x };
  });

  // Sparkles by day, fireflies by evening, both floating around the island in view.
  const swarm = (count, color, size, strength) => {
    const list = Array.from({ length: count }, () => [between(-18, 18), between(-2, 9), between(-12, 12), size * between(0.6, 1.4)]);
    const points = glowPoints(list, color, strength);
    points.frustumCulled = false;
    scene.add(points);
    return points;
  };
  const sparkles = swarm(light ? 24 : 46, 0xfff1c8, 0.11, 1.1);
  const flies = swarm(light ? 20 : 40, 0xd8f27a, 0.24, 1.1);

  // Things on the wind: blossom petals, then maple leaves, then letters.
  const LEAVES = light ? 22 : 48;
  const leafShape = new THREE.PlaneGeometry(0.3, 0.19);
  const leaves = new THREE.InstancedMesh(leafShape, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), LEAVES);
  const petals = [[0xf6c3cc, 0xfffaf0], [0xe9925f, 0xf2c36b], [0xfffaf0, 0xf1e6ff]].map((set) => set.map((c) => new THREE.Color(c)));
  const gusts = Array.from({ length: LEAVES }, (_, i) => ({ x: rand(), y: rand(), z: between(-9, 11), speed: between(0.6, 1.5), phase: rand() * 6, tone: i % 2 }));
  leaves.frustumCulled = false;
  scene.add(leaves);
  let season = -1;

  const update = (t, anchor, progress) => {
    // The mountains stay the same distance away however far you travel.
    mountains.position.set(anchor.x * 0.6, -4, anchor.z - 190);
    puffList.forEach((c, i) => {
      const x = ((((c.x + t * c.speed + c.span) % (c.span * 2)) + c.span * 2) % (c.span * 2)) - c.span;
      clouds.set(i, x, c.y, c.z, c.w, c.h, c.cell, c.alpha);
    });
    clouds.commit();
    drifting.forEach(({ mesh, y, i }) => { mesh.position.y = y + Math.sin(t * 0.4 + i * 2) * 0.5; });
    trams.forEach((tram, i) => { tram.position.x = (i ? -1 : 1) * (((t * 3 + i * 40) % 130) - 65); });
    balloons.forEach(({ mesh, y }, i) => { mesh.position.y = y + Math.sin(t * 0.35 + i * 2) * 1.2; });
    wisps.forEach(({ wisp, x }, i) => { wisp.position.x = ((((x + t * (0.5 + (i % 3) * 0.25) + 60) % 120) + 120) % 120) - 60; });
    sparkles.position.set(anchor.x + Math.sin(t * 0.2) * 0.8, Math.sin(t * 0.25) * 0.8, anchor.z);
    flies.position.set(anchor.x + Math.sin(t * 0.33) * 1.4, -1 + Math.sin(t * 0.5) * 0.5, anchor.z + Math.cos(t * 0.27));
    flies.visible = shared.dusk.value > 0.15;

    const now = progress < 0.4 ? 0 : progress < 0.75 ? 1 : 2;
    if (now !== season) {
      season = now;
      gusts.forEach((g, i) => leaves.setColorAt(i, petals[now][g.tone]));
      leaves.instanceColor.needsUpdate = true;
    }
    gusts.forEach((g, i) => {
      const u = (g.x + t * 0.03 * g.speed) % 1;
      const fall = (g.y + t * 0.035 * g.speed) % 1;
      dummy.position.set(anchor.x - 20 + u * 40, 11 - fall * 14 + Math.sin(t * 1.4 + g.phase) * 0.5, anchor.z + g.z);
      dummy.rotation.set(t * g.speed + g.phase, t * 0.7 + g.phase, Math.sin(t + g.phase));
      // letters are a little bigger than petals
      dummy.scale.set(now === 2 ? 1.5 : 1, now === 2 ? 1.5 : 0.85, 1);
      dummy.updateMatrix();
      leaves.setMatrixAt(i, dummy.matrix);
    });
    leaves.instanceMatrix.needsUpdate = true;
  };

  return { update };
}
