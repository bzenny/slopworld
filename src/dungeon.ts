// Themed dungeon levels built from rot.js map generators. Deterministic from seed + entrance id + depth.
import * as ROT from 'rot-js';
import { Entrance, GameMap, LOOT, SPAWNS, THEME, Theme, walkable } from './defs';
import { bookId, History } from './history';
import { bfs, chance, DIRS8, hashSeed, int, pick, weighted, withSeed } from './rng';
import { makeCreature, newMap } from './world';

export const MAX_DEPTH = 3;
export const levelId = (entranceId: string, depth: number) => `${entranceId}:${depth}`;

/** `hist` adds Phase 3 lore (books, the relic); everything before it is unchanged from v0.4. */
export function generateLevel(worldSeed: number, ent: Entrance, depth: number, continentId: number, hist?: History): GameMap {
  return withSeed(hashSeed(worldSeed, ent.id, depth), () => build(ent, depth, continentId, hist));
}

function build(ent: Entrance, depth: number, continentId: number, hist?: History): GameMap {
  const theme: Theme = ent.theme;
  const th = THEME[theme];
  const size: Record<Theme, [number, number]> = { sewer: [64, 40], catacomb: [60, 40], tomb: [40, 28], tunnel: [64, 40], cave: [70, 45] };
  let [W, H] = size[theme];
  if (ent.big) { W = 90; H = 56; }
  const m = newMap(levelId(ent.id, depth), `${ent.name}`, theme, depth, W, H, th.wall);
  m.continentId = continentId;
  const at = (x: number, y: number) => m.tiles[y * W + x];
  const set = (x: number, y: number, t: string) => { m.tiles[y * W + x] = t; };
  const inb = (x: number, y: number) => x > 0 && y > 0 && x < W - 1 && y < H - 1;
  const nearFloor = (x: number, y: number) => DIRS8.some(([dx, dy]) => inb(x + dx, y + dy) && at(x + dx, y + dy) === th.floor);
  type R = { getLeft(): number; getRight(): number; getTop(): number; getBottom(): number; getCenter(): number[]; getDoors(cb: (x: number, y: number) => void): unknown };
  let rooms: R[] = [];
  const dig = (gen: InstanceType<typeof ROT.Map.Digger> | InstanceType<typeof ROT.Map.Uniform>) => { gen.create((x: number, y: number, v: number) => set(x, y, v ? th.wall : th.floor)); rooms = gen.getRooms() as unknown as R[]; };

  switch (theme) {
    case 'sewer': {
      dig(new ROT.Map.Uniform(W, H, { roomWidth: [4, 9], roomHeight: [3, 6], roomDugPercentage: 0.25 }));
      const inRoom = (x: number, y: number) => rooms.some(r => x >= r.getLeft() && x <= r.getRight() && y >= r.getTop() && y <= r.getBottom());
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        if (at(x, y) === th.floor && !inRoom(x, y) && chance(0.6)) set(x, y, 'sewer_sludge');
        else if (at(x, y) === th.wall && nearFloor(x, y) && chance(0.04)) set(x, y, 'pipe');
      }
      break;
    }
    case 'catacomb': {
      dig(new ROT.Map.Digger(W, H, { roomWidth: [3, 7], roomHeight: [3, 5], corridorLength: [2, 7], dugPercentage: 0.35 }));
      for (const r of rooms) {
        r.getDoors((x, y) => { if (chance(0.4)) set(x, y, 'door_closed'); });
        for (let y = r.getTop(); y <= r.getBottom(); y++) for (let x = r.getLeft(); x <= r.getRight(); x++) {
          const edge = x === r.getLeft() || x === r.getRight() || y === r.getTop() || y === r.getBottom();
          if (edge && chance(0.12)) set(x, y, 'coffin');
          else if (chance(0.05)) set(x, y, 'bone_pile');
        }
      }
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (at(x, y) === th.wall && nearFloor(x, y) && chance(0.08)) set(x, y, 'skull_niche');
      break;
    }
    case 'tomb': {
      dig(new ROT.Map.Digger(W, H, { roomWidth: [3, 6], roomHeight: [3, 5], corridorLength: [2, 5], dugPercentage: 0.3 }));
      for (const r of rooms) {
        r.getDoors((x, y) => { if (chance(0.5)) set(x, y, 'door_closed'); });
        const [cx, cy] = r.getCenter();
        if (r.getRight() - r.getLeft() >= 2 && r.getBottom() - r.getTop() >= 2) set(cx, cy, 'sarcophagus');
        if (chance(0.6)) set(r.getLeft(), r.getTop(), 'brazier');
        if (chance(0.6)) set(r.getRight(), r.getBottom(), 'brazier');
      }
      break;
    }
    case 'tunnel': {
      dig(new ROT.Map.Digger(W, H, { roomWidth: [2, 4], roomHeight: [2, 4], corridorLength: [4, 14], dugPercentage: 0.25 }));
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        if (at(x, y) === th.wall && nearFloor(x, y)) { if (chance(0.06)) set(x, y, 'support_beam'); else if (chance(0.015)) set(x, y, 'torch_wall'); }
      }
      break;
    }
    case 'cave': {
      const cell = new ROT.Map.Cellular(W, H);
      cell.randomize(0.5);
      for (let i = 0; i < 4; i++) cell.create();
      cell.connect((x, y, v) => set(x, y, v ? th.floor : th.wall), 1);
      for (let x = 0; x < W; x++) { set(x, 0, th.wall); set(x, H - 1, th.wall); }
      for (let y = 0; y < H; y++) { set(0, y, th.wall); set(W - 1, y, th.wall); }
      const pools = new ROT.Noise.Simplex();
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const t = at(x, y);
        if (t === th.floor) { if (pools.get(x / 8, y / 8) > 0.55) set(x, y, 'cave_water'); else if (chance(0.02)) set(x, y, 'mushroom'); }
        else if (nearFloor(x, y) && chance(0.03)) set(x, y, 'crystal');
      }
      break;
    }
  }

  // stairs: up at a random floor tile in a well-connected region, down at the farthest reachable floor
  const floors: number[] = [];
  for (let i = 0; i < W * H; i++) if (m.tiles[i] === th.floor) floors.push(i);
  const pass = (x: number, y: number) => walkable(at(x, y));
  let dist: Int32Array = new Int32Array(0), start = floors[0], reached = 0;
  for (let attempt = 0; attempt < 10; attempt++) {
    const s = pick(floors);
    const d = bfs(W, H, pass, s % W, (s / W) | 0);
    let n = 0; for (let i = 0; i < d.length; i++) if (d[i] >= 0) n++;
    if (n > reached) { reached = n; dist = d; start = s; }
    if (n > floors.length * 0.5) break;
  }
  m.up = [start % W, (start / W) | 0];
  set(m.up[0], m.up[1], 'stairs_up');
  const reachable: number[] = [];
  let far = start;
  for (let i = 0; i < W * H; i++) if (dist[i] > 0 && m.tiles[i] === th.floor) { reachable.push(i); if (dist[i] > dist[far]) far = i; }
  if (depth < MAX_DEPTH) { m.down = [far % W, (far / W) | 0]; set(m.down[0], m.down[1], 'stairs_down'); }

  // population on reachable floor, away from the arrival stairs
  const free = reachable.filter(i => dist[i] > 5 && m.tiles[i] === th.floor);
  const takeSpot = () => { const k = int(0, free.length - 1); const i = free[k]; free.splice(k, 1); return [i % W, (i / W) | 0] as [number, number]; };
  const nMon = Math.min(free.length >> 2, (ent.big ? 12 : 6) + depth * 3);
  for (let n = 0; n < nMon && free.length; n++) { const [x, y] = takeSpot(); m.entities.push(makeCreature(weighted(SPAWNS[theme], depth), x, y, depth)); }
  if (theme === 'sewer') for (let n = int(1, 3); n > 0 && free.length; n--) { const [x, y] = takeSpot(); m.entities.push(makeCreature('cultist', x, y, depth)); }
  if (theme === 'cave' && ent.big && depth === MAX_DEPTH) {
    const [bx, by] = [far % W, (far / W) | 0];
    m.entities.push(makeCreature('axolotl_king', bx, by, 1));
    for (const [dx, dy] of DIRS8) if (walkable(at(bx + dx, by + dy)) && chance(0.4)) m.items.push({ id: 'gold', x: bx + dx, y: by + dy, qty: int(20, 60) });
  }
  const nItems = int(3, 6) + depth;
  for (let n = 0; n < nItems && free.length; n++) {
    const [x, y] = takeSpot(); const id = weighted(LOOT, depth);
    m.items.push({ id, x, y, qty: id === 'gold' ? int(3, 12) * depth : 1 });
  }
  // chests: placed on floor spots that do not block (all 8 neighbours walkable)
  for (let n = 0, tries = 0; n < int(1, 3) && tries < 200 && free.length; tries++) {
    const [x, y] = takeSpot();
    if (DIRS8.every(([dx, dy]) => walkable(at(x + dx, y + dy)))) { set(x, y, 'chest_closed'); n++; }
  }
  // ---- Phase 3: books in catacombs and tombs; the ruler's relic at the bottom of their tomb ----
  if (!hist?.rulers.length || (theme !== 'catacomb' && theme !== 'tomb')) return m;
  const owner = hist.rulers.find(r => r.tomb === ent.id);
  for (let n = int(1, 2); n > 0 && free.length; n--) {
    const r = owner && chance(0.6) ? owner : pick(hist.rulers);
    const [x, y] = takeSpot(); m.items.push({ id: bookId(hist, r.id, int(0, r.events.length - 1)), x, y, qty: 1 });
  }
  if (!owner || depth !== MAX_DEPTH) return m;
  const open = (i: number) => m.tiles[i] === th.floor && dist[i] > 0 && !m.items.some(it => it.y * W + it.x === i) && !m.entities.some(e => e.y * W + e.x === i);
  const roomTiles = (r: R) => { const out: number[] = []; for (let y = r.getTop(); y <= r.getBottom(); y++) for (let x = r.getLeft(); x <= r.getRight(); x++) if (open(y * W + x)) out.push(y * W + x); return out; };
  const room = rooms.map(r => ({ r, tiles: roomTiles(r) })).filter(o => o.tiles.length)
    .sort((a, b) => Math.max(...b.tiles.map(i => dist[i])) - Math.max(...a.tiles.map(i => dist[i])))[0];   // farthest room from the stairs
  const [rcx, rcy] = room ? room.r.getCenter() : [far % W, (far / W) | 0];
  const cands = (room ? room.tiles : reachable.filter(open)).sort((a, b) => Math.hypot(a % W - rcx, ((a / W) | 0) - rcy) - Math.hypot(b % W - rcx, ((b / W) | 0) - rcy));
  const ri = cands[0] ?? far, rx = ri % W, ry = (ri / W) | 0;
  m.items.push({ id: owner.relic, x: rx, y: ry, qty: 1 });
  // a chest of gold beside it (never blocking), and two extra undead guards nearby
  const cheb = (i: number) => Math.max(Math.abs(i % W - rx), Math.abs(((i / W) | 0) - ry));
  const near = reachable.filter(i => i !== ri && open(i)).sort((a, b) => cheb(a) - cheb(b));
  const ci = near.find(i => cheb(i) <= 2 && DIRS8.every(([dx, dy]) => walkable(at(i % W + dx, ((i / W) | 0) + dy)))) ?? near.find(i => cheb(i) === 1);   // bumping opens it anyway
  if (ci !== undefined) { m.tiles[ci] = 'chest_closed'; (m.chestLoot ??= {})[ci] = { id: 'gold', qty: int(20, 50) }; }
  for (const i of near.filter(i => i !== ci && m.tiles[i] === th.floor).slice(0, 2)) m.entities.push(makeCreature(pick(['skeleton', 'zombie', 'ghoul']), i % W, (i / W) | 0, depth));
  return m;
}
