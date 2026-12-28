import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CELL = 120;       // meters; smaller pieces hide more, but each one in view is a draw call
const WORTH = 2000;     // triangles; below that one draw call for all is cheaper
const WIDE = 90;        // meters; what stands in one place is culled well enough as it is

/**
 * Cuts the big meshes that reach over the whole campus into square pieces, so that what lies behind the camera is not
 * worked out. The triangles stay exactly the same. Only for solid things that never move: the layers of the ground are
 * painted over each other in a fixed order, and have to stay whole.
 */
export function splitWide(scene: THREE.Scene) {
  const wide: THREE.Mesh[] = [];
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || o.matrixAutoUpdate || !o.frustumCulled || o.children.length || o.renderOrder || Array.isArray(o.material)) return;
    const m = o.material as THREE.Material, g = o.geometry as THREE.BufferGeometry;
    if (m.transparent || !m.depthWrite || (g.index ?? g.attributes.position).count < WORTH * 3) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (g.boundingSphere!.radius > WIDE) wide.push(o);
  });
  for (const mesh of wide) {
    for (const geometry of pieces(mesh)) {
      const part = new THREE.Mesh(geometry, mesh.material);
      part.name = mesh.name; part.castShadow = mesh.castShadow; part.receiveShadow = mesh.receiveShadow; part.layers.mask = mesh.layers.mask;
      part.matrix.copy(mesh.matrix); part.matrix.decompose(part.position, part.quaternion, part.scale); part.matrixAutoUpdate = false;
      mesh.parent!.add(part); part.updateMatrixWorld(true);
    }
    mesh.removeFromParent(); mesh.geometry.dispose();
  }
}

function pieces(mesh: THREE.Mesh): THREE.BufferGeometry[] {
  const from = mesh.geometry, { position } = from.attributes, index = from.index, count = (index ?? position).count, vertex = (i: number) => (index ? index.getX(i) : i);
  const cells = new Map<string, number[]>(), v = new THREE.Vector3(), middle = new THREE.Vector3();
  for (let i = 0; i < count; i += 3) {
    middle.set(0, 0, 0);
    for (let k = 0; k < 3; k++) middle.add(v.fromBufferAttribute(position, vertex(i + k)));
    middle.divideScalar(3).applyMatrix4(mesh.matrixWorld);
    const key = `${Math.floor(middle.x / CELL)},${Math.floor(middle.z / CELL)}`, list = cells.get(key);
    if (list) list.push(vertex(i), vertex(i + 1), vertex(i + 2)); else cells.set(key, [vertex(i), vertex(i + 1), vertex(i + 2)]);
  }
  return [...cells.values()].map((corners) => {
    // Only the points this piece uses, each of them once
    const place = new Map<number, number>(), order = corners.map((c) => { let n = place.get(c); if (n === undefined) place.set(c, n = place.size); return n; }), used = [...place.keys()];
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(from.attributes) as [string, THREE.BufferAttribute][]) {
      const { itemSize, array, normalized } = a, data = new (array.constructor as Float32ArrayConstructor)(used.length * itemSize);
      used.forEach((c, i) => { for (let k = 0; k < itemSize; k++) data[i * itemSize + k] = array[c * itemSize + k]; });
      g.setAttribute(name, new THREE.BufferAttribute(data, itemSize, normalized));
    }
    g.setIndex(order); g.computeBoundingSphere();
    return g;
  });
}

const PLOT = 70; // meters; things closer together than this are drawn at once

/**
 * Joins small things of one material that stand near each other: a slow processor needs far longer to give an order to
 * the graphics card than the card needs for a few more triangles. Only for solid things that never move.
 */
export function joinNear(scene: THREE.Scene) {
  const plots = new Map<string, THREE.Mesh[]>(), at = new THREE.Vector3();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || o.matrixAutoUpdate || !o.visible || !o.frustumCulled || o.children.length || o.name || o.renderOrder || Array.isArray(o.material)) return;
    const m = o.material as THREE.Material, g = o.geometry as THREE.BufferGeometry;
    if (m.transparent || !m.depthWrite || g.groups.length || Object.keys(g.morphAttributes).length || o.matrixWorld.determinant() <= 0) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (g.boundingSphere!.radius > PLOT / 2) return;
    at.copy(g.boundingSphere!.center).applyMatrix4(o.matrixWorld);
    const shape = Object.entries(g.attributes).map(([n, a]) => `${n}${a.itemSize}${a.array.constructor.name}${a.normalized}`).sort().join();
    const key = [m.uuid, o.castShadow, o.receiveShadow, o.layers.mask, Math.floor(at.x / PLOT), Math.floor(at.z / PLOT), shape].join('|'), list = plots.get(key);
    if (list) list.push(o); else plots.set(key, [o]);
  });
  for (const list of plots.values()) {
    if (list.length < 2) continue;
    const parts = list.map((o) => { const g = o.geometry.clone().applyMatrix4(o.matrixWorld); return g.index ? g.toNonIndexed() : g; }), whole = mergeGeometries(parts);
    if (!whole) continue;
    const [first] = list, mesh = new THREE.Mesh(whole, first.material);
    mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.layers.mask = first.layers.mask; mesh.matrixAutoUpdate = false;
    whole.computeBoundingSphere(); scene.add(mesh); mesh.updateMatrixWorld(true);
    for (const o of list) o.removeFromParent();
  }
}

/** Leaves out what is so far away that it would be a dot of a pixel or two. */
export class Tiny {
  private things: { mesh: THREE.Mesh; at: THREE.Vector3; radius: number }[] = [];

  constructor(scene: THREE.Scene) {
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || o.matrixAutoUpdate || !o.visible || !o.frustumCulled || o.name || (o.material as THREE.Material).depthWrite === false) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const { center, radius } = o.geometry.boundingSphere!, size = radius * o.matrixWorld.getMaxScaleOnAxis();
      if (size < 12) this.things.push({ mesh: o, at: center.clone().applyMatrix4(o.matrixWorld), radius: size });
    });
  }

  /** `least`: radius divided by distance. 0 shows everything. */
  hide(from: THREE.Vector3, least: number) {
    for (const { mesh, at, radius } of this.things) {
      const seen = radius / Math.max(at.distanceTo(from), 0.01); // not at the same place it came: nothing flickers on the border
      mesh.visible = seen > (mesh.visible ? least : least * 1.15);
    }
  }
}
