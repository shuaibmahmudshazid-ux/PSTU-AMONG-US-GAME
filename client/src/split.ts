import * as THREE from 'three';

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
