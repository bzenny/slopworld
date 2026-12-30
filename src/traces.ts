// One old statue on the ridge by the Great Cave. It is scenery: no entity, no text, nothing to bump, read or talk to.
// It is never named, and is not in the journal or the help. No DOM.
import { Entity, walkable } from './defs';
import type { Game } from './game';
import { DIRS8, hashSeed } from './rng';

/** The mountain tile the statue stands on (from the seed, not saved): in view of the cave mouth, never in the way. */
export function statueSpot(g: Game): number {
  const c = g.continent, ow = c.overworld, W = ow.w, ridge: number[] = [];
  for (let y = 2; y < ow.h - 2; y++) for (let x = 2; x < W - 2; x++)
    if (ow.tiles[y * W + x] === 'ow_mountain' && DIRS8.some(([dx, dy]) => walkable(ow.tiles[(y + dy) * W + x + dx]))) ridge.push(y * W + x);
  const cave = c.entrances.find(e => e.big);
  const near = cave ? ridge.filter(i => { const d = Math.hypot(i % W - cave.x, ((i / W) | 0) - cave.y); return d >= 3 && d <= 10; }) : [];
  const rank = (i: number) => hashSeed(g.seed, 'ridge', i);
  return (near.length ? near : ridge).sort((a, b) => rank(a) - rank(b))[0] ?? -1;
}
/** About one townsperson in ten mentions it. */
export const sighting = (g: Game, e: Entity): string | null => hashSeed(g.seed, 'sighting', e.uid) % 10 ? null
  : ['"There is a statue up on the ridge, older than the city. Nobody knows who carved it."', '"You know the stone figure in the mountains? The star in its hand never tarnishes."', '"My gran used the old statue on the ridge to find her way home. She said you can see it shine."'][hashSeed(g.seed, 'saw', e.uid) % 3];
