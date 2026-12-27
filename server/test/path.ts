// Lets fake players walk around buildings: from every point, the way to a goal.
import type { CollisionWorld } from '../../shared/collision.ts';
import type { PlayZone } from '../../shared/zones.ts';
import { TASKS, TASK_RANGE } from '../../shared/tasks.ts';

const X0 = -385, Z0 = -215, S = 1, W = 450, H = 465; // the part of the campus that holds all zones

export class Paths {
  private free: Uint8Array;
  private far = new Map<string, Int32Array>();

  /** Of one zone; give the fenced world. */
  constructor(world: CollisionWorld, zone: PlayZone) {
    // Two half-steps apart, so a straight line between neighbours is free too.
    const f = (i: number, j: number) => world.isFree(X0 + i * S, Z0 + j * S);
    this.free = Uint8Array.from({ length: W * H }, (_, k) => {
      const i = k % W, j = (k / W) | 0;
      return +(f(i, j) && f(i + 0.5, j) && f(i, j + 0.5) && f(i - 0.5, j) && f(i, j - 0.5));
    });
    for (const { id, at } of TASKS.filter((t) => t.zone === zone.id)) this.far.set(id, this.flood(at[0], at[1]));
  }

  private flood(x: number, z: number) {
    const far = new Int32Array(W * H).fill(-1), queue: number[] = [];
    const r = Math.ceil(TASK_RANGE / S), ci = Math.round((x - X0) / S), cj = Math.round((z - Z0) / S);
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
      const k = j * W + i;
      if (this.free[k] && Math.hypot(X0 + i * S - x, Z0 + j * S - z) < TASK_RANGE - 0.4) { far[k] = 0; queue.push(k); }
    }
    for (let q = 0; q < queue.length; q++) for (const d of [1, -1, W, -W]) {
      const k = queue[q] + d;
      if (k >= 0 && k < W * H && this.free[k] && far[k] < 0) { far[k] = far[queue[q]] + 1; queue.push(k); }
    }
    return far;
  }

  /** Metres to walk, or -1 if there is no way. */
  distance(x: number, z: number, task: string) {
    const k = this.near(x, z, this.far.get(task)!);
    return k < 0 ? -1 : this.far.get(task)![k] * S;
  }
  private near(x: number, z: number, far: Int32Array) {
    const ci = Math.round((x - X0) / S), cj = Math.round((z - Z0) / S);
    let best = Infinity, at = -1;
    for (let i = ci - 3; i <= ci + 3; i++) for (let j = cj - 3; j <= cj + 3; j++) {
      const k = j * W + i, d = Math.hypot(X0 + i * S - x, Z0 + j * S - z);
      if (i >= 0 && i < W && j >= 0 && j < H && far[k] >= 0 && d < best) { best = d; at = k; }
    }
    return at;
  }
  /** Direction to walk in, or null when there. */
  next(x: number, z: number, task: string): [number, number] | null {
    const far = this.far.get(task)!;
    let k = this.near(x, z, far);
    if (k < 0 || far[k] === 0 && Math.hypot(X0 + (k % W) * S - x, Z0 + ((k / W) | 0) * S - z) < 0.5) return null;
    for (const d of [1, -1, W, -W]) if (far[k + d] >= 0 && far[k + d] < far[k]) { k += d; break; }
    const dx = X0 + (k % W) * S - x, dz = Z0 + ((k / W) | 0) * S - z, d = Math.hypot(dx, dz) || 1;
    return [dx / d, dz / d];
  }
}
