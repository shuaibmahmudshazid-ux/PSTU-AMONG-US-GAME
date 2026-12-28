import * as THREE from 'three';
import { character } from './characters.ts';
import { SUN } from './sky.ts';

const SIZE = 0.78; // people beside doors, trees and roads
const SHADOW = 0.15; // above the grass

/** Three steps of light, like a drawing. */
const steps = new THREE.DataTexture(new Uint8Array([120, 205, 255]), 3, 1, THREE.RedFormat);
steps.needsUpdate = true;

/** The shadow of a character: its own shape, pressed flat onto the ground away from the sun. Much cheaper than a shadow map in every frame. */
const flatShadow = (floor: { value: number }, light: { value: number }) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ground: floor, light, sun: { value: SUN } },
  stencilWrite: true, stencilRef: 0, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.IncrementStencilOp, stencilFuncMask: 0x0f, stencilWriteMask: 0x0f, // the upper bits belong to ground.ts
  vertexShader: `uniform float ground; uniform vec3 sun; varying float vFar;
    void main() {
      vec4 p = modelMatrix * vec4(position, 1.0);
      float h = max(p.y - ground, 0.0), stretch = length(sun.xz) / max(sun.y, 0.05);
      p.xz -= normalize(sun.xz + 1e-5) * h * min(stretch, 3.6);
      p.y = ground + ${SHADOW.toFixed(2)}; vFar = h;
      gl_Position = projectionMatrix * viewMatrix * p;
    }`,
  fragmentShader: 'uniform float light; varying float vFar; void main() { gl_FragColor = vec4(0.01, 0.015, 0.03, (0.46 - 0.09 * min(vFar, 2.0)) * light); }', // softer away from the feet
});

/** One of the characters, facing +z at rotation 0. */
export class PlayerModel {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private material = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: steps });
  private limbs: THREE.Mesh[] = [];
  private phase = 0;
  private shadow: THREE.Mesh;
  private cast: THREE.Mesh[] = [];
  private floor = { value: 0 };
  private light = { value: 1 };
  private flat = flatShadow(this.floor, this.light);
  private dip = 0;      // knees bend after landing
  private flying = 0;   // highest point of the current jump

  constructor(color = 0xe4572e, look = 0) {
    const { body, leg, arm } = character(look, color);
    this.body.add(new THREE.Mesh(body, this.material));
    for (const [g, x, y] of [[leg, -0.115, 0.43], [leg, 0.115, 0.43], [arm, 0.235, 0.84], [arm, -0.235, 0.84]] as const) {
      const m = new THREE.Mesh(g, this.material);
      m.position.set(x, y, 0);
      this.body.add(m); this.limbs.push(m);
    }
    this.limbs[2].rotation.z = 0.32; this.limbs[3].rotation.z = -0.32; // clear of wide skirts and capes
    const shadow = this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.14, depthWrite: false })); // only the feet; the rest is the cast shadow
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = SHADOW / SIZE;
    this.root.add(this.body, shadow); this.root.scale.setScalar(SIZE);
    for (const part of [this.body.children[0] as THREE.Mesh, ...this.limbs]) {
      const m = new THREE.Mesh(part.geometry, this.flat);
      m.frustumCulled = false; m.renderOrder = 3; m.layers.set(1); // not in the mirror of the ponds
      part.add(m); this.cast.push(m);
    }
  }

  ghost(on: boolean) {
    Object.assign(this.material, { transparent: on, opacity: on ? 0.4 : 1, needsUpdate: true });
    this.shadow.visible = !on; this.shaded(!on);
  }

  /** Far away the shape of the shadow cannot be made out. */
  shaded(on: boolean) { for (const m of this.cast) m.visible = on; }

  /** Inside the shadow of a building there is hardly any of one's own. */
  sunlit(on: boolean, dt: number) { this.light.value = THREE.MathUtils.damp(this.light.value, on ? 1 : 0.22, 5, dt); }

  /** Falls over; k goes from 0 to 1. */
  lie(k: number) {
    this.body.rotation.x = -(Math.PI / 2) * k * k;
    this.body.position.y = 0.42 * k;
    this.floor.value = this.root.position.y;
    this.limbs.forEach((l, i) => { l.rotation.z = (i % 2 ? 1 : -1) * (i < 2 ? 0.25 : -1.3) * k; });
  }

  dispose() {
    this.material.dispose(); this.flat.dispose(); this.shadow.geometry.dispose(); (this.shadow.material as THREE.Material).dispose(); // the shapes are shared
  }

  /** air: height of the feet above the ground. */
  update(dt: number, speed: number, heading: number, air = 0) {
    const moving = speed > 0.2;
    if (moving) {
      const diff = Math.atan2(Math.sin(heading - this.root.rotation.y), Math.cos(heading - this.root.rotation.y));
      this.root.rotation.y += diff * (1 - Math.exp(-14 * dt));
      this.phase += dt * (4 + speed * 1.5);
    }
    this.floor.value = this.root.position.y - air;
    const flying = air > 0.04;
    if (flying) this.flying = Math.max(this.flying, air);
    else if (this.flying) { this.dip = Math.min(0.16, this.flying * 0.2); this.flying = 0; }
    this.dip = THREE.MathUtils.damp(this.dip, 0, 9, dt);
    this.shadow.position.y = (SHADOW - air) / SIZE;
    this.shadow.scale.setScalar(1 - Math.min(0.4, air * 0.35));
    const swing = moving ? Math.sin(this.phase) * Math.min(0.9, 0.3 + speed * 0.08) : 0;
    this.limbs.forEach((l, i) => {
      const pose = flying ? [-0.7, 0.45, -1.1, -0.9][i] : i % 2 ? -swing : swing;
      l.rotation.x = THREE.MathUtils.damp(l.rotation.x, pose, 18, dt);
    });
    this.body.rotation.x = THREE.MathUtils.damp(this.body.rotation.x, moving && !flying ? Math.min(0.16, speed * 0.022) : 0, 10, dt); // leans into a run
    this.body.position.y = moving && !flying ? Math.abs(Math.cos(this.phase)) * 0.05 : 0;
    this.body.scale.y = 1 - this.dip;
  }
}
