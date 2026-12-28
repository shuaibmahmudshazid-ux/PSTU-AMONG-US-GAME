import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameMap, Pt } from '../../shared/map.ts';
import { MINAR, minarPose } from '../../shared/shahid-minar.ts';
import { campusEnvMap } from './pbr.ts';
import { BushBatch } from './trees.ts';

const CLAY = 0xbd7055, RED = 0xb3241f, SUN = 0xa32c2a, FLOOR = 0xc9b8a6, KERB = 0x9a4a38;

// Right wing from the front. The inner edge sweeps from the low end beside the pillar up to the tip.
const SWEEP: Pt[] = [[0.4, 1.09], [1.17, 1.7], [1.71, 2.5], [2.09, 3.67], [2.39, 5.03], [2.72, 6.12]];
const TIP: Pt = [3.18, 6.6], FOOT = 3.9;
const HOLE: Pt[] = [[1.78, 0.91], [2.2, 1.36], [2.4, 1.9], [2.47, 2.52]]; // its curved side, from the lower corner up

const curve = (pts: Pt[], n = 24) => new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(n);

/** The Shahid Minar: two sail-shaped wings and between them a pillar with the red sun. */
export function createShahidMinar(map: GameMap): THREE.Group | null {
  const pose = minarPose(map);
  if (!pose) return null;
  const group = new THREE.Group();
  group.position.set(pose.at[0], 0, pose.at[1]);
  group.rotation.y = pose.angle;

  const parts: THREE.BufferGeometry[] = [], { thickness: T, turn, inner, pillar: P, height: H, disc, radius } = MINAR;
  /** `fade`: weather darkens the foot and the upper edges a little. */
  const add = (g: THREE.BufferGeometry, hex: number, fade = false) => {
    const flat = g.index ? g.toNonIndexed() : g, p = flat.attributes.position, c = new THREE.Color(hex), color: number[] = [];
    for (let i = 0; i < p.count; i++) { const k = fade ? 0.78 + 0.22 * THREE.MathUtils.smoothstep(p.getY(i), 0, 1.6) : 1; color.push(c.r * k, c.g * k, c.b * k); }
    flat.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    flat.deleteAttribute('uv'); flat.computeVertexNormals();
    parts.push(flat);
  };

  const sweep = curve(SWEEP), hole = curve(HOLE, 12);
  const outline = [new THREE.Vector2(inner, 0), ...sweep, new THREE.Vector2(...TIP), new THREE.Vector2(FOOT, 0)];
  for (const side of [1, -1]) {
    const place = (g: THREE.BufferGeometry) => {
      g.translate(-inner, 0, -T / 2).applyMatrix4(new THREE.Matrix4().makeRotationY(-turn)).translate(inner, 0.05, 0);
      if (side < 0) { // the left wing is its mirror image; the corners of each triangle have to change order too
        g = g.index ? g.toNonIndexed() : g;
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i += 3) {
          const v = [0, 2, 1].map((k) => [-p.getX(i + k), p.getY(i + k), p.getZ(i + k)]);
          v.forEach(([x, y, z], k) => p.setXYZ(i + k, x, y, z));
        }
      }
      return g;
    };
    const shape = new THREE.Shape(outline);
    shape.holes.push(new THREE.Path([...hole, new THREE.Vector2(2.6, 0.91)]));
    add(place(new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 })), CLAY, true);
    // Red tip, a hair thicker than the wing
    const cut = 6.05, onEdge = TIP[0] + ((FOOT - TIP[0]) * (TIP[1] - cut)) / TIP[1];
    const tip = [new THREE.Vector2(2.67, cut), new THREE.Vector2(2.70, 6.15), new THREE.Vector2(TIP[0], TIP[1] + 0.03), new THREE.Vector2(onEdge + 0.03, cut)];
    add(place(new THREE.ExtrudeGeometry(new THREE.Shape(tip), { depth: T + 0.07, bevelEnabled: false }).translate(0, 0, -0.035)), RED);
  }

  // The pillar, and the sun around it: both faces of the disc are free
  add(new THREE.BoxGeometry(P, H - 0.45, P).translate(0, (H - 0.45) / 2 + 0.05, 0), CLAY, true);
  add(new THREE.BoxGeometry(P + 0.03, 0.45, P + 0.03).translate(0, H - 0.18, 0), RED);
  add(new THREE.CylinderGeometry(disc.r, disc.r, P + 0.16, 56).rotateX(Math.PI / 2).translate(0, disc.y, 0), SUN);

  // Round floor with a kerb, level enough to walk on
  add(new THREE.CylinderGeometry(radius, radius, 0.06, 56).translate(0, 0.03, 0), FLOOR);
  add(new THREE.RingGeometry(radius - 0.28, radius, 56).rotateX(-Math.PI / 2).translate(0, 0.068, 0), KERB);

  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.02, envMap: campusEnvMap(), envMapIntensity: 0.28 }));
  group.add(mesh);

  // Low flowers around the floor, open towards the playground and at the back
  const bushes = new BushBatch(), petals = [0xd8352c, 0xf0a020, 0xe0559a];
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2, away = Math.min(Math.abs(Math.sin(a / 2)), Math.abs(Math.cos(a / 2))); // a = 0 is the front
    if (away < 0.3) continue;
    const x = Math.sin(a) * (radius + 0.42), z = Math.cos(a) * (radius + 0.42);
    bushes.bush(x, 0.24, z, 0.34, 0x3b6a2c, 3);
    if (i % 2) bushes.bush(x, 0.47, z, 0.12, petals[i % 3], 2);
  }
  const flowers = bushes.mesh();
  if (flowers) group.add(flowers);
  return group;
}
