// Continent overworld generation: simplex terrain, mountain range, walled cities, roads, entrances.
import * as ROT from 'rot-js';
import { CREATURES, City, Continent, Entity, Entrance, GameMap, Rect, SPAWNS, World, walkable } from './defs';
import { generateHistory } from './history';
import { bfs, chance, int, pick, RNG, weighted, withSeed } from './rng';

export const OW_W = 200, OW_H = 140;
let uidCounter = 1;

const NAME_A = ['Grim', 'Hollow', 'Ash', 'Raven', 'Black', 'Moss', 'Thorn', 'Wither', 'Bleak', 'Gloam', 'Cinder', 'Sorrow', 'Frost', 'Mire', 'Old'];
const NAME_B = ['hill', 'moor', 'fen', 'barrow', 'stone', 'crag', 'wold', 'dale', 'mere', 'holt'];
const WILD_FORMS: Record<string, string[]> = {
  tomb: ['Barrow of {N}', 'Tomb of King {P}', '{N} Mausoleum', 'Crypt of {P} the Pale'],
  tunnel: ['{N} Mine', 'Smugglers\' Run at {N}', 'Old Tunnels of {N}', '{N} Delvings'],
  cave: ['{N} Grotto', 'Caves of {N}', '{N} Hollow', 'The Dripping Dark of {N}'],
};
const PERSON = ['Aldric', 'Morwen', 'Osric', 'Ysolde', 'Hamund', 'Brannoc', 'Eadric', 'Sigrun'];
const usedNames = new Set<string>();
function wildName(theme: string): string {
  for (let i = 0; i < 20; i++) {
    const pick = <T,>(a: T[]) => a[int(0, a.length - 1)];
    const n = pick(WILD_FORMS[theme]).replace('{N}', pick(NAME_A) + pick(NAME_B)).replace('{P}', pick(PERSON));
    if (!usedNames.has(n)) { usedNames.add(n); return n; }
  }
  return `${theme} ${usedNames.size}`;
}

export function makeCreature(kind: string, x: number, y: number, depth = 1): Entity {
  const d = CREATURES[kind];
  const scale = 1 + 0.35 * (depth - 1);   // balance v0.6.1: steeper per-depth hp/xp
  const hp = Math.round(d.hp * scale);
  return { uid: uidCounter++, kind, x, y, hp, maxHp: hp, atk: Math.round(d.atk * (1 + 0.25 * (depth - 1))), def: d.def, xp: Math.round(d.xp * scale), awake: false, ...(d.faction ? { faction: d.faction } : {}) };
}

export function newMap(id: string, name: string, theme: GameMap['theme'], depth: number, w: number, h: number, fill: string): GameMap {
  return { id, continentId: 0, name, theme, depth, w, h, tiles: new Array(w * h).fill(fill), seen: new Uint8Array(w * h), entities: [], items: [], links: new Map() };
}

const CITY_NAMES = ['Slopholm', 'Mirebridge', 'Gristlegate', 'Ashford', 'Dunmoor', 'Kettleby', 'Saltmarsh', 'Thornwick', 'Greywater', 'Oldcastle', 'Brackenridge', 'Fenwall'];
const CONTINENT_NAMES = ['Sloppia', 'Gruelland', 'Mudvale', 'Porridgia'];

export function generateWorld(seed: number): World {
  const world: World = withSeed(seed, () => {
    uidCounter = 1; usedNames.clear();
    const continent = genContinent(0);
    return { seed, continents: [continent] };
  });
  // Phase 3: history runs after the layout on its own RNG stream; it only renames tombs (and adds church books)
  for (const c of world.continents) c.history = generateHistory(seed, c);
  return world;
}

function genContinent(cid: number): Continent {
  const W = OW_W, H = OW_H;
  const m = newMap('overworld', '', 'overworld', 0, W, H, 'ow_deep_water');
  m.continentId = cid;
  const at = (x: number, y: number) => m.tiles[y * W + x];
  const set = (x: number, y: number, t: string) => { m.tiles[y * W + x] = t; };
  const inb = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;

  // --- terrain: elevation + moisture via rot.js simplex ---
  const elev = new ROT.Noise.Simplex(), moist = new ROT.Noise.Simplex(), detail = new ROT.Noise.Simplex();
  const oct = (n: InstanceType<typeof ROT.Noise.Simplex>, x: number, y: number, s: number) =>
    (n.get(x / s, y / s) + 0.5 * n.get(x * 2 / s, y * 2 / s) + 0.25 * n.get(x * 4 / s, y * 4 / s)) / 1.75;
  // mountain range: a ridge along a random segment through the interior
  const ax = int(W * 0.2, W * 0.4), ay = int(H * 0.15, H * 0.35), bx = int(W * 0.6, W * 0.8), by = int(H * 0.65, H * 0.85);
  const flip = chance(0.5);
  const A: [number, number] = [ax, flip ? H - ay : ay], B: [number, number] = [bx, flip ? H - by : by];
  const segDist = (x: number, y: number) => {
    const vx = B[0] - A[0], vy = B[1] - A[1];
    const t = Math.max(0, Math.min(1, ((x - A[0]) * vx + (y - A[1]) * vy) / (vx * vx + vy * vy)));
    return Math.hypot(x - (A[0] + t * vx), y - (A[1] + t * vy));
  };
  const E = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const nx = (x / W) * 2 - 1, ny = (y / H) * 2 - 1;
    const d = Math.min(1.5, Math.hypot(nx, ny));
    let e = (oct(elev, x, y, 48) + 1) / 2;
    e = e * 0.55 + 0.45 * (1 - d * d) + 0.05;
    const ridge = Math.max(0, 1 - segDist(x, y) / (10 + 5 * detail.get(x / 20, y / 20)));
    e += ridge * 0.5;
    E[y * W + x] = e;
    const mo = oct(moist, x + 500, y, 30);
    let t: string;
    if (e < 0.3) t = 'ow_deep_water';
    else if (e < 0.38) t = 'ow_water';
    else if (e < 0.42) t = 'ow_sand';
    else if (e < 0.7) {
      if (mo > 0.3) t = chance(0.08) ? 'ow_tree' : 'ow_forest';
      else if (mo > 0.15) t = chance(0.15) ? 'ow_tree' : 'ow_grass';
      else t = chance(0.03) ? 'ow_flowers' : chance(0.3) ? 'ow_grass2' : 'ow_grass';
    } else if (e < 0.8) t = chance(0.04) ? 'ow_rock' : 'ow_hill';
    else if (e < 0.92) t = 'ow_mountain';
    else t = 'ow_snow';
    if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) t = 'ow_deep_water';
    set(x, y, t);
  }

  // --- largest landmass (for city placement) ---
  const landish = (t: string) => t !== 'ow_water' && t !== 'ow_deep_water';
  const comp = new Int32Array(W * H).fill(-1);
  let bestComp = -1, bestSize = 0, compId = 0;
  for (let i = 0; i < W * H; i++) {
    if (comp[i] >= 0 || !landish(m.tiles[i])) continue;
    const d = bfs(W, H, (x, y) => landish(at(x, y)) && comp[y * W + x] < 0, i % W, (i / W) | 0);
    let size = 0;
    for (let j = 0; j < W * H; j++) if (d[j] >= 0) { comp[j] = compId; size++; }
    if (size > bestSize) { bestSize = size; bestComp = compId; }
    compId++;
  }

  // --- cities ---
  const nCities = int(4, 6);
  const cities: City[] = [];
  const names = RNG.shuffle(CITY_NAMES.slice());
  const okSite = (r: Rect, strict: boolean) => {
    if (r.x < 3 || r.y < 3 || r.x + r.w > W - 3 || r.y + r.h > H - 3) return false;
    for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) {
      const t = at(x, y);
      if (comp[y * W + x] !== bestComp && strict) return false;
      if (strict && (t === 'ow_mountain' || t === 'ow_snow' || !landish(t))) return false;
    }
    for (const c of cities) {
      const minD = strict ? 34 : 24;
      if (Math.hypot(c.rect.x + c.rect.w / 2 - (r.x + r.w / 2), c.rect.y + c.rect.h / 2 - (r.y + r.h / 2)) < minD) return false;
    }
    return true;
  };
  for (let i = 0; i < nCities; i++) {
    const cap = i === 0;
    const w = cap ? 37 : 23, h = cap ? 29 : 19;
    let placed: Rect | null = null;
    for (let tries = 0; tries < 4000 && !placed; tries++) {
      const strict = tries < 3000;
      const spread = cap && tries < 1500 ? 0.25 : 0.45; // capital near the middle
      const r = { x: int(Math.round(W * (0.5 - spread)), Math.round(W * (0.5 + spread)) - w), y: int(Math.round(H * (0.5 - spread)), Math.round(H * (0.5 + spread)) - h), w, h };
      if (okSite(r, strict)) placed = r;
    }
    if (!placed) { if (i >= 4) break; placed = { x: 10 + i * 40, y: 10 + (i % 2) * 70, w, h }; }
    cities.push(stampCity(m, placed, names[i], cap, i <= 1, i));
  }

  // --- roads: A* from capital to every city (and a ring between neighbours), 4-dir ---
  const blocks = new Set(['city_wall', 'house_wall', 'church_wall', 'fountain', 'market_stall', 'statue']);
  const roadPass = (x: number, y: number) => inb(x, y) && !blocks.has(at(x, y)) && x > 1 && y > 1 && x < W - 2 && y < H - 2;
  const isOwTerrain = (t: string) => t.startsWith('ow_');
  const road = (a: City, b: City) => {
    const astar = new ROT.Path.AStar(b.center[0], b.center[1], roadPass, { topology: 4 });
    astar.compute(a.center[0], a.center[1], (x, y) => {
      const t = at(x, y);
      if (!isOwTerrain(t)) return;
      set(x, y, t === 'ow_water' || t === 'ow_deep_water' || t === 'ow_bridge' ? 'ow_bridge' : 'ow_road');
    });
  };
  for (let i = 1; i < cities.length; i++) road(cities[0], cities[i]);
  for (let i = 1; i + 1 < cities.length; i++) if (chance(0.5)) road(cities[i], cities[i + 1]);

  // --- reachability from capital ---
  const cap = cities[0];
  let reach = bfs(W, H, (x, y) => walkable(at(x, y)), cap.center[0], cap.center[1]);
  const inCity = (x: number, y: number, pad: number) => cities.some(c => x >= c.rect.x - pad && y >= c.rect.y - pad && x < c.rect.x + c.rect.w + pad && y < c.rect.y + c.rect.h + pad);
  const roadNear = (x: number, y: number, r: number) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const t = inb(x + dx, y + dy) ? at(x + dx, y + dy) : ''; if (t === 'ow_road' || t === 'ow_bridge') return true;
    }
    return false;
  };

  // --- wild entrances ---
  const entrances: Entrance[] = [];
  const cityEntrances = (m as any)._cityEntrances as Entrance[];
  entrances.push(...cityEntrances);
  delete (m as any)._cityEntrances;
  const wild: Entrance[] = [];
  const farFromOthers = (x: number, y: number, d: number) => wild.every(e => Math.hypot(e.x - x, e.y - y) >= d);
  const placeWild = (theme: 'tomb' | 'tunnel' | 'cave', n: number, ok: (x: number, y: number) => boolean) => {
    let placed = 0;
    for (let tries = 0; tries < 20000 && placed < n; tries++) {
      const x = int(3, W - 4), y = int(3, H - 4);
      if (reach[y * W + x] < 0 || inCity(x, y, 6) || !ok(x, y) || !farFromOthers(x, y, tries < 15000 ? 18 : 6)) continue;
      const id = `${theme}_${placed}`;
      const big = theme === 'cave' && placed === 0;
      wild.push({ id, theme, x, y, name: big ? 'The Great Cave' : wildName(theme), big });
      set(x, y, `${theme}_entrance`);
      placed++;
    }
  };
  const nearMountain = (x: number, y: number) => {
    if (at(x, y) !== 'ow_hill') return false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy) === 'ow_mountain') return true;
    return false;
  };
  const grassy = (x: number, y: number) => ['ow_grass', 'ow_grass2', 'ow_forest', 'ow_hill'].includes(at(x, y));
  placeWild('cave', int(3, 4), nearMountain);
  if (wild.filter(e => e.theme === 'cave').length < 3) placeWild('cave', 3 - wild.filter(e => e.theme === 'cave').length, (x, y) => at(x, y) === 'ow_hill');
  placeWild('tomb', 3, (x, y) => grassy(x, y) && !roadNear(x, y, 3));
  placeWild('tunnel', 3, (x, y) => grassy(x, y) && !roadNear(x, y, 3));
  entrances.push(...wild);

  // --- flavour: gravestones around tombs (diagonals, can't block), ruins scattered ---
  for (const e of wild) if (e.theme === 'tomb') {
    for (const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) if (grassy(e.x + dx, e.y + dy) && chance(0.8)) set(e.x + dx, e.y + dy, 'ow_gravestone');
  }
  for (let i = 0; i < 10; i++) {
    const x = int(5, W - 6), y = int(5, H - 6);
    if (!grassy(x, y) || inCity(x, y, 4) || roadNear(x, y, 2) || wild.some(e => Math.abs(e.x - x) < 5 && Math.abs(e.y - y) < 5)) continue;
    for (let k = 0; k < 7; k++) { const rx = x + int(-2, 2), ry = y + int(-2, 2); if (grassy(rx, ry) && chance(0.6)) set(rx, ry, chance(0.25) ? 'ow_gravestone' : 'ow_ruins'); }
  }
  for (const e of entrances) m.links.set(e.y * W + e.x, e.id);

  // recompute reachability after flavour, spawn wilderness monsters
  reach = bfs(W, H, (x, y) => walkable(at(x, y)), cap.center[0], cap.center[1]);
  for (let n = 0, tries = 0; n < 40 && tries < 5000; tries++) {
    const x = int(3, W - 4), y = int(3, H - 4);
    if (reach[y * W + x] < 0 || inCity(x, y, 8) || roadNear(x, y, 6) || m.links.has(y * W + x)) continue;
    m.entities.push(makeCreature(weighted(SPAWNS.overworld, 1), x, y, 1)); n++;
  }

  const contName = pick(CONTINENT_NAMES);
  m.name = contName;
  return { id: cid, name: contName, overworld: m, cities, entrances };
}

/** Stamp a walled city into the overworld. Records its entrances on m._cityEntrances. */
function stampCity(m: GameMap, r: Rect, name: string, capital: boolean, crypt: boolean, cityIdx: number): City {
  const W = m.w;
  const set = (x: number, y: number, t: string) => { m.tiles[y * W + x] = t; };
  const at = (x: number, y: number) => m.tiles[y * W + x];
  const cx = r.x + (r.w >> 1), cy = r.y + (r.h >> 1);
  const used = new Uint8Array(r.w * r.h); // reserved cells (local coords)
  const reserve = (x: number, y: number, w: number, h: number) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (xx >= r.x && yy >= r.y && xx < r.x + r.w && yy < r.y + r.h) used[(yy - r.y) * r.w + (xx - r.x)] = 1;
  };
  const free = (x: number, y: number, w: number, h: number) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
      if (xx < r.x + 2 || yy < r.y + 2 || xx > r.x + r.w - 3 || yy > r.y + r.h - 3) return false;
      if (used[(yy - r.y) * r.w + (xx - r.x)]) return false;
    }
    return true;
  };
  // ground + walls + gates
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const edge = x === r.x || y === r.y || x === r.x + r.w - 1 || y === r.y + r.h - 1;
    set(x, y, edge ? 'city_wall' : 'cobble');
  }
  // clear a ring outside the walls so gates are never sealed by trees/water
  for (let x = r.x - 1; x <= r.x + r.w; x++) for (const y of [r.y - 1, r.y + r.h]) if (!walkable(at(x, y))) set(x, y, 'ow_grass');
  for (let y = r.y - 1; y <= r.y + r.h; y++) for (const x of [r.x - 1, r.x + r.w]) if (!walkable(at(x, y))) set(x, y, 'ow_grass');
  set(cx, r.y, 'city_gate'); set(cx, r.y + r.h - 1, 'city_gate'); set(r.x, cy, 'city_gate'); set(r.x + r.w - 1, cy, 'city_gate');
  // cross streets 3 wide
  reserve(cx - 1, r.y, 3, r.h); reserve(r.x, cy - 1, r.w, 3);
  const ents: Entrance[] = ((m as any)._cityEntrances ??= []);
  const center: [number, number] = [cx, cy + 1];
  const npcs: [string, number, number][] = [];

  if (capital) {
    reserve(cx - 5, cy - 4, 11, 9);
    set(cx, cy, 'fountain');
    set(cx, cy - 3, 'statue');
    for (const [dx, dy] of [[-4, -2], [4, -2], [-4, 2], [4, 2], [-4, 0], [4, 0]]) { set(cx + dx, cy + dy, 'market_stall'); npcs.push(['merchant', cx + dx + Math.sign(dx) * -1, cy + dy]); }
  } else {
    reserve(cx - 2, cy - 2, 5, 5);
    if (chance(0.5)) set(cx + 1, cy - 1, 'statue'); else { set(cx + 1, cy - 1, 'market_stall'); npcs.push(['merchant', cx, cy - 1]); }
  }
  // church (with crypt stairs) in the top-left quadrant
  if (capital || crypt) {
    const cw = capital ? 11 : 7, ch = capital ? 9 : 6;
    const chx = r.x + 2, chy = r.y + 2;
    if (free(chx, chy, cw, ch)) {
      reserve(chx - 1, chy - 1, cw + 2, ch + 2);
      for (let y = chy; y < chy + ch; y++) for (let x = chx; x < chx + cw; x++) {
        const edge = x === chx || y === chy || x === chx + cw - 1 || y === chy + ch - 1;
        set(x, y, edge ? 'church_wall' : 'church_floor');
      }
      set(chx + (cw >> 1), chy + ch - 1, 'house_door');
      const sx = chx + (cw >> 1), sy = chy + 2;
      set(sx, sy, 'crypt_stairs');
      ents.push({ id: `crypt_${cityIdx}`, theme: 'catacomb', x: sx, y: sy, name: `Catacombs of ${name}` });
      npcs.push(['priest', sx, sy + 2]);
    }
  }
  // houses
  for (let tries = 0; tries < 400; tries++) {
    const w = int(5, 7), h = int(4, 6);
    const x = int(r.x + 2, r.x + r.w - 2 - w), y = int(r.y + 2, r.y + r.h - 2 - h);
    if (!free(x, y, w, h)) continue;
    // need 1-tile margin of non-building around
    let ok = true;
    for (let yy = y - 1; yy <= y + h && ok; yy++) for (let xx = x - 1; xx <= x + w; xx++) { const t = at(xx, yy); if (t === 'house_wall' || t === 'church_wall') { ok = false; break; } }
    if (!ok) continue;
    reserve(x, y, w, h);
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
      const edge = xx === x || yy === y || xx === x + w - 1 || yy === y + h - 1;
      set(xx, yy, edge ? 'house_wall' : 'house_floor');
    }
    // door toward the nearest cross street
    const midx = x + (w >> 1), midy = y + (h >> 1);
    if (Math.abs(midy - cy) > Math.abs(midx - cx)) set(midx, midy < cy ? y + h - 1 : y, 'house_door');
    else set(midx < cx ? x + w - 1 : x, midy, 'house_door');
    if (chance(0.5)) npcs.push(['townsfolk', midx, midy]);
  }
  // sewer grates on the streets
  const grateSpots: [number, number][] = [[cx + 1, r.y + 3], [r.x + 3, cy + 1], [cx - 1, r.y + r.h - 4], [r.x + r.w - 4, cy - 1]];
  RNG.shuffle(grateSpots);
  const nGr = capital ? 2 : int(1, 2);
  for (let k = 0; k < nGr; k++) {
    const [gx, gy] = grateSpots[k];
    if (at(gx, gy) !== 'cobble') continue;
    set(gx, gy, 'sewer_grate');
    ents.push({ id: `sewer_${cityIdx}_${k}`, theme: 'sewer', x: gx, y: gy, name: `Sewers of ${name}` });
  }
  if (!ents.some(e => e.id.startsWith(`sewer_${cityIdx}_`))) { set(cx - 1, cy + 3, 'sewer_grate'); ents.push({ id: `sewer_${cityIdx}_9`, theme: 'sewer', x: cx - 1, y: cy + 3, name: `Sewers of ${name}` }); }
  // street people & gate guards
  for (let k = 0; k < (capital ? 8 : 4); k++) npcs.push(['townsfolk', cx + int(-1, 1), int(r.y + 2, r.y + r.h - 3)]);
  npcs.push(['guard', cx, r.y + 1], ['guard', cx, r.y + r.h - 2], ['guard', r.x + 1, cy], ['guard', r.x + r.w - 2, cy]);
  for (const [k, x, y] of npcs) {
    if (!walkable(at(x, y)) || m.entities.some(e => e.x === x && e.y === y)) continue;
    const e = makeCreature(k, x, y); e.home = r; if (e.faction === 'town') e.faction = `town:${cityIdx}`; m.entities.push(e);
  }
  // the city "center" is a guaranteed cobble street tile used for roads & spawning
  set(center[0], center[1], 'cobble');
  return { name, rect: r, capital, center };
}
