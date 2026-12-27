import * as THREE from 'three';
import type { Rect } from '../../shared/zones.ts';
import { clock } from './sky.ts';

const HEIGHT = 3.4;

/** The edge of the zone being played: a wall of light that only shows when someone comes near. */
export class ZoneFence {
  private mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private shown = '';

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { time: clock, me: { value: new THREE.Vector2() }, reach: { value: 40 } },
      vertexShader: `varying vec3 at; varying float along; attribute float run;
        void main() { at = position; along = run; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float time, reach; uniform vec2 me; varying vec3 at; varying float along;
        void main() {
          float near = 1.0 - smoothstep(reach * 0.2, reach, distance(at.xz, me)), up = at.y / ${HEIGHT.toFixed(1)};
          float stripe = smoothstep(0.42, 0.5, abs(fract((along + at.y) * 0.5 - time * 0.15) - 0.5));
          float foot = 1.0 - smoothstep(0.0, 0.08, up);
          gl_FragColor = vec4(mix(vec3(1.0, 0.55, 0.1), vec3(1.0, 0.85, 0.35), up), near * (foot * 0.8 + (0.16 + stripe * 0.5) * (1.0 - up)));
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 5;
    scene.add(this.mesh);
  }

  /** Every frame. `far`: seen from high above. */
  update(rect: Rect | null, x: number, z: number, far: boolean) {
    this.mesh.visible = !!rect;
    if (!rect) return;
    const { uniforms } = this.mesh.material;
    uniforms.me.value.set(x, z); uniforms.reach.value = far ? 3000 : 40;
    if (this.shown === rect.join()) return;
    this.shown = rect.join();
    const [x0, z0, x1, z1] = rect, corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], pos: number[] = [], run: number[] = [], index: number[] = [];
    let far0 = 0;
    corners.forEach(([cx, cz], i) => {
      if (i) far0 += Math.hypot(cx - corners[i - 1][0], cz - corners[i - 1][1]);
      pos.push(cx, 0, cz, cx, HEIGHT, cz); run.push(far0, far0);
      if (i) { const a = i * 2; index.push(a - 2, a, a - 1, a - 1, a, a + 1); }
    });
    const g = this.mesh.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('run', new THREE.Float32BufferAttribute(run, 1)); g.setIndex(index);
  }
}
