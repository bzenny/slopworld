// Headless verification: world contract checks for 3 seeds + a bot that plays ~2000 turns.
import * as ROT from 'rot-js';
import { walkable } from '../src/defs';
import { generateLevel, MAX_DEPTH } from '../src/dungeon';
import { Game } from '../src/game';
import { bfs, DIRS8 } from '../src/rng';
import { generateWorld } from '../src/world';

let failures = 0;
const check = (ok: boolean, msg: string) => { if (!ok) { failures++; console.log('  FAIL', msg); } };

for (const seed of [1, 42, 12345]) {
  const t0 = Date.now();
  const world = generateWorld(seed);
  const again = generateWorld(seed);
  const c = world.continents[0], m = c.overworld;
  check(m.tiles.join() === again.continents[0].overworld.tiles.join(), 'world gen deterministic');
  check(m.w === 200 && m.h === 140, 'overworld 200x140');
  const count = (t: string) => m.tiles.filter(x => x === t).length;
  check(c.cities.length >= 4 && c.cities.length <= 6, `cities 4-6 (got ${c.cities.length})`);
  check(c.cities.filter(x => x.capital).length === 1, 'exactly one capital');
  const inCity = (x: number, y: number, r: { x: number; y: number; w: number; h: number }) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
  for (const city of c.cities) {
    check(c.entrances.some(e => e.theme === 'sewer' && inCity(e.x, e.y, city.rect)), `${city.name} has a sewer grate`);
  }
  const crypts = c.entrances.filter(e => e.theme === 'catacomb');
  check(crypts.length >= 2, `crypt_stairs in >=2 cities (got ${crypts.length})`);
  const cap = c.cities.find(x => x.capital)!;
  check(crypts.some(e => inCity(e.x, e.y, cap.rect)), 'capital has crypt');
  check(count('fountain') >= 1 && count('market_stall') >= 1 && count('church_wall') > 0, 'capital has fountain/market/church');
  const tt = c.entrances.filter(e => e.theme === 'tomb' || e.theme === 'tunnel').length;
  const caves = c.entrances.filter(e => e.theme === 'cave').length;
  check(tt >= 4, `>=4 tomb/tunnel entrances (got ${tt})`);
  check(caves >= 3, `>=3 cave entrances (got ${caves})`);
  check(count('ow_road') > 50 && count('ow_snow') > 0 && count('ow_mountain') > 0 && count('ow_forest') > 0 && count('ow_water') > 0, 'terrain variety (road/snow/mountain/forest/water)');
  for (const e of c.entrances) check(m.tiles[e.y * m.w + e.x] === `${e.theme === 'catacomb' ? 'crypt_stairs' : e.theme === 'sewer' ? 'sewer_grate' : e.theme + '_entrance'}`, `entrance tile ${e.id}`);
  const reach = bfs(m.w, m.h, (x, y) => walkable(m.tiles[y * m.w + x]), cap.center[0], cap.center[1]);
  for (const city of c.cities) check(reach[city.center[1] * m.w + city.center[0]] >= 0, `${city.name} reachable from capital`);
  for (const e of c.entrances) check(reach[e.y * m.w + e.x] >= 0, `entrance ${e.id} reachable`);
  // every dungeon level: stairs reachable
  let levels = 0, king = false;
  for (const e of c.entrances) for (let d = 1; d <= MAX_DEPTH; d++) {
    const L = generateLevel(seed, e, d, 0);
    const L2 = generateLevel(seed, e, d, 0);
    check(L.tiles.join() === L2.tiles.join(), `${L.id} deterministic`);
    levels++;
    check(!!L.up && L.tiles[L.up[1] * L.w + L.up[0]] === 'stairs_up', `${L.id} has stairs_up`);
    const dist = bfs(L.w, L.h, (x, y) => walkable(L.tiles[y * L.w + x]), L.up![0], L.up![1]);
    if (d < MAX_DEPTH) check(!!L.down && dist[L.down[1] * L.w + L.down[0]] > 0, `${L.id} stairs_down reachable`);
    if (e.theme === 'cave' && d === MAX_DEPTH && L.entities.some(x => x.kind === 'axolotl_king')) king = true;
  }
  check(king, 'axolotl_king in a cave level 3');
  const terr: Record<string, number> = {};
  for (const t of m.tiles) terr[t] = (terr[t] ?? 0) + 1;
  const pct = (k: string) => Math.round(100 * (terr[k] ?? 0) / m.tiles.length);
  console.log(`seed ${seed}: ${c.cities.length} cities (${c.cities.map(x => x.name).join(', ')}), entrances ${c.entrances.length} [crypt ${crypts.length}, tomb/tunnel ${tt}, cave ${caves}], ${levels} levels, king=${king}, ${Date.now() - t0}ms; water ${pct('ow_water') + pct('ow_deep_water')}% grass ${pct('ow_grass') + pct('ow_grass2')}% forest ${pct('ow_forest')}% hill ${pct('ow_hill')}% mtn ${pct('ow_mountain') + pct('ow_snow')}%`);
}

// ---- bot: heads for unvisited entrances / stairs down, fights adjacent foes, drinks potions ----
{
  const t0 = Date.now();
  let g = new Game(777), deaths = 0, maxDepth = 0, games = 1;
  const mapsVisited = new Set<string>();
  let path: [number, number][] = [], pathTarget = '';
  const nearestTarget = (): [number, number] | null => {
    const m = g.map, p = g.player;
    if (m.theme === 'overworld') {
      let best: [number, number] | null = null, bd = 1e9;
      for (const e of g.continent.entrances) {
        if (mapsVisited.has(`${e.id}:1`)) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; best = [e.x, e.y]; }
      }
      return best;
    }
    return m.down ?? null;
  };
  for (let i = 0; i < 2000; i++) {
    if (g.dead) { deaths++; games++; g = new Game(777 + games); path = []; continue; }
    const p = g.player, m = g.map;
    mapsVisited.add(m.id); maxDepth = Math.max(maxDepth, m.depth);
    if (p.hp < p.maxHp * 0.4) { const k = g.inv.findIndex(s => s.id === 'potion_red' || s.id === 'food'); if (k >= 0) { g.act({ t: 'use', index: k }); continue; } }
    const foe = DIRS8.map(([dx, dy]) => g.entityAt(p.x + dx, p.y + dy)).find(e => e && e.hostile);
    if (foe) { g.act({ t: 'move', dx: foe.x - p.x, dy: foe.y - p.y }); continue; }
    if (m.items.some(it => it.x === p.x && it.y === p.y)) { g.act({ t: 'pickup' }); continue; }
    const tile = m.tiles[p.y * m.w + p.x];
    if (tile === 'stairs_down') { g.act({ t: 'down' }); path = []; continue; }
    if (m.depth === MAX_DEPTH) { // climb all the way out again
      if (tile === 'stairs_up') { g.act({ t: 'up' }); path = []; continue; }
    }
    let tgt = nearestTarget();
    if (m.depth > 0 && (m.depth === MAX_DEPTH || mapsVisited.has(`${m.id.split(':')[0]}:${MAX_DEPTH}`))) tgt = m.up ?? null;
    if (m.depth > 0 && tile === 'stairs_up' && tgt === m.up) { g.act({ t: 'up' }); path = []; continue; }
    const key = `${m.id}@${tgt}`;
    if (tgt && (key !== pathTarget || !path.length)) {
      pathTarget = key; path = [];
      const astar = new ROT.Path.AStar(tgt[0], tgt[1], (x, y) => walkable(g.tileAt(x, y)), { topology: 8 });
      astar.compute(p.x, p.y, (x, y) => { path.push([x, y]); });
      path.shift();
    }
    if (path.length && Math.random() > 0.1) {
      const [nx, ny] = path[0];
      const ok = g.act({ t: 'move', dx: nx - p.x, dy: ny - p.y });
      if (g.player.x === nx && g.player.y === ny) path.shift(); else if (!ok) path = [];
      if (g.map !== m) path = [];
    } else {
      const [dx, dy] = DIRS8[Math.floor(Math.random() * 8)];
      if (!g.act({ t: 'move', dx, dy })) g.act({ t: 'wait' });
    }
  }
  console.log(`bot: 2000 steps in ${Date.now() - t0}ms, games ${games}, deaths ${deaths}, maps visited ${mapsVisited.size}, max depth ${maxDepth}, level ${g.level}, gold ${g.gold}, kills ${g.kills}`);
  check(mapsVisited.size >= 3, 'bot visited several maps');
  if (!g.dead) {
    const blob = g.toSave(), g2 = Game.fromSave(blob);
    check(g2.map.id === g.map.id && g2.player.x === g.player.x && g2.gold === g.gold && g2.kills === g.kills && g2.maps.size === g.maps.size, 'save/load round-trip');
    check(JSON.stringify(g2.map.entities) === JSON.stringify(g.map.entities) && g2.map.tiles.join() === g.map.tiles.join(), 'save/load map state');
    const decals = [...g.maps.values()].reduce((n, m) => n + Object.keys(m.decals ?? {}).length, 0);
    console.log(`save: ${(blob.length / 1024).toFixed(0)} KB, decals ${decals}`);
  }
}

if (failures) throw new Error(`SIM FAILED: ${failures} check(s)`);
console.log('SIM OK');
