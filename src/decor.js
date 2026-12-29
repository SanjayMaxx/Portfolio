// What each island's Blender file only describes: grass and flowers (instanced),
// lantern glows, waterfalls and ponds.
import * as THREE from 'three';
import { painted, dotTexture } from './kit.js';
import { plant } from './foliage.js';

const PROTO = ['deco__tuft', 'deco__head', 'deco__mushroom', 'deco__pebble'];
const PETALS = [0xfffaf0, 0xe58a7e, 0xf2d27e, 0xb29bd6, 0xf2b6c4];

export const shared = {
  time: { value: 0 },
  dusk: { value: 0 }, // 0 in the morning, 1 in the evening
  pixels: { value: 1000 }, // turns world size into point size
  sky: { value: new THREE.Color(0xbfd8ee) },
  offscreen: { value: 0 }, // 1 while drawing into the depth-of-field target
};

/** Soft additive glows; `list` rows are [x, y, z, size]. */
export function glowPoints(list, color, strength) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((g) => g.slice(0, 3)), 3));
  geometry.setAttribute('size', new THREE.Float32BufferAttribute(list.map((g) => g[3]), 1));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: {
      time: shared.time, dusk: shared.dusk, pixels: shared.pixels,
      map: { value: dotTexture() }, color: { value: new THREE.Color(color) }, strength: { value: strength },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `attribute float size; uniform float pixels; uniform float time; varying float vFlicker;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFlicker = 0.88 + 0.12 * sin(time * 2.3 + position.x * 7.0 + position.y * 3.0);
        gl_PointSize = size * pixels / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 color; uniform float strength; uniform float dusk; varying float vFlicker;
      void main() {
        float a = texture2D(map, gl_PointCoord).a * strength * (0.22 + 0.78 * dusk) * vFlicker;
        gl_FragColor = vec4(color, a);
        #include <colorspace_fragment>
      }`,
  }));
  return points;
}

const fallMaterial = new THREE.ShaderMaterial({
  uniforms: { time: shared.time, sky: shared.sky },
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float time; uniform vec3 sky; varying vec2 vUv;
    float hash(float n) { return fract(sin(n) * 43758.5453); }
    void main() {
      float lane = floor(vUv.x * 9.0);
      float streak = smoothstep(0.55, 1.0, sin((vUv.y * (7.0 + hash(lane) * 5.0) + time * (2.6 + hash(lane + 3.0))) * 6.2832) * 0.5 + 0.5);
      vec3 c = mix(mix(vec3(0.42, 0.68, 0.78), sky, 0.25), vec3(1.0), streak * 0.75 + smoothstep(0.93, 1.0, vUv.y));
      float edge = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
      float fade = smoothstep(0.0, 0.55, vUv.y);
      gl_FragColor = vec4(c, edge * fade * 0.9);
      #include <colorspace_fragment>
    }`,
});

const pondMaterial = new THREE.ShaderMaterial({
  uniforms: { time: shared.time, sky: shared.sky },
  transparent: true,
  depthWrite: false,
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float time; uniform vec3 sky; varying vec2 vUv;
    void main() {
      float r = length(vUv);
      float ring = smoothstep(0.8, 1.0, sin(r * 16.0 - time * 2.2) * 0.5 + 0.5) * (1.0 - r);
      float glint = smoothstep(0.93, 1.0, sin(vUv.x * 9.0 + time) * sin(vUv.y * 13.0 - time * 0.7));
      vec3 c = mix(vec3(0.27, 0.55, 0.66), sky, 0.35 + 0.4 * smoothstep(-0.9, 0.9, vUv.y));
      gl_FragColor = vec4(c + ring * 0.35 + glint * 0.4, 0.93);
      #include <colorspace_fragment>
    }`,
});

export function decorate(group, lib, name, { light }) {
  const meta = lib.meta(name);
  if (!meta) return;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const instanced = (part, rows, tint) => {
    if (!rows.length) return;
    const mesh = new THREE.InstancedMesh(lib.geometry(part), painted, rows.length);
    rows.forEach(([, x, y, z, turn, scale, c], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, turn, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (tint) mesh.setColorAt(i, color.set(PETALS[c]));
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
  };
  // Phones draw every other blade of grass.
  const deco = light ? meta.deco.filter((d, i) => d[0] !== 0 || i % 2) : meta.deco;
  PROTO.forEach((part, kind) => instanced(part, deco.filter((d) => d[0] === kind), kind === 1));
  instanced('deco__stem', deco.filter((d) => d[0] === 1), false);

  plant(group, meta, { light });

  if (meta.glows.length) group.add(glowPoints(meta.glows, 0xffc267, 0.95));

  meta.falls.forEach(([x, y, z, width, height, turn]) => {
    const out = Math.sign(x) || 1;
    const geometry = new THREE.PlaneGeometry(width, height, 1, 24);
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      // Pour over the lip, then fall straight.
      const down = height / 2 - p.getY(i);
      p.setXYZ(i, p.getX(i) * (1 + down * 0.04), -down, Math.sqrt(Math.min(down, 2)) * 0.42);
    }
    const fall = new THREE.Mesh(geometry, fallMaterial);
    fall.position.set(x, y, z);
    fall.rotation.y = out > 0 ? turn : -turn;
    fall.renderOrder = 2;
    group.add(fall);
    group.add(glowPoints([[x + out * 0.5, y - height * 0.3, z, 2.6], [x + out * 0.2, y, z, 1.1]], 0xbfe3f2, 0.35));
  });

  meta.ponds.forEach(([x, y, z, rx, rz]) => {
    const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 40), pondMaterial);
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(x, y, z);
    pond.scale.set(rx, rz, 1);
    group.add(pond);
  });
}
