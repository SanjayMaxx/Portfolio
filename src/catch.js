// The catch: he hops over, swings his butterfly net, scoops the bug up and lets
// it vanish in a burst of little green ticks.
import * as THREE from 'three';
import gsap from 'gsap';

const HANDLE = 1.26; // net centre above the grip, see tool__net in blender/anime.py
const SIZE = 1.5;
const GRIP = 1.45; // grip height above the road
const REACH = HANDLE * SIZE;

export function makeCatcher(lib, scene, { onSwing, onDone, onHit, burst }) {
  const net = new THREE.Group();
  const swing = new THREE.Group();
  swing.add(lib.mesh('tool__net'));
  net.add(swing);
  net.visible = false;
  scene.add(net);

  const hoop = new THREE.Object3D();
  hoop.position.set(0, REACH, 0);
  swing.add(hoop);
  const at = new THREE.Vector3();
  const state = { busy: false, move: 0, hop: 0, angle: 0 };
  const stand = new THREE.Vector3();
  const target = new THREE.Vector3();
  let prey = null;
  let carrying = false;

  return {
    get busy() { return state.busy; },
    /** Where the action is, for the camera. */
    get target() { return target; },
    /** `from` is where he stands on the road, in world space. */
    start(bug, from) {
      if (state.busy) return false;
      state.busy = true;
      prey = bug;
      bug.grab();
      bug.root.getWorldPosition(target);
      const floor = target.y;
      target.y += bug.height;
      // Aim the hoop at the bug: the swing angle fixes how far away he has to stand.
      const angle = Math.acos(THREE.MathUtils.clamp((target.y - GRIP) / REACH, -0.8, 0.8));
      const away = new THREE.Vector3(from.x - target.x, 0, from.z - target.z).normalize();
      stand.copy(target).addScaledVector(away, Math.sin(angle) * REACH).setY(floor);
      net.rotation.y = Math.atan2(-away.x, -away.z);
      carrying = false;
      gsap.timeline()
        .to(state, { move: 1, duration: 0.42, ease: 'power1.inOut' })
        .to(state, { hop: 1, duration: 0.42, ease: 'none' }, 0)
        .add(() => { net.visible = true; state.angle = -0.2; }, 0.22)
        .to(state, { angle: -1.0, duration: 0.22, ease: 'power2.out' }, 0.3)
        .add(onSwing, 0.55)
        .to(state, { angle, duration: 0.2, ease: 'power3.in' }, 0.55)
        .add(() => { carrying = true; onHit(); }, 0.75)
        .to(state, { angle: 0.72, duration: 0.55, ease: 'back.out(1.4)' }, 0.95)
        .add(() => {
          hoop.getWorldPosition(at);
          burst(at);
          carrying = false;
          bug.finish();
          onDone(bug);
        }, 1.75)
        .add(() => { net.visible = false; }, 2.15)
        .to(state, { move: 0, duration: 0.42, ease: 'power1.inOut' }, 2.15)
        .fromTo(state, { hop: 0 }, { hop: 1, duration: 0.42, ease: 'none', immediateRender: false }, 2.15)
        .add(() => { state.busy = false; });
      return true;
    },
    /**
     * Called every frame after the walk has placed the avatar. Moves him toward the
     * bug and returns the direction he should face, or null when idle.
     */
    apply(avatar) {
      if (!state.busy) return null;
      const road = avatar.position;
      road.lerp(stand, state.move);
      road.y += Math.sin(Math.min(state.hop, 1) * Math.PI) * 0.8;
      const face = Math.atan2(target.x - avatar.position.x, target.z - avatar.position.z);
      net.position.set(avatar.position.x, avatar.position.y + GRIP, avatar.position.z);
      net.scale.setScalar(1);
      swing.rotation.x = state.angle;
      swing.children[0].scale.setScalar(SIZE);
      if (carrying) {
        net.updateMatrixWorld(true);
        hoop.getWorldPosition(at);
        prey.root.parent.worldToLocal(at);
        prey.root.position.set(at.x, at.y - prey.height, at.z);
        prey.body.rotation.y += 0.25;
      }
      return { face, hopping: state.hop > 0.02 && state.hop < 0.98, cheering: state.angle < 0.9 && state.move > 0.9 && !net.visible };
    },
  };
}
