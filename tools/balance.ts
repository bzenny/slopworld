// Balance harness: `npx tsx tools/balance.ts`. Uses the real combat code and level generator.
// A) duels: player profile vs every creature at each depth (win %, mean HP lost %, turns)
// B) dungeon economy: per theme and depth, the XP, gold and potions a level holds
// C) progression: the level reached by clearing one dungeon of each theme
import * as ROT from 'rot-js';
import { CREATURES, ITEMS, SPAWNS } from '../src/defs';
import { generateLevel, MAX_DEPTH } from '../src/dungeon';
import { Game } from '../src/game';
import { makeCreature } from '../src/world';

const N = 400;
// gear profiles: what a player plausibly has at that level
const PROFILES: { name: string; level: number; weapon: string; armor: string; shield: string | null; skills?: string[] }[] = [
  { name: 'L1 dagger+leather', level: 1, weapon: 'dagger', armor: 'leather_armor', shield: null },
  { name: 'L3 sword+leather+shield', level: 3, weapon: 'sword', armor: 'leather_armor', shield: 'shield' },
  { name: 'L5 axe+chain', level: 5, weapon: 'axe', armor: 'chain_armor', shield: null },
  { name: 'L5 axe+chain +weapons2 +tough1', level: 5, weapon: 'axe', armor: 'chain_armor', shield: null, skills: ['weapons', 'weapons', 'tough'] },   // v6 skills
  { name: 'L7 axe+chain', level: 7, weapon: 'axe', armor: 'chain_armor', shield: null },
];

const base = { hp: 0, atk: 0, def: 0 };
function player(g: Game, pr: typeof PROFILES[number]) {   // level up with the game's real gainXp
  const p = g.player;
  p.maxHp = base.hp; p.atk = base.atk; p.def = base.def; g.level = 1; g.xp = 0;
  let need = 0; for (let L = 1; L < pr.level; L++) need += xpOf(L);
  g.skills = {}; (g as any).gainXp(need); g.choices.length = 0;   // v6: level-up skill offers are not taken here...
  for (const id of pr.skills ?? []) g.gainSkill(id);              // ...only the profile's own skills
  p.hp = p.maxHp;
  g.weapon = pr.weapon; g.armor = pr.armor; g.shield = pr.shield; g.inv = [];
}
const xpOf = (L: number) => { const s = g.level; g.level = L; const n = g.xpNext; g.level = s; return n; };

function duel(g: Game, pr: typeof PROFILES[number], kind: string, depth: number) {
  let wins = 0, lost = 0, turns = 0;
  for (let i = 0; i < N; i++) {
    player(g, pr); g.dead = false;
    const m = makeCreature(kind, g.player.x + 1, g.player.y, depth);
    g.map.entities.push(m);
    const sp = (CREATURES[kind].speed ?? 100) / 100;
    let acc = 0, t = 0;
    while (m.hp > 0 && !g.dead && t < 200) {
      t++;
      g.attack(g.player, m);
      if (m.hp <= 0) break;
      acc += sp;
      while (acc >= 1 && !g.dead) { acc -= 1; g.attack(m, g.player); }
    }
    g.map.entities = g.map.entities.filter(e => e !== m);
    if (!g.dead) { wins++; lost += (g.player.maxHp - g.player.hp) / g.player.maxHp; }
    turns += t;
    g.messages.length = 0;
  }
  return { win: wins / N, lost: wins ? lost / wins : 1, turns: turns / N };
}

const g = new Game(7);
g.log = () => {};   // silence
(g as any).addSlop = () => {};
(g as any).changeRep = () => {};
base.hp = g.player.maxHp; base.atk = g.player.atk; base.def = g.player.def;

console.log('A) DUELS  win% / mean HP lost% (of max) / turns');
for (const pr of PROFILES) {
  player(g, pr); console.log(`\n  ${pr.name}  (hp ${g.player.maxHp}, atk ${g.atk}, def ${g.def})`);
  for (const depth of [1, 2, 3]) {
    const row: string[] = [];
    for (const kind of Object.keys(CREATURES)) {
      if (!CREATURES[kind].faction && kind !== 'axolotl_king') continue;
      if (['townsfolk', 'guard', 'merchant', 'priest'].includes(kind)) continue;
      const spawnsHere = Object.values(SPAWNS).some(t => t.some(([k, from]) => k === kind && from <= depth)) || kind === 'cultist' || (kind === 'axolotl_king' && depth === 3);
      if (!spawnsHere) continue;
      const r = duel(g, pr, kind, kind === 'axolotl_king' ? 1 : depth);
      row.push(`${kind} ${Math.round(r.win * 100)}/${Math.round(r.lost * 100)}/${r.turns.toFixed(1)}`);
    }
    console.log(`    d${depth}: ${row.join('  ')}`);
  }
}

// B + C) dungeon economy across 4 seeds
console.log('\nB) PER LEVEL (mean over all entrances of 4 seeds): monsters / xp / gold (floor+chest+drops est.) / red potions / green potions');
const xpNext = xpOf;
const levelFor = (xp: number) => { let L = 1; while (xp >= xpNext(L)) { xp -= xpNext(L); L++; } return L; };
const acc: Record<string, { n: number; mon: number; xp: number; gold: number; red: number; green: number }> = {};
for (const seed of [1, 42, 777, 12345]) {
  ROT.RNG.setSeed(seed);
  const gg = new Game(seed);
  for (const e of gg.world.continents[0].entrances) {
    for (let d = 1; d <= MAX_DEPTH; d++) {
      const L = generateLevel(seed, e, d, 0);
      const key = `${e.theme}${e.big ? '*' : ''} d${d}`;
      const a = (acc[key] ??= { n: 0, mon: 0, xp: 0, gold: 0, red: 0, green: 0 });
      const mons = L.entities.filter(x => CREATURES[x.kind]?.faction || x.kind === 'axolotl_king');
      a.n++; a.mon += mons.length; a.xp += mons.reduce((s, x) => s + x.xp, 0);
      a.gold += L.items.filter(i => i.id === 'gold').reduce((s, i) => s + i.qty, 0)
        + Object.values(L.chestLoot ?? {}).reduce((s, c) => s + (c.id === 'gold' ? c.qty : 0), 0)
        + mons.length * 0.25 * 0.5 * 5;
      a.red += L.items.filter(i => i.id === 'potion_red').length;
      a.green += L.items.filter(i => i.id === 'potion_green').length;
    }
  }
}
const themes: Record<string, number> = {};
for (const [k, a] of Object.entries(acc).sort()) {
  console.log(`  ${k.padEnd(12)} ${(a.mon / a.n).toFixed(1).padStart(5)} mon  ${(a.xp / a.n).toFixed(0).padStart(4)} xp  ${(a.gold / a.n).toFixed(0).padStart(4)} g  ${(a.red / a.n).toFixed(1)} red  ${(a.green / a.n).toFixed(1)} green`);
  const t = k.split(' ')[0]; themes[t] = (themes[t] ?? 0) + a.xp / a.n;
}
console.log('\nC) PROGRESSION: clearing all 3 depths of one dungeon from level 1 reaches level…');
for (const [t, xp] of Object.entries(themes)) console.log(`  ${t.padEnd(10)} ${xp.toFixed(0)} xp -> level ${levelFor(xp)}`);
let cum = 0; const order = ['sewer', 'tunnel', 'catacomb', 'tomb', 'cave'];
for (const t of order) { cum += themes[t] ?? 0; }
console.log(`  all five themes in sequence: ${cum.toFixed(0)} xp -> level ${levelFor(cum)}`);
console.log(`  xpNext by level: ${[1, 2, 3, 4, 5, 6, 7, 8].map(xpNext).join(', ')}`);
console.log(`\nD) PRICES: ${Object.entries(ITEMS).filter(([, d]) => (d as any).price).map(([k, d]) => `${k} ${(d as any).price}`).join(', ')}`);
