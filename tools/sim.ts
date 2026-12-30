// Headless verification: world contract checks for 3 seeds + a bot that plays ~2000 turns.
import * as ROT from 'rot-js';
import { createHash } from 'crypto';
import { CREATURES, Entity, ITEMS, MUTATIONS, SKILLS, SLOP_THRESHOLDS, walkable } from '../src/defs';
import { rulerName } from '../src/history';
import { bookLore, compass, gravestoneLore, relicLine, rumourLore, statueLore } from '../src/lore';
import { generateLevel, MAX_DEPTH } from '../src/dungeon';
import { Choice, Game } from '../src/game';
import { bfs, DIRS8 } from '../src/rng';
import { bootsRumour, hasBoots, wardenCrypt, clueTunnel, greatCave, NEST, sealer } from '../src/story';
import { generateWorld } from '../src/world';
import { buyList, buyPrice, DISLIKED_LINES, giverCity, giverMarker, QUESTS, questOffer, sellList, stockList, SHOP_TIERS, buy as shopBuy, sell as shopSell } from '../src/talk';

let failures = 0;
// v5 talk helpers
const talkOpts = (g: Game): string[] => { const c = g.pendingChoice; return c?.kind === 'talk' ? c.options : []; };
const say = (g: Game, id: string): boolean => { const k = talkOpts(g).indexOf(id); if (k < 0) return false; g.act({ t: 'choose', index: k }); return true; };
const closeAll = (g: Game) => { for (let i = 0; i < 20 && g.pendingChoice; i++) { const c = g.pendingChoice; g.act({ t: 'choose', index: c.kind === 'talk' ? c.options.length - 1 : c.kind === 'trade' ? -1 : c.kind === 'mutation' ? 0 : 1 }); } };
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
      const giver = !g.quests.length && m.entities.find(e => e.giver && Math.hypot(e.x - p.x, e.y - p.y) < 40);
      if (giver) return [giver.x, giver.y];   // v5: take a job first (bumping the giver opens the talk menu)
      let best: [number, number] | null = null, bd = 1e9;
      for (const e of g.continent.entrances) {
        if (mapsVisited.has(`${e.id}:1`)) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; best = [e.x, e.y]; }
      }
      return best;
    }
    return m.down ?? null;
  };
  let picks = 0, spits = 0, accepted = 0, skillPicks = 0;
  for (let i = 0; i < 2000; i++) {
    if (g.dead) { deaths++; games++; g = new Game(777 + games); path = []; continue; }
    if (g.pendingChoice) {
      const ch = g.pendingChoice;
      if (ch.kind === 'talk') { const k = ch.options.indexOf('work'); if (k >= 0) accepted++; g.act({ t: 'choose', index: k >= 0 ? k : ch.options.length - 1 }); continue; }
      if (ch.kind === 'trade') { g.act({ t: 'choose', index: -1 }); continue; }
      if (ch.kind === 'skill') { g.act({ t: 'choose', index: 0 }); skillPicks++; continue; }   // v6: first offer
      g.act({ t: 'choose', index: ch.kind === 'mutation' ? Math.floor(Math.random() * ch.options.length) : 1 }); if (ch.kind === 'mutation') picks++; continue;
    }
    if (i % 50 === 49) g.addSlop(4);   // keep the mutation path exercised
    const p = g.player, m = g.map;
    mapsVisited.add(m.id); maxDepth = Math.max(maxDepth, m.depth);
    if (p.hp < p.maxHp * 0.4) { const k = g.inv.findIndex(s => s.id === 'potion_red' || s.id === 'food'); if (k >= 0) { g.act({ t: 'use', index: k }); continue; } }
    const foe = DIRS8.map(([dx, dy]) => g.entityAt(p.x + dx, p.y + dy)).find(e => e && g.isHostile(e));
    if (foe && g.hasMutation('acid_spit') && !g.cooldowns.acid_spit) { g.act({ t: 'fire', dx: foe.x - p.x, dy: foe.y - p.y }); spits++; continue; }
    if (foe) { g.act({ t: 'move', dx: foe.x - p.x, dy: foe.y - p.y }); continue; }
    if (m.items.some(it => it.x === p.x && it.y === p.y)) { g.act({ t: 'pickup' }); continue; }
    const bk = g.inv.findIndex(s => ITEMS[s.id].kind === 'book' && !g.lore.has(`r${ITEMS[s.id].lore![0]}:e${ITEMS[s.id].lore![1]}`));
    if (bk >= 0) { g.act({ t: 'use', index: bk }); continue; }   // read new books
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
  console.log(`P5-10 bot: completed ${games} game(s), level ${g.level}, skill picks ${skillPicks}, skills [${g.skillLine()}], known [${[...g.known]}]`);
  console.log(`P4-10 bot: quests accepted ${accepted}, quests [${g.quests.map(q => `${q.tpl}:${q.status}`)}]`);
  check(accepted > 0, 'P4-10 bot accepted a quest from a giver');
  console.log(`P3-10 bot lore: ${g.lore.size}/${g.loreTotal()} facts known [${[...g.lore]}]`);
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
  c.act({ t: 'move', dx: -spot[0], dy: -spot[1] });   // v5: bumping the priest opens the talk menu
  say(c, 'cleanse');
  const ch = c.pendingChoice as Choice | null;
  check(ch?.kind === 'cleanse' && ch.cost === 450, 'priest offers cleanse for 10x slop');
  c.act({ t: 'choose', index: 0 });
  console.log(`cleanse: gold 1000 -> ${c.gold}, slop 45 -> ${c.player.slop}, mutations ${nm} -> ${c.player.mutations!.length} (removed ${lastMut})`);
  check(c.gold === 550 && c.player.slop === 20 && c.player.mutations!.length === nm - 1 && !c.player.mutations!.includes(lastMut), 'cleanse: gold deducted, slop reset, newest mutation removed');

  // save v2 round-trip incl. effects + mutations
  h.addEffect(h.player, 'glowing', 33); h.addSlop(5); h.computeFov();
  const blob = h.toSave(), h2 = Game.fromSave(blob);
  check(JSON.stringify(h2.player) === JSON.stringify(h.player) && h2.map.tiles.join() === h.map.tiles.join() && h2.map.seen.join() === h.map.seen.join() && h2.cooldowns.acid_spit === h.cooldowns.acid_spit, 'save v2 round-trip (effects, mutations, slop, tiles, seen)');
  check(JSON.parse(blob).v === 6, 'save is v6');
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
  const opened = talkOpts(r).includes('share');   // v5: Share a potion is a talk option
  say(r, 'share');
  const pots1 = r.inv.find(x => x.id === 'potion_red')?.qty ?? 0;
  const whisper = r.messages.find(m => m.text.startsWith('They whisper'))?.text;
  adjacentTo(r, npc);
  r.act({ t: 'chat', dx: npc.x - r.player.x, dy: npc.y - r.player.y });
  const again = talkOpts(r).includes('share') || r.ritual(npc); closeAll(r);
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

// ---- Phase 3: history, lore, relics, journal (CONTRACT-v4 §6) ----
{
  // 1. determinism + ruler counts + reigns in sequence
  const counts: string[] = [];
  for (const seed of [1, 42, 12345]) {
    const a = generateWorld(seed).continents[0], b = generateWorld(seed).continents[0];
    const h = a.history!, tombs = a.entrances.filter(e => e.theme === 'tomb').length;
    const seq = h.rulers.every((r, i) => r.from < r.to && (i === 0 || r.from >= h.rulers[i - 1].to));
    check(JSON.stringify(h) === JSON.stringify(b.history), `P3-1 seed ${seed}: history deterministic`);
    check(h.rulers.length >= Math.min(4, tombs) && h.rulers.length <= Math.min(8, tombs) && seq, `P3-1 seed ${seed}: ruler count / reigns in sequence`);
    check(h.rulers.every(r => r.events.length >= 2 && r.events.length <= 4) && h.rulers[0].events[0].type === 'founding' && h.rulers[0].events[0].city === a.cities.findIndex(c => c.capital), `P3-1 seed ${seed}: 2-4 events, ruler 0 founds the capital`);
    check(h.rulers.every(r => r.events.every(e => e.type !== 'war' || (e.foe !== undefined && e.foe !== r.id && h.rulers[e.foe].city === e.city))), `P3-1 seed ${seed}: wars name a real other ruler + their city`);
    check(h.rulers.every(r => !r.events.some(e => e.type === 'pact' && e.with === 'cult') || r.death === 'slop' || r.death === 'vanished'), `P3-1 seed ${seed}: cult pacts end in slop or vanishing`);
    counts.push(`seed ${seed}: ${h.rulers.length} rulers / ${tombs} tombs [${h.rulers.map(r => `${rulerName(r)} ${r.from}-${r.to} ${r.events.map(e => e.type + (e.with ? ':' + e.with : '')).join('+')} †${r.death}`).join('; ')}]`);
    // 2. tombs renamed after their ruler; relics registered
    check(h.rulers.every(r => { const t = a.entrances.find(e => e.id === r.tomb); return t?.theme === 'tomb' && t.name === `Tomb of ${rulerName(r)}`; }), `P3-2 seed ${seed}: every ruler's tomb is a real tomb named after them`);
    check(h.rulers.every(r => ITEMS[r.relic]?.relic === r.id), `P3-2 seed ${seed}: relics in ITEMS`);
  }
  console.log(`P3-1 history deterministic; ${counts.join('\n      ')}`);
  console.log('P3-2 tombs renamed: ' + generateWorld(42).continents[0].entrances.filter(e => e.theme === 'tomb').map(e => `${e.id} "${e.name}"`).join(', ') + '; relics ' + generateWorld(42).continents[0].history!.rulers.map(r => `${ITEMS[r.relic].name} [${ITEMS[r.relic].kind}: ${ITEMS[r.relic].powers}]`).join(', '));

  // 3. relic placement on depth 3 of ruler 0's tomb
  const w42 = generateWorld(42), c42 = w42.continents[0], h42 = c42.history!, r0 = h42.rulers[0];
  const tomb0 = c42.entrances.find(e => e.id === r0.tomb)!;
  const L = generateLevel(42, tomb0, 3, 0, h42), L0 = generateLevel(42, tomb0, 3, 0);
  const dead = (m: typeof L) => m.entities.filter(e => e.faction === 'dead').length;
  const relicIt = L.items.find(i => i.id === r0.relic);
  const chestI = Object.keys(L.chestLoot ?? {}).map(Number)[0];
  console.log(`P3-3 ${L.id} "${L.name}": relic ${relicIt ? `at ${relicIt.x},${relicIt.y} on ${L.tiles[relicIt.y * L.w + relicIt.x]}` : 'MISSING'}, undead ${dead(L0)} -> ${dead(L)}, chest ${chestI !== undefined ? `${L.tiles[chestI]} with ${L.chestLoot![chestI].qty} gold` : 'none'}, tiles unchanged elsewhere ${L.tiles.filter((t, i) => t !== L0.tiles[i]).length} diff`);
  check(!!relicIt && walkable(L.tiles[relicIt.y * L.w + relicIt.x]) && dead(L) >= dead(L0) + 2, 'P3-3 relic on the floor of tomb depth 3, +2 undead');
  check(chestI !== undefined && L.chestLoot![chestI].qty >= 20 && L.chestLoot![chestI].qty <= 50, 'P3-3 chest with 20-50 gold beside the relic');
  const books = [1, 2].map(d => generateLevel(42, c42.entrances.find(e => e.theme === 'catacomb')!, d, 0, h42).items.filter(i => ITEMS[i.id]?.kind === 'book').length);
  const churchBooks = c42.overworld.items.filter(i => ITEMS[i.id]?.kind === 'book').length;
  check(books.every(n => n >= 1 && n <= 2) && churchBooks === c42.entrances.filter(e => e.theme === 'catacomb').length, 'P3-3 books: 1-2 per catacomb level, 1 per church');

  // 4. 200 texts, no leftover symbols
  const texts: [string, string][] = [];
  for (const seed of [1, 42, 12345, 99]) {
    const c = generateWorld(seed).continents[0], h = c.history!, ow = c.overworld;
    for (let i = 0; i < ow.tiles.length; i++) if (ow.tiles[i] === 'ow_gravestone') texts.push(['gravestone', gravestoneLore(h, c.cities, c.entrances, i % ow.w, (i / ow.w) | 0).text]);
    for (let i = 0; i < ow.tiles.length; i++) if (ow.tiles[i] === 'statue') texts.push(['statue', statueLore(h, c.cities, i % ow.w, (i / ow.w) | 0).text]);
    for (const r of h.rulers) {
      r.events.forEach((_, k) => texts.push(['book', bookLore(h, c.cities, r.id, k).text]));
      for (let s = 0; s < 10; s++) texts.push(['rumour', rumourLore(h, c.cities, c.entrances, r.id, `sim${s}`, 20 + s * 20, 30 + s * 10).text]);
      texts.push(['relic', relicLine(h, c.cities, r.id)]);
    }
  }
  const bad = texts.filter(([, t]) => /#|\(\(|undefined|NaN/.test(t) || t.length < 20);
  console.log(`P3-4 ${texts.length} texts, ${bad.length} bad${bad.length ? ': ' + bad.slice(0, 3).map(b => b[1]).join(' | ') : ''}`);
  for (const kind of ['gravestone', 'statue', 'book', 'rumour']) console.log(`      ${kind}: "${texts.find(t => t[0] === kind)?.[1]}"`);
  check(texts.length >= 200 && !bad.length && ['gravestone', 'statue', 'book', 'rumour'].every(k => texts.some(t => t[0] === k)), 'P3-4 200+ texts with no leftover symbols');
  const g1 = gravestoneLore(h42, c42.cities, c42.entrances, 10, 10).text;
  check(g1 === gravestoneLore(h42, c42.cities, c42.entrances, 10, 10).text, 'P3-4 same source, same words');

  // 5. rumours point the right way
  const rg = new Game(42);
  const speaker = rg.map.entities.find(e => e.kind === 'townsfolk')!;
  let dirOk = 0, dirN = 0, sample = '';
  for (let i = 0; i < 12; i++) {
    const l = rg.rumour(speaker), r = rg.hist.rulers[+l.facts[0].slice(1).split(':')[0]], t = rg.continent.entrances.find(e => e.id === r.tomb)!;
    const want = compass(t.x - speaker.x, t.y - speaker.y);
    dirN++; if (l.text.includes(` ${want}`) && !['north', 'south', 'east', 'west'].some(d => d !== want && new RegExp(`(^|[^-])\\b${d}\\b(?!-)`).test(l.text.replace(want, '')))) dirOk++;
    sample ||= `"${l.text}" (speaker ${speaker.x},${speaker.y} -> ${t.id} ${t.x},${t.y}: ${want})`;
  }
  console.log(`P3-5 rumour directions ${dirOk}/${dirN}: ${sample}`);
  check(dirOk === dirN, 'P3-5 rumour compass direction matches speaker -> tomb');
  const chatG = new Game(42); const tf = chatG.map.entities.find(e => e.kind === 'townsfolk')!; adjacentTo(chatG, tf);
  let heard = 0; for (let i = 0; i < 20; i++) { const n0 = chatG.messages.length; chatG.act({ t: 'chat', dx: tf.x - chatG.player.x, dy: tf.y - chatG.player.y }); say(chatG, 'rumour'); closeAll(chatG); if (chatG.messages.slice(n0).some(m => m.text.includes('Tomb of'))) heard++; adjacentTo(chatG, tf); }
  console.log(`P3-5b chat: ${heard}/20 Rumour options gave rumours, lore ${chatG.lore.size}`);
  check(heard === 20 && chatG.lore.size > 0, 'P3-5b the Rumour talk option gives a relic rumour (v5: an option, not a coin flip)');

  // 6. relic powers
  let battle: { seed: number; rid: number } | null = null, pactD: { seed: number; rid: number } | null = null;
  for (let seed = 1; seed < 400 && (!battle || !pactD); seed++) {
    const h = generateWorld(seed).continents[0].history!;
    for (const r of h.rulers) {
      if (!battle && r.death === 'battle' && ITEMS[r.relic].powers!.includes('might')) battle = { seed, rid: r.id };
      if (!pactD && ITEMS[r.relic].powers!.includes('dead_pact')) pactD = { seed, rid: r.id };
    }
  }
  check(!!battle && !!pactD, 'P3-6 found battle-death and dead-pact relics');
  if (battle) {
    const g = new Game(battle.seed), r = g.hist.rulers[battle.rid], it = ITEMS[r.relic];
    g.inv.push({ id: r.relic, qty: 1 });
    const slotKey = ({ weapon: 'weapon', armor: 'armor', shield: 'shield', amulet: 'amulet' } as const)[it.kind as 'weapon'];
    const base = it.kind === 'amulet' ? null : r.relicBase;
    if (base) { g.inv.push({ id: base, qty: 1 }); g.act({ t: 'use', index: g.inv.length - 1 }); }
    const atk0 = g.atk;
    g.act({ t: 'use', index: g.inv.findIndex(s => s.id === r.relic) });
    console.log(`P3-6a seed ${battle.seed} ${rulerName(r)} (†battle) ${it.name} [${it.kind}: ${it.powers}] in ${slotKey}: atk ${atk0} (plain ${base ?? 'nothing'}) -> ${g.atk}`);
    check((g as any)[slotKey] === r.relic && g.atk === atk0 + 2, 'P3-6 battle relic: +2 atk over its base item');
  }
  if (pactD) {
    const g = new Game(pactD.seed), r = g.hist.rulers[pactD.rid], it = ITEMS[r.relic];
    openSpot(g); g.map.entities = g.map.entities.filter(e => !near(e, g.player, 20)); const sk = spawnNear(g, 'skeleton'); const h0 = g.isHostile(sk);
    g.inv.push({ id: r.relic, qty: 1 }); g.act({ t: 'use', index: g.inv.length - 1 });
    const hp0 = g.player.hp; for (let i = 0; i < 10; i++) g.act({ t: 'wait' });
    console.log(`P3-6b seed ${pactD.seed} ${it.name} [${it.powers}]: skeleton hostile ${h0} -> ${g.isHostile(sk)}, dead effRep ${g.effRep('dead')} (base ${g.baseRep('dead')}), hp ${hp0} -> ${g.player.hp}`);
    check(h0 && !g.isHostile(sk) && g.player.hp >= hp0, 'P3-6 dead-pact relic: skeletons non-hostile');
  }
  { // the remaining powers, applied straight from the table
    const g = new Game(3); openSpot(g); ITEMS.__sim_relic = { name: 'sim relic', glyph: '"', fg: '#ffd060', kind: 'amulet', relic: 0, powers: ['purity', 'antidote'] };
    g.inv.push({ id: '__sim_relic', qty: 1 }); g.act({ t: 'use', index: g.inv.length - 1 });
    g.addSlop(10); g.addEffect(g.player, 'poisoned', 5);
    check(g.player.slop === 5 && !g.hasEffect(g.player, 'poisoned'), 'P3-6c purity halves slop, antidote blocks poison');
    delete ITEMS.__sim_relic; g.amulet = null;
  }

  // 7. journal: reading a book adds its fact
  const jg = new Game(42); const jr = jg.hist.rulers[1] ?? jg.hist.rulers[0];
  const bid = Object.keys(ITEMS).find(id => ITEMS[id].kind === 'book' && ITEMS[id].lore?.[0] === jr.id && id.startsWith('book_42_0_'))!;
  jg.inv.push({ id: bid, qty: 1 });
  const n0 = jg.lore.size, key = `r${jr.id}:e${ITEMS[bid].lore![1]}`;
  jg.act({ t: 'use', index: jg.inv.length - 1 });
  console.log(`P3-7 read "${ITEMS[bid].name}": "${jg.messages[jg.messages.length - 2].text}" -> lore ${n0} -> ${jg.lore.size}/${jg.loreTotal()} (has ${key}: ${jg.lore.has(key)}), book kept ${jg.inv.some(s => s.id === bid)}`);
  check(jg.lore.has(key) && jg.lore.size === n0 + 1 && jg.inv.some(s => s.id === bid), 'P3-7 book adds its fact key and is kept');

  // 8. v0.4 overworld unchanged (seed 42)
  const c8 = generateWorld(42).continents[0];
  const hash = createHash('sha1').update(c8.overworld.tiles.join(',') + '#' + c8.entrances.map(e => `${e.id}:${e.theme}:${e.x},${e.y}`).join('|')).digest('hex').slice(0, 12);
  const ents = c8.overworld.entities.map(e => `${e.kind}@${e.x},${e.y}`).join('|');
  console.log(`P3-8 seed 42 overworld hash ${hash} (expected 7e929f514c1c), ${c8.overworld.entities.length} creatures`);
  check(hash === '7e929f514c1c', 'P3-8 world layout unchanged from v0.4');
  check(ents === generateWorld(42).continents[0].overworld.entities.map(e => `${e.kind}@${e.x},${e.y}`).join('|'), 'P3-8 creature spawns stable');

  // 9. save v4 round trip + v3 / v1 migrations
  const sg = new Game(42); const sr = sg.hist.rulers[0];
  sg.inv.push({ id: sr.relic, qty: 1 }); sg.act({ t: 'use', index: sg.inv.length - 1 });
  sg.read(bookLore(sg.hist, sg.continent.cities, sr.id, 0)); sg.lore.add(`r${sr.id}:relic`);
  const slot = (['weapon', 'armor', 'shield', 'amulet'] as const).find(k => sg[k] === sr.relic)!;
  const sblob = sg.toSave(), sg2 = Game.fromSave(sblob);
  const v4ok = JSON.parse(sblob).v === 6 && [...sg2.lore].join() === [...sg.lore].join() && sg2[slot] === sr.relic && sg2.atk === sg.atk && sg2.def === sg.def;
  const v3 = JSON.parse(sblob); v3.v = 3; delete v3.lore; delete v3.amulet; if (slot === 'amulet') v3.inv = v3.inv.filter((s: { id: string }) => s.id !== sr.relic);
  for (const sm of v3.maps) for (const it of sm.items) if (ITEMS[it.id]?.kind === 'book') it.id = 'scroll';   // v3 worlds had no books
  const sg3 = Game.fromSave(JSON.stringify(v3));
  const v3ok = sg3.lore.size === 0 && sg3.amulet === null && sg3.continent.entrances.find(e => e.id === sr.tomb)!.name === `Tomb of ${rulerName(sr)}`;
  console.log(`P3-9 save v4: lore ${sg2.lore.size}, ${slot} ${ITEMS[sg2[slot]!].name} -> ${v4ok ? 'ok' : 'BAD'}; v3 -> v4: lore [] ${v3ok ? 'ok' : 'BAD'} (tomb renamed on load); v1 -> v4 covered above`);
  check(v4ok, 'P3-9 save v4 round trip keeps lore + equipped relic');
  check(v3ok, 'P3-9 v3 -> v4 migration');
}

// ---- Phase 4: talk, shops, quests, followers (CONTRACT-v5 §7) ----
{
  const talkTo = (g: Game, e: Entity): string[] => { closeAll(g); adjacentTo(g, e); g.act({ t: 'chat', dx: e.x - g.player.x, dy: e.y - g.player.y }); return talkOpts(g); };
  const givers = (g: Game) => g.continent.overworld.entities.filter(e => e.giver);
  const findOffer = (tpl: string): { g: Game; e: Entity; seed: number } => {
    for (let seed = 40; seed < 120; seed++) {
      const g = new Game(seed);
      for (const e of givers(g)) for (const k of [0, 1, 2, 3]) {   // first offers are easy jobs (v0.7.1), so look further down each city's sequence
        g.questCounts[giverCity(e)] = k;
        if (questOffer(g, giverCity(e))?.tpl === tpl) return { g, e, seed };
        g.questCounts[giverCity(e)] = 0;
      }
    }
    throw new Error(`no ${tpl} offer found`);
  };
  const accept = (g: Game, e: Entity) => { talkTo(g, e); say(g, 'work'); return g.quests[g.quests.length - 1]; };
  const calm = (g: Game) => { g.map.entities = g.map.entities.filter(e => !g.isHostile(e)); g.player.hp = g.player.maxHp = 999; };
  const cheb = (a: Entity, b: Entity) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  /** stand on (x, y) with the follower 2-3 tiles away, then wait for them to catch up. */
  const catchUp = (g: Game, f: Entity, x: number, y: number): number => {
    g.player.x = x; g.player.y = y;
    const m = g.map, spot = [] as [number, number][];
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); if (d >= 2 && walkable(g.tileAt(x + dx, y + dy)) && !g.entityAt(x + dx, y + dy)) spot.push([x + dx, y + dy]); }
    if (spot.length) { f.x = spot[0][0]; f.y = spot[0][1]; }
    const d0 = cheb(f, g.player);
    for (let i = 0; i < 6 && cheb(f, g.player) > 1; i++) g.act({ t: 'wait' });
    return d0;
  };

  // 1. dialogue gating
  {
    const g = new Game(42); g.player.slop = 10;
    const mer = g.map.entities.find(e => e.kind === 'merchant')!, pri = g.map.entities.find(e => e.kind === 'priest')!, giv = givers(g)[0];
    const om = talkTo(g, mer), op = talkTo(g, pri), og = talkTo(g, giv); closeAll(g);
    adjacentTo(g, mer); const t0 = g.turn; g.act({ t: 'move', dx: mer.x - g.player.x, dy: mer.y - g.player.y });
    const bumpTalk = g.pendingChoice?.kind === 'talk' && g.turn === t0; closeAll(g);
    const f = mer.faction!;
    g.rep[f] = -20; const od = talkTo(g, mer), line = (g.pendingChoice as { line?: string } | null)?.line ?? ''; closeAll(g);
    g.rep[f] = -60; const hostile = g.isHostile(mer), oh = talkTo(g, mer); closeAll(g);
    console.log(`P4-1 dialogue: merchant [${om}] priest [${op}] giver [${og}]; bump merchant -> talk ${bumpTalk}; Disliked [${od}] ${line}; Hated hostile ${hostile}, menu [${oh}]`);
    check(om.includes('trade') && op.includes('cleanse') && og.includes('work') && om[om.length - 1] === 'bye' && bumpTalk, 'P4-1 default rep: Trade / Cleanse / Work offered; bump opens talk for free');
    check(od.join() === 'bye' && DISLIKED_LINES.includes(line) && hostile && !oh.length, 'P4-1 Disliked: only Bye; Hated: hostile, no talk');
    const cg = new Game(23); openSpot(cg); const cu = spawnNear(cg, 'cultist'); cg.rep.cult = 30;
    const c0 = cg.player.slop!, cr0 = cg.baseRep('cult'), oc = talkTo(cg, cu); say(cg, 'rite'); closeAll(cg);
    const again = talkTo(cg, cu); closeAll(cg);
    console.log(`P4-1b cultist at Favored: [${oc}], slop ${c0} -> ${cg.player.slop}, cult ${cr0} -> ${cg.baseRep('cult')}, second time [${again}]`);
    check(oc.includes('rite') && cg.player.slop === c0 + 10 && cg.baseRep('cult') === cr0 + 5 && !again.includes('rite'), 'P4-1b Join the rite: +10 slop, +5 cult, once per cultist');
  }
  // 2. shop prices
  {
    const g = new Game(42); g.gold = 1000;
    const mer = g.map.entities.find(e => e.kind === 'merchant')!, f = mer.faction!;
    const id = buyList(g, mer)[0].id, base = ITEMS[id].price!;
    const at = (rep: number) => { g.rep[f] = rep; return buyPrice(g, mer, id); };
    const [pn, pf, pr] = [at(10), at(30), at(80)];
    g.rep[f] = 10; talkTo(g, mer); say(g, 'trade');
    const gold0 = g.gold, n0 = g.inv.find(s => s.id === id)?.qty ?? 0;
    g.act({ t: 'choose', index: 0 });
    const bought = gold0 - g.gold === pn && (g.inv.find(s => s.id === id)?.qty ?? 0) === n0 + 1;
    g.act({ t: 'choose', index: -2 });
    const sl = sellList(g, mer), red = sl.findIndex(r => r.id === 'potion_red'), dag = sl.findIndex(r => r.id === 'dagger');
    const g1 = g.gold; g.act({ t: 'choose', index: red }); const sold = g.gold - g1;
    const g2 = g.gold; g.act({ t: 'choose', index: sellList(g, mer).findIndex(r => r.id === 'dagger') }); const eqKept = g.gold === g2 && g.inv.some(s => s.id === 'dagger');
    closeAll(g);
    g.rep[f] = 30; const sellFav = sellList(g, mer).find(r => r.id === 'potion_red')?.price;
    g.rep[f] = -20; const disl = talkTo(g, mer); const refused = !shopBuy(g, mer, 0); closeAll(g);
    console.log(`P4-2 shop: ${id} base ${base} -> Neutral ${pn}, Favored ${pf}, Revered ${pr}; bought ok ${bought}; sold red potion +${sold} (Favored ${sellFav}); dagger (equipped, row ${dag}) kept ${eqKept}; Disliked menu [${disl}] trade refused ${refused}`);
    check(pn === base && pf === Math.round(base * SHOP_TIERS.Favored.buy) && pr === Math.round(base * SHOP_TIERS.Revered.buy) && pr! < pf! && pf! < pn!, 'P4-2 buy price x1 / x0.85 / x0.7 by tier');
    check(bought && sold === Math.floor(30 * 0.4) && sellFav === Math.floor(30 * 0.5) && dag >= 0 && eqKept && !disl.includes('trade') && refused, 'P4-2 buy/sell gold, equipped unsellable, Disliked no trade');
  }
  // 3. stock
  {
    const a = new Game(42), b = new Game(42);
    const ma = a.map.entities.filter(e => e.kind === 'merchant'), mb = b.map.entities.filter(e => e.kind === 'merchant');
    const same = ma.every((m, k) => stockList(a, m).join() === stockList(b, mb[k]).join());
    const sizes = ma.map(m => stockList(a, m).length), capM = ma.filter(m => a.continent.cities[+m.faction!.slice(5)].capital);
    const capOk = capM.every(m => stockList(a, m).some(id => ['chain_armor', 'sword', 'axe'].includes(id)));
    const m = ma[0]; a.gold = 1000; const first = buyList(a, m)[0];
    shopBuy(a, m, 0); const gone = !buyList(a, m).some(r => r.k === first.k);
    a.turn += 499; const still = !buyList(a, m).some(r => r.k === first.k); a.turn += 1; const back = buyList(a, m).some(r => r.k === first.k);
    console.log(`P4-3 stock: ${ma.length} merchants, sizes [${sizes}], merchant ${m.uid}: [${stockList(a, m)}]; deterministic ${same}; capital has chain/sword/axe ${capOk}; bought ${first.id}: gone ${gone}, at +499 still gone ${still}, at +500 back ${back}`);
    check(same && sizes.every(n => n >= 4 && n <= 7) && capOk && capM.length > 0, 'P4-3 stock deterministic, 4-7 items, capital stocks chain/sword/axe');
    check(gone && still && back, 'P4-3 bought item gone, restocked after 500 turns');
  }
  // 4. clear_nest
  {
    const { g, e, seed } = findOffer('clear_nest'); calm(g);
    const q = accept(g, e), town = `town:${q.city}`, ent = g.continent.entrances.find(x => x.id === q.target)!;
    const seenOk = g.continent.overworld.seen[ent.y * g.continent.overworld.w + ent.x] === 1;
    openSpot(g); const r0 = spawnNear(g, 'rat'); while (r0.hp > 0) g.attack(g.player, r0);
    const outside = q.count;
    g.player.x = ent.x; g.player.y = ent.y; g.act({ t: 'down' }); calm(g);
    const sewerId = g.map.id;
    for (let k = 0; k < q.need; k++) { const r = spawnNear(g, k % 2 ? 'slime' : 'rat', 0, 1); while (r.hp > 0) g.attack(g.player, r); }
    closeAll(g); g.act({ t: 'wait' });   // v6: level-ups queue skill picks
    const told = g.messages.some(m => m.text.startsWith('Quest complete: return to'));
    g.player.x = g.map.up![0]; g.player.y = g.map.up![1]; g.act({ t: 'up' });
    const gold0 = g.gold, rep0 = g.baseRep(town), crown0 = g.baseRep('crown');
    talkTo(g, e); const ti = say(g, 'turnin');
    const next = questOffer(g, q.city);
    console.log(`P4-4 clear_nest (seed ${seed}, ${g.continent.cities[q.city].name}): need ${q.need}, kill outside counted ${outside}, ${q.count} in ${sewerId}, told ${told}, entrance seen ${seenOk}; turn in ${ti}: ${q.status}, gold +${g.gold - gold0} (${q.gold}), ${town} ${rep0} -> ${g.baseRep(town)}, crown ${crown0} -> ${g.baseRep('crown')}; next offer ${next?.tpl} #${next?.n}`);
    check(seenOk && outside === 0 && q.count === q.need && told && sewerId.startsWith(`sewer_${q.city}_`), 'P4-4 clear_nest counts only that city\'s sewer kills');
    check(ti && q.status === 'done' && g.gold - gold0 === q.gold && q.gold >= 60 && q.gold <= 100 && g.baseRep(town) === rep0 + 15 && g.baseRep('crown') === crown0 + 5 && !!next && next.n === 1, 'P4-4 turn in: gold + rep, next offer is a new quest');
  }
  // 5. recover_relic, both endings
  {
    const runRelic = (choice: 'handover' | 'keep') => {
      const { g, e } = findOffer('recover_relic');
      const q = accept(g, e), relic = g.hist.rulers[q.ruler!].relic, town = `town:${q.city}`;
      g.inv.push({ id: relic, qty: 1 }); g.act({ t: 'wait' });
      const gold0 = g.gold, rep0 = g.baseRep(town), opts = talkTo(g, e);
      say(g, choice);
      return { q, opts, gold: g.gold - gold0, rep: g.baseRep(town) - rep0, has: g.inv.some(s => s.id === relic), name: ITEMS[relic].name };
    };
    const h = runRelic('handover'), k = runRelic('keep');
    console.log(`P4-5 recover_relic "${QUESTS.recover_relic.goal(findOffer('recover_relic').g, h.q)}": options [${h.opts}]; hand over: ${h.q.status}, relic kept ${h.has}, gold +${h.gold}, town ${h.rep > 0 ? '+' : ''}${h.rep}; keep: ${k.q.status}, relic kept ${k.has}, town ${k.rep}`);
    check(h.opts.includes('handover') && h.opts.includes('keep') && h.q.status === 'done' && !h.has && h.gold === 200 && h.rep === 20, 'P4-5 hand over: relic removed, +200 gold, town +20');
    check(k.q.status === 'failed' && k.has && k.rep === -10, 'P4-5 keep: relic stays, quest fails, town -10');
  }
  // 6. rescue
  {
    const { g, e, seed } = findOffer('rescue');
    const q = accept(g, e), ent = g.continent.entrances.find(x => x.id === q.target)!, ow = g.map;
    g.player.x = ent.x; g.player.y = ent.y; g.act({ t: 'down' }); calm(g);
    const L1 = g.map; g.player.x = L1.down![0]; g.player.y = L1.down![1]; g.act({ t: 'down' }); calm(g);
    const L2 = g.map, lost = L2.entities.find(x => x.uid === q.lost && x.lost)!;
    const placed = !!lost && L2.depth === 2;
    adjacentTo(g, lost); g.act({ t: 'wait' });
    const follows = !!lost.follower;
    const d2 = catchUp(g, lost, L2.up![0], L2.up![1]); const adj2 = cheb(lost, g.player);
    g.act({ t: 'up' }); const up1 = g.map === L1 && L1.entities.includes(lost) && !L2.entities.includes(lost);
    catchUp(g, lost, L1.up![0], L1.up![1]); g.act({ t: 'up' });
    const out = g.map === ow && ow.entities.includes(lost);
    const notYet = QUESTS.rescue.ready(g, q);
    adjacentTo(g, e); catchUp(g, lost, g.player.x, g.player.y); adjacentTo(g, e); catchUp(g, lost, g.player.x, g.player.y);
    const gold0 = g.gold, opts = talkTo(g, e); say(g, 'turnin');
    console.log(`P4-6 rescue (seed ${seed}) "${QUESTS.rescue.goal(g, q)}": placed on ${L2.id} ${placed}, follows ${follows}, caught up ${d2} -> ${adj2}, up the stairs ${up1}, out to the overworld ${out}, ready at the entrance ${notYet}; in the city [${opts}] -> ${q.status}, gold +${g.gold - gold0}, removed ${!ow.entities.includes(lost)}`);
    check(placed && follows && adj2 <= 1 && up1 && out && !notYet, 'P4-6 lost person on depth 2 follows up the stairs and out');
    check(opts.includes('turnin') && q.status === 'done' && g.gold - gold0 === 120 && !ow.entities.includes(lost), 'P4-6 turn in inside the city completes the rescue');
    // second run: the lost person dies
    const { g: h, e: he } = findOffer('rescue');
    const hq = accept(h, he), hent = h.continent.entrances.find(x => x.id === hq.target)!, town = `town:${hq.city}`;
    h.player.x = hent.x; h.player.y = hent.y; h.act({ t: 'down' }); calm(h);
    h.player.x = h.map.down![0]; h.player.y = h.map.down![1]; h.act({ t: 'down' }); calm(h);
    const hl = h.map.entities.find(x => x.uid === hq.lost)!; adjacentTo(h, hl); h.act({ t: 'wait' });
    const rep0 = h.baseRep(town), gob = spawnNear(h, 'goblin', 5, 5); gob.x = hl.x + 1; gob.y = hl.y; if (h.entityAt(gob.x, gob.y) !== gob) { gob.x = hl.x - 1; }
    for (let i = 0; i < 200 && hl.hp > 0; i++) h.attack(gob, hl);
    console.log(`P4-6b lost person killed by a goblin: hp ${hl.hp}, quest ${hq.status}, ${town} ${rep0} -> ${h.baseRep(town)}`);
    check(hl.hp <= 0 && hq.status === 'failed' && h.baseRep(town) === rep0 - 10, 'P4-6b dead lost person fails the quest (town -10)');
  }
  // 7 + 8. cure, marker lifecycle, quest limit
  {
    const { g, e } = findOffer('cure');
    const m0 = giverMarker(g, e);
    const q = accept(g, e); const m1 = giverMarker(g, e);
    g.inv.push({ id: 'potion_green', qty: 3 }); g.act({ t: 'wait' }); const m2 = giverMarker(g, e);
    const gold0 = g.gold; talkTo(g, e); say(g, 'turnin'); const m3 = giverMarker(g, e);
    const greens = g.inv.find(s => s.id === 'potion_green')?.qty ?? 0;
    console.log(`P4-7 cure: ${q.status}, green potions 3 -> ${greens}, gold +${g.gold - gold0}`);
    check(q.status === 'done' && greens === 1 && g.gold - gold0 === 50, 'P4-7 cure: 2 green potions removed, 50 gold paid');
    const lg = new Game(42), gs = givers(lg);
    for (const x of gs.slice(0, 3)) accept(lg, x);
    const n3 = lg.quests.filter(x => x.status === 'active').length;
    const fourth = accept(lg, gs[3]); const n4 = lg.quests.filter(x => x.status === 'active').length;
    console.log(`P4-8 limits: ${gs.length} givers, active after 3 accepts ${n3}, after a 4th ${n4} ("${lg.messages[lg.messages.length - 1].text}"); markers offer ${m0} -> accepted ${m1} -> ready ${m2} -> turned in ${m3}`);
    check(n3 === 3 && n4 === 3 && gs.length >= 4 && fourth.city !== giverCity(gs[3]), 'P4-8 a 4th quest cannot be accepted');
    check(m0 === '!' && m1 === null && m2 === '?' && m3 === '!', 'P4-8 giver marker ! -> none -> ? -> !');
  }
  // 9. save v5 + migrations
  {
    const { g, e } = findOffer('clear_nest');
    const q = accept(g, e); q.count = 2;
    const fol = spawnNear(g, 'townsfolk', 0, 1); Object.assign(fol, { follower: true, name: 'Test', faction: 'town:0' });
    const mer = g.map.entities.find(x => x.kind === 'merchant')!; g.gold = 500; shopBuy(g, mer, 0);
    const blob = g.toSave(), g2 = Game.fromSave(blob), mer2 = g2.map.entities.find(x => x.uid === mer.uid)!;
    const ok = JSON.parse(blob).v === 6 && JSON.stringify(g2.quests) === JSON.stringify(g.quests) && g2.map.entities.some(x => x.uid === fol.uid && x.follower && x.name === 'Test')
      && JSON.stringify(buyList(g2, mer2)) === JSON.stringify(buyList(g, mer)) && givers(g2).length === givers(g).length;
    const v4 = JSON.parse(blob); v4.v = 4; delete v4.quests; delete v4.questCounts; delete v4.shopState;
    for (const sm of v4.maps) for (const x of sm.entities) { delete x.giver; delete x.name; delete x.follower; }
    const g4 = Game.fromSave(JSON.stringify(v4));
    const v4ok = g4.quests.length === 0 && givers(g4).length === givers(g).length && givers(g4).every(x => !!x.name);
    const o = new Game(11), p1 = { ...o.player } as any; delete p1.effects; delete p1.mutations; delete p1.slop;
    const v1 = JSON.stringify({ v: 1, seed: 11, mapId: o.map.id, player: p1, level: 1, xp: 0, gold: 7, turn: 40, inv: o.inv, weapon: o.weapon, armor: o.armor, shield: null, torchTurns: 0, poison: 0, kills: 0, messages: [], maps: [{ id: o.map.id, tiles: o.map.tiles, seen: Array.from(o.map.seen), entities: o.map.entities.map(x => ({ ...x, faction: undefined, giver: undefined, name: undefined, hostile: !['town', 'crown'].includes(CREATURES[x.kind].faction!) })), items: o.map.items }] });
    const g1 = Game.fromSave(v1), v1ok = g1.quests.length === 0 && givers(g1).length === givers(o).length && g1.gold === 7;
    console.log(`P4-9 save v5: ${(blob.length / 1024).toFixed(0)} KB, quest ${q.tpl} ${g2.quests[0]?.count}/${g2.quests[0]?.need}, follower ${g2.map.entities.find(x => x.follower)?.name}, stock ${buyList(g2, mer2).length} items -> ${ok ? 'ok' : 'BAD'}; v4 -> v5 quests [] + ${givers(g4).length} givers ${v4ok ? 'ok' : 'BAD'}; v1 -> v5 ${v1ok ? 'ok' : 'BAD'}`);
    check(ok, 'P4-9 save v5 round trip: quest progress, follower, shop purchases');
    check(v4ok && v1ok, 'P4-9 v4 and v1 saves migrate (no quests, givers chosen again)');
  }
}


// ---- Phase 5: unknown items, skills, light crafting (CONTRACT-v6 §6) ----
{
  const POTS = Object.keys(ITEMS).filter(id => ITEMS[id].ident && ITEMS[id].kind === 'potion');
  const SCROLLS = Object.keys(ITEMS).filter(id => ITEMS[id].ident && ITEMS[id].kind === 'scroll');
  const fresh = (seed = 42): Game => {   // a quiet spot on the overworld, nothing nearby, empty pack
    const g = new Game(seed); openSpot(g);
    g.map.entities = g.map.entities.filter(e => Math.abs(e.x - g.player.x) > 20 || Math.abs(e.y - g.player.y) > 20);
    g.map.items = g.map.items.filter(i => Math.abs(i.x - g.player.x) > 2 || Math.abs(i.y - g.player.y) > 2);
    g.inv = []; g.player.hp = g.player.maxHp = 500; g.computeFov(); return g;
  };
  const give = (g: Game, id: string, qty = 1) => { const k = g.inv.findIndex(s => s.id === id); if (k >= 0) { g.inv[k].qty += qty; return k; } g.inv.push({ id, qty }); return g.inv.length - 1; };
  const has = (g: Game, id: string) => g.inv.find(s => s.id === id)?.qty ?? 0;

  // 1. appearances
  {
    const a = new Game(42), b = new Game(42), c = new Game(43);
    const same = JSON.stringify(a.looks) === JSON.stringify(b.looks), differs = JSON.stringify(a.looks) !== JSON.stringify(c.looks);
    const cols = new Set(POTS.map(id => a.looks[id])), labels = new Set(SCROLLS.map(id => a.looks[id]));
    console.log(`P5-1 looks seed 42: ${POTS.map(id => `${id.slice(7)}=${a.looks[id]}`).join(' ')}; ${SCROLLS.map(id => a.itemName(id)).join(' / ')}; same seed ${same}, seed 43 differs ${differs}; start known [${[...a.known]}] as "${a.itemName('potion_red')}", "${a.itemName('potion_green')}"`);
    check(same && differs && POTS.length === 6 && cols.size === 6 && labels.size === SCROLLS.length && SCROLLS.length === 5
      && a.isKnown('potion_red') && a.isKnown('potion_green') && a.itemName('potion_red') === 'red potion' && a.itemName('potion_green') === 'green potion' && a.unknownKinds().length === 11, 'P5-1 appearances deterministic, 6 distinct colours, unique labels, red + green known');
  }
  // 2. learning by use + every potion effect
  {
    const out: string[] = []; let ok = true;
    for (const id of POTS) {
      const g = fresh(), p = g.player;
      if (id === 'potion_purity') p.slop = 45;
      const atk0 = p.atk, slop0 = p.slop ?? 0, before = g.itemName(id), k = give(g, id);
      g.act({ t: 'use', index: k });
      const after = g.itemName(id), look = g.looks[id];
      const eff = { potion_haste: g.hasEffect(p, 'hasted'), potion_slop: p.slop === slop0 + 15, potion_purity: p.slop === 40,
        potion_confusion: g.hasEffect(p, 'confused'), potion_poison: p.effects!.some(f => f.id === 'poisoned' && f.mag === 2 && f.turns >= 7), potion_might: p.atk === atk0 + 1 }[id];
      const named = before === `${look} potion` && after === `${ITEMS[id].name} (${look})` && g.isKnown(id) && g.messages.some(m => m.text === `It was a ${ITEMS[id].name}!`);
      if (!eff || !named) ok = false;
      out.push(`${before} -> ${after} [${eff ? 'ok' : 'BAD'}]`);
    }
    const pg = fresh(); pg.player.slop = 25; pg.act({ t: 'use', index: give(pg, 'potion_purity') });
    console.log(`P5-2 drink: ${out.join('; ')}; purity at 25 -> ${pg.player.slop} (floor ${Math.max(...SLOP_THRESHOLDS.filter(t => t <= 25))})`);
    check(ok && pg.player.slop === 20, 'P5-2 drinking identifies; haste, slop +/-, confusion, poison, might work; purity keeps the last threshold');
  }
  // 3. scrolls
  {
    const g = fresh(), p = g.player, x0 = p.x, y0 = p.y;
    g.act({ t: 'use', index: give(g, 'scroll_teleport') });
    const tele = (p.x !== x0 || p.y !== y0) && walkable(g.tileAt(p.x, p.y)) && g.isKnown('scroll_teleport');
    const i1 = fresh(); give(i1, 'potion_haste'); i1.act({ t: 'use', index: give(i1, 'scroll_identify') });
    const one = i1.isKnown('potion_haste') && !i1.pendingChoice;
    const i2 = fresh(); give(i2, 'potion_haste'); give(i2, 'potion_might'); i2.act({ t: 'use', index: give(i2, 'scroll_identify') });
    const ch = i2.pendingChoice, opts = ch?.kind === 'identify' ? ch.options : [];
    i2.act({ t: 'choose', index: 1 });
    const two = opts.length === 2 && i2.isKnown(opts[1]) && !i2.isKnown(opts[0]);
    const f = fresh(); f.level = 3; const weak = spawnNear(f, 'goblin', 1, 0), tough = spawnNear(f, 'goblin', -1, 0);
    weak.hp = 5; tough.hp = tough.maxHp = 50; f.computeFov();
    const kills0 = f.kills, xp0 = f.xp;
    f.act({ t: 'use', index: give(f, 'scroll_fire') });
    const fire = weak.hp <= 0 && f.kills === kills0 + 1 && f.xp > xp0 && tough.hp === 50 - (3 + 4);
    const l = fresh(), lore0 = l.lore.size; l.act({ t: 'use', index: give(l, 'scroll_lore') });
    console.log(`P5-3 scrolls: teleport (${x0},${y0}) -> (${p.x},${p.y}) ${tele}; identify 1 unknown -> direct ${one}, 2 unknown -> choice [${opts.map(id => i2.itemName(id))}] ${two}; fire: kill credit ${f.kills - kills0}, other goblin 50 -> ${tough.hp}; lore ${lore0} -> ${l.lore.size}`);
    check(tele && one && two && fire && l.lore.size === lore0 + 1, 'P5-3 teleport, identify (choice when 2+), fire (kill credit), lore');
  }
  // 4. shops
  {
    const g = new Game(42), mer = g.map.entities.find(e => e.kind === 'merchant')!;
    g.rep[mer.faction!] = 10; g.inv = [{ id: 'potion_haste', qty: 1 }];
    const counterKnown = buyList(g, mer).every(r => g.isKnown(r.id)), stockedMapping = stockList(g, mer).includes('scroll');
    const row = sellList(g, mer).findIndex(r => r.id === 'potion_haste'), gold0 = g.gold;
    const refused = !shopSell(g, mer, row) && has(g, 'potion_haste') === 1 && g.gold === gold0 && g.messages.some(m => m.text.includes("I don't trade in mysteries."));
    g.known.add('potion_haste'); g.known.add('scroll');
    const sold = shopSell(g, mer, sellList(g, mer).findIndex(r => r.id === 'potion_haste')) && g.gold > gold0 && !has(g, 'potion_haste');
    const mappingNow = buyList(g, mer).some(r => r.id === 'scroll');
    console.log(`P5-4 shops: counter all known ${counterKnown} (merchant stocks mapping ${stockedMapping}, listed once known ${mappingNow}); unknown haste refused ${refused}; after identify sold for ${g.gold - gold0} g ${sold}`);
    check(counterKnown && refused && sold && (!stockedMapping || mappingNow), 'P5-4 shops: no unknown kinds listed or bought; identified kinds sell');
  }
  // 5. skills
  {
    const g = fresh(); (g as any).gainXp(g.xpNext);
    const ch = g.pendingChoice, opts = ch?.kind === 'skill' ? ch.options : [];
    const offerOk = g.level === 2 && opts.length === 3 && new Set(opts).size === 3 && opts.every(id => SKILLS[id] && g.skill(id) < SKILLS[id].ranks);
    g.act({ t: 'choose', index: 0 });
    const t = fresh(), hp0 = t.player.maxHp; t.gainSkill('tough'); const one = t.player.maxHp - hp0;
    t.gainSkill('tough'); t.gainSkill('tough'); t.gainSkill('tough');
    const toughGone = t.skill('tough') === 3 && t.player.maxHp === hp0 + 24 && [...Array(40).keys()].every(L => !t.skillOffers(L + 2).includes('tough'));
    const d = fresh(); d.skills.dodge = 2; const rat = spawnNear(d, 'rat'); let dodges = 0;
    for (let i = 0; i < 1000; i++) { d.messages.length = 0; d.attack(rat, d.player); if (d.messages.some(m => m.text.startsWith('You dodge'))) dodges++; d.player.hp = d.player.maxHp; }
    const cl = fresh(); cl.skills.cleave = 1; const a1 = spawnNear(cl, 'goblin', 1, 0), a2 = spawnNear(cl, 'goblin', 0, 1); a1.hp = 1; a2.hp = a2.maxHp = 500;
    let cleaved = false;
    for (let i = 0; i < 20 && !cleaved; i++) { a1.hp = 1; if (!cl.map.entities.includes(a1)) { cl.map.entities.push(a1); } const n = cl.messages.length; cl.attack(cl.player, a1); cleaved = a1.hp <= 0 && cl.messages.slice(n).some(m => m.text === 'You cleave on!'); }
    const h = fresh(); h.skills.herbalism = 1; h.map.items.push({ id: 'potion_might', x: h.player.x, y: h.player.y, qty: 1 }); h.act({ t: 'pickup' });
    const herb = h.isKnown('potion_might');
    const sw = fresh(), before = sw.playerCanWalk('ow_water'); sw.gainSkill('swim');
    const swim = !before && sw.playerCanWalk('ow_water');
    console.log(`P5-5 skills: L2 offer [${opts}] ${offerOk}; tough +${one} each, 3 ranks -> max ${t.player.maxHp - hp0} and never offered again ${toughGone}; Dodge II ${dodges}/1000 dodged; cleave ${cleaved}; herbalism knows ${h.itemName('potion_might')} ${herb}; swim water ${before} -> ${swim}; sidebar "${t.skillLine()}"`);
    check(offerOk && one === 8 && toughGone && dodges > 170 && dodges < 230 && cleaved && herb && swim, 'P5-5 skill offers, Toughness, Dodge II ~20%, Cleave, Herbalism, Swim');
  }
  // 6. lockpick: 50 chests, same RNG with and without
  {
    const chests = (lock: boolean) => {
      const g = fresh(); if (lock) g.skills.lockpick = 1;
      const m = g.map, p = g.player, i = p.y * m.w + p.x + 1; let gold = 0, items = 0;
      for (let k = 0; k < 50; k++) {
        ROT.RNG.setSeed(1000 + k); m.tiles[i] = 'chest_closed'; m.items = m.items.filter(it => it.x !== p.x + 1 || it.y !== p.y);
        g.act({ t: 'move', dx: 1, dy: 0 });
        for (const it of m.items.filter(it => it.x === p.x + 1 && it.y === p.y)) if (it.id === 'gold') gold += it.qty; else items++;
      }
      return { gold, items };
    };
    const a = chests(false), b = chests(true);
    console.log(`P5-6 lockpick over 50 chests: gold ${a.gold} -> ${b.gold} (x${(b.gold / a.gold).toFixed(2)}), items ${a.items} -> ${b.items}`);
    check(a.gold > 0 && b.gold === a.gold * 2 && b.items === a.items + 50, 'P5-6 Lockpick: double chest gold and one extra item per chest');
  }
  // 7. crafting
  {
    const g = fresh(), p = g.player, m = g.map, i = p.y * m.w + p.x;
    m.tiles[i] = 'sewer_sludge'; g.act({ t: 'pickup' });
    const jar = has(g, 'slop_jar') === 1 && m.tiles[i] === 'sewer_floor';
    m.tiles[i] = 'ow_grass';
    give(g, 'potion_haste'); give(g, 'slop_jar');
    const made = g.act({ t: 'craft', index: 0 }) && has(g, 'mutagen') === 1 && !has(g, 'potion_haste') && has(g, 'slop_jar') === 1 && !g.isKnown('potion_haste');
    const s0 = p.slop ?? 0; g.act({ t: 'use', index: g.inv.findIndex(s => s.id === 'mutagen') });
    const ch = g.pendingChoice, muta = made && p.slop === s0 + 10 && ch?.kind === 'mutation' && ch.options.length === 3;
    closeAll(g);
    give(g, 'food'); give(g, 'potion_green'); const salveMade = g.act({ t: 'craft', index: 1 }) && has(g, 'salve') === 1;
    g.addEffect(p, 'poisoned', 9); g.addEffect(p, 'bleeding', 9); g.act({ t: 'use', index: g.inv.findIndex(s => s.id === 'salve') });
    const salve = salveMade && !g.hasEffect(p, 'poisoned') && !g.hasEffect(p, 'bleeding');
    give(g, 'torch'); const lanMade = g.act({ t: 'craft', index: 2 }) && has(g, 'slop_lantern') === 1 && !has(g, 'torch') && !has(g, 'slop_jar');
    g.act({ t: 'use', index: g.inv.findIndex(s => s.id === 'slop_lantern') });
    const lantern = lanMade && g.torchTurns === 799 && g.hasEffect(p, 'glowing');
    const n0 = g.inv.length, t0 = g.turn, refused = !g.act({ t: 'craft', index: 0 }) && g.inv.length === n0 && g.turn === t0;
    console.log(`P5-7 crafting: sludge -> jar ${jar}; mutagen +${(p.slop ?? 0) - s0} slop, pick of ${ch?.kind === 'mutation' ? ch.options.length : 0} ${muta}; salve cures ${salve}; lantern ${g.torchTurns + 1} turns, glowing ${g.hasEffect(p, 'glowing')} ${lantern}; unmakeable refused ${refused}`);
    check(jar && muta && salve && lantern && refused, 'P5-7 gather jar, mutagen, salve, slop lantern, unmakeable refused');
  }
  // 8. save v6 + migrations
  {
    const g = fresh(); g.known.add('potion_haste'); g.skills = { dodge: 2, swim: 1 }; give(g, 'food'); give(g, 'potion_green'); g.act({ t: 'craft', index: 1 });
    const blob = g.toSave(), g2 = Game.fromSave(blob);
    const ok = JSON.parse(blob).v === 6 && [...g2.known].sort().join() === [...g.known].sort().join() && JSON.stringify(g2.skills) === JSON.stringify(g.skills) && has(g2, 'salve') === 1 && g2.itemName('potion_haste') === g.itemName('potion_haste');
    const v5 = JSON.parse(blob); v5.v = 5; delete v5.known; delete v5.skills; v5.level = 4;
    const g5 = Game.fromSave(JSON.stringify(v5));
    const v5ok = [...g5.known].sort().join() === 'potion_green,potion_red' && !Object.keys(g5.skills).length && g5.level === 4 && !g5.pendingChoice;
    const o = new Game(11), p1 = { ...o.player } as any; delete p1.effects; delete p1.mutations; delete p1.slop;
    const v1 = JSON.stringify({ v: 1, seed: 11, mapId: o.map.id, player: p1, level: 1, xp: 0, gold: 7, turn: 40, inv: o.inv, weapon: o.weapon, armor: o.armor, shield: null, torchTurns: 0, poison: 0, kills: 0, messages: [], maps: [{ id: o.map.id, tiles: o.map.tiles, seen: Array.from(o.map.seen), entities: o.map.entities.map(x => ({ ...x, faction: undefined, giver: undefined, name: undefined, hostile: !['town', 'crown'].includes(CREATURES[x.kind].faction!) })), items: o.map.items }] });
    const g1 = Game.fromSave(v1), v1ok = g1.gold === 7 && g1.known.size === 2 && !Object.keys(g1.skills).length;
    console.log(`P5-8 save v6: known [${[...g2.known]}], skills ${JSON.stringify(g2.skills)}, salve ${has(g2, 'salve')} -> ${ok ? 'ok' : 'BAD'}; v5 (level 4) -> known [${[...g5.known]}], skills {}, no catch-up pick ${v5ok ? 'ok' : 'BAD'}; v1 -> v6 ${v1ok ? 'ok' : 'BAD'}`);
    check(ok && v5ok && v1ok, 'P5-8 save v6 keeps known, skills, crafted item; v5 and v1 migrate');
  }
  // 9. no layout drift
  {
    const c8 = generateWorld(42).continents[0];
    const hash = createHash('sha1').update(c8.overworld.tiles.join(',') + '#' + c8.entrances.map(e => `${e.id}:${e.theme}:${e.x},${e.y}`).join('|')).digest('hex').slice(0, 12);
    const g = new Game(42), lvl = generateLevel(42, g.continent.entrances[0], 1, 0);
    console.log(`P5-9 seed 42 overworld hash ${hash} (expected 7e929f514c1c); ${g.continent.entrances[0].id}:1 loot now [${lvl.items.map(i => i.id)}] (LOOT gained 10 entries: item ids drift, positions do not)`);
    check(hash === '7e929f514c1c', 'P5-9 world layout unchanged (P3-8 hash)');
  }
}

if (failures) throw new Error(`SIM FAILED: ${failures} check(s)`);
// ---- v0.7.1 play-test fixes ----
{
  const h = new Game(31);
  check(h.inv.some(s => s.id === 'food' && s.qty === 2), 'v0.7.1 start with 2 rations');
  h.player.hp = 10; h.turn = 1499; h.lastAte = 0; h.act({ t: 'wait' });
  const hungry = h.hungerState(), hp1 = h.player.hp;
  for (let i = 0; i < 60; i++) h.act({ t: 'wait' });
  const noHeal = h.player.hp <= hp1;
  h.turn = 2500; h.player.hp = 20; for (let i = 0; i < 40; i++) h.act({ t: 'wait' });
  const starving = h.hungerState(), lost = 20 - h.player.hp;
  h.act({ t: 'use', index: h.inv.findIndex(s => s.id === 'food') });
  console.log(`v0.7.1 hunger: ${hungry} at 1500, no healing ${noHeal}, ${starving} lost ${lost} hp in 40 turns, after eating ${h.hungerState()}`);
  check(hungry === 'hungry' && noHeal && starving === 'starving' && lost >= 1 && h.hungerState() === 'fed', 'v0.7.1 hunger clock');
  const b = new Game(32); const m = b.map.entities.find(e => e.kind === 'merchant')!;
  adjacentTo(b, m); const [dx, dy] = [m.x - b.player.x, m.y - b.player.y];
  b.act({ t: 'move', dx, dy }); const talked = b.pendingChoice?.kind === 'talk';
  while (b.pendingChoice) b.act({ t: 'choose', index: ((b.pendingChoice as any).options?.length ?? 1) - 1 });
  const [px, py] = [b.player.x, b.player.y]; b.act({ t: 'move', dx, dy });
  console.log(`v0.7.1 bump merchant: talk ${talked}, second bump swapped ${b.player.x !== px || b.player.y !== py}`);
  check(talked && (b.player.x !== px || b.player.y !== py), 'v0.7.1 second bump on a talker swaps');
  const q = new Game(33); const city = 0;
  console.log(`v0.7.1 first offer in each city: ${q.continent.cities.map((_, c) => questOffer(q, c)?.tpl).join(',')}`);
  check(q.continent.cities.every((_, c) => ['clear_nest', 'cure'].includes(questOffer(q, c)?.tpl ?? 'none')), 'v0.7.1 first job is easy');
  void city;
}
// ---- main questline: playable start to finish on many worlds, the cave locked until the Seal ----
{
  let ok = 0, statues = 0; const N = 60;
  for (let seed = 1; seed <= N; seed++) {
    const g = new Game(seed), ow = g.continent.overworld, p = g.player;
    const reach = bfs(ow.w, ow.h, (x, y) => walkable(ow.tiles[y * ow.w + x]), p.x, p.y);
    const stand = (x: number, y: number) => { g.map = ow; p.x = x; p.y = y; };
    const talkTo = (e: any, id: string) => { stand(e.x, e.y + 1); g.choices.length = 0; g.act({ t: 'chat', dx: 0, dy: -1 }); const c: any = g.pendingChoice; const i = c?.options.indexOf(id); if (i >= 0) g.act({ t: 'choose', index: i }); g.choices.length = 0; return i >= 0; };
    const enter = (id: string) => { const e = g.continent.entrances.find(x => x.id === id)!; stand(e.x, e.y); return g.descend(); };
    const grab = (id: string) => { for (let d = 1; d < 3 && !g.map.items.some(i => i.id === id); d++) { [p.x, p.y] = g.map.down!; g.descend(); } const it = g.map.items.find(i => i.id === id); if (!it) return false; const lvl = bfs(g.map.w, g.map.h, (x, y) => walkable(g.tileAt(x, y)), g.map.up![0], g.map.up![1]); if (lvl[it.y * g.map.w + it.x] < 0) return false; p.x = it.x; p.y = it.y; p.hp = p.maxHp = 9999; g.act({ t: 'pickup' }); g.choices.length = 0; return g.inv.some(s => s.id === id); };
    const cave = greatCave(g)!, tun = clueTunnel(g)!, tomb = sealer(g)!.tomb, cap = ow.entities.find(e => e.captain)!;
    const targets = [cave, tun, g.continent.entrances.find(e => e.id === tomb)!].every(e => reach[e.y * ow.w + e.x] >= 0);
    const locked = !enter(cave.id) && g.map === ow;
    const hinted = g.main.boots === 0 && !bootsRumour(g, ow.entities.find(e => e.kind === 'townsfolk')!); p.slop = 15; g.main.kills = NEST;
    const steps = [hinted, targets, locked, talkTo(cap, 'main_report') && g.main.step === 2 && g.inv.some(s => s.id === 'chain_armor'),
      talkTo(ow.entities.find(e => e.kind === 'priest' && e.faction === 'town:0')!, 'main_priest') && p.slop === 0,
      enter(tun.id) && grab('ledger') && g.main.step === 3, !enter(cave.id)];
    const wc = wardenCrypt(g)!, local = ow.entities.find(e => e.kind === 'townsfolk' && e.faction === `town:${wc.id.split('_')[1]}`)!;
    const wreach = reach[wc.y * ow.w + wc.x] >= 0, told = !!bootsRumour(g, local) && g.main.boots === 2;
    steps.push(wreach, told, enter(wc.id) && grab('warden_boots') && hasBoots(g));
    p.effects = []; for (let i = 0; i < 40; i++) { g.map.tiles[p.y * g.map.w + p.x + 1] = g.map.tiles[p.y * g.map.w + p.x] = 'sewer_sludge'; g.map.entities = []; g.act({ t: 'move', dx: i % 2 ? -1 : 1, dy: 0 }); g.choices.length = 0; }
    steps.push(!g.hasEffect(p, 'poisoned'));
    const back = Game.fromSave(g.toSave()); steps.push(back.main.step === 3 && back.main.cleansed && back.main.placed.includes('ledger'));
    steps.push(enter(tomb) && grab('seal') && (g.main.step as number) === 4, enter(cave.id) && !g.inv.some(s => s.id === 'seal'));
    for (let d = 1; d < 3; d++) { [p.x, p.y] = g.map.down!; g.descend(); }
    const king = g.map.entities.find(e => e.kind === 'axolotl_king')!; g.hurt(king, 9999, 'test');
    steps.push(g.won && (g.main.step as number) === 5 && !g.act({ t: 'wait' }));
    if (steps.every(Boolean)) ok++; else console.log(`main quest seed ${seed}: ${steps.map(s => s ? 1 : 0).join('')}`);
    const S = g.ridgeStatue; if (ow.tiles[S] === 'ow_mountain' && !ow.entities.some(e => e.y * ow.w + e.x === S)) statues++;
    if (seed > 5) continue;
    const early = new Game(seed); early.inv.push({ id: 'seal', qty: 1 }); const E = greatCave(early)!; early.player.x = E.x; early.player.y = E.y;
    check(early.descend(), 'main quest: holding the Seal opens the cave at any step');
    const v = JSON.parse(new Game(seed).toSave()); delete v.main;
    check(Game.fromSave(JSON.stringify(v)).main.step === 1, 'main quest: older saves load');
  }
  console.log(`main quest: ${ok}/${N} worlds completable; statues ${statues}/${N}`);
  check(ok === N && statues === N, 'main quest on every world');
}
console.log('SIM OK');
