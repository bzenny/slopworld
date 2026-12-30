// The main questline: four steps from the capital's sewer to the Axolotl King. No DOM; own hashSeed streams, so world layout is untouched.
// Only one thing is a hard gate: the Great Cave stays shut until the player holds the Seal. Finding the ledger or
// the Seal early simply moves the story forward, so wandering off can never break it.
import { Entity, Entrance, GameMap, ITEMS, walkable } from './defs';
import { levelId, MAX_DEPTH } from './dungeon';
import type { Game } from './game';
import { rulerName } from './history';
import { compass, distWord } from './lore';
import { bfs, hashSeed, pick, withSeed } from './rng';

export interface MainQuest {
  step: 1 | 2 | 3 | 4 | 5;      // 5 = the King is dead
  kills: number;               // step 1
  cleansed: boolean;           // step 2: the priest has spoken
  open: boolean;               // the Seal has been set in the Great Cave's door
  placed: string[];            // story items already put in the world
  refills: number;             // step 1: salves the captain has handed out
  boots: 0 | 1 | 2;            // the warden's boots: unheard of, heard of, know where
}
export const newMain = (): MainQuest => ({ step: 1, kills: 0, cleansed: false, open: false, placed: [], refills: 0, boots: 0 });

export const NEST = 5;
export const STEPS = ['Trouble Below', 'Where the Slop Comes From', 'The King Who Sealed It', 'The Axolotl King'];
const CAPTAINS = ['Captain Hroth', 'Captain Isolde', 'Captain Brand', 'Captain Wenna', 'Captain Corvin', 'Captain Marta'];

ITEMS.ledger = { name: 'green-stained ledger', glyph: '+', fg: '#8fdc5a', kind: 'misc', sprite: 'book' };
ITEMS.warden_boots = { name: "warden's oiled boots", glyph: '[', fg: '#c08040', kind: 'misc', sprite: 'leather_armor' };
ITEMS.seal = { name: 'Seal of the Great Cave', glyph: '"', fg: '#ffd060', kind: 'misc', sprite: 'relic_amulet' };

// ---- who and where ----
export const capitalIdx = (g: Game) => Math.max(0, g.continent.cities.findIndex(c => c.capital));
const capital = (g: Game) => g.continent.cities[capitalIdx(g)];
export const greatCave = (g: Game) => g.continent.entrances.find(e => e.big);
/** The tunnel nearest the capital holds the ledger. */
export function clueTunnel(g: Game): Entrance | undefined {
  const [cx, cy] = capital(g).center;
  return g.continent.entrances.filter(e => e.theme === 'tunnel').sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
}
/** The ruler this world's history says sealed the cave. */
export function sealer(g: Game) { const rs = g.continent.history?.rulers ?? []; return rs[hashSeed(g.seed, 'story', 'sealer') % Math.max(1, rs.length)]; }
const sealTomb = (g: Game) => g.continent.entrances.find(e => e.id === sealer(g)?.tomb);
export const isStoryPriest = (g: Game, e: Entity) => e.kind === 'priest' && e.faction === `town:${capitalIdx(g)}`;
const findOw = (g: Game, f: (e: Entity) => boolean) => g.continent.overworld.entities.find(e => e.hp > 0 && f(e));
/** The person the current step needs, if they are alive and will still speak to you. */
const willing = (g: Game, e: Entity | undefined) => e && !g.isHostile(e) ? e : undefined;
const captain = (g: Game) => willing(g, findOw(g, e => !!e.captain));
const priest = (g: Game) => willing(g, findOw(g, e => isStoryPriest(g, e)));

/** One of the capital's guards is its captain, waiting beside the player's starting square. A dead captain is replaced. */
export function assignCaptain(g: Game) {
  if (findOw(g, e => !!e.captain)) return;
  const c = capital(g), ow = g.continent.overworld, [cx, cy] = c.center;
  const guards = ow.entities.filter(e => e.kind === 'guard' && e.hp > 0 && e.home?.x === c.rect.x && e.home?.y === c.rect.y)
    .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy) || a.uid - b.uid);
  const e = guards[0]; if (!e) return;
  e.captain = true;
  e.name = withSeed(hashSeed(g.seed, 'story', 'captain', e.uid), () => pick(CAPTAINS));
  const spot = [[2, 1], [-2, 1], [2, 2], [-2, 2], [1, 2], [-1, 2]].map(([dx, dy]) => [cx + dx, cy + dy])
    .find(([x, y]) => ow.tiles[y * ow.w + x] === 'cobble' && !ow.entities.some(o => o.x === x && o.y === y) && !(g.player.x === x && g.player.y === y && g.map === ow));
  if (spot) [e.x, e.y] = spot;
}

export function startStory(g: Game) {
  assignCaptain(g);
  const c = findOw(g, e => !!e.captain); if (!c) return;
  g.log(`${c.name} waves you over: "You there, with the dagger. Something is breeding in our sewers. Kill ${NEST} of them and I'll pay you properly. Take these salves, and come back to me if you run short."`, '#ffe080');
  give(g, 'salve', 2);
  g.log('The nearest sewer grate is marked on your map (m). q shows your journal.', '#c0c0c0');
  mark(g, nearestSewer(g));
}
const give = (g: Game, id: string, n: number) => { const s = g.inv.find(i => i.id === id); if (s) s.qty += n; else g.inv.push({ id, qty: n }); };
function nearestSewer(g: Game) {
  const [cx, cy] = capital(g).center;
  return g.continent.entrances.filter(e => e.id.startsWith(`sewer_${capitalIdx(g)}_`)).sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
}
function mark(g: Game, e?: Entrance) {
  if (!e) return; const ow = g.continent.overworld;
  for (let y = e.y - 1; y <= e.y + 1; y++) for (let x = e.x - 1; x <= e.x + 1; x++) if (x >= 0 && y >= 0 && x < ow.w && y < ow.h) ow.seen[y * ow.w + x] = 1;
}

// ---- the current goal: sidebar, journal, map marker ----
export interface Goal { text: string; x: number; y: number; }
export function mainGoal(g: Game): Goal | null {
  const m = g.main, at = (text: string, p?: { x: number; y: number }): Goal | null => p ? { text, x: p.x, y: p.y } : null;
  if (m.step === 1) {
    if (m.kills < NEST) return at(`Clear the sewers of ${capital(g).name} (${m.kills}/${NEST})`, nearestSewer(g));
    const c = captain(g);
    if (c) return at(`Report to ${c.name}`, c);
  }
  if (m.step <= 2) {
    const p = priest(g);
    if (!m.cleansed && p) return at(`Speak to the priest of ${capital(g).name}`, p);
    const t = clueTunnel(g);
    return at(`Search the ${t?.name}, depth 2`, t);
  }
  if (m.step === 3) { const t = sealTomb(g); return at(`Find the Seal at the bottom of the ${t?.name}`, t); }
  if (m.step === 4) return at(m.open ? 'Kill the Axolotl King, at the bottom of the Great Cave' : 'Take the Seal to the Great Cave', greatCave(g));
  return null;
}
/** Journal rows: text, colour, indent. */
export function mainRows(g: Game): [string, string, number][] {
  const m = g.main, rows: [string, string, number][] = [];
  STEPS.forEach((s, k) => {
    const n = k + 1;
    if (n > m.step) return;
    rows.push([`${n}. ${s}${n < m.step ? '  \u2713' : ''}`, n < m.step ? '#777' : '#ffe080', 0]);
    if (n === 3 && m.step >= 3) for (const l of wrap(ledgerText(g), 78)) rows.push([l, '#a09060', 1]);
    if (n !== m.step) return;
    const goal = mainGoal(g); if (!goal) return;
    rows.push([goal.text, '#ddd', 1]);
    const [px, py] = surface(g), d = Math.hypot(goal.x - px, goal.y - py);
    rows.push([d < 2 ? 'It is right here.' : `It lies ${distWord(d)} to the ${compass(goal.x - px, goal.y - py)}.`, '#bbb', 1]);
  });
  if (m.boots && !hasBoots(g)) {
    rows.push(['Heard in passing', '#c0a870', 0]);
    for (const l of wrap(m.boots === 1 ? `${wardenName(g)}, the old sewer warden, crossed the sludge in oiled boots and was never burned. Someone must know where the warden was buried.` : `${wardenName(g)} was buried in the ${wardenCrypt(g)?.name}, on the second level, boots and all.`, 78)) rows.push([l, '#bbb', 1]);
  }
  return rows;
}
export function wrap(s: string, n: number): string[] {
  const out: string[] = []; let l = '';
  for (const w of s.split(' ')) { if (l && l.length + w.length + 1 > n) { out.push(l); l = w; } else l = l ? `${l} ${w}` : w; }
  return l ? [...out, l] : out;
}
function surface(g: Game): [number, number] {
  if (g.map === g.continent.overworld) return [g.player.x, g.player.y];
  const root = g.maps.get(g.map.id.split(':')[0] + ':1');
  return root?.exitUp ? [root.exitUp.x, root.exitUp.y] : [g.player.x, g.player.y];
}
function ledgerText(g: Game): string {
  const r = sealer(g); if (!r) return '';
  const year = r.from + hashSeed(g.seed, 'story', 'year') % Math.max(1, r.to - r.from);
  return `"In ${year} ${rulerName(r)} followed the slop to its spring, in the Great Cave, and found a king already on the throne there. ${r.title === 'Queen' ? 'She' : 'He'} shut the cave and kept the Seal. It lies in the ${sealTomb(g)?.name}."`;
}

// ---- conversations (wired into talk.ts DIALOGUE) ----
export const captainReady = (g: Game, e: Entity) => !!e.captain && g.main.step === 1 && g.main.kills >= NEST;
export function captainReward(g: Game, e: Entity) {
  if (!captainReady(g, e)) return;
  g.main.step = 2;
  g.main.boots ||= 1;
  const town = `town:${capitalIdx(g)}`;
  g.gold += 80; const s = g.inv.find(i => i.id === 'chain_armor'); if (s) s.qty++; else g.inv.push({ id: 'chain_armor', qty: 1 });
  g.met.add(town); g.changeRep(town, 15); g.changeRep('crown', 5);
  g.log(`${e.name} counts out 80 gold and hands you a coat of chain mail. (i to wear it)`, '#ffd700');
  g.log(`"That green filth is on you now. It changes people. See the priest in our church, and ask where it comes from."`, '#ffe080');
  g.log(bootsHint(g), '#c0a870');
}
export function captainTalk(g: Game, e: Entity) {
  if (g.main.step > 1 && !hasBoots(g)) { g.main.boots ||= 1; g.log(`${e.name}: ${bootsHint(g)}`, '#c0a870'); }
  g.log(g.main.step === 1 ? `${e.name}: "Down the grate, ${NEST} dead things, back to me. You have done ${g.main.kills}."` : `${e.name}: "You have done right by us. Finish it."`, '#ffe080');
}
// ---- supplies: nobody should die of an empty pack in the first sewer ----
export const REFILLS = 3;
const healing = (g: Game) => g.inv.reduce((n, s) => n + (s.id === 'salve' || s.id === 'potion_red' ? s.qty : 0), 0);
export const refillReady = (g: Game, e: Entity) => !!e.captain && g.main.step === 1 && g.main.refills < REFILLS && healing(g) < 2;
export function refill(g: Game, e: Entity) {
  if (!refillReady(g, e)) return;
  g.main.refills++; give(g, 'salve', 2);
  g.log(`${e.name} hands you two salves. "They close wounds and draw out poison.${g.main.refills === REFILLS ? ' These are the last I have.' : ''}"`, '#ffe080');
}

// ---- the warden's boots: hinted by the captain, placed by townsfolk, found in another city's catacombs ----
const WARDENS = ['Old Marrow', 'Nan Tallow', 'Grizel Fenn', 'Dunstan Reeve', 'Ossa Pike'];
export const wardenName = (g: Game) => WARDENS[hashSeed(g.seed, 'story', 'warden') % WARDENS.length];
export const wardenCrypt = (g: Game) => g.continent.entrances.find(e => e.theme === 'catacomb' && e.id !== `crypt_${capitalIdx(g)}`);
export const hasBoots = (g: Game) => g.inv.some(s => s.id === 'warden_boots');
const bootsHint = (g: Game) => `"${wardenName(g)} kept those sewers for thirty years and the sludge never burned the old warden once. Oiled boots, that was the secret. Ask around, someone will know where the grave is."`;
/** What a townsperson knows about the grave: everyone in the warden's own city, one in three elsewhere. */
export function bootsRumour(g: Game, e: Entity): string | null {
  const c = wardenCrypt(g);
  if (!c || g.main.step < 2 || hasBoots(g)) return null;
  if (e.faction !== `town:${c.id.split('_')[1]}` && hashSeed(g.seed, 'warden', e.uid) % 3) return null;
  g.main.boots = 2; mark(g, c);
  return `"${wardenName(g)}, the sewer warden? Buried in the ${c.name}, on the second level. In those boots, too. Nobody wanted to pull them off."`;
}

export const priestReady = (g: Game, e: Entity) => isStoryPriest(g, e) && g.main.step === 2 && !g.main.cleansed;
export function priestTalk(g: Game, e: Entity) {
  if (!priestReady(g, e)) return;
  g.main.cleansed = true;
  const p = g.player, had = p.slop ?? 0; p.slop = 0;
  g.log(had ? `The priest washes the slop from you (${had}% to 0%) and will not take your coin this time.` : 'The priest looks you over and finds you clean. "Stay that way."', '#f0f0ff');
  g.log('"Every fifth part of slop changes you, for good and ill. It does not come from the sewers. It only passes through them."', '#f0f0ff');
  const t = clueTunnel(g); mark(g, t);
  if (t) g.log(`"The miners of the ${t.name} kept a ledger before they went quiet. Find it. It is ${where(g, t)}."`, '#ffe080');
}
const where = (g: Game, t: { x: number; y: number }) => { const [x, y] = surface(g); return `${distWord(Math.hypot(t.x - x, t.y - y))} to the ${compass(t.x - x, t.y - y)}`; };
export function storyMarker(g: Game, e: Entity): '!' | '?' | null {
  if (e.captain && g.main.step === 1) return g.main.kills >= NEST ? '?' : null;
  return priestReady(g, e) ? '!' : null;
}

// ---- hooks ----
/** Put the ledger and the Seal on their levels once those exist (also for saves made before the questline). */
export function storyLevels(g: Game) {
  const t = clueTunnel(g), s = sealTomb(g);
  const w = wardenCrypt(g); if (w) put(g, 'warden_boots', g.maps.get(levelId(w.id, 2)));
  if (g.main.step === 1) for (const e of g.continent.entrances) if (e.id.startsWith(`sewer_${capitalIdx(g)}_`)) put(g, 'salve', g.maps.get(levelId(e.id, 1)), 6, 2);   // a dropped satchel near the first stairs
  if (t && g.main.step < 3) put(g, 'ledger', g.maps.get(levelId(t.id, 2)));
  if (s && g.main.step < 4) put(g, 'seal', g.maps.get(levelId(s.id, MAX_DEPTH)));
}
function put(g: Game, id: string, m?: GameMap, within = Infinity, qty = 1) {
  if (!m?.up || g.main.placed.includes(id)) return;
  const dist = bfs(m.w, m.h, (x, y) => walkable(m.tiles[y * m.w + x]), m.up[0], m.up[1]);
  let best = -1;
  for (let i = 0; i < dist.length; i++) if (dist[i] <= within && dist[i] > (best < 0 ? 0 : dist[best]) && !m.tiles[i].startsWith('stairs') && !m.items.some(it => it.y * m.w + it.x === i)) best = i;
  if (best < 0) return;
  m.items.push({ id, x: best % m.w, y: (best / m.w) | 0, qty });
  g.main.placed.push(id);
}
export function storyPickup(g: Game, id: string) {
  if (id === 'warden_boots') g.log('Stiff, black with old oil, and dry inside. You pull them on. Sludge cannot poison you now, though the slop still seeps in.', '#ffd060');
  if (id === 'ledger' && g.main.step < 3) {
    g.main.step = 3; mark(g, sealTomb(g));
    g.log(ledgerText(g), '#e0d0a0');
    g.log('The tomb is marked on your map.', '#ffe080');
  }
  if (id === 'seal' && g.main.step < 4) {
    g.main.step = 4; mark(g, greatCave(g));
    g.log('The Seal is cold, and heavier than it looks. Far off, something large turns over in its sleep.', '#ffd060');
    g.log('The Great Cave is marked on your map.', '#ffe080');
  }
}
/** False (with a message) while the Great Cave is shut. Holding the Seal opens it for good. */
export function mayEnter(g: Game, entId: string): boolean {
  if (greatCave(g)?.id !== entId || g.main.open) return true;
  const k = g.inv.findIndex(s => s.id === 'seal');
  if (k < 0) { g.log('A slab of black stone shuts the Great Cave. In its middle is a round hollow, the size of a seal. It does not move.', '#c0a0ff'); return false; }
  g.inv.splice(k, 1); g.main.open = true;
  g.log('You press the Seal into the hollow. The slab grinds aside, and warm green air comes out.', '#ffd060');
  return true;
}
export function storyKill(g: Game, d: Entity, byPlayer: boolean) {
  if (g.main.step === 1 && byPlayer && d.faction === 'gutter' && g.map.id.startsWith(`sewer_${capitalIdx(g)}_`) && g.main.kills < NEST && ++g.main.kills === NEST)
    g.log(`The nest is broken. ${captain(g) ? `Report to ${captain(g)!.name}.` : 'No one is left to thank you.'}`, '#ffe080');
  if (d.captain) { d.captain = false; assignCaptain(g); }
  if (d.kind === 'axolotl_king') { g.main.step = 5; g.won = true; }
}
/** Saves from before the questline: keep going from wherever the player already is. */
export function migrateStory(g: Game) {
  const cave = greatCave(g), bottom = cave && g.maps.get(levelId(cave.id, MAX_DEPTH));
  if (cave && g.maps.has(levelId(cave.id, 1))) { g.main.open = true; g.main.step = 4; }
  if (bottom && !bottom.entities.some(e => e.kind === 'axolotl_king')) g.main.step = 5;
  assignCaptain(g);
}
