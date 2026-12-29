// Loads the Blender assets (see blender/build_world.py) and small shared helpers.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

// Shadows and ambient occlusion are already in the vertex colours.
export const painted = new THREE.MeshLambertMaterial({ vertexColors: true });

// Leaves, grass, flags and lanterns sway: the first UV channel says how much,
// and what a face is made of (1 metal or glass, 2 wood, 3 stone).
export const wind = { value: 0 };
export const marbleAt = { value: new THREE.Vector3(0, -99, 0) };
export const poke = { at: { value: new THREE.Vector3(0, -99, 0) }, since: { value: 9 } };

painted.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, { wind, marbleAt, pokeAt: poke.at, pokeSince: poke.since });
  shader.vertexShader = `uniform float wind; uniform vec3 marbleAt; uniform vec3 pokeAt; uniform float pokeSince;
    attribute vec2 sway; varying float vKind; varying vec3 vSpot;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vec4 spot = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      spot = instanceMatrix * spot;
    #endif
    spot = modelMatrix * spot;
    vSpot = spot.xyz;
    vKind = floor((1.0 - sway.y) * 8.0 + 0.5);
    float phase = wind * 1.7 + spot.x * 0.55 + spot.z * 0.4;
    transformed.x += sway.x * (sin(phase) * 0.09 + sin(phase * 2.3) * 0.03);
    transformed.z += sway.x * cos(phase * 0.8) * 0.06;
    // grass and leaves lean away as the marble rolls by
    vec2 away = spot.xz - marbleAt.xz;
    float near = max(0.0, 1.0 - length(away) / 1.9) * step(abs(spot.y - marbleAt.y), 1.4);
    transformed.xz += normalize(away + 0.001) * near * sway.x * 0.7;
    // whatever was clicked hops and settles
    float hit = max(0.0, 1.0 - length(spot.xyz - pokeAt) / 1.5) * step(0.12, spot.y - pokeAt.y + 1.2);
    float spring = exp(-pokeSince * 3.6) * sin(pokeSince * 19.0);
    transformed.y += spring * hit * 0.28;
    transformed.x += spring * hit * 0.1;
  `);
  shader.fragmentShader = `uniform float wind; varying float vKind; varying vec3 vSpot;\n${shader.fragmentShader}`
    .replace('#include <color_fragment>', `
      #include <color_fragment>
      if (abs(vKind - 2.0) < 0.5) {
        // wood grain
        float grain = sin((vSpot.y * 9.0 + vSpot.x * 2.0 + sin(vSpot.z * 5.0 + vSpot.x * 3.0)) * 3.0);
        diffuseColor.rgb *= 0.94 + 0.09 * smoothstep(-0.2, 0.8, grain);
      } else if (abs(vKind - 3.0) < 0.5) {
        // speckled, weathered stone
        float speck = fract(sin(dot(floor(vSpot * 11.0), vec3(12.9, 78.2, 37.7))) * 43758.5);
        float patch_ = sin(vSpot.x * 2.3) * sin(vSpot.y * 3.1) * sin(vSpot.z * 2.7);
        diffuseColor.rgb *= 0.93 + speck * 0.1 + patch_ * 0.09;
      }
    `)
    .replace('#include <opaque_fragment>', `
      {
        vec3 n = normalize(normal);
        vec3 eye = normalize(vViewPosition);
        // two soft steps of light, as in hand-painted animation
        float lum = dot(outgoingLight, vec3(0.299, 0.587, 0.114)) / max(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)), 0.02);
        float band = smoothstep(0.62, 0.72, lum) * 0.1 + smoothstep(0.93, 1.03, lum) * 0.09;
        outgoingLight *= 0.9 + band;
        outgoingLight = mix(outgoingLight * vec3(0.93, 0.94, 1.08), outgoingLight, smoothstep(0.55, 0.95, lum));
        float rim = pow(1.0 - abs(dot(n, eye)), 3.0);
        outgoingLight += rim * diffuseColor.rgb * vec3(0.5, 0.42, 0.36);
        if (abs(vKind - 1.0) < 0.5) {
          float shine = pow(max(dot(reflect(-eye, n), normalize(vec3(-0.35, 0.65, 0.68))), 0.0), 18.0);
          float sweep = smoothstep(0.96, 1.0, sin((vSpot.x + vSpot.y) * 1.3 - wind * 0.9));
          outgoingLight += shine * 0.45 + sweep * 0.16;
        }
      }
      #include <opaque_fragment>
    `);
};

// The compressed file stores small integers; turn them back into plain floats in metres.
function floats(attribute, size) {
  const out = new Float32Array(attribute.count * size);
  for (let i = 0; i < attribute.count; i++) {
    for (let k = 0; k < size; k++) out[i * size + k] = attribute.getComponent(i, k);
  }
  return new THREE.BufferAttribute(out, size);
}

export function library() {
  const parts = new Map();
  return {
    async load(url) {
      const gltf = await loader.loadAsync(url);
      gltf.scene.updateMatrixWorld(true);
      for (const node of gltf.scene.children) {
        const mesh = node.isMesh ? node : node.getObjectByProperty('isMesh', true);
        const origin = new THREE.Vector3().fromArray(node.userData.origin ?? [0, 0, 0]);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', floats(mesh.geometry.attributes.position, 3));
        geometry.setAttribute('normal', floats(mesh.geometry.attributes.normal, 3));
        geometry.setAttribute('color', floats(mesh.geometry.attributes.color, 3));
        const uv = mesh.geometry.attributes.uv;
        geometry.setAttribute('sway', uv ? floats(uv, 2) : new THREE.BufferAttribute(new Float32Array(uv ? 0 : mesh.geometry.attributes.position.count * 2), 2));
        geometry.setIndex(mesh.geometry.index);
        geometry.applyMatrix4(mesh.matrixWorld).translate(-origin.x, -origin.y, -origin.z);
        const meta = node.userData.meta ? JSON.parse(node.userData.meta) : null;
        parts.set(node.name, { geometry, origin, meta });
      }
    },
    has: (name) => parts.has(name),
    geometry: (name) => parts.get(name).geometry,
    meta: (name) => parts.get(name).meta,
    mesh(name, material = painted) {
      const { geometry, origin } = parts.get(name);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.copy(origin);
      return mesh;
    },
  };
}

export function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Soft round dot used for glows, sparkles and contact shadows. */
export const dotTexture = () => canvasTexture(64, 64, (x) => {
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
});

export const smooth = (a, b, v) => THREE.MathUtils.smoothstep(v, a, b);
