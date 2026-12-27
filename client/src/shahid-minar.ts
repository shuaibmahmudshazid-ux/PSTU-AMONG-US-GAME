import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameMap, Pt } from '../../shared/map.ts';
import { MINAR, minarPose } from '../../shared/shahid-minar.ts';
import { brickTexture } from './textures.ts';

const RED = 0xd8232a, STEEL = 0xc4cacd;

/** The three curved walls, seen from the front. Each edge runs from the ground up to the tip. */
const WALLS: { left: Pt[]; right: Pt[]; z: number; hole?: Pt[] }[] = [
  {
    z: -0.05,
    left: [[-2.45, 0], [-2.42, 2.2], [-2.55, 5.0]],
    right: [[-1.4, 0], [-1.45, 0.5], [-1.93, 1.85], [-2.18, 3.5], [-2.3, 5.1]],
  },
  {
    z: -0.35,
    left: [[-1.1, 0], [-1.05, 0.45], [-0.5, 1.35], [-0.1, 2.5], [0.1, 3.8], [0.25, 5.05]],
    right: [[0.8, 0], [0.72, 2.5], [0.6, 5.2]],
  },
  {
    z: 0.4,
    left: [[-0.95, 0], [-0.85, 0.5], [0, 1.2], [0.85, 2.0], [1.55, 3.05], [2.05, 4.2], [2.45, 5.4], [2.8, 6.05]],
    right: [[3.17, 0], [3.1, 2.85], [2.95, 4.8], [2.9, 6.05]],
    hole: [[1.4, 0.7], [2.1, 0.7], [2.1, 1.8]],
  },
];
const THICKNESS = 0.55, TIP = 0.26;

const smooth = (pts: Pt[]) => new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(20);

export function createShahidMinar(map: GameMap): THREE.Group | null {
  const pose = minarPose(map);
  if (!pose) return null;
  const group = new THREE.Group();
  group.position.set(pose.at[0], 0, pose.at[1]);
  group.rotation.y = pose.angle;

  const bricks: THREE.BufferGeometry[] = [], solids: THREE.BufferGeometry[] = [];
  const scaleUv = (g: THREE.BufferGeometry, u: number, v: number, from = 0, to = g.attributes.uv.count) => {
    for (let i = from; i < to; i++) g.attributes.uv.setXY(i, g.attributes.uv.getX(i) * u, g.attributes.uv.getY(i) * v);
  };
  const solid = (g: THREE.BufferGeometry, color: number) => {
    const flat = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(color), n = flat.attributes.position.count;
    flat.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    solids.push(flat);
  };

  // Oval steps.
  for (let i = 0; i < MINAR.steps; i++) {
    const rx = MINAR.radiusX - i * MINAR.stepDepth, rz = MINAR.radiusZ - i * MINAR.stepDepth, h = MINAR.stepHeight;
    const g = new THREE.CylinderGeometry(1, 1, h, 48);
    const side = 49 * 2; // vertices of the curved side come first
    scaleUv(g, Math.PI * (rx + rz), h / 0.6, 0, side);
    scaleUv(g, rx * 2, (rz * 2) / 0.6, side);
    bricks.push(g.scale(rx, 1, rz).translate(0, h * (i + 0.5), 0).toNonIndexed());
  }
  const floor = MINAR.steps * MINAR.stepHeight;

  for (const w of WALLS) {
    const outline = [...smooth(w.left), ...smooth(w.right).reverse()];
    const shape = new THREE.Shape(outline);
    if (w.hole) shape.holes.push(new THREE.Path(w.hole.map(([x, y]) => new THREE.Vector2(x, y))));
    const body = new THREE.ExtrudeGeometry(shape, { depth: THICKNESS, bevelEnabled: false });
    scaleUv(body, 1, 1 / 0.6);
    bricks.push(body.translate(0, floor, w.z - THICKNESS / 2));

    // Red tip: the same outline above a cut line, a little thicker than the wall.
    const cut = Math.max(...outline.map((p) => p.y)) - TIP;
    const tip: THREE.Vector2[] = [];
    outline.forEach((b, i) => {
      const a = outline.at(i - 1)!;
      if (a.y > cut !== b.y > cut) tip.push(a.clone().lerp(b, (cut - a.y) / (b.y - a.y)));
      if (b.y > cut) tip.push(b);
    });
    const mid = tip.reduce((s, p) => s + p.x, 0) / tip.length;
    const grown = tip.map((p) => new THREE.Vector2(p.x + Math.sign(p.x - mid) * 0.015, p.y + (p.y > cut + 0.01 ? 0.015 : 0)));
    solid(new THREE.ExtrudeGeometry(new THREE.Shape(grown), { depth: THICKNESS + 0.02, bevelEnabled: false })
      .translate(0, floor, w.z - THICKNESS / 2 - 0.01), RED);
  }

  // The red sun behind the walls.
  solid(new THREE.CylinderGeometry(0.98, 0.98, 0.1, 40).rotateX(Math.PI / 2).translate(0.55, floor + 2.55, -0.72), RED);

  // Flag poles and rails to the left of the steps.
  const pole = (x: number, z: number, h: number, r: number) => solid(new THREE.CylinderGeometry(r, r, h, 8).translate(x, h / 2, z), STEEL);
  const rail = (x0: number, x1: number, y: number, z: number) =>
    solid(new THREE.CylinderGeometry(0.025, 0.025, x1 - x0, 6).rotateZ(Math.PI / 2).translate((x0 + x1) / 2, y, z), STEEL);
  pole(-5.6, 5.4, 9, 0.06); pole(-8.6, 5.4, 9, 0.06);
  for (const [z, h] of [[4.4, 4.2], [6.2, 3.6]]) {
    pole(-5, z, h, 0.04); pole(-9.2, z, h, 0.04);
    rail(-9.2, -5, h - 0.05, z);
  }

  const add = (parts: THREE.BufferGeometry[], material: THREE.Material) => group.add(new THREE.Mesh(mergeGeometries(parts), material));
  add(bricks, new THREE.MeshLambertMaterial({ map: brickTexture() }));

  // Tall debdaru trees behind the monument.
  const trees: THREE.BufferGeometry[] = [];
  [-3.6, -1.5, 0.6, 2.7, 4.8, 6.9].forEach((x, i) => {
    const h = 6.4 + ((i * 7) % 5) * 0.35, z = -6.6 - (i % 2) * 0.5;
    solid(new THREE.CylinderGeometry(0.1, 0.13, 1, 6).translate(x, 0.5, z), 0x6e5138);
    trees.push(
      new THREE.CylinderGeometry(0.62, 0.85, h * 0.62, 9).translate(x, 0.5 + h * 0.31, z).toNonIndexed(),
      new THREE.ConeGeometry(0.68, h * 0.42, 9).rotateY(0.4).translate(x, h * 0.8, z).toNonIndexed(),
    );
  });
  trees.forEach((t) => t.computeVertexNormals());
  add(trees, new THREE.MeshLambertMaterial({ color: 0x3f7a35 }));
  add(solids, new THREE.MeshLambertMaterial({ vertexColors: true }));
  return group;
}
