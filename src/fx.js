// Short-lived effects: confetti, rain over the ticket island, the warning mark
// over a bug at work, and the soft focus used in close-ups.
import * as THREE from 'three';
import gsap from 'gsap';
import { canvasTexture } from './kit.js';

export function makeConfetti(scene) {
  const tick = new THREE.Shape([[-0.14, 0.01], [-0.09, 0.06], [-0.04, 0.01], [0.09, 0.14], [0.14, 0.09], [-0.04, -0.09]]
    .map((p) => new THREE.Vector2(...p)));
  const shapes = [new THREE.ShapeGeometry(tick), new THREE.CircleGeometry(0.07, 10), new THREE.PlaneGeometry(0.12, 0.08)];
  const COLORS = [0x2f9e6e, 0xd9806f, 0xf2c95c, 0xfffaf0, 0x9c86d0];
  const bits = Array.from({ length: 180 }, (_, i) => {
    const bit = new THREE.Mesh(shapes[i % 3], new THREE.MeshBasicMaterial({ color: COLORS[i % 3 === 0 ? 0 : i % 5], side: THREE.DoubleSide }));
    bit.visible = false;
    scene.add(bit);
    return bit;
  });
  let next = 0;
  return (at, count = 36, size = 1) => {
    for (let i = 0; i < count; i++) {
      const b = bits[next++ % bits.length];
      const a = (i / count) * Math.PI * 2;
      const r = (0.8 + (i % 4) * 0.35) * size;
      gsap.killTweensOf([b.position, b.rotation, b.scale]);
      b.visible = true;
      b.position.copy(at);
      b.scale.setScalar(1.6 * size);
      gsap.timeline({ onComplete: () => { b.visible = false; } })
        .to(b.position, { x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r * 0.7 + 0.7 * size, z: at.z + 0.3 + (i % 3) * 0.2, duration: 0.55, ease: 'power3.out' })
        .to(b.position, { y: `-=${1.1 * size}`, duration: 0.6, ease: 'power1.in' })
        .to(b.rotation, { x: 4 + i, y: 3, z: 5, duration: 1.15, ease: 'none' }, 0)
        .to(b.scale, { x: 0, y: 0, z: 0, duration: 0.3 }, 0.85);
    }
  };
}

export function makeRain(count) {
  const positions = new Float32Array(count * 6);
  const drops = Array.from({ length: count }, (_, i) => ({
    x: (((i * 73) % 100) / 100 - 0.5) * 11, z: (((i * 41) % 100) / 100) * -5 - 0.5, y: (i * 0.618) % 1, speed: 1 + (i % 5) * 0.12,
  }));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xdcebff, transparent: true, opacity: 0.55, depthWrite: false }));
  lines.frustumCulled = false;
  const update = (t) => {
    drops.forEach((d, i) => {
      const y = 6.6 - ((d.y + t * 0.85 * d.speed) % 1) * 6.4;
      positions.set([d.x, y, d.z, d.x - 0.05, y + 0.34, d.z], i * 6);
    });
    geometry.attributes.position.needsUpdate = true;
  };
  return { lines, update };
}

const mark = (text, fill) => new THREE.SpriteMaterial({
  depthTest: false,
  map: canvasTexture(96, 96, (x) => {
    x.fillStyle = fill;
    x.beginPath();
    x.arc(48, 48, 40, 0, 7);
    x.fill();
    x.lineWidth = 7;
    x.strokeStyle = '#fffaf0';
    x.stroke();
    x.fillStyle = '#fffaf0';
    x.font = "700 52px 'DM Sans', sans-serif";
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(text, 48, 52);
  }),
});

/** A red mark that flashes over a bug while it is tampering with the build. */
export function makeAlarm() {
  const sprite = new THREE.Sprite(mark('!', '#d2503f'));
  sprite.renderOrder = 5;
  return sprite;
}

/** Soft focus: everything away from the focus distance blurs a little. */
export function makeFocus(renderer) {
  let target = null;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      image: { value: null }, depth: { value: null }, texel: { value: new THREE.Vector2() },
      focus: { value: 20 }, amount: { value: 0 }, near: { value: 0.5 }, far: { value: 500 },
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D image; uniform sampler2D depth; uniform vec2 texel;
      uniform float focus; uniform float amount; uniform float near; uniform float far; varying vec2 vUv;
      void main() {
        float d = texture2D(depth, vUv).r;
        float z = near * far / (far - d * (far - near));
        float blur = smoothstep(3.0, 22.0, abs(z - focus)) * amount;
        vec3 c = texture2D(image, vUv).rgb;
        if (blur > 0.02) {
          for (int i = 0; i < 12; i++) {
            float a = float(i) * 2.39996;
            float r = sqrt((float(i) + 0.5) / 12.0) * blur * 7.0;
            c += texture2D(image, vUv + vec2(cos(a), sin(a)) * r * texel).rgb;
          }
          c /= 13.0;
        }
        // a gentle darkening at the corners draws the eye in
        c *= 1.0 - amount * 0.22 * smoothstep(0.35, 0.85, length(vUv - 0.5));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
  const size = new THREE.Vector2();
  return (world, view, distance, amount, offscreen) => {
    renderer.getDrawingBufferSize(size);
    if (!target || target.width !== size.x || target.height !== size.y) {
      target?.dispose();
      target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(size.x, size.y) });
    }
    offscreen.value = 1;
    renderer.setRenderTarget(target);
    renderer.render(world, view);
    renderer.setRenderTarget(null);
    offscreen.value = 0;
    const u = material.uniforms;
    u.image.value = target.texture;
    u.depth.value = target.depthTexture;
    u.texel.value.set(1 / size.x, 1 / size.y);
    u.focus.value = distance;
    u.amount.value = amount;
    renderer.render(scene, camera);
  };
}
