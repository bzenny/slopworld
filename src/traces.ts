// Small unexplained things in the world. Nothing here is named, listed in the journal or mentioned in the help. No DOM.
// Rules: never a face, never a word spoken, never a name.
import { Entity, walkable } from './defs';
import type { Game } from './game';
import { DIRS8, hashSeed } from './rng';

export interface Traces { gone: number[]; }   // ridge tiles whose watcher has left

/** Up to three edge-of-the-range mountain tiles; the first overlooks the Great Cave. */
export function posts(g: Game): number[] {
  const c = g.continent, ow = c.overworld, W = ow.w, out: number[] = [];
  const ridge: number[] = [];
  for (let y = 2; y < ow.h - 2; y++) for (let x = 2; x < W - 2; x++) {
    if (ow.tiles[y * W + x] !== 'ow_mountain') continue;
    if (DIRS8.some(([dx, dy]) => walkable(ow.tiles[(y + dy) * W + x + dx]))) ridge.push(y * W + x);
  }
  const far = (i: number, x: number, y: number) => Math.hypot(i % W - x, ((i / W) | 0) - y);
  const rank = (i: number) => hashSeed(g.seed, 'ridge', i);
  const cave = c.entrances.find(e => e.big);
  const over = cave ? ridge.filter(i => far(i, cave.x, cave.y) >= 5 && far(i, cave.x, cave.y) <= 10) : [];
  for (const pool of [over, ridge, ridge]) {
    const i = pool.filter(i => out.every(o => far(i, o % W, (o / W) | 0) > 30)).sort((a, b) => rank(a) - rank(b))[0];
    if (i !== undefined) out.push(i);
  }
  return out;
}
/** Where someone is standing right now: in sight, but never close. */
export function watcher(g: Game): number | null {
  if (g.map !== g.continent.overworld) return null;
  const W = g.map.w;
  for (const i of g.posts) if (!g.traces.gone.includes(i) && g.visible.has(i) && Math.hypot(i % W - g.player.x, ((i / W) | 0) - g.player.y) >= 5) return i;
  return null;
}
/** Come near and there is no one there. */
export function tracesUpdate(g: Game) {
  if (g.map !== g.continent.overworld) return;
  const W = g.map.w;
  for (const i of g.posts) {
    if (g.traces.gone.includes(i) || !g.visible.has(i) || Math.hypot(i % W - g.player.x, ((i / W) | 0) - g.player.y) >= 5) continue;
    g.traces.gone.push(i);
    g.log('There is no one on the ridge. For a moment one point of gold hangs in the air where they stood.', '#ffb743');
  }
}
/** One gravestone in each world belongs to no ruler. */
export function blankStone(g: Game, x: number, y: number): boolean {
  const ow = g.continent.overworld, W = ow.w, tombs = g.continent.entrances.filter(e => e.theme === 'tomb');
  const all = [...ow.tiles.keys()].filter(i => ow.tiles[i] === 'ow_gravestone');
  const wild = all.filter(i => !tombs.some(t => Math.max(Math.abs(t.x - i % W), Math.abs(t.y - ((i / W) | 0))) <= 3));   // a ruler's own stones keep their text
  return wild.sort((a, b) => hashSeed(g.seed, 'stone', a) - hashSeed(g.seed, 'stone', b))[0] === y * W + x;
}
export const STONE = 'No name on this one, and no years. Only a four-pointed star, cut deep. The stone is warm.';
/** About one townsperson in ten has seen something. */
export const sighting = (g: Game, e: Entity): string | null => hashSeed(g.seed, 'sighting', e.uid) % 10 ? null
  : ['"There is someone up on the ridges some nights. One light. It never comes down."', '"My brother waved to a traveller on the high rocks. They did not wave back. He says there was no face, only a light."', '"I followed a lantern once, out past the walls. I walked till dawn and it was never any closer."'][hashSeed(g.seed, 'saw', e.uid) % 3];
