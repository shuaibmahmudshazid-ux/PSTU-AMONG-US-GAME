import * as THREE from 'three';
import { character } from './characters.ts';

/** Three steps of light, like a drawing. */
const steps = new THREE.DataTexture(new Uint8Array([120, 205, 255]), 3, 1, THREE.RedFormat);
steps.needsUpdate = true;

/** One of the characters, facing +z at rotation 0. */
export class PlayerModel {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private material = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: steps });
  private limbs: THREE.Mesh[] = [];
  private phase = 0;
  private shadow: THREE.Mesh;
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
    const shadow = this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.28, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    this.root.add(this.body, shadow);
  }

  ghost(on: boolean) {
    Object.assign(this.material, { transparent: on, opacity: on ? 0.4 : 1, needsUpdate: true });
    this.shadow.visible = !on;
  }

  /** Falls over; k goes from 0 to 1. */
  lie(k: number) {
    this.body.rotation.x = -(Math.PI / 2) * k * k;
    this.body.position.y = 0.42 * k;
    this.limbs.forEach((l, i) => { l.rotation.z = (i % 2 ? 1 : -1) * (i < 2 ? 0.25 : -1.3) * k; });
  }

  dispose() {
    this.material.dispose(); this.shadow.geometry.dispose(); (this.shadow.material as THREE.Material).dispose(); // the shapes are shared
  }

  /** air: height of the feet above the ground. */
  update(dt: number, speed: number, heading: number, air = 0) {
    const moving = speed > 0.2;
    if (moving) {
      const diff = Math.atan2(Math.sin(heading - this.root.rotation.y), Math.cos(heading - this.root.rotation.y));
      this.root.rotation.y += diff * (1 - Math.exp(-14 * dt));
      this.phase += dt * (4 + speed * 1.3);
    }
    const flying = air > 0.04;
    if (flying) this.flying = Math.max(this.flying, air);
    else if (this.flying) { this.dip = Math.min(0.16, this.flying * 0.2); this.flying = 0; }
    this.dip = THREE.MathUtils.damp(this.dip, 0, 9, dt);
    this.shadow.position.y = 0.03 - air;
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
