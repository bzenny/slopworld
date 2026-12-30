// Phase 4 (CONTRACT-v5): dialogue, shops, quests, followers. Data tables + small helpers; no DOM (the sim imports it).
// Shops and quests use their own hashSeed streams, so world layout and spawns are untouched.
import { CREATURES, Entity, GameMap, ITEMS, walkable } from './defs';
import { levelId } from './dungeon';
import type { Choice, Game } from './game';
import { compass, distWord } from './lore';
import { bootsRumour, refill, refillReady, captainReady, captainReward, captainTalk, priestReady, priestTalk, storyMarker } from './story';
import { sighting } from './traces';
import { bfs, chance, hashSeed, int, pick, RNG, withSeed } from './rng';

// ---------------------------------------------------------------- dialogue
export interface TalkOption {
  id: string;
  label: string | ((g: Game, e: Entity) => string);
  when?(g: Game, e: Entity): boolean;
  run(g: Game, e: Entity): void;
}
/** What a speaker says when their town only tolerates you (Disliked): the menu is then only Bye. */
export const DISLIKED_LINES = ['"Get away from me, mutant."', '"We don\'t serve your kind."'];
const RATS = ['rat', 'giant_rat'];
const talkable = (e: Entity) => !!e.faction && (e.faction.startsWith('town:') || e.faction === 'crown');

/** Options per role, shown in this order (role options first, then `any`, then Bye). */
export const DIALOGUE: Record<string, TalkOption[]> = {
  captain: [
    { id: 'main_report', label: 'The nest is dead', when: captainReady, run: captainReward },
    { id: 'main_refill', label: 'I need more salves', when: refillReady, run: refill },
    { id: 'main_about', label: 'About the trouble below', when: (g, e) => !captainReady(g, e), run: captainTalk },
  ],
  story_priest: [{ id: 'main_priest', label: 'The captain sent me', when: priestReady, run: priestTalk }],
  merchant: [{ id: 'trade', label: 'Trade', when: (g, e) => !!shopTier(g, e), run: (g, e) => { g.choices.unshift({ kind: 'trade', uid: e.uid, mode: 'buy' }); } }],
  priest: [{
    id: 'cleanse', label: g => `Cleanse (${10 * (g.player.slop ?? 0)} gold)`, when: g => (g.player.slop ?? 0) > 0,
    run: g => { const cost = 10 * g.player.slop!; g.choices.unshift({ kind: 'cleanse', cost }); g.log(`The priest offers a cleansing rite for ${cost} gold. (y/n)`, '#f0f0ff'); },
  }],
  giver: [
    { id: 'work', label: (g, e) => { const o = questOffer(g, giverCity(e)); return o ? `Work? (${QUESTS[o.tpl].goal(g, o)})` : 'Work?'; }, when: (g, e) => !!questOffer(g, giverCity(e)), run: (g, e) => acceptQuest(g, e) },
    { id: 'about', label: 'About the job', when: (g, e) => !!activeFor(g, giverCity(e)), run: (g, e) => { const q = activeFor(g, giverCity(e))!; g.log(`"${QUESTS[q.tpl].goal(g, q)}." ${questProgress(g, q)}${q.target ? `; ${targetText(g, q)}` : ''}.`, '#ffe080'); } },
    { id: 'turnin', label: 'Turn in', when: (g, e) => { const q = activeFor(g, giverCity(e)); return !!q && q.tpl !== 'recover_relic' && questReady(g, q); }, run: (g, e) => { const q = activeFor(g, giverCity(e))!; QUESTS[q.tpl].turnIn?.(g, q); completeQuest(g, q, e); } },
    { id: 'handover', label: 'Turn in: hand the relic over', when: (g, e) => relicReady(g, e), run: (g, e) => { const q = activeFor(g, giverCity(e))!; removeItem(g, relicOf(g, q), 1); completeQuest(g, q, e); } },
    { id: 'keep', label: 'Turn in: keep the relic', when: (g, e) => relicReady(g, e), run: (g, e) => { const q = activeFor(g, giverCity(e))!; g.log(`${who(e, true)} glares. "Then keep it, thief."`, '#ff9040'); failQuest(g, q); } },
  ],
  cultist: [{
    id: 'rite', label: 'Join the rite', when: (g, e) => !e.joined && g.effRep('cult') >= 25,
    run: (g, e) => { e.joined = true; g.log('You kneel in the muck and join the rite. The slop sings in you.', '#8fdc5a'); g.addSlop(10); g.changeRep('cult', 5); },
  }],
  any: [
    { id: 'rumour', label: 'Rumour', when: (g, e) => (talkable(e) && g.hist.rulers.length > 0) || (RATS.includes(e.kind) && g.hasMutation('rat_speech')), run: (g, e) => rumourOption(g, e) },
    { id: 'share', label: 'Share a potion', when: (g, e) => !e.ritual && g.inv.some(s => s.id === 'potion_red' || s.id === 'potion_green'), run: (g, e) => { g.ritual(e); } },
  ],
};
const BYE: TalkOption = { id: 'bye', label: 'Bye', run: () => {} };
/** Options a Disliked or shunning speaker still offers. */
const BUSINESS = ['main_report', 'main_refill', 'main_priest', 'turnin', 'handover', 'keep', 'cleanse'];
const allOptions = () => [...Object.values(DIALOGUE).flat(), BYE];
export const optionById = (id: string) => allOptions().find(o => o.id === id);
export const optionLabel = (g: Game, e: Entity | undefined, id: string) => { const o = optionById(id); return !o ? id : typeof o.label === 'string' ? o.label : e ? o.label(g, e) : id; };

function roles(e: Entity): string[] {
  const r: string[] = [];
  if (e.captain) r.push('captain');
  if (e.kind === 'priest') r.push('story_priest');
  if (e.kind === 'merchant') r.push('merchant');
  if (e.kind === 'priest') r.push('priest');
  if (e.giver) r.push('giver');
  if (e.kind === 'cultist') r.push('cultist');
  return [...r, 'any'];
}
/** 'Oswin the townsperson' / 'the merchant'. */
export function who(e: Entity, cap = false): string {
  if (e.captain && e.name) return e.name;
  const s = e.name ? `${e.name} the ${CREATURES[e.kind]?.name ?? e.kind}` : `the ${CREATURES[e.kind]?.name ?? e.kind}`;
  return cap ? s[0].toUpperCase() + s.slice(1) : s;
}

/** Open a conversation (c + direction, or bumping a merchant / priest / quest-giver). Takes no game time. */
export function openTalk(g: Game, e: Entity, line?: string): boolean {
  if (!e.faction || g.isHostile(e)) { g.log('No one to talk to.', '#808080'); return false; }
  g.met.add(e.faction);
  const shunned = g.muts().some(m => m.shunnedBy?.includes(e.kind));
  const disliked = g.tier(e.faction).name === 'Disliked';
  const avail = roles(e).flatMap(r => DIALOGUE[r]).filter(o => !o.when || o.when(g, e)).map(o => o.id);
  let options: string[];
  if (disliked || shunned) {   // business still gets done: finished jobs are paid and priests still cleanse (play-test v0.7.1)
    line ??= disliked ? DISLIKED_LINES[int(0, DISLIKED_LINES.length - 1)] : 'holds their nose and turns away.';
    options = [...avail.filter(id => BUSINESS.includes(id)), 'bye'];
  } else {
    line ??= g.speakerLine(e);
    options = [...avail, 'bye'];
  }
  g.choices.unshift({ kind: 'talk', uid: e.uid, line, options });
  return true;
}

/** resolve a talk / trade choice (index: option or row; trade -1 = back to the menu, -2 = Buy/Sell). */
export function resolveTalk(g: Game, c: Extract<Choice, { kind: 'talk' | 'trade' }>, index: number) {
  const e = g.map.entities.find(x => x.uid === c.uid && x.hp > 0);
  if (!e) { g.choices.shift(); return; }
  if (c.kind === 'talk') {
    const o = optionById(c.options[index]); if (!o) return;
    g.choices.shift();
    o.run(g, e);
    return;
  }
  if (index === -1) { g.choices.shift(); openTalk(g, e, 'says: "Anything else?"'); return; }
  if (index === -2) { c.mode = c.mode === 'buy' ? 'sell' : 'buy'; return; }
  if (c.mode === 'buy') buy(g, e, index); else sell(g, e, index);
}

function rumourOption(g: Game, e: Entity) {
  if (!RATS.includes(e.kind)) {
    const l = g.rumour(e);
    g.read({ text: `${who(e, true)} says: "${l.text}"`, facts: l.facts }, '#e0d0a0');
    const s = bootsRumour(g, e) ?? sighting(g, e); if (s) g.log(s, '#e0d0a0');
    return;
  }
  const ow = g.continent.overworld, [px, py] = surfacePos(g);
  const ent = g.continent.entrances.filter(x => x.theme === 'sewer').sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py))[0];
  if (!ent) { g.log(`${who(e, true)} squeaks about nothing much.`, '#a0a0c0'); return; }
  markSeen(ow, ent.x, ent.y);
  g.log(`${who(e, true)} squeaks: "Nearest way into the drains is the ${ent.name} grate, ${distWord(Math.hypot(ent.x - px, ent.y - py))} to the ${compass(ent.x - px, ent.y - py)}."`, '#c0b090');
}

// ---------------------------------------------------------------- shops
/** Item ids merchants can stock (prices live on ItemDef.price). */
export const SHOP_TABLE = ['potion_red', 'potion_red', 'potion_green', 'scroll', 'food', 'food', 'torch', 'dagger', 'spear', 'sword', 'mace', 'axe', 'leather_armor', 'chain_armor', 'shield', 'potion_haste', 'potion_purity', 'scroll_teleport', 'scroll_identify'];   // v0.7: new kinds show once identified
const CAPITAL_GOODS = ['chain_armor', 'sword', 'axe'];
/** Buy multiplier and sell fraction by the merchant's town tier; missing tiers do not trade. */
export const SHOP_TIERS: Record<string, { buy: number; sell: number }> = { Revered: { buy: 0.7, sell: 0.5 }, Favored: { buy: 0.85, sell: 0.5 }, Neutral: { buy: 1, sell: 0.4 } };
export const RESTOCK_TURNS = 500;
export interface ShopState { bought: number[]; since: number; }

export const priceOf = (id: string): number | undefined => ITEMS[id]?.relic === undefined ? ITEMS[id]?.price : undefined;
export const shopTier = (g: Game, e: Entity) => e.faction ? SHOP_TIERS[g.tier(e.faction).name] : undefined;
const cityOf = (e: Entity) => e.faction?.startsWith('town:') ? +e.faction.slice(5) : -1;

/** The merchant's generated list (4-7 items, deterministic per world seed + merchant uid). */
export function stockList(g: Game, e: Entity): string[] {
  const capital = !!g.continent.cities[cityOf(e)]?.capital;
  return withSeed(hashSeed(g.seed, 'shop', e.uid), () => {
    const out: string[] = [];
    for (let n = int(4, 7); n > 0; n--) out.push(pick(SHOP_TABLE));
    if (capital && !out.some(id => CAPITAL_GOODS.includes(id))) out[out.length - 1] = pick(CAPITAL_GOODS);
    return out;
  });
}
function shopState(g: Game, e: Entity): ShopState {
  const st = (g.shopState[e.uid] ??= { bought: [], since: g.turn });
  if (g.turn - st.since >= RESTOCK_TURNS) { st.bought = []; st.since += Math.floor((g.turn - st.since) / RESTOCK_TURNS) * RESTOCK_TURNS; }
  return st;
}
export const buyPrice = (g: Game, e: Entity, id: string) => { const t = shopTier(g, e), p = priceOf(id); return t && p !== undefined ? Math.round(p * t.buy) : undefined; };
export const sellPrice = (g: Game, e: Entity, id: string) => { const t = shopTier(g, e), p = priceOf(id); return t && p !== undefined ? Math.floor(p * t.sell) : undefined; };
/** What is on the counter now: list index k + item + price. */
export function buyList(g: Game, e: Entity) {
  const st = shopState(g, e);
  return stockList(g, e).map((id, k) => ({ k, id, price: buyPrice(g, e, id) ?? 0 })).filter(r => !st.bought.includes(r.k) && g.isKnown(r.id));   // v6: known kinds only
}
/** Inventory rows the merchant would look at (anything with a price; equipped ones and v6 unknown kinds are refused). */
export function sellList(g: Game, e: Entity) {
  return g.inv.map((s, i) => ({ i, id: s.id, qty: s.qty, price: sellPrice(g, e, s.id) ?? 0, equipped: [g.weapon, g.armor, g.shield, g.amulet].includes(s.id), mystery: !g.isKnown(s.id) }))
    .filter(r => priceOf(r.id) !== undefined);
}
export function buy(g: Game, e: Entity, row: number): boolean {
  if (!shopTier(g, e)) { g.log(`${who(e, true)} won't trade with you.`, '#ff9040'); return false; }
  const r = buyList(g, e)[row]; if (!r) return false;
  if (g.gold < r.price) { g.log(`You can't afford the ${g.itemName(r.id)} (${r.price} gold).`, '#ff8080'); return false; }
  if (g.inv.length >= 26 && !g.inv.some(s => s.id === r.id)) { g.log('Your pack is full.', '#ff8080'); return false; }
  g.gold -= r.price; addItem(g, r.id, 1); shopState(g, e).bought.push(r.k);
  g.log(`You buy ${g.itemName(r.id)} for ${r.price} gold.`, '#ffd700');
  return true;
}
export function sell(g: Game, e: Entity, row: number): boolean {
  if (!shopTier(g, e)) { g.log(`${who(e, true)} won't trade with you.`, '#ff9040'); return false; }
  const r = sellList(g, e)[row]; if (!r) return false;
  if (r.mystery) { g.log(`${who(e, true)} says: "I don't trade in mysteries."`, '#c0b090'); return false; }
  if (r.equipped) { g.log(`You are using your ${ITEMS[r.id].name}. Unequip it first.`, '#ff8080'); return false; }
  removeItem(g, r.id, 1); g.gold += r.price;
  g.log(`You sell ${g.itemName(r.id)} for ${r.price} gold.`, '#ffd700');
  return true;
}
function addItem(g: Game, id: string, n: number) { const s = g.inv.find(x => x.id === id); if (s) s.qty += n; else g.inv.push({ id, qty: n }); }
function removeItem(g: Game, id: string, n: number) {
  const k = g.inv.findIndex(x => x.id === id); if (k < 0) return;
  if ((g.inv[k].qty -= n) <= 0) g.inv.splice(k, 1);
  for (const slot of ['weapon', 'armor', 'shield', 'amulet'] as const) if (g[slot] === id && !g.inv.some(x => x.id === id)) g[slot] = null;
}
const countItem = (g: Game, id: string) => g.inv.find(s => s.id === id)?.qty ?? 0;

// ---------------------------------------------------------------- quests
export interface Quest {
  tpl: string; city: number; n: number; status: 'active' | 'done' | 'failed';
  target?: string;          // entrance id
  need: number; count: number;
  ruler?: number;           // recover_relic
  name?: string; lost?: number; placed?: boolean;   // rescue
  gold: number; item?: string;
  told?: boolean;           // "Quest complete: return to..." logged
}
export interface QuestDef {
  goal(g: Game, q: Quest): string;
  short(g: Game, q: Quest): string;
  gold: [number, number]; rep: number;
  make(g: Game, q: Quest): boolean;           // fill params from the quest RNG stream; false = not available now
  ready(g: Game, q: Quest): boolean;
  progress?(g: Game, q: Quest): string;
  turnIn?(g: Game, q: Quest): void;
}
const entName = (g: Game, id?: string) => g.continent.entrances.find(e => e.id === id)?.name ?? '?';
export const QUESTS: Record<string, QuestDef> = {
  clear_nest: {
    goal: (g, q) => `Clear the nest in the Sewers of ${g.continent.cities[q.city].name}`, short: (_g, q) => `Clear nest ${q.count}/${q.need}`,
    gold: [60, 100], rep: 15,
    make: (g, q) => { q.target = g.continent.entrances.find(e => e.id.startsWith(`sewer_${q.city}_`))?.id; q.need = int(5, 8); return !!q.target; },
    ready: (_g, q) => q.count >= q.need, progress: (_g, q) => `kills ${q.count}/${q.need}`,
  },
  recover_relic: {
    goal: (g, q) => `Recover ${ITEMS[relicOf(g, q)]?.name} from the ${entName(g, q.target)}`, short: (g, q) => `Recover relic${QUESTS.recover_relic.ready(g, q) ? ' (have it)' : ''}`,
    gold: [200, 200], rep: 20,
    make: (g, q) => {
      const open = g.hist.rulers.filter(r => !g.lore.has(`r${r.id}:relic`) && !g.inv.some(s => s.id === r.relic));
      if (!open.length) return false;
      const r = pick(open); q.ruler = r.id; q.target = r.tomb; return true;
    },
    ready: (g, q) => countItem(g, relicOf(g, q)) > 0, progress: (g, q) => countItem(g, relicOf(g, q)) ? 'you have the relic' : 'not found yet',
  },
  rescue: {
    goal: (g, q) => `Find ${q.name}, lost in the ${entName(g, q.target)}`, short: (g, q) => `Rescue ${q.name}${lostEntity(g, q)?.follower ? ' (following)' : ''}`,
    gold: [120, 120], rep: 15,
    make: (g, q) => {
      const ents = g.continent.entrances.filter(e => (e.theme === 'catacomb' || e.theme === 'tunnel' || e.theme === 'cave') && !e.big);
      if (!ents.length) return false;
      q.target = pick(ents).id; q.name = pick(LOST_NAMES); q.lost = 1_000_000 + q.city * 1000 + q.n; return true;
    },
    ready: (g, q) => { const e = lostEntity(g, q), r = g.continent.cities[q.city].rect; return !!e?.follower && g.map === g.continent.overworld && e.x >= r.x && e.y >= r.y && e.x < r.x + r.w && e.y < r.y + r.h; },
    progress: (g, q) => lostEntity(g, q)?.follower ? `${q.name} is following you` : `${q.name} is lost on depth 2`,
    turnIn: (g, q) => { const e = lostEntity(g, q); if (e) { g.map.entities = g.map.entities.filter(x => x !== e); g.log(`${q.name} runs home.`, '#e0d0a0'); } },
  },
  cure: {
    goal: () => 'Bring a cure for the slop sickness: 2 green potions', short: g => `Cure ${Math.min(2, countItem(g, 'potion_green'))}/2`,
    gold: [50, 50], rep: 15,
    make: () => true, ready: g => countItem(g, 'potion_green') >= 2, progress: g => `green potions ${Math.min(2, countItem(g, 'potion_green'))}/2`,
    turnIn: g => removeItem(g, 'potion_green', 2),
  },
};
export const MAX_QUESTS = 3;
const NAMES = ['Oswin', 'Edda', 'Wilfred', 'Hilda', 'Bertram', 'Agnes', 'Cuthbert', 'Mildred', 'Alfric', 'Gytha', 'Tobias', 'Elsbeth', 'Wynn', 'Odila'];
const LOST_NAMES = ['little Pip', 'old Hamm', 'Maud', 'Jory', 'Bess', 'Tamsin', 'Ned', 'Wat', 'Ailsa', 'Col'];

export const relicOf = (g: Game, q: Quest) => g.hist.rulers[q.ruler ?? -1]?.relic ?? '';
const relicReady = (g: Game, e: Entity) => { const q = activeFor(g, giverCity(e)); return !!q && q.tpl === 'recover_relic' && questReady(g, q); };
export const giverCity = (e: Entity) => cityOf(e);
export const activeFor = (g: Game, city: number) => g.quests.find(q => q.status === 'active' && q.city === city);
export const activeQuests = (g: Game) => g.quests.filter(q => q.status === 'active');
export const questReady = (g: Game, q: Quest) => QUESTS[q.tpl].ready(g, q);
export const questProgress = (g: Game, q: Quest) => QUESTS[q.tpl].progress?.(g, q) ?? '';
function lostEntity(g: Game, q: Quest): Entity | undefined {
  for (const m of g.maps.values()) { const e = m.entities.find(x => x.uid === q.lost && x.hp > 0); if (e) return e; }
  return undefined;
}

/** The giver's current offer: one at a time, from hashSeed(seed, 'quest', city, n), n = quests finished for that city. */
export function questOffer(g: Game, city: number): Quest | null {
  if (city < 0 || activeFor(g, city) || !g.continent.cities[city]) return null;
  const n = g.questCounts[city] ?? 0;
  return withSeed(hashSeed(g.seed, 'quest', city, n), () => {
    const order = RNG.shuffle(Object.keys(QUESTS));   // first job in a city is an easy one (play-test v0.7.1)
    for (const tpl of n === 0 ? ['clear_nest', 'cure'] : order) {
      const q: Quest = { tpl, city, n, status: 'active', need: 0, count: 0, gold: 0 };
      if (!QUESTS[tpl].make(g, q)) continue;
      const [a, b] = QUESTS[tpl].gold; q.gold = int(a, b);
      if (chance(0.3)) q.item = pick(SHOP_TABLE);
      return q;
    }
    return null;
  });
}
/** '!' offer waiting, '?' ready to turn in, null otherwise. */
export function giverMarker(g: Game, e: Entity): '!' | '?' | null {
  const s = storyMarker(g, e); if (s) return s;
  if (!e.giver) return null;
  const q = activeFor(g, giverCity(e));
  if (q) return questReady(g, q) ? '?' : null;
  return questOffer(g, giverCity(e)) ? '!' : null;
}

function acceptQuest(g: Game, e: Entity) {
  const q = questOffer(g, giverCity(e)); if (!q) return;
  if (activeQuests(g).length >= MAX_QUESTS) { g.log(`You already have ${MAX_QUESTS} jobs. Finish one first.`, '#ff8080'); return; }
  g.quests.push(q);
  const ent = g.continent.entrances.find(x => x.id === q.target);
  if (ent) markSeen(g.continent.overworld, ent.x, ent.y);
  const tt = targetText(g, q);
  g.log(`Quest accepted: ${QUESTS[q.tpl].goal(g, q)}.${tt ? ` ${tt[0].toUpperCase() + tt.slice(1)}.` : ''}`, '#ffe080');
  if (q.tpl === 'rescue') placeLost(g, q);
}
function reward(g: Game, q: Quest) {
  const def = QUESTS[q.tpl], town = `town:${q.city}`;
  g.gold += q.gold;
  g.changeRep(town, def.rep); g.changeRep('crown', 5); g.met.add(town);
  let extra = '';
  if (q.item) { addItem(g, q.item, 1); extra = ` and ${g.itemName(q.item)}`; }
  g.log(`Reward: ${q.gold} gold${extra}. (${g.factionName(town)} +${def.rep}, Crown +5)`, '#ffd700');
}
function completeQuest(g: Game, q: Quest, giver: Entity) {
  q.status = 'done'; g.questCounts[q.city] = (g.questCounts[q.city] ?? 0) + 1;
  g.log(`${who(giver, true)} thanks you. Quest done: ${QUESTS[q.tpl].goal(g, q)}.`, '#80ff80');
  reward(g, q);
}
export function failQuest(g: Game, q: Quest, why = '') {
  if (q.status !== 'active') return;
  q.status = 'failed'; g.questCounts[q.city] = (g.questCounts[q.city] ?? 0) + 1;
  g.log(`Quest failed: ${QUESTS[q.tpl].goal(g, q)}.${why ? ' ' + why : ''}`, '#ff8040');
  g.changeRep(`town:${q.city}`, -10);
}

/** Where the target lies, from the player's surface position: "Sewers of X lies close by to the north". */
export function targetText(g: Game, q: Quest): string {
  const ent = g.continent.entrances.find(x => x.id === q.target); if (!ent) return '';
  const [px, py] = surfacePos(g), d = Math.hypot(ent.x - px, ent.y - py);
  return d < 2 ? `the ${ent.name} is right here` : `the ${ent.name} lies ${distWord(d)} to the ${compass(ent.x - px, ent.y - py)}`;
}
function surfacePos(g: Game): [number, number] {
  if (g.map === g.continent.overworld) return [g.player.x, g.player.y];
  const root = g.maps.get(g.map.id.split(':')[0] + ':1');
  return root?.exitUp ? [root.exitUp.x, root.exitUp.y] : [g.player.x, g.player.y];
}
function markSeen(ow: GameMap, x0: number, y0: number) {
  for (let y = y0 - 1; y <= y0 + 1; y++) for (let x = x0 - 1; x <= x0 + 1; x++) if (x >= 0 && y >= 0 && x < ow.w && y < ow.h) ow.seen[y * ow.w + x] = 1;
}

/** Put the lost person on depth 2 of the rescue target, once that level exists (at accept or when generated). */
export function placeLost(g: Game, q: Quest) {
  if (q.placed || q.status !== 'active' || q.tpl !== 'rescue' || !q.target) return;
  const m = g.maps.get(levelId(q.target, 2)); if (!m || !m.up) return;
  const dist = bfs(m.w, m.h, (x, y) => walkable(m.tiles[y * m.w + x]), m.up[0], m.up[1]);
  const spots: number[] = [];
  for (let i = 0; i < dist.length; i++) if (dist[i] > 4 && !m.tiles[i].startsWith('stairs') && !m.entities.some(e => e.y * m.w + e.x === i)) spots.push(i);
  if (!spots.length) return;
  const i = withSeed(hashSeed(g.seed, 'quest', q.city, q.n, 'lost'), () => pick(spots));
  const d = CREATURES.townsfolk;
  m.entities.push({ uid: q.lost!, kind: 'townsfolk', x: i % m.w, y: (i / m.w) | 0, hp: d.hp, maxHp: d.hp, atk: d.atk, def: d.def, xp: 0, awake: true, faction: `town:${q.city}`, lost: true, name: q.name });
  q.placed = true;
}

/** Called when a level is generated: place any lost person waiting for it. */
export function onLevel(g: Game, m: GameMap) { for (const q of activeQuests(g)) if (q.tpl === 'rescue' && levelId(q.target ?? '', 2) === m.id) placeLost(g, q); }

/** Kill hook: nest kills, a dead lost person, a murdered giver. */
export function onKill(g: Game, d: Entity, byPlayer: boolean) {
  for (const q of activeQuests(g)) {
    if (q.tpl === 'clear_nest' && byPlayer && d.faction === 'gutter' && g.map.id.startsWith(`sewer_${q.city}_`) && q.count < q.need) q.count++;
    if (q.tpl === 'rescue' && d.uid === q.lost) failQuest(g, q, `${q.name} is dead.`);
    if (d.giver && byPlayer && giverCity(d) === q.city) failQuest(g, q, 'You killed the one who hired you.');
  }
}

/** After every action: the lost join you when reached; ready quests say so once. */
export function questsUpdate(g: Game) {
  const p = g.player;
  for (const e of g.map.entities) if (e.lost && !e.follower && e.hp > 0 && Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) <= 1) {
    e.follower = true;
    g.log(`${e.name ?? 'The lost one'} grabs your arm: "Get me out of here!" (${e.name ?? 'they'} will follow you)`, '#ffe080');
  }
  for (const q of activeQuests(g)) {
    const r = questReady(g, q);
    if (r && !q.told) g.log(`Quest complete: return to ${giverName(g, q.city)} in ${g.continent.cities[q.city].name}.`, '#ffe080');
    q.told = r;
  }
}
function giverName(g: Game, city: number) { const e = g.continent.overworld.entities.find(x => x.giver && giverCity(x) === city); return e?.name ?? 'the quest-giver'; }

/** One townsperson per city, nearest the centre, becomes the quest-giver (new games, and older saves on load). */
export function assignGivers(g: Game) {
  const ow = g.continent.overworld;
  g.continent.cities.forEach((c, i) => {
    if (ow.entities.some(e => e.giver && giverCity(e) === i)) return;
    const folk = ow.entities.filter(e => e.kind === 'townsfolk' && e.faction === `town:${i}` && !e.lost && e.hp > 0)
      .sort((a, b) => Math.hypot(a.x - c.center[0], a.y - c.center[1]) - Math.hypot(b.x - c.center[0], b.y - c.center[1]) || a.uid - b.uid);
    if (!folk.length) return;
    folk[0].giver = true;
    folk[0].name = withSeed(hashSeed(g.seed, 'quest', 'giver', i), () => pick(NAMES));
  });
}
