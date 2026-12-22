import * as ROT from 'rot-js';

export const RNG = ROT.RNG;

/** FNV-1a string hash -> positive int seed */
export function hashSeed(...parts: (string | number)[]): number {
  let h = 2166136261;
  const s = parts.join('|');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) || 1;
}

/** Run fn with the global rot.js RNG seeded deterministically, then restore the previous RNG state. */
export function withSeed<T>(seed: number, fn: () => T): T {
  const saved = RNG.getState();
  RNG.setSeed(seed);
  try { return fn(); } finally { RNG.setState(saved); }
}

export const int = (a: number, b: number) => RNG.getUniformInt(a, b);
export const chance = (p: number) => RNG.getUniform() < p;
export const pick = <T>(arr: T[]): T => arr[Math.floor(RNG.getUniform() * arr.length)];

export function weighted(table: [string, number, number][], depth: number): string {
  const opts: Record<string, number> = {};
  for (const [id, min, w] of table) if (depth >= min) opts[id] = (opts[id] ?? 0) + w;
  return RNG.getWeightedValue(opts) as string;
}

export const DIRS8: [number, number][] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

/** BFS distances over walkable cells from (sx,sy); -1 = unreachable. 8-dir. */
export function bfs(w: number, h: number, pass: (x: number, y: number) => boolean, sx: number, sy: number): Int32Array {
  const dist = new Int32Array(w * h).fill(-1);
  const q = new Int32Array(w * h);
  let qh = 0, qt = 0;
  dist[sy * w + sx] = 0; q[qt++] = sy * w + sx;
  while (qh < qt) {
    const i = q[qh++], x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of DIRS8) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (dist[ni] >= 0 || !pass(nx, ny)) continue;
      dist[ni] = dist[i] + 1; q[qt++] = ni;
    }
  }
  return dist;
}
