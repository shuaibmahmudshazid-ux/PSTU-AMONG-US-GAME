// How a player moves. The browser and the server run exactly this, step by step.
import type { CollisionWorld } from './collision.ts';

export const TICK = 1 / 30;             // one movement step, in seconds
export const WALK = 4.5, RUN = 9;       // m/s
const GROUND = 45, AIR = 14;            // m/s²: how fast speed changes; little control in the air
const GRAVITY = 18, JUMP = 6;           // jumps about 0.9 m high: onto a bench, not over a wall
const BODY = 0.7;                       // players closer than this push each other apart
const f = Math.fround;                  // the network sends 32-bit numbers, so everyone calculates with those

export interface Body { x: number; y: number; z: number; vx: number; vy: number; vz: number }
/** One movement step: [number, direction x, direction z, keys]. Directions are whole numbers from -100 to 100. */
export type Step = [seq: number, dx: number, dz: number, keys: number];
export const KEY_RUN = 1, KEY_JUMP = 2;
export const isStep = (v: unknown): v is Step => Array.isArray(v) && v.length === 4 && v.every(Number.isInteger)
  && v[0] >= 0 && v[0] < 2 ** 32 && Math.abs(v[1]) <= 100 && Math.abs(v[2]) <= 100 && v[3] >= 0 && v[3] <= 3;

export const place = (b: Body, [x, z]: readonly [number, number]) => { b.x = f(x); b.z = f(z); b.y = b.vx = b.vy = b.vz = 0; };
export const onGround = (world: CollisionWorld, b: Body) => b.vy <= 0 && b.y <= world.floorAt(b.x, b.z, b.y) + 0.001;
/** Where someone slides who stands mostly beside a low thing instead of on it; null if on it, or if something beside it is in the way. */
function slip(world: CollisionWorld, x: number, z: number, y: number): readonly [number, number] | null {
  const edge = y > 0 ? world.offEdge(x, z, y) : null;
  if (!edge) return null;
  const to = world.move(x, z, edge[0] * 0.05, edge[1] * 0.05, y);
  return Math.hypot(to[0] - x, to[1] - z) > 0.01 ? to : null;
}
export const atRest = (world: CollisionWorld, b: Body) => !b.vx && !b.vz && onGround(world, b) && b.y > world.floorAt(b.x, b.z, b.y) - 0.001 && !slip(world, b.x, b.z, b.y);

export function simulate(world: CollisionWorld, b: Body, [, dx, dz, keys]: Step) {
  const ground = onGround(world, b), top = keys & KEY_RUN ? RUN : WALK;
  // Speed goes towards the wanted speed, a bit every step.
  const k = top / Math.max(100, Math.hypot(dx, dz)), gx = dx * k - b.vx, gz = dz * k - b.vz;
  const gap = Math.hypot(gx, gz), part = Math.min(1, ((ground ? GROUND : AIR) * TICK) / (gap || 1));
  let vx = b.vx + gx * part, vz = b.vz + gz * part, vy = ground && keys & KEY_JUMP ? JUMP : b.vy;

  const wx = vx * TICK, wz = vz * TICK;
  let [x, z] = world.move(b.x, b.z, wx, wz, b.y);
  const mx = x - b.x, mz = z - b.z;
  if (Math.hypot(mx - wx, mz - wz) > 0.001) { // hit something: lose the speed that went into it
    const limit = Math.min(1, Math.hypot(wx, wz) / (Math.hypot(mx, mz) || 1)) / TICK;
    vx = mx * limit; vz = mz * limit;
  }
  if (Math.hypot(vx, vz) < 0.05) vx = vz = 0;

  if (ground) [x, z] = slip(world, x, z, b.y) ?? [x, z];

  let y = b.y;
  const floor = world.floorAt(x, z, y);
  if (ground && vy <= 0 && y - floor < 0.1) y = floor; // stays on the ground while walking down a slope
  if (vy > 0 || y > floor) { vy -= GRAVITY * TICK; y += vy * TICK; }
  if (y <= floor) { y = floor; vy = 0; }
  b.x = f(x); b.y = f(y); b.z = f(z); b.vx = f(vx); b.vy = f(vy); b.vz = f(vz);
}

/** Overlapping players slowly slide apart. Soft, so nobody can block a door. */
export function pushApart(world: CollisionWorld, bodies: Body[]) {
  bodies.forEach((a, i) => {
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j], dx = b.x - a.x, dz = b.z - a.z;
      if (Math.abs(dx) >= BODY || Math.abs(dz) >= BODY || Math.abs(a.y - b.y) > 1.5) continue;
      const d = Math.hypot(dx, dz);
      if (d >= BODY - 0.005) continue;
      const push = (BODY - d) * 0.12, ux = d > 0.001 ? dx / d : 1, uz = d > 0.001 ? dz / d : 0;
      for (const [p, s] of [[a, -push], [b, push]] as const) {
        const [x, z] = world.move(p.x, p.z, ux * s, uz * s, p.y);
        p.x = f(x); p.z = f(z);
      }
    }
  });
}

/** Moves the own player at once, and corrects it when the server's answer arrives. */
export class Predictor implements Body {
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0; seq = 0;
  private pending: Step[] = [];
  world: CollisionWorld; // changes with the zone
  constructor(world: CollisionWorld) { this.world = world; }

  get resting() { return atRest(this.world, this); }

  /** Forget everything about an earlier room. */
  reset() { this.pending = []; this.seq = 0; this.y = this.vx = this.vy = this.vz = 0; }

  /** `answer`: a server will confirm this step. */
  step(dx: number, dz: number, keys: number, answer = true): Step {
    const s: Step = [++this.seq, Math.round(dx * 100), Math.round(dz * 100), keys];
    if (answer) this.pending.push(s);
    if (this.pending.length > 90) this.pending.shift();
    simulate(this.world, this, s);
    return s;
  }

  /** The server's result after step `seq`. Returns how far off the prediction was. */
  confirm(p: Body & { seq: number }): number {
    const { x, y, z } = this;
    this.x = p.x; this.y = p.y; this.z = p.z; this.vx = p.vx; this.vy = p.vy; this.vz = p.vz;
    this.seq = Math.max(this.seq, p.seq);
    this.pending = this.pending.filter((s) => s[0] > p.seq);
    for (const s of this.pending) simulate(this.world, this, s);
    return Math.hypot(this.x - x, this.y - y, this.z - z);
  }
}
