// Headless verification: world contract checks for 3 seeds + a bot that plays ~2000 turns.
import * as ROT from 'rot-js';
import { CREATURES, Entity, MUTATIONS, walkable } from '../src/defs';
import { generateLevel, MAX_DEPTH } from '../src/dungeon';
import { Choice, Game } from '../src/game';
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
  let picks = 0, spits = 0;
  for (let i = 0; i < 2000; i++) {
    if (g.dead) { deaths++; games++; g = new Game(777 + games); path = []; continue; }
    if (g.pendingChoice) { const ch = g.pendingChoice; g.act({ t: 'choose', index: ch.kind === 'mutation' ? Math.floor(Math.random() * ch.options.length) : 1 }); picks++; continue; }
    if (i % 50 === 49) g.addSlop(4);   // keep the mutation path exercised
    const p = g.player, m = g.map;
    mapsVisited.add(m.id); maxDepth = Math.max(maxDepth, m.depth);
    if (p.hp < p.maxHp * 0.4) { const k = g.inv.findIndex(s => s.id === 'potion_red' || s.id === 'food'); if (k >= 0) { g.act({ t: 'use', index: k }); continue; } }
    const foe = DIRS8.map(([dx, dy]) => g.entityAt(p.x + dx, p.y + dy)).find(e => e && g.isHostile(e));
    if (foe && g.hasMutation('acid_spit') && !g.cooldowns.acid_spit) { g.act({ t: 'fire', dx: foe.x - p.x, dy: foe.y - p.y }); spits++; continue; }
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
      const astar = new ROT.Path.AStar(tgt[0], tgt[1], (x, y) => g.playerCanWalk(g.tileAt(x, y)), { topology: 8 });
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
  console.log(`bot: 2000 steps in ${Date.now() - t0}ms, games ${games}, deaths ${deaths}, maps visited ${mapsVisited.size}, max depth ${maxDepth}, level ${g.level}, gold ${g.gold}, kills ${g.kills}, mutation picks ${picks}, spits ${spits}, slop ${g.player.slop}, mutations [${g.player.mutations}]`);
  check(picks > 0, 'bot made mutation picks');
  check(mapsVisited.size >= 3, 'bot visited several maps');
  console.log(`P2-9 bot final rep: ${Object.keys(g.rep).map(f => `${g.factionName(f)} ${g.effRep(f)}${g.effRep(f) !== g.baseRep(f) ? `(${g.baseRep(f)})` : ''} ${g.tier(f).name}`).join(', ')}; met [${[...g.met]}]`);
  if (!g.dead) {
    const blob = g.toSave(), g2 = Game.fromSave(blob);
    check(g2.map.id === g.map.id && g2.player.x === g.player.x && g2.gold === g.gold && g2.kills === g.kills && g2.maps.size === g.maps.size, 'save/load round-trip');
    check(JSON.stringify(g2.map.entities) === JSON.stringify(g.map.entities) && g2.map.tiles.join() === g.map.tiles.join(), 'save/load map state');
    const decals = [...g.maps.values()].reduce((n, m) => n + Object.keys(m.decals ?? {}).length, 0);
    console.log(`save: ${(blob.length / 1024).toFixed(0)} KB, decals ${decals}`);
  }
}

// ---- Phase 0+1 checks ----
const spawnNear = (g: Game, kind: string, dx = 1, dy = 0): Entity => {
  const d = CREATURES[kind], p = g.player;
  const e: Entity = { uid: 9000 + g.map.entities.length, kind, x: p.x + dx, y: p.y + dy, hp: d.hp, maxHp: d.hp, atk: d.atk, def: d.def, xp: d.xp, faction: d.faction, awake: true };
  g.map.entities.push(e); return e;
};
const openSpot = (g: Game): void => {   // move the player to a 3x3 patch of plain walkable floor without entities
  const m = g.map;
  for (let y = 2; y < m.h - 2; y++) for (let x = 2; x < m.w - 2; x++) {
    if (DIRS8.concat([[0, 0]]).every(([dx, dy]) => m.tiles[(y + dy) * m.w + x + dx] === 'ow_grass' && !g.entityAt(x + dx, y + dy))) { g.player.x = x; g.player.y = y; g.computeFov(); return; }
  }
};
{
  // speed scheduler
  const g = new Game(5);
  const mk = (kind: string): Entity => ({ uid: 0, kind, x: 0, y: 0, hp: 1, maxHp: 1, atk: 1, def: 0, xp: 0, awake: true });
  const bat = mk('bat'), gob = mk('goblin'), zom = mk('zombie'), slow = mk('goblin');
  slow.effects = [{ id: 'slowed', turns: 1e9, mag: 1 }];
  const sch = new ROT.Scheduler.Speed<{ e: Entity; getSpeed: () => number }>();
  const n = new Map<Entity, number>();
  for (const e of [bat, gob, zom, slow]) { sch.add({ e, getSpeed: () => g.speedOf(e) }, true); n.set(e, 0); }
  for (let i = 0; i < 1000; i++) { const a = sch.next()!; n.set(a.e, n.get(a.e)! + 1); }
  const r = (e: Entity) => n.get(e)! / n.get(gob)!;
  console.log(`speed: 1000 ticks -> bat ${n.get(bat)} goblin ${n.get(gob)} zombie ${n.get(zom)} slowed-goblin ${n.get(slow)} (bat ${r(bat).toFixed(2)}x, zombie ${r(zom).toFixed(2)}x, slowed ${r(slow).toFixed(2)}x)`);
  check(Math.abs(r(bat) - 2) < 0.15, 'bat ~2x a normal monster');
  check(Math.abs(r(zom) - 0.6) < 0.08, 'zombie ~0.6x');
  check(Math.abs(r(slow) - 0.5) < 0.08, 'slowed halves actions');
  g.addEffect(g.player, 'hasted', 5); check(g.speedOf(g.player) === 200, 'hasted doubles player speed');
}
{
  // effects: poison ticks down + damages; confusion misdirects
  const g = new Game(6); openSpot(g);
  g.map.entities = g.map.entities.filter(e => Math.abs(e.x - g.player.x) > 20 || Math.abs(e.y - g.player.y) > 20);
  g.player.hp = 20; g.addEffect(g.player, 'poisoned', 5);
  for (let i = 0; i < 5; i++) g.act({ t: 'wait' });
  check(g.player.hp === 15 && !g.hasEffect(g.player, 'poisoned'), `poison: 5 turns -> 5 dmg, then gone (hp ${g.player.hp})`);
  g.player.hp = g.player.maxHp = 9999; g.addEffect(g.player, 'confused', 1000);
  const before = g.messages.length; let tries = 0;
  for (let i = 0; i < 200; i++) { const dx = i % 2 ? 1 : -1; g.act({ t: 'move', dx, dy: 0 }); tries++; }
  const stumbles = g.messages.slice(before).filter(m => m.text.includes('stumble')).length;
  console.log(`effects: poison ok, confused stumbled ${stumbles}/${tries}`);
  check(stumbles > 20 && stumbles < 120, 'confused occasionally misdirects (~30%)');
  const rat = spawnNear(g, 'goblin'); g.addEffect(rat, 'bleeding', 3, 1); const hp0 = rat.hp;
  for (let i = 0; i < 6 && rat.hp > 0; i++) (g as any).tickEffects(rat);
  check(rat.hp === hp0 - 3, 'effects work on monsters (bleeding)');
}
{
  // slop -> 5 overlays; mutation effects
  const g = new Game(7); let overlays = 0;
  for (let k = 0; k < 10; k++) { g.addSlop(10); while (g.pendingChoice) { const ch = g.pendingChoice; check(ch.kind === 'mutation' && ch.options.length === 3, `3 offers at ${(ch as any).threshold}`); if (ch.kind === 'mutation') { check(ch.options.some(o => o.ids.some(id => MUTATIONS[id].kind === 'physical')), 'offer has a physical'); check(ch.options.flatMap(o => o.ids).filter(id => MUTATIONS[id].kind === 'defect').length <= 1, '<= 1 defect offered'); if (ch.threshold >= 40) check(ch.options.some(o => o.deal), 'deal offered from 40'); } overlays++; const n0 = g.player.mutations!.length; check(!g.act({ t: 'wait' }), 'time paused during choice'); g.act({ t: 'choose', index: 0 }); check(g.player.mutations!.length > n0, 'pick applies mutation'); } }
  console.log(`slop: 100 -> ${overlays} overlays, mutations [${g.player.mutations}]`);
  check(overlays === 5 && g.player.slop === 100, '5 choice overlays to 100 slop');

  const h = new Game(8); openSpot(h);
  const def0 = h.def, spd0 = h.speedOf(h.player);
  h.gainMutation('ooze_skin');
  check(h.def === def0 + 2 && h.speedOf(h.player) === spd0 - 10, 'ooze_skin: +2 def, -10 speed');
  check(h.playerTint() === MUTATIONS.ooze_skin.tint, 'player tint = newest physical');
  const m = h.map; let wx = -1, wy = -1;
  for (let i = 0; i < m.tiles.length && wx < 0; i++) {
    const x = i % m.w, y = (i / m.w) | 0;
    if (m.tiles[i] === 'ow_water' && walkable(m.tiles[i - 1]) && !h.entityAt(x - 1, y)) { wx = x; wy = y; }
  }
  h.player.x = wx - 1; h.player.y = wy;
  const okBefore = h.act({ t: 'move', dx: 1, dy: 0 });
  h.gainMutation('gills');
  const okAfter = h.act({ t: 'move', dx: 1, dy: 0 });
  check(!okBefore && okAfter && h.player.x === wx, 'gills: shallow water walkable');
  openSpot(h); h.map.entities = h.map.entities.filter(e => Math.abs(e.x - h.player.x) > 20 || Math.abs(e.y - h.player.y) > 20);
  h.player.hp = h.player.maxHp = 500;
  const rat = spawnNear(h, 'rat');
  check(h.isHostile(rat), 'rat hostile without rat_speech');
  h.gainMutation('rat_speech');
  const hpBefore = h.player.hp;
  for (let i = 0; i < 20; i++) h.act({ t: 'wait' });
  check(!h.isHostile(rat) && h.player.hp >= hpBefore, 'rat_speech: rats non-hostile');
  h.gainMutation('acid_spit'); h.player.mutations = h.player.mutations!.filter(x => x !== 'rat_speech');
  h.map.entities = h.map.entities.filter(e => e !== rat);
  const tgt = spawnNear(h, 'goblin', 3, 0); tgt.hp = tgt.maxHp = 50; const thp = tgt.hp;
  check(h.act({ t: 'fire', dx: 1, dy: 0 }) && tgt.hp <= thp - (h.level + 2) && h.hasEffect(tgt, 'bleeding') && h.cooldowns.acid_spit > 0, 'acid spit: range dmg + bleeding + cooldown');

  // cleanse
  const c = new Game(9);
  c.gold = 1000; c.addSlop(45); while (c.pendingChoice) c.act({ t: 'choose', index: 0 });
  const nm = c.player.mutations!.length, lastMut = c.player.mutations![nm - 1];
  const priest = c.map.entities.find(e => e.kind === 'priest')!;
  const spot = DIRS8.find(([dx, dy]) => walkable(c.tileAt(priest.x + dx, priest.y + dy)) && !c.entityAt(priest.x + dx, priest.y + dy))!;
  c.player.x = priest.x + spot[0]; c.player.y = priest.y + spot[1];
  c.act({ t: 'move', dx: -spot[0], dy: -spot[1] });
  const ch = c.pendingChoice as Choice | null;
  check(ch?.kind === 'cleanse' && ch.cost === 450, 'priest offers cleanse for 10x slop');
  c.act({ t: 'choose', index: 0 });
  console.log(`cleanse: gold 1000 -> ${c.gold}, slop 45 -> ${c.player.slop}, mutations ${nm} -> ${c.player.mutations!.length} (removed ${lastMut})`);
  check(c.gold === 550 && c.player.slop === 20 && c.player.mutations!.length === nm - 1 && !c.player.mutations!.includes(lastMut), 'cleanse: gold deducted, slop reset, newest mutation removed');

  // save v2 round-trip incl. effects + mutations
  h.addEffect(h.player, 'glowing', 33); h.addSlop(5); h.computeFov();
  const blob = h.toSave(), h2 = Game.fromSave(blob);
  check(JSON.stringify(h2.player) === JSON.stringify(h.player) && h2.map.tiles.join() === h.map.tiles.join() && h2.map.seen.join() === h.map.seen.join() && h2.cooldowns.acid_spit === h.cooldowns.acid_spit, 'save v2 round-trip (effects, mutations, slop, tiles, seen)');
  check(JSON.parse(blob).v === 3, 'save is v3');
  const fresh = new Game(1).toSave();
  console.log(`save v2: fresh overworld ${(fresh.length / 1024).toFixed(1)} KB, mutated game ${(blob.length / 1024).toFixed(1)} KB`);
  check(fresh.length < 120 * 1024, 'overworld save < 120 KB');
  // v1 migration: old format (raw tile arrays, seen arrays, poison counter)
  const o = new Game(11); o.map.seen[5] = 1;
  const p1 = { ...o.player } as any; delete p1.effects; delete p1.mutations; delete p1.slop;
  const v1 = JSON.stringify({ v: 1, seed: 11, mapId: o.map.id, player: p1, level: 2, xp: 3, gold: 7, turn: 40, inv: o.inv, weapon: o.weapon, armor: o.armor, shield: null, torchTurns: 0, poison: 4, kills: 1, messages: [], maps: [{ id: o.map.id, tiles: o.map.tiles, seen: Array.from(o.map.seen), entities: o.map.entities.map(e => ({ ...e, faction: undefined, hostile: !['town', 'crown'].includes(CREATURES[e.kind].faction!) })), items: o.map.items }] });
  const o2 = Game.fromSave(v1);
  const o2ok = o2.map.entities.every(e => !('hostile' in e) && e.faction === o.map.entities.find(x => x.uid === e.uid)?.faction) && JSON.stringify(o2.rep) === JSON.stringify(new Game(11).rep);
  check(o2ok, 'v1 -> v3: factions restored, hostile dropped, rep defaults');
  console.log(`P2-8b save v1->v3: ${o2.map.entities.length} entities re-factioned ${o2ok ? 'ok' : 'BAD'}`);
  check(o2.gold === 7 && o2.player.slop === 0 && o2.player.mutations!.length === 0 && o2.player.effects!.some(f => f.id === 'poisoned' && f.turns === 4) && o2.map.seen[5] === 1, 'v1 save migrates (poison -> poisoned effect, slop 0)');
  console.log(`save v1->v2 migration: poisoned ${o2.player.effects!.find(f => f.id === 'poisoned')?.turns} turns, slop ${o2.player.slop}`);
}

// ---- Phase 2: factions & reputation ----
const adjacentTo = (g: Game, e: Entity): boolean => {   // put the player next to e
  const spot = DIRS8.find(([dx, dy]) => walkable(g.tileAt(e.x + dx, e.y + dy)) && !g.entityAt(e.x + dx, e.y + dy));
  if (!spot) return false;
  g.player.x = e.x + spot[0]; g.player.y = e.y + spot[1]; g.computeFov(); return true;
};
const near = (a: Entity, b: Entity, r = 8) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= r;
{
  // 1. three rat kills
  const g = new Game(21); openSpot(g); g.map.entities = g.map.entities.filter(e => !near(e, g.player, 20));
  g.player.hp = g.player.maxHp = 500;
  const t0 = g.tier('gutter').name, r0 = g.baseRep('gutter');
  for (let i = 0; i < 3; i++) { const r = spawnNear(g, 'rat'); while (r.hp > 0) g.attack(g.player, r); }
  const logged = g.messages.some(m => m.text === 'The Gutter Kin now regard you as Hated.');
  console.log(`P2-1 three rats: gutter ${r0} ${t0} -> ${g.baseRep('gutter')} ${g.tier('gutter').name}, logged ${logged}`);
  check(g.baseRep('gutter') === r0 - 30 && t0 === 'Disliked' && g.tier('gutter').name === 'Hated' && logged, 'P2-1 3 rats: gutter -30, Disliked -> Hated');

  // 2. rat speech
  const h = new Game(22); openSpot(h);
  const rat = spawnNear(h, 'rat'); const before = h.isHostile(rat);
  h.gainMutation('rat_speech');
  console.log(`P2-2 rat_speech: effRep gutter ${h.effRep('gutter')} (base ${h.baseRep('gutter')}), rat hostile ${before} -> ${h.isHostile(rat)}`);
  check(before && h.effRep('gutter') >= 0 && !h.isHostile(rat), 'P2-2 rat_speech makes rats non-hostile');

  // 3. cultists
  const c = new Game(23); openSpot(c);
  const cu = spawnNear(c, 'cultist'); const hostile0 = c.isHostile(cu);
  c.addSlop(20); while (c.pendingChoice) c.act({ t: 'choose', index: 0 });
  console.log(`P2-3 cultist: slop 0 hostile ${hostile0} (cult ${c.baseRep('cult')}), slop 20 hostile ${c.isHostile(cu)} (cult ${c.effRep('cult')} ${c.tier('cult').name})`);
  check(hostile0 && !c.isHostile(cu), 'P2-3 cultist hostile at slop 0, not at 20');
  const sewer = generateLevel(1, generateWorld(1).continents[0].entrances.find(e => e.theme === 'sewer')!, 1, 0);
  const nc = sewer.entities.filter(e => e.kind === 'cultist').length;
  check(nc >= 1 && nc <= 3, `1-3 cultists per sewer level (got ${nc})`);

  // 4. slop 60
  const s = new Game(24); s.addSlop(60); while (s.pendingChoice) s.act({ t: 'choose', index: 0 });
  const cityFs = Object.keys(s.rep).filter(f => f === 'crown' || f.startsWith('town:'));
  console.log(`P2-4 slop 60: ${cityFs.map(f => `${f} ${s.effRep(f)}(${s.baseRep(f)})`).join(' ')}`);
  check(cityFs.length > 2 && cityFs.every(f => s.effRep(f) === s.baseRep(f) - 10), 'P2-4 slop 60: towns + crown effRep = base - 10 (wary, not hunted)');
  const guard60 = s.map.entities.find(e => e.kind === 'guard'), priest = s.map.entities.find(e => e.kind === 'priest');
  check(!!guard60 && !s.isHostile(guard60), 'P2-4 slop 60: guards still peaceful');
  s.addSlop(20); while (s.pendingChoice) s.act({ t: 'choose', index: 0 });
  console.log(`P2-4b slop 80: crown ${s.effRep('crown')}, guard hostile ${s.isHostile(guard60!)}, priest hostile ${priest ? s.isHostile(priest) : 'n/a'}`);
  check(s.isHostile(guard60!) && (!priest || !s.isHostile(priest)), 'P2-4b slop 80: guards hunt you, priests still cleanse');

  // 5. attacking a townsperson
  const a = new Game(25);
  const tp = a.map.entities.filter(e => e.kind === 'townsfolk').find(t => a.map.entities.some(x => x.kind === 'guard' && near(x, t)))!;
  adjacentTo(a, tp);
  const tf = tp.faction!, town0 = a.baseRep(tf), crown0 = a.baseRep('crown');
  const kin = a.map.entities.filter(e => near(e, tp) && (e.faction === tf || e.kind === 'guard'));
  const calm0 = kin.every(e => !a.isHostile(e));
  a.attack(a.player, tp);
  const far = a.map.entities.filter(e => e.faction === tf && !near(e, tp));
  console.log(`P2-5 attack ${tf} townsperson: ${kin.length} kin+guards within 8 provoked ${kin.filter(e => e.provoked).length}, ${tf} ${town0} -> ${a.baseRep(tf)}, crown ${crown0} -> ${a.baseRep('crown')}, far kin provoked ${far.filter(e => e.provoked).length}/${far.length}`);
  check(calm0 && kin.some(e => e.kind === 'guard') && kin.every(e => e.provoked && a.isHostile(e)) && a.baseRep(tf) < town0 && a.baseRep('crown') < crown0 && a.met.has(tf), 'P2-5 attack provokes town + guards within 8; town and crown rep drop');

  // 5b. Shift+direction: deliberate attack through act(), vs. bump which swaps
  const ba = new Game(25);
  const bt = ba.map.entities.find(e => e.kind === 'townsfolk')!;
  adjacentTo(ba, bt);
  const [bdx, bdy] = [bt.x - ba.player.x, bt.y - ba.player.y], [tx0, ty0] = [bt.x, bt.y], bturn = ba.turn;
  ba.act({ t: 'move', dx: bdx, dy: bdy });
  const swapped = ba.player.x === tx0 && ba.player.y === ty0 && !bt.provoked && bt.hp === bt.maxHp;
  adjacentTo(ba, bt);
  const [adx, ady] = [bt.x - ba.player.x, bt.y - ba.player.y];
  const took = ba.act({ t: 'attack', dx: adx, dy: ady });
  const air = ba.act({ t: 'attack', dx: -adx, dy: -ady });
  console.log(`P2-5b forced attack: bump swapped ${swapped}, attack took turn ${took}, provoked ${!!bt.provoked}, hostile ${ba.isHostile(bt)}, turns ${bturn}->${ba.turn}, swing at air took turn ${air}`);
  check(swapped && took && !!bt.provoked && ba.isHostile(bt) && !air, 'P2-5b Shift-attack provokes a peaceful creature; bump still swaps; empty swing is free');

  // 6. ritual
  const r = new Game(26);
  const npc = r.map.entities.find(e => e.kind === 'townsfolk')!; adjacentTo(r, npc);
  const ow = r.continent.overworld, seenEnts = () => r.continent.entrances.filter(e => ow.seen[e.y * ow.w + e.x]).length;
  const pots0 = r.inv.find(x => x.id === 'potion_red')!.qty, rep0 = r.baseRep(npc.faction!), seen0 = seenEnts();
  r.act({ t: 'chat', dx: npc.x - r.player.x, dy: npc.y - r.player.y });
  const opened = r.pendingChoice?.kind === 'ritual';
  r.act({ t: 'choose', index: 0 });
  const pots1 = r.inv.find(x => x.id === 'potion_red')?.qty ?? 0;
  const whisper = r.messages.find(m => m.text.startsWith('They whisper'))?.text;
  adjacentTo(r, npc);
  r.act({ t: 'chat', dx: npc.x - r.player.x, dy: npc.y - r.player.y });
  const again = r.pendingChoice?.kind === 'ritual' || r.ritual(npc);
  console.log(`P2-6 ritual: choice ${opened}, red potions ${pots0} -> ${pots1}, ${npc.faction} ${rep0} -> ${r.baseRep(npc.faction!)}, entrances seen ${seen0} -> ${seenEnts()}, "${whisper}", second time ${again ? 'allowed' : 'refused'}`);
  check(opened && pots1 === pots0 - 1 && r.baseRep(npc.faction!) === rep0 + 15 && npc.ritual === true && seenEnts() > seen0 && !!whisper && !again, 'P2-6 ritual: potion used, +15, entrance revealed, refused twice');
  const cr = new Game(27); openSpot(cr); const cu2 = spawnNear(cr, 'cultist'); cr.addSlop(20); while (cr.pendingChoice) cr.act({ t: 'choose', index: 0 });
  const slop0 = cr.player.slop!; cr.ritual(cu2); while (cr.pendingChoice) cr.act({ t: 'choose', index: 0 });
  check(cr.player.slop === slop0 + 10 && cr.messages.some(m => m.text === 'You drink from the communal cup.'), 'cult ritual: +10 slop');

  // 7. wanted
  const w = new Game(28);
  const city = w.continent.cities.find(x => !x.capital)!;
  const guard = w.map.entities.find(e => e.kind === 'guard' && e.home === city.rect)!;
  const folk = w.map.entities.find(e => e.kind === 'townsfolk' && e.home === city.rect)!;
  const g0 = w.isHostile(guard);
  w.changeRep('crown', -70);
  console.log(`P2-7 wanted: crown ${w.baseRep('crown')} ${w.tier('crown').name}; ${city.name} guard hostile ${g0} -> ${w.isHostile(guard)}, townsperson hostile ${w.isHostile(folk)}`);
  check(w.baseRep('crown') === -60 && !g0 && w.isHostile(guard) && !w.isHostile(folk), 'P2-7 crown -60: guards hostile in a non-capital city');

  // 8. save v3 round trip + v2 -> v3 migration
  const pr = spawnNear(r, 'rat', 0, 1); pr.hp = pr.maxHp = 99; r.attack(r.player, pr);
  const r2 = Game.fromSave(r.toSave());
  const e2 = (uid: number) => r2.map.entities.find(e => e.uid === uid);
  const rtOk = JSON.stringify(r2.rep) === JSON.stringify(r.rep) && [...r2.met].join() === [...r.met].join() && e2(npc.uid)?.ritual === true && e2(pr.uid)?.provoked === true && e2(npc.uid)?.faction === npc.faction;
  console.log(`P2-8 save v3: rep ${Object.keys(r2.rep).length} factions, met [${[...r2.met]}], ritual ${e2(npc.uid)?.ritual}, provoked ${e2(pr.uid)?.provoked} -> ${rtOk ? 'ok' : 'BAD'}`);
  check(rtOk, 'P2-8 save v3 round trip: rep, met, ritual, provoked');
  const v2 = JSON.parse(new Game(29).toSave()); v2.v = 2; delete v2.rep; delete v2.met;
  let hostileGuard = -1;
  for (const sm of v2.maps) for (const e of sm.entities) {
    e.hostile = !['town', 'crown'].includes(CREATURES[e.kind].faction!); delete e.faction;
    if (e.kind === 'guard' && hostileGuard < 0) { e.hostile = true; hostileGuard = e.uid; }
  }
  const m2 = Game.fromSave(JSON.stringify(v2)), ref = new Game(29);
  const hg = m2.map.entities.find(e => e.uid === hostileGuard)!;
  const v2ok = hg.provoked === true && hg.faction === 'crown' && m2.isHostile(hg) && m2.map.entities.every(e => !('hostile' in e) && e.faction === ref.map.entities.find(x => x.uid === e.uid)?.faction && (e === hg || !e.provoked)) && JSON.stringify(m2.rep) === JSON.stringify(ref.rep);
  console.log(`P2-8a save v2->v3: hostile guard -> provoked ${hg.provoked}, ${m2.map.entities.length} entities re-factioned, rep defaults -> ${v2ok ? 'ok' : 'BAD'}`);
  check(v2ok, 'P2-8 v2 -> v3 migration');
}

if (failures) throw new Error(`SIM FAILED: ${failures} check(s)`);
console.log('SIM OK');
