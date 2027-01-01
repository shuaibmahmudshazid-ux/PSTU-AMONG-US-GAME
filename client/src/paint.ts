import * as THREE from 'three';
import { campusEnvMap } from './pbr.ts';

type R = [number, number];
/** Collects simple coloured shapes into one mesh. `at` moves and turns everything painted after it. */
export class Painter {
  private pos: number[] = [];
  private color: number[] = [];
  private m = new THREE.Matrix4();

  /** Local frame: x = along the front, z = outwards; a = direction the front faces. */
  at(x: number, z: number, a = 0, y = 0) { this.m.makeRotationY(a).setPosition(x, y, z); return this; }

  add(g: THREE.BufferGeometry, hex: number) {
    const flat = (g.index ? g.toNonIndexed() : g).applyMatrix4(this.m), p = flat.attributes.position, c = new THREE.Color(hex);
    for (let i = 0; i < p.count; i++) { this.pos.push(p.getX(i), p.getY(i), p.getZ(i)); this.color.push(c.r, c.g, c.b); }
  }
  box(x: R, y: R, z: R, hex: number) {
    this.add(new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]).translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2), hex);
  }
  /** Box with chamfered bevel edges that catch specular sunlight instead of razor-sharp 90° corners. */
  bevelBox(x: R, y: R, z: R, hex: number, bevel = 0.025) {
    const w = x[1] - x[0], h = y[1] - y[0], d = z[1] - z[0];
    const b = Math.min(bevel, Math.abs(w) * 0.22, Math.abs(h) * 0.22, Math.abs(d) * 0.22);
    if (b < 0.004) { this.box(x, y, z, hex); return; }
    const iw = w - b * 2, ih = h - b * 2, id = d - b * 2;
    const shape = new THREE.Shape();
    shape.moveTo(-iw / 2, -ih / 2);
    shape.lineTo(iw / 2, -ih / 2);
    shape.lineTo(iw / 2, ih / 2);
    shape.lineTo(-iw / 2, ih / 2);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: id, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1 });
    g.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2 - id / 2);
    this.add(g, hex);
  }
  drum(x: number, z: number, r0: number, r1: number, y: R, hex: number, sides = 10) {
    this.add(new THREE.CylinderGeometry(r1, r0, y[1] - y[0], sides).translate(x, (y[0] + y[1]) / 2, z), hex);
  }
  ball(x: number, y: number, z: number, r: number, hex: number, detail = 0) {
    this.add(new THREE.IcosahedronGeometry(r, detail).translate(x, y, z), hex);
  }
  rod(a: number[], b: number[], r: number, hex: number, sides = 5) {
    const p = new THREE.Vector3().fromArray(a), dir = new THREE.Vector3().fromArray(b).sub(p), g = new THREE.CylinderGeometry(r, r, dir.length(), sides);
    const mid = p.clone().addScaledVector(dir, 0.5);
    this.add(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())).translate(mid.x, mid.y, mid.z), hex);
  }
  quad(a: number[], b: number[], c: number[], d: number[], hex: number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    this.add(g, hex);
  }

  mesh(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, roughness: 0.66, metalness: 0.08, envMap: campusEnvMap(), envMapIntensity: 0.45,
    }));
  }
}
