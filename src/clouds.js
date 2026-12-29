// Painted cumulus. The shapes are drawn once by a small shader into an atlas
// (light, rim and coverage), and tinted live so they follow the time of day.
import * as THREE from 'three';

export const cloudColors = {
  lit: { value: new THREE.Color(0xffffff) },
  shade: { value: new THREE.Color(0xb9cbe8) },
  haze: { value: new THREE.Color(0xdbe6ee) },
};

const SIZE = 2048;
let atlas = null;

// Cell rectangles in the atlas: four wide clouds on top, two tall towers below.
const CELLS = [
  [0, 0.75, 0.5, 0.25], [0.5, 0.75, 0.5, 0.25], [0, 0.5, 0.5, 0.25], [0.5, 0.5, 0.5, 0.25],
  [0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5],
];
export const WIDE = [0, 1, 2, 3];
export const TALL = [4, 5];

function puffs(cell, rand) {
  const list = [];
  const between = (a, b) => a + rand() * (b - a);
  if (cell < 4) {
    // drawn in a 2 x 1 box: a flat base row, then bigger heads piled on top
    for (let i = 0; i < 9; i++) list.push([0.34 + i * 0.165, between(0.3, 0.36), between(0.12, 0.2)]);
    for (let i = 0; i < 9; i++) {
      const x = between(0.5, 1.5);
      const room = 1 - Math.abs(x - 1) * 1.4;
      list.push([x, 0.34 + room * between(0.12, 0.3), between(0.11, 0.14) + room * 0.1]);
    }
    for (let i = 0; i < 8; i++) list.push([between(0.3, 1.7), between(0.27, 0.42), between(0.06, 0.1)]);
  } else {
    // drawn in a 1 x 1 box: a summer thunderhead
    for (let i = 0; i < 7; i++) list.push([0.2 + i * 0.1, between(0.2, 0.25), between(0.1, 0.15)]);
    for (let i = 0; i < 16; i++) {
      const up = i / 15;
      list.push([0.5 + between(-0.24, 0.24) * (1 - up * 0.7), 0.27 + up * 0.5 + between(-0.04, 0.04), between(0.09, 0.14) * (1.25 - up * 0.5)]);
    }
    for (let i = 0; i < 9; i++) list.push([between(0.18, 0.82), between(0.24, 0.45), between(0.06, 0.1)]);
  }
  return list;
}

const bakeShader = /* glsl */`
  uniform vec3 puffs[32]; uniform vec2 box; uniform float base; varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1) * 0.3 + noise(p * 4.3) * 0.15; }
  void main() {
    vec2 p = vUv * box;
    // wobble the coordinates so the edges billow
    vec2 q = p + (vec2(fbm(p * 11.0), fbm(p * 11.0 + 17.0)) - 0.5) * 0.05;
    float sdf = 9.0, weight = 0.0;
    vec3 normal = vec3(0.0);
    for (int i = 0; i < 32; i++) {
      float r = puffs[i].z;
      if (r <= 0.0) continue;
      vec2 d = q - puffs[i].xy;
      float dist = length(d);
      sdf = min(sdf, dist - r);
      if (dist >= r) continue;
      float h = sqrt(r * r - dist * dist);
      float w = exp(h * 55.0 + puffs[i].y * 6.0);
      normal += w * vec3(d, h) / r;
      weight += w;
    }
    normal = weight > 0.0 ? normalize(normal) : vec3(0.0, 0.0, 1.0);
    float l = dot(normal, normalize(vec3(-0.45, 0.72, 0.52))) + (fbm(p * 7.0) - 0.5) * 0.22;
    float lit = smoothstep(0.22, 0.42, l) * 0.62 + smoothstep(0.62, 0.8, l) * 0.38;
    float height = smoothstep(base - 0.02, base + 0.3, q.y);
    lit = lit * (0.35 + 0.65 * height) + height * 0.12;
    float rim = smoothstep(-0.028, -0.006, sdf) * smoothstep(0.1, 0.6, normal.y + 0.3) * height;
    float alpha = smoothstep(0.008, -0.01, sdf) * smoothstep(base - 0.07, base + 0.05, q.y);
    gl_FragColor = vec4(clamp(lit, 0.0, 1.0), rim, 0.0, alpha);
  }`;

export function bakeClouds(renderer) {
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: { puffs: { value: Array.from({ length: 32 }, () => new THREE.Vector3()) }, box: { value: new THREE.Vector2() }, base: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: bakeShader,
    blending: THREE.NoBlending,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  scene.add(quad);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  const auto = renderer.autoClear;
  renderer.autoClear = false;
  CELLS.forEach(([x, y, w, h], cell) => {
    const list = puffs(cell, rand);
    material.uniforms.puffs.value.forEach((v, i) => v.set(...(list[i] ?? [0, 0, 0])));
    material.uniforms.box.value.set(cell < 4 ? 2 : 1, 1);
    material.uniforms.base.value = cell < 4 ? 0.27 : 0.17;
    quad.scale.set(w, h, 1);
    quad.position.set(x + w / 2, y + h / 2, 0);
    renderer.render(scene, camera);
  });
  renderer.autoClear = auto;
  renderer.setRenderTarget(before);
  atlas = target.texture;
}

/**
 * Camera-facing clouds drawn in one call. `set(i, x, y, z, width, height, cell, alpha)`
 * places one; call `commit()` after a batch of changes.
 */
export function cloudField(count, { order = -2, haze = 1 } = {}) {
  const geometry = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(1, 1);
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.attributes.position);
  geometry.setAttribute('uv', plane.attributes.uv);
  const centre = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const size = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const rect = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  geometry.setAttribute('centre', centre);
  geometry.setAttribute('size', size);
  geometry.setAttribute('rect', rect);
  geometry.instanceCount = count;
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: atlas }, ...cloudColors, hazing: { value: haze } },
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute vec3 centre; attribute vec3 size; attribute vec4 rect;
      varying vec2 vUv; varying float vAlpha; varying float vFar;
      void main() {
        vec4 mv = modelViewMatrix * vec4(centre, 1.0);
        mv.xy += position.xy * size.xy;
        vUv = rect.xy + uv * rect.zw;
        // fade out before a cloud could fill the screen
        vAlpha = size.z * smoothstep(5.0, 14.0, -mv.z);
        vFar = smoothstep(60.0, 300.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 lit; uniform vec3 shade; uniform vec3 haze; uniform float hazing;
      varying vec2 vUv; varying float vAlpha; varying float vFar;
      void main() {
        vec4 t = texture2D(map, vUv);
        float a = t.a * vAlpha;
        if (a < 0.01) discard;
        vec3 c = mix(shade, lit, t.r) + t.g * 0.18;
        c = mix(c, haze, vFar * 0.75 * hazing);
        gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.set = (i, x, y, z, w, h, cell, alpha = 1) => {
    centre.setXYZ(i, x, y, z);
    size.setXYZ(i, w, h, alpha);
    rect.setXYZW(i, ...CELLS[cell]);
  };
  mesh.commit = () => { centre.needsUpdate = true; size.needsUpdate = true; rect.needsUpdate = true; };
  return mesh;
}
